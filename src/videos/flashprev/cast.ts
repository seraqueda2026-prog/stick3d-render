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
import { FPS, ALL, smooth, clamp01, V3, easeOut, lerp, W as WD, CA, FC, CLK, LX, LABX, SW, T_RUN, T_CLASH, CRX, heroRing, RUN1, ZIG, orbit, charge, VIL, HER } from "./story";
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

const hero = (hair = 0): Who => ({ i: 1, okey: `hf${q(hair % 1, 12)}`, o: { ...HEROF, hairUp: 0.6, hairA: 0, hairPh: q(hair % 1, 12) } });
const HEROCW = wh(1, HEROC, "hc");
const VILW: Who = wh(2, { ...VILAO, hairUp: 0.5, hairA: 0, hairPh: 0 }, "vil");
const CRW = CRIMS.map((o, i) => wh(3 + i, o, "cr" + i));
const CIV = CIVIS.map((o, i) => wh(10 + i, o, "cv" + i));

const SA = [0, 1.0, 2.4, 3.8, 5.0], SR = 3;
const sPos = (i: number): [number, number] => [CA[0] + SR * Math.cos(SA[i]), CA[2] + SR * Math.sin(SA[i])];
/** the moment the speedster passes shooter i and takes his weapon */
const tDis = (i: number) => T_RUN + 0.35 + (0.85 * ((((SA[i] - 0.3) % TAU) + TAU) % TAU)) / TAU;
const PILE: [number, number][] = [[CA[0] + 0.0, CA[2] + 1.8], [CA[0] + 0.5, CA[2] + 2.3], [CA[0] - 0.5, CA[2] + 2.2], [CA[0] + 0.2, CA[2] + 2.9], [CA[0] - 0.3, CA[2] + 1.4]];

const blinkAt = (t: number, t0: number) => { const k = Math.floor((t - t0) * FPS + 1e-6); return k >= 0 && k < 4 ? LID[k] : 0; };
const proj = (cam: CamInfo, ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
  const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dy, dz) || 1, sx = dx * cam.right.x + dz * cam.right.z, f = Math.hypot(sx, dy) / L;
  return { ang: Math.atan2(dy, sx), f, sx, L };
};
/** a weapon card at the hands of a shooter at (x, z) pointing at (tx, ty, tz) */
const gun = (cam: CamInfo, out: Stage, kind: string, x: number, z: number, tx: number, ty: number, tz: number, s = 1.35, gy = 1.05) => {
  const dl = Math.hypot(tx - x, tz - z) || 1, hx = x + ((tx - x) / dl) * 0.3, hz = z + ((tz - z) / dl) * 0.3, pr = proj(cam, hx, gy, hz, tx, ty, tz);
  const wc = s * (0.4 + 0.6 * pr.f), flip = pr.sx < 0 ? -1 : 1, rot = flip < 0 ? pr.ang - Math.PI : pr.ang, a = pr.ang, o = 0.33 * wc;
  fxAt(out, `gun${kind}`, 500, 220, (p) => fxGun(p, kind), hx + cam.right.x * Math.cos(a) * o, gy + Math.sin(a) * o, hz + cam.right.z * Math.cos(a) * o, wc * flip, wc * 0.44, rot);
};
const muzzle = (out: Stage, cam: CamInfo, x: number, y: number, z: number, s = 0.7) => fxAt(out, "muz", 500, 500, (p) => fxBurst(p, 0.55, "#ffe27a", 8, 30, 160), x, y, z, s, s, 0.3, { soft: false });
const bulletS = (cam: CamInfo, out: Stage, x: number, y: number, z: number, tx: number, ty: number, tz: number, s = 0.5) => {
  const pr = proj(cam, x, y, z, tx, ty, tz), w = s * (0.35 + 0.65 * pr.f), flip = pr.sx < 0 ? -1 : 1;
  fxAt(out, "bulS", 600, 200, fxBulletS, x, y, z, w * flip, w / 3, flip < 0 ? pr.ang - Math.PI : pr.ang);
};
/** screen-aligned bolt between two world points */
const boltBetween = (cam: CamInfo, out: Stage, a: V3, b: V3, seed: number, col: RGB = [150, 200, 255], wide = 1, hdr = 3) => {
  const pr = proj(cam, a[0], a[1], a[2], b[0], b[1], b[2]), L = Math.hypot(pr.sx, b[1] - a[1]) || 0.1, flip = pr.sx < 0 ? -1 : 1;
  fxAt(out, `bolt${seed}|${col}|${wide}`, 900, 160, (p) => fxBoltH(p, seed, col, wide), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, L * flip, L * 0.18 * wide + 0.02, flip < 0 ? pr.ang - Math.PI : pr.ang, { soft: true, hdr });
};
const arcsAt = (out: Stage, t: number, x: number, y: number, z: number, col: RGB, s = 1.6, rate = 14, hdr = 3) => {
  const k = Math.floor(t * rate) % 9;
  fxAt(out, `arc${k}|${col}`, 500, 700, (p) => fxArcs(p, k + 1, col), x, y, z, s * 0.71, s, 0, { soft: true, hdr });
};
const boomAt = (out: Stage, t: number, t0: number, x: number, y: number, z: number, s = 2.4, dur = 0.55) => {
  if (t < t0 || t > t0 + dur) return;
  const u = q((t - t0) / dur, 20);
  fxAt(out, `boom${u}`, 500, 500, (p) => fxBoom(p, u), x, y, z, s, s);
  if (u < 0.5) fxAt(out, `boomsm${u}`, 400, 400, (p) => fxSmoke(p, u), x, y + 0.6 * s * 0.4, z, s * 0.9, s * 0.9, 0, { soft: true });
};
const ringG = (out: Stage, t: number, t0: number, x: number, z: number, s: number, col: RGB, dur = 0.7) => {
  if (t < t0 || t > t0 + dur) return;
  const u = q((t - t0) / dur, 20);
  fxAt(out, `rg${u}|${col}`, 600, 600, (p) => fxRingG(p, u, col), x, 0.04, z, s, s, 0, { soft: true, flat: true, hdr: 2 });
};
/** facing of a person toward world point (tx) as screen side */
const faceTo = (cam: CamInfo, x: number, z: number, tx: number, tz: number): -1 | 0 | 1 => { const s = (tx - x) * cam.right.x + (tz - z) * cam.right.z; return s > 0.3 ? 1 : s < -0.3 ? -1 : 0; };

/** a runner: front, back or side view depending on the camera */
const runner = (cam: CamInfo, out: Stage, who: Who, p: V3, dir: [number, number], t: number, rate = 3, expr: Expr = "stern", noBlob = false) => {
  const tx = cam.pos.x - p[0], tz = cam.pos.z - p[2], tl = Math.hypot(tx, tz) || 1, c = (tx * dir[0] + tz * dir[1]) / tl, ph = t * rate;
  if (c > 0.82) put(cam, out, who, p[0], p[2], t, { mode: "march", phase: ph, lift: 95, expr, noBlob, blink: 0 });
  else if (c < -0.82) put(cam, out, who, p[0], p[2], t, { mode: "march", phase: ph, lift: 95, expr, back: true, noBlob, blink: 0 });
  else putSide(cam, out, who, p[0], p[2], t, dir, { mode: "march", phase: ph, stride: 1.5, expr, noBlob, blink: 0 });
};
const dirOf = (fn: (t: number) => V3, t: number): [number, number] => { const a = fn(t - 0.02), b = fn(t + 0.02), dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };
const civ = (cam: CamInfo, out: Stage, i: number, x: number, z: number, t: number, ph = 0.2, expr: Expr = "neutral") => {
  if (Math.hypot(cam.pos.x - x, cam.pos.z - z) > 90) return;
  put(cam, out, CIV[i % CIV.length], x, z, t, { mode: "stroll", phase: ph + hh(i, 1), expr, blink: 0, back: i % 3 === 0 }, [], 0);
};
/** frozen / slow bystanders along both pavements */
const peds = (cam: CamInfo, out: Stage, t: number, x0: number, x1: number, step: number, ph: number) => {
  let i = 0;
  for (let x = x0; x < x1; x += step, i++) civ(cam, out, i, x + 4 * hh(i, 7), (i % 2 ? 1 : -1) * (SW - 2.4 + 1.4 * hh(i, 8)), t, ph);
};

const Z0: V3 = [0, 0, 0];
const heroAt = (t: number): V3 => (t < T_RUN ? [CA[0], 0, CA[2]] : t < 7.8 ? heroRing(t) : [CA[0], 0, CA[2]]);

// ---------------- the shots ----------------
// ---------------- preview helpers: golden wake, dust motes, walking extras, the hero's performance ----------------
/** soft golden wake from a to b (b = the bullet's tail), screen-aligned like boltBetween */
const trailBetween = (cam: CamInfo, out: Stage, a: V3, b: V3, wk = 0.27, hdr = 1.5) => {
  const pr = proj(cam, a[0], a[1], a[2], b[0], b[1], b[2]), L = Math.hypot(pr.sx, b[1] - a[1]) || 0.1, flip = pr.sx < 0 ? -1 : 1;
  fxAt(out, "trailG", 900, 180, fxTrail, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, L * flip, L * wk, flip < 0 ? pr.ang - Math.PI : pr.ang, { soft: true, hdr });
};
/** golden dust hanging (and drifting) in the frozen air, twinkling */
const motes = (out: Stage, t: number, c: V3, n: number, R: number) => {
  for (let i = 0; i < n; i++) {
    const x = c[0] + (hh(i, 1) - 0.5) * 2 * R + 0.12 * Math.sin(t * 0.8 + i), y = 0.35 + hh(i, 2) * 2.4 + 0.1 * Math.sin(t * 0.6 + i * 1.7) + 0.05 * t, z = c[2] + (hh(i, 4) - 0.5) * 2 * R;
    const sz = (0.07 + 0.08 * hh(i, 3)) * (0.65 + 0.35 * Math.sin(t * 3.1 + i * 2.3));
    fxAt(out, "mote", 64, 64, fxMote, x, y, z, sz, sz, 0, { soft: true, hdr: 1.3 });
  }
};
/** warm halo just behind a character so the silhouette separates from the busy street */
const aura = (cam: CamInfo, out: Stage, x: number, z: number, h = 1.0, s = 3.0) => {
  const dx = x - cam.pos.x, dz = z - cam.pos.z, l = Math.hypot(dx, dz) || 1;
  fxAt(out, "auraG", 128, 128, (p) => fxGlowC(p, 255, 176, 84), x + (dx / l) * 0.35, h, z + (dz / l) * 0.35, s * 0.62, s, 0, { soft: true, hdr: 0.75 });
};
/** extras on both pavements, walking in slow motion (the world is nearly frozen from his point of view) */
const WK: { x: number; z: number; dir: 1 | -1; who: number; ph: number }[] = [
  { x: 17, z: -11.0, dir: 1, who: 0, ph: 0.1 }, { x: 23, z: -12.3, dir: -1, who: 1, ph: 0.55 }, { x: 28.5, z: -10.5, dir: 1, who: 3, ph: 0.3 },
  { x: 33, z: -11.8, dir: -1, who: 4, ph: 0.8 }, { x: 12, z: -12.0, dir: -1, who: 2, ph: 0.25 }, { x: 38, z: -10.6, dir: 1, who: 5, ph: 0.6 },
  { x: 10, z: 11.2, dir: 1, who: 5, ph: 0.4 }, { x: 20, z: 12.4, dir: -1, who: 2, ph: 0.7 }, { x: 31, z: 10.6, dir: 1, who: 1, ph: 0.15 }, { x: 40, z: 11.9, dir: -1, who: 0, ph: 0.9 },
];
const SLOW = 0.26;
const walkers = (cam: CamInfo, out: Stage, t: number) => {
  WK.forEach((w, i) => {
    const x = w.x + w.dir * 1.3 * SLOW * t, ph = w.ph + 1.8 * SLOW * t;
    if (Math.hypot(cam.pos.x - x, cam.pos.z - w.z) > 60) return;
    putSide(cam, out, CIV[w.who], x, w.z, t, [w.dir, 0], { mode: "march", phase: ph, stride: 0.8, expr: "neutral" });
    void i;
  });
};
/** piecewise-smooth keys: [t, value] */
const keyed = (k: [number, number][], t: number) => {
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (t < k[i][0]) return lerp(k[i - 1][1], k[i][1], smooth((t - k[i - 1][0]) / (k[i][0] - k[i - 1][0])));
  return k[k.length - 1][1];
};
/** eyes lead the head, the head leads the body by 2 f (REACOES 31): returns the three channels at time t */
const HERO_TILT: [number, number][] = [[0, 0], [0.12, -1], [0.4, -6.5], [1.7, -5], [3.0, -8], [3.6, -2], [4.3, 1], [4.82, 9], [5.1, 0], [8.0, 0], [8.2, -3], [8.9, 2]];
const HERO_HEAD: [number, number][] = [[0, 0], [0.4, -7], [1.2, -3], [1.7, 5], [2.6, -4], [3.4, 3], [4.3, 2], [4.7, -4], [5.1, 0], [8.0, 0], [8.15, 6], [8.8, -3]];
const HERO_LOOK: [number, number][] = [[0, 0.9], [0.8, 0.9], [1.0, -0.6], [1.5, 0.5], [2.0, 0.9], [3.3, 0.3], [3.9, -0.8], [4.3, 0.8], [4.6, 0], [8.0, 0], [8.1, -0.8], [8.5, 0.8], [8.9, 0]];
const heroPerf = (t: number) => ({
  tilt: keyed(HERO_TILT, t) + 0.7 * Math.sin(t * 2.3), headTilt: keyed(HERO_HEAD, t + LEAD) + 0.6 * Math.sin(t * 1.7 + 1), look: keyed(HERO_LOOK, t + 2 * LEAD),
  expr: (t < 3.46 - LEAD ? "shock" : t < 4.5 ? "stern" : "grin") as Expr,
});
/** the double take of surprise (REACOES 29): two 3-4 f blinks 0.2 s apart; otherwise undefined = natural blinks */
const dbl = (t: number) => { const b = blinkAt(t, 1.0) || blinkAt(t, 1.2); return b || undefined; };

/** 1-7: the frozen firefight (hook, ring run, guns pile) */
const firefight = (cam: CamInfo, out: Stage, id: number, t: number) => {
  const [cx0, , cz0] = CA, hp = heroAt(t), running = t >= T_RUN && t < 7.7, hpf = heroPerf(t);
  // the hero: shock + double take, lean back from the bullet, resolve, then the run
  if (running) { runner(cam, out, hero(t * 3), hp, dirOf(heroRing, t), t, 3.2, "grin"); }
  else if (id === 2) putSide(cam, out, hero(), cx0, cz0, t, [1, 0], { mode: "stand", expr: "shock", blink: dbl(t), noBlob: false });
  else if (t < T_RUN) put(cam, out, hero(), cx0, cz0, t, { expr: hpf.expr, blink: dbl(t), facing: 0, look: hpf.look, tilt: hpf.tilt, headTilt: hpf.headTilt, prop: ["hands", 0.5, 1.6, 0.5, 1.6] });
  else put(cam, out, hero(), cx0, cz0, t, { expr: "grin", look: hpf.look, tilt: hpf.tilt, headTilt: hpf.headTilt, prop: ["hands", 0.9, 1.0, 0.9, 1.0] });
  if (!running && id !== 5) aura(cam, out, cx0, cz0, 1.0, 2.8);
  // the shooters + frozen bullets (each with a soft golden wake)
  for (let i = 0; i < 5; i++) {
    const [sx, sz] = sPos(i), armed = t < tDis(i), who = CRW[i], bl = t > 8.12 ? blinkAt(t, 8.2) : 0;
    put(cam, out, who, sx, sz, t, { expr: armed ? "stern" : "shock", blink: i === 0 ? 0 : bl, facing: faceTo(cam, sx, sz, cx0, cz0), look: faceTo(cam, sx, sz, cx0, cz0), tilt: 0.8 * Math.sin(t * 1.9 + i * 2), headTilt: 0.8 * Math.sin(t * 1.3 + i), prop: armed ? ["hands", 0.5, 0.8, 0.4, 0.7] : ["hands", 0.5, 1.6, 0.5, 1.6] });
    if (armed) {
      gun(cam, out, GKIND[i], sx, sz, cx0, 1.45, cz0);
      const dl = Math.hypot(cx0 - sx, cz0 - sz), ux = (cx0 - sx) / dl, uz = (cz0 - sz) / dl;
      if (id !== 1 || i !== 0) muzzle(out, cam, sx + ux * 1.15, 1.1, sz + uz * 1.15, 0.7);
      if (id >= 2 && i !== 0) for (const k of [0.35, 0.6, 0.8]) {
        const bx = sx + ux * dl * k, by = 1.1 + 0.4 * k, bz = sz + uz * dl * k;
        bulletS(cam, out, bx, by, bz, cx0, 1.5, cz0, 0.45);
        trailBetween(cam, out, [bx - ux * 1.0, by - 0.25, bz - uz * 1.0], [bx - ux * 0.2, by - 0.03, bz - uz * 0.2], 0.3, 1.3);
      }
    } else {
      const k = smooth((t - tDis(i)) / 0.3), pl = PILE[i];
      gun(cam, out, GKIND[i], lerp(sx, pl[0], k), lerp(sz, pl[1], k), pl[0] + 1, 0.05, pl[1], 1.35, lerp(1.05, 0.12, k));
    }
  }
  // the hero bullet: 5 cm from his face, frozen, with a golden wake back to the gun
  if (t < 5.2) {
    const bx = cx0 + 0.62, by = 1.55, bz = cz0;
    if (id === 1) {
      fxAt(out, "bulF", 400, 400, (p) => fxBulletF(p, 0), cx0 + 0.45, 1.6, cz0 + 0.03, 0.5, 0.5);
    } else {
      bulletS(cam, out, bx, by, bz, cx0, 1.5, cz0, id === 3 ? 0.62 : 0.55);
      glowC(out, [255, 190, 80], bx + 0.12, by, bz, id === 3 ? 0.5 : 0.45);
      trailBetween(cam, out, [cx0 + 2.9, 1.28, cz0], [bx + 0.3, by + 0.01, bz], 0.27, 1.6);
      if (id === 2) fxAt(out, "dim", 500, 150, (p) => fxDim(p, "5 cm"), cx0 + 0.34, by + 0.34, cz0 + 0.05, 0.62, 0.19, 0);
    }
  }
  if (t < 7.8) motes(out, t, [cx0, 0, cz0], id === 3 ? 22 : 14, id === 3 ? 2.2 : 3.2);
  walkers(cam, out, t);
  // two bystanders caught in the frozen street, hands up, breathing
  if (id !== 5) {
    put(cam, out, CIV[2], cx0 - 5.4, cz0 - 4.8, t, { mode: "stand", expr: "shock", blink: undefined, tilt: 1.4 * Math.sin(t * 2.1 + 1), headTilt: 1.2 * Math.sin(t * 1.5), prop: ["hands", 0.5, 1.5, 0.5, 1.5] });
    put(cam, out, CIV[4], cx0 + 5.8, cz0 - 5.6, t, { mode: "stand", expr: "nervous", blink: undefined, tilt: 1.2 * Math.sin(t * 1.8), headTilt: 1.0 * Math.sin(t * 1.4 + 2), prop: ["hands", 0.5, 1.3, 0.5, 1.3] });
  }
  if (t >= 5.0 && t < 7.8) ringG(out, t, 4.9, cx0, cz0, 7, [255, 190, 60], 0.9);
  if (id === 7 || (id === 6 && t > 7.6)) for (let i = 0; i < 4; i++) sparksAt(out, t, 8.0 + i * 0.05, [CA[0] + PILE[i][0] - CA[0], 0.5, PILE[i][1]], 0.9, 0.3);
  if (id === 5 && running) arcsAt(out, t, hp[0], 1.0, hp[2], [255, 200, 60], 2.2);
  if (id === 7) arcsAt(out, t, cx0, 1.0, cz0, [255, 200, 60], 1.4, 8);
};

/** 8: the lightning strike on the rod of the lab: leader, main stroke, restrikes, forks, St Elmo's fire, shock ring */
const accident = (cam: CamInfo, out: Stage, id: number, t: number) => {
  const rod: V3 = [LABX + 5, 45.1, -9], f = Math.round(t * FPS), k = ST.strikeAt(f);
  if (id !== 8) return;
  const pre = clamp01((f - 274) / (ST.STRIKE - 274));
  if (f < ST.STRIKE - 1) { // charge building: small cold arcs crawl on the rod tip
    arcsAt(out, t, rod[0], rod[1] + 0.3, rod[2] + 0.4, [150, 200, 255], 1.2 + 1.6 * pre, 16, 0.8 + 1.0 * pre);
    glowC(out, [150, 190, 255], rod[0], rod[1] + 0.5, rod[2] + 0.5, 2 + 6 * pre * pre);
    return;
  }
  if (k <= 0) { arcsAt(out, t, rod[0], rod[1] - 1.0, rod[2] + 0.4, [170, 210, 255], 2.4, 20, 0.9); return; }
  const ik = Math.round(k * 4) / 4, v = f <= ST.STRIKE + 2 ? 0 : f <= ST.STRIKE + 5 ? 1 : 2;
  fxAt(out, `boltN${v}|${ik}`, 700, 1800, (p) => fxBoltN(p, 11 + v * 7, ik), rod[0], rod[1] + 24.2, rod[2] + 0.5, 19.2, 49.4, 0, { soft: true, hdr: 1.1 + 0.9 * k });
  glowC(out, [190, 215, 255], rod[0], rod[1] + 0.5, rod[2] + 0.6, 4 + 8 * k);
  arcsAt(out, t, rod[0], rod[1] - 1.4, rod[2] + 0.4, [185, 215, 255], 3.4, 24, 1.0 + 0.8 * k);
  const u = clamp01((f - ST.STRIKE) / 9);
  if (u < 1) fxAt(out, `halo${q(u, 10)}`, 500, 500, (p) => fxHaloRing(p, q(u, 10)), rod[0], rod[1] + 0.5, rod[2] + 0.6, 5 + 9 * u, 5 + 9 * u, 0, { soft: true, hdr: 1.0 });
};

/** 11-12: time stretches (street clock, the falling cup) */
const stretch = (cam: CamInfo, out: Stage, id: number, t: number) => {
  const [cx0, , cz0] = CLK;
  if (id === 11) {
    const u = t - 13.83, sec = 0.05 * u * TAU / 6, mn = 1.1 + 0.002 * u, hrA = 3.3;
    const k = q(sec, 60), m2 = q(mn, 400);
    fxAt(out, `hand${k}|${m2}`, 500, 500, (p) => fxHands(p, hrA, m2, k), cx0, 4.1, cz0 + 0.3, 1.85, 1.85, 0.0);
    put(cam, out, hero(), cx0 - 1.2, cz0 + 2.6, t, { expr: "stern", blink: 0, prop: ["hands", 0.5, 1.6, 0.5, 1.6], facing: 0 });
    civ(cam, out, 1, cx0 + 2.5, cz0 + 1.8, t, 0.3 + 0.02 * u); civ(cam, out, 3, cx0 - 4.2, cz0 + 2.2, t, 0.1 + 0.02 * u, "shock");
    return;
  }
  // 12: the cup catch
  const hx = 7.0, hz = -11.0, reach = smooth((t - 15.3) / 1.6), rise = smooth((t - 16.95) / 0.45);
  const rx = lerp(0.5, 0.95, reach), ry = lerp(1.5, 1.77, reach) - rise * 1.05;
  put(cam, out, hero(), hx, hz, t, { expr: t < 16.9 ? "stern" : "grin", blink: 0, prop: ["hands", 0.5, 1.5, rx, ry] });
  put(cam, out, CIV[1], 8.5, -11.4, t, { expr: "shock", blink: 0, prop: ["hands", 0.5, 0.9, 0.6, 0.4], mode: "stand" });
  const fall = smooth((t - 15.4) / 1.5), cy = t < 16.9 ? lerp(1.2, 0.5, fall ** 1.4) : 0.5 + rise * 1.05, cxx = t < 15.5 ? lerp(8.3, 7.6, smooth((t - 15.1) / 0.4)) : 7.6;
  fxAt(out, "cup", 160, 220, fxCup, cxx + 0.0, cy, hz + 0.1, 0.26, 0.36, 0.25 * Math.sin(t * 2));
  if (t > 16.85 && t < 17.3) sparksAt(out, t, 16.9, [cxx, 0.6, hz + 0.1], 0.8, 0.3);
};

/** 13-15: the golden sprint */
const sprint = (cam: CamInfo, out: Stage, id: number, t: number) => {
  const h = RUN1(t), d: [number, number] = [1, 0];
  runner(cam, out, hero(t * 3), h, d, t, 4.5, "grin");
  arcsAt(out, t, h[0], 1.0, h[2], [255, 200, 60], 1.7, 18);
  if (id === 13) fxAt(out, "streak", 700, 220, (p) => fxStreaks(p, [255, 200, 60]), h[0] - 2.2, 1.1, h[2], 4.2, 1.3, 0, { soft: true, hdr: 1.6 });
  peds(cam, out, t, h[0] - 30, h[0] + 70, 11, 0.3);
};

/** 16-18: the criminals aiming where he was */
const CR: [number, number][] = [[CRX - 5.0, 1.8], [CRX - 2.5, 2.4], [CRX + 0.2, 1.6], [CRX + 2.7, 2.3], [CRX + 5.2, 1.7]];
const criminals = (cam: CamInfo, out: Stage, id: number, t: number) => {
  const zig = t >= 23.3 ? ZIG(t) : ([CRX, 0, -2.6] as V3), lag = ZIG(Math.max(23.3, t - 0.38));
  if (t >= 23.0) runner(cam, out, hero(t * 3), zig, dirOf(ZIG, t), t, 4.5, "grin");
  else if (id === 16) civ(cam, out, 4, CRX + 9, -11, t, 0.4);
  const aim = t < 23.3 ? [CRX, 0, -2.6] : lag;
  for (let i = 0; i < 5; i++) {
    const [x, z] = CR[i], gt = id === 18 || id === 17 ? aim : ([CRX, 0, -2.6] as V3);
    put(cam, out, CRW[i], x, z, t, { expr: t > 23.3 ? "stern" : "stern", blink: i === 0 ? undefined : undefined, facing: faceTo(cam, x, z, gt[0], gt[2]), prop: ["hands", 0.5, 0.8, 0.4, 0.7] });
    gun(cam, out, GKIND[i], x, z, gt[0], 1.2, gt[2], 1.5);
  }
  if (t >= 23.3 && t < 27) {
    fxAt(out, "ret", 400, 400, fxReticle, lag[0], 1.1, lag[2] - 0.2, 0.9, 0.9, t * 1.2, { soft: false });
    for (let n = 0; n < 9; n++) {
      const tn = 24.0 + 0.3 * n, tp = ZIG(tn - 0.35);
      boomAt(out, t, tn, tp[0], 0.9, tp[2] - 0.3, 2.6);
      if (t > tn - 0.3 && t < tn) { const k = (t - (tn - 0.3)) / 0.3, c = CR[n % 5]; bulletS(cam, out, lerp(c[0], tp[0], k), lerp(1.2, 0.6, k), lerp(c[1], tp[2], k), tp[0], 0.6, tp[2], 0.9); }
      ringG(out, t, tn, tp[0], tp[2], 5, [255, 150, 60], 0.45);
    }
  }
  if (id === 16 && t > 21.4) for (let i = 0; i < 5; i++) sparksAt(out, t, 22.0 + 0.2 * i, [CR[i][0], 1.2, CR[i][1] - 0.5], 0.6, 0.25);
  peds(cam, out, t, CRX - 40, CRX + 40, 13, 0.5);
};

/** 19-26: the rival */
const rival = (cam: CamInfo, out: Stage, id: number, t: number) => {
  const viz = t >= 29.47, vp: V3 = t < 30.4 ? VIL : t < 31.9 ? orbit(t, 1) : t < 34.0 ? VIL : charge(t, 1), hp: V3 = t < 30.4 ? HER : t < 31.9 ? orbit(t, 0) : t < 34.0 ? HER : charge(t, 0);
  const moving = (t >= 30.4 && t < 31.9) || (t >= 34.0 && t < 35.07);
  if (moving) {
    const hd: [number, number] = t < 31.9 ? dirOf((u) => orbit(u, 0), t) : [1, 0], vd: [number, number] = t < 31.9 ? dirOf((u) => orbit(u, 1), t) : [-1, 0];
    runner(cam, out, hero(t * 3), hp, hd, t, 4.5, "stern");
    if (viz) runner(cam, out, VILW, vp, vd, t, 4.5, "stern");
  } else {
    const hexpr: Expr = t < 29.4 ? "stern" : "shock";
    put(cam, out, hero(), hp[0], hp[2], t, { expr: t >= 35.07 ? "stern" : hexpr, blink: id === 23 || id === 20 ? undefined : 0, facing: 1, prop: ["hands", 0.5, 1.5, 0.5, 1.5] });
    if (viz) {
      const pop = life(t, 29.47, 99);
      put(cam, out, VILW, vp[0], vp[2], t, { expr: "stern", facing: -1, scale: Math.max(0.2, pop), prop: ["hands", 0.5, 1.5, 0.5, 1.5] });
    }
  }
  if (viz && t < 29.9) { ringG(out, t, 29.47, VIL[0], 0, 9, [255, 220, 60], 0.8); arcsAt(out, t, VIL[0], 1.0, 0, [255, 225, 60], 2.0, 18); }
  if (t > 28.4 && t < 29.47) arcsAt(out, t, VIL[0], 1.0, 0, [255, 225, 60], 0.6 + 1.4 * smooth((t - 28.4) / 1.0), 14);
  if (t >= 30.4 && t < 31.9) { arcsAt(out, t, hp[0], 1.0, hp[2], [255, 200, 60], 1.8, 18); arcsAt(out, t, vp[0], 1.0, vp[2], [255, 230, 60], 1.8, 18); }
  if (t >= 34.0) { arcsAt(out, t, hp[0], 1.0, hp[2], [255, 200, 60], 2.0, 20); arcsAt(out, t, vp[0], 1.0, vp[2], [255, 230, 60], 2.0, 20); }
  if (t >= T_CLASH) {
    const mid = FC[0], u = clamp01((t - T_CLASH) / 0.5);
    ringG(out, t, T_CLASH, mid, 0, 14, [255, 240, 150], 1.4);
    boltBetween(cam, out, [mid - 3, 1.2, 0], [mid + 3, 1.6, 0], 11, [255, 215, 60], 2.0, 4);
    boltBetween(cam, out, [mid - 2.5, 2.2, 0.1], [mid + 2.5, 0.7, 0.1], 5, [255, 255, 255], 1.2, 4);
    fxAt(out, "glow", 128, 128, fxGlow, mid, 1.3, 0.3, 3 + 2 * u, 3 + 2 * u, 0, { soft: true, hdr: 1.4 });
  }
  peds(cam, out, t, FC[0] - 60, FC[0] + 60, 17, 0.6);
};

export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = ALL[id - 1];
  LNAME = s.light === "day" ? "day" : s.light === "night" ? "night" : "golden";
  findSun(cam, SUN);
  if (id <= 7) firefight(cam, out, id, t);
  else accident(cam, out, id, t);
  return out;
};
export { FPS, INK };
void Z0; void ripple; void bubblesAt; void sweatAt; void cardAt; void handW; void osc; void sm; void HCL; void ST; void easeOut; void SKINS; void fxStars; void fxCreak; void fxSplash; void fxRing; void fxPuff; void fxSplashC; void blob; void burst; void puff; void bump; void kickPose; void icon; void cal; void say; void sayW; void glowAt; void glowC; void old; void tremble; void bodyFront; void bodySide; void easeOutQ; void mix; void LIGHTS;
