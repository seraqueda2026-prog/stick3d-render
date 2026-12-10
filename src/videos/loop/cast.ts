// Our cast as lit flat sprites in the 3D world. Each frame every character asks for a drawing (a key + a draw call);
// the pool keeps one canvas per distinct drawing, so soldiers marching in step share canvases (7 head shapes x 4
// outfits). Characters are yaw-only billboards shaded by cardShade() (scene tint, bright floor, side gradient toward
// the sun, painted crescent in the drawing); standing ones get a soft multiply contact blob. Effects are unlit cards.
// Cards, effects and blobs live on the NOINK layer so the world ink pass never outlines their quads.
import * as THREE from "three";
import {
  Pen, bodyFront, bodySide, fxBurst, fxStars, fxCreak, fxShadow, fxContact, fxPuff, fxSplash, fxRing, SKINS, INK, mix,
  Outfit, Expr, FrontOpts, SideOpts, Prop,
} from "./toon";
import * as ST from "./story";
import { FPS, ALL, smooth, clamp01, V3, easeOut, lerp, W as WD, HX0, BENCH, PILOT, H1X, M1, H100, M100, L0, LT1, J0, JT0, JT1, slow } from "./story";
import { HEROL, PILOTO } from "./elenco";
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
  scale?: number; mirror?: boolean; yaw?: number; geo?: "body" | "swing" | "pup"; roll?: number; pitch?: number; size?: [number, number, number]; sx?: number; sy?: number;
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

// ================= "Gravidade": poses, effects and scenes =================
const W = WD;
const TAU = Math.PI * 2;
const osc = (t: number, f: number, ph = 0) => Math.sin(TAU * (f * t + ph));
const sm = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
const HCL = 0.84; // feet -> body centre at scale 1 (m)
export const HH_M = 0.48; // one head height in metres
type Pose = { expr?: Expr; hands?: [number, number, number, number]; legs?: [number, number, number, number]; prop?: Prop; mode?: FrontOpts["mode"]; phase?: number;
  look?: number; tilt?: number; headTilt?: number; blink?: number; facing?: -1 | 0 | 1; back?: boolean; lift?: number; roll?: number; sx?: number; sy?: number; scale?: number; noBlob?: boolean };
type HP = Pose & { c: V3; skin: number; hu: number; ha: number; hp: number };
const skinCol = (k: number) => (k >= 3 ? "#8fd14f" : k <= 1 ? mix("#e8b48c", "#ee5a48", k) : mix("#ee5a48", "#7f98e0", Math.min(1, k - 1)));
const heroWho = (h: HP): Who => {
  const sk = q(h.skin, 8), hu = q(h.hu, 6), ha = q(h.ha, 8), hp = q(h.hp % 1, 12);
  return { i: 1, okey: `h|${sk}|${hu}|${ha}|${hp}`, o: { ...HEROL, skin: skinCol(sk), hairUp: hu, hairA: ha, hairPh: hp } };
};
const wh = (i: number, o: Outfit, tag: string): Who => ({ i, o, okey: tag });
/** one character placed by the centre of its body: handles roll and squash-and-stretch */
const putC = (cam: CamInfo, out: Stage, who: Who, c: V3, t: number, a: Pose, swaps: number[] = []) => {
  const sc = a.scale ?? 1, r = a.roll ?? 0, sy = a.sy ?? 1, sx = a.sx ?? 1;
  const dxr = -Math.sin(r) * HCL * sc * sy, dyu = Math.cos(r) * HCL * sc * sy;
  const x = c[0] - cam.right.x * dxr, z = c[2] - cam.right.z * dxr, y = c[1] - dyu;
  const lid = a.blink ?? lidAt(t, who.i, swaps);
  const pl = person(cam, who, x, y, z, { side: false, mirror: false }, { mode: a.mode ?? "stand", expr: a.expr ?? "neutral", prop: a.hands ? (["hands", ...a.hands] as Prop) : a.prop ?? null,
    phase: a.phase ?? 0, look: a.look ?? 0, tilt: a.tilt ?? 0, headTilt: a.headTilt ?? 0, blink: lid, facing: a.facing ?? 0, back: a.back, lift: a.lift ?? 60, legs: a.legs }, {}, sc);
  if (r) pl.roll = r;
  if (sx !== 1) pl.sx = sx;
  if (sy !== 1) pl.sy = sy;
  out.places.push(pl);
  if (!a.noBlob) blob(out, c[0], Math.max(0, y), c[2], sc);
};
/** world position of a hand (side -1 left / +1 right) of a character centred at c, rolled by r */
const handW = (cam: CamInfo, c: V3, r: number, side: number, hx: number, hy: number): V3 => {
  const lx = side * (0.16 + hx * HH_M), ly = 0.3 - hy * HH_M;
  const wx = lx * Math.cos(r) - ly * Math.sin(r), wy = lx * Math.sin(r) + ly * Math.cos(r);
  return [c[0] + cam.right.x * wx, c[1] + wy, c[2] + cam.right.z * wx];
};

// ---- effects ----
const fxDrops = (p: Pen, u: number) => {
  for (let i = 0; i < 9; i++) { const a = TAU * (i / 9) + hh(i, 2), d = 30 + 150 * u * (0.6 + 0.4 * hh(i, 4)), x = 200 + d * Math.cos(a), y = 200 + d * Math.sin(a) + 90 * u * u, r = 12 * (1 - 0.5 * u) + 3;
    p.poly([[x, y - r * 1.5], [x + r, y + r * 0.2], [x, y + r], [x - r, y + r * 0.2]], "#9fdcff", 4); }
};
const fxSparks = (p: Pen, u: number) => {
  const g = p.g; g.lineCap = "round";
  for (let i = 0; i < 12; i++) { const a = TAU * (i / 12) + hh(i, 5), d0 = 20 + 150 * u, d1 = d0 + 40 * (1 - u) + 12;
    g.strokeStyle = i % 2 ? "#ffd23a" : "#fff6c8"; g.lineWidth = 9 * (1 - u) + 3; g.beginPath(); g.moveTo(200 + d0 * Math.cos(a), 200 + d0 * Math.sin(a)); g.lineTo(200 + d1 * Math.cos(a), 200 + d1 * Math.sin(a)); g.stroke(); }
};
const fxSmoke = (p: Pen, u: number) => {
  for (let i = 0; i < 6; i++) { const k = (u + i / 6) % 1, x = 200 + 40 * Math.sin(i * 2 + k * 3), y = 380 - 340 * k, r = 26 + 40 * k;
    p.ell(x, y, r, r * 0.85, `rgba(60,58,70,${(0.8 * (1 - k)).toFixed(2)})`, 0); }
};
const cardAt = (out: Stage, key: string, cw: number, ch: number, draw: (p: Pen) => void, x: number, y: number, z: number, w: number, h: number, extra: Partial<FxPlace> = {}) =>
  fxAt(out, key, cw, ch, draw, x, y, z, w, h, extra.rot ?? 0, extra);
const ripple = (out: Stage, t: number, t0: number, p: V3, s = 1.1) => { if (t < t0 || t > t0 + 0.6) return; const u = q((t - t0) / 0.6, 20); cardAt(out, `ring${u}`, 600, 600, (pp) => fxRing(pp, u), p[0], p[1], p[2], s, s, { soft: true }); };
const dropsAt = (out: Stage, t: number, t0: number, p: V3, s = 1.2, dur = 0.6) => { if (t < t0 || t > t0 + dur) return; const u = q((t - t0) / dur, 20); cardAt(out, `drops${u}`, 400, 400, (pp) => fxDrops(pp, u), p[0], p[1], p[2], s, s); };
const sparksAt = (out: Stage, t: number, t0: number, p: V3, s = 0.9, dur = 0.3) => { if (t < t0 || t > t0 + dur) return; const u = q((t - t0) / dur, 20); cardAt(out, `spk${u}`, 400, 400, (pp) => fxSparks(pp, u), p[0], p[1], p[2], s, s); };
const sweatAt = (out: Stage, t: number, p: V3, s = 0.5) => { const u = q((t * 1.7) % 1, 12); cardAt(out, `sw${u}`, 300, 300, (pp) => fxSweat(pp, u), p[0], p[1], p[2], s, s); };
const bubblesAt = (out: Stage, t: number, p: V3, seed: number, s = 0.8) => { const u = q((t * 0.9) % 1, 20); cardAt(out, `bub${u}|${seed}`, 300, 600, (pp) => fxBubbles(pp, u, seed), p[0], p[1], p[2], s * 0.5, s, { soft: true }); };


// ================= "Loop": the alien, the weapons, time effects and the scenes =================
/** palettes of the creature: [body, belly, spike/claw glow, eye, shade] */
const MPAL = [
  ["#7c52b8", "#c9a6e8", "#b8f04a", "#ffe14a", "#4c2f80"],
  ["#2f9c86", "#a8ecd0", "#ffd23a", "#ff7a3a", "#1c6657"],
  ["#c0507e", "#f0b0c8", "#7affc8", "#fff08a", "#7c2c4e"],
  ["#d4483c", "#ffb0a0", "#ffe14a", "#ffffff", "#8a2a22"], // memory (red ghost)
];
type MOpts = { crouch: number; arm: number; jaw: number; hue: number; blink: number; swing?: number; hurt?: number };
/** the alien creature, front view, 800 x 800 design (feet at y ~ 735), ink-outlined like the cast */
const fxMonster = (p: Pen, o: MOpts) => {
  const [body, belly, glow, eye, shd] = MPAL[o.hue] ?? MPAL[0];
  const cy = 440 + 80 * o.crouch, cx = 400, sw = o.swing ?? 0;
  const lim = (pts: [number, number][], w: number, col: string) => { p.stroke(pts, w + 16, INK); p.stroke(pts, w, col); };
  // tail
  lim([[540, cy + 90], [650, cy + 140], [720, cy + 60], [706, cy - 30]], 40, body); p.poly([[690, cy - 30], [706, cy - 100], [740, cy - 20]], glow, 8);
  // legs: thick, bent; wide stance when crouched
  for (const s of [-1, 1]) {
    const hip: [number, number] = [cx + s * 110, cy + 120], knee: [number, number] = [cx + s * (190 + 40 * o.crouch), cy + 190 - 30 * o.crouch], foot: [number, number] = [cx + s * (150 + 80 * o.crouch), 722];
    lim([hip, knee, foot], 66, body);
    for (let k = -1; k <= 1; k++) p.poly([[foot[0] + k * 34 - 14, 724], [foot[0] + k * 40 + (s * 10), 760], [foot[0] + k * 34 + 14, 724]], "#f4efe0", 7);
  }
  // back spikes
  for (let i = 0; i < 5; i++) { const x = cx - 150 + i * 75, h = 70 + 30 * (i % 2); p.poly([[x - 26, cy - 120], [x + (i - 2) * 8, cy - 120 - h - 40], [x + 26, cy - 120]], glow, 9); }
  // torso + belly
  p.ell(cx, cy, 205, 190, body, 13);
  p.ell(cx, cy + 40, 128, 118, belly, 8);
  for (let k = 0; k < 4; k++) p.stroke([[cx - 100 + 8 * k, cy + 4 + k * 30], [cx, cy + 20 + k * 30], [cx + 100 - 8 * k, cy + 4 + k * 30]], 7, shd);
  for (const [dx, dy, r] of [[-150, -30, 15], [140, 10, 13], [-120, 80, 11], [160, -70, 10], [0, -110, 12]]) p.ell(cx + dx, cy + dy, r, r, glow, 5);
  // arms: raised (arm 1) or hanging (arm 0); the swing arm slashes across
  for (const s of [-1, 1]) {
    const a = s === 1 ? Math.max(o.arm, sw) : o.arm;
    const sh: [number, number] = [cx + s * 190, cy - 50], el: [number, number] = [cx + s * (270 + 20 * a), cy - 40 - 120 * a], hd: [number, number] = [cx + s * (250 - 160 * (s === 1 ? sw : 0) - 20 * a), cy + 90 - 330 * a - 40 * (1 - a) + 160 * (s === 1 ? sw : 0)];
    lim([sh, el, hd], 58, body);
    for (let k = -1; k <= 1; k++) p.poly([[hd[0] + k * 22 - 14, hd[1] - 8], [hd[0] + k * 34 + s * 6, hd[1] - 82 + 12 * Math.abs(k)], [hd[0] + k * 22 + 14, hd[1] - 8]], "#f4efe0", 7);
  }
  // head, brow, jaw and teeth
  const hy = cy - 190;
  p.ell(cx, hy, 175, 118, body, 13);
  p.poly([[cx - 170, hy - 30], [cx - 90, hy - 80], [cx - 20, hy - 54], [cx - 20, hy - 30]], shd, 8); p.poly([[cx + 170, hy - 30], [cx + 90, hy - 80], [cx + 20, hy - 54], [cx + 20, hy - 30]], shd, 8);
  const jy = hy + 62 + 52 * o.jaw;
  p.ell(cx, hy + 44 + 18 * o.jaw, 128, 20 + 52 * o.jaw, "#2a0f2e", 9);
  if (o.jaw > 0.2) p.ell(cx, hy + 66 + 40 * o.jaw, 56, 18 + 18 * o.jaw, "#e86a8a", 0);
  for (let i = 0; i < 7; i++) { const x = cx - 108 + i * 36; p.poly([[x - 12, hy + 38], [x, hy + 38 + 30 + 20 * o.jaw], [x + 12, hy + 38]], "#fffaf0", 5); }
  p.ell(cx, jy, 138, 36, body, 11);
  for (let i = 0; i < 6; i++) { const x = cx - 90 + i * 36; p.poly([[x - 11, jy - 18], [x, jy - 18 - 26 - 16 * o.jaw], [x + 11, jy - 18]], "#fffaf0", 5); }
  // eyes (yellow slit eyes + a glowing third eye)
  const ey = hy - 38, lid = o.blink > 0.5;
  for (const s of [-1, 1]) {
    p.ell(cx + s * 78, ey, 46, lid ? 6 : 42, eye, 9);
    if (!lid) { p.ell(cx + s * 78 + s * 4, ey, 9, 32, INK, 0); p.dot(cx + s * 78 - 12, ey - 14, 6, "#ffffff"); }
    p.stroke([[cx + s * 118, ey - 56 - 6 * (o.hurt ?? 0)], [cx + s * 40, ey - 36 + 20 * (1 - (o.hurt ?? 0))]], 15, INK);
  }
  p.ell(cx, hy - 96, 20, 20, glow, 8);
};
const fxGun = (p: Pen) => {
  p.poly([[30, 62], [150, 50], [330, 52], [372, 60], [372, 74], [330, 82], [150, 90], [90, 102], [30, 100]], "#3d4350", 9);
  p.poly([[150, 88], [196, 88], [190, 134], [148, 134]], "#2a2d33", 7);
  p.poly([[96, 92], [124, 92], [116, 126], [86, 126]], "#2a2d33", 7);
  p.poly([[240, 40], [300, 40], [300, 52], [240, 52]], "#2a2d33", 6);
  p.stroke([[60, 66], [330, 62]], 5, "#7c8494");
};
const fxMuzzle = (p: Pen, u: number) => {
  const c = 150, r = 40 + 80 * (1 - u);
  const pts: [number, number][] = [];
  for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2 + u, rr = k % 2 ? r * 0.45 : r; pts.push([c + rr * Math.cos(a), c + rr * Math.sin(a)]); }
  p.poly(pts, "#ffd23a", 7); p.ell(c, c, r * 0.4, r * 0.4, "#fffbe0", 0);
};
const fxCasing = (p: Pen) => { p.ell(32, 32, 13, 7, "#e0b040", 4, 0, 360, 35); };
const fxGrains = (p: Pen, u: number, n = 34) => {
  for (let i = 0; i < n; i++) {
    const a = -0.4 - 2.4 * hh(i, 1), sp = 160 + 300 * hh(i, 2), x = 300 + sp * Math.cos(a) * u * 1.1, y = 520 + sp * Math.sin(a) * u + 520 * u * u * (0.5 + 0.6 * hh(i, 3)), r = 6 + 9 * hh(i, 4) * (1 - 0.5 * u);
    if (y > 585) continue; p.ell(x, y, r, r * 0.85, hh(i, 5) < 0.5 ? "#d6b57c" : "#bf9a64", 0);
  }
};
const fxSandPuff = (p: Pen, u: number) => {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.3, d = 50 + 130 * easeOutQ(u), r = (62 + 24 * (i % 3)) * (1 - 0.35 * u);
    p.ell(300 + d * Math.cos(a), 340 + d * 0.5 * Math.sin(a) - 40 * u, r, r * 0.78, `rgba(224,198,152,${(0.92 * (1 - u)).toFixed(3)})`, 0);
  }
};
const fxTarget = (p: Pen, u: number) => {
  const g = p.g, c = 256; g.lineCap = "round";
  for (const [r, w, col] of [[220, 16, "rgba(255,70,50,.85)"], [150, 12, "rgba(255,210,60,.9)"], [70, 12, "rgba(255,70,50,.85)"]] as const) { g.strokeStyle = col; g.lineWidth = w; g.setLineDash([46, 22]); g.lineDashOffset = -u * 160; g.beginPath(); g.arc(c, c, r, 0, 7); g.stroke(); }
  g.setLineDash([]); g.strokeStyle = "rgba(255,70,50,.9)"; g.lineWidth = 14; g.beginPath(); g.moveTo(c - 40, c - 40); g.lineTo(c + 40, c + 40); g.moveTo(c + 40, c - 40); g.lineTo(c - 40, c + 40); g.stroke();
};
const fxGull = (p: Pen, u: number) => {
  const w = Math.sin(u * 6.28) * 22;
  p.stroke([[20, 50 + w], [100, 40], [180, 50 + w]], 7, INK); p.stroke([[20, 50 + w], [100, 40], [180, 50 + w]], 3, "#f6f2ea");
};
const fxBelts = (p: Pen) => {
  p.stroke([[40, 20], [150, 130], [235, 250]], 40, INK); p.stroke([[40, 20], [150, 130], [235, 250]], 26, "#3f4a38");
  p.stroke([[260, 20], [150, 130], [60, 250]], 40, INK); p.stroke([[260, 20], [150, 130], [60, 250]], 26, "#3f4a38");
  p.poly([[124, 104], [176, 104], [176, 156], [124, 156]], "#c9ced8", 8); p.poly([[140, 118], [160, 118], [160, 142], [140, 142]], "#6a7186", 4);
};
const fxMote = (p: Pen) => { const g = p.g, gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, "rgba(255,240,200,.9)"); gr.addColorStop(1, "rgba(255,240,200,0)"); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); };
const fxGoo = (p: Pen, u: number) => {
  const r = 40 + 120 * easeOutQ(u);
  p.ell(200, 200, r, r * 0.7, "#8fd14f", 9); for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.3, d = r * 1.1; p.ell(200 + d * Math.cos(a), 200 + d * 0.7 * Math.sin(a), 12 + 6 * (i % 3), 12 + 6 * (i % 3), "#8fd14f", 6); }
};
const fxGlob = (p: Pen, u: number) => { p.ell(60 + 80 * u, 100, 70 - 30 * u, 56 - 20 * u, "#8fd14f", 9); p.ell(20, 100, 20, 14, "#8fd14f", 6); p.dot(80 + 80 * u, 86, 8, "#e8ffb0"); };
/** a thought bubble with a ghost-red replay of one attack (k picks the pose), 700 x 600 */
const fxMemory = (p: Pen, k: number, u: number) => {
  const g = p.g;
  for (const [x, y, r] of [[120, 520, 18], [170, 450, 28], [240, 380, 40]]) p.ell(x, y, r, r, "#fff6e6", 8);
  g.fillStyle = INK; g.beginPath(); g.ellipse(430, 190, 300, 190, 0, 0, 7); g.fill(); g.fillStyle = "#2a1a30"; g.beginPath(); g.ellipse(430, 190, 284, 174, 0, 0, 7); g.fill();
  g.save(); g.beginPath(); g.ellipse(430, 190, 280, 170, 0, 0, 7); g.clip(); g.translate(300, 60); g.scale(0.34, 0.34);
  const pose = [{ crouch: 1, arm: 0, jaw: 0 }, { crouch: 0, arm: 1, jaw: 0.9 }, { crouch: 0.3, arm: 0.3, jaw: 0.2, swing: 1 }, { crouch: 0.2, arm: 0.6, jaw: 1 }][k % 4];
  fxMonster(p, { ...pose, hue: 3, blink: 0, swing: (pose as { swing?: number }).swing ?? 0 }); g.restore();
  g.strokeStyle = "rgba(255,90,60,.95)"; g.lineWidth = 10; g.setLineDash([22, 16]); g.lineDashOffset = -u * 120; g.beginPath(); g.moveTo(190, 280); g.quadraticCurveTo(430, 40, 640, 220); g.stroke(); g.setLineDash([]);
};
const monsterAt = (out: Stage, o: MOpts, x: number, y: number, z: number, s: number, ex: { sx?: number; sy?: number } = {}) => {
  const qo = { crouch: q(o.crouch, 20), arm: q(o.arm, 20), jaw: q(o.jaw, 20), hue: o.hue, blink: o.blink, swing: q(o.swing ?? 0, 20), hurt: q(o.hurt ?? 0, 10) };
  const sx = ex.sx ?? 1, sy = ex.sy ?? 1, h = 3.6 * s * sy;
  fxAt(out, `mon${qo.crouch}|${qo.arm}|${qo.jaw}|${qo.hue}|${qo.blink}|${qo.swing}|${qo.hurt}`, 800, 800, (p) => fxMonster(p, qo), x, y + 0.4025 * h, z, 3.6 * s * sx, h, 0);
};
const tgt = (out: Stage, t: number, x: number, z: number, s: number, k: number) => { if (k > 0.02) fxAt(out, `tgt${q((t * 0.8) % 1, 12)}`, 512, 512, (p) => fxTarget(p, q((t * 0.8) % 1, 12)), x, 0.03, z, s * k, s * k, 0, { flat: true, soft: true }); };
const sandPuff = (out: Stage, t: number, t0: number, x: number, z: number, s = 2.4, dur = 0.9, y = 0.4) => {
  if (t < t0 || t > t0 + dur) return; const u = q((t - t0) / dur, 30);
  fxAt(out, `sp${u}`, 600, 600, (pp) => fxSandPuff(pp, u), x, y + s * 0.2, z, s, s, 0, { soft: true });
};
const grainsAt = (out: Stage, t: number, t0: number, x: number, z: number, s = 2.6, dur = 0.9) => {
  if (t < t0 || t > t0 + dur) return; const u = q((t - t0) / dur, 30);
  fxAt(out, `gr${u}`, 600, 600, (pp) => fxGrains(pp, u), x, s * 0.45, z, s, s);
};
const cheat = (t: number, a: number, b: number) => smooth((t - a) / (b - a));

// ---- hero helpers ----
const hw = (skin = 0, hu = 0, ha = 0): Who => heroWho({ skin, hu, ha, hp: 0 } as HP);
const HEAD = (c: V3) => c[1] + 0.62; // head centre above a body centre, standing
/** the hero standing / posing by body centre */
const heroC = (cam: CamInfo, out: Stage, t: number, c: V3, a: Pose, skin = 0, hu = 0, ha = 0, swaps: number[] = []) => putC(cam, out, hw(skin, hu, ha), c, t, a, swaps);

// ================= scene 1 (0-3.6): the first death on the beach =================
const beachA = (cam: CamInfo, out: Stage, t: number) => {
  const m = M1(t), who = hw(0, 0), landed = t >= LT1;
  const hx = H1X(t), z = 0.5;
  // creature
  if (t >= L0 - 0.02) {
    const air = m.u < 1 && t < LT1;
    const jaw = air ? 0.55 + 0.4 * Math.sin(t * 14) : t < LT1 + 0.35 ? 0.2 : 0.4 + 0.5 * Math.abs(Math.sin((t - LT1) * 5.5)) * cheat(t, LT1 + 0.4, LT1 + 0.7);
    const crouch = air ? 0 : 0.7 * Math.exp(-(t - LT1) * 7) * (t < LT1 + 0.6 ? 1 : 0);
    const arm = air ? 1 : t < LT1 + 0.9 ? 0.2 : 0.2 + 0.8 * cheat(t, 2.2, 2.7) * (t > 3.2 ? 1 - cheat(t, 3.2, 3.5) : 1);
    const sc = air ? lerp(1.0, 1.15, m.u) : 1.15;
    // squash the creature itself on landing (anticipation, impact, recovery)
    const lsq = landed ? Math.exp(-(t - LT1) * 9) : 0;
    const pos: V3 = air ? m.p : [1.4, 0, 0.0];
    const yb = (air ? pos[1] : 0);
    monsterAt(out, { crouch, arm, jaw, hue: 0, blink: lidAt(t, 5) > 0.5 ? 1 : 0 }, pos[0] + (landed ? 0.0 : 0), yb, pos[2], sc, { sx: 1 + 0.35 * lsq, sy: 1 - 0.3 * lsq });
    blob(out, pos[0], 0, pos[2], 3.0 * (air ? 0.9 : 1.1), air ? clamp01(1 - pos[1] / 9) : 1);
  }
  // hero
  if (!landed) {
    const warn = cheat(t, 0.7, 1.1);
    const dir: [number, number] = [1, 0];
    putSide(cam, out, who, hx, z, t, dir, { mode: "march", phase: (t * 2.9) % 1, stride: 1.7, stomp: 1.7, expr: warn > 0.5 ? "shock" : "grin" });
    // sand kicked up behind each footfall
    for (let k = 0; k < 4; k++) { const tk = 0.12 + k * 0.345; if (t > tk && t < tk + 0.5) puff(out, t, tk, lerp(-3.9, 1.4, tk / LT1) - 0.3, 0.18, z + 0.1, 0.85, 0.5); }
  } else {
    const k = t - LT1;
    if (t < 2.5) { // squash: flat pancake, sand explodes
      const sq = k < 0.07 ? 1 - k / 0.07 * 0.88 : 0.12 + 0.03 * Math.sin(k * 14) * Math.exp(-k * 3);
      putC(cam, out, who, [1.4, 0.84 * sq, z + 0.55], t, { expr: "dazed", mode: "stand", sx: 1 + 0.9 * (1 - sq), sy: sq, hands: [0.3, 0.4, 0.3, 0.4], noBlob: true });
    } else if (t < 3.6) { // lying in the sand, stars circling
      const r = cheat(t, 2.5, 2.9);
      putC(cam, out, who, [1.4, lerp(0.1, 0.3, r), z + 0.55], t, { expr: "dazed", roll: lerp(0, -Math.PI / 2, r), sy: 1 - 0.05 * Math.sin(t * 5), hands: [0.7, 0.2, 0.7, 0.3], legs: [0.1, 1.3, -0.1, 1.3], headTilt: 6 * Math.sin(t * 3), noBlob: true });
      cardAt(out, `st${q((t * 0.8) % 1, 16)}`, 420, 210, (pp) => fxStars(pp, q((t * 0.8) % 1, 16)), 1.1, 0.75, z + 1.0, 1.2, 0.6);
    }
    sandPuff(out, t, LT1, 1.4, z + 0.9, 3.4, 1.0); sandPuff(out, t, LT1 + 0.04, 0.2, z + 0.9, 2.6, 1.0, 0.3); sandPuff(out, t, LT1 + 0.04, 2.7, z + 0.9, 2.6, 1.0, 0.3);
    grainsAt(out, t, LT1, 1.4, z + 1.2, 3.4, 1.0);
    burst(out, t, LT1, 1.4, 0.55, z + 1.2, 1.3, "#fff3b0", 0.3);
    if (t >= LT1 && t < 3.6) { cardAt(out, `ring${q(clamp01((t - LT1) / 0.6), 20)}`, 600, 600, (pp) => fxRing(pp, q(clamp01((t - LT1) / 0.6), 20)), 1.4, 0.04, z + 0.9, 4.4, 4.4, { flat: true, soft: true }); }
  }
  if (t < 3.7) { gulls(out, t); }
};
const gulls = (out: Stage, t: number) => { for (let i = 0; i < 3; i++) { const u = q((t * 0.9 + i * 0.3) % 1, 12); fxAt(out, `gull${u}`, 200, 100, (p) => fxGull(p, u), -14 + 4 * i + t * 0.9, 9 + 1.3 * i + 0.4 * Math.sin(t + i), -38 - 6 * i, 2.2, 1.1); } };

// ================= helicopter scenes =================
/** the hero on the bench: asleep, jolting awake, panic, memory, determination (all poses are functions of t) */
const heliHero = (cam: CamInfo, out: Stage, t: number) => {
  const x = BENCH[0] + 0.28, z = BENCH[2], y = 0.32;
  let a: Act = { mode: "sit", expr: "neutral", blink: 1, headTilt: 12, tilt: 5 };
  const breath = 1 + 0.012 * Math.sin(t * 2.6);
  let sx = 1, sy = breath;
  const asleep = (t >= 3.6 && t < 5.1) || (t >= 32.5 && t < 32.95);
  if (asleep) { a = { mode: "sit", expr: "neutral", blink: 1, headTilt: 12 + 2 * Math.sin(t * 1.6), tilt: 5 }; }
  else if (t < 5.44) { const fl = Math.sin((t - 5.1) * 40); a = { mode: "sit", expr: "pained", blink: fl > 0 ? 0.5 : 1, headTilt: lerp(12, 0, cheat(t, 5.08, 5.44)), tilt: lerp(5, 0, cheat(t, 5.08, 5.44)) }; }
  else if (t < 7.3) {
    const pop = t < 5.9 ? 1.07 - 0.07 * cheat(t, 5.44, 5.9) : 1;
    sy = pop * (1 + 0.03 * Math.sin(t * 11)); sx = 1 - 0.015 * Math.sin(t * 11);
    a = { mode: "sit", expr: t < 5.9 ? "shock" : t < 6.5 ? "gasp" : "puff", look: 0.9 * Math.sin(t * 2.2), tilt: 0, headTilt: 3 * Math.sin(t * 5), prop: ["hands", 0.2, 0.55, 0.2, 0.55] };
  } else if (t < 8.0) { a = { mode: "sit", expr: "nervous", look: lerp(0, 1, cheat(t, 7.3, 7.6)), headTilt: -4 }; sy = breath * 1.01; }
  else if (t < 9.4) { a = { mode: "sit", expr: t < 8.7 ? "nervous" : "shock", look: 1, tilt: -3 * cheat(t, 8.0, 8.6), prop: ["hands", 0.35, 0.7, 0.35, 0.7] }; }
  else if (t < 11.5) {
    const k = cheat(t, 9.44, 9.9), sh = 5 * Math.sin(t * 38) * k * (t > 10.6 ? 1 : 0.5);
    a = { mode: "sit", expr: t < 10.6 ? "panic" : "scream", prop: ["hands", 0.15, -0.95 * k, 0.15, -0.95 * k], tilt: sh, headTilt: 5 * Math.sin(t * 9) };
    sy = 1 + 0.025 * Math.sin(t * 12);
  } else if (t >= 14.5 && t < 15.5) { a = { mode: "sit", expr: "pained", blink: t < 15.2 ? 1 : 0.5, prop: ["hands", 0.15, -0.95, 0.15, -0.95], headTilt: 6 * Math.sin(t * 7) }; sy = 1 + 0.02 * Math.sin(t * 9); }
  else if (t < 18.0) { a = { mode: "sit", expr: t < 16.7 ? "grit" : "nervous", prop: ["hands", 0.15, -0.95, 0.15, -0.95], headTilt: 4 * Math.sin(t * 2), tilt: 3 * Math.sin(t * 1.3) }; }
  else if (t < 19.0) { a = { mode: "sit", expr: "stern", look: 1, prop: ["hands", 0.3, 0.8, 0.3, 0.8], tilt: 0 }; }
  else if (t < 21.0) { const k = cheat(t, 19.0, 19.9); a = { mode: "sit", expr: t < 19.9 ? "stern" : "grit", prop: ["hands", 0.25, 0.75, 0.25, 0.75], headTilt: -3 * k, tilt: -2 * k }; sy = 1 + 0.018 * k * Math.sin(t * 3.4); }
  else if (t >= 32.9 && t < 35.4) { const k = cheat(t, 32.9, 33.5); a = { mode: "sit", expr: t < 33.4 ? "pained" : "stern", blink: t < 33.25 ? lerp(1, 0, cheat(t, 32.95, 33.25)) : undefined, headTilt: lerp(12, 0, k), tilt: lerp(5, 0, k), prop: ["hands", 0.28, 0.78, 0.28, 0.78] }; }
  else { a = { mode: "sit", expr: t < 37 ? "grit" : "stern", prop: ["hands", 0.28, 0.78, 0.28, 0.78], headTilt: -2 * Math.sin(t * 0.8) }; sy = 1 + 0.01 * Math.sin(t * 2.4); }
  const who = hw(t > 5.4 && t < 7.2 ? 0.25 : 0, 0);
  const hands = a.prop && Array.isArray(a.prop) ? (a.prop.slice(1) as [number, number, number, number]) : undefined;
  putC(cam, out, who, [x, y + HCL, z], t, { ...a, hands, prop: undefined, sx, sy, noBlob: true });
  // belts across the chest
  fxAt(out, "belts", 300, 300, fxBelts, x + 0.04, y + 0.72, z + 0.02, 0.4, 0.4, 0);
  if (t > 5.3 && t < 7.3) sweatAt(out, t, [x + 0.05, y + 1.3, z + 0.1], 0.7);
  if (t > 9.8 && t < 11.5) sweatAt(out, t, [x + 0.05, y + 1.35, z + 0.1], 0.8);
};
const heliExtras = (cam: CamInfo, out: Stage, t: number) => {
  // pilot, seen from behind over the seat back, steady hands on the stick
  const pilot = wh(40, PILOTO, "pilot");
  putC(cam, out, pilot, [PILOT[0], 0.45 + HCL, PILOT[2] - 0.45], t, { mode: "sit", back: true, noBlob: true, tilt: 1.5 * Math.sin(t * 0.7), headTilt: 2 * Math.sin(t * 0.5), blink: 0 });
  // dust motes in the light shafts
  for (let i = 0; i < 12; i++) { const px = HX0 - 1.2 + 2.4 * hh(i, 1) + 0.15 * Math.sin(t * 0.6 + i), py = 0.6 + 1.5 * hh(i, 2) + 0.1 * Math.sin(t * 0.8 + i * 2), pz = -2 + 4.5 * hh(i, 3); fxAt(out, "mote", 32, 32, fxMote, px, py, pz, 0.07 + 0.04 * hh(i, 4), 0.07 + 0.04 * hh(i, 4), 0, { soft: true }); }
};
/** time effects drawn in 3D near the hero: ghost memory bubble */
const heliMemory = (cam: CamInfo, out: Stage, t: number) => {
  if (t < 14.9 || t > 19.0) return;
  const k = cheat(t, 14.9, 15.4) * (1 - cheat(t, 18.4, 18.95)), idx = Math.floor((t - 15.0) / 0.55), u = q(((t - 15.0) / 0.55) % 1, 12);
  const bx = BENCH[0] + 0.28 + 0.8 * cam.right.x, bz = BENCH[2] + 0.8 * cam.right.z;
  fxAt(out, `mem${idx % 4}|${u}`, 700, 600, (p) => fxMemory(p, idx, u), bx, 2.0, bz, 2.1 * k, 1.8 * k, 0.04 * Math.sin(t * 2));
};

// ================= death vignettes (3 quick montage shots) =================
const vignette = (cam: CamInfo, out: Stage, t: number, k: number) => {
  const t0 = [11.5, 12.5, 13.5][k], u = clamp01((t - t0) / 1.0);
  const who = hw(k === 2 ? (u > 0.5 ? 3 : 0) : 0, 0);
  if (k === 0) { // claw swipe flings the hero
    const hit = 0.42, fly = Math.max(0, u - hit), ct = lerp(1, 0.2, cheat(u, 0, 0.3));
    monsterAt(out, { crouch: 0.2, arm: 0.8, jaw: 0.6, hue: 1, blink: 0, swing: cheat(u, 0.28, hit) }, 2.2, 0, -0.2, 1.05);
    blob(out, 2.2, 0, -0.2, 3.2);
    const x = u < hit ? 0.2 : 0.2 - 7.5 * fly * (1.2 - fly), y = 0.84 + (u < hit ? 0 : 1.6 * Math.sin(fly / (1 - hit) * 3.1));
    putC(cam, out, who, [x, y, 0.9], t, { expr: u < hit ? "shock" : "scream", roll: u < hit ? 0 : 14 * fly, hands: [0.9, -0.5, 0.9, -0.5], legs: [0.3, 1.2, -0.3, 1.2], noBlob: u > hit });
    void ct; if (u >= hit && u < hit + 0.3) burst(out, t, t0 + hit * 1.0, 0.8, 1.2, 1.5, 1.4, "#ffffff", 0.25);
    if (u >= hit) sandPuff(out, t, t0 + hit, 0.3, 1.0, 2.2, 0.7);
  } else if (k === 1) { // jaws open, snap
    const snap = cheat(u, 0.46, 0.56), lunge = 1 + 0.35 * cheat(u, 0.1, 0.5);
    monsterAt(out, { crouch: 0.4, arm: 0.2, jaw: 1 - snap, hue: 2, blink: 0 }, 0.4, 0, -0.3, 1.0 * lunge);
    blob(out, 0.4, 0, -0.3, 3.2);
    if (u < 0.56) putC(cam, out, who, [0.4, 0.84, 0.25 - 0.9 * cheat(u, 0.3, 0.55)], t, { expr: "scream", scale: 1 - 0.1 * cheat(u, 0.3, 0.55), hands: [0.8, -0.7, 0.8, -0.7], legs: [0.3 * Math.sin(t * 30), 1.2, -0.3 * Math.sin(t * 30), 1.2] });
    if (u >= 0.5 && u < 0.85) { burst(out, t, t0 + 0.5, 0.4, 1.6, 1.0, 1.6, "#ffd23a", 0.3); sandPuff(out, t, t0 + 0.52, 0.4, 0.9, 2.0, 0.6); }
  } else { // acid glob
    const fire = cheat(u, 0.15, 0.4), gx = lerp(2.4, 0.2, clamp01((u - 0.15) / 0.3));
    monsterAt(out, { crouch: 0.3 * (1 - fire), arm: 0.3, jaw: 0.9 * (u < 0.4 ? 1 : 0.3), hue: 0, blink: 0 }, 3.4, 0, -0.4, 1.1);
    blob(out, 3.4, 0, -0.4, 3.4);
    if (u > 0.15 && u < 0.45) cardAt(out, `glob${q(u * 6, 8)}`, 300, 200, (p) => fxGlob(p, 0.4), gx, 1.2, 0.8, 1.0, 0.7, { rot: 0.05 });
    const hit = u >= 0.45, fall = cheat(u, 0.5, 0.9);
    putC(cam, out, who, [0.2, lerp(0.84, 0.3, fall), 0.9], t, { expr: hit ? "pained" : "shock", roll: hit ? -1.5 * fall : 0, hands: [0.8, -0.2, 0.8, -0.2], noBlob: hit });
    if (hit) cardAt(out, `goo${q(u, 10)}`, 400, 400, (p) => fxGoo(p, q((u - 0.45) / 0.5, 10)), 0.25, 0.7, 1.4, 1.3, 1.3, { soft: false });
  }
};

// ================= attempt 100 (the dodge) =================
const beach100 = (cam: CamInfo, out: Stage, t: number) => {
  const mm = M100(t), ht = H100(t);
  const crouchK = t < JT0 ? 0.9 * cheat(t, J0 - 0.3, JT0 - 0.15) : 0;
  const landed = t >= JT1;
  const mp: V3 = landed ? [0.1, 0, 1.2] : mm.air ? mm.p : [-1.0, 0, -4.6];
  const lsq = landed ? Math.exp(-(t - JT1) * 8) : 0;
  const swipe = landed ? cheat(t, JT1 + 0.35, JT1 + 0.85) * (1 - cheat(t, JT1 + 0.9, JT1 + 1.5)) : 0;
  const sc = (landed ? 1.25 : 1.0 + 0.3 * (mp[2] + 4.6) / 5.8);
  monsterAt(out, { crouch: landed ? 0.8 * Math.exp(-(t - JT1) * 5) : crouchK, arm: mm.air ? 1 : landed ? 0.5 : 0.1, jaw: mm.air ? 0.9 : landed ? 0.4 + 0.4 * Math.sin((t - JT1) * 5) ** 2 : 0.2, hue: 0, blink: lidAt(t, 5) > 0.5 ? 1 : 0, swing: swipe, hurt: 0 }, mp[0], mp[1], mp[2], sc, { sx: 1 + 0.35 * lsq, sy: 1 - 0.3 * lsq });
  blob(out, mp[0], 0, mp[2], 3.6 * sc, clamp01(1 - mp[1] / 8));
  // landing zone ring grows while the creature is in the air, then fades
  tgt(out, t, 0.1, 1.2, 3.2, cheat(t, J0 + 0.3, J0 + 0.8) * (1 - cheat(t, JT1 - 0.2, JT1 + 0.2)));
  // hero: calm stare, small sidestep, then he walks to us without looking back
  const side = cheat(t, 24.2, 24.95), walk = cheat(t, 25.6, 27.4);
  const who = hw(0, 0);
  if (t < 24.2) {
    putC(cam, out, who, [ht[0], 0.84, ht[2]], t, { expr: t < 21.5 ? "stern" : t < 22.9 ? "grit" : "stern", look: t > JT0 ? 0 : 0, prop: undefined, hands: [0.3, 0.7, 0.3, 0.7], headTilt: -2, tilt: 0, sy: 1 + 0.01 * Math.sin(t * 5) });
  } else if (t < 25.6) {
    putC(cam, out, who, [ht[0], 0.84 + 0.04 * Math.sin(side * Math.PI), ht[2]], t, { expr: "grit", tilt: 14 * Math.sin(side * Math.PI) * 0.8, hands: [0.5 + 0.4 * side, 0.2, 0.6, 0.3], legs: [0.3 * Math.sin(side * 6), 1.2, -0.3 * Math.sin(side * 6), 1.2], look: 1, roll: -0.12 * Math.sin(side * Math.PI) });
  } else {
    const st = { mode: "march" as const, phase: ((t - 25.6) * 1.8) % 1, expr: "stern" as Expr, look: 0, lift: 70, tilt: 2 };
    put(cam, out, who, ht[0], ht[2], t, { ...st, facing: 0 });
  }
  if (t >= 24.2 && t < 24.95) puff(out, t, 24.3, ht[0] - 0.3, 0.15, ht[2] + 0.1, 0.8, 0.5);
  // landing: huge sand explosion where he stood, shock ring
  if (t >= JT1) {
    sandPuff(out, t, JT1, 0.1, 1.9, 4.2, 1.2); sandPuff(out, t, JT1 + 0.04, -1.4, 1.8, 3.2, 1.1, 0.3); sandPuff(out, t, JT1 + 0.04, 1.6, 1.8, 3.2, 1.1, 0.3);
    grainsAt(out, t, JT1, 0.1, 2.2, 4.4, 1.2); burst(out, t, JT1, 0.1, 0.8, 2.0, 1.6, "#fff3b0", 0.3);
    const ru = q(clamp01((t - JT1) / 0.8), 20); if (t < JT1 + 0.8) cardAt(out, `ring${ru}`, 600, 600, (pp) => fxRing(pp, ru), 0.1, 0.04, 1.4, 6.0, 6.0, { flat: true, soft: true });
  }
  // wind-blown sand along the ground
  gulls(out, t * 0.5);
};

// ================= the shootout and the mistake (attempt 101) =================
const ENEMY: { t0: number; x0: number; hue: number; die: number; z: number }[] = [
  { t0: 26.9, x0: 9.5, hue: 1, die: 27.5, z: 0.6 }, { t0: 27.2, x0: 8.0, hue: 2, die: 27.95, z: -0.6 }, { t0: 27.5, x0: 11.0, hue: 1, die: 29.6, z: 0.2 }, { t0: 29.2, x0: -8.0, hue: 2, die: 99, z: 0.4 }, { t0: 29.6, x0: 8.5, hue: 1, die: 99, z: -0.2 },
];
const shootout = (cam: CamInfo, out: Stage, t: number) => {
  const who = hw(0, 0);
  // hero position: stands, then trips at 28.28 and slides forward
  const trip = cheat(t, 28.2, 28.95), down = cheat(t, 28.9, 29.3);
  const hx = 0.3 - 0.9 * trip - 0.2 * down, z = 1.0;
  // enemies charge and are shot
  for (const e of ENEMY) {
    if (t < e.t0 || t > e.die + 0.5) continue;
    const dir = e.x0 > 0 ? 1 : -1, ex = lerp(e.x0, dir * 2.2, cheat(t, e.t0, e.t0 + 2.6)), alive = t < e.die;
    const stepBob = 0.1 * Math.abs(Math.sin(t * 9 + e.x0));
    if (alive) { monsterAt(out, { crouch: 0.5 + 0.3 * Math.sin(t * 9 + e.x0), arm: 0.5, jaw: 0.7, hue: e.hue, blink: 0 }, ex, stepBob, e.z, 0.5, { sx: dir > 0 ? 1 : -1 }); blob(out, ex, 0, e.z, 1.7); }
    else { const u = clamp01((t - e.die) / 0.5); burst(out, t, e.die, ex, 1.0, e.z + 0.3, 1.5, "#bfff60", 0.35); if (u < 1) { monsterAt(out, { crouch: 1, arm: 0, jaw: 1, hue: e.hue, blink: 1, hurt: 1 }, ex, 0, e.z, 0.5 * (1 - u), { sx: dir > 0 ? 1 : -1 }); } }
  }
  // the big one: shadow from above, then it lands on the hero
  const big = t >= 30.3;
  if (big) {
    const u = clamp01((t - 30.5) / (W.MORRE - 30.5 - 0.05)), by = 7 * (1 - u * u), bx = lerp(-3.5, 0.0, u);
    const bz = 0.3, landed = t >= W.MORRE - 0.03, lsq = landed ? Math.exp(-(t - (W.MORRE - 0.03)) * 8) : 0;
    monsterAt(out, { crouch: landed ? 0.6 : 0, arm: landed ? 0.4 : 1, jaw: 0.9, hue: 0, blink: 0 }, bx, landed ? 0 : by, bz, 1.2, { sx: 1 + 0.3 * lsq, sy: 1 - 0.28 * lsq });
    blob(out, bx, 0, bz, 4.2, landed ? 1 : clamp01(0.3 + 0.7 * u));
    if (landed) { sandPuff(out, t, W.MORRE - 0.03, bx, 1.5, 4.0, 1.0); grainsAt(out, t, W.MORRE - 0.03, bx, 1.8, 4.0, 1.0); }
  }
  // hero (front view, aiming right, hands with the gun)
  const dead = t >= W.MORRE - 0.03;
  const aimed = t < 28.0;
  if (!dead) {
    const roll = lerp(0, 1.25, trip) * (1 - down) + 1.45 * down;
    const a: Pose = { expr: t < 28.0 ? "grit" : t < 28.28 ? "shock" : t < 28.95 ? "scream" : "grit", hands: aimed ? [-1.48, 0.35, 1.75, 0.35] : [0.8, -0.6, 0.8, -0.6], look: 1, roll: roll * 0.55, tilt: -12 * trip, legs: [0.3 * Math.sin(t * 18) * trip, 1.2, 0.3 * Math.sin(t * 18 + 2) * trip, 1.2], sy: 1 - 0.1 * down, sx: 1 + 0.1 * down, noBlob: false };
    const cc: V3 = [hx, 0.84 - 0.45 * down, z];
    putC(cam, out, who, cc, t, a);
    // the gun: in his hands until he trips, then it flies away spinning
    if (t < 28.28) {
      const gy = cc[1] + 0.13, gx = cc[0] + cam.right.x * 0.78, gz = cc[2] + cam.right.z * 0.78;
      fxAt(out, "gun", 400, 160, fxGun, gx, gy, gz + 0.02, 1.15, 0.46, 0.06);
      // firing: muzzle flash + tracer + casings every 0.12 s while the shootout runs
      const fireT = (tt: number) => tt >= 27.02 && tt < 28.2;
      for (let i = 0; i < 10; i++) {
        const ts = 27.02 + i * 0.118; if (!fireT(ts)) continue; const age = t - ts;
        if (age >= 0 && age < 0.06) { const u = q(age / 0.06, 4); fxAt(out, `mz${u}`, 300, 300, (pp) => fxMuzzle(pp, u), gx + cam.right.x * 0.85, gy + 0.1, gz + cam.right.z * 0.85, 0.7, 0.7, 0.3 * (i % 3)); }
        if (age >= 0 && age < 0.09) { const L = 5.5 * q(age / 0.09, 6); fxAt(out, "trace", 256, 24, (pp) => { pp.stroke([[0, 12], [256, 12]], 9, "#fff6c8"); }, gx + cam.right.x * (1.0 + L / 2), gy + 0.1 + 0.02 * L, gz + cam.right.z * (1.0 + L / 2), Math.max(0.1, L), 0.1, 0.02, { soft: false }); }
        if (age >= 0 && age < 0.8) { const cxp = gx - cam.right.x * 0.15 * age - cam.right.x * 0.35 * age, cyp = gy + 0.2 + 2.2 * age - 4.9 * age * age; fxAt(out, "cs", 64, 64, fxCasing, cxp, Math.max(0.03, cyp), gz + 0.1, 0.12, 0.12, age * 14 * (i % 2 ? 1 : -1)); }
      }
    } else {
      const age = t - 28.28; const gx = hx + cam.right.x * (0.8 + 2.0 * age), gy = Math.max(0.1, 0.9 + 2.4 * age - 4.9 * age * age), gz = z + 0.1;
      fxAt(out, "gun", 400, 160, fxGun, gx, gy, gz, 1.15, 0.46, 0.06 - 9 * age);
      if (age > 0.62) puff(out, t, 28.28 + 0.62, gx, 0.1, gz, 0.8, 0.5);
    }
    // the stone that catches his foot
    if (t > 27.8 && t < 29.5) fxAt(out, "stone", 128, 96, (pp) => { pp.ell(64, 56, 54, 36, "#8a8088", 8); pp.ell(46, 42, 14, 8, "#b8b0b6", 0); }, -0.6, 0.12, z + 0.5, 0.42, 0.3);
    if (t > 28.2 && t < 28.7) { sparksAt(out, t, 28.28, [hx - 0.3, 0.15, z + 0.6], 0.8, 0.25); puff(out, t, 28.28, hx - 0.4, 0.18, z + 0.5, 1.0, 0.5); }
    if (t > 28.9 && t < 29.6) sandPuff(out, t, 28.9, hx, z + 0.8, 2.2, 0.7);
    if (t >= 28.95) { // pinned to the sand, kicking, crawling; still firing a sidearm blindly (muzzle only)
      for (let i = 0; i < 5; i++) { const ts = 29.4 + i * 0.3 + (i > 2 ? 0.4 : 0); if (t >= ts && t < ts + 0.07) fxAt(out, "mz", 300, 300, (pp) => fxMuzzle(pp, q((t - ts) / 0.07, 4)), hx + 0.9, 0.8, z + 0.3, 0.55, 0.55, 0.4 * i); }
    }
  } else {
    // flattened under the creature: only a pancake with stars remains
    const k = t - (W.MORRE - 0.03), sq = 0.12;
    putC(cam, out, who, [0.0, 0.84 * sq, 1.5], t, { expr: "dazed", sx: 1.9, sy: sq, noBlob: true, hands: [0.3, 0.4, 0.3, 0.4] });
    cardAt(out, `st${q((t * 0.8) % 1, 16)}`, 420, 210, (pp) => fxStars(pp, q((t * 0.8) % 1, 16)), 0.1, 0.8, 1.9, 1.2, 0.6);
    void k;
  }
};

export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = ALL[id - 1];
  LNAME = s.light === "day" ? "day" : "golden";
  findSun(cam, SUN);
  if (s.place === "heli") {
    heliHero(cam, out, t); heliExtras(cam, out, t); heliMemory(cam, out, t);
  } else if (id <= 4) beachA(cam, out, t);
  else if (id >= 10 && id <= 12) vignette(cam, out, t, id - 10);
  else if (id >= 17 && id <= 19) beach100(cam, out, t);
  else shootout(cam, out, t);
  return out;
};
export { FPS, INK };
