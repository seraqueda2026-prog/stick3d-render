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
import { FPS, ALL, smooth, clamp01, V3, easeOut, lerp, HERO_C, HX, W as WD, RUN, SPH, SPH_R, CX, RX, PBX, GX, CHAIR, FALL_T0, IMPACT_T, REACTOR_AT, VALVE_AT, alarmAt } from "./story";
import { HEROI, DORMENTES, SALVA, CAPITAO, PASSAGEIROS } from "./elenco";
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
const skinCol = (k: number) => (k <= 1 ? mix("#e8b48c", "#ee5a48", k) : mix("#ee5a48", "#7f98e0", Math.min(1, k - 1)));
const heroWho = (h: HP): Who => {
  const sk = q(h.skin, 8), hu = q(h.hu, 6), ha = q(h.ha, 8), hp = q(h.hp % 1, 12);
  return { i: 1, okey: `h|${sk}|${hu}|${ha}|${hp}`, o: { ...HEROI, skin: skinCol(sk), hairUp: hu, hairA: ha, hairPh: hp } };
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
/** reactor monitor 800 x 500: temperature bar with a shaking needle */
const fxReactor = (p: Pen, temp: number, b: number) => {
  const g = p.g; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillStyle = INK; g.beginPath(); g.roundRect(8, 8, 784, 484, 40); g.fill();
  g.fillStyle = "#12060a"; g.beginPath(); g.roundRect(26, 26, 748, 448, 30); g.fill();
  g.fillStyle = b ? "#ff3b30" : "#ffb02e"; g.font = "900 46px Inter, Arial"; g.fillText(temp > 0.6 ? "PERIGO: NÚCLEO" : "NÚCLEO DO REATOR", 400, 72);
  g.fillStyle = "#2a1015"; g.beginPath(); g.roundRect(80, 130, 100, 320, 20); g.fill();
  const hgt = 300 * temp, col = temp < 0.4 ? "#ffd23a" : temp < 0.7 ? "#ff8a2a" : "#ff3b30";
  g.fillStyle = col; g.beginPath(); g.roundRect(88, 442 - hgt, 84, hgt, 14); g.fill();
  g.fillStyle = "#ffffff"; for (let i = 0; i < 6; i++) g.fillRect(180, 140 + i * 56, 26, 6);
  g.fillStyle = col; g.font = `900 ${150}px Inter, Arial`; g.fillText(`${Math.round(900 + 3100 * temp)}`, 520, 250);
  g.fillStyle = "#e8f6ff"; g.font = "900 60px Inter, Arial"; g.fillText("°C", 700, 190);
  g.strokeStyle = col; g.lineWidth = 8; g.beginPath();
  for (let i = 0; i <= 30; i++) { const x = 270 + i * 16, y = 410 - 80 * temp - 18 * Math.sin(i * 0.9 + temp * 20) * temp; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
};
/** frightened engineer robot, 400 x 640: wide eyes, zig-zag mouth, trembling hands (j) */
const fxEngineer = (p: Pen, blink: number, j: number) => {
  p.ell(200, 585, 120, 36, "#2a2d3a", 10);
  p.poly([[110, 300], [290, 300], [310, 540], [90, 540]], "#e9c9a0", 12);
  p.poly([[130, 330], [270, 330], [275, 400], [125, 400]], "#c9a070", 0);
  p.ell(200, 470, 22, 22, "#ff4a3a", 8);
  p.stroke([[110, 340], [60 + 4 * j, 250 - 3 * j]], 16, INK); p.stroke([[110, 340], [60 + 4 * j, 250 - 3 * j]], 9, "#e9c9a0");
  p.stroke([[290, 340], [340 - 4 * j, 250 + 3 * j]], 16, INK); p.stroke([[290, 340], [340 - 4 * j, 250 + 3 * j]], 9, "#e9c9a0");
  p.dot(60 + 4 * j, 250 - 3 * j, 20, INK); p.dot(340 - 4 * j, 250 + 3 * j, 20, INK);
  p.ell(200, 220, 150, 130, "#f2dcc0", 12);
  p.ell(200, 225, 118, 92, "#10131c", 8);
  const eh = blink ? 4 : 34;
  p.ell(150, 215, 26, eh, "#ffffff", 0); p.ell(250, 215, 26, eh, "#ffffff", 0); if (!blink) { p.dot(150 + 3 * j, 218, 6, INK); p.dot(250 - 3 * j, 218, 6, INK); }
  p.stroke([[130, 170], [170, 160]], 8, "#ff9a3a"); p.stroke([[270, 170], [230, 160]], 8, "#ff9a3a");
  p.stroke([[150, 272], [175, 258], [200, 280], [225, 258], [250, 272]], 9, "#ff6a5a");
  p.stroke([[200, 92], [200, 40]], 12, INK); p.ell(200, 34, 18, 18, "#ff4a3a", 8);
};
/** pedestal valve wheel, 600 x 900 (rot rad) */
const fxWheel = (p: Pen, rot: number) => {
  const g = p.g, cx = 300, cy = 300, R = 250;
  p.stroke([[cx, cy], [cx, 860]], 54, INK); p.stroke([[cx, cy], [cx, 860]], 36, "#7d848c");
  p.ell(cx, 870, 150, 36, "#4a5062", 10);
  g.save(); g.translate(cx, cy); g.rotate(rot);
  g.lineCap = "round"; g.strokeStyle = INK; g.lineWidth = 56; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.stroke();
  g.strokeStyle = "#ffb02e"; g.lineWidth = 34; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.stroke();
  for (let i = 0; i < 6; i++) { const a = (i * TAU) / 6 + 0.3; g.strokeStyle = INK; g.lineWidth = 34; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * R, Math.sin(a) * R); g.stroke();
    g.strokeStyle = "#ffb02e"; g.lineWidth = 18; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * R, Math.sin(a) * R); g.stroke(); }
  g.restore();
  p.ell(cx, cy, 52, 52, "#ffd23a", 12);
};
/** the water ball outline: ink ring + white glints, 1200 x 1200, drawn at radius 540 */
const fxBallRing = (p: Pen, sq: number) => {
  const g = p.g; g.lineCap = "round";
  g.strokeStyle = "rgba(20,60,110,.85)"; g.lineWidth = 22; g.beginPath(); g.ellipse(600, 600, 560 * (1 + sq), 560 * (1 - sq), 0, 0, TAU); g.stroke();
  g.strokeStyle = "rgba(230,250,255,.95)"; g.lineWidth = 12; g.beginPath(); g.ellipse(600, 600, 540 * (1 + sq), 540 * (1 - sq), 0, 0, TAU); g.stroke();
  g.strokeStyle = "#ffffff"; g.lineWidth = 26; g.beginPath(); g.arc(600, 600, 450, Math.PI * 1.08, Math.PI * 1.34); g.stroke();
  g.lineWidth = 14; g.beginPath(); g.arc(600, 600, 450, Math.PI * 1.4, Math.PI * 1.46); g.stroke();
};
const fxText = (p: Pen, txt: string, col: string) => {
  const g = p.g; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "900 190px Inter, Arial"; g.lineWidth = 34; g.strokeStyle = INK; g.lineJoin = "round"; g.strokeText(txt, 400, 140); g.fillStyle = col; g.fillText(txt, 400, 140);
};
const fxAst = (p: Pen) => {
  p.poly([[260, 40], [380, 10], [390, 190], [250, 190]], "rgba(255,150,40,.0)", 0);
  for (let i = 0; i < 4; i++) p.stroke([[300 - i * 8, 100 + (i - 1.5) * 24], [30, 100 + (i - 1.5) * 50]], 18 - 3 * i, i % 2 ? "#ffd23a" : "#ff7a2a");
  p.poly([[300, 60], [350, 40], [392, 80], [380, 130], [330, 150], [290, 110]], "#6a5a58", 10);
  p.ell(335, 90, 12, 10, "#4a3c3a", 4);
};
const fxZzz = (p: Pen, u: number) => { const g = p.g; g.fillStyle = "#e8f6ff"; g.strokeStyle = INK; g.lineWidth = 10; g.textAlign = "center"; g.textBaseline = "middle";
  [[60, 220, 70], [130, 140, 96], [210, 50, 120]].forEach(([x, y, s], i) => { g.font = `900 ${s}px Inter, Arial`; g.globalAlpha = 0.5 + 0.5 * Math.sin(u * 6 + i); g.strokeText("Z", x, y); g.fillText("Z", x, y); }); g.globalAlpha = 1; };

const cardAt = (out: Stage, key: string, cw: number, ch: number, draw: (p: Pen) => void, x: number, y: number, z: number, w: number, h: number, extra: Partial<FxPlace> = {}) =>
  fxAt(out, key, cw, ch, draw, x, y, z, w, h, extra.rot ?? 0, extra);
const ripple = (out: Stage, t: number, t0: number, p: V3, s = 1.1) => { if (t < t0 || t > t0 + 0.6) return; const u = q((t - t0) / 0.6, 20); cardAt(out, `ring${u}`, 600, 600, (pp) => fxRing(pp, u), p[0], p[1], p[2], s, s, { soft: true }); };
const dropsAt = (out: Stage, t: number, t0: number, p: V3, s = 1.2, dur = 0.6) => { if (t < t0 || t > t0 + dur) return; const u = q((t - t0) / dur, 20); cardAt(out, `drops${u}`, 400, 400, (pp) => fxDrops(pp, u), p[0], p[1], p[2], s, s); };
const sparksAt = (out: Stage, t: number, t0: number, p: V3, s = 0.9, dur = 0.3) => { if (t < t0 || t > t0 + dur) return; const u = q((t - t0) / dur, 20); cardAt(out, `spk${u}`, 400, 400, (pp) => fxSparks(pp, u), p[0], p[1], p[2], s, s); };
const sweatAt = (out: Stage, t: number, p: V3, s = 0.5) => { const u = q((t * 1.7) % 1, 12); cardAt(out, `sw${u}`, 300, 300, (pp) => fxSweat(pp, u), p[0], p[1], p[2], s, s); };
const bubblesAt = (out: Stage, t: number, p: V3, seed: number, s = 0.8) => { const u = q((t * 0.9) % 1, 20); cardAt(out, `bub${u}|${seed}`, 300, 600, (pp) => fxBubbles(pp, u, seed), p[0], p[1], p[2], s * 0.5, s, { soft: true }); };

// ---- the hero ----
const heroPose = (t: number): HP => {
  const c = [...HERO_C(t)] as V3;
  const P: HP = { c, roll: 0, expr: "grin", skin: 0, hu: 0, ha: 0, hp: t * 0.5 };
  const legsKick = (f: number, a = 0.15) => [a * osc(t, f), 1.2 + a * osc(t, f * 1.3, 0.2), -a * osc(t, f * 0.9, 0.3), 1.2 + a * osc(t, f * 1.1, 0.6)] as [number, number, number, number];
  // swimming crawl
  if (t < 2.0) {
    const ph = t * 1.5, arm = (o: number): [number, number] => { const s = (1 + Math.cos(TAU * (ph + o))) / 2; return [0.2 + 0.25 * (1 - s), lerp(1.0, -1.25, s)]; };
    const a = arm(0), b = arm(0.5);
    P.roll = -Math.PI / 2 + 0.08 * osc(t, 1.5); P.hands = [a[0], a[1], b[0], b[1]];
    P.legs = [0.04, 1.3 + 0.14 * osc(t, 3), -0.04, 1.3 + 0.14 * osc(t, 3, 0.5)]; P.look = 0.7 * osc(t, 0.75); P.expr = "grin";
    return P;
  }
  const u2 = t - 2.0;
  P.hu = t < W.GOLPE ? sm(t, 2.0, 4.0) * (t < 32.48 ? 1 : 1 - sm(t, 32.48, 32.75)) : 0.35 * (1 - sm(t, W.GOLPE, IMPACT_T + 0.1));
  // 2.0: freeze + squash and stretch, then the head comes up
  if (t < 3.9) P.roll = lerp(-Math.PI / 2, -0.15, easeOut(u2 / 1.1)) + 0.1 * Math.sin(u2 * 9) * Math.exp(-u2 * 2);
  else if (t < 10.0) P.roll = -0.15 + TAU * smooth((t - 3.9) / 6.1);
  else P.roll = -0.12 + 0.06 * osc(t, 0.45);
  if (u2 < 0.16) { P.sx = lerp(1.2, 1, u2 / 0.16); P.sy = lerp(0.84, 1, u2 / 0.16); }
  P.legs = legsKick(t < 6.4 && t > 3.9 ? 4 : 1.6, t < 6.4 && t > 3.9 ? 0.32 : 0.18);
  if (t < 3.9) P.hands = [0.75 + 0.2 * osc(t, 2.5), -0.1 + 0.2 * osc(t, 2.0), 0.75 + 0.2 * osc(t, 2.5, 0.5), -0.1 + 0.2 * osc(t, 2.0, 0.5)];
  else if (t < 5.2) P.hands = [1.15, -0.35 + 0.15 * osc(t, 1.2), 1.15, -0.35 + 0.15 * osc(t, 1.2, 0.5)];
  else if (t < 6.4) P.hands = [0.9, -0.3, 1.5, -0.05]; // right hand points at the rising water
  else if (t < 10.7) P.hands = [0.8 + 0.3 * osc(t, 0.7), 0.1 + 0.5 * osc(t, 0.7), 0.8 + 0.3 * osc(t, 0.7, 0.5), 0.1 + 0.5 * osc(t, 0.7, 0.5)];
  P.expr = t < 2.72 ? "shock" : t < 5.2 ? "panic" : t < 6.4 ? "gasp" : "panic";
  P.look = 0.8 * osc(t, 0.5);
  if (t >= 6.4) P.ha = -P.roll * 0.8 + 0.4 * osc(t, 0.3);
  else P.ha = -P.roll * 0.8;
  // trapped
  if (t >= 10.72) {
    P.hands = undefined; P.legs = legsKick(0.9, 0.12);
    if (t < 11.6) { const k = sm(t, 10.72, 10.86), hit = 0.1 * Math.max(0, Math.sin((t - 10.88) * 40)) * (t < 11.2 ? 1 : 0); P.hands = [0.3, 0.3, lerp(0.4, 1.0, k) + hit, lerp(0.4, -0.75, k)]; P.expr = "scream"; P.tilt = -6; }
    else if (t < 12.4) { const k = sm(t, 11.5, 11.72); P.hands = [0.3, 0.3, lerp(0.8, 1.55, k), lerp(0.2, 0.0, k)]; P.expr = "grit"; P.tilt = 6 * k; P.sx = 1 + 0.08 * Math.exp(-(t - 11.75) * 8) * (t > 11.75 ? 1 : 0); }
    else if (t < 12.72) { const k = sm(t, 12.3, 12.4); P.legs = [0.1, 1.15, lerp(0.3, 1.1, k), lerp(1.2, 0.85, k)]; P.expr = "scream"; P.tilt = -8 * k; P.hands = [0.5, 0.2, 0.6, 0.2]; }
    else if (t < 14.3) {
      const r = sm(t, 12.72, 13.6), slip = sm(t, 13.85, 14.2);
      P.c[0] = HX(t); P.roll = -0.35 * r + 0.4 * slip; P.look = 1;
      P.hands = [0.5, 0.2, lerp(0.8, 1.6, r) - 1.0 * slip, lerp(0.2, -0.1, r) + 0.8 * slip]; P.expr = "panic"; P.tilt = -10 * r + 18 * slip;
      P.legs = legsKick(2.5, 0.25);
    } else {
      P.c[0] = HX(t); P.c[1] += 0.12 * osc(t, 0.3);
      P.roll = 0.1 * osc(t, 0.3);
    }
    if (t >= 14.3 && t < 15.44) { P.expr = "puff"; P.hands = [0.3, 0.5, 0.3, 0.5]; P.sy = 1 + 0.04 * osc(t, 3); P.sx = 1 - 0.02 * osc(t, 3); P.legs = legsKick(0.6, 0.08); }
    else if (t >= 15.44 && t < 16.64) { P.expr = "gasp"; P.hands = [0.12, -0.12, 0.12, -0.12]; P.headTilt = -8 + 5 * osc(t, 3); P.legs = legsKick(2.2, 0.2); }
    else if (t >= 16.64 && t < 18.64) {
      const s = (t - 16.64) * 0.35; // slow motion
      P.roll = 0.3 * Math.sin(s * 2.4); P.c[1] += 0.25 * Math.sin(s * 2.4 + 1); P.c[0] = HX(t) + 0.3 * Math.sin(s * 1.6);
      P.hands = [0.9 + 0.5 * Math.sin(s * 5), 0.1 + 0.8 * Math.sin(s * 5), 0.9 + 0.5 * Math.sin(s * 5 + 3), 0.1 + 0.8 * Math.sin(s * 5 + 3)];
      P.legs = [0.2 * Math.sin(s * 6), 1.15 + 0.15 * Math.sin(s * 6), -0.2 * Math.sin(s * 6 + 2), 1.15 + 0.15 * Math.sin(s * 6 + 2)]; P.expr = t < 17.6 ? "plead" : "pained"; P.hp = s * 0.6;
    } else if (t >= 18.64 && t < 31.6) {
      P.expr = t > 30.0 && t < 31.55 ? "nervous" : Math.floor(t * 0.8) % 2 ? "plead" : "panic";
      P.look = 1.2 * osc(t, 0.6); P.hands = t > 19.3 && t < 19.6 ? [0.9, 0.2, 1.4, -0.2] : [0.15 + 0.1 * osc(t, 0.5), -0.1, 0.15, -0.1 + 0.1 * osc(t, 0.5)];
      P.legs = legsKick(0.7, 0.12); P.roll = 0.12 * osc(t, 0.25);
      if (t > 30.8 && t < 31.1) P.headTilt = 9 * Math.sin(((t - 30.8) / 0.3) * Math.PI); // gulp
    } else if (t >= 31.6 && t < W.GOLPE) {
      P.expr = t < 32.48 ? "panic" : "gasp"; P.hands = [0.5, -0.3, 0.5, -0.3]; P.sy = t > 32.48 ? 1 + 0.05 * Math.sin((t - 32.48) * 30) * Math.exp(-(t - 32.48) * 4) : 1;
      if (t > 32.48) P.c[1] -= 0.25 * sm(t, 32.48, 33.04);
    }
    P.skin = t < 14.3 ? 0 : t < 15.44 ? sm(t, 14.3, 15.44) : t < 20.5 ? 1 + sm(t, 15.44, 20.5) : 2;
    P.ha = -P.roll * 0.8 + 0.4 * osc(t, 0.3);
  }
  // gravity is back: fall, squash, bounce, slide, cough, shake, determination
  if (t >= W.GOLPE) {
    const tau = t - FALL_T0, a = tau / (IMPACT_T - FALL_T0);
    P.skin = 2 * (1 - sm(t, 33.8, 35.8));
    P.ha = 0; P.look = 0;
    if (t < IMPACT_T) {
      P.c = [0.15 * a, lerp(SPH[1] - 0.25, 0.28, a * a), 1.7 + 0.3 * a]; P.roll = -0.1 - 4.612 * a ** 1.2; P.hands = [0.8, -0.9, 0.8, -0.9]; P.legs = legsKick(5, 0.3); P.expr = "scream"; P.sy = 1 + 0.12 * a; P.sx = 1 - 0.06 * a;
    } else {
      const k = t - IMPACT_T;
      P.roll = -4.712; P.c = [0.15 + 0.9 * sm(k, 0, 1.3), 0.28 + 0.75 * Math.abs(Math.sin(Math.min(k, 0.55) / 0.55 * Math.PI)) * Math.exp(-k * 3) , 2.0];
      if (k < 0.18) { P.sx = lerp(1.5, 1, k / 0.18); P.sy = lerp(0.5, 1, k / 0.18); } else P.sy = 1 + 0.03 * osc(t, 3);
      P.expr = k < 0.18 ? "pained" : "pained"; P.hands = [0.9, -0.5 + 0.4 * osc(t, 2), 0.9, -0.5]; P.legs = legsKick(2, 0.15); P.skin = 2 * (1 - sm(t, 33.8, 35.8));
      if (t >= 34.9) { // gets up: roll to 0, hunched, hands on the knees, coughing
        const r = sm(t, 34.9, 35.45);
        P.roll = lerp(-4.712, -6.283, r); P.c = [lerp(1.05, 0.9, r), lerp(0.28, 0.78, r), 2.0]; P.tilt = 30 * r; P.hands = [lerp(0.9, 0.25, r), lerp(-0.5, 1.55, r), lerp(0.9, 0.25, r), lerp(-0.5, 1.55, r)];
        P.legs = undefined; P.expr = "pained"; P.headTilt = 8 * osc(t, 3.5) * r; P.sy = 1 + 0.035 * osc(t, 3.5); P.look = 0;
        if (t >= W.VOCE - 0.1) { const s = (t - W.VOCE) / 0.5; P.tilt = 30 * (1 - sm(t, 35.9, 36.2)); P.headTilt = (t < 36.4 ? 16 * Math.sin(t * 50) * Math.exp(-Math.max(0, s) * 2.5) : 0); P.expr = t < 36.1 ? "pained" : "grit"; P.hands = t < 36.0 ? [0.25, 1.55 - 0.9 * sm(t, 35.9, 36.0), 0.25, 1.55 - 0.9 * sm(t, 35.9, 36.0)] : [0.4, 0.55, 0.4, 0.55]; P.look = t > 36.1 ? 1 : 0; }
      }
    }
  }
  return P;
};
// ---- ordinary hall extras ----
const lifeguard = (cam: CamInfo, out: Stage, t: number) => {
  const who = wh(7, SALVA, "salva"), rise = t < 2 ? 0 : t < W.GOLPE ? sm(t, 2.0, 4.5) : 1 - sm(t, W.GOLPE, IMPACT_T);
  const c: V3 = [CHAIR[0] + 0.15 * osc(t, 0.3) * rise, 2.62 + 0.75 * rise + 0.12 * osc(t, 0.4) * rise, CHAIR[2] + 0.25];
  const gz = t < 2 ? { expr: "smile" as Expr, hands: [0.3, 0.4, 0.3, 0.4] as [number, number, number, number], legs: [0.1, 0.95, -0.1, 0.95] as [number, number, number, number] }
    : { expr: (t < 5 ? "scream" : "gasp") as Expr, hands: [0.55 + 0.1 * osc(t, 3), 0.3, 0.55 + 0.1 * osc(t, 3, 0.4), 0.3] as [number, number, number, number], legs: [0.12 + 0.1 * osc(t, 2), 1.05, -0.12 + 0.1 * osc(t, 2.4), 1.05] as [number, number, number, number] };
  putC(cam, out, who, c, t, { ...gz, noBlob: true, tilt: rise * 8 * osc(t, 0.4), roll: 0.12 * rise * osc(t, 0.3) });
};
const hallHero = (cam: CamInfo, out: Stage, t: number) => {
  const hp = heroPose(t);
  putC(cam, out, heroWho(hp), hp.c, t, { ...hp, noBlob: t < IMPACT_T + 0.2 || t > 35.2 && t < 40 && false });
  if (t >= IMPACT_T + 0.2) blob(out, hp.c[0], 0, hp.c[2], 1);
  return hp;
};
const hallFx = (cam: CamInfo, out: Stage, t: number, hp: HP) => {
  const c = hp.c;
  if (t < 2.0) { const ph = t * 1.5; for (const o of [0, 0.5]) { const k = (ph + o) % 1; if (k < 0.3) cardAt(out, `spl${q(k / 0.3, 8)}`, 800, 800, (pp) => fxSplash(pp, q(k / 0.3, 8)), c[0] + 0.9, 0.35, 0.7, 0.9, 0.9); } }
  // ripples on the sphere skin
  const rp = (side: number, hx: number, hy: number) => handW(cam, c, hp.roll ?? 0, side, hx, hy);
  if (t > 10.7 && t < 20) {
    const r1 = rp(1, 1.0, -0.75), r2 = rp(1, 1.55, 0.0), rr = rp(1, 1.6, -0.1);
    ripple(out, t, 10.88, [r1[0], r1[1], 3.1], 1.5); ripple(out, t, 11.05, [r1[0], r1[1], 3.1], 1.1); ripple(out, t, 11.75, [r2[0], r2[1], 3.1], 1.7);
    ripple(out, t, 12.35, [c[0] + 0.9, c[1] - 0.8, 3.0], 1.6); ripple(out, t, 13.9, [rr[0] + 0.5, rr[1], 3.0], 1.6); ripple(out, t, 15.5, [c[0], c[1] + 0.1, 3.1], 1.0); ripple(out, t, 19.4, [c[0] - 0.8, c[1], 3.1], 1.2);
    if (t > 14.56 && t < 15.5) bubblesAt(out, t, [c[0], c[1] + 0.85, c[2] + 0.2], 3, 1.5);
    if (t > 15.6 && t < 17.0) bubblesAt(out, t, [c[0] + 0.1, c[1] + 0.8, c[2] + 0.2], 5, 1.2);
    if (t > 17.2 && t < 18.4) bubblesAt(out, t, [c[0] - 0.1, c[1] + 0.8, c[2] + 0.2], 7, 1.0);
  }
  if (t > 11.7 && t < 12.5) sweatAt(out, t, [c[0] + 0.1, c[1] + 0.9, c[2] + 0.3], 0.9);
  if (t > 30.0 && t < 31.5) sweatAt(out, t, [c[0] + 0.1, c[1] + 0.9, c[2] + 0.3], 1.0);
  if (t > 5.2 && t < 33) bubblesAt(out, t + 3, [c[0] + 0.5, c[1] + 0.5, c[2] + 0.4], 11, 0.7);
  if (t >= 35.0 && t < 36.4) { const f2 = (t < 35.88) ? 35.0 : 35.9; dropsAt(out, t, 35.4, [c[0] + 0.4, 1.0, c[2] + 0.3], 1.0, 0.5); dropsAt(out, t, 35.7, [c[0] - 0.4, 1.0, c[2] + 0.3], 1.0, 0.5); dropsAt(out, t, 36.0, [c[0], 1.5, c[2] + 0.4], 1.6, 0.5); if (f2 < 0) return; }
  if (t >= W.GOLPE && t < 33.6) dropsAt(out, t, 33.04, [c[0], c[1], c[2]], 2.4, 0.5);
  if (t >= IMPACT_T && t < IMPACT_T + 1.1) {
    const u = q((t - IMPACT_T) / 1.1, 24);
    for (const [dx, dz, sz] of [[-2.0, 1.2, 1.6], [0, 1.0, 2.2], [2.0, 1.2, 1.6], [-1.0, 2.2, 1.3], [1.1, 2.3, 1.3]] as const) cardAt(out, `fl${u}|${sz}`, 800, 800, (pp) => fxSplash(pp, u), dx, sz * 0.38, dz + 1.6, sz, sz);
  }
};

// ---- the corridor passengers (18.6-22: zero-g panic) ----
const corridorShot = (cam: CamInfo, out: Stage, t: number) => {
  const x = CX;
  const a = wh(11, PASSAGEIROS[0], "p0"), b = wh(12, PASSAGEIROS[1], "p1"), c = wh(13, PASSAGEIROS[2], "p2"), d = wh(14, PASSAGEIROS[3], "p3");
  const u = t - 18.6;
  // runner: big floaty hops toward us, arms flailing
  const hop = Math.abs(Math.sin(u * 4.2)) * 0.9;
  putC(cam, out, a, [x - 0.75, 0.84 + hop, -5 + 5.5 * smooth(u / 1.6)], t, { mode: "march", phase: (u * 1.6) % 1, expr: "scream", tilt: 6, lift: 90 });
  // stumbler: trips and tumbles forward
  putC(cam, out, b, [x + 0.7, 0.9 + 0.5 * Math.max(0, Math.sin(u * 2.4)), -3.5 + 2.5 * smooth(u / 1.6)], t, { expr: "gasp", roll: -0.9 * sm(t, 18.9, 19.6), hands: [0.9, -0.6 + 0.3 * osc(t, 3), 0.9, -0.5 + 0.3 * osc(t, 3, 0.4)], legs: [0.3 * osc(t, 3), 1.2, 0.3 * osc(t, 3, 0.5), 1.2], noBlob: true, tilt: 14 * osc(t, 1.5) });
  // floater near the ceiling, pointing up
  putC(cam, out, c, [x - 0.3, 2.3 + 0.2 * osc(t, 0.5), -6.5], t, { expr: "panic", roll: 0.5 * osc(t, 0.3) - 0.3, hands: [0.4, 0.3, 0.9, -1.0], legs: [0.1 * osc(t, 1.4), 1.2, -0.1, 1.2 + 0.1 * osc(t, 1.3)], noBlob: true });
  // covers the mouth, far
  putC(cam, out, d, [x + 0.9, 0.84, -9], t, { expr: "gasp", hands: [0.15, -0.5, 0.15, -0.5], tilt: 4 * osc(t, 2), noBlob: false });
  const e = wh(15, { ...PASSAGEIROS[2], jacket: "#3fb5c8" }, "p4");
  putC(cam, out, e, [x - 1.0, 1.9 + 0.2 * osc(t, 0.6), -12], t, { expr: "scream", roll: 1.2 * osc(t, 0.2), hands: [1.0, -0.8, 1.0, -0.8], legs: legsF(t), noBlob: true, scale: 0.9 });
  sparksAt(out, t, 19.3, [x + 1.2, 2.6, -7], 1.0, 0.3); sparksAt(out, t, 19.9, [x - 1.2, 2.4, -10], 1.0, 0.3);
};
const legsF = (t: number): [number, number, number, number] => [0.3 * osc(t, 2), 1.15, -0.3 * osc(t, 2.3), 1.15];

// ---- reactor ----
const temp = (t: number) => clamp01((t - 22.2) / 8.4) ** 1.4;
const reactorShot = (id: number, cam: CamInfo, out: Stage, t: number) => {
  const T0 = temp(t), bl = Math.floor(t * 4) % 2;
  const wob = T0 * 0.03 * Math.sin(t * 40);
  // monitor + a second one on the back wall
  cardAt(out, `rs${q(T0, 40)}|${bl}`, 800, 500, (p) => fxReactor(p, q(T0, 40), bl), RX + 0.1, 1.85, -4.5, 2.5, 1.56);
  // engineer robot
  const j = q(osc(t, 9), 4), blk = Math.floor(t * 1.3) % 6 === 0 ? 1 : 0;
  cardAt(out, `eng${blk}|${j}`, 400, 640, (p) => fxEngineer(p, blk, j), RX - 1.6 + wob, 0.82 + 0.02 * osc(t, 7), -3.9, 1.0, 1.6);
  blob(out, RX - 1.6, 0, -3.9, 0.9);
  sweatAt(out, t, [RX - 1.6, 1.85, -3.8], 0.7);
  if (id >= 14 && t > W.IMPACTO) { sparksAt(out, t, 25.3, [RX + 1.2, 3.0, -9.6], 3.0, 0.4); sparksAt(out, t, 25.55, [RX - 1.0, 2.6, -9.6], 2.2, 0.4); sparksAt(out, t, 26.2, [RX + 1.6, 1.0, -4.5], 1.2, 0.3); }
  if (t > 25.3) { const u = q((t * 0.7) % 1, 20); cardAt(out, `smk${u}`, 400, 400, (p) => fxSmoke(p, u), RX + 1.0, 1.8, -4.6, 2.6, 2.6, { soft: true }); }
  if (t > 25.0 && t < 25.9) { const u = (t - 25.0) / 0.9; cardAt(out, "ast", 400, 200, fxAst, RX + 5 - 6 * u, 6 - 3 * u, -11.5, 4, 2, { rot: 0.4 }); }
  // captain
  const cap = wh(21, CAPITAO, "cap"), sh = t > 25.9;
  putC(cam, out, cap, [RX + 1.9 + wob, 0.84, -4.9], t, { expr: sh ? "scream" : "panic", hands: sh ? [1.3, -0.2, 0.45, -1.0 + 0.1 * osc(t, 8)] : [0.3, 0.3, 0.3, 0.3], tilt: sh ? 6 * osc(t, 6) : 0, headTilt: sh ? 6 * osc(t, 9) : 0, legs: undefined, mode: "stand", facing: -1 });
  if (sh) sweatAt(out, t, [RX + 1.9, 1.95, -4.8], 0.8);
  if (id === 15) { sparksAt(out, t, 26.8, [RX + 2.6, 2.2, -4.6], 1.2, 0.3); sparksAt(out, t, 27.4, [RX + 0.8, 2.6, -4.7], 1.2, 0.3); sparksAt(out, t, 28.0, [RX + 2.2, 1.4, -4.6], 1.2, 0.3); }
};
const bayShot = (cam: CamInfo, out: Stage, t: number) => {
  for (let k = 0; k < 8; k++) for (let ti = 0; ti < 3; ti++) {
    const restless = k === 3 && ti === 1, who = wh(30 + ((k + ti) % 4), DORMENTES[(k + ti * 2) % 4], "bd" + ((k + ti * 2) % 4));
    putC(cam, out, who, [PBX - 2.95 + (restless ? 0.04 * osc(t, 6) : 0), 0.7 + ti * 1.5, -k * 2.6 + 2], t, { roll: Math.PI / 2 + (restless ? 0.12 * osc(t, 2.5) : 0), blink: restless ? undefined : 1, expr: restless ? "nervous" : "neutral", noBlob: true, scale: 0.8, hands: restless ? [0.3, 0.4 + 0.3 * osc(t, 2), 0.3, 0.4] : undefined }, [], );
  }
  if (t > W.CINCO) { const k = life(t, W.CINCO - 0.05, 31.0); if (k > 0.02) cardAt(out, "cnt", 800, 280, (p) => fxText(p, "5000", "#ffd23a"), PBX - 2.2, 4.6, -4, 2.6 * k, 0.9 * k); }
  { const u = q((t * 0.5) % 1, 12); cardAt(out, `zz${u}`, 300, 300, (p) => fxZzz(p, u), PBX - 3.4, 2.7, -6.9, 0.8, 0.8); }
};

// ---- the run (side) and the gantry ----
const runShot = (id: number, cam: CamInfo, out: Stage, t: number) => {
  const z = RUN.z(t), u = t - 36.24, stop = t > 37.85, phase = (u * 2.8) % 1;
  const jump = (t0: number, h = 0.7) => (t > t0 && t < t0 + 0.5 ? h * Math.sin(((t - t0) / 0.5) * Math.PI) : 0);
  const y = jump(36.95, 0.75) + jump(37.6, 0.5);
  const slip = t > 36.45 && t < 36.75 ? Math.sin(((t - 36.45) / 0.3) * Math.PI) : 0;
  const hp = heroPose(35.0); // wet look: skin back to normal, hair flat
  const who = heroWho({ ...hp, skin: 0, hu: 0, ha: 0, hp: 0 } as HP);
  const dir: [number, number] = [0, -1];
  const mirror = dir[0] * cam.right.x + dir[1] * cam.right.z < 0;
  const pl = person(cam, who, CX, y, z, { side: true, mirror }, {}, { mode: "march", phase: stop ? 0 : phase, expr: slip > 0.2 ? "scream" : "grit", stride: stop ? 0.3 : 1.25, stomp: 1.6, blink: lidAt(t, 1) });
  if (slip) pl.roll = (mirror ? 1 : -1) * 0.55 * slip;
  pl.sy = 1 - 0.06 * Math.abs(osc(t, 2.8)); pl.sx = 1 + 0.04 * Math.abs(osc(t, 2.8));
  if (stop) { pl.sx = 1.0; }
  out.places.push(pl);
  blob(out, CX, 0, z);
  if (!stop || t < 38.1) { const k = q((t * 3.2) % 1, 8); cardAt(out, `splr${k}`, 800, 800, (pp) => fxSplash(pp, k), CX + 0.1, 0.2, z + 0.6, 1.3, 1.3); }
  if (slip > 0.1) puff(out, t, 36.5, CX, 0.25, z + 0.2, 1.3, 0.5);
  sparksAt(out, t, 37.05, [CX + 1.4, 1.5, z - 2.5], 1.4, 0.35); sparksAt(out, t, 37.5, [CX - 1.4, 2.2, z - 2.5], 1.4, 0.35);
  if (id === 22 && t > 37.3) puff(out, t, 37.3, CX, 0.2, z, 1.0, 0.5);
};
export const wheelRot = (t: number) => { const u = clamp01((t - 38.72) / 1.5); return 3.8 * u * u + 0.5 * Math.sin(u * 12) * (1 - u) + (t > 40.0 ? 0.2 * (t - 40.0) : 0); };
const gantryShot = (id: number, cam: CamInfo, out: Stage, t: number) => {
  const hp = heroPose(35.0);
  const vac = sm(t, 40.0, 40.35) * (t < 41.1 ? 1 : 0.6);
  const rot = wheelRot(t), c: V3 = [GX - 0.1 + 0.1 * vac, 0.84, -3.4], R = 0.3, WC: V3 = [GX - 0.1, 0.85, -3.2];
  const ang = (n: number) => rot + (n * Math.PI);
  const hand = (side: number, n: number): [number, number] => { const a = ang(n), hx = WC[0] - c[0] + R * Math.cos(a), hy = WC[1] + R * Math.sin(a); return [side * (hx - side * 0.16) / HH_M * 1, (0.3 + 0.84 - hy) / HH_M]; };
  const [lx, ly] = hand(-1, 0.75), [rx, ry] = hand(1, 1.75);
  const reach = t < 38.72 ? sm(t, 38.4, 38.72) : 1;
  const effort = t > 38.72 && t < 40.0 ? 1 : 0;
  let expr: Expr = t < 38.72 ? "gasp" : t < 40.0 ? "grit" : t < 41.1 ? "panic" : "grit";
  let hands: [number, number, number, number] = [lerp(0.5, lx, reach), lerp(0.4, ly, reach), lerp(0.5, rx, reach), lerp(0.4, ry, reach)];
  if (t >= 40.0 && t < 41.1) hands = [lx, ly, 1.1 + 0.3 * osc(t, 7), -0.6 + 0.4 * osc(t, 8)]; // one hand on the latch, one flailing
  if (t >= 41.1) hands = [lx, ly, rx, ry];
  const who = heroWho({ ...hp, skin: 0, hu: t >= 40.0 && t < 41.2 ? 1 : 0, ha: 1.35 + 0.25 * osc(t, 6), hp: t * 3 } as HP);
  putC(cam, out, who, c, t, { expr, hands, tilt: (t >= 40 ? (t < 41.1 ? 14 * vac + 3 * osc(t, 12) : 0) : (10 + 3 * osc(t, 2)) * sm(t, 38.72, 39.1)), headTilt: effort ? 5 * osc(t, 3) * sm(t, 38.72, 39.1) : 6 * vac * osc(t, 10), look: 1, sy: 1 + 0.025 * osc(t, 2.2), sx: 1 - 0.01 * osc(t, 2.2) });
  cardAt(out, `wh${q(rot, 30)}`, 600, 900, (p) => fxWheel(p, q(rot, 30)), WC[0], 0.65, WC[2], 0.8, 1.2);
  if (t > 38.72 && t < 40.0) sweatAt(out, t, [c[0], 1.95, c[2]], 0.8);
  if (t > 38.72 && t < 40.0 && Math.floor(t * 5) % 3 === 0) sparksAt(out, t, Math.floor(t * 5) / 5, [WC[0] + 0.4, 0.2, WC[2] + 0.1], 0.4, 0.2);
  if (t >= 40.0 && t < 41.3) { const u = q((t * 2.6) % 1, 24); cardAt(out, `sp${u}`, 400, 800, (p) => fxSpeed(p, u), GX + 0.4, 1.6, -3.0, 4.0, 2.4, { soft: true, rot: Math.PI / 2 + 0.1 }); }
  if (id >= 24) { /* latch bar */ }
};

export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = ALL[id - 1];
  LNAME = s.light;
  findSun(cam, SUN);
  switch (s.place) {
    case "hall": { if (t < 33.1 || true) lifeguard(cam, out, t); const hp = hallHero(cam, out, t); hallFx(cam, out, t, hp);
      if (t >= 17.0 && t < 33.0) cardAt(out, "ballring", 1200, 1200, (p) => fxBallRing(p, q(ST.wob(t), 60)), SPH[0], SPH[1], SPH[2] - 1.0, 2 * SPH_R * 1.02, 2 * SPH_R * 1.02, { soft: false });
      else if (t >= 8.0 && t < 17.0) cardAt(out, "ballring", 1200, 1200, (p) => fxBallRing(p, q(ST.wob(t), 60)), SPH[0], SPH[1], SPH[2] - 1.0, 2 * SPH_R * 1.02, 2 * SPH_R * 1.02, { soft: false });
      break; }
    case "corridor": corridorShot(cam, out, t); break;
    case "reactor": reactorShot(id, cam, out, t); break;
    case "bay": bayShot(cam, out, t); break;
    case "run": case "run2": runShot(id, cam, out, t); break;
    case "gantry": gantryShot(id, cam, out, t); break;
  }
  return out;
};
export { FPS, INK };
