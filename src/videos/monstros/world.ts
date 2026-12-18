// The whole place as one three.js scene: an open-top office (dollhouse walls, desks, manager's glass office with a sofa,
// coffee corner, exit door) and, 120 m away, the street with the office building. update(id, f, camera) poses sky, light,
// shot camera and the cast for shot `id` at frame f (pure function of id + f). Skill engine: two-tone shade, cardShade, ink.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { staticFile } from "remotion";
import { Batch, boxGeo, V, lam, Kit, kitClone, prop } from "./build";
import { ctex, grassHD, cloudHD, beam, planks, rng } from "./paint";
import { LIGHTS, LOOK, LightPreset } from "./lights";
import { TONE, CHAR, untone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage, SEATS } from "./cast";
import { FPS, SHOTS, camAt, ShotDef, V3, FOREGROUND, X0, OFFICE } from "./story";

const KENNEY = ["tree_oak", "tree_default", "tree_detailed", "tree_fat", "tree_cone", "tree-high-round", "tree", "plant_bushLarge", "plant_bushDetailed",
  "plant_bush", "hedge", "flower_redA", "flower_yellowA", "flower_purpleA", "lantern", "stall-bench", "banner-red", "banner-green", "cart"];
let kitP: Promise<Kit> | null = null;
export const loadKit = () => {
  if (!kitP) {
    const loader = new GLTFLoader();
    kitP = Promise.all(KENNEY.map((n) => loader.loadAsync(staticFile(`bridge/kenney/${n}.glb`)).then((g) => [n, g.scene] as const).catch(() => { console.log("kenney model missing: " + n); return [n, null] as const; })))
      .then((list) => Object.fromEntries(list.filter((e) => e[1]).map(([n, s]) => [n, s!])) as Kit);
  }
  return kitP;
};

const discTex = () => ctex("sunDisc", 128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 58, 64, 64, 64); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
});
const haloTex = () => ctex("sunHalo", 256, 256, (g) => {
  const im = g.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const u = Math.hypot(x - 127.5, y - 127.5) / 128;
    const a = (0.55 * Math.exp(-((u / 0.25) ** 2)) + 0.35 * Math.exp(-((u / 0.6) ** 2))) * (1 - Math.min(1, Math.max(0, (u - 0.8) / 0.2)));
    const i = (y * 256 + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = Math.round(255 * Math.min(1, a));
  }
  g.putImageData(im, 0, 0);
});

// ---------------- painted textures (our own) ----------------
const carpetTex = () => ctex("carpet", 512, 512, (g, r) => {
  g.fillStyle = "#7a89a3"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,255,255,.07)" : "rgba(30,40,70,.08)"; g.fillRect(r() * 512, r() * 512, 3, 3); }
  g.strokeStyle = "rgba(40,50,80,.35)"; g.lineWidth = 3;
  for (let k = 0; k <= 512; k += 256) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 512); g.moveTo(0, k); g.lineTo(512, k); g.stroke(); }
});
const wallTex = () => ctex("wallpaint", 256, 256, (g, r) => {
  g.fillStyle = "#eadfc6"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 500; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,255,255,.12)" : "rgba(120,100,60,.05)"; g.fillRect(r() * 256, r() * 256, 5, 5); }
});
/** a wall of tall windows: 100 px per metre, sky glass with clouds, dark frames */
const windowWall = (key: string, wm: number, hm: number, step: number, pane: number) => ctex(key, wm * 100, hm * 100, (g, r) => {
  g.fillStyle = "#eadfc6"; g.fillRect(0, 0, wm * 100, hm * 100);
  for (let x = step / 2; x < wm; x += step) {
    const x0 = (x - pane / 2) * 100, w = pane * 100, y0 = 0.8 * 100, h = (hm - 1.0 - 0.7) * 100;
    const gr = g.createLinearGradient(0, y0, 0, y0 + h); gr.addColorStop(0, "#6aa5e6"); gr.addColorStop(1, "#cfe4f6");
    g.fillStyle = gr; g.fillRect(x0, y0, w, h);
    g.fillStyle = "rgba(255,255,255,.75)";
    for (let c = 0; c < 3; c++) { g.beginPath(); g.ellipse(x0 + w * (0.2 + 0.3 * c) + r() * 20, y0 + h * (0.3 + 0.2 * r()), 38 + r() * 18, 14 + r() * 6, 0, 0, 7); g.fill(); }
    g.strokeStyle = "#3b4352"; g.lineWidth = 9; g.strokeRect(x0, y0, w, h);
    g.lineWidth = 6; g.beginPath(); g.moveTo(x0 + w / 2, y0); g.lineTo(x0 + w / 2, y0 + h); g.moveTo(x0, y0 + h * 0.55); g.lineTo(x0 + w, y0 + h * 0.55); g.stroke();
    g.fillStyle = "#f6f1e4"; g.fillRect(x0 - 12, y0 + h, w + 24, 12);
  }
});
const facadeTex = () => ctex("facade_office", 1900, 1240, (g, r) => {
  g.fillStyle = "#dcc59e"; g.fillRect(0, 0, 1900, 1240);
  for (let i = 0; i < 2500; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,255,255,.08)" : "rgba(110,80,40,.06)"; g.fillRect(r() * 1900, r() * 1240, 6, 6); }
  g.fillStyle = "#c8ac80"; for (const y of [240, 520, 800, 1080]) g.fillRect(0, y, 1900, 14);
  const cols = [-6.8, -3.4, 0, 3.4, 6.8], rows = [3.6, 6.4, 9.2];
  for (const ry of rows) for (const cx of cols) {
    const x0 = 950 + cx * 100 - 105, y0 = (12.4 - ry) * 100 - 90, w = 210, h = 180;
    const gr = g.createLinearGradient(0, y0, 0, y0 + h); gr.addColorStop(0, "#3f5a6a"); gr.addColorStop(1, "#ffcf7a");
    g.fillStyle = "#f0e6d0"; g.fillRect(x0 - 14, y0 - 14, w + 28, h + 28);
    g.fillStyle = gr; g.fillRect(x0, y0, w, h);
    g.strokeStyle = "#5a4636"; g.lineWidth = 8; g.strokeRect(x0, y0, w, h);
    g.beginPath(); g.moveTo(x0 + w / 2, y0); g.lineTo(x0 + w / 2, y0 + h); g.stroke();
    g.fillStyle = "#b99a6e"; g.fillRect(x0 - 22, y0 + h + 14, w + 44, 14);
  }
  g.fillStyle = "#5a3b2a"; g.fillRect(950 - 90, 1240 - 230, 180, 230);
  g.fillStyle = "#8fc3d8"; g.fillRect(950 - 70, 1240 - 210, 140, 130);
});
const asphalt = () => ctex("asphalt", 256, 256, (g, r) => {
  g.fillStyle = "#5d5f68"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,255,255,.07)" : "rgba(0,0,0,.09)"; g.fillRect(r() * 256, r() * 256, 3, 3); }
});
const paving = () => ctex("paving", 256, 256, (g, r) => {
  g.fillStyle = "#cfc5b2"; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = "rgba(90,80,70,.5)"; g.lineWidth = 3;
  for (let k = 0; k <= 256; k += 64) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 256); g.moveTo(0, k); g.lineTo(256, k); g.stroke(); }
  for (let i = 0; i < 400; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,255,255,.1)" : "rgba(0,0,0,.05)"; g.fillRect(r() * 256, r() * 256, 4, 4); }
});

const rep = (t: THREE.Texture, x: number, y: number) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(x, y); t.needsUpdate = true; return t; };
const quadUp = (x0: number, x1: number, z0: number, z1: number, u: number, v: number, y = 0) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z1, x1, y, z0, x0, y, z0], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  return g;
};
/** vertical quad, front facing the direction n ("+z" | "-z" | "+x" | "-x"), spanning a..b along the wall and y0..y1 */
const wallFace = (n: "+z" | "-z" | "+x" | "-x", c: number, a: number, b: number, y0: number, y1: number) => {
  const g = new THREE.BufferGeometry();
  let p: number[], nm: number[];
  if (n === "+z") { p = [a, y0, c, b, y0, c, b, y1, c, a, y0, c, b, y1, c, a, y1, c]; nm = [0, 0, 1]; }
  else if (n === "-z") { p = [b, y0, c, a, y0, c, a, y1, c, b, y0, c, a, y1, c, b, y1, c]; nm = [0, 0, -1]; }
  else if (n === "+x") { p = [c, y0, b, c, y0, a, c, y1, a, c, y0, b, c, y1, a, c, y1, b]; nm = [1, 0, 0]; }
  else { p = [c, y0, a, c, y0, b, c, y1, b, c, y0, a, c, y1, b, c, y1, a]; nm = [-1, 0, 0]; }
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([...nm, ...nm, ...nm, ...nm, ...nm, ...nm], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
  return g;
};
const SUN_SHOT: Record<number, { az?: number; el?: number }> = { 2: { az: 160, el: 62 }, 5: { az: 160, el: 62 }, 15: { az: 60, el: 14 }, 16: { az: 75, el: 13 } };

export class World {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight; private fill: THREE.DirectionalLight;
  private sky: THREE.Mesh; private skyMat: THREE.ShaderMaterial;
  private fog = new THREE.Fog("#bccbec", 25, 420);
  private sunDisc: THREE.Sprite; private sunHalo: THREE.Sprite;
  private sunCache = new Map<number, THREE.Vector3>();
  private cloudMaps: Record<"day" | "golden", THREE.Texture[]>;
  private clouds: THREE.Mesh[] = [];
  private fgs: { o: THREE.Object3D; a: number; b: number }[] = [];
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();

  constructor(kit: Kit) {
    const R = this.root;
    // ---- sky + light ----
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: { c0: { value: new THREE.Color() }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() },
        c3: { value: new THREE.Color() }, c4: { value: new THREE.Color() }, e: { value: new THREE.Vector4() } },
      vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform vec3 c0, c1, c2, c3, c4; uniform vec4 e; varying vec3 vP;
        void main(){ float el = asin(clamp(normalize(vP).y, -1.0, 1.0));
          vec3 c = mix(c0, c1, smoothstep(0.0, e.x, el));
          c = mix(c, c2, smoothstep(e.x, e.y, el));
          c = mix(c, c3, smoothstep(e.y, e.z, el));
          c = mix(c, c4, smoothstep(e.z, e.w, el));
          gl_FragColor = vec4(c, 1.0); }`,
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1100, 48, 24), this.skyMat);
    this.sky.renderOrder = -1; this.sky.frustumCulled = false; this.sky.layers.set(NOINK);
    R.add(this.sky);
    this.sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: discTex(), color: new THREE.Color(6.0, 4.4, 2.4), fog: false, depthWrite: false }));
    this.sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: new THREE.Color(1, 1, 1), fog: false, depthWrite: false, depthTest: true, transparent: true, blending: THREE.AdditiveBlending }));
    this.sunDisc.renderOrder = -0.5; this.sunHalo.renderOrder = 5;
    for (const m of [this.sunDisc, this.sunHalo]) { m.frustumCulled = false; m.layers.set(NOINK); R.add(m); }
    this.hemi = new THREE.HemisphereLight("#cfe6ff", "#6c5c8c", 1.1);
    this.sun = new THREE.DirectionalLight("#fff0d6", 2.6);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(4096, 4096);
    this.fill = new THREE.DirectionalLight("#9fb8ff", 0.35);
    R.add(this.hemi, this.sun, this.sun.target, this.fill, this.fill.target);
    this.cloudMaps = { day: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.day.cloud)), golden: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.golden.cloud)) };
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3, d = 620 + (i % 3) * 60;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.cloudMaps.day[i % 4], color: new THREE.Color(1.1, 1.1, 1.1), transparent: true, depthWrite: false, fog: false }));
      const w = 130 + (i % 4) * 30;
      m.position.set(Math.cos(a) * d, 120 + (i % 4) * 38, Math.sin(a) * d); m.scale.set(w, w / 2, 1);
      m.layers.set(NOINK);
      this.clouds.push(m); R.add(m);
    }

    // ---- materials ----
    const M: Record<string, THREE.Material> = {};
    const col = (hex: string) => lam("c" + hex, () => ({ color: hex }));
    M.carpet = lam("carpet", () => ({ map: rep(carpetTex().clone(), 6, 5) }));
    M.wall = lam("wallpaint", () => ({ map: rep(wallTex().clone(), 6, 1) }));
    M.grass = lam("grassHD", () => ({ map: grassHD() }));
    M.wood = lam("wood", () => ({ map: beam() }));
    M.planks = lam("planks", () => ({ map: planks() }));
    M.paving = lam("paving", () => ({ map: rep(paving().clone(), 40, 10) }));
    M.asphalt = lam("asphalt", () => ({ map: rep(asphalt().clone(), 60, 14) }));
    const winMat = (key: string, w: number, h: number, step: number, pane: number) => lam(key, () => ({ map: windowWall(key, w, h, step, pane) }));
    const mWinBack = winMat("winBack", 18, 3.5, 3, 2.3), mWinSide = winMat("winSide", 16, 3.5, 3.2, 2.4);
    const screen = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.78, 1.15) });
    const doorGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.0, 1.3) });
    const b = new Batch();
    const O = OFFICE, W = O.x1 - O.x0, D = O.z1 - O.z0, H = O.h;
    const box = (m: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tile = 0) => b.add(boxGeo(V(x0, y0, z0), V(x1, y1, z1), tile, true), m);

    // ---- ground + floor + walls ----
    b.add(quadUp(-600, 600, -600, 600, 300, 300, -0.12), M.grass);
    box(M.carpet, O.x0, -0.1, O.z0, O.x1, 0, O.z1, 3);
    box(M.wall, O.x0 - 0.25, 0, O.z0 - 0.25, O.x1 + 0.25, H, O.z0, 3);                     // back
    box(M.wall, O.x0 - 0.25, 0, O.z1, O.x1 + 0.25, H, O.z1 + 0.25, 3);                      // front
    box(M.wall, O.x0 - 0.25, 0, O.z0, O.x0, H, O.z1, 3);                                    // left
    box(M.wall, O.x1, 0, O.z0, O.x1 + 0.25, H, O.z1, 3);                                    // right
    b.add(wallFace("+z", O.z0 + 0.02, O.x0, O.x1, 0, H), mWinBack);
    b.add(wallFace("-x", O.x1 - 0.02, O.z0, O.z1, 0, H), mWinSide);
    for (const [x0, z0, x1, z1] of [[O.x0, O.z0, O.x1, O.z0 + 0.12], [O.x0, O.z1 - 0.12, O.x1, O.z1], [O.x0, O.z0, O.x0 + 0.12, O.z1], [O.x1 - 0.12, O.z0, O.x1, O.z1]])
      box(col("#c9bda3"), x0, 0, z0, x1, 0.14, z1);
    // exit door on the left wall (z 2.6): frame + glowing glass
    box(col("#5a4636"), O.x0, 0, 1.55, O.x0 + 0.14, 2.45, 1.7); box(col("#5a4636"), O.x0, 0, 3.5, O.x0 + 0.14, 2.45, 3.65); box(col("#5a4636"), O.x0, 2.3, 1.55, O.x0 + 0.14, 2.45, 3.65);
    b.add(wallFace("+x", O.x0 + 0.145, 1.7, 3.5, 0, 2.3), doorGlow);
    // wall posters + banners (Kenney banners as painted cloth)
    for (const [x, c1] of [[-5.5, "#d9534f"], [-1.8, "#3f6fb5"], [2.0, "#e8c45a"], [5.6, "#4c8c4a"]] as const) { box(col(c1), x - 0.7, 1.35, O.z0 + 0.02, x + 0.7, 2.3, O.z0 + 0.06); box(col("#f4f1ea"), x - 0.55, 1.5, O.z0 + 0.06, x + 0.55, 2.15, O.z0 + 0.08); }

    // ---- desks, chairs, partitions ----
    const dark = col("#2a2f3a"), grey = col("#9aa3ad"), cream = col("#efe6d2"), mug = col("#e8e2d4");
    SEATS.forEach((s, i) => {
      const { x, z } = s; const ms = i === 1 ? -1 : 1;
      const mxr = (a: number, bb: number): [number, number] => (ms > 0 ? [x + a, x + bb] : [x - bb, x - a]);
      box(M.wood, x - 1.1, 0.7, z + 0.42, x + 1.1, 0.76, z + 1.3, 1);
      box(col("#8a6a4a"), x - 1.06, 0.0, z + 1.2, x + 1.06, 0.7, z + 1.26);
      box(col("#7a5c3e"), x + 0.45, 0.0, z + 0.45, x + 1.06, 0.7, z + 1.2);
      for (const dy of [0.12, 0.34, 0.56]) box(col("#a98660"), x + 0.5, dy, z + 1.26, x + 1.0, dy + 0.18, z + 1.285);
      box(dark, x + 0.72, 0.06 + 0.34, z + 1.285, x + 0.78, 0.09 + 0.34, z + 1.3);
      { const [a0, a1] = mxr(0.35, 0.95); box(dark, a0, 0.76, z + 0.9, a1, 0.78, z + 1.2); }  // monitor foot
      { const [a0, a1] = mxr(0.6, 0.7); box(dark, a0, 0.78, z + 1.0, a1, 1.0, z + 1.08); }
      { const [a0, a1] = mxr(0.3, 1.0); box(dark, a0, 0.98, z + 1.0, a1, 1.42, z + 1.07); }   // monitor back (faces the lens)
      box(grey, x - 0.45, 0.76, z + 0.8, x + 0.15, 0.785, z + 1.05);                            // keyboard
      box(mug, x - 0.8, 0.76, z + 0.85, x - 0.68, 0.86, z + 0.97);
      box(col(["#d9534f", "#3f6fb5", "#5d7a3a", "#b5653f"][i % 4]), x - 0.9, 0.76, z + 0.55, x - 0.5, 0.78, z + 0.8); // paper / folder
      box(col("#5a6a8a"), x - 0.26, 0.4, z - 0.26, x + 0.26, 0.46, z + 0.26);                    // chair seat
      box(col("#5a6a8a"), x - 0.26, 0.46, z - 0.32, x + 0.26, 0.98, z - 0.26);                   // chair back
      box(grey, x - 0.03, 0.0, z - 0.03, x + 0.03, 0.4, z + 0.03);
    });
    for (const [px, pz] of [[-4.75, -3.9], [-1.6, -7.4], [0.9, -7.4]] as const)
      box(col("#6f8fb0"), px - 0.04, 0, pz, px + 0.04, 1.3, pz + 1.7);
    // ---- manager's glass office (x -9..-4.8, z -9..-5.4): frame posts, rug, desk, sofa ----
    box(col("#f1e7cf"), -9, 2.4, -5.46, -4.8, 2.52, -5.4); box(col("#f1e7cf"), -4.86, 2.4, -9, -4.8, 2.52, -5.4);
    for (let x = -9; x <= -4.8; x += 1.4) box(col("#3b4352"), x, 0, -5.5, x + 0.07, 2.52, -5.4);
    for (let z = -9; z <= -5.4; z += 1.2) box(col("#3b4352"), -4.88, 0, z, -4.8, 2.52, z + 0.07);
    box(col("#8a3b46"), -8.6, 0, -8.3, -5.2, 0.015, -5.9);
    box(M.wood, -8.7, 0.7, -8.8, -6.9, 0.78, -7.9, 1); box(col("#7a5c3e"), -8.7, 0, -8.8, -6.9, 0.7, -7.9);
    box(col("#c0554a"), -8.3, 0, -7.8, -6.1, 0.46, -6.9); box(col("#cf6a5e"), -8.3, 0.46, -7.8, -6.1, 0.95, -7.5); // sofa
    box(col("#cf6a5e"), -8.45, 0, -7.8, -8.3, 0.7, -6.9); box(col("#cf6a5e"), -6.1, 0, -7.8, -5.95, 0.7, -6.9);
    // ---- coffee corner (right back) + cabinets ----
    box(col("#6a4a30"), 5.0, 0, -8.8, 8.6, 0.9, -8.0, 1); box(grey, 5.0, 0.9, -8.8, 8.6, 0.94, -8.0);
    box(dark, 5.6, 0.94, -8.7, 6.4, 1.6, -8.2); box(col("#d9534f"), 5.7, 1.2, -8.2, 6.0, 1.4, -8.17); box(mug, 7.0, 0.94, -8.5, 7.12, 1.04, -8.38);
    box(col("#6fb3d9"), 7.6, 0, -8.7, 8.2, 1.3, -8.2); box(col("#bfe3f3"), 7.65, 1.3, -8.65, 8.15, 1.7, -8.25);
    for (const x of [-0.2, 0.9]) box(col("#8f98a3"), x + 3.6, 0, -8.8, x + 4.4, 1.4, -8.2);
    box(col("#8f98a3"), 8.2, 0, -3.5, 8.9, 1.5, -2.2); box(col("#6f7a86"), 8.2, 0.6, -3.5, 8.22, 0.62, -2.2);
    // plants + lamps (Kenney props, recoloured / cartoonised by build.ts)
    for (const [x, z, h] of [[-8.3, 5.9, 1.5], [8.3, 5.9, 1.3], [8.2, -5.0, 1.6], [-4.4, -8.5, 1.5], [3.9, -1.7, 0.9], [-7.7, -1.0, 1.0], [1.2, -8.4, 1.1]] as const) {
      box(col("#b5653f"), x - 0.22, 0, z - 0.22, x + 0.22, 0.35, z + 0.22);
      prop(b, kit, "plant_bushLarge", x, 0.35, z, h);
    }
    for (const s of SEATS.slice(0, 6)) prop(b, kit, "lantern", s.x - 0.95, 0.76, s.z + 0.62, 0.42);
    prop(b, kit, "stall-bench", 2.3, 0, 5.6, 0.7, 0);
    b.build(R);
    // glowing monitor screens + the monitors' front glow cards
    const sg = new THREE.PlaneGeometry(0.62, 0.4);
    for (const s of SEATS) { const m = new THREE.Mesh(sg, screen); m.position.set(s.x + (SEATS.indexOf(s) === 1 ? -0.65 : 0.65), 1.2, s.z + 1.065 - 0.1); m.rotation.y = Math.PI; m.layers.set(NOINK); R.add(m); }
    // glass-office desk screen faces the lens
    // ---- street ----
    const sb = new Batch();
    const bx = (m: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tile = 0) => sb.add(boxGeo(V(x0, y0, z0), V(x1, y1, z1), tile, true), m);
    sb.add(quadUp(X0 - 300, X0 + 300, -300, 300, 150, 150, -0.1), M.grass);
    sb.add(quadUp(X0 - 120, X0 + 120, 4.2, 30, 120, 12, 0.0), M.asphalt);
    sb.add(quadUp(X0 - 120, X0 + 120, -12, 4.2, 120, 8, 0.04), M.paving);
    bx(col("#bdb4a2"), X0 - 120, 0, 4.0, X0 + 120, 0.2, 4.2);
    const facadeM = lam("facadeOffice", () => ({ map: facadeTex() }));
    bx(col("#c9ad82"), X0 - 9.5, 0, -20, X0 + 9.5, 12.4, -12.0);
    sb.add(wallFace("+z", -11.99, X0 - 9.5, X0 + 9.5, 0, 12.4), facadeM);
    bx(col("#8c6a4a"), X0 - 10, 12.4, -20.4, X0 + 10, 12.9, -11.6);
    for (const [x0, x1, h, c1] of [[-60, -9.5, 9.5, "#d8a95f"], [9.5, 60, 10.8, "#c47a5c"]] as const) {
      bx(col(c1), X0 + x0, 0, -22, X0 + x1, h, -12.0);
      for (let x = x0 + 2; x < x1 - 2; x += 4.2) for (let y = 2.2; y < h - 1.5; y += 3) bx(col("#44606c"), X0 + x, y, -12.04, X0 + x + 1.8, y + 1.5, -12.0);
    }
    sb.build(R);
    for (const [x, z, h, n] of [[-12.5, -7.6, 6.2, "tree_fat"], [12.8, -7.4, 6.8, "tree_oak"], [-26, -8, 7, "tree_default"], [27, -8, 7, "tree_fat"], [-18, -6.5, 5.5, "tree_oak"], [19, -6.8, 5.8, "tree_detailed"]] as const)
      { const g = new Batch(); prop(g, kit, n, X0 + x, 0, z, h); g.build(R); }
    for (const x of [-7.5, 7.5, -3.2, 3.6]) { const g = new Batch(); prop(g, kit, "lantern", X0 + x, 0, 2.6, 3.3); g.build(R); }
    for (const x of [-6.2, 5.8, -1.0]) { const g = new Batch(); prop(g, kit, "plant_bushDetailed", X0 + x, 0, -10.8, 1.3); g.build(R); }
    // near-lens framing props
    for (const fg of FOREGROUND) {
      const o = kitClone(kit, fg.kit, fg.s ?? 1);
      if (!o) continue;
      o.position.set(...fg.pos); o.rotation.y = fg.yaw ?? 0; o.visible = false;
      this.fgs.push({ o, a: fg.a, b: fg.b }); R.add(o);
    }
    void rng;
  }

  /** camera-relative sun, frozen per shot */
  private shotSun(id: number, s: ShotDef, L: LightPreset) {
    let v = this.sunCache.get(id);
    if (v) return v;
    let fx = 0, fz = 0;
    for (let f = s.a; f < s.b; f += 3) {
      const c = camAt(id, f), x = c.look[0] - c.pos[0], z = c.look[2] - c.pos[2], n = Math.hypot(x, z) || 1;
      fx += x / n; fz += z / n;
    }
    const n = Math.hypot(fx, fz) || 1; fx /= n; fz /= n;
    const az = THREE.MathUtils.degToRad(SUN_SHOT[id]?.az ?? L.az), el = THREE.MathUtils.degToRad(SUN_SHOT[id]?.el ?? L.el);
    const hx = fx * Math.cos(az) - fz * Math.sin(az), hz = fz * Math.cos(az) + fx * Math.sin(az);
    v = new THREE.Vector3(hx * Math.cos(el), Math.sin(el), hz * Math.cos(el)).normalize();
    this.sunCache.set(id, v);
    return v;
  }
  private actor(i: number) { while (this.actors.length <= i) this.actors.push(new Actor(this.root)); return this.actors[i]; }
  private fx(i: number) { while (this.fxs.length <= i) this.fxs.push(new Fx(this.root)); return this.fxs[i]; }

  update(id: number, f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene) {
    const t = f / FPS, s = SHOTS[id - 1], L = LIGHTS[s.light];
    const c = camAt(id, f);
    cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll);
    cam.fov = c.fov; cam.near = 0.2; cam.far = 1500; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look), dist = cam.position.distanceTo(focus);
    cam.layers.enable(NOINK);
    const K = LOOK[s.light], sunDir = this.shotSun(id, s, L);
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    let Rr = THREE.MathUtils.clamp(dist * 1.15 + 7, 12, 95);
    if (s.light === "golden") Rr = Math.max(Rr, 30);
    this.sun.position.copy(focus).addScaledVector(sunDir, 220); this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera;
    sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 20; sc.far = 480; sc.updateProjectionMatrix();
    this.sun.shadow.bias = L.bias; this.sun.shadow.normalBias = L.normalBias * (Rr / 12);
    this.fill.intensity = 0;
    TONE.uLitCol.value.set(...L.lit); TONE.uShadeCol.value.set(...L.shade); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(...K.bounce); TONE.uSat.value = K.sat;
    CHAR.uCharTint.value.set(...L.charTint); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);
    const su = this.skyMat.uniforms;
    K.sky.c.forEach((h, i) => untone(h, su["c" + i].value));
    const e = K.sky.e.map((deg) => THREE.MathUtils.degToRad(deg));
    su.e.value.set(e[1], e[2], e[3], e[4]);
    this.sky.position.copy(cam.position);
    untone(L.fog, this.fog.color); this.fog.near = L.fogNear; this.fog.far = L.fogFar;
    scene.fog = this.fog; scene.background = null;
    const showSun = s.light === "golden" && s.place === "street";
    this.sunDisc.visible = this.sunHalo.visible = showSun;
    if (showSun) {
      this.sunDisc.position.copy(cam.position).addScaledVector(sunDir, 900);
      this.sunDisc.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(1.7)));
      this.sunHalo.position.copy(this.sunDisc.position); this.sunHalo.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(24)));
      (this.sunHalo.material as THREE.SpriteMaterial).color.set(L.sunDisc).multiplyScalar(1.3);
    }
    for (let i = 0; i < this.clouds.length; i++) {
      const m = this.clouds[i], mat = m.material as THREE.MeshBasicMaterial;
      m.lookAt(cam.position.x, m.position.y, cam.position.z);
      mat.map = this.cloudMaps[s.light][i % 4];
    }
    for (const g of this.fgs) g.o.visible = f >= g.a && f < g.b && g.a < s.b && g.b > s.a;
    // ---- cast ----
    const right = V(0, 0, 0).setFromMatrixColumn(cam.matrixWorld, 0);
    const st = stage(id, t, { pos: cam.position, right });
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const tint = s.light === "golden" ? "#ffcf9e" : "#ffffff";
    let ai = 0;
    const used: Actor[] = [];
    for (const p of st.places) {
      const sc2 = p.scale ?? 1;
      if (!this.frustum.intersectsSphere(this.sph.set(this.v.set(p.x, p.y + 1.1 * sc2, p.z), 3.5 * sc2))) continue;
      const a = this.actor(ai++);
      const [w, h, k] = p.size ?? [300, 500, 0.5];
      a.r = this.pool.req(p.key, w, h, k, p.draw);
      a.mesh.visible = true;
      a.mesh.position.set(p.x, p.y, p.z);
      a.mesh.rotation.set(0, p.yaw ?? Math.atan2(cam.position.x - p.x, cam.position.z - p.z), p.roll ?? 0);
      a.mesh.scale.set(p.mirror ? -sc2 : sc2, sc2, sc2);
      if (a.mat.emissiveMap) a.mat.emissive.set(tint);
      a.mesh.castShadow = L.actorShadow;
      used.push(a);
    }
    for (let i = ai; i < this.actors.length; i++) this.actors[i].mesh.visible = false;
    let fi = 0;
    const fused: Fx[] = [];
    for (const p of st.fx) {
      if (!this.frustum.intersectsSphere(this.sph.set(this.v.set(p.x, p.y, p.z), Math.max(p.w, p.h)))) continue;
      const e2 = this.fx(fi++);
      e2.r = this.pool.req(p.key, p.cw, p.ch, 1, p.draw);
      e2.use(!!p.soft);
      e2.mesh.visible = true;
      e2.mesh.position.set(p.x, p.y, p.z);
      if (p.flat) e2.mesh.rotation.set(-Math.PI / 2, 0, p.rot ?? 0);
      else { e2.mesh.quaternion.copy(cam.quaternion); e2.mesh.rotateZ(p.rot ?? 0); }
      e2.mesh.scale.set(p.w, p.h, 1);
      fused.push(e2);
    }
    for (let i = fi; i < this.fxs.length; i++) this.fxs[i].mesh.visible = false;
    this.pool.flush();
    for (const a of used) a.bind();
    for (const e2 of fused) e2.bind();
    return focus;
  }
}
export type { V3 };
