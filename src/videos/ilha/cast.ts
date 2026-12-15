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
import { FPS, ALL, smooth, clamp01, V3, easeOut, lerp, tw, TP, LAND, WELL, FIRE, SHEL, KILN, ORE, HOUSE, GARD, TRAPS, WHEEL, RADIO, LAMP, BOAT0, CHAIR, PALM_TALK, FILTER, boatAt } from "./story";
import { HEROF } from "./elenco";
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
    this.mesh.onBeforeRender = (r) => { const rt = r.getRenderTarget(); CARD_K.uPx.value = (rt ? rt.height : r.domElement.height) / 1080; };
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

// ---------------- "A ilha": the castaway and the little effects ----------------
const HEROW: Who = wh(1, { ...HEROF, hairUp: 0, hairA: 0, hairPh: 0 }, "h1");
const HEROB: Who = wh(1, { ...HEROF, hairUp: 0, hairA: 0, hairPh: 0, moustache: "#4a3426", jacket: "#cdb98a" }, "h2");
const T_YEAR = tw("então o primeiro");
const heroOf = (t: number) => (t >= T_YEAR ? HEROB : HEROW);
type P3 = [number, number, number];
const o3 = (p: P3, dx: number, dy: number, dz: number): P3 => [p[0] + dx, p[1] + dy, p[2] + dz];
/** the castaway at (x, z); extra y for the boat deck */
const me = (cam: CamInfo, out: Stage, t: number, p: P3, a: Act, y = 0) => put(cam, out, heroOf(t), p[0], p[2], t, a, [], y);
/** an emoji badge popping at time t0 and lasting dur seconds, at p */
const ic = (out: Stage, e: string, t: number, t0: number, dur: number, p: P3, s = 0.8) => icon(out, e, t, t0, t0 + dur, p[0], p[1], p[2], s);
const AIR: A4 = [0.45, -0.7, 0.45, -0.7];
const OPEN: A4 = [0.55, 0.3, 0.55, 0.3];
const FLAT_TXT = (p: Pen, lines: string[]) => { const g = p.g; g.font = "900 78px Inter, Arial"; g.fillStyle = "rgba(94,66,38,.85)"; g.textAlign = "left"; lines.forEach((l, i) => g.fillText(l, 30, 90 + i * 100)); };
const sweat = (out: Stage, t: number, p: P3, s = 0.9) => { const u = q((t * 3) % 1, 12); fxAt(out, `sw${u}`, 300, 300, (pp) => fxSweat(pp, u), p[0], p[1], p[2], s, s); };
const sparkle = (out: Stage, t: number, t0: number, p: P3, n: number, gap: number, s = 0.8, col = "#fff3b0") => { for (let k = 0; k < n; k++) burst(out, t, t0 + k * gap, p[0], p[1], p[2], s, col, 0.35); };
const glowBig = (out: Stage, col: [number, number, number], p: P3, s: number) => glowC(out, col, p[0], p[1], p[2], s);

type Act2 = (cam: CamInfo, out: Stage, t: number) => void;
const ACTS: Act2[] = [
  // 1 you wake up on the sand
  (cam, out, t) => me(cam, out, t, [LAND[0], 0, LAND[2]], { expr: "dazed", mode: "stand", roll: 1.45, noBlob: false, headTilt: 3 * osc(t, 0.3) }, 0),
  // 2 nothing in your hands
  (cam, out, t) => me(cam, out, t, o3(LAND, 0, 0, 0), { expr: "dazed", prop: hnd(OPEN), headTilt: 2 * osc(t, 0.4) }),
  // 3 the most powerful mind: glow + bursts
  (cam, out, t) => { const h = o3(LAND, 0, 1.55, -0.1); glowBig(out, [255, 226, 130], h, 1.9); me(cam, out, t, LAND, { expr: t < tw("poderosa") ? "gasp" : "smile", prop: hnd(DOWN), headTilt: 2 * osc(t, 0.5) });
    burst(out, t, tw("mente"), h[0], h[1], h[2] - 0.05, 2.4, "#fff3b0", 0.6); burst(out, t, tw("poderosa"), h[0], h[1], h[2] - 0.05, 2.9, "#ffd23a", 0.6); },
  // 4 in one day: water, fire, shelter
  (cam, out, t) => { me(cam, out, t, [0.2, 0, 3.6], { mode: "stroll", phase: t * 1.5, expr: "smile_closed" });
    ic(out, "💧", t, tw("água", 0), 1.9, o3(WELL, 0, 2.4, 0), 1.2); ic(out, "🔥", t, tw("fogo", 0), 1.9, o3(FIRE, 0, 2.4, 0), 1.2); ic(out, "🏠", t, tw("abrigo", 0), 1.9, o3(SHEL, 0, 2.6, 0), 1.2); },
  // 5 a few years: the calendar counts
  (cam, out, t) => { me(cam, out, t, CHAIR, { mode: "sit", expr: "smile_closed", prop: hnd(DOWN) }); const t0 = tw("poucos"), n = Math.min(5, 1 + Math.floor((t - t0) / 0.45));
    cal(out, "ANOS", String(n), t, t0, tw("e mesmo assim") - 0.1, 3.2, 3.0, 4.6, 1.5); },
  // 6 the boat stays on the sand
  (cam, out, t) => me(cam, out, t, o3(BOAT0, -1.7, 0, 0), { expr: "stern", prop: hnd(DOWN), look: 0.6 }),
  // 7 why?
  (cam, out, t) => { me(cam, out, t, [BOAT0[0] + 1.6, 0, BOAT0[2]], { expr: "plead", prop: hnd(DOWN), headTilt: 4 * osc(t, 0.6) }); ic(out, "❓", t, tw("por que"), 3, [BOAT0[0] + 2.2, 2.0, BOAT0[2]], 0.6); },
  // 8 day one
  (cam, out, t) => { me(cam, out, t, LAND, { expr: "stern", prop: hnd(DOWN) }); cal(out, "DIA", "1", t, tw("dia um"), tw("qualquer"), LAND[0] - 1.4, 2.6, LAND[2] - 0.2, 1.2); },
  // 9 anyone would panic
  (cam, out, t) => { const j = tremble(t, 0.04); me(cam, out, t, o3(LAND, j, 0, 0), { expr: "panic", prop: hnd([0.5, -0.5 + 0.2 * osc(t, 3), 0.5, -0.5 - 0.2 * osc(t, 3)]), headTilt: 6 * osc(t, 2.2) }); sweat(out, t, o3(LAND, 0.4, 1.8, 0.1)); },
  // 10 you don't
  (cam, out, t) => me(cam, out, t, LAND, { expr: t < tw("você não") + 0.7 ? "neutral" : "stern", prop: hnd(DOWN), headTilt: 2 * osc(t, 0.3) }),
  // 11 ten minutes: you read the island (sun, wind, relief)
  (cam, out, t) => { me(cam, out, t, [-2, 0, -1], { expr: "stern", prop: hnd(DOWN), look: t < tw("vento") ? -0.8 : t < tw("relevo") ? 0 : 0.8 });
    ic(out, "☀️", t, tw("sol"), 1.8, [-4.6, 3.0, -2.2], 1.0); ic(out, "💨", t, tw("vento"), 1.8, [-2.4, 3.0, -2.6], 1.0); ic(out, "⛰️", t, tw("relevo"), 1.9, [0.2, 3.0, -3.0], 1.0); },
  // 12 fresh water and safe plants
  (cam, out, t) => { me(cam, out, t, [1, 0, -3.2], { expr: "smile_closed", prop: hnd([0.3, 0.55, 0.3, 0.55]), look: -0.4 });
    ic(out, "💧", t, tw("água doce"), 2.0, [0.0, 2.15, -4.2], 0.7); ic(out, "🌿", t, tw("plantas"), 2.0, [1.5, 2.15, -4.2], 0.7); ic(out, "✅", t, tw("seguras"), 2.0, [3.0, 2.15, -4.2], 0.7); },
  // 13 the real risk is thirst
  (cam, out, t) => { const p: P3 = [1, 0, -3]; me(cam, out, t, p, { expr: t < tw("sede") ? "stern" : "lick", prop: hnd(DOWN) });
    ic(out, "🍖", t, tw("fome"), tw("sede") - tw("fome"), o3(p, -0.9, 2.1, 0), 0.7); ic(out, "💧", t, tw("sede"), 2.6, o3(p, 0.5, 2.1, 0), 1.0); },
  // 14 dig a shallow well
  (cam, out, t) => { const a = Math.abs(osc(t, 1.1)); me(cam, out, t, o3(WELL, 1.0, 0, 0.2), { expr: "grit", prop: hnd([0.35, 0.25 + 0.7 * a, 0.35, 0.25 + 0.7 * a]), headTilt: 3 * osc(t, 1.1) });
    for (let k = 0; k < 6; k++) puff(out, t, tw("cava") + 0.4 + 0.55 * k, WELL[0] + 0.3, 0.3, WELL[2] + 0.1, 0.9, 0.6); },
  // 15 filter with sand and charcoal
  (cam, out, t) => { me(cam, out, t, o3(FILTER, -0.9, 0, -0.6), { expr: "smile_closed", prop: hnd([0.4, 0.5, 0.65, 0.2]) });
    ic(out, "💧", t, tw("filtra") + 0.2, 2.2, o3(FILTER, 0.5, 1.9, 0), 0.7); sparkle(out, t, tw("carvão") + 0.3, o3(FILTER, 0, 1.0, 0.3), 2, 0.5, 0.7, "#cfeeff"); },
  // 16 boil in a coconut shell
  (cam, out, t) => { me(cam, out, t, o3(FIRE, -0.9, 0, 0.5), { expr: "smile_closed", prop: hnd([0.4, 0.45, 0.4, 0.45]) });
    for (let k = 0; k < 8; k++) puff(out, t, tw("ferve") + 0.5 * k, FIRE[0] + 0.05, 0.85, FIRE[2] - 0.05, 0.6, 0.9); ic(out, "♨️", t, tw("coco") - 0.3, 2.0, o3(FIRE, 0.9, 1.9, 0), 0.7); },
  // 17 fire by friction
  (cam, out, t) => { const r = osc(t, 3.4); me(cam, out, t, o3(FIRE, 0.1, 0, -0.9), { expr: "grit", prop: hnd([0.45, 0.4 + 0.18 * r, 0.45, 0.4 - 0.18 * r]), headTilt: 3 * r });
    for (let k = 0; k < 10; k++) burst(out, t, tw("fogo", 1) + 0.25 * k, FIRE[0], 0.55, FIRE[2] + 0.45, 0.5, "#ffb347", 0.25); },
  // 18 cover the shelter with palm leaves
  (cam, out, t) => { const r = osc(t, 0.9); me(cam, out, t, o3(SHEL, 1.3, 0, 0.9), { expr: "grit", prop: hnd([0.35, -0.75 + 0.15 * r, 0.35, -0.75 + 0.15 * r]), mode: "stand" }); ic(out, "🌴", t, tw("folhas"), 2.0, o3(SHEL, -0.2, 3.0, 0), 1.0); },
  // 19 an ordinary survivor takes weeks
  (cam, out, t) => { me(cam, out, t, [-3.6, 0, 3.2], { expr: "smile", prop: hnd([0.2, 1.0, 0.55, 0.45]) }); const t0 = tw("semanas") - 1.2, n = Math.min(4, 1 + Math.floor(Math.max(0, t - t0) / 0.5));
    cal(out, "SEMANAS", String(n), t, t0, tw("você levou") - 0.1, -2.0, 2.5, 3.4, 1.4); },
  // 20 you took an afternoon
  (cam, out, t) => { me(cam, out, t, o3(SHEL, 2.0, 0, 1.4), { expr: "grin", prop: hnd([0.2, 1.0, 0.7, 0.4]), headTilt: -3 }); ic(out, "☀️", t, tw("tarde"), 2.4, [-9.2, 2.6, 6.0], 1.1); },
  // 21 infinite intelligence does not create material from nothing
  (cam, out, t) => { const p: P3 = [-3.3, 0, 0.5]; me(cam, out, t, p, { expr: "nervous", prop: hnd(OPEN), headTilt: 3 * osc(t, 0.7) });
    ic(out, "🧠", t, tw("inteligência infinita"), 1.8, o3(p, -0.9, 2.5, 0), 0.7); ic(out, "♾️", t, tw("infinita"), 1.8, o3(p, 0.1, 2.5, 0), 0.7); ic(out, "🚫", t, tw("do nada"), 2.0, o3(p, 1.0, 2.5, 0), 0.7); },
  // 22 no tools, little metal
  (cam, out, t) => { const p: P3 = [-4.2, 0, 0.6]; me(cam, out, t, p, { expr: "nervous", prop: hnd(OPEN) });
    ic(out, "🔧", t, tw("ferramentas"), 2.2, o3(p, 0, 3.0, 0), 1.3); ic(out, "🚫", t, tw("ferramentas") + 0.2, 2.0, o3(p, 0, 3.0, 0.05), 1.7); ic(out, "🔩", t, tw("metal"), 2.2, o3(ORE, 1.6, 4.2, 2.2), 1.3); },
  // 23 the first year becomes logistics: walking the plan
  (cam, out, t) => { const u = clamp01((t - T_YEAR) / 3.6); me(cam, out, t, [lerp(-4.2, -1.6, u), 0, 1.2], { mode: "stroll", phase: t * 1.6, expr: "stern" });
    cal(out, "ANO", "1", t, T_YEAR, tw("você acha rochas") - 0.1, -3.0, 2.8, 0.2, 1.3); ic(out, "📋", t, tw("logística"), 1.7, [-1.2, 2.8, 0.2], 1.1); },
  // 24 iron ore
  (cam, out, t) => { const r = osc(t, 0.9); me(cam, out, t, o3(ORE, 1.7, 0, 1.4), { expr: "smile_closed", prop: hnd([0.35, 0.3 + 0.5 * Math.abs(r), 0.35, 0.3 + 0.5 * Math.abs(r)]) });
    ic(out, "⛏️", t, tw("rochas"), 1.8, o3(ORE, 0.2, 3.1, 0.6), 1.0); sparkle(out, t, tw("minério"), o3(ORE, 0.6, 1.0, 0.9), 3, 0.4, 1.1, "#ffb070"); },
  // 25 clay kiln
  (cam, out, t) => { const r = osc(t, 1.3); me(cam, out, t, o3(KILN, 1.9, 0, 1.2), { expr: "grit", prop: hnd([0.35, 0.3 + 0.35 * Math.abs(r), 0.35, 0.3 + 0.35 * Math.abs(r)]) });
    for (let k = 0; k < 5; k++) puff(out, t, tw("forno") + 0.4 + 0.6 * k, KILN[0] + 0.2, 0.5, KILN[2] + 0.6, 0.9, 0.6); ic(out, "🧱", t, tw("barro"), 1.8, o3(KILN, 0, 3.2, 0.3), 1.0); },
  // 26 the first tools
  (cam, out, t) => { const s = Math.max(0, osc(t, 1.4)); me(cam, out, t, o3(KILN, 1.7, 0, 1.3), { expr: "grin", prop: ["hammer", s] });
    ic(out, "🪓", t, tw("machado"), 1.6, o3(KILN, -1.2, 3.3, 0.4), 1.0); ic(out, "🪚", t, tw("serra"), 1.6, o3(KILN, 0, 3.3, 0.4), 1.0); ic(out, "🪝", t, tw("anzol"), 1.8, o3(KILN, 1.2, 3.3, 0.4), 1.0);
    for (let k = 0; k < 4; k++) burst(out, t, tw("funde") + 0.7 * k + 0.35, KILN[0] + 1.0, 0.9, KILN[2] + 1.0, 0.6, "#ffcf7a", 0.25); },
  // 27 a house goes up
  (cam, out, t) => { const s = Math.max(0, osc(t, 1.4)); me(cam, out, t, o3(HOUSE, -2.3, 0, 2.4), { expr: "grit", prop: ["hammer", s] }); ic(out, "🏠", t, tw("casa"), 2.2, o3(HOUSE, 0, 5.2, 0), 1.3);
    for (let k = 0; k < 6; k++) puff(out, t, tw("levanta") + 0.6 + 0.6 * k, HOUSE[0] - 1.2, 0.6, HOUSE[2] + 1.6, 0.8, 0.5); },
  // 28 vegetable garden + fish traps
  (cam, out, t) => { me(cam, out, t, o3(GARD, -1.8, 0, 0.4), { expr: "smile_closed", prop: hnd([0.35, 0.5, 0.35, 0.5]) });
    ic(out, "🌱", t, tw("horta"), 2.0, o3(GARD, 0, 2.6, 0), 1.1); ic(out, "🐟", t, tw("armadilhas"), 2.2, o3(TRAPS, 0, 2.6, 0), 1.1); ic(out, "🌰", t, tw("sementes"), 1.6, o3(GARD, -1.8, 2.6, 0.4), 0.8); },
  // 29 plan the planting and the rain
  (cam, out, t) => { const w = osc(t, 1.6); me(cam, out, t, o3(HOUSE, -1.3, 0, 3.3), { expr: "stern", prop: hnd([0.4, 0.35 + 0.1 * w, 0.4, 0.35 - 0.1 * w]), headTilt: 2 * w });
    ic(out, "📐", t, tw("calcula"), 1.8, o3(HOUSE, -1.3, 2.7, 3.3), 0.8); ic(out, "🌱", t, tw("plantio"), 1.8, o3(GARD, -1.4, 3.0, -0.5), 0.9); ic(out, "🌧️", t, tw("chuva"), 2.3, o3(HOUSE, 2.4, 3.6, 1.2), 1.1); },
  // 30 by the end of the year you live in comfort
  (cam, out, t) => me(cam, out, t, CHAIR, { mode: "sit", expr: "smile_closed", prop: hnd([0.3, 0.55, 0.3, 0.55]), headTilt: 3 * osc(t, 0.25) }),
  // 31 and now?
  (cam, out, t) => { me(cam, out, t, CHAIR, { mode: "sit", expr: t < tw("e agora") ? "neutral" : "plead", prop: hnd(DOWN), headTilt: 3 * osc(t, 0.4) });
    ic(out, "❓", t, tw("pergunta"), tw("agora", 0) - tw("pergunta") + 0.5 + 3, o3(CHAIR, 0, 2.55, 0), 1.0); },
  // 32 the brain gets bored
  (cam, out, t) => { me(cam, out, t, CHAIR, { mode: "sit", expr: t < tw("interessante") ? "dazed" : "grin", prop: hnd([0.3, 0.5, 0.35, 0.55]), headTilt: t < tw("interessante") ? 6 : -2 });
    ic(out, "🥱", t, tw("entedia"), 2.0, o3(CHAIR, 0.7, 2.1, 0), 0.8); ic(out, "💡", t, tw("interessante"), 2.6, o3(CHAIR, 0.0, 2.7, 0), 0.9); },
  // 33 the same kiln melts copper: green vein
  (cam, out, t) => { me(cam, out, t, o3(KILN, 1.8, 0, 1.6), { expr: "smile", prop: hnd([0.4, 0.2, 0.4, 0.2]) });
    sparkle(out, t, tw("veia"), [-10.0, 2.4, -6.4], 4, 0.55, 1.5, "#6ff0a0"); ic(out, "🟢", t, tw("cobre"), 1.6, o3(KILN, 0, 3.4, 0), 0.9); },
  // 34 copper wire and a magnet
  (cam, out, t) => { me(cam, out, t, o3(WHEEL, -1.4, 0, 1.0), { expr: "smile_closed", prop: hnd([0.4, 0.4, 0.55, 0.25]) });
    ic(out, "🧲", t, tw("ímã"), 2.2, o3(WHEEL, 0.1, 2.6, 0.7), 0.9); ic(out, "🔌", t, tw("fio"), 1.8, o3(WHEEL, -1.1, 2.6, 0.7), 0.9); },
  // 35 generator turned by the stream
  (cam, out, t) => { me(cam, out, t, o3(WHEEL, -1.6, 0, 1.6), { expr: "relief_open", prop: hnd(AIR) });
    for (let k = 0; k < 7; k++) burst(out, t, tw("nasce") + 0.35 + 0.4 * k, WHEEL[0], 1.5, WHEEL[2] + 0.9, 1.2, "#aee6ff", 0.3); ic(out, "⚡", t, tw("gerador"), 2.4, o3(WHEEL, 0.4, 3.4, 0.9), 1.2); },
  // 36 a sailing boat
  (cam, out, t) => { const s = Math.max(0, osc(t, 1.4)); me(cam, out, t, o3(BOAT0, -1.9, 0, 0.2), { expr: "grit", prop: ["hammer", s] }); ic(out, "⛵", t, tw("vela"), 2.4, o3(BOAT0, 0, 5.2, 0), 1.3); },
  // 37 the radio transmitter
  (cam, out, t) => { const s = Math.max(0, osc(t, 1.4)); me(cam, out, t, o3(RADIO, -1.3, 0, 1.3), { expr: "grit", prop: ["hammer", s] }); ic(out, "📡", t, tw("rádio"), 2.4, o3(RADIO, 1.4, 4.6, 0), 1.2); },
  // 38 Morse code
  (cam, out, t) => { me(cam, out, t, o3(RADIO, -1.2, 0, 1.2), { expr: "smile_closed", prop: hnd([0.4, 0.15 + 0.1 * Math.max(0, osc(t, 2.5)), 0.4, 0.35]) });
    const m = ["• — •", "— • —", "• • •"]; m.forEach((s, k) => say(out, s, t, tw("morse") - 0.2 + 0.9 * k, tw("morse") + 0.6 + 0.9 * k, RADIO[0] - 1.0, 3.6, RADIO[2] + 1.0, 0.8)); },
  // 39 done: you could leave today
  (cam, out, t) => { me(cam, out, t, [1.6, 0, 3.8], { expr: "relief_open", prop: hnd(AIR), headTilt: 2 * osc(t, 0.5) });
    ic(out, "⛵", t, tw("pronto"), 4.5, o3(BOAT0, 0, 3.6, 0), 1.6); ic(out, "📡", t, tw("pronto") + 0.5, 4.0, o3(RADIO, 0, 6.8, 0), 1.6); ic(out, "💡", t, tw("pronto") + 1.0, 3.5, o3(HOUSE, 0, 4.4, 1.2), 1.6); ic(out, "✅", t, tw("hoje"), 2.4, [1.6, 3.8, 3.8], 1.4); },
  // 40 the first lamp lights up
  (cam, out, t) => { me(cam, out, t, o3(LAMP, -1.1, 0, 0.9), { expr: "relief_open", prop: hnd(AIR), look: 0.6 });
    const k = smooth((t - tw("acende")) / 0.6); if (k > 0) glowC(out, [255, 200, 120], LAMP[0], 2.55, LAMP[2] + 0.05, 2.2 * k); ic(out, "💡", t, tw("lâmpada"), 2.0, o3(LAMP, 0.5, 3.6, 0), 0.9); },
  // 41 you turn to tell someone
  (cam, out, t) => { const k = smooth((t - tw("você se vira")) / 0.5); me(cam, out, t, o3(CHAIR, 0.1, 0, 0.3), { expr: k < 1 ? "grin" : "nervous", prop: hnd([0.35, 0.5, 0.7 + 0.2 * k, 0.1]), look: 0.8 * k });
    glowC(out, [255, 200, 120], LAMP[0], 2.55, LAMP[2] + 0.05, 2.2); },
  // 42 and there is no one
  (cam, out, t) => { me(cam, out, t, o3(CHAIR, 0, 0, 0), { mode: "sit", expr: "plead", prop: hnd([0.3, 0.5, 0.3, 0.5]), headTilt: 5 });
    glowC(out, [255, 200, 120], LAMP[0], 2.55, LAMP[2] + 0.05, 2.2); },
  // 43 loneliness appears (high, dark, tiny)
  (cam, out, t) => { me(cam, out, t, CHAIR, { mode: "sit", expr: "plead", prop: hnd([0.3, 0.5, 0.3, 0.5]), headTilt: 5 }); glowC(out, [255, 200, 120], LAMP[0], 2.55, LAMP[2] + 0.05, 2.2); },
  // 44 your brain knows exactly why it hurts
  (cam, out, t) => { me(cam, out, t, CHAIR, { mode: "sit", expr: "dazed", prop: hnd([0.3, 0.5, 0.3, 0.5]) });
    ic(out, "🧪", t, tw("química"), 2.0, o3(CHAIR, -1.0, 2.5, 0), 0.6); ic(out, "💊", t, tw("hormônios"), 2.0, o3(CHAIR, 0, 2.7, 0), 0.6); ic(out, "🧬", t, tw("evolução"), 2.0, o3(CHAIR, 1.0, 2.5, 0), 0.6); },
  // 45 but understanding does not cure
  (cam, out, t) => { me(cam, out, t, CHAIR, { mode: "sit", expr: "plead", prop: hnd([0.45, 0.2, 0.45, 0.2]), headTilt: 6 }); ic(out, "💔", t, tw("cura"), 2.6, o3(CHAIR, 0.9, 2.4, 0.2), 0.8); },
  // 46 you start talking to yourself
  (cam, out, t) => { const p: P3 = [5.2, 0, 4.4]; me(cam, out, t, p, { expr: osc(t, 2.4) > 0 ? "smile" : "neutral", prop: hnd([0.3, 0.45, 0.6, 0.15]), headTilt: 3 * osc(t, 1.2) });
    sayW(out, "Alguém aí?", t, tw("falar"), tw("falar") + 2.6, p[0], 2.6, p[2], 1.7); },
  // 47 you name the trees
  (cam, out, t) => { const p: P3 = [5.2, 0, 4.4]; me(cam, out, t, p, { expr: "smile", prop: hnd([0.3, 0.45, 0.6, 0.15]), look: 0.7, headTilt: 3 * osc(t, 1.2) });
    sayW(out, "Oi, Bob!", t, tw("nome"), tw("nome") + 2.4, p[0] + 0.4, 2.7, p[2], 1.6); },
  // 48 math nobody solved, written in the sand
  (cam, out, t) => { const r = osc(t, 1.6); me(cam, out, t, [4.4, 0, 6.2], { expr: "stern", prop: hnd([0.35, 0.65 + 0.1 * r, 0.35, 0.65 - 0.1 * r]), headTilt: 3 * r, look: -0.4 });
    const n = Math.min(3, 1 + Math.floor((t - tw("matemática") + 1) / 1.2)); const L = ["∫ eˣ dx = ?", "E = mc²   ∑ π", "P ≠ NP ?"].slice(0, Math.max(1, n));
    fxAt(out, `sand${L.join("|")}`, 800, 340, (p) => FLAT_TXT(p, L), 4.4, 0.04, 7.0, 3.6, 1.5, 0, { flat: true, soft: true }); },
  // 49 your only audience is the sea
  (cam, out, t) => me(cam, out, t, [4.4, 0, 8.0], { back: true, prop: hnd(DOWN), headTilt: 2 * osc(t, 0.3) }),
  // 50 a brilliant idea nobody hears becomes noise in the head
  (cam, out, t) => { me(cam, out, t, CHAIR, { mode: "sit", expr: t < tw("barulho") ? "smile" : "scream", prop: hnd(t < tw("barulho") ? [0.3, 0.5, 0.3, 0.5] : [0.15, -0.2, 0.15, -0.2]), headTilt: t < tw("barulho") ? 0 : 5 * osc(t, 7) });
    ic(out, "💡", t, tw("genial"), tw("barulho") - tw("genial"), o3(CHAIR, 0, 2.6, 0), 0.9); if (t >= tw("barulho")) { ic(out, "🔊", t, tw("barulho"), 2.6, o3(CHAIR, 0.9, 2.5, 0), 0.8); sparkle(out, t, tw("barulho"), o3(CHAIR, 0, 1.6, -0.1), 5, 0.3, 1.6, "#ff9a9a"); } },
  // 51 people do not matter because they are useful
  (cam, out, t) => { me(cam, out, t, CHAIR, { mode: "sit", expr: "plead", prop: hnd([0.3, 0.5, 0.3, 0.5]), look: 0.5 });
    ic(out, "👥", t, tw("pessoas"), 2.0, o3(CHAIR, -0.9, 2.4, 0), 0.8); ic(out, "🔧", t, tw("úteis"), 2.0, o3(CHAIR, 0.5, 2.4, 0), 0.8); ic(out, "🚫", t, tw("não importam") + 0.3, 2.0, o3(CHAIR, -0.9, 2.4, 0.05), 0.9); },
  // 52 they matter because they give meaning to the rest
  (cam, out, t) => { me(cam, out, t, CHAIR, { mode: "sit", expr: "smile_closed", prop: hnd([0.3, 0.5, 0.3, 0.5]), look: 0.9 });
    for (let k = 0; k < 4; k++) ic(out, "❤️", t, tw("sentido") + 0.3 * k, 1.8, o3(CHAIR, 1.1 + 0.2 * k, 2.0 + 0.4 * k, 0), 0.7); },
  // 53 the boat has been ready for years
  (cam, out, t) => { me(cam, out, t, o3(BOAT0, -1.8, 0, 0.3), { mode: "sit", expr: "dazed", prop: hnd([0.3, 0.5, 0.3, 0.5]) }, -0.2);
    ic(out, "⏳", t, tw("há anos"), 2.4, o3(BOAT0, 0, 3.2, 0), 1.0); for (let k = 0; k < 4; k++) puff(out, t, tw("há anos") + 0.7 * k, BOAT0[0] + 0.3, 0.8, BOAT0[2], 0.6, 1.0); },
  // 54 the radio too
  (cam, out, t) => { me(cam, out, t, o3(RADIO, -2.0, 0, 2.0), { expr: "neutral", prop: hnd(DOWN) }); ic(out, "📻", t, tw("o rádio também"), 2.2, o3(RADIO, 0, 7.0, 0), 1.2); },
  // 55 knowing you can leave
  (cam, out, t) => { me(cam, out, t, CHAIR, { mode: "sit", expr: "neutral", prop: hnd([0.3, 0.5, 0.3, 0.5]), headTilt: 3 * osc(t, 0.3) }); ic(out, "⛵", t, tw("embora", 1), 2.4, o3(CHAIR, 0.9, 2.4, 0), 0.8); },
  // 56 the problem was the will
  (cam, out, t) => { me(cam, out, t, CHAIR, { mode: "sit", expr: t < tw("vontade") ? "plead" : "smile_closed", prop: hnd([0.3, 0.5, 0.3, 0.5]) }); ic(out, "🔥", t, tw("vontade"), 3.0, o3(CHAIR, 0.0, 2.55, 0), 1.0); },
  // 57 one morning like any other
  (cam, out, t) => me(cam, out, t, [4.5, 0, 2.4], { back: true, prop: hnd(DOWN), headTilt: 2 * osc(t, 0.3) }),
  // 58 you turn the radio on
  (cam, out, t) => { me(cam, out, t, o3(RADIO, -1.3, 0, 1.0), { expr: "smile_closed", prop: hnd([0.4, 0.1 + 0.15 * Math.max(0, osc(t, 2)), 0.4, 0.4]) });
    ic(out, "📻", t, tw("liga"), 2.0, o3(RADIO, -1.1, 3.0, 1.0), 0.9); say(out, "• — • —", t, tw("liga") + 0.4, tw("liga") + 2.2, RADIO[0] + 0.6, 4.4, RADIO[2] + 0.8, 0.9); },
  // 59 you push the boat into the water
  (cam, out, t) => { const b = boatAt(t); me(cam, out, t, [b[0], 0, b[2] - 2.9], { back: true, mode: "stroll", phase: t * 1.2, prop: hnd([0.45, 0.2, 0.45, 0.2]) });
    for (let k = 0; k < 6; k++) puff(out, t, T_PUSH_ + 0.5 * k, b[0] - 0.3, 0.2, BOAT0[2] + 1.6 + 0.5 * k, 0.8, 0.7); },
  // 61 behind you the island shrinks
  (cam, out, t) => { const b = boatAt(t); me(cam, out, t, [b[0] + 0.45, 0, b[2] - 0.5], { back: true, prop: hnd(DOWN) }, 0.5 + 0.05 * osc(t, 0.5)); },
  // 62 down to a dot
  (cam, out, t) => { const b = boatAt(t); me(cam, out, t, [b[0] + 0.45, 0, b[2] - 0.5], { back: true, prop: hnd(DOWN), scale: 1 }, 0.5); },
  // 63 intelligence kept you alive
  (cam, out, t) => { const b = boatAt(t); me(cam, out, t, [b[0] + 0.45, 0, b[2] - 0.5], { expr: "smile_closed", prop: hnd(DOWN), headTilt: 2 * osc(t, 0.3) }, 0.5 + 0.05 * osc(t, 0.5)); },
  // 64 but people made life worth living
  (cam, out, t) => { const b = boatAt(t); me(cam, out, t, [b[0] + 0.45, 0, b[2] - 0.5], { expr: "smile", prop: hnd(DOWN), headTilt: 3 }, 0.5 + 0.05 * osc(t, 0.5)); },
  // 65 and you: what would you build first?
  (cam, out, t) => { const b = boatAt(t), y = 0.5 + 0.05 * osc(t, 0.5), p: P3 = [b[0] + 0.45, 0, b[2] - 0.5], w = t > tw("comentários") - 0.4 ? 0.5 + 0.5 * osc(t, 1.6) : 0;
    me(cam, out, t, p, { expr: "grin", prop: hnd(DOWN), wave: w }, y);
    ic(out, "🏠", t, tw("construiria"), 2.6, o3(p, -1.5, y + 2.4, 0), 0.8); ic(out, "⛵", t, tw("construiria") + 0.5, 2.4, o3(p, -0.5, y + 2.9, 0), 0.8); ic(out, "📡", t, tw("construiria") + 1.0, 2.2, o3(p, 0.5, y + 2.9, 0), 0.8); ic(out, "🔥", t, tw("construiria") + 1.5, 2.0, o3(p, 1.5, y + 2.4, 0), 0.8); },
];
const T_PUSH_ = tw("empurra");
export type { Stage as StageT };
export const stage = (id: number, t: number, cam: CamInfo, night = false): Stage => {
  const out: Stage = { places: [], fx: [] };
  LNAME = night ? "night" : "day";
  findSun(cam, SUN);
  ACTS[id - 1](cam, out, t);
  return out;
};
void easeOut; void handW; void putC; void putSideY; void sayW; void cal; void old; void L2; void glowAt; void kickPose; void life; void fxHeart; void fxGerms; void fxTear; void fxBubbles; void LIGHTS; void viewOf; void SWAPS; void putSide; void FPS; void ALL; void TP; void WHEEL;
export { FPS, INK, ALL };
