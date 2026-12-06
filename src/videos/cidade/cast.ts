// Our cast as lit flat sprites in the 3D world. Each frame every character asks for a drawing (a key + a draw call);
// the pool keeps one canvas per distinct drawing, so soldiers marching in step share canvases (7 head shapes x 4
// outfits). Characters are yaw-only billboards shaded by cardShade() (scene tint, bright floor, side gradient toward
// the sun, painted crescent in the drawing); standing ones get a soft multiply contact blob. Effects are unlit cards.
// Cards, effects and blobs live on the NOINK layer so the world ink pass never outlines their quads.
import * as THREE from "three";
import {
  Pen, bodyFront, bodySide, fxBurst, fxStars, fxCreak, fxShadow, fxContact, fxPuff, SKINS, INK,
  Outfit, Expr, FrontOpts, SideOpts, Prop,
} from "./toon";
import { FPS, ALL, smooth, clamp01, V3, DOOR_H, D_SIDE, SPOT_AT, SPOT_T, N_BETO, N_VO, N_PIPA, BLOCK, SET_X, SET_L, SET_R, BLD_Z, DOOR, S_DOOR, S_IN, SCREEN, TVCAMS, CRATES, dadoCar, CarPose } from "./story";
import { fxDigits, GREEN } from "./props";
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
const DADO_Y = 0.12; // sidewalk top
const inCar = (cam: CamInfo, out: Stage, c: CarPose, t: number, a: Act) => {
  const x = c.p[0] - 0.36 * Math.cos(c.yaw), z = c.p[2] + 0.36 * Math.sin(c.yaw);
  put(cam, out, W_DADO, x, z, t, { ...a, noBlob: true }, [], -0.48);
};
const sweat = (out: Stage, t: number, x: number, y: number, z: number, s = 0.5) =>
  fxAt(out, `sweat${q((t * 1.4 + x) % 1, 15)}`, 300, 300, (p) => fxSweat(p, q((t * 1.4 + x) % 1, 15)), x, y, z, s, s);
const walkTo = (a: V3, b: V3, t: number, t0: number, t1: number): V3 => { const u = smooth((t - t0) / (t1 - t0)); return [a[0] + (b[0] - a[0]) * u, 0, a[2] + (b[2] - a[2]) * u]; };

// ---- the shots ----
const home = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const [sx, , sz] = D_SIDE;
  const p = walkTo(DOOR_H, [1.6, 0, 4.3], t, 0.4, 3.1), walking = t > 0.4 && t < 3.1, hit = t > SPOT_T[1];
  put(cam, out, W_DADO, p[0], p[2], t, { mode: walking ? "march" : "stand", phase: (t * 1.9) % 1, expr: hit ? (t > 6.6 ? "nervous" : "shock") : "smile", prop: hit && t < 6.6 ? "out" : null,
    tilt: hit ? tremble(t, 0.8) : 0, look: hit ? 0.6 : 0.2 }, [SPOT_T[1] + 0.05, 6.6], DADO_Y);
  put(cam, out, W_MAE, -1.3, 7.7, t, { expr: hit ? "shock" : "smile", wave: !hit && t < 3.4 ? 0.5 + 0.5 * Math.sin(t * 9) : undefined, prop: hit ? "out" : null, look: 0.4 }, [SPOT_T[1] + 0.1], DADO_Y);
  mult(out, "07:00", t, 1.1, 4.4, 1.6, 3.2, 6.6, 1.8, GREEN);
  burst(out, t, SPOT_T[1], SPOT_AT[0], 0.7, SPOT_AT[2], 2.6, "#fff3b0", 0.4);
  burst(out, t, SPOT_T[1] + 0.08, SPOT_AT[0], 0.5, SPOT_AT[2], 1.8, "#ffd23a", 0.35);
  puff(out, t, SPOT_T[1], SPOT_AT[0] - 0.4, 0.4, SPOT_AT[2] - 0.6, 2.0, 0.9);
  icon(out, "❗", t, 5.6, 7.9, 1.6, 2.35, 4.2, 0.5);
  if (f >= 168) icon(out, "🎬", t, 6.3, 7.9, SPOT_AT[0] + 0.2, 1.35, SPOT_AT[2] - 0.2, 0.5);
};
const DETAILS: [string, number, V3, number][] = [
  ["🎤", 9.8, [-0.9, 3.95, 5.6], 0.42], ["🎥", 10.15, [2.8, 1.3, 6.8], 0.5], ["💡", 10.5, [-2.2, 4.3, 5.2], 0.45],
  ["🎬", 10.85, [1.9, 3.2, 7.9], 0.5], ["📷", 11.2, [-0.5, 5.1, 7.9], 0.5],
  ["🎤", 13.4, [-10, 4.4, 7.4], 0.9], ["🎥", 13.7, [8.0, 2.0, 7.2], 0.9], ["💡", 14.0, [-14, 4.4, 5.0], 0.9], ["📷", 14.3, [12, 5.0, 7.9], 0.9],
];
const street = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const [sx, , sz] = D_SIDE, eyes = t > 12.55 && t < 13.3;
  put(cam, out, W_DADO, sx, sz, t, { expr: eyes ? "shock" : "stern", look: eyes ? 0 : 0.65 * Math.sin(t * 1.7), headTilt: 3 * Math.sin(t * 1.1) }, [12.55, 13.3], DADO_Y);
  put(cam, out, W_MAE, -1.3, 7.7, t, { expr: "smile", look: 0.3 }, [], DADO_Y);
  for (const [e, t0, p, sz2] of DETAILS) {
    if (f < 392 && t0 > 13) continue;
    icon(out, e, t, t0, 16.3, p[0], p[1], p[2], sz2);
    burst(out, t, t0, p[0], p[1], p[2] - 0.1, sz2 * 2.2, "#fff3b0", 0.35);
  }
  icon(out, "👀", t, 12.5, 15.0, sx + 0.05, 2.35, sz - 0.1, f < 392 ? 0.5 : 0.8);
};
const loop = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const [sx, , sz] = D_SIDE;
  if (f < 612) {
    const T0 = 16.45, per = 1.3, k = Math.floor((t - T0) / per), u = t - T0 - k * per, on = t > T0 && u < 1.0, t0 = T0 + k * per;
    const wave = on ? 0.5 + 0.5 * Math.sin((u / 1.0) * Math.PI * 4) : undefined;
    for (const [w, p, y] of [[W_BETO, N_BETO, 2.55], [W_VO, N_VO, 2.4], [W_PIPA, N_PIPA, 2.0]] as const) {
      put(cam, out, w, p[0], p[2], t, { expr: on ? "grin" : "smile", wave, look: 0.5 }, [], DADO_Y);
      if (k >= 0) say(out, "BOM DIA!", t, t0, t0 + 1.0, p[0] + 0.1, y + 0.15, p[2] - 0.2, 1.5);
    }
    put(cam, out, W_DADO, sx, sz, t, { expr: t > 17.7 ? "nervous" : "stern", look: -0.7 }, [17.7], DADO_Y);
    icon(out, "🔁", t, 17.75, 20.4, -2.2, 3.25, 4.9, 0.55);
  } else if (f < 718) {
    icon(out, "🔁", t, 21.3, 24.0, BLOCK[0], 7, BLOCK[2], 5.5);
  } else {
    const k = life(t, 23.95, 29.3);
    put(cam, out, W_DADO, sx, sz, t, { expr: t > 24.5 ? "pained" : "stern", look: 0.1, headTilt: t > 24.5 ? -4 : 0, tilt: t > 24.5 ? 1.5 * Math.sin(t * 13) : 0 }, [24.5], DADO_Y);
    put(cam, out, W_VO, -2.1, 5.0, t, { expr: "smile", look: 0.4 }, [], DADO_Y);
    put(cam, out, W_BETO, 3.1, 4.8, t, { expr: "grin", look: -0.4 }, [], DADO_Y);
    if (k > 0.02) fxAt(out, "raincloud", 600, 300, fxRainCloud, sx, 3.35 + 0.04 * Math.sin(t * 2), sz, 2.0 * k, 1.0 * k);
    if (t > 24.2) {
      const u = q((t * 1.6) % 1, 12);
      fxAt(out, `rain${u}`, 300, 600, (p) => fxRain(p, u), sx, 1.75, sz - 0.05, 1.6, 3.0, 0, { soft: true });
      const pk = smooth((t - 24.3) / 1.5);
      fxAt(out, "puddle", 256, 128, fxPuddle, sx, DADO_Y + 0.02, sz, 1.4 * pk + 0.05, 0.9 * pk + 0.05, 0, { flat: true, soft: true });
    }
    icon(out, "☀️", t, 27.1, 29.3, -2.1, 2.55, 5.0, 0.45);
    icon(out, "☀️", t, 27.4, 29.3, 3.1, 2.7, 4.8, 0.45);
  }
};
const drive = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const c = dadoCar(t);
  if (f < 930) {
    if (t < 29.95) {
      const p = walkTo([3.4, 0, 4.3], [4.7, 0, 3.1], t, 29.3, 29.85);
      put(cam, out, W_DADO, p[0], p[2], t, { mode: t > 29.3 && t < 29.85 ? "march" : "stand", phase: (t * 2.2) % 1, expr: "stern", look: 0.3 }, [], p[2] > 3.5 ? DADO_Y : 0);
    } else inCar(cam, out, c, t, { expr: "stern", look: 0.4 });
    puff(out, t, 30.3, c.p[0] - 1.9, 0.35, c.p[2], 1.0, 0.6);
  } else if (f < 1000) {
    inCar(cam, out, c, t, { expr: "nervous", look: -0.3 });
    icon(out, "❓", t, 31.9, 33.4, c.p[0], 2.2, c.p[2], 0.9);
  } else if (f < 1074) {
    inCar(cam, out, c, t, { back: true, expr: "neutral" });
    // BETO + TUTA run across the road with a flat
    const u = clamp01((t - 33.9) / 1.6), rx = SET_L + 1.2 + (SET_R - SET_L - 2.4) * u, rz = -21;
    if (t > 33.9 && t < 35.6) {
      putSide(cam, out, W_BETO, rx - 1.1, rz, t, [1, 0], { mode: "march", phase: (t * 3.4) % 1, stride: 1.4, stomp: 1.3, expr: "nervous" });
      putSide(cam, out, W_TUTA, rx + 1.1, rz, t, [1, 0], { mode: "march", phase: (t * 3.4 + 0.5) % 1, stride: 1.3, stomp: 1.3, expr: "nervous" });
      fxAt(out, "flatcard", 600, 440, fxFlatCard, rx, 1.45, rz + 0.15, 2.7, 1.98, 0, { wallYaw: 0 });
      sweat(out, t, rx - 1.1, 2.3, rz, 0.45); sweat(out, t, rx + 1.1, 1.9, rz, 0.4);
    }
    const pz = -11 - 3.4 * (t - 33.33);
    put(cam, out, W_PIPA, SET_L + 1.8, pz, t, { back: true, mode: "march", phase: (t * 3.4) % 1, prop: ["box", 1] }, [], DADO_Y);
    put(cam, out, W_VO, SET_R - 1.6, -15.6, t, { expr: "nervous", prop: "out", look: -0.4, tilt: 3 * Math.sin(t * 9) }, [], DADO_Y);
    sweat(out, t, SET_R - 1.6, 2.2, -15.6, 0.45);
  } else {
    // behind the right-hand flats: MÃE + VÓ push one up, BETO + TUTA race to the last one
    const k29 = clamp01((t - 37.0) / 0.5);
    put(cam, out, W_MAE, SET_R + 1.6 - 0.9 * k29, -27.6, t, { expr: t > 37.6 ? "relief" : "nervous", prop: t < 37.6 ? "out" : null, tilt: t < 37.0 ? 4 * Math.sin(t * 11) : 0, look: -0.5 }, [37.6]);
    put(cam, out, W_VO, SET_R + 1.7 - 0.9 * k29, -30.4, t, { expr: t > 37.6 ? "relief" : "nervous", prop: t < 37.6 ? "out" : null, tilt: t < 37.0 ? 4 * Math.sin(t * 12 + 1) : 0, look: -0.5 }, [37.6]);
    if (t < 37.6) { sweat(out, t, SET_R + 1.6 - 0.9 * k29, 2.3, -27.6); sweat(out, t, SET_R + 1.7 - 0.9 * k29, 2.2, -30.4); }
    const ru = clamp01((t - 37.6) / 1.4), rz = -24 - 9.5 * ru;
    if (t < 39.0) {
      putSide(cam, out, W_BETO, SET_R + 2.4, rz, t, [0, -1], { mode: ru > 0 && ru < 1 ? "march" : "stand", phase: (t * 3.4) % 1, stride: 1.4, stomp: 1.3, expr: "nervous" });
      putSide(cam, out, W_TUTA, SET_R + 3.3, rz + 0.8, t, [0, -1], { mode: ru > 0 && ru < 1 ? "march" : "stand", phase: (t * 3.4 + 0.5) % 1, stride: 1.3, stomp: 1.3, expr: "nervous" });
    } else {
      const k36 = clamp01((t - 39.6) / 0.5);
      for (const [w, z, dz] of [[W_BETO, -34.4, 0], [W_TUTA, -37.4, 1]] as const) {
        put(cam, out, w, SET_R + 1.7 - 0.9 * k36, z, t, { expr: t > 39.9 ? "relief_open" : "nervous", prop: t < 39.9 ? "out" : null, tilt: t < 39.6 ? 4 * Math.sin(t * 11 + dz) : 0, look: -0.5 }, [39.9]);
        if (t < 39.9) sweat(out, t, SET_R + 1.7 - 0.9 * k36, 2.2, z);
      }
    }
    const pz = -40 + 4.0 * (t - 35.8);
    put(cam, out, W_PIPA, SET_R + 4.6, pz, t, { mode: "march", phase: (t * 3.4) % 1, prop: ["box", 1], expr: "nervous" });
    puff(out, t, 37.5, SET_R + 0.4, 0.3, -29, 2.0, 0.7);
    puff(out, t, 40.1, SET_R + 0.4, 0.3, -36, 2.4, 0.7);
    burst(out, t, 40.1, SET_R + 0.2, 1.2, -36, 2.0, "#fff3b0", 0.35);
    icon(out, "😅", t, 40.0, 40.4, SET_R + 1.2, 2.5, -35.9, 0.55);
  }
};
const door = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const a: V3 = [38.7, 0, -38.0], b: V3 = [DOOR[0] + 0.05, 0, BLD_Z + 0.75];
  const p = walkTo(a, b, t, 40.4, 42.3), walking = t > 40.4 && t < 42.3;
  put(cam, out, W_DADO, p[0], p[2], t, { back: true, mode: walking ? "march" : "stand", phase: (t * 1.9) % 1, prop: t > 42.55 && t < 43.4 ? "knob" : null }, [], p[2] < -43 ? DADO_Y : 0);
  if (f >= 1278) {
    icon(out, "🔑", t, 42.6, 43.4, DOOR[0] + 0.6, 1.45, BLD_Z + 0.3, 0.32);
    burst(out, t, 43.02, DOOR[0] + 0.55, 1.05, BLD_Z + 0.2, 0.9, "#fff3b0", 0.3);
    icon(out, "❗", t, 43.6, 44.8, p[0] - 0.1, 2.3, p[2], 0.42);
  }
};
const studio = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const [sx, , sz] = S_DOOR;
  // the crew: crouched behind the cases, they pop up on "técnicos"
  const crew: [Who, number, number, number][] = [[W_BETO, CRATES[0][0], CRATES[0][2] - 0.75, 47.46], [W_TUTA, CRATES[1][0], CRATES[1][2] - 0.7, 47.6],
    [W_VO, CRATES[2][0], CRATES[2][2] - 0.7, 47.75], [W_MAE, 602.9, -2.0, 47.9], [W_PIPA, 597.0, -1.8, 47.65]];
  for (const [w, x, z, t0] of crew) {
    const up = smooth((t - t0) / 0.3);
    if (up <= 0.02 && f < 1468) continue;
    put(cam, out, w, x, z, t, { expr: t > t0 + 0.4 ? "nervous" : "shock", prop: t < t0 + 1.2 ? "out" : null, look: 0.2 * Math.sin(x), tilt: 2 * Math.sin(t * 7 + x) }, [t0 + 0.4], -1.6 * (1 - up));
  }
  if (f < 1392) {
    put(cam, out, W_DADO, sx, sz, t, { expr: "shock", prop: "out", tilt: tremble(t, 1.0), look: 0 }, [], 0);
    for (const [k, p] of TVCAMS.slice(0, 2).entries()) burst(out, t, 45.76 + 0.08 * k, p[0], 1.85, p[2] + 0.2, 0.5, "#ff6a6a", 0.3);
    icon(out, "❗", t, 45.0, 46.4, sx + 0.5, 2.25, sz, 0.32);
  } else if (f < 1468) {
    icon(out, "😱", t, 47.5, 48.9, 599.8, 2.9, -0.6, 0.5);
  } else {
    put(cam, out, W_DADO, S_IN[0], S_IN[2], t, { back: true, expr: "shock" }, [], 0);
    icon(out, "💓", t, 50.9, 52.0, S_IN[0] - 0.45, 1.6, S_IN[2] - 0.3, 0.35);
    icon(out, "🌍", t, 52.45, 56, SCREEN[0] + 1.3, SCREEN[1] + 2.4, SCREEN[2] + 0.5, 1.5);
  }
};
export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = ALL[id - 1], f = Math.round(t * FPS);
  LNAME = s.light;
  findSun(cam, SUN);
  const fn = { home, street, loop, drive, door, studio }[s.place];
  if (fn) fn(f, t, cam, out);
  return out;
};
export { FPS, INK };
