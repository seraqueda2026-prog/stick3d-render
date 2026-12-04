// Our cast as lit flat sprites in the 3D world. Each frame every character asks for a drawing (a key + a draw call);
// the pool keeps one canvas per distinct drawing, so soldiers marching in step share canvases (7 head shapes x 4
// outfits). Characters are yaw-only billboards shaded by cardShade() (scene tint, bright floor, side gradient toward
// the sun, painted crescent in the drawing); standing ones get a soft multiply contact blob. Effects are unlit cards.
// Cards, effects and blobs live on the NOINK layer so the world ink pass never outlines their quads.
import * as THREE from "three";
import {
  Pen, bodyFront, bodySide, fxBurst, fxStars, fxShadow, fxContact, fxPuff, SKINS, INK,
  Outfit, Expr, FrontOpts, SideOpts, Prop,
} from "./toon";
import {
  FPS, SHOTS, smooth, clamp01, D1, doorWalkZ, DOOR_P, ROOM_MID, tipX, TIP_Z, WALL_P, TOUCH, RDOOR_P, MAE_P, ARM_P, WIN_P, RX, RZ, KNOB,
} from "./story";
import { fxDigits } from "./props";
import { DADO, MAE } from "./elenco";
import { LIGHTS } from "./lights";
import { NOINK } from "./ink";
import { cardShade, blobMaterial, CARD_K } from "./cardshade";

// ---------------- canvas pool ----------------
type Entry = { cv: HTMLCanvasElement; tex: THREE.CanvasTexture; w: number; h: number };
export type Req = { key: string; w: number; h: number; k: number; draw: (p: Pen) => void; tex?: THREE.CanvasTexture };
const makeEntry = (w: number, h: number): Entry => {
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return { cv, tex, w, h };
};
export class Pool {
  private live = new Map<string, Entry>();
  private free: Entry[] = [];
  private reqs: Req[] = [];
  req(key: string, w: number, h: number, k: number, draw: (p: Pen) => void) {
    const r: Req = { key: `${w}x${h}|${key}`, w, h, k, draw };
    this.reqs.push(r);
    return r;
  }
  flush() {
    const want = new Map<string, Req[]>();
    for (const r of this.reqs) { const l = want.get(r.key); if (l) l.push(r); else want.set(r.key, [r]); }
    for (const [key, e] of this.live) if (!want.has(key)) { this.live.delete(key); this.free.push(e); }
    for (const [key, rs] of want) {
      let e = this.live.get(key);
      if (!e) {
        const r = rs[0], i = this.free.findIndex((x) => x.w === r.w && x.h === r.h);
        e = i >= 0 ? this.free.splice(i, 1)[0] : makeEntry(r.w, r.h);
        const g = e.cv.getContext("2d")!;
        g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, e.w, e.h); g.setTransform(r.k, 0, 0, r.k, 0, 0);
        r.draw(new Pen(g));
        e.tex.needsUpdate = true;
        this.live.set(key, e);
      }
      for (const r of rs) r.tex = e.tex;
    }
    this.reqs = [];
  }
}

// ---------------- sprite meshes ----------------
const blank = (() => { const c = document.createElement("canvas"); c.width = c.height = 2; return new THREE.CanvasTexture(c); })();
export const SU = 0.00216; // metres per design unit: 1000 units = 2.16 m
export const SU_SWING = 2.3 / 1830; // swing canvas: rope of 1830 units = 2.3 m
const BODY = (() => { const g = new THREE.PlaneGeometry(600 * SU, 1000 * SU); g.translate(0, (975 - 500) * SU, 0); return g; })();
const CARD = new THREE.PlaneGeometry(1, 1);
/** world roots that hold actors (to find the scene's sun when world.ts does not pass it) */
const ROOTS = new Set<THREE.Object3D>();

/** lit flat character: cardShade() material, receives shadows (dims to the bright floor only), casts its silhouette
 *  when world.ts says so (golden). Drawn after the contact blobs (renderOrder 1). */
export class Actor {
  mesh: THREE.Mesh; mat: THREE.MeshLambertMaterial; dmat: THREE.MeshDepthMaterial; r: Req | null = null;
  constructor(parent: THREE.Object3D, geo: THREE.BufferGeometry = BODY) {
    this.mat = cardShade(new THREE.MeshLambertMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide }));
    this.mat.alphaToCoverage = false; // A2C + MSAA left 1 px sky-depth seams on blurred far cards (POST)
    this.dmat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: blank, alphaTest: 0.5, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.customDepthMaterial = this.dmat;
    // rim width is in output pixels: tell the card shader the render height (1920 = 1080 x 1920 frame)
    this.mesh.onBeforeRender = (r) => { const rt = r.getRenderTarget(); CARD_K.uPx.value = (rt ? rt.height : r.domElement.height) / 1920; };
    this.mesh.castShadow = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
    this.mesh.rotation.order = "YXZ"; this.mesh.renderOrder = 1; this.mesh.layers.set(NOINK);
    parent.add(this.mesh);
    ROOTS.add(parent);
  }
  bind() { const t = this.r?.tex; if (t) { this.mat.map = t; this.dmat.map = t; } }
}
/** unlit effect card: hard cut-out (ink drawings), soft see-through (dust, mist) or a multiply ground blob */
export class Fx {
  mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; soft: THREE.MeshBasicMaterial; blob: THREE.MeshBasicMaterial; r: Req | null = null;
  constructor(parent: THREE.Object3D) {
    this.mat = new THREE.MeshBasicMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide });
    this.mat.alphaToCoverage = false; // A2C + MSAA left 1 px sky-depth seams on blurred far cards (POST)
    this.soft = new THREE.MeshBasicMaterial({ map: blank, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.blob = blobMaterial(blank);
    this.mesh = new THREE.Mesh(CARD, this.mat);
    this.mesh.visible = false; this.mesh.layers.set(NOINK);
    parent.add(this.mesh);
  }
  use(soft: boolean) { this.mesh.material = soft ? this.soft : this.mat; }
  bind() {
    const t = this.r?.tex;
    if (!t) return;
    if (this.r!.key.includes("|blob|")) {
      // no mipmaps: at grazing views the mip chain averages the blob with its white surround and it fades out
      if (t.generateMipmaps) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; }
      this.blob.map = t; this.mesh.material = this.blob; this.mesh.renderOrder = 0.5;
    }
    else { this.mat.map = t; this.soft.map = t; this.mesh.renderOrder = 0; }
  }
}

// ---------------- placements ----------------
export type Place = {
  key: string; draw: (p: Pen) => void; x: number; y: number; z: number;
  scale?: number; mirror?: boolean; yaw?: number; geo?: "body" | "swing" | "pup"; roll?: number; size?: [number, number, number];
};
export type FxPlace = { key: string; cw: number; ch: number; draw: (p: Pen) => void; x: number; y: number; z: number; w: number; h: number; flat?: boolean; rot?: number; soft?: boolean; wallYaw?: number };
/** sun = world direction TOWARD the sun (optional: when absent the scene's shadow-casting light is used) */
export type CamInfo = { pos: THREE.Vector3; right: THREE.Vector3; sun?: THREE.Vector3 };

const hh = (i: number, s = 0) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
const q = (v: number, n = 120) => Math.round(v * n) / n;
/** head-shape seed: 7 shapes, so marching soldiers in step still share canvases */
const seedOf = (i: number) => ((i * 5 + 3) % 7) + 1;
/** drawing resolution by distance: [canvas w, h, scale from the 600 x 1000 design]; sized for the 1440 x 2560 final */
const tier = (d: number): [number, number, number] =>
  d < 3.2 ? [1800, 3000, 3.0] : d < 6.5 ? [1080, 1800, 1.8] : d < 16 ? [480, 800, 0.8] : [240, 400, 0.4];

// ---------------- light ----------------
const SUN = new THREE.Vector3(0.5, 0.75, -0.4).normalize();
const tmp = new THREE.Vector3();
let LNAME: "day" | "golden" = "day";
const sunOf = (root: THREE.Object3D) => {
  let s: THREE.DirectionalLight | null = null;
  root.traverse((o) => { if (!s && o instanceof THREE.DirectionalLight && o.castShadow) s = o; });
  return s as THREE.DirectionalLight | null;
};
/** the sun of the world that is calling: the attached root whose sun target sits on this camera's view axis */
const findSun = (cam: CamInfo, out: THREE.Vector3) => {
  if (cam.sun) return out.copy(cam.sun).normalize();
  let best: THREE.DirectionalLight | null = null, err = Infinity;
  for (const r of ROOTS) {
    if (!r.parent) continue;
    const s = sunOf(r);
    if (!s) continue;
    const d = tmp.copy(s.target.position).sub(cam.pos), e = Math.abs(d.dot(cam.right)) / (d.length() || 1);
    if (e < err) { err = e; best = s; }
  }
  return best ? out.copy(best.position).sub(best.target.position).normalize() : out;
};
/** canvas angle the sun comes FROM on an upright card facing the camera, in 45-degree steps (small texture cache) */
const light2D = (cam: CamInfo, mirror: boolean) => {
  const sx = SUN.dot(cam.right) * (mirror ? -1 : 1), sy = -SUN.y;
  return Math.round(Math.atan2(sy, sx) / (Math.PI / 4)) * (Math.PI / 4);
};

/** front / side view and mirroring for someone at (x, z) walking along (dx, dz); fs = foreshortening of the walk */
const viewOf = (cam: CamInfo, x: number, z: number, dx: number, dz: number) => {
  const tx = cam.pos.x - x, tz = cam.pos.z - z, tl = Math.hypot(tx, tz) || 1;
  const c = (tx * dx + tz * dz) / tl;
  return { side: c < 0.57, mirror: dx * cam.right.x + dz * cam.right.z < 0, fs: Math.round(Math.sqrt(Math.max(0, 1 - c * c)) * 20) / 20 };
};

// ---------------- life: blinks and reaction timing ----------------
/** reference expression and action changes land 0-3 f before the word onset */
const LEAD = 2 / FPS;
/** eyelid 0 open .. 1 shut. Reference: gaps 0.5-2.3 s, 4-frame blink half / shut / shut / half, plus a blink across
 *  every expression swap (the shut frames hide the swap) */
const LID = [0.5, 1, 1, 0.5];
const SWAPS: Record<number, number[]> = {};
const lidAt = (t: number, i: number, swaps: number[] = []) => {
  const f = Math.round(t * FPS);
  for (const ts of swaps) { const k = f - Math.round((ts - LEAD) * FPS) + 1; if (k >= 0 && k < 4) return LID[k]; }
  let s = Math.round(-60 * hh(i, 9));
  for (let n = 0; s <= f && n < 400; n++) {
    const k = f - s;
    if (k >= 0 && k < 4) return LID[k];
    s += Math.round(15 + 54 * hh(i * 31 + n, 13)); // next blink 0.5-2.3 s later
  }
  return 0;
};
const fkey = (o: object) => JSON.stringify(o, (_k, v) => (typeof v === "number" ? q(v) : v));

type Who = { i: number; o: Outfit; okey: string };
/** one character drawing in the 600 x 1000 design space, sized by distance, lit from the scene's sun */
const person = (cam: CamInfo, who: Who, x: number, y: number, z: number, view: { side: boolean; mirror: boolean }, fo: FrontOpts, so: SideOpts, scale = 1): Place & { tierKey: string } => {
  const d = cam.pos.distanceTo(tmp.set(x, y + 1.2, z)) / scale;
  const [w, h, k] = tier(d);
  const mirror = view.side && view.mirror, light = light2D(cam, mirror), seed = seedOf(who.i);
  const f2: FrontOpts = { ...fo, light, seed }, s2: SideOpts = { ...so, light, seed };
  const key = view.side ? `S|${who.okey}|${fkey(s2)}` : `F|${who.okey}|${fkey(f2)}`;
  return {
    key, x, y, z, scale, mirror, tierKey: `${w}`,
    draw: (p) => (view.side ? bodySide(p, who.o, s2) : bodyFront(p, who.o, f2)),
    size: [w, h, k],
  };
};

/** ground shadow under a standing / sitting card (review rounds 2-4), multiply, blue-violet: a TIGHT contact pool right under
 *  the feet (~.5 on screen at the core) so nobody floats, plus by day (cards cast no real shadow) a lighter soft tail
 *  stretched AWAY from the sun, length ~1.6 m / tan(sun elevation), capped. Golden: world.ts casts real card shadows. */
const CONTACT: Record<"day" | "golden", [number, number, number]> = { day: [0.2, 0.21, 0.33], golden: [0.24, 0.2, 0.33] };
const TAIL: [number, number, number] = [0.42, 0.44, 0.62];
const toSrgb = (v: number) => { const c = clamp01(v); return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; };
const hexOf = (c: [number, number, number], k: number) => "#" + c.map((v) => Math.round(255 * toSrgb(1 - (1 - v) * k)).toString(16).padStart(2, "0")).join("");
const blob = (out: Stage, x: number, y: number, z: number, sc = 1, k = 1) => {
  const hl = Math.hypot(SUN.x, SUN.z) || 1, ox = -SUN.x / hl, oz = -SUN.z / hl, rot = Math.atan2(-ox, -oz);
  if (LNAME === "day") {
    const el = Math.asin(Math.min(0.99, Math.max(0.1, SUN.y)));
    const len = Math.min(2.4, Math.max(0.5, 1.6 / Math.tan(el))) * sc, h = len + 0.55 * sc, c = 0.3 * h; // feet at v = .2 of the card
    const tc = hexOf(TAIL, k);
    out.fx.push({ key: `blob|shadow|${tc}`, cw: 128, ch: 256, draw: (p) => fxShadow(p, tc), x: x + ox * c, y: y + 0.018, z: z + oz * c,
      w: 0.72 * sc, h, flat: true, rot });
  }
  const cc = hexOf(CONTACT[LNAME], k);
  out.fx.push({ key: `blob|contact|${cc}`, cw: 128, ch: 128, draw: (p) => fxContact(p, cc), x: x + ox * 0.03 * sc, y: y + 0.022, z: z + oz * 0.03 * sc,
    w: 0.52 * sc, h: 0.4 * sc, flat: true, rot });
};


// ---------------- "Força": our cast in the skill style ----------------
export type Stage = { places: Place[]; fx: FxPlace[] };
const L2 = LEAD;
const fxAt = (out: Stage, key: string, cw: number, ch: number, draw: (p: Pen) => void, x: number, y: number, z: number, w: number, h: number, rot = 0, extra: Partial<FxPlace> = {}) =>
  out.fx.push({ key, cw, ch, draw, x, y, z, w, h, rot, ...extra });
const W_DADO: Who = { i: 1, o: DADO, okey: "dado" }, W_MAE: Who = { i: 3, o: MAE, okey: "mae" };
type Act = { expr?: Expr; prop?: Prop; mode?: FrontOpts["mode"]; phase?: number; look?: number; tilt?: number; headTilt?: number; blink?: number; facing?: -1 | 0 | 1; back?: boolean; lift?: number };
/** one character standing / walking at (x, z), drawn front-on (billboard) with blinks, plus the contact shadow */
const put = (cam: CamInfo, out: Stage, who: Who, x: number, z: number, t: number, a: Act, swaps: number[] = [], y = 0) => {
  const lid = a.blink ?? lidAt(t, who.i, swaps);
  const pl = person(cam, who, x, y, z, { side: false, mirror: false }, { mode: a.mode ?? "stand", expr: a.expr ?? "neutral", prop: a.prop ?? null, phase: a.phase ?? 0,
    look: a.look ?? 0, tilt: a.tilt ?? 0, headTilt: a.headTilt ?? 0, blink: lid, facing: a.facing ?? 0, back: a.back, lift: a.lift ?? 60 }, {});
  out.places.push(pl);
  blob(out, x, y, z, 1);
};
const tremble = (t: number, k: number) => k * (Math.sin(t * 61) * 0.6 + Math.sin(t * 97) * 0.4);

// ---- painted effects ----
/** calendar page: "DIA n", pops in with u 0..1 */
const fxCal = (p: Pen, day: string) => {
  const g = p.g;
  g.fillStyle = "#241726"; g.beginPath(); g.roundRect(22, 22, 356, 396, 34); g.fill();
  g.fillStyle = "#fffaf0"; g.beginPath(); g.roundRect(36, 36, 328, 368, 24); g.fill();
  g.fillStyle = "#e2453c"; g.beginPath(); g.roundRect(36, 36, 328, 104, [24, 24, 0, 0]); g.fill();
  for (const x of [120, 280]) { g.fillStyle = "#241726"; g.beginPath(); g.roundRect(x - 12, 12, 24, 60, 12); g.fill(); }
  g.fillStyle = "#ffffff"; g.font = "900 70px Inter, Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("DIA", 200, 92);
  g.fillStyle = "#241726"; g.font = `900 ${day.length > 1 ? 190 : 220}px Inter, Arial`; g.fillText(day, 200, 282);
};
/** jagged crack web on a 512 x 512 canvas, growing with u */
const fxCrack = (p: Pen, u: number, seed: number) => {
  const g = p.g, c = 256, n = 9;
  g.lineCap = "round"; g.lineJoin = "round";
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2 + hh(seed, i) * 0.5, len = (120 + 120 * hh(seed, i + 20)) * u;
    let x = c, y = c; g.beginPath(); g.moveTo(x, y);
    for (let k = 1; k <= 5; k++) { const a = a0 + (hh(seed + k, i) - 0.5) * 0.9; x = c + Math.cos(a) * len * (k / 5); y = c + Math.sin(a) * len * (k / 5); g.lineTo(x, y); }
    g.strokeStyle = "#241726"; g.lineWidth = 11 * (1 - 0.3 * hh(seed, i + 7)); g.stroke();
    if (i % 2 === 0 && u > 0.4) { g.beginPath(); g.moveTo(c + Math.cos(a0) * len * 0.5, c + Math.sin(a0) * len * 0.5); g.lineTo(c + Math.cos(a0 + 0.6) * len * 0.75, c + Math.sin(a0 + 0.6) * len * 0.75); g.lineWidth = 6; g.stroke(); }
  }
  g.fillStyle = "#241726"; g.beginPath(); g.arc(c, c, 18 * Math.min(1, u * 2), 0, 7); g.fill();
};
/** glass shards + water on a 600 x 600 canvas */
const fxShatter = (p: Pen, u: number) => {
  const g = p.g, c = 300;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.3 * hh(5, i), d = 40 + 240 * u, x = c + Math.cos(a) * d, y = c + Math.sin(a) * d + 160 * u * u, r = 22 * (1 - 0.4 * u);
    g.save(); g.translate(x, y); g.rotate(a + u * 6 * (i % 2 ? 1 : -1));
    g.fillStyle = i % 3 ? "#d8f1ff" : "#7cc4ea"; g.strokeStyle = "#241726"; g.lineWidth = 5;
    g.beginPath(); g.moveTo(-r, -r * 0.6); g.lineTo(r, -r * 0.2); g.lineTo(-r * 0.2, r); g.closePath(); g.fill(); g.stroke(); g.restore();
  }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2, d = 30 + 170 * u, r = 26 * (1 - u) + 6;
    g.fillStyle = "#7cc4ea"; g.strokeStyle = "#241726"; g.lineWidth = 5;
    g.beginPath(); g.ellipse(c + Math.cos(a) * d, c + Math.sin(a) * d + 120 * u * u, r, r * 1.2, 0, 0, 7); g.fill(); g.stroke();
  }
};
/** power aura: jagged golden rings around him on a 600 x 1000 canvas */
const fxAura = (p: Pen, u: number, k: number) => {
  const g = p.g;
  for (let ring = 0; ring < 2; ring++) {
    const rr = (1 + 0.12 * ring) * (0.6 + 0.4 * u), n = 22;
    g.beginPath();
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2, j = i % 2 ? 1 : 0.82 + 0.1 * hh(k + ring, i);
      g.lineTo(300 + Math.cos(a) * 270 * rr * j, 560 + Math.sin(a) * 470 * rr * j);
    }
    g.closePath(); g.lineJoin = "round";
    g.strokeStyle = ring ? "rgba(255,210,58,.85)" : "#fff3b0"; g.lineWidth = ring ? 14 : 22; g.stroke();
  }
};
/** sweat drops flying off a head, 300 x 300 */
const fxSweat = (p: Pen, u: number) => {
  for (const [a, s] of [[-2.4, 1], [-0.7, 0.8], [-1.6, 0.7]] as const) {
    const d = 40 + 80 * ((u + s) % 1), x = 150 + Math.cos(a) * d, y = 150 + Math.sin(a) * d;
    p.poly([[x, y - 22 * s], [x + 12 * s, y + 2], [x, y + 14 * s], [x - 12 * s, y + 2]], "#9fd4ff", 5);
  }
};
const pop = (t: number, t0: number) => { const u = clamp01((t - t0) / 0.22); return u < 1 ? 1.15 * Math.sin(u * Math.PI * 0.62) / Math.sin(Math.PI * 0.62) : 1; };
const cal = (out: Stage, day: string, t: number, t0: number, t1: number, x: number, y: number, z: number, s = 0.55) => {
  if (t < t0 - 0.05 || t > t1) return;
  const k = pop(t, t0) * (t > t1 - 0.15 ? clamp01((t1 - t) / 0.15) : 1);
  if (k > 0.02) fxAt(out, `cal${day}`, 400, 440, (p) => fxCal(p, day), x, y, z, s * k, s * 1.1 * k, 0.06 * Math.sin(t * 3));
};
const mult = (out: Stage, txt: string, t: number, t0: number, t1: number, x: number, y: number, z: number, s = 0.8) => {
  if (t < t0 - 0.05 || t > t1) return;
  const k = pop(t, t0) * (t > t1 - 0.15 ? clamp01((t1 - t) / 0.15) : 1);
  if (k > 0.02) fxAt(out, `mul${txt}`, 520, 180, (p) => fxDigits(p, txt, "#ffd23a"), x, y + 0.1 * Math.sin(t * 4), z, s * k, s * 0.35 * k);
};
/** dust cloud kept inside its 400 x 400 canvas */
const fxDust = (p: Pen, u: number) => {
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4, d = 40 + 90 * u, r = (46 + 18 * (i % 2)) * (1 - 0.5 * u);
    p.ell(200 + d * Math.cos(a), 210 + d * 0.6 * Math.sin(a), r, r * 0.82, `rgba(238,225,205,${(0.95 * (1 - u)).toFixed(3)})`, 0);
  }
};
const puff = (out: Stage, t: number, t0: number, x: number, y: number, z: number, s = 1.2) => {
  if (t < t0 || t > t0 + 0.7) return;
  const u = q((t - t0) / 0.7, 30);
  fxAt(out, `dust${u}`, 400, 400, (pp) => fxDust(pp, u), x, y, z, s, s, 0, { soft: true });
};
const burst = (out: Stage, t: number, t0: number, x: number, y: number, z: number, s = 0.9, col = "#fff3b0", dur = 0.35) => {
  if (t < t0 || t > t0 + dur) return;
  const u = q((t - t0) / dur, 30);
  fxAt(out, `burst${col}${u}`, 500, 500, (pp) => fxBurst(pp, u, col), x, y, z, s, s);
};

// ---- the shots ----
const street = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const [x, , z] = D1;
  if (f < 59) put(cam, out, W_DADO, x, z, t, { expr: t > 1.2 ? "smile" : "neutral", look: 0.6 });
  else {
    const k = smooth((t - 2.3) / 0.5), laugh = t > 4.46 - L2;
    put(cam, out, W_DADO, x, z, t, { expr: laugh ? (Math.floor(t * 8) % 2 ? "laugh" : "grin") : k > 0.9 ? "grin" : "smile", prop: ["box", q(k, 20)], tilt: laugh ? 3 * Math.sin(t * 9) : 0 }, [4.46]);
  }
  cal(out, "1", t, 0.25, 2.6, x - 0.9, 2.35, z + 0.2);
};
const door = (f: number, t: number, cam: CamInfo, out: Stage) => {
  if (f < 330) {
    const z = doorWalkZ(t), walking = t < 10.0;
    put(cam, out, W_DADO, 8.7, z, t, { mode: walking ? "stroll" : "stand", phase: (t * 1.6) % 1, expr: "smile" });
    cal(out, "4", t, 6.5, 9.2, 8.0, 2.35, z + 0.4);
    mult(out, "x8", t, 8.56, 11.0, 8.0, 2.3, z + 0.4);
  } else if (f < 417) {
    const reach = smooth((t - 11.1) / 0.45), crushed = t > 11.78;
    put(cam, out, W_DADO, DOOR_P[0], DOOR_P[2], t, { expr: crushed ? "shock" : "smile", prop: ["reach", q(reach, 20), 0.3, 0] }, [11.8]);
    burst(out, t, 11.8, KNOB[0] - 0.05, KNOB[1], KNOB[2], 0.45, "#fff3b0", 0.3);
    if (t > 11.8 && t < 13.9) fxAt(out, "sweatD", 300, 300, (p) => fxSweat(p, q((t * 1.5) % 1, 15)), DOOR_P[0], 2.0, DOOR_P[2], 0.5, 0.5);
  } else {
    put(cam, out, W_DADO, DOOR_P[0], DOOR_P[2], t, { expr: t > 14.2 ? "nervous" : "shock", prop: "knob", look: -0.5 }, [14.2]);
  }
};
const room = (f: number, t: number, cam: CamInfo, out: Stage) => {
  if (f < 596) {
    put(cam, out, W_DADO, ROOM_MID[0] + 0.3, ROOM_MID[2], t, { expr: t > 18.78 - L2 ? "nervous" : "neutral" }, [18.76]);
    cal(out, "10", t, 15.4, 18.6, ROOM_MID[0] + 0.8, 2.2, ROOM_MID[2] + 0.3);
    mult(out, "x500", t, 18.78, 19.9, ROOM_MID[0] + 1.15, 2.2, ROOM_MID[2]);
  } else if (f < 700) {
    const x = tipX(t), walking = t > 19.7 && t < 23.7;
    put(cam, out, W_DADO, x, TIP_Z, t, { mode: walking ? "stroll" : "stand", phase: (t * 1.1) % 1, lift: 30, expr: "nervous", prop: "out", tilt: 3 * Math.sin(t * 2.2) });
    for (const [t0, dx] of [[20.95, -1.0], [21.65, -0.4], [22.16, 0.2]] as const) if (t > t0) {
      const u = q(easeOutQ((t - t0) / 0.3), 20), px = RX - 2.0 + 3.2 * clamp01((t0 - 19.7) / 4.0) + dx * 0.1;
      fxAt(out, `crk${t0}${u}`, 512, 512, (p) => fxCrack(p, u, Math.round(t0 * 10)), px, 0.07, TIP_Z + 0.05, 0.9 * (t0 === 22.16 ? 1.5 : 1), 0.9 * (t0 === 22.16 ? 1.5 : 1), 0, { flat: true });
    }
    puff(out, t, 22.16, tipX(22.16), 0.25, TIP_Z + 0.2, 1.0);
  } else {
    const cr = t < 23.7 ? 0 : t < 23.92 ? (t - 23.7) / 0.22 : 1;
    put(cam, out, W_DADO, RX + 1.2, TIP_Z, t, { expr: cr >= 1 ? "shock" : t > 23.4 ? "nervous" : "neutral", prop: ["glass", q(cr, 10)], look: -0.4 }, [23.9]);
    if (t >= 23.92 && t < 24.9) { const u = q((t - 23.92) / 0.98, 30); fxAt(out, `shat${u}`, 600, 600, (p) => fxShatter(p, u), RX + 0.98, 1.15, TIP_Z - 0.12, 0.6, 0.6); }
  }
};
const power = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const [x, , z] = ROOM_MID;
  if (f < 830) put(cam, out, W_DADO, x, z, t, { expr: t > 26.9 ? "stern" : "nervous" });
  else if (f < 885) {
    const u = clamp01((t - 27.76) / 0.5);
    put(cam, out, W_DADO, x, z, t, { expr: t > 27.76 - L2 ? "shock" : "stern", prop: "fists", tilt: tremble(t, 1.5) }, [27.7]);
    if (t > 27.76) fxAt(out, `aura${q(u, 15)}${Math.floor(t * 10) % 3}`, 600, 1000, (p) => fxAura(p, q(u, 15), Math.floor(t * 10) % 3), x, 1.15, z - 0.05, 1.5, 2.5);
    burst(out, t, 27.76, x, 1.2, z - 0.1, 3.2, "#ffd23a", 0.45);
    for (const [px, pz, t0] of [[x - 1.4, z + 0.5, 27.8], [x + 1.3, z + 0.3, 27.85], [x - 0.5, z + 1.6, 27.9]] as const) puff(out, t, t0, px, 0.3, pz, 1.6);
  } else {
    put(cam, out, W_DADO, x, z, t, { expr: "nervous", tilt: tremble(t, 1.2), headTilt: tremble(t + 1, 1.0), look: 0.3 * Math.sin(t * 1.3) });
    fxAt(out, "sweat4", 300, 300, (p) => fxSweat(p, q((t * 1.2) % 1, 15)), x + 0.05, 1.9, z - 0.1, 0.55, 0.55);
  }
};
const risk = (f: number, t: number, cam: CamInfo, out: Stage) => {
  if (f < 1020) {
    const k = smooth((t - 32.8) / 0.5);
    put(cam, out, W_DADO, WALL_P[0], WALL_P[2], t, { expr: t > 33.3 ? "shock" : "nervous", prop: ["reach", q(k, 20), -0.15, 1] }, [33.3]);
    if (t > 33.3) { const u = q(easeOutQ((t - 33.3) / 0.3), 20); fxAt(out, `wcrk${u}`, 512, 512, (p) => fxCrack(p, u, 77), TOUCH[0], TOUCH[1], TOUCH[2] - 0.02, 1.5, 1.5, 0, { wallYaw: Math.PI }); }
    puff(out, t, 33.5, TOUCH[0] + 0.25, TOUCH[1] - 0.2, TOUCH[2] - 0.2, 0.6);
  } else if (f < 1056) {
    const k = smooth((t - 34.0) / 0.25);
    put(cam, out, W_DADO, RDOOR_P[0], RDOOR_P[2], t, { expr: t > 34.4 ? "shock" : "nervous", prop: ["reach", q(k * (1 - smooth((t - 34.45) / 0.3)), 20), 0.3, 0] }, [34.4]);
    puff(out, t, 34.8, RDOOR_P[0] + 0.1, 0.25, RDOOR_P[2] + 0.4, 1.8);
  } else {
    const k = smooth((t - 35.3) / 0.4), scared = t > 36.0;
    put(cam, out, W_MAE, MAE_P[0], MAE_P[2], t, { expr: t > 37.3 ? "shock" : scared ? "nervous" : "smile", look: -0.6 }, [36.0, 37.3]);
    put(cam, out, W_DADO, ARM_P[0], ARM_P[2], t, { expr: t > 37.3 ? "shock" : "nervous", prop: ["reach", q(k, 20), 0.3, 0], tilt: tremble(t, 0.8) }, [37.3]);
    if (t > 36.9) fxAt(out, "sweatM", 300, 300, (p) => fxSweat(p, q((t * 1.4) % 1, 15)), MAE_P[0], 2.05, MAE_P[2], 0.5, 0.5);
  }
};
const windowS = (f: number, t: number, cam: CamInfo, out: Stage) => {
  put(cam, out, W_DADO, WIN_P[0], WIN_P[2], t, { back: true, expr: "neutral" });
};
const empty = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const x = RX, z = RZ + 1.2, br = Math.sin(((t - 45.56) / 2.6) * Math.PI * 2);
  if (f < 1340) {
    put(cam, out, W_DADO, x, z, t, { expr: "nervous", tilt: tremble(t, 0.6) });
    cal(out, "20", t, 39.85, 42.2, x - 0.9, 2.2, z);
    mult(out, "x500.000", t, 42.38, 44.6, x + 0.2, 2.35, z - 0.3, 1.0);
  } else {
    const closed = t > 45.5 && t < 49.9;
    put(cam, out, W_DADO, x, z, t, { expr: closed ? "neutral" : "nervous", blink: closed ? 1 : undefined, headTilt: closed ? -2 + 2 * br : 0, tilt: tremble(t, 0.4) }, [45.5, 49.9]);
    if (t > 48.3) fxAt(out, "sweat7", 300, 300, (p) => fxSweat(p, q((t * 1.0) % 1, 15)), x + 0.05, 1.95, z - 0.1, 0.5, 0.5);
  }
};
const tower = (_f: number, t: number, _cam: CamInfo, out: Stage) => {
  for (const [t0, x, y, z] of [[50.7, -9.6, 1.0, 55], [50.75, -9.6, 1.0, 69], [51.45, -9.4, 6.0, 58], [52.2, -9.5, 12, 66]] as const) puff(out, t, t0, x, y, z, 4.5);
};
const easeOutQ = (u: number) => 1 - (1 - clamp01(u)) ** 3;

export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = SHOTS[id - 1], f = Math.round(t * FPS);
  LNAME = s.light;
  findSun(cam, SUN);
  if (s.place === "street") street(f, t, cam, out);
  else if (s.place === "door") door(f, t, cam, out);
  else if (s.place === "room") room(f, t, cam, out);
  else if (s.place === "power") power(f, t, cam, out);
  else if (s.place === "risk") risk(f, t, cam, out);
  else if (s.place === "window") windowS(f, t, cam, out);
  else if (s.place === "empty") empty(f, t, cam, out);
  else if (s.place === "tower") tower(f, t, cam, out);
  return out;
};
export { FPS, INK };
