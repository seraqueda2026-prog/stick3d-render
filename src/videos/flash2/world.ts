// "Flash" world: an evening avenue (x axis: asphalt, parking lanes, sidewalks with shops, 4-12 storey facades, rooftops, cross street at
// x = 83, cars, lamps, trees, signs, a glass lab building at x = -45) and the lab interior (x = LX). Two-tone light rig from the skill
// template with real sun shadows by day, cards for the cast, ribbon trails (golden / yellow) laid on the asphalt.
import * as THREE from "three";
import { Batch, boxGeo, V, lam, Kit, setSight } from "./build";
import { rep } from "./paint";
import { metalPanel, glassTex, aoStrip, screenTex, wood, poolTile } from "./tex";
import { cloudHD, CLOUD_DAY } from "./paint";
import * as SC from "./scen";
import { LIGHTS, LOOK, LightPreset, LName } from "./lights";
import { TONE, CHAR, WARM, twoTone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import { FPS, ALL, camAt, ShotDef, strikeAt, LX, LABX, RW, SW, CLK, CRX, TRAILS_DEF, smooth, lerp, V3, rwAt, blurAt, FINISH_X } from "./story";

type C3 = [number, number, number];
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
const noink = (o: THREE.Object3D) => o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) m.layers.set(NOINK); });

// ---------------- ribbon trails (golden / yellow) laid on the asphalt ----------------
class Trail {
  mesh: THREE.Mesh; private pos: Float32Array; private col: Float32Array; private geo = new THREE.BufferGeometry(); private N = 150;
  constructor(parent: THREE.Object3D, private rgb: [number, number, number], private width: number, private y: number) {
    const N = this.N; this.pos = new Float32Array(N * 2 * 3); this.col = new Float32Array(N * 2 * 3);
    const idx: number[] = []; for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    this.geo.setIndex(idx); this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3)); this.geo.setAttribute("color", new THREE.BufferAttribute(this.col, 3));
    this.mesh = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false; this.mesh.layers.set(NOINK); this.mesh.renderOrder = 0.35; this.mesh.visible = false; parent.add(this.mesh);
  }
  update(fn: (t: number) => V3, t0: number, t1: number, t: number, life: number) {
    const tb = Math.min(t, t1), ta = Math.max(t0, t - life);
    if (t < t0 || tb <= ta || t > t1 + life) { this.mesh.visible = false; return; }
    this.mesh.visible = true; const N = this.N;
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1), ti = lerp(ta, tb, u), p = fn(ti), q = fn(ti + 0.012), o = fn(ti - 0.012);
      let dx = q[0] - o[0], dz = q[2] - o[2]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      const age = (t - ti) / life, a = (1 - Math.min(1, age)) ** 1.3 * smooth(u * 14 + 0.12) * (ti < t1 ? 1 : 1 - smooth((ti - t1) / 0.1)), w = this.width * (0.35 + 0.65 * (1 - Math.min(1, age)) ** 0.6) * 0.5;
      const k = i * 6;
      this.pos[k] = p[0] - dz * w; this.pos[k + 1] = this.y; this.pos[k + 2] = p[2] + dx * w; this.pos[k + 3] = p[0] + dz * w; this.pos[k + 4] = this.y; this.pos[k + 5] = p[2] - dx * w;
      for (let s = 0; s < 2; s++) for (let c = 0; c < 3; c++) this.col[k + s * 3 + c] = this.rgb[c] * a;
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true; (this.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }
}

export class World {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight;
  private fog = new THREE.Fog("#efb489", 40, 400);
  private sunCache = new Map<number, THREE.Vector3>();
  private skyGold = SC.skyTex(["#f4a86c", "#d98a6e", "#9a6478", "#5a4670", "#2e2a4c"], [0, 4, 10, 20, 40]); private skyDay = SC.skyTex(LOOK.day.sky.c, LOOK.day.sky.e);
  private skyDayMat = new THREE.MeshBasicMaterial({ map: SC.skyTex(LOOK.day.sky.c, LOOK.day.sky.e), side: THREE.BackSide, fog: false, depthWrite: false, transparent: true, opacity: 0 });
  private skyDaySph = new THREE.Mesh(new THREE.SphereGeometry(440, 32, 24), this.skyDayMat);
  private dayClouds: THREE.Mesh[] = []; private asphMat!: THREE.MeshLambertMaterial;
  private skyNight = SC.skyTex(["#3a3f78", "#2a2f66", "#1c2250", "#121740", "#0a0e2c"], LOOK.night.sky.e);
  private skyMat = new THREE.MeshBasicMaterial({ map: SC.skyTex(LOOK.golden.sky.c, LOOK.golden.sky.e), side: THREE.BackSide, fog: false, depthWrite: false });
  private sky = new THREE.Mesh(new THREE.SphereGeometry(450, 32, 24), this.skyMat);
  private sunCore = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: SC.glowTex("glowCore3", "255,250,235"), color: new THREE.Color(1.7, 1.15, 0.6), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  private sunHalo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: SC.glowTex("glowHalo3", "255,196,128"), color: new THREE.Color(0.7, 0.5, 0.28), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  private clouds: THREE.Mesh[] = [];
  private city = new THREE.Group(); private lab = new THREE.Group(); private trailG = new THREE.Group();
  private trails: { tr: Trail; core: Trail; d: (typeof TRAILS_DEF)[number] }[] = [];
  private labLamps: THREE.Mesh[] = [];
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();

  constructor(_kit: Kit) {
    const R = this.root;
    this.hemi = new THREE.HemisphereLight("#cfe6ff", "#6c5c8c", 1.1);
    this.sun = new THREE.DirectionalLight("#fff0d6", 2.6); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048);
    R.add(this.hemi, this.sun, this.sun.target);
    setSight([]);
    this.buildCity(); this.buildLab(); this.buildSky();
    R.add(this.city, this.lab, this.trailG);
    for (const d of TRAILS_DEF) this.trails.push({ tr: new Trail(this.trailG, d.rgb, d.w, 0.045), core: new Trail(this.trailG, [d.rgb[0] * 1.2 + 0.08, d.rgb[1] * 1.3 + 0.12, d.rgb[2] * 0.9 + 0.2], d.w * 0.3, 0.05), d });
  }
  private finish(b: Batch, glow: Batch, G: THREE.Group, cast = true) {
    b.build(G, cast); glow.build(G, false);
    G.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.Material).type === "MeshBasicMaterial") m.layers.set(NOINK); });
  }

  // ---------------- sky, sun, clouds ----------------
  private buildSky() {
    const R = this.root;
    this.sky.layers.set(NOINK); this.sky.renderOrder = -10; R.add(this.sky);
    this.skyDaySph.layers.set(NOINK); this.skyDaySph.renderOrder = -9; R.add(this.skyDaySph);
    const STORM = { lit: "#f0b08c", mid: "#8a6c8c", shade: "#43395e" };
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.5), new THREE.MeshBasicMaterial({ map: cloudHD(1 + (i % 4), CLOUD_DAY), transparent: true, depthWrite: false, fog: false, opacity: 0 }));
      m.layers.set(NOINK); m.renderOrder = -6; this.dayClouds.push(m); R.add(m);
    }
    void STORM;
    for (const m of [this.sunCore, this.sunHalo]) { m.layers.set(NOINK); m.renderOrder = -5; R.add(m); }
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.5), new THREE.MeshBasicMaterial({ map: cloudHD(1 + (i % 4), { lit: "#f0b08c", mid: "#8a6c8c", shade: "#43395e" }), transparent: true, depthWrite: false, fog: false }));
      m.layers.set(NOINK); m.renderOrder = -6; this.clouds.push(m); R.add(m);
    }
  }

  // ---------------- the city ----------------
  private car(b: Batch, glow: Batch, x: number, z: number, yaw: number, col: string, kind: "sedan" | "taxi" | "van" | "hatch" = "sedan", key = "") {
    const body = lam("cb" + col + key, () => ({ map: SC.carBodyTex(), color: col })), glass = lam("cglass", () => ({ map: SC.carGlassTex() })), tyre = lam("cwheel", () => ({ map: SC.wheelTex(), side: THREE.DoubleSide }));
    const dark = lam("cdark", () => ({ color: "#1a1820" })), chrome = lam("cchrome", () => ({ color: "#aab0bc" }));
    const L = kind === "van" ? 5.2 : kind === "hatch" ? 3.9 : 4.6, Wd = kind === "van" ? 2.0 : 1.85, H = kind === "van" ? 2.2 : 1.45, cabH = kind === "van" ? 0 : 0.62;
    const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
    const A = (g: THREE.BufferGeometry, mat: THREE.Material, lx: number, ly: number, lz: number) => b.add(g, mat, new THREE.Matrix4().multiplyMatrices(m, new THREE.Matrix4().makeTranslation(lx, ly, lz)));
    if (kind === "van") {
      A(new THREE.BoxGeometry(L, 1.45, Wd), body, 0, 0.5 + 0.72, 0); A(new THREE.BoxGeometry(L * 0.55, 0.78, Wd * 0.98), body, -L * 0.2, 0.5 + 1.45 + 0.39 - 0.0, 0);
      A(new THREE.BoxGeometry(L * 0.28, 0.7, Wd * 1.0), glass, L * 0.2, 0.5 + 1.45 + 0.1 - 0.35 + 0.35, 0);
    } else {
      A(new THREE.BoxGeometry(L, 0.74, Wd), body, 0, 0.42 + 0.37, 0);
      A(new THREE.BoxGeometry(L * 0.52, cabH, Wd * 0.88), glass, -L * 0.04, 0.42 + 0.74 + cabH / 2, 0);
      A(new THREE.BoxGeometry(L * 0.5, 0.06, Wd * 0.84), body, -L * 0.04, 0.42 + 0.74 + cabH + 0.03, 0);
      A(new THREE.BoxGeometry(L * 1.0, 0.1, Wd * 1.02), dark, 0, 0.45, 0);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) A(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 14).rotateX(Math.PI / 2), tyre, sx * L * 0.33, 0.36, sz * (Wd / 2 - 0.05));
    glow.add(new THREE.BoxGeometry(0.06, 0.2, 0.34), glowMat(2.6, 2.4, 1.8), new THREE.Matrix4().multiplyMatrices(m, new THREE.Matrix4().makeTranslation(L / 2 + 0.01, 0.78, Wd / 2 - 0.3)));
    glow.add(new THREE.BoxGeometry(0.06, 0.2, 0.34), glowMat(2.6, 2.4, 1.8), new THREE.Matrix4().multiplyMatrices(m, new THREE.Matrix4().makeTranslation(L / 2 + 0.01, 0.78, -Wd / 2 + 0.3)));
    glow.add(new THREE.BoxGeometry(0.06, 0.18, 0.4), glowMat(2.2, 0.2, 0.15), new THREE.Matrix4().multiplyMatrices(m, new THREE.Matrix4().makeTranslation(-L / 2 - 0.01, 0.8, Wd / 2 - 0.3)));
    glow.add(new THREE.BoxGeometry(0.06, 0.18, 0.4), glowMat(2.2, 0.2, 0.15), new THREE.Matrix4().multiplyMatrices(m, new THREE.Matrix4().makeTranslation(-L / 2 - 0.01, 0.8, -Wd / 2 + 0.3)));
    A(new THREE.BoxGeometry(0.08, 0.1, Wd * 0.8), chrome, L / 2 + 0.03, 0.55, 0); A(new THREE.BoxGeometry(0.08, 0.1, Wd * 0.8), chrome, -L / 2 - 0.03, 0.55, 0);
    if (kind === "taxi") { A(new THREE.BoxGeometry(0.5, 0.2, 0.22), lam("taxisign", () => ({ color: "#fff2a8" })), -L * 0.04, 0.42 + 0.74 + cabH + 0.16, 0); A(new THREE.BoxGeometry(L * 0.98, 0.16, Wd * 1.005), lam("taxistripe", () => ({ color: "#1a1820" })), 0, 0.64, 0); }
  }
  private lamp(b: Batch, glow: Batch, x: number, z: number, side: number) {
    const pole = lam("lampP", () => ({ map: metalPanel("lamppole", { base: "#3b4150", nx: 1, ny: 4, size: 128, rivets: false }) }));
    cyl(b, pole, x, 3.6, z, 0.09, 7.2, 0, 0, 8, 0.12); B(b, pole, x - 0.12, 0, z - 0.12, x + 0.12, 0.35, z + 0.12);
    b.add(new THREE.BoxGeometry(0.08, 0.08, 2.0), pole, at(x, 7.1, z - side * 1.0)); B(b, lam("lampH", () => ({ color: "#2a2e3a" })), x - 0.2, 6.95, z - side * 2.1, x + 0.2, 7.15, z - side * 1.7);
    B(glow, glowMat(3.2, 2.6, 1.6), x - 0.17, 6.9, z - side * 2.05, x + 0.17, 6.95, z - side * 1.75);
  }
  private tree(b: Batch, x: number, z: number, s = 1, seed = 0) {
    const trunk = lam("trunk4", () => ({ color: "#5a4030" })), leaf = lam("leaf4", () => ({ map: SC.leafTex() })), planter = lam("planter4", () => ({ color: "#6a5a54" }));
    B(b, planter, x - 0.7, 0.15, z - 0.7, x + 0.7, 0.55, z + 0.7); cyl(b, trunk, x, 1.7 * s + 0.4, z, 0.14 * s, 3.0 * s, 0, 0, 8, 0.2 * s);
    for (let i = 0; i < 4; i++) { const a = i * 1.7 + seed, r = 0.9 * s; b.add(new THREE.IcosahedronGeometry((1.3 + 0.4 * hr(seed, i)) * s, 1), leaf, atS(x + Math.cos(a) * r * (i ? 1 : 0), 3.6 * s + (i ? 0.2 : 0.9) * s + hr(seed, i + 5) * 0.4, z + Math.sin(a) * r * (i ? 1 : 0), 1, 0.85, 1, a)); }
  }
  private building(b: Batch, glow: Batch, x0: number, x1: number, zf: number, depth: number, n: number, side: number, k: number, shop = true) {
    // side = +1 (south, front faces -z) / -1 (north, front faces +z)
    const FACS = this.facades, fm = FACS[k % FACS.length], shopM = this.shops[(k * 3 + 1) % this.shops.length];
    const h0 = shop ? 4.5 : 0, H = h0 + 3 * n, za = side > 0 ? zf : zf - depth, zb = side > 0 ? zf + depth : zf;
    B(b, fm.mat, x0, h0, za, x1, H, zb, 12);
    if (shop) { B(b, shopM, x0, 0, side > 0 ? zf - 0.12 : zb - 0.0, x1, h0, side > 0 ? zf + 0.0 + depth : zf + 0.12 + 0.0, 0); }
    // plinth + cornice + parapet + roof
    const trim = lam("trim" + fm.trim, () => ({ color: fm.trim })), roofM = lam("roof4", () => ({ map: SC.roofTex() }));
    B(b, trim, x0 - 0.15, H - 0.5, za - (side < 0 ? 0 : 0) - 0.0 + (side > 0 ? -0.35 : 0), x1 + 0.15, H + 0.05, zb + (side < 0 ? 0.35 : 0));
    B(b, trim, x0 - 0.05, H + 0.05, za, x1 + 0.05, H + 0.85, zb);
    B(b, roofM, x0 + 0.3, H + 0.1, za + 0.3, x1 - 0.3, H + 0.86, zb - 0.3, 6);
    if (shop) B(b, lam("plinth", () => ({ color: "#3a3640" })), x0 - 0.05, 0, side > 0 ? zf - 0.2 : zb - 0.0, x1 + 0.05, 0.5, side > 0 ? zf + depth : zf + 0.2);
    return { H, za, zb };
  }
  /** the finish line: two striped pillars, a banner "CHEGADA", bulbs, pennants and a checkered strip across the road */
  private finishArch(b: Batch, glow: Batch, deco: Batch) {
    const x = FINISH_X, pil = lam("archP", () => ({ map: SC.pillarTex() })), dark = lam("archD", () => ({ color: "#2a2430" }));
    for (const z of [-8.7, 8.7]) { B(b, pil, x - 0.35, 0, z - 0.35, x + 0.35, 6.9, z + 0.35, 1); B(b, dark, x - 0.5, 0, z - 0.5, x + 0.5, 0.4, z + 0.5); B(b, dark, x - 0.45, 6.9, z - 0.45, x + 0.45, 7.15, z + 0.45); }
    const ban = lam("archB", () => ({ map: SC.bannerTex() }));
    for (const s of [-1, 1]) b.add(new THREE.PlaneGeometry(17.4, 1.6), ban, at(x + s * 0.23, 6.05, 0, s > 0 ? Math.PI / 2 : -Math.PI / 2));
    B(b, dark, x - 0.22, 5.2, -8.7, x + 0.22, 5.25, 8.7); B(b, dark, x - 0.22, 6.85, -8.7, x + 0.22, 6.9, 8.7);
    for (let i = 0; i < 12; i++) { const z = -8 + (16 * i) / 11; for (const s of [-1, 1]) cyl(glow, (i % 2 ? glowMat(0.6, 1.6, 2.6) : glowMat(2.4, 1.9, 0.9)), x + s * 0.26, 7.02, z, 0.09, 0.12, 0, 0, 8); }
    const pen = ["#e2453c", "#ffd23a", "#2f8ad0", "#3fb36a"];
    for (let i = 0; i < 24; i++) { const z = -8.4 + (16.8 * i) / 23, sag = 0.5 * Math.sin((Math.PI * i) / 23); b.add(new THREE.ConeGeometry(0.17, 0.42, 3).rotateX(Math.PI), lam("pen" + (i % 4), () => ({ color: pen[i % 4] })), at(x + 0.9, 7.2 - sag, z)); }
    const chk = new THREE.MeshBasicMaterial({ map: SC.checkerTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    deco.add(new THREE.PlaneGeometry(1.3, 2 * RW), chk, at(x, 0.015, 0, 0, -Math.PI / 2));
  }
  private facades!: { mat: THREE.Material; trim: string }[]; private shops!: THREE.Material[];
  private buildCity() {
    const b = new Batch(), glow = new Batch(), deco = new Batch(), G = this.city;
    const asph = twoTone(new THREE.MeshLambertMaterial({ map: SC.asphaltTex() }), 1, WARM); this.asphMat = asph; const walk = lam("walk4", () => ({ map: SC.walkTex() })), curb = lam("curb4", () => ({ color: "#8d8790" }));
    const X0 = -140, X1 = 340, XL = 71.5, XR = 94.5;
    // ---- ground: avenue, cross street, sidewalks, curbs
    B(b, asph, X0, -0.4, -RW, X1, 0, RW, 8); B(b, asph, 76, -0.4, -90, 90, 0.001, 90, 8);
    for (const s of [-1, 1]) {
      const za = s > 0 ? RW : -SW, zb = s > 0 ? SW : -RW;
      B(b, walk, X0, -0.4, za, XL, 0.16, zb, 4); B(b, walk, XR, -0.4, za, X1, 0.16, zb, 4);
      B(b, curb, X0, 0, s > 0 ? RW - 0.02 : -RW - 0.2, XL, 0.16, s > 0 ? RW + 0.2 : -RW + 0.02); B(b, curb, XR, 0, s > 0 ? RW - 0.02 : -RW - 0.2, X1, 0.16, s > 0 ? RW + 0.2 : -RW + 0.02);
    }
    for (const s of [-1, 1]) for (const [za, zb] of [[SW, 90], [-90, -SW]]) { B(b, walk, s > 0 ? 90 : 71.5, -0.4, za, s > 0 ? 94.5 : 76, 0.16, zb, 4); }
    B(b, lam("fill4", () => ({ color: "#5a5660" })), X0, -0.8, -300, X1, -0.41, 300); // ground under everything
    // ---- facade materials
    const F = (key: string, o: SC.FacadeOpts) => ({ mat: lam(key, () => ({ map: SC.facadeTex(key, o) })), trim: o.trim });
    this.facades = [
      F("fBrickR", { wall: "#9a4f3c", trim: "#e8dcc4", glass: "#3a4a6a", cols: 4, rows: 4, style: "brick", lit: 0.3 }),
      F("fStuccoC", { wall: "#d6c3a0", trim: "#f4ead4", glass: "#3c5878", cols: 4, rows: 4, style: "stucco", lit: 0.25 }),
      F("fGlassB", { wall: "#35597f", trim: "#2a3446", glass: "#4f86b8", cols: 4, rows: 4, style: "glass", lit: 0.22 }),
      F("fRibbon", { wall: "#b4aea6", trim: "#6e6a70", glass: "#46648a", cols: 4, rows: 4, style: "ribbon", lit: 0.3 }),
      F("fBrickB", { wall: "#6e5a58", trim: "#d8cdb8", glass: "#34425e", cols: 4, rows: 4, style: "brick", lit: 0.34 }),
      F("fFinsS", { wall: "#cfa97c", trim: "#efe0c0", glass: "#2e4666", cols: 4, rows: 4, style: "fins", lit: 0.28 }),
      F("fStuccoR", { wall: "#c98a7a", trim: "#f2e4d4", glass: "#3a4f72", cols: 4, rows: 4, style: "stucco", lit: 0.3 }),
      F("fGlassT", { wall: "#2f5f66", trim: "#243a40", glass: "#4f9aa0", cols: 4, rows: 4, style: "glass", lit: 0.2 }),
    ];
    this.shops = [
      lam("shopA", () => ({ map: SC.shopTex("shopA", "CAFÉ CENTRAL", "#c8473a", ["#f4efe0", "#c8473a"]) })), lam("shopB", () => ({ map: SC.shopTex("shopB", "PIZZARIA", "#2f7a4a", ["#f4efe0", "#2f7a4a"], "#5a4a54") })),
      lam("shopC", () => ({ map: SC.shopTex("shopC", "FARMÁCIA", "#2a8aa8", ["#f4efe0", "#2a8aa8"], "#54505a") })), lam("shopD", () => ({ map: SC.shopTex("shopD", "BANCO CIDADE", "#2a3a6a", ["#d8c068", "#2a3a6a"], "#4a4650") })),
      lam("shopE", () => ({ map: SC.shopTex("shopE", "LIVRARIA", "#8a4a2a", ["#e8d8a8", "#8a4a2a"], "#5c4a44") })), lam("shopF", () => ({ map: SC.shopTex("shopF", "PADARIA", "#d89a2a", ["#fff2d8", "#d89a2a"], "#5a4a48") })),
    ];
    const dark = lam("rdark", () => ({ color: "#3a3c48" })), metal = lam("rmetal", () => ({ map: metalPanel("roofmetal", { base: "#8a92a2", nx: 1, ny: 2, size: 256 }) })), tank = lam("rtank", () => ({ map: wood("wtank", { light: "#9a6a44", dark: "#5a3a26", planks: 8 }) }));
    const redGlow = glowMat(2.6, 0.25, 0.2), neon: [number, number, number][] = [[0.4, 2.4, 2.6], [2.6, 0.4, 1.6], [2.6, 1.6, 0.3], [0.5, 2.4, 0.8]];
    // ---- rows of buildings: north (side -1, fronts at z = -SW) and south (side +1, fronts at z = SW)
    let bi = 0;
    for (const side of [-1, 1]) {
      let x = X0 + (side > 0 ? 0 : 7);
      while (x < X1) {
        if (x + 14 > XL && x < XR) { x = XR + 1; continue; }
        const w = 3 * (5 + Math.floor(hr(bi, side + 3) * 4)), n = 3 + Math.floor(hr(bi, 7 + side) * 7) + (hr(bi, 4) < 0.18 ? 6 : 0);
        const depth = 14 + 3 * Math.floor(hr(bi, 5) * 3), x1 = Math.min(x + w, x + 30);
        const lab = side < 0 && x + w > LABX - 12 && x < LABX + 14;
        if (!lab) {
          const { H, za, zb } = this.building(b, glow, x, x1, side * SW, depth, n, side, bi + (side > 0 ? 3 : 0));
          const zr = side > 0 ? za : zb, zfar = side > 0 ? zb : za;
          // rooftop clutter
          const r0 = hr(bi, 11);
          for (let k = 0; k < 2 + Math.floor(r0 * 3); k++) { const ax = x + 2 + hr(bi, 20 + k) * (x1 - x - 4), az = lerp(za + 2, zb - 2, hr(bi, 30 + k)); B(b, metal, ax - 0.9, H + 0.86, az - 0.7, ax + 0.9, H + 1.9, az + 0.7, 1.5); B(b, dark, ax - 0.9, H + 1.9, az - 0.7, ax + 0.9, H + 2.0, az + 0.7); }
          if (hr(bi, 12) < 0.45) { const tx = x + (x1 - x) * 0.5, tz = (za + zb) / 2; for (const dx of [-1.1, 1.1]) for (const dz of [-1.1, 1.1]) B(b, dark, tx + dx - 0.08, H + 0.86, tz + dz - 0.08, tx + dx + 0.08, H + 3.2, tz + dz + 0.08); cyl(b, tank, tx, H + 4.6, tz, 1.6, 2.6, 0, 0, 14); b.add(new THREE.ConeGeometry(1.8, 1.0, 14), dark, at(tx, H + 6.4, tz)); }
          if (hr(bi, 13) < 0.5) { const ax = x + (x1 - x) * 0.3, az = (za + zb) / 2; cyl(b, dark, ax, H + 4, az, 0.05, 6, 0, 0, 6); B(glow, redGlow, ax - 0.12, H + 7.0, az - 0.12, ax + 0.12, H + 7.24, az + 0.12); }
          if (hr(bi, 14) < 0.3) { const ax = x + 1.5, az = zr + side * -0.0; B(b, dark, ax, H + 0.86, az + (side > 0 ? 1.0 : -1.0) - 0.1, x1 - 1.5, H + 2.2, az + (side > 0 ? 1.0 : -1.0) + 0.1); }
          // blade sign with neon over the shopfront
          if (hr(bi, 15) < 0.55) { const col = neon[bi % 4], sx = x + 2 + hr(bi, 16) * (x1 - x - 5); const zz = side * (SW - 0.05); B(b, dark, sx - 0.05, 5.2, zz - side * 0.8, sx + 0.05, 5.3, zz); B(b, lam("blade", () => ({ color: "#2a2430" })), sx - 0.12, 4.9, zz - side * 1.5, sx + 0.12, 6.9, zz - side * 0.9); B(glow, glowMat(...col), sx - 0.15, 5.0, zz - side * 1.45, sx + 0.15, 6.8, zz - side * 0.95); }
          // fire escape on brick facades
          if ((bi + (side > 0 ? 3 : 0)) % 8 === 0 || (bi + (side > 0 ? 3 : 0)) % 8 === 4) {
            const fx0 = x + 3, fx1 = fx0 + 3, zz = side * (SW - 0.05);
            for (let fl = 1; fl < n; fl++) { const y = 4.5 + fl * 3 - 0.1; B(b, dark, fx0, y, zz - side * 1.4, fx1, y + 0.1, zz); B(b, dark, fx0, y + 0.1, zz - side * 1.4, fx0 + 0.05, y + 1.0, zz); B(b, dark, fx1 - 0.05, y + 0.1, zz - side * 1.4, fx1, y + 1.0, zz); B(b, dark, fx0, y + 1.0, zz - side * 1.4, fx1, y + 1.06, zz - side * 1.35); b.add(new THREE.BoxGeometry(0.08, 3.4, 0.08), dark, at(fx0 + 0.6, y - 1.4, zz - side * 0.7, 0, 0, 0.0)); }
          }
          void zfar;
        }
        bi++; x = x1 + (hr(bi, 2) < 0.15 ? 2.5 : 0);
      }
    }
    // ---- the lab: tall glass front with a lightning rod and a roof sign
    { const x0 = LABX - 12, x1 = LABX + 12, side = -1, n = 11; const { H, za, zb } = this.building(b, glow, x0, x1, side * SW, 16, n, side, 2, false); void za;
      const white = lam("labwhite", () => ({ color: "#d8dde6" })); B(b, white, x0, 0, -SW - 0.4, x1, 4.5, -SW + 0.1); B(glow, glowMat(1.4, 1.8, 2.2), x0 + 1, 0.4, -SW + 0.12, x1 - 1, 4.1, -SW + 0.18);
      B(b, lam("labdoor", () => ({ color: "#1c2a40" })), LABX - 2.5, 0, -SW + 0.1, LABX + 2.5, 3.4, -SW + 0.2); B(glow, glowMat(2.2, 2.4, 2.6), LABX - 2.2, 3.5, -SW + 0.12, LABX + 2.2, 3.9, -SW + 0.18);
      cyl(b, metal, LABX + 5, H + 5.0, zb + 5, 0.12, 8, 0, 0, 8, 0.2); cyl(b, metal, LABX + 5, H + 10.0, zb + 5, 0.03, 4, 0, 0, 6); b.add(new THREE.SphereGeometry(0.28, 10, 8), lam("rodtip", () => ({ color: "#d8dde6" })), at(LABX + 5, H + 12.1, zb + 5));
      b.add(new THREE.BoxGeometry(14, 2.4, 0.4), lam("labsign", () => ({ color: "#1c2a40" })), at(LABX - 2, H + 2.0, zb + 0.5)); void H;
    }
    // second and third rows: tall towers behind the first row (skyline, hazy)
    for (const side of [-1, 1]) for (let row = 0; row < 2; row++) {
      let x = X0 + 10 * row + (side > 0 ? 5 : 0);
      while (x < X1) {
        const w = 24 + 6 * Math.floor(hr(bi, 3) * 3), n = 8 + Math.floor(hr(bi, 9) * (row ? 24 : 16)), zf = side * (SW + 4 + 26 + row * 46 + hr(bi, 8) * 8), d = 30;
        if (!(x + w > XL - 8 && x < XR + 8)) this.building(b, glow, x, x + w, zf, d, n, side, bi + 1, false);
        bi++; x += w + 4 + hr(bi, 3) * 6;
      }
    }
    // ---- cars: parked along both curbs (gaps where the cast stands), a few stopped in the lanes
    const cols = ["#c0392b", "#2f6fb0", "#e8e0d0", "#3a3f4a", "#d8a030", "#2c8a60", "#8a4a9a", "#b8bcc8", "#e2705a", "#1f1f26"];
    const skip = (x: number, z: number) => (x > 104 && !(x > 262)) || (z > 0 && ((x > 5 && x < 44) || (x > 44 && x < 74))) || (z < 0 && x > 6 && x < 30) || (x > XL - 6 && x < XR + 6) || (x > CRX - 16 && x < CRX + 16) || (x > -6 && x < 24);
    let ci = 0;
    for (const z of [-7.55, 7.55]) for (let x = X0 + 6; x < X1; x += 6.4 + hr(ci, 40) * 4) { ci++; if (skip(x, z) || hr(ci, 41) < 0.28) continue; this.car(b, glow, x, z, hr(ci, 42) < 0.5 ? 0 : Math.PI, cols[ci % cols.length], ci % 7 === 0 ? "taxi" : ci % 5 === 0 ? "hatch" : "sedan", "p" + (ci % 4)); }
    this.car(b, glow, 38, -2.9, 0, "#d8a030", "taxi", "x"); this.car(b, glow, 45, 3.4, Math.PI, "#2f6fb0", "sedan", "y"); this.car(b, glow, 0, 3.2, Math.PI, "#c0392b", "sedan", "z"); this.car(b, glow, 70, 3.3, Math.PI, "#e8e0d0", "hatch", "w");
    this.car(b, glow, 62 + 7.5, 7.55, 0, "#1f1f26", "van", "v");
    this.car(b, glow, 100, 3.3, Math.PI, "#e2705a", "sedan", "s"); this.car(b, glow, 290, -3.0, 0, "#b8bcc8", "sedan", "u");
    this.finishArch(b, glow, deco);
    // ---- sidewalk furniture
    const bin = lam("bin4", () => ({ color: "#3a5a4a" })), hyd = lam("hyd4", () => ({ color: "#d04a3a" })), bench = lam("bench4", () => ({ map: wood("bench4", { light: "#a8703c", dark: "#5a3a22", planks: 3 }) })), metalD = lam("md4", () => ({ color: "#2a2e3a" }));
    let li = 0;
    for (let x = X0 + 6; x < X1; x += 18) { li++; for (const side of [-1, 1]) { const z = side * 12.4; if (x > XL - 2 && x < XR + 2) continue; if ((li + (side > 0 ? 1 : 0)) % 2 === 0) this.lamp(b, glow, x + (side > 0 ? 9 : 0), side * (RW + 0.8), side); else if (hr(li, side + 7) < 0.85 && !(side < 0 && x > -8 && x < 30)) this.tree(b, x + 3 + (side > 0 ? 6 : 0), z - side * 0.6, 1 + 0.2 * hr(li, side + 9), li * 3 + side); } }
    for (let x = X0 + 14; x < X1; x += 21) { const side = hr(x, 1) < 0.5 ? -1 : 1, z = side * 12.0 - side * 0.0; if (x > XL - 2 && x < XR + 2) continue; if (x > 0 && x < 30) continue; const t = hr(x, 2); if (t < 0.3) { cyl(b, bin, x, 0.55, z, 0.35, 0.8, 0, 0, 12); } else if (t < 0.55) { cyl(b, hyd, x, 0.5, z, 0.16, 0.7, 0, 0, 10); b.add(new THREE.SphereGeometry(0.17, 10, 8), hyd, at(x, 0.9, z)); } else { B(b, bench, x - 0.9, 0.42, z - 0.25, x + 0.9, 0.5, z + 0.25, 1); B(b, bench, x - 0.9, 0.5, z + (side > 0 ? 0.2 : -0.25), x + 0.9, 1.0, z + (side > 0 ? 0.28 : -0.17), 1); for (const dx of [-0.8, 0.8]) B(b, metalD, x + dx - 0.04, 0, z - 0.2, x + dx + 0.04, 0.42, z + 0.2); }
    }
    // bus shelter + newsstand + mailboxes + street clock (CLK)
    { const x = 52, z = SW - 1.6, gl = new THREE.MeshBasicMaterial({ map: glassTex("glass4"), transparent: true, depthWrite: false, fog: false });
      for (const dx of [-1.7, 1.7]) B(b, metalD, x + dx - 0.05, 0, z - 0.6, x + dx + 0.05, 2.5, z - 0.5); B(b, metalD, x - 1.8, 2.5, z - 0.7, x + 1.8, 2.62, z + 0.5); B(b, metalD, x - 1.7, 0.45, z + 0.2, x + 1.7, 0.55, z + 0.5);
      const gp = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.9), gl); gp.position.set(x, 1.45, z - 0.5); gp.layers.set(NOINK); G.add(gp);
      b.add(new THREE.PlaneGeometry(1.1, 1.65), lam("poster1", () => ({ map: SC.posterTex("poster1", "#2a6ac8", "#e8a02a", "SUCO", "FRESQUINHO") })), at(x + 1.2, 1.4, z + 0.45, Math.PI)); }
    { const x = CLK[0], z = CLK[2]; cyl(b, metalD, x, 2.2, z, 0.14, 4.4, 0, 0, 10, 0.18); B(b, metalD, x - 1.2, 3.1, z - 0.2, x + 1.2, 5.1, z + 0.2); cyl(b, lam("clkface", () => ({ color: "#f4efe0" })), x, 4.1, z + 0.22, 0.95, 0.08, Math.PI / 2, 0, 24); }
    { const x = -14, z = 10.6; B(b, lam("news", () => ({ color: "#2f5a8a" })), x - 1.2, 0, z - 0.8, x + 1.2, 2.2, z + 0.8); B(b, lam("newsroof", () => ({ color: "#d8402f" })), x - 1.5, 2.2, z - 1.0, x + 1.5, 2.45, z + 1.0); B(b, lam("newsfront", () => ({ map: SC.posterTex("poster2", "#e2453c", "#2a2a6a", "JORNAL", "HOJE") })), x - 1.0, 0.9, z - 0.85, x + 1.0, 1.9, z - 0.8); }
    for (let i = 0; i < 4; i++) { const x = 20 + i * 55 + hr(i, 77) * 10, z = i % 2 ? 10.8 : -10.8; B(b, lam("mailbox", () => ({ color: "#2a58a8" })), x - 0.3, 0, z - 0.25, x + 0.3, 1.2, z + 0.25); }
    // ---- billboard on a rooftop facing the avenue (gold/purple ad)
    { const x = 36, y = 33, z = -SW + 4; B(b, metalD, x - 5, y - 6, z - 0.1, x - 4.8, y, z + 0.1); B(b, metalD, x + 4.8, y - 6, z - 0.1, x + 5, y, z + 0.1); b.add(new THREE.PlaneGeometry(10, 5), lam("bill1", () => ({ map: SC.posterTex("bill1", "#7a2ac8", "#ffb42a", "CIDADE", "SEMPRE VIVA") })), at(x, y + 1.5, z + 0.2)); }
    // ---- decals: lane markings, crossings, manholes, scars
    const dash = new THREE.MeshBasicMaterial({ map: SC.dashTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const zeb = new THREE.MeshBasicMaterial({ map: SC.zebraTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const yel = new THREE.MeshBasicMaterial({ map: SC.yellowTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const mh = new THREE.MeshBasicMaterial({ map: SC.manholeTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    const scar = new THREE.MeshBasicMaterial({ map: SC.scarTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    const flat = -Math.PI / 2;
    for (let x = X0 + 4; x < X1; x += 8) { if (x > 68 && x < 98) continue; for (const z of [-3.4, 3.4]) deco.add(new THREE.PlaneGeometry(8, 1), dash, atS(x + 4, 0.012, z, 1, 1, 1, 0, flat)); }
    for (const z of [-0.16, 0.16]) { for (let x = X0; x < X1; x += 16) { if (x > 66 && x < 100) continue; deco.add(new THREE.PlaneGeometry(16, 0.125), yel, at(x + 8, 0.012, z, 0, flat)); } }
    for (const z of [-RW + 0.4, RW - 0.4]) deco.add(new THREE.PlaneGeometry(X1 - X0, 0.15), new THREE.MeshBasicMaterial({ color: "#d8d4c4", polygonOffset: true, polygonOffsetFactor: -2 }), at((X0 + X1) / 2, 0.012, z, 0, flat));
    for (const x of [8, 66, 98, 150]) for (const dz of [0]) { deco.add(new THREE.PlaneGeometry(3.2, 2 * RW - 1), zeb, at(x, 0.013, dz, 0, flat)); }
    for (const z of [-RW - 0.0, RW]) { void z; }
    for (const [x, z] of [[18, -1.4], [57, 2.2], [112, -2.0], [6, 1.6], [34, 1.2], [96, 0.4], [-30, -2], [140, 1.5]]) deco.add(new THREE.PlaneGeometry(1.1, 1.1), mh, at(x, 0.014, z, hr(x, 1) * 3, flat));
    for (const [x, z, s] of [[24, 0.5, 5], [60, -2, 3.5], [90, 1, 4]]) deco.add(new THREE.PlaneGeometry(s, s), scar, at(x, 0.016, z, hr(x, 2) * 6, flat));
    this.finish(b, glow, G); deco.build(G, false); noink(G.children[G.children.length - 1]);
    // overlay: street-lamp glow (soft cards) is made by cast; lit shop windows glow via bloom on glow batch
  }

  // ---------------- the lab (night, storm) ----------------
  private buildLab() {
    const b = new Batch(), glow = new Batch(), G = this.lab;
    const floor = lam("lfloor", () => ({ map: poolTile("labtile", { n: 8, base: "#c8d2d6", grout: "#6a7a84" }) })), wall = lam("lwall", () => ({ map: metalPanel("lwallp", { base: "#a9bec6", nx: 3, ny: 2, size: 512 }) })), ceil = lam("lceil", () => ({ map: metalPanel("lceilp", { base: "#d0d8dc", nx: 4, ny: 2, size: 256 }) }));
    const bench = lam("lbench", () => ({ map: metalPanel("lbenchp", { base: "#cfd6dc", nx: 2, ny: 1, size: 256, rivets: false }) })), darkM = lam("ldark", () => ({ color: "#2a3040" })), shelfM = lam("lshelf", () => ({ map: wood("lshelfw", { light: "#c9b490", dark: "#8a7656", planks: 2 }) }));
    const x0 = LX - 5, x1 = LX + 5, z0 = -6, z1 = 3, H = 3.5;
    B(b, floor, x0, -0.3, z0, x1, 0, z1, 2); B(b, ceil, x0, H, z0, x1, H + 0.3, z1, 3);
    // north wall with a window opening (x LX+1.2 .. LX+3.4, y 1.1..2.9)
    const wx0 = LX + 1.2, wx1 = LX + 3.4, wy0 = 1.1, wy1 = 2.9;
    B(b, wall, x0, 0, z0 - 0.3, wx0, H, z0, 3); B(b, wall, wx1, 0, z0 - 0.3, x1, H, z0, 3); B(b, wall, wx0, 0, z0 - 0.3, wx1, wy0, z0, 3); B(b, wall, wx0, wy1, z0 - 0.3, wx1, H, z0, 3);
    B(b, wall, x0 - 0.3, 0, z0, x0, H, z1, 3); B(b, wall, x1, 0, z0, x1 + 0.3, H, z1, 3); B(b, wall, x0, 0, z1, x1, H, z1 + 0.3, 3);
    B(b, darkM, wx0 - 0.1, wy0 - 0.1, z0 - 0.02, wx1 + 0.1, wy0, z0 + 0.1); B(b, darkM, wx0 - 0.1, wy1, z0 - 0.02, wx1 + 0.1, wy1 + 0.1, z0 + 0.1); B(b, darkM, wx0 - 0.1, wy0, z0 - 0.02, wx0, wy1, z0 + 0.1); B(b, darkM, wx1, wy0, z0 - 0.02, wx1 + 0.1, wy1, z0 + 0.1); B(b, darkM, (wx0 + wx1) / 2 - 0.03, wy0, z0 - 0.02, (wx0 + wx1) / 2 + 0.03, wy1, z0 + 0.1);
    const storm = new THREE.MeshBasicMaterial({ map: SC.stormWindowTex(), fog: false, color: new THREE.Color(1.1, 1.1, 1.3) }); const sp = new THREE.Mesh(new THREE.PlaneGeometry(wx1 - wx0, wy1 - wy0), storm); sp.position.set((wx0 + wx1) / 2, (wy0 + wy1) / 2, z0 - 0.05); sp.layers.set(NOINK); G.add(sp);
    // shelves with bottles on the north wall (left of the window)
    for (const y of [0.9, 1.6, 2.3]) B(b, shelfM, LX - 4.0, y, z0 + 0.0, LX + 0.6, y + 0.07, z0 + 0.5);
    for (const sx of [-4.0, -1.7, 0.55]) B(b, shelfM, LX + sx - 0.04, 0, z0, LX + sx + 0.04, 2.7, z0 + 0.5);
    const rows = [["#ff4f6a", "#4fd8ff", "#7dff7a", "#ffd23a", "#c46aff", "#ff9a3a", "#4f8bff", "#7dffd0"], ["#7dff7a", "#ff4f6a", "#c46aff", "#4fd8ff", "#ffd23a", "#7dffd0", "#ff9a3a", "#ff4f6a"], ["#4fd8ff", "#ffd23a", "#ff4f6a", "#7dff7a", "#4f8bff", "#c46aff", "#ffd23a", "#7dff7a"]];
    rows.forEach((cs, i) => { const m = new THREE.MeshBasicMaterial({ map: SC.bottlesTex("bot" + i, cs), transparent: true, alphaTest: 0.4, color: new THREE.Color(1.5, 1.5, 1.5) }); const p = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 1.1), m); p.position.set(LX - 1.7, 0.96 + i * 0.7 + 0.55, z0 + 0.25); p.layers.set(NOINK); G.add(p); this.labLamps.push(p); });
    // bench with beakers + screen on the south side, ceiling lamps, pipes, cabinet, plant
    B(b, bench, LX - 4.5, 0, -2.2, LX - 3.4, 0.95, 2.4, 1); B(b, bench, LX + 2.8, 0, -1.4, LX + 4.7, 0.95, 0.6, 1); B(b, darkM, LX - 4.5, 0.95, -2.2, LX - 3.4, 1.0, 2.4);
    for (let i = 0; i < 4; i++) { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(...[[0.4, 2.4, 0.8], [2.6, 0.5, 1.2], [0.5, 1.8, 2.6], [2.6, 1.8, 0.3]][i]) }); cyl(glow, m as unknown as THREE.Material, LX - 3.95, 1.2, -1.6 + i * 0.9, 0.12, 0.4, 0, 0, 10); }
    B(glow, glowMat(1.6, 2.2, 1.8), LX + 3.1, 1.3, -1.2, LX + 4.0, 2.0, -1.15);
    for (const lx of [-3, 0, 3]) for (const lz of [-4, 0]) B(glow, glowMat(2.4, 2.4, 2.2), LX + lx - 0.6, H - 0.02, lz - 0.15, LX + lx + 0.6, H, lz + 0.15);
    for (const dz of [-3.2, 1.2]) B(b, darkM, x0, H - 0.25, dz, x1, H - 0.1, dz + 0.12);
    B(b, lam("lcab", () => ({ color: "#5a7a8a" })), x0, 0, z1 - 1.0, LX - 2.4, 2.0, z1); B(b, lam("lcab2", () => ({ color: "#6a8a9a" })), x1 - 1.0, 0, z0 + 0.6, x1, 2.0, z0 + 1.8);
    const dust = lam("ldust", () => ({ color: "#c8d6dc" })); B(b, dust, LX - 0.2, 0, -0.3, LX + 0.2, 0.02, 0.1);
    this.finish(b, glow, G, false);
    const ao = new THREE.MeshBasicMaterial({ map: aoStrip("aoUp"), transparent: true, depthWrite: false, color: "#000000" });
    for (const [px, pz, ry] of [[LX, z0 + 0.04, 0], [x0 + 0.04, -1.5, Math.PI / 2], [x1 - 0.04, -1.5, -Math.PI / 2]] as const) { const a = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.6), ao); a.position.set(px, 0.8, pz); a.rotation.y = ry; a.layers.set(NOINK); G.add(a); }
    const gm = new THREE.MeshBasicMaterial({ map: glassTex("glass5"), transparent: true, depthWrite: false, fog: false }); const gp = new THREE.Mesh(new THREE.PlaneGeometry(wx1 - wx0, wy1 - wy0), gm); gp.position.set((wx0 + wx1) / 2, (wy0 + wy1) / 2, z0 + 0.0); gp.layers.set(NOINK); G.add(gp);
    const sm = new THREE.MeshBasicMaterial({ map: SC.shaftTex(), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, color: new THREE.Color(0.2, 0.22, 0.3) });
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 4), sm); m.position.set(LX + 1.8 + i * 0.5, 1.8, z0 + 1.2 + 0.3 * i); m.layers.set(NOINK); m.renderOrder = 0.5; G.add(m); }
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
    const night = s.light === "night", place = s.place, isLab = place === "lab", ln = s.light as LName, sunDir = this.shotSun(id, s, L);
    this.city.visible = !isLab; this.lab.visible = isLab;
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    // real sun shadows by day: the shadow frustum follows the focus point
    this.sun.castShadow = !night;
    const dist = cam.position.distanceTo(focus), Rr = THREE.MathUtils.clamp(dist * 1.15 + 7, 14, 70);
    this.sun.position.copy(focus).addScaledVector(sunDir, 300); this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera; sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 10; sc.far = 700; sc.updateProjectionMatrix();
    this.sun.shadow.bias = L.bias; this.sun.shadow.normalBias = L.normalBias * (Rr / 12);
    const fl = 0.8 * strikeAt(f);
    const kd = place === "past" ? 1 : place === "final" ? rwAt(t) : 0; // 0 = sunset storm, 1 = sunny day (the past, the rewritten present)
    const mx = (a: number[], b: number[]) => a.map((v, i) => v + (b[i] - v) * kd);
    const L3 = (a: number[], b: number[]) => a.map((v, i) => v + (b[i] - v) * fl) as [number, number, number];
    const MOODS: Record<string, [number[], number[], number[]]> = {
      golden: [[1.5, 1.1, 0.8], [0.33, 0.32, 0.52], [1.0, 0.9, 0.84]],
      day: [[1.42, 1.38, 1.28], [0.4, 0.4, 0.52], [1.0, 0.97, 0.95]],
      night: [[0.8, 0.9, 1.2], [0.18, 0.2, 0.38], [0.9, 0.95, 1.1]],
      lab: [[1.3, 1.26, 1.14], [0.42, 0.44, 0.56], [1.0, 0.98, 0.95]],
    };
    const m0 = MOODS[isLab ? "lab" : night ? "night" : "golden"], lit = mx(m0[0], MOODS.day[0]), shade = mx(m0[1], MOODS.day[1]), ct = mx(m0[2], MOODS.day[2]);
    TONE.uLitCol.value.set(...L3(lit, [2.2, 2.3, 2.6])); TONE.uShadeCol.value.set(...L3(shade, [0.5, 0.55, 0.8])); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(...LOOK[ln === "night" ? "night" : "golden"].bounce); TONE.uSat.value = LOOK[ln === "night" ? "night" : "golden"].sat;
    { // asphalt: warm shade + golden glitter in the golden shots, plain night tones otherwise
      const gold = !isLab && !night, T3 = (g: C3, n: C3) => (gold ? g : n);
      WARM.uLitCol.value.set(...T3(L3(mx([1.6, 1.12, 0.68], [1.36, 1.3, 1.18]), [2.0, 2.0, 2.2]), [0.7, 0.8, 1.12]));
      WARM.uShadeCol.value.set(...T3(mx([0.6, 0.42, 0.33], [0.5, 0.46, 0.43]) as C3, [0.12, 0.14, 0.27]));
      WARM.uShadeLift.value.set(...T3(mx([0.1, 0.06, 0.035], [0.08, 0.07, 0.06]) as C3, [0.03, 0.04, 0.1]));
      WARM.uSheen.value.set(...T3(mx([0.36, 0.23, 0.1], [0.12, 0.11, 0.1]) as C3, [0.1, 0.12, 0.2]));
      const bl = blurAt(id, t), mp = this.asphMat.map!; mp.repeat.set(1 / (1 + 26 * bl), 1); mp.offset.set(bl > 0 ? (t * 0.37) % 1 : 0, 0);
    }
    CHAR.uCharTint.value.set(...L3(ct, [1.3, 1.35, 1.5])); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);
    const FOG: Record<string, [string, number, number]> = { golden: ["#efb489", 60, 460], night: ["#222c5c", 35, 300], lab: ["#2a3050", 80, 700] };
    FOG.golden = ["#c98e80", 60, 430];
    const [fc, fn, ff] = FOG[isLab ? "lab" : night ? "night" : "golden"];
    this.fog.color.set(fc).lerp(new THREE.Color("#c2d4ec"), kd); this.fog.near = lerp(fn, 70, kd); this.fog.far = lerp(ff, 480, kd);
    scene.fog = this.fog; scene.background = this.fog.color;
    this.skyMat.map = night ? this.skyNight : this.skyGold;
    this.sky.position.copy(cam.position); this.skyMat.color.setScalar(1 + 1.6 * fl);
    this.skyDaySph.position.copy(cam.position); this.skyDayMat.opacity = kd; this.skyDaySph.visible = kd > 0.002;
    const sp = cam.position.clone().addScaledVector(sunDir, 420), showSun = !night && !isLab && sunDir.dot(new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 2).negate()) > 0.2;
    for (const [m, sz] of [[this.sunCore, 70], [this.sunHalo, 330]] as const) { m.visible = showSun && kd < 0.98; (m.material as THREE.MeshBasicMaterial).opacity = 1 - kd; m.position.copy(sp); m.quaternion.copy(cam.quaternion); m.scale.set(sz, sz, 1); }
    // clouds sit on a dome round the camera, placed in the camera's view direction (any shot heading sees a full sky)
    const fwd = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 2).negate(); fwd.y = 0; fwd.normalize();
    const rgt = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const placeCloud = (m: THREE.Mesh, i: number, s: number, low: number) => {
      const az = (-0.62 + 1.24 * hr(i, 4 + s)) + 0.004 * t, el = low + 0.34 * hr(i, 5 + s), d = 380;
      m.position.copy(cam.position).addScaledVector(fwd, d * Math.cos(az)).addScaledVector(rgt, d * Math.sin(az)); m.position.y = cam.position.y + Math.tan(el) * d * 0.6 + 18;
      m.quaternion.copy(cam.quaternion); const w = 170 + 150 * hr(i, 6 + s); m.scale.set(w, w * 0.5, 1);
    };
    this.clouds.forEach((m, i) => {
      m.visible = !isLab && kd < 0.995; placeCloud(m, i, 0, 0.05);
      const mt = m.material as THREE.MeshBasicMaterial; mt.opacity = 1 - kd; mt.color.set("#ffffff").multiplyScalar(1 + 3 * fl);
    });
    this.dayClouds.forEach((m, i) => { m.visible = kd > 0.005; placeCloud(m, i, 9, 0.1); (m.material as THREE.MeshBasicMaterial).opacity = kd; });
    // ---- trails
    for (const { tr, core, d } of this.trails) { tr.update(d.fn, d.t0, d.t1, t, d.life); core.update(d.fn, d.t0, d.t1, t, d.life * 0.55); }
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
      a.mesh.castShadow = L.actorShadow && !night;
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
    void ln;
    return focus;
  }
}
