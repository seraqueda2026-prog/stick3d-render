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
import { FPS, ALL, smooth, clamp01, V3, easeOut, lerp, heroAt, camAt, ballsAt, Ball, W, KICK7, HOLE, GOALX, GOAL_HW, WALLX, PXS, planePos, planeRoll, EARTH } from "./story";
import { HEROF, CIVIS } from "./elenco";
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


const hnd = (a: [number, number, number, number]): Prop => (["hands", ...a] as Prop);
type A4 = [number, number, number, number];

// ---------------- the cast ----------------
/** the hero: HAIR IS FIXED: smooth rounded cap #3a2618, hairUp ALWAYS 0 (never spiky) */
const HERO_W: Who = { i: 1, okey: "hf3", o: { ...HEROF, hairUp: 0, hairA: 0, hairPh: 0 } };
const FR = CIVIS.map((o, i) => wh(10 + i, o, "cv" + i));
const OWNER: Who = wh(21, { jacket: "#ffd23a", pants: "#2b6a3a", boots: "#f4f1ea", hat: "hair", hair: "#2a1d16", skin: "#c99067", build: "kid" }, "owner");
const GOAL_W = GOALX;

const off = (cam: CamInfo, x: number, z: number, dx: number) => [x + cam.right.x * dx, z + cam.right.z * dx] as const;
const fr = (cam: CamInfo, out: Stage, k: number, x: number, z: number, t: number, a: Act, y = 0) => put(cam, out, FR[k], x, z, t, a, [], y);

// ---------------- painted effects ----------------
const fxStreakG = (p: Pen, u: number) => {
  const g = p.g, gr = g.createLinearGradient(0, 0, 512, 0);
  gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(0.55, `rgba(255,240,205,${0.55 * (1 - 0.3 * u)})`); gr.addColorStop(1, "rgba(255,255,255,1)");
  g.fillStyle = gr; g.beginPath(); g.moveTo(0, 48); g.lineTo(430, 12); g.quadraticCurveTo(512, 48, 430, 84); g.closePath(); g.fill();
  const g2 = g.createLinearGradient(0, 0, 512, 0); g2.addColorStop(0, "rgba(255,255,255,0)"); g2.addColorStop(1, "rgba(255,255,255,.95)");
  g.fillStyle = g2; g.beginPath(); g.moveTo(60, 48); g.lineTo(450, 32); g.lineTo(450, 64); g.closePath(); g.fill();
};
const fxFlameTrail = (p: Pen, ph: number) => {
  const g = p.g;
  const tongue = (col: string, k: number, lw: number) => {
    g.fillStyle = col; g.strokeStyle = INK; g.lineWidth = lw; g.lineJoin = "round";
    g.beginPath(); g.moveTo(480, 96 - 70 * k);
    for (let i = 0; i <= 6; i++) { const x = 480 - (i / 6) * (440 * k + 20), w = 70 * k * (1 - i / 7) + 8, a = Math.sin(ph * TAU + i * 1.4) * 14 * (i / 6); g.lineTo(x, 96 - w + a - (i % 2 ? 16 * k : 0)); }
    g.lineTo(20 + 20 * (1 - k), 96 + Math.sin(ph * TAU) * 10);
    for (let i = 6; i >= 0; i--) { const x = 480 - (i / 6) * (440 * k + 20), w = 70 * k * (1 - i / 7) + 8, a = Math.sin(ph * TAU + i * 1.4 + 2) * 14 * (i / 6); g.lineTo(x, 96 + w + a + (i % 2 ? 16 * k : 0)); }
    g.closePath(); if (lw) g.stroke(); g.fill();
  };
  tongue("#f2481c", 1, 9); tongue("#ffa72e", 0.72, 0); tongue("#fff1a0", 0.4, 0);
};
const fxDim = (p: Pen, txt: string) => {
  const g = p.g;
  p.stroke([[30, 100], [470, 100]], 20, INK); p.stroke([[30, 100], [470, 100]], 8, "#ffffff");
  for (const x of [30, 470]) { p.stroke([[x, 70], [x, 130]], 20, INK); p.stroke([[x, 72], [x, 128]], 8, "#ffffff"); }
  g.font = "900 62px Inter, Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 14; g.strokeStyle = INK; g.lineJoin = "round"; g.strokeText(txt, 250, 40); g.fillStyle = "#ffe14a"; g.fillText(txt, 250, 40);
};
const fxBill = (p: Pen) => {
  const g = p.g;
  const path = () => { g.beginPath(); g.moveTo(24, 20); g.lineTo(276, 20); g.lineTo(276, 380); for (let i = 0; i < 9; i++) g.lineTo(276 - (i + 1) * 28, 380 + (i % 2 ? 0 : 22)); g.lineTo(24, 380); g.closePath(); };
  path(); g.fillStyle = "#fff9e6"; g.fill(); g.strokeStyle = INK; g.lineWidth = 12; g.lineJoin = "round"; g.stroke();
  g.fillStyle = INK; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = "900 62px Inter, Arial"; g.fillText("CONTA", 150, 66);
  for (let i = 0; i < 5; i++) { g.fillRect(52, 120 + i * 34, 140 + (i % 2) * 40, 10); g.fillRect(226, 120 + i * 34, 36, 10); }
  g.fillStyle = "#d8362c"; g.font = "900 64px Inter, Arial"; g.fillText("R$ 999", 150, 330);
  g.fillStyle = "#d8362c"; g.fillRect(52, 292, 196, 8);
};
const fxBrick = (p: Pen, k: number) => {
  const cols = ["#b5513a", "#a2442f", "#c9644a"];
  p.poly([[10, 20 + 6 * k], [96, 8], [112, 52], [88, 92], [20, 84]], cols[k % 3], 8);
  p.line([[26, 40], [80, 32]], "#e4b9a0", 5, false);
};
const fxPlaneSpark = (p: Pen) => { p.ell(64, 64, 40, 40, "rgba(255,255,255,.9)", 0); };
void fxPlaneSpark;
const fxEmoji = (p: Pen, e: string) => { const g = p.g; g.font = '200px "Noto Color Emoji"'; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(e, 150, 160); };
void fxEmoji;

/** speed streak trailing a moving body (screen-aligned card), length in metres along its path */
const streak = (cam: CamInfo, out: Stage, p: V3, v: V3, len: number, w: number, hdr = 1.1) => {
  const sp = Math.hypot(v[0], v[1], v[2]);
  if (sp < 1e-3) return;
  const sx = v[0] * cam.right.x + v[2] * cam.right.z, sy = v[1], sl = Math.hypot(sx, sy), fl = Math.max(0.3, sl / sp);
  if (sl < 1e-3) return;
  const L = len * fl, ang = Math.atan2(sy, sx), u = q(0, 1);
  const cx = p[0] - (v[0] / sp) * len * 0.5, cy = p[1] - (v[1] / sp) * len * 0.5, cz = p[2] - (v[2] / sp) * len * 0.5;
  fxAt(out, `strk${u}`, 512, 96, (pp) => fxStreakG(pp, u), cx, cy, cz, L, w, ang, { soft: true, hdr });
};
const flames = (cam: CamInfo, out: Stage, t: number, b: Ball, s = 1) => {
  if (b.flame < 0.02) return;
  const sp = Math.hypot(b.v[0], b.v[1], b.v[2]) || 1, sx = b.v[0] * cam.right.x + b.v[2] * cam.right.z, sy = b.v[1], sl = Math.hypot(sx, sy) || 1;
  const dist = cam.pos.distanceTo(tmp.set(b.p[0], b.p[1], b.p[2])), size = Math.max(1, dist * 0.065) * s * b.flame;
  const ph = q((t * 6) % 1, 6), len = size * 5.5 * Math.max(0.3, sl / sp), ang = Math.atan2(sy, sx);
  const cx = b.p[0] - (b.v[0] / sp) * size * 2.6, cy = b.p[1] - (b.v[1] / sp) * size * 2.6, cz = b.p[2] - (b.v[2] / sp) * size * 2.6;
  fxAt(out, `flm${ph}`, 512, 192, (pp) => fxFlameTrail(pp, ph), cx, cy, cz, len, len * 0.375, ang, { hdr: 1.25 });
  glowC(out, [255, 150, 40], b.p[0], b.p[1], b.p[2], size * 4.2);
};

// ---------------- the kick (front / back view): wind-up, whip, follow-through ----------------
type KPose = { legs: A4; tilt: number; hands: A4 };
const K_REST: KPose = { legs: [-0.05, 1.26, 0.05, 1.26], tilt: 0, hands: [0.2, 1.0, 0.2, 1.0] };
const K_WIND: KPose = { legs: [-0.06, 1.26, -0.1, 0.7], tilt: -6, hands: [0.75, 0.1, 0.3, 0.95] };
const K_HIT: KPose = { legs: [-0.06, 1.26, 0.5, 1.17], tilt: 6, hands: [0.85, 0.45, 0.55, 0.8] };
const K_FOL: KPose = { legs: [-0.06, 1.26, 0.82, 0.48], tilt: -10, hands: [0.95, -0.15, 0.85, 0.15] };
const mixK = (a: KPose, b: KPose, u: number): KPose => ({ legs: a.legs.map((v, i) => lerp(v, b.legs[i], u)) as A4, tilt: lerp(a.tilt, b.tilt, u), hands: a.hands.map((v, i) => lerp(v, b.hands[i], u)) as A4 });
/** tw = wind-up starts, th = contact, tf = follow-through ends, side +1 kicks with the screen-right foot */
const kickFront = (t: number, th: number, side: 1 | -1 = 1, amp = 1): KPose => {
  const tw = th - 0.34, tm = th - 0.09, tf = th + 0.3, tr = th + 0.75;
  let k: KPose;
  if (t < tw) k = K_REST;
  else if (t < tm) k = mixK(K_REST, K_WIND, smooth((t - tw) / (tm - tw)));
  else if (t < th) k = mixK(K_WIND, K_HIT, ((t - tm) / (th - tm)) ** 1.6);
  else if (t < tf) k = mixK(K_HIT, K_FOL, smooth((t - th) / (tf - th)));
  else k = mixK(K_FOL, K_REST, smooth((t - tf) / (tr - tf)));
  if (amp !== 1) k = mixK(K_REST, k, amp);
  if (side === 1) return k;
  const m = (a: A4): A4 => [-a[2], a[3], -a[0], a[1]];
  return { legs: m(k.legs), tilt: -k.tilt, hands: [k.hands[2], k.hands[3], k.hands[0], k.hands[1]] };
};
const heroKick = (cam: CamInfo, out: Stage, x: number, z: number, t: number, th: number, expr: Expr, back = false, side: 1 | -1 = 1, amp = 1, y = 0) => {
  const k = kickFront(t, th, side, amp);
  put(cam, out, HERO_W, x, z, t, { mode: "stand", expr, legs: k.legs, prop: hnd(k.hands), tilt: k.tilt, back, blink: 0 }, [], y);
};
/** the hero in the side view: kick pose 0 (wind-up) .. 0.5 (contact) .. 1 (follow-through) */
const kickPose2 = (t: number, tw: number, th: number, tf: number) => (t < tw ? 0 : t < th ? 0.5 * smooth((t - tw) / (th - tw)) ** 1.5 : 0.5 + 0.5 * smooth((t - th) / (tf - th)));
const heroSideKick = (cam: CamInfo, out: Stage, x: number, z: number, t: number, th: number, expr: Expr) =>
  putSide(cam, out, HERO_W, x, z, t, [1, 0], { mode: "kick", pose: kickPose2(t, th - 0.16, th, th + 0.36), expr, blink: 0 });

/** runner: the full RUN cycle at any angle (front, back, side). Front / back: bodyFront mode "run"; 3/4 and profile: bodySide mode "run". */
const runner = (cam: CamInfo, out: Stage, p: V3, dir: [number, number], t: number, rate: number, expr: Expr, lean: number, noBlob = false) => {
  const tx = cam.pos.x - p[0], tz = cam.pos.z - p[2], tl = Math.hypot(tx, tz) || 1, c = (tx * dir[0] + tz * dir[1]) / tl, ph = t * Math.min(rate, 3.4);
  if (c > 0.8) put(cam, out, HERO_W, p[0], p[2], t, { mode: "run", phase: ph, expr, noBlob, blink: 0, tilt: -3 });
  else if (c < -0.8) put(cam, out, HERO_W, p[0], p[2], t, { mode: "run", phase: ph, expr, back: true, noBlob, blink: 0 });
  else {
    putSide(cam, out, HERO_W, p[0], p[2], t, dir, { mode: "run", phase: ph, stride: 1.6, expr, noBlob, blink: 0 });
    const pl = out.places[out.places.length - 1], right = dir[0] * cam.right.x + dir[1] * cam.right.z > 0;
    pl.roll = (right ? -1 : 1) * lean * 0.6 * Math.min(1, Math.sqrt(1 - c * c) * 1.3);
  }
};
/** hero standing in the side view */
const sideStand = (cam: CamInfo, out: Stage, x: number, z: number, t: number, expr: Expr) => putSide(cam, out, HERO_W, x, z, t, [1, 0], { mode: "stand", expr });

/** dust puffs at every footfall of a runner */
const footDust = (out: Stage, t: number, fn: (t: number) => V3, t0: number, t1: number, per = 0.17) => {
  for (let ts = t0; ts < Math.min(t, t1); ts += per) { if (t - ts > 0.6) continue; const p = fn(ts); puff(out, t, ts, p[0] - 0.2, 0.28, p[2], 0.9, 0.55); }
};
const brickBurst = (out: Stage, t: number, t0: number) => {
  if (t < t0 || t > t0 + 0.9) return;
  const a = t - t0;
  for (let k = 0; k < 9; k++) {
    const vx = -3 - 5 * hh(k, 1), vz = (hh(k, 2) - 0.5) * 7, vy = 2 + 5 * hh(k, 3), x = HOLE[0] - 0.2 + vx * a, y = HOLE[1] + vy * a - 4.9 * a * a, z = HOLE[2] + vz * a;
    if (y < 0.1) continue;
    fxAt(out, `brk${k % 3}`, 128, 128, (pp) => fxBrick(pp, k % 3), x, y, z, 0.32 + 0.12 * hh(k, 4), 0.28 + 0.1 * hh(k, 4), a * (4 + 6 * hh(k, 5)) * (k % 2 ? 1 : -1));
  }
};

// ================= the shots =================
const friendsLaugh = (cam: CamInfo, out: Stage, t: number, list: [number, number, number][]) =>
  list.forEach(([x, z, k], i) => fr(cam, out, k, x, z, t, { expr: i % 2 ? "laugh" : "grin", prop: i === 1 ? hnd([0.2, 1.0, 0.95, -0.35]) : hnd([0.2, 0.9, 0.2, 0.9]), headTilt: 5 * osc(t, 3.2, i * 0.3), tilt: 2 * osc(t, 3.2, i * 0.3) }));

/** 1: the loser: tries a feeble kick, the ball dribbles away, friends laugh */
const s1 = (cam: CamInfo, out: Stage, t: number) => {
  const h = heroAt(1, t), k = kickFront(t, 1.12, 1, 0.55);
  const sad = t < 0.95 || t > 1.5;
  put(cam, out, HERO_W, h[0], h[2], t, { mode: "stand", expr: t < 1.0 ? "pained" : t < 1.45 ? "nervous" : "dazed", legs: k.legs, prop: t < 0.95 ? hnd([0.2, 1.0, 0.2, 1.0]) : hnd(k.hands), tilt: sad ? 3 + 1.5 * osc(t, 0.8) : k.tilt, headTilt: sad ? 6 : 0, look: t < 1.0 ? 0.4 : 0 });
  friendsLaugh(cam, out, t, [[2.0, -2.4, 0], [2.8, 2.6, 1], [4.8, -0.8, 2], [6.0, 2.0, 3]]);
  if (t > 0.5) for (const [x, z, e] of [[2.0, -2.4, "😂"], [4.8, -0.8, "🤣"]] as const) icon(out, e, t, 0.5, 1.6, x, 1.95, z, 0.5);
  if (t > 1.1) sweatAt(out, t, [h[0], 1.75, h[2]], 0.7);
};
/** 2: decision: flexes, sparks pulse on every doubling */
const s2 = (cam: CamInfo, out: Stage, t: number) => {
  const h = heroAt(2, t), pul = bump(t, W.DOBRA + 0.1, 0.1) + bump(t, 2.75, 0.1) + bump(t, 3.3, 0.1);
  const arms: A4 = t < 2.1 ? [0.2, 1.0, 0.2, 1.0] : [0.85, 0.05 - 0.05 * pul, 0.85, 0.05 - 0.05 * pul];
  const crouch = sm(t, 1.85, 2.15) * (1 - sm(t, 2.15, 2.3));
  putC(cam, out, HERO_W, [h[0], 0.84 - 0.06 * crouch + 0.04 * pul, h[2]], t, { expr: t < 2.0 ? "stern" : "grit", hands: arms, tilt: 4 * sm(t, 3.2, 3.6) - 2 * pul, sx: 1 + 0.07 * pul, sy: 1 + 0.03 * pul, blink: 0 });
  // (no radial burst cards: they crossed the face)
  fr(cam, out, 3, 1.5, 2.2, t, { expr: "smile", prop: hnd([0.2, 1.0, 0.2, 1.0]), headTilt: 4 * osc(t, 0.7) });
  fr(cam, out, 1, 2.6, -2.6, t, { expr: "grin", prop: hnd([0.2, 1.0, 0.2, 1.0]) });
};
/** 3: DIA 1: side run-up, feeble kick, the ball rolls 2 m, the hero celebrates like a champion */
const s3 = (cam: CamInfo, out: Stage, t: number) => {
  const h = heroAt(3, t);
  if (t < 4.3) sideStand(cam, out, h[0], h[2], t, "grit");
  else if (t < 5.12) runner(cam, out, h, [1, 0], t, 3.0, "grit", 0.12);
  else if (t < 5.95) heroSideKick(cam, out, h[0], h[2], t, 5.3, t > 5.3 ? "grin" : "grit");
  else {
    const j = Math.max(0, Math.sin(Math.PI * clamp01((t - 6.1) / 0.5))) * 0.35;
    putC(cam, out, HERO_W, [h[0], 0.84 + j, h[2]], t, { expr: "laugh", hands: [0.55, -0.95, 0.55, -0.95], tilt: 3 * osc(t, 2), noBlob: j > 0.02, blink: 0 });
    if (j > 0.02) blob(out, h[0], 0, h[2]);
  }
  if (t > 5.3) puff(out, t, 5.3, -3.75, 0.2, 0.3, 0.8, 0.5);
  if (t > 5.85 && t < 7.0) { const k = life(t, 5.85, 6.95); if (k > 0.02) fxAt(out, "dim2m", 500, 150, (p) => fxDim(p, "2 m"), -2.6, 0.62, 0.05, 2.3 * k, 0.69 * k); }
  friendsLaugh(cam, out, t, [[-2.8, -3.2, 2], [-0.8, -3.8, 4]].map(([x, z, k]) => [x, z, k] as [number, number, number]));
};
/** 4: DIA 3: from behind: back-view run, kick, the ball sails over every head */
const s4 = (cam: CamInfo, out: Stage, t: number) => {
  const h = heroAt(4, t), xs: [number, number][] = [[1.6, -2.4], [3.2, 1.9], [4.8, -1.0], [6.6, 2.5], [8.4, -0.3]];
  if (t < 7.5) put(cam, out, HERO_W, h[0], h[2], t, { mode: "stand", back: true, tilt: 2 * osc(t, 1.2), blink: 0, prop: hnd([0.9, 0.4, 0.2, 1.0]) });
  else if (t < 8.05) runner(cam, out, h, [1, 0], t, 3.2, "grit", 0.1);
  else if (t < 9.1) heroKick(cam, out, h[0], h[2], t, 8.3, "grit", true);
  else put(cam, out, HERO_W, h[0], h[2], t, { mode: "stand", back: true, prop: hnd([0.3, -0.5, 0.3, -0.5]), headTilt: -4, blink: 0 });
  if (t > 8.3) puff(out, t, 8.3, h[0] + 0.7, 0.2, 0.1, 1.0, 0.5);
  xs.forEach(([x, z], i) => {
    const tk = 8.3 + (x + 4.6) / 9.6, a = t - tk;
    const before = t < tk - 0.25;
    if (before) { fr(cam, out, i, x, z, t, { expr: i % 2 ? "smile" : "neutral", prop: hnd([0.2, 1.0, 0.2, 1.0]), headTilt: 3 * osc(t, 0.6, i * 0.2) }); return; }
    if (i === 2 && a > -0.25 && a < 0.55) { putC(cam, out, FR[i], [x, 0.84 - 0.2 * bump(t, tk, 0.18), z], t, { expr: "panic", hands: [0.25, -0.5, 0.25, -0.5], sy: 1 - 0.22 * bump(t, tk, 0.2), sx: 1 + 0.1 * bump(t, tk, 0.2), roll: 0.12 * bump(t, tk, 0.2), blink: 0 }); return; }
    if (i === 3) { const j = Math.max(0, Math.sin(Math.PI * clamp01((t - tk + 0.15) / 0.55))) * 0.55; fr(cam, out, i, x, z, t, { expr: "scream", prop: hnd([0.4, -0.95, 0.4, -0.95]), noBlob: j > 0.03 }, j); if (j > 0.03) blob(out, x, 0, z); return; }
    fr(cam, out, i, x, z, t, { expr: t < 9.4 ? "gasp" : "shock", prop: t < 9.4 ? hnd([0.45, -0.85, 0.45, -0.85]) : hnd([0.22, -0.5, 0.22, -0.5]), headTilt: -9 * (1 - sm(t, 9.2, 9.6)), blink: 0 });
  });
};
/** 5: DIA 5: front run straight at the lens, plant, kick, the ball whooshes past */
const s5 = (cam: CamInfo, out: Stage, t: number) => {
  const h = heroAt(5, t), fn = (tt: number) => heroAt(5, tt);
  if (t < 11.55) {
    runner(cam, out, h, [1, 0], t, 3.4, "grit", 0.1);
    footDust(out, t, fn, 10.2, 11.5, 0.15);
  } else heroKick(cam, out, h[0], h[2], t, 11.88, t > 11.85 ? "scream" : "grit");
  if (t > 11.88) puff(out, t, 11.88, h[0] + 0.5, 0.25, h[2], 1.4, 0.5);
  const sx = [-9.0, -6.2, -3.8, -11.5];
  sx.forEach((x, i) => { const z = i % 2 ? -3.0 : 3.1; fr(cam, out, i + 1, x, z, t, { expr: t < 11.5 ? "shock" : "scream", prop: hnd(t < 11.5 ? [0.2, 1.0, 0.2, 1.0] : [0.5, -0.9, 0.5, -0.9]), headTilt: 5 * osc(t, 2.1, i * 0.3), blink: 0 }); });
  const b = ballsAt(5, t)[0];
  if (t > 11.9 && t < 12.3) streak(cam, out, b.p, b.v, 8, 0.7, 1.2);
};
/** 6: the ball drills a ball-shaped hole in the wall */
const s6 = (cam: CamInfo, out: Stage, t: number) => {
  const h = heroAt(6, t), b = ballsAt(6, t)[0];
  if (t < 12.7) heroKick(cam, out, h[0], h[2], t, 11.88, "scream", true);
  else put(cam, out, HERO_W, h[0], h[2], t, { mode: "stand", back: true, prop: hnd([0.9, -0.9, 0.9, -0.9]), blink: 0 });
  if (t < 12.3) streak(cam, out, b.p, b.v, 10, 0.8, 1.25);
  const tImp = 12.27;
  if (t >= tImp) {
    burst(out, t, tImp, WALLX - 0.4, HOLE[1], HOLE[2], 4.4, "#fff3b0", 0.4);
    puff(out, t, tImp, WALLX - 1.0, 1.7, HOLE[2], 6.5, 1.1); puff(out, t, tImp + 0.08, WALLX - 1.4, 1.3, HOLE[2] - 1.2, 5, 1.0);
    brickBurst(out, t, tImp);
    const a = t - tImp; if (a < 0.6) { const u = q(a / 0.6, 20); fxAt(out, `wring${u}`, 600, 600, (pp) => fxRing(pp, u), WALLX - 0.06, HOLE[1], HOLE[2], 5, 5, 0, { soft: true, wallYaw: -Math.PI / 2 }); }
  }
};
/** 7: DIA 6: five kicks, five balls gone */
const s7 = (cam: CamInfo, out: Stage, t: number) => {
  const h = heroAt(7, t), hit = KICK7.filter((k) => k - 0.4 < t).slice(-1)[0], hasHit = hit !== undefined && t < hit + 0.55;
  const live = KICK7.find((k) => t < k + 0.5) ?? KICK7[4];
  let th = hasHit ? hit : live;
  // reset between kicks: the kick function eases back to rest before the next wind-up
  const k = kickFront(t, th, 1, 1);
  const hop = 0.045 * Math.abs(Math.sin(t * 9));
  put(cam, out, HERO_W, h[0], h[2], t, { mode: "stand", expr: t < 14.3 ? "grit" : "scream", legs: k.legs, prop: hnd(k.hands), tilt: k.tilt, blink: 0 }, [], hop);
  KICK7.forEach((tk, i) => {
    if (t > tk && t < tk + 0.6) {
      const b = ballsAt(7, t)[i];
      streak(cam, out, b.p, b.v, 7, 0.55, 1.1);
      puff(out, t, tk, PILE_X(i), 0.2, PILE_Z(i), 1.0, 0.5);
    }
  });
  fr(cam, out, 2, 3.2, -1.8, t, { expr: "shock", prop: hnd([0.3, -0.4, 0.3, -0.4]), headTilt: -6 });
};
const PILE_X = (i: number) => [-1.7, -1.5, -2.0, -1.35, -1.9][i];
const PILE_Z = (i: number) => [0.55, -0.45, -0.9, 0.1, 0.95][i];
/** 8: where did the ball go? shades eyes, shrugs */
const s8 = (cam: CamInfo, out: Stage, t: number) => {
  const h = heroAt(8, t), shr = sm(t, 15.85, 16.05);
  const hands: A4 = shr > 0.01 ? [lerp(0.2, 0.95, shr), lerp(1.0, 0.5, shr), lerp(0.25, 0.95, shr), lerp(-0.35, 0.5, shr)] : [0.2, 1.0, 0.25, -0.35];
  putC(cam, out, HERO_W, [h[0], 0.84 + 0.03 * shr, h[2]], t, { expr: shr > 0.5 ? "pained" : "dazed", hands, headTilt: shr > 0.5 ? 6 : -8, look: shr > 0.5 ? 0 : 0.0, tilt: 3 * osc(t, 0.9), sx: 1 + 0.03 * shr, blink: 0 });
  if (t > 15.95) icon(out, "❓", t, 15.95, 16.4, h[0], 2.25, h[2], 0.7);
  if (t > 15.5 && t < 15.9) sweatAt(out, t, [h[0], 1.8, h[2]], 0.6);
};
/** 9: the owner cries, the bill arrives */
const s9 = (cam: CamInfo, out: Stage, t: number) => {
  const h = heroAt(9, t), ox = 4.2, oz = -0.7, cry = sm(t, 16.6, 16.9);
  const bill = sm(t, 17.98, 18.38);
  const sob = osc(t, 2.4);
  putC(cam, out, OWNER, [ox, 0.84 * 0.82 + 0.015 * sob * cry, oz], t, { expr: t < 16.7 ? "pained" : "scream", hands: [0.28, -0.45 + 0.1 * sob, 0.55 + 0.4 * bill, -0.05 + 0.1 * (1 - bill)], tilt: 3 * sob * cry, headTilt: 5 * sob * cry, scale: 0.82, blink: t > 16.8 ? 0.8 : undefined });
  const pr = t > 18.38;
  put(cam, out, HERO_W, h[0], h[2], t, { mode: "stand", expr: t < 18.0 ? "nervous" : t < 18.4 ? "gasp" : "shock", prop: t > 18.43 ? hnd([0.2, 1.0, -0.15, 0.52]) : hnd([0.2, 1.0, 0.2, 1.0]), headTilt: -5 + 6 * sm(t, 18.0, 18.4), tilt: 2 * osc(t, 1.1), look: -0.3 });
  if (t > 16.5) for (const side of [-1, 1]) { const u = q(((t * 1.6 + (side > 0 ? 0.5 : 0)) % 1), 12), [tx, tz] = off(cam, ox, oz, side * 0.13 * 0.82); fxAt(out, `tear${u}|${side}`, 200, 300, (p) => fxTear(p, u), tx, 0.82 * 1.12 - 0.18 * u, tz, 0.3, 0.45); }
  if (t > 16.5) { const u = q((t * 1.3) % 1, 12); const [tx, tz] = off(cam, ox, oz, 0.6); fxAt(out, `tearf${u}`, 200, 300, (p) => fxTear(p, u), tx, 0.95 - 0.5 * u, tz, 0.35, 0.5); }
  const sx0 = oz + 0.5, bx = lerp(sx0, h[2] - 0.12, easeOut(bill)), by = lerp(1.15, 1.42, bill), sc = lerp(0.6, 1.0, bill);
  if (t > 17.0 && !pr) { const [tx, tz] = off(cam, ox, bx, 0); fxAt(out, "bill", 300, 420, fxBill, tx, by, bx, 0.62 * sc, 0.87 * sc, 0.08 * osc(t, 3) * (1 - bill)); }
  if (pr) fxAt(out, "bill", 300, 420, fxBill, h[0] - 0.05, 1.42, h[2] - 0.05, 0.7, 0.98, 0.05 * osc(t, 4));
  if (t > 17.5 && t < 18.2) icon(out, "💸", t, 17.5, 18.2, 3.6, 2.3, -0.2, 0.6);
  if (t > 18.4) sweatAt(out, t, [h[0], 1.8, h[2]], 0.6);
};
/** 10: DIA 10: the run-up in 3/4, the monster kick, shockwave, the ball is a streak */
const s10 = (cam: CamInfo, out: Stage, t: number) => {
  const h = heroAt(10, t), fn = (tt: number) => heroAt(10, tt), trem = 0.012 * Math.sin(t * 61) * (t < 19.5 ? 1 : 0);
  if (t < 19.5) sideStand(cam, out, h[0] + trem, h[2], t, "grit");
  else if (t < 20.2) { runner(cam, out, h, [1, 0], t, 3.4, "grit", 0.14); footDust(out, t, fn, 19.55, 20.15, 0.16); }
  else heroSideKick(cam, out, h[0], h[2], t, 20.42, t > 20.42 ? "scream" : "grit");
  const T0 = 20.42;
  if (t >= T0) {
    const a = t - T0;
    ringG(out, t, T0, -4.0, 0.0, 14, 0.9);
    ringG(out, t, T0 + 0.1, -4.0, 0.0, 22, 1.3);
    for (const [dx, dz, s] of [[0.3, 0.3, 6], [-1.2, -0.6, 5], [1.8, -0.8, 7]] as const) puff(out, t, T0 + 0.03, -4.0 + dx, 0.5, dz, s, 1.0);
    if (a < 1.0) { const u = q(a / 1.0, 12); fxAt(out, `crk${u}`, 300, 300, (pp) => fxCrack(pp, 3, u), -4.0, 0.03, 0.0, 6, 6, 0.3, { soft: true, flat: true }); }
    const b = ballsAt(10, t)[0]; if (a < 0.9) streak(cam, out, b.p, b.v, 22, 1.4, 1.3);
  }
  const blast = (t0: number) => Math.max(0, t - T0 - t0);
  [[-1.8, -2.4, 0], [0.8, -3.3, 1], [3.1, -1.6, 2]].forEach(([x, z, k], i) => {
    const a = blast(0.02 * i);
    if (a <= 0) fr(cam, out, k, x, z, t, { expr: i === 1 ? "nervous" : "smile", prop: hnd([0.2, 1.0, 0.2, 1.0]) });
    else { const fly = Math.min(a, 0.7), yy = 0.35 * Math.sin(Math.PI * clamp01(a / 0.7)); putC(cam, out, FR[k], [x + 1.4 * fly, 0.84 + yy, z - 1.6 * fly], t, { expr: "scream", hands: [0.5, -0.95, 0.5, -0.95], roll: 0.9 * clamp01(a / 0.5) * (i % 2 ? 1 : -1), blink: 0 }); }
  });
};
const fxCrack = (p: Pen, seed: number, u: number) => {
  const g = p.g; g.lineCap = "round"; g.lineJoin = "round";
  for (let k = 0; k < 9; k++) {
    let x = 150, y = 150; const a = (k / 9) * TAU + hh(seed, k), pts: [number, number][] = [[x, y]];
    for (let s = 0; s < 6; s++) { x += Math.cos(a + (hh(seed, k * 7 + s) - 0.5)) * 22; y += Math.sin(a + (hh(seed, k * 7 + s + 3) - 0.5)) * 22; pts.push([x, y]); }
    g.strokeStyle = `rgba(30,22,18,${(0.95 * (1 - 0.7 * u)).toFixed(3)})`; g.lineWidth = 6; g.beginPath(); pts.forEach(([a2, b2], i) => (i ? g.lineTo(a2, b2) : g.moveTo(a2, b2))); g.stroke();
  }
};
const ringG = (out: Stage, t: number, t0: number, x: number, z: number, s: number, dur = 0.8) => {
  if (t < t0 || t > t0 + dur) return;
  const u = q((t - t0) / dur, 20);
  fxAt(out, `rgW${u}`, 600, 600, (p) => { const g = p.g; for (let k = 0; k < 3; k++) { const v = u - k * 0.1; if (v <= 0 || v >= 1) continue; g.beginPath(); g.arc(300, 300, 30 + 260 * v, 0, TAU); g.strokeStyle = `rgba(255,${k ? 235 : 250},${k ? 190 : 235},${(0.95 * (1 - v)).toFixed(3)})`; g.lineWidth = 18 * (1 - v) + 3; g.stroke(); } }, x, 0.06, z, s, s, 0, { soft: true, flat: true });
};
/** small hero in the corner of a hero-less shot (looking toward the ball), placed in front of the lens */
const peek = (cam: CamInfo, out: Stage, id: number, t: number, d: number, dx: number, dy: number, sc: number, expr: Expr, hands: A4) => {
  const c = camAt(id, Math.round(t * FPS)), f = new THREE.Vector3(c.look[0] - cam.pos.x, c.look[1] - cam.pos.y, c.look[2] - cam.pos.z).normalize();
  const p: V3 = [cam.pos.x + f.x * d + cam.right.x * dx, cam.pos.y + f.y * d + dy, cam.pos.z + f.z * d + cam.right.z * dx];
  putC(cam, out, HERO_W, p, t, { expr, hands, scale: sc, noBlob: true, blink: 0 });
};
/** 11: the plane dodges the ball */
const s11 = (cam: CamInfo, out: Stage, t: number) => {
  const p = planePos(t), b = ballsAt(11, t)[0];
  if (b.vis) streak(cam, out, b.p, b.v, 30, 2.5, 1.3);
  icon(out, "😱", t, 21.5, 22.4, p[0] + 4, p[1] + 5.5, p[2] + 2, 4.0);
  peek(cam, out, 11, t, 26, -4.2, -4.8, 1.7, t < 21.6 ? "shock" : "gasp", [0.25, 1.0, 0.25, 1.0]);
  if (t > 21.55 && t < 21.9) burst(out, t, 21.55, b.p[0], b.p[1], b.p[2] + 1, 7, "#ffffff", 0.35);
};
/** 12: the ball leaves the planet */
const s12 = (cam: CamInfo, out: Stage, t: number) => {
  const b = ballsAt(12, t)[0];
  streak(cam, out, b.p, b.v, 90, 6, 1.3);
  glowC(out, [255, 255, 255], b.p[0], b.p[1], b.p[2], 14);
  peek(cam, out, 12, t, 60, -14, -17, 3.0, t < 24.6 ? "smile" : "laugh", t < 24.6 ? [0.5, 0.6, 0.5, 0.6] : [0.5, -0.95, 0.5, -0.95]);
  icon(out, "👋", t, 24.6, 25.3, PXS.space + 20, 130, -300, 22);
};
/** 13: it comes back in flames; the hero waits, then looks up */
const s13 = (cam: CamInfo, out: Stage, t: number) => {
  const h = heroAt(13, t), up = sm(t, 26.2, 26.55), b = ballsAt(13, t)[0];
  const hands: A4 = [lerp(0.4, 0.2, up), lerp(0.6, 1.0, up), lerp(0.4, 0.3, up), lerp(0.6, -0.4, up)];
  putC(cam, out, HERO_W, [h[0], 0.84, h[2]], t, { expr: up > 0.5 ? (t > 26.9 ? "scream" : "shock") : "smile_closed", hands: up < 0.02 ? [0.55, 0.62, 0.55, 0.62] : hands, headTilt: -11 * up, tilt: -3 * up, look: 0, blink: up > 0.5 ? 0 : undefined });
  const fx = [[11.6, 2.8, 3], [10.4, -3.0, 4], [6.2, 3.2, 5]] as const;
  fx.forEach(([x, z, k], i) => fr(cam, out, k, x, z, t, { expr: up > 0.5 ? "shock" : "neutral", prop: up > 0.5 ? hnd([0.25, i === 1 ? 1.0 : -0.9, 0.25, -1.0]) : hnd([0.2, 1.0, 0.2, 1.0]), headTilt: -9 * up, blink: up > 0.5 ? 0 : undefined }));
  if (t > 25.9) flames(cam, out, t, b, 1.0);
  if (t > 26.6) sweatAt(out, t, [h[0], 1.9, h[2]], 0.7);
};
/** 14: GOL: the goal erupts, the hero jumps, then sprints toward the lens */
const s14 = (cam: CamInfo, out: Stage, t: number) => {
  const h = heroAt(14, t), fn = (tt: number) => heroAt(14, tt);
  const b = ballsAt(14, t)[0], T0 = 27.72;
  if (t < 27.95) {
    const crouch = sm(t, 27.62, 27.74) * (1 - sm(t, 27.74, 27.78)), j = Math.max(0, Math.sin(Math.PI * clamp01((t - 27.76) / 0.34))) * 0.75;
    putC(cam, out, HERO_W, [h[0], 0.84 - 0.12 * crouch + j, h[2]], t, { back: true, hands: [0.55, -0.95, 0.55, -0.95], sy: 1 - 0.1 * crouch + 0.05 * (j > 0 ? 1 : 0), noBlob: j > 0.03, blink: 0 });
    if (j > 0.03) blob(out, h[0], 0, h[2]);
  } else {
    runner(cam, out, h, [-1, 0], t, 3.0, "laugh", 0.1);
    footDust(out, t, fn, 28.0, 28.45, 0.17);
  }
  if (t >= T0) {
    burst(out, t, T0, GOALX + 0.2, 1.2, 0, 4.2, "#ffb347", 0.5); burst(out, t, T0 + 0.05, GOALX + 0.4, 1.1, 0.2, 3.0, "#fff3b0", 0.4);
    puff(out, t, T0, GOALX, 0.8, 0, 3.6, 1.0); puff(out, t, T0 + 0.1, GOALX - 0.4, 0.5, 1.5, 3.0, 1.0);
    ringG(out, t, T0, GOALX, 0, 9, 0.8);
    sparksAt(out, t, T0, [GOALX + 0.3, 1.2, 0.0], 3.5, 0.45);
  }
  if (b.flame > 0.05) flames(cam, out, t, b, 0.7);
  [[12.2, 3.4, 3], [11.0, -3.6, 4], [7.0, 3.6, 5]].forEach(([x, z, k], i) => { const j = t > T0 ? Math.max(0, Math.sin(Math.PI * clamp01((t - T0 - 0.05 * i) / 0.4))) * 0.5 : 0; fr(cam, out, k, x, z, t, { expr: t > T0 ? "laugh" : "shock", prop: hnd(t > T0 ? [0.5, -0.95, 0.5, -0.95] : [0.25, -0.9, 0.25, -1.0]), noBlob: j > 0.03, blink: 0 }, j); if (j > 0.03) blob(out, x, 0, z); });
  if (t > T0 + 0.1) icon(out, "⚽", t, T0 + 0.1, T0 + 0.9, 12.8, 3.0, 0, 1.0);
};
/** 15: the question, straight to the camera */
const s15 = (cam: CamInfo, out: Stage, t: number) => {
  const h = heroAt(15, t), plead = sm(t, 28.55, 28.8), wink = bump(t, 30.35, 0.18) + bump(t, 30.7, 0.0), kh = t > 29.6;
  const hands: A4 = [lerp(0.2, 0.12, plead), lerp(1.0, 0.42, plead), lerp(0.2, 0.12, plead), lerp(1.0, 0.42, plead)];
  const thumb: A4 = [0.2, 1.0, 0.7, -0.4];
  putC(cam, out, HERO_W, [h[0], 0.84 + 0.012 * osc(t, 1.4), h[2]], t, { expr: t < 28.55 ? "laugh" : t < 29.9 ? "plead" : "smile", hands: t > 30.1 ? thumb : plead > 0.01 ? hands : [0.55, -0.95, 0.55, -0.95], headTilt: 6 * osc(t, 0.6) + (kh ? 5 : 0), tilt: 1.5 * osc(t, 0.9), look: 0, blink: wink > 0.3 ? 1 : undefined, scale: 1 });
  fr(cam, out, 3, 7.6, 2.6, t, { expr: "laugh", prop: hnd([0.5, -0.95, 0.5, -0.95]), headTilt: 4 * osc(t, 2) });
  fr(cam, out, 4, 8.6, -2.4, t, { expr: "smile", prop: hnd([0.2, 1.0, 0.2, 1.0]) });
  const ph = q((t * 3) % 1, 8);
  fxAt(out, `smoke${ph}`, 300, 300, (p) => { for (let i = 0; i < 4; i++) { const k = (ph + i / 4) % 1; p.ell(150 + 20 * Math.sin(i * 3 + k * 4), 280 - 240 * k, 24 + 30 * k, 22 + 26 * k, `rgba(70,66,76,${(0.5 * (1 - k)).toFixed(2)})`, 0); } }, 16.2, 1.0, 0.45, 1.6, 1.6, 0, { soft: true });
};
void GOAL_W; void GOAL_HW; void planeRoll; void EARTH; void sm; void bump;

export type { Stage as StageT };
const SHOT_FN: Record<number, (cam: CamInfo, out: Stage, t: number) => void> = { 1: s1, 2: s2, 3: s3, 4: s4, 5: s5, 6: s6, 7: s7, 8: s8, 9: s9, 10: s10, 11: s11, 12: s12, 13: s13, 14: s14, 15: s15 };
export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  LNAME = "day";
  findSun(cam, SUN);
  SHOT_FN[id](cam, out, t);
  return out;
};
export { FPS, INK, ALL };
