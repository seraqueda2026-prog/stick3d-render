// "A descida" world (same tower as "A plataforma"): two-tone light rig from the skill template; a vertical stack of identical concrete cells, each
// with a square hole in the middle of its floor, and the food platform that sinks through the holes on four chains
// (feast on top, cold scraps below). Interiors only: fog is the dark of the shaft.
import * as THREE from "three";
import { Batch, boxGeo, V, lam, Kit, setSight } from "./build";
import { ctex, rep } from "./paint";
import { LIGHTS, LOOK, LightPreset, LName } from "./lights";
import { TONE, CHAR } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import { FPS, ALL, camAt, ShotDef, SLAB, RH, RW, HOLE, LEVELS, PW, PT, Y, platAt, BOT, FLASHES, W_QUEBRADO } from "./story";

export const loadKit = () => Promise.resolve({} as Kit);

const rng = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const at = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
  new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(sx, sy, sz));
const glowMat = (r: number, g: number, b: number, fog = true) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), fog });
const B = (b: Batch, m: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tile = 0) =>
  b.add(boxGeo(V(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), V(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)), tile, true), m);
const sph = (b: Batch, m: THREE.Material, x: number, y: number, z: number, r: number, sy = 1, sx = 1) => b.add(new THREE.SphereGeometry(r, 14, 10), m, at(x, y, z, 0, 0, 0, sx, sy, 1));
const cy = (b: Batch, m: THREE.Material, x: number, y: number, z: number, r: number, h: number, rx = 0, rz = 0, n = 16, ry = 0) => b.add(new THREE.CylinderGeometry(r, r, h, n), m, at(x, y, z, ry, rx, rz));

// ---------------- textures ----------------
/** poured concrete wall: board-form lines, tie holes, water stains, scratched tally marks */
const wallTex = () => ctex("cellWall", 512, 512, (g, r) => {
  g.fillStyle = "#8d8a86"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 90; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,255,255,.05)" : "rgba(30,25,35,.08)"; g.beginPath(); g.ellipse(r() * 512, r() * 512, 10 + r() * 50, 6 + r() * 26, r() * 3, 0, 7); g.fill(); }
  g.strokeStyle = "rgba(40,30,40,.35)"; g.lineWidth = 4;
  for (const y of [128, 256, 384]) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }
  g.fillStyle = "rgba(40,30,40,.55)";
  for (const y of [64, 192, 320, 448]) for (const x of [96, 352]) { g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); }
  for (let i = 0; i < 5; i++) { const x = r() * 512, w = 18 + r() * 30, gr = g.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, "rgba(60,50,40,.25)"); gr.addColorStop(1, "rgba(60,50,40,0)"); g.fillStyle = gr; g.fillRect(x, 0, w, 300 + r() * 200); }
});
const tallyTex = () => ctex("tally", 256, 128, (g) => {
  g.clearRect(0, 0, 256, 128); g.strokeStyle = "rgba(240,236,226,.85)"; g.lineWidth = 6; g.lineCap = "round";
  for (let k = 0; k < 3; k++) { const x0 = 16 + k * 80; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(x0 + i * 14, 24); g.lineTo(x0 + i * 14 + 2, 104); g.stroke(); } g.beginPath(); g.moveTo(x0 - 8, 90); g.lineTo(x0 + 56, 36); g.stroke(); }
});
const floorTex = () => ctex("cellFloor", 512, 512, (g, r) => {
  g.fillStyle = "#77736f"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 140; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,255,255,.05)" : "rgba(30,25,35,.09)"; g.beginPath(); g.ellipse(r() * 512, r() * 512, 8 + r() * 40, 5 + r() * 22, r() * 3, 0, 7); g.fill(); }
  g.strokeStyle = "rgba(30,22,30,.45)"; g.lineWidth = 3;
  for (let i = 0; i < 4; i++) { let x = r() * 512, y = r() * 512; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (r() - 0.5) * 80; y += 20 + r() * 30; g.lineTo(x, y); } g.stroke(); }
});
/** the platform top: worn stone slab with a gold edge */
const slabTex = () => ctex("platTop", 512, 512, (g, r) => {
  g.fillStyle = "#b9aa92"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 80; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,255,255,.07)" : "rgba(60,40,30,.08)"; g.beginPath(); g.ellipse(r() * 512, r() * 512, 10 + r() * 40, 6 + r() * 20, r() * 3, 0, 7); g.fill(); }
  g.strokeStyle = "#241726"; g.lineWidth = 10; g.strokeRect(14, 14, 484, 484);
  g.strokeStyle = "#d9a441"; g.lineWidth = 8; g.strokeRect(30, 30, 452, 452);
});
const chainTexA = () => ctex("chainA", 64, 256, (g) => {
  g.clearRect(0, 0, 64, 256);
  for (let i = 0; i < 4; i++) {
    g.strokeStyle = "#241726"; g.lineWidth = 16; g.beginPath(); g.ellipse(32, i * 64 + 32, 18, 30, 0, 0, 7); g.stroke();
    g.strokeStyle = "#8a8f9a"; g.lineWidth = 8; g.beginPath(); g.ellipse(32, i * 64 + 32, 18, 30, 0, 0, 7); g.stroke();
  }
});

export class World {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight;
  private fog = new THREE.Fog("#101018", 5, 40);
  private sunCache = new Map<number, THREE.Vector3>();
  private plat = new THREE.Group(); private feast = new THREE.Group(); private scraps = new THREE.Group();
  private lamps = glowMat(3.2, 2.4, 1.3); private rim = glowMat(4.2, 3.0, 1.4, false);
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();

  constructor(_kit: Kit) {
    const R = this.root;
    this.hemi = new THREE.HemisphereLight("#cfe6ff", "#6c5c8c", 1.1);
    this.sun = new THREE.DirectionalLight("#fff0d6", 2.6);
    this.sun.castShadow = false;
    R.add(this.hemi, this.sun, this.sun.target);
    setSight([]);
    this.buildCells();
    this.buildPlatform();
    R.add(this.plat);
  }

  // ---------------- the stack of cells ----------------
  private buildCells() {
    const b = new Batch(), glow = new Batch(), r = rng(11), G = new THREE.Group();
    const wall = lam("cellWall", () => ({ map: rep(wallTex(), 1, 1) })), floor = lam("cellFloor", () => ({ map: floorTex() }));
    const lip = lam("lip", () => ({ color: "#4e4a52" })), bunk = lam("bunk", () => ({ color: "#8a8480" })), mat = lam("mattress", () => ({ color: "#6f7a88" }));
    const pipe = lam("pipe", () => ({ color: "#5a5f6a" })), iron = lam("cage", () => ({ color: "#2f2c36" })), sink = lam("sink", () => ({ color: "#b9bfc8" }));
    const tally = new THREE.MeshLambertMaterial({ map: tallyTex(), transparent: true, depthWrite: false });
    const W2 = RW + 0.3;
    for (let k = 0; k < LEVELS; k++) {
      const y0 = Y(k), s = k % 2 ? -1 : 1;
      // floor slab with the hole (its underside is the ceiling of the cell below)
      B(b, floor, -W2, y0 - SLAB, HOLE, W2, y0, W2, 4); B(b, floor, -W2, y0 - SLAB, -W2, W2, y0, -HOLE, 4);
      B(b, floor, HOLE, y0 - SLAB, -HOLE, W2, y0, HOLE, 4); B(b, floor, -W2, y0 - SLAB, -HOLE, -HOLE, y0, HOLE, 4);
      // the bottom level has no hole: the platform lands on it
      if (k === BOT) B(b, floor, -HOLE, y0 - SLAB, -HOLE, HOLE, y0, HOLE, 4);
      // the curb around the hole
      for (const q of [-1, 1]) { B(b, lip, -HOLE - 0.2, y0, q * HOLE, HOLE + 0.2, y0 + 0.08, q * (HOLE + 0.2)); B(b, lip, q * HOLE, y0, -HOLE, q * (HOLE + 0.2), y0 + 0.08, HOLE); }
      // walls
      B(b, wall, -W2, y0, -W2, W2, y0 + RH, -RW, 4); B(b, wall, -W2, y0, RW, W2, y0 + RH, W2, 4);
      B(b, wall, -W2, y0, -RW, -RW, y0 + RH, RW, 4); B(b, wall, RW, y0, -RW, W2, y0 + RH, RW, 4);
      // concrete bunk + mattress, a steel sink, a pipe under the ceiling, the caged lamp
      B(b, bunk, s * 2.2, y0, -RW, s * RW, y0 + 0.55, -RW + 1.0); B(b, mat, s * 2.3, y0 + 0.55, -RW + 0.05, s * (RW - 0.1), y0 + 0.68, -RW + 0.92);
      B(b, sink, -s * RW, y0 + 0.75, 2.2, -s * (RW - 0.5), y0 + 0.95, 2.8); B(b, iron, -s * RW, y0, 2.4, -s * (RW - 0.12), y0 + 0.75, 2.6);
      cy(b, pipe, 0, y0 + RH - 0.25, -RW + 0.25, 0.09, 2 * RW, 0, Math.PI / 2, 10);
      B(b, iron, -s * (RW - 0.25), y0 + 2.95, -1.75, -s * RW, y0 + 3.05, -1.25);
      const bulb = new THREE.SphereGeometry(0.13, 10, 8); bulb.translate(-s * (RW - 0.35), y0 + 3.2, -1.5); glow.add(bulb, this.lamps);
      for (const dz of [-0.17, 0, 0.17]) B(b, iron, -s * (RW - 0.36) - 0.015, y0 + 3.02, -1.5 + dz - 0.015, -s * (RW - 0.36) + 0.015, y0 + 3.38, -1.5 + dz + 0.015);
      // tally marks scratched on the wall
      const tm = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.6), tally); tm.position.set(-1.6 + r() * 2.4, y0 + 1.4 + r() * 0.6, -RW + 0.01); tm.layers.set(NOINK); G.add(tm);
    }
    b.build(G, false); glow.build(G, false);
    G.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.Material).type === "MeshBasicMaterial") m.layers.set(NOINK); });
    this.root.add(G);
  }

  // ---------------- the platform, its chains, the food ----------------
  private buildPlatform() {
    const b = new Batch(), P = this.plat;
    const top = lam("platTop", () => ({ map: slabTex() })), side = lam("platSide", () => ({ color: "#6a5a4a" }));
    B(b, top, -PW, -PT, -PW, PW, 0, PW);
    B(b, side, -PW - 0.04, -PT - 0.05, -PW - 0.04, PW + 0.04, -PT + 0.06, PW + 0.04);
    b.build(P, false);
    const rimG: THREE.BufferGeometry[] = [];
    for (const q of [-1, 1]) {
      const a = new THREE.BoxGeometry(2 * PW + 0.1, 0.05, 0.02); a.translate(0, -0.12, q * (PW + 0.01)); rimG.push(a);
      const c = new THREE.BoxGeometry(0.02, 0.05, 2 * PW + 0.1); c.translate(q * (PW + 0.01), -0.12, 0); rimG.push(c);
    }
    // the glowing frame under it: the light that comes down the shaft
    for (const q of [-1, 1]) for (const d of [0.25, 0.75]) {
      const a = new THREE.BoxGeometry(2 * PW * d, 0.02, 0.07); a.translate(0, -PT - 0.06, q * PW * d); rimG.push(a);
      const c = new THREE.BoxGeometry(0.07, 0.02, 2 * PW * d); c.translate(q * PW * d, -PT - 0.06, 0); rimG.push(c);
    }
    const rb = new Batch(); for (const g of rimG) rb.add(g, this.rim); rb.build(P, false);
    // four chains up from the corners, through every hole above
    const cm = new THREE.MeshLambertMaterial({ map: rep(chainTexA(), 1, 60 / 0.5), alphaTest: 0.5, side: THREE.DoubleSide });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const ry of [0, Math.PI / 2]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 60), cm); m.position.set(sx * (PW - 0.12), 30, sz * (PW - 0.12)); m.rotation.y = ry; m.layers.set(NOINK); P.add(m);
    }
    // the feast
    const f = new Batch(), r = rng(5);
    const plate = lam("plate", () => ({ color: "#f4f1ea" })), brown = lam("roast", () => ({ color: "#b8692f" })), bone = lam("bone", () => ({ color: "#f6ecd6" }));
    const pink = lam("cake", () => ({ color: "#ff9ec2" })), cream = lam("cream", () => ({ color: "#fffaf0" })), red = lam("redFruit", () => ({ color: "#e2453c" }));
    const grape = lam("grape", () => ({ color: "#7a3f9a" })), bread = lam("bread", () => ({ color: "#d9a65a" })), melon = lam("melon", () => ({ color: "#4fa14a" }));
    const orange = lam("orange", () => ({ color: "#ff9a2a" })), bottle = lam("bottle", () => ({ color: "#2f6a3a" })), gold = lam("goldCup", () => ({ color: "#e8b84a" }));
    const plateAt = (x: number, z: number, rr = 0.26) => cy(f, plate, x, 0.015, z, rr, 0.03, 0, 0, 20);
    plateAt(-0.45, 0.2, 0.38); sph(f, brown, -0.45, 0.2, 0.2, 0.3, 0.72, 1.25); for (const s of [-1, 1]) { cy(f, bone, -0.45 + s * 0.3, 0.3, 0.45, 0.035, 0.22, 0.9, s * 0.5, 8); sph(f, bone, -0.45 + s * 0.38, 0.33, 0.55, 0.05); }
    plateAt(0.55, -0.45, 0.32); cy(f, pink, 0.55, 0.17, -0.45, 0.25, 0.3); cy(f, cream, 0.55, 0.335, -0.45, 0.26, 0.05); sph(f, red, 0.55, 0.4, -0.45, 0.06);
    plateAt(0.6, 0.55); for (let i = 0; i < 11; i++) sph(f, grape, 0.6 + (r() - 0.5) * 0.22, 0.07 + r() * 0.12, 0.55 + (r() - 0.5) * 0.22, 0.055);
    for (const [x, z] of [[-0.75, -0.6], [-0.25, -0.8]]) sph(f, bread, x, 0.09, z, 0.14, 0.6, 1.6);
    { const h = new THREE.SphereGeometry(0.24, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2); f.add(h, melon, at(0.05, 0.0, 0.8, 0, 0, 0, 1, 0.9, 1)); cy(f, red, 0.05, 0.005, 0.8, 0.22, 0.01, 0, 0, 18); }
    for (const [x, z, m] of [[0.95, 0.05, red], [0.85, -0.05, orange], [-0.95, 0.85, orange], [0.2, -0.1, red]] as const) sph(f, m, x, 0.08, z, 0.08);
    for (const [x, z] of [[-0.05, -0.55], [-1.0, -0.05]]) { cy(f, bottle, x, 0.18, z, 0.05, 0.36, 0, 0, 10); cy(f, bottle, x, 0.4, z, 0.022, 0.1, 0, 0, 8); }
    for (const [x, z] of [[0.95, 0.75], [-0.9, 0.5]]) { cy(f, gold, x, 0.05, z, 0.04, 0.1, 0, 0, 10); cy(f, gold, x, 0.16, z, 0.06, 0.12, 0, 0, 10); }
    f.build(this.feast, false); P.add(this.feast);
    // the scraps: empty and tipped plates, bones, apple cores, a fish skeleton, crumbs
    const s = new Batch(), r2 = rng(17);
    const dirty = lam("dirtyPlate", () => ({ color: "#d6d0c2" })), core = lam("core", () => ({ color: "#efe3b0" })), crumb = lam("crumb", () => ({ color: "#c99a5a" }));
    for (const [x, z, tip] of [[-0.5, 0.25, 0], [0.55, -0.45, 0.35], [0.6, 0.55, 0], [-0.6, -0.6, -0.4]] as const) cy(s, dirty, x, 0.03 + Math.abs(tip) * 0.15, z, 0.28, 0.03, tip, 0, 20);
    for (const [x, z, a] of [[-0.45, 0.25, 0.4], [0.2, 0.6, -0.9], [-0.9, 0.0, 1.4]] as const) { cy(s, bone, x, 0.05, z, 0.03, 0.3, Math.PI / 2, 0, 8, a); for (const d of [-1, 1]) sph(s, bone, x + d * 0.15 * Math.sin(a), 0.05, z + d * 0.15 * Math.cos(a), 0.05); }
    for (const [x, z] of [[0.55, -0.4], [0.95, 0.4]]) { cy(s, core, x, 0.09, z, 0.035, 0.14, 0, 0, 8); sph(s, red, x, 0.17, z, 0.06, 0.4); sph(s, red, x, 0.02, z, 0.06, 0.4); }
    { const x0 = -0.1, z0 = -0.15; B(s, bone, x0 - 0.3, 0.02, z0 - 0.012, x0 + 0.25, 0.04, z0 + 0.012); for (let i = 0; i < 6; i++) B(s, bone, x0 - 0.22 + i * 0.08, 0.02, z0 - 0.1, x0 - 0.21 + i * 0.08, 0.035, z0 + 0.1); sph(s, bone, x0 + 0.3, 0.05, z0, 0.07, 0.6, 1.3); }
    for (let i = 0; i < 26; i++) sph(s, crumb, (r2() - 0.5) * 2.2, 0.02, (r2() - 0.5) * 2.2, 0.025 + r2() * 0.02, 0.7);
    s.build(this.scraps, false); P.add(this.scraps);
  }

  private shotSun(id: number, s: ShotDef, L: LightPreset) {
    let v = this.sunCache.get(id);
    if (v) return v;
    let fx = 0, fz = 0;
    for (let f = s.a; f < s.b; f += 3) {
      const c = camAt(id, f), x = c.look[0] - c.pos[0], z = c.look[2] - c.pos[2], n = Math.hypot(x, z) || 1;
      fx += x / n; fz += z / n;
    }
    const n = Math.hypot(fx, fz) || 1; fx /= n; fz /= n;
    const az = THREE.MathUtils.degToRad(L.az), el = THREE.MathUtils.degToRad(L.el);
    const hx = fx * Math.cos(az) - fz * Math.sin(az), hz = fz * Math.cos(az) + fx * Math.sin(az);
    v = new THREE.Vector3(hx * Math.cos(el), Math.sin(el), hz * Math.cos(el)).normalize();
    this.sunCache.set(id, v);
    return v;
  }
  private actor(i: number) { while (this.actors.length <= i) this.actors.push(new Actor(this.root)); return this.actors[i]; }
  private fx(i: number) { while (this.fxs.length <= i) this.fxs.push(new Fx(this.root)); return this.fxs[i]; }

  update(id: number, f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene) {
    const t = f / FPS, s = ALL[id - 1], L = LIGHTS[s.light];
    const c = camAt(id, f);
    cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll);
    cam.fov = c.fov; cam.near = 0.05; cam.far = 400; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look);
    cam.layers.enable(NOINK);
    const ln = s.light as LName, sunDir = this.shotSun(id, s, L);
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    this.sun.position.copy(focus).addScaledVector(sunDir, 400); this.sun.target.position.copy(focus);
    const fl = Math.max(0, ...FLASHES.map((a) => (f >= a && f < a + 4 ? [0.8, 0.5, 0.25, 0.1][Math.floor(f - a)] : 0)));
    const L3 = (a: number[], b: number[]) => a.map((v, i) => v + (b[i] - v) * fl) as [number, number, number];
    // per-shot mood: cold concrete, warm on the top floor, near black when the chains creak
    const MOOD: Record<number, [[number, number, number], [number, number, number], [number, number, number]]> = {
      1: [[0.95, 1.0, 1.15], [0.2, 0.21, 0.32], [0.92, 0.94, 1.02]],
      2: [[1.65, 1.15, 0.7], [0.36, 0.25, 0.3], [1.05, 0.9, 0.75]],
      3: [[1.2, 1.08, 0.95], [0.23, 0.22, 0.32], [1.02, 0.96, 0.92]],
      4: [[0.8, 0.82, 1.05], [0.14, 0.15, 0.26], [0.85, 0.86, 0.95]],
      5: [[1.15, 1.0, 0.88], [0.22, 0.2, 0.3], [1.0, 0.95, 0.9]],
      6: [[0.8, 0.85, 1.1], [0.15, 0.17, 0.28], [0.88, 0.9, 1.0]],
      7: [[1.0, 0.92, 0.85], [0.18, 0.17, 0.27], [0.98, 0.93, 0.9]],
      8: [[0.78, 0.82, 1.08], [0.13, 0.15, 0.26], [0.86, 0.88, 0.98]],
      9: [[0.72, 0.78, 1.05], [0.12, 0.14, 0.25], [0.84, 0.86, 0.98]],
      10: [[0.55, 0.55, 0.75], [0.08, 0.08, 0.14], [0.7, 0.7, 0.82]],
      11: [[0.85, 0.78, 0.75], [0.12, 0.11, 0.18], [0.9, 0.85, 0.85]],
      12: [[0.85, 0.78, 0.75], [0.12, 0.11, 0.18], [0.9, 0.85, 0.85]],
    };
    const [lit, shade, ct] = MOOD[id];
    TONE.uLitCol.value.set(...L3(lit, [2.2, 2.3, 2.6])); TONE.uShadeCol.value.set(...L3(shade, [0.5, 0.55, 0.8])); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(...LOOK[ln].bounce); TONE.uSat.value = LOOK[ln].sat;
    CHAR.uCharTint.value.set(...L3(ct, [1.3, 1.35, 1.5])); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);
    const FOG: Record<number, [string, number, number]> = {
      1: ["#101018", 6, 44], 2: ["#2a1c14", 8, 50], 3: ["#16141c", 7, 50], 4: ["#0a0a14", 8, 60], 5: ["#14121a", 5, 36], 6: ["#0c1220", 5, 34],
      7: ["#12101a", 5, 34], 8: ["#0a0e1a", 4, 30], 9: ["#080c16", 4, 28], 10: ["#050508", 3, 22], 11: ["#060508", 4, 24], 12: ["#060508", 4, 26],
    };
    const [fc, fn, ff] = FOG[id];
    this.fog.color.set(fc); this.fog.near = fn; this.fog.far = ff;
    scene.fog = this.fog; scene.background = this.fog.color;
    // ---- set pieces ----
    const p = platAt(id, t);
    this.plat.visible = p.on; this.plat.position.y = p.y; this.rim.color.setRGB(4.2 * p.glow, 3.0 * p.glow, 1.4 * p.glow);
    this.feast.visible = p.full; this.scraps.visible = !p.full;
    const fk = 0.88 + 0.12 * Math.sin(t * 11) * Math.sin(t * 4.3), dim = id >= 10 ? (id === 12 && t > W_QUEBRADO ? 0.7 + 1.2 * Math.exp(-(t - W_QUEBRADO) / 0.5) : 0.25) : id >= 8 ? 0.55 : 1;
    this.lamps.color.setRGB(3.2 * fk * dim, 2.4 * fk * dim, 1.3 * fk * dim);
    // ---- cast + effects ----
    const right = V(0, 0, 0).setFromMatrixColumn(cam.matrixWorld, 0);
    const st = stage(id, t, { pos: cam.position, right });
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    let ai = 0;
    const used: Actor[] = [];
    for (const pl of st.places) {
      const sc2 = pl.scale ?? 1;
      if (!this.frustum.intersectsSphere(this.sph.set(this.v.set(pl.x, pl.y + 1.1 * sc2, pl.z), 3.5))) continue;
      const a = this.actor(ai++);
      const [w, h, k] = pl.size ?? [300, 500, 0.5];
      a.r = this.pool.req(pl.key, w, h, k, pl.draw);
      a.mesh.visible = true;
      a.mesh.position.set(pl.x, pl.y, pl.z);
      a.mesh.rotation.set(pl.pitch ?? 0, pl.yaw ?? Math.atan2(cam.position.x - pl.x, cam.position.z - pl.z), pl.roll ?? 0);
      a.mesh.scale.set(pl.mirror ? -sc2 : sc2, sc2, sc2);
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
      e2.mesh.visible = true;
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
