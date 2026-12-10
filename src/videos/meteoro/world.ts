// "Meteoro" world: a prehistoric river plain (savanna ground with soil patches, a winding river, conifers, cycads, tree ferns, boulders,
// grass tufts, hills, mountains and a smoking volcano) under a big sky. Two-tone light rig from the skill template with real sun
// shadows, a sky that heats up (hot overlay sphere + glow), trees and rocks that the shock wave knocks over, cards for the cast
// (hero + dinosaurs + effects).
import * as THREE from "three";
import { Batch, boxGeo, V, lam, Kit, setSight } from "./build";
import { cloudHD, CLOUD_DAY } from "./paint";
import * as SC from "./scen";
import { LIGHTS, LOOK } from "./lights";
import { TONE, CHAR } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import { FPS, ALL, camAt, FLASHES, IM, HERO, T_IMPACT, inCorridor, inRun, shockR, heatAt, engulfAt, smooth, lerp, VOLC } from "./story";

export const loadKit = () => Promise.resolve({} as Kit);

const hr = (i: number, s = 0) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
const at = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) =>
  new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")), V(1, 1, 1));
const atS = (x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, rx = 0, rz = 0) =>
  new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")), V(sx, sy, sz));
const glowMat = (r: number, g: number, b: number, fog = true) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), fog });
const B = (b: Batch, m: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tile = 0) =>
  b.add(boxGeo(V(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), V(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)), tile, true), m);
const noink = (o: THREE.Object3D) => o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) m.layers.set(NOINK); });
const mixHex = (a: string, b: string, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t);

/** river centre line (z at x) */
export const riverZ = (x: number) => -58 + 14 * Math.sin(x * 0.018) + 6 * Math.sin(x * 0.05 + 1);
const riverW = (x: number) => 9 + 2.5 * Math.sin(x * 0.03 + 2);

type Anim = { g: THREE.Object3D; x: number; z: number; ux: number; uz: number; tHit: number; kind: "tree" | "rock"; s: number; spin: number; seed: number };
const tHitFor = (d: number) => { let a = T_IMPACT, b = T_IMPACT + 10; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (shockR(m) > d) b = m; else a = m; } return b; };

export class World {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight;
  private fog = new THREE.Fog("#cfe0f2", 90, 900);
  private sunCache = new Map<number, THREE.Vector3>();
  private skyMat = new THREE.MeshBasicMaterial({ map: SC.skyTex(LOOK.day.sky.c, LOOK.day.sky.e), side: THREE.BackSide, fog: false, depthWrite: false });
  private hotMat = new THREE.MeshBasicMaterial({ map: SC.skyTex(["#ffe0a8", "#ffbd78", "#f59a58", "#d8683e", "#9a4040"], LOOK.day.sky.e), side: THREE.BackSide, fog: false, depthWrite: false, transparent: true, opacity: 0 });
  private sky = new THREE.Mesh(new THREE.SphereGeometry(450, 32, 24), this.skyMat);
  private hot = new THREE.Mesh(new THREE.SphereGeometry(447, 32, 24), this.hotMat);
  private sunCore = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: SC.glowTex("glowCore3", "255,250,235"), color: new THREE.Color(3.2, 2.7, 1.8), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  private sunHalo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: SC.glowTex("glowHalo3", "255,226,170"), color: new THREE.Color(0.9, 0.8, 0.55), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  private clouds: THREE.Mesh[] = [];
  private land = new THREE.Group();
  private anims: Anim[] = [];
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();

  constructor(_kit: Kit) {
    const R = this.root;
    this.hemi = new THREE.HemisphereLight("#cfe6ff", "#8a7a5c", 1.1);
    this.sun = new THREE.DirectionalLight("#fff0d6", 2.6); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048);
    R.add(this.hemi, this.sun, this.sun.target);
    setSight([]);
    this.buildLand(); this.buildAnimated(); this.buildSky();
    R.add(this.land);
  }
  private finish(b: Batch, glow: Batch, G: THREE.Group, cast = true) {
    b.build(G, cast); glow.build(G, false);
    G.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.Material).type === "MeshBasicMaterial") m.layers.set(NOINK); });
  }

  // ---------------- sky, sun, clouds ----------------
  private buildSky() {
    const R = this.root;
    for (const s of [this.sky, this.hot]) { s.layers.set(NOINK); R.add(s); }
    this.sky.renderOrder = -10; this.hot.renderOrder = -9;
    for (const m of [this.sunCore, this.sunHalo]) { m.layers.set(NOINK); m.renderOrder = -5; R.add(m); }
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.5), new THREE.MeshBasicMaterial({ map: cloudHD(1 + (i % 4), CLOUD_DAY), transparent: true, depthWrite: false, fog: false }));
      m.layers.set(NOINK); m.renderOrder = -6; this.clouds.push(m); R.add(m);
    }
  }

  // ---------------- vegetation pieces ----------------
  private conifer(b: Batch, x: number, z: number, s: number, seed: number, trunk: THREE.Material, leaf: THREE.Material) {
    const h = (11 + 6 * hr(seed, 1)) * s;
    b.add(new THREE.CylinderGeometry(0.34 * s, 0.6 * s, h, 7), trunk, at(x, h / 2, z));
    for (let i = 0; i < 4; i++) { const k = i / 3, r = (4.2 - 2.6 * k) * s * (0.85 + 0.3 * hr(seed, i + 3)); b.add(new THREE.ConeGeometry(r, 4.6 * s, 8), leaf, atS(x, h * (0.46 + 0.17 * i) + 1.2 * s, z, 1, 1, 1, hr(seed, i) * 3)); }
  }
  private cycad(b: Batch, x: number, z: number, s: number, seed: number, trunk: THREE.Material, leaf: THREE.Material) {
    const h = (2.4 + 2 * hr(seed, 2)) * s;
    b.add(new THREE.CylinderGeometry(0.3 * s, 0.46 * s, h, 7), trunk, at(x, h / 2, z));
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + hr(seed, i), L = (3.0 + hr(seed, i + 4)) * s; const m = new THREE.Matrix4().compose(V(x + Math.cos(a) * L * 0.42, h + 0.55 * s, z + Math.sin(a) * L * 0.42), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a, -Math.PI / 2 + 0.55, "YXZ")), V(1, 1, 0.5)); b.add(new THREE.ConeGeometry(0.3 * s, L, 4), leaf, m); }
  }
  private fern(b: Batch, x: number, z: number, s: number, seed: number, leaf: THREE.Material) {
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2 + hr(seed, i), L = (1.5 + 0.8 * hr(seed, i + 2)) * s; const m = new THREE.Matrix4().compose(V(x + Math.cos(a) * L * 0.3, 0.55 * s, z + Math.sin(a) * L * 0.3), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a, -Math.PI / 2 + 0.95, "YXZ")), V(1, 1, 0.42)); b.add(new THREE.ConeGeometry(0.2 * s, L, 4), leaf, m); }
  }
  private boulder(b: Batch, x: number, z: number, s: number, seed: number, mat: THREE.Material) {
    const g = new THREE.IcosahedronGeometry(1, 1);
    b.add(g, mat, atS(x, 0.38 * s, z, s * (0.9 + 0.5 * hr(seed, 1)), s * (0.6 + 0.35 * hr(seed, 2)), s * (0.9 + 0.5 * hr(seed, 3)), hr(seed, 4) * 6, hr(seed, 5) * 0.3, hr(seed, 6) * 0.3));
  }

  // ---------------- the land (static) ----------------
  private buildLand() {
    const b = new Batch(), glow = new Batch(), deco = new Batch(), G = this.land;
    const ground = lam("ground5", () => ({ map: SC.groundTex() })), rock = lam("rock5", () => ({ map: SC.rockTex() })), rockD = lam("rockD5", () => ({ map: SC.rockTex("rockD", "#6e6258") })), mount = lam("mount5", () => ({ map: SC.mountTex() }));
    const bark = lam("bark5", () => ({ map: SC.barkTex() })), leafA = lam("leafA5", () => ({ map: SC.leafTex("leafA", "#4f9a3c", "#8cc455") })), leafB = lam("leafB5", () => ({ map: SC.leafTex("leafB", "#3f8a4e", "#79b868") })), leafC = lam("leafC5", () => ({ map: SC.leafTex("leafC", "#7aa83c", "#b8d060") }));
    const water = lam("water5", () => ({ map: SC.waterTex() }));
    // ---- ground
    B(b, ground, -900, -1.2, -1500, 900, 0, 120, 10);
    // ---- river ribbon
    {
      const pts: number[] = [], uv: number[] = [], idx: number[] = []; let n = 0;
      for (let x = -520; x <= 520; x += 8) { const z = riverZ(x), w = riverW(x); pts.push(x, 0.06, z - w, x, 0.06, z + w); uv.push(x / 14, 0, x / 14, 1); if (n) { const a = (n - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } n++; }
      const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
      for (let i = 0; i < geo.attributes.normal.count; i++) geo.attributes.normal.setXYZ(i, 0, 1, 0);
      // bank mud strips on both sides
      const mud = lam("mud5", () => ({ color: "#7a5a38" }));
      b.add(geo, water);
      for (let x = -520; x < 520; x += 8) for (const s of [-1, 1]) { const z = riverZ(x) + s * (riverW(x) + 0.5); B(b, mud, x, 0.0, z - 0.9, x + 8.4, 0.12, z + 0.9); }
    }
    // ---- far land: hills, mountains, volcano (hazy)
    const hillM = [lam("hillA5", () => ({ map: SC.groundTex("groundH") , color: "#c8d890" })), lam("hillB5", () => ({ map: SC.groundTex("groundH"), color: "#a8c47a" }))];
    for (let i = 0; i < 26; i++) {
      const side = i % 2 ? 1 : -1, x = side * (130 + 380 * hr(i, 1)) + (i % 5) * 18, z = -330 - 330 * hr(i, 2), r = 110 + 150 * hr(i, 3);
      b.add(new THREE.SphereGeometry(1, 14, 8), hillM[i % 2], atS(x, 0, z, r, 22 + 36 * hr(i, 4), r * 0.9, hr(i, 5) * 3));
    }
    for (let i = 0; i < 12; i++) {
      const x = -560 + i * 110 + 40 * hr(i, 6), z = -820 - 120 * hr(i + 3, 7), h = 120 + 130 * hr(i, 8), r = 140 + 90 * hr(i, 9);
      if (Math.abs(x - VOLC[0]) < 190) continue;
      b.add(new THREE.ConeGeometry(r, h, 7), mount, atS(x, h / 2 - 2, z, 1, 1, 1, hr(i, 10) * 6));
      b.add(new THREE.ConeGeometry(r * 0.22, h * 0.26, 7), lam("snow5", () => ({ color: "#f3efe9" })), atS(x, h * 0.88 - 2, z, 1, 1, 1, hr(i, 10) * 6));
    }
    // volcano with a crater and a lava glow
    b.add(new THREE.ConeGeometry(300, 280, 14, 1, true), mount, atS(VOLC[0], 138, VOLC[2], 1, 1, 1, 0.3));
    b.add(new THREE.CylinderGeometry(60, 78, 34, 14), rockD, at(VOLC[0], 275, VOLC[2]));
    glow.add(new THREE.CylinderGeometry(58, 58, 4, 14), glowMat(2.6, 1.1, 0.25, false), at(VOLC[0], 287, VOLC[2]));
    for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.4; glow.add(new THREE.BoxGeometry(5, 130, 3), glowMat(2.2, 0.7, 0.15, false), at(VOLC[0] + Math.cos(a) * 62, 215, VOLC[2] + Math.sin(a) * 62 + 40, a, 0.0, 0.5)); }
    // ---- trees (static), cycads, ferns, boulders, tufts, reeds
    for (let i = 0; i < 90; i++) {
      const x = -330 + 660 * hr(i, 11), z = -34 - 420 * hr(i, 12) ** 1.1;
      if (Math.abs(z - riverZ(x)) < 20 || (Math.abs(x - HERO[0]) < 10 && z > -10) || inCorridor(x, z)) continue;
      this.conifer(b, x, z, 0.8 + 0.7 * hr(i, 13), i, bark, i % 3 ? leafB : leafA);
    }
    for (let i = 0; i < 70; i++) {
      const x = -150 + 300 * hr(i, 14), z = 14 - 240 * hr(i, 15);
      if (Math.abs(z - riverZ(x)) < 12 || (Math.abs(x - HERO[0]) < 5 && Math.abs(z - HERO[2]) < 5) || inCorridor(x, z)) continue;
      if (i % 2) this.cycad(b, x, z, 1 + 0.7 * hr(i, 16), i, bark, i % 4 ? leafC : leafA); else this.fern(b, x, z, 1.1 + 0.8 * hr(i, 17), i, i % 3 ? leafA : leafB);
    }
    for (let i = 0; i < 38; i++) { const x = -90 + 180 * hr(i, 18), z = 12 - 50 * hr(i, 19); if (inCorridor(x, z)) continue; this.fern(b, x, z, 1.2 + hr(i, 20), 100 + i, leafB); }
    for (let i = 0; i < 160; i++) {
      const x = -260 + 520 * hr(i, 21), z = 20 - 380 * hr(i, 22) ** 1.2;
      if (Math.abs(z - riverZ(x)) < 11 || inCorridor(x, z, 3)) continue;
      this.boulder(b, x, z, 0.6 + 2.4 * hr(i, 23) ** 2, i, i % 3 ? rock : rockD);
    }
    // a rock outcrop beside the hero (a viewpoint)
    for (const [dx, dz, s, sd, m] of [[4.2, -1.6, 2.4, 901, rock], [6.2, -2.6, 1.7, 902, rockD], [-6.5, -3.4, 1.9, 903, rock]] as const) if (!inCorridor(HERO[0] + dx, HERO[2] + dz, 3)) this.boulder(b, HERO[0] + dx, HERO[2] + dz, s, sd, m);
    // grass tufts: near the action densely, thinning out
    const tuftM = [lam("tuftA", () => ({ color: "#7aa83c" })), lam("tuftB", () => ({ color: "#97b84a" })), lam("tuftC", () => ({ color: "#c2b060" }))];
    for (let i = 0; i < 1700; i++) {
      const x = -130 + 260 * hr(i, 24), z = 24 - 150 * hr(i, 25) ** 1.4, s = 0.7 + 0.9 * hr(i, 26), m = tuftM[i % 3];
      if (Math.abs(z - riverZ(x)) < 10 || inCorridor(x, z, 2.5)) continue;
      for (let k = 0; k < 4; k++) { const a = k * 1.7 + hr(i, k) * 2; b.add(new THREE.ConeGeometry(0.07 * s, 0.9 * s, 3), m, new THREE.Matrix4().compose(V(x + Math.cos(a) * 0.12, 0.38 * s, z + Math.sin(a) * 0.12), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25)), V(1, 1, 1))); }
    }
    // reeds on the river banks
    const reed = lam("reed5", () => ({ color: "#8aa84a" }));
    for (let i = 0; i < 220; i++) { const x = -160 + 320 * hr(i, 27), s = hr(i, 28) < 0.5 ? -1 : 1, z = riverZ(x) + s * (riverW(x) + 1.2 + 2 * hr(i, 29)); for (let k = 0; k < 3; k++) b.add(new THREE.CylinderGeometry(0.03, 0.05, 1.6 + hr(i, k), 4), reed, at(x + k * 0.1, 0.8, z + k * 0.08, 0, 0.08 * (k - 1), 0.1 * (k - 1))); }
    // river stones
    for (let i = 0; i < 60; i++) { const x = -120 + 240 * hr(i, 30), z = riverZ(x) + (hr(i, 31) - 0.5) * riverW(x) * 1.6; this.boulder(b, x, z, 0.4 + 0.6 * hr(i, 32), 300 + i, rock); }
    // the egg nest (signature prop): ring of twigs + big speckled eggs
    {
      const nx = HERO[0] + 3.6, nz = HERO[2] + 2.4, twig = lam("twig5", () => ({ color: "#6a4a2a" })), egg = lam("egg5", () => ({ map: SC.eggTex() }));
      for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2; b.add(new THREE.CylinderGeometry(0.05, 0.06, 1.3, 5), twig, at(nx + Math.cos(a) * 0.95, 0.18, nz + Math.sin(a) * 0.95, -a, 0, Math.PI / 2 - 0.15)); }
      b.add(new THREE.CylinderGeometry(0.85, 0.95, 0.22, 14), lam("nest5", () => ({ color: "#8a6a3a" })), at(nx, 0.12, nz));
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + 0.3, r = i ? 0.42 : 0; b.add(new THREE.SphereGeometry(1, 12, 10), egg, atS(nx + Math.cos(a) * r, 0.5, nz + Math.sin(a) * r, 0.3, 0.42, 0.3, a)); }
    }
    // giant footprints + scorch/cloud shadow decals
    const print = new THREE.MeshBasicMaterial({ map: SC.printTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const flat = -Math.PI / 2;
    for (let i = 0; i < 26; i++) { const x = -60 + 120 * hr(i, 40) + 30, z = 8 - 80 * hr(i, 41), s = 2.4 + 1.8 * hr(i, 42); if (Math.abs(z - riverZ(x)) < 12) continue; deco.add(new THREE.PlaneGeometry(s, s), print, atS(x, 0.025, z, 1, 1, 1, hr(i, 43) * 6.28, flat)); }
    const cs = new THREE.MeshBasicMaterial({ map: SC.cloudShadowTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, color: "#ffffff" });
    for (let i = 0; i < 9; i++) deco.add(new THREE.PlaneGeometry(90, 60), cs, atS(-120 + 40 * i, 0.03, 20 - 50 * (i % 4), 1, 1, 1, hr(i, 44) * 3, flat));
    this.finish(b, glow, G); deco.build(G, false); noink(G.children[G.children.length - 1]);
  }

  // ---------------- knock-down trees and rocks (individual meshes) ----------------
  private buildAnimated() {
    const bark = lam("bark5", () => ({ map: SC.barkTex() })), leafA = lam("leafA5", () => ({ map: SC.leafTex("leafA", "#4f9a3c", "#8cc455") })), leafB = lam("leafB5", () => ({ map: SC.leafTex("leafB", "#3f8a4e", "#79b868") }));
    const rock = lam("rock5", () => ({ map: SC.rockTex() })), rockD = lam("rockD5", () => ({ map: SC.rockTex("rockD", "#6e6258") }));
    const add = (g: THREE.Object3D, x: number, z: number, kind: "tree" | "rock", s: number, seed: number) => {
      const d = Math.hypot(x - IM[0], z - IM[2]) || 1;
      g.position.set(x, 0, z); g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      this.root.add(g);
      this.anims.push({ g, x, z, ux: (x - IM[0]) / d, uz: (z - IM[2]) / d, tHit: tHitFor(d), kind, s, spin: (hr(seed, 3) - 0.5) * 16, seed });
    };
    let n = 0;
    for (let i = 0; i < 70 && n < 44; i++) {
      const x = -120 + 240 * hr(i, 50) + 10, z = -205 + 215 * hr(i, 51);
      if (Math.abs(z - riverZ(x)) < 18 || (Math.abs(x - HERO[0]) < 12 && z > -14) || (Math.abs(x - 12) < 9 && Math.abs(z + 14) < 10) || inCorridor(x, z) || inRun(x, z)) continue;
      const s = 0.85 + 0.6 * hr(i, 52), h = (10 + 5 * hr(i, 53)) * s, g = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * s, 0.56 * s, h, 7), bark); trunk.position.y = h / 2; g.add(trunk);
      const crown = new THREE.Group();
      for (let k = 0; k < 4; k++) { const r = (3.9 - 2.4 * (k / 3)) * s, c = new THREE.Mesh(new THREE.ConeGeometry(r, 4.4 * s, 8), i % 3 ? leafB : leafA); c.position.y = h * (0.46 + 0.17 * k) + 1.1 * s; crown.add(c); }
      g.add(crown); add(g, x, z, "tree", s, i); n++;
    }
    for (let i = 0; i < 26; i++) {
      const x = -140 + 280 * hr(i + 90, 54), z = -215 + 225 * hr(i + 90, 55);
      if (Math.abs(z - riverZ(x)) < 14 || (Math.abs(x - HERO[0]) < 12 && z > -14) || inCorridor(x, z) || inRun(x, z)) continue;
      const s = 0.9 + 1.5 * hr(i, 56), m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), i % 2 ? rock : rockD);
      m.scale.set(s * 1.1, s * 0.8, s); m.position.y = 0.4 * s; const g = new THREE.Group(); g.add(m); add(g, x, z, "rock", s, i + 90);
    }
  }
  private poseAnims(t: number) {
    for (const a of this.anims) {
      const u = (t - a.tHit) / 0.8;
      if (a.kind === "tree") {
        if (u <= 0) { a.g.quaternion.identity(); a.g.position.set(a.x, 0, a.z); continue; }
        const th = 1.5 * (1 - Math.exp(-3.2 * u)) + 0.08 * Math.sin(u * 7) * Math.exp(-2 * u), k = Math.min(1, u);
        const v = new THREE.Vector3(a.ux * Math.sin(th), Math.cos(th), a.uz * Math.sin(th)).normalize();
        a.g.quaternion.setFromUnitVectors(V(0, 1, 0), v);
        const slide = 7 * (1 - Math.exp(-2.4 * u)) + 0.4 * Math.max(0, u - 1);
        a.g.position.set(a.x + a.ux * slide, 0.25 * Math.sin(Math.PI * Math.min(1, k)) * a.s, a.z + a.uz * slide);
      } else {
        const tau = (t - a.tHit) / 1.0;
        if (tau <= 0) { a.g.position.set(a.x, 0, a.z); a.g.rotation.set(0, 0, 0); continue; }
        const T = Math.min(tau, 3.2), up = 15 + 6 * hr(a.seed, 7), vx = 21 + 8 * hr(a.seed, 8), y = Math.max(0, up * Math.min(T, 2.2) - 9.8 * 0.5 * Math.min(T, 2.2) ** 2 * (up / 12));
        const slide = vx * (1 - Math.exp(-0.9 * T)) * 1.4;
        a.g.position.set(a.x + a.ux * slide, y, a.z + a.uz * slide);
        a.g.rotation.set(a.spin * 0.09 * Math.min(T, 2.2), a.spin * 0.05 * Math.min(T, 2.2), 0);
      }
    }
  }

  private shotSun(id: number, s: (typeof ALL)[number], L: (typeof LIGHTS)["day"]) {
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
    const t = f / FPS, s = ALL[id - 1], L = LIGHTS.day;
    const c = camAt(id, f);
    cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll);
    cam.fov = c.fov; cam.near = 0.05; cam.far = 1500; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look);
    cam.layers.enable(NOINK);
    const sunDir = this.shotSun(id, s, L), heat = heatAt(t), eng = engulfAt(t);
    this.hemi.color.set(mixHex(L.sky, "#ffd6a0", heat * 0.7)); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI;
    this.sun.color.set(mixHex(L.sunCol, "#ffb878", heat * 0.8)); this.sun.intensity = L.sunI;
    this.sun.castShadow = true;
    const dist = cam.position.distanceTo(focus), Rr = THREE.MathUtils.clamp(dist * 1.15 + 7, 14, 70);
    this.sun.position.copy(focus).addScaledVector(sunDir, 300); this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera; sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 10; sc.far = 700; sc.updateProjectionMatrix();
    this.sun.shadow.bias = L.bias; this.sun.shadow.normalBias = L.normalBias * (Rr / 12);
    const fl = Math.max(0, ...FLASHES.map((a) => (f >= a && f < a + 4 ? [0.8, 0.5, 0.25, 0.1][Math.floor(f - a)] : 0)));
    const L3 = (a: number[], b: number[]) => a.map((v, i) => v + (b[i] - v) * fl) as [number, number, number];
    const mix3 = (a: number[], b: number[], k: number) => a.map((v, i) => v + (b[i] - v) * k);
    const lit = mix3(mix3([1.58, 1.5, 1.33], [1.85, 1.3, 0.78], heat), [2.0, 1.55, 0.95], eng), shade = mix3([0.3, 0.29, 0.36], [0.46, 0.3, 0.3], heat), ct = mix3([1.0, 0.95, 0.92], [1.0, 0.82, 0.62], heat * 0.9);
    TONE.uLitCol.value.set(...L3(lit, [2.2, 2.3, 2.6])); TONE.uShadeCol.value.set(...L3(shade, [0.5, 0.55, 0.8])); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(0, 0, 0); TONE.uSat.value = LOOK.day.sat;
    CHAR.uCharTint.value.set(...L3(ct, [1.3, 1.35, 1.5])); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);
    const fogC = mixHex("#cfe0f2", "#f2b57e", Math.min(1, heat * 1.15)).lerp(new THREE.Color("#ffd9a0"), eng * 0.6);
    this.fog.color.copy(fogC); this.fog.near = lerp(100, 60, heat); this.fog.far = lerp(950, 650, heat);
    scene.fog = this.fog; scene.background = this.fog.color;
    this.sky.position.copy(cam.position); this.hot.position.copy(cam.position);
    this.hotMat.opacity = Math.min(1, smooth((t - 9.9) / 6) * 0.55 + smooth((t - 15) / 7.5) * 0.25 + smooth((t - T_IMPACT) / 1.5) * 0.3 + eng * 0.4);
    const sp = cam.position.clone().addScaledVector(sunDir, 420), showSun = sunDir.dot(new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 2).negate()) > 0.2;
    for (const [m, sz] of [[this.sunCore, 70], [this.sunHalo, 330]] as const) { m.visible = showSun && heat < 0.9; m.position.copy(sp); m.quaternion.copy(cam.quaternion); m.scale.set(sz, sz, 1); }
    this.clouds.forEach((m, i) => {
      const az = (-0.55 + 1.1 * hr(i, 4)) + 0.002 * t, el = 0.09 + 0.3 * hr(i, 5), d = 380;
      m.position.set(cam.position.x + (az * 380) * 0.9, cam.position.y + Math.tan(el) * d * 0.6 + 24, cam.position.z - d);
      m.quaternion.copy(cam.quaternion); const w = 150 + 120 * hr(i, 6); m.scale.set(w, w * 0.5, 1);
      (m.material as THREE.MeshBasicMaterial).color.copy(mixHex("#ffffff", "#ffb27a", Math.min(1, heat * 1.1 + eng * 0.2)));
    });
    this.poseAnims(t);
    // ---- cast + effects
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
      a.mesh.castShadow = L.actorShadow;
      used.push(a);
    }
    for (let i = ai; i < this.actors.length; i++) this.actors[i].mesh.visible = false;
    let fi = 0;
    const fused: Fx[] = [];
    for (const q of st.fx) {
      if (!this.frustum.intersectsSphere(this.sph.set(this.v.set(q.x, q.y, q.z), Math.max(Math.abs(q.w), Math.abs(q.h))))) continue;
      const e2 = this.fx(fi++);
      e2.r = this.pool.req(q.key, q.cw, q.ch, 1, q.draw);
      e2.use(!!q.soft);
      const hd = q.hdr ?? 1, tn = q.tint ?? [1, 1, 1];
      e2.mat.color.setRGB(hd * tn[0], hd * tn[1], hd * tn[2]); e2.soft.color.setRGB(hd * tn[0], hd * tn[1], hd * tn[2]);
      e2.soft.blending = q.add ? THREE.AdditiveBlending : THREE.NormalBlending;
      e2.soft.opacity = q.alpha ?? 1;
      e2.mesh.visible = true;
      e2.mesh.position.set(q.x, q.y, q.z);
      if (q.flat) e2.mesh.rotation.set(-Math.PI / 2, 0, q.rot ?? 0);
      else if (q.wallYaw !== undefined) e2.mesh.rotation.set(0, q.wallYaw, q.rot ?? 0);
      else if (q.yaw) { e2.mesh.rotation.set(0, Math.atan2(cam.position.x - q.x, cam.position.z - q.z), q.rot ?? 0); }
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
