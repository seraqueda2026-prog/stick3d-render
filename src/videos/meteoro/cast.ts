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
import { FPS, ALL, smooth, clamp01, V3, easeOut, lerp, W as WD, IM, HERO, T_IMPACT, HERD, PTE, dinoPos, dinoDir, along, pteAt, meteorPos, meteorR, meteorVisible, meteorS, shockR, heatAt, engulfAt, heroPos, VOLC } from "./story";
import { drawDino, CARD_M, FOOT_FRAC, Kind } from "./dino";
import { HEROX } from "./elenco";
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
    this.mat = new THREE.MeshBasicMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide, fog: false });
    this.mat.alphaToCoverage = false; // A2C + MSAA left 1 px sky-depth seams on blurred far cards (POST)
    this.soft = new THREE.MeshBasicMaterial({ map: blank, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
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
export type FxPlace = { key: string; cw: number; ch: number; draw: (p: Pen) => void; x: number; y: number; z: number; w: number; h: number; flat?: boolean; rot?: number; soft?: boolean; wallYaw?: number; hdr?: number; yaw?: boolean; tint?: [number, number, number]; add?: boolean; alpha?: number };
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


const W = WD;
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

// ================= "Flash": painted effects, cast and the 26 shots =================
type RGB = [number, number, number];
/** head-on bullet (pressure rings + copper nose), 400 x 400 */
const fxBulletF = (p: Pen, u: number) => {
  const g = p.g;
  for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(200, 200, 100 + k * 36 + 10 * u, 0, 7); g.strokeStyle = `rgba(255,255,255,${0.8 - 0.22 * k})`; g.lineWidth = 8 - 2 * k; g.stroke(); }
  p.ell(200, 200, 78, 78, "#c9772f", 12); p.ell(200, 200, 56, 56, "#f0b24f", 8); p.ell(200, 200, 28, 28, "#b25a22", 8);
  p.ell(176, 174, 14, 8, "#fff3c4", 0, 0, 360, -35);
};
/** side-on bullet flying right with a shock cone + streaks, 600 x 200 */
const fxBulletS = (p: Pen) => {
  const g = p.g;
  g.lineCap = "round";
  for (const [y, x0, w] of [[62, 20, 5], [100, 0, 7], [138, 40, 5]] as const) { g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y); g.lineTo(150, y); g.stroke(); }
  p.poly([[230, 56], [330, 56], [440, 80], [490, 100], [440, 120], [330, 144], [230, 144]], "#c9772f", 10);
  p.poly([[150, 62], [240, 62], [240, 138], [150, 138]], "#f0b24f", 10);
  p.stroke([[246, 62], [246, 138]], 8); p.stroke([[170, 76], [230, 76]], 8, "#fff3c4");
  g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 6;
  g.beginPath(); g.moveTo(500, 100); g.lineTo(380, 30); g.moveTo(500, 100); g.lineTo(380, 170); g.stroke();
};
/** measuring line with end ticks and a label, 500 x 150 */
const fxDim = (p: Pen, txt: string) => {
  const g = p.g;
  p.stroke([[30, 100], [470, 100]], 20, INK); p.stroke([[30, 100], [470, 100]], 8, "#ffffff");
  for (const x of [30, 470]) { p.stroke([[x, 70], [x, 130]], 20, INK); p.stroke([[x, 72], [x, 128]], 8, "#ffffff"); }
  g.font = "900 62px Inter, Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 14; g.strokeStyle = INK; g.lineJoin = "round"; g.strokeText(txt, 250, 40); g.fillStyle = "#ffe14a"; g.fillText(txt, 250, 40);
};
/** heavy weapons, pointing right, muzzle at x = 490, 500 x 220 */
const fxGun = (p: Pen, kind: string) => {
  const M = "#5a5f6a", D = "#2e323c", L = "#8a909c";
  if (kind === "mini") {
    p.poly([[190, 70], [490, 70], [490, 150], [190, 150]], M, 9);
    for (const y of [92, 110, 128]) p.stroke([[200, y], [488, y]], 5, D);
    for (const x of [260, 360, 450]) p.poly([[x, 62], [x + 20, 62], [x + 20, 158], [x, 158]], L, 7);
    p.ell(140, 110, 78, 78, D, 10); p.ell(140, 110, 40, 40, M, 7); p.poly([[130, 170], [200, 170], [210, 215], [140, 215]], D, 8); p.poly([[210, 150], [250, 150], [250, 200], [215, 200]], D, 8);
  } else if (kind === "baz") {
    p.poly([[30, 78], [470, 78], [470, 138], [30, 138]], "#566b3a", 9); p.poly([[440, 66], [494, 56], [494, 160], [440, 150]], "#3d4d2a", 9);
    p.poly([[240, 52], [300, 52], [300, 78], [240, 78]], D, 7); p.poly([[200, 138], [250, 138], [236, 205], [190, 205]], D, 8); p.poly([[30, 90], [8, 100], [8, 118], [30, 128]], L, 7);
  } else if (kind === "lmg") {
    p.poly([[130, 80], [370, 80], [370, 135], [130, 135]], M, 9); p.stroke([[370, 100], [490, 100]], 22, INK); p.stroke([[370, 100], [488, 100]], 11, L);
    p.poly([[30, 84], [130, 76], [130, 140], [30, 150]], "#6a4a2e", 9); p.poly([[200, 135], [260, 135], [260, 195], [200, 195]], D, 8);
    p.stroke([[420, 108], [450, 190]], 10, INK); p.stroke([[430, 108], [470, 190]], 10, INK); p.poly([[230, 140], [330, 140], [330, 190], [230, 190]], "#c9a24a", 8);
  } else {
    p.poly([[30, 90], [200, 80], [210, 128], [30, 150]], "#8a5a30", 9); p.poly([[190, 84], [490, 84], [490, 112], [190, 112]], M, 9);
    p.poly([[190, 114], [490, 114], [490, 134], [190, 134]], L, 9); p.poly([[230, 112], [330, 112], [330, 150], [230, 150]], "#6a4a2e", 8);
  }
};
const GKIND = ["mini", "baz", "lmg", "shot", "mini"];
/** lightning bolt running top to bottom, 300 x 900 (soft card, HDR) */
const fxBolt = (p: Pen, seed: number) => {
  const g = p.g, pts: [number, number][] = [[150, 0]];
  for (let y = 90; y < 900; y += 90) pts.push([150 + (hh(seed, y) - 0.5) * 130, y]);
  pts.push([150, 900]);
  g.lineCap = "round"; g.lineJoin = "round";
  for (const [w, c] of [[60, "rgba(140,190,255,.35)"], [26, "rgba(200,225,255,.9)"], [9, "#ffffff"]] as const) {
    g.strokeStyle = c; g.lineWidth = w; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
  }
  g.lineWidth = 8; g.strokeStyle = "#e8f2ff"; g.beginPath(); g.moveTo(pts[3][0], pts[3][1]); g.lineTo(pts[3][0] + 80, 330); g.lineTo(pts[3][0] + 60, 420); g.stroke();
};
/** horizontal bolt, left end to right end, 900 x 160 (soft) */
const fxBoltH = (p: Pen, seed: number, col: RGB, wide = 1) => {
  const g = p.g, pts: [number, number][] = [[0, 80]];
  for (let x = 90; x < 900; x += 90) pts.push([x, 80 + (hh(seed, x) - 0.5) * 100]);
  pts.push([900, 80]);
  g.lineCap = "round"; g.lineJoin = "round";
  const [r, gg, b] = col;
  for (const [w, c] of [[40 * wide, `rgba(${r},${gg},${b},.35)`], [18 * wide, `rgba(${r},${gg},${b},.95)`], [7 * wide, "#ffffff"]] as const) {
    g.strokeStyle = c; g.lineWidth = w; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
  }
};
/** small arcs of electricity around a body, 500 x 700 (soft) */
const fxArcs = (p: Pen, seed: number, col: RGB) => {
  const g = p.g, [r, gg, b] = col;
  g.lineCap = "round"; g.lineJoin = "round";
  for (let k = 0; k < 7; k++) {
    let x = 90 + 320 * hh(seed, k), y = 60 + 560 * hh(seed, k + 20);
    const pts: [number, number][] = [[x, y]];
    for (let s = 0; s < 4; s++) { x += (hh(seed, k * 9 + s) - 0.5) * 120; y += (hh(seed, k * 9 + s + 50) - 0.5) * 120; pts.push([x, y]); }
    for (const [w, c] of [[16, `rgba(${r},${gg},${b},.4)`], [9, `rgba(${r},${gg},${b},1)`], [3.5, "#ffffff"]] as const) {
      g.strokeStyle = c; g.lineWidth = w; g.beginPath(); pts.forEach(([a, bb], i) => (i ? g.lineTo(a, bb) : g.moveTo(a, bb))); g.stroke();
    }
  }
};
/** street clock hands on a 500 x 500 card: hour, minute, slow red second hand */
const fxHands = (p: Pen, hr: number, mn: number, sc: number) => {
  const c = 250, pt = (a: number, l: number): [number, number] => [c + l * Math.sin(a), c - l * Math.cos(a)];
  p.line([[c, c], pt(hr, 105)], "#241726", 16, false); p.line([[c, c], pt(mn, 160)], "#241726", 11, false);
  p.line([[c, c], pt(sc, 185)], "#e2453c", 5, false); p.dot(c, c, 17, "#241726"); p.dot(c, c, 8, "#e2453c");
};
/** paper coffee cup + a few coffee drops, 160 x 220 */
const fxCup = (p: Pen) => {
  p.poly([[26, 56], [134, 56], [118, 200], [42, 200]], "#fffaf0", 9); p.poly([[34, 98], [127, 98], [122, 140], [39, 140]], "#e2453c", 0);
  p.poly([[16, 34], [144, 34], [138, 62], [22, 62]], "#6a4a2e", 9); p.ell(80, 22, 30, 12, "#6a4a2e", 8);
  for (const [x, y] of [[132, 16], [150, 40], [12, 18]]) p.ell(x, y, 7, 9, "#6a3f22", 3);
};
/** aim reticle, 400 x 400 */
const fxReticle = (p: Pen) => {
  const g = p.g;
  for (const [w, c] of [[24, INK], [12, "#ff3b30"]] as const) {
    g.strokeStyle = c; g.lineWidth = w; g.lineCap = "round";
    g.beginPath(); g.arc(200, 200, 120, 0, 7); g.stroke();
    for (const [a, b, c2, d] of [[200, 30, 200, 120], [200, 280, 200, 370], [30, 200, 120, 200], [280, 200, 370, 200]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(c2, d); g.stroke(); }
  }
  p.dot(200, 200, 10, "#ff3b30");
};
/** cartoon explosion, 500 x 500 (u 0..1) */
const fxBoom = (p: Pen, u: number) => {
  const e = 1 - (1 - u) ** 3, c = 250;
  const lump = (r: number, k: number): [number, number][] => Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * TAU, rr = r * (i % 2 ? 0.78 : 1) * (0.9 + 0.2 * hh(k, i)); return [c + rr * Math.cos(a), c + rr * Math.sin(a)] as [number, number]; });
  p.poly(lump(60 + 190 * e, 1), "#ff5a2a", 9);
  if (u < 0.85) p.poly(lump(40 + 140 * e, 2), "#ff9a2a", 7);
  if (u < 0.6) p.poly(lump(20 + 90 * e, 3), "#ffe27a", 6);
  if (u < 0.3) p.ell(c, c, 40, 40, "#ffffff", 0);
};
/** flat shock ring on the ground, 600 x 600 (soft) */
const fxRingG = (p: Pen, u: number, col: RGB) => {
  const g = p.g;
  for (let k = 0; k < 2; k++) {
    const v = u - k * 0.15; if (v <= 0 || v >= 1) continue;
    g.beginPath(); g.ellipse(300, 300, 40 + 255 * v, 40 + 255 * v, 0, 0, TAU);
    g.strokeStyle = k ? `rgba(${col.join(",")},.8)` : "#ffffff"; g.lineWidth = 16 * (1 - v) + 3; g.stroke();
  }
};
/** coloured liquid splash, 400 x 400 */
const fxSplashC = (p: Pen, u: number, col: string) => {
  for (let i = 0; i < 9; i++) { const a = TAU * (i / 9) + hh(i, 2), d = 30 + 150 * u * (0.6 + 0.4 * hh(i, 4)), x = 200 + d * Math.cos(a), y = 200 + d * Math.sin(a) + 90 * u * u, r = 14 * (1 - 0.4 * u) + 4;
    p.poly([[x, y - r * 1.5], [x + r, y + r * 0.2], [x, y + r], [x - r, y + r * 0.2]], col, 4); }
};
/** speed streaks pointing right (they trail to the left), 700 x 220 (soft) */
const fxStreaks = (p: Pen, col: RGB) => {
  const g = p.g; g.lineCap = "round";
  for (let i = 0; i < 9; i++) { const y = 20 + 22 * i, x0 = 400 * hh(i, 3), x1 = 700 - 60 * hh(i, 4); g.strokeStyle = i % 2 ? "rgba(255,255,255,.8)" : `rgba(${col.join(",")},.8)`; g.lineWidth = 4 + 5 * hh(i, 5); g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); }
};

// ================= "Meteoro": painted effects, dinosaurs, the hero and the 24 shots =================
const HW = (hair: number): Who => ({ i: 1, okey: `hx${q(hair % 1, 12)}`, o: { ...HEROX, hairUp: 0.6, hairA: 0, hairPh: q(hair % 1, 12) } });
const norm3 = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/** soft radial ball (glow / fire / smoke), 256 */
const fxSoftBall = (p: Pen, r: number, g: number, b: number, hard = 0.35) => {
  const c = p.g, gr = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, `rgba(${r},${g},${b},1)`); gr.addColorStop(hard, `rgba(${r},${g},${b},.75)`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
  c.fillStyle = gr; c.fillRect(0, 0, 256, 256);
};
/** cartoon fire lumps (red / orange / yellow / white) with an ink rim, 512 */
const fxFlameLumps = (p: Pen, seed: number) => {
  const c = 256, lump = (r: number, k: number, n = 18): [number, number][] => Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, rr = r * (i % 2 ? 0.8 : 1) * (0.88 + 0.24 * hh(k + seed * 7, i)); return [c + rr * Math.cos(a), c + rr * Math.sin(a)] as [number, number]; });
  p.poly(lump(238, 1), "#ff4a1c", 12); p.poly(lump(186, 2), "#ff8a26", 0); p.poly(lump(128, 3), "#ffd04a", 0); p.poly(lump(72, 4), "#fff6d0", 0);
};
/** the rock inside the fireball: dark boulder with glowing lava cracks, 400 */
const fxMeteorCore = (p: Pen) => {
  const g = p.g, pts: [number, number][] = Array.from({ length: 20 }, (_, i) => { const a = (i / 20) * TAU, r = 150 * (0.86 + 0.2 * hh(3, i)); return [200 + r * Math.cos(a), 200 + r * Math.sin(a)] as [number, number]; });
  p.poly(pts, "#4a3430", 12);
  g.save(); g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.clip();
  const sh = g.createLinearGradient(100, 90, 300, 320); sh.addColorStop(0, "rgba(255,170,90,.55)"); sh.addColorStop(0.5, "rgba(255,120,40,0)"); sh.addColorStop(1, "rgba(20,10,10,.55)"); g.fillStyle = sh; g.fillRect(0, 0, 400, 400);
  g.strokeStyle = "#ffb838"; g.lineWidth = 7; g.lineCap = "round";
  for (let k = 0; k < 7; k++) { let x = 70 + 260 * hh(k, 1), y = 70 + 260 * hh(k, 2); g.beginPath(); g.moveTo(x, y); for (let s = 0; s < 4; s++) { x += (hh(k, s + 5) - 0.5) * 90; y += (hh(k, s + 9) - 0.2) * 70; g.lineTo(x, y); } g.stroke(); }
  g.restore(); g.lineWidth = 12; g.strokeStyle = INK; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.stroke();
};
/** billowing dust / smoke puff: a cluster of soft round lumps, darker underneath, 400 */
const fxPuffy = (p: Pen, hex: string, seed: number) => {
  const g = p.g, base = hexRgb(hex);
  for (let i = 0; i < 9; i++) {
    const a = hh(seed, i) * TAU, d = 20 + 90 * hh(seed, i + 7), x = 200 + d * Math.cos(a) * 1.15, y = 205 + d * Math.sin(a) * 0.62, r = 56 + 52 * hh(seed, i + 3);
    const dk = 0.78 + 0.22 * (1 - (y - 120) / 180);
    const gr = g.createRadialGradient(x - r * 0.25, y - r * 0.3, r * 0.1, x, y, r);
    gr.addColorStop(0, `rgba(${Math.min(255, base[0] * 1.12) | 0},${Math.min(255, base[1] * 1.12) | 0},${Math.min(255, base[2] * 1.1) | 0},.95)`); gr.addColorStop(0.7, `rgba(${base[0] * dk | 0},${base[1] * dk | 0},${base[2] * dk | 0},.9)`); gr.addColorStop(1, `rgba(${base[0] * dk * 0.8 | 0},${base[1] * dk * 0.8 | 0},${base[2] * dk * 0.8 | 0},0)`);
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
};
const hexRgb = (c: string): RGB => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
/** the shock ring lying on the ground (white-hot inside edge, dusty outside), 800 (soft) */
const fxShockRing = (p: Pen) => {
  const g = p.g;
  for (const [w, c] of [[44, "rgba(255,170,80,.22)"], [26, "rgba(255,215,150,.55)"], [10, "rgba(255,255,240,.95)"]] as const) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(400, 400, 372 - (w === 44 ? 0 : w === 26 ? 4 : 8), 0, TAU); g.stroke(); }
};
/** a streaking slash across the sky: tapered white core + blue-white halo, 900 x 160 (soft) */
const fxSlash = (p: Pen) => {
  const g = p.g;
  for (const [w, c] of [[110, "rgba(190,215,255,.18)"], [54, "rgba(225,238,255,.5)"], [22, "rgba(255,255,255,.95)"], [8, "#ffffff"]] as const) {
    g.strokeStyle = c; g.lineWidth = w; g.lineCap = "round"; g.beginPath(); g.moveTo(40, 82); g.bezierCurveTo(260, 70, 620, 92, 860, 80); g.stroke();
  }
};

// ---------------- dinosaurs ----------------
const STRIDE: Record<Kind, number> = { rex: 7.5, tri: 5.2, bra: 13, rap: 3.6, pte: 1 };
const dinoCard = (cam: CamInfo, out: Stage, kind: Kind, v: number, x: number, y: number, z: number, dx: number, dz: number, sc: number, ph: number, panic: number, mouth: number, heat: number, lift = 0, noBlob = false, extra: Partial<FxPlace> = {}) => {
  const [cwM, chM] = CARD_M[kind], w = cwM * sc, h = chM * sc;
  const tx = cam.pos.x - x, tz = cam.pos.z - z, tl = Math.hypot(tx, tz) || 1, c = (tx * dx + tz * dz) / tl;
  const fs = Math.max(0.58, Math.sqrt(Math.max(0, 1 - c * c))), flip = dx * cam.right.x + dz * cam.right.z < 0 ? -1 : 1;
  const dist = Math.hypot(tx, y + h / 2 - cam.pos.y, tz), r = dist / w, s = r < 0.75 ? 1.5 : r < 2 ? 1.0 : r < 5 ? 0.5 : 0.25;
  const phq = Math.round((((ph % 1) + 1) % 1) * 12) / 12, pq = q(panic, 3), mq = q(mouth, 2);
  const key = `d|${kind}|${v}|${phq}|${pq}|${mq}|${s}`;
  const tint: [number, number, number] = [1, 1 - 0.2 * heat, 1 - 0.4 * heat];
  fxAt(out, key, Math.round(1000 * s), Math.round(600 * s), (p) => { p.g.scale(s, s); drawDino(p, { kind, v, ph: phq, panic: pq, mouth: mq }); }, x, y + h * (0.5 - FOOT_FRAC) + lift, z, flip * w * fs, h, 0, { yaw: true, tint, ...extra });
  if (!noBlob && kind !== "pte") {
    const cc = hexOf(CONTACT.day, 1), hl = Math.hypot(SUN.x, SUN.z) || 1;
    out.fx.push({ key: `blob|contact|${cc}`, cw: 128, ch: 128, draw: (p) => fxContact(p, cc), x: x - (SUN.x / hl) * 0.04 * w, y: y + 0.03, z: z - (SUN.z / hl) * 0.04 * w, w: w * 0.66 * (1 - 0.3 * (1 - fs)), h: w * 0.2, flat: true, rot: Math.atan2(-dz, dx) });
  }
};
const dust = (out: Stage, x: number, y: number, z: number, s: number, alpha: number, seed: number, hex = "#d6b887", heatTint = 0) => {
  if (alpha < 0.02) return;
  fxAt(out, `puff|${hex}|${seed % 5}`, 400, 400, (p) => fxPuffy(p, hex, seed % 5), x, y, z, s, s * 0.8, 0, { soft: true, alpha, tint: [1, 1 - 0.18 * heatTint, 1 - 0.38 * heatTint] });
};
const panicOf = (idx: number, tp: number, t: number) => Math.max(0.32 * smooth((t - 13.8) / 1.4), smooth((t - (tp - 0.5)) / 0.5), heatAt(t) * 0.3);
const mouthOf = (id: string, panic: number, t: number) => (panic > 0.7 ? [0, 0.55, 1, 0.55][Math.floor((t * 5.5 + hh(id.length * 13 + id.charCodeAt(1), 3) * 4)) % 4] : 0);
const herd = (cam: CamInfo, out: Stage, t: number) => {
  const heat = heatAt(t);
  HERD.forEach((d, i) => {
    const p = dinoPos(d, t), dir = dinoDir(d, t), pn = panicOf(i, d.tp, t);
    let mouth = mouthOf(d.id, pn, t);
    if (d.id === "r1" && t > 8.2 && t < 10.3) mouth = [0.2, 1, 1, 0.85, 1, 0.5][Math.floor((t - 8.2) * 7) % 6]; // the roar (shot 7)
    const ph = along(d, t) / STRIDE[d.k] + d.v * 0.31, running = t > d.tp && t < d.tp + 20;
    if (p[0] < -240 || p[0] > 240) return;
    dinoCard(cam, out, d.k, d.v, p[0], 0, p[2], dir[0], dir[1], d.sc, ph, pn, mouth, heat);
    if (running && (d.k !== "bra" || t < 24)) for (let j = 0; j < 3; j++) {
      const age = j * 0.34 + 0.1, u = age / 1.15, pp = dinoPos(d, t - age), s = (d.k === "bra" ? 9 : d.k === "rex" ? 6 : d.k === "tri" ? 5 : 2.6) * d.sc * (0.5 + 1.0 * u);
      dust(out, pp[0] - dir[0] * 1.0, s * 0.3 + 0.1, pp[2] - dir[1] * 1.0 + (j - 1) * 0.3, s, 0.78 * (1 - u) * smooth((t - d.tp) / 0.5), i * 3 + j, "#d4b27c", heat);
    }
  });
  PTE.forEach((qq, i) => {
    const { p, yaw } = pteAt(i, t), dx = Math.cos(yaw), dz = Math.sin(yaw), pn = t > 18 ? 1 : 0.35 * heat;
    dinoCard(cam, out, "pte", i % 3, p[0], p[1] - 1.5, p[2], dx, dz, 0.9 + 0.2 * (i % 3), t * 0.9 + i * 0.37, pn, pn > 0.6 ? [0, 1, 0.5][Math.floor(t * 4 + i) % 3] : 0, heat, 0, true);
  });
};

// ---------------- the meteor, the impact, the sky ----------------
const SLASH_T0 = 0.95, SLASH_T1 = 3.1;
const meteorFx = (cam: CamInfo, out: Stage, t: number) => {
  if (!meteorVisible(t)) return;
  const P = meteorPos(t), R = meteorR(t), bd = norm3([260 - IM[0], 300, -1100 - IM[2]]), heat = heatAt(t);
  // entry slash (the "clarao rasga o ceu")
  if (t > SLASH_T0 && t < SLASH_T1 + 0.4) {
    const k = smooth((t - SLASH_T0) / 0.25) * (1 - smooth((t - SLASH_T1) / 0.4)), a = meteorPos(0.9), pr = proj(cam, a[0], a[1], a[2], P[0], P[1], P[2]), L = Math.hypot(pr.sx, P[1] - a[1]) || 0.1, flip = pr.sx < 0 ? -1 : 1;
    fxAt(out, "slash", 900, 160, fxSlash, (a[0] + P[0]) / 2, (a[1] + P[1]) / 2, (a[2] + P[2]) / 2, L * flip, 26 * (0.4 + 0.6 * k), flip < 0 ? pr.ang - Math.PI : pr.ang, { soft: true, add: true, hdr: 2.2, alpha: k });
  }
  // tail: fire puffs then smoke, along the way back
  const N = 15;
  for (let j = N; j >= 1; j--) {
    const dj = j * R * 1.05, pj: V3 = [P[0] + bd[0] * dj, P[1] + bd[1] * dj, P[2] + bd[2] * dj], u = j / N, sz = R * (3.1 - 1.9 * u);
    if (j <= 5) fxAt(out, "fireSoft", 256, 256, (p) => fxSoftBall(p, 255, 150, 50), pj[0], pj[1], pj[2], sz * 1.3, sz * 1.3, 0, { soft: true, add: true, hdr: 1.5 - 0.15 * j, alpha: 0.95 });
    else fxAt(out, "smokeSoft", 256, 256, (p) => fxSoftBall(p, 96, 78, 74), pj[0], pj[1], pj[2], sz * 1.2, sz * 1.2, 0, { soft: true, alpha: 0.6 * (1 - 0.7 * u) });
  }
  fxAt(out, "halo", 256, 256, (p) => fxSoftBall(p, 255, 170, 80, 0.2), P[0], P[1], P[2], R * 8.5, R * 8.5, 0, { soft: true, add: true, hdr: 1.2, alpha: 0.85 });
  const sd = Math.floor(t * 9) % 4;
  fxAt(out, `lumps${sd}`, 512, 512, (p) => fxFlameLumps(p, sd), P[0], P[1], P[2] + 0.5, R * 3.9, R * 3.9, sd * 0.4 + t * 0.3, { soft: false, hdr: 1.5 + 0.2 * heat });
  fxAt(out, "mcore", 400, 400, fxMeteorCore, P[0], P[1], P[2] + 1.0, R * 1.9, R * 1.9, t * 0.5);
  fxAt(out, "mglow", 256, 256, (p) => fxSoftBall(p, 255, 244, 214, 0.5), P[0], P[1], P[2] + 1.2, R * 5.2, R * 5.2, 0, { soft: true, add: true, hdr: 1.3, alpha: 0.55 });
};
const impactFx = (cam: CamInfo, out: Stage, t: number) => {
  if (t < T_IMPACT) return;
  const u = t - T_IMPACT, R = shockR(t), [ix, , iz] = IM;
  // fireball (cartoon boom) + glow + ground light
  if (u < 5) {
    const uu = q(Math.min(0.97, u / 3.2), 24), r = 36 + 170 * easeOut(u / 2.6);
    fxAt(out, `boom${uu}`, 500, 500, (p) => fxBoom(p, uu), ix, r * 0.55, iz + 2, r * 2.5, r * 2.5, 0, { hdr: 1.7 });
    fxAt(out, "ifire", 256, 256, (p) => fxSoftBall(p, 255, 150, 50, 0.3), ix, r * 0.6, iz + 3, r * 5.5, r * 5.5, 0, { soft: true, add: true, hdr: 1.3, alpha: 0.7 * (1 - smooth((u - 1.5) / 3.4)) });
  }
  // mushroom column
  const H = 190 * easeOut(u / 4.2), N = 12;
  for (let j = 0; j < N; j++) {
    const k = j / (N - 1), y = 10 + H * k, hot = Math.max(0, 1 - k * 1.6 - u * 0.1), s = (46 + 70 * Math.sin(k * 2.2) + 20 * u * 0.5) * (0.6 + 0.4 * easeOut(u / 2));
    dust(out, ix + 10 * Math.sin(j * 2.3 + u * 0.4), y, iz + 1 + (j % 3), s, 0.92 * (1 - 0.5 * smooth((u - 6) / 8)), j, hot > 0.25 ? "#e4742c" : "#5a4a46");
  }
  for (let j = 0; j < 7; j++) { const a = (j / 7) * TAU + u * 0.2, rr = 70 * easeOut(u / 4.5); dust(out, ix + Math.cos(a) * rr, 10 + H + 8 * Math.sin(a), iz + Math.sin(a) * rr * 0.6 + 2, 70 + 20 * easeOut(u / 4), 0.9 * (1 - 0.4 * smooth((u - 6) / 8)), 20 + j, j % 2 ? "#6a5650" : "#7a625a"); }
  // shock ring on the ground + dust wall at the front
  if (R > 1 && R < 520) {
    fxAt(out, "ring", 800, 800, fxShockRing, ix, 0.5, iz, R * 2.1, R * 2.1, 0, { soft: true, flat: true, add: true, hdr: 1.3, alpha: 0.9 * (1 - smooth((R - 330) / 190)) });
    const NW = 20;
    for (let i = 0; i < NW; i++) {
      const th = -1.45 + (2.9 * (i + 0.5 * (i % 2))) / (NW - 1), s = 20 + 0.1 * R + 8 * hh(i, 4);
      dust(out, ix + R * Math.sin(th), s * 0.42, iz + R * Math.cos(th), s, 0.85 * (1 - smooth((R - 280) / 220)), i, i % 3 ? "#d2ae78" : "#bd9a68");
    }
  }
  // the heat wave: a glowing ring that reaches the valley at 27.84 s
  const R2 = 54 * (t - 23.0);
  if (R2 > 5 && R2 < 640) fxAt(out, "ring2", 800, 800, fxShockRing, ix, 0.7, iz, R2 * 2.1, R2 * 2.1, 0, { soft: true, flat: true, add: true, hdr: 1.0, alpha: 0.5 * smooth((t - 23.4) / 1.0) * (1 - smooth((R2 - 380) / 260)), tint: [1, 0.72, 0.4] });
};
const skyFx = (cam: CamInfo, out: Stage, t: number) => {
  const eng = engulfAt(t);
  if (eng > 0.01) {
    const d = norm3([IM[0] - cam.pos.x, 0.0, IM[2] - cam.pos.z]), dist = 700, s = 2300 * (0.35 + 0.65 * eng);
    fxAt(out, "engulf", 256, 256, (p) => fxSoftBall(p, 255, 196, 110, 0.3), cam.pos.x + d[0] * dist, cam.pos.y + 150 + 180 * eng, cam.pos.z + d[2] * dist, s, s * 1.1, 0, { soft: true, add: true, hdr: 1.25, alpha: 0.82 * eng });
  }
  // volcano smoke
  for (let j = 0; j < 7; j++) { const k = ((t * 0.05 + j / 7) % 1), s = 90 + 150 * k; dust(out, VOLC[0] + 30 * k + 8 * Math.sin(j * 3), 300 + 330 * k, VOLC[2] + 40, s, 0.75 * Math.min(1, k * 6) * (1 - k * 0.6), 40 + j, j % 2 ? "#6a5a60" : "#85727a"); }
};

// ---------------- the hero ----------------
type HAct = Act & { sy?: number; roll?: number; dx?: number };
/** frase -> reacoes (REACOES.md): see SCRIPT.md. 66/32 clarao, 7/8 choque, 31 sacada, 22/35 encanto, 125/122 suor e ar, 69 tremor, 70/104 fuga, 64/62 agachar e cobrir, 65 onda de choque, 67 poeira, 63 escudo, 41/44 susto, 8 choque total */
const heroAct = (t: number): HAct => {
  const hands = (a: number, b: number, c: number, d: number): Prop => ["hands", a, b, c, d];
  const down = hands(0.5, 1.5, 0.5, 1.5);
  const fall = clamp01((t - T_IMPACT - 0.1) / 0.3);
  if (t < 0.22) return { expr: "neutral", prop: down, headTilt: -8, tilt: 0 };                                           // 32 olhar para cima
  if (t < 0.55) return { expr: "shock", prop: hands(-0.25, -0.5, -0.25, -0.5), headTilt: -5, tilt: -3, blink: 1 };       // 66 clarao: maos no rosto, olhos fechados
  if (t < 1.4) return { expr: "shock", prop: hands(0.8, 0.9, 0.8, 0.9), headTilt: -8, tilt: -5, blink: 0 };              // 7 surpresa -> 41 susto seco
  if (t < W.TRANSF + 0.1) return { expr: "gasp", prop: hands(0.9, 0.5, 0.9, 0.5), headTilt: -9, tilt: -3, blink: 0, look: 1 };
  if (t < W.BOLA) return { expr: "shock", prop: hands(0.5, 1.2, 0.5, 1.2), headTilt: 4, tilt: 2, look: -1, blink: 0 };   // 31 sacada: olhos antes da cabeca
  if (t < W.PLANICIE + 0.2) return { expr: "nervous", prop: hands(0.7, 1.0, 0.7, 1.0), headTilt: -3, tilt: 4, look: -1, blink: 0 }; // 9 medo
  if (t < W.SEGUNDOS) return { expr: "gasp", prop: hands(-0.15, -0.15, -0.15, -0.15), headTilt: -6, tilt: -2, look: 1, blink: 0 }; // 22/35 encanto: maos nas bochechas
  if (t < W.RESPIRAR) return { expr: "pained", prop: hands(-0.35, -0.95, 0.5, 1.5), headTilt: 5 + 2 * Math.sin(t * 6), tilt: 3, blink: 0 }; // 125 enxugar suor
  if (t < W.CHAO) return { expr: "puff", prop: hands(0.5, 2.0, 0.5, 2.0), headTilt: 12, tilt: 20, blink: undefined };       // 122 respirar fundo, maos nos joelhos
  if (t < 15.6) return { expr: "nervous", prop: hands(1.7, 0.2, 1.7, 0.2), headTilt: 0, tilt: 0, look: 1, dx: tremble(t, 0.05) };       // 69 tremor de terra: bracos abertos
  if (t < W.MANADAS) return { expr: "panic", prop: hands(1.7, 0.2, 1.7, 0.2), headTilt: 2, tilt: 0, look: -1, blink: 0, dx: tremble(t, 0.07) };
  if (t < T_IMPACT) return { expr: "panic", prop: down, tilt: 0, blink: 0 };                                                // handled by the runner
  if (t < 25.9) return { expr: "grit", prop: hands(-0.35, -0.8, -0.35, -0.8), headTilt: 22, tilt: 26 + 4 * Math.sin(t * 30) * fall, sy: 0.84, blink: 1 }; // 64/62 agachar e cobrir a cabeca
  if (t < 26.7) return { expr: "pained", prop: hands(1.2, -0.6, 1.2, -0.6), headTilt: -10, tilt: -16, blink: 1, roll: -0.28 * Math.sin(Math.PI * clamp01((t - 25.9) / 0.8)) }; // 65 onda de choque
  if (t < 27.6) return { expr: "pained", prop: hands(-0.3, -0.35, 0.5, 1.5), headTilt: 8 + 4 * Math.sin(t * 20), tilt: 10, blink: undefined };   // 67 tosse
  if (t < W.VALE) return { expr: "grit", prop: hands(-0.4, -0.6, 0.5, 1.5), headTilt: -4, tilt: -6, blink: 1 };            // 63 escudo no rosto
  if (t < 31.0) return { expr: "shock", prop: hands(0.9, 0.5, 0.9, 0.5), headTilt: -8, tilt: -6, look: 1, blink: 0 };       // 41 susto seco, olhando o predador
  if (t < W.LUZ + 0.3) return { expr: "panic", prop: hands(0.6, 0.9, 0.6, 0.9), headTilt: -2, tilt: -2, dx: tremble(t, 0.03), blink: 0 };  // 44/45 congelar e tremer
  return { expr: "scream", prop: hands(-0.3, -0.7, -0.3, -0.7), headTilt: -8, tilt: -8, blink: 0 };                          // 8 choque total / 63 proteger o rosto
};
const heroFx = (cam: CamInfo, out: Stage, t: number) => {
  const h = heroPos(t), heat = heatAt(t);
  const a = heroAct(t);
  if (t >= W.MANADAS && t < T_IMPACT) {
    const ph = t * 4.2, dir: [number, number] = [1, 0];
    runner(cam, out, HW(t * 3), h, dir, t, 4.2, "panic");
    if (t > 18.3) dust(out, h[0] - 0.8, 0.3, h[2], 1.4, 0.55, 3, "#d4b27c", heat); void ph;
  } else {
    put(cam, out, HW(t * 2), h[0] + (a.dx ?? 0), h[2], t, { expr: a.expr, prop: a.prop, headTilt: a.headTilt, tilt: a.tilt, look: a.look, blink: a.blink, mode: "stand", noBlob: false });
    const pl = out.places[out.places.length - 1];
    if (a.sy) pl.sy = a.sy;
    if (a.roll) pl.roll = a.roll;
    if (t >= 25.9 && t < 26.6) pl.y += 0.35 * Math.sin(Math.PI * clamp01((t - 25.9) / 0.7));
  }
  // sweat drops when it gets hot, dust puffs when the wave hits
  if (heat > 0.25 && t < 25.9 && !(t >= W.MANADAS)) sweatAt(out, t, [h[0] - 0.3, 1.75, h[2] + 0.2], 0.5 + 0.4 * heat);
  if (t >= 25.9 && t < 27.6) dust(out, h[0] - 0.6, 0.7, h[2] + 0.4, 2.8, 0.7 * (1 - smooth((t - 26.6) / 1.0)), 4, "#cdb084", 1);
  if (t > 13.7 && t < 18.0) for (let j = 0; j < 4; j++) dust(out, h[0] + (j - 1.5) * 1.6, 0.2, h[2] + 0.5 + (j % 2) * 0.6, 0.8, 0.5 * Math.max(0, Math.sin((t * 2.4 + j * 1.7) * 1.2)) * smooth((t - 13.7) / 1.0), j, "#c9aa78", heat); // tremor: pebbles dust
};
/** proj + runner copied from the Flash stage: screen-space angle between two world points, and a runner in front / back / side view */
const proj = (cam: CamInfo, ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
  const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dy, dz) || 1, sx = dx * cam.right.x + dz * cam.right.z, f = Math.hypot(sx, dy) / L;
  return { ang: Math.atan2(dy, sx), f, sx, L };
};
const runner = (cam: CamInfo, out: Stage, who: Who, p: V3, dir: [number, number], t: number, rate = 3, expr: Expr = "stern", noBlob = false) => {
  const tx = cam.pos.x - p[0], tz = cam.pos.z - p[2], tl = Math.hypot(tx, tz) || 1, c = (tx * dir[0] + tz * dir[1]) / tl, ph = t * rate;
  if (c > 0.82) put(cam, out, who, p[0], p[2], t, { mode: "march", phase: ph, lift: 95, expr, noBlob, blink: 0 });
  else if (c < -0.82) put(cam, out, who, p[0], p[2], t, { mode: "march", phase: ph, lift: 95, expr, back: true, noBlob, blink: 0 });
  else putSide(cam, out, who, p[0], p[2], t, dir, { mode: "march", phase: ph, stride: 1.5, expr, noBlob, blink: 0 });
};

export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  LNAME = "day";
  findSun(cam, SUN);
  void ALL[id - 1];
  herd(cam, out, t);
  heroFx(cam, out, t);
  meteorFx(cam, out, t);
  impactFx(cam, out, t);
  skyFx(cam, out, t);
  return out;
};
export { FPS, INK };
void ripple; void bubblesAt; void cardAt; void handW; void osc; void sm; void HCL; void ST; void easeOut; void SKINS; void fxStars; void fxCreak; void fxSplash; void fxRing; void fxPuff; void fxSplashC; void blob; void burst; void puff; void bump; void kickPose; void icon; void cal; void say; void sayW; void glowAt; void glowC; void old; void bodyFront; void bodySide; void easeOutQ; void mix; void LIGHTS; void HERO; void fxSay; void fxIcon; void fxHeart; void fxTear; void fxBubbles; void fxGerms; void fxDim; void fxGun; void fxBolt; void fxBoltH; void fxArcs; void fxHands; void fxCup; void fxReticle; void fxRingG; void fxStreaks; void fxBulletF; void fxBulletS; void fxDrops; void fxSparks; void fxSmoke; void fxGlow; void fxGlowC; void fxSweat; void fxDust; void fxSayW; void dropsAt; void sparksAt; void put; void putC; void putSideY; void lerp; void proj;
