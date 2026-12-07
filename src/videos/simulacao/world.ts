// "A simulação" world: two-tone light rig from the skill template. A night city grid of towers (painted window
// facades, gravel roofs with parapets, water tanks, AC units), streets with parked cars and lamps; the whole city can
// swap to green falling code (codeAt). Far from town: the dead-end corridor and the real-world chair room.
import * as THREE from "three";
import { Batch, boxGeo, V, lam, Kit, setSight } from "./build";
import { ctex, rep } from "./paint";
import { LIGHTS, LOOK, LightPreset, LName } from "./lights";
import { TONE, CHAR } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import { FPS, ALL, camAt, ShotDef, FLASHES, PITCH, HALF, GRID, RA, RB, CX, CZ, CW, CH, PX, codeAt, W_GRAVIDADE } from "./story";

export const loadKit = () => Promise.resolve({} as Kit);

const rng = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const at = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) =>
  new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1));
const glowMat = (r: number, g: number, b: number, fog = true) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), fog });
const B = (b: Batch, m: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tile = 0) =>
  b.add(boxGeo(V(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), V(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)), tile, true), m);
const cy = (b: Batch, m: THREE.Material, x: number, y: number, z: number, r: number, h: number, rx = 0, rz = 0, n = 16) => b.add(new THREE.CylinderGeometry(r, r, h, n), m, at(x, y, z, 0, rx, rz));

// ---------------- textures ----------------
/** night facade, 12 x 12 m per tile: 4 floors x 4 windows, some lit warm / cold */
const facadeTex = (k: number) => ctex("facade" + k, 512, 512, (g, r) => {
  const wall = ["#1f2a3c", "#2a2634", "#1c3036"][k % 3], off = ["#2e4260", "#3a3450", "#284a52"][k % 3];
  g.fillStyle = wall; g.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 4; row++) {
    g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(0, row * 128 + 112, 512, 10);
    for (let col = 0; col < 4; col++) {
      const x = col * 128 + 22, y = row * 128 + 26, q = r();
      g.fillStyle = "#0b0a10"; g.fillRect(x - 5, y - 5, 94, 78);
      g.fillStyle = q < 0.22 ? "#ffd98a" : q < 0.32 ? "#a9ecff" : q < 0.36 ? "#7dffa0" : off; g.fillRect(x, y, 84, 68);
      if (q < 0.36) { g.fillStyle = "rgba(255,255,255,.25)"; g.fillRect(x, y, 84, 14); }
      g.fillStyle = "#0b0a10"; g.fillRect(x + 40, y, 4, 68);
    }
  }
});
const gravelTex = () => ctex("gravel", 512, 512, (g, r) => {
  g.fillStyle = "#5a5c66"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 900; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,255,255,.07)" : "rgba(10,10,20,.12)"; g.fillRect(r() * 512, r() * 512, 3 + r() * 6, 3 + r() * 6); }
  g.strokeStyle = "rgba(20,20,30,.35)"; g.lineWidth = 4;
  for (const v of [0, 256]) { g.beginPath(); g.moveTo(v, 0); g.lineTo(v, 512); g.stroke(); g.beginPath(); g.moveTo(0, v); g.lineTo(512, v); g.stroke(); }
});
const asphaltTex = () => ctex("asphalt", 512, 512, (g, r) => {
  g.fillStyle = "#24262e"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 500; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,255,255,.04)" : "rgba(0,0,0,.1)"; g.fillRect(r() * 512, r() * 512, 2 + r() * 5, 2 + r() * 5); }
});
/** falling green code: mirrored digits/letters in columns, bright heads, 512 x 1024 */
export const codeTex = () => ctex("code", 512, 1024, (g, r) => {
  g.fillStyle = "#020a04"; g.fillRect(0, 0, 512, 1024);
  const CH2 = "0123456789ABCDEFZ#$%<>=+*:";
  g.font = "bold 30px DejaVu Sans Mono, monospace"; g.textAlign = "center"; g.textBaseline = "middle";
  for (let c = 0; c < 16; c++) {
    const x = 16 + c * 32, head = r() * 1024, len = 300 + r() * 500;
    for (let y = 16; y < 1024; y += 32) {
      const d = ((head - y) % 1024 + 1024) % 1024, k = d < len ? 1 - d / len : 0.08;
      g.fillStyle = d < 32 ? "#e6ffe9" : `rgba(70,255,120,${(0.15 + 0.85 * k).toFixed(2)})`;
      g.save(); g.translate(x, y); g.scale(-1, 1); g.fillText(CH2[Math.floor(r() * CH2.length)], 0, 0); g.restore();
    }
  }
});
const doorTex = () => ctex("hallDoor", 256, 512, (g) => {
  g.fillStyle = "#8a8f7c"; g.fillRect(0, 0, 256, 512);
  g.fillStyle = "#5a4a3a"; g.fillRect(40, 60, 176, 452); g.strokeStyle = "#241726"; g.lineWidth = 8; g.strokeRect(40, 60, 176, 452);
  g.fillStyle = "#d9b86a"; g.beginPath(); g.arc(186, 300, 10, 0, 7); g.fill();
  g.fillStyle = "#e8e4d4"; g.fillRect(100, 110, 56, 30); g.fillStyle = "#241726"; g.font = "bold 24px Arial"; g.textAlign = "center"; g.fillText("1" + "0" + "1", 128, 134);
});
const hallWallTex = () => ctex("hallWall", 512, 512, (g, r) => {
  g.fillStyle = "#8a8f7c"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 60; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,255,255,.05)" : "rgba(30,40,20,.08)"; g.beginPath(); g.ellipse(r() * 512, r() * 512, 10 + r() * 50, 6 + r() * 30, 0, 0, 7); g.fill(); }
  g.fillStyle = "#4e5246"; g.fillRect(0, 440, 512, 72);
});
const tileTex = () => ctex("hallFloor", 512, 512, (g) => {
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g.fillStyle = (i + j) % 2 ? "#4a4d44" : "#5e6156"; g.fillRect(i * 64, j * 64, 64, 64); }
});

export class World {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight;
  private fog = new THREE.Fog("#101018", 5, 40);
  private sunCache = new Map<number, THREE.Vector3>();
  private city = new THREE.Group();
  private cars: THREE.Group[] = [];
  private codeMat: THREE.MeshBasicMaterial;
  private codeOn = false;
  /** sky dome: gives the background a finite depth (the lens blur turned the empty sky white at high CoC) */
  private sky = new THREE.Mesh(new THREE.SphereGeometry(450, 24, 12), new THREE.MeshBasicMaterial({ color: "#16243a", side: THREE.BackSide, fog: false }));
  private tubes = glowMat(2.2, 2.6, 2.0); private red = glowMat(3.0, 0.35, 0.25);
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();

  constructor(_kit: Kit) {
    const R = this.root;
    this.hemi = new THREE.HemisphereLight("#cfe6ff", "#6c5c8c", 1.1);
    this.sun = new THREE.DirectionalLight("#fff0d6", 2.6);
    this.sun.castShadow = false;
    R.add(this.hemi, this.sun, this.sun.target);
    setSight([]);
    const ct = codeTex(); ct.wrapS = ct.wrapT = THREE.RepeatWrapping;
    this.codeMat = new THREE.MeshBasicMaterial({ map: ct, fog: true });
    this.buildCity();
    this.buildHall();
    this.buildRoom();
    R.add(this.city);
    this.sky.layers.set(NOINK); R.add(this.sky);
  }

  // ---------------- the city ----------------
  private buildCity() {
    const b = new Batch(), glow = new Batch(), r = rng(23), G = this.city;
    const fac = [0, 1, 2].map((k) => new THREE.MeshBasicMaterial({ map: facadeTex(k), fog: true }));
    const roof = lam("roofGravel", () => ({ map: gravelTex() })), par = lam("parapet", () => ({ color: "#4c4e5c" }));
    const ground = lam("asphalt", () => ({ map: asphaltTex() })), walk = lam("sidewalk", () => ({ color: "#55576a" }));
    const tank = lam("tank", () => ({ color: "#8a5a3a" })), metal = lam("acUnit", () => ({ color: "#9aa0ac" })), dark = lam("darkMetal", () => ({ color: "#33353e" }));
    const lampM = glowMat(3.0, 2.6, 1.6);
    B(b, ground, -GRID * PITCH - 40, -0.2, -GRID * PITCH - 40, GRID * PITCH + 40, 0, GRID * PITCH + 40, 8);
    for (let i = -GRID; i <= GRID; i++) for (let j = -GRID; j <= GRID; j++) {
      const x = i * PITCH, z = j * PITCH, hw = i === 0 && j === 0 ? HALF : i === 1 && j === 0 ? HALF : HALF - r() * 2.5;
      const h = i === 0 && j === 0 ? RA : i === 1 && j === 0 ? RB : 16 + r() * 50 + (Math.abs(i) + Math.abs(j) > 4 ? 10 : 0);
      B(b, walk, x - hw - 2.5, 0, z - hw - 2.5, x + hw + 2.5, 0.15, z + hw + 2.5, 4);
      b.add(boxGeo(V(x - hw, 0, z - hw), V(x + hw, h, z + hw), 12, false), fac[(((i * 7 + j * 3) % 3) + 3) % 3]);
      B(b, roof, x - hw, h - 0.01, z - hw, x + hw, h + 0.05, z + hw, 6);
      for (const q of [-1, 1]) { B(b, par, x - hw, h, z + q * hw, x + hw, h + 0.9, z + q * (hw - 0.3)); B(b, par, x + q * hw, h, z - hw, x + q * (hw - 0.3), h + 0.9, z + hw); }
      // roof clutter: water tank on legs, AC units, a stair hut (kept off the z = 0 action line on roofs A/B)
      const tx = x + (r() - 0.5) * hw, tz = z - hw * 0.6;
      cy(b, tank, tx, h + 3.2, tz, 1.4, 2.6); cy(b, dark, tx, h + 4.6, tz, 1.5, 0.3);
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B(b, dark, tx + dx * 0.9 - 0.08, h, tz + dz * 0.9 - 0.08, tx + dx * 0.9 + 0.08, h + 1.9, tz + dz * 0.9 + 0.08);
      for (let k = 0; k < 3; k++) { const ax = x - hw + 2 + k * 2.4, az = z + hw - 3.2; B(b, metal, ax, h, az, ax + 1.6, h + 1.1, az + 1.4); }
      B(b, par, x + hw - 5, h, z - hw + 1, x + hw - 1.5, h + 2.6, z - hw + 4);
      // street lamps on the block corners
      for (const [dx, dz] of [[1, 1], [-1, 1]]) {
        const lx = x + dx * (hw + 2), lz = z + dz * (hw + 2);
        B(b, dark, lx - 0.08, 0, lz - 0.08, lx + 0.08, 5.5, lz + 0.08);
        const s = new THREE.SphereGeometry(0.3, 10, 8); s.translate(lx, 5.6, lz); glow.add(s, lampM);
      }
    }
    // the antenna on roof A
    B(b, dark, -7.5, RA, -7.5, -7.3, RA + 8, -7.3);
    b.build(G, false); glow.build(G, false);
    G.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.userData.mat = m.material; if (m.isMesh && (m.material as THREE.Material).type === "MeshBasicMaterial" && !(m.material as THREE.MeshBasicMaterial).map) m.layers.set(NOINK); });
    // parked cars (each its own group: gravity lets go of them in shot 4)
    const cols = ["#e2453c", "#ffd23a", "#3b8fd9", "#f4f1ea"];
    [[15, 30, 0], [15, -6, 0], [-15, 15, Math.PI / 2], [6, 15, Math.PI / 2], [15, 8, 0]].forEach(([x, z, ry], k) => {
      const cb = new Batch(), cg = new THREE.Group();
      const body = lam("car" + k, () => ({ color: cols[k % 4] })), glass = lam("carGlass", () => ({ color: "#2a3a55" })), tyre = lam("tyre", () => ({ color: "#141418" }));
      B(cb, body, -0.9, 0.35, -2.1, 0.9, 1.0, 2.1); B(cb, glass, -0.8, 1.0, -1.0, 0.8, 1.5, 0.9);
      for (const [wx, wz] of [[-0.9, -1.3], [0.9, -1.3], [-0.9, 1.3], [0.9, 1.3]]) cy(cb, tyre, wx, 0.36, wz, 0.36, 0.3, 0, Math.PI / 2, 12);
      cb.build(cg, false); cg.position.set(x, 0.15, z); cg.rotation.y = ry;
      cg.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.userData.mat = m.material; });
      cg.userData.base = [x, z, ry];
      this.cars.push(cg); G.add(cg);
    });
  }

  // ---------------- the dead-end corridor ----------------
  private buildHall() {
    const b = new Batch(), glow = new Batch(), G = new THREE.Group();
    const wall = lam("hallWall", () => ({ map: rep(hallWallTex(), 1, 1) })), floor = lam("hallFloor", () => ({ map: tileTex() })), ceil = lam("hallCeil", () => ({ color: "#b9bca8" }));
    const door = lam("hallDoor", () => ({ map: doorTex() })), endW = lam("hallEnd", () => ({ color: "#7a7f6c" }));
    const x0 = CX - CW, x1 = CX + CW;
    B(b, floor, x0 - 0.3, -0.2, CZ - 0.3, x1 + 0.3, 0, 6, 2);
    B(b, ceil, x0 - 0.3, CH, CZ - 0.3, x1 + 0.3, CH + 0.2, 6);
    B(b, wall, x0 - 0.3, 0, CZ - 0.3, x0, CH, 6, 2.9); B(b, wall, x1, 0, CZ - 0.3, x1 + 0.3, CH, 6, 2.9);
    B(b, endW, x0, 0, CZ - 0.3, x1, CH, CZ);
    for (let z = -3; z > CZ + 1; z -= 4.5) for (const s of [-1, 1]) {
      const xw = s < 0 ? x0 + 0.02 : x1 - 0.02, m = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 2.1), door);
      m.position.set(xw, 1.05, z + (s > 0 ? -2.2 : 0)); m.rotation.y = s < 0 ? Math.PI / 2 : -Math.PI / 2; G.add(m);
    }
    for (let z = 2; z > CZ; z -= 3.2) { const t = new THREE.BoxGeometry(0.25, 0.05, 1.4); t.translate(CX, CH - 0.03, z); glow.add(t, this.tubes); }
    b.build(G, false); glow.build(G, false);
    G.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.material === this.tubes) m.layers.set(NOINK); });
    this.root.add(G);
  }

  // ---------------- the real world: the chair and its cables ----------------
  private buildRoom() {
    const b = new Batch(), glow = new Batch(), G = new THREE.Group();
    const wall = lam("roomWall", () => ({ color: "#3a2e34" })), floor = lam("roomFloor", () => ({ color: "#2a2228" })), metal = lam("chairMetal", () => ({ color: "#5a5f6a" }));
    const pad = lam("chairPad", () => ({ color: "#6a2e2a" })), cable = lam("cable", () => ({ color: "#1a1a20" })), pipe = lam("roomPipe", () => ({ color: "#4a4450" }));
    B(b, floor, PX - 6, -0.2, -6, PX + 6, 0, 6); B(b, wall, PX - 6, 0, -3.2, PX + 6, 5, -3); B(b, wall, PX - 3.4, 0, -6, PX - 3.2, 5, 6); B(b, wall, PX + 3.2, 0, -6, PX + 3.4, 5, 6);
    B(b, wall, PX - 6, 4.2, -6, PX + 6, 4.4, 6);
    // the chair: base, seat, reclined back, head rest
    cy(b, metal, PX, 0.25, -0.1, 0.18, 0.5); B(b, pad, PX - 0.5, 0.45, -0.45, PX + 0.5, 0.6, 0.35);
    b.add(boxGeo(V(-0.5, 0, -0.08), V(0.5, 1.3, 0.08)), pad, at(PX, 0.55, -0.45, 0, -0.18, 0));
    B(b, pad, PX - 0.28, 1.75, -0.78, PX + 0.28, 2.05, -0.62);
    for (const s of [-1, 1]) B(b, metal, PX + s * 0.62, 0.45, -0.4, PX + s * 0.5, 0.9, 0.3);
    // cables from the back of his head up into the dark
    for (const [dx, dz] of [[-0.12, 0], [0.1, 0.05], [0, -0.1]]) {
      const p0 = V(PX + dx, 1.5, -0.3 + dz), p1 = V(PX + dx * 6, 4.2, -1.6 + dz), m = p0.clone().add(p1).multiplyScalar(0.5), d = p1.clone().sub(p0);
      const c = new THREE.CylinderGeometry(0.035, 0.035, d.length(), 8); c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())); c.translate(m.x, m.y, m.z); b.add(c, cable);
    }
    for (const y of [3.2, 3.6]) cy(b, pipe, PX, y, -2.9, 0.12, 12, 0, Math.PI / 2, 10);
    for (const x of [-2.2, 2.4]) { const s = new THREE.SphereGeometry(0.12, 10, 8); s.translate(PX + x, 3.4, -2.85); glow.add(s, this.red); }
    b.build(G, false); glow.build(G, false);
    G.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.material === this.red) m.layers.set(NOINK); });
    this.root.add(G);
  }

  private setCode(on: boolean, t: number) {
    this.codeMat.map!.offset.y = t * 0.35;
    if (on === this.codeOn) return;
    this.codeOn = on;
    this.city.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.userData.mat) m.material = on ? this.codeMat : m.userData.mat; });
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
    cam.fov = c.fov; cam.near = 0.05; cam.far = 600; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look);
    cam.layers.enable(NOINK);
    const ln = s.light as LName, sunDir = this.shotSun(id, s, L);
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    this.sun.position.copy(focus).addScaledVector(sunDir, 400); this.sun.target.position.copy(focus);
    const fl = Math.max(0, ...FLASHES.map((a) => (f >= a && f < a + 4 ? [0.8, 0.5, 0.25, 0.1][Math.floor(f - a)] : 0)));
    const L3 = (a: number[], b: number[]) => a.map((v, i) => v + (b[i] - v) * fl) as [number, number, number];
    const muzzle = id === 1 ? Math.max(0, ...[0.12, 0.5, 0.86, 1.2, 1.56].map((m) => (t >= m && t < m + 0.1 ? 1 : 0))) : 0;
    // per-shot mood: cool night roofs, green code, sickly corridor, red real world
    const NIGHT: [[number, number, number], [number, number, number], [number, number, number]] = [[1.0, 1.08, 1.3], [0.2, 0.24, 0.36], [0.95, 0.98, 1.08]];
    const MOOD: Record<number, typeof NIGHT> = {
      1: NIGHT, 2: [[0.95, 1.12, 1.2], [0.18, 0.26, 0.32], [0.92, 1.0, 1.05]], 3: [[0.95, 1.15, 1.1], [0.18, 0.28, 0.3], [0.92, 1.02, 0.98]],
      4: NIGHT, 5: NIGHT, 6: NIGHT, 7: [[0.9, 1.1, 1.15], [0.16, 0.24, 0.3], [0.9, 1.0, 1.02]], 8: [[1.5, 1.42, 1.5], [0.3, 0.3, 0.42], [1.12, 1.08, 1.12]],
      9: [[1.15, 1.25, 1.0], [0.24, 0.28, 0.22], [1.0, 1.04, 0.92]], 10: [[1.15, 1.25, 1.0], [0.24, 0.28, 0.22], [1.0, 1.04, 0.92]], 11: [[1.15, 1.25, 1.0], [0.24, 0.28, 0.22], [1.0, 1.04, 0.92]],
      12: [[1.5, 0.6, 0.55], [0.16, 0.08, 0.12], [1.1, 0.72, 0.72]],
    };
    const [lit, shade, ct] = MOOD[id];
    const mz = (v: [number, number, number]) => v.map((x, i) => x + muzzle * [1.2, 0.9, 0.3][i]) as [number, number, number];
    TONE.uLitCol.value.set(...L3(mz(lit), [2.2, 2.3, 2.6])); TONE.uShadeCol.value.set(...L3(shade, [0.5, 0.55, 0.8])); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(...LOOK[ln].bounce); TONE.uSat.value = LOOK[ln].sat;
    CHAR.uCharTint.value.set(...L3(mz(ct), [1.3, 1.35, 1.5])); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);
    const code = codeAt(id, t) > 0.5;
    const FOG: Record<number, [string, number, number]> = {
      1: ["#16243a", 30, 260], 2: ["#16283a", 30, 260], 3: ["#132a30", 30, 240], 4: ["#16243a", 50, 330], 5: ["#04140a", 50, 330], 6: ["#16243a", 40, 300],
      7: ["#14263a", 40, 280], 8: ["#1a2236", 30, 220], 9: ["#1a1f16", 6, 40], 10: ["#1a1f16", 6, 40], 11: ["#1a1f16", 6, 40], 12: ["#120608", 4, 16],
    };
    const [fc, fn, ff] = FOG[id];
    this.fog.color.set(code ? "#04140a" : fc); this.fog.near = fn; this.fog.far = ff;
    scene.fog = this.fog; scene.background = this.fog.color;
    this.sky.position.copy(cam.position); (this.sky.material as THREE.MeshBasicMaterial).color.copy(this.fog.color);
    this.setCode(code, t);
    // gravity lets go of the cars in shot 4
    const g = id === 4 ? smooth01((t - W_GRAVIDADE) / 1.6) : 0;
    this.cars.forEach((cg, k) => {
      const [x, z, ry] = cg.userData.base as number[], lift = g * (5 + 3 * k) + (id === 4 && t > W_GRAVIDADE ? 0.4 * Math.sin(t * 2 + k) : 0);
      cg.position.set(x, 0.15 + lift, z); cg.rotation.set(0.4 * g * Math.sin(k + 1), ry + 0.6 * g * (k % 2 ? 1 : -1), 0.3 * g * Math.cos(k));
    });
    this.red.color.setRGB(3.0 * (0.8 + 0.2 * Math.sin(t * 5)), 0.35, 0.25);
    this.tubes.color.setRGB(2.2, 2.6, 2.0).multiplyScalar(id >= 9 && id <= 11 ? 0.85 + 0.15 * (Math.sin(t * 37) > 0.93 ? 0 : 1) : 1);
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
const smooth01 = (x: number) => { const u = Math.max(0, Math.min(1, x)); return u * u * (3 - 2 * u); };
