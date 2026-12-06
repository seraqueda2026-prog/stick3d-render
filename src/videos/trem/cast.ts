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
import { FPS, ALL, smooth, clamp01, V3, CL, HW, SEC_X, BQ, SPIKE_X, LASERS, FROZEN, trainX, heroAt, ramX, HIT1, HIT2, IMPACT, KICK1, KICK2, KICK3 } from "./story";
import { fxDigits, GREEN, RED } from "./props";
import { HEROI, RAGS, RICH, GUARDA, GELO } from "./elenco";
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


// ---------------- "O trem sem fim": our new cast in the skill style ----------------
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

// ---- the cast ----
const HERO: Who = { i: 1, o: HEROI, okey: "heroi" };
const rag = (k: number): Who => ({ i: 10 + k, o: RAGS[k % RAGS.length], okey: "rag" + (k % RAGS.length) });
const rich = (k: number): Who => ({ i: 30 + k, o: RICH[k % RICH.length], okey: "rich" + (k % RICH.length) });
const guard = (k: number): Who => ({ i: 50 + k, o: GUARDA, okey: "guarda" });
const ICE: Who = { i: 70, o: GELO, okey: "gelo" };
/** front or back view by where the camera is: someone facing +x (dir 1) or -x (dir -1) */
const facingCam = (cam: CamInfo, x: number, dir: number) => (cam.pos.x - x) * dir > 0;
/** the hero wherever the story has him, with a pose */
const hero = (cam: CamInfo, out: Stage, t: number, a: Act, swaps: number[] = []) => {
  const h = heroAt(t), [x, , z] = h.p;
  if (h.mode === "kick") { putSide(cam, out, HERO, x, z, t, [1, 0], { mode: "kick", pose: h.pose ?? 0, expr: a.expr ?? "stern" }, swaps); return h; }
  if (h.mode === "walk" || h.mode === "run") {
    const fw = facingCam(cam, x, 1);
    put(cam, out, HERO, x, z, t, { ...a, mode: "march", phase: (t * (h.mode === "run" ? 3.0 : 1.9)) % 1, back: !fw }, swaps);
    return h;
  }
  put(cam, out, HERO, x, z, t, a, swaps);
  return h;
};
/** the rebels behind him, everyone facing / moving along +x */
const crowd = (cam: CamInfo, out: Stage, t: number, x0: number, n: number, a: Act & { moving?: boolean }, gap = 0.85) => {
  for (let k = 0; k < n; k++) {
    const x = x0 - 0.9 - Math.floor(k / 2) * gap - 0.25 * hh(k, 3), z = (k % 2 ? 0.45 : -0.5) + 0.15 * (hh(k, 4) - 0.5);
    const fw = facingCam(cam, x, 1);
    put(cam, out, rag(k), x, z, t, { ...a, back: !fw, mode: a.moving ? "march" : a.mode, phase: a.moving ? (t * 2.4 + hh(k, 5)) % 1 : 0, headTilt: 3 * Math.sin(t * 1.3 + k) });
  }
};
/** snow cards drifting around the camera (outside) */
const snowAround = (cam: CamInfo, out: Stage, t: number) => {
  const fx = cam.right.z, fz = -cam.right.x, u = q((t * 1.4) % 1, 20);
  for (const [d, o, h] of [[3, -1.0, 0], [3.5, 1.1, 0.4], [6, -2.2, 0.6], [6.5, 2.0, -0.3], [11, 0, 1.0], [11, -4, 0], [11, 4, 0.5]] as const) {
    const x = cam.pos.x + fx * d + cam.right.x * o, z = cam.pos.z + fz * d + cam.right.z * o;
    fxAt(out, `snow${u}${d}`, 300, 600, (p) => fxSnow(p, (u + d * 0.13) % 1), x, cam.pos.y + h, z, d * 0.55, d * 1.1, 0, { soft: true });
  }
};

// ---- the shots ----
type Seat = [number, number, "sit" | "stand", number];
const TAILP: Seat[] = [[1.6, -1.25, "sit", 0.28], [4.2, -1.25, "sit", 0.28], [6.9, -1.25, "sit", 0.28], [9.4, -1.25, "sit", 0.28], [12.0, -1.25, "sit", 0.28],
  [3.0, 1.05, "stand", 0], [5.6, 1.1, "stand", 0], [8.3, 1.0, "stand", 0], [11.0, 1.1, "stand", 0], [14.2, 1.05, "stand", 0],
  [22.4, -1.25, "sit", 0.28], [25.0, 1.05, "stand", 0], [27.6, -1.25, "sit", 0.28], [28.9, 1.05, "stand", 0]];
const tailPeople = (cam: CamInfo, out: Stage, t: number, expr: Expr) =>
  TAILP.forEach(([x, z, m, y], k) => put(cam, out, rag(k), x, z, t, { mode: m, expr: k % 3 === 0 ? "dazed" : expr, noBlob: m === "sit", headTilt: 3 * Math.sin(t * 0.8 + k), look: 0.3 * Math.sin(k) }, [], y));
const tail = (f: number, t: number, cam: CamInfo, out: Stage) => {
  hero(cam, out, t, { expr: "stern", look: 0.25 * Math.sin(t * 1.1) });
  tailPeople(cam, out, t, "pained");
};
const outside = (f: number, t: number, cam: CamInfo, out: Stage) => {
  snowAround(cam, out, t);
  put(cam, out, ICE, FROZEN[0], FROZEN[2], t, { expr: "shock", blink: 0, prop: "out", noBlob: false });
  if (f < 234) {
    const k = life(t, 5.76, 7.85);
    if (k > 0.02) { const u = q((t * 0.35) % 1, 40), fx = cam.right.z, fz = -cam.right.x; fxAt(out, `planet${u}`, 600, 600, (p) => fxPlanet(p, u), cam.pos.x + fx * 40 - cam.right.x * 6, cam.pos.y + 13, cam.pos.z + fz * 40 - cam.right.z * 6, 13 * k, 13 * k); }
  }
  if (f >= 270) {
    mult(out, "-89°C", t, 10.0, 13.2, FROZEN[0] + 0.25, 2.42, FROZEN[2] - 0.4, 0.95, "#9fd4ff");
    icon(out, "☠️", t, 10.24, 13.2, FROZEN[0] - 0.85, 1.95, FROZEN[2] - 0.3, 0.45);
  }
};
const doors = (f: number, t: number, cam: CamInfo, out: Stage) => {
  if (f < 460) {
    const H: [number, number][] = [[CL + 2.8, -0.75], [CL + 4.2, -0.8], [CL + 2.9, 0.4], [CL + 4.3, 0.45], [CL + 3.5, 0.75]];
    H.forEach(([x, z], k) => put(cam, out, rag(k + 2), x, z, t, { expr: k % 2 ? "nervous" : "pained", tilt: tremble(t + k, 0.8), prop: k === 1 ? "fists" : null, headTilt: 2 * Math.sin(t + k) }));
    glowC(out, [255, 170, 70], CL + 3.5, 1.0, -0.2, 1.6 + 0.15 * Math.sin(t * 9));
    icon(out, "🥶", t, 13.3, 15.3, CL + 3.4, 2.15, -0.1, 0.42);
    return;
  }
  if (f < 530) {
    hero(cam, out, t, { back: true, expr: "stern" });
    icon(out, "🔒", t, 16.88, 17.7, CL * 2 - 0.2, 1.2, 0.35, 0.36);
    return;
  }
  tailPeople(cam, out, t, "pained");
};
const banquet = (f: number, t: number, cam: CamInfo, out: Stage) => {
  let k = 0;
  for (let x = BQ + 2.6; x < BQ + CL - 2.2; x += 1.1) for (const s of [-1, 1]) {
    const laugh = Math.sin(t * 3 + k * 1.7) > 0;
    put(cam, out, rich(k), x, s * 1.0, t, { mode: "sit", expr: laugh ? "laugh" : "grin", noBlob: true, headTilt: 4 * Math.sin(t * 2.2 + k), prop: k % 5 === 2 ? ["glass", 0] : null }, [], 0.2);
    k++;
  }
  put(cam, out, rich(3), BQ + CL - 1.4, 0.0, t, { expr: "laugh", prop: ["glass", 0], headTilt: 5 * Math.sin(t * 2) });
  icon(out, "✨", t, 19.6, 21.2, BQ + 6, 2.2, 0.0, 0.5);
  icon(out, "🍗", t, 24.6, 26.1, BQ + 8.6, 1.35, 0.3, 0.34);
  icon(out, "🍰", t, 25.0, 26.1, BQ + 9.6, 1.45, 0.1, 0.32);
  icon(out, "🍷", t, 25.3, 26.1, BQ + 10.4, 1.4, 0.25, 0.3);
};
const bars = (f: number, t: number, cam: CamInfo, out: Stage) => {
  hero(cam, out, t, { expr: t < 22.5 ? "stern" : "pained", prop: "bar", look: -0.2 });
  put(cam, out, rag(4), 4.6, -1.25, t, { mode: "sit", expr: "dazed", noBlob: true, prop: "bar" }, [], 0.28);
  icon(out, "🤢", t, 22.56, 23.75, 6.75, 2.0, -0.6, 0.26);
};
const revolt = (f: number, t: number, cam: CamInfo, out: Stage) => {
  if (f < 827) {
    const up = t > 26.3;
    hero(cam, out, t, { expr: up ? "stern" : "neutral", prop: up ? "fists" : null }, [26.3]);
    crowd(cam, out, t, CL * 2 - 2.2, 8, { expr: up ? "stern" : "nervous", prop: t > 26.9 ? "fists" : null });
    icon(out, "✊", t, 26.9, 27.6, CL * 2 - 2.2, 2.25, 0.3, 0.38);
    return;
  }
  if (f < 876) {
    hero(cam, out, t, { expr: "stern" });
    for (const [k, xd] of [[KICK1, CL * 2], [KICK2, CL * 3], [KICK3, CL * 4]] as const) {
      burst(out, t, k, xd + 0.1, 1.2, 0, 1.8, "#fff3b0", 0.3);
      puff(out, t, k, xd + 0.3, 0.5, 0.3, 1.2, 0.5);
    }
    return;
  }
  hero(cam, out, t, { expr: "stern" });
  crowd(cam, out, t, heroAt(t).p[0] + 2.6, 4, { expr: "stern", moving: true, prop: "fists" }, 1.1);
  icon(out, "🚂", t, 29.68, 31.0, heroAt(t).p[0] + 9, 1.7, 0, 0.75);
};
const worlds = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const aq = f >= 968;
  hero(cam, out, t, { expr: aq ? "shock" : "relief_open", look: aq ? -0.5 : 0.3 * Math.sin(t) });
  crowd(cam, out, t, heroAt(t).p[0], 6, { expr: aq ? "shock" : "relief_open", moving: true });
  if (!aq) { icon(out, "🌱", t, 31.3, 32.3, heroAt(t).p[0] - 0.4, 2.15, -0.3, 0.32); return; }
  for (let i = 0; i < 12; i++) fishAt(out, t, i, CL * 5);
  icon(out, "🐠", t, 32.8, 34.0, heroAt(t).p[0] + 0.4, 2.15, 0.2, 0.32);
};
const GPOS: [number, number][] = [[CL * 6 + 7.6, -0.55], [CL * 6 + 7.6, 0.1], [CL * 6 + 7.6, 0.7], [CL * 6 + 8.8, -0.3], [CL * 6 + 8.8, 0.4]];
const guards = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const lit = smooth((t - 35.55) / 0.12);
  GPOS.forEach(([x, z], k) => {
    put(cam, out, guard(k), x, z, t, { expr: "stern", back: !facingCam(cam, x, -1), headTilt: 2 * Math.sin(t + k) });
    if (lit > 0.02 && facingCam(cam, x, -1)) glowC(out, [255, 240, 190], x - 0.25, 1.25, z, 0.9 * lit);
  });
  hero(cam, out, t, { expr: "nervous", back: !facingCam(cam, heroAt(t).p[0], 1) });
  crowd(cam, out, t, heroAt(t).p[0], 6, { expr: "nervous" });
  icon(out, "👀", t, 35.7, 36.5, CL * 6 + 8.2, 2.35, 0.1, 0.3);
};
const traps = (f: number, t: number, cam: CamInfo, out: Stage) => {
  hero(cam, out, t, { expr: "nervous", prop: t > 36.6 ? "out" : null });
  crowd(cam, out, t, heroAt(t).p[0], 6, { expr: "shock" });
  icon(out, "⚠️", t, 36.56, 38.4, CL * 7 + 4.2, 2.05, 0.0, 0.42);
  burst(out, t, 37.14, SPIKE_X, 0.4, 0, 1.3, "#ff6a4a", 0.3);
  for (const [x, y] of LASERS) glowC(out, [255, 60, 60], x, y, 0, 0.35);
};
const security = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const hx = ramX(t);
  [[hx - 0.9, -0.42], [hx - 0.9, 0.42], [hx - 1.9, -0.42], [hx - 1.9, 0.42]].forEach(([x, z], k) => {
    if (f >= 1310) return;
    if (f < 1257) put(cam, out, rag(k + 1), x, z, t, { expr: "stern", back: !facingCam(cam, x, 1), prop: "fists" });
    else putSide(cam, out, rag(k + 1), x, z, t, [1, 0], { mode: "march", phase: 0.25, stride: 0.6, expr: "stern" });
  });
  hero(cam, out, t, { expr: "stern", back: !facingCam(cam, heroAt(t).p[0], 1), prop: t > 41.0 && t < IMPACT ? "fists" : null });
  if (f < 1310) crowd(cam, out, t, SEC_X - 3.4, 2, { expr: "stern" });
  burst(out, t, HIT1, SEC_X - 0.2, 1.0, 0, 1.4, "#fff3b0", 0.3);
  burst(out, t, HIT2, SEC_X - 0.2, 1.0, 0, 1.6, "#fff3b0", 0.3);
  burst(out, t, IMPACT, SEC_X + 0.2, 1.0, 0, 2.6, "#ffffff", 0.4);
  puff(out, t, IMPACT + 0.25, SEC_X + 1.2, 0.4, 0, 2.2, 0.9);
  icon(out, "💥", t, IMPACT, 44.6, SEC_X - 0.3, 2.0, 0.5, 0.45);
  const o = smooth((t - IMPACT) / 0.4);
  if (o > 0.02) glowAt(out, SEC_X + 0.6, 1.2, 0, 2.6 * o);
};
const corridor = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const close = f >= 1398 && f < 1461;
  const h = hero(cam, out, t, { expr: close ? (t < 47.7 ? "nervous" : "stern") : "stern", back: !close && !facingCam(cam, heroAt(t).p[0], 1) }, [47.7]);
  if (close && t > 46.9) { const u = q((t * 1.5) % 1, 12); fxAt(out, `sweat${u}`, 300, 300, (p) => fxSweat(p, u), h.p[0] + 0.12, 1.85, h.p[2], 0.45, 0.45); }
  if (f >= 1461) {
    const pct = Math.round(100 - 96 * smooth((t - 48.76) / 1.9));
    mult(out, `VOLTAR: ${pct}%`, t, 48.7, 52.7, h.p[0] + 0.15, 2.45, h.p[2], 1.05, pct < 30 ? RED : "#ffd23a");
    if (t > 51.0) glowAt(out, h.p[0] + 8, 1.4, 0, 3 + 6 * smooth((t - 51) / 1.2));
  }
};
export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = ALL[id - 1], f = Math.round(t * FPS);
  LNAME = s.light;
  findSun(cam, SUN);
  const fn = { tail, outside, doors, banquet, bars, revolt, worlds, guards, traps, security, corridor }[s.place];
  if (fn) fn(f, t, cam, out);
  return out;
};
export { FPS, INK };
