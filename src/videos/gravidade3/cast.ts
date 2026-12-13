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
import { FPS, ALL, smooth, clamp01, V3, easeOut, lerp, W as WD } from "./story";
//

import { HEROF, HEROC, VILAO, CRIMS, CIVIS } from "./elenco";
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
  for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(200, 200, 100 + k * 36 + 10 * u, 0, 7); g.strokeStyle = `rgba(255,232,178,${0.78 - 0.22 * k})`; g.lineWidth = 8 - 2 * k; g.stroke(); }
  p.ell(200, 200, 78, 78, "#c9772f", 12); p.ell(200, 200, 56, 56, "#f0b24f", 8); p.ell(200, 200, 28, 28, "#b25a22", 8);
  p.ell(176, 174, 14, 8, "#fff3c4", 0, 0, 360, -35);
};
/** side-on bullet flying right with a shock cone + streaks, 600 x 200 */
const fxBulletS = (p: Pen) => {
  const g = p.g;
  g.lineCap = "round";
  for (const [y, x0, w] of [[62, 20, 5], [100, 0, 7], [138, 40, 5]] as const) { g.strokeStyle = "rgba(255,236,196,.85)"; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y); g.lineTo(150, y); g.stroke(); }
  p.poly([[230, 56], [330, 56], [440, 80], [490, 100], [440, 120], [330, 144], [230, 144]], "#c9772f", 10);
  p.poly([[150, 62], [240, 62], [240, 138], [150, 138]], "#f0b24f", 10);
  p.stroke([[246, 62], [246, 138]], 8); p.stroke([[170, 76], [230, 76]], 8, "#fff3c4");
  g.strokeStyle = "rgba(255,236,196,.8)"; g.lineWidth = 6;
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


/** golden wake of the frozen bullet, 900 x 180 (soft): +x end is at the bullet (fat, bright), -x end fades into the air */
const fxTrail = (p: Pen) => {
  const g = p.g, W = 900, H = 180, cy = 90;
  for (let x = 0; x < W; x += 6) {
    const u = x / W, a = u ** 1.5, hw = 8 + 62 * u ** 0.85;
    const gr = g.createLinearGradient(0, cy - hw, 0, cy + hw);
    gr.addColorStop(0, "rgba(255,150,40,0)"); gr.addColorStop(0.3, `rgba(255,176,64,${(0.34 * a).toFixed(3)})`); gr.addColorStop(0.5, `rgba(255,214,120,${(0.9 * a).toFixed(3)})`);
    gr.addColorStop(0.7, `rgba(255,176,64,${(0.34 * a).toFixed(3)})`); gr.addColorStop(1, "rgba(255,150,40,0)");
    g.fillStyle = gr; g.fillRect(x, cy - hw, 7, hw * 2);
  }
  g.lineCap = "round";
  for (let k = 0; k < 4; k++) { // slipstream wisps
    const y0 = cy + (k - 1.5) * 26, ph = hh(k, 3) * 6;
    g.strokeStyle = `rgba(255,236,190,${0.35 - 0.05 * k})`; g.lineWidth = 3; g.beginPath();
    for (let x = 60; x <= W - 70; x += 12) { const y = y0 + 8 * Math.sin(x * 0.02 + ph) * (x / W); x === 60 ? g.moveTo(x, y) : g.lineTo(x, y); }
    g.stroke();
  }
  for (let k = 0; k < 16; k++) { const u = hh(k, 5) ** 0.7, x = W * u, y = cy + (hh(k, 6) - 0.5) * (30 + 110 * u), r = 2 + 3.5 * hh(k, 7); g.fillStyle = `rgba(255,236,176,${0.55 * u + 0.2})`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
};
/** tiny golden glint / dust mote, 64 x 64 (soft) */
const fxMote = (p: Pen) => {
  const g = p.g, gr = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  gr.addColorStop(0, "rgba(255,246,208,1)"); gr.addColorStop(0.25, "rgba(255,206,110,.7)"); gr.addColorStop(1, "rgba(255,170,60,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  g.strokeStyle = "rgba(255,240,200,.8)"; g.lineWidth = 2; g.beginPath(); g.moveTo(32, 4); g.lineTo(32, 60); g.moveTo(4, 32); g.lineTo(60, 32); g.stroke();
};
/** forked lightning, 700 x 1800 (soft, HDR): midpoint-displaced main channel, branches and sub-branches, 3 glow layers; lvl 0..1 = strength */
const fxBoltN = (p: Pen, seed: number, lvl: number) => {
  const g = p.g, H = 1800, cx = 350;
  let n = 0;
  const rr = () => hh(seed, n++);
  const split = (a: [number, number], b: [number, number], d: number, depth: number, out: [number, number][]) => {
    if (depth === 0) { out.push(b); return; }
    const m: [number, number] = [(a[0] + b[0]) / 2 + (rr() - 0.5) * d, (a[1] + b[1]) / 2 + (rr() - 0.5) * d * 0.3];
    split(a, m, d * 0.56, depth - 1, out); split(m, b, d * 0.56, depth - 1, out);
  };
  const main: [number, number][] = [[cx + (rr() - 0.5) * 60, 0]];
  split(main[0], [cx, H], 230, 6, main);
  const paths: { pts: [number, number][]; w: number }[] = [{ pts: main, w: 1 }];
  for (let i = 6; i < main.length - 10; i += 3 + Math.floor(rr() * 5)) {
    if (rr() > 0.62) continue;
    const [x0, y0] = main[i], dir = rr() < 0.5 ? -1 : 1, ang = dir * (0.3 + 0.7 * rr()), len = 160 + 420 * rr();
    const end: [number, number] = [x0 + Math.sin(ang) * len, y0 + Math.cos(ang) * len], bp: [number, number][] = [[x0, y0]];
    split(bp[0], end, 90, 4, bp); paths.push({ pts: bp, w: 0.5 });
    if (rr() < 0.55) { const j = Math.floor(bp.length * (0.35 + 0.3 * rr())), [sx, sy] = bp[j], a2 = -dir * (0.4 + 0.5 * rr()), sl = 90 + 160 * rr(), sp: [number, number][] = [[sx, sy]];
      split(sp[0], [sx + Math.sin(a2) * sl, sy + Math.cos(a2) * sl], 50, 3, sp); paths.push({ pts: sp, w: 0.3 }); }
  }
  g.lineCap = "round"; g.lineJoin = "round";
  const L = 0.4 + 0.6 * lvl;
  for (const [wd, col, al] of [[80, "100,140,255", 0.16], [34, "150,185,255", 0.4], [15, "215,230,255", 0.9], [6, "255,255,255", 1]] as const) {
    for (const { pts, w } of paths) {
      g.strokeStyle = `rgba(${col},${(al * L).toFixed(3)})`; g.lineWidth = Math.max(1.2, wd * w * (0.55 + 0.45 * L)); g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
    }
  }
  const gr = g.createRadialGradient(cx, H - 20, 0, cx, H - 20, 220); // impact bloom at the rod
  gr.addColorStop(0, `rgba(230,240,255,${(0.9 * L).toFixed(2)})`); gr.addColorStop(1, "rgba(120,160,255,0)"); g.fillStyle = gr; g.fillRect(0, H - 240, 700, 240);
};
/** expanding shock ring facing the camera, 500 x 500 (soft), u 0..1 */
const fxHaloRing = (p: Pen, u: number) => {
  const g = p.g;
  g.beginPath(); g.arc(250, 250, 30 + 210 * u, 0, 7); g.strokeStyle = `rgba(190,215,255,${(0.85 * (1 - u)).toFixed(3)})`; g.lineWidth = 16 * (1 - u) + 2; g.stroke();
  g.beginPath(); g.arc(250, 250, 18 + 150 * u, 0, 7); g.strokeStyle = `rgba(255,255,255,${(0.6 * (1 - u)).toFixed(3)})`; g.lineWidth = 6 * (1 - u) + 1; g.stroke();
};

/** the speedster: red suit, gold bolt. HAIR IS FIXED: smooth rounded cap #3a2618, hairUp ALWAYS 0 (never spiky, even at full speed) */
const HERO_W: Who = { i: 1, okey: "hf2", o: { ...HEROF, hairUp: 0, hairA: 0, hairPh: 0 } };
const hero = (_hair = 0): Who => HERO_W;
const CIV = CIVIS.map((o, i) => wh(10 + i, o, "cv" + i));
const KID: Who = wh(20, { jacket: "#ffd23a", pants: "#3b5b9a", boots: "#e2453c", hat: "hair", hair: "#6a3a1a", skin: "#ffd7b5", build: "kid", style: "ponytail" }, "kid");
void HEROC; void VILAO; void CRIMS;

const proj = (cam: CamInfo, ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
  const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dy, dz) || 1, sx = dx * cam.right.x + dz * cam.right.z, f = Math.hypot(sx, dy) / L;
  return { ang: Math.atan2(dy, sx), f, sx, L };
};
const dirOf = (fn: (t: number) => V3, t: number): [number, number] => { const a = fn(t - 0.02), b = fn(t + 0.02), dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };
const BLUE: RGB = [110, 175, 255], ICE: RGB = [170, 215, 255], VIO: RGB = [170, 120, 255];

// ---------------- electric effects (blue, soft cores: never a pure white blow-out) ----------------
/** jagged bolt left -> right on 900 x 200, 3 glow layers + a pale-blue core, a few side forks */
const fxBoltB = (p: Pen, seed: number, col: RGB, wide = 1) => {
  const g = p.g, [r, gg, b] = col; let n = 0; const rr = () => hh(seed, n++);
  const split = (a: [number, number], c: [number, number], d: number, depth: number, out: [number, number][]) => {
    if (!depth) { out.push(c); return; }
    const m: [number, number] = [(a[0] + c[0]) / 2 + (rr() - 0.5) * d * 0.3, (a[1] + c[1]) / 2 + (rr() - 0.5) * d];
    split(a, m, d * 0.55, depth - 1, out); split(m, c, d * 0.55, depth - 1, out);
  };
  const main: [number, number][] = [[10, 100]]; split(main[0], [890, 100], 120, 5, main);
  const paths = [{ pts: main, w: 1 }];
  for (let i = 4; i < main.length - 4; i += 6) { const [x0, y0] = main[i], dir = rr() < 0.5 ? -1 : 1, bp: [number, number][] = [[x0, y0]]; split(bp[0], [x0 + 80 + 90 * rr(), y0 + dir * (30 + 40 * rr())], 40, 3, bp); paths.push({ pts: bp, w: 0.45 }); }
  g.lineCap = "round"; g.lineJoin = "round";
  for (const [w, c] of [[44, `rgba(${r},${gg},${b},.18)`], [20, `rgba(${r},${gg},${b},.55)`], [9, `rgba(${Math.min(255, r + 60)},${Math.min(255, gg + 40)},255,.95)`], [3.5, "rgba(232,242,255,1)"]] as const)
    for (const { pts, w: k } of paths) { g.strokeStyle = c; g.lineWidth = Math.max(1.2, w * k * wide); g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }
};
/** screen-aligned bolt between two world points */
const bolt = (cam: CamInfo, out: Stage, a: V3, b: V3, seed: number, col: RGB = BLUE, wide = 1, hdr = 1.6) => {
  const pr = proj(cam, a[0], a[1], a[2], b[0], b[1], b[2]), L = Math.hypot(pr.sx, b[1] - a[1]) || 0.1, flip = pr.sx < 0 ? -1 : 1;
  fxAt(out, `boltB${seed % 12}|${col}|${wide}`, 900, 200, (p) => fxBoltB(p, seed % 12, col, wide), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, L * flip, L * 0.22 * wide + 0.05, flip < 0 ? pr.ang - Math.PI : pr.ang, { soft: true, hdr });
};
/** small crawling arcs round a body, 500 x 700 */
const fxArcsB = (p: Pen, seed: number, col: RGB) => {
  const g = p.g, [r, gg, b] = col; g.lineCap = "round"; g.lineJoin = "round";
  for (let k = 0; k < 8; k++) {
    let x = 80 + 340 * hh(seed, k), y = 40 + 600 * hh(seed, k + 20); const pts: [number, number][] = [[x, y]];
    for (let s = 0; s < 5; s++) { x += (hh(seed, k * 9 + s) - 0.5) * 130; y += (hh(seed, k * 9 + s + 50) - 0.5) * 130; pts.push([x, y]); }
    for (const [w, c] of [[18, `rgba(${r},${gg},${b},.3)`], [8, `rgba(${r},${gg},${b},.95)`], [3, "rgba(230,242,255,1)"]] as const) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); pts.forEach(([a, bb], i) => (i ? g.lineTo(a, bb) : g.moveTo(a, bb))); g.stroke(); }
  }
};
const arcs = (out: Stage, t: number, x: number, y: number, z: number, s = 1.8, rate = 15, hdr = 1.5, col: RGB = BLUE) => {
  const k = Math.floor(t * rate) % 10;
  fxAt(out, `arcB${k}|${col}`, 500, 700, (p) => fxArcsB(p, k + 1, col), x, y, z, s * 0.71, s, 0, { soft: true, hdr });
};
/** soft electric halo behind the runner so the red suit separates from the storm */
const aura = (cam: CamInfo, out: Stage, p: V3, h = 1.0, s = 2.8, col: RGB = BLUE, hdr = 0.7) => {
  const dx = p[0] - cam.pos.x, dz = p[2] - cam.pos.z, l = Math.hypot(dx, dz) || 1;
  fxAt(out, `aura${col}`, 128, 128, (pp) => fxGlowC(pp, ...col), p[0] + (dx / l) * 0.4, h, p[2] + (dz / l) * 0.4, s * 0.62, s, 0, { soft: true, hdr });
};
/** forked sky lightning, 700 x 1800 (blue), lvl 0..1 */
const fxSky = (p: Pen, seed: number, lvl: number) => {
  const g = p.g, H = 1800, cx = 350; let n = 0; const rr = () => hh(seed, n++);
  const split = (a: [number, number], b: [number, number], d: number, depth: number, out: [number, number][]) => {
    if (!depth) { out.push(b); return; }
    const m: [number, number] = [(a[0] + b[0]) / 2 + (rr() - 0.5) * d, (a[1] + b[1]) / 2 + (rr() - 0.5) * d * 0.3];
    split(a, m, d * 0.56, depth - 1, out); split(m, b, d * 0.56, depth - 1, out);
  };
  const main: [number, number][] = [[cx + (rr() - 0.5) * 80, 0]]; split(main[0], [cx + (rr() - 0.5) * 120, H], 260, 6, main);
  const paths = [{ pts: main, w: 1 }];
  for (let i = 6; i < main.length - 10; i += 3 + Math.floor(rr() * 5)) {
    if (rr() > 0.6) continue;
    const [x0, y0] = main[i], dir = rr() < 0.5 ? -1 : 1, ang = dir * (0.3 + 0.7 * rr()), len = 160 + 420 * rr(), bp: [number, number][] = [[x0, y0]];
    split(bp[0], [x0 + Math.sin(ang) * len, y0 + Math.cos(ang) * len], 90, 4, bp); paths.push({ pts: bp, w: 0.5 });
  }
  g.lineCap = "round"; g.lineJoin = "round"; const L = 0.45 + 0.55 * lvl;
  for (const [wd, col, al] of [[90, "90,130,255", 0.14], [36, "130,175,255", 0.42], [15, "190,220,255", 0.9], [6, "236,244,255", 1]] as const)
    for (const { pts, w } of paths) { g.strokeStyle = `rgba(${col},${(al * L).toFixed(3)})`; g.lineWidth = Math.max(1.2, wd * w * (0.55 + 0.45 * L)); g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }
};
/** a sky strike at (x, z) from the clouds to ground height y0, visible for 9 frames after frame f0 */
const SKYP = [0.3, 1, 0.55, 0.15, 0.8, 0.45, 0.25, 0.1, 0.04];
const skyBolt = (out: Stage, f: number, f0: number, x: number, z: number, y0: number, h: number, seed: number, w = 0.39) => {
  const k = Math.round(f) - (f0 - 1); if (k < 0 || k >= SKYP.length) return;
  const lv = Math.round(SKYP[k] * 4) / 4, v = k < 3 ? 0 : k < 6 ? 1 : 2;
  fxAt(out, `sky${seed}|${v}|${lv}`, 700, 1800, (p) => fxSky(p, seed + v * 5, lv), x, y0 + h / 2, z, h * w, h, 0, { soft: true, hdr: 1.0 + 0.6 * SKYP[k] });
  if (y0 < 2) fxAt(out, "glowC170,210,255", 128, 128, (p) => fxGlowC(p, 170, 210, 255), x, 1.5, z, 10 * SKYP[k] + 2, 10 * SKYP[k] + 2, 0, { soft: true, hdr: 1.2 });
};
/** flat ground ring (blue), u 0..1 */
const ringG = (out: Stage, t: number, t0: number, x: number, z: number, s: number, col: RGB = ICE, dur = 0.7, hdr = 1.5) => {
  if (t < t0 || t > t0 + dur) return;
  const u = q((t - t0) / dur, 20);
  fxAt(out, `rgB${u}|${col}`, 600, 600, (p) => fxRingB(p, u, col), x, 0.05, z, s, s, 0, { soft: true, flat: true, hdr });
};
const fxRingB = (p: Pen, u: number, col: RGB) => {
  const g = p.g;
  for (let k = 0; k < 3; k++) { const v = u - k * 0.12; if (v <= 0 || v >= 1) continue; g.beginPath(); g.arc(300, 300, 30 + 260 * v, 0, TAU); g.strokeStyle = `rgba(${k ? col.join(",") : "225,238,255"},${(0.9 * (1 - v)).toFixed(3)})`; g.lineWidth = 18 * (1 - v) + 3; g.stroke(); }
};
/** glowing blue cracks on the asphalt under a step, 300 x 300 (flat), u 0..1 fade */
const fxCrackB = (p: Pen, seed: number, u: number) => {
  const g = p.g; g.lineCap = "round"; g.lineJoin = "round";
  for (let k = 0; k < 7; k++) {
    let x = 150, y = 150; const a = (k / 7) * TAU + hh(seed, k), pts: [number, number][] = [[x, y]];
    for (let s = 0; s < 5; s++) { x += Math.cos(a + (hh(seed, k * 7 + s) - 0.5)) * 24; y += Math.sin(a + (hh(seed, k * 7 + s + 3) - 0.5)) * 24; pts.push([x, y]); }
    for (const [w, c] of [[14, `rgba(90,150,255,${(0.35 * (1 - u)).toFixed(3)})`], [5, `rgba(160,210,255,${(0.95 * (1 - u)).toFixed(3)})`], [2, `rgba(20,16,30,${(0.9 * (1 - 0.6 * u)).toFixed(3)})`]] as const) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); pts.forEach(([a2, b2], i) => (i ? g.lineTo(a2, b2) : g.moveTo(a2, b2))); g.stroke(); }
  }
};
/** footfalls of a runner (side view cycle) every 1/rate s: glowing crack + ring + sparks at each */
const steps = (out: Stage, t: number, fn: (t: number) => V3, t0: number, t1: number, per: number, ring = true) => {
  for (let ts = t0; ts < Math.min(t, t1); ts += per) {
    const age = t - ts; if (age > 0.9) continue;
    const p = fn(ts), u = q(age / 0.9, 12), sd = Math.round(ts * 10) % 6;
    fxAt(out, `crk${sd}|${u}`, 300, 300, (pp) => fxCrackB(pp, sd, u), p[0], 0.03, p[2] + 0.1, 1.5, 1.5, sd, { soft: true, flat: true, hdr: 1.3 });
    if (ring) ringG(out, t, ts, p[0], p[2] + 0.1, 2.4, BLUE, 0.45);
  }
};
/** speed streak lines on a card, trailing to the left */
const fxStreakB = (p: Pen) => {
  const g = p.g; g.lineCap = "round";
  for (let i = 0; i < 11; i++) { const y = 16 + 19 * i, x0 = 380 * hh(i, 3), x1 = 700 - 80 * hh(i, 4); g.strokeStyle = i % 2 ? "rgba(225,238,255,.7)" : "rgba(110,175,255,.75)"; g.lineWidth = 3 + 4 * hh(i, 5); g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); }
};
/** the sound barrier: a bow-shock cone seen head-on, cracking when it breaks (u 0..1 break), 600 x 600 */
const fxCone = (p: Pen, k: number, u: number) => {
  const g = p.g;
  for (let i = 0; i < 4; i++) { const rad = (70 + 60 * i) * (1 + 0.5 * u), a = (0.3 - 0.05 * i) * k * (1 - u); g.beginPath(); g.ellipse(300, 300, rad, rad * 0.92, 0, 0, TAU); g.strokeStyle = `rgba(205,228,255,${a.toFixed(3)})`; g.lineWidth = 16 - 3 * i; g.stroke(); }
  const gr = g.createRadialGradient(300, 300, 20, 300, 300, 260); gr.addColorStop(0, `rgba(200,225,255,${(0.12 * k * (1 - u)).toFixed(3)})`); gr.addColorStop(1, "rgba(200,225,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, 600, 600);
  if (u > 0) { g.lineCap = "round"; for (let j = 0; j < 12; j++) { const a = (j / 12) * TAU + hh(j, 2) * 0.4, r0 = 40 + 200 * u, r1 = r0 + 70 + 50 * hh(j, 3); g.strokeStyle = `rgba(150,205,255,${(0.95 * (1 - u)).toFixed(3)})`; g.lineWidth = 6; g.beginPath(); g.moveTo(300 + r0 * Math.cos(a), 300 + r0 * Math.sin(a)); g.lineTo(300 + (r0 + r1) / 2 * Math.cos(a + 0.08), 300 + (r0 + r1) / 2 * Math.sin(a + 0.08)); g.lineTo(300 + r1 * Math.cos(a), 300 + r1 * Math.sin(a)); g.stroke(); } }
};
/** the time fissure: a tall jagged rift, violet-black inside with a slow vortex and drifting sparks, blue-white rim (500 x 1000) */
const fxFissure = (p: Pen, ph: number, open: number) => {
  const g = p.g, cx = 250, H = 1000, N = 26, wmax = 150 * open;
  const L: [number, number][] = [], Rr: [number, number][] = [];
  for (let i = 0; i <= N; i++) { const v = i / N, y = 40 + 920 * v, env = Math.sin(Math.PI * v) ** 0.8, j = (hh(i, 7) - 0.5) * 70 * env, w = wmax * env * (0.75 + 0.5 * hh(i, 9)); L.push([cx + j - w, y]); Rr.push([cx + j + w * 0.8, y]); }
  const shape = () => { g.beginPath(); L.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); for (let i = Rr.length - 1; i >= 0; i--) g.lineTo(Rr[i][0], Rr[i][1]); g.closePath(); };
  // outer glow
  g.save(); g.shadowColor = "rgba(120,170,255,.9)"; g.shadowBlur = 60; shape(); g.fillStyle = "rgba(120,160,255,.35)"; g.fill(); g.restore();
  // inside: deep violet with a vortex
  g.save(); shape(); g.clip();
  const gr = g.createLinearGradient(0, 0, 500, 0); gr.addColorStop(0, "#1a1034"); gr.addColorStop(0.5, "#3a1c6a"); gr.addColorStop(1, "#160e2e"); g.fillStyle = gr; g.fillRect(0, 0, 500, H);
  for (let k = 0; k < 10; k++) { const r0 = 30 + k * 34; g.strokeStyle = `rgba(${k % 2 ? "150,110,255" : "90,170,255"},${(0.5 - 0.035 * k).toFixed(3)})`; g.lineWidth = 7; g.beginPath(); g.ellipse(cx, H * 0.5, r0 * 0.45, r0 * 1.6, 0, ph + k * 0.7, ph + k * 0.7 + 2.4); g.stroke(); }
  for (let k = 0; k < 40; k++) { const a = hh(k, 1) * TAU + ph * (0.6 + hh(k, 2)), d = (1 - ((hh(k, 3) + ph * 0.15) % 1)) * 420; g.fillStyle = `rgba(210,225,255,${(0.75 * (d / 420)).toFixed(3)})`; g.beginPath(); g.arc(cx + Math.cos(a) * d * 0.35, H * 0.5 + Math.sin(a) * d, 3 + 4 * hh(k, 4), 0, TAU); g.fill(); }
  g.restore();
  // rim: crisp pale-blue edges with ink outside
  g.lineJoin = "round"; shape(); g.strokeStyle = "rgba(24,16,40,.9)"; g.lineWidth = 16; g.stroke(); shape(); g.strokeStyle = "rgba(120,180,255,1)"; g.lineWidth = 9; g.stroke(); shape(); g.strokeStyle = "rgba(220,236,255,1)"; g.lineWidth = 3; g.stroke();
};
/** a red balloon on a string, 200 x 500 */
const fxBalloon = (p: Pen, sw: number) => {
  p.line([[100, 220], [100 + 12 * sw, 330], [96, 490]], "#241726", 3, false);
  p.ell(100, 120, 70, 90, "#e2453c", 7); p.ell(78, 88, 16, 26, "rgba(255,255,255,.45)", 0, 0, 360, -20); p.poly([[92, 206], [108, 206], [100, 224]], "#c2302a", 4);
};
/** holographic clock face (blue lines), second hand at angle sc, ghost hand at sc0, 500 x 500 */
const fxHolo = (p: Pen, sc: number, sc0: number, a: number) => {
  const g = p.g, c = 250;
  g.strokeStyle = `rgba(150,205,255,${(0.9 * a).toFixed(3)})`; g.lineWidth = 10; g.beginPath(); g.arc(c, c, 220, 0, TAU); g.stroke();
  g.lineWidth = 3; g.beginPath(); g.arc(c, c, 196, 0, TAU); g.stroke();
  for (let i = 0; i < 60; i++) { const an = (i / 60) * TAU, r0 = i % 5 ? 186 : 168; g.lineWidth = i % 5 ? 3 : 8; g.beginPath(); g.moveTo(c + r0 * Math.sin(an), c - r0 * Math.cos(an)); g.lineTo(c + 198 * Math.sin(an), c - 198 * Math.cos(an)); g.stroke(); }
  const gr = g.createRadialGradient(c, c, 0, c, c, 220); gr.addColorStop(0, `rgba(80,140,255,${(0.22 * a).toFixed(3)})`); gr.addColorStop(1, "rgba(80,140,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, 500, 500);
  g.lineCap = "round";
  if (Math.abs(sc - sc0) > 0.01) { g.strokeStyle = `rgba(150,205,255,${(0.35 * a).toFixed(3)})`; g.lineWidth = 8; g.beginPath(); g.moveTo(c, c); g.lineTo(c + 175 * Math.sin(sc0), c - 175 * Math.cos(sc0)); g.stroke(); }
  g.strokeStyle = `rgba(255,214,90,${a.toFixed(3)})`; g.lineWidth = 9; g.beginPath(); g.moveTo(c, c); g.lineTo(c + 180 * Math.sin(sc), c - 180 * Math.cos(sc)); g.stroke();
  g.fillStyle = `rgba(255,214,90,${a.toFixed(3)})`; g.beginPath(); g.arc(c, c, 14, 0, TAU); g.fill();
};
/** cracked glass over the street clock, 500 x 500 */
const fxGlassCrack = (p: Pen, u: number) => {
  const g = p.g; g.lineCap = "round"; const n = Math.round(3 + 9 * u);
  for (let k = 0; k < n; k++) { let x = 250 + 40 * (hh(k, 1) - 0.5), y = 250 + 40 * (hh(k, 2) - 0.5); const a = hh(k, 3) * TAU, pts: [number, number][] = [[x, y]];
    for (let s = 0; s < 5; s++) { x += Math.cos(a + (hh(k * 5 + s, 4) - 0.5)) * 44; y += Math.sin(a + (hh(k * 5 + s, 5) - 0.5)) * 44; pts.push([x, y]); }
    for (const [w, c] of [[9, "rgba(110,175,255,.5)"], [3, "rgba(235,244,255,.95)"]] as const) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); pts.forEach(([a2, b2], i) => (i ? g.lineTo(a2, b2) : g.moveTo(a2, b2))); g.stroke(); } }
};
/** a scrap of paper / leaf sucked toward the rift, 120 x 120 */
const fxScrap = (p: Pen, k: number) => { const cols = ["#f4efe0", "#e8d8a8", "#7fb05a", "#d8c06a"]; p.poly([[20, 30], [100, 18], [92, 96], [26, 104]], cols[k % 4], 5); p.line([[34, 50], [86, 44]], "rgba(36,23,38,.4)", 3, false); };

// ---------------- the hero ----------------
/** runner: the full RUN cycle at any angle (canonical, reuse it in every video). Front / back: bodyFront mode "run"
 *  (knee drive toward the lens, push-off leg behind, bent pumping arms, torso sway, bounce); 3/4 and profile:
 *  bodySide mode "run" (bent knees, high heel recovery, flight bounce, 13 deg lean, 90 deg pumping arms) plus a
 *  roll lean on the card. Cadence is capped at 3.4 cycles/s so each step stays readable at 30 fps. */
const runner = (cam: CamInfo, out: Stage, p: V3, dir: [number, number], t: number, rate: number, expr: Expr, lean: number, noBlob = false) => {
  const tx = cam.pos.x - p[0], tz = cam.pos.z - p[2], tl = Math.hypot(tx, tz) || 1, c = (tx * dir[0] + tz * dir[1]) / tl, ph = t * Math.min(rate, 3.4);
  if (c > 0.8) put(cam, out, hero(), p[0], p[2], t, { mode: "run", phase: ph, expr, noBlob, blink: 0, tilt: -3 });
  else if (c < -0.8) put(cam, out, hero(), p[0], p[2], t, { mode: "run", phase: ph, expr, back: true, noBlob, blink: 0 });
  else {
    putSide(cam, out, hero(), p[0], p[2], t, dir, { mode: "run", phase: ph, stride: 1.6, expr, noBlob, blink: 0 });
    const pl = out.places[out.places.length - 1], right = dir[0] * cam.right.x + dir[1] * cam.right.z > 0;
    pl.roll = (right ? -1 : 1) * lean * 0.6 * Math.min(1, Math.sqrt(1 - c * c) * 1.3); // the drawing already leans 13 deg
  }
};
const lightningBody = (cam: CamInfo, out: Stage, t: number, h: V3, k: number, seed0 = 0) => {
  const n = Math.floor(t * 12) + seed0;
  for (let i = 0; i < 3; i++) {
    const a = hh(n, i) * TAU, r = 0.7 + 0.9 * hh(n, i + 5), y0 = 0.2 + 0.6 * hh(n, i + 9);
    bolt(cam, out, [h[0], y0, h[2]], [h[0] + Math.cos(a) * r * 1.3, Math.max(0.05, y0 + (hh(n, i + 3) - 0.6) * 0.7), h[2] + Math.sin(a) * r], n * 3 + i, i % 2 ? ICE : BLUE, 0.6 + 0.5 * k, 1.3 + 0.5 * k);
  }
};

// ================= gravidade3: floating people, the hero's reactions and the effects of each set =================
type SetP = ST.Place;
/** the hero: smooth rounded hair #3a2618, hairUp ALWAYS 0 (also upside down / spinning) */
const hero2 = (): Who => HERO_W;
const rr = (n: number, k: number) => hh(n, k);

// ---- floating reactions (REACOES.md 169-175, 41-45, 54, 62, 70, 170-172): each returns a full pose
type Kind = "flail" | "swim" | "spin" | "tumble" | "reach" | "panic" | "shock" | "cover" | "drift" | "pedal";
const fpose = (kind: Kind, t: number, ph = 0): Pose => {
  const w = TAU * 2.1, s = (k: number, a = 0) => Math.sin(w * t * k + ph + a), c = (t * 1.15 + ph / TAU) % 1;
  switch (kind) {
    case "flail": return { hands: [1.4 + 0.8 * s(1), -0.9 + 1.5 * s(1, 1.7), 1.4 + 0.8 * s(1, 2.1), -0.7 + 1.5 * s(1, 0.4)], legs: [-0.45 - 0.4 * s(1.3, 0.5), 1.1 + 0.25 * s(1.3, 2), 0.45 + 0.4 * s(1.3, 3.1), 1.1 + 0.25 * s(1.3, 4)], roll: 0.3 * s(0.4), tilt: 4 * s(0.7), headTilt: 6 * s(0.9) };
    case "swim": { // crawl: arms alternate in long arcs, legs flutter
      const a = c, b = (c + 0.5) % 1, hx = (u: number) => 0.5 + 1.0 * Math.sin(Math.PI * u), hy = (u: number) => -1.8 + 3.3 * u;
      return { hands: [hx(a), hy(a), hx(b), hy(b)], legs: [-0.28, 1.3 - 0.28 * Math.sin(TAU * 2 * c), 0.28, 1.3 - 0.28 * Math.sin(TAU * 2 * c + Math.PI)], roll: 0.22 * Math.sin(TAU * c), tilt: 5 * Math.sin(TAU * c), headTilt: 6 * Math.sin(TAU * c + 1) };
    }
    case "spin": return { hands: [1.9, -0.3 + 0.3 * s(0.5), 1.9, -0.3 + 0.3 * s(0.5, 2)], legs: [-0.9, 1.1, 0.9, 1.1], roll: 1.9 * t + ph, tilt: 0, headTilt: 4 * s(0.6) };
    case "tumble": return { hands: [1.6 + 0.5 * s(1.4), -1.2 + 1.8 * s(1.4, 1), 1.6 + 0.5 * s(1.4, 2), -1.0 + 1.8 * s(1.4, 3)], legs: [-0.6 - 0.35 * s(1.5), 1.1 + 0.3 * s(1.5, 1), 0.6 + 0.35 * s(1.5, 2), 1.1 + 0.3 * s(1.5, 3)], roll: 3.6 * t + ph, tilt: 3 * s(0.7), headTilt: 8 * s(0.9) };
    case "reach": return { hands: [0.5, -1.8, 1.2 + 0.2 * s(1), -1.45 + 0.2 * s(1, 1)], legs: [-0.3, 1.25 + 0.1 * s(1), 0.3, 1.3 + 0.1 * s(1, 2)], roll: 0.15 + 0.1 * s(0.5), tilt: -4, headTilt: -6 };
    case "panic": return { hands: [0.8 + 0.25 * s(3), -1.9 + 0.25 * s(2.7), 0.8 + 0.25 * s(3, 1), -1.9 + 0.25 * s(2.4, 2)], legs: [-0.4 - 0.3 * s(2.6), 1.2 + 0.2 * s(2.6, 1), 0.4 + 0.3 * s(2.6, 2), 1.2 + 0.2 * s(2.6, 3)], roll: 0.2 * s(0.6), tilt: 3 * s(1.4), headTilt: 7 * s(2.2) };
    case "shock": return { hands: [1.5 + 0.1 * s(0.8), -0.2, 1.5 + 0.1 * s(0.8, 1), -0.2], legs: [-0.5, 1.3 + 0.06 * s(0.7), 0.5, 1.3 + 0.06 * s(0.7, 2)], roll: 0.1 * s(0.4), tilt: 0, headTilt: 3 * s(0.5) };
    case "cover": return { hands: [0.3, -1.75, 0.3, -1.75], legs: [-0.3, 0.9 + 0.1 * s(1), 0.3, 0.9 + 0.1 * s(1, 2)], roll: 0.25 * s(0.5), tilt: 6, headTilt: 8 };
    case "pedal": { const p = TAU * 3.0 * t + ph; return { hands: [1.1 + 0.4 * s(1), 0.3 + 0.5 * s(1, 1), 1.1 + 0.4 * s(1, 2), 0.3 + 0.5 * s(1, 3)], legs: [-0.3, 1.25 - 0.35 * Math.max(0, Math.sin(p)), 0.3, 1.25 - 0.35 * Math.max(0, -Math.sin(p))], roll: 0.12 * s(0.5), tilt: 2 * s(0.8), headTilt: 4 * s(0.8) }; }
    default: return { hands: [1.1 + 0.3 * s(0.6), 0.1 + 0.4 * s(0.6, 1), 1.1 + 0.3 * s(0.6, 2), 0.1 + 0.4 * s(0.6, 3)], legs: [-0.35, 1.3 + 0.08 * s(0.6), 0.35, 1.3 + 0.08 * s(0.6, 2)], roll: 0.14 * s(0.35), tilt: 2 * s(0.5), headTilt: 4 * s(0.45) };
  }
};
const pose = (kind: Kind, t: number, ph: number, expr: Expr, extra: Partial<Pose> = {}): Pose => ({ ...fpose(kind, t, ph), expr, noBlob: true, ...extra });
/** crossfade between two floating reactions on a short ramp (never a pop) */
const blendP = (a: Pose, b: Pose, k: number): Pose => {
  const L = (x: number[] | undefined, y: number[] | undefined) => (x && y ? (x.map((v, i) => v + (y[i] - v) * k) as unknown as [number, number, number, number]) : ((y ?? x) as [number, number, number, number] | undefined));
  return { ...(k < 0.5 ? a : b), hands: L(a.hands, b.hands), legs: L(a.legs, b.legs), roll: lerp(a.roll ?? 0, b.roll ?? 0, k), tilt: lerp(a.tilt ?? 0, b.tilt ?? 0, k), headTilt: lerp(a.headTilt ?? 0, b.headTilt ?? 0, k) };
};
const EXPR_RAMP = (t: number, steps: [number, Expr][]): Expr => { let e = steps[0][1]; for (const [t0, x] of steps) if (t >= t0 - L2) e = x; return e; };

// ---- people: running on the avenue, then floating everywhere
type PP = { b: V3; t0: number; v: V3; who: number; kind: Kind; ph: number; run?: [number, number] };
const mkPeople = (place: SetP, n: number, box: [number, number, number, number, number, number], t0: number, kinds: Kind[], up: [number, number]): PP[] =>
  Array.from({ length: n }, (_, i) => ({ b: [ST.PX[place] + box[0] + (box[1] - box[0]) * rr(i, 1), box[2] + (box[3] - box[2]) * rr(i, 2), box[4] + (box[5] - box[4]) * rr(i, 3)] as V3, t0: t0 + 0.7 * rr(i, 4),
    v: [(rr(i, 5) - 0.5) * 1.2, up[0] + (up[1] - up[0]) * rr(i, 6), (rr(i, 7) - 0.5) * 1.2] as V3, who: i % 6, kind: kinds[i % kinds.length], ph: rr(i, 8) * TAU }));
const AVE_PEOPLE: PP[] = Array.from({ length: 22 }, (_, i) => {
  const dir = i % 2 ? 1 : -1, z = i % 3 === 0 ? (rr(i, 3) < 0.5 ? -11.4 : 11.4) : (rr(i, 3) - 0.5) * 16;
  return { b: [-2 + 90 * rr(i, 1), 0.86, Math.abs(z - 1.5) < 1.6 ? z + 3 : z] as V3, t0: 0.9 + 0.6 * rr(i, 4), v: [(rr(i, 5) - 0.5) * 1.2, 0.8 + 1.1 * rr(i, 6), (rr(i, 7) - 0.5) * 1.0] as V3, who: i % 6, kind: (["flail", "panic", "tumble", "pedal", "spin"] as Kind[])[i % 5], ph: rr(i, 8) * TAU, run: [dir, 2.8 + 1.4 * rr(i, 9)] };
});
const PEOPLE: Record<SetP, PP[]> = {
  ave: AVE_PEOPLE,
  coast: mkPeople("coast", 9, [-14, 12, 1, 3, 10, 34], 8.3, ["flail", "drift", "swim", "panic"], [0.8, 1.7]),
  forest: mkPeople("forest", 10, [-14, 14, 1, 2, -14, 10], 13.5, ["tumble", "flail", "panic", "spin"], [0.8, 1.8]),
  tower: mkPeople("tower", 12, [-16, 16, 1, 2, -2, 22], 18.8, ["flail", "panic", "cover", "tumble"], [0.8, 1.7]),
  nyc: mkPeople("nyc", 12, [-34, 24, 1, 2, -6, 12], 22.8, ["flail", "cover", "panic", "pedal"], [0.9, 1.9]),
  sky: [],
};
const people = (cam: CamInfo, out: Stage, place: SetP, t: number, skip: V3 | null) => {
  PEOPLE[place].forEach((p, i) => {
    const l = ST.lift(t, p.t0), pre = t < p.t0;
    let c: V3;
    if (p.run && pre) c = [p.b[0] + p.run[0] * p.run[1] * t, p.b[1], p.b[2]];
    else c = [p.b[0] + (p.run ? p.run[0] * p.run[1] * p.t0 : 0) + p.v[0] * l, p.b[1] + p.v[1] * l, p.b[2] + p.v[2] * l];
    if (Math.hypot(c[0] - cam.pos.x, c[2] - cam.pos.z) > 60 || (skip && Math.hypot(c[0] - skip[0], c[1] - skip[1], c[2] - skip[2]) < 1.2)) return;
    const who = CIV[p.who];
    if (p.run && t < p.t0 + 0.2) { // running (front / back / side with a full cycle) until the gravity goes, then pedalling in the air
      const d: [number, number] = [p.run[0], 0], tx = cam.pos.x - c[0], tz = cam.pos.z - c[2], tl = Math.hypot(tx, tz) || 1, cc = (tx * d[0] + tz * d[1]) / tl, ph = t * 3.0 + p.ph, y = c[1] - 0.86;
      if (cc > 0.8) put(cam, out, who, c[0], c[2], t, { mode: "run", phase: ph, expr: "panic", blink: 0, noBlob: !pre }, [], y);
      else if (cc < -0.8) put(cam, out, who, c[0], c[2], t, { mode: "run", phase: ph, expr: "panic", back: true, blink: 0, noBlob: !pre }, [], y);
      else putSide(cam, out, who, c[0], c[2], t, d, { mode: "run", phase: ph, stride: 1.4, expr: "panic", blink: 0, noBlob: !pre });
      return;
    }
    const k = pre ? 0 : clamp01((t - p.t0) / 0.5);
    const e: Expr = (["scream", "panic", "shock", "gasp", "laugh", "grin"] as Expr[])[(i + Math.floor(t * 0.6 + p.ph)) % 6];
    putC(cam, out, who, c, t, blendP(pose("pedal", t, p.ph, "panic"), pose(p.kind, t, p.ph, e), k));
  });
};

// ---- effects of this video
const fxShard = (p: Pen, k: number) => { const cols = ["#dff3ff", "#9fd0f0", "#fff6dc"]; p.poly([[20 + 10 * k, 30], [100, 18 + 8 * k], [60, 110], [14, 80]], cols[k % 3], 5); p.line([[40, 40], [80, 40]], "rgba(255,255,255,.7)", 3, false); };
/** cracks that grow from a point (white hairlines with a dark edge), 600 x 600; u 0..1 */
const fxCracks = (p: Pen, seed: number, u: number) => {
  const g = p.g; g.lineCap = "round"; g.lineJoin = "round";
  const n = 7 + (seed % 3), draw = (pts: [number, number][], w: number) => {
    for (const [lw, col] of [[w + 5, "#1a2a46"], [w, "#f4fbff"]] as const) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }
  };
  for (let k = 0; k < n; k++) {
    const a0 = (k / n) * TAU + hh(seed, k) * 0.6, L = (180 + 110 * hh(seed + 3, k)) * u; let x = 300, y = 300, a = a0; const pts: [number, number][] = [[x, y]];
    for (let s = 0; s < 9 && s * 34 < L; s++) { const st = Math.min(34, L - s * 34); a += (hh(seed * 7 + k, s) - 0.5) * 0.7; x += Math.cos(a) * st; y += Math.sin(a) * st; pts.push([x, y]);
      if (s > 1 && hh(seed + k, s + 20) < 0.3) { let bx = x, by = y, ba = a + (hh(k, s) < 0.5 ? 0.9 : -0.9); const bp: [number, number][] = [[bx, by]]; for (let q2 = 0; q2 < 3; q2++) { bx += Math.cos(ba) * 22 * u; by += Math.sin(ba) * 22 * u; ba += (hh(k + s, q2) - 0.5) * 0.6; bp.push([bx, by]); } draw(bp, 2.4); } }
    draw(pts, 3.6);
  }
  if (u > 0.4) for (const rad of [40, 84]) { g.strokeStyle = "#f4fbff"; g.lineWidth = 2.2; g.beginPath(); for (let k = 0; k <= 24; k++) { const a = (k / 24) * TAU, r2 = rad * u * (1 + 0.12 * Math.sin(k * 3.1 + seed)); if (k % 5 === 4) { g.moveTo(300 + Math.cos(a) * r2, 300 + Math.sin(a) * r2); continue; } g.lineTo(300 + Math.cos(a) * r2, 300 + Math.sin(a) * r2); } g.stroke(); }
};
const fxLongCrack = (p: Pen, seed: number, u: number) => {
  const g = p.g; g.lineCap = "round"; const pts: [number, number][] = []; let x = 100 + 100 * hh(seed, 1), y = 20;
  for (let s = 0; s <= 14 && s / 14 <= u; s++) { pts.push([x, y]); x += (hh(seed, s + 5) - 0.5) * 60; y += 66; }
  for (const [lw, col] of [[8, "#1a2a46"], [3.4, "#f4fbff"]] as const) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); pts.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.stroke(); }
};
const fxWaterRing = (p: Pen, u: number) => {
  const g = p.g; g.lineWidth = 12 * (1 - u) + 3; g.strokeStyle = `rgba(235,250,255,${(0.9 * (1 - u)).toFixed(2)})`; g.beginPath(); g.ellipse(300, 300, 40 + 250 * u, 40 + 250 * u, 0, 0, TAU); g.stroke();
  g.lineWidth = 6 * (1 - u) + 2; g.strokeStyle = `rgba(120,210,235,${(0.7 * (1 - u)).toFixed(2)})`; g.beginPath(); g.ellipse(300, 300, 20 + 170 * u, 20 + 170 * u, 0, 0, TAU); g.stroke();
};
const glassCracks = (out: Stage, t: number) => {
  const X0 = ST.PX.tower;
  const list: [number, number, number, number][] = [[-9, 16, 20.34, 7], [4, 25, 20.5, 8], [10, 10, 20.7, 9], [-3, 36, 20.86, 10], [-12, 41, 21.06, 11], [8, 47, 21.24, 12], [1, 12, 21.4, 13], [-14, 24, 21.55, 14], [13, 30, 21.7, 15]];
  for (const [dx, y, t0, seed] of list) { const u = q(clamp01((t - t0) / 1.0), 14); if (u > 0) fxAt(out, `crk${seed}|${u}`, 600, 600, (p) => fxCracks(p, seed, u), X0 + dx, y, -13.7, 7.5, 7.5, 0, { wallYaw: 0 }); }
  for (const [dx, t0, seed] of [[-4, 20.9, 31], [6, 21.1, 32], [-11, 21.4, 33]] as const) { const u = q(clamp01((t - t0) / 0.8), 14); if (u > 0) fxAt(out, `lcrk${seed}|${u}`, 300, 1000, (p) => fxLongCrack(p, seed, u), X0 + dx, 35, -13.68, 3, 10, 0, { wallYaw: 0 }); }
  if (t > 21.0) for (let i = 0; i < 18; i++) { const t0 = 21.0 + 0.09 * i, l = ST.lift(t, t0); if (t < t0) continue; const k = i % 3; fxAt(out, `shd${k}`, 120, 120, (p) => fxShard(p, k), X0 - 14 + 28 * rr(i, 3), 8 + 40 * rr(i, 4) + 2 * l, -13.4 + 2.5 * l, 0.5, 0.5, 4 * l + i); }
};

// ---- per-set scenes
const heroAbove = (cam: CamInfo, out: Stage, id: number, t: number, c: V3, p: Pose) => putC(cam, out, hero2(), c, t, p);

const scene = (cam: CamInfo, out: Stage, id: number, t: number) => {
  const place = ALL[id - 1].place, c = ST.heroAt(id, t);
  let skip: V3 | null = c;
  // ---------------- AVENUE (shots 1-5) ----------------
  if (place === "ave") {
    const t0 = ST.GOFF.ave;
    if (t < t0 + 0.45) { // sprint with the full run cycle (front / back / profile), then the feet leave the asphalt mid-stride
      const y = c[1] - 0.86, ph = t * 3.2, d: [number, number] = [1, 0], tx = cam.pos.x - c[0], tz = cam.pos.z - c[2], tl = Math.hypot(tx, tz) || 1, cc = (tx * d[0] + tz * d[1]) / tl;
      const expr: Expr = t < t0 - 0.1 ? "grit" : "shock";
      if (cc > 0.8) put(cam, out, hero2(), c[0], c[2], t, { mode: "run", phase: ph, expr, blink: 0, tilt: -3, noBlob: y > 0.1 }, [], y);
      else if (cc < -0.8) put(cam, out, hero2(), c[0], c[2], t, { mode: "run", phase: ph, expr, back: true, blink: 0, noBlob: y > 0.1 }, [], y);
      else { putSide(cam, out, hero2(), c[0], c[2], t, d, { mode: "run", phase: ph, stride: 1.6, expr, blink: 0, noBlob: y > 0.1 }); const pl = out.places[out.places.length - 1]; if (y > 0) pl.y += y; }
    } else {
      const k = clamp01((t - t0 - 0.45) / 0.5);
      let kind: Kind = "pedal", expr: Expr = "scream";
      if (t > 1.7) { kind = "flail"; expr = t < 2.6 ? "panic" : "gasp"; }
      if (t > 3.2) { kind = "swim"; expr = "grit"; }
      if (t > 4.7) { kind = "tumble"; expr = t < 5.8 ? "scream" : "laugh"; }
      if (t > 6.3) { kind = "reach"; expr = "puff"; }
      const prev: Kind = t > 6.3 ? "tumble" : t > 4.7 ? "swim" : t > 3.2 ? "flail" : t > 1.7 ? "pedal" : "pedal";
      const edges = [1.7, 3.2, 4.7, 6.3], tn = Math.max(...edges.filter((e) => t >= e), 0), kk = tn ? clamp01((t - tn) / 0.45) : k;
      heroAbove(cam, out, id, t, c, { ...blendP(pose(prev, t, 0, expr), pose(kind, t, 0, expr), kk), back: id === 2, expr, noBlob: true });
    }
    people(cam, out, "ave", t, skip);
    for (let i = 0; i < 16; i++) puff(out, t, 0.9 + 0.5 * rr(i, 1), 6 + 80 * rr(i, 2), 0.3, (rr(i, 3) - 0.5) * 14, 2.4 + 2 * rr(i, 4), 0.9);
    if (id >= 3 && id <= 4) for (let i = 0; i < 6; i++) fxAt(out, `shd${i % 3}`, 120, 120, (p) => fxShard(p, i % 3), 30 + 6 * i, 4 + ST.lift(t, 1.2) * 2, -3 + i, 0.3, 0.3, t * 3 + i);
    return;
  }
  // ---------------- COAST (6-8) ----------------
  if (place === "coast") {
    const X0 = ST.PX.coast, ph = 0.6;
    let p: Pose;
    if (id === 6) p = pose("drift", t, ph, t < 8.9 ? "neutral" : "gasp", { look: 0.4 * Math.sin(t) });
    else if (id === 7) p = blendP(pose("flail", t, ph, "panic"), pose("swim", t, ph, "grit"), clamp01((t - 10.3) / 0.6));
    else p = blendP(pose("swim", t, ph, "grit"), pose("pedal", t, ph, "puff"), clamp01((t - 12.2) / 0.6));
    heroAbove(cam, out, id, t, c, { ...p, back: id === 7 && t < 10.3 });
    if (id === 8 && c[1] > 8) bubblesAt(out, t, [c[0], c[1] + 1.2, c[2] + 0.2], 3, 1.2);
    people(cam, out, "coast", t, skip);
    // water rings spreading on the sea where each sphere leaves it
    for (const [dx, dz, t0, s] of [[5, -20, 9.3, 30], [-10, -14, 9.6, 20], [14, -10, 9.9, 14], [-2, -6, 10.2, 10], [24, -26, 9.8, 16], [-22, -30, 10.0, 18]] as const)
      for (let k = 0; k < 3; k++) { const t1 = t0 + 0.55 * k, u = q(clamp01((t - t1) / 1.4), 20); if (t > t1 && u < 1) fxAt(out, `wr${u}`, 600, 600, (pp) => fxWaterRing(pp, u), X0 + dx, -0.44, dz, s, s, 0, { soft: true, flat: true }); }
    for (let i = 0; i < 26; i++) { const t1 = 9.4 + 0.12 * i; dropsAt(out, t, t1, [X0 + (rr(i, 1) - 0.5) * 40, 2 + 6 * rr(i, 2) + 2 * ST.lift(t, t1), -8 - 22 * rr(i, 3)], 1.3 + rr(i, 4), 0.8); }
    return;
  }
  // ---------------- FOREST (9-11) ----------------
  if (place === "forest") {
    const X0 = ST.PX.forest;
    let p: Pose;
    if (id === 9) p = blendP(pose("shock", t, 1, "shock"), pose("flail", t, 1, "panic"), clamp01((t - 14.3) / 0.5));
    else if (id === 10) p = pose("swim", t, 1.7, "grit");
    else p = blendP(pose("spin", t, 0.4, "laugh"), pose("tumble", t, 0.4, "dazed"), clamp01((t - 17.8) / 0.8));
    heroAbove(cam, out, id, t, c, { ...p, back: id === 10 });
    people(cam, out, "forest", t, skip);
    for (let i = 0; i < 16; i++) { const x = (i % 2 ? 1 : -1) * (5 + 14 * rr(i, 3)), z = -2 - 26 * rr(i, 4), t1 = 14.0 + 0.8 * rr(i, 16); puff(out, t, t1, X0 + x, 0.5, z, 3.8, 1.0); }
    for (let i = 0; i < 22; i++) puff(out, t, 15.0 + 1.6 * rr(i, 1), X0 - 18 + 36 * rr(i, 2), 0.6, -24 + 32 * rr(i, 3), 2.2, 0.9);
    return;
  }
  // ---------------- TOWER (12-13) ----------------
  if (place === "tower") {
    let p: Pose;
    if (id === 12) p = blendP(pose("reach", t, 0.3, "gasp"), pose("shock", t, 0.3, "nervous"), clamp01((t - 19.6) / 0.6));
    else p = blendP(pose("shock", t, 0.5, "shock"), pose("cover", t, 0.5, "pained"), clamp01((t - 21.6) / 0.5));
    heroAbove(cam, out, id, t, c, { ...p, look: id === 13 ? -0.5 : 0, back: id === 12 && t < 19.4 });
    people(cam, out, "tower", t, skip);
    glassCracks(out, t);
    return;
  }
  // ---------------- NEW YORK (14-18) ----------------
  if (place === "nyc") {
    const X0 = ST.PX.nyc, bx = ST.busX(t);
    let p: Pose;
    if (id === 14) p = blendP(pose("drift", t, 0.2, "nervous"), pose("flail", t, 0.2, "panic"), clamp01((t - 23.4) / 0.5));
    else if (id === 15) p = blendP(pose("panic", t, 0.9, "scream"), pose("cover", t, 0.9, "scream"), clamp01((t - 25.3) / 0.4));
    else if (id === 16) p = pose("cover", t, 0.9, "scream");
    else if (id === 17) p = blendP(pose("cover", t, 0.2, "shock"), pose("reach", t, 0.2, "dazed"), clamp01((t - 28.0) / 0.6));
    else p = blendP(pose("swim", t, 0.4, "grit"), pose("flail", t, 0.4, "gasp"), clamp01((t - 30.3) / 0.5));
    if (!(id === 16 && Math.abs(c[0] - bx) > 60)) heroAbove(cam, out, id, t, c, { ...p, back: id === 18 });
    people(cam, out, "nyc", t, skip);
    // the bus scrapes the skyscraper: sparks along its side, dust and debris where the skin tears
    if (t > 25.7 && t < 27.9) for (let k = 0; k < 4; k++) sparksAt(out, t, 25.7 + 0.0, [bx + (k - 1.5) * 2.8, ST.BUS.y0 + 0.2 + 1.5 * rr(k, 2) + 0.2 * Math.sin(t * 40 + k), -8.5], 1.8, 5);
    if (t > 25.8 && t < 27.8) for (let k = 0; k < 6; k++) { const t1 = 25.8 + 0.3 * k, u = q(clamp01((t - t1) / 0.3), 10); if (t >= t1 && t < t1 + 0.3) fxAt(out, `spkb${u}`, 400, 400, (pp) => fxSparks(pp, q(u, 20)), bx + (rr(k, 3) - 0.5) * 8, ST.BUS.y0 + 0.3 + rr(k, 4), -8.5, 2.0, 2.0); }
    for (let i = 0; i < 8; i++) for (let j = 0; j < 12; j += 2) { const x = X0 - 1 + 4 * i, tx = 23 + (x - 5.7 - (X0 + ST.BUS.x0)) / ST.BUS.v + 0.12 * Math.abs(j - 2) + 0.25 * rr(i * 12 + j, 3); puff(out, t, tx, x, 1.9 + 3.75 * j, -9.2, 3.4, 1.0); }
    if (t > 26.0) for (let i = 0; i < 30; i++) { const t1 = 26.1 + 0.07 * i, l = ST.lift(t, t1); if (t < t1) continue; const k = i % 3; fxAt(out, `shd${k}`, 120, 120, (pp) => fxShard(pp, k), X0 + 28 * rr(i, 3), 3 + 30 * rr(i, 4) + 4 * l, -9 + 6 * l, 0.5, 0.5, 5 * l + i); }
    return;
  }
  // ---------------- SKY (19-20) ----------------
  const p = id === 19 ? blendP(pose("swim", t, 0.8, "grin"), pose("tumble", t, 0.8, "laugh"), clamp01((t - 32.4) / 0.6)) : blendP(pose("spin", t, 0.2, "laugh"), pose("drift", t, 0.2, "smile"), clamp01((t - 35.0) / 1.0));
  heroAbove(cam, out, id, t, c, p);
  const X0 = ST.PX.sky;
  for (let i = 0; i < 14; i++) { const a = rr(i, 1) * TAU, rad = 7 + 16 * rr(i, 2), y = c[1] - 12 + 24 * rr(i, 3) + 3.2 * (t - 29), l = t - 29; putC(cam, out, CIV[i % 6], [X0 + Math.cos(a) * rad + rr(i, 4) * l * 0.4, y, Math.sin(a) * rad * 0.7], t, pose((["flail", "tumble", "panic", "spin", "drift", "shock", "swim"] as Kind[])[i % 7], t, rr(i, 8) * TAU, (["scream", "gasp", "laugh", "shock", "panic"] as Expr[])[i % 5])); }
  void KID; void skip;
};

export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = ALL[id - 1];
  LNAME = s.light === "day" ? "day" : s.light === "night" ? "night" : "golden";
  findSun(cam, SUN);
  scene(cam, out, id, t);
  return out;
};
export { FPS, INK };
