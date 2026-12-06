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
import { FPS, ALL, smooth, clamp01, V3, WALL_Z, DOOR_X, LAND_Y, SPK, LENS, PZ, RM, CLOUDS, RIGS, RIG_H, IMPACT, boatAt, dadoAt, doorOpen, waveY } from "./story";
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
  scale?: number; mirror?: boolean; yaw?: number; geo?: "body" | "swing" | "pup"; roll?: number; pitch?: number; size?: [number, number, number];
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
type Act = { expr?: Expr; prop?: Prop; mode?: FrontOpts["mode"]; phase?: number; look?: number; tilt?: number; headTilt?: number; blink?: number; facing?: -1 | 0 | 1; back?: boolean; lift?: number; wave?: number; roll?: number; pitch?: number; noBlob?: boolean; scale?: number };
/** one character standing / walking at (x, z), drawn front-on (billboard) with blinks, plus the contact shadow */
const put = (cam: CamInfo, out: Stage, who: Who, x: number, z: number, t: number, a: Act, swaps: number[] = [], y = 0) => {
  const lid = a.blink ?? lidAt(t, who.i, swaps);
  const pl = person(cam, who, x, y, z, { side: false, mirror: false }, { mode: a.mode ?? "stand", expr: a.expr ?? "neutral", prop: a.prop ?? null, phase: a.phase ?? 0,
    look: a.look ?? 0, tilt: a.tilt ?? 0, headTilt: a.headTilt ?? 0, blink: lid, facing: a.facing ?? 0, back: a.back, lift: a.lift ?? 60, wave: a.wave }, {}, a.scale ?? 1);
  if (a.roll) pl.roll = a.roll;
  if (a.pitch) pl.pitch = a.pitch;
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
// ---- crossing effects ----
/** side view at height y (catwalk, stairs) */
const putSideY = (cam: CamInfo, out: Stage, who: Who, x: number, y: number, z: number, t: number, dir: [number, number], a: SAct, swaps: number[] = []) => {
  const mirror = dir[0] * cam.right.x + dir[1] * cam.right.z < 0;
  const lid = a.blink ?? lidAt(t, who.i, swaps);
  out.places.push(person(cam, who, x, y, z, { side: true, mirror }, {}, { mode: a.mode ?? "stand", phase: a.phase ?? 0, pose: a.pose ?? 0, stride: a.stride ?? 1, stomp: a.stomp ?? 1, expr: a.expr ?? "neutral", blink: lid }));
  if (!a.noBlob) blob(out, x, y, z);
};
/** lightning bolt, 300 x 600 */
const fxBolt = (p: Pen, seed: number) => {
  const pts: [number, number][] = [[150 + 40 * (hh(seed, 1) - 0.5), 10]];
  for (let i = 1; i <= 7; i++) pts.push([150 + 150 * (hh(seed, i + 2) - 0.5), 10 + i * 82]);
  const g = p.g; g.lineCap = "round"; g.lineJoin = "round";
  const path = () => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); };
  path(); g.strokeStyle = INK; g.lineWidth = 34; g.stroke();
  path(); g.strokeStyle = "#fff6a8"; g.lineWidth = 20; g.stroke();
  path(); g.strokeStyle = "#ffffff"; g.lineWidth = 8; g.stroke();
};
/** the live broadcast on the TV: a little boat in a stormy sea + AO VIVO badge, 640 x 360 (u loops) */
const fxTV = (p: Pen, u: number) => {
  const g = p.g;
  const sky = g.createLinearGradient(0, 0, 0, 360); sky.addColorStop(0, "#1a2142"); sky.addColorStop(1, "#3a4f7a");
  g.fillStyle = sky; g.fillRect(0, 0, 640, 360);
  g.fillStyle = "#5d6884"; for (const [x, y, r] of [[120, 60, 70], [230, 50, 80], [420, 70, 90], [540, 55, 70]]) { g.beginPath(); g.ellipse(x, y, r, r * 0.55, 0, 0, 7); g.fill(); }
  g.strokeStyle = "rgba(170,200,255,.6)"; g.lineWidth = 3; for (let i = 0; i < 30; i++) { const x = (i * 53 + u * 40) % 640, y = 90 + ((i * 37 + u * 300) % 160); g.beginPath(); g.moveTo(x, y); g.lineTo(x - 6, y + 22); g.stroke(); }
  const a = 0.18 * Math.sin(u * Math.PI * 2), sy = 250 + 10 * Math.sin(u * Math.PI * 2);
  g.fillStyle = "#1f5f9a"; g.beginPath(); g.moveTo(0, 260); for (let x = 0; x <= 640; x += 20) g.lineTo(x, 252 + 14 * Math.sin(x * 0.03 + u * 6.28)); g.lineTo(640, 360); g.lineTo(0, 360); g.fill();
  g.save(); g.translate(320, sy); g.rotate(a);
  g.fillStyle = "#f4f1ea"; g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.moveTo(-70, -10); g.lineTo(70, -10); g.lineTo(45, 20); g.lineTo(-50, 20); g.closePath(); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(0, -12); g.lineTo(0, -120); g.stroke();
  g.fillStyle = "#fffaf0"; g.beginPath(); g.moveTo(4, -112); g.lineTo(4, -18); g.lineTo(60, -18); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = "#ff8a1c"; g.beginPath(); g.arc(-22, -30, 12, 0, 7); g.fill(); g.stroke();
  g.restore();
  g.fillStyle = "#d8232f"; g.beginPath(); g.roundRect(20, 18, 170, 48, 10); g.fill();
  g.fillStyle = "#ffffff"; g.font = "900 32px Inter, Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("AO VIVO", 105, 43);
};
/** wide speech bubble that fits its text, 1000 x 320 */
const fxSayW = (p: Pen, txt: string) => {
  const g = p.g;
  g.fillStyle = INK; g.beginPath(); g.roundRect(12, 12, 976, 220, 80); g.fill(); g.beginPath(); g.moveTo(440, 220); g.lineTo(500, 312); g.lineTo(580, 220); g.fill();
  g.fillStyle = "#ffffff"; g.beginPath(); g.roundRect(28, 28, 944, 188, 66); g.fill(); g.beginPath(); g.moveTo(458, 210); g.lineTo(500, 282); g.lineTo(560, 210); g.fill();
  let fs = 92; g.font = `900 ${fs}px Inter, Arial`;
  while (g.measureText(txt).width > 880 && fs > 30) { fs -= 4; g.font = `900 ${fs}px Inter, Arial`; }
  g.fillStyle = INK; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(txt, 500, 124);
};
const sayW = (out: Stage, txt: string, t: number, t0: number, t1: number, x: number, y: number, z: number, w: number) => {
  const k = life(t, t0, t1);
  if (k > 0.02) fxAt(out, `sayW${txt}`, 1000, 320, (p) => fxSayW(p, txt), x, y + 0.04 * Math.sin(t * 3), z, w * k, w * 0.32 * k);
};
/** sound-wave arcs coming out of a horn, 400 x 400 (u loops) */
const fxWaves = (p: Pen, u: number) => {
  const g = p.g; g.lineCap = "round";
  for (let k = 0; k < 3; k++) {
    const v = (u + k / 3) % 1, r = 50 + 140 * v;
    g.strokeStyle = INK; g.lineWidth = 22 * (1 - v) + 8; g.beginPath(); g.arc(200, 140, r, 0.35 * Math.PI, 0.65 * Math.PI); g.stroke();
    g.strokeStyle = "#ffd23a"; g.lineWidth = 12 * (1 - v) + 3; g.beginPath(); g.arc(200, 140, r, 0.35 * Math.PI, 0.65 * Math.PI); g.stroke();
  }
};
/** a crack in the painted wall, 400 x 400 */
const fxCrack = (p: Pen) => {
  const g = p.g; g.lineCap = "round"; g.lineJoin = "round";
  for (const [a, l] of [[0.2, 170], [1.3, 140], [2.4, 180], [3.4, 120], [4.4, 175], [5.4, 150]] as const) {
    g.strokeStyle = INK; g.lineWidth = 12; g.beginPath(); g.moveTo(200, 200);
    g.lineTo(200 + Math.cos(a) * l * 0.5 + 14, 200 + Math.sin(a) * l * 0.5); g.lineTo(200 + Math.cos(a + 0.15) * l, 200 + Math.sin(a + 0.15) * l); g.stroke();
  }
  p.ell(200, 200, 40, 32, "#3a4f7a", 10);
};
const glowAt = (out: Stage, x: number, y: number, z: number, s: number) => fxAt(out, "glow", 128, 128, fxGlow, x, y, z, s, s, 0, { soft: true });
const fxGlow = (p: Pen) => {
  const g = p.g, gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,255,250,1)"); gr.addColorStop(0.35, "rgba(255,250,225,.7)"); gr.addColorStop(1, "rgba(255,245,210,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
};
const splashAt = (out: Stage, t: number, period: number, x: number, y: number, z: number, s: number) => {
  const u = q(((t / period) % 1), 15);
  fxAt(out, `splash${u}`, 800, 800, (p) => fxSplash(p, u), x, y, z, s, s, 0, { soft: true });
};
/** DADO wherever the story has him (boat, catwalk, stairs, landing), with a pose for this moment */
const dado = (cam: CamInfo, out: Stage, t: number, a: Act & { back?: boolean }, swaps: number[] = []) => {
  const d = dadoAt(t), b = boatAt(t);
  if (d.mode === "walk" || d.mode === "climb") {
    putSideY(cam, out, W_DADO, d.p[0], d.p[1], d.p[2], t, [1, 0], { mode: "march", phase: (t * (d.mode === "climb" ? 2.0 : 2.6)) % 1, stride: d.mode === "climb" ? 0.8 : 1.2, stomp: 1.1, expr: a.expr ?? "stern", noBlob: d.mode === "climb" });
    return d;
  }
  if (d.mode === "in") { put(cam, out, W_DADO, d.p[0], d.p[2], t, { ...a, back: true, mode: "march", phase: (t * 2.4) % 1, noBlob: true }, swaps, d.p[1]); return d; }
  put(cam, out, W_DADO, d.p[0], d.p[2], t, { ...a, roll: d.mode === "boat" ? b.roll : a.roll, noBlob: a.noBlob ?? d.mode !== "stand" }, swaps, d.p[1]);
  return d;
};

// ---- the shots ----
const BOLTS: [number, number][] = [[178, 0], [205, 2], [238, 4], [290, 1]];
const storm = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const b = boatAt(t), z = b.p[2];
  dado(cam, out, t, { expr: t < 5.94 ? "stern" : t < 7.9 ? "nervous" : "stern", prop: t > 7.9 ? "fists" : null, tilt: t > 5.94 ? tremble(t, 0.6) : 0, look: 0.3 * Math.sin(t * 0.9), noBlob: true }, [5.94, 7.9]);
  const u = q((t * 2.2) % 1, 12);
  CLOUDS.forEach(([c, w], i) => {
    fxAt(out, "rainCloud", 600, 300, fxRainCloud, c[0], c[1], c[2], w, w / 2, 0.03 * Math.sin(t * 0.7 + i));
    fxAt(out, `rain${u}`, 300, 600, (p) => fxRain(p, u), c[0], c[1] / 2 - 0.5, c[2], w * 0.7, c[1] - 1, 0, { soft: true });
  });
  for (const [dx, dz, s] of [[-2.2, 1.5, 3.2], [2.4, 0.5, 3.6], [0.6, 4.6, 3.0], [-1.4, -2.5, 3.4], [3.2, 3.2, 3.0]] as const)
    fxAt(out, `rain${u}`, 300, 600, (p) => fxRain(p, u), dx, 2.2, z + dz, s * 0.6, s * 1.6, 0, { soft: true });
  splashAt(out, t, 1.3, 0, b.p[1] + 0.3, z + 1.9, 2.2);
  for (const [f0, s] of BOLTS) if (f >= f0 && f < f0 + 6) { const [c, w] = CLOUDS[s]; fxAt(out, `bolt${s}`, 300, 600, (p) => fxBolt(p, s), c[0] + 0.2 * w, c[1] / 2, c[2] - 2, 3.5, c[1] - 1); }
  icon(out, "⛈️", t, 5.94, 7.7, 0, 9.5, z + 6, 3.2);
  if (f >= 170 && f < 236) RIGS.forEach((p, i) => burst(out, t, 5.94 + 0.1 * i, p[0], RIG_H + 1.6, p[2], 7, "#fff3b0", 0.35));
  mult(out, "VOLTE!", t, 8.96, 10.6, -0.7, 2.75, z - 1.6, 1.4, RED);
};
const VIEW: [Who, number, number, boolean][] = [[W_MAE, -0.75, 1.55, true], [W_PIPA, 0, 1.55, true], [W_VO, 0.75, 1.55, true], [W_BETO, -1.0, 2.75, false], [W_TUTA, 1.05, 2.75, false]];
const viewers = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const [x0] = RM, behind = f < 372;
  VIEW.forEach(([w, dx, dz, sit], k) => {
    put(cam, out, w, x0 + dx, dz, t, { mode: sit ? "sit" : "stand", back: behind, expr: t < 13.4 ? "nervous" : "shock", look: 0, blink: t > 13.4 ? 0 : undefined, noBlob: sit,
      prop: !sit && t > 13.4 ? "fists" : null, headTilt: 2 * Math.sin(t + k) }, [13.4], sit ? 0.18 : 0);
  });
  const u = q((t * 0.7) % 1, 24);
  fxAt(out, `tv${u}`, 640, 360, (p) => fxTV(p, u), x0, 1.27, -3.11, 2.12, 1.2, 0, { wallYaw: 0 });
  const n = Math.min(1, Math.max(0, (t - 10.56) / 1.7));
  mult(out, `${(0.1 + 2.3 * n).toFixed(1).replace(".", ",")} BI 👁`, t, 10.56, 15.4, x0 - 0.5, 2.25, -2.9, 1.2, GREEN);
  icon(out, "🌍", t, 12.16, 15.4, x0 + 1.5, 2.2, -2.9, 0.55);
  icon(out, "🤫", t, 13.62, 15.4, x0, 1.95, 1.4, 0.45);
};
const wall = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const b = boatAt(t), hit = t >= IMPACT;
  dado(cam, out, t, { expr: !hit ? "stern" : t < 19.6 ? "shock" : "dazed", prop: hit && t < 19.6 ? "out" : null, tilt: hit && t < 18.4 ? tremble(t, 1.2) : 0, look: t > 19.6 ? 0.6 * Math.sin(t * 1.7) : 0, noBlob: true }, [IMPACT, 19.6]);
  if (!hit && t > 15.0) splashAt(out, t, 0.7, 0, 0.3, b.p[2] + 2.0, 2.4);
  if (hit) fxAt(out, "crack", 400, 400, fxCrack, 0, 0.75, WALL_Z - 0.02, 1.5, 1.5, 0, { wallYaw: Math.PI });
  burst(out, t, IMPACT, 0, 1.0, WALL_Z - 0.3, 2.6, "#fff3b0", 0.4);
  if (t > IMPACT && t < IMPACT + 0.8) { const u = q((t - IMPACT) / 0.8, 24); fxAt(out, `splash${u}`, 800, 800, (p) => fxSplash(p, u), 0, 0.2, WALL_Z - 0.6, 3.2, 3.2, 0, { soft: true }); }
  icon(out, "💥", t, IMPACT, 18.8, 0.6, 2.4, WALL_Z - 0.5, 0.7);
  icon(out, "❓", t, 19.8, 22.6, -0.1, 2.75, b.p[2] - 0.3, 0.5);
  icon(out, "🖌️", t, 20.0, 22.6, 6, 8, WALL_Z - 1, f >= 588 ? 4 : 1.2);
};
const catwalk = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const atDoor = t > 31.6;
  dado(cam, out, t, { expr: t < 28.0 ? "stern" : t < 30.0 ? "neutral" : "stern", back: atDoor, prop: dadoAt(t).mode === "jump" ? "out" : null, look: t > 28 && t < 28.4 ? 0.6 : 0 }, [28.0]);
  puff(out, t, 23.6, 0, 1.45, WALL_Z - 0.8, 1.0, 0.6);
  icon(out, "👀", t, 28.24, 29.4, 8.6, 3.6, WALL_Z - 0.9, 0.5);
  burst(out, t, 30.04, DOOR_X, LAND_Y + 1.2, WALL_Z - 0.2, 2.4, "#fff3b0", 0.35);
  burst(out, t, 32.36, DOOR_X, LAND_Y + 1.95, WALL_Z - 0.15, 1.8, "#ffd23a", 0.35);
  icon(out, "🚪", t, 32.36, 33.7, DOOR_X + 1.15, LAND_Y + 2.3, WALL_Z - 0.4, 0.55);
};
const voice = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const k = smooth((t - 34.3) / 0.35) * (1 - smooth((t - 35.9) / 0.3)), close = f >= 1230;
  dado(cam, out, t, { back: !close, expr: close ? (t < 42.9 ? "nervous" : "stern") : "stern", prop: k > 0.02 ? ["reach", k, 0.05, 0] : null, look: close ? 0.4 * Math.sin(t * 1.4) : 0, headTilt: close ? 0 : -3 }, [42.9]);
  if (t > 35.78 && t < 43.7) SPK.forEach((p, i) => { const u = q((t * 1.6 + i * 0.5) % 1, 12); fxAt(out, `waves${u}`, 400, 400, (pp) => fxWaves(pp, u), p[0], p[1] - 0.75, p[2] - 0.6, 1.6, 1.6); });
  icon(out, "🔊", t, 35.82, 38.2, DOOR_X, 11.2, WALL_Z - 0.6, 0.9);
  if (!close) sayW(out, "O MUNDO LÁ FORA É CRUEL", t, 38.98, 41.0, DOOR_X, 11.5, WALL_Z - 0.9, 3.8);
  else sayW(out, "AQUI VOCÊ ESTÁ SEGURO", t, 41.04, 44.0, DOOR_X + 0.05, 8.4, PZ - 0.25, 1.35);
  if (close) icon(out, "🔒", t, 42.7, 44.0, DOOR_X + 0.55, 7.85, PZ - 0.2, 0.22);
};
const exit = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const bow = smooth((t - 49.46) / 0.22) * (1 - smooth((t - 50.2) / 0.25)), turned = t > 44.28;
  const expr: Expr = t < 47.86 ? "neutral" : bow > 0.3 ? "smile_closed" : "smile";
  dado(cam, out, t, { back: !turned || f >= 1535, expr, pitch: 0.55 * bow, headTilt: 4 * bow, look: 0 }, [44.28, 47.86, 49.46, 50.3]);
  if (f < 1535) {
    mult(out, "● REC", t, 44.04, 51.2, DOOR_X + 0.62, 8.42, PZ + 0.15, 0.6, RED);
    icon(out, "🎥", t, 45.9, 47.4, DOOR_X - 0.55, 8.3, PZ + 0.1, 0.3);
    icon(out, "😌", t, 48.14, 49.4, DOOR_X - 0.5, 8.25, PZ + 0.1, 0.28);
  }
  const o = doorOpen(t);
  if (o > 0.02) glowAt(out, DOOR_X, LAND_Y + 1.2, WALL_Z - 0.3, 3.2 * o + 0.6 * smooth((t - 52.2) / 0.8) * 4);
};
export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = ALL[id - 1], f = Math.round(t * FPS);
  LNAME = s.light;
  findSun(cam, SUN);
  const fn = { storm, viewers, wall, catwalk, voice, exit }[s.place];
  if (fn) fn(f, t, cam, out);
  return out;
};
export { FPS, INK };
