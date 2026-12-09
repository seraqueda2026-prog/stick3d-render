// "Hibernação" world: two-tone light rig from the skill template. Three sealed places far apart: the pod room (x = PX),
// the giant corridor of 5000 sealed sleeping tubes ending in an armoured door (x = 0, z down to ZD) and the command
// bridge with its window on infinite space (x = BX).
import * as THREE from "three";
import { Batch, boxGeo, V, lam, Kit, setSight } from "./build";
import { ctex, rep } from "./paint";
import { LIGHTS, LOOK, LightPreset, LName } from "./lights";
import { TONE, CHAR } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import { FPS, ALL, camAt, ShotDef, FLASHES, PX, POD_X, BX, ZD, WZ, SCR_AT, TUBE_X, TUBE_DZ, TUBE_N, TIER_Y, tubeZ, smooth, clamp01 } from "./story";

export const loadKit = () => Promise.resolve({} as Kit);

const rng = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const at = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) =>
  new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1));
const glowMat = (r: number, g: number, b: number, fog = true) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), fog });
const B = (b: Batch, m: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tile = 0) =>
  b.add(boxGeo(V(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), V(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)), tile, true), m);
const cy = (b: Batch, m: THREE.Material, x: number, y: number, z: number, r: number, h: number, rx = 0, rz = 0, n = 16) => b.add(new THREE.CylinderGeometry(r, r, h, n), m, at(x, y, z, 0, rx, rz));

// ---------------- textures ----------------
const deckTex = () => ctex("deck", 512, 512, (g, r) => {
  g.fillStyle = "#3c4656"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 500; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,255,255,.05)" : "rgba(0,0,10,.12)"; g.fillRect(r() * 512, r() * 512, 3 + r() * 8, 3 + r() * 8); }
  g.strokeStyle = "rgba(8,10,20,.7)"; g.lineWidth = 6;
  for (const v of [0, 256]) { g.beginPath(); g.moveTo(v, 0); g.lineTo(v, 512); g.stroke(); g.beginPath(); g.moveTo(0, v); g.lineTo(512, v); g.stroke(); }
  g.fillStyle = "rgba(255,255,255,.15)"; for (const [x, y] of [[20, 20], [236, 20], [20, 236], [236, 236], [276, 20], [492, 20], [276, 236], [492, 236]]) g.fillRect(x, y, 8, 8);
});
const hullTex = () => ctex("hull", 512, 512, (g, r) => {
  g.fillStyle = "#566179"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 300; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,255,255,.04)" : "rgba(0,0,10,.1)"; g.fillRect(r() * 512, r() * 512, 4 + r() * 12, 4 + r() * 12); }
  g.strokeStyle = "rgba(10,12,24,.65)"; g.lineWidth = 5;
  for (const v of [0, 170, 340]) { g.beginPath(); g.moveTo(v, 0); g.lineTo(v, 512); g.stroke(); }
  g.beginPath(); g.moveTo(0, 256); g.lineTo(512, 256); g.stroke();
});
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

export class World {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight;
  private fog = new THREE.Fog("#101018", 5, 40);
  private sunCache = new Map<number, THREE.Vector3>();
  /** sky dome: gives the background a finite depth (the lens blur turned the empty sky white at high CoC) */
  private sky = new THREE.Mesh(new THREE.SphereGeometry(450, 24, 12), new THREE.MeshBasicMaterial({ color: "#16243a", side: THREE.BackSide, fog: false }));
  private stars = new THREE.Mesh(new THREE.SphereGeometry(450, 48, 24), new THREE.MeshBasicMaterial({ map: starsTex(), side: THREE.BackSide, fog: false }));
  private planet = new THREE.Mesh(new THREE.PlaneGeometry(190, 190), new THREE.MeshBasicMaterial({ map: planetTex(), transparent: true, fog: false, depthWrite: false }));
  private dest = new THREE.Mesh(new THREE.SphereGeometry(2.4, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 5.5, 3), fog: false }));
  private tubes = glowMat(2.2, 2.6, 2.0); private red = glowMat(3.0, 0.35, 0.25); private podLamp = glowMat(2.2, 2.6, 2.0);
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();

  constructor(_kit: Kit) {
    const R = this.root;
    this.hemi = new THREE.HemisphereLight("#cfe6ff", "#6c5c8c", 1.1);
    this.sun = new THREE.DirectionalLight("#fff0d6", 2.6);
    this.sun.castShadow = false;
    R.add(this.hemi, this.sun, this.sun.target);
    setSight([]);
    this.buildPod();
    this.buildCorridor();
    this.buildBridge();
    this.sky.layers.set(NOINK); R.add(this.sky);
    this.stars.layers.set(NOINK); this.planet.layers.set(NOINK); this.dest.layers.set(NOINK);
    this.planet.position.set(BX - 40, 26, -330); this.dest.position.set(BX + 36, 14, -440);
    R.add(this.stars, this.planet, this.dest);
  }

  /** a finished batch: glow-only (basic, no map) meshes skip the world ink */
  private finish(b: Batch, glow: Batch, G: THREE.Group) {
    b.build(G, false); glow.build(G, false);
    G.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.Material).type === "MeshBasicMaterial") m.layers.set(NOINK); });
    this.root.add(G);
  }

  // ---------------- the pod room ----------------
  private buildPod() {
    const b = new Batch(), glow = new Batch(), G = new THREE.Group();
    const wall = lam("podWall", () => ({ map: rep(hullTex(), 1, 1) })), floor = lam("podFloor", () => ({ map: deckTex() })), ceil = lam("podCeil", () => ({ color: "#3a4256" }));
    const metal = lam("podMetal", () => ({ color: "#7a8396" })), pad = lam("podPad", () => ({ color: "#d9e4f2" })), dark = lam("podDark", () => ({ color: "#232838" })), bez = lam("bezel", () => ({ color: "#1a1d28" }));
    B(b, floor, PX - 4.5, -0.2, -3.2, PX + 4.5, 0, 8, 4); B(b, ceil, PX - 4.5, 3.2, -3.2, PX + 4.5, 3.4, 8);
    B(b, wall, PX - 4.5, 0, -3.4, PX + 4.5, 3.2, -3.2, 4); B(b, wall, PX - 4.7, 0, -3.4, PX - 4.5, 3.2, 8, 4); B(b, wall, PX + 4.5, 0, -3.4, PX + 4.7, 3.2, 8, 4); B(b, wall, PX - 4.5, 0, 8, PX + 4.5, 3.2, 8.2, 4);
    // the pod: base, mattress, raised lid frame at the head end
    B(b, metal, POD_X - 1.45, 0, -0.75, POD_X + 1.45, 0.62, 0.75); B(b, pad, POD_X - 1.3, 0.62, -0.6, POD_X + 1.3, 0.78, 0.6);
    B(b, dark, POD_X - 1.5, 0.62, -0.8, POD_X + 1.5, 0.7, -0.7); B(b, dark, POD_X - 1.5, 0.62, 0.7, POD_X + 1.5, 0.7, 0.8);
    B(b, dark, POD_X - 1.55, 0, -0.85, POD_X - 1.35, 1.6, 0.85); B(b, dark, POD_X - 1.55, 1.5, -0.85, POD_X + 1.0, 1.65, 0.85);
    B(glow, this.podLamp, POD_X - 1.3, 1.47, -0.55, POD_X + 0.9, 1.5, 0.55); B(glow, this.podLamp, POD_X - 1.48, 0.7, 0.8, POD_X + 1.48, 0.76, 0.84);
    // wall hardware: pipes, panel bezel, side lockers
    for (const y of [2.6, 2.9]) b.add(new THREE.CylinderGeometry(0.1, 0.1, 9, 10), dark, at(PX, y, -3.0, 0, 0, Math.PI / 2));
    B(b, bez, PX - 0.2, 0.85, -3.2, PX + 1.6, 2.55, -3.17);
    for (const s of [-1, 1]) { B(b, dark, PX + s * 3.0 - 0.6, 0, -3.2, PX + s * 3.0 + 0.6, 2.4, -2.6); B(glow, this.red, PX + s * 3.0 - 0.1, 2.0, -2.6, PX + s * 3.0 + 0.1, 2.1, -2.58); }
    B(glow, this.podLamp, PX - 4.0, 3.15, -2.0, PX + 2.5, 3.2, -1.8); B(glow, this.podLamp, PX - 2.5, 3.15, 2.0, PX + 2.5, 3.2, 2.2);
    this.finish(b, glow, G);
  }

  // ---------------- the giant corridor ----------------
  private buildCorridor() {
    const b = new Batch(), glow = new Batch(), glass = new Batch(), G = new THREE.Group();
    const floor = lam("corFloor", () => ({ map: deckTex() })), wall = lam("corWall", () => ({ map: rep(hullTex(), 1, 1) })), ceil = lam("corCeil", () => ({ color: "#2e3648" }));
    const cap = lam("tubeCap", () => ({ color: "#2b3142" })), beam = lam("tubeBeam", () => ({ color: "#4a5368" })), door = lam("blastDoor", () => ({ map: doorTex() })), steel = lam("blastSteel", () => ({ color: "#59607a" }));
    const back = glowMat(0.5, 0.85, 1.05), ok = glowMat(0.4, 2.4, 0.7), cold = glowMat(0.9, 1.3, 1.9), lamp = glowMat(2.0, 2.4, 2.6);
    const gl = new THREE.MeshBasicMaterial({ color: "#a6dcff", transparent: true, opacity: 0.2, depthWrite: false, fog: true });
    const W = 6.3, H = 8.6, z1 = 16;
    B(b, floor, -W, -0.2, ZD, W, 0, z1, 4); B(b, ceil, -W, H, ZD, W, H + 0.2, z1, 4);
    B(b, wall, -W - 0.2, 0, ZD, -W, H, z1, 4); B(b, wall, W, 0, ZD, W + 0.2, H, z1, 4); B(b, wall, -W, 0, z1, W, H, z1 + 0.2, 4);
    // 3 tiers x 92 sealed tubes on each wall: cap boxes, glass, backlit plate, green "sealed" light
    for (const s of [-1, 1]) {
      for (const ty of TIER_Y) {
        B(b, beam, s * (TUBE_X - 0.45), ty - 0.12, ZD, s * (W - 0.02), ty, z1); B(b, beam, s * (TUBE_X - 0.45), ty + 2.4, ZD, s * (W - 0.02), ty + 2.5, z1);
        for (let k = 0; k < TUBE_N; k++) {
          const z = tubeZ(k);
          B(b, cap, s * (TUBE_X - 0.4), ty, z - 0.55, s * (W - 0.05), ty + 0.2, z + 0.55); B(b, cap, s * (TUBE_X - 0.4), ty + 2.2, z - 0.55, s * (W - 0.05), ty + 2.4, z + 0.55);
          B(b, beam, s * (TUBE_X - 0.4), ty, z - 0.65, s * (TUBE_X - 0.3), ty + 2.4, z - 0.6);
          B(glow, back, s * (W - 0.06), ty + 0.2, z - 0.55, s * (W - 0.05), ty + 2.2, z + 0.55);
          glass.add(new THREE.PlaneGeometry(1.1, 2.0), gl, at(s * (TUBE_X - 0.38), ty + 1.2, z, -s * Math.PI / 2));
          B(glow, ok, s * (TUBE_X - 0.4) - 0.02, ty + 0.08, z - 0.08, s * (TUBE_X - 0.4) + 0.02, ty + 0.14, z + 0.08);
        }
      }
    }
    for (let z = 4; z > ZD + 2; z -= 6) { B(glow, lamp, -2.2, H - 0.05, z - 0.3, 2.2, H, z + 0.3); for (const x of [-1.8, 1.8]) B(glow, cold, x - 0.1, 0.01, z - 1.5, x + 0.1, 0.03, z - 0.5); }
    // the armoured door: frame, leaf, wheel, hinges, alarm
    B(b, steel, -3.9, 0, ZD - 0.5, 3.9, 7.0, ZD); B(b, steel, -W, 0, ZD - 0.5, -3.9, H, ZD + 0.1); B(b, steel, 3.9, 0, ZD - 0.5, W, H, ZD + 0.1); B(b, steel, -W, 7.0, ZD - 0.5, W, H, ZD + 0.1);
    b.add(new THREE.PlaneGeometry(6.8, 6.6), door, at(0, 3.3, ZD + 0.02));
    b.add(new THREE.TorusGeometry(0.75, 0.09, 8, 22), steel, at(0, 2.7, ZD + 0.14));
    for (let k = 0; k < 4; k++) b.add(new THREE.BoxGeometry(1.5, 0.12, 0.12), steel, at(0, 2.7, ZD + 0.14, 0, 0, (k * Math.PI) / 4));
    for (const y of [1.0, 3.2, 5.4]) for (const s of [-1, 1]) B(b, cap, s * 3.4 - 0.15, y, ZD, s * 3.4 + 0.15, y + 0.5, ZD + 0.25);
    const al = new THREE.SphereGeometry(0.22, 10, 8); al.translate(0, 6.6, ZD + 0.3); glow.add(al, this.red);
    b.build(G, false); glow.build(G, false); glass.build(G, false);
    G.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.Material).type === "MeshBasicMaterial") m.layers.set(NOINK); });
    this.root.add(G);
  }

  // ---------------- the command bridge ----------------
  private buildBridge() {
    const b = new Batch(), glow = new Batch(), G = new THREE.Group();
    const floor = lam("brFloor", () => ({ map: deckTex() })), wall = lam("brWall", () => ({ map: rep(hullTex(), 1, 1) })), ceil = lam("brCeil", () => ({ color: "#2e3648" }));
    const desk = lam("brDesk", () => ({ color: "#4a5368" })), dark = lam("brDark", () => ({ color: "#1d2130" }));
    const key = glowMat(0.5, 1.9, 2.2), amber = glowMat(2.2, 1.4, 0.4), lamp = glowMat(1.8, 2.2, 2.6);
    const X0 = BX - 8, X1 = BX + 8, z0 = WZ, z1 = 6;
    B(b, floor, X0, -0.2, z0, X1, 0, z1, 4); B(b, ceil, X0, 6, z0, X1, 6.2, z1, 4);
    B(b, wall, X0 - 0.2, 0, z0, X0, 6, z1, 4); B(b, wall, X1, 0, z0, X1 + 0.2, 6, z1, 4); B(b, wall, X0, 0, z1, X1, 6, z1 + 0.2, 4);
    // window wall (z = WZ) with a 7.6 x 4.4 m opening, mullions
    const wx0 = BX - 3.8, wx1 = BX + 3.8, wy0 = 0.8, wy1 = 5.2;
    B(b, wall, X0, 0, z0 - 0.4, wx0, 6, z0, 4); B(b, wall, wx1, 0, z0 - 0.4, X1, 6, z0, 4); B(b, wall, wx0, 0, z0 - 0.4, wx1, wy0, z0, 4); B(b, wall, wx0, wy1, z0 - 0.4, wx1, 6, z0, 4);
    for (const x of [BX - 1.3, BX + 1.3]) B(b, dark, x - 0.07, wy0, z0 - 0.15, x + 0.07, wy1, z0 - 0.05);
    B(b, dark, wx0, wy0 + 2.1, z0 - 0.15, wx1, wy0 + 2.2, z0 - 0.05);
    // consoles along the walls and the one in front of the monitor
    for (const s of [-1, 1]) { B(b, desk, BX + s * 6.2 - 1.4, 0, -6, BX + s * 6.2 + 1.4, 1.0, -4.2); B(glow, key, BX + s * 6.2 - 1.2, 1.0, -5.6, BX + s * 6.2 + 1.2, 1.04, -4.6);
      B(b, desk, BX + s * 4.2 - 0.7, 0, -8.6, BX + s * 4.2 + 0.7, 1.0, -7.2); B(glow, amber, BX + s * 4.2 - 0.5, 1.0, -8.2, BX + s * 4.2 + 0.5, 1.04, -7.6); }
    const [sx, sy, sz] = SCR_AT;
    B(b, desk, sx - 1.3, 0, sz + 0.5, sx + 1.3, 0.95, sz + 1.3); B(glow, key, sx - 1.1, 0.95, sz + 0.7, sx + 1.1, 0.99, sz + 1.0);
    B(b, dark, sx - 0.07, 0, sz - 0.1, sx + 0.07, sy - 0.62, sz); B(b, dark, sx - 1.08, sy - 0.66, sz - 0.1, sx + 1.08, sy + 0.66, sz - 0.01);
    for (const x of [-4.5, 0, 4.5]) for (const z of [-6, -1, 3]) B(glow, lamp, BX + x - 0.9, 5.95, z - 0.2, BX + x + 0.9, 6, z + 0.2);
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

  update(id: number, f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene) {
    const t = f / FPS, s = ALL[id - 1], L = LIGHTS[s.light];
    const c = camAt(id, f);
    cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll);
    cam.fov = c.fov; cam.near = 0.05; cam.far = 700; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look);
    cam.layers.enable(NOINK);
    const ln = s.light as LName, sunDir = this.shotSun(id, s, L);
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    this.sun.position.copy(focus).addScaledVector(sunDir, 400); this.sun.target.position.copy(focus);
    const fl = Math.max(0, ...FLASHES.map((a) => (f >= a && f < a + 4 ? [0.8, 0.5, 0.25, 0.1][Math.floor(f - a)] : 0)));
    const L3 = (a: number[], b: number[]) => a.map((v, i) => v + (b[i] - v) * fl) as [number, number, number];
    // the pod lights come on by themselves: dark, a first flicker on "luzes", full on "acendem"
    const ramp = id === 1 ? 0.06 + 0.94 * (0.4 * smooth((t - 0.32) / 0.3) * (t < 0.9 ? 1 : 0.8 + 0.2 * Math.sin(t * 40) ) + 0.6 * smooth((t - 1.64) / 0.5)) : 1;
    type M3 = [[number, number, number], [number, number, number], [number, number, number]];
    const COOL: M3 = [[0.9, 1.1, 1.35], [0.16, 0.22, 0.36], [0.92, 1.0, 1.1]];
    const COR: M3 = [[0.85, 1.25, 1.5], [0.14, 0.26, 0.4], [0.9, 1.08, 1.2]];
    const DOOR: M3 = [[1.4, 1.0, 0.8], [0.26, 0.18, 0.22], [1.12, 0.96, 0.92]];
    const BRI: M3 = [[0.95, 1.2, 1.3], [0.16, 0.24, 0.34], [0.95, 1.05, 1.1]];
    const WIN: M3 = [[0.85, 1.0, 1.35], [0.12, 0.18, 0.34], [0.88, 0.96, 1.12]];
    const MOOD: Record<number, M3> = { 1: COOL, 2: COOL, 3: COR, 4: COR, 5: COR, 6: COR, 7: DOOR, 8: BRI, 9: BRI, 10: BRI, 11: BRI, 12: BRI, 13: WIN, 14: WIN };
    const [lit0, shade0, ct0] = MOOD[id];
    const sc = (v: [number, number, number]) => v.map((x) => x * ramp) as [number, number, number];
    const lit = sc(lit0), shade = sc(shade0), ct = sc(ct0);
    TONE.uLitCol.value.set(...L3(lit, [2.2, 2.3, 2.6])); TONE.uShadeCol.value.set(...L3(shade, [0.5, 0.55, 0.8])); TONE.uShadeLift.value.set(...L.lift.map((x) => x * ramp) as [number, number, number]);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(...LOOK[ln].bounce); TONE.uSat.value = LOOK[ln].sat;
    CHAR.uCharTint.value.set(...L3(ct, [1.3, 1.35, 1.5])); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);
    const FOG: Record<number, [string, number, number]> = {
      1: ["#070a12", 4, 16], 2: ["#0a1020", 5, 18], 3: ["#0b1626", 30, 170], 4: ["#0b1626", 25, 120], 5: ["#0b1626", 30, 170], 6: ["#0b1626", 30, 170],
      7: ["#150f12", 12, 60], 8: ["#0b1430", 20, 60], 9: ["#0b1430", 20, 60], 10: ["#0b1430", 20, 60], 11: ["#0b1430", 20, 60], 12: ["#0b1430", 20, 60], 13: ["#0b1430", 24, 80], 14: ["#0b1430", 24, 80],
    };
    const [fc, fn, ff] = FOG[id];
    this.fog.color.set(fc); this.fog.near = fn; this.fog.far = ff;
    scene.fog = this.fog; scene.background = this.fog.color;
    this.sky.position.copy(cam.position); (this.sky.material as THREE.MeshBasicMaterial).color.copy(this.fog.color);
    const space = id >= 8;
    this.sky.visible = !space; this.stars.visible = this.planet.visible = this.dest.visible = space;
    this.stars.position.copy(cam.position); this.stars.rotation.y = 0.012 * t;
    this.planet.rotation.set(0, 0, 0);
    this.podLamp.color.setRGB(2.2, 2.6, 2.0).multiplyScalar(id === 1 ? ramp * ramp : 1);
    this.red.color.setRGB(3.0 * (0.55 + 0.45 * Math.sin(t * 6)), 0.35, 0.25);
    this.tubes.color.setRGB(2.2, 2.6, 2.0);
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
