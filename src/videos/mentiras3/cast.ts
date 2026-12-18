// Cast as lit flat sprites in the 3D world (skill cartoon-3d-short cast.ts): canvas pool, billboards shaded by
// cardShade(), contact blobs, blinks, then the eight sets of "ninguem mente".
import * as THREE from "three";
import { Pen, bodyFront, bodySide, fxContact, fxShadow, fxBurst, Outfit, Expr, FrontOpts, SideOpts, INK } from "./toon";
import { FPS, SHOTS, V3, smooth, clamp01, SX, Place as SetName, LAVA_AT, PUDDLE_AT, TVS, LB, BK, YD, ST } from "./story";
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
  scale?: number; mirror?: boolean; yaw?: number; geo?: "body" | "swing"; roll?: number; size?: [number, number, number];
};
export type FxPlace = { key: string; cw: number; ch: number; draw: (p: Pen) => void; x: number; y: number; z: number; w: number; h: number; flat?: boolean; rot?: number; soft?: boolean; yaw?: number };
/** sun = world direction TOWARD the sun (optional: when absent the scene's shadow-casting light is used) */
export type CamInfo = { pos: THREE.Vector3; right: THREE.Vector3; sun?: THREE.Vector3 };

const hh = (i: number, s = 0) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
const q = (v: number, n = 120) => Math.round(v * n) / n;
const vOf = (i: number) => (i * 7 + (i >> 2)) % 4;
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
const CONTACT: Record<"day" | "golden", [number, number, number]> = { day: [0.5, 0.5, 0.6], golden: [0.5, 0.45, 0.6] };
const TAIL: [number, number, number] = [0.72, 0.74, 0.84];
const toSrgb = (v: number) => { const c = clamp01(v); return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; };
const hexOf = (c: [number, number, number], k: number) => "#" + c.map((v) => Math.round(255 * toSrgb(1 - (1 - v) * k)).toString(16).padStart(2, "0")).join("");
const blob = (out: Stage, x: number, y: number, z: number, sc = 1, k = 1) => {
  const hl = Math.hypot(SUN.x, SUN.z) || 1, ox = -SUN.x / hl, oz = -SUN.z / hl, rot = Math.atan2(-ox, -oz);
  if (LNAME === "day") {
    const el = Math.asin(Math.min(0.99, Math.max(0.1, SUN.y)));
    const len = Math.min(1.4, Math.max(0.4, 1.0 / Math.tan(el))) * sc, h = len + 0.55 * sc, c = 0.3 * h; // feet at v = .2 of the card
    const tc = hexOf(TAIL, k);
    out.fx.push({ key: `blob|shadow|${tc}`, cw: 128, ch: 256, draw: (p) => fxShadow(p, tc), x: x + ox * c, y: y + 0.018, z: z + oz * c,
      w: 0.72 * sc, h, flat: true, rot });
  }
  const cc = hexOf(CONTACT[LNAME], k);
  out.fx.push({ key: `blob|contact|${cc}`, cw: 128, ch: 128, draw: (p) => fxContact(p, cc), x: x + ox * 0.03 * sc, y: y + 0.022, z: z + oz * 0.03 * sc,
    w: 0.52 * sc, h: 0.4 * sc, flat: true, rot });
};


// =================== the eight sets ===================
export type Stage = { places: Place[]; fx: FxPlace[] };

const hair = (jacket: string, hairC: string, skin: string, extra: Partial<Outfit> = {}): Outfit => ({ jacket, pants: "#3b3f52", boots: "#3a2a2a", hat: "hair", hair: hairC, skin, ...extra });
const O = {
  voce: hair("#4c8c4a", "#5a3b2a", "#ffe2c2", { pants: "#3b4a6a", boots: "#f4f1ea" }),
  chefe: { jacket: "#3a3f55", pants: "#2a2d38", boots: INK, hat: "hair", hair: "#8d8d94", build: "stout", tie: "#c0353a", skin: "#f5c9a0", moustache: "#6a6a70" } as Outfit,
  prefeito: { jacket: "#2c3340", pants: "#23262e", boots: INK, hat: "hair", hair: "#e2e2e2", build: "stout", tie: "#2f6fb5", skin: "#ecd0b6", moustache: "#e2e2e2", sash: "#e8c45a" } as Outfit,
  seguranca: { jacket: "#232b3a", pants: "#1d2330", boots: INK, hat: "cap", cap: "#1d2330", build: "stout", skin: "#c99067", tie: "#1d2330" } as Outfit,
  gerente: hair("#6a7080", "#2a1a22", "#f5c9a0", { tie: "#e8c45a", moustache: "#2a1a22", pants: "#3e4350", boots: INK }),
  coronel: { jacket: "#56653a", pants: "#4a5530", boots: INK, hat: "cap", cap: "#6b7d44", buttons: "#e8c45a", moustache: "#4a3020", build: "stout", skin: "#ecd0b6", sash: "#c0353a" } as Outfit,
};
const soldado = (v: number): Outfit => ({ jacket: "#5d6d3c", pants: "#4a5530", boots: INK, hat: "cap", cap: "#47512e", skin: SKINS[v % 4], belt: "#3a3a2a", buttons: "#d9dde0", ...(v % 5 === 2 ? { moustache: "#3a2a1a" } : {}) });
const CROWD_JK = ["#3f6fb5", "#c25a7a", "#d9a441", "#5d7a3a", "#b5653f", "#2f5f6a", "#7b5ac9", "#8c3b4a", "#e8903a", "#4a8ab0"];
const CROWD_HR = ["#2a1a22", "#8a4a2a", "#c9a24a", "#1c1418", "#6a3b2a", "#9a9a9a"];
const civil = (v: number): Outfit => hair(CROWD_JK[v % 10], CROWD_HR[(v * 7) % 6], SKINS[(v * 3) % 4], v % 4 === 1 ? { dress: CROWD_JK[(v + 3) % 10] } : {});
const SKINS = ["#ffe2c2", "#f5c9a0", "#ecd0b6", "#c99067"];

const lerpk = (a: number, b: number, k: number) => a + (b - a) * clamp01(k);
const W = (pl: SetName, x: number) => x + SX[pl];

/** helpers that push people into the stage */
const mk = (out: Stage, cam: CamInfo, t: number) => {
  const stand = (i: number, o: Outfit, okey: string, x: number, z: number, fo: FrontOpts, y = 0, shadow = 1) => {
    out.places.push(person(cam, { i, o, okey }, x, y, z, { side: false, mirror: false }, { mode: "stand", blink: lidAt(t, i), ...fo }, {}));
    if (shadow) blob(out, x, y, z, 1.0, 0.7 * shadow);
  };
  const sit = (i: number, o: Outfit, okey: string, x: number, z: number, fo: FrontOpts, y = 0.45) => {
    out.places.push(person(cam, { i, o, okey }, x, y, z + 0.18, { side: false, mirror: false }, { mode: "sit", blink: lidAt(t, i), ...fo }, {}));
    blob(out, x, 0, z + 0.4, 0.8, 0.5);
  };
  const walk = (i: number, o: Outfit, okey: string, x: number, z: number, dx: number, dz: number, expr: Expr) => {
    const view = viewOf(cam, x, z, dx, dz), ph = ((t * 1.1) % 1 + 1) % 1;
    out.places.push(person(cam, { i, o, okey }, x, 0, z, view, { mode: "stroll", phase: ph, lift: 40, expr, blink: lidAt(t, i) },
      { mode: "march", phase: ph, stomp: 1, stride: view.fs * 0.65, expr, blink: lidAt(t, i) }));
    blob(out, x, 0, z, 1.0, 0.7);
  };
  /** standing in profile, facing direction dx (+1 = +x) */
  const profile = (i: number, o: Outfit, okey: string, x: number, z: number, dx: number, expr: Expr) => {
    const view = viewOf(cam, x, z, dx, 0);
    out.places.push(person(cam, { i, o, okey }, x, 0, z, { side: true, mirror: view.mirror }, {}, { mode: "stand", expr, blink: lidAt(t, i) }));
    blob(out, x, 0, z, 1.0, 0.7);
  };
  return { stand, sit, walk, profile };
};

export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = SHOTS[id - 1];
  LNAME = s.light;
  findSun(cam, SUN);
  const P = mk(out, cam, t), pl = s.place;
  ({ office, tv, lobby, bank, yard, barracks, studio, stage: hall } as Record<SetName, (o: Stage, c: CamInfo, t: number, p: typeof P) => void>)[pl](out, cam, t, P);
  return out;
};
type Fn = (out: Stage, cam: CamInfo, t: number, P: ReturnType<typeof mk>) => void;

// ---------------- office: the boss climbs the table and tells the truth ----------------
export const OFFICE_SEATS: [number, number][] = [[-1.25, -1.55], [1.25, -1.55], [-2.45, -3.0], [2.45, -3.0], [-0.9, -4.5], [0.9, -4.5]];
const CW_O = [hair("#c25a7a", "#8a4a2a", "#ecd0b6"), hair("#3f6fb5", "#222222", "#f5c9a0", { pants: "#2c3340" }), hair("#d9a441", "#4a2a1a", "#c99067"),
  hair("#8e4f9e", "#2a1a22", "#f5c9a0", { dress: "#4a4f7a" }), hair("#b5653f", "#c9a24a", "#f5c9a0")];
export const boss = (_t: number) => ({ x: 0.3, y: 0.76, z: -3.0, k: 1 }); // already on the table from the first frame
const drawPaper = (p: Pen) => { p.poly([[10, 12], [100, 4], [112, 140], [20, 150]], "#fbfaf4", 6); for (let k = 0; k < 4; k++) p.stroke([[28, 40 + k * 26], [92, 34 + k * 26]], 4, "#9aa0b0"); };
const drawChairCard = (p: Pen) => {
  p.poly([[40, 20], [150, 20], [160, 150], [50, 150]], "#6a6f7c", 8); p.poly([[30, 150], [180, 150], [190, 185], [24, 185]], "#4d525e", 8);
  p.stroke([[50, 185], [34, 290]], 10); p.stroke([[170, 185], [186, 290]], 10); p.stroke([[100, 185], [100, 270]], 8);
};
const office: Fn = (out, cam, t, P) => {
  const X = (x: number) => W("office", x);
  const shock = t > 4.3;
  const vExpr: Expr = t < 4.0 ? "quiet" : t < 5.6 ? "sly" : "smile";
  P.sit(1, O.voce, "voce", X(OFFICE_SEATS[0][0]), OFFICE_SEATS[0][1], { expr: vExpr, look: 0 });
  OFFICE_SEATS.slice(1).forEach(([x, z], k) => P.sit(10 + k, CW_O[k], `cw${k}`, X(x), z,
    { expr: shock ? (k % 2 ? "shock" : "nervous") : "shock", look: x > 0.3 ? -1 : x < -0.3 ? 1 : 0 }));
  const b = boss(t), talking = t < 9.4;
  const pose = t > 7.9 && t < 9.4 ? "point" : "up";
  const mouth = Math.floor(t * FPS / 4) % 3 !== 2;
  P.stand(30, O.chefe, "chefe", X(b.x), b.z, { expr: talking ? (mouth ? "shout" : "stern") : "stern", pose }, b.y, 1);
  // flying papers (whole meeting) and chairs: airborne at the start, lying on the floor from 2.4 s
  for (let k = 0; k < 14; k++) {
    const ph = t * 2.2 + k * 1.7, air = t < 9.0 ? 1 : Math.max(0, 1 - (t - 9.0) / 1.5);
    const fall = t > 2.4 && k % 2 ? clamp01((t - 2.4 - 0.12 * k) / 1.0) : 0;
    const fr = k % 3 === 0, x = fr ? (k % 2 ? 1 : -1) * (1.9 + 1.2 * hh(k, 1)) + 0.3 + 0.4 * Math.sin(ph) : -2.8 + 5.6 * hh(k, 1) + 0.5 * Math.sin(ph), z = fr ? -1.8 - 0.8 * hh(k, 3) : -3.5 - 1.6 * hh(k, 3);
    const y = (1.1 + 1.3 * hh(k, 2) + 0.45 * Math.sin(ph * 1.3)) * (1 - fall) * air + 0.03 * fall;
    out.fx.push({ key: "paper", cw: 128, ch: 160, draw: drawPaper, x: X(x), y: y + 0.12, z, w: 0.28, h: 0.35, rot: 3 * ph * (1 - fall) + 1.3 * fall });
  }
  for (let k = 0; k < 4; k++) {
    const lie = clamp01((t - 2.2 - 0.15 * k) / 0.6), air = 1 - lie;
    const x = [-3.2, 2.4, -0.6, 3.0][k] + 0.6 * Math.sin(t * 2 + k) * air, z = [-1.0, -0.4, 0.2, -2.3][k];
    out.fx.push({ key: "chairc", cw: 220, ch: 300, draw: drawChairCard, x: X(x), y: 0.35 + (1.2 + 0.6 * Math.sin(t * 3 + k)) * air, z, w: 0.6, h: 0.82, rot: (1 - lie) * (t * 4 + k) + lie * (k % 2 ? 1.45 : -1.4) });
  }
};

// ---------------- living room: the mayor on TV ----------------
const drawBust = (p: Pen, o: Outfit, expr: Expr, blink: number, cw: number, ch: number, s: number, y0: number) => {
  const g = p.g;
  g.save(); g.translate(cw / 2 - 300 * s, y0); g.scale(s, s);
  bodyFront(p, o, { mode: "stand", expr, blink, light: -Math.PI * 0.75, seed: 3 });
  g.restore();
};
const drawMayorTV = (p: Pen, expr: Expr, blink: number) => {
  const g = p.g, cw = 1024, ch = 576;
  const gr = g.createLinearGradient(0, 0, 0, ch); gr.addColorStop(0, "#3a74c4"); gr.addColorStop(1, "#173a78");
  g.fillStyle = gr; g.fillRect(0, 0, cw, ch);
  g.fillStyle = "rgba(255,255,255,.08)"; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(512, -40); g.lineTo(120 + i * 160, ch); g.lineTo(190 + i * 160, ch); g.closePath(); g.fill(); }
  g.fillStyle = "#e8c45a"; g.beginPath(); g.arc(830, 150, 62, 0, 7); g.fill(); g.fillStyle = "#2c3a6a"; g.beginPath(); g.arc(830, 150, 44, 0, 7); g.fill();
  drawBust(p, O.prefeito, expr, blink, cw, ch, 1.12, -40);
  // podium + microphones
  g.fillStyle = "#7a5233"; g.fillRect(300, 470, 424, 120); g.fillStyle = "#e8c45a"; g.fillRect(300, 470, 424, 14);
  g.strokeStyle = INK; g.lineWidth = 6; g.strokeRect(300, 470, 424, 120);
  for (const mx of [400, 624]) { g.fillStyle = "#222"; g.fillRect(mx - 4, 430, 8, 42); g.beginPath(); g.ellipse(mx, 424, 14, 18, 0, 0, 7); g.fill(); }
  // pile of sealed laws on the podium + news logo
  for (let k = 0; k < 4; k++) { g.fillStyle = k % 2 ? "#e9e2cf" : "#f3eedd"; g.fillRect(380 - k * 4 + (k % 2) * 8, 440 - k * 26, 264, 26); g.strokeStyle = INK; g.lineWidth = 4; g.strokeRect(380 - k * 4 + (k % 2) * 8, 440 - k * 26, 264, 26); g.fillStyle = "#c0353a"; g.beginPath(); g.arc(512 + (k % 2) * 30, 453 - k * 26, 9, 0, 7); g.fill(); }
  g.fillStyle = "#1c2440"; g.fillRect(780, 30, 220, 62); g.fillStyle = "#ffd23a"; g.font = "900 38px Inter, Arial"; g.fillText("JORNAL 24H", 790, 76);
  // lower third
  g.fillStyle = "#d63a3a"; g.fillRect(40, 30, 190, 62); g.fillStyle = "#fff"; g.font = "900 40px Inter, Arial"; g.fillText("AO VIVO", 54, 76);
  g.fillStyle = "#ffffff"; g.fillRect(0, 500, 290, 60); g.fillStyle = "#1c2440"; g.font = "900 34px Inter, Arial"; g.fillText("PREFEITO", 30, 543);
  g.strokeStyle = "#111"; g.lineWidth = 18; g.strokeRect(0, 0, cw, ch);
};
const tv: Fn = (out, cam, t, P) => {
  const talk = t > 12.1 && t < 13.95, open = talk && Math.floor(t * FPS / 4) % 2 === 0;
  const mExpr: Expr = talk ? (open ? "relief_open" : "smile_closed") : t > 10.4 ? "smile_closed" : "neutral";
  const blink = lidAt(t, 50);
  out.fx.push({ key: `mayor|${mExpr}|${blink}`, cw: 1024, ch: 576, draw: (p) => drawMayorTV(p, mExpr, blink), x: W("tv", TVS.x), y: TVS.y, z: TVS.z, w: TVS.w, h: TVS.h, yaw: 0 });
  const e: Expr = t < 12.2 ? "quiet" : t < 13.7 ? "shock" : "laugh";
  P.profile(1, O.voce, "voce", W("tv", 0.75), -5.6, -1, e);
};

// ---------------- lobby: the guard opens the door ----------------
export const doorOpen = (t: number) => smooth((t - 18.45) / 0.75);
const voceLobby = (t: number) => {
  if (t < 15.6) { const k = clamp01((t - 14.2) / 1.4); return { x: lerpk(3.6, 0.25, k), z: lerpk(-3.2, -6.5, k), walk: true, dx: -0.71, dz: -0.71 }; }
  if (t < 19.05) return { x: 0.25, z: -6.5, walk: false, dx: 0, dz: 0 };
  const k = clamp01((t - 19.05) / 1.2); return { x: lerpk(0.25, 0.8, k), z: lerpk(-6.5, -9.2, k), walk: true, dx: 0.2, dz: -1 };
};
const lobby: Fn = (out, cam, t, P) => {
  const v = voceLobby(t), X = (x: number) => W("lobby", x);
  if (v.walk) P.walk(1, O.voce, "voce", X(v.x), v.z, v.dx, v.dz, "sly");
  else P.stand(1, O.voce, "voce", X(v.x), v.z, { expr: t > 16.0 && t < 17.9 ? (Math.floor(t * FPS / 4) % 2 ? "sly" : "relief_open") : "sly", pose: t > 16.9 && t < 18.0 ? "point" : undefined, look: -1 });
  const nod = t > 17.7 && t < 18.3 ? 6 * Math.sin((t - 17.7) / 0.6 * Math.PI) : 0;
  P.stand(31, O.seguranca, "seg", X(LB.guard[0]), LB.guard[1], { expr: t > 17.7 ? "smile_closed" : "neutral", headTilt: nod, look: 1 });
};

// ---------------- bank: the manager hands over the vault key ----------------
const KEY_T0 = 22.5, KEY_T1 = 23.25;
const keyPos = (t: number): V3 => {
  const a: V3 = [BK.mgr[0] + 0.32, 1.3, BK.mgr[1] + 0.35], b: V3 = [BK.voce[0] + 0.3, 1.12, BK.voce[1] + 0.2], k = smooth((t - KEY_T0) / (KEY_T1 - KEY_T0));
  return [lerpk(a[0], b[0], k), lerpk(a[1], b[1], k) + 0.3 * Math.sin(Math.PI * k), lerpk(a[2], b[2], k)];
};
const bank: Fn = (out, cam, t, P) => {
  const X = (x: number) => W("bank", x), talk = t > 19.6 && t < 21.7 && Math.floor(t * FPS / 4) % 2 === 0;
  P.stand(1, O.voce, "voce", X(BK.voce[0]), BK.voce[1], { expr: talk ? "relief_open" : t > 23.3 ? "grin" : "sly", pose: t > KEY_T1 ? "hold" : undefined, look: t < KEY_T1 ? 1 : 0 });
  P.stand(32, O.gerente, "gerente", X(BK.mgr[0]), BK.mgr[1], { expr: t > 21.5 ? "smile_closed" : "neutral", pose: t > 21.9 && t < KEY_T0 + 0.1 ? "hold" : undefined, look: -1 }, 0, 0);
  if (t > 21.9) {
    const k = keyPos(t < KEY_T0 ? KEY_T0 : t);
    out.fx.push({ key: "key", cw: 256, ch: 256, draw: drawKey, x: X(k[0]), y: k[1], z: k[2], w: 0.42, h: 0.42, rot: t > KEY_T1 ? 0.5 : 0.5 - 2 * clamp01((t - KEY_T0) / 0.75) });
    const cl = clamp01((t - KEY_T1) / 0.45);
    if (cl > 0 && cl < 1) out.fx.push({ key: `spark${q(cl, 20)}`, cw: 500, ch: 500, draw: (p) => fxBurst(p, q(cl, 20), "#fff3b0", 10, 30, 200), x: X(k[0]), y: k[1], z: k[2] + 0.05, w: 0.9, h: 0.9 });
  }
};
const drawKey = (p: Pen) => {
  p.ell(128, 66, 48, 48, "#f0c84a", 10); p.ell(128, 66, 17, 17, "#2a2024", 0);
  p.band([[128, 110], [128, 222]], "#f0c84a", 26, 9, "round");
  p.poly([[116, 176], [92, 176], [92, 194], [116, 194]], "#f0c84a", 8); p.poly([[140, 204], [164, 204], [164, 220], [140, 220]], "#f0c84a", 8);
};

// ---------------- parade ground: the colonel salutes ----------------
export const SALUTE_T = 26.85;
const yard: Fn = (out, cam, t, P) => {
  const X = (x: number) => W("yard", x), sal = t > SALUTE_T;
  const talk = t > 24.2 && t < 26.1 && Math.floor(t * FPS / 4) % 2 === 0;
  P.stand(1, O.voce, "voce", X(YD.voce[0]), YD.voce[1], { expr: talk ? "relief_open" : t > 28.9 ? "grin" : "sly", look: t < 28.9 ? 1 : 0 });
  P.stand(33, O.coronel, "coronel", X(YD.colonel[0]), YD.colonel[1], { expr: sal ? "stern" : "neutral", pose: sal ? "salute" : undefined, look: -1 });
  for (let k = 0; k < 6; k++) {
    const x = -3.6 + k * 1.45, z = -8.4 - (k % 2) * 0.3;
    P.stand(60 + k, soldado(k), `sold${k % 4}`, X(x), z, { expr: "stern", pose: t > SALUTE_T + 0.15 + 0.04 * k ? "salute" : undefined });
  }
};

// ---------------- barracks: the formation obeys ----------------
const barracks: Fn = (out, cam, t, P) => {
  const X = (x: number) => W("barracks", x);
  for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
    const i = r * 5 + c, x = -2.0 + c * 1.0 + (r % 2) * 0.12, z = -3.4 - r * 1.25;
    const sal = t > 33.35 + 0.05 * r + 0.02 * c;
    const hop = t > 33.35 && t < 33.75 ? 0.05 * Math.sin(clamp01((t - 33.35 - 0.05 * r) / 0.3) * Math.PI) : 0;
    P.stand(70 + i, soldado(i), `sold${i % 4}`, X(x), z, { expr: "stern", pose: sal ? "salute" : undefined }, hop);
  }
  P.stand(1, O.voce, "voce", X(0.5), -1.9, { expr: t > 33.5 ? "grin" : "sly", look: -1 });
};

// ---------------- studio: national broadcast ----------------
export const SCREENS: { x: number; y: number; w: number; h: number; bg: string }[] = [];
for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++)
  SCREENS.push({ x: -2.1 + c * 1.4, y: 3.15 - r * 0.86, w: 1.3, h: 0.76, bg: ["#2f6fb5", "#c0353a", "#2f8f6a", "#7b5ac9"][(r + c) % 4] });
const drawFaceTV = (p: Pen, bg: string, expr: Expr, blink: number) => {
  const g = p.g, cw = 512, ch = 300;
  g.fillStyle = bg; g.fillRect(0, 0, cw, ch);
  g.fillStyle = "rgba(255,255,255,.12)"; g.beginPath(); g.arc(256, 150, 130, 0, 7); g.fill();
  drawBust(p, O.voce, expr, blink, cw, ch, 0.95, -150);
  g.fillStyle = "#d63a3a"; g.fillRect(16, 14, 92, 34); g.fillStyle = "#fff"; g.font = "900 22px Inter, Arial"; g.fillText("AO VIVO", 22, 39);
  g.strokeStyle = "#111"; g.lineWidth = 12; g.strokeRect(0, 0, cw, ch);
};
const studio: Fn = (out, cam, t, P) => {
  const X = (x: number) => W("studio", x);
  const talk = t > 35.0 && t < 38.4 && Math.floor(t * FPS / 4) % 2 === 0, e: Expr = talk ? "relief_open" : "sly";
  P.sit(1, O.voce, "voce", X(0), -4.75, { expr: e, pose: "mic" });
  const blink = lidAt(t, 1);
  for (const sc of SCREENS)
    out.fx.push({ key: `face|${sc.bg}|${e}|${blink}`, cw: 512, ch: 300, draw: (p) => drawFaceTV(p, sc.bg, e, blink), x: X(sc.x), y: sc.y, z: -7.92, w: sc.w, h: sc.h, yaw: 0 });
};

// ---------------- stage: the silent crowd, then the floor is lava ----------------
export const SEATS: [number, number][] = [];
for (let r = 0; r < 14; r++) for (let c = 0; c < 17; c++) SEATS.push([-7.2 + c * 0.9 + (r % 2) * 0.2, -4.2 + r * 1.15]);
const hall: Fn = (out, cam, t, P) => {
  const X = (x: number) => W("stage", x), lava = t - LAVA_AT;
  // you on the stage
  const talk = t > 43.2 && t < 44.9 && Math.floor(t * FPS / 4) % 2 === 0;
  const vE: Expr = t < 42.1 ? "quiet" : t < 43.2 ? "sly" : talk ? "relief_open" : lava < 0 ? "sly" : "laugh";
  const up = smooth((t - 48.3) / 0.3), cy = ST.stageH + 0.5 * up + 0.18 * Math.sin(Math.PI * up);
  if (t > 48.3) out.fx.push({ key: "chairc", cw: 220, ch: 300, draw: drawChairCard, x: X(ST.voce[0]), y: ST.stageH + 0.02, z: ST.voce[1] + 0.05, w: 0.9, h: 1.2 });
  P.stand(1, O.voce, "voce", X(ST.voce[0]), ST.voce[1], { expr: t > 48.4 ? "grin" : vE, pose: t > 43.1 ? "mic" : undefined }, t > 48.3 ? cy : ST.stageH);
  SEATS.forEach(([x, z], i) => {
    const d = Math.hypot(x, z - ST.stageZ), reach = lava - 0.12 * d; // the lava front passes them, they leap
    const j = 0.08 + 0.25 * hh(i, 5);
    if (reach < j) {
      const e: Expr = t > PUDDLE_AT + 0.3 && lava < 0 ? "nervous" : t > 42.2 && lava < 0 ? (i % 3 ? "quiet" : "smile") : "quiet";
      out.places.push(person(cam, { i: 100 + i, o: civil(i), okey: `c${i % 30}` }, X(x), 0.45, z, { side: false, mirror: false }, { mode: "sit", expr: lava > 0 ? "shock" : e, blink: lidAt(t, 100 + i) }, {}));
      if (lava < 0.3) blob(out, X(x), 0, z + 0.3, 0.8, 0.45);
      return;
    }
    const u = reach - j, k = clamp01(u / 0.38), y = 0.46 + 0.55 * Math.sin(Math.PI * k) + (k >= 1 ? 0.07 * Math.abs(Math.sin((u - 0.38) * 7 + i)) : 0);
    const e: Expr = u < 1.6 ? "shock" : i % 4 === 0 ? "nervous" : i % 4 === 1 ? "shock" : "pained";
    out.places.push(person(cam, { i: 100 + i, o: civil(i), okey: `c${i % 30}` }, X(x), y, z + 0.05, { side: false, mirror: false },
      { mode: "stand", expr: e, pose: i % 3 === 2 ? undefined : "up", blink: lidAt(t, 100 + i), tilt: 4 * Math.sin(t * 9 + i) }, {}));
  });
};
export { FPS };
