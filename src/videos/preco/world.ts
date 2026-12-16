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
import { FPS, ALL, camAt, ShotDef, XB, XD } from "./story";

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

const woodTex = () => ctex("woodP", 256, 256, (g, r) => {
  g.fillStyle = "#9b6a43"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4; i++) { const v = 150 + Math.floor(r() * 24); g.fillStyle = `rgb(${v},${v - 48},${v - 92})`; g.fillRect(0, i * 64 + 2, 256, 60); }
  g.strokeStyle = "rgba(40,22,10,.5)"; g.lineWidth = 3; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(0, i * 64); g.lineTo(256, i * 64); g.stroke(); }
});
const cityTex = () => ctex("cityP", 512, 350, (g, r) => {
  g.fillStyle = "#0d1630"; g.fillRect(0, 0, 512, 350);
  g.fillStyle = "#f4efd8"; g.beginPath(); g.arc(420, 70, 26, 0, 7); g.fill();
  for (let i = 0; i < 10; i++) { const x = i * 54, h = 120 + r() * 140; g.fillStyle = "#1b2848"; g.fillRect(x, 350 - h, 50, h); for (let k = 0; k < 14; k++) { g.fillStyle = r() < 0.4 ? "#f2c96a" : "#2a3a5e"; g.fillRect(x + 6 + (k % 4) * 11, 350 - h + 8 + Math.floor(k / 4) * 20, 7, 11); } }
});
const streetTex = () => ctex("streetP", 512, 220, (g, r) => {
  g.fillStyle = "#0a1226"; g.fillRect(0, 0, 512, 220);
  g.fillStyle = "#162240"; g.fillRect(0, 150, 512, 70);
  for (let i = 0; i < 9; i++) { const x = i * 60, h = 60 + r() * 70; g.fillStyle = "#121c36"; g.fillRect(x, 150 - h, 56, h); for (let k = 0; k < 6; k++) { g.fillStyle = r() < 0.35 ? "#e6bf68" : "#1c2a4a"; g.fillRect(x + 8 + (k % 3) * 14, 150 - h + 8 + Math.floor(k / 3) * 18, 8, 10); } }
  const gr = g.createRadialGradient(256, 70, 4, 256, 70, 120); gr.addColorStop(0, "rgba(255,220,140,.9)"); gr.addColorStop(1, "rgba(255,220,140,0)"); g.fillStyle = gr; g.fillRect(100, 0, 320, 220);
  g.fillStyle = "#1a1a22"; g.fillRect(252, 70, 8, 90);
});

export class World {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight;
  private fog = new THREE.Fog("#0c131c", 9, 40);
  private lobby = new THREE.Group(); private home = new THREE.Group(); private door = new THREE.Group();
  private doorL!: THREE.Mesh; private doorR!: THREE.Mesh;
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();
  private sunCache = new Map<number, THREE.Vector3>();

  constructor(_kit: unknown) {
    const R = this.root;
    this.hemi = new THREE.HemisphereLight("#9fbad8", "#2a2c36", 0.6);
    this.sun = new THREE.DirectionalLight("#ffe3b8", 2.4); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048);
    R.add(this.hemi, this.sun, this.sun.target);
    this.buildLobby(); this.buildHome(); this.buildDoor();
    R.add(this.lobby, this.home, this.door);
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
    // cafe along the back wall: counter, espresso machine, cups, sign
    const cwood = lam("cafeW", () => ({ color: "#7a4a2c" })), cdark = lam("cafeD", () => ({ color: "#23262e" })), cred = lam("cafeR", () => ({ color: "#c8453a" }));
    B(bs, cwood, -6, 0, 7.4, 6, 1.0, 8.4); B(bs, gold, -6.05, 1.0, 7.35, 6.05, 1.06, 8.45);
    B(bs, cdark, -1.6, 1.06, 7.7, -0.4, 1.5, 8.2); B(bs, cred, -1.55, 1.5, 7.75, -0.45, 1.58, 8.15); B(bs, steel, 1.2, 1.06, 7.8, 1.5, 1.24, 8.1); B(bs, steel, 1.9, 1.06, 7.8, 2.2, 1.24, 8.1);
    B(b, cdark, -4, 1.3, 9.4, 4, 2.3, 9.55); B(b, cred, -4, 2.3, 9.4, 4, 2.4, 9.55);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.7), new THREE.MeshBasicMaterial({ map: ctex("cafeSign", 512, 140, (g) => { g.fillStyle = "#1a1d24"; g.fillRect(0, 0, 512, 140); g.fillStyle = "#ffd23a"; g.font = "900 100px Inter, Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("CAFÉ", 256, 74); }), color: new THREE.Color(1.6, 1.6, 1.6) }));
    sign.position.set(2.6, 2.9, 9.52); sign.rotation.y = Math.PI; sign.layers.set(NOINK); G.add(sign);
    b.build(G, false); bs.build(G, true);
    for (const [x, z] of [[-3, -3], [0, -3], [3, -3], [-3, 1], [0, 1], [3, 1], [0, 4.5], [-3, 4.5], [3, 4.5]]) this.lamp(G, x, 4.38, z, 0.8, 0.8, 2.0);
  }
  /** living room at XB: warm wall, wood floor, sofa, window on the night city, floor lamp */
  private buildHome() {
    const G = this.home, b = new Batch(), bs = new Batch();
    const floor = lam("woodF", () => ({ map: woodTex() })), wall = lam("hwall", () => ({ color: "#b98f68" })), ceil = lam("hceil", () => ({ color: "#d8c8b0" }));
    const rug = lam("rug", () => ({ color: "#8c3f4a" })), sofa = lam("sofa", () => ({ color: "#4a5f7a" })), wood = lam("hwood", () => ({ color: "#6a4a32" })), trim = lam("htrim", () => ({ color: "#efe3cf" }));
    B(b, floor, XB - 5, -0.3, -4, XB + 5, 0, 6, 1.5);
    B(b, wall, XB - 5, 0, 5.6, XB + 5, 3.0, 6.0); B(b, wall, XB - 5.0, 0, -4, XB - 4.6, 3.0, 6.0); B(b, wall, XB + 4.6, 0, -4, XB + 5.0, 3.0, 6.0);
    B(b, trim, XB - 5, 0, 5.55, XB + 5, 0.14, 5.6); B(b, ceil, XB - 5, 3.0, -4, XB + 5, 3.2, 6.0);
    B(b, rug, XB - 1.8, 0.0, 0.2, XB + 1.8, 0.03, 2.6);
    // sofa against the back wall, side table + lamp
    B(bs, sofa, XB - 1.5, 0, 4.4, XB + 0.9, 0.45, 5.4); B(bs, sofa, XB - 1.5, 0.45, 5.1, XB + 0.9, 1.0, 5.4); B(bs, sofa, XB - 1.5, 0.3, 4.4, XB - 1.25, 0.7, 5.4); B(bs, sofa, XB + 0.65, 0.3, 4.4, XB + 0.9, 0.7, 5.4);
    B(bs, wood, XB + 1.5, 0, 4.9, XB + 2.1, 0.6, 5.4);
    B(b, lam("lampP", () => ({ color: "#c9a96a" })), XB + 1.78, 0.6, 5.08, XB + 1.82, 1.5, 5.12);
    // window (night city) + frame
    const win = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.5), new THREE.MeshBasicMaterial({ map: cityTex(), color: new THREE.Color(1.0, 1.0, 1.1) }));
    win.position.set(XB - 2.6, 1.7, 5.57); win.rotation.y = Math.PI; win.layers.set(NOINK); G.add(win);
    for (const [x0, y0, x1, y1] of [[-3.76, 0.9, -1.44, 1.0], [-3.76, 2.4, -1.44, 2.5], [-3.76, 0.9, -3.66, 2.5], [-1.54, 0.9, -1.44, 2.5], [-2.65, 0.9, -2.55, 2.5]]) B(b, trim, XB + x0, y0, 5.5, XB + x1, y1, 5.56);
    // picture frames
    for (const x of [0.4, 1.4]) { B(b, wood, XB + x, 1.5, 5.52, XB + x + 0.6, 2.1, 5.56); B(b, lam("pic" + x, () => ({ color: x < 1 ? "#d9a93a" : "#6fa8a0" })), XB + x + 0.05, 1.55, 5.5, XB + x + 0.55, 2.05, 5.53); }
    b.build(G, false); bs.build(G, true);
    this.lamp(G, XB, 2.98, 1.4, 1.6, 1.0, 1.8); this.lamp(G, XB, 2.98, 3.6, 1.6, 1.0, 1.4);
    const sh = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.28, 12, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.8, 1.2), side: THREE.DoubleSide }));
    sh.position.set(XB + 1.8, 1.65, 5.1); sh.layers.set(NOINK); G.add(sh);
  }
  /** night entrance at XD: wall with an open front door onto the dark street, porch lamp, coat rack, wood floor */
  private buildDoor() {
    const G = this.door, b = new Batch(), bs = new Batch();
    const floor = lam("woodF", () => ({ map: woodTex() })), wall = lam("dwall", () => ({ color: "#8f7a66" })), ceil = lam("hceil", () => ({ color: "#d8c8b0" }));
    const wood = lam("dwood", () => ({ color: "#5a3b28" })), trim = lam("htrim", () => ({ color: "#efe3cf" }));
    const z0 = 4.2, ox0 = XD - 0.65, ox1 = XD + 0.65;
    B(b, floor, XD - 5, -0.3, -4, XD + 5, 0, 4.6, 1.5); B(b, ceil, XD - 5, 3.0, -4, XD + 5, 3.2, 4.6);
    B(b, wall, XD - 5, 0, z0, ox0, 3.0, z0 + 0.3); B(b, wall, ox1, 0, z0, XD + 5, 3.0, z0 + 0.3); B(b, wall, ox0, 2.2, z0, ox1, 3.0, z0 + 0.3);
    B(b, wall, XD - 5, 0, -4, XD - 4.6, 3.0, 4.6); B(b, wall, XD + 4.6, 0, -4, XD + 5, 3.0, 4.6);
    B(b, trim, ox0 - 0.08, 0, z0 - 0.02, ox0, 2.28, z0 + 0.32); B(b, trim, ox1, 0, z0 - 0.02, ox1 + 0.08, 2.28, z0 + 0.32); B(b, trim, ox0 - 0.08, 2.2, z0 - 0.02, ox1 + 0.08, 2.28, z0 + 0.32);
    b.add(boxGeo(V(0, 0, 0), V(0.06, 2.15, 0.62), 0, true), wood, at(ox1 - 0.04, 0, z0 - 0.05, 0));
    b.add(boxGeo(V(0, 0, 0), V(0.05, 2.15, 1.25), 0, true), wood, at(ox1 + 0.12, 0, z0 + 0.1, 0.35));
    // coat rack + shoe bench on the left wall
    B(bs, wood, XD - 4.0, 0, 3.0, XD - 3.4, 0.45, 3.9); B(b, wood, XD - 4.0, 1.5, 4.05, XD - 2.8, 1.6, 4.15);
    for (const x of [-3.9, -3.5, -3.1]) B(b, lam("coat" + x, () => ({ color: x < -3.7 ? "#7a2f3a" : x < -3.3 ? "#2f4f6a" : "#4a6a3a" })), XD + x - 0.12, 0.9, 4.05, XD + x + 0.12, 1.5, 4.12);
    b.build(G, false); bs.build(G, true);
    // the street outside: night backdrop, a lamp post that glows
    const st = new THREE.Mesh(new THREE.PlaneGeometry(14, 6), new THREE.MeshBasicMaterial({ map: streetTex(), color: new THREE.Color(1.0, 1.0, 1.1) }));
    st.position.set(XD, 1.6, z0 + 5.0); st.rotation.y = Math.PI; st.layers.set(NOINK); G.add(st);
    this.lamp(G, XD, 2.98, 2.2, 1.4, 0.9, 1.5); this.lamp(G, XD, 2.98, 0.4, 1.4, 0.9, 1.2);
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
    this.lobby.visible = place === "lobby"; this.home.visible = place === "home"; this.door.visible = place === "door";
    // elevator doors slide open for the boss
    this.doorL.position.x = 2.1; this.doorR.position.x = 4.3; // elevator doors open (decor)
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
