// Our cast as lit flat sprites in the 3D world. Each frame every character asks for a drawing (a key + a draw call);
// the pool keeps one canvas per distinct drawing, so soldiers marching in step share canvases (7 head shapes x 4
// outfits). Characters are yaw-only billboards shaded by cardShade() (scene tint, bright floor, side gradient toward
// the sun, painted crescent in the drawing); standing ones get a soft multiply contact blob. Effects are unlit cards.
// Cards, effects and blobs live on the NOINK layer so the world ink pass never outlines their quads.
import * as THREE from "three";
import {
  Pen, bodyFront, bodySide, fxBurst, fxStars, fxCreak, fxShadow, fxContact, fxPuff, fxSplash, SKINS, INK,
  Outfit, Expr, FrontOpts, SideOpts, Prop,
} from "./toon";
import { FPS, ALL, smooth, clamp01, V3, D1, D2, C_VO, C_POL, C_ATT, C_MAE, C_PIPA, FB, TOWERS, TOWER_H, towerOn, N_JAM, jamT, jamCar, dadoCar, abandonAt, trailX, northZ, beachZ, shoreZAt, CarPose } from "./story";
import { fxDigits, GREEN, RED } from "./props";
import { DADO, MAE, PIPA, BETO, TUTA, VO } from "./elenco";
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
let LNAME: "day" | "golden" | "night" = "day";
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
const CONTACT: Record<"day" | "golden" | "night", [number, number, number]> = { day: [0.2, 0.21, 0.33], golden: [0.24, 0.2, 0.33], night: [0.12, 0.13, 0.25] };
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
const W_DADO: Who = { i: 1, o: DADO, okey: "dado" }, W_MAE: Who = { i: 3, o: MAE, okey: "mae" }, W_PIPA: Who = { i: 2, o: PIPA, okey: "pipa" };
const W_BETO: Who = { i: 4, o: BETO, okey: "beto" }, W_TUTA: Who = { i: 6, o: TUTA, okey: "tuta" }, W_VO: Who = { i: 5, o: VO, okey: "vo" };
const GRAY = "#e4e5ec";
const old = (w: Who): Who => ({ i: w.i, okey: w.okey + "Old", o: { ...w.o, hair: w.o.hair ? GRAY : w.o.hair, moustache: w.o.moustache ? GRAY : w.o.moustache, style: w.o.style === "ponytail" ? "bun" : w.o.style } });
type Act = { expr?: Expr; prop?: Prop; mode?: FrontOpts["mode"]; phase?: number; look?: number; tilt?: number; headTilt?: number; blink?: number; facing?: -1 | 0 | 1; back?: boolean; lift?: number; wave?: number; roll?: number; noBlob?: boolean; scale?: number };
/** one character standing / walking at (x, z), drawn front-on (billboard) with blinks, plus the contact shadow */
const put = (cam: CamInfo, out: Stage, who: Who, x: number, z: number, t: number, a: Act, swaps: number[] = [], y = 0) => {
  const lid = a.blink ?? lidAt(t, who.i, swaps);
  const pl = person(cam, who, x, y, z, { side: false, mirror: false }, { mode: a.mode ?? "stand", expr: a.expr ?? "neutral", prop: a.prop ?? null, phase: a.phase ?? 0,
    look: a.look ?? 0, tilt: a.tilt ?? 0, headTilt: a.headTilt ?? 0, blink: lid, facing: a.facing ?? 0, back: a.back, lift: a.lift ?? 60, wave: a.wave }, {}, a.scale ?? 1);
  if (a.roll) pl.roll = a.roll;
  out.places.push(pl);
  if (!a.noBlob) blob(out, x, y, z, a.scale ?? 1);
};
const tremble = (t: number, k: number) => k * (Math.sin(t * 61) * 0.6 + Math.sin(t * 97) * 0.4);

// ---- painted effects ----
/** calendar page: header + value */
const fxCal = (p: Pen, head: string, val: string) => {
  const g = p.g;
  g.fillStyle = "#241726"; g.beginPath(); g.roundRect(22, 22, 356, 396, 34); g.fill();
  g.fillStyle = "#fffaf0"; g.beginPath(); g.roundRect(36, 36, 328, 368, 24); g.fill();
  g.fillStyle = "#e2453c"; g.beginPath(); g.roundRect(36, 36, 328, 104, [24, 24, 0, 0]); g.fill();
  for (const x of [120, 280]) { g.fillStyle = "#241726"; g.beginPath(); g.roundRect(x - 12, 12, 24, 60, 12); g.fill(); }
  g.fillStyle = "#ffffff"; g.font = `900 ${head.length > 5 ? 56 : 70}px Inter, Arial`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(head, 200, 92);
  g.fillStyle = "#241726"; g.font = `900 ${val.length > 3 ? 130 : val.length > 1 ? 170 : 220}px Inter, Arial`; g.fillText(val, 200, 282);
};
/** speech bubble with a word (grey + cracked when dying) on 520 x 300 */
const fxSay = (p: Pen, txt: string, dead: number) => {
  const g = p.g, col = dead > 0 ? `rgb(${Math.round(255 - 90 * dead)},${Math.round(255 - 90 * dead)},${Math.round(255 - 80 * dead)})` : "#ffffff";
  g.fillStyle = "#241726"; g.beginPath(); g.roundRect(14, 14, 492, 200, 70); g.fill(); g.beginPath(); g.moveTo(120, 200); g.lineTo(90, 290); g.lineTo(210, 200); g.fill();
  g.fillStyle = col; g.beginPath(); g.roundRect(28, 28, 464, 172, 58); g.fill(); g.beginPath(); g.moveTo(132, 190); g.lineTo(104, 262); g.lineTo(196, 190); g.fill();
  g.fillStyle = dead > 0 ? "#6a6470" : "#241726"; g.font = `900 ${txt.length > 6 ? 86 : 104}px Inter, "Noto Color Emoji", Arial`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(txt, 260, 118);
  if (dead > 0.3) { g.strokeStyle = "#241726"; g.lineWidth = 9; g.lineJoin = "round"; g.beginPath(); g.moveTo(250, 20); g.lineTo(230, 80); g.lineTo(275, 120); g.lineTo(240, 205); g.stroke(); }
};
/** an emoji icon in a round badge, 300 x 300 */
const fxIcon = (p: Pen, e: string) => {
  const g = p.g;
  g.fillStyle = "#241726"; g.beginPath(); g.arc(150, 150, 138, 0, 7); g.fill();
  g.fillStyle = "#fff6dc"; g.beginPath(); g.arc(150, 150, 124, 0, 7); g.fill();
  g.font = '150px "Noto Color Emoji"'; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(e, 150, 160);
};
const fxHeart = (p: Pen) => {
  const g = p.g; g.lineJoin = "round";
  const path = () => { g.beginPath(); g.moveTo(150, 260); g.bezierCurveTo(20, 170, 20, 50, 100, 50); g.bezierCurveTo(130, 50, 150, 75, 150, 95); g.bezierCurveTo(150, 75, 170, 50, 200, 50); g.bezierCurveTo(280, 50, 280, 170, 150, 260); g.closePath(); };
  path(); g.fillStyle = "#ff4f7a"; g.fill(); g.strokeStyle = "#241726"; g.lineWidth = 14; g.stroke();
  g.fillStyle = "#ffffff"; g.beginPath(); g.ellipse(95, 100, 18, 26, -0.5, 0, 7); g.fill();
};
/** a tear rolling down, 200 x 300 */
const fxTear = (p: Pen, u: number) => {
  const y = 40 + 200 * u;
  p.poly([[100, y - 40], [124, y + 6], [100, y + 30], [76, y + 6]], "#8fd0ff", 6);
};
/** rising bubbles, 300 x 600 */
const fxBubbles = (p: Pen, u: number, seed: number) => {
  for (let i = 0; i < 7; i++) { const k = (u + hh(seed, i)) % 1, x = 150 + 90 * Math.sin(i * 2.1 + k * 6), y = 560 - 520 * k, r = 10 + 14 * hh(seed, i + 9);
    p.ell(x, y, r, r, "rgba(220,245,255,.55)", 4); p.ell(x - r * 0.35, y - r * 0.35, r * 0.25, r * 0.25, "#ffffff", 0); }
};
/** a sneeze: green germ blobs flying, 500 x 500 */
const fxGerms = (p: Pen, u: number) => {
  for (let i = 0; i < 8; i++) { const a = -0.6 + 1.2 * hh(3, i) - 0.2, d = 40 + 340 * u * (0.6 + 0.4 * hh(4, i)), x = 470 - d * Math.cos(a), y = 250 + d * Math.sin(a), r = 18 + 14 * hh(6, i);
    p.ell(x, y, r, r, "#8fd14f", 5); p.dot(x - r * 0.3, y - r * 0.2, 4); p.dot(x + r * 0.3, y - r * 0.2, 4); }
};
const pop = (t: number, t0: number) => { const u = clamp01((t - t0) / 0.22); return u < 1 ? 1.15 * Math.sin(u * Math.PI * 0.62) / Math.sin(Math.PI * 0.62) : 1; };
const life = (t: number, t0: number, t1: number) => (t < t0 - 0.05 || t > t1 ? 0 : pop(t, t0) * (t > t1 - 0.15 ? clamp01((t1 - t) / 0.15) : 1));
const cal = (out: Stage, head: string, val: string, t: number, t0: number, t1: number, x: number, y: number, z: number, s = 0.55) => {
  const k = life(t, t0, t1);
  if (k > 0.02) fxAt(out, `cal${head}${val}`, 400, 440, (p) => fxCal(p, head, val), x, y, z, s * k, s * 1.1 * k, 0.06 * Math.sin(t * 3));
};
const mult = (out: Stage, txt: string, t: number, t0: number, t1: number, x: number, y: number, z: number, s = 0.8, col = "#ffd23a") => {
  const k = life(t, t0, t1);
  if (k > 0.02) fxAt(out, `mul${txt}${col}`, 520, 180, (p) => fxDigits(p, txt, col), x, y + 0.1 * Math.sin(t * 4), z, s * k, s * 0.35 * k);
};
const say = (out: Stage, txt: string, t: number, t0: number, t1: number, x: number, y: number, z: number, s = 0.6, dead = 0) => {
  const k = life(t, t0, t1);
  if (k > 0.02) fxAt(out, `say${txt}${q(dead, 10)}`, 520, 300, (p) => fxSay(p, txt, q(dead, 10)), x, y + 0.05 * Math.sin(t * 3 + x), z, s * k, s * 0.577 * k);
};
const icon = (out: Stage, e: string, t: number, t0: number, t1: number, x: number, y: number, z: number, s = 0.42) => {
  const k = life(t, t0, t1);
  if (k > 0.02) fxAt(out, `icon${e}`, 300, 300, (p) => fxIcon(p, e), x, y + 0.06 * Math.sin(t * 3.3 + y), z, s * k, s * k, 0.08 * Math.sin(t * 2 + x));
};
/** dust cloud kept inside its 400 x 400 canvas */
const fxDust = (p: Pen, u: number) => {
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4, d = 40 + 90 * u, r = (46 + 18 * (i % 2)) * (1 - 0.5 * u);
    p.ell(200 + d * Math.cos(a), 210 + d * 0.6 * Math.sin(a), r, r * 0.82, `rgba(238,225,205,${(0.95 * (1 - u)).toFixed(3)})`, 0);
  }
};
const puff = (out: Stage, t: number, t0: number, x: number, y: number, z: number, s = 1.2, dur = 0.7) => {
  if (t < t0 || t > t0 + dur) return;
  const u = q((t - t0) / dur, 30);
  fxAt(out, `dust${u}`, 400, 400, (pp) => fxDust(pp, u), x, y, z, s, s, 0, { soft: true });
};
const burst = (out: Stage, t: number, t0: number, x: number, y: number, z: number, s = 0.9, col = "#fff3b0", dur = 0.35) => {
  if (t < t0 || t > t0 + dur) return;
  const u = q((t - t0) / dur, 30);
  fxAt(out, `burst${col}${u}`, 500, 500, (pp) => fxBurst(pp, u, col), x, y, z, s, s);
};
const easeOutQ = (u: number) => 1 - (1 - clamp01(u)) ** 3;
/** sweat drops flying off a head, 300 x 300 */
const fxSweat = (p: Pen, u: number) => {
  for (const [a, s] of [[-2.4, 1], [-0.7, 0.8], [-1.6, 0.7]] as const) {
    const d = 40 + 80 * ((u + s) % 1), x = 150 + Math.cos(a) * d, y = 150 + Math.sin(a) * d;
    p.poly([[x, y - 22 * s], [x + 12 * s, y + 2], [x, y + 14 * s], [x - 12 * s, y + 2]], "#9fd4ff", 5);
  }
};

/** one character seen side-on (running / kicking) moving along (dx, dz) */
type SAct = { mode?: "march" | "stand" | "kick"; phase?: number; pose?: number; stride?: number; stomp?: number; expr?: Expr; blink?: number; noBlob?: boolean };
const putSide = (cam: CamInfo, out: Stage, who: Who, x: number, z: number, t: number, dir: [number, number], a: SAct, swaps: number[] = []) => {
  const mirror = dir[0] * cam.right.x + dir[1] * cam.right.z < 0;
  const lid = a.blink ?? lidAt(t, who.i, swaps);
  out.places.push(person(cam, who, x, 0, z, { side: true, mirror }, {}, { mode: a.mode ?? "stand", phase: a.phase ?? 0, pose: a.pose ?? 0, stride: a.stride ?? 1, stomp: a.stomp ?? 1, expr: a.expr ?? "neutral", blink: lid }));
  if (!a.noBlob) blob(out, x, 0, z);
};
const bump = (t: number, tc: number, w = 0.12) => Math.exp(-(((t - tc) / w) ** 2));
const kickPose = (t: number, t0: number, hit: number, t1: number) => (t < t0 ? 0 : t < hit ? 0.5 * smooth((t - t0) / (hit - t0)) ** 2 : 0.5 + 0.5 * smooth((t - hit) / (t1 - hit)));

// ---- city effects ----
/** dark rain cloud, 600 x 300 */
const fxRainCloud = (p: Pen) => {
  const blobs: [number, number, number][] = [[150, 175, 85], [255, 130, 110], [370, 140, 100], [460, 180, 75], [300, 195, 95]];
  for (const [x, y, r] of blobs) p.ell(x, y, r + 9, (r + 9) * 0.8, INK, 0);
  p.ell(300, 225, 240, 48, INK, 0);
  for (const [x, y, r] of blobs) p.ell(x, y, r, r * 0.8, "#8d93a8", 0);
  p.ell(300, 222, 230, 40, "#7a8096", 0);
  for (const [x, y, r] of blobs.slice(0, 3)) p.ell(x - r * 0.25, y - r * 0.3, r * 0.45, r * 0.28, "#b4b9cc", 0);
};
/** falling rain streaks, 300 x 600 (u = 0..1 loops) */
const fxRain = (p: Pen, u: number) => {
  const g = p.g; g.lineCap = "round";
  for (let i = 0; i < 26; i++) {
    const x = 12 + ((i * 97) % 276), y0 = ((hh(i, 2) + u) % 1) * 640 - 60;
    g.strokeStyle = "rgba(160,205,255,.85)"; g.lineWidth = 6; g.beginPath(); g.moveTo(x, y0); g.lineTo(x - 6, y0 + 52); g.stroke();
  }
};
/** a puddle (flat), 256 x 128 */
const fxPuddle = (p: Pen) => {
  const g = p.g, gr = g.createRadialGradient(128, 64, 10, 128, 64, 120);
  gr.addColorStop(0, "rgba(90,150,220,.75)"); gr.addColorStop(0.75, "rgba(90,150,220,.55)"); gr.addColorStop(1, "rgba(90,150,220,0)");
  g.fillStyle = gr; g.beginPath(); g.ellipse(128, 64, 124, 60, 0, 0, 7); g.fill();
  g.strokeStyle = "rgba(230,245,255,.7)"; g.lineWidth = 4; g.beginPath(); g.ellipse(128, 64, 60, 26, 0, 0, 7); g.stroke();
};
/** a cardboard facade being carried (front view), 600 x 440 */
const fxFlatCard = (p: Pen) => {
  const g = p.g;
  g.fillStyle = INK; g.fillRect(6, 6, 588, 428);
  g.fillStyle = "#e2c49a"; g.fillRect(18, 18, 564, 404);
  g.fillStyle = "#c9a774"; g.fillRect(18, 18, 564, 26);
  for (const x of [70, 250, 430]) { g.fillStyle = INK; g.fillRect(x - 6, 96, 112, 132); g.fillStyle = "#7fb7e8"; g.fillRect(x, 102, 100, 120); g.fillStyle = "#3f6fb5"; g.fillRect(x - 26, 100, 20, 124); g.fillRect(x + 106, 100, 20, 124); }
  g.fillStyle = INK; g.fillRect(250, 280, 110, 142); g.fillStyle = "#8c3b4a"; g.fillRect(256, 286, 98, 136);
  g.strokeStyle = "rgba(120,80,40,.5)"; g.lineWidth = 5; g.beginPath(); g.moveTo(560, 30); g.lineTo(540, 120); g.lineTo(575, 180); g.stroke();
};
// ---- escape effects ----
/** cast badge (lanyard card) with the role; stamped "ELENCO" in red when revealed, 400 x 320 */
const fxBadge = (p: Pen, role: string, stamp: boolean) => {
  const g = p.g;
  g.strokeStyle = "#3f6fb5"; g.lineWidth = 12; g.beginPath(); g.moveTo(120, 0); g.lineTo(170, 70); g.moveTo(280, 0); g.lineTo(230, 70); g.stroke();
  g.fillStyle = INK; g.beginPath(); g.roundRect(20, 60, 360, 250, 30); g.fill();
  g.fillStyle = "#fffaf0"; g.beginPath(); g.roundRect(34, 74, 332, 222, 20); g.fill();
  g.fillStyle = "#3f6fb5"; g.beginPath(); g.roundRect(34, 74, 332, 62, [20, 20, 0, 0]); g.fill();
  g.fillStyle = "#ffffff"; g.font = "900 40px Inter, Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("CRACHÁ", 200, 107);
  g.fillStyle = INK; g.font = `900 ${role.length > 8 ? 50 : 62}px Inter, Arial`; g.fillText(role, 200, 218);
  if (stamp) {
    g.save(); g.translate(200, 205); g.rotate(-0.22);
    g.strokeStyle = "#d8232f"; g.lineWidth = 12; g.beginPath(); g.roundRect(-175, -52, 350, 104, 14); g.stroke();
    g.fillStyle = "rgba(255,240,240,.82)"; g.fillRect(-169, -46, 338, 92);
    g.fillStyle = "#d8232f"; g.font = "900 76px Inter, Arial"; g.fillText("ELENCO", 0, 6);
    g.restore();
  }
};
/** speed streaks, 600 x 300 (u loops) */
const fxSpeed = (p: Pen, u: number) => {
  const g = p.g; g.lineCap = "round";
  for (let i = 0; i < 9; i++) {
    const y = 30 + i * 30, x0 = ((hh(i, 5) + u) % 1) * 700 - 160, L = 120 + 120 * hh(i, 8);
    g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 9; g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + L, y); g.stroke();
  }
};
/** the board overlay (flat): 8 x 8 checker, 512 x 512 */
const fxChecker = (p: Pen) => {
  const g = p.g;
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g.fillStyle = (i + j) % 2 ? "rgba(255,255,255,.55)" : "rgba(20,16,40,.55)"; g.fillRect(i * 64, j * 64, 64, 64); }
  g.strokeStyle = "rgba(255,210,58,.95)"; g.lineWidth = 10; g.strokeRect(5, 5, 502, 502);
};
/** a game-piece base (flat disc), 128 x 128 */
const fxPiece = (p: Pen, col: string) => {
  const g = p.g;
  g.fillStyle = INK; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill();
  g.fillStyle = col; g.beginPath(); g.arc(64, 64, 52, 0, 7); g.fill();
  g.strokeStyle = "rgba(0,0,0,.25)"; g.lineWidth = 6; g.beginPath(); g.arc(64, 64, 36, 0, 7); g.stroke();
};
/** torch glow (soft), 128 x 128 */
const fxGlow = (p: Pen) => {
  const g = p.g, gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,255,235,1)"); gr.addColorStop(0.25, "rgba(255,240,170,.75)"); gr.addColorStop(1, "rgba(255,220,120,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
};
const DADO_Y = 0.12; // sidewalk top
const inCar = (cam: CamInfo, out: Stage, c: CarPose, t: number, a: Act, who: Who = W_DADO) => {
  const x = c.p[0] - 0.36 * Math.cos(c.yaw), z = c.p[2] + 0.36 * Math.sin(c.yaw);
  put(cam, out, who, x, z, t, { ...a, noBlob: true }, [], c.p[1] - 0.48);
};
const walkTo = (a: V3, b: V3, t: number, t0: number, t1: number): V3 => { const u = smooth((t - t0) / (t1 - t0)); return [a[0] + (b[0] - a[0]) * u, 0, a[2] + (b[2] - a[2]) * u]; };
const POL: Outfit = { ...BETO, jacket: "#27417c", pants: "#1d2a4f", cap: "#1d2f63", fire: false };
const ATT: Outfit = { ...TUTA, jacket: "#e2453c", shirt: "#ffffff", tie: "#ffd23a", cap: "#e2453c", capBack: false };
const W_POL: Who = { i: 7, o: POL, okey: "pol" }, W_ATT: Who = { i: 8, o: ATT, okey: "att" };
const EXTRAS: Who[] = [W_BETO, W_VO, W_POL, W_PIPA, W_MAE, W_ATT, W_TUTA];
/** an extra: no blinks, same pose as every other extra at the same moment (synchronised) */
const extra = (cam: CamInfo, out: Stage, i: number, x: number, z: number, t: number, a: Act, y = 0) =>
  put(cam, out, EXTRAS[i % EXTRAS.length], x, z, t, { expr: "grin", blink: 0, ...a }, [], y);
const torch = (out: Stage, x: number, z: number, t: number, s = 0.9) =>
  fxAt(out, "glow", 128, 128, fxGlow, x + 0.32, 1.12 + 0.04 * Math.sin(t * 9 + x), z + 0.25, s, s, 0, { soft: true });

// ---- the shots ----
const home = (f: number, t: number, cam: CamInfo, out: Stage) => {
  if (f < 150) {
    const [x, , z] = D1;
    put(cam, out, W_DADO, x, z, t, { expr: t < 0.9 ? "neutral" : "nervous", look: t < 0.9 ? 0.2 : 0.6 * Math.sin(t * 1.3), headTilt: 3 * Math.sin(t * 1.1) }, [0.9], DADO_Y);
    put(cam, out, W_MAE, -1.3, 7.7, t, { expr: "smile", look: 0.4, wave: t < 1.6 ? 0.5 + 0.5 * Math.sin(t * 9) : undefined }, [], DADO_Y);
    icon(out, "🎥", t, 0.9, 7.9, 2.8, 1.35, 6.8, 0.45);
    burst(out, t, 0.9, 2.8, 1.3, 6.7, 1.0, "#fff3b0", 0.35);
    mult(out, "● REC", t, 2.44, 5.1, 0.0, 3.0, 5.0, 1.35, RED);
    cal(out, "DIA", "1", t, 3.6, 5.1, 3.5, 2.75, 4.7, 0.75);
    icon(out, "👶", t, 4.22, 5.1, 4.5, 1.9, 4.4, 0.6);
    burst(out, t, 4.22, 4.5, 1.9, 4.3, 1.2, "#ffd23a", 0.35);
  } else {
    const run = t > 6.45, x = run ? D1[0] + 3.4 * (t - 6.45) : D1[0];
    if (!run) put(cam, out, W_DADO, x, D1[2], t, { expr: "stern", prop: t > 5.3 ? "fists" : null, look: 0, tilt: t > 5.3 ? tremble(t, 0.5) : 0 }, [5.15], DADO_Y);
    else putSide(cam, out, W_DADO, x, D1[2], t, [1, 0], { mode: "march", phase: (t * 3.2) % 1, stride: 1.4, stomp: 1.2, expr: "stern" });
    icon(out, "❗", t, 5.2, 6.5, D1[0] - 0.15, 2.42, D1[2] - 0.1, 0.36);
    puff(out, t, 6.5, D1[0], DADO_Y + 0.3, D1[2] + 0.2, 1.0, 0.6);
  }
};
const CAST: [Who, V3, string, number, number][] = [
  [W_VO, C_VO, "VIZINHA", 9.56, 2.5], [W_POL, C_POL, "POLICIAL", 10.32, 2.62], [W_ATT, C_ATT, "ATENDENTE", 11.24, 2.12],
  [W_MAE, C_MAE, "MÃE", 14.0, 2.55], [W_PIPA, C_PIPA, "IRMÃ", 14.15, 2.08],
];
const cast = (f: number, t: number, cam: CamInfo, out: Stage) => {
  if (f >= 520) return;
  const wave = t > 8.1 && t < 9.1 ? 0.5 + 0.5 * Math.sin((t - 8.1) * Math.PI * 4) : undefined;
  CAST.forEach(([w, p, role, t0, y], k) => {
    const st = t > 15.66 + 0.08 * k;
    put(cam, out, w, p[0], p[2], t, { expr: st ? "grin" : "smile", wave, look: -0.3 * Math.sign(p[0] - D2[0]), blink: wave !== undefined ? 0 : undefined });
    const kk = life(t, t0, 20);
    if (kk > 0.02) fxAt(out, `badge${role}${st ? 1 : 0}`, 400, 320, (pp) => fxBadge(pp, role, st), p[0], y + 0.42 + 0.03 * Math.sin(t * 3 + k), p[2] + 0.05, 0.9 * kk, 0.72 * kk, 0.04 * Math.sin(t * 2 + k));
    burst(out, t, t0, p[0], y + 0.4, p[2], 1.3, "#fff3b0", 0.3);
    if (st) burst(out, t, 15.66 + 0.08 * k, p[0], y + 0.4, p[2] + 0.1, 1.5, "#ff6a6a", 0.3);
    icon(out, "💵", t, 16.12 + 0.07 * k, 20, p[0] + 0.5, y - 0.45, p[2] + 0.1, 0.36);
  });
};
const drive = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const c = dadoCar(t);
  if (t < 20.55) {
    const p = walkTo([3.9, 0, 4.2], [4.9, 0, 3.0], t, 19.9, 20.45);
    put(cam, out, W_DADO, p[0], p[2], t, { mode: t < 20.45 ? "march" : "stand", phase: (t * 2.6) % 1, expr: "stern", look: 0.3 }, [], p[2] > 3.5 ? DADO_Y : 0);
  } else inCar(cam, out, c, t, { expr: t < 25.95 ? "stern" : "shock", prop: t > 25.95 ? "out" : null, look: 0.4, tilt: t > 25.95 ? tremble(t, 0.8) : 0 });
  puff(out, t, 20.75, c.p[0] - 1.9, 0.35, c.p[2], 1.2, 0.6);
  if (t > 21.5 && t < 25.9) { const u = q((t * 2.2) % 1, 12); fxAt(out, `speed${u}`, 600, 300, (p) => fxSpeed(p, u), c.p[0] - 3.2, 0.9, c.p[2] - 0.2, 4.2, 2.1, 0, { soft: true }); }
  if (f < 750) return;
  for (let i = 0; i < N_JAM; i++) {
    const j = jamCar(i, t);
    if (!j.on) continue;
    puff(out, t, jamT(i) + 0.3, j.p[0], 0.4, j.p[2], 2.6, 0.6);
    if (i === 0 || i === 1 || i === 4) inCar(cam, out, { p: j.p, yaw: j.yaw }, t, { expr: "grin", look: -0.5 }, EXTRAS[i % EXTRAS.length]);
  }
  icon(out, "❗", t, 25.95, 27.8, c.p[0], 2.3, c.p[2], 0.6);
  say(out, "BI-BI!", t, 26.6, 28.7, JAM_SAY[0], 2.9, 2.4, 1.6);
  say(out, "BI-BI!", t, 27.1, 28.7, JAM_SAY[1], 3.4, -1.6, 1.6);
  const n = Math.min(9, Math.max(1, Math.floor((t - 25.45) * 2.9) + 1));
  mult(out, `00:0${n}`, t, 25.5, 29, c.p[0] + 5.5, 3.75, c.p[2] - 0.3, 2.3, n >= 9 ? RED : GREEN);
};
const JAM_SAY = [162.7, 167.2];
const abandon = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const a = abandonAt(t), c = dadoCar(t);
  if (a.inCar) inCar(cam, out, c, t, { expr: "stern", look: 0.3, prop: t > 29.2 ? "fists" : null });
  else if (!a.run) put(cam, out, W_DADO, a.p[0], a.p[2], t, { expr: "shock", prop: "out", noBlob: a.p[1] > 0.2 }, [], a.p[1]);
  else putSide(cam, out, W_DADO, a.p[0], a.p[2], t, [0, 1], { mode: "march", phase: (t * 3.6) % 1, stride: 1.5, stomp: 1.3, expr: "stern" });
  puff(out, t, 30.0, a.p[0], 0.3, a.p[2], 1.2, 0.6);
  icon(out, "❗", t, 29.6, 30.6, c.p[0], 2.2, c.p[2] + 1.0, 0.5);
  // the "drivers" out of the jam, waving in sync
  const wave = 0.5 + 0.5 * Math.sin(t * 8);
  for (const [k, x, z] of [[0, 157.6, 4.7], [1, 160.2, 5.2], [3, 163.2, 4.8]] as const) extra(cam, out, k, x, z, t, { wave, look: -0.6 });
};
const ROWS: [number, number[]][] = [[111, [97.6, 98.8, 100, 101.2, 102.4]], [113.4, [96.2, 97.6, 99.2, 100.8, 102.4, 103.8]], [116.2, [95.4, 97.4, 99.4, 101.4, 103.4, 105.2]]];
const BEATS = [35.5, 36.0, 36.34, 36.78, 37.1];
const ARMS: [V3, V3][] = (() => {
  const [bx, , bz] = FB, out: [V3, V3][] = [];
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const o of [-1.2, 0, 1.2])
    out.push([[bx + dx * 15 + dz * o, 0, bz + dz * 15 + dx * o], [bx + dx * 4.2 + dz * o, 0, bz + dz * 4.2 + dx * o]]);
  return out;
})();
const CORNERS: V3[] = [[95, 0, 85], [125, 0, 85], [95, 0, 115], [125, 0, 115]];
const forest = (f: number, t: number, cam: CamInfo, out: Stage) => {
  if (f < 1050) {
    const x = trailX(t), stop = t > 33.85;
    if (!stop) putSide(cam, out, W_DADO, x, 100, t, [1, 0], { mode: "march", phase: (t * 3.4) % 1, stride: 1.4, stomp: 1.3, expr: "stern" });
    else put(cam, out, W_DADO, x, 100, t, { expr: "shock", prop: "out", tilt: tremble(t, 0.8) }, [33.9]);
    const up = smooth((t - 33.68) / 0.22), sync = t > 34.24;
    if (up > 0.01) ROWS.forEach(([rx, zs], r) => zs.forEach((z, k) =>
      extra(cam, out, r * 3 + k, rx + 0.4 * ((k + r) % 2), z, t, { prop: sync ? "out" : null, tilt: sync ? 4 * Math.sin((t - 34.24) * 10) : 0, noBlob: up < 0.9 }, -1.9 * (1 - up))));
    burst(out, t, 33.68, 112, 1.4, 100, 3.2, "#fff3b0", 0.35);
    icon(out, "😱", t, 33.9, 35.0, x - 0.1, 2.35, 99.9, 0.42);
    return;
  }
  const [bx, , bz] = FB;
  put(cam, out, W_DADO, bx, bz, t, { expr: t < 37.8 ? "nervous" : "shock", look: 0.7 * Math.sin(t * 2.3), prop: t > 37.8 ? "out" : null }, [37.8]);
  fxAt(out, "pieceK", 128, 128, (p) => fxPiece(p, "#ffd23a"), bx, 0.05, bz, 1.4, 1.4, 0, { flat: true });
  // pieces: hop one cell in unison on every beat
  let n = 0; while (n < BEATS.length && t >= BEATS[n]) n++;
  const fr = n > 0 && n <= BEATS.length ? clamp01((t - BEATS[n - 1]) / 0.25) : 1;
  const k = n === 0 ? 0 : (n - 1 + smooth(fr)) / BEATS.length, hop = n > 0 && fr < 1 ? 0.6 * Math.sin(Math.PI * fr) : 0;
  const pop = smooth((t - 35.0) / 0.25);
  ARMS.forEach(([a, b], i) => {
    const x = a[0] + (b[0] - a[0]) * k, z = a[2] + (b[2] - a[2]) * k;
    extra(cam, out, i, x, z, t, { prop: n > 0 ? "out" : null, noBlob: true }, hop - 1.9 * (1 - pop));
    if (pop > 0.5) fxAt(out, "pieceW", 128, 128, (p) => fxPiece(p, "#f4f1ea"), x, 0.05 + hop * 0.0, z, 1.1, 1.1, 0, { flat: true });
  });
  CORNERS.forEach((p, i) => {
    extra(cam, out, i + 3, p[0], p[2], t, { prop: "out", noBlob: true }, -1.9 * (1 - pop));
    if (pop > 0.5) fxAt(out, "pieceD", 128, 128, (pp) => fxPiece(pp, "#3a3d4a"), p[0], 0.05, p[2], 1.1, 1.1, 0, { flat: true });
  });
  const ck = q(smooth((t - 37.82) / 0.5), 8);
  if (ck > 0.01) fxAt(out, `checker${ck}`, 512, 512, (p) => { p.g.globalAlpha = ck; fxChecker(p); p.g.globalAlpha = 1; }, bx, 0.035, bz, 31, 31, 0, { flat: true, soft: true });
  icon(out, "🎮", t, 38.34, 40.3, bx, 6.0, bz, 3.0);
  icon(out, "📡", t, 38.9, 40.3, bx - 6, 4.5, bz - 5, 1.6);
  icon(out, "📡", t, 39.05, 40.3, bx + 6, 4.5, bz + 5, 1.6);
};
const CHASERS: [number, number][] = [[-1.5, -5.2], [1.4, -5.8], [0.1, -7.0], [-2.4, -8.2], [2.3, -8.6], [-0.8, -9.6]];
const chasers = (cam: CamInfo, out: Stage, t: number, z: number, run = true) => CHASERS.forEach(([dx, dz], i) => {
  extra(cam, out, i, 110 + dx, z + dz, t, { mode: run ? "march" : "stand", phase: (t * 3.4 + 0.5) % 1 });
  torch(out, 110 + dx, z + dz, t);
});
const chase = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const z = northZ(t), stopped = t > 42.1 && t < 43.9;
  put(cam, out, W_DADO, 110, z, t, { back: f >= 1262 && f < 1320, mode: stopped ? "stand" : "march", phase: (t * 3.6) % 1, expr: stopped ? "shock" : t > 44.3 ? "shock" : "nervous",
    headTilt: stopped ? -6 : 0, tilt: stopped ? 0 : tremble(t, 0.6), prop: t > 44.5 && t < 45.4 ? "out" : null }, [42.15, 44.4]);
  if (f < 1262 || f >= 1320) chasers(cam, out, t, f >= 1320 && f < 1420 ? z - 2 : z, true);
  if (f >= 1320 && f < 1420) TOWERS.forEach((p, i) => burst(out, t, towerOn(i), p[0], TOWER_H + 1.6, p[2], 9, "#fff3b0", 0.35));
  if (f >= 1420) {
    icon(out, "🎥", t, 48.0, 48.7, 106.6, 5.4, z - 4.5, 0.9);
    mult(out, "● REC", t, 48.22, 48.7, 113.0, 6.3, z - 3.4, 1.6, RED);
  }
};
const sea = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const z = beachZ(t), wet = smooth((z - shoreZAt(110) + 0.3) / 1.6), still = t > 52.9;
  put(cam, out, W_DADO, 110, z, t, { back: true, mode: still ? "stand" : "march", phase: (t * (t > 51.8 ? 2.4 : 3.6)) % 1, noBlob: wet > 0.3 }, [], (z < 190 ? 0 : 0.015) - 0.42 * wet);
  if (wet > 0.05) { const u = q((t * 2.2) % 1, 12); fxAt(out, `splash${u}`, 800, 800, (p) => fxSplash(p, u), 110, 0.15, z + 0.3, 1.8, 1.8, 0, { soft: true }); }
  chasers(cam, out, t, Math.min(z, 186) - 1, false);
};
export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = ALL[id - 1], f = Math.round(t * FPS);
  LNAME = s.light;
  findSun(cam, SUN);
  const fn = { home, cast, drive, abandon, forest, chase, sea }[s.place];
  if (fn) fn(f, t, cam, out);
  return out;
};
export { FPS, INK };
