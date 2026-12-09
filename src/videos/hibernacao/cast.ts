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
import * as ST from "./story";
import { FPS, ALL, smooth, clamp01, V3, easeOut } from "./story";
import { HEROI, DORMENTES } from "./elenco";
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


// ---------------- "A plataforma": our cast in the skill style ----------------
export type Stage = { places: Place[]; fx: FxPlace[] };
const L2 = LEAD;
const fxAt = (out: Stage, key: string, cw: number, ch: number, draw: (p: Pen) => void, x: number, y: number, z: number, w: number, h: number, rot = 0, extra: Partial<FxPlace> = {}) =>
  out.fx.push({ key, cw, ch, draw, x, y, z, w, h, rot, ...extra });
const GRAY = "#e4e5ec";
const old = (w: Who): Who => ({ i: w.i, okey: w.okey + "Old", o: { ...w.o, hair: w.o.hair ? GRAY : w.o.hair, moustache: w.o.moustache ? GRAY : w.o.moustache, style: w.o.style === "ponytail" ? "bun" : w.o.style } });
type Act = { expr?: Expr; prop?: Prop; mode?: FrontOpts["mode"]; phase?: number; look?: number; tilt?: number; headTilt?: number; blink?: number; facing?: -1 | 0 | 1; back?: boolean; lift?: number; wave?: number; roll?: number; pitch?: number; noBlob?: boolean; scale?: number; mirror?: boolean };
/** one character standing / walking at (x, z), drawn front-on (billboard) with blinks, plus the contact shadow */
const put = (cam: CamInfo, out: Stage, who: Who, x: number, z: number, t: number, a: Act, swaps: number[] = [], y = 0) => {
  const lid = a.blink ?? lidAt(t, who.i, swaps);
  const pl = person(cam, who, x, y, z, { side: false, mirror: false }, { mode: a.mode ?? "stand", expr: a.expr ?? "neutral", prop: a.prop ?? null, phase: a.phase ?? 0,
    look: a.look ?? 0, tilt: a.tilt ?? 0, headTilt: a.headTilt ?? 0, blink: lid, facing: a.facing ?? 0, back: a.back, lift: a.lift ?? 60, wave: a.wave }, {}, a.scale ?? 1);
  if (a.roll) pl.roll = a.roll;
  if (a.pitch) pl.pitch = a.pitch;
  if (a.mirror) pl.mirror = true;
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


// ---- prison effects ----
/** a prisoner in the dark: black silhouette, big white eyes (u = reach 0..1, lid 0 open..1 shut, lx/ly pupils), 400 x 700 */
const SIL = "#0d0b12", SIL_EDGE = "#3a3450";
const fxSil = (p: Pen, u: number, lid: number, lx: number, ly: number) => {
  const g = p.g; g.lineCap = "round"; g.lineJoin = "round";
  const arm = (side: number) => {
    const sx = 200 + side * 96, sy = 345;
    const hx = 200 + side * (110 - 40 * u), hy = 560 - 470 * u, ex = sx + side * (34 - 10 * u), ey = (sy + hy) / 2 + 30 * (1 - u);
    for (const [w, c] of [[44, SIL_EDGE], [32, SIL]] as const) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(ex, ey, hx, hy); g.stroke(); }
  };
  for (const side of [-1, 1]) for (const [w, c] of [[52, SIL_EDGE], [40, SIL]] as const) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(200 + side * 42, 560); g.lineTo(200 + side * 52, 680); g.stroke(); }
  const torso = () => { g.beginPath(); g.moveTo(92, 360); g.quadraticCurveTo(200, 300, 308, 360); g.lineTo(282, 590); g.lineTo(118, 590); g.closePath(); };
  torso(); g.fillStyle = SIL; g.fill(); g.strokeStyle = SIL_EDGE; g.lineWidth = 6; g.stroke();
  if (u < 0.5) { arm(-1); arm(1); }
  g.fillStyle = SIL; g.beginPath(); g.ellipse(200, 205, 104, 118, 0, 0, 7); g.fill(); g.strokeStyle = SIL_EDGE; g.lineWidth = 6; g.stroke();
  if (u >= 0.5) { arm(-1); arm(1); }
  for (const ex of [156, 244]) {
    const ry = 44 * (1 - 0.92 * lid);
    g.fillStyle = "#ffffff"; g.beginPath(); g.ellipse(ex, 200, 34, Math.max(3, ry), 0, 0, 7); g.fill();
    if (lid < 0.6) { g.fillStyle = SIL; g.beginPath(); g.ellipse(ex + 14 * lx, 200 + 18 * ly * (1 - lid), 13, Math.min(15, ry * 0.5), 0, 0, 7); g.fill(); }
  }
};
const sil = (out: Stage, x: number, y: number, z: number, u: number, lid: number, lx = 0, ly = 0, s = 1) =>
  fxAt(out, `sil${q(u, 10)}|${q(lid, 4)}|${q(lx, 4)}|${q(ly, 4)}`, 400, 700, (p) => fxSil(p, q(u, 10), q(lid, 4), q(lx, 4), q(ly, 4)), x, y + 0.83 * s, z, 0.95 * s, 1.66 * s);
/** a meat bone, 300 x 120 */
const fxBone = (p: Pen) => {
  p.poly([[70, 48], [230, 48], [230, 72], [70, 72]], "#f6ecd6", 7);
  for (const x of [58, 242]) for (const dy of [-18, 18]) p.ell(x, 60 + dy, 26, 24, "#f6ecd6", 7);
  p.poly([[74, 52], [226, 52], [226, 68], [74, 68]], "#f6ecd6", 0);
};
/** stomach growl: wavy ink lines, 300 x 300 (u wobbles) */
const fxGrowl = (p: Pen, u: number) => {
  const g = p.g; g.lineCap = "round"; g.strokeStyle = INK;
  for (let k = 0; k < 3; k++) {
    g.lineWidth = 11; g.beginPath();
    for (let i = 0; i <= 24; i++) { const x = 40 + i * 9, y = 80 + 70 * k + 16 * Math.sin(i * 1.1 + u * 6.3 + k); i ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
  }
};
const crumbs = (out: Stage, t: number, t0: number, x: number, y: number, z: number, s = 0.7) => {
  burst(out, t, t0, x, y, z, s, "#e8c58a", 0.3);
  puff(out, t, t0 + 0.05, x, y, z, s * 1.2, 0.6);
};

// ---- painted effects ----
/** an emoji food card, 300 x 300 */
const fxFood = (p: Pen, e: string) => { const g = p.g; g.font = '220px "Noto Color Emoji"'; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(e, 150, 165); };
/** speed lines streaming up past the camera, 400 x 800 (u scrolls) */
const fxSpeed = (p: Pen, u: number) => {
  const g = p.g; g.lineCap = "round";
  for (let i = 0; i < 9; i++) {
    const x = 30 + 340 * hh(i, 3), len = 160 + 220 * hh(i, 5), y = ((1 - u - hh(i, 7)) % 1 + 1) % 1 * (800 + len) - len;
    g.strokeStyle = `rgba(235,240,255,${(0.18 + 0.25 * hh(i, 11)).toFixed(2)})`; g.lineWidth = 5 + 6 * hh(i, 13);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + len); g.stroke();
  }
};
/** the crack spreading over the platform top, 512 x 512 (u = how far it has run) */
const fxCrack = (p: Pen, u: number) => {
  const g = p.g; g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = INK;
  const arms: [number, number][][] = [
    [[256, 256], [210, 200], [190, 140], [130, 100], [90, 30]], [[256, 256], [320, 290], [360, 360], [430, 390], [500, 470]],
    [[256, 256], [300, 200], [380, 170], [470, 90]], [[256, 256], [200, 310], [150, 330], [60, 420]], [[210, 200], [150, 210], [40, 190]],
  ];
  for (const a of arms) {
    const n = Math.max(1, Math.round((a.length - 1) * clamp01(u)));
    g.lineWidth = 24; g.beginPath(); g.moveTo(a[0][0], a[0][1]);
    for (let i = 1; i <= n; i++) g.lineTo(a[i][0], a[i][1]);
    g.stroke();
  }
};
const speed = (out: Stage, t: number, x: number, y: number, z: number, s = 1) => {
  const u = q((t * 2.2) % 1, 24);
  fxAt(out, `speed${u}`, 400, 800, (p) => fxSpeed(p, u), x, y, z, 1.1 * s, 2.2 * s, 0, { soft: true });
};
const heart = (out: Stage, t: number, t0: number, t1: number, x: number, y: number, z: number, s = 0.42) => {
  const k = life(t, t0, t1);
  if (k > 0.02) fxAt(out, "heart", 300, 300, fxHeart, x, y + 0.05 * Math.sin(t * 4), z, s * k, s * k, 0.1 * Math.sin(t * 3));
};

// ---------------- "Hibernação" effects ----------------
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const PX = ST.PX;
/** the wall panel: header, big number, "ANOS", an almost empty trip bar; 800 x 750 */
const fxPanel = (p: Pen, txt: string) => {
  const g = p.g; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillStyle = INK; g.beginPath(); g.roundRect(8, 8, 784, 734, 56); g.fill();
  g.fillStyle = "#06121c"; g.beginPath(); g.roundRect(30, 30, 740, 690, 42); g.fill();
  g.strokeStyle = "#39d6ff"; g.lineWidth = 8; g.beginPath(); g.roundRect(46, 46, 708, 658, 32); g.stroke();
  g.fillStyle = "#39d6ff"; g.font = "900 54px Inter, Arial"; g.fillText("TEMPO ATÉ O POUSO", 400, 120);
  const dead = txt === "--";
  g.fillStyle = dead ? "#3a5566" : "#ffd23a"; g.font = `900 ${dead ? 300 : 330}px Inter, Arial`; g.fillText(txt, 400, 345);
  g.fillStyle = "#e8f6ff"; g.font = "900 96px Inter, Arial"; g.fillText(dead ? "" : "ANOS", 400, 535);
  g.fillStyle = "#12303f"; g.beginPath(); g.roundRect(90, 620, 620, 46, 23); g.fill();
  g.fillStyle = "#39d6ff"; g.beginPath(); g.roundRect(90, 620, 34, 46, 23); g.fill();
};
/** the bridge monitor, 800 x 500; state: code | grant | list | nosleep | cycle (u = animation 0..1, b = blink) */
const fxScreen = (p: Pen, st: string, u: number, b: number) => {
  const g = p.g; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillStyle = INK; g.beginPath(); g.roundRect(6, 6, 788, 488, 36); g.fill();
  g.fillStyle = "#04100a"; g.beginPath(); g.roundRect(24, 24, 752, 452, 24); g.fill();
  const txt = (s: string, y: number, size: number, col: string) => { g.fillStyle = col; g.font = `900 ${size}px Inter, Arial`; g.fillText(s, 400, y); };
  if (st === "code") {
    g.font = "bold 30px DejaVu Sans Mono, monospace"; g.textAlign = "left";
    for (let r = 0; r < 9; r++) { let line = ""; for (let c = 0; c < 28; c++) line += "0123456789ABCDEF#$%"[Math.floor(hh(r * 31 + c, Math.floor(u * 14)) * 19)]; g.fillStyle = `rgba(61,255,122,${(0.35 + 0.6 * hh(r, 5)).toFixed(2)})`; g.fillText(line, 50, 62 + r * 36); }
    g.textAlign = "center"; txt("INVADINDO SISTEMA...", 400, 52, "#e6ffe9");
    g.fillStyle = "#0c2a16"; g.beginPath(); g.roundRect(90, 410, 620, 34, 17); g.fill(); g.fillStyle = "#3dff7a"; g.beginPath(); g.roundRect(90, 410, 40 + 580 * u, 34, 17); g.fill();
  } else if (st === "grant") {
    txt("ACESSO", 170, 110, "#3dff7a"); txt("CONCEDIDO", 290, 110, "#3dff7a");
    g.strokeStyle = "#3dff7a"; g.lineWidth = 22; g.lineCap = "round"; g.beginPath(); g.moveTo(330, 390); g.lineTo(380, 440); g.lineTo(480, 350); g.stroke();
  } else if (st === "list") {
    txt("PASSAGEIROS", 90, 58, "#39d6ff"); txt("5000 DORMINDO", 190, 92, "#e8f6ff");
    txt("CICLO DE SONO", 300, 58, "#39d6ff"); txt(b ? "ENCERRADO" : "ENCERRADO.", 390, 96, "#ffd23a");
  } else if (st === "nosleep") {
    g.fillStyle = "#1a2a3a"; g.beginPath(); g.roundRect(140, 90, 520, 210, 50); g.fill(); g.strokeStyle = "#8fd0ff"; g.lineWidth = 10; g.stroke();
    g.fillStyle = "#8fd0ff"; g.font = "900 120px Inter, Arial"; g.fillText("Zzz", 400, 200);
    g.strokeStyle = "#ff3b30"; g.lineWidth = 34; g.lineCap = "round"; g.beginPath(); g.moveTo(190, 60); g.lineTo(610, 330); g.moveTo(610, 60); g.lineTo(190, 330); g.stroke();
    txt("VOLTAR A DORMIR:", 385, 50, "#e8f6ff"); txt("IMPOSSÍVEL", 442, 62, b ? "#ff3b30" : "#ffd23a");
  } else {
    g.lineCap = "round"; g.strokeStyle = "#39d6ff"; g.lineWidth = 30; g.beginPath(); g.arc(400, 195, 120, 0.5, 5.4); g.stroke();
    g.fillStyle = "#39d6ff"; g.beginPath(); g.moveTo(520, 120); g.lineTo(560, 200); g.lineTo(460, 190); g.closePath(); g.fill();
    g.strokeStyle = "#ff3b30"; g.lineWidth = 26; g.beginPath(); g.moveTo(330, 90); g.lineTo(390, 160); g.lineTo(340, 200); g.lineTo(420, 300); g.stroke();
    txt("CICLO INTERROMPIDO", 375, 56, b ? "#ff3b30" : "#ffd23a"); txt("SEM RETORNO", 442, 52, "#e8f6ff");
  }
};
/** a service robot: dome head with a screen face, antenna, body, wheel base; 400 x 640 (blink 0/1, talk 0/1) */
const fxRobot = (p: Pen, blink: number, talk: number) => {
  const g = p.g;
  p.ell(200, 585, 120, 36, "#2a2d3a", 10);
  p.poly([[110, 300], [290, 300], [310, 540], [90, 540]], "#c9d3e6", 12);
  p.poly([[130, 330], [270, 330], [275, 400], [125, 400]], "#9fb0cc", 0);
  p.ell(200, 470, 22, 22, "#ffd23a", 8);
  p.stroke([[110, 340], [50, 430]], 16, INK); p.stroke([[110, 340], [50, 430]], 9, "#c9d3e6");
  p.stroke([[290, 340], [350, 430]], 16, INK); p.stroke([[290, 340], [350, 430]], 9, "#c9d3e6");
  p.ell(200, 220, 150, 130, "#dfe7f4", 12);
  p.ell(200, 225, 118, 92, "#10131c", 8);
  const eh = blink ? 4 : 28;
  p.ell(150, 215, 22, eh, "#39d6ff", 0); p.ell(250, 215, 22, eh, "#39d6ff", 0);
  if (talk) p.ell(200, 270, 30, 16, "#39d6ff", 0); else p.stroke([[160, 268], [200, 280], [240, 268]], 9, "#39d6ff");
  p.stroke([[200, 92], [200, 40]], 12, INK); p.ell(200, 34, 18, 18, "#ff4a3a", 8);
};
/** frost lace on glass, 400 x 640 */
const fxFrost = (p: Pen) => {
  const g = p.g; g.lineCap = "round"; g.strokeStyle = "rgba(240,250,255,.85)";
  for (let i = 0; i < 26; i++) {
    const x = 20 + 360 * hh(i, 1), y = 20 + 600 * hh(i, 2), a = hh(i, 3) * 6.28, l = 40 + 90 * hh(i, 4);
    g.lineWidth = 5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.moveTo(x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5); g.lineTo(x + Math.cos(a + 0.8) * l * 0.5 + Math.cos(a) * l * 0.5, y + Math.sin(a + 0.8) * l * 0.5 + Math.sin(a) * l * 0.5); g.stroke();
  }
  g.fillStyle = "rgba(225,242,255,.22)"; g.fillRect(0, 0, 400, 640);
};

// ---- the cast ----
const HERO: Who = { i: 1, o: HEROI, okey: "heroi" };
const HERO_OLD = old(HERO);
const PHRASES = ["BOM DIA, PASSAGEIRO!", "TUDO SOB CONTROLE.", "TENHA UM ÓTIMO DIA!", "AGUARDE, POR FAVOR."];
/** a robot: bobbing, blinking, talking while its bubble is up */
const robot = (out: Stage, t: number, k: number, x: number, z: number, talk: boolean, s = 1) => {
  const bl = q((t * 0.7 + k * 0.31) % 1, 10) > 0.93 ? 1 : 0, tk = talk ? (Math.floor(t * 6 + k) % 2) : 0, dy = 0.03 * Math.sin(t * 2.4 + k);
  fxAt(out, `rob${bl}${tk}`, 400, 640, (p) => fxRobot(p, bl, tk), x, 0.8 * s + dy, z, 1.0 * s, 1.6 * s);
  blob(out, x, 0, z, s * 0.9);
};
/** the same few phrases, over and over: a bubble every 1.5 s per robot */
const robotSay = (out: Stage, t: number, k: number, x: number, z: number, from: number, s = 1) => {
  const t0 = from + 0.6 * k;
  if (t < t0) return false;
  const tau = (t - t0) % 2.4;
  if (tau >= 0.95) return false;
  sayW(out, PHRASES[k % PHRASES.length], t, t - tau, t - tau + 0.95, x, 2.15 * s, z, 1.25);
  return true;
};
/** sleepers fill every tube within range of the camera */
const sleepers = (cam: CamInfo, out: Stage, range: number, skip = -1) => {
  for (const sd of [-1, 1]) for (let ti = 0; ti < 3; ti++) for (let k = 0; k < ST.TUBE_N; k++) {
    const z = ST.tubeZ(k);
    if (Math.abs(z - cam.pos.z) > range || (sd < 0 && ti === 0 && k === skip)) continue;
    const who: Who = { i: 100 + ((k * 3 + ti) % 7), o: DORMENTES[(k + ti * 2 + (sd < 0 ? 0 : 1)) % 4], okey: "dm" + ((k + ti * 2 + (sd < 0 ? 0 : 1)) % 4) };
    put(cam, out, who, sd * (ST.TUBE_X + 0.15), z, 0, { blink: 1, noBlob: true, scale: 0.88 }, [], ST.TIER_Y[ti] + 0.2);
  }
};

// ---- the shots ----
const pod = (_f: number, t: number, cam: CamInfo, out: Stage) => {
  const open = t > ST.W_SOZINHAS + 0.35;
  put(cam, out, HERO, ST.POD_X + 1.1, 0, t, { expr: t < ST.W_ESCURO ? "neutral" : "dazed", blink: open ? undefined : 1, roll: Math.PI / 2, noBlob: true, facing: 0 }, [ST.W_ESCURO], 1.12);
};
const panel = (_f: number, t: number, cam: CamInfo, out: Stage) => {
  const [hx, , hz] = [PX - 0.6, 0, -2.3];
  const sh = t >= ST.W_NOVENTA - 0.05;
  put(cam, out, HERO, hx, hz, t, { expr: sh ? "shock" : t < ST.W_PAINEL ? "dazed" : "nervous", facing: 1, headTilt: sh ? 4 : -2, tilt: sh ? tremble(t, 0.5) : 0 }, [ST.W_NOVENTA - 0.05]);
  if (t < 4.0) return;
  const n = t < ST.W_NOVENTA ? "--" : String(Math.min(90, Math.round(((t - ST.W_NOVENTA) / 0.5) * 9) * 10));
  const k = t < ST.W_NOVENTA ? 1 : pop(t, ST.W_NOVENTA);
  fxAt(out, `pan${n}`, 800, 750, (p) => fxPanel(p, n), ST.PAN_AT[0], ST.PAN_AT[1], ST.PAN_AT[2], 1.6 * k, 1.5 * k, 0, { wallYaw: 0 });
};
const walkHero = (cam: CamInfo, out: Stage, t: number, side: boolean) => {
  const z = ST.walkZ(t), ph = ((ST.WALK_V * (t - ST.WALK_T0)) / 1.5) % 1;
  if (side) putSide(cam, out, HERO, 0, z, t, [0, -1], { mode: "march", phase: ph, stride: 0.9, expr: "dazed" });
  else put(cam, out, HERO, 0, z, t, { mode: "stroll", phase: ph, back: true, expr: "dazed" });
};
const walk = (_f: number, t: number, cam: CamInfo, out: Stage) => { walkHero(cam, out, t, true); sleepers(cam, out, 36); };
const empty = (_f: number, t: number, cam: CamInfo, out: Stage) => { walkHero(cam, out, t, false); sleepers(cam, out, 70); };
const tubes = (_f: number, t: number, cam: CamInfo, out: Stage) => { sleepers(cam, out, 30); };
const frozen = (_f: number, t: number, cam: CamInfo, out: Stage) => {
  sleepers(cam, out, 28, ST.K6);
  const z = ST.tubeZ(ST.K6);
  put(cam, out, { i: 104, o: DORMENTES[1], okey: "dmMain" }, -(ST.TUBE_X + 0.15), z, t, { blink: 1, noBlob: true, scale: 0.88 }, [], ST.TIER_Y[0] + 0.2);
  fxAt(out, "frost", 400, 640, fxFrost, -(ST.TUBE_X - 0.3), ST.TIER_Y[0] + 1.2, z, 0.95, 1.9, 0, { wallYaw: Math.PI / 2, soft: true });
  put(cam, out, HERO, -3.9, z - 0.8, t, { expr: t < ST.W_TUBOS ? "shock" : "nervous", facing: -1, headTilt: -4 }, [ST.W_TUBOS]);
};
const door = (_f: number, t: number, cam: CamInfo, out: Stage) => {
  const hits = [20.5, 21.0, 21.4, 21.95];
  const e = Math.max(0, ...hits.map((h) => bump(t, h, 0.1)));
  put(cam, out, HERO, 0.0, ST.ZD + 0.9, t, { back: true, tilt: -7 * e + tremble(t, 0.3), headTilt: 0 }, []);
  for (const h of hits) { burst(out, t, h, 0.0, 3.0, ST.ZD + 0.3, 1.1, "#ffe9a8", 0.25); }
  glowC(out, [255, 60, 50], 0, 6.5, ST.ZD + 0.6, 2.4 + 0.5 * Math.sin(t * 6));
};
const consoleHero = (cam: CamInfo, out: Stage, t: number, expr: Expr, extra: Partial<Act> = {}, dx = 0) => {
  put(cam, out, HERO, ST.HACK_AT[0] + dx, ST.HACK_AT[2], t, { expr, facing: 0, ...extra }, [ST.W_DESCOBRE, ST.W_NINGUEM, ST.W_CICLO]);
};
const screen = (out: Stage, t: number) => {
  const st = ST.screenAt(t), u = st === "code" ? q(clamp01((t - ST.W_HACKEAR + 0.3) / 1.8), 14) : q((t * 3) % 1, 14), b = Math.floor(t * 4) % 2;
  const key = `scr${st}${u}${st === "nosleep" || st === "cycle" || st === "list" ? b : 0}`;
  fxAt(out, key, 800, 500, (p) => fxScreen(p, st, u, b), ST.SCR_AT[0], ST.SCR_AT[1], ST.SCR_AT[2] + 0.05, 2.0, 1.25, 0, { wallYaw: 0 });
};
const hack = (_f: number, t: number, cam: CamInfo, out: Stage) => {
  consoleHero(cam, out, t, t < ST.W_HACKEAR ? "stern" : "nervous", { headTilt: 3 * Math.sin(t * 9) });
  screen(out, t);
  for (let k = 0; k < 8; k++) burst(out, t, ST.W_HACKEAR + 0.25 * k, ST.HACK_AT[0] + 0.5 * Math.sin(k * 2.3), 1.05, ST.HACK_AT[2] - 0.4, 0.35, "#7dffe8", 0.15);
};
const learn = (_f: number, t: number, cam: CamInfo, out: Stage) => {
  consoleHero(cam, out, t, t < ST.W_NINGUEM ? "dazed" : "shock", { tilt: t > ST.W_NINGUEM ? tremble(t, 0.6) : 0 });
  screen(out, t);
  if (t > ST.W_NINGUEM) glowC(out, [255, 60, 50], ST.SCR_AT[0], 2.0, ST.SCR_AT[2] + 0.5, 3.0 + 0.4 * Math.sin(t * 7));
};
const cycle = (_f: number, t: number, cam: CamInfo, out: Stage) => {
  consoleHero(cam, out, t, t < ST.W_INTERROMPIDO ? "pained" : "shock", { tilt: tremble(t, 0.7), headTilt: -4 }, 0.5);
  screen(out, t);
  glowC(out, [255, 60, 50], ST.SCR_AT[0], 2.0, ST.SCR_AT[2] + 0.5, 3.0 + 0.5 * Math.sin(t * 7));
  burst(out, t, ST.W_INTERROMPIDO, ST.SCR_AT[0], 1.9, ST.SCR_AT[2] + 0.3, 1.8, "#ff8a7a", 0.3);
};
const RING: [number, number][] = [[-1.7, 0.0], [1.7, 0.0], [-0.9, -1.5], [0.9, -1.5]];
const ringBots = (cam: CamInfo, out: Stage, t: number, close: number, say: boolean) => {
  const [hx, , hz] = ST.ROB_AT;
  RING.forEach(([dx, dz], k) => {
    const r = lerp(1, 0.62, close), x = hx + dx * r, z = hz + dz * r;
    robot(out, t, k, x, z, say && robotSay(out, t, k, x, z, ST.W_ROBOS - 0.1 + 0.0 * k));
  });
};
const robots = (_f: number, t: number, cam: CamInfo, out: Stage) => {
  const close = smooth((t - ST.W_CERCADO) / 1.6);
  ringBots(cam, out, t, close, true);
  put(cam, out, HERO, ST.ROB_AT[0], ST.ROB_AT[2], t, { expr: t < ST.W_ROBOS ? "nervous" : "shock", facing: 0, look: 0.5 * Math.sin(t * 2.2) }, [ST.W_ROBOS]);
};
const phrases = (_f: number, t: number, cam: CamInfo, out: Stage) => {
  ringBots(cam, out, t, 1, true);
  put(cam, out, HERO, ST.ROB_AT[0], ST.ROB_AT[2], t, { expr: "pained", facing: 0, look: 0.5 * Math.sin(t * 2.2), tilt: tremble(t, 0.4) }, []);
  const u = q((t * 1.5) % 1, 20); fxAt(out, `sweat${u}`, 300, 300, (pp) => fxSweat(pp, u), ST.ROB_AT[0] + 0.15, 1.95, ST.ROB_AT[2] + 0.15, 0.4, 0.4, 0, {});
};
const sideBots = (cam: CamInfo, out: Stage, t: number) => {
  [[-3.3, -4.4], [3.3, -4.4]].forEach(([x, z], k) => { robot(out, t, k + 1, ST.BX + x, z, robotSay(out, t, k * 2, ST.BX + x, z, ST.W_ENCARA - 0.2 + 0.6 * k)); });
};
const windowShot = (_f: number, t: number, cam: CamInfo, out: Stage) => {
  put(cam, out, HERO, ST.HER_AT[0], ST.HER_AT[2], t, { back: true, tilt: tremble(t, 0.25) }, []);
  sideBots(cam, out, t);
};
const oldShot = (_f: number, t: number, cam: CamInfo, out: Stage) => {
  const aged = t >= ST.W_ENVELHECER + 0.1;
  put(cam, out, aged ? HERO_OLD : HERO, ST.HER_AT[0], ST.HER_AT[2], t, { expr: t < ST.W_ENVELHECER ? "dazed" : t < ST.W_MORRER ? "pained" : t < ST.W_VIAGEM ? "stern" : "pained", facing: 0, headTilt: -4, tilt: tremble(t, 0.3) }, [ST.W_ENVELHECER, ST.W_MORRER]);
  puff(out, t, ST.W_ENVELHECER, ST.HER_AT[0], 1.2, ST.HER_AT[2] + 0.2, 0.9, 0.5);
  sideBots(cam, out, t);
};
export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = ALL[id - 1];
  LNAME = s.light;
  findSun(cam, SUN);
  const fn = { pod, panel, walk, empty, tubes, frozen, door, hack, learn, cycle, robots, phrases, window: windowShot, old: oldShot }[s.place];
  if (fn) fn(Math.round(t * FPS), t, cam, out);
  return out;
};
export { FPS, INK };
