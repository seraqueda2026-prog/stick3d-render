// Our cast as lit flat sprites in the 3D world. Each frame every character asks for a drawing (a key + a draw call);
// the pool keeps one canvas per distinct drawing, so soldiers marching in step share canvases (7 head shapes x 4
// outfits). Characters are yaw-only billboards shaded by cardShade() (scene tint, bright floor, side gradient toward
// the sun, painted crescent in the drawing); standing ones get a soft multiply contact blob. Effects are unlit cards.
// Cards, effects and blobs live on the NOINK layer so the world ink pass never outlines their quads.
import * as THREE from "three";
import {
  Pen, bodyFront, bodySide, fxBurst, fxStars, fxShadow, fxContact, fxPuff, SKINS, INK,
  Outfit, Expr, FrontOpts, SideOpts, Prop,
} from "./toon";
import {
  FPS, SHOTS, V3, smooth, clamp01, HOOK_P, QUEUE_P, DEAD_X, deadZ, FALL_T, RICH_X, richZ, runZ, runX, walkZ, WALK_X, NEIGH, plazaZ, PLAZA_X,
} from "./story";
import { fxBubble, fxHeart, fxPlus, fxHonk, fxDigits } from "./props";
import { drawPuppet, Look, Pose } from "./puppet";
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
  scale?: number; mirror?: boolean; yaw?: number; geo?: "body" | "swing" | "pup"; roll?: number; size?: [number, number, number];
};
export type FxPlace = { key: string; cw: number; ch: number; draw: (p: Pen) => void; x: number; y: number; z: number; w: number; h: number; flat?: boolean; rot?: number; soft?: boolean };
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
let LNAME: "day" | "golden" = "day";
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
const CONTACT: Record<"day" | "golden", [number, number, number]> = { day: [0.2, 0.21, 0.33], golden: [0.24, 0.2, 0.33] };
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

// ---------------- our cast ("Tempo de Vida"): the channel's characters drawn by our own 2D puppet ----------------
export type Stage = { places: Place[]; fx: FxPlace[] };
const L2 = LEAD;
// the channel cast (looks copied from the main pack's style/cast.tsx + hero.ts), heights in metres
const DADO: Look = { skin: "#000", body: "#ff8a1c", outfit: "hoodie", head: "orb", pocket: true, pants: "#141c3f", sneaker: true };
const PIPA: Look = { skin: "#000", head: "orb", body: "#ff7eb6", dress: "#ff5fa8", orbHair: "ponytail", hairColor: "#8a4a22", scrunchie: "#ffe14a", shoe: "#ff3f8f" };
const MAE: Look = { skin: "#000", head: "orb", body: "#8e4fd6", dress: "#7a3cc4", orbHair: "bun", hairColor: "#7a4a2a", shoe: "#4a1f7a" };
const BETO: Look = { skin: "#000", head: "orb", body: "#2b303d", fire: true, cap: "#ffd23a", pants: "#1d2230", shoe: "#1b1b2a" };
const VO: Look = { skin: "#000", head: "orb", body: "#3fae5f", dress: "#2f9a52", orbHair: "curly", hairColor: "#d9dbe6", glasses: true, shoe: "#6a3e1e" };
const TUTA: Look = { skin: "#000", head: "orb", body: "#2a2e3a", outfit: "shirt", cap: "#ffd23a", capBack: true, pants: "#3a5ea8", sneaker: true };
const HH: Record<string, number> = { dado: 2.0, pipa: 1.7, tuta: 2.0, mae: 2.6, beto: 2.8, vo: 2.45 };
const XH = 2.55; // adult extras
const GREY: Look = { skin: "#000", head: "orb", body: "#6b6f7a", outfit: "shirt", cap: "#8c3b4a", pants: "#3b3f52", shoe: "#2a2a33" };
const RICH: Look = { skin: "#000", head: "orb", body: "#5b2c6f", outfit: "suit", tie: "#ffd23a", shirt: "#ffffff", pants: "#2a2433", shoe: "#1d1b22" };
const RICH2: Look = { skin: "#000", head: "orb", body: "#2f5f6a", outfit: "blazer", shirt: "#f1e4c6", pants: "#1d2230", shoe: "#1d1b22" };
const LADY = (v: number): Look => ({ skin: "#000", head: "orb", body: ["#e6a0b8", "#a8c8ea", "#f0d08a"][v % 3], dress: ["#c25a7a", "#5a8fc2", "#d9a441"][v % 3], orbHair: (["bun", "bob", "ponytail"] as const)[v % 3], hairColor: ["#d9b46a", "#5a3b2a", "#2a201a"][v % 3], shoe: "#4a3426", collar: "#ffd23a" });
const STRANGER: Look = { skin: "#000", head: "orb", body: "#2b2d3a", outfit: "leather", pants: "#1f2030", shoe: "#15141a" };
const COATS = ["#3f6fb5", "#5d7a3a", "#b5653f", "#2f5f6a", "#8c3b4a", "#6b6f7a", "#7a5a3a"];
const EXTRA = (v: number): Look => v % 4 === 3 ? { ...LADY(v), collar: undefined, body: COATS[(v + 2) % 7], dress: COATS[v % 7] }
  : { skin: "#000", head: "orb", body: COATS[v % 7], outfit: (["shirt", "hoodie", "blazer"] as const)[v % 3], shirt: "#eeeadf", cap: v % 3 === 0 ? ["#2f6f9a", "#c0353a", "#3a7a4a"][v % 3] : undefined, pants: v % 2 ? "#3b3f52" : "#4a4f5e", shoe: "#2a2a33" };
const EXTRAS = Array.from({ length: 14 }, (_, v) => EXTRA(v));

const fmtS = (sec: number) => { const s = Math.max(0, Math.ceil(sec - 1e-6)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60; return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`; };
const GREEN = "#3dff7a", REDC = "#ff4a4a", GOLDC = "#ffd23a";
export const heroSec = (t: number) => 255.3 - t + 10800 * smooth((t - 42.5) / 7.1);
type Watch = { k: number; txt: string; col: string } | null;
const heroWatch = (k: number, t: number): Watch => ({ k: q(k, 20), txt: fmtS(heroSec(t)), col: GREEN });
const MOOD: Record<string, Pose["mood"]> = { neutral: "deadpan", stern: "angry", nervous: "worry", shock: "shock", grin: "grin", laugh: "laugh", smile: "smile",
  smile_closed: "smile", relief: "smile", relief_open: "grin", dazed: "gulp", pained: "worry", whistle: "smile", lick: "smile" };
type Opt = { expr?: string; watch?: Watch; walk?: number; speed?: number; back?: boolean; talk?: number; armL?: [number, number]; nerv?: number; sweat?: number; tophat?: boolean; lookX?: number; tilt?: number };
const tierP = (d: number): [number, number] => d < 3.6 ? [1024, 1536] : d < 7.5 ? [640, 960] : d < 18 ? [320, 480] : [160, 240];
/** draw one of ours on a W x H card: puppet + (optional) glowing wrist display + top hat */
const drawCard = (g: CanvasRenderingContext2D, W: number, H: number, look: Look, pose: Pose, o: Opt) => {
  drawPuppet(g, W, H, look, pose);
  const S = W / 400, cx = W / 2;
  if (o.tophat && !pose.back) {
    const hr = W * 0.275, hy = H * 0.47 - hr * 0.5 - (pose.walk !== undefined ? Math.abs(Math.sin(pose.walk)) * 9 * S * (pose.speed ?? 0) : 0);
    g.save(); g.fillStyle = "#1d1b22"; g.strokeStyle = "#0b0d1a"; g.lineWidth = 8 * S;
    g.beginPath(); g.ellipse(cx, hy - hr * 0.78, hr * 1.0, hr * 0.2, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.rect(cx - hr * 0.62, hy - hr * 1.75, hr * 1.24, hr * 0.98); g.fill(); g.stroke();
    g.fillStyle = "#ffd23a"; g.fillRect(cx - hr * 0.62 + 4 * S, hy - hr * 1.0, hr * 1.24 - 8 * S, hr * 0.16); g.restore();
  }
  const w = o.watch;
  if (w && w.k > 0.5 && !pose.back) {
    const ik = pose.armR!, tx = cx + ik[0] * H, ty = (0.983 - ik[1]) * H;
    const bodyTop = H * 0.47, sx = cx + W * 0.48 * 0.46, sy = bodyTop + H * 0.27 * 0.22;
    const wx = tx + (sx - tx) * 0.32, wy = ty + (sy - ty) * 0.32;
    g.save(); g.translate(wx, wy);
    const bw = 118 * S, bh = 52 * S;
    g.fillStyle = "#0b0d1a"; g.beginPath(); g.roundRect(-bw / 2, -bh / 2, bw, bh, 12 * S); g.fill();
    g.fillStyle = "#0b1610"; g.beginPath(); g.roundRect(-bw / 2 + 7 * S, -bh / 2 + 7 * S, bw - 14 * S, bh - 14 * S, 8 * S); g.fill();
    g.font = `900 ${(w.txt.length > 6 ? 21 : 25) * S}px Arial`; g.textAlign = "center"; g.textBaseline = "middle";
    g.shadowColor = w.col; g.shadowBlur = 10 * S; g.fillStyle = w.col; g.fillText(w.txt, 0, 1.5 * S); g.restore();
  }
};
const pup = (cam: CamInfo, out: Stage, i: number, look: Look, key: string, h: number, x: number, y: number, z: number, o: Opt, t: number) => {
  const d = cam.pos.distanceTo(tmp.set(x, y + h * 0.6, z)) / (h / 2.5);
  const [W, H] = tierP(d);
  const w = o.watch ?? null, k = w ? w.k : 0;
  const pose: Pose = {
    t: Math.round(t * FPS) + i * 37, mood: MOOD[o.expr ?? "neutral"], walk: o.walk, speed: o.speed, back: o.back, talk: o.talk, nerv: o.nerv, sweat: o.sweat,
    lookX: o.lookX ?? 0, armL: o.armL, armLK: o.armL ? 1 : 0, armR: k > 0 ? [0.11, 0.5] : undefined, armRK: k, tilt: o.tilt,
  };
  out.places.push({
    key: `P|${key}|${W}|${fkey(pose)}|${w ? w.txt + w.col : ""}|${o.tophat ? 1 : 0}`, x, y, z, scale: h, geo: "pup",
    draw: (p) => drawCard(p.g, W, H, look, pose, o), size: [W, H, 1],
  });
};
const walker = (cam: CamInfo, out: Stage, i: number, look: Look, key: string, h: number, x: number, z: number, t: number, v: number, o: Opt = {}) => {
  pup(cam, out, i, look, key, h, x, 0, z, { expr: (["neutral", "stern", "nervous", "neutral", "smile"])[i % 5], walk: q(((t * v) / 1.2 + hh(i, 5)) * Math.PI * 2, 30), speed: Math.min(1, 0.45 + v * 0.18), ...o }, t);
  blob(out, x, 0, z, h / 2.3);
};
const stander = (cam: CamInfo, out: Stage, i: number, look: Look, key: string, h: number, x: number, z: number, t: number, o: Opt = {}) => {
  pup(cam, out, i, look, key, h, x, 0, z, { expr: "neutral", ...o }, t);
  blob(out, x, 0, z, h / 2.3);
};
const fxAt = (out: Stage, key: string, cw: number, ch: number, draw: (p: Pen) => void, x: number, y: number, z: number, w: number, h: number, rot = 0) =>
  out.fx.push({ key, cw, ch, draw, x, y, z, w, h, rot });
const laneWalkers = (cam: CamInfo, out: Stage, t: number, base: number, n: number, xs: number[], z0: number, z1: number, skip?: (x: number, z: number) => boolean) => {
  for (let k = 0; k < n; k++) {
    const i = base + k, dir = k % 2 ? 1 : -1, v = 1.1 + hh(i, 2) * 0.5, x = xs[k % xs.length] + (hh(i, 3) - 0.5) * 0.3;
    const L = z1 - z0, z = z0 + ((((hh(i, 4) * L + dir * v * t) % L) + L) % L);
    if (skip && skip(x, z)) continue;
    walker(cam, out, i, EXTRAS[i % 14], `x${i % 14}`, XH, x, z, t, v);
  }
};

const stop = (id: number, t: number, cam: CamInfo, out: Stage) => {
  laneWalkers(cam, out, t, 10, 6, [7.6, 8.3], -30, 20, (x, z) => Math.abs(z - HOOK_P[2]) < 2.2 && id === 1);
  if (id === 1) {
    if (t >= 56 / FPS) stander(cam, out, 1, DADO, "dado", HH.dado, HOOK_P[0], HOOK_P[2], t, { expr: t < 2.9 - L2 ? "neutral" : "nervous", watch: heroWatch(1, t), nerv: t > 3.0 ? 0.4 : 0 });
    stander(cam, out, 31, BETO, "beto", HH.beto, 8.0, -8.6, t, { expr: "neutral" });
    stander(cam, out, 32, EXTRAS[6], "x6", XH, 8.3, -3.6, t, { expr: "stern" });
  } else {
    const shock = t > 7.5 - L2, k = smooth((t - 5.9) / 0.35);
    stander(cam, out, 1, DADO, "dado", HH.dado, QUEUE_P[0], QUEUE_P[2], t, { expr: shock ? "shock" : t > 6.3 ? "nervous" : "neutral", watch: heroWatch(k, t), sweat: shock ? 0.8 : 0, nerv: shock ? 0.7 : 0 });
    stander(cam, out, 33, MAE, "mae", HH.mae, 5.4, -7.6, t, { expr: shock ? "worry" : "neutral" });
    stander(cam, out, 34, PIPA, "pipa", HH.pipa, 6.15, -6.9, t, { expr: shock ? "shock" : "smile" });
    stander(cam, out, 35, EXTRAS[8], "x8", XH, 5.1, -5.0, t, { expr: "stern" });
    if (shock && t < 7.95) { const u = (t - 7.5) / 0.45; fxAt(out, `burstR${q(u, 30)}`, 500, 500, (p) => fxBurst(p, q(u, 30), "#ff8a8a"), 5.25, 1.45, -10.6, 0.9, 0.9); }
  }
};

const aerial = (t: number, cam: CamInfo, out: Stage) => {
  laneWalkers(cam, out, t, 100, 26, [-7.8, -6.3, 6.3, 7.8], -40, 110);
  plazaCrowd(cam, t, out, 0);
};

const dead = (t: number, cam: CamInfo, out: Stage) => {
  for (let k = 0; k < 7; k++) {
    const i = 60 + k, dir = k % 2 ? 1 : -1, v = 1.25 + hh(i, 2) * 0.4, L = 26, z = 20 + ((((hh(i, 4) * L + dir * v * t) % L) + L) % L);
    let x = [6.1, 8.2, 7.6, 6.4][k % 4];
    if (t > FALL_T && Math.abs(z - 33.45) < 1.6) x = x < 7 ? 5.7 : 8.6;
    walker(cam, out, i, EXTRAS[i % 14], `x${i % 14}`, XH, x, z, t, v, { expr: (["stern", "neutral", "nervous"])[k % 3] });
  }
  const z = deadZ(t), walking = t < 13.08 - L2, sec = Math.max(0, FALL_T - t + 0.4);
  const col = sec <= 3 ? REDC : GREEN, txt = fmtS(sec);
  if (walking) walker(cam, out, 2, GREY, "grey", XH, DEAD_X, z, t, 1.3, { expr: "neutral" });
  else {
    const fall = smooth((t - FALL_T) / 0.22), k = smooth((t - 13.3) / 0.35) * (fall > 0 ? 0 : 1);
    const expr = t >= FALL_T ? "dazed" : t > 15.6 - L2 ? "shock" : "nervous";
    const before = out.places.length;
    stander(cam, out, 2, GREY, "grey", XH, DEAD_X, z, t, { expr, watch: { k: q(k, 20), txt, col }, nerv: t > 14.5 && t < FALL_T ? 0.8 : 0, sweat: t > 14.5 ? 1 : 0 });
    out.places[before] = { ...out.places[before], y: 0.3 * fall, roll: 1.5708 * fall };
    if (t >= FALL_T) {
      const u = ((t - FALL_T) * 0.9) % 1;
      fxAt(out, `stars${q(u, 30)}`, 420, 210, (p) => fxStars(p, q(u, 30)), DEAD_X + 1.0, 0.75, z, 0.8, 0.4);
      fxAt(out, `dg|00:00:00`, 520, 180, (p) => fxDigits(p, "00:00:00", REDC), DEAD_X + 0.1, 1.2, z - 0.2, 0.8, 0.28);
    }
  }
};

const rich = (t: number, cam: CamInfo, out: Stage) => {
  const z = richZ(t), slow = 0.32;
  walker(cam, out, 3, RICH, "rich", 2.7, RICH_X, z, t, slow, { expr: t > 20.0 - L2 ? "laugh" : "grin", tophat: true, watch: { k: 1, txt: "347 ANOS", col: GOLDC } });
  walker(cam, out, 41, LADY(1), "lady1", 2.55, RICH_X + 1.5, z + 1.7, t, slow, { expr: "smile" });
  walker(cam, out, 42, RICH2, "rich2", 2.65, RICH_X - 1.7, z + 3.2, t, slow, { expr: "smile", tophat: true });
  stander(cam, out, 43, LADY(2), "lady2", 2.5, RICH_X + 3.4, z + 6.5, t, { expr: "laugh" });
};

const runners = (id: number, f: number, t: number, cam: CamInfo, out: Stage) => {
  for (let i = 0; i < 14; i++) {
    const z = runZ(i, t), x = runX(i);
    if (z < 34 || z > 96) continue;
    const hero = i === 4;
    walker(cam, out, 70 + i, hero ? BETO : EXTRAS[i], hero ? "beto" : `x${i}`, hero ? HH.beto : XH, x, z, t, 3.1, { expr: (["pained", "nervous", "stern", "pained"])[i % 4], speed: 1, sweat: 0.8 });
    if (hero && f >= 840) {
      const ph = ((t - 28.0) / 0.72) % 1, beat = ph < 0.25 ? Math.sin((ph / 0.25) * Math.PI) : 0;
      const towards = cam.pos.clone().sub(tmp.set(x, 1.3, z)).normalize();
      fxAt(out, `heart${q(beat, 12)}`, 400, 420, (p) => fxHeart(p, q(beat, 12)), x + towards.x * 0.3, 0.98, z + towards.z * 0.3, 0.42, 0.44);
    }
  }
  stander(cam, out, 50, MAE, "mae", HH.mae, -8.5, 58.4, t, { expr: "smile" });
  stander(cam, out, 51, EXTRAS[5], "x5", XH, -6.0, 59.6, t, { expr: t > 26.1 ? "pained" : "neutral", watch: { k: smooth((t - 25.7) / 0.3), txt: fmtS(900 - t), col: GREEN } });
  if (t > 26.08 - L2 && t < 27.3) { const u = clamp01((t - 26.0) / 1.2); fxAt(out, `dgK${q(u, 30)}`, 520, 180, (p) => fxDigits(p, "-00:05:00", REDC), -6.0, 2.3 + 0.4 * u, 59.5, 0.8 * Math.min(1, u * 6), 0.28 * Math.min(1, u * 6)); }
  if (t > 26.9 - L2 && t < 28.3) { const u = clamp01((t - 26.85) / 1.4); fxAt(out, `dgR${q(u, 30)}`, 520, 180, (p) => fxDigits(p, "-30 DIAS", REDC), -8.5, 1.9 + 0.4 * u, 63.6, 0.95 * Math.min(1, u * 6), 0.33 * Math.min(1, u * 6)); }
  stander(cam, out, 52, TUTA, "tuta", HH.tuta, -8.1, 63.3, t, { expr: t > 27.0 ? "shock" : "nervous", sweat: 0.6 });
};

const walk = (f: number, t: number, cam: CamInfo, out: Stage) => {
  const z = walkZ(t);
  laneWalkers(cam, out, t, 120, 10, [6.2, 8.4], 70, 120, (x, zz) => Math.abs(zz - z) < 1.6);
  const glance = f >= 1100 ? smooth((t - 36.7) / 0.3) : 0;
  const expr = f >= 1100 ? (t > 37.6 ? "pained" : "nervous") : t > 33.96 - L2 && t < 35.0 ? "stern" : "nervous";
  walker(cam, out, 1, DADO, "dado", HH.dado, WALK_X, z, t, 2.0, { expr, watch: heroWatch(glance, t), speed: 1, sweat: f >= 1100 ? 0.8 : 0.3, lookX: f >= 1019 && f < 1052 ? 0.8 : 0 });
  const talk = t > 33.5 && t < 36.4;
  stander(cam, out, 5, VO, "vo", HH.vo, NEIGH[0], NEIGH[2], t, { expr: talk ? (Math.floor(t * 6) % 2 ? "laugh" : "grin") : "smile", talk: talk ? q(0.5 + 0.5 * Math.sin(t * 19), 10) : 0, armL: talk ? [-0.28, 0.68 + 0.05 * q(Math.sin(t * 7), 10)] : undefined, lookX: -0.5 });
  if (talk) { const k = Math.floor(t * 3); fxAt(out, `bubble${k % 2}`, 520, 380, (p) => fxBubble(p, k % 2), NEIGH[0] - 0.1, 2.95 + 0.03 * Math.sin(t * 8), NEIGH[2] - 0.2, 1.0, 0.73, 0.04 * Math.sin(t * 5)); }
  if (f >= 1052 && f < 1100) for (const [x, zz, ph] of [[-2.4, 72, 0], [2.5, 78, 0.4], [-2.4, 84, 0.7], [2.5, 66, 0.2]] as const) {
    const u = (t * 1.6 + ph) % 1;
    if (u < 0.55) fxAt(out, `honk${q(u, 30)}`, 300, 300, (p) => fxHonk(p, q(u / 0.55, 30)), x + 0.9, 2.2, zz - 1.5, 0.9, 0.9, -0.2);
  }
};

const plazaCrowd = (cam: CamInfo, t: number, out: Stage, avoid: number) => {
  for (let k = 0; k < 30; k++) {
    const i = 200 + k, ang = hh(i, 1) * Math.PI * 2, dx = Math.cos(ang), dz = Math.sin(ang), v = 1.0 + hh(i, 2) * 0.6;
    const W = 30, H = 46;
    const x = -15 + ((((hh(i, 3) * W + dx * v * t) % W) + W) % W), z = 114 + ((((hh(i, 4) * H + dz * v * t) % H) + H) % H);
    if (avoid && Math.hypot(x - PLAZA_X, z - avoid) < 1.8) continue;
    walker(cam, out, i, EXTRAS[i % 14], `x${i % 14}`, XH, x, z, t, v);
  }
};

const plaza = (id: number, f: number, t: number, cam: CamInfo, out: Stage) => {
  const z = plazaZ(t);
  plazaCrowd(cam, t, out, z);
  if (id === 9) return;
  const back = cam.pos.z < z - 0.3;
  if (id === 8 && t < 40.2) walker(cam, out, 1, DADO, "dado", HH.dado, PLAZA_X, z, t, 1.15, { expr: "nervous" });
  else {
    let expr = "nervous", lookX = 0, k = 0;
    if (id === 8) { expr = t < 42.4 - L2 ? "shock" : t < 45.3 - L2 ? "relief_open" : "shock"; lookX = t > 45.3 ? -0.9 : 0; k = smooth((t - 41.6) / 0.4); }
    else expr = t < 52.9 - L2 ? "relief" : "grin";
    stander(cam, out, 1, DADO, "dado", HH.dado, PLAZA_X, z, t, { expr, lookX, watch: back ? null : heroWatch(k, t), back, sweat: id === 8 && t < 42.4 ? 0.6 : 0 });
  }
  if (id === 8) {
    const sx = t < 40.2 ? -2.9 + 2.85 * smooth((t - 39.1) / 1.1) : t < 45.0 ? -0.15 : -0.15 - 3.4 * smooth((t - 45.0) / 0.9);
    const sz = t < 40.2 ? z + 1.6 - 1.2 * smooth((t - 39.1) / 1.1) : t < 45.0 ? z + 0.4 : z + 0.4 + 2.0 * smooth((t - 45.0) / 0.9);
    if (t < 45.75) {
      const moving = t < 40.2 || t > 45.0;
      if (moving) walker(cam, out, 7, STRANGER, "stranger", 2.6, sx, sz, t, 1.2, { expr: "smile" });
      else stander(cam, out, 7, STRANGER, "stranger", 2.6, sx, sz, t, { expr: t > 42.4 ? "grin" : "smile", armL: t > 40.2 && t < 44.6 ? [0.2, 0.45] : undefined });
    }
    if (t >= 45.6 && t < 46.3) { const u = (t - 45.6) / 0.7; fxAt(out, `puff${q(u, 30)}`, 300, 300, (p) => fxPuff(p, q(u, 30)), -3.55, 0.9, z + 2.4, 1.6, 1.6); }
    if (t >= 42.42 && t < 44.2) {
      const u = (t - 42.42) / 1.78;
      fxAt(out, `plus${q(u, 30)}`, 800, 360, (p) => fxPlus(p, q(u, 30)), PLAZA_X - 0.1, 2.0 + 0.35 * u, z + 0.35, 1.1, 0.5);
      if (u < 0.2) { const v = u / 0.2; fxAt(out, `burstG${q(v, 30)}`, 500, 500, (p) => fxBurst(p, q(v, 30), "#b8ffcf"), PLAZA_X + 0.15, 1.0, z + 0.3, 0.8, 0.8); }
    }
  }
};

export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = SHOTS[id - 1], f = Math.round(t * FPS);
  LNAME = s.light;
  findSun(cam, SUN);
  if (s.place === "stop") stop(id, t, cam, out);
  else if (s.place === "aerial") aerial(t, cam, out);
  else if (s.place === "dead") dead(t, cam, out);
  else if (s.place === "rich") rich(t, cam, out);
  else if (s.place === "run") runners(id, f, t, cam, out);
  else if (s.place === "walk") walk(f, t, cam, out);
  else if (s.place === "plaza") plaza(id, f, t, cam, out);
  return out;
};
export { FPS, INK };
