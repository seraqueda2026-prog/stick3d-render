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
import { FPS, ALL, smooth, clamp01, V3, CL, HW, CDX, LX, WHEEL, PANEL_X0, PANEL_Z, HW2, trainX, heroAt, locoDoor, GRAB, THROW, STICK, BOOM, STOPX } from "./story";
import { fxDigits, GREEN, RED } from "./props";
import { HEROI, RAGS, GUARDA, CRIADOR, KIDS } from "./elenco";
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


// ---------------- "A locomotiva": our cast in the skill style ----------------
export type Stage = { places: Place[]; fx: FxPlace[] };
const L2 = LEAD;
const fxAt = (out: Stage, key: string, cw: number, ch: number, draw: (p: Pen) => void, x: number, y: number, z: number, w: number, h: number, rot = 0, extra: Partial<FxPlace> = {}) =>
  out.fx.push({ key, cw, ch, draw, x, y, z, w, h, rot, ...extra });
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

/** side view at height y (catwalk, stairs) */
const putSideY = (cam: CamInfo, out: Stage, who: Who, x: number, y: number, z: number, t: number, dir: [number, number], a: SAct, swaps: number[] = []) => {
  const mirror = dir[0] * cam.right.x + dir[1] * cam.right.z < 0;
  const lid = a.blink ?? lidAt(t, who.i, swaps);
  out.places.push(person(cam, who, x, y, z, { side: true, mirror }, {}, { mode: a.mode ?? "stand", phase: a.phase ?? 0, pose: a.pose ?? 0, stride: a.stride ?? 1, stomp: a.stomp ?? 1, expr: a.expr ?? "neutral", blink: lid }));
  if (!a.noBlob) blob(out, x, y, z);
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
const glowAt = (out: Stage, x: number, y: number, z: number, s: number) => fxAt(out, "glow", 128, 128, fxGlow, x, y, z, s, s, 0, { soft: true });
const fxGlow = (p: Pen) => {
  const g = p.g, gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,255,250,1)"); gr.addColorStop(0.35, "rgba(255,250,225,.7)"); gr.addColorStop(1, "rgba(255,245,210,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
};
const fxGlowC = (p: Pen, r: number, gg: number, b: number) => {
  const g = p.g, gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, `rgba(${r},${gg},${b},1)`); gr.addColorStop(0.4, `rgba(${r},${gg},${b},.45)`); gr.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
};
const glowC = (out: Stage, col: [number, number, number], x: number, y: number, z: number, s: number) =>
  fxAt(out, `glowC${col.join(",")}`, 128, 128, (p) => fxGlowC(p, ...col), x, y, z, s, s, 0, { soft: true });

// ---- train effects ----
/** snow streaking sideways in the wind, 300 x 600 (u loops) */
const fxSnow = (p: Pen, u: number) => {
  const g = p.g; g.lineCap = "round";
  for (let i = 0; i < 34; i++) {
    const y = ((hh(i, 4) + u * (0.6 + 0.4 * hh(i, 5))) % 1) * 640 - 20, x = ((hh(i, 2) * 300 + u * 900 * (0.7 + 0.5 * hh(i, 6))) % 340) - 20;
    g.strokeStyle = "rgba(255,255,255,.92)"; g.lineWidth = 5 + 5 * hh(i, 7); g.beginPath(); g.moveTo(x, y); g.lineTo(x - 26, y + 10); g.stroke();
  }
};
/** the frozen planet with the train's track around it, 600 x 600 */
const fxPlanet = (p: Pen, u: number) => {
  const g = p.g;
  g.lineWidth = 26; g.strokeStyle = INK; g.beginPath(); g.ellipse(300, 300, 280, 70, -0.25, Math.PI, 2 * Math.PI); g.stroke();
  g.lineWidth = 12; g.strokeStyle = "#e2453c"; g.beginPath(); g.ellipse(300, 300, 280, 70, -0.25, Math.PI, 2 * Math.PI); g.stroke();
  p.ell(300, 300, 190, 190, "#dcefff", 14);
  for (const [x, y, rx, ry] of [[240, 220, 70, 40], [360, 330, 80, 50], [270, 390, 50, 30], [380, 200, 40, 26]] as const) p.ell(x, y, rx, ry, "#b5d4f2", 0);
  p.ell(240, 190, 40, 24, "#ffffff", 0);
  g.lineWidth = 26; g.strokeStyle = INK; g.beginPath(); g.ellipse(300, 300, 280, 70, -0.25, 0, Math.PI); g.stroke();
  g.lineWidth = 12; g.strokeStyle = "#e2453c"; g.beginPath(); g.ellipse(300, 300, 280, 70, -0.25, 0, Math.PI); g.stroke();
  const a = (u * Math.PI * 2) % (Math.PI * 2), ca = Math.cos(-0.25), sa = Math.sin(-0.25);
  for (let k = 0; k < 4; k++) {
    const b = a - k * 0.16, ex = 280 * Math.cos(b), ey = 70 * Math.sin(b), x = 300 + ex * ca - ey * sa, y = 300 + ex * sa + ey * ca;
    if (Math.sin(b) > -0.2) p.ell(x, y, k ? 17 : 21, k ? 13 : 16, k ? "#7b8494" : "#ffd23a", 6);
  }
};
/** a fish swimming (faces right), 300 x 200 */
const fxFish = (p: Pen, col: string, w: number) => {
  p.poly([[60, 100], [10, 60 + 10 * w], [10, 140 - 10 * w]], col, 8);
  p.ell(150, 100, 100, 62, col, 9);
  p.poly([[130, 45], [190, 30], [175, 70]], col, 7);
  p.ell(205, 88, 16, 16, "#ffffff", 5); p.dot(209, 88, 8);
  p.stroke([[110, 70], [118, 130]], 6, "#ffffff");
};
const fishAt = (out: Stage, t: number, i: number, x0: number) => {
  const s = i % 2 ? -1 : 1, dir = i % 3 ? 1 : -1, x = x0 + ((hh(i, 1) * 14 + dir * t * (0.4 + 0.3 * hh(i, 2))) % 14 + 14) % 14 + 1, y = 0.7 + 1.5 * hh(i, 3) + 0.08 * Math.sin(t * 2 + i);
  const cols = ["#ff8a1c", "#ffd23a", "#ff5fa8", "#3fd2ff", "#7cff8a"], col = cols[i % 5], w = q(Math.sin(t * 6 + i) * 0.5 + 0.5, 4);
  const yaw = s < 0 ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI : 0), sz = 0.22 + 0.2 * hh(i, 4);
  fxAt(out, `fish${col}${w}`, 300, 200, (p) => fxFish(p, col, w), x, y, s * (HW - 0.1), sz * 1.5, sz, 0, { wallYaw: yaw + (s < 0 ? 0 : 0) });
};

// ---- locomotive effects ----
/** a cartoon gear, 300 x 300 */
const fxGear = (p: Pen, col: string) => {
  const pts: [number, number][] = [];
  for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2, r = i % 2 ? 128 : 100; pts.push([150 + r * Math.cos(a), 150 + r * Math.sin(a)]); }
  p.poly(pts, col, 9); p.ell(150, 150, 46, 46, "#e8b84a", 8); p.ell(150, 150, 16, 16, INK, 0);
};
/** the balance scale: the tail's crowd of grey heads on one pan, one gold pile on the other, perfectly level, 600 x 500 */
const fxScale = (p: Pen) => {
  p.poly([[285, 120], [315, 120], [330, 440], [270, 440]], "#c9862e", 8);
  p.poly([[200, 440], [400, 440], [400, 480], [200, 480]], "#8a5a1c", 8);
  p.poly([[60, 110], [540, 110], [540, 136], [60, 136]], "#e8b84a", 8);
  p.ell(300, 112, 30, 30, "#e8b84a", 8);
  for (const x of [110, 490]) { p.stroke([[x, 136], [x - 70, 300]], 6); p.stroke([[x, 136], [x + 70, 300]], 6); p.ell(x, 300, 92, 26, "#d8dde6", 8, 0, 180); }
  for (let i = 0; i < 9; i++) { const x = 50 + (i % 5) * 30 + (i > 4 ? 15 : 0), y = i > 4 ? 250 : 278; p.ell(x, y, 15, 17, "#8a8a96", 5); p.dot(x - 5, y - 2, 3); p.dot(x + 5, y - 2, 3); }
  for (let i = 0; i < 6; i++) { const x = 440 + (i % 3) * 50 + (i > 2 ? 25 : 0) - 25, y = i > 2 ? 250 : 280; p.ell(x, y, 26, 12, "#ffd23a", 5); }
  p.poly([[480, 200], [500, 150], [520, 200]], "#9fd4ff", 6); p.poly([[60, 190], [80, 150], [100, 190]], "#9fd4ff", 6);
};
/** a bundle of red dynamite with a sparking fuse, 300 x 300 (u flickers the spark) */
const fxDyn = (p: Pen, u: number) => {
  for (const x of [80, 130, 180]) { p.poly([[x, 120], [x + 50, 120], [x + 50, 280], [x, 280]], "#e2453c", 7); p.ell(x + 25, 120, 25, 9, "#ff8a7a", 6); }
  p.poly([[72, 180], [238, 180], [238, 212], [72, 212]], "#3a2a24", 6);
  p.line([[155, 114], [170, 70], [205, 52]], "#3a2a24", 7);
  const n = 8, R = 26 + 10 * u;
  const pts: [number, number][] = [];
  for (let k = 0; k < n * 2; k++) { const a = (k / (n * 2)) * Math.PI * 2 + u, r = k % 2 ? R * 0.45 : R; pts.push([212 + r * Math.cos(a), 46 + r * Math.sin(a)]); }
  p.poly(pts, "#ffd23a", 5); p.ell(212, 46, 9, 9, "#ffffff", 0);
};
/** cartoon smoke cloud, 500 x 400 */
const fxSmoke = (p: Pen, seed: number, col: string) => {
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + seed, x = 250 + 120 * Math.cos(a) * (0.7 + 0.3 * hh(seed, i)), y = 210 + 80 * Math.sin(a), r = 70 + 30 * hh(seed, i + 3);
    p.ell(x, y, r, r * 0.85, col, 8);
  }
  p.ell(250, 205, 130, 100, col, 0);
};

// ---- the cast ----
const HERO: Who = { i: 1, o: HEROI, okey: "heroi" };
const rag = (k: number): Who => ({ i: 10 + k, o: RAGS[k % RAGS.length], okey: "rag" + (k % RAGS.length) });
const guard = (k: number): Who => ({ i: 50 + k, o: GUARDA, okey: "guarda" });
const BOSS: Who = { i: 80, o: CRIADOR, okey: "criador" };
const kid = (k: number): Who => ({ i: 90 + k, o: KIDS[k % KIDS.length], okey: "kid" + (k % KIDS.length) });
const facingCam = (cam: CamInfo, x: number, dir: number) => (cam.pos.x - x) * dir > 0;
const hero = (cam: CamInfo, out: Stage, t: number, a: Act, swaps: number[] = []) => {
  const h = heroAt(t), [x, , z] = h.p;
  if (h.mode === "walk" || h.mode === "run") {
    const fw = facingCam(cam, x, 1);
    put(cam, out, HERO, x, z, t, { ...a, mode: "march", phase: (t * (h.mode === "run" ? 3.0 : 1.9)) % 1, back: !fw }, swaps);
    return h;
  }
  put(cam, out, HERO, x, z, t, a, swaps);
  return h;
};
const crowd = (cam: CamInfo, out: Stage, t: number, x0: number, n: number, a: Act & { moving?: boolean }, gap = 0.85) => {
  for (let k = 0; k < n; k++) {
    const x = x0 - 0.9 - Math.floor(k / 2) * gap - 0.25 * hh(k, 3), z = (k % 2 ? 0.45 : -0.5) + 0.15 * (hh(k, 4) - 0.5);
    const fw = facingCam(cam, x, 1);
    put(cam, out, rag(k), x, z, t, { ...a, back: !fw, mode: a.moving ? "march" : a.mode, phase: a.moving ? (t * 2.4 + hh(k, 5)) % 1 : 0, headTilt: 3 * Math.sin(t * 1.3 + k) });
  }
};
const snowAround = (cam: CamInfo, out: Stage, t: number) => {
  const fx = cam.right.z, fz = -cam.right.x, u = q((t * 1.4) % 1, 20);
  for (const [d, o, h] of [[3, -1.0, 0], [3.5, 1.1, 0.4], [6, -2.2, 0.6], [6.5, 2.0, -0.3], [11, 0, 1.0], [11, -4, 0], [11, 4, 0.5]] as const) {
    const x = cam.pos.x + fx * d + cam.right.x * o, z = cam.pos.z + fz * d + cam.right.z * o;
    fxAt(out, `snow${u}${d}`, 300, 600, (p) => fxSnow(p, (u + d * 0.13) % 1), x, cam.pos.y + h, z, d * 0.55, d * 1.1, 0, { soft: true });
  }
};
/** the kids in the panel's niches, arms out on their cranks, the gears behind them turning */
const KEX: Expr[] = ["dazed", "pained", "nervous", "dazed", "pained", "dazed", "nervous", "pained"];
const kids = (cam: CamInfo, out: Stage, t: number, sweat = false) => {
  for (let k = 0; k < 8; k++) {
    const i = k % 4, j = Math.floor(k / 4), x = PANEL_X0 + 0.75 + 1.5 * i, y = j ? 1.54 : 0.32, z = PANEL_Z - 0.3;
    fxAt(out, `gear${k % 3}`, 300, 300, (p) => fxGear(p, ["#7a8494", "#c47a3e", "#5a6a62"][k % 3]), x + 0.28, y + 0.62, -HW2 + 0.12, 0.85, 0.85, t * 2.2 * (k % 2 ? 1 : -1), { wallYaw: 0 });
    put(cam, out, kid(k), x, z, t, { expr: KEX[k], prop: "out", tilt: 5 * Math.sin(t * 4.4 + k), headTilt: 4 * Math.sin(t * 2.2 + k * 1.3), scale: 0.6, noBlob: true }, [], y);
    if (sweat && k % 3 === 1) { const u = q((t * 1.5 + k * 0.3) % 1, 12); fxAt(out, `sweat${u}`, 300, 300, (p) => fxSweat(p, u), x + 0.1, y + 0.95, z + 0.05, 0.35, 0.35); }
  }
};
const creator = (cam: CamInfo, out: Stage, t: number, a: Act, swaps: number[] = []) => put(cam, out, BOSS, LX + 7.75, -1.5, t, a, swaps);

// ---- the shots ----
const war = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const h = hero(cam, out, t, { expr: "stern", look: 0.2 * Math.sin(t * 1.3) }), x = h.p[0];
  crowd(cam, out, t, x - 0.6, 6, { expr: "stern", moving: true, prop: "fists" }, 1.0);
  [[x - 5.6, -0.7], [x - 6.4, 0.6]].forEach(([gx, gz], k) => {
    put(cam, out, guard(k), gx, gz, t, { expr: "dazed", tilt: 8 * Math.sin(t * 3 + k), headTilt: 6 * Math.sin(t * 4 + k) });
    const u = q((t * 0.8 + k * 0.5) % 1, 24); fxAt(out, `stars${u}`, 420, 210, (p) => fxStars(p, u), gx, 2.2, gz, 0.6, 0.3);
  });
  for (const [t0, dx, dz] of [[0.3, -4.2, 0.6], [1.2, -7.5, -0.5], [2.1, -3.6, -0.7], [2.9, -6.8, 0.4]] as const) {
    burst(out, t, t0, x + dx, 1.4, dz, 1.6, "#fff3b0", 0.35);
    puff(out, t, t0 + 0.1, x + dx, 0.7, dz, 1.6, 0.9);
  }
};
const outside = (f: number, t: number, cam: CamInfo, out: Stage) => {
  snowAround(cam, out, t);
  const k = life(t, 5.0, 6.7);
  if (k > 0.02) { const u = q((t * 0.35) % 1, 40), fx = cam.right.z, fz = -cam.right.x; fxAt(out, `planet${u}`, 600, 600, (p) => fxPlanet(p, u), cam.pos.x + fx * 40 - cam.right.x * 6, cam.pos.y + 13, cam.pos.z + fz * 40 - cam.right.z * 6, 13 * k, 13 * k); }
};
const locodoor = (f: number, t: number, cam: CamInfo, out: Stage) => {
  hero(cam, out, t, { expr: "stern", back: true });
  const o = locoDoor(t);
  if (o > 0.02) glowC(out, [255, 170, 80], CDX + 0.5, 1.2, 0, 3.2 * o);
};
const engine = (f: number, t: number, cam: CamInfo, out: Stage) => {
  kids(cam, out, t);
  glowC(out, [255, 190, 90], WHEEL[0] - 0.3, WHEEL[1], 0, 1.4 + 0.2 * Math.sin(t * 6));
  if (f < 417) {
    const h = hero(cam, out, t, { expr: "shock", back: true });
    icon(out, "🏝️", t, 11.3, 13.95, h.p[0] + 0.2, 2.35, h.p[2] + 0.1, 0.42);
    icon(out, "🚫", t, 12.75, 13.95, h.p[0] + 0.12, 2.35, h.p[2] + 0.1, 0.48);
    return;
  }
  icon(out, "🥶", t, 16.6, 18.8, WHEEL[0] - 1.6, 3.6, 1.2, 0.5);
};
const creatorShot = (f: number, t: number, cam: CamInfo, out: Stage) => {
  kids(cam, out, t);
  const off = t > 23.7;
  creator(cam, out, t, { expr: t < 21.0 ? "smile" : off ? "grin" : "smile_closed", prop: off ? "out" : null, facing: 1, headTilt: 3 * Math.sin(t * 1.4) }, [21.0, 23.7]);
  hero(cam, out, t, { expr: t < 23.7 ? "stern" : "nervous", facing: -1, look: -0.4 }, [23.7]);
  const k = life(t, 21.0, 23.75);
  if (k > 0.02) fxAt(out, "scale", 600, 500, fxScale, LX + 8.3, 2.45, -1.2, 1.05 * k, 0.875 * k, 0.04 * Math.sin(t * 2));
  icon(out, "🔑", t, 24.15, 26.0, LX + 8.3, 1.55, -1.25, 0.34);
  icon(out, "🔄", t, 25.95, 27.2, LX + 8.3, 2.45, -1.25, 0.42);
};
const panel = (f: number, t: number, cam: CamInfo, out: Stage) => {
  if (f < 966) {
    kids(cam, out, t, t > 30.8);
    icon(out, "⚙️", t, 29.35, 31.3, LX + 7.4, 2.95, PANEL_Z + 0.2, 0.36);
    return;
  }
  kids(cam, out, t, true);
  const h = hero(cam, out, t, { expr: t < 32.4 ? "neutral" : t < 34.3 ? "shock" : "stern", facing: 1, look: -0.3 }, [32.4, 34.3]);
  icon(out, "⛓️", t, 35.2, 37.0, h.p[0] - 0.45, 1.95, h.p[2] + 0.1, 0.26);
  icon(out, "♾️", t, 36.2, 37.0, h.p[0] + 0.45, 1.95, h.p[2] + 0.1, 0.26);
};
const alarm = (f: number, t: number, cam: CamInfo, out: Stage) => {
  for (let k = 0; k < 6; k++) {
    const x = CDX - 12.5 + Math.min(1, (t - 37.0) / 2.5) * 8.5 - Math.floor(k / 2) * 1.1 - 0.2 * hh(k, 2), z = k % 2 ? 0.5 : -0.5;
    const walking = t < 39.5;
    put(cam, out, guard(k), x, z, t, { expr: "stern", mode: walking ? "march" : "stand", phase: walking ? (t * 2.2 + 0.5 * (k % 2)) % 1 : 0, headTilt: 2 * Math.sin(t + k) });
  }
  icon(out, "🚨", t, 37.95, 40.6, CDX - 4.5, 2.3, 0.1, 0.38);
};
const bomb = (f: number, t: number, cam: CamInfo, out: Stage) => {
  kids(cam, out, t);
  const u = q((t * 6) % 1, 8);
  if (f < 1266) {
    const h = hero(cam, out, t, { expr: t < 41.8 ? "stern" : "stern", prop: t > GRAB ? "fists" : null, facing: 1 }, [GRAB]);
    const k = life(t, GRAB, 99);
    if (k > 0.02) { const dx = h.p[0] + cam.right.x * 0.24 + 0.15, dz = h.p[2] + cam.right.z * 0.24 + 0.3; fxAt(out, `dyn${u}`, 300, 300, (p) => fxDyn(p, u), dx, 1.12, dz, 0.42 * k, 0.42 * k); glowC(out, [255, 220, 120], dx + cam.right.x * 0.09, 1.3, dz + cam.right.z * 0.09, 0.25); }
    return;
  }
  const h = hero(cam, out, t, { expr: t < STICK ? "stern" : "shock", prop: t > THROW ? "out" : "fists", facing: 1 }, [THROW, STICK]);
  glowC(out, [255, 190, 90], WHEEL[0] - 0.3, WHEEL[1], 0, 1.4 + 0.2 * Math.sin(t * 6));
  const a: V3 = [h.p[0] + 0.3, 1.3, h.p[2] + 0.2], b: V3 = [WHEEL[0] - 0.42, WHEEL[1], 0.0];
  const v = clamp01((t - THROW) / (STICK - THROW)), p: V3 = t < THROW ? a : [a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v + 0.9 * Math.sin(v * Math.PI), a[2] + (b[2] - a[2]) * v];
  fxAt(out, `dyn${u}`, 300, 300, (pp) => fxDyn(pp, u), p[0], p[1], p[2], 0.5, 0.5, t > THROW && t < STICK ? v * 6 : 0);
  glowC(out, [255, 220, 120], p[0], p[1] + 0.18, p[2], 0.3 + 0.1 * Math.sin(t * 30));
  burst(out, t, STICK, b[0], b[1], b[2] + 0.1, 0.9, "#fff3b0", 0.25);
};
const boom = (f: number, t: number, cam: CamInfo, out: Stage) => {
  snowAround(cam, out, t);
  const lx = trainX(t) - 8, z = -2.2, e = t - BOOM;
  if (e < 0) return;
  burst(out, t, BOOM, lx, 3.6, z, 26, "#ff8a2a", 0.8);
  burst(out, t, BOOM + 0.05, lx, 3.6, z - 0.3, 15, "#ffd23a", 0.6);
  burst(out, t, BOOM, lx, 3.2, z - 0.6, 7, "#ffffff", 0.3);
  if (e < 0.6) glowC(out, [255, 220, 150], lx, 3, z - 0.8, 22 * (1 - e / 0.6));
  // smoke clouds rising off the stopped engine
  for (let i = 0; i < 6; i++) {
    const s0 = 0.15 + 0.12 * i, g = e - s0;
    if (g < 0) continue;
    const grow = clamp01(g / 0.9), sz = (3.5 + 2.5 * hh(i, 1)) * (0.4 + 0.6 * grow) * (1 + 0.08 * g);
    const x = Math.min(trainX(t), STOPX) - 4 - 9 * hh(i, 2) + 0.6 * g, y = 3.5 + 1.6 * i * 0.4 + 1.1 * g;
    fxAt(out, `smoke${i % 3}`, 500, 400, (p) => fxSmoke(p, i % 3, i % 2 ? "#8a8590" : "#6b6772"), x, y, z + 0.3 * i, sz * 1.25, sz, 0.05 * Math.sin(t + i));
  }
  // gears and bolts flying out of the engine
  for (let i = 0; i < 7; i++) {
    const g = e - 0.03 * i;
    if (g < 0 || g > 2.6) continue;
    const vx = (hh(i, 7) - 0.4) * 14, vy = 9 + 7 * hh(i, 8), y = 3.2 + vy * g - 9.8 * 0.5 * g * g;
    if (y < 0) continue;
    fxAt(out, `gear${i % 3}`, 300, 300, (p) => fxGear(p, ["#7a8494", "#c47a3e", "#5a6a62"][i % 3]), lx + vx * g, y, z - 1 - 0.2 * i, 0.9 + 0.6 * hh(i, 9), 0.9 + 0.6 * hh(i, 9), g * 8 * (i % 2 ? 1 : -1));
  }
  if (e > 0.6) glowC(out, [255, 140, 60], Math.min(trainX(t), STOPX) - 9, 2.6, z, 4 + 0.6 * Math.sin(t * 9));
};
export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = ALL[id - 1], f = Math.round(t * FPS);
  LNAME = s.light;
  findSun(cam, SUN);
  const fn = { war, outside, locodoor, engine, creator: creatorShot, panel, alarm, bomb, boom }[s.place];
  if (fn) fn(f, t, cam, out);
  return out;
};
export { FPS, INK };
