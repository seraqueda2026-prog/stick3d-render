// "Mentiras" world: a corporate building at night. Lobby (dark marble floor, petrol-blue wall panels, gold trims,
// reception counter, elevator, revolving door, warm ceiling lamps), the glass office corridor full of lit offices, the
// colleague's desk, the graphite bathroom with a mirror (a mirrored room behind real glass) and a dark hallway with a
// single lamp. Same toon rig as the other shorts: two-tone world, flat character cards (cast.ts), shadows from one key.
import * as THREE from "three";
import { Batch, boxGeo, V, lam } from "./build";
import { ctex, rep } from "./paint";
import { LIGHTS, LOOK } from "./lights";
import { TONE, CHAR, WARM } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import { FPS, ALL, camAt, ShotDef, XO, XB, XH, DESK, MIRROR_Z } from "./story";

export const loadKit = () => Promise.resolve({} as Record<string, THREE.Object3D>);
const at = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) =>
  new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")), V(1, 1, 1));
const B = (b: Batch, m: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tile = 0) =>
  b.add(boxGeo(V(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), V(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)), tile, true), m);

// ---------------- painted textures ----------------
const marbleTex = () => ctex("marbleP", 512, 512, (g, r) => {
  g.fillStyle = "#2c3038"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? "#323742" : "#272a32"; g.fillRect(0, i * 128, 512, 128); }
  g.strokeStyle = "rgba(200,205,215,.22)"; g.lineWidth = 2;
  for (let k = 0; k < 9; k++) { g.beginPath(); let x = r() * 512, y = 0; g.moveTo(x, y); while (y < 512) { x += (r() - 0.5) * 60; y += 20 + r() * 30; g.lineTo(x, y); } g.stroke(); }
  g.strokeStyle = "rgba(10,12,16,.6)"; g.lineWidth = 3; for (let i = 0; i <= 512; i += 256) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.moveTo(0, i); g.lineTo(512, i); g.stroke(); }
});
const panelTex = () => ctex("panelP", 256, 512, (g) => {
  g.fillStyle = "#1d4652"; g.fillRect(0, 0, 256, 512);
  g.fillStyle = "#235561"; g.fillRect(14, 14, 228, 484);
  g.fillStyle = "rgba(255,255,255,.05)"; g.fillRect(14, 14, 228, 60);
  g.strokeStyle = "#0f2a32"; g.lineWidth = 6; g.strokeRect(14, 14, 228, 484);
});
const tileTex = () => ctex("tileP", 256, 256, (g, r) => {
  g.fillStyle = "#8a7660"; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 2; x++) { const v = 196 + Math.floor(r() * 14); g.fillStyle = `rgb(${v},${v - 20},${v - 52})`; g.fillRect(x * 128 + 3, y * 64 + 3, 122, 58); }
});
const carpetTex = () => ctex("carpetP", 256, 256, (g, r) => {
  g.fillStyle = "#2a2f3a"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2500; i++) { const v = 34 + Math.floor(r() * 18); g.fillStyle = `rgb(${v},${v + 4},${v + 12})`; g.fillRect(r() * 256, r() * 256, 2, 2); }
});
/** a lit office seen through the glass: back wall, shelves, window grid of the city */
const officeTex = () => ctex("officeP", 1024, 512, (g, r) => {
  g.fillStyle = "#c9d3dc"; g.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 4; i++) { const x = 40 + i * 250; g.fillStyle = "#0e1a2c"; g.fillRect(x, 60, 190, 200); for (let k = 0; k < 18; k++) { g.fillStyle = r() < 0.5 ? "#f2c96a" : "#3a4e6e"; g.fillRect(x + 10 + (k % 6) * 30, 80 + Math.floor(k / 6) * 60, 16, 30); } g.strokeStyle = "#8a96a4"; g.lineWidth = 8; g.strokeRect(x, 60, 190, 200); }
  g.fillStyle = "#8a6a4a"; g.fillRect(0, 300, 1024, 20); g.fillStyle = "#6f7a86"; g.fillRect(0, 320, 1024, 192);
});

export class World {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight;
  private fog = new THREE.Fog("#0c131c", 9, 40);
  private lobby = new THREE.Group(); private office = new THREE.Group(); private bath = new THREE.Group();
  private doorL!: THREE.Mesh; private doorR!: THREE.Mesh;
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();
  private sunCache = new Map<number, THREE.Vector3>();

  constructor(_kit: unknown) {
    const R = this.root;
    this.hemi = new THREE.HemisphereLight("#9fbad8", "#2a2c36", 0.6);
    this.sun = new THREE.DirectionalLight("#ffe3b8", 2.4); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048);
    R.add(this.hemi, this.sun, this.sun.target);
    this.buildLobby(); this.buildOffice(); this.buildHall(); this.buildBath();
    R.add(this.lobby, this.office, this.bath);
  }
  private lamp(G: THREE.Group, x: number, y: number, z: number, w = 0.9, d = 0.9, k = 2.2) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k * 0.86, k * 0.62) }));
    m.position.set(x, y, z); m.layers.set(NOINK); G.add(m);
  }
  private glass(G: THREE.Group, x0: number, x1: number, y0: number, y1: number, z: number, op = 0.14) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, y1 - y0), new THREE.MeshBasicMaterial({ color: "#a9d4e6", transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide }));
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, z); m.layers.set(NOINK); m.renderOrder = 2; G.add(m);
  }
  private buildLobby() {
    const G = this.lobby, b = new Batch(), bs = new Batch();
    const floor = lam("marbleP", () => ({ map: marbleTex() })), panel = lam("panelP", () => ({ map: panelTex() }));
    const gold = lam("goldP", () => ({ color: "#d9a93a" })), dark = lam("darkP", () => ({ color: "#1a1d24" })), ceil = lam("ceilP", () => ({ color: "#20242c" }));
    const cMarble = lam("cmarbleP", () => ({ map: rep(marbleTex(), 1, 1), color: "#d8dbe2" })), steel = lam("steelP", () => ({ color: "#8f97a3" }));
    B(b, floor, -12, -0.3, -12, 12, 0, 10, 3);
    B(b, panel, -12, 0, -6.6, 12, 4.4, -6.2, 1.2); B(b, panel, -9.4, 0, -12, -9.0, 4.4, 10, 1.2); B(b, panel, 9.0, 0, -12, 9.4, 4.4, 10, 1.2);
    B(b, panel, -12, 0, 9.6, 12, 4.4, 10, 1.2);
    B(b, gold, -12, 3.0, -6.22, 12, 3.06, -6.18); B(b, gold, -12, 0.12, -6.22, 12, 0.16, -6.18);
    B(b, ceil, -12, 4.4, -12, 12, 4.6, 10);
    for (const x of [-5, 5]) { B(b, dark, x - 0.35, 0, -4.0, x + 0.35, 4.4, -3.3); B(b, gold, x - 0.37, 2.9, -4.02, x + 0.37, 2.96, -3.28); }
    // reception counter (casts)
    B(bs, cMarble, -1.7, 0, -1.75, 1.7, 1.08, -1.0); B(bs, gold, -1.75, 1.08, -1.8, 1.75, 1.14, -0.95); B(bs, dark, -1.6, 0.0, -0.99, 1.6, 0.12, -0.97);
    // elevator at x 3.2: steel frame, lit cab, two sliding doors
    B(b, steel, 2.3, 0, -6.15, 2.45, 2.5, -6.0); B(b, steel, 3.95, 0, -6.15, 4.1, 2.5, -6.0); B(b, steel, 2.3, 2.5, -6.15, 4.1, 2.65, -6.0);
    B(b, lam("cabP", () => ({ color: "#c99a5a" })), 2.4, 0, -7.6, 4.0, 2.5, -6.6);
    this.lamp(G, 3.2, 2.45, -7.1, 1.2, 0.6, 2.6);
    const dm = lam("edoorP", () => ({ color: "#a8b0bb" }));
    this.doorL = new THREE.Mesh(new THREE.BoxGeometry(0.76, 2.5, 0.06), dm); this.doorR = new THREE.Mesh(new THREE.BoxGeometry(0.76, 2.5, 0.06), dm);
    for (const d of [this.doorL, this.doorR]) { d.position.set(0, 1.25, -6.08); d.receiveShadow = true; G.add(d); }
    // revolving door (left wall end): glass drum + gold rings
    const ring = lam("goldR", () => ({ color: "#d9a93a" }));
    for (const y of [0.05, 2.6]) b.add(new THREE.TorusGeometry(1.1, 0.05, 6, 28), ring, at(-6.5, y, -5.2, 0, Math.PI / 2));
    this.glass(G, -7.6, -5.4, 0, 2.6, -4.1, 0.18);
    // plant + bench
    b.add(new THREE.CylinderGeometry(0.3, 0.24, 0.6, 12), dark, at(-3.2, 0.3, -5.6)); b.add(new THREE.IcosahedronGeometry(0.6, 1), lam("plantP", () => ({ color: "#2f5a3c" })), at(-3.2, 1.1, -5.6));
    b.build(G, false); bs.build(G, true);
    for (const [x, z] of [[-3, -3], [0, -3], [3, -3], [-3, 1], [0, 1], [3, 1], [0, 4.5], [-3, 4.5], [3, 4.5]]) this.lamp(G, x, 4.38, z, 0.8, 0.8, 2.0);
  }
  private buildOffice() {
    const G = this.office, b = new Batch(), bs = new Batch();
    const carpet = lam("carpetP", () => ({ map: carpetTex() })), wall = lam("owallP", () => ({ color: "#2a3340" })), ceil = lam("ceilP", () => ({ color: "#20242c" }));
    const mull = lam("mullP", () => ({ color: "#3a404a" })), office = new THREE.MeshBasicMaterial({ map: rep(officeTex(), 3, 1), color: new THREE.Color(0.95, 0.95, 0.95) });
    B(b, carpet, XO - 10, -0.3, -9, XO + 18, 0, 8, 2);
    B(b, ceil, XO - 10, 3.3, -9, XO + 18, 3.5, 8);
    B(b, wall, XO - 10, 0, 7.6, XO + 18, 3.3, 8);
    // corridor: glass wall at z = -2 (x XO-9..XO+7) with lit offices behind (floor, desks, back wall picture)
    for (let x = XO - 9; x <= XO + 7.01; x += 2) B(b, mull, x - 0.04, 0, -2.04, x + 0.04, 3.3, -1.96);
    B(b, mull, XO - 9, 0, -2.06, XO + 7, 0.1, -1.94); B(b, mull, XO - 9, 2.6, -2.06, XO + 7, 2.68, -1.94);
    this.glass(G, XO - 9, XO + 7, 0, 3.3, -2.0, 0.12);
    const bk = new THREE.Mesh(new THREE.PlaneGeometry(16, 3.3), office); bk.position.set(XO - 1, 1.65, -6.8); bk.layers.set(NOINK); G.add(bk);
    const desk = lam("deskP", () => ({ color: "#d4d0c8" })), deskD = lam("deskDP", () => ({ color: "#4a4f58" }));
    for (let x = XO - 7; x <= XO + 5; x += 3) { B(bs, desk, x - 0.8, 0.72, -5.0, x + 0.8, 0.78, -4.2); B(bs, deskD, x - 0.75, 0, -4.95, x - 0.7, 0.72, -4.25); B(bs, deskD, x + 0.7, 0, -4.95, x + 0.75, 0.72, -4.25); B(bs, lam("monP", () => ({ color: "#1b2230" })), x - 0.3, 0.78, -4.95, x + 0.3, 1.18, -4.9); }
    for (let x = XO - 7; x <= XO + 5; x += 3) this.lamp(G, x, 3.28, -4.5, 1.2, 0.5, 2.0);
    for (let x = XO - 8; x <= XO + 8; x += 3) this.lamp(G, x, 3.28, 0.6, 0.6, 0.6, 1.6);
    // colleague's desk area (x XO+12): back wall with blinds, the desk, the laptop glowing blue
    B(b, wall, XO + 8, 0, -3.4, XO + 18, 3.3, -3.0); B(b, wall, XO + 7.6, 0, -9, XO + 8, 3.3, -2.0);
    const blind = lam("blindP", () => ({ color: "#8a95a4" }));
    for (let y = 1.0; y < 2.6; y += 0.12) B(b, blind, DESK[0] - 1.4, y, -2.99, DESK[0] + 1.4, y + 0.07, -2.97);
    B(b, lam("shelfP", () => ({ color: "#6a4f3a" })), DESK[0] + 2.0, 0, -2.95, DESK[0] + 3.2, 2.0, -2.6);
    B(bs, desk, DESK[0] - 0.95, 0.72, -0.45, DESK[0] + 0.95, 0.8, 0.25); B(bs, deskD, DESK[0] - 0.9, 0, -0.4, DESK[0] - 0.84, 0.72, 0.2); B(bs, deskD, DESK[0] + 0.84, 0, -0.4, DESK[0] + 0.9, 0.72, 0.2);
    B(bs, deskD, DESK[0] - 0.9, 0.1, -0.42, DESK[0] + 0.9, 0.72, -0.38);
    B(bs, lam("lapP", () => ({ color: "#2a2f3a" })), DESK[0] - 0.85, 0.8, -0.2, DESK[0] - 0.35, 0.83, 0.15);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.3), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 1.4, 2.0), side: THREE.DoubleSide }));
    scr.position.set(DESK[0] - 0.6, 0.98, 0.17); scr.rotation.x = -0.25; scr.layers.set(NOINK); G.add(scr);
    this.lamp(G, DESK[0], 3.28, -0.5, 0.8, 0.8, 2.0);
    b.build(G, false); bs.build(G, true);
  }
  /** dark hallway with one lamp (XH) */
  private buildHall() {
    const G = this.office, b = new Batch();
    const wall = lam("hwallP", () => ({ map: panelTex(), color: "#7d8a92" })), floor = lam("marbleH", () => ({ map: marbleTex() }));
    B(b, floor, XH - 6, -0.3, -6, XH + 6, 0, 6, 3);
    B(b, wall, XH - 6, 0, -4.2, XH + 6, 3.3, -3.8, 1.2); B(b, wall, XH - 2.6, 0, -4, XH - 2.2, 3.3, 6, 1.2); B(b, wall, XH + 2.2, 0, -4, XH + 2.6, 3.3, 6, 1.2);
    B(b, lam("ceilP", () => ({ color: "#20242c" })), XH - 6, 3.3, -6, XH + 6, 3.5, 6);
    b.build(G, false);
    this.lamp(G, XH, 3.28, -2.6, 0.5, 0.5, 2.4);
  }
  private buildBath() {
    const G = this.bath, b = new Batch(), bs = new Batch();
    const tile = lam("tileP", () => ({ map: tileTex() })), floor = lam("tileF", () => ({ map: tileTex(), color: "#9a8a78" })), ceil = lam("ceilP", () => ({ color: "#20242c" }));
    const counter = lam("bcountP", () => ({ color: "#3a3f4a" })), steel = lam("steelP", () => ({ color: "#8f97a3" }));
    // room on both sides of the mirror wall (the far side is the reflection)
    const mx0 = XB - 0.95, mx1 = XB + 0.55, my0 = 0.95, my1 = 2.75, z = MIRROR_Z;
    B(b, floor, XB - 3, -0.3, -6.5, XB + 3, 0, 2.5, 0.6);
    B(b, ceil, XB - 3, 3.0, -6.5, XB + 3, 3.2, 2.5);
    B(b, tile, XB - 3, 0, z - 0.04, mx0, 3.0, z + 0.04, 0.6); B(b, tile, mx1, 0, z - 0.04, XB + 3, 3.0, z + 0.04, 0.6);
    B(b, tile, mx0, 0, z - 0.04, mx1, my0, z + 0.04, 0.6); B(b, tile, mx0, my1, z - 0.04, mx1, 3.0, z + 0.04, 0.6);
    for (const s of [-1, 1]) { const zz = z + s * 4.3; B(b, tile, XB - 3, 0, zz - 0.04, XB + 3, 3.0, zz + 0.04, 0.6); }
    B(b, tile, XB - 2.0, 0, -6.5, XB - 1.9, 3.0, 2.5, 0.6); B(b, tile, XB + 1.9, 0, -6.5, XB + 2.0, 3.0, 2.5, 0.6);
    // frame + sink counters on both sides
    for (const [a0, a1, c0, c1] of [[mx0 - 0.05, mx1 + 0.05, my1, my1 + 0.06], [mx0 - 0.05, mx1 + 0.05, my0 - 0.06, my0]]) B(b, steel, a0, c0, z - 0.06, a1, c1, z + 0.06);
    for (const a of [mx0 - 0.05, mx1]) B(b, steel, a, my0, z - 0.06, a + 0.05, my1, z + 0.06);
    for (const s of [-1, 1]) { const z0 = z + s * 0.02, z1 = z + s * 0.6; B(bs, counter, XB - 1.4, 0.78, Math.min(z0, z1), XB + 1.0, 0.86, Math.max(z0, z1)); B(bs, counter, XB - 1.35, 0, Math.min(z0, z1), XB + 0.95, 0.78, Math.max(z0, z1)); }
    this.glass(G, mx0, mx1, my0, my1, z, 0.1);
    b.build(G, false); bs.build(G, true);
    for (const s of [-1, 1]) this.lamp(G, XB - 0.2, 2.98, z + s * 0.6, 1.4, 0.25, 2.6);
  }

  private shotSun(id: number, s: ShotDef) {
    let v = this.sunCache.get(id);
    if (v) return v;
    let fx = 0, fz = 0;
    for (let f = s.a; f < s.b; f += 3) { const c = camAt(id, f), x = c.look[0] - c.pos[0], z = c.look[2] - c.pos[2], n = Math.hypot(x, z) || 1; fx += x / n; fz += z / n; }
    const n = Math.hypot(fx, fz) || 1; fx /= n; fz /= n;
    const L = LIGHTS.day, az = THREE.MathUtils.degToRad(L.az), el = THREE.MathUtils.degToRad(70);
    const hx = fx * Math.cos(az) - fz * Math.sin(az), hz = fz * Math.cos(az) + fx * Math.sin(az);
    v = new THREE.Vector3(hx * Math.cos(el), Math.sin(el), hz * Math.cos(el)).normalize();
    this.sunCache.set(id, v);
    return v;
  }
  private actor(i: number) { while (this.actors.length <= i) this.actors.push(new Actor(this.root)); return this.actors[i]; }
  private fx(i: number) { while (this.fxs.length <= i) this.fxs.push(new Fx(this.root)); return this.fxs[i]; }

  update(id: number, f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene) {
    const t = f / FPS, s = ALL[id - 1], L = LIGHTS.day, place = s.place;
    const c = camAt(id, f);
    cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll);
    cam.fov = c.fov; cam.near = 0.05; cam.far = 200; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look);
    cam.layers.enable(NOINK);
    const sunDir = this.shotSun(id, s);
    this.lobby.visible = place === "lobby"; this.office.visible = place === "office"; this.bath.visible = place === "bath";
    // elevator doors slide open for the boss
    const o = Math.min(1, Math.max(0, (t - 3.0) / 0.5));
    this.doorL.position.x = 2.82 - 0.72 * o; this.doorR.position.x = 3.58 + 0.72 * o;
    const dark = !!s.dark; // the lone-lamp hallway
    this.hemi.color.set("#9fbad8"); this.hemi.groundColor.set("#2a2c36"); this.hemi.intensity = dark ? 0.35 : 0.6;
    this.sun.color.set("#ffe3b8"); this.sun.intensity = dark ? 1.8 : 2.4;
    this.sun.castShadow = true;
    const dist = cam.position.distanceTo(focus), Rr = THREE.MathUtils.clamp(dist * 1.15 + 5, 8, 30);
    this.sun.position.copy(focus).addScaledVector(sunDir, 60); this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera; sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 1; sc.far = 140; sc.updateProjectionMatrix();
    this.sun.shadow.bias = L.bias; this.sun.shadow.normalBias = L.normalBias * (Rr / 12);
    const k = dark ? 0.75 : 1;
    TONE.uLitCol.value.set(1.35 * k, 1.2 * k, 1.0 * k); TONE.uShadeCol.value.set(0.3, 0.34, 0.46); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(...LOOK.day.bounce); TONE.uSat.value = LOOK.day.sat;
    WARM.uLitCol.value.set(1.3, 1.2, 1.05); WARM.uShadeCol.value.set(0.42, 0.42, 0.5); WARM.uShadeLift.value.set(0.06, 0.06, 0.08); WARM.uSheen.value.set(0.12, 0.11, 0.1);
    CHAR.uCharTint.value.set(1.0, 0.95, 0.9); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad; CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(0.85, 0.9, 1.0);
    this.fog.color.set("#0c131c"); this.fog.near = dark ? 5 : 9; this.fog.far = dark ? 16 : 40; scene.fog = this.fog; scene.background = this.fog.color;
    // ---- cast + effects
    const right = V(0, 0, 0).setFromMatrixColumn(cam.matrixWorld, 0);
    const st = stage(id, t, { pos: cam.position, right, sun: sunDir });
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
