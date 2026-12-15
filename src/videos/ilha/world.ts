// "A ilha" world: one small tropical island in a turquoise sea. Static terrain, palms and rocks, plus pieces that the
// castaway builds (well, filter, fire, shelter, kiln, house, garden, traps, barrels, water wheel, lamp, boat, radio
// tower, chairs). Each piece is its own group, grown / shown from the story timeline (story.ts TP). Same two-tone toon rig,
// flat character cards (cast.ts), shadows from one key light.
import * as THREE from "three";
import { Batch, boxGeo, V, lam } from "./build";
import { ctex, rep } from "./paint";
import { LIGHTS, LOOK } from "./lights";
import { TONE, CHAR, WARM } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import { FPS, ALL, camAt, ShotDef, TP, tw, WELL, FIRE, SHEL, KILN, ORE, HOUSE, GARD, TRAPS, WHEEL, RADIO, LAMP, BOAT0, CHAIR, PALM_TALK, FILTER, boatAt, clamp01, glide } from "./story";

export const loadKit = () => Promise.resolve({} as Record<string, THREE.Object3D>);
const M = (x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, ry = 0, rx = 0, rz = 0) =>
  new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")), V(sx, sy, sz));
const B = (b: Batch, m: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tile = 0) =>
  b.add(boxGeo(V(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), V(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)), tile, true), m);
const CYL = (r0: number, r1: number, h: number, n = 14) => new THREE.CylinderGeometry(r0, r1, h, n);
const SPH = (r = 1, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
const HEMI = new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);          // dome
const BOWL = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2); // bowl (hull)

const C = (k: string, c: string, o: Partial<THREE.MeshLambertMaterialParameters> = {}) => lam(k, () => ({ color: c, ...o }));
const sandTex = () => ctex("sandI", 256, 256, (g, r) => { g.fillStyle = "#ecd9a8"; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 900; i++) { g.fillStyle = r() < 0.5 ? "rgba(190,160,100,.35)" : "rgba(255,246,214,.5)"; g.fillRect(r() * 256, r() * 256, 2, 2); } });
const seaTex = () => ctex("seaI", 256, 256, (g, r) => { g.fillStyle = "#2f9fc4"; g.fillRect(0, 0, 256, 256); g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 3; g.lineCap = "round";
  for (let i = 0; i < 26; i++) { const x = r() * 256, y = r() * 256, w = 14 + r() * 26; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y - 5, x + w, y); g.stroke(); } });
const grassTex = () => ctex("grassI", 256, 256, (g, r) => { g.fillStyle = "#68ad4c"; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 500; i++) { g.fillStyle = r() < 0.5 ? "#5a9c42" : "#7cc05a"; g.fillRect(r() * 256, r() * 256, 3, 6); } });
const plankTex = () => ctex("plankI", 128, 128, (g) => { g.fillStyle = "#b98558"; g.fillRect(0, 0, 128, 128); g.strokeStyle = "#7a5233"; g.lineWidth = 4; for (let i = 0; i <= 128; i += 32) { g.beginPath(); g.moveTo(0, i); g.lineTo(128, i); g.stroke(); } });

type Piece = { g: THREE.Group; grow?: boolean };
type Flame = { m: THREE.Mesh; s: number; ph: number; on: () => boolean };

export class World {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight;
  private fog = new THREE.Fog("#bfe0f2", 40, 140);
  private P: Record<string, Piece> = {};
  private flames: Flame[] = [];
  private wheel!: THREE.Group; private boat = new THREE.Group(); private sail!: THREE.Mesh; private lampBulb!: THREE.Mesh; private radioLight!: THREE.Mesh; private winMat!: THREE.MeshBasicMaterial;
  private kilnGlow!: THREE.Mesh; private emptyChair!: THREE.Group;
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();
  private sunCache = new Map<string, THREE.Vector3>();

  constructor(_kit: unknown) {
    const R = this.root;
    this.hemi = new THREE.HemisphereLight("#bcd8f0", "#c8b88a", 0.7);
    this.sun = new THREE.DirectionalLight("#fff0d0", 2.5); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048);
    R.add(this.hemi, this.sun, this.sun.target);
    this.buildTerrain();
    this.buildPieces();
  }
  private piece(name: string, x: number, z: number, grow = true) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.visible = false; this.root.add(g); this.P[name] = { g, grow }; return g;
  }
  private flame(g: THREE.Object3D, x: number, y: number, z: number, s: number, on: () => boolean) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.4, 7), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.25, 0.4, 0.05) }));
    m.position.set(x, y, z); m.layers.set(NOINK); g.add(m);
    const m2 = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.9, 7), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.0, 0.2) }));
    m2.position.set(x, y - 0.12 * s, z + 0.02); m2.layers.set(NOINK); g.add(m2);
    this.flames.push({ m, s, ph: x * 3 + z, on }, { m: m2, s: s * 0.7, ph: x * 5 + z + 1, on });
  }
  private palm(b: Batch, x: number, z: number, h = 4.2, ry = 0) {
    const trunk = C("trunkI", "#8f6b45"), leaf = C("leafI", "#3f9d4c"), leaf2 = C("leaf2I", "#2f8a46"), nut = C("nutI", "#6a4a2a");
    const lean = 0.5; let px = x, py = 0, pz = z;
    for (let i = 0; i < 4; i++) {
      const seg = h / 4, nx = px + Math.sin(ry) * lean * 0.25 * (i + 1) * 0.5, nz = pz + Math.cos(ry) * lean * 0.25 * (i + 1) * 0.5;
      b.add(CYL(0.16 - i * 0.015, 0.2 - i * 0.015, seg * 1.06, 8), trunk, M((px + nx) / 2, py + seg / 2, (pz + nz) / 2));
      px = nx; py += seg; pz = nz;
    }
    for (let k = 0; k < 8; k++) { const a = ry + (k / 8) * Math.PI * 2;
      b.add(new THREE.BoxGeometry(0.55, 0.06, 2.7), k % 2 ? leaf : leaf2, M(px + Math.sin(a) * 1.15, py + 0.05 - 0.2 * (k % 2), pz + Math.cos(a) * 1.15, 1, 1, 1, a, 0.45)); }
    for (const [dx, dz] of [[0.18, 0.1], [-0.15, 0.18], [0.05, -0.2]]) b.add(SPH(0.17, 8, 6), nut, M(px + dx, py - 0.2, pz + dz));
  }
  private buildTerrain() {
    const G = new THREE.Group(), b = new Batch(), bs = new Batch();
    const sea = lam("seaM", () => ({ map: rep(seaTex(), 1, 1) })), lag = C("lagI", "#79d6cf"), foam = C("foamI", "#eaf7f2"), sand = lam("sandM", () => ({ map: sandTex() })), wet = C("wetI", "#d2bd8a");
    const grass = lam("grassM", () => ({ map: grassTex() })), hill = C("hillI", "#5ea34a"), hill2 = C("hill2I", "#4f9446"), rock = C("rockI", "#9b968c"), rockD = C("rockDI", "#6f6a64");
    B(b, sea, -500, -0.62, -500, 500, -0.5, 500, 9);
    b.add(CYL(1, 1, 0.3, 40), lag, M(0, -0.46, 0.6, 24, 1, 18)); b.add(CYL(1, 1, 0.3, 40), foam, M(0, -0.4, 0.6, 20.2, 1, 15.2));
    b.add(CYL(1, 1, 0.34, 40), wet, M(0, -0.18, 0.6, 18.4, 1, 13.6)); b.add(CYL(1, 1, 0.5, 40), sand, M(0, -0.25, 0.2, 17.4, 1, 13));
    b.add(CYL(1, 1, 0.22, 36), grass, M(0.5, -0.04, -3.4, 12.2, 1, 7.4));
    b.add(HEMI, hill, M(-9.2, -0.3, -11, 7.6, 4.3, 6.4)); b.add(HEMI, hill2, M(7.6, -0.3, -12.4, 7, 2.7, 5)); b.add(HEMI, hill, M(-1.5, -0.3, -14.5, 6, 2.2, 3.4));
    // iron ore boulders at the foot of the hill and rocks on the beach
    const ore = C("oreI", "#b0603c"), ore2 = C("ore2I", "#8a4a34");
    for (const [dx, dz, s, m] of [[0, 0, 0.7, ore], [1.0, 0.4, 0.5, ore2], [-0.9, 0.3, 0.55, ore], [0.3, 1.1, 0.4, ore2], [-0.2, -0.8, 0.8, ore2]] as const)
      bs.add(SPH(1, 7, 5), m, M(ORE[0] + dx, 0.2 * s, ORE[2] + dz, s * 1.2, s * 0.8, s, dx));
    for (const [x, z, s] of [[-12.2, 5.5, 0.9], [-11, 7.6, 0.55], [12.5, 2, 0.7], [-7, 9.5, 0.45], [8, 9, 0.5], [14.5, -2, 0.8]]) bs.add(SPH(1, 7, 5), rock, M(x, 0.2 * s, z, s * 1.3, s * 0.8, s));
    bs.add(SPH(1, 7, 5), rockD, M(-11.4, 0.2, 5.9, 0.5, 0.35, 0.45));
    // copper vein: a green streak on the slope
    const vein = C("veinI", "#3fd1a0");
    for (let i = 0; i < 4; i++) b.add(new THREE.BoxGeometry(0.8, 0.14, 0.22), vein, M(-10.8 + i * 0.7, 2.4 + 0.12 * i, -6.45 + 0.06 * i, 1, 1, 1, 0.1, -0.55, 0.15 * i - 0.2));
    // the stream from the hill to the sea
    const water = C("waterI", "#52bfe6");
    B(b, water, -5.4, -0.02, -5.2, 17, 0.07, -4.2); B(b, rock, -5.4, 0.0, -5.4, 17, 0.1, -5.2); B(b, rock, -5.4, 0.0, -4.2, 17, 0.1, -4.0);
    // palms
    for (const [x, z, h, a] of [[PALM_TALK[0], PALM_TALK[1] + 0, 4.6, 2.2], [-9.5, 6.4, 4.4, 1], [10, 8, 4.0, 4], [-12.4, 1.2, 4.8, 0.3], [13.8, -1.0, 4.6, 5], [-3.4, -9, 4.4, 2.5], [4.8, -9.4, 4.8, 3.3], [-7.5, 9.8, 3.8, 0.8], [14.5, 3.4, 4.2, 4.4]] as const)
      this.palm(bs, x, z, h, a);
    // tufts of tall grass
    for (let i = 0; i < 26; i++) { const a = i * 2.4, rr = 3 + (i * 37 % 8), x = Math.cos(a) * rr, z = -3.4 + Math.sin(a) * rr * 0.55; if (z > 1.5) continue; b.add(new THREE.ConeGeometry(0.2, 0.7, 5), C("tuftI", "#4f9a3e"), M(x, 0.3, z)); }
    b.build(G, false); bs.build(G, true); this.root.add(G);
  }
  private buildPieces() {
    const stone = C("stoneI", "#a39b90"), dark = C("darkI", "#2b2b30"), wood = C("woodI", "#9a6c42"), woodD = C("woodDI", "#6e4a2c"), leaf = C("roofLeafI", "#4fa04a"), plank = lam("plankM", () => ({ map: plankTex() }));
    const clay = C("clayI", "#c4784a"), clayD = C("clayDI", "#9c5a38"), thatch = C("thatchI", "#cfa84c"), metal = C("metalI", "#8f97a3"), cop = C("copI", "#d68a4a"), cream = C("creamI", "#f4ead2");
    const gl = (k: string, c: THREE.ColorRepresentation, op = 1) => new THREE.MeshBasicMaterial({ color: c, transparent: op < 1, opacity: op, side: THREE.DoubleSide });
    // ---- well
    { const g = this.piece("well", WELL[0], WELL[2]), b = new Batch(); b.add(CYL(0.75, 0.8, 0.5, 16), stone, M(0, 0.25, 0)); b.add(CYL(0.55, 0.55, 0.06, 16), C("wellW", "#2f6f8f"), M(0, 0.47, 0));
      B(b, wood, -0.62, 0, -0.06, -0.5, 1.5, 0.06); B(b, wood, 0.5, 0, -0.06, 0.62, 1.5, 0.06); B(b, woodD, -0.7, 1.45, -0.05, 0.7, 1.55, 0.05); b.add(CYL(0.12, 0.1, 0.18, 8), woodD, M(0.2, 0.9, 0));
      for (let i = 0; i < 6; i++) b.add(SPH(1, 6, 4), stone, M(-0.95 + 0.4 * i, 0.08, 0.85 - 0.2 * (i % 2), 0.28, 0.16, 0.24)); b.build(g, true); }
    // ---- sand + charcoal filter on a tripod, a pot under it
    { const g = this.piece("filter", FILTER[0], FILTER[2]), b = new Batch();
      for (let i = 0; i < 3; i++) { const a = i * 2.1; b.add(CYL(0.025, 0.03, 1.1, 5), woodD, M(Math.sin(a) * 0.3, 0.55, Math.cos(a) * 0.3, 1, 1, 1, 0, Math.cos(a) * 0.2, -Math.sin(a) * 0.2)); }
      b.add(CYL(0.3, 0.2, 0.2, 14), C("pebI", "#8a8a90"), M(0, 0.95, 0)); b.add(CYL(0.2, 0.2, 0.2, 14), C("sandF", "#e8d8a8"), M(0, 0.75, 0)); b.add(CYL(0.2, 0.2, 0.2, 14), C("charI", "#1d1d22"), M(0, 0.55, 0));
      b.add(CYL(0.22, 0.17, 0.26, 12), clay, M(0, 0.15, 0)); b.add(CYL(0.19, 0.19, 0.03, 12), C("potW", "#52bfe6"), M(0, 0.27, 0)); b.build(g, true); }
    // ---- campfire with a coconut-shell pot
    { const g = this.piece("fire", FIRE[0], FIRE[2], false), b = new Batch();
      for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; b.add(SPH(1, 6, 4), stone, M(Math.sin(a) * 0.6, 0.1, Math.cos(a) * 0.6, 0.2, 0.15, 0.2)); }
      b.add(new THREE.BoxGeometry(0.08, 0.08, 0.9), woodD, M(0, 0.12, 0, 1, 1, 1, 0.5)); b.add(new THREE.BoxGeometry(0.08, 0.08, 0.9), wood, M(0, 0.16, 0, 1, 1, 1, -0.6));
      b.add(HEMI, C("shellI", "#5a3d22"), M(0.0, 0.72, 0.0, 0.26, -0.2, 0.26, 0, Math.PI)); b.add(CYL(0.26, 0.26, 0.02, 12), C("shellW", "#52bfe6"), M(0, 0.72, 0)); b.build(g, true);
      this.flame(g, 0, 0.45, 0, 0.8, () => true); }
    // ---- shelter with palm leaves
    { const g = this.piece("shelter", SHEL[0], SHEL[2]), b = new Batch(); B(b, woodD, -1.4, 0, -0.9, -1.3, 1.9, -0.8); B(b, woodD, 1.3, 0, -0.9, 1.4, 1.9, -0.8); B(b, woodD, -1.4, 0, 0.9, -1.3, 0.9, 1.0); B(b, woodD, 1.3, 0, 0.9, 1.4, 0.9, 1.0);
      B(b, wood, -1.45, 1.85, -0.9, 1.45, 1.95, -0.8); b.add(new THREE.BoxGeometry(3.0, 0.09, 2.3), leaf, M(0, 1.35, 0.0, 1, 1, 1, 0, 0.85)); b.add(new THREE.BoxGeometry(3.0, 0.09, 1.0), C("roofLeaf2I", "#3d8f45"), M(0, 1.2, 0.5, 1, 1, 1, 0, 0.5));
      b.add(new THREE.BoxGeometry(2.4, 0.12, 1.6), C("bedI", "#d9c37a"), M(0, 0.08, 0)); b.build(g, true); }
    // ---- clay kiln
    { const g = this.piece("kiln", KILN[0], KILN[2]), b = new Batch(); b.add(HEMI, clay, M(0, 0, 0, 1.15, 1.0, 1.15)); b.add(CYL(0.2, 0.26, 1.0, 10), clayD, M(0.1, 1.25, -0.2)); B(b, dark, -0.34, 0.0, 0.8, 0.34, 0.5, 1.1);
      b.add(CYL(1.2, 1.2, 0.12, 16), clayD, M(0, 0.04, 0)); b.build(g, true);
      this.kilnGlow = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 0.06), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 1.3, 0.35) })); this.kilnGlow.position.set(0, 0.26, 1.07); this.kilnGlow.layers.set(NOINK); g.add(this.kilnGlow); }
    // ---- house
    { const g = this.piece("house", HOUSE[0], HOUSE[2]), b = new Batch(); B(b, plank, -1.7, 0, -1.3, 1.7, 2.2, 1.3, 1.6);
      b.add(new THREE.BoxGeometry(4.0, 0.16, 1.9), thatch, M(0, 2.55, -0.62, 1, 1, 1, 0, 0.62)); b.add(new THREE.BoxGeometry(4.0, 0.16, 1.9), thatch, M(0, 2.55, 0.62, 1, 1, 1, 0, -0.62)); B(b, woodD, -2.0, 3.0, -0.07, 2.0, 3.12, 0.07);
      B(b, dark, -0.4, 0, 1.29, 0.4, 1.7, 1.34); B(b, woodD, 0.9, 1.0, 1.29, 1.5, 1.6, 1.34); B(b, woodD, -1.7, 0, 1.3, 1.7, 0.1, 1.9);
      b.build(g, true); this.winMat = gl("win", new THREE.Color(0.6, 0.55, 0.4)); const w = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), this.winMat); w.position.set(1.2, 1.3, 1.36); w.layers.set(NOINK); g.add(w); }
    // ---- garden rows (sprouts)
    { const g = this.piece("garden", GARD[0], GARD[2]), b = new Batch(); for (let r = 0; r < 3; r++) { B(b, C("soilI", "#7a5230"), -1.5, 0, -1.2 + r * 1.0, 1.5, 0.22, -0.8 + r * 1.0);
        for (let i = 0; i < 6; i++) b.add(new THREE.ConeGeometry(0.1, 0.5, 5), C("sproutI", "#58b848"), M(-1.3 + i * 0.52, 0.45, -1.0 + r * 1.0)); }
      for (let i = 0; i < 5; i++) B(b, woodD, -1.8 + i * 0.9, 0, 1.2, -1.74 + i * 0.9, 0.7, 1.26); b.build(g, true); }
    // ---- fish traps in the shallows
    { const g = this.piece("traps", TRAPS[0], TRAPS[2]), b = new Batch(); for (let i = 0; i < 3; i++) { b.add(CYL(0.28, 0.2, 0.8, 8), C("wickerI", "#b88a4a"), M(-0.5 + i * 0.6, 0.35, 0.3 * i, 1, 1, 1, 0, 0, 0.5)); } b.build(g, true); }
    // ---- rain barrels with a little roof
    { const g = this.piece("barrels", HOUSE[0] + 2.8, HOUSE[2] + 0.9), b = new Batch(); for (const dx of [-0.35, 0.35]) { b.add(CYL(0.3, 0.3, 0.7, 12), woodD, M(dx, 0.35, 0)); b.add(CYL(0.27, 0.27, 0.02, 12), C("barW", "#52bfe6"), M(dx, 0.66, 0)); }
      b.add(new THREE.BoxGeometry(1.5, 0.05, 1.0), leaf, M(0, 1.5, 0, 1, 1, 1, 0, 0, 0.18)); B(b, woodD, -0.7, 0, -0.4, -0.64, 1.5, -0.34); B(b, woodD, 0.7, 0, -0.4, 0.76, 1.3, -0.34); b.build(g, true); }
    // ---- water wheel + generator + cable + lamp post
    { const g = this.piece("wheel", WHEEL[0], WHEEL[2], false), b = new Batch(); B(b, woodD, -0.08, 0, -0.95, 0.08, 1.6, -0.8); B(b, woodD, -0.08, 0, 0.8, 0.08, 1.6, 0.95); B(b, metal, -0.9, 0, 0.9, 0.2, 0.7, 1.7); b.add(new THREE.TorusGeometry(0.28, 0.07, 6, 14), cop, M(-0.3, 0.9, 1.3, 1, 1, 1, 0, 0, 0));
      B(b, dark, -0.5, 0.7, 1.15, -0.1, 0.8, 1.45); B(b, dark, -0.03, 0, 1.7, 0.03, 0.04, 6.9); b.build(g, true);
      const w = new THREE.Group(); w.position.set(0, 0.95, 0); g.add(w); this.wheel = w;
      // spokes lie in the y-z plane: rebuild paddles around the x axis
      const wb2 = new Batch();
      for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; wb2.add(new THREE.BoxGeometry(0.5, 0.1, 0.34), wood, M(0, Math.cos(a) * 0.9, Math.sin(a) * 0.9, 1, 1, 1, 0, -a, 0)); }
      for (let i = 0; i < 4; i++) wb2.add(new THREE.BoxGeometry(0.1, 0.07, 1.8), woodD, M(0, 0, 0, 1, 1, 1, 0, (i / 4) * Math.PI, 0)); wb2.add(CYL(0.1, 0.1, 0.9, 8), woodD, M(0, 0, 0, 1, 1, 1, 0, 0, Math.PI / 2));
      wb2.build(w, true); }
    { const g = this.piece("lamp", LAMP[0], LAMP[2], false), b = new Batch(); B(b, woodD, -0.06, 0, -0.06, 0.06, 2.6, 0.06); B(b, woodD, -0.06, 2.5, -0.06, 0.5, 2.6, 0.06); b.build(g, true);
      this.lampBulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.5, 0.45) })); this.lampBulb.position.set(0.47, 2.42, 0); this.lampBulb.layers.set(NOINK); g.add(this.lampBulb);
    }
    // ---- chairs (yours and the empty one)
    { const g = this.piece("chairs", CHAIR[0], CHAIR[2], false), b = new Batch(); for (const dx of [0, 1.1]) { B(b, wood, dx - 0.3, 0.42, -0.3, dx + 0.3, 0.5, 0.3); B(b, woodD, dx - 0.3, 0, -0.3, dx - 0.24, 0.42, -0.24); B(b, woodD, dx + 0.24, 0, -0.3, dx + 0.3, 0.42, -0.24); B(b, woodD, dx - 0.3, 0, 0.24, dx - 0.24, 0.42, 0.3); B(b, woodD, dx + 0.24, 0, 0.24, dx + 0.3, 0.42, 0.3); B(b, woodD, dx - 0.3, 0.5, -0.3, dx + 0.3, 1.0, -0.24); }
      b.build(g, true); }
    // ---- boat (sits on the sand, then sails)
    { const R = this.boat, b = new Batch(); b.add(BOWL, C("hullI", "#a8683c"), M(0, 0.7, 0, 0.95, 0.7, 2.5)); b.add(CYL(1, 1, 0.06, 20), C("deckI", "#d9b06a"), M(0, 0.69, 0, 0.9, 1, 2.35)); b.add(new THREE.TorusGeometry(1, 0.05, 6, 24), woodD, M(0, 0.7, 0, 0.95, 1, 2.5, 0, Math.PI / 2));
      b.add(CYL(0.07, 0.09, 3.9, 8), woodD, M(0, 2.55, 0.4)); b.build(R, true);
      this.sail = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ color: "#f6ecd4", side: THREE.DoubleSide }));
      const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, 3.4, 0, 0, 0, -1.7, 0, 0, 0, 0, 0, -1.7, 0, 3.4, 0], 3));
      sg.setAttribute("normal", new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0], 3)); this.sail.geometry = sg; this.sail.material = new THREE.MeshBasicMaterial({ color: "#fbf1d8", side: THREE.DoubleSide }); this.sail.position.set(0.05, 0.85, 0.4); this.sail.castShadow = true; R.add(this.sail);
      this.root.add(R); this.P.boat = { g: R, grow: false }; R.visible = false; }
    // ---- radio tower + hut
    { const g = this.piece("radio", RADIO[0], RADIO[2]), b = new Batch(); b.add(CYL(0.07, 0.1, 7.0, 8), metal, M(0, 3.5, 0)); for (const y of [2.5, 4.2, 5.8]) { B(b, metal, -0.7 + (y - 2.5) * 0.08, y, -0.03, 0.7 - (y - 2.5) * 0.08, y + 0.05, 0.03); }
      for (const [dx, dz] of [[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]]) B(b, metal, dx * 0.5 - 0.01, 0, dz * 0.5 - 0.01, dx * 0.5 + 0.01, 0.01, dz * 0.5 + 0.01);
      B(b, plank, 0.9, 0, -0.6, 2.3, 1.5, 0.7, 1.6); b.add(new THREE.BoxGeometry(1.8, 0.1, 1.5), thatch, M(1.6, 1.58, 0.05, 1, 1, 1, 0, 0, 0.1)); b.build(g, true);
      this.radioLight = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 0.1, 0.1) })); this.radioLight.position.set(0, 7.1, 0); this.radioLight.layers.set(NOINK); g.add(this.radioLight); }
    this.flame(this.P.kiln.g, 0.0, 0.35, 1.0, 0.35, () => this.kilnOn);
  }
  private kilnOn = false;

  private shotSun(id: number, s: ShotDef) {
    const key = id + s.tod; let v = this.sunCache.get(key);
    if (v) return v;
    let fx = 0, fz = 0;
    for (let f = s.a; f < s.b; f += 4) { const c = camAt(id, f), x = c.look[0] - c.pos[0], z = c.look[2] - c.pos[2], n = Math.hypot(x, z) || 1; fx += x / n; fz += z / n; }
    const n = Math.hypot(fx, fz) || 1; fx /= n; fz /= n;
    const L = LIGHTS.day, az = THREE.MathUtils.degToRad(L.az), el = THREE.MathUtils.degToRad(s.tod === "gold" ? 24 : s.tod === "night" ? 42 : 62);
    const hx = fx * Math.cos(az) - fz * Math.sin(az), hz = fz * Math.cos(az) + fx * Math.sin(az);
    v = new THREE.Vector3(hx * Math.cos(el), Math.sin(el), hz * Math.cos(el)).normalize();
    this.sunCache.set(key, v);
    return v;
  }
  private actor(i: number) { while (this.actors.length <= i) this.actors.push(new Actor(this.root)); return this.actors[i]; }
  private fx(i: number) { while (this.fxs.length <= i) this.fxs.push(new Fx(this.root)); return this.fxs[i]; }

  update(id: number, f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene) {
    const t = f / FPS, s = ALL[id - 1], L = LIGHTS.day, era = s.era, night = s.tod === "night";
    const c = camAt(id, f);
    cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll);
    cam.fov = c.fov; cam.near = 0.05; cam.far = 700; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look);
    cam.layers.enable(NOINK);
    const sunDir = this.shotSun(id, s);
    // ---- pieces: built by the timeline (era 1), all there (era 2) or none (era 0)
    const prog = (n: string) => (era === 2 ? 1 : era === 0 ? 0 : clamp01((t - TP[n][0]) / TP[n][1]));
    for (const [n, p] of Object.entries(this.P)) {
      if (n === "boat") continue;
      const k = prog(n); p.g.visible = k > 0.001; if (p.grow) p.g.scale.set(1, Math.max(0.001, glide(k)), 1); else p.g.scale.set(1, 1, 1);
    }
    // boat: pushed and sailing; sail unfurls while it is built
    { const kb = prog("boat"), b = boatAt(t), sailing = t > tw("empurra"), bob = sailing ? 0.06 * Math.sin(t * 2.1) : 0;
      this.boat.visible = kb > 0.001; this.boat.position.set(b[0], bob + (sailing ? 0.05 : 0), b[2]); this.boat.rotation.set(sailing ? 0.04 * Math.sin(t * 1.7) : 0, 0, sailing ? 0.05 * Math.sin(t * 1.3) : 0);
      this.boat.scale.set(1, Math.max(0.001, glide(Math.min(1, kb * 1.5))), 1); this.sail.scale.set(1, glide(clamp01((kb - 0.5) * 2)), glide(clamp01((kb - 0.5) * 2)));
      this.sail.visible = kb > 0.55; }
    this.wheel.rotation.x = t * 1.6;
    const lit = t >= tw("acende") && era !== 0, kilnOn = (era === 2 || t >= tw("funde")) && prog("kiln") > 0.9;
    this.kilnOn = kilnOn; this.kilnGlow.visible = kilnOn;
    (this.lampBulb.material as THREE.MeshBasicMaterial).color.setScalar(lit ? 1 : 0.4).multiply(lit ? new THREE.Color(3.0, 2.5, 1.5) : new THREE.Color(1, 1, 1));
    this.winMat.color.set(lit ? new THREE.Color(2.2, 1.7, 0.9) : new THREE.Color(0.6, 0.65, 0.7));
    // radio light: Morse while talking, else a slow blink
    const mor = (t > tw("morse") - 0.2 && t < tw("morse") + 3) || (t > tw("liga") + 0.4 && t < tw("liga") + 3.2);
    const on = mor ? Math.floor(t * 6) % 3 !== 2 : Math.floor(t * 1.2) % 2 === 0;
    (this.radioLight.material as THREE.MeshBasicMaterial).color.set(on ? new THREE.Color(3.0, 0.6, 0.4) : new THREE.Color(0.35, 0.08, 0.08));
    for (const fl of this.flames) { const parent = fl.m.parent as THREE.Object3D, vis = fl.on() && (parent === this.P.fire.g ? era === 2 || t >= TP.fire[0] : true) && parent.visible; fl.m.visible = vis;
      if (vis) { const k = 0.85 + 0.25 * Math.sin(t * 17 + fl.ph) + 0.1 * Math.sin(t * 29 + fl.ph * 2); fl.m.scale.set(fl.s * (0.9 + 0.1 * Math.sin(t * 13 + fl.ph)), fl.s * k, fl.s); } }
    // ---- light by time of day
    const tod = s.tod, gold = tod === "gold";
    this.hemi.color.set(night ? "#5a74b8" : gold ? "#ffd2a8" : "#bcd8f0"); this.hemi.groundColor.set(night ? "#1a2036" : gold ? "#8a6a60" : "#c8b88a"); this.hemi.intensity = night ? 0.22 : gold ? 0.55 : 0.7;
    this.sun.color.set(night ? "#9ab4ff" : gold ? "#ffb070" : "#fff0d0"); this.sun.intensity = night ? 1.1 : gold ? 2.3 : 2.5;
    this.sun.castShadow = true;
    const dist = cam.position.distanceTo(focus), Rr = THREE.MathUtils.clamp(dist * 1.15 + 5, 8, 40);
    this.sun.position.copy(focus).addScaledVector(sunDir, 60); this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera; sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 1; sc.far = 160; sc.updateProjectionMatrix();
    this.sun.shadow.bias = L.bias; this.sun.shadow.normalBias = L.normalBias * (Rr / 12);
    TONE.uLitCol.value.set(...(night ? [0.3, 0.42, 0.78] : gold ? [1.5, 1.05, 0.7] : [1.35, 1.25, 1.08]) as [number, number, number]);
    TONE.uShadeCol.value.set(...(night ? [0.12, 0.16, 0.32] : gold ? [0.38, 0.32, 0.46] : [0.36, 0.42, 0.55]) as [number, number, number]); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(...LOOK.day.bounce); TONE.uSat.value = LOOK.day.sat;
    WARM.uLitCol.value.set(1.3, 1.2, 1.05); WARM.uShadeCol.value.set(0.42, 0.42, 0.5); WARM.uShadeLift.value.set(0.06, 0.06, 0.08); WARM.uSheen.value.set(0.12, 0.11, 0.1);
    CHAR.uCharTint.value.set(...(night ? [0.72, 0.8, 1.05] : gold ? [1.08, 0.88, 0.72] : [1.0, 0.97, 0.93]) as [number, number, number]); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad; CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(0.85, 0.9, 1.0);
    this.fog.color.set(night ? "#0a1226" : gold ? "#f2c294" : "#bfe0f2"); this.fog.near = night ? 14 : 40; this.fog.far = night ? 90 : gold ? 220 : 160; scene.fog = this.fog; scene.background = this.fog.color;
    // ---- cast + effects
    const right = V(0, 0, 0).setFromMatrixColumn(cam.matrixWorld, 0);
    const st = stage(id, t, { pos: cam.position, right, sun: sunDir }, night);
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    let ai = 0;
    const used: Actor[] = [];
    for (const pl of st.places) {
      const sc2 = pl.scale ?? 1;
      if (!this.frustum.intersectsSphere(this.sph.set(this.v.set(pl.x, pl.y + 1.1 * sc2, pl.z), 3.5))) continue;
      const a = this.actor(ai++);
      const [w, h, kk] = pl.size ?? [300, 500, 0.5];
      a.r = this.pool.req(pl.key, w, h, kk, pl.draw);
      a.mesh.visible = true;
      a.mesh.position.set(pl.x, pl.y, pl.z);
      a.mesh.rotation.set(pl.pitch ?? 0, pl.yaw ?? Math.atan2(cam.position.x - pl.x, cam.position.z - pl.z), pl.roll ?? 0);
      a.mesh.scale.set((pl.mirror ? -sc2 : sc2) * (pl.sx ?? 1), sc2 * (pl.sy ?? 1), sc2);
      a.mesh.castShadow = false;
      used.push(a);
    }
    for (let i = ai; i < this.actors.length; i++) this.actors[i].mesh.visible = false;
    let fi = 0;
    const fused: Fx[] = [];
    for (const q of st.fx) {
      if (!this.frustum.intersectsSphere(this.sph.set(this.v.set(q.x, q.y, q.z), Math.max(q.w, q.h)))) continue;
      const e2 = this.fx(fi++);
      e2.r = this.pool.req(q.key, q.cw, q.ch, 1, q.draw);
      e2.use(!!q.soft);
      e2.mat.color.setScalar(q.hdr ?? 1); e2.soft.color.setScalar(q.hdr ?? 1);
      e2.mesh.visible = true;
      e2.mesh.renderOrder = 3;
      e2.mesh.position.set(q.x, q.y, q.z);
      if (q.flat) e2.mesh.rotation.set(-Math.PI / 2, 0, q.rot ?? 0);
      else if (q.wallYaw !== undefined) e2.mesh.rotation.set(0, q.wallYaw, q.rot ?? 0);
      else { e2.mesh.quaternion.copy(cam.quaternion); e2.mesh.rotateZ(q.rot ?? 0); }
      e2.mesh.scale.set(q.w, q.h, 1);
      fused.push(e2);
    }
    for (let i = fi; i < this.fxs.length; i++) this.fxs[i].mesh.visible = false;
    this.pool.flush();
    for (const a of used) a.bind();
    for (const e2 of fused) e2.bind();
    return focus;
  }
}
void GARD; void TRAPS; void KILN; void RADIO; void BOAT0; void CHAIR; void PALM_TALK;
