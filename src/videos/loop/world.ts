// "Loop" world: two places far apart. The dawn beach (x = 0: sand with ripples and footprints, wet shore, foam, waves, rocks, palms,
// wreckage, sandbags, an alien pod, distant cliffs / lighthouse / ship, clouds, sun glow + glitter + light shafts) and the helicopter
// cabin (x = HX0: studded floor, painted hull, bench with belts, cockpit with screens + gauges, rotor blades spinning above a
// roof glass, windows onto the sunrise sea). Two-tone light rig from the skill template, cards for the cast.
import * as THREE from "three";
import { Batch, boxGeo, V, lam, Kit, setSight } from "./build";
import { rep } from "./paint";
import { metalPanel, glassTex, aoStrip, screenTex, hazard, wood, studFloor } from "./tex";
import { cloudHD, CLOUD_GOLD } from "./paint";
import * as SC from "./scen";
import { LIGHTS, LOOK, LightPreset, LName } from "./lights";
import { TONE, CHAR } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import { FPS, ALL, camAt, ShotDef, FLASHES, HX0, BENCH, PILOT, smooth, clamp01, lerp } from "./story";

export const loadKit = () => Promise.resolve({} as Kit);

const hr = (i: number, s = 0) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
const at = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) =>
  new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")), V(1, 1, 1));
const atS = (x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, rx = 0, rz = 0) =>
  new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")), V(sx, sy, sz));
const glowMat = (r: number, g: number, b: number, fog = true) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), fog });
const B = (b: Batch, m: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tile = 0) =>
  b.add(boxGeo(V(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), V(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)), tile, true), m);
const cyl = (b: Batch, m: THREE.Material, x: number, y: number, z: number, r: number, h: number, rx = 0, rz = 0, n = 14, r2 = r) => b.add(new THREE.CylinderGeometry(r2, r, h, n), m, at(x, y, z, 0, rx, rz));
type M3 = [[number, number, number], [number, number, number], [number, number, number]];
const noink = (o: THREE.Object3D) => o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) m.layers.set(NOINK); });
const SUN_DIR = new THREE.Vector3(-0.24, 0.085, -1).normalize();

export class World {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight;
  private fog = new THREE.Fog("#efb489", 40, 400);
  private sunCache = new Map<number, THREE.Vector3>();
  private skyMat = new THREE.MeshBasicMaterial({ map: SC.skyTex(LOOK.golden.sky.c, LOOK.golden.sky.e), side: THREE.BackSide, fog: false, depthWrite: false });
  private sky = new THREE.Mesh(new THREE.SphereGeometry(450, 32, 24), this.skyMat);
  private sunCore = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: SC.glowTex("glowCore3", "255,250,235"), color: new THREE.Color(3.2, 2.4, 1.4), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  private sunHalo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: SC.glowTex("glowHalo3", "255,196,128"), color: new THREE.Color(1.1, 0.8, 0.5), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  private glitter = new THREE.Mesh(new THREE.PlaneGeometry(90, 420), new THREE.MeshBasicMaterial({ map: SC.glitterTex(), color: new THREE.Color(1.6, 1.3, 0.9), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  private clouds: THREE.Mesh[] = [];
  private sea = new THREE.Mesh(new THREE.PlaneGeometry(1800, 900), lam("sea3", () => ({ map: rep(SC.seaTex(), 120, 60) })));
  private waves: { m: THREE.Mesh; k: number }[] = []; private foam: THREE.Mesh[] = [];
  private hSea = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), lam("hsea3", () => ({ map: rep(SC.seaTex(), 100, 100) })));
  private hCoast = new THREE.Group(); private hClouds = new THREE.Group();
  private rotor = new THREE.Group(); private rotorDisc!: THREE.Mesh;
  private shafts = new THREE.Group(); private roomShafts = new THREE.Group();
  private pods: THREE.Mesh[] = [];
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();
  private beach = new THREE.Group(); private heli = new THREE.Group();

  constructor(_kit: Kit) {
    const R = this.root;
    this.hemi = new THREE.HemisphereLight("#cfe6ff", "#6c5c8c", 1.1);
    this.sun = new THREE.DirectionalLight("#fff0d6", 2.6); this.sun.castShadow = false;
    R.add(this.hemi, this.sun, this.sun.target);
    setSight([]);
    this.buildBeach(); this.buildHeli(); this.buildSky();
    R.add(this.beach, this.heli);
  }
  private finish(b: Batch, glow: Batch, G: THREE.Group) {
    b.build(G, false); glow.build(G, false);
    G.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.Material).type === "MeshBasicMaterial") m.layers.set(NOINK); });
  }

  // ---------------- sky, sun, clouds ----------------
  private buildSky() {
    const R = this.root;
    this.sky.layers.set(NOINK); this.sky.renderOrder = -10; R.add(this.sky);
    for (const m of [this.sunCore, this.sunHalo]) { m.layers.set(NOINK); m.renderOrder = -5; R.add(m); }
    this.glitter.layers.set(NOINK); this.glitter.renderOrder = 0.2; R.add(this.glitter);
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.5), new THREE.MeshBasicMaterial({ map: cloudHD(1 + (i % 4), CLOUD_GOLD), transparent: true, depthWrite: false, fog: false }));
      m.layers.set(NOINK); m.renderOrder = -6; this.clouds.push(m); R.add(m);
    }
  }

  // ---------------- the beach ----------------
  private palm(b: Batch, x: number, z: number, h: number, lean: number, yaw: number, seed: number) {
    const trunk = lam("trunk3", () => ({ map: SC.trunkTex() })), frond = lam("frond3", () => ({ map: SC.frondTex(), side: THREE.DoubleSide, alphaTest: 0.45, color: "#e8ffd0" })), nut = lam("nut3", () => ({ color: "#6a4a2a" }));
    let px = x, py = 0, pz = z; const dx = Math.sin(yaw) * lean, dz = Math.cos(yaw) * lean, n = 7;
    for (let i = 0; i < n; i++) {
      const sy = h / n, k = (i + 1) / n, nx = px + dx * (0.2 + k * 0.3) * 0.55, nz = pz + dz * (0.2 + k * 0.3) * 0.55;
      const r0 = 0.3 - 0.13 * (i / n), r1 = 0.3 - 0.13 * k;
      b.add(new THREE.CylinderGeometry(r1, r0, sy * 1.06, 10), trunk, at((px + nx) / 2, py + sy / 2, (pz + nz) / 2, 0, (nz - pz) / sy * 0.5, -(nx - px) / sy * 0.5));
      px = nx; py += sy; pz = nz;
    }
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + hr(seed, i) * 0.4, sc = 0.85 + 0.3 * hr(seed, i + 9);
      // frond: plane hinged at its base on the crown, tilted up at the root and drooping outward
      const g = new THREE.PlaneGeometry(1.6 * sc, 3.6 * sc); g.translate(0, 1.8 * sc, 0);
      const m = new THREE.Matrix4().compose(V(px, py, pz), new THREE.Quaternion().setFromEuler(new THREE.Euler(1.18 + 0.2 * hr(seed, i + 3), a, 0, "YXZ")), V(1, 1, 1));
      b.add(g, frond, m);
    }
    for (let i = 0; i < 3; i++) b.add(new THREE.SphereGeometry(0.17, 8, 6), nut, at(px + 0.2 * Math.cos(i * 2.1), py - 0.2, pz + 0.2 * Math.sin(i * 2.1)));
  }
  private rock(b: Batch, x: number, z: number, sx: number, sy: number, sz: number, ry = 0, tint = "rock3") {
    const m = lam(tint, () => ({ map: SC.rockTex() }));
    b.add(new THREE.IcosahedronGeometry(1, 1), m, atS(x, sy * 0.55 - 0.15, z, sx, sy, sz, ry, 0.1, 0.06));
  }
  private shadowDecal(b: Batch, x: number, z: number, w: number, d: number) {
    b.add(new THREE.PlaneGeometry(w, d), this.shadowMat, atS(x, 0.012, z + d * 0.18, 1, 1, 1, 0, -Math.PI / 2));
  }
  private shadowMat = new THREE.MeshBasicMaterial({ map: SC.shadowTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  private buildBeach() {
    const b = new Batch(), glow = new Batch(), G = this.beach, deco = new Batch();
    const sand = lam("sand3", () => ({ map: rep(SC.sandTex(), 1, 1) })), wet = lam("wet3", () => ({ map: SC.wetTex() }));
    const metal = lam("bMetal", () => ({ map: metalPanel("steelb", { base: "#6a7186", nx: 1, ny: 3, size: 256, rusty: true }) })), warn = lam("bWarn", () => ({ map: hazard("warn3") }));
    const drumR = lam("drumR", () => ({ color: "#b8483c" })), drumB = lam("drumB", () => ({ color: "#3f6fa8" })), crate = lam("crate3", () => ({ map: wood("wood3", { light: "#b98450", dark: "#6c4426" }) }));
    const bag = lam("bag3", () => ({ map: SC.burlapTex() })), hull = lam("boat3", () => ({ map: wood("boat3", { light: "#8a5a40", dark: "#4a2c22", planks: 6 }) }));
    const alien = lam("alien3", () => ({ map: SC.alienTex() })), peb = lam("peb3", () => ({ color: "#8e8a86" }));
    // ground: dune-sand, damp band, shore
    B(b, sand, -90, -0.4, -10, 90, 0, 90, 8);
    B(b, wet, -90, -0.38, -13.2, 90, 0.005, -9.0, 6);
    B(b, wet, -90, -0.3, -9.0, 90, 0.003, -7.4, 4);
    // sea-level sand under the water
    B(b, sand, -90, -0.8, -400, 90, -0.3, -13, 8);
    // pebbles along the shore
    for (let i = 0; i < 90; i++) { const x = -30 + hr(i, 1) * 60, z = -9.4 + hr(i, 2) * 1.6, s = 0.05 + 0.1 * hr(i, 3); b.add(new THREE.IcosahedronGeometry(s, 0), peb, atS(x, s * 0.4, z, 1, 0.6, 1.2)); }
    // rocks: big ones at both sides, groups, one stack in the sea
    this.rock(b, -17, -4, 3.6, 3.0, 2.8, 0.4); this.rock(b, -14.5, -1, 1.9, 1.5, 1.7, 1.1); this.rock(b, -20, 2, 2.2, 1.7, 2.0, 2.1); this.rock(b, -23, -8, 4.5, 4.4, 3.4, 0.2);
    this.rock(b, 15, -3, 3.2, 2.6, 2.5, 1.2); this.rock(b, 18.5, -6, 4.2, 4.0, 3.2, 0.7); this.rock(b, 12.5, 1, 1.4, 1.0, 1.3, 0.5); this.rock(b, 21, 3, 2.0, 1.6, 1.8, 2.4);
    this.rock(b, -30, -22, 6, 9, 5, 0.3); this.rock(b, 34, -40, 7, 12, 6, 1.3); this.rock(b, -8, -26, 2.2, 3.0, 2.0, 0.9); this.rock(b, 6, -34, 1.6, 2.0, 1.5, 0.2);
    // palms
    this.palm(b, -13, 4.5, 6.4, 1.6, 0.6, 1); this.palm(b, -17.5, 1.5, 7.2, 1.2, 0.3, 2); this.palm(b, 14, 3.5, 6.8, 1.8, -0.5, 3); this.palm(b, 18, 0.5, 7.5, 1.5, -0.2, 4); this.palm(b, 23, 6, 6.2, 1.0, 0.1, 5);
    this.palm(b, -24, 6, 6.8, 1.4, 0.8, 6); this.palm(b, 8.5, -7.5, 4.2, 1.2, -0.7, 7); this.palm(b, -7, -8, 3.6, 1.0, 0.5, 8);
    // wreckage: overturned boat, planks, barrels, crates, crashed alien pod, hedgehogs, sandbags, driftwood
    b.add(new THREE.CylinderGeometry(1.9, 1.9, 7.0, 14, 1, false, 0, Math.PI), hull, atS(-9.5, 0.3, -3, 1, 1, 0.8, 0.5, 0, Math.PI / 2 + 0.2));
    for (let i = 0; i < 6; i++) B(b, hull, -13 + i * 0.5, 0.03, -0.8 + i * 0.05, -12.5 + i * 0.5, 0.12, 0.9 + i * 0.1, 0.5);
    cyl(b, drumR, -4.6, 0.45, -2.6, 0.32, 0.9); cyl(b, warn, -4.6, 0.55, -2.6, 0.335, 0.18); cyl(b, drumB, -5.3, 0.4, -3.0, 0.32, 0.8, 1.5, 0.3); cyl(b, drumR, 6.2, 0.45, -3.6, 0.32, 0.9);
    B(b, crate, 6.8, 0, -2.2, 7.8, 0.8, -1.2, 0.8); B(b, crate, 7.0, 0.8, -2.0, 7.7, 1.45, -1.4, 0.8); B(b, crate, -7.5, 0, 3.2, -6.8, 0.6, 3.9, 0.8);
    b.add(new THREE.SphereGeometry(2.0, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), alien, atS(10.5, -0.35, -5.5, 1, 0.9, 1, 0.5, -0.25, 0.18));
    for (let i = 0; i < 5; i++) b.add(new THREE.ConeGeometry(0.45, 2.2, 5), alien, at(10.5 + 2.1 * Math.cos(i * 1.3 + 0.4), 0.4, -5.5 + 2.0 * Math.sin(i * 1.3 + 0.4), 0, 0.4 * Math.sin(i), 0.5 * Math.cos(i)));
    B(glow, glowMat(0.6, 2.4, 0.4), 9.2, 0.7, -3.58, 11.6, 0.82, -3.5);
    for (const [x, z, r] of [[4.8, -1.8, 0.4], [-2.4, -2.0, -0.3], [12.6, 2.2, 0.8]]) for (let k = 0; k < 3; k++) b.add(new THREE.BoxGeometry(2.0, 0.12, 0.12), metal, at(x, 0.7, z, r + k * 1.05, 0.9 * (k - 1) * 0.55, 0.9 * (k % 2 ? 1 : -1) * 0.35));
    for (let row = 0; row < 3; row++) for (let i = 0; i < 7 - row; i++) b.add(new THREE.SphereGeometry(0.5, 10, 8), bag, atS(-3.7 + i * 0.7 + row * 0.35, 0.17 + row * 0.27, -1.4 + 0.03 * (i % 2), 0.46, 0.22, 0.3, 0.1 * (i % 3 - 1)));
    b.add(new THREE.CylinderGeometry(0.28, 0.32, 5.5, 8), lam("drift3", () => ({ map: SC.trunkTex() })), at(-6.8, 0.25, 2.2, 0.7, 0, Math.PI / 2));
    // umbrella, torn, and a deck chair
    cyl(b, metal, -16.5, 1.25, 4.5, 0.05, 2.5, 0.0, 0.25); b.add(new THREE.ConeGeometry(1.3, 0.55, 8, 1, true), lam("umb3", () => ({ color: "#d96060", side: THREE.DoubleSide })), at(-16.1, 2.4, 4.5, 0, 0, 0.25));
    // broken metal panels and a tyre sticking out of the sand
    for (let i = 0; i < 5; i++) b.add(new THREE.BoxGeometry(1.1, 0.05, 0.7), metal, at(2 + 7 * hr(i, 11), 0.25, -4 + 2 * hr(i, 12), hr(i, 13) * 3, 0.5 * hr(i, 14), 0.4 * hr(i, 15)));
    b.add(new THREE.TorusGeometry(0.4, 0.17, 8, 16), lam("tyre3", () => ({ color: "#1d1a22" })), at(5.5, 0.4, 2.6, 0.5, 1.2, 0));
    // ---- distant layers (hazy)
    const far = lam("far3", () => ({ color: "#8a7aa0" })), far2 = lam("far4", () => ({ color: "#a08aa6" })), white = lam("lh3", () => ({ color: "#e8dcd0" })), red = lam("lh4", () => ({ color: "#c0453c" }));
    b.add(new THREE.IcosahedronGeometry(1, 1), far, atS(-110, 22, -150, 55, 30, 28, 0.3)); b.add(new THREE.IcosahedronGeometry(1, 1), far, atS(-70, 12, -130, 28, 16, 16, 1.2));
    b.add(new THREE.IcosahedronGeometry(1, 1), far2, atS(120, 16, -170, 60, 22, 30, 2.0)); b.add(new THREE.IcosahedronGeometry(1, 1), far2, atS(70, 9, -120, 22, 11, 14, 0.4));
    cyl(b, white, 62, 11, -118, 2.2, 22, 0, 0, 12, 1.4); cyl(b, red, 62, 8, -118, 2.25, 4, 0, 0, 12, 2.0); cyl(b, red, 62, 14, -118, 1.95, 4, 0, 0, 12, 1.7);
    B(glow, glowMat(3, 2.4, 1.2, false), 61.2, 22.2, -118.8, 62.8, 23.4, -117.2);
    B(b, far, -52, 0.4, -94, -36, 2.2, -92); B(b, far, -46, 2.2, -94, -41, 4.2, -92.5); cyl(b, far, -43.5, 5.6, -93.2, 0.3, 3.0);
    // ---- fake contact shadows under every static prop
    for (const [x, z, w, d] of [[-9.5, -3, 8, 3.5], [-4.6, -2.6, 1.4, 1.1], [-5.3, -3.0, 1.5, 0.9], [6.2, -3.6, 1.4, 1.1], [7.3, -1.7, 2.4, 1.6], [10.5, -5.5, 5.4, 3.6], [4.8, -1.8, 2.2, 1.4], [-2.4, -2.0, 2.2, 1.4],
      [-0.7, -1.2, 4.6, 1.6], [-6.8, 2.2, 5.2, 1.0], [5.5, 2.6, 1.2, 0.9], [-17, -4, 7, 5], [15, -3, 6.5, 5], [18.5, -6, 8, 5], [-23, -8, 9, 6], [-7.2, 3.5, 1.9, 1.0]]) this.shadowDecal(deco, x, z, w, d);
    for (const [x, z] of [[-13, 4.5], [-17.5, 1.5], [14, 3.5], [18, 0.5], [23, 6], [-24, 6]]) this.shadowDecal(deco, x, z + 0.3, 2.4, 1.6);
    // footprints along the run (decals)
    const pr = new THREE.MeshBasicMaterial({ map: SC.printTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    for (let i = 0; i < 26; i++) deco.add(new THREE.PlaneGeometry(0.22, 0.44), pr, atS(-14 + i * 0.52, 0.016, 0.45 + (i % 2 ? 0.14 : -0.14), 1, 1, 1, Math.PI / 2 + (i % 2 ? 0.08 : -0.08), -Math.PI / 2));
    for (let i = 0; i < 10; i++) deco.add(new THREE.PlaneGeometry(0.22, 0.44), pr, atS(3 + i * 0.5, 0.016, 3.2 - i * 0.04 + (i % 2 ? 0.15 : -0.15), 1, 1, 1, Math.PI / 2 + 0.4, -Math.PI / 2));
    // trails of drag and scattered tracks of the creature (dark, wide)
    this.finish(b, glow, G); deco.build(G, false); noink(G.children[G.children.length - 1]);
    // wave bars + foam strips (animated in update)
    const seaB = lam("waveB", () => ({ color: "#2f95a8" }));
    for (let k = 0; k < 6; k++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(140, 0.5, 1.4 + 0.3 * k), seaB); m.layers.set(NOINK); this.waves.push({ m, k }); G.add(m);
      const f = new THREE.Mesh(new THREE.PlaneGeometry(140, 3.2), new THREE.MeshBasicMaterial({ map: SC.foamTex(), transparent: true, depthWrite: false, fog: true, opacity: 0.85 })); f.rotation.x = -Math.PI / 2; f.layers.set(NOINK); f.renderOrder = 0.3; this.foam.push(f); G.add(f);
    }
    for (let k = 0; k < 2; k++) { const f = new THREE.Mesh(new THREE.PlaneGeometry(140, 3.4), new THREE.MeshBasicMaterial({ map: SC.foamTex(), transparent: true, depthWrite: false, fog: true, opacity: 0.9 })); f.rotation.x = -Math.PI / 2; f.layers.set(NOINK); f.renderOrder = 0.3; this.foam.push(f); G.add(f); }
    this.sea.rotation.x = -Math.PI / 2; this.sea.position.set(0, -0.12, -450); this.sea.layers.set(NOINK); G.add(this.sea);
    // god rays (additive, slanted) from the low sun
    const sm = new THREE.MeshBasicMaterial({ map: SC.shaftTex(), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, color: new THREE.Color(0.2, 0.15, 0.1) });
    for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(3 + 5 * hr(i, 3), 46), sm); m.position.set(-34 + i * 8.5 + 3 * hr(i, 1), 22, -30 - 14 * hr(i, 2)); m.rotation.z = 0.55; m.layers.set(NOINK); m.renderOrder = 0.4; this.shafts.add(m); }
    G.add(this.shafts);
  }

  // ---------------- the helicopter cabin ----------------
  private buildHeli() {
    const b = new Batch(), glow = new Batch(), G = this.heli;
    const hullM = lam("hHull", () => ({ map: rep(SC.heliHull(), 1, 1) })), floor = lam("hFloor", () => ({ map: SC.heliFloor() })), ceil = lam("hCeil", () => ({ map: rep(metalPanel("hceil", { base: "#4a5547", nx: 4, ny: 2 }), 1, 1) }));
    const dark = lam("hDarkM", () => ({ color: "#1f232c" })), seat = lam("hSeat", () => ({ map: SC.seatTex() })), pipe = lam("hPipe", () => ({ map: metalPanel("hpipe", { base: "#8a93a6", nx: 1, ny: 4, size: 256 }) }));
    const red = lam("hRed", () => ({ color: "#d8402f" })), orange = lam("hOrange", () => ({ color: "#ee8a2a" })), helm = lam("hHelm", () => ({ color: "#3f5a7a" })), visor = lam("hVis", () => ({ color: "#e9a23a" }));
    const rifle = lam("hRifle", () => ({ color: "#2a2d33" })), crate = lam("hCrate", () => ({ map: wood("wood4", { light: "#8a8450", dark: "#4c4a28" }) })), net = lam("hNet", () => ({ color: "#6b7a4a" }));
    const x0 = HX0 - 1.7, x1 = HX0 + 1.7, z0 = -3.6, z1 = 4.2, H = 2.3;
    B(b, floor, x0, -0.25, z0, x1, 0, z1, 2); B(b, ceil, x0, H, -1.2, x1, H + 0.2, z1, 2);
    // roof glass over the cockpit: frame bars only (blades spin above)
    for (const x of [x0, x0 + 0.1, HX0 - 0.08, x1 - 0.2]) B(b, dark, x, H - 0.05, z0, x + (x === HX0 - 0.08 ? 0.16 : 0.1), H + 0.1, -1.2);
    B(b, dark, x0, H - 0.05, -1.3, x1, H + 0.1, -1.15); B(b, dark, x0, H - 0.05, -3.5, x1, H + 0.1, z0 + 0.1);
    // side walls with windows (bench wall x0: window z -1.2..1.7 ; door wall x1: z 0..2.6)
    const wallX = (xa: number, xb: number, wz0: number, wz1: number, wy0: number, wy1: number) => {
      B(b, hullM, xa, 0, z0, xb, wy0, z1, 2); B(b, hullM, xa, wy1, z0, xb, H, z1, 2); B(b, hullM, xa, wy0, z0, xb, wy1, wz0, 2); B(b, hullM, xa, wy0, wz1, xb, wy1, z1, 2);
    };
    wallX(x0 - 0.2, x0, -1.2, 1.7, 0.95, 1.95); wallX(x1, x1 + 0.2, 0.0, 2.6, 0.95, 1.95);
    B(b, hullM, x0, 0, z1, x1, H, z1 + 0.2, 2);
    // window frames (dark) and thin muntins
    for (const [xa, wz0, wz1] of [[x0, -1.2, 1.7], [x1 - 0.12, 0.0, 2.6]] as const) { B(b, dark, xa, 0.9, wz0 - 0.08, xa + 0.12, 2.0, wz0); B(b, dark, xa, 0.9, wz1, xa + 0.12, 2.0, wz1 + 0.08); B(b, dark, xa, 0.9, wz0, xa + 0.12, 0.98, wz1); B(b, dark, xa, 1.92, wz0, xa + 0.12, 2.0, wz1); B(b, dark, xa, 0.95, (wz0 + wz1) / 2 - 0.03, xa + 0.1, 1.95, (wz0 + wz1) / 2 + 0.03); }
    // front: windshield opening and dash
    B(b, hullM, x0, 0, z0 - 0.3, x1, 0.75, z0, 2); B(b, hullM, x0, 2.0, z0 - 0.3, x1, H, z0, 2); B(b, hullM, x0, 0.75, z0 - 0.3, x0 + 0.35, 2.0, z0, 2); B(b, hullM, x1 - 0.35, 0.75, z0 - 0.3, x1, 2.0, z0, 2);
    B(b, dark, HX0 - 0.05, 0.75, z0 - 0.05, HX0 + 0.05, 2.0, z0 + 0.05);
    B(b, dark, x0 + 0.35, 0.72, z0 + 0.0, x1 - 0.35, 1.05, -2.75); B(b, dark, x0 + 0.5, 1.05, -3.45, x1 - 0.5, 1.22, -3.0);
    const scr1 = new THREE.MeshBasicMaterial({ map: screenTex("scrLoopA"), color: new THREE.Color(1.8, 1.8, 1.8) }), scr2 = new THREE.MeshBasicMaterial({ map: screenTex("scrLoopB", { col: "#ffb36b", bg: "#1a0a04" }), color: new THREE.Color(1.8, 1.8, 1.8) });
    glow.add(new THREE.PlaneGeometry(0.62, 0.38), scr1, at(HX0 - 0.55, 0.93, -2.738)); glow.add(new THREE.PlaneGeometry(0.62, 0.38), scr2, at(HX0 + 0.55, 0.93, -2.738));
    const dig = new THREE.MeshBasicMaterial({ map: SC.digitalTex("06:00"), color: new THREE.Color(1.7, 1.7, 1.7) });
    glow.add(new THREE.PlaneGeometry(0.46, 0.17), dig, at(HX0, 1.15, -3.0 + 0.006 * 0 - 0.0, 0, -0.35));
    for (let i = 0; i < 4; i++) glow.add(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshBasicMaterial({ map: SC.gaugeTex("g" + i, 0.2 + 0.2 * i), color: new THREE.Color(1.15, 1.15, 1.15) }), at(HX0 - 1.2 + i * 0.32 - (i > 1 ? -0.0 : 0), 0.92, -2.738));
    for (let i = 0; i < 14; i++) B(glow, glowMat(i % 3 ? 0.4 : 2.4, i % 3 ? 2.2 : 0.5, 0.4), HX0 - 1.0 + i * 0.15, 2.1, -3.3, HX0 - 0.93 + i * 0.15, 2.14, -3.26);
    B(b, dark, x0 + 0.4, 2.02, -3.4, x1 - 0.4, 2.3, -3.0);
    // pilot's and co-pilot's seats (backs toward the cabin)
    for (const sx of [PILOT[0], PILOT[0] - 1.1]) { B(b, seat, sx - 0.3, 0.0, -2.5, sx + 0.3, 0.45, -1.95); B(b, seat, sx - 0.28, 0.45, -2.05, sx + 0.28, 1.12, -1.95); B(b, dark, sx - 0.05, 0.0, -2.1, sx + 0.05, 0.12, -2.0); }
    B(b, dark, HX0 - 0.25, 0.0, -2.4, HX0 + 0.05, 0.45, -1.2); B(b, hullM, HX0 - 0.15, 0.45, -2.4, HX0 - 0.05, 0.9, -2.3); // centre console
    // bench along the left wall + belts rack
    B(b, seat, x0, 0.0, -0.7, x0 + 0.65, 0.42, 1.4); B(b, seat, x0, 0.42, -0.7, x0 + 0.18, 1.4, 1.4);
    B(b, dark, x0, 0.0, -0.7, x0 + 0.65, 0.12, 1.4);
    // fire extinguisher, first aid, rifle rack, ammo crates, cargo net, radio, hanging helmet and headset
    cyl(b, red, x0 + 0.25, 0.65, 2.4, 0.12, 0.7); cyl(b, dark, x0 + 0.25, 1.05, 2.4, 0.04, 0.1); B(b, hullM, x0, 1.1, 2.9, x0 + 0.18, 1.6, 3.4); B(glow, glowMat(2.4, 0.3, 0.3), x0 + 0.18, 1.3, 3.05, x0 + 0.2, 1.4, 3.25); B(glow, glowMat(2.4, 0.3, 0.3), x0 + 0.18, 1.25, 3.1, x0 + 0.2, 1.45, 3.2);
    for (let i = 0; i < 3; i++) B(b, rifle, x1 - 0.2, 0.6, -2.0 + i * 0.22, x1 - 0.12, 1.9, -1.92 + i * 0.22);
    B(b, crate, x1 - 0.7, 0, 3.3, x1 - 0.05, 0.7, 4.1); B(b, crate, x1 - 0.65, 0.7, 3.4, x1 - 0.15, 1.15, 4.0);
    for (let i = 0; i < 6; i++) { B(b, net, x0 + 0.3 + i * 0.5, 0.0, 3.99, x0 + 0.34 + i * 0.5, 1.5, 4.02); } for (let j = 0; j < 4; j++) B(b, net, x0 + 0.3, 0.2 + j * 0.4, 3.99, x1 - 0.3, 0.24 + j * 0.4, 4.02);
    const hx = x0 + 0.34, hz = -0.9;
    b.add(new THREE.SphereGeometry(0.2, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), helm, at(hx, 1.8, hz)); b.add(new THREE.SphereGeometry(0.205, 12, 8, 0, Math.PI, Math.PI * 0.3, Math.PI * 0.3), visor, at(hx, 1.78, hz, Math.PI / 2));
    b.add(new THREE.TorusGeometry(0.1, 0.02, 6, 12, Math.PI), dark, at(hx, 1.45, 1.1, Math.PI / 2, 0, Math.PI)); B(b, dark, hx - 0.03, 1.46, 1.0, hx + 0.03, 1.5, 1.2);
    // ceiling pipes, cables, light bar, vents
    for (const [dx, y] of [[-1.1, 2.18], [-0.95, 2.1], [1.0, 2.18]]) cyl(b, pipe, HX0 + dx, y, 1.5, 0.05, 6, Math.PI / 2, 0, 8);
    B(glow, glowMat(2.6, 2.6, 2.4), HX0 - 0.6, 2.27, 0.2, HX0 + 0.6, 2.3, 0.4); B(glow, glowMat(2.6, 2.6, 2.4), HX0 - 0.6, 2.27, 2.4, HX0 + 0.6, 2.3, 2.6);
    for (let k = 0; k < 6; k++) B(b, dark, x0 + 0.01, 0.0, -1.0 + 0.0, x0 + 0.02, 0.0, -1.0); // placeholder-free
    for (let i = 0; i < 5; i++) B(b, hullM, x0 + 0.1 + i * 0.7, 0, 3.9 - 0.05, x0 + 0.16 + i * 0.7, H, 4.0); // ribs on the rear wall
    for (const z of [-2.5, 0, 2.5, 3.9]) B(b, hullM, x0, 0, z - 0.06, x1, 0.12, z + 0.06); // floor ribs
    // stencil: map pinned to the wall, clipboard
    b.add(new THREE.PlaneGeometry(0.5, 0.35), lam("hMap", () => ({ color: "#d8cfa8" })), at(x0 + 0.21, 1.4, 1.95, Math.PI / 2)); b.add(new THREE.PlaneGeometry(0.28, 0.34), lam("hClip", () => ({ color: "#caa56a" })), at(x1 - 0.01, 1.35, -0.4, -Math.PI / 2));
    this.finish(b, glow, G);
    // glass: windows + windshield (with reflections), gentle AO strips on the walls
    const gm = new THREE.MeshBasicMaterial({ map: glassTex("glass3"), transparent: true, depthWrite: false, fog: false });
    for (const [px, py, pz, w, h, ry] of [[x0 + 0.01, 1.45, 0.25, 2.9, 1.0, Math.PI / 2], [x1 - 0.01, 1.45, 1.3, 2.6, 1.0, -Math.PI / 2], [HX0, 1.4, z0 + 0.01, 3.0, 1.3, 0]] as const) { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), gm); p.position.set(px, py, pz); p.rotation.y = ry; p.layers.set(NOINK); G.add(p); }
    const ao = new THREE.MeshBasicMaterial({ map: aoStrip("aoUp"), transparent: true, depthWrite: false, color: "#000000" }), aoC = new THREE.MeshBasicMaterial({ map: aoStrip("aoDn", "down", 0.45), transparent: true, depthWrite: false, color: "#000000" });
    for (const [x, s] of [[x0, 1], [x1, -1]] as const) { const a = new THREE.Mesh(new THREE.PlaneGeometry(7.8, 1.6), ao); a.position.set(x + s * 0.03, 0.8, 0.3); a.rotation.y = s * Math.PI / 2; a.layers.set(NOINK); G.add(a); const c = new THREE.Mesh(new THREE.PlaneGeometry(7.8, 1.2), aoC); c.position.set(x + s * 0.03, H - 0.6, 0.3); c.rotation.y = s * Math.PI / 2; c.layers.set(NOINK); G.add(c); }
    // volumetric light from the windshield: additive slanted planes
    const sm = new THREE.MeshBasicMaterial({ map: SC.shaftTex(), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, color: new THREE.Color(0.55, 0.4, 0.22) });
    for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.8 + 0.4 * i, 4.5), sm); m.position.set(HX0 - 1.0 + i * 0.7, 1.2, -1.2 + 0.2 * i); m.rotation.x = 0.0; m.rotation.z = 0.0; m.rotation.y = 0; m.layers.set(NOINK); m.renderOrder = 0.5; this.roomShafts.add(m); }
    G.add(this.roomShafts);
    // rotor: mast, hub and 4 blades above the roof glass + translucent disc
    const rm = lam("rotor3", () => ({ map: metalPanel("rotorM", { base: "#2d3138", nx: 1, ny: 2, size: 256 }) }));
    const rb = new Batch(); cyl(rb, rm, 0, 0, 0, 0.18, 0.5); for (let i = 0; i < 4; i++) rb.add(new THREE.BoxGeometry(5.4, 0.05, 0.38), rm, at(Math.cos(i * Math.PI / 2) * 2.8, 0.1, -Math.sin(i * Math.PI / 2) * 2.8, i * Math.PI / 2));
    rb.build(this.rotor, false); this.rotor.position.set(HX0, 2.85, -2.3); G.add(this.rotor);
    this.rotorDisc = new THREE.Mesh(new THREE.CircleGeometry(5.6, 40), new THREE.MeshBasicMaterial({ color: "#1a1d24", transparent: true, opacity: 0.1, depthWrite: false, fog: false, side: THREE.DoubleSide })); this.rotorDisc.rotation.x = -Math.PI / 2; this.rotorDisc.position.set(HX0, 2.84, -2.3); this.rotorDisc.layers.set(NOINK); G.add(this.rotorDisc);
    // outside: sea below, coast line, cloud deck
    this.hSea.rotation.x = -Math.PI / 2; this.hSea.layers.set(NOINK); G.add(this.hSea);
    const coast = lam("hcoast", () => ({ map: rep(SC.sandTex(), 40, 6) })); const cb = new Batch(); B(cb, coast, -800, -0.5, -40, 800, 0, 60, 0); cb.build(this.hCoast, false); G.add(this.hCoast);
    for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(260, 130), new THREE.MeshBasicMaterial({ map: cloudHD(1 + (i % 4), CLOUD_GOLD), transparent: true, depthWrite: false, fog: false, opacity: 0.95 })); m.rotation.x = -Math.PI / 2; m.position.set(-480 + hr(i, 1) * 900, -42 + 4 * hr(i, 2), -420 + 700 * hr(i, 3)); m.layers.set(NOINK); this.hClouds.add(m); }
    G.add(this.hClouds);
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
    cam.fov = c.fov; cam.near = 0.05; cam.far = 1200; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look);
    cam.layers.enable(NOINK);
    const ln = s.light as LName, sunDir = this.shotSun(id, s, L), place = s.place, isBeach = place === "beach";
    this.beach.visible = isBeach; this.heli.visible = !isBeach;
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    this.sun.position.copy(focus).addScaledVector(sunDir, 400); this.sun.target.position.copy(focus);
    const fl = Math.max(0, ...FLASHES.map((a) => (f >= a && f < a + 4 ? [0.8, 0.5, 0.25, 0.1][Math.floor(f - a)] : 0)));
    const L3 = (a: number[], b: number[]) => a.map((v, i) => v + (b[i] - v) * fl) as [number, number, number];
    // dawn: the light warms slowly; every ramp is a smoothstep (no pops)
    const warm = smooth(t / 2.0);
    const MOODS: Record<string, M3> = {
      beach: [[lerp(1.45, 1.6, warm), lerp(1.2, 1.18, warm), lerp(0.95, 0.9, warm)], [0.4, 0.38, 0.54], [1.0, 0.94, 0.92]],
      heli: [[1.4, 1.15, 0.9], [0.32, 0.32, 0.46], [1.05, 0.97, 0.92]],
    };
    const [lit, shade, ct] = MOODS[place];
    TONE.uLitCol.value.set(...L3(lit, [2.2, 2.3, 2.6])); TONE.uShadeCol.value.set(...L3(shade, [0.5, 0.55, 0.8])); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(...LOOK.golden.bounce); TONE.uSat.value = LOOK.golden.sat;
    CHAR.uCharTint.value.set(...L3(ct, [1.3, 1.35, 1.5])); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);
    const FOG: Record<string, [string, number, number]> = { beach: ["#efb489", 45, 420], heli: ["#f2c39b", 80, 700] };
    const [fc, fn, ff] = FOG[place];
    this.fog.color.set(fc); this.fog.near = fn; this.fog.far = ff;
    scene.fog = this.fog; scene.background = this.fog.color;
    // sky follows the camera; sun, glitter, clouds are camera-relative so they never parallax
    this.sky.position.copy(cam.position);
    const sp = cam.position.clone().addScaledVector(SUN_DIR, 420);
    for (const [m, sz] of [[this.sunCore, 70], [this.sunHalo, 330]] as const) { m.position.copy(sp); m.quaternion.copy(cam.quaternion); m.scale.set(sz, sz, 1); }
    this.glitter.visible = isBeach;
    if (isBeach) {
      const yaw = Math.atan2(-SUN_DIR.x, -SUN_DIR.z);
      this.glitter.position.set(cam.position.x + SUN_DIR.x * 230, -0.05, cam.position.z + SUN_DIR.z * 230); this.glitter.rotation.set(-Math.PI / 2, 0, yaw, "YXZ"); this.glitter.rotation.order = "YXZ"; this.glitter.rotation.y = yaw; this.glitter.rotation.x = -Math.PI / 2; this.glitter.rotation.z = 0;
      (this.glitter.material as THREE.MeshBasicMaterial).map!.offset.y = (t * 0.03) % 1;
    }
    this.clouds.forEach((m, i) => {
      const az = (-0.55 + 1.1 * hr(i, 4)) + 0.002 * t, el = 0.09 + 0.3 * hr(i, 5), d = 380;
      m.position.set(cam.position.x + Math.sin(az) * Math.cos(el) * d * 0.0 + (az * 380) * 0.9, cam.position.y + Math.tan(el) * d * 0.6 + 24, cam.position.z - d);
      m.quaternion.copy(cam.quaternion); const w = 150 + 120 * hr(i, 6); m.scale.set(w, w * 0.5, 1);
    });
    // ---- animated bits ----
    if (isBeach) {
      this.waves.forEach(({ m, k }) => { const p = (t * 0.06 + k / 6) % 1, z = lerp(-60, -11.4, p ** 1.2), h = 0.14 + 0.5 * smooth(p * 1.4) * (1 - smooth((p - 0.85) / 0.15)); m.position.set(0, -0.12 + h * 0.5, z); m.scale.set(1, h / 0.5, 1); m.visible = true; this.foam[k].position.set(0, -0.02 + h, z + 0.4); this.foam[k].scale.set(1, 0.6 + p, 1); (this.foam[k].material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.5 * smooth(p * 1.6); });
      const sh = [this.foam[6], this.foam[7]]; sh.forEach((m, i) => { const p = (t * 0.22 + i * 0.5) % 1, z = -10.2 + 2.0 * Math.sin(p * Math.PI) - 0.9 * i; m.position.set(0, 0.03 + 0.005 * i, z); m.scale.set(1, 0.7 + 0.4 * Math.sin(p * Math.PI), 1); (m.material as THREE.MeshBasicMaterial).opacity = 0.9 * Math.sin(p * Math.PI) ** 0.6; });
      this.shafts.children.forEach((m, i) => { (m as THREE.Mesh).material = (m as THREE.Mesh).material; m.position.x += 0; m.rotation.z = 0.55 + 0.03 * Math.sin(t * 0.4 + i); });
    } else {
      this.rotor.rotation.y = -t * 15.5; this.hSea.position.set(cam.position.x, -80, cam.position.z - 200); (this.hSea.material as THREE.MeshLambertMaterial).map!.offset.y = (t * 0.015) % 1;
      this.hCoast.position.set(HX0 - 0, -80, cam.position.z - 520); this.hClouds.position.set(HX0 + 8 * Math.sin(t * 0.1), 0, (t * 6) % 120);
      this.roomShafts.children.forEach((m, i) => { m.rotation.z = 0.12 * Math.sin(t * 0.7 + i); });
    }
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
    void ln; void BENCH; void clamp01; void this.pods;
    return focus;
  }
}
