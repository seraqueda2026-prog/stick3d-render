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
import { FPS, ALL, smooth, clamp01, V3, Y_DADO, Y_TUTA, D2, BETO2, D3, TUTA3, KICK3, D4, PIPA4, TUTA4, D5, POST_L, D6, GOAL_Z, CURL, CURL_T, SEE, bez, ballAt, runZ5, dadoRun3 } from "./story";
import { fxDigits } from "./props";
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

// ---- football effects ----
/** glowing open-space disc, drawn flat (top-down), 256 x 256 */
const fxGap = (p: Pen) => {
  const g = p.g, gr = g.createRadialGradient(128, 128, 20, 128, 128, 126);
  gr.addColorStop(0, "rgba(120,255,150,.55)"); gr.addColorStop(0.7, "rgba(80,240,120,.35)"); gr.addColorStop(1, "rgba(80,240,120,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = "#eafff0"; g.lineWidth = 9; g.beginPath(); g.arc(128, 128, 92, 0, 7); g.stroke();
};
/** a glowing dot, 64 x 64 */
const fxDot = (p: Pen, col: string) => {
  const g = p.g;
  g.fillStyle = "#241726"; g.beginPath(); g.arc(32, 32, 27, 0, 7); g.fill();
  g.fillStyle = col; g.beginPath(); g.arc(32, 32, 20, 0, 7); g.fill();
  g.fillStyle = "rgba(255,255,255,.8)"; g.beginPath(); g.arc(26, 26, 7, 0, 7); g.fill();
};
/** force arrow with a label, 520 x 220 (points right) */
const fxArrow = (p: Pen, col: string, label: string) => {
  const g = p.g;
  const path = () => { g.beginPath(); g.moveTo(20, 130); g.lineTo(350, 130); g.lineTo(350, 80); g.lineTo(500, 150); g.lineTo(350, 220 - 10); g.lineTo(350, 170); g.lineTo(20, 170); g.closePath(); };
  path(); g.fillStyle = col; g.fill(); g.strokeStyle = "#241726"; g.lineWidth = 12; g.lineJoin = "round"; g.stroke();
  g.font = "900 96px Inter, Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 16; g.strokeText(label, 180, 62); g.fillStyle = "#ffffff"; g.fillText(label, 180, 62);
};
/** an angle: two rays and the arc, with the value, 420 x 420 */
const fxAngle = (p: Pen, label: string) => {
  const g = p.g; g.lineCap = "round";
  for (const [w, c] of [[22, "#241726"], [11, "#ffffff"]] as const) {
    g.strokeStyle = c; g.lineWidth = w;
    g.beginPath(); g.moveTo(40, 380); g.lineTo(400, 380); g.moveTo(40, 380); g.lineTo(40 + 330 * Math.cos(-0.65), 380 + 330 * Math.sin(-0.65)); g.stroke();
  }
  for (const [w, c] of [[20, "#241726"], [10, "#ffd23a"]] as const) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(40, 380, 170, -0.65, 0); g.stroke(); }
  g.font = "900 100px Inter, Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 16; g.strokeStyle = "#241726"; g.strokeText(label, 290, 300); g.fillStyle = "#ffd23a"; g.fillText(label, 290, 300);
};
/** a maths card (white chalk on a dark slate), 420 x 200 */
const fxMath = (p: Pen, txt: string) => {
  const g = p.g;
  g.fillStyle = "#241726"; g.beginPath(); g.roundRect(8, 8, 404, 184, 40); g.fill();
  g.fillStyle = "#2f4a3a"; g.beginPath(); g.roundRect(22, 22, 376, 156, 30); g.fill();
  g.font = `900 ${txt.length > 6 ? 70 : txt.length > 3 ? 92 : 118}px Inter, Arial`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#ffffff"; g.fillText(txt, 210, 104);
};
/** a target under the ball (flat), 256 x 256 */
const fxTarget = (p: Pen) => {
  const g = p.g;
  for (const [r, c] of [[120, "#241726"], [110, "#ff4a4a"], [84, "#ffffff"], [60, "#ff4a4a"], [36, "#ffffff"], [14, "#ff4a4a"]] as const) { g.fillStyle = c; g.beginPath(); g.arc(128, 128, r, 0, 7); g.fill(); }
};
/** speed lines trailing the ball, 400 x 200 (trail to the left) */
const fxSpeed = (p: Pen) => {
  const g = p.g; g.lineCap = "round";
  for (const [y, l] of [[60, 300], [100, 380], [140, 300], [80, 220], [122, 240]]) { g.strokeStyle = "#241726"; g.lineWidth = 16; g.beginPath(); g.moveTo(390 - l, y); g.lineTo(380, y); g.stroke(); g.strokeStyle = "#ffffff"; g.lineWidth = 8; g.stroke(); }
};
const gap = (out: Stage, t: number, t0: number, t1: number, x: number, z: number, s = 1.6) => {
  const k = life(t, t0, t1);
  if (k > 0.02) fxAt(out, "gap", 256, 256, fxGap, x, 0.04, z, s * k * (1 + 0.06 * Math.sin(t * 6)), s * k * (1 + 0.06 * Math.sin(t * 6)), 0, { flat: true, soft: true });
};
const maths = (out: Stage, txt: string, t: number, t0: number, t1: number, x: number, y: number, z: number, s = 0.5) => {
  const k = life(t, t0, t1);
  if (k > 0.02) fxAt(out, `math${txt}`, 420, 200, (p) => fxMath(p, txt), x, y + 0.05 * Math.sin(t * 3 + x * 7), z, s * k, s * 0.476 * k, 0.06 * Math.sin(t * 2 + y * 5));
};
/** dotted path along a list of points, revealed up to fraction u */
const dots = (out: Stage, pts: V3[], u: number, col: string, size = 0.09, grow = 0) => {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const k = clamp01((u * n - i) / 1.5);
    if (k <= 0.02) continue;
    const s = (size + grow * i / n) * Math.min(1, k * 1.3);
    fxAt(out, `dot${col}`, 64, 64, (p) => fxDot(p, col), pts[i][0], pts[i][1], pts[i][2], s, s);
  }
};
const bezPts = (a: V3, c: V3, b: V3, n: number) => Array.from({ length: n }, (_, i) => bez(a, c, b, (i + 0.5) / n));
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

// ---- the shots ----
const yard = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const [x, , z] = Y_DADO, [tx, , tz] = Y_TUTA;
  put(cam, out, W_MAE, x - 2.6, z + 3.6, t, { expr: t > 4.8 ? "laugh" : "smile", look: 0.4 }, [4.8]);
  if (f < 105) {
    const miss = t > 1.9;
    put(cam, out, W_DADO, x, z, t, { mode: "march", phase: 0.25, lift: 70 * bump(t, 1.85, 0.18), expr: miss ? (t > 2.6 ? "nervous" : "shock") : "neutral", tilt: miss ? tremble(t, 0.6) - 4 * bump(t, 2.1, 0.2) : 0, look: miss ? -0.6 : 0.4 }, [1.9, 2.6]);
    put(cam, out, W_TUTA, tx, tz, t, { mode: "march", phase: 0.75, lift: 70 * bump(t, 0.65, 0.12), expr: t > 2.3 ? "laugh" : "smile", look: -0.5 }, [2.3]);
    cal(out, "DIA", "1", t, 0.15, 1.6, x - 0.85, 2.3, z + 0.3, 0.55);
    burst(out, t, 1.98, x + 0.15, 0.4, z - 0.35, 0.7, "#fff3b0", 0.3);
    if (t > 2.3) fxAt(out, "sweatY", 300, 300, (p) => fxSweat(p, q((t * 1.4) % 1, 15)), x, 2.05, z - 0.2, 0.5, 0.5);
  } else {
    const trip = bump(t, 3.85, 0.18);
    put(cam, out, W_DADO, x, z, t, { mode: "march", phase: 0.75, lift: 80 * trip, expr: t > 5.0 ? "grin" : t > 3.7 ? "shock" : "nervous", tilt: -9 * trip + (t > 5.0 ? 3 * Math.sin(t * 7) : 0), prop: t > 5.0 ? "out" : null, look: 0.5 }, [3.7, 5.0]);
    put(cam, out, W_TUTA, tx, tz, t, { mode: "march", phase: 0.25, lift: 60 * bump(t, 4.72, 0.1), expr: t > 4.75 ? "grin" : "neutral", look: -0.5 }, [4.75]);
    burst(out, t, 4.75, tx - 0.3, 0.35, tz - 0.3, 0.8, "#ffd23a", 0.35);
    icon(out, "😲", t, 5.0, 6.3, x - 0.6, 2.25, z, 0.36);
  }
};
const day5 = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const [x, , z] = D2;
  if (f < 320) {
    put(cam, out, W_DADO, x, z, t, { expr: t > 9.4 ? "grin" : t > 7.5 ? "smile" : "neutral", look: t > 7.5 && t < 9.4 ? 0.4 : 0 }, [7.5, 9.4]);
    cal(out, "DIA", "5", t, 6.3, 8.3, x - 0.72, 2.25, z + 0.2, 0.5);
    icon(out, "🧠", t, 7.55, 10.6, x + 0.5, 2.05, z - 0.1, 0.32);
    mult(out, "x16", t, 8.85, 10.6, x - 0.42, 2.3, z + 0.1, 0.5);
  } else if (f < 377) {
    put(cam, out, W_DADO, x, z, t, { expr: "smile", look: 0.3 });
    put(cam, out, W_BETO, BETO2[0], BETO2[2], t, { expr: "stern", look: -0.3 });
    put(cam, out, W_MAE, 303.2, 13.6, t, { expr: "neutral" });
    put(cam, out, W_VO, 297.2, 14.4, t, { expr: "neutral" });
    put(cam, out, W_PIPA, 302.2, 18.5, t, { expr: "smile", wave: 1 });
    gap(out, t, 11.0, 13.0, 301.7, 11.0); gap(out, t, 11.35, 13.0, 298.5, 11.8); gap(out, t, 11.7, 13.0, 300.4, 16.2, 1.9);
    if (t > 11.9) dots(out, bezPts([x + 0.3, 0.15, z + 0.5], [302.2, 0.4, 11.5], [300.4, 0.15, 15.8], 12), clamp01((t - 11.9) / 0.5), "#7dff9a", 0.16);
  } else {
    const zz = runZ5(t), going = t > 12.7 && t < 14.4;
    const ph = (zz * 0.62) % 1;
    putSide(cam, out, W_DADO, x + 0.6, zz, t, [0, 1], { mode: going ? "march" : "stand", phase: ph, stride: 1.5, stomp: 1.3, expr: t > 14.3 ? "grin" : "stern" }, [14.3]);
    const late = smooth((t - 13.95) / 0.35);
    put(cam, out, W_BETO, BETO2[0] - 0.3, BETO2[2], t, { expr: t > 14.35 ? "shock" : "stern", tilt: -14 * late, look: t > 14.35 ? 0.6 : -0.2, headTilt: 4 * late }, [14.35]);
    if (t > 14.5) fxAt(out, `stars${q((t * 0.8) % 1, 20)}`, 420, 240, (p) => fxStars(p, q((t * 0.8) % 1, 20)), BETO2[0] - 0.3, 2.2, BETO2[2], 0.8, 0.46);
    puff(out, t, 12.75, x + 0.6, 0.3, D2[2] - 0.4, 1.0, 0.6);
  }
};
const day12 = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const [x, , z] = D3;
  if (f < 636) {
    // keepy-ups: the near foot / knee lifts on each touch, head touches tilt the head
    const T0 = 15.3, per = 0.62, k = Math.max(0, t - T0), i = Math.floor(k / per), tc = T0 + i * per;
    const kind = i % 6 === 3 ? "head" : i % 6 === 1 || i % 6 === 5 ? "knee" : "foot";
    const lift = kind === "head" ? 0 : (kind === "knee" ? 130 : 80) * Math.max(bump(t, tc, 0.1), bump(t, tc + per, 0.1));
    put(cam, out, W_DADO, x, z, t, { mode: "march", phase: i % 2 ? 0.25 : 0.75, lift, expr: t > 18.3 ? "grin" : "smile", headTilt: kind === "head" ? -8 * bump(t, tc + 0.05, 0.12) : 0, tilt: 2 * Math.sin(t * 4) }, [18.3]);
    cal(out, "DIA", "12", t, 15.4, 17.7, x - 0.75, 2.35, z + 0.2, 0.5);
    mult(out, "x2.048", t, 18.4, 21.1, x + 0.65, 2.45, z + 0.1, 0.75);
  } else if (f < 668) {
    const p = dadoRun3(t), q2 = dadoRun3(t + 0.05), dir: [number, number] = [q2[0] - p[0] || 0.001, q2[2] - p[2] || 0.05];
    putSide(cam, out, W_DADO, p[0], p[2], t, [0, 1], { mode: "march", phase: (t * 3.4) % 1, stride: 1.2, stomp: 1.2, expr: "grin" });
    void dir;
    const fall = t > 21.75;
    put(cam, out, W_TUTA, TUTA3[0] - 0.5, TUTA3[2], t, { mode: fall ? "fall" : "stand", expr: fall ? "dazed" : "stern", roll: fall ? -0.5 * smooth((t - 21.75) / 0.25) : 0, look: 0.4 * Math.sin(t * 9) }, [21.75]);
    if (fall) puff(out, t, 21.9, TUTA3[0] - 0.5, 0.3, TUTA3[2], 1.2, 0.6);
  } else if (f < 736) {
    const pose = smooth((t - 22.3) / 0.18) * (1 - smooth((t - 22.6) / 0.3));
    put(cam, out, W_DADO, KICK3[0], KICK3[2], t, { back: true, mode: "march", phase: 0.75, lift: 110 * pose, tilt: -6 * pose });
    // the keeper (VÓ) dives the wrong way
    const dive = smooth((t - 22.95) / 0.35);
    put(cam, out, W_VO, 300.3 - 1.4 * dive, GOAL_Z - 0.5, t, { mode: dive > 0.05 ? "fall" : "stand", expr: dive > 0.05 ? "shock" : "stern", roll: 0.9 * dive, prop: dive > 0.05 ? null : "out" }, [22.95], 0.35 * Math.sin(Math.PI * dive));
    const u = clamp01((t - CURL_T[0]) / (CURL_T[1] - CURL_T[0]));
    if (u > 0) dots(out, bezPts(...CURL, 22), u, "#ffd23a", 0.11, 0.1);
    burst(out, t, CURL_T[1], 302.6, 2.0, GOAL_Z + 0.4, 2.2, "#ffd23a", 0.5);
    for (let k = 0; k < 3; k++) burst(out, t, CURL_T[1] + 0.25 + 0.2 * k, 302.6 + [-1.5, 1.4, 0][k], 2.5 + 0.3 * k, GOAL_Z, 1.2, ["#ff5fa8", "#3fae5f", "#5e93d9"][k], 0.45);
  } else {
    put(cam, out, W_DADO, x, z, t, { expr: t > 25.0 ? "grin" : "smile", look: 0.15 * Math.sin(t * 2), headTilt: t > 25.0 ? -3 : 0 }, [25.0]);
    const cards: [string, number, number, number][] = [["37°", 24.6, -0.4, 2.2], ["π", 24.8, 0.42, 2.3], ["v=31m/s", 25.0, -0.33, 1.35], ["x²", 25.2, 0.42, 1.55], ["√2", 25.45, 0.05, 2.55]];
    for (const [txt, t0, dx, y] of cards) maths(out, txt, t, t0, 26.6, x + dx, y, z - 0.25, txt.length > 4 ? 0.42 : 0.32);
  }
};
const problem = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const [x, , z] = D4;
  if (f < 994) {
    put(cam, out, W_DADO, x, z, t, { expr: t > 31.6 ? "grin" : t > 28.0 ? "smile" : "neutral", look: t > 28 && t < 31.6 ? -0.3 : 0 }, [28.0, 31.6]);
    const k1 = life(t, 29.36, 33.2), k2 = life(t, 30.2, 33.2);
    if (k1 > 0.02) fxAt(out, "angle37", 420, 420, (p) => fxAngle(p, "37°"), x - 0.75, 0.55, z - 0.45, 0.75 * k1, 0.75 * k1);
    if (k2 > 0.02) fxAt(out, "arrowF", 520, 220, (p) => fxArrow(p, "#ff6a3a", "F"), x + 0.6, 0.62, z - 0.5, 0.8 * k2, 0.34 * k2, -0.3);
    if (t > 30.88) dots(out, bezPts([x + 0.05, 0.2, z - 0.45], [x + 1.1, 2.6, z - 0.2], [x + 2.4, 1.6, z + 1.6], 14), clamp01((t - 30.88) / 0.6), "#7fd4ff", 0.09);
    if (t > 31.0) dots(out, bezPts([x + 0.05, 0.2, z - 0.45], [x - 1.0, 2.9, z - 0.1], [x - 2.2, 2.1, z + 1.8], 14), clamp01((t - 31.0) / 0.6), "#7fd4ff", 0.09);
    icon(out, "🧠", t, 31.6, 33.2, x, 2.35, z - 0.1, 0.4);
    burst(out, t, 31.6, x, 2.35, z - 0.15, 1.1, "#fff3b0", 0.35);
  } else if (f < 1035) {
    putSide(cam, out, W_DADO, x - 0.15, z - 0.5, t, [0.7, 0.7], { mode: "kick", pose: kickPose(t, 33.0, 33.2, 33.45), expr: t > 33.2 ? "grin" : "stern" });
    const turn = t > 33.5;
    put(cam, out, W_PIPA, PIPA4[0], PIPA4[2], t, { expr: turn ? "shock" : "smile", look: turn ? 0.7 : -0.5, tilt: turn ? 6 * smooth((t - 33.5) / 0.3) : 0 }, [33.5]);
    put(cam, out, W_TUTA, TUTA4[0], TUTA4[2], t, { expr: t > 33.7 ? "dazed" : "smile", look: 0.4 }, [33.7]);
    icon(out, "❓", t, 33.6, 34.6, PIPA4[0], 2.2, PIPA4[2] - 0.1, 0.42);
    icon(out, "❓", t, 33.8, 34.6, TUTA4[0], 2.05, TUTA4[2] - 0.1, 0.42);
    const b = ballAt("problem", f, t);
    if (t > 33.25 && t < 33.8) fxAt(out, "speed", 400, 200, fxSpeed, b.p[0] - 0.35, b.p[1] + 0.05, b.p[2] - 0.35, 0.8, 0.4, -0.25);
  } else {
    // CU at the ball: the boot comes through (side-on, kicking +z), the ball squashes past its limit
    putSide(cam, out, W_DADO, x + 0.05, z - 0.95, t, [0, 1], { mode: "kick", pose: kickPose(t, 34.95, 35.25, 35.6), expr: t > 35.3 ? "shock" : "stern" }, [35.3]);
    burst(out, t, 35.25, x + 0.05, 0.2, z - 0.5, 0.8, "#fff3b0", 0.3);
    icon(out, "⚠️", t, 35.9, 37.9, x + 0.05, 0.62, z - 0.45, 0.32);
    if (t > 35.4 && t < 37.9) fxAt(out, `creak${q((t * 3) % 1, 10)}`, 300, 300, (p) => fxCreak(p, q((t * 3) % 1, 10)), x + 0.05, 0.38, z - 0.5, 0.36, 0.36);
  }
};
const blast = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const [x, , z] = D5;
  if (f < 1181) {
    const pose = t < 38.3 ? 0.08 * smooth((t - 37.95) / 0.3) : kickPose(t, 38.85, 39.07, 39.35);
    putSide(cam, out, W_DADO, x, z, t, [0, 1], { mode: "kick", pose, expr: t > 39.1 ? "shock" : "stern" }, [39.1]);
    burst(out, t, 39.07, x + 0.05, 0.3, z + 0.45, 1.3, "#fff3b0", 0.3);
    puff(out, t, 39.07, x, 0.25, z + 0.2, 1.2, 0.6);
    const b = ballAt("blast", f, t);
    if (t > 39.08) fxAt(out, "speed", 400, 200, fxSpeed, b.p[0], b.p[1], b.p[2] - 0.5, 0.9, 0.45, 0);
  } else if (f < 1214) {
    put(cam, out, W_DADO, x, z, t, { expr: "shock", prop: "out" });
    burst(out, t, 39.55, 300.9, 1.4, GOAL_Z + 1.3, 2.4, "#fff3b0", 0.35);
    puff(out, t, 39.56, 300.9, 1.3, GOAL_Z + 1.5, 1.8, 0.7);
  } else if (f < 1249) {
    const cow = t > 40.8;
    put(cam, out, W_VO, POST_L[0] + 1.7, GOAL_Z - 0.6, t, { expr: cow ? "shock" : "stern", tilt: cow ? tremble(t, 1) - 8 : 0, prop: cow ? "fists" : "out", look: -0.6 }, [40.8]);
    burst(out, t, 40.76, POST_L[0] + 0.1, 1.15, GOAL_Z - 0.1, 1.6, "#fff3b0", 0.35);
    if (t > 40.9) fxAt(out, `stars${q((t * 0.8) % 1, 20)}`, 420, 240, (p) => fxStars(p, q((t * 0.8) % 1, 20)), POST_L[0] + 0.1, 2.75, GOAL_Z - 0.1, 0.8, 0.46);
  } else if (f < 1310) {
    putSide(cam, out, W_DADO, x, z - 0.12, t, [0, 1], { mode: "kick", pose: 0.3 + 0.22 * smooth((t - 42.4) / 0.25) - 0.08 * smooth((t - 43.2) / 0.4), expr: t > 42.7 ? "smile" : "stern" }, [42.7]);
    const k = life(t, 42.65, 46.6);
    if (k > 0.02) fxAt(out, "target", 256, 256, fxTarget, x + 0.05, 0.012, z + 0.46, 0.34 * k, 0.34 * k, 0, { flat: true });
    maths(out, "4 cm", t, 42.8, 46.6, x + 0.05, 0.6, z + 0.46, 0.3);
  } else {
    const zz = z - 4;
    put(cam, out, W_DADO, x, zz, t, { expr: t > 44.6 ? "nervous" : "neutral", look: 0.4 * Math.sin(t * 1.6) }, [44.6]);
    const pairs: [Who, Who, number, number][] = [[W_PIPA, W_BETO, 297.0, zz + 5.4], [W_TUTA, W_MAE, 303.4, zz + 5.8]];
    for (const [a, d, px, pz] of pairs) {
      put(cam, out, a, px, pz, t, { expr: "nervous", wave: t > 43.9 ? 1 : undefined });
      put(cam, out, d, px + 0.15, pz - 0.55, t, { expr: "stern", prop: "out", tilt: 3 * Math.sin(t * 5 + px) });
    }
    put(cam, out, W_VO, x + 0.2, zz + 2.3, t, { expr: "stern", prop: "out", tilt: 3 * Math.sin(t * 4) });
    for (const [px, pz, t0] of [[298.6, zz + 2.7, 44.4], [301.8, zz + 2.9, 44.7], [x + 0.1, zz + 1.5, 45.0]] as const) icon(out, "❌", t, t0, 46.6, px, 1.2, pz, 0.45);
  }
};
const day20 = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const [x, , z] = D6;
  if (f < 1555) {
    put(cam, out, W_DADO, x, z, t, { expr: t > 50.2 ? "smile" : "neutral", look: 0 }, [50.2]);
    cal(out, "DIA", "20", t, 46.9, 48.9, x - 0.7, 2.3, z - 0.3, 0.5);
    mult(out, "x524.288", t, 49.2, 51.9, x + 0.05, 2.5, z - 0.3, 0.9);
  } else {
    put(cam, out, W_DADO, x, z, t, { back: true, expr: "neutral" });
    if (f >= 1623) {
      const u = clamp01((t - 54.45) / 1.1);
      dots(out, bezPts(...SEE, 34), u, "#ffd23a", 0.1, 0.55);
    }
  }
};
export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = ALL[id - 1], f = Math.round(t * FPS);
  LNAME = s.light;
  findSun(cam, SUN);
  const fn = { yard, day5, day12, problem, blast, day20 }[s.place];
  if (fn) fn(f, t, cam, out);
  return out;
};
export { FPS, INK };
