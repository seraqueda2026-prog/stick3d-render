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
import { FPS, ALL, smooth, clamp01, V3, easeOut, lerp, W, tw, DJ, DH, PZ0, LZ, HZ, XB, XD } from "./story";
import { HEROF, GIRLF, BESTF, BOSSF, DADF, CIVIS } from "./elenco";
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
export type FxPlace = { key: string; cw: number; ch: number; draw: (p: Pen) => void; x: number; y: number; z: number; w: number; h: number; flat?: boolean; rot?: number; soft?: boolean; wallYaw?: number; hdr?: number };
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
type Act = { legs?: [number, number, number, number]; expr?: Expr; prop?: Prop; mode?: FrontOpts["mode"]; phase?: number; look?: number; tilt?: number; headTilt?: number; blink?: number; facing?: -1 | 0 | 1; back?: boolean; lift?: number; wave?: number; roll?: number; pitch?: number; noBlob?: boolean; scale?: number; mirror?: boolean };
/** one character standing / walking at (x, z), drawn front-on (billboard) with blinks, plus the contact shadow */
const put = (cam: CamInfo, out: Stage, who: Who, x: number, z: number, t: number, a: Act, swaps: number[] = [], y = 0) => {
  const lid = a.blink ?? lidAt(t, who.i, swaps);
  const pl = person(cam, who, x, y, z, { side: false, mirror: false }, { mode: a.mode ?? "stand", expr: a.expr ?? "neutral", prop: a.prop ?? null, phase: a.phase ?? 0,
    look: a.look ?? 0, tilt: a.tilt ?? 0, headTilt: a.headTilt ?? 0, blink: lid, facing: a.facing ?? 0, back: a.back, lift: a.lift ?? 60, wave: a.wave, legs: a.legs }, {}, a.scale ?? 1);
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
type SAct = { mode?: "march" | "run" | "stand" | "kick"; phase?: number; pose?: number; stride?: number; stomp?: number; expr?: Expr; blink?: number; noBlob?: boolean };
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
const TAU = Math.PI * 2;
const osc = (t: number, f: number, ph = 0) => Math.sin(TAU * (f * t + ph));
const sm = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
const HCL = 0.84; // feet -> body centre at scale 1 (m)
export const HH_M = 0.48; // one head height in metres
type Pose = { expr?: Expr; hands?: [number, number, number, number]; legs?: [number, number, number, number]; prop?: Prop; mode?: FrontOpts["mode"]; phase?: number;
  look?: number; tilt?: number; headTilt?: number; blink?: number; facing?: -1 | 0 | 1; back?: boolean; lift?: number; roll?: number; sx?: number; sy?: number; scale?: number; noBlob?: boolean };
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

const hnd = (a: [number, number, number, number]): Prop => (["hands", ...a] as Prop);
type A4 = [number, number, number, number];
const DOWN: A4 = [0.2, 1.0, 0.2, 1.0];

// ---------------- the cast ----------------
const HERO_W: Who = { i: 1, okey: "hero", o: { ...HEROF, hairUp: 0, hairA: 0, hairPh: 0 } };
const GIRL_W: Who = wh(2, GIRLF, "girl");
const BEST_W: Who = wh(3, BESTF, "best");
const BOSS_W: Who = wh(4, BOSSF, "boss");
const DAD_W: Who = wh(5, DADF, "dad");
const CIV = CIVIS.map((o, i) => wh(10 + i, o, "cv" + i));

// ---------------- the number over the head (continuity bible) ----------------
// Same type everywhere: bold sans, luminous gold with a soft glow, ~20 cm above the head. Count of lies told in a lifetime.
// Rising: flashes red (one more lie) and pops. Only the reflection shows YOUR number.
const GOLD = "#ffc93c", RED = "#ff4040";
export const NUM_Y = 1.98; // centre height over a standing card at scale 1
/** R$ 300 / R$ 5 mil / R$ 2 mi (compact, 1 decimal only while a mi value rolls) */
const fmt = (v: number) => {
  const n = Math.max(0, v);
  if (n >= 1e6) { const m = n / 1e6, d = Number.isInteger(Math.round(m * 10) / 10) ? 0 : 1; return `R$ ${m.toFixed(d).replace(".", ",")} mi`; }
  if (n >= 1000) return `R$ ${Math.round(n / 1000)} mil`;
  return `R$ ${Math.round(n)}`;
};
const fxNum = (p: Pen, txt: string, col: string) => {
  const g = p.g;
  let fs = 200; g.font = `900 ${fs}px Inter, Arial`;
  while (g.measureText(txt).width > 600 && fs > 80) { fs -= 8; g.font = `900 ${fs}px Inter, Arial`; }
  g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
  g.lineWidth = fs * 0.17; g.strokeStyle = "rgba(20,14,8,.88)"; g.strokeText(txt, 350, 135);
  g.fillStyle = col; g.fillText(txt, 350, 135);
};
const num = (out: Stage, x: number, y: number, z: number, v: number, col: string, s = 1, pp = 0) => {
  const txt = fmt(v), k = s * (1 + 0.3 * pp);
  fxAt(out, `num|${txt}|${col}`, 700, 270, (p) => fxNum(p, txt, col), x, y, z, 0.8 * k, 0.309 * k, 0, { hdr: 1.55 });
};
/** a counter that is `v0` until the tick times, +1 at each (flash red 0.35 s with a pop) */
const ticks = (out: Stage, t: number, x: number, y: number, z: number, v0: number, at: number[], s = 1) => {
  const n = at.filter((a) => t >= a).length, last = n ? at[n - 1] : -9, live = t - last < 0.35;
  num(out, x, y, z, v0 + n, live ? RED : GOLD, s, n ? bump(t, last + 0.04, 0.12) : 0);
};
/** rolling counter a -> b between t0 and t1, red while rolling and for 0.4 s after */
const roll = (out: Stage, t: number, x: number, y: number, z: number, a: number, b: number, t0: number, t1: number, s = 1) => {
  const u = smooth(clamp01((t - t0) / (t1 - t0))), v = t < t0 ? a : t > t1 ? b : Math.round(a + (b - a) * u);
  const live = t >= t0 && t < t1 + 0.4;
  num(out, x, y, z, v, live ? RED : GOLD, s, t >= t0 ? bump(t, t0 + 0.05, 0.15) : 0);
};
const sparksAt = (out: Stage, t: number, t0: number, p: V3, s = 0.9, dur = 0.3) => { if (t < t0 || t > t0 + dur) return; const u = q((t - t0) / dur, 20); fxAt(out, `spk${u}`, 400, 400, (pp: Pen) => fxSparks(pp, u), p[0], p[1], p[2], s, s); };
const fxSparks = (p: Pen, u: number) => {
  const g = p.g; g.lineCap = "round";
  for (let i = 0; i < 12; i++) { const a = TAU * (i / 12) + hh(i, 5), d0 = 20 + 150 * u, d1 = d0 + 40 * (1 - u) + 12;
    g.strokeStyle = i % 2 ? "#ffd23a" : "#fff6c8"; g.lineWidth = 9 * (1 - u) + 3; g.beginPath(); g.moveTo(200 + d0 * Math.cos(a), 200 + d0 * Math.sin(a)); g.lineTo(200 + d1 * Math.cos(a), 200 + d1 * Math.sin(a)); g.stroke(); }
};
/** mouth flap while a word range is spoken */
const talk = (t: number, a: number, b: number, rest: Expr = "smile", open: Expr = "grin"): Expr => (t >= a && t < b && Math.floor(t * 9) % 2 ? open : rest);
const tear = (out: Stage, cam: CamInfo, t: number, x: number, z: number, t0: number) => {
  if (t < t0) return;
  for (const s of [-1, 1]) {
    const u = q(((t - t0) * 0.9 + (s > 0 ? 0.45 : 0)) % 1, 20);
    fxAt(out, `tear${u}`, 200, 300, (p) => fxTear(p, u), x + cam.right.x * s * 0.1, 1.58 - 0.2 * u, z + cam.right.z * s * 0.1 + 0.02, 0.1, 0.15, 0, {});
  }
};

// ================= the shots =================
const JUL = GIRL_W, BET = BEST_W;
const fxCase = (p: Pen) => {
  const g = p.g; g.lineJoin = "round"; g.lineCap = "round";
  g.strokeStyle = INK; g.lineWidth = 16; g.beginPath(); g.moveTo(105, 90); g.lineTo(105, 50); g.lineTo(195, 50); g.lineTo(195, 90); g.stroke();
  g.fillStyle = "#b8582f"; g.beginPath(); g.roundRect(30, 88, 240, 190, 22); g.fill(); g.lineWidth = 12; g.stroke();
  g.fillStyle = "#d9824f"; g.beginPath(); g.roundRect(44, 100, 212, 40, 14); g.fill();
  g.fillStyle = "#d9a93a"; g.fillRect(70, 140, 16, 130); g.fillRect(214, 140, 16, 130); g.fillRect(138, 168, 24, 22);
};
/** the suitcase hanging from Julia's screen-right hand (or on the floor beside her) */
const suitcase = (out: Stage, cam: CamInfo, x: number, z: number, floor = false) => {
  const o = floor ? -0.55 : 0.27, hx = x + cam.right.x * o, hz = z + cam.right.z * o;
  fxAt(out, "case", 300, 300, fxCase, hx, floor ? 0.3 : 0.4, hz + (floor ? 0.0 : -0.02), 0.55, 0.55);
};
/** a number that steps through values: [time, value][], flashes red on each step */
const steps = (out: Stage, t: number, x: number, y: number, z: number, list: [number, number][], s = 1) => {
  let i = -1; list.forEach(([t0], k) => { if (t >= t0 - 0.02) i = k; });
  if (i < 0) return;
  const t0 = list[i][0], live = i > 0 && t - t0 < 0.6;
  num(out, x, y, z, list[i][1], live ? RED : GOLD, s * Math.min(1, 0.4 + (t - t0 + 0.02) * 8), bump(t, t0 + 0.05, 0.14));
};
const BETO_V: [number, number][] = [[W.N300, 300], [W.N5, 5000], [W.N80, 80000], [W.N900, 900000], [W.N9, 9e6]];
const beto = (out: Stage, t: number, x: number, z: number, s = 0.95) => {
  steps(out, t, x, NUM_Y, z, BETO_V, s);
  for (const [t0, , k] of [[W.N5, 0, 0.9], [W.N80, 0, 1.0], [W.N900, 0, 1.1], [W.N9, 0, 1.4]] as const) sparksAt(out, t, t0 + 0.02, [x, NUM_Y, z - 0.05], k, 0.4);
};
const heroBack = (cam: CamInfo, out: Stage, x: number, z: number, t: number, a: Act = {}) => put(cam, out, HERO_W, x, z, t, { back: true, prop: hnd(DOWN), ...a });
const IC = (e: string, out: Stage, t: number, t0: number, t1: number, x: number, y: number, z: number, s = 0.42) => icon(out, e, t, t0, t1, x, y, z, s);

/** 1: Julia close-up, 2 mi */
const s1 = (cam: CamInfo, out: Stage, t: number) => {
  put(cam, out, JUL, 0, LZ, t, { expr: t < W.N2 + 1.0 ? "smile" : "smile_closed", prop: hnd(DOWN), headTilt: 3 * osc(t, 0.35) });
  if (t > W.N2 - 0.05) num(out, 0, NUM_Y, LZ, 2e6, GOLD, 1, bump(t, W.N2 + 0.05, 0.14));
};
/** 2: low angle on Beto, 300 pops in */
const s2 = (cam: CamInfo, out: Stage, t: number) => {
  put(cam, out, BET, 0, LZ, t, { expr: "grin", prop: hnd([0.35, 0.5, 0.35, 0.5]), headTilt: 4 * osc(t, 0.9) });
  if (t > W.N300 - 0.05) num(out, 0, NUM_Y, LZ, 300, GOLD, 1.1 * Math.min(1, 0.4 + (t - W.N300 + 0.05) * 8), bump(t, W.N300 + 0.05, 0.14));
};
/** 3: you get the rule */
const s3 = (cam: CamInfo, out: Stage, t: number) => {
  put(cam, out, HERO_W, 0, LZ, t, { expr: t < W.VE + 1.0 ? "gasp" : "shock", prop: hnd(DOWN), headTilt: -3 + 2 * osc(t, 0.4), blink: t > W.VE && t < W.VE + 1.6 ? 0 : undefined });
};
/** 4: Beto begs for coffee money */
const s4 = (cam: CamInfo, out: Stage, t: number) => {
  put(cam, out, BET, 0, LZ, t, { expr: talk(t, W.OBETO + 0.6, W.VIRA - 0.3, "plead", "grin"), prop: hnd([0.35, 0.5, 0.45, 0.2 + 0.2 * osc(t, 2.2)]), headTilt: 5 * osc(t, 1.4) });
  num(out, 0, NUM_Y, LZ, 300, GOLD, 0.9);
  IC("☕", out, t, tw("café") - 0.1, W.VP, -0.62, 1.5, LZ - 0.1);
  heroBack(cam, out, 0.55, 2.0, t, { tilt: 2 });
};
/** 5: he becomes your obsession */
const s5 = (cam: CamInfo, out: Stage, t: number) => {
  put(cam, out, HERO_W, 0, LZ, t, { expr: "grit", prop: hnd(DOWN), headTilt: -4 + 3 * osc(t, 0.6), look: 0.5, blink: 0 });
};
/** 6: lunch, raise, car */
const s6 = (cam: CamInfo, out: Stage, t: number) => {
  put(cam, out, BET, 0.05, LZ, t, { expr: "grin", prop: hnd([0.35, 0.5, 0.45, 0.2 + 0.2 * osc(t, 2.0)]), headTilt: 5 * osc(t, 1.4) });
  num(out, 0.05, NUM_Y, LZ, 300, GOLD, 0.9);
  IC("🍔", out, t, W.ALMOCO - 0.1, W.AUMENTO - 0.05, -0.62, 1.5, LZ - 0.1, 0.5);
  IC("💰", out, t, W.AUMENTO - 0.05, W.CARRO - 0.05, -0.62, 1.5, LZ - 0.1, 0.5);
  IC("🚗", out, t, W.CARRO - 0.05, W.ELE, -0.62, 1.5, LZ - 0.1, 0.5);
  heroBack(cam, out, -0.5, 2.0, t, { tilt: -2 });
};
/** 7: he hands the keys back */
const s7 = (cam: CamInfo, out: Stage, t: number) => {
  put(cam, out, BET, 0, LZ, t, { expr: talk(t, W.NUNCA - 0.4, W.SOTAVA + 1.0, "smile_closed", "smile"), prop: hnd([0.35, 0.5, 0.5, 0.3 + 0.15 * osc(t, 2.0)]), headTilt: 4 * osc(t, 1.1) });
  num(out, 0, NUM_Y, LZ, 300, GOLD, 0.95);
  IC("🔑", out, t, W.CHAVES - 0.1, W.SOTAVA + 0.8, -0.62, 1.4, LZ - 0.1, 0.5);
};
/** 8: his number climbs: 5 mil, 80 mil, 900 mil */
const s8 = (cam: CamInfo, out: Stage, t: number) => {
  put(cam, out, BET, 0, LZ, t, { expr: t < W.N5 ? "smile" : "grin", prop: hnd([0.35, 0.5, 0.35, 0.5]), headTilt: 3 * osc(t, 0.9) });
  if (t < W.N5) num(out, 0, NUM_Y, LZ, 300, GOLD, 0.95); else beto(out, t, 0, LZ);
  heroBack(cam, out, -0.6, 2.0, t, { tilt: -2 });
};
const GIRL_H: V3 = [XB - 0.42, 0, HZ], HERO_HM: V3 = [XB + 0.42, 0, HZ];
/** 9: at home Julia tells her day */
const s9 = (cam: CamInfo, out: Stage, t: number) => {
  put(cam, out, JUL, GIRL_H[0], GIRL_H[2], t, { expr: talk(t, W.CASA + 0.6, W.OLHANDO, "smile", "grin"), prop: hnd([0.35, 0.6, 0.25, 0.9 - 0.3 * Math.max(0, osc(t, 1.3))]), headTilt: 4 * osc(t, 0.7) });
  num(out, GIRL_H[0] + 0.05, NUM_Y, GIRL_H[2], 2e6, GOLD, 0.62);
  put(cam, out, HERO_W, HERO_HM[0], HERO_HM[2], t, { expr: "neutral", prop: hnd(DOWN), look: -0.3, headTilt: 2 });
};
/** 10: you answer, eyes on the top of her head: the camera tilts up to her number */
const s10 = (cam: CamInfo, out: Stage, t: number) => {
  put(cam, out, JUL, GIRL_H[0], GIRL_H[2], t, { expr: talk(t, W.OLHANDO, W.PARA - 0.4, "smile", "grin"), prop: hnd([0.35, 0.6, 0.25, 0.9]), headTilt: 3 * osc(t, 0.7) });
  num(out, GIRL_H[0], NUM_Y, GIRL_H[2], 2e6, GOLD, 0.85);
};
/** 11: she stops talking */
const s11 = (cam: CamInfo, out: Stage, t: number) => {
  put(cam, out, JUL, GIRL_H[0], GIRL_H[2], t, { expr: t < W.PARA + 0.5 ? "nervous" : "plead", prop: hnd([0.25, 0.9, 0.25, 0.9]), headTilt: 4 * sm(t, W.PARA, W.PARA + 0.8) });
  num(out, GIRL_H[0], NUM_Y, GIRL_H[2], 2e6, GOLD, 0.95);
  tear(out, cam, t, GIRL_H[0], GIRL_H[2], W.PARA + 0.9);
};
/** 12: night, Beto reaches 9 mi */
const s12 = (cam: CamInfo, out: Stage, t: number) => {
  put(cam, out, BET, 0, LZ, t, { expr: "laugh", prop: hnd([0.35, 0.5, 0.35, 0.5]), headTilt: 5 * osc(t, 1.4) });
  beto(out, t, 0, LZ, 1.0);
  heroBack(cam, out, 0.6, 2.0, t, { tilt: 2 });
};
/** 13: you run to celebrate (side view, camera tracks) */
const s13 = (cam: CamInfo, out: Stage, t: number) => {
  const x = lerp(-2.4, 2.4, smooth(clamp01((t - W.CORRE) / (W.ESTA - W.CORRE))));
  putSide(cam, out, HERO_W, x, LZ, t, [1, 0], { mode: "run", phase: t * 3, expr: "grin", blink: 0 });
};
/** 14: Julia at the door with the suitcase */
const s14 = (cam: CamInfo, out: Stage, t: number) => {
  put(cam, out, JUL, DJ[0], DJ[2], t, { expr: "plead", prop: hnd([0.2, 1.0, 0.2, 1.0]), headTilt: 3 });
  suitcase(out, cam, DJ[0], DJ[2]);
  num(out, DJ[0], NUM_Y, DJ[2], 2e6, GOLD, 0.95);
  heroBack(cam, out, DH[0], DH[2], t, { tilt: 2 });
};
/** 15: her number drops to zero */
const s15 = (cam: CamInfo, out: Stage, t: number) => {
  put(cam, out, JUL, DJ[0], DJ[2], t, { expr: "plead", prop: hnd([0.2, 1.0, 0.2, 1.0]), headTilt: 3 });
  suitcase(out, cam, DJ[0], DJ[2]);
  roll(out, t, DJ[0], NUM_Y, DJ[2], 2e6, 0, W.NUMDELA + 0.2, W.ZERO + 0.1, 1.0);
  sparksAt(out, t, W.ZERO + 0.1, [DJ[0], NUM_Y, DJ[2] - 0.05], 1.2, 0.45);
};
/** 16: you ask what it costs for her to stay */
const s16 = (cam: CamInfo, out: Stage, t: number) => {
  put(cam, out, JUL, DJ[0], DJ[2], t, { expr: "plead", prop: hnd([0.2, 1.0, 0.2, 1.0]), headTilt: 3 });
  suitcase(out, cam, DJ[0], DJ[2]);
  num(out, DJ[0], NUM_Y, DJ[2], 0, RED, 0.95);
  heroBack(cam, out, DH[0], DH[2], t, { tilt: -2 });
};
/** 17: "I only wanted you to look at me" */
const s17 = (cam: CamInfo, out: Stage, t: number) => {
  put(cam, out, JUL, DJ[0], DJ[2], t, { expr: talk(t, W.EUSO, W.VFECHA - 0.2, "plead", "pained"), prop: hnd([0.2, 1.0, 0.2, 1.0]), headTilt: 4 * osc(t, 0.5) });
  suitcase(out, cam, DJ[0], DJ[2]);
  num(out, DJ[0], NUM_Y, DJ[2], 0, GOLD, 0.95);
  tear(out, cam, t, DJ[0], DJ[2], W.EUSO + 0.3);
};
const PAIR: [number, number] = [XD - 0.59, XD + 0.59], PZ = PZ0;
/** 18: you close your eyes and take her hand: her number fades out */
const s18 = (cam: CamInfo, out: Stage, t: number) => {
  const k = sm(t, W.VFECHA + 0.3, W.SEGURA + 0.2);
  put(cam, out, HERO_W, PAIR[0], PZ, t, { expr: "smile_closed", blink: 1, prop: hnd([0.9 * k + 0.2 * (1 - k), 0.9 + 0.1 * (1 - k), 0.2, 1.0]), headTilt: 2 });
  put(cam, out, JUL, PAIR[1], PZ, t, { expr: t < W.SEGURA ? "plead" : "smile", prop: hnd([0.2, 1.0, 0.9 * k + 0.2 * (1 - k), 0.9 + 0.1 * (1 - k)]), headTilt: 3 });
  suitcase(out, cam, PAIR[1], PZ, k > 0.5);
  if (t < W.SEGURA + 0.6) num(out, PAIR[1], NUM_Y, PZ, 0, GOLD, 0.9 * (1 - sm(t, W.SEGURA, W.SEGURA + 0.6)));
};
/** 19: you do not know what she is worth: her number is gone (empty space above her head) */
const s19 = (cam: CamInfo, out: Stage, t: number) => {
  put(cam, out, JUL, DJ[0], DJ[2], t, { expr: "smile", prop: hnd(DOWN), headTilt: 3 * osc(t, 0.4) });
  suitcase(out, cam, DJ[0], DJ[2], true);
};
/** 20: she stays (symmetrical closing frame, no number) */
const s20 = (cam: CamInfo, out: Stage, t: number) => {
  put(cam, out, HERO_W, PAIR[0], PZ, t, { expr: "smile", prop: hnd([0.9, 0.9, 0.2, 1.0]), headTilt: 2 });
  put(cam, out, JUL, PAIR[1], PZ, t, { expr: "smile", prop: hnd([0.2, 1.0, 0.9, 0.9]), headTilt: 3 });
  suitcase(out, cam, PAIR[1], PZ, true);
};
void easeOut; void handW; void putC; void putSideY; void sayW; void say; void cal; void puff; void tremble; void old; void L2; void glowAt; void kickPose; void life; void fxHeart; void fxGerms; void easeOutQ; void fxBubbles; void LIGHTS; void viewOf; void SWAPS; void tw; void lerp; void ALL; void glowC; void ticks; void burst;

export type { Stage as StageT };
const SHOT_FN: Record<number, (cam: CamInfo, out: Stage, t: number) => void> = { 1: s1, 2: s2, 3: s3, 4: s4, 5: s5, 6: s6, 7: s7, 8: s8, 9: s9, 10: s10, 11: s11, 12: s12, 13: s13, 14: s14, 15: s15, 16: s16, 17: s17, 18: s18, 19: s19, 20: s20 };
export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  LNAME = "day";
  findSun(cam, SUN);
  SHOT_FN[id](cam, out, t);
  return out;
};
export { FPS, INK, ALL };
