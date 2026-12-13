// "Flash" world: an evening avenue (x axis: asphalt, parking lanes, sidewalks with shops, 4-12 storey facades, rooftops, cross street at
// x = 83, cars, lamps, trees, signs, a glass lab building at x = -45) and the lab interior (x = LX). Two-tone light rig from the skill
// template with real sun shadows by day, cards for the cast, ribbon trails (golden / yellow) laid on the asphalt.
import * as THREE from "three";
import { Batch, boxGeo, V, lam, Kit, setSight } from "./build";
import { rep, ctex, grassHD, waterFar, CLOUD_GOLD } from "./paint";
import { metalPanel, glassTex, aoStrip, screenTex, wood, poolTile, noiseLayer } from "./tex";
import { cloudHD, CLOUD_DAY } from "./paint";
import * as SC from "./scen";
import { LIGHTS, LOOK, LightPreset, LName } from "./lights";
import { TONE, CHAR, WARM, twoTone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import { FPS, ALL, camAt, ShotDef, RW, SW, PX, Place, GOFF, lift, busX, BUS, smooth, lerp, V3, CLK, CRX, LABX } from "./story";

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

// ---------------- new procedural textures (gravidade3) ----------------
const tU = (r: () => number, a: number, b: number) => a + (b - a) * r();
const sandTex = () => ctex("sand7", 512, 512, (g, r) => {
  g.fillStyle = "#e8d0a0"; g.fillRect(0, 0, 512, 512);
  noiseLayer(g, 512, { per: 3, oct: 4, seed: 15, rgb: [170, 128, 76], a0: 0, a1: 0.28 });
  noiseLayer(g, 512, { per: 8, oct: 3, seed: 16, rgb: [255, 240, 210], a0: 0, a1: 0.2 });
  g.lineCap = "round";
  for (let i = 0; i < 26; i++) { const y = r() * 512, x0 = r() * 512; g.strokeStyle = "rgba(150,108,62,.16)"; g.lineWidth = tU(r, 2, 5); g.beginPath(); g.moveTo(x0, y); for (let k = 1; k <= 8; k++) g.lineTo(x0 + k * 40, y + 6 * Math.sin(k * 1.3 + i)); g.stroke(); }
  for (let i = 0; i < 1400; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,246,222,.55)" : "rgba(120,86,50,.4)"; g.fillRect(r() * 512, r() * 512, tU(r, 1, 3), tU(r, 1, 3)); }
  for (let i = 0; i < 16; i++) { g.fillStyle = "rgba(168,150,128,.8)"; g.beginPath(); g.ellipse(r() * 512, r() * 512, tU(r, 3, 7), tU(r, 2, 5), r() * 3, 0, 7); g.fill(); }
});
const rockTex = () => ctex("rock7", 512, 512, (g, r) => {
  g.fillStyle = "#938e88"; g.fillRect(0, 0, 512, 512);
  noiseLayer(g, 512, { per: 3, oct: 5, seed: 21, rgb: [40, 36, 40], a0: 0, a1: 0.5 });
  noiseLayer(g, 512, { per: 6, oct: 4, seed: 22, rgb: [214, 206, 192], a0: 0, a1: 0.28 });
  for (let i = 0; i < 9; i++) { let x = r() * 512, y = r() * 512; g.strokeStyle = "rgba(30,26,30,.65)"; g.lineWidth = tU(r, 1.5, 3.5); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 7; k++) { x += tU(r, -30, 30); y += tU(r, 6, 34); g.lineTo(x, y); } g.stroke(); }
  for (let i = 0; i < 14; i++) { const x = r() * 512, y = r() * 512, gr = g.createRadialGradient(x, y, 0, x, y, tU(r, 24, 60)); gr.addColorStop(0, "rgba(112,146,70,.55)"); gr.addColorStop(1, "rgba(112,146,70,0)"); g.fillStyle = gr; g.fillRect(x - 60, y - 60, 120, 120); }
});
const dirtTex = () => ctex("dirt7", 256, 256, (g, r) => {
  g.fillStyle = "#6e4c31"; g.fillRect(0, 0, 256, 256);
  noiseLayer(g, 256, { per: 4, oct: 4, seed: 31, rgb: [40, 26, 16], a0: 0, a1: 0.45 });
  noiseLayer(g, 256, { per: 7, oct: 3, seed: 32, rgb: [170, 124, 84], a0: 0, a1: 0.22 });
  for (let i = 0; i < 160; i++) { g.fillStyle = r() < 0.5 ? "rgba(34,22,14,.7)" : "rgba(160,116,78,.6)"; g.beginPath(); g.ellipse(r() * 256, r() * 256, tU(r, 1, 4), tU(r, 1, 3), r() * 3, 0, 7); g.fill(); }
  g.strokeStyle = "rgba(100,150,60,.6)"; g.lineWidth = 2; for (let i = 0; i < 40; i++) { const x = r() * 256, y = r() * 256; g.beginPath(); g.moveTo(x, y); g.lineTo(x + tU(r, -3, 3), y - tU(r, 4, 9)); g.stroke(); }
});
/** curtain-wall panel (256): glass with a sunset sky reflection, aluminium frame, spandrel strip */
const panelTex = (k: number) => ctex("panel7" + k, 256, 256, (g, r) => {
  const cols = [["#4f86b8", "#2c4f78"], ["#4a9aa6", "#285a66"], ["#6a86b8", "#34466e"]][k % 3];
  g.fillStyle = "#2a3446"; g.fillRect(0, 0, 256, 256);
  const gr = g.createLinearGradient(0, 0, 256, 256); gr.addColorStop(0, "#ffd6a0"); gr.addColorStop(0.35, cols[0]); gr.addColorStop(1, cols[1]);
  g.fillStyle = gr; g.fillRect(10, 10, 236, 190);
  g.fillStyle = "rgba(255,236,200,.28)"; g.beginPath(); g.moveTo(10, 10); g.lineTo(130, 10); g.lineTo(10, 120); g.fill();
  g.fillStyle = "rgba(255,255,255,.12)"; g.fillRect(160, 10, 24, 190);
  for (let i = 0; i < 7; i++) { g.fillStyle = `rgba(20,30,50,${tU(r, 0.12, 0.3).toFixed(2)})`; g.fillRect(10 + tU(r, 0, 200), 10 + tU(r, 0, 170), tU(r, 18, 60), tU(r, 6, 22)); }
  g.fillStyle = "#6a7686"; g.fillRect(0, 205, 256, 51); g.fillStyle = "rgba(255,255,255,.25)"; g.fillRect(0, 205, 256, 5); g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(0, 250, 256, 6);
  g.strokeStyle = "#c8d0dc"; g.lineWidth = 6; g.strokeRect(5, 5, 246, 200);
});
const coreTex = () => ctex("core7", 256, 256, (g, r) => {
  g.fillStyle = "#3a3b44"; g.fillRect(0, 0, 256, 256);
  for (let j = 0; j < 4; j++) {
    const y = j * 64; g.fillStyle = "#8f8f94"; g.fillRect(0, y, 256, 8); g.fillStyle = "#6c6c74"; g.fillRect(0, y + 8, 256, 3);
    g.fillStyle = "#f3e2b0"; g.fillRect(8, y + 12, 240, 5);
    for (let i = 0; i < 5; i++) { const x = 8 + i * 50 + r() * 8; g.fillStyle = "#6a4a36"; g.fillRect(x, y + 40, 34, 5); g.fillRect(x + 2, y + 45, 3, 14); g.fillRect(x + 28, y + 45, 3, 14); g.fillStyle = "#cfd8e4"; g.fillRect(x + 8, y + 28, 16, 12); g.fillStyle = "#e2453c"; g.fillRect(x + 36, y + 34, 10, 22); }
  }
});
const busTex = () => ctex("bus7", 1024, 256, (g, r) => {
  g.fillStyle = "#f2f0ea"; g.fillRect(0, 0, 1024, 256);
  g.fillStyle = "#1f5fae"; g.fillRect(0, 170, 1024, 60); g.fillStyle = "#f2c230"; g.fillRect(0, 160, 1024, 10);
  g.fillStyle = "#1f5fae"; g.fillRect(0, 0, 1024, 26);
  for (let i = 0; i < 8; i++) { const x = 40 + i * 118; const gr = g.createLinearGradient(x, 40, x + 90, 150); gr.addColorStop(0, "#9fd0f0"); gr.addColorStop(1, "#3a6a9a"); g.fillStyle = "#2a3446"; g.fillRect(x - 6, 34, 102, 126); g.fillStyle = gr; g.fillRect(x, 40, 90, 114);
    g.fillStyle = "rgba(255,255,255,.3)"; g.fillRect(x + 56, 40, 14, 114); const px = x + 20 + r() * 40; g.fillStyle = ["#e2453c", "#f2c230", "#4fa14a", "#7b5ac9"][i % 4]; g.beginPath(); g.arc(px, 120, 16, 0, 7); g.fill(); g.fillRect(px - 16, 130, 32, 24); }
  g.fillStyle = "#24304a"; g.font = "900 54px Inter, Arial"; g.textAlign = "left"; g.fillText("CENTRO 42", 40, 218);
  g.fillStyle = "#fff"; g.beginPath(); g.arc(940, 200, 22, 0, 7); g.fill(); g.fillStyle = "#1f5fae"; g.font = "900 26px Inter, Arial"; g.textAlign = "center"; g.fillText("M", 940, 210);
});
const stripeTex = (a: string, b: string, n = 8) => ctex("stripe7" + a + b + n, 128, 16, (g) => { for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? b : a; g.fillRect((i * 128) / n, 0, 128 / n + 1, 16); } });
const aerialTex = () => ctex("aerial7", 1024, 1024, (g, r) => {
  g.fillStyle = "#8e9a78"; g.fillRect(0, 0, 1024, 1024);
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const park = r() < 0.15; g.fillStyle = park ? "#6fa05a" : ["#b9aa98", "#a39a92", "#c9b496", "#9a8f8a", "#b58a76"][Math.floor(r() * 5)]; g.fillRect(i * 128 + 8, j * 128 + 8, 112, 112);
    if (!park) for (let k = 0; k < 6; k++) { g.fillStyle = `rgba(60,50,56,${tU(r, 0.15, 0.4).toFixed(2)})`; g.fillRect(i * 128 + 14 + tU(r, 0, 80), j * 128 + 14 + tU(r, 0, 80), tU(r, 16, 44), tU(r, 16, 44)); } }
  g.fillStyle = "#5e6068"; for (let i = 0; i <= 8; i++) { g.fillRect(i * 128 - 8, 0, 16, 1024); g.fillRect(0, i * 128 - 8, 1024, 16); }
  g.fillStyle = "#5a8fb0"; g.beginPath(); g.moveTo(0, 700); g.bezierCurveTo(300, 600, 600, 860, 1024, 720); g.lineTo(1024, 790); g.bezierCurveTo(600, 930, 300, 680, 0, 780); g.fill();
});
const foamTex = () => ctex("foam7", 256, 32, (g) => { const gr = g.createLinearGradient(0, 0, 0, 32); gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(0.55, "rgba(255,255,255,.9)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, 256, 32); });
/** rounded lumpy rock / clod: icosahedron whose vertices are pushed along their normal by a hash of the position */
const blobGeo = (r: number, amp: number, seed: number, detail = 1) => {
  const g = new THREE.IcosahedronGeometry(r, detail), p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + amp * (hr(Math.round(v.x * 13 + v.y * 7 + v.z * 3), seed) - 0.5) * 2; p.setXYZ(i, v.x * k, v.y * k, v.z * k); }
  g.computeVertexNormals(); return g;
};
const WATER_VS = `varying vec3 vN; varying vec3 vP; uniform float uT;
void main(){ vec3 p = position * (1.0 + 0.022 * sin(uT * 4.0 + position.y * 3.0 + position.x * 2.3 + position.z * 1.7)); vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(p, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const WATER_FS = `varying vec3 vN; varying vec3 vP; uniform vec3 uSun; uniform float uT;
void main(){ vec3 V = normalize(cameraPosition - vP); vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
  float fr = pow(1.0 - abs(dot(N, V)), 2.3); vec3 L = normalize(uSun);
  float spec = pow(max(dot(reflect(-L, N), V), 0.0), 70.0);
  float caus = pow(max(dot(N, -L), 0.0), 1.6) * (0.35 + 0.65 * fr);
  float wave = 0.5 + 0.5 * sin(vP.x * 1.7 + vP.y * 2.1 + uT * 2.4) * sin(vP.z * 1.9 - vP.y * 1.3 + uT * 1.9);
  vec3 deep = vec3(0.05, 0.42, 0.62), shallow = vec3(0.45, 0.92, 1.0);
  vec3 col = mix(deep, shallow, clamp(fr * 0.8 + 0.18 * max(dot(N, L), 0.0) + 0.1 * wave, 0.0, 1.0));
  col += spec * vec3(3.2, 3.0, 2.5) + caus * vec3(0.5, 1.15, 1.35) * (0.7 + 0.5 * wave) + fr * vec3(0.5, 0.8, 0.9);
  float a = clamp(0.4 + 0.5 * fr + 0.35 * caus + spec, 0.0, 0.96);
  gl_FragColor = vec4(col, a); }`;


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
  private city = new THREE.Group();
  private grp = {} as Record<Place, THREE.Group>;
  private fl: { g: THREE.Object3D; place: Place; p: V3; r: V3; t0: number; v: V3; w: V3; lin: boolean; rd: number }[] = [];
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();

  constructor(_kit: Kit) {
    const R = this.root;
    this.hemi = new THREE.HemisphereLight("#cfe6ff", "#6c5c8c", 1.1);
    this.sun = new THREE.DirectionalLight("#fff0d6", 2.6); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048);
    R.add(this.hemi, this.sun, this.sun.target);
    setSight([]);
    for (const k of Object.keys(PX) as Place[]) { this.grp[k] = new THREE.Group(); R.add(this.grp[k]); }
    this.buildCity(); this.grp.ave.add(this.city); this.buildSky(); this.buildAveFloaters(); this.buildCoast(); this.buildForest(); this.buildTower(); this.buildNyc(); this.buildSwarm();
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

  // =====================================================================================================
  // gravidade3: floating things, the five new sets and the per-frame update
  // =====================================================================================================
  private pivot(g: THREE.Object3D, cy: number) { const p = new THREE.Group(); g.position.y = -cy; p.add(g); p.rotation.order = "YXZ"; return p; }
  private addFl(place: Place, g: THREE.Object3D, p: V3, t0: number, v: V3, w: V3, r: V3 = [0, 0, 0], lin = false) {
    g.rotation.order = "YXZ"; this.grp[place].add(g); this.fl.push({ g, place, p, r, t0, v, w, lin, rd: g.userData.rd ?? 0 });
  }
  private flUpdate(t: number, place: Place) {
    for (const o of this.fl) {
      if (o.place !== place) continue;
      const l = o.lin ? t - 29 : lift(t, o.t0), rl = o.lin ? l : lift(t, o.t0 + o.rd), rat = !o.lin && t < o.t0 && t > o.t0 - 0.4 ? 0.035 * Math.sin(t * 80 + o.t0 * 9) : 0;
      o.g.position.set(o.p[0] + o.v[0] * l, o.p[1] + o.v[1] * l + rat, o.p[2] + o.v[2] * l);
      o.g.rotation.set(o.r[0] + o.w[0] * rl, o.r[1] + o.w[1] * rl, o.r[2] + o.w[2] * rl);
    }
  }
  private mkCar(col: string, kind: "sedan" | "taxi" | "van" | "hatch", key: string) {
    const b = new Batch(), gl = new Batch(); this.car(b, gl, 0, 0, 0, col, kind, key);
    const g = new THREE.Group(); this.finish(b, gl, g); return this.pivot(g, 0.8);
  }
  private mkBag(col: string) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.44, 0.2), lam("bag" + col, () => ({ color: col }))); body.castShadow = true; g.add(body);
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.016, 6, 12), lam("bagh", () => ({ color: "#2a2430" }))); h.position.y = 0.3; g.add(h);
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.346, 0.1, 0.206), lam("bagw", () => ({ color: "#ffffff" }))); s.position.y = 0.12; g.add(s);
    return g;
  }
  private mkCone() {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.7, 12), lam("cone7", () => ({ color: "#ff7a2a" }))), new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.12, 12), lam("cone7w", () => ({ color: "#f4efe0" }))));
    (g.children[1] as THREE.Mesh).position.y = 0.06; (g.children[0] as THREE.Mesh).position.y = 0.4;
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.5), lam("cone7b", () => ({ color: "#2a2430" }))));
    return g;
  }
  private mkBin() { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.3, 0.95, 14), lam("bin7", () => ({ map: metalPanel("bin7", { base: "#3d6a5a", nx: 2, ny: 1, size: 128, rivets: false }) }))); m.position.y = 0.48; g.add(m); const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.38, 0.08, 14), lam("bin7l", () => ({ color: "#2a3a36" }))); lid.position.y = 1.0; g.add(lid); return g; }
  private mkPaper(col: string) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.4), new THREE.MeshLambertMaterial({ color: col, side: THREE.DoubleSide })); const g = new THREE.Group(); g.add(m); return g; }
  private mkBench() {
    const g = new THREE.Group(), w = lam("bench7", () => ({ map: wood("bench7", { light: "#a8703c", dark: "#5a3a22", planks: 3 }) })), m = lam("bench7m", () => ({ color: "#2a2e3a" }));
    for (const [sx, sy, sz, x, y, z, mat] of [[1.8, 0.07, 0.5, 0, 0.45, 0, w], [1.8, 0.5, 0.07, 0, 0.75, -0.24, w], [0.07, 0.45, 0.5, -0.8, 0.22, 0, m], [0.07, 0.45, 0.5, 0.8, 0.22, 0, m]] as const) { const q = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat); q.position.set(x, y, z); g.add(q); }
    return g;
  }
  private mkUmbrella(a: string, b: string) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.4, 6), lam("umbp", () => ({ color: "#d8d0c0" }))); pole.position.y = 1.2; g.add(pole);
    const top = new THREE.Mesh(new THREE.ConeGeometry(1.2, 0.55, 12, 1, true), new THREE.MeshLambertMaterial({ map: stripeTex(a, b, 8), side: THREE.DoubleSide })); top.position.y = 2.3; g.add(top);
    return g;
  }
  private mkChair(col: string) {
    const g = new THREE.Group(), m = lam("chair7" + col, () => ({ color: col })), d = lam("chair7d", () => ({ color: "#e8e0d0" }));
    for (const [sx, sy, sz, x, y, z, mat] of [[0.55, 0.05, 0.5, 0, 0.32, 0, m], [0.55, 0.6, 0.05, 0, 0.62, -0.25, m], [0.05, 0.32, 0.05, -0.25, 0.16, 0.22, d], [0.05, 0.32, 0.05, 0.25, 0.16, 0.22, d], [0.05, 0.32, 0.05, -0.25, 0.16, -0.22, d], [0.05, 0.32, 0.05, 0.25, 0.16, -0.22, d]] as const) { const q = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat); q.position.set(x, y, z); g.add(q); }
    return g;
  }
  private mkBall() { const m = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), new THREE.MeshLambertMaterial({ map: stripeTex("#e2453c", "#f4efe0", 6) })); m.rotation.z = Math.PI / 2; const g = new THREE.Group(); g.add(m); return g; }
  private mkRock(r: number, seed: number) { const m = new THREE.Mesh(blobGeo(r, 0.22, seed, 1), lam("rock7", () => ({ map: rockTex() }))); m.scale.set(1, 0.78 + 0.3 * hr(seed, 2), 0.9 + 0.2 * hr(seed, 3)); m.castShadow = r > 0.5; const g = new THREE.Group(); g.add(m); return g; }
  private mkClump(r: number, seed: number) { const m = new THREE.Mesh(blobGeo(r, 0.3, seed, 1), lam("dirt7", () => ({ map: dirtTex() }))); m.scale.set(1.1, 0.8, 1); const g = new THREE.Group(); g.add(m); return g; }
  private mkLeaf(col: string) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.4), new THREE.MeshLambertMaterial({ color: col, side: THREE.DoubleSide })); const g = new THREE.Group(); g.add(m); return g; }
  /** a forest tree into a batch: trunk, lobed canopy, and (if rooted) a ball of earth with tendrils + sods; origin = foot of the trunk */
  private treeInto(b: Batch, ox: number, oy: number, oz: number, s: number, seed: number, roots: boolean) {
    const trunk = lam("trunk7", () => ({ color: "#6a4630" })), leaf = lam("leaf7", () => ({ map: SC.leafTex() })), earth = lam("dirt7", () => ({ map: dirtTex() })), sod = lam("sod7", () => ({ map: grassHD() }));
    b.add(new THREE.CylinderGeometry(0.2 * s, 0.34 * s, 3.4 * s, 9), trunk, at(ox, oy + 1.7 * s, oz));
    for (let i = 0; i < 5; i++) { const a = i * 1.9 + seed, rr = (i ? 1.15 : 0) * s; b.add(new THREE.IcosahedronGeometry((1.45 + 0.45 * hr(seed, i)) * s, 2), leaf, atS(ox + Math.cos(a) * rr, oy + (4.1 + (i ? 0.1 * i : 0.9) + 0.35 * hr(seed, i + 3)) * s, oz + Math.sin(a) * rr, 1, 0.86, 1)); }
    if (roots) {
      b.add(blobGeo(1.25 * s, 0.2, seed, 1), earth, atS(ox, oy - 0.25 * s, oz, 1.15, 0.75, 1.15));
      for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2 + seed, L = (1.5 + 0.9 * hr(seed, i + 7)) * s; b.add(new THREE.CylinderGeometry(0.03 * s, 0.11 * s, L, 5), trunk, at(ox + Math.cos(a) * 0.7 * s, oy - 0.7 * s, oz + Math.sin(a) * 0.7 * s, 0, Math.sin(a) * 0.9, -Math.cos(a) * 0.9)); }
      for (let i = 0; i < 4; i++) { const a = i * 1.6 + seed; b.add(new THREE.CylinderGeometry(0.5 * s, 0.55 * s, 0.14 * s, 10), sod, atS(ox + Math.cos(a) * 0.55 * s, oy + 0.05 * s, oz + Math.sin(a) * 0.55 * s, 1, 1, 1)); }
    }
  }
  private mkTree(s: number, seed: number) { const b = new Batch(), g = new THREE.Group(); this.treeInto(b, 0, 0, 0, s, seed, true); b.build(g, true); return this.pivot(g, 3.0 * s); }
  private mkWaterSphere(r: number) { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 26), this.waterMat); m.scale.setScalar(r); m.layers.set(NOINK); m.renderOrder = 3; return m; }
  private mkBus() {
    const g = new THREE.Group(), side = new THREE.MeshLambertMaterial({ map: busTex(), side: THREE.DoubleSide });
    const body = lam("bus7b", () => ({ color: "#f2f0ea" })), dark = lam("bus7d", () => ({ color: "#1e2230" })), blue = lam("bus7bl", () => ({ color: "#1f5fae" })), tyre = lam("cwheel", () => ({ map: SC.wheelTex(), side: THREE.DoubleSide }));
    const bx = (sx: number, sy: number, sz: number, x: number, y: number, z: number, m: THREE.Material) => { const q = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); q.position.set(x, y, z); q.castShadow = true; g.add(q); return q; };
    bx(11.4, 2.7, 2.46, 0, 1.9, 0, body); bx(11.5, 0.5, 2.5, 0, 0.8, 0, blue); bx(10.2, 0.16, 2.1, -0.4, 3.35, 0, dark);
    for (const z of [-1.24, 1.24]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(11.3, 2.82), side); p.position.set(0, 1.95, z); p.rotation.y = z < 0 ? Math.PI : 0; g.add(p); }
    bx(0.08, 1.5, 2.1, 5.72, 2.15, 0, new THREE.MeshLambertMaterial({ color: "#9fd0f0" })); bx(0.1, 0.4, 1.8, 5.73, 3.12, 0, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.6, 0.4) }));
    bx(2.2, 0.5, 1.4, -2.0, 3.55, 0, lam("bus7ac", () => ({ color: "#aab0bc" })));
    for (const x of [-3.6, 3.5]) for (const z of [-1.2, 1.2]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.3, 16).rotateX(Math.PI / 2), tyre); w.position.set(x, 0.52, z); g.add(w); }
    g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.Material).type === "MeshBasicMaterial") m.layers.set(NOINK); });
    return this.pivot(g, 1.9);
  }
  private waterMat = new THREE.ShaderMaterial({ uniforms: { uSun: { value: new THREE.Vector3(0.3, 0.8, 0.3) }, uT: { value: 0 } }, vertexShader: WATER_VS, fragmentShader: WATER_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });

  // ---------------- avenue: everything on it floats ----------------
  private buildAveFloaters() {
    const cols = ["#c0392b", "#2f6fb0", "#e8e0d0", "#3a3f4a", "#d8a030", "#2c8a60", "#8a4a9a", "#b8bcc8", "#e2705a", "#1f1f26"];
    let n = 0;
    for (const [z, yaw] of [[-5.0, 0], [-2.6, Math.PI], [2.9, 0], [5.2, Math.PI]] as const) for (let x = -4 + 3 * hr(z * 7, 1); x < 100; x += 6.9 + hr(n, 3) * 2.2) {
      n++; if (z === 2.9 && x > 12 && x < 46) continue; // the hero's lane
      const kind = n % 6 === 0 ? "taxi" : n % 9 === 0 ? "van" : n % 5 === 0 ? "hatch" : "sedan";
      const g = this.mkCar(kind === "taxi" ? "#f2c230" : cols[n % cols.length], kind, "a" + n); g.userData.rd = 1.6; const sp = 0.7 + 1.3 * hr(n, 6);
      this.addFl("ave", g, [x, 0.8, z], 0.9 + 0.7 * hr(n, 5), [(hr(n, 7) - 0.5) * 3, 2.0 + 2.8 * hr(n, 8), (hr(n, 9) - 0.5) * 2.4], [(hr(n, 10) - 0.5) * 2 * sp, (hr(n, 11) - 0.5) * 2.6 * sp, (hr(n, 12) - 0.5) * 2 * sp], [0, yaw, 0]);
    }
    for (const z of [-7.6, 7.6]) for (let x = -6 + 3 * hr(z, 9); x < 100; x += 8.2 + hr(n, 13) * 3) {
      n++; if (hr(n, 14) < 0.25) continue;
      const g = this.mkCar(cols[(n * 3) % cols.length], n % 5 === 0 ? "van" : "sedan", "p" + n); g.userData.rd = 1.6; const sp = 0.7 + 1.3 * hr(n, 6);
      this.addFl("ave", g, [x, 0.8, z], 1.0 + 0.9 * hr(n, 5), [(hr(n, 7) - 0.5) * 3, 1.8 + 2.6 * hr(n, 8), (hr(n, 9) - 0.5) * 2.4], [(hr(n, 10) - 0.5) * 2 * sp, (hr(n, 11) - 0.5) * 2.6 * sp, (hr(n, 12) - 0.5) * 2 * sp], [0, hr(n, 15) < 0.5 ? 0 : Math.PI, 0]);
    }
    const bagc = ["#e2453c", "#f2c230", "#2f8ad0", "#3fb36a", "#f4efe0", "#ff7ab8", "#9a6ad0", "#ff9a3a"];
    for (let i = 0; i < 90; i++) {
      const x = -6 + 106 * hr(i, 21), k = hr(i, 22), z = k < 0.4 ? (hr(i, 23) - 0.5) * 14 : k < 0.7 ? -(10.4 + 3 * hr(i, 24)) : 10.4 + 3 * hr(i, 24);
      this.addFl("ave", this.mkBag(bagc[i % 8]), [x, 0.25, z], 1.0 + 1.4 * hr(i, 25), [(hr(i, 26) - 0.5) * 1.6, 1.4 + 2.4 * hr(i, 27), (hr(i, 28) - 0.5) * 1.6], [(hr(i, 29) - 0.5) * 3, (hr(i, 30) - 0.5) * 3, (hr(i, 31) - 0.5) * 3]);
    }
    for (let i = 0; i < 16; i++) this.addFl("ave", this.mkCone(), [-2 + 100 * hr(i, 41), 0, (hr(i, 42) < 0.5 ? -1 : 1) * (4 + 4 * hr(i, 42))], 1.0 + 0.6 * hr(i, 43), [(hr(i, 44) - 0.5) * 1.2, 1.4 + 1.6 * hr(i, 45), (hr(i, 46) - 0.5) * 1.2], [(hr(i, 47) - 0.5) * 3, 0, (hr(i, 48) - 0.5) * 3]);
    for (let i = 0; i < 8; i++) this.addFl("ave", this.mkBin(), [4 + 90 * hr(i, 51), 0, (i % 2 ? 1 : -1) * 11.2], 1.1 + 0.8 * hr(i, 52), [(hr(i, 53) - 0.5), 1.0 + 1.0 * hr(i, 54), 0], [(hr(i, 55) - 0.5) * 2, 0, (hr(i, 56) - 0.5) * 2]);
    for (let i = 0; i < 46; i++) this.addFl("ave", this.mkPaper(i % 3 ? "#f6f2e6" : "#e8d8a8"), [-4 + 106 * hr(i, 61), 0.1, (hr(i, 62) - 0.5) * 24], 0.9 + 1.4 * hr(i, 63), [(hr(i, 64) - 0.5) * 2, 1.8 + 2.4 * hr(i, 65), (hr(i, 66) - 0.5) * 2], [(hr(i, 67) - 0.5) * 6, (hr(i, 68) - 0.5) * 6, (hr(i, 69) - 0.5) * 6]);
    for (let i = 0; i < 5; i++) this.addFl("ave", this.mkBench(), [10 + 80 * hr(i, 71), 0, (i % 2 ? 1 : -1) * 11.6], 1.3 + 0.6 * hr(i, 72), [0, 1.0 + 0.8 * hr(i, 73), 0], [(hr(i, 74) - 0.5), (hr(i, 75) - 0.5), (hr(i, 76) - 0.5)]);
  }

  // ---------------- coast ----------------
  private ws: { m: THREE.Mesh; neck: THREE.Mesh | null; c0: V3; c1: V3; r: number; t0: number; dur: number }[] = [];
  private buildCoast() {
    const b = new Batch(), G = this.grp.coast, X0 = PX.coast;
    const sand = lam("sand7", () => ({ map: sandTex() })), wet = lam("wet7", () => ({ color: "#b4966a" })), sea = lam("sea7", () => ({ color: "#35b4d6" }));
    B(b, sand, X0 - 260, -1.5, 3.2, X0 + 260, 0, 200, 6); B(b, wet, X0 - 260, -1.5, 3.2, X0 + 260, 0.012, 6.6, 6);
    B(b, sea, X0 - 900, -4, -1500, X0 + 900, -0.5, 3.4, 22);
    const rock = lam("rock7", () => ({ map: rockTex() }));
    for (let i = 0; i < 12; i++) b.add(blobGeo(2 + 3 * hr(i, 3), 0.22, i + 40, 1), rock, atS(X0 - 34 - 14 * hr(i, 4), 0.2, 12 + 26 * hr(i, 5), 1.2, 0.8 + 0.4 * hr(i, 6), 1, hr(i, 7) * 6));
    for (let i = 0; i < 4; i++) b.add(blobGeo(1.5 + 1.6 * hr(i, 8), 0.2, i + 60, 1), rock, atS(X0 + 36 + 8 * i, 0.1, 8 + 20 * hr(i, 9), 1.2, 0.7, 1, hr(i, 10) * 6));
    const trunk = lam("palmT", () => ({ color: "#8a6a48" })), frond = lam("palmF", () => ({ map: SC.leafTex(), side: THREE.DoubleSide }));
    for (let i = 0; i < 9; i++) {
      const x = X0 + (i % 2 ? 1 : -1) * (13 + 22 * hr(i, 11)), z = 12 + 40 * hr(i, 12), lean = (hr(i, 13) - 0.5) * 0.35, H = 7 + 3 * hr(i, 14);
      for (let k = 0; k < 5; k++) { const u = (k + 0.5) / 5; b.add(new THREE.CylinderGeometry(0.2 - 0.05 * u, 0.26 - 0.05 * u, H / 5 + 0.1, 8), trunk, at(x + Math.sin(lean) * H * u, H * u, z, 0, 0, -lean * 0.9)); }
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + i; b.add(new THREE.ConeGeometry(0.42, 4.4, 5).translate(0, 2.2, 0), frond, at(x + Math.sin(lean) * H, H, z, a, 1.15, 0)); }
      for (let k = 0; k < 3; k++) b.add(new THREE.SphereGeometry(0.2, 8, 6), lam("coco", () => ({ color: "#5a3a22" })), at(x + Math.sin(lean) * H + 0.3 * k - 0.3, H - 0.4, z + 0.2, 0));
    }
    // far islands + hazy headland
    for (const [dx, dz, sx, sy] of [[-260, -520, 150, 30], [120, -640, 220, 40], [420, -700, 160, 26]] as const) b.add(new THREE.SphereGeometry(1, 16, 10), lam("isl7", () => ({ color: "#6f94b4" })), atS(X0 + dx, -2, dz, sx, sy, 60));
    b.build(G, true);
    const foam = new THREE.Mesh(new THREE.PlaneGeometry(520, 3.4), new THREE.MeshBasicMaterial({ map: foamTex(), transparent: true, depthWrite: false })); foam.rotation.x = -Math.PI / 2; foam.position.set(X0, -0.44, 3.3); foam.layers.set(NOINK); foam.renderOrder = 0.2; G.add(foam);
    // beach life: umbrellas, chairs, towels, balls (all rise with the sea)
    for (let i = 0; i < 7; i++) this.addFl("coast", this.mkUmbrella(i % 2 ? "#e2453c" : "#2f8ad0", "#f4efe0"), [X0 - 30 + 60 * hr(i, 21), 0, 14 + 30 * hr(i, 22)], 8.3 + 0.9 * hr(i, 23), [(hr(i, 24) - 0.5) * 1.6, 1.6 + 1.6 * hr(i, 25), (hr(i, 26) - 0.5) * 1.6], [(hr(i, 27) - 0.5) * 2, (hr(i, 28) - 0.5) * 2, (hr(i, 29) - 0.5) * 2], [0, 0, 0.2]);
    for (let i = 0; i < 8; i++) this.addFl("coast", this.mkChair(["#f2c230", "#2f8ad0", "#e2453c", "#3fb36a"][i % 4]), [X0 - 28 + 56 * hr(i, 31), 0, 12 + 30 * hr(i, 32)], 8.3 + 1.0 * hr(i, 33), [(hr(i, 34) - 0.5), 1.4 + 1.4 * hr(i, 35), (hr(i, 36) - 0.5)], [(hr(i, 37) - 0.5) * 3, (hr(i, 38) - 0.5) * 3, (hr(i, 39) - 0.5) * 3]);
    for (let i = 0; i < 6; i++) this.addFl("coast", this.mkBall(), [X0 - 20 + 40 * hr(i, 41), 0.4, 10 + 20 * hr(i, 42)], 8.2 + 0.6 * hr(i, 43), [(hr(i, 44) - 0.5) * 2, 2.4 + 2 * hr(i, 45), (hr(i, 46) - 0.5) * 2], [2, 1, 2]);
    for (let i = 0; i < 14; i++) { const t = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.04, 0.9), new THREE.MeshLambertMaterial({ map: stripeTex(["#e2453c", "#2f8ad0", "#f2c230"][i % 3], "#f4efe0", 6) })); const g = new THREE.Group(); g.add(t); this.addFl("coast", g, [X0 - 30 + 60 * hr(i, 51), 0.03, 10 + 34 * hr(i, 52)], 8.4 + 0.9 * hr(i, 53), [(hr(i, 54) - 0.5), 1.2 + 1.2 * hr(i, 55), (hr(i, 56) - 0.5)], [(hr(i, 57) - 0.5) * 2, (hr(i, 58) - 0.5) * 2, (hr(i, 59) - 0.5) * 2]); }
    for (let i = 0; i < 40; i++) this.addFl("coast", this.mkRock(0.08 + 0.12 * hr(i, 61), i + 80), [X0 - 40 + 80 * hr(i, 62), 0.1, 5 + 40 * hr(i, 63)], 8.6 + 1.6 * hr(i, 64), [(hr(i, 65) - 0.5) * 1.6, 1.6 + 2.6 * hr(i, 66), (hr(i, 67) - 0.5) * 1.6], [(hr(i, 68) - 0.5) * 6, (hr(i, 69) - 0.5) * 6, (hr(i, 70) - 0.5) * 6]);
    // the spheres of water: [centre at rest-end, radius, start, rise duration]
    const specs: [V3, number, number, number][] = [[[X0 + 5, 12.5, -20], 7, 9.3, 3.2], [[X0 - 10, 9, -14], 4.4, 9.6, 3.0], [[X0 + 14, 7.5, -10], 3.1, 9.9, 2.8], [[X0 - 2, 6, -6], 2.1, 10.2, 2.6], [[X0 + 24, 14, -26], 3.6, 9.8, 3.2], [[X0 - 22, 15, -30], 4.2, 10.0, 3.4]];
    for (let i = 0; i < 14; i++) specs.push([[X0 - 30 + 60 * hr(i, 81), 2.5 + 15 * hr(i, 82), -4 - 28 * hr(i, 83)], 0.35 + 1.0 * hr(i, 84), 9.5 + 1.6 * hr(i, 85), 2.2 + hr(i, 86)]);
    const neckMat = this.waterMat;
    specs.forEach(([c1, r, t0, dur], i) => {
      const m = this.mkWaterSphere(r); G.add(m);
      const neck = r > 1.8 ? new THREE.Mesh(new THREE.CylinderGeometry(1, 1.35, 1, 24, 1, true), neckMat) : null;
      if (neck) { neck.layers.set(NOINK); neck.renderOrder = 3; G.add(neck); }
      this.ws.push({ m, neck, c0: [c1[0], -r * 0.7, c1[2]], c1, r, t0, dur }); void i;
    });
  }
  private coastUpdate(t: number) {
    for (const o of this.ws) {
      const u = smooth((t - o.t0) / o.dur), up = Math.max(0, t - (o.t0 + o.dur)) * 0.4;
      const y = o.c0[1] + (o.c1[1] - o.c0[1]) * u + up;
      o.m.visible = t > o.t0 - 0.2;
      o.m.position.set(o.c0[0] + 0.25 * Math.sin(t * 0.9 + o.r), y, o.c0[2]);
      o.m.scale.set(o.r * (1 + 0.04 * Math.sin(t * 3 + o.r)), o.r * (1 - 0.04 * Math.sin(t * 3 + o.r)), o.r);
      if (o.neck) {
        const bottom = y - o.r * 0.92, len = bottom + 0.5, k = o.neck;
        k.visible = o.m.visible && len > 0.3 && u < 0.97;
        if (k.visible) { const rr = o.r * 0.72 * (1 - u) ** 0.7 + 0.15; k.scale.set(rr, len, rr); k.position.set(o.m.position.x, -0.5 + len / 2, o.c0[2]); }
      }
    }
  }

  // ---------------- forest ----------------
  private buildForest() {
    const b = new Batch(), G = this.grp.forest, X0 = PX.forest;
    const grass = lam("grass7", () => ({ map: grassHD() })), dirt = lam("dirt7", () => ({ map: dirtTex() }));
    B(b, grass, X0 - 220, -2, -240, X0 + 220, 0, 60, 14);
    const hill = (c: string) => lam("hill7" + c, () => ({ color: c }));
    for (const [dx, dz, sx, sy, c] of [[-120, -150, 120, 34, "#5f9448"], [60, -190, 160, 46, "#4f8240"], [190, -160, 130, 30, "#6aa04e"], [-210, -200, 150, 52, "#6f9a8a"], [0, -280, 260, 70, "#7aa0b0"]] as const) b.add(new THREE.SphereGeometry(1, 20, 12), hill(c), atS(X0 + dx, -4, dz, sx, sy, 60));
    // craters where the trees will be: dark earth discs
    const spots: [number, number, number][] = [];
    for (let i = 0; i < 16; i++) { const x = (i % 2 ? 1 : -1) * (5 + 14 * hr(i, 3)), z = -2 - 26 * hr(i, 4), s = 0.9 + 0.5 * hr(i, 5); spots.push([x, z, s]); B(b, dirt, X0 + x - 1.5 * s, 0, z - 1.5 * s, X0 + x + 1.5 * s, 0.03, z + 1.5 * s, 2); }
    // static far woods + bushes
    for (let i = 0; i < 46; i++) { const x = -120 + 240 * hr(i, 6), z = -40 - 100 * hr(i, 7); this.treeInto(b, X0 + x, 0, z, 1.3 + 0.9 * hr(i, 8), i + 100, false); }
    for (let i = 0; i < 40; i++) { const x = -30 + 60 * hr(i, 9), z = -34 + 40 * hr(i, 10); b.add(new THREE.IcosahedronGeometry(0.7 + 0.6 * hr(i, 11), 1), lam("bush7", () => ({ map: SC.leafTex() })), atS(X0 + x, 0.4, z, 1.2, 0.8, 1.2)); }
    for (let i = 0; i < 14; i++) b.add(blobGeo(0.6 + 1.4 * hr(i, 12), 0.2, i + 7, 1), lam("rock7", () => ({ map: rockTex() })), atS(X0 - 24 + 48 * hr(i, 13), 0.1, -30 + 34 * hr(i, 14), 1.2, 0.7, 1, hr(i, 15) * 6));
    b.build(G, true);
    // the trees that tear loose
    spots.forEach(([x, z, s], i) => {
      const g = this.mkTree(s * 1.05, i + 1);
      this.addFl("forest", g, [X0 + x, 3.0 * s * 1.05 - 0.05, z], 14.0 + 0.8 * hr(i, 16), [(hr(i, 17) - 0.5) * 2.4, 1.6 + 2.0 * hr(i, 18), (hr(i, 19) - 0.5) * 2.0], [(hr(i, 20) - 0.5) * 0.9, (hr(i, 21) - 0.5) * 0.9, (hr(i, 22) - 0.5) * 1.1]);
    });
    // soil clods, stones and leaves: the reverse rain
    for (let i = 0; i < 70; i++) this.addFl("forest", this.mkClump(0.12 + 0.35 * hr(i, 31), i + 3), [X0 - 20 + 40 * hr(i, 32), 0.1, -28 + 40 * hr(i, 33)], 14.6 + 2.0 * hr(i, 34), [(hr(i, 35) - 0.5) * 2, 2.6 + 4.6 * hr(i, 36), (hr(i, 37) - 0.5) * 2], [(hr(i, 38) - 0.5) * 6, (hr(i, 39) - 0.5) * 6, (hr(i, 40) - 0.5) * 6]);
    for (let i = 0; i < 60; i++) this.addFl("forest", this.mkRock(0.1 + 0.4 * hr(i, 41), i + 11), [X0 - 22 + 44 * hr(i, 42), 0.15, -28 + 40 * hr(i, 43)], 15.0 + 2.0 * hr(i, 44), [(hr(i, 45) - 0.5) * 2, 2.2 + 4.2 * hr(i, 46), (hr(i, 47) - 0.5) * 2], [(hr(i, 48) - 0.5) * 5, (hr(i, 49) - 0.5) * 5, (hr(i, 50) - 0.5) * 5]);
    for (let i = 0; i < 90; i++) this.addFl("forest", this.mkLeaf(["#6fae44", "#8fc050", "#d8a030", "#c8632a", "#5a9a40"][i % 5]), [X0 - 20 + 40 * hr(i, 51), 0.1 + 6 * hr(i, 52), -26 + 36 * hr(i, 53)], 14.0 + 3.0 * hr(i, 54), [(hr(i, 55) - 0.5) * 2.4, 2.0 + 3.0 * hr(i, 56), (hr(i, 57) - 0.5) * 2.4], [(hr(i, 58) - 0.5) * 8, (hr(i, 59) - 0.5) * 8, (hr(i, 60) - 0.5) * 8]);
  }

  // ---------------- glass tower ----------------
  private towerG = new THREE.Group();
  private buildTower() {
    const G = this.grp.tower, X0 = PX.tower, b = new Batch();
    const walk = lam("walk4", () => ({ map: SC.walkTex() })), grass = lam("grass7", () => ({ map: grassHD() }));
    B(b, walk, X0 - 200, -1, -80, X0 + 200, 0, 70, 4); B(b, grass, X0 - 40, 0, 26, X0 - 8, 0.05, 44, 8); B(b, grass, X0 + 8, 0, 26, X0 + 40, 0.05, 44, 8);
    const gl = lam("towerGlass", () => ({ map: SC.facadeTex("fGlassB", { wall: "#35597f", trim: "#2a3446", glass: "#4f86b8", cols: 4, rows: 4, style: "glass", lit: 0.22 }) }));
    const sideA = this.facades[0].mat, sideB = this.facades[3].mat;
    B(b, sideA, X0 - 66, 0, -26, X0 - 24, 52, -14, 12); B(b, sideB, X0 + 24, 0, -30, X0 + 70, 66, -14, 12); B(b, this.facades[1].mat, X0 - 120, 0, -40, X0 - 70, 90, -14, 12); B(b, this.facades[5].mat, X0 + 74, 0, -40, X0 + 124, 110, -14, 12);
    const trim = lam("trimT", () => ({ color: "#d9dde6" })), dark = lam("darkT", () => ({ color: "#1c2a40" }));
    for (const [x0, x1, h, d] of [[-66, -24, 52, 12], [24, 70, 66, 16]] as const) B(b, trim, X0 + x0 - 0.3, h, -26, X0 + x1 + 0.3, h + 1.0, -14 + 0.3, 0);
    // planters and lamps
    for (let i = 0; i < 12; i++) { const x = X0 - 55 + 10 * i; B(b, lam("planter7", () => ({ color: "#6a6a72" })), x - 1, 0, 18, x + 1, 0.8, 20, 0); b.add(new THREE.IcosahedronGeometry(1.1, 1), lam("bush7", () => ({ map: SC.leafTex() })), atS(x, 1.5, 19, 1, 0.9, 1)); }
    for (let i = 0; i < 10; i++) { const x = X0 - 45 + 10 * i; cyl(b, dark, x, 3.6, 12, 0.08, 7.2, 0, 0, 8, 0.11); b.add(new THREE.SphereGeometry(0.3, 10, 8), lam("lampbulb", () => ({ color: "#fff2c8" })), at(x, 7.3, 12)); }
    b.build(G, true);
    const tg = this.towerG; tg.position.set(X0, 0, -14); G.add(tg);
    const tb = new Batch();
    B(tb, gl, -16, 0, -8, 16, 82, 0, 12);
    B(tb, trim, -16.4, 82, -8.2, 16.4, 83.4, 0.2, 0); B(tb, dark, -16.2, 0, -0.1, 16.2, 5.2, 0.5, 0);
    for (let i = -2; i <= 2; i++) B(tb, lam("mull7", () => ({ color: "#c8d0dc" })), i * 6.4 - 0.08, 5.2, -0.1, i * 6.4 + 0.08, 82, 0.1);
    cyl(tb, trim, 0, 91, -4, 0.16, 16, 0, 0, 8, 0.4);
    tb.build(tg, true);
    // floating street stuff: benches, bins, planters, bags, papers (gravity goes off at 18.6)
    for (let i = 0; i < 8; i++) this.addFl("tower", this.mkBench(), [X0 - 30 + 60 * hr(i, 71), 0, 8 + 14 * hr(i, 72)], 18.7 + 0.7 * hr(i, 73), [(hr(i, 74) - 0.5), 1.4 + 1.2 * hr(i, 75), (hr(i, 76) - 0.5)], [(hr(i, 77) - 0.5) * 2, (hr(i, 78) - 0.5) * 2, (hr(i, 79) - 0.5) * 2]);
    for (let i = 0; i < 8; i++) this.addFl("tower", this.mkBin(), [X0 - 30 + 60 * hr(i, 81), 0, 8 + 14 * hr(i, 82)], 18.7 + 0.8 * hr(i, 83), [(hr(i, 84) - 0.5), 1.3 + 1.2 * hr(i, 85), (hr(i, 86) - 0.5)], [(hr(i, 87) - 0.5) * 2.4, (hr(i, 88) - 0.5) * 2.4, (hr(i, 89) - 0.5) * 2.4]);
    for (let i = 0; i < 40; i++) this.addFl("tower", this.mkBag(["#e2453c", "#f2c230", "#2f8ad0", "#3fb36a", "#f4efe0"][i % 5]), [X0 - 30 + 60 * hr(i, 91), 0.25, 2 + 22 * hr(i, 92)], 18.7 + 1.0 * hr(i, 93), [(hr(i, 94) - 0.5) * 1.4, 1.6 + 2.4 * hr(i, 95), (hr(i, 96) - 0.5) * 1.4], [(hr(i, 97) - 0.5) * 4, (hr(i, 98) - 0.5) * 4, (hr(i, 99) - 0.5) * 4]);
    for (let i = 0; i < 70; i++) this.addFl("tower", this.mkPaper(i % 3 ? "#f6f2e6" : "#d8e4f0"), [X0 - 30 + 60 * hr(i, 101), 0.2, -4 + 30 * hr(i, 102)], 18.6 + 1.6 * hr(i, 103), [(hr(i, 104) - 0.5) * 2, 1.6 + 2.6 * hr(i, 105), (hr(i, 106) - 0.5) * 2], [(hr(i, 107) - 0.5) * 7, (hr(i, 108) - 0.5) * 7, (hr(i, 109) - 0.5) * 7]);
  }
  private towerUpdate(t: number) {
    const env = smooth((t - 19.0) / 1.0) * (1 - 0.0), a = env * (1 + 1.4 * smooth((t - 20.4) / 0.6));
    this.towerG.rotation.set(0.0016 * a * Math.sin(t * 9.3), 0, 0.0032 * a * Math.sin(t * 7.1 + 1));
  }

  // ---------------- New York ----------------
  private panels: { m: THREE.Mesh; p0: V3; tt: number; v: V3; w: V3 }[] = [];
  private busG!: THREE.Object3D;
  private buildNyc() {
    const G = this.grp.nyc, X0 = PX.nyc, b = new Batch(), glow = new Batch();
    const walk = lam("walk4", () => ({ map: SC.walkTex() })), curb = lam("curb7", () => ({ color: "#8c8a90" })), fill = lam("fill7", () => ({ color: "#5a5660" }));
    B(b, this.asphMatLam(), X0 - 260, -0.4, -8.6, X0 + 260, 0, 8.3, 8); B(b, walk, X0 - 260, -0.4, 8.3, X0 + 260, 0.16, 15, 4); B(b, curb, X0 - 260, 0, 8.1, X0 + 260, 0.16, 8.4); B(b, fill, X0 - 300, -0.8, -300, X0 + 300, -0.41, 300);
    // south row (street side) and north row (skyline), tower gap on the north side where the hero tower stands
    let bi = 40;
    for (const side of [1, -1]) {
      let x = X0 - 180;
      while (x < X0 + 210) {
        if (side < 0 && x + 20 > X0 - 4 && x < X0 + 30) { x = X0 + 31; continue; }
        const w = 3 * (6 + Math.floor(hr(bi, 3) * 4)), n = 8 + Math.floor(hr(bi, 9) * 22);
        this.building(b, glow, x, x + w, (side > 0 ? 15 : -9.0), 18, n, side, bi, false);
        bi++; x += w + (hr(bi, 2) < 0.2 ? 3 : 0);
      }
    }
    // the skyscraper: dark core set back, a glass skin of loose panels (they get ripped off), a full-height skin above
    const CZ = -11.2, PZ = -8.75, core = lam("core7", () => ({ map: coreTex() }));
    B(b, core, X0 - 3, 0, CZ - 30, X0 + 29, 150, CZ, 12);
    for (let j = 0; j < 12; j++) B(b, lam("slab7", () => ({ color: "#8f8f94" })), X0 - 3, 3.55 + 3.75 * j, CZ, X0 + 29, 3.75 + 3.75 * j, PZ - 0.2);
    const topM = lam("nycTop", () => ({ map: panelTex(0) }));
    B(b, topM, X0 - 3, 45, PZ - 0.3, X0 + 29, 150, PZ + 0.0, 4);
    for (let i = 0; i < 12; i++) B(b, lam("fin7", () => ({ color: "#c8d0dc" })), X0 - 3 + 2.7 * i, 45, PZ - 0.1, X0 - 3 + 2.7 * i + 0.1, 150, PZ + 0.1);
    b.build(G, true); glow.build(G, false);
    G.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.Material).type === "MeshBasicMaterial") m.layers.set(NOINK); });
    const bus = this.mkBus(); G.add(bus); this.busG = bus;
    for (let i = 0; i < 8; i++) for (let j = 0; j < 12; j++) {
      const x = X0 - 3 + 2 + 4 * i, y = 1.9 + 3.75 * j, k = (i + j) % 3;
      const m = new THREE.Mesh(new THREE.BoxGeometry(4, 3.7, 0.3), new THREE.MeshLambertMaterial({ map: panelTex(k) }));
      m.castShadow = true; m.position.set(x, y, PZ); G.add(m); m.rotation.order = "YXZ";
      const tx = 23 + (x - 5.7 - (X0 + BUS.x0)) / BUS.v, tt = tx + 0.12 * Math.abs(j - 2) + 0.25 * hr(i * 12 + j, 3);
      this.panels.push({ m, p0: [x, y, PZ], tt, v: [6 + 10 * hr(i * 12 + j, 4), 2 + 5 * hr(i * 12 + j, 5) + 0.35 * j, 5 + 9 * hr(i * 12 + j, 6)], w: [(hr(i * 12 + j, 7) - 0.5) * 2.4, (hr(i * 12 + j, 8) - 0.5) * 2.4, (hr(i * 12 + j, 9) - 0.5) * 3] });
    }
    // street life that floats once gravity is gone (22.6 s)
    const tc = ["#f2c230", "#f2c230", "#f2c230", "#2f6fb0", "#c0392b", "#e8e0d0", "#1f1f26", "#8a4a9a"];
    for (let i = 0; i < 26; i++) {
      const g = this.mkCar(tc[i % tc.length], i % 7 === 3 ? "van" : i % 4 === 0 ? "sedan" : "taxi", "n" + i), z = [-5.2, -2.4, 2.9, 5.4][i % 4];
      this.addFl("nyc", g, [X0 - 60 + 120 * hr(i, 11), 0.8, z], 22.7 + 0.9 * hr(i, 12), [(hr(i, 13) - 0.5) * 3, 1.8 + 2.8 * hr(i, 14), (hr(i, 15) - 0.5) * 2], [(hr(i, 16) - 0.5) * 2, (hr(i, 17) - 0.5) * 2.4, (hr(i, 18) - 0.5) * 2], [0, i % 2 ? Math.PI : 0, 0]);
    }
    for (let i = 0; i < 60; i++) this.addFl("nyc", this.mkBag(["#e2453c", "#f2c230", "#2f8ad0", "#3fb36a", "#f4efe0", "#ff7ab8"][i % 6]), [X0 - 70 + 140 * hr(i, 21), 0.25, (hr(i, 22) < 0.5 ? 1 : -1) * (hr(i, 23) * 6 + 9) * 0.8 + (hr(i, 24) - 0.5) * 6], 22.7 + 1.2 * hr(i, 25), [(hr(i, 26) - 0.5) * 1.6, 1.6 + 2.6 * hr(i, 27), (hr(i, 28) - 0.5) * 1.6], [(hr(i, 29) - 0.5) * 4, (hr(i, 30) - 0.5) * 4, (hr(i, 31) - 0.5) * 4]);
    for (let i = 0; i < 80; i++) this.addFl("nyc", this.mkPaper(i % 3 ? "#f6f2e6" : "#e8d8a8"), [X0 - 70 + 140 * hr(i, 41), 0.1, (hr(i, 42) - 0.5) * 24], 22.6 + 1.6 * hr(i, 43), [(hr(i, 44) - 0.5) * 2, 1.8 + 2.6 * hr(i, 45), (hr(i, 46) - 0.5) * 2], [(hr(i, 47) - 0.5) * 7, (hr(i, 48) - 0.5) * 7, (hr(i, 49) - 0.5) * 7]);
    for (let i = 0; i < 12; i++) this.addFl("nyc", this.mkBin(), [X0 - 60 + 120 * hr(i, 51), 0, (i % 2 ? 1 : -1) * 9.6], 22.8 + 0.8 * hr(i, 52), [(hr(i, 53) - 0.5), 1.2 + 1.0 * hr(i, 54), 0], [(hr(i, 55) - 0.5) * 2, 0, (hr(i, 56) - 0.5) * 2]);
    // desks, chairs and papers of the office behind the facade, loosed when the skin goes
    for (let i = 0; i < 34; i++) { const g = i % 3 ? this.mkChair(["#e2453c", "#2f8ad0", "#f2c230"][i % 3]) : this.mkBench(); const x = X0 - 1 + 28 * hr(i, 61), y = 4 + 3.75 * Math.floor(hr(i, 62) * 6);
      this.addFl("nyc", g, [x, y, -10.0], 23.0 + (x - X0 + 70) / BUS.v + 0.4 * hr(i, 63), [(hr(i, 64) - 0.3) * 8, 1.5 + 3 * hr(i, 65), 3 + 6 * hr(i, 66)], [(hr(i, 67) - 0.5) * 4, (hr(i, 68) - 0.5) * 4, (hr(i, 69) - 0.5) * 4]); }
  }
  private asphMatLam() { return this.asphMat; }
  private nycUpdate(t: number) {
    const bx = busX(t), u = smooth((t - 22.7) / 2.0), by = 1.3 + (BUS.y0 - 1.3) * u + 0.1 * Math.sin(t * 2);
    this.busG.visible = t > 22.6 && bx < PX.nyc + 330;
    this.busG.position.set(bx, by, BUS.z); this.busG.rotation.set(0, 0, 0.04 * Math.sin(t * 1.7) * u + 0.0);
    for (const p of this.panels) {
      const l = t < p.tt ? 0 : lift(t, p.tt) + 0.0, d = Math.max(0, t - p.tt), rat = t < p.tt && t > p.tt - 0.3 ? 0.03 * Math.sin(t * 90) : 0;
      p.m.position.set(p.p0[0] + p.v[0] * (l + 0.8 * d), p.p0[1] + p.v[1] * l + rat, p.p0[2] + p.v[2] * l);
      p.m.rotation.set(p.w[0] * l, p.w[1] * l, p.w[2] * l);
    }
  }

  // ---------------- the swarm in the sky ----------------
  private clouds3: THREE.Mesh[] = [];
  private buildSwarm() {
    const G = this.grp.sky, X0 = PX.sky;
    const gnd = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshLambertMaterial({ map: rep(aerialTex(), 5, 5) })); gnd.rotation.x = -Math.PI / 2; gnd.position.set(X0, -1, 0); G.add(gnd);
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.5), new THREE.MeshBasicMaterial({ map: cloudHD(1 + (i % 4), CLOUD_GOLD), transparent: true, depthWrite: false, fog: false }));
      m.layers.set(NOINK); m.renderOrder = -4; const w = 90 + 160 * hr(i, 6); m.scale.set(w, w * 0.5, 1); m.position.set(X0 + (hr(i, 1) - 0.5) * 480, 20 + 240 * hr(i, 2), -140 + 180 * hr(i, 3) - 60); G.add(m); this.clouds3.push(m);
    }
    const cols = ["#c0392b", "#2f6fb0", "#e8e0d0", "#3a3f4a", "#d8a030", "#2c8a60", "#8a4a9a", "#b8bcc8", "#e2705a", "#1f1f26"];
    let n = 0;
    const put = (g: THREE.Object3D, spread: number, yLo: number, yHi: number, up: number, spin: number) => {
      n++; const a = hr(n, 1) * 6.283, rr = spread * Math.sqrt(hr(n, 2));
      this.addFl("sky", g, [X0 + Math.cos(a) * rr, yLo + (yHi - yLo) * hr(n, 3), Math.sin(a) * rr * 0.7], 0, [(hr(n, 4) - 0.5) * 1.6, up * (0.7 + 0.6 * hr(n, 5)), (hr(n, 6) - 0.5) * 1.6], [(hr(n, 7) - 0.5) * spin, (hr(n, 8) - 0.5) * spin, (hr(n, 9) - 0.5) * spin], [hr(n, 10) * 6, hr(n, 11) * 6, hr(n, 12) * 6], true);
    };
    for (let i = 0; i < 22; i++) put(this.mkCar(i % 3 ? cols[i % cols.length] : "#f2c230", i % 5 === 0 ? "van" : i % 3 === 0 ? "taxi" : "sedan", "s" + i), 48, 35, 150, 3.4, 0.9);
    for (let i = 0; i < 56; i++) put(this.mkBag(["#e2453c", "#f2c230", "#2f8ad0", "#3fb36a", "#f4efe0", "#ff7ab8"][i % 6]), 40, 30, 150, 3.0, 2.0);
    for (let i = 0; i < 14; i++) put(this.mkTree(0.9 + 0.5 * hr(i, 3), i + 5), 50, 40, 150, 3.2, 0.6);
    for (let i = 0; i < 40; i++) put(this.mkRock(0.2 + 0.7 * hr(i, 4), i + 30), 46, 30, 150, 3.4, 1.4);
    for (let i = 0; i < 46; i++) put(this.mkClump(0.18 + 0.4 * hr(i, 5), i + 60), 46, 30, 150, 3.5, 1.6);
    for (let i = 0; i < 12; i++) put(this.mkBench(), 40, 35, 140, 3.0, 1.2);
    for (let i = 0; i < 12; i++) put(this.mkBin(), 40, 35, 140, 3.0, 1.2);
    for (let i = 0; i < 14; i++) put(this.mkUmbrella(i % 2 ? "#e2453c" : "#2f8ad0", "#f4efe0"), 44, 35, 150, 3.2, 1.4);
    for (let i = 0; i < 90; i++) put(this.mkPaper(i % 3 ? "#f6f2e6" : "#e8d8a8"), 46, 30, 150, 3.0, 5);
    for (let i = 0; i < 90; i++) put(this.mkLeaf(["#6fae44", "#8fc050", "#d8a030", "#c8632a"][i % 4]), 46, 30, 150, 3.0, 5);
    for (let i = 0; i < 18; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(4, 3.7, 0.3), new THREE.MeshLambertMaterial({ map: panelTex(i % 3) })); m.castShadow = true; const g = new THREE.Group(); g.add(m); put(g, 44, 40, 150, 3.0, 0.9); }
    for (let i = 0; i < 10; i++) { const m = this.mkWaterSphere(1.2 + 3.6 * hr(i, 7)); const g = new THREE.Group(); g.add(m); m.scale.multiplyScalar(1); put(g, 44, 40, 150, 3.2, 0.3); }
    const bus = this.mkBus(); put(bus, 10, 78, 82, 3.4, 0.6);
  }
  private skyUpdate(cam: THREE.PerspectiveCamera) {
    for (const m of this.clouds3) m.quaternion.copy(cam.quaternion);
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
    const t = f / FPS, s = ALL[id - 1], L = LIGHTS[s.light], place = s.place;
    const c = camAt(id, f);
    cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll);
    cam.fov = c.fov; cam.near = 0.05; cam.far = 3000; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look);
    cam.layers.enable(NOINK);
    const ln = s.light as LName, sunDir = this.shotSun(id, s, L), kd = s.light === "day" ? 1 : 0, isSky = place === "sky";
    for (const k of Object.keys(this.grp) as Place[]) this.grp[k].visible = k === place;
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    this.sun.castShadow = !isSky;
    const dist = cam.position.distanceTo(focus), Rr = THREE.MathUtils.clamp(dist * 1.15 + 7, 14, 70);
    this.sun.position.copy(focus).addScaledVector(sunDir, 300); this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera; sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 10; sc.far = 700; sc.updateProjectionMatrix();
    this.sun.shadow.bias = L.bias; this.sun.shadow.normalBias = L.normalBias * (Rr / 12);
    const mx = (a: number[], b: number[]) => a.map((v, i) => v + (b[i] - v) * kd);
    const MOODS: Record<string, [number[], number[], number[]]> = {
      golden: [[1.5, 1.12, 0.82], [0.33, 0.32, 0.52], [1.0, 0.9, 0.84]],
      day: [[1.42, 1.38, 1.28], [0.4, 0.4, 0.52], [1.0, 0.97, 0.95]],
    };
    const m0 = MOODS.golden, lit = mx(m0[0], MOODS.day[0]), shade = mx(m0[1], MOODS.day[1]), ct = mx(m0[2], MOODS.day[2]);
    TONE.uLitCol.value.set(lit[0], lit[1], lit[2]); TONE.uShadeCol.value.set(shade[0], shade[1], shade[2]); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(...LOOK.golden.bounce); TONE.uSat.value = LOOK.golden.sat;
    WARM.uLitCol.value.set(...(mx([1.6, 1.12, 0.68], [1.36, 1.3, 1.18]) as C3)); WARM.uShadeCol.value.set(...(mx([0.6, 0.42, 0.33], [0.5, 0.46, 0.43]) as C3));
    WARM.uShadeLift.value.set(...(mx([0.1, 0.06, 0.035], [0.08, 0.07, 0.06]) as C3)); WARM.uSheen.value.set(...(mx([0.36, 0.23, 0.1], [0.12, 0.11, 0.1]) as C3));
    CHAR.uCharTint.value.set(ct[0], ct[1], ct[2]); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);
    this.fog.color.set(kd ? "#c2d4ec" : "#e2a888"); this.fog.near = isSky ? 140 : kd ? 90 : 80; this.fog.far = isSky ? 1100 : kd ? 600 : 620;
    scene.fog = this.fog; scene.background = this.fog.color;
    this.skyMat.map = this.skyGold;
    this.sky.position.copy(cam.position); this.skyMat.color.setScalar(1);
    this.skyDaySph.position.copy(cam.position); this.skyDayMat.opacity = kd; this.skyDaySph.visible = kd > 0.002;
    const sp = cam.position.clone().addScaledVector(sunDir, 420), showSun = !kd && sunDir.dot(new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 2).negate()) > 0.2;
    for (const [m, sz] of [[this.sunCore, 70], [this.sunHalo, 330]] as const) { m.visible = showSun; (m.material as THREE.MeshBasicMaterial).opacity = 1; m.position.copy(sp); m.quaternion.copy(cam.quaternion); m.scale.set(sz, sz, 1); }
    const fwd = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 2).negate(); fwd.y = 0; fwd.normalize();
    const rgt = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const placeCloud = (m: THREE.Mesh, i: number, s2: number, low: number) => {
      const az = (-0.62 + 1.24 * hr(i, 4 + s2)) + 0.004 * t, el = low + 0.34 * hr(i, 5 + s2), d = 380;
      m.position.copy(cam.position).addScaledVector(fwd, d * Math.cos(az)).addScaledVector(rgt, d * Math.sin(az)); m.position.y = cam.position.y + Math.tan(el) * d * 0.6 + 18;
      m.quaternion.copy(cam.quaternion); const w = 170 + 150 * hr(i, 6 + s2); m.scale.set(w, w * 0.5, 1);
    };
    this.clouds.forEach((m, i) => { m.visible = !isSky && !kd; placeCloud(m, i, 0, 0.05); });
    this.dayClouds.forEach((m, i) => { m.visible = !isSky && !!kd; placeCloud(m, i, 9, 0.1); (m.material as THREE.MeshBasicMaterial).opacity = 1; });
    // asphalt of the avenue
    this.asphMat.map!.repeat.set(1, 1); this.asphMat.map!.offset.set(0, 0);
    // ---- the floating world
    this.flUpdate(t, place);
    this.waterMat.uniforms.uSun.value.copy(sunDir); this.waterMat.uniforms.uT.value = t;
    if (place === "coast") this.coastUpdate(t);
    else if (place === "tower") this.towerUpdate(t);
    else if (place === "nyc") this.nycUpdate(t);
    else if (isSky) this.skyUpdate(cam);
    void ln;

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
      a.mesh.castShadow = L.actorShadow && place !== "sky";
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
