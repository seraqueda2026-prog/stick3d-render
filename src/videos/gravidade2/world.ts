// "Gravidade" world: two-tone light rig from the skill template. Three sealed places far apart: the pod room (x = PX),
// the giant corridor of 5000 sealed sleeping tubes ending in an armoured door (x = 0, z down to ZD) and the command
// bridge with its window on infinite space (x = BX).
import * as THREE from "three";
import { Batch, boxGeo, V, lam, Kit, setSight } from "./build";
import { ctex, rep } from "./paint";
import { studFloor, metalPanel, poolTile, hazard, screenTex, glassTex, aoStrip, wood, fbm, caustics, noiseLayer } from "./tex";
import { LIGHTS, LOOK, LightPreset, LName } from "./lights";
import { TONE, CHAR } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import { FPS, ALL, camAt, ShotDef, FLASHES, CX, RX, PBX, GX, SPH, SPH_R, POOL, CHAIR, REACTOR_AT, W as WD, FALL_T0, IMPACT_T, wob, alarmAt, smooth, clamp01, lerp } from "./story";

export const loadKit = () => Promise.resolve({} as Kit);

const rng = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const at = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) =>
  new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1));
const glowMat = (r: number, g: number, b: number, fog = true) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), fog });
const B = (b: Batch, m: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tile = 0) =>
  b.add(boxGeo(V(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), V(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)), tile, true), m);
const cy = (b: Batch, m: THREE.Material, x: number, y: number, z: number, r: number, h: number, rx = 0, rz = 0, n = 16) => b.add(new THREE.CylinderGeometry(r, r, h, n), m, at(x, y, z, 0, rx, rz));

// ---------------- textures ----------------
const deckTex = () => studFloor("deck2");
const hullTex = () => metalPanel("hull2", { base: "#566179", nx: 3, ny: 2, rusty: false });
/** the armoured door: steel, hazard bands, big red plate */
const doorTex = () => ctex("blast", 512, 640, (g) => {
  g.fillStyle = "#6a7186"; g.fillRect(0, 0, 512, 640);
  g.strokeStyle = "#241726"; g.lineWidth = 10; g.strokeRect(5, 5, 502, 630);
  for (const x0 of [24, 400]) {
    g.save(); g.beginPath(); g.rect(x0, 40, 88, 560); g.clip(); g.fillStyle = "#f2c230"; g.fillRect(x0, 40, 88, 560);
    g.fillStyle = "#241726"; for (let y = -100; y < 700; y += 64) { g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + 88, y + 88); g.lineTo(x0 + 88, y + 124); g.lineTo(x0, y + 36); g.fill(); }
    g.restore(); g.strokeStyle = "#241726"; g.lineWidth = 6; g.strokeRect(x0, 40, 88, 560);
  }
  g.fillStyle = "#241726"; g.beginPath(); g.roundRect(140, 60, 232, 88, 18); g.fill();
  g.fillStyle = "#e2453c"; g.beginPath(); g.roundRect(150, 70, 212, 68, 12); g.fill();
  g.fillStyle = "#fff"; g.font = "900 40px Inter, Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("SELADO", 256, 106);
  g.fillStyle = "#2a2f3e"; for (const y of [200, 470, 560]) g.fillRect(150, y, 212, 14);
});
/** stars (equirect), a few bright with a cross glint */
const starsTex = () => ctex("stars", 2048, 1024, (g, r) => {
  g.fillStyle = "#02040c"; g.fillRect(0, 0, 2048, 1024);
  const gr = g.createLinearGradient(0, 300, 2048, 760); gr.addColorStop(0, "rgba(40,30,90,0)"); gr.addColorStop(0.5, "rgba(70,50,130,.28)"); gr.addColorStop(1, "rgba(30,60,110,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 2048, 1024);
  for (let i = 0; i < 2600; i++) { const s = r() ** 3 * 2.6 + 0.7, a = 0.35 + 0.65 * r(); g.fillStyle = `rgba(${230 + 25 * r()},${235 + 20 * r()},255,${a.toFixed(2)})`; g.beginPath(); g.arc(r() * 2048, r() * 1024, s, 0, 7); g.fill(); }
  for (let i = 0; i < 90; i++) { const x = r() * 2048, y = r() * 1024, s = 3 + r() * 4; g.fillStyle = "rgba(255,255,255,.95)"; g.beginPath(); g.arc(x, y, s * 0.5, 0, 7); g.fill();
    g.strokeStyle = "rgba(200,220,255,.6)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - s * 3, y); g.lineTo(x + s * 3, y); g.moveTo(x, y - s * 3); g.lineTo(x, y + s * 3); g.stroke(); }
});
/** a distant gas giant: banded disc with a terminator and a thin rim light */
const planetTex = () => ctex("planet", 512, 512, (g, r) => {
  g.clearRect(0, 0, 512, 512); g.save(); g.beginPath(); g.arc(256, 256, 250, 0, 7); g.clip();
  const cols = ["#5b4a9c", "#7a5fb8", "#4b3c86", "#8a74c4", "#3d4f9a", "#6a5aaa", "#4a3a7e"];
  let y = 0; for (let i = 0; y < 512; i++) { const h = 30 + r() * 60; g.fillStyle = cols[i % cols.length]; g.fillRect(0, y, 512, h + 1); y += h; }
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,255,255,${(0.03 + 0.05 * r()).toFixed(2)})`; g.beginPath(); g.ellipse(r() * 512, r() * 512, 40 + r() * 120, 3 + r() * 8, 0, 0, 7); g.fill(); }
  const sh = g.createRadialGradient(150, 170, 40, 256, 256, 270); sh.addColorStop(0, "rgba(0,0,0,0)"); sh.addColorStop(0.62, "rgba(2,4,14,.35)"); sh.addColorStop(1, "rgba(2,4,14,.92)");
  g.fillStyle = sh; g.fillRect(0, 0, 512, 512); g.restore();
  g.strokeStyle = "rgba(170,200,255,.55)"; g.lineWidth = 6; g.beginPath(); g.arc(256, 256, 247, Math.PI * 1.05, Math.PI * 1.65); g.stroke();
});


const tileTex = () => poolTile("tile2", { n: 4, base: "#4f9fb3", grout: "#1d5870", caust: true });
const warnTex = () => hazard("warn2");
const waterTex = () => ctex("water2", 256, 256, (g) => {
  g.fillStyle = "#a9dcf2"; g.fillRect(0, 0, 256, 256);
  noiseLayer(g, 256, { per: 4, oct: 3, seed: 77, rgb: [40, 120, 200], a0: 0, a1: 0.35 });
  caustics(g, 256, 0.55);
});
/** reflexo falso de janelas + brilho de borda na esfera (equirect: a frente da esfera fica em u = .25) */
const glintTex = () => ctex("glint2", 512, 256, (g) => {
  g.clearRect(0, 0, 512, 256);
  const blob = (x: number, y: number, rx: number, ry: number, a: number) => { g.save(); g.translate(x, y); g.scale(1, ry / rx); const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.7, `rgba(255,255,255,${a * 0.7})`); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, 7); g.fill(); g.restore(); };
  blob(100, 72, 34, 22, 0.85); blob(78, 96, 16, 11, 0.7); blob(150, 170, 40, 14, 0.25); blob(128, 190, 18, 7, 0.3);
});
const hr = (i: number, s = 0) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
const ballistic = (y0: number, vy: number, tau: number) => y0 + vy * tau - 4.9 * tau * tau;
type M3 = [[number, number, number], [number, number, number], [number, number, number]];

export class World {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight;
  private fog = new THREE.Fog("#101018", 5, 40);
  private sunCache = new Map<number, THREE.Vector3>();
  private sky = new THREE.Mesh(new THREE.SphereGeometry(450, 24, 12), new THREE.MeshBasicMaterial({ color: "#16243a", side: THREE.BackSide, fog: false }));
  private stars = new THREE.Mesh(new THREE.SphereGeometry(450, 48, 24), new THREE.MeshBasicMaterial({ map: starsTex(), side: THREE.BackSide, fog: false }));
  private planet = new THREE.Mesh(new THREE.PlaneGeometry(190, 190), new THREE.MeshBasicMaterial({ map: planetTex(), transparent: true, fog: false, depthWrite: false }));
  private red = glowMat(3.0, 0.3, 0.2); private core = glowMat(3, 1.2, 0.3); private hot = glowMat(3, 0.6, 0.3);
  private waterMat = new THREE.MeshBasicMaterial({ map: waterTex(), color: "#3fb6f0", transparent: true, opacity: 0.34, depthWrite: false, fog: false });
  private waterMat2 = new THREE.MeshBasicMaterial({ color: "#8fe0ff", transparent: true, opacity: 0.16, depthWrite: false, fog: false, side: THREE.BackSide });
  private glintMat = new THREE.MeshBasicMaterial({ map: glintTex(), transparent: true, depthWrite: false, fog: false });
  private glint = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), this.glintMat);
  private pbox = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.waterMat);
  private sphere = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), this.waterMat);
  private sphere2 = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), this.waterMat2);
  private flood = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 48), this.waterMat);
  private puddle = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.04, 3.6), this.waterMat);
  private drops: THREE.Mesh[] = []; private toys: { m: THREE.Mesh; i: number; rope: boolean; x: number; z: number; y: number }[] = [];
  private cdoor = new THREE.Group();
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();

  constructor(_kit: Kit) {
    const R = this.root;
    this.hemi = new THREE.HemisphereLight("#cfe6ff", "#6c5c8c", 1.1);
    this.sun = new THREE.DirectionalLight("#fff0d6", 2.6);
    this.sun.castShadow = false;
    R.add(this.hemi, this.sun, this.sun.target);
    setSight([]);
    this.buildHall(); this.buildCorridor(); this.buildReactor(); this.buildBay(); this.buildGantry();
    for (const m of [this.pbox, this.sphere, this.sphere2, this.glint, this.flood, this.puddle]) { m.layers.set(NOINK); m.renderOrder = 3; R.add(m); }
    this.puddle.position.set(CX, 0.03, -5.25);
    for (let i = 0; i < 44; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.07 + 0.11 * hr(i, 1), 10, 8), this.waterMat); m.layers.set(NOINK); m.renderOrder = 3; this.drops.push(m); R.add(m); }
    this.sky.layers.set(NOINK); R.add(this.sky);
    this.stars.layers.set(NOINK); this.planet.layers.set(NOINK); R.add(this.stars, this.planet);
  }
  private finish(b: Batch, glow: Batch, G: THREE.Group) {
    b.build(G, false); glow.build(G, false);
    G.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.Material).type === "MeshBasicMaterial") m.layers.set(NOINK); });
    this.root.add(G);
  }
  private toy(g: THREE.BufferGeometry, col: string, i: number, rope: boolean, x: number, y: number, z: number) {
    const m = new THREE.Mesh(g, lam("toy" + col, () => ({ color: col })).clone());
    this.root.add(m); this.toys.push({ m, i, rope, x, z, y });
  }

  // ---------------- the pool hall ----------------
  private buildHall() {
    const b = new Batch(), glow = new Batch(), G = new THREE.Group();
    const tile = lam("hTile", () => ({ map: rep(tileTex(), 6, 6) })), wall = lam("hWall", () => ({ map: rep(hullTex(), 1, 1) })), ceil = lam("hCeil", () => ({ map: rep(metalPanel("ceil2", { base: "#39435a", nx: 4, ny: 4 }), 1, 1) }));
    const dark = lam("hDark", () => ({ color: "#232838" })), metal = lam("hMetal", () => ({ map: metalPanel("steel2", { base: "#8a93a6", nx: 1, ny: 4, size: 256 }) })), chair = lam("hChair", () => ({ color: "#e2453c" })), basin = lam("hBasin", () => ({ color: "#7fc4d8" }));
    const cyan = glowMat(0.5, 1.6, 2.2), lamp = glowMat(2.0, 2.4, 2.6), { x0, x1, z0, z1, depth } = POOL;
    const X = 14, Z0 = -12, Z1 = 22, H = 11;
    B(b, tile, -X, -0.2, Z0, x0, 0, Z1, 6); B(b, tile, x1, -0.2, Z0, X, 0, Z1, 6); B(b, tile, x0, -0.2, z1, x1, 0, Z1, 6); B(b, tile, x0, -0.2, Z0, x1, 0, z0, 6);
    B(b, basin, x0, -depth - 0.2, z0, x1, -depth, z1, 6);
    B(b, basin, x0 - 0.2, -depth, z0, x0, 0, z1); B(b, basin, x1, -depth, z0, x1 + 0.2, 0, z1); B(b, basin, x0, -depth, z0 - 0.2, x1, 0, z0); B(b, basin, x0, -depth, z1, x1, 0, z1 + 0.2);
    B(glow, cyan, x0 + 0.01, -1.2, -3.0, x0 + 0.05, -0.9, 3.0); B(glow, cyan, x1 - 0.05, -1.2, -3.0, x1 - 0.01, -0.9, 3.0);
    B(b, ceil, -X, H, Z0, X, H + 0.2, Z1, 4);
    B(b, wall, -X - 0.2, 0, Z0, -X, H, Z1, 4); B(b, wall, X, 0, Z0, X + 0.2, H, Z1, 4); B(b, wall, -X, 0, Z1, X, H, Z1 + 0.2, 4);
    // back wall with the big window onto space
    const wx0 = -8, wx1 = 8, wy0 = 2.2, wy1 = 9;
    B(b, wall, -X, 0, Z0 - 0.4, wx0, H, Z0, 4); B(b, wall, wx1, 0, Z0 - 0.4, X, H, Z0, 4); B(b, wall, wx0, 0, Z0 - 0.4, wx1, wy0, Z0, 4); B(b, wall, wx0, wy1, Z0 - 0.4, wx1, H, Z0, 4);
    for (const x of [-2.7, 2.7]) B(b, dark, x - 0.1, wy0, Z0 - 0.15, x + 0.1, wy1, Z0 - 0.05);
    for (const x of [-10, 10]) for (const z of [-4, 4]) { B(b, dark, x - 0.3, 0, z - 0.3, x + 0.3, H, z + 0.3); }
    // lifeguard chair
    const [cx, , cz] = CHAIR;
    for (const [dx, dz] of [[-0.7, -0.6], [0.7, -0.6], [-0.7, 0.6], [0.7, 0.6]]) B(b, metal, cx + dx - 0.07, 0, cz + dz - 0.07, cx + dx + 0.07, 2.2, cz + dz + 0.07);
    B(b, chair, cx - 0.85, 2.2, cz - 0.75, cx + 0.85, 2.4, cz + 0.75); B(b, chair, cx - 0.85, 2.4, cz - 0.85, cx + 0.85, 3.5, cz - 0.7); B(b, metal, cx - 0.85, 1.0, cz - 0.7, cx + 0.85, 1.1, cz + 0.7);
    // emergency lamps (red, pulsing) and white ceiling panels
    for (const x of [-12, 12]) for (const z of [-9, -3, 3, 9]) B(glow, this.red, x - 0.2, 4.5, z - 0.4, x + 0.2, 5.1, z + 0.4);
    for (const x of [-8, 0, 8]) for (const z of [-7, 0, 7]) B(glow, lamp, x - 1.0, H - 0.05, z - 0.3, x + 1.0, H, z + 0.3);
    this.finish(b, glow, G);
    this.aoBatch(G, [[-X, Z0, -X, Z1, 1], [X, Z0, X, Z1, -1]], H);
    this.glass(G, 0, 5.6, Z0 + 0.05, 16, 6.8);
    // pool toys
    const spheres = ["#e2453c", "#f2c230", "#4fa14a", "#ffffff", "#ff7ab8", "#e2453c", "#f2c230", "#3fb5c8", "#ffffff", "#ff7a2a"];
    spheres.forEach((c, i) => this.toy(new THREE.SphereGeometry(0.17 + 0.05 * (i % 3), 14, 10), c, i, false, -5 + 10 * hr(i, 3), 0.12, -3.2 + 3.6 * hr(i, 4)));
    for (let i = 0; i < 3; i++) this.toy(new THREE.TorusGeometry(0.38, 0.12, 10, 20), ["#ff7a2a", "#3fb5c8", "#f2c230"][i], 20 + i, false, -4 + 4 * i, 0.15, -2 + 3 * hr(i, 9));
    for (let i = 0; i < 2; i++) { const g = new THREE.CylinderGeometry(0.04, 0.04, 11.6, 8); g.rotateZ(Math.PI / 2); this.toy(g, i % 2 ? "#e2453c" : "#ffffff", 30 + i, true, 0, 0.05, -3.0 + 6 * i); }
  }

  /** AO falso: planos pretos translucidos com gradiente de alpha no pe (e no teto) de paredes retas em x; s = lado para onde a parede olha */
  private aoBatch(G: THREE.Group, walls: [number, number, number, number, number][], H: number, x0 = 0) {
    const f = new THREE.MeshBasicMaterial({ map: aoStrip("aoUp"), transparent: true, depthWrite: false, color: "#000000" });
    const c = new THREE.MeshBasicMaterial({ map: aoStrip("aoDn", "down", 0.45), transparent: true, depthWrite: false, color: "#000000" });
    const bt = new Batch();
    for (const [xa, za, , zb, s] of walls) {
      const L = Math.abs(zb - za), zc = (za + zb) / 2;
      bt.add(new THREE.PlaneGeometry(L, 2.0), f, at(xa + x0 + s * -0.03 * -1, 1.0, zc, s > 0 ? Math.PI / 2 : -Math.PI / 2));
      bt.add(new THREE.PlaneGeometry(L, 1.6), c, at(xa + x0 + s * 0.03, H - 0.8, zc, s > 0 ? Math.PI / 2 : -Math.PI / 2));
    }
    bt.build(G, false); G.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.Material).type === "MeshBasicMaterial") m.layers.set(NOINK); });
  }
  /** vidro com reflexo diagonal sobre uma janela */
  private glass(G: THREE.Group, x: number, y: number, z: number, w: number, h: number) {
    const m = new THREE.MeshBasicMaterial({ map: glassTex("glass2"), transparent: true, depthWrite: false, fog: false });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); p.position.set(x, y, z); p.layers.set(NOINK); G.add(p);
  }

  // ---------------- the corridor ----------------
  private buildCorridor() {
    const b = new Batch(), glow = new Batch(), G = new THREE.Group();
    const floor = lam("cFloor", () => ({ map: deckTex() })), wall = lam("cWall", () => ({ map: rep(hullTex(), 1, 1) })), ceil = lam("cCeil", () => ({ map: rep(metalPanel("ceil2", { base: "#39435a", nx: 4, ny: 4 }), 1, 1) }));
    const steel = lam("cSteel", () => ({ map: metalPanel("steelc2", { base: "#59607a", nx: 1, ny: 4, size: 256 }) })), warn = lam("cWarn", () => ({ map: warnTex() })), crate = lam("cCrate", () => ({ map: wood("wood2") })), dark = lam("cDark", () => ({ color: "#232838" }));
    const w = 3.2, H = 3.8, z0 = -22, z1 = 10, lamp = glowMat(1.6, 1.9, 2.1), out = glowMat(0.7, 1.6, 2.4);
    B(b, floor, CX - w, -0.2, z0, CX + w, 0, z1, 4); B(b, ceil, CX - w, H, z0, CX + w, H + 0.2, z1, 4);
    B(b, wall, CX - w - 0.2, 0, z0, CX - w, H, z1, 4); B(b, wall, CX + w, 0, z0, CX + w + 0.2, H, z1, 4); B(b, wall, CX - w, 0, z1, CX + w, H, z1 + 0.2, 4);
    for (let z = 8; z > z0; z -= 4) { B(glow, this.red, CX - w + 0.02, 2.9, z - 0.3, CX - w + 0.12, 3.5, z + 0.3); B(glow, this.red, CX + w - 0.12, 2.9, z - 0.3, CX + w - 0.02, 3.5, z + 0.3); B(glow, lamp, CX - 0.8, H - 0.05, z - 0.2, CX + 0.8, H, z + 0.2);
      B(b, steel, CX - w, 0, z - 2.1, CX - w + 0.3, H, z - 1.9); B(b, steel, CX + w - 0.3, 0, z - 2.1, CX + w, H, z - 1.9); }
    for (const y of [0.6, 1.0]) b.add(new THREE.CylinderGeometry(0.09, 0.09, 32, 8), dark, at(CX - w + 0.25, y + 1.4, -6, Math.PI / 2, Math.PI / 2, 0));
    B(b, crate, CX - 0.55, 0, -10.5, CX + 0.55, 0.55, -9.9); B(b, crate, CX - 0.5, 0, -16.5, CX + 0.5, 0.75, -15.8);
    // the exhaust-chamber hatch at the end (leaf slides up)
    B(b, warn, CX - 2.2, 0, z0 - 0.5, CX - 1.7, 3.2, z0 + 0.05); B(b, warn, CX + 1.7, 0, z0 - 0.5, CX + 2.2, 3.2, z0 + 0.05); B(b, warn, CX - 2.2, 3.0, z0 - 0.5, CX + 2.2, 3.5, z0 + 0.05);
    B(b, wall, CX - w, 0, z0 - 0.5, CX - 2.2, H, z0 + 0.05); B(b, wall, CX + 2.2, 0, z0 - 0.5, CX + w, H, z0 + 0.05); B(b, wall, CX - 2.2, 3.5, z0 - 0.5, CX + 2.2, H, z0 + 0.05);
    B(glow, out, CX - 1.7, 0.02, z0 - 0.4, CX + 1.7, 3.0, z0 - 0.35);
    this.finish(b, glow, G);
    const leaf = new Batch(); B(leaf, steel, CX - 1.7, 0, z0 + 0.05, CX + 1.7, 3.0, z0 + 0.3); B(leaf, warn, CX - 1.4, 1.2, z0 + 0.3, CX + 1.4, 1.5, z0 + 0.34);
    this.aoBatch(G, [[CX - w, z0, 0, z1, 1], [CX + w, z0, 0, z1, -1]], H);
    leaf.build(this.cdoor, false); this.root.add(this.cdoor);
  }

  // ---------------- the reactor room ----------------
  private buildReactor() {
    const b = new Batch(), glow = new Batch(), G = new THREE.Group();
    const floor = lam("rFloor", () => ({ map: deckTex() })), wall = lam("rWall", () => ({ map: rep(hullTex(), 1, 1) })), ceil = lam("rCeil", () => ({ map: rep(metalPanel("ceil2", { base: "#39435a", nx: 4, ny: 4 }), 1, 1) }));
    const desk = lam("rDesk", () => ({ map: metalPanel("desk2", { base: "#4a5368", nx: 2, ny: 2, size: 256 }) })), dark = lam("rDark", () => ({ color: "#1d2130" })), steel = lam("rSteel", () => ({ map: metalPanel("steelr2", { base: "#6a7186", nx: 1, ny: 4, size: 256, rusty: true }) })), warn = lam("rWarn", () => ({ map: warnTex() }));
    const key = glowMat(2.2, 1.4, 0.4), keyB = glowMat(0.5, 1.9, 2.2);
    const X0 = RX - 8, X1 = RX + 8, z0 = -10, z1 = 5, H = 7;
    B(b, floor, X0, -0.2, z0, X1, 0, z1, 4); B(b, ceil, X0, H, z0, X1, H + 0.2, z1, 4);
    B(b, wall, X0 - 0.2, 0, z0, X0, H, z1, 4); B(b, wall, X1, 0, z0, X1 + 0.2, H, z1, 4); B(b, wall, X0, 0, z1, X1, H, z1 + 0.2, 4);
    const wx0 = RX - 3.6, wx1 = RX + 1.6, wy0 = 2.4, wy1 = 6;
    B(b, wall, X0, 0, z0 - 0.4, wx0, H, z0, 4); B(b, wall, wx1, 0, z0 - 0.4, X1, H, z0, 4); B(b, wall, wx0, 0, z0 - 0.4, wx1, wy0, z0, 4); B(b, wall, wx0, wy1, z0 - 0.4, wx1, H, z0, 4);
    B(b, dark, wx0 - 0.1, wy0, z0 - 0.2, wx0 + 0.1, wy1, z0); B(b, dark, wx1 - 0.1, wy0, z0 - 0.2, wx1 + 0.1, wy1, z0);
    // consoles
    B(b, desk, RX - 2.0, 0, -5.4, RX + 2.6, 1.0, -4.9); B(glow, key, RX - 1.8, 1.0, -5.3, RX + 2.4, 1.04, -5.0);
    for (const s of [-1, 1]) { B(b, desk, RX + s * 6.5 - 0.5, 0, -8, RX + s * 6.5 + 0.5, 1.2, -1); B(glow, keyB, RX + s * 6.5 - 0.4, 1.2, -7.6, RX + s * 6.5 + 0.4, 1.24, -1.4); }
    // the reactor tower with warning bands
    const rx = RX + 4.6, rz = -6.5;
    b.add(new THREE.CylinderGeometry(1.9, 2.1, 0.5, 20), steel, at(rx, 0.25, rz)); b.add(new THREE.CylinderGeometry(1.7, 1.7, 0.4, 20), steel, at(rx, 6.6, rz));
    b.add(new THREE.CylinderGeometry(1.2, 1.2, 6.2, 20), this.core as unknown as THREE.Material, at(rx, 3.3, rz));
    for (const y of [1.2, 2.6, 4.0, 5.4]) b.add(new THREE.TorusGeometry(1.5, 0.14, 8, 24), steel, at(rx, y, rz, 0, Math.PI / 2));
    for (const a of [0.5, 2.0, 3.6, 5.2]) b.add(new THREE.CylinderGeometry(0.1, 0.1, 6, 8), warn, at(rx + 1.75 * Math.cos(a), 3.3, rz + 1.75 * Math.sin(a)));
    for (const z of [-2, 2]) B(glow, this.red, X0 + 0.02, 4.4, z - 0.4, X0 + 0.12, 5.0, z + 0.4);
    for (const x of [-4, 2]) B(glow, this.red, RX + x - 0.4, H - 0.2, -2, RX + x + 0.4, H, -1.4);
    // monitores com tela emissiva sobre o console central
    const scr = new THREE.MeshBasicMaterial({ map: screenTex("scrR"), color: new THREE.Color(1.9, 1.9, 1.9), fog: true });
    const scr2 = new THREE.MeshBasicMaterial({ map: screenTex("scrA", { col: "#ffb36b", bg: "#1a0a04" }), color: new THREE.Color(1.9, 1.9, 1.9), fog: true });
    B(b, dark, RX - 1.9, 1.0, -5.4, RX + 2.5, 1.18, -5.2); B(b, dark, RX - 1.9, 1.18, -5.4, RX - 0.5, 2.1, -5.22); B(b, dark, RX + 0.9, 1.18, -5.4, RX + 2.5, 2.1, -5.22);
    glow.add(new THREE.PlaneGeometry(1.3, 0.8), scr, at(RX - 1.2, 1.64, -5.2)); glow.add(new THREE.PlaneGeometry(1.5, 0.8), scr2, at(RX + 1.7, 1.64, -5.2));
    this.finish(b, glow, G);
    this.aoBatch(G, [[X0, z0, 0, z1, 1], [X1, z0, 0, z1, -1]], H);
  }

  // ---------------- the pod bay ----------------
  private buildBay() {
    const b = new Batch(), glow = new Batch(), G = new THREE.Group();
    const floor = lam("bFloor", () => ({ map: deckTex() })), wall = lam("bWall", () => ({ map: rep(hullTex(), 1, 1) })), ceil = lam("bCeil", () => ({ map: rep(metalPanel("ceil2", { base: "#39435a", nx: 4, ny: 4 }), 1, 1) }));
    const frame = lam("bFrame", () => ({ color: "#47506a" })), ok = glowMat(0.4, 2.4, 0.7), cold = glowMat(0.8, 1.6, 2.0), lamp = glowMat(1.4, 2.0, 2.2);
    const gl = new THREE.MeshBasicMaterial({ color: "#a6dcff", transparent: true, opacity: 0.2, depthWrite: false, fog: true });
    const X0 = PBX - 6, X1 = PBX + 6, z0 = -24, z1 = 6, H = 6;
    B(b, floor, X0, -0.2, z0, X1, 0, z1, 4); B(b, ceil, X0, H, z0, X1, H + 0.2, z1, 4);
    B(b, wall, X0 - 0.2, 0, z0, X0, H, z1, 4); B(b, wall, X1, 0, z0, X1 + 0.2, H, z1, 4); B(b, wall, X0, 0, z1, X1, H, z1 + 0.2, 4); B(b, wall, X0, 0, z0 - 0.2, X1, H, z0, 4);
    const glass = new Batch();
    for (let k = 0; k < 8; k++) for (let ti = 0; ti < 3; ti++) {
      const zc = -k * 2.6 + 2, y0 = ti * 1.5;
      B(b, frame, PBX - 4.8, y0, zc - 1.3, PBX - 3.1, y0 + 0.2, zc + 1.3); B(b, frame, PBX - 4.8, y0 + 1.3, zc - 1.3, PBX - 3.1, y0 + 1.5, zc + 1.3);
      B(b, frame, PBX - 4.8, y0, zc - 1.3, PBX - 3.1, y0 + 1.5, zc - 1.2); B(b, frame, PBX - 4.8, y0, zc + 1.2, PBX - 3.1, y0 + 1.5, zc + 1.3);
      B(glow, ok, PBX - 3.12, y0 + 1.25, zc - 0.1, PBX - 3.08, y0 + 1.31, zc + 0.1); B(glow, cold, PBX - 4.7, y0 + 0.21, zc - 1.0, PBX - 3.2, y0 + 0.25, zc + 1.0);
      glass.add(new THREE.PlaneGeometry(2.4, 1.1), gl, at(PBX - 3.1, y0 + 0.75, zc, Math.PI / 2));
    }
    for (let z = 2; z > z0; z -= 6) B(glow, lamp, PBX - 1.5, H - 0.05, z - 0.3, PBX + 1.5, H, z + 0.3);
    this.finish(b, glow, G); glass.build(G, false);
    this.aoBatch(G, [[X0, z0, 0, z1, 1], [X1, z0, 0, z1, -1]], H);
  }

  // ---------------- the exhaust gantry (outside, in vacuum) ----------------
  private buildGantry() {
    const b = new Batch(), glow = new Batch(), G = new THREE.Group();
    const hull = lam("gHull", () => ({ map: rep(hullTex(), 1, 1) })), plate = lam("gPlate", () => ({ map: deckTex() })), steel = lam("gSteel", () => ({ map: metalPanel("steelr2", { base: "#6a7186", nx: 1, ny: 4, size: 256, rusty: true }) })), warn = lam("gWarn", () => ({ map: warnTex() })), dark = lam("gDark", () => ({ color: "#232838" }));
    const door = glowMat(1.4, 2.0, 2.6), beacon = glowMat(3, 0.4, 0.3);
    B(b, plate, GX - 6, -0.4, -6, GX + 6, 0, 3, 4); B(b, warn, GX - 6, -0.4, 3, GX + 6, 0, 3.4);
    B(b, hull, GX - 12, -0.4, -6.6, GX + 12, 9, -5.6, 4);
    for (const x of [-5.6, 5.6]) { B(b, steel, GX + x - 0.07, 0, -6, GX + x + 0.07, 1.2, 3); }
    B(b, steel, GX - 5.7, 1.1, -6, GX + 5.7, 1.25, -5.9);
    b.add(new THREE.CylinderGeometry(0.7, 0.7, 24, 14), steel, at(GX, 3.3, -5.4, 0, 0, Math.PI / 2)); for (const x of [-4, 0, 4]) b.add(new THREE.CylinderGeometry(0.85, 0.85, 0.4, 14), warn, at(GX + x, 3.3, -5.4, 0, 0, Math.PI / 2));
    B(b, dark, GX - 7.5, 0, -5.6, GX - 4.5, 3.4, -5.0); B(glow, door, GX - 7.2, 0.1, -5.0, GX - 4.8, 3.2, -4.96); // the open hatch we came through
    B(glow, beacon, GX + 7.0, 4.0, -5.6, GX + 7.4, 4.6, -5.0);
    B(b, steel, GX - 1.65, 0.0, -3.55, GX - 1.5, 2.2, -3.4); // the grab latch
    this.finish(b, glow, G);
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

  /** moving water, toys and droplets of the pool hall (all pure functions of t) */
  private animateHall(t: number, show: boolean) {
    const { x0, x1, z0, z1, depth } = POOL;
    const pre = t < FALL_T0, k = t - FALL_T0, a = clamp01(k / (IMPACT_T - FALL_T0)), post = t - IMPACT_T;
    // pool water
    const drain = smooth((t - 5.0) / 2.6), lvl = t < 33 ? (depth - 0.15) * (1 - drain) : 0;
    this.pbox.visible = show && lvl > 0.02;
    this.pbox.scale.set(x1 - x0 - 0.1, lvl, z1 - z0 - 0.1); this.pbox.position.set(0, -depth + lvl / 2, 0);
    if (t > 2.0 && t < 5.0) this.pbox.scale.y = lvl * (1 + 0.04 * Math.sin(t * 9) * smooth(t - 2.0));
    // the sphere
    const grow = smooth((t - 5.0) / 2.8), cy = lerp(0.3, SPH[1], smooth((t - 5.0) / 3.2));
    let r = SPH_R * grow ** 0.7, sx = 1, sy = 1, y = cy;
    const w = wob(t);
    if (t >= 5.0) { sx = 1 + w; sy = 1 - w; }
    if (!pre) { y = lerp(SPH[1], 2.3, a * a); if (post >= 0) { const u = clamp01(post / 0.22); sy = lerp(1, 0.12, u); sx = lerp(1, 1.7, u); y = lerp(2.3, 0.3, u); } }
    const sphVis = show && t >= 5.0 && (post < 0.24);
    for (const m of [this.sphere, this.sphere2, this.glint]) { m.visible = sphVis; m.position.set(SPH[0], y, SPH[2]); m.scale.set(r * sx, r * sy, r * sx); }
    this.sphere2.scale.multiplyScalar(1.03); this.glint.scale.multiplyScalar(1.012);
    // the flood
    const fl = post;
    this.flood.visible = show && fl >= 0.05 && t < 36.8;
    if (this.flood.visible) { const R = 1 + 12.5 * easeOut2(fl / 1.3), Hh = 0.12 + 0.55 * Math.exp(-fl * 2.2); this.flood.scale.set(R, Hh, R); this.flood.position.set(0, Hh / 2, 0); }
    // droplets
    this.drops.forEach((m, i) => {
      let p: [number, number, number] | null = null;
      if (t >= 5.0 && t < FALL_T0) {
        const ang = hr(i, 5) * 6.283 + t * (0.1 + 0.15 * hr(i, 6)), el = (hr(i, 7) - 0.5) * 2.4, d = SPH_R * (1.18 + 0.7 * hr(i, 8)) * Math.min(1, (t - 5.0) / 3);
        p = [d * Math.cos(el) * Math.cos(ang), y + d * Math.sin(el) + 0.25 * Math.sin(t * 1.3 + i), d * Math.cos(el) * Math.sin(ang)];
      } else if (t >= FALL_T0 && t < 36.4) {
        const ang = hr(i, 5) * 6.283, el = (hr(i, 7) - 0.5) * 2.4, d = SPH_R * (1.18 + 0.7 * hr(i, 8)), p0 = [d * Math.cos(el) * Math.cos(ang), SPH[1] + d * Math.sin(el), d * Math.cos(el) * Math.sin(ang)];
        const yy = Math.max(0.1, ballistic(p0[1], 0, k)); const sp = post > 0 ? 2.0 * post * (0.5 + hr(i, 9)) : 0;
        p = [p0[0] + Math.cos(ang) * sp, yy, p0[2] + Math.sin(ang) * sp];
      }
      m.visible = show && !!p; if (p) m.position.set(...p);
    });
    // toys and lane ropes
    for (const o of this.toys) {
      const d = Math.max(0, t - 2.0 - 0.25 * (o.i % 5)), vy = 0.5 + 0.9 * hr(o.i, 2);
      let ty = Math.min(10.2, o.y + vy * d * d * 0.35), tx = o.x + 0.4 * Math.sin(t * 0.7 + o.i), tz = o.z + 0.4 * Math.cos(t * 0.5 + o.i * 2);
      if (!o.rope) { tx = o.x + 0.6 * Math.sin(t * 0.7 + o.i) * Math.min(1, d); tz = o.z + 0.6 * Math.cos(t * 0.5 + o.i * 2) * Math.min(1, d); } else { tx = 0; tz = o.z; }
      if (t >= FALL_T0) {
        const y0 = Math.min(10.2, o.y + vy * (FALL_T0 - 2.0 - 0.25 * (o.i % 5)) ** 2 * 0.35); ty = Math.max(0.25, y0 - 4.9 * k * k);
        if (post > 0) { const push = 3.0 * easeOut2(post / 1.2); tx += (tx || 1) * 0.0 + Math.sign(tx || (o.i % 2 ? 1 : -1)) * push * (o.rope ? 0 : 1); tz += Math.sign(tz || 1) * push * (o.rope ? 0 : 0.6); }
      }
      o.m.visible = show && t < 36.6; o.m.position.set(tx, ty, tz);
      o.m.rotation.set(o.rope ? 0 : 0.5 * Math.sin(t + o.i), 0.3 * Math.sin(t * 0.4 + o.i), o.rope ? 0.05 * Math.sin(t * 0.8 + o.i) * Math.min(1, d) : 0.4 * Math.sin(t * 0.6 + o.i));
      if (o.rope && t >= FALL_T0) o.m.rotation.set(0, 0, 0);
    }
  }

  update(id: number, f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene) {
    const t = f / FPS, s = ALL[id - 1], L = LIGHTS[s.light];
    const c = camAt(id, f);
    cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll);
    cam.fov = c.fov; cam.near = 0.05; cam.far = 700; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look);
    cam.layers.enable(NOINK);
    const ln = s.light as LName, sunDir = this.shotSun(id, s, L), place = s.place, hall = place === "hall";
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    this.sun.position.copy(focus).addScaledVector(sunDir, 400); this.sun.target.position.copy(focus);
    const fl = Math.max(0, ...FLASHES.map((a) => (f >= a && f < a + 4 ? [0.8, 0.5, 0.25, 0.1][Math.floor(f - a)] : 0)));
    const L3 = (a: number[], b: number[]) => a.map((v, i) => v + (b[i] - v) * fl) as [number, number, number];
    // lights: bright pool hall, die at "desliga" (flicker), dim emergency light, red alarm pulses, back on at "volta"
    const al = alarmAt(t);
    let ramp = 1;
    if (hall) ramp = t < 2.0 ? 1 : t < 3.0 ? 0.3 + 0.5 * Math.abs(Math.sin(t * 22)) * (1 - (t - 2.0)) : t < 32.48 ? lerp(0.3, 0.62, smooth((t - 3.0) / 0.5)) : 0.72;
    const MOODS: Record<string, M3> = {
      hall: [[1.15, 1.3, 1.5], [0.24, 0.3, 0.5], [1.0, 1.05, 1.15]],
      corridor: [[1.0, 0.8, 0.9], [0.22, 0.2, 0.34], [1.0, 0.95, 1.0]],
      reactor: [[1.5, 1.05, 0.8], [0.3, 0.2, 0.28], [1.15, 0.98, 0.92]],
      bay: [[0.8, 1.15, 1.3], [0.16, 0.26, 0.38], [0.9, 1.05, 1.15]],
      run: [[1.0, 0.85, 0.9], [0.22, 0.2, 0.34], [1.0, 0.97, 1.0]], run2: [[1.0, 0.85, 0.9], [0.22, 0.2, 0.34], [1.0, 0.97, 1.0]],
      gantry: [[1.0, 1.2, 1.7], [0.14, 0.2, 0.42], [0.95, 1.05, 1.25]],
    };
    const redK: [number, number, number] = [1 + 0.5 * al, 1 - 0.45 * al, 1 - 0.5 * al];
    const [lit0, shade0, ct0] = MOODS[place];
    const sc = (v: [number, number, number], tint = true) => v.map((x, i) => x * ramp * (tint && (hall || place === "corridor") ? redK[i] : 1)) as [number, number, number];
    const lit = sc(lit0), shade = sc(shade0), ct = sc(ct0);
    TONE.uLitCol.value.set(...L3(lit, [2.2, 2.3, 2.6])); TONE.uShadeCol.value.set(...L3(shade, [0.5, 0.55, 0.8])); TONE.uShadeLift.value.set(...L.lift.map((x) => x * ramp) as [number, number, number]);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(...LOOK[ln].bounce); TONE.uSat.value = LOOK[ln].sat;
    CHAR.uCharTint.value.set(...L3(ct, [1.3, 1.35, 1.5])); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);
    const FOG: Record<string, [string, number, number]> = { hall: ["#0b1426", 22, 60], corridor: ["#1a0e16", 10, 40], reactor: ["#1d0f10", 14, 40], bay: ["#0a1a22", 12, 50], run: ["#1a0e16", 10, 40], run2: ["#1a0e16", 10, 40], gantry: ["#050914", 30, 120] };
    const [fc, fn, ff] = FOG[place];
    this.fog.color.set(fc); this.fog.near = fn; this.fog.far = ff;
    scene.fog = this.fog; scene.background = this.fog.color;
    this.sky.position.copy(cam.position); (this.sky.material as THREE.MeshBasicMaterial).color.copy(this.fog.color);
    this.sky.visible = false; this.stars.visible = true; this.planet.visible = true;
    const px = { hall: 0, corridor: CX, run: CX, run2: CX, reactor: RX, bay: PBX, gantry: GX }[place] ?? 0;
    this.stars.position.copy(cam.position); this.stars.rotation.y = 0.012 * t;
    this.planet.position.set(px - 60, 40, -330); this.planet.rotation.set(0, 0, 0);
    const pulse = 0.55 + 0.45 * Math.sin(t * 6.3);
    this.red.color.setRGB(3.0 * lerp(0.5, pulse, smooth((t - 18.5) / 0.4)), 0.3, 0.2);
    const T0 = clamp01((t - 22.2) / 8.4) ** 1.4;
    this.core.color.setRGB(1.5 + 2.5 * T0 + 0.3 * Math.sin(t * 20 * (0.2 + T0)), 0.9 - 0.45 * T0, 0.3 - 0.15 * T0);
    this.cdoor.position.y = 3.4 * smooth((t - 37.85) / 0.45);
    this.animateHall(t, hall);
    this.puddle.visible = place === "corridor" || place === "run" || place === "run2";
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
const easeOut2 = (u: number) => 1 - (1 - clamp01(u)) ** 3;
