// "Ninguem mente": eight small sets in one three.js scene, 100 m apart on x (office, living room, lobby, bank, parade
// ground, barracks, TV studio, theatre). update(id, f, camera) poses sky, light, shot camera and the cast for shot `id`
// at frame f (pure function of id + f). Skill engine: two-tone shade, cardShade, ink. Interiors are open-top dollhouses.
import * as THREE from "three";
import { Batch, boxGeo, V, lam, Kit, prop } from "./build";
import { loadKenney, kp } from "./kenney";
import { ctex, grassHD, cloudHD, beam, planks } from "./paint";
import { LIGHTS, LOOK, LightPreset } from "./lights";
import { TONE, CHAR, untone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage, OFFICE_SEATS, SEATS, SCREENS, doorOpen } from "./cast";
import { FPS, SHOTS, camAt, ShotDef, V3, SX, OUTDOOR, LAVA_AT, PUDDLE_AT, TVS, LB, BK, ST, smooth, clamp01 } from "./story";

/** real-world car heights (m): kp scales by height only, so one 1.5 m for all made vans/SUVs too short */
const CAR_H: Record<string, number> = { taxi: 1.45, police: 1.5, sedan: 1.4, van: 1.95, suv: 1.75 };
const KENNEY = ["tree_oak", "tree_default", "tree_detailed", "tree_fat", "tree_cone", "plant_bushLarge", "plant_bushDetailed", "plant_bush", "lantern", "stall-bench"];
const KP = {
  furn: ["desk", "chairModernCushion", "chairCushion", "chairDesk", "books", "computerScreen", "computerKeyboard", "bookcaseClosed", "pottedPlant", "loungeSofa", "lampRoundFloor", "laptop"].map((n) => "furniture-kit/" + n),
  cars: ["taxi", "police", "sedan", "van", "suv"].map((n) => "car-kit/" + n),
  race: ["barrierRed", "barrierWhite", "lightPostLarge", "flagRed", "grandStandCovered"].map((n) => "racing-kit/" + n),
  road: ["construction-barrier", "construction-cone", "light-square", "traffic-light"].map((n) => "city-kit-roads/" + n),
  blocks: ["pillar-long"].map((n) => "road-block-kit/" + n),
  com: ["building-a", "building-c", "building-d", "building-skyscraper-a", "building-skyscraper-b", "building-skyscraper-c", "detail-awning-wide"].map((n) => "city-kit-commercial/" + n),
  sub: ["building-type-a", "building-type-c", "fence", "tree-large"].map((n) => "city-kit-suburban/" + n),
  ind: ["building-a", "building-b", "building-c", "shipping-container-a", "water-tower"].map((n) => "city-kit-industrial/" + n),
};
let kitP: Promise<Kit> | null = null;
export const loadKit = () => (kitP ??= loadKenney([...KENNEY, ...Object.values(KP).flat()]));

// ---------------- painted textures (our own) ----------------
const speckle = (g: CanvasRenderingContext2D, r: () => number, w: number, h: number, n: number, a = 0.07, s = 3) => {
  for (let i = 0; i < n; i++) { g.fillStyle = r() < 0.5 ? `rgba(255,255,255,${a})` : `rgba(30,30,50,${a})`; g.fillRect(r() * w, r() * h, s, s); }
};
const carpetTex = () => ctex("carpet", 512, 512, (g, r) => {
  g.fillStyle = "#7d8aa3"; g.fillRect(0, 0, 512, 512); speckle(g, r, 512, 512, 2600);
  g.strokeStyle = "rgba(40,50,80,.3)"; g.lineWidth = 3;
  for (let k = 0; k <= 512; k += 256) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 512); g.moveTo(0, k); g.lineTo(512, k); g.stroke(); }
});
const paintTex = (key: string, col: string) => ctex(key, 256, 256, (g, r) => { g.fillStyle = col; g.fillRect(0, 0, 256, 256); speckle(g, r, 256, 256, 500, 0.06, 5); });
const marbleTex = (key: string, a: string, b: string) => ctex(key, 512, 512, (g, r) => {
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = (x + y) % 2 ? a : b; g.fillRect(x * 128, y * 128, 128, 128); }
  g.strokeStyle = "rgba(120,110,100,.25)"; g.lineWidth = 2;
  for (let i = 0; i < 40; i++) { g.beginPath(); let x = r() * 512, y = r() * 512; g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 90; y += (r() - 0.3) * 60; g.lineTo(x, y); } g.stroke(); }
  g.strokeStyle = "rgba(60,55,50,.35)"; g.lineWidth = 3;
  for (let k = 0; k <= 512; k += 128) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 512); g.moveTo(0, k); g.lineTo(512, k); g.stroke(); }
});
const wallpaperTex = () => ctex("wallpaper", 256, 256, (g) => {
  g.fillStyle = "#e9c98f"; g.fillRect(0, 0, 256, 256);
  g.fillStyle = "rgba(170,110,60,.18)"; for (let x = 0; x < 256; x += 64) g.fillRect(x, 0, 22, 256);
  g.fillStyle = "rgba(255,255,255,.18)"; for (let y = 32; y < 256; y += 64) for (let x = 43; x < 256; x += 64) { g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); }
});
/** a wall of tall windows: 100 px per metre, sky glass with clouds, dark frames */
const windowWall = (key: string, wm: number, hm: number, step: number, pane: number, wall = "#e6dcc4") => ctex(key, wm * 100, hm * 100, (g, r) => {
  g.fillStyle = wall; g.fillRect(0, 0, wm * 100, hm * 100);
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
/** barracks facade: 100 px per metre, windows in rows, central door */
const barrackTex = (key: string, wm: number, hm: number) => ctex(key, wm * 50, hm * 50, (g, r) => {
  g.fillStyle = "#d9cfae"; g.fillRect(0, 0, wm * 50, hm * 50); speckle(g, r, wm * 50, hm * 50, 1500, 0.06, 4);
  g.fillStyle = "#7d8a5a"; g.fillRect(0, hm * 50 - 40, wm * 50, 40);
  for (let x = 1.2; x < wm - 1; x += 2.4) for (const y of [1.0, 3.2]) {
    if (y < 2 && Math.abs(x - wm / 2) < 1.4) continue;
    const x0 = x * 50, y0 = (hm - y - 1.3) * 50;
    g.fillStyle = "#f2ead2"; g.fillRect(x0 - 6, y0 - 6, 62, 77);
    const gr = g.createLinearGradient(0, y0, 0, y0 + 65); gr.addColorStop(0, "#5a7a96"); gr.addColorStop(1, "#bcd4e6");
    g.fillStyle = gr; g.fillRect(x0, y0, 50, 65); g.strokeStyle = "#4a3a2a"; g.lineWidth = 4; g.strokeRect(x0, y0, 50, 65);
    g.beginPath(); g.moveTo(x0 + 25, y0); g.lineTo(x0 + 25, y0 + 65); g.stroke();
  }
  g.fillStyle = "#5a3b2a"; g.fillRect(wm * 25 - 45, hm * 50 - 125, 90, 125); g.fillStyle = "#3a2a1e"; g.fillRect(wm * 25 - 3, hm * 50 - 125, 6, 125);
});
const sign = (key: string, text: string, bg: string, fg: string, w = 1024, h = 256, size = 150) => ctex(key, w, h, (g) => {
  g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = "#1a1a1a"; g.lineWidth = 16; g.strokeRect(0, 0, w, h);
  g.fillStyle = fg; g.font = `900 ${size}px Inter, Arial, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, w / 2, h / 2 + 6);
});
const curtainTex = () => ctex("curtain", 512, 256, (g) => {
  for (let x = 0; x < 512; x++) { const s = Math.sin((x / 512) * Math.PI * 16); g.fillStyle = `rgb(${Math.round(150 + 45 * s)},${Math.round(28 + 10 * s)},${Math.round(40 + 10 * s)})`; g.fillRect(x, 0, 1, 256); }
  g.fillStyle = "rgba(0,0,0,.18)"; g.fillRect(0, 230, 512, 26);
});
const lavaTex = () => ctex("lava", 512, 512, (g, r) => {
  g.fillStyle = "#ff5a12"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 70; i++) { const x = r() * 512, y = r() * 512, rad = 14 + r() * 30; for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) { g.fillStyle = "rgba(255,214,80,.55)"; g.beginPath(); g.arc(x + ox, y + oy, rad, 0, 7); g.fill(); } }
  for (let i = 0; i < 46; i++) {
    const x = r() * 512, y = r() * 512, rad = 22 + r() * 36;
    for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) {
      g.beginPath(); for (let k = 0; k <= 9; k++) { const a = (k / 9) * 6.283, rr = rad * (0.75 + 0.3 * Math.sin(a * 3 + i)); g.lineTo(x + ox + Math.cos(a) * rr, y + oy + Math.sin(a) * rr * 0.8); }
      g.fillStyle = "#7a1606"; g.fill(); g.strokeStyle = "#ffb43a"; g.lineWidth = 5; g.stroke();
    }
  }
});

const rep = (t: THREE.Texture, x: number, y: number) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(x, y); t.needsUpdate = true; return t; };
const quadUp = (x0: number, x1: number, z0: number, z1: number, u: number, v: number, y = 0) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z1, x1, y, z0, x0, y, z0], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  return g;
};
/** vertical quad facing +z (or +x / -x) */
const wallFace = (n: "+z" | "+x" | "-x", c: number, a: number, b: number, y0: number, y1: number) => {
  const g = new THREE.BufferGeometry();
  let p: number[], nm: number[];
  if (n === "+z") { p = [a, y0, c, b, y0, c, b, y1, c, a, y0, c, b, y1, c, a, y1, c]; nm = [0, 0, 1]; }
  else if (n === "+x") { p = [c, y0, b, c, y0, a, c, y1, a, c, y0, b, c, y1, a, c, y1, b]; nm = [1, 0, 0]; }
  else { p = [c, y0, a, c, y0, b, c, y1, b, c, y0, a, c, y1, b, c, y1, a]; nm = [-1, 0, 0]; }
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([...nm, ...nm, ...nm, ...nm, ...nm, ...nm], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
  return g;
};
const SUN_SHOT: Record<number, { az?: number; el?: number }> = { 18: { az: 150, el: 60 }, 22: { az: 150, el: 60 }, 24: { az: 120, el: 55 } };

export class World {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight;
  private sky: THREE.Mesh; private skyMat: THREE.ShaderMaterial;
  private fog = new THREE.Fog("#bccbec", 25, 420);
  private sunCache = new Map<number, THREE.Vector3>();
  private cloudMaps: Record<"day" | "golden", THREE.Texture[]>;
  private clouds: { m: THREE.Mesh; off: THREE.Vector3 }[] = [];
  private doors: THREE.Mesh[] = [];
  private lava: THREE.Mesh; private lava2: THREE.Mesh; private lavaMat: THREE.ShaderMaterial;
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
    this.hemi = new THREE.HemisphereLight("#cfe6ff", "#6c5c8c", 1.1);
    this.sun = new THREE.DirectionalLight("#fff0d6", 2.6);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(4096, 4096);
    R.add(this.hemi, this.sun, this.sun.target);
    this.cloudMaps = { day: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.day.cloud)), golden: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.golden.cloud)) };
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3, d = 620 + (i % 3) * 60;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.cloudMaps.day[i % 4], color: new THREE.Color(1.05, 1.05, 1.05), transparent: true, depthWrite: false, fog: false }));
      const w = 130 + (i % 4) * 30;
      m.scale.set(w, w / 2, 1); m.layers.set(NOINK); m.frustumCulled = false;
      this.clouds.push({ m, off: new THREE.Vector3(Math.cos(a) * d, 120 + (i % 4) * 38, Math.sin(a) * d) }); R.add(m);
    }

    // ---- materials ----
    const col = (hex: string) => lam("c" + hex, () => ({ color: hex }));
    const tex = (key: string, mk: () => THREE.Texture, x = 1, y = 1) => lam(key, () => ({ map: rep(mk().clone(), x, y) }));
    const unlit = (t: THREE.Texture) => new THREE.MeshBasicMaterial({ map: t });
    const M = {
      grass: lam("grassHD", () => ({ map: grassHD() })), wood: lam("wood", () => ({ map: beam() })), planks: lam("planks", () => ({ map: planks() })),
      carpet: tex("carpet", carpetTex, 1, 1), marble: tex("marble", () => marbleTex("marbleT", "#e9e2d4", "#d4ccbc")), marbleDark: tex("marbleD", () => marbleTex("marbleDT", "#33405e", "#2a3550")),
      paving: tex("pavingY", () => marbleTex("pavT", "#c9c0ae", "#bfb6a3")),
    };
    const b = new Batch();
    const F = "furniture-kit/", CK = "city-kit-commercial/", IK = "city-kit-industrial/", RK = "city-kit-roads/", CA = "car-kit/";
    const box = (m: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tile = 0) => b.add(boxGeo(V(x0, y0, z0), V(x1, y1, z1), tile, true), m);
    /** open-top dollhouse room: floor, back + side walls, skirting. Walls 0.25 m thick, tile 3 m */
    const room = (sx: number, x0: number, x1: number, z0: number, z1: number, h: number, floor: THREE.Material, wall: THREE.Material, skirt = "#c9bda3") => {
      box(floor, sx + x0, -0.1, z0, sx + x1, 0, z1, 3);
      box(wall, sx + x0 - 0.25, 0, z0 - 0.25, sx + x1 + 0.25, h, z0, 3);
      box(wall, sx + x0 - 0.25, 0, z0, sx + x0, h, z1, 3);
      box(wall, sx + x1, 0, z0, sx + x1 + 0.25, h, z1, 3);
      box(col(skirt), sx + x0, 0, z0, sx + x1, 0.14, z0 + 0.06); box(col(skirt), sx + x0, 0, z0, sx + x0 + 0.06, 0.14, z1); box(col(skirt), sx + x1 - 0.06, 0, z0, sx + x1, 0.14, z1);
    };
    const pot = (x: number, z: number, h: number) => kp(b, kit, F + "pottedPlant", x, 0, z, h * 0.8, 0, () => { box(col("#b5653f"), x - 0.22, 0, z - 0.22, x + 0.22, 0.35, z + 0.22); prop(b, kit, "plant_bushLarge", x, 0.35, z, h); });
    b.add(quadUp(-300, 1000, -400, 400, 650, 400, -0.12), M.grass);

    // ======== OFFICE ========
    {
      const sx = SX.office, h = 3.5;
      room(sx, -7, 7, -9, 5, h, M.carpet, tex("wallOffice", () => paintTex("wallOfficeT", "#e2d8c0"), 1, 1));
      b.add(wallFace("+z", -8.98, sx - 7, sx + 7, 0, h), lam("winOffice", () => ({ map: windowWall("winOfficeT", 14, 3.5, 3, 2.2, "#e2d8c0") })));
      const T = { x0: -1.7, x1: 1.7, z0: -3.7, z1: -2.3 };
      const zc = (T.z0 + T.z1) / 2;
      kp(b, kit, F + "desk", sx - 0.85, 0, zc, 0.76, 0, () => { box(M.wood, sx + T.x0, 0.7, T.z0, sx + T.x1, 0.76, T.z1, 1); box(col("#6a4a30"), sx - 1.2, 0, -3.3, sx + 1.2, 0.7, -2.7); });
      kp(b, kit, F + "desk", sx + 0.85, 0, zc, 0.76);
      const grey = col("#9aa3ad"), dark = col("#2a2f3a");
      for (const [x, z, c1] of [[-0.9, -2.6, "#f4f1ea"], [0.8, -3.3, "#f4f1ea"], [-0.2, -3.45, "#d9534f"], [1.2, -2.5, "#3f6fb5"]] as const)
        kp(b, kit, F + "books", sx + x, 0.76, z, 0.2, x * 3, () => box(col(c1), sx + x - 0.16, 0.76, z - 0.11, sx + x + 0.16, 0.775, z + 0.11));
      kp(b, kit, F + "laptop", sx - 0.45, 0.76, -3.4, 0.3, 0);
      for (const [x, z] of [[-1.35, -2.6], [1.4, -3.4], [0.2, -2.5]] as const) box(col("#e8e2d4"), sx + x - 0.05, 0.76, z - 0.05, sx + x + 0.05, 0.87, z + 0.05);
      box(dark, sx - 0.7, 0.76, -3.55, sx - 0.25, 0.79, -3.25); box(dark, sx - 0.7, 0.79, -3.58, sx - 0.25, 1.06, -3.55);
      for (const [x, z] of OFFICE_SEATS) kp(b, kit, F + "chairModernCushion", sx + x, 0, z, 1.0, 0, () => {
        box(col("#5a6a8a"), sx + x - 0.26, 0.4, z - 0.26, sx + x + 0.26, 0.46, z + 0.26);
        box(col("#5a6a8a"), sx + x - 0.26, 0.46, z - 0.32, sx + x + 0.26, 0.98, z - 0.26);
        box(grey, sx + x - 0.03, 0, z - 0.03, sx + x + 0.03, 0.4, z + 0.03);
      });
      // side desks with monitors, cabinets, whiteboard, plants
      for (const [x, z] of [[-5.6, -6.8], [5.6, -6.8], [-5.6, -1.2], [5.6, -1.2]] as const) {
        kp(b, kit, F + "desk", sx + x, 0, z, 0.76, 0, () => { box(M.wood, sx + x - 1.0, 0.7, z - 0.4, sx + x + 1.0, 0.76, z + 0.4, 1); box(col("#7a5c3e"), sx + x - 0.95, 0, z - 0.35, sx + x - 0.45, 0.7, z + 0.35); });
        kp(b, kit, F + "computerScreen", sx + x, 0.76, z - 0.15, 0.5, 0, () => box(dark, sx + x - 0.3, 0.76, z - 0.25, sx + x + 0.3, 1.18, z - 0.18));
        kp(b, kit, F + "computerKeyboard", sx + x, 0.76, z + 0.12, 0.05);
      }
      box(col("#f7f5ef"), sx - 3.0, 1.0, -8.98, sx + 3.0, 2.4, -8.93); box(col("#3b4352"), sx - 3.05, 0.95, -8.99, sx + 3.05, 1.0, -8.9);
      for (const [x, y, c1] of [[-2.2, 1.9, "#d9534f"], [-0.8, 1.6, "#3f6fb5"], [0.9, 2.0, "#e8c45a"], [2.2, 1.5, "#4c8c4a"]] as const) box(col(c1), sx + x - 0.4, y - 0.25, -8.93, sx + x + 0.4, y + 0.25, -8.91);
      kp(b, kit, F + "bookcaseClosed", sx + 6.5, 0, -3.5, 1.6, -Math.PI / 2, () => box(col("#8f98a3"), sx + 6.2, 0, -4.2, sx + 6.9, 1.5, -2.8));
      kp(b, kit, F + "lampRoundFloor", sx - 6.3, 0, -5.0, 1.7); kp(b, kit, F + "bookcaseClosed", sx - 6.5, 0, -3.5, 1.6, Math.PI / 2);
      for (const [x, z, hh] of [[-6.3, -8.3, 1.5], [6.3, -8.3, 1.4], [-6.4, 3.8, 1.3], [6.3, 3.6, 1.5], [-3.6, -8.4, 1.1]] as const) pot(sx + x, z, hh);
    }
    // ======== LIVING ROOM (TV) ========
    {
      const sx = SX.tv, h = 3.3;
      room(sx, -6, 6, -8, 4, h, M.planks, lam("wallpaper", () => ({ map: rep(wallpaperTex().clone(), 4, 1.2) })), "#8a5a3c");
      const tx = sx + TVS.x, hw = TVS.w / 2 + 0.1, hh = TVS.h / 2 + 0.1;
      box(col("#7a4f33"), tx - 1.5, 0, -7.95, tx + 1.5, 0.62, -7.35, 1); box(col("#5a3a26"), tx - 1.45, 0.62, -7.95, tx + 1.45, 0.66, -7.35);
      box(col("#1c1d22"), tx - hw, TVS.y - hh, -8.0, tx + hw, TVS.y + hh, TVS.z - 0.01);
      box(col("#c9a24a"), sx + 2.5, 1.5, -7.99, sx + 3.6, 2.4, -7.95); box(col("#9fc3e0"), sx + 2.6, 1.6, -7.95, sx + 3.5, 2.3, -7.93);
      box(col("#c9a24a"), sx - 4.4, 1.6, -7.99, sx - 3.3, 2.5, -7.95); box(col("#e8a0a0"), sx - 4.3, 1.7, -7.95, sx - 3.4, 2.4, -7.93);
      box(col("#b84a3a"), sx - 1.8, 0, -5.8, sx + 0.6, 0.012, -3.8); // rug
      box(col("#4a6fa5"), sx + 3.0, 0, -6.6, sx + 4.6, 0.45, -5.6); box(col("#4a6fa5"), sx + 3.0, 0.45, -6.6, sx + 4.6, 1.0, -6.3); // armchair
      box(col("#6a4a30"), sx - 3.4, 0, -7.6, sx - 2.8, 0.7, -7.0); prop(b, kit, "lantern", sx - 3.1, 0.7, -7.3, 0.7);
      pot(sx + 5.3, -7.3, 1.4); pot(sx - 5.3, -7.3, 1.2);
      b.add(wallFace("+x", -5.98, -7.5, 3.5, 0, h), lam("winTV", () => ({ map: windowWall("winTVT", 11, 3.3, 3.6, 2.0, "#e9c98f") })));
    }
    // ======== LOBBY ========
    {
      const sx = SX.lobby, h = 4.0, d = LB.door, dx0 = sx + d.x - d.w / 2, dx1 = sx + d.x + d.w / 2;
      const wall = tex("wallLobby", () => paintTex("wallLobbyT", "#c8d2da"));
      box(M.marble, sx - 7, -0.1, -9, sx + 7, 0, 5, 3);
      box(wall, sx - 7.25, 0, -9.25, dx0 - 0.15, h, -9, 3); box(wall, dx1 + 0.15, 0, -9.25, sx + 7.25, h, -9, 3); box(wall, dx0 - 0.15, d.h + 0.15, -9.25, dx1 + 0.15, h, -9, 3);
      box(wall, sx - 7.25, 0, -9, sx - 7, h, 5, 3); box(wall, sx + 7, 0, -9, sx + 7.25, h, 5, 3);
      const steel = col("#59606c");
      box(steel, dx0 - 0.15, 0, -9.1, dx0, d.h + 0.15, -8.85); box(steel, dx1, 0, -9.1, dx1 + 0.15, d.h + 0.15, -8.85); box(steel, dx0 - 0.15, d.h, -9.1, dx1 + 0.15, d.h + 0.15, -8.85);
      // corridor of light behind the door
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(d.w + 0.3, d.h + 0.3), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.95, 1.5) }));
      glow.position.set(sx + d.x, d.h / 2, -9.6); glow.layers.set(NOINK); R.add(glow);
      box(col("#d8d0bc"), dx0 - 0.3, -0.1, -10.0, dx1 + 0.3, 0.0, -9.0);
      const pm = lam("doorPanel", () => ({ color: "#9aa4b2" }));
      for (const s of [-1, 1]) {
        const p = new THREE.Mesh(boxGeo(V(-d.w / 4, 0, -0.05), V(d.w / 4, d.h, 0.05)), pm);
        p.position.set(sx + d.x + s * d.w / 4, 0, -8.97); p.castShadow = true; p.receiveShadow = true; p.userData.s = s; p.userData.x0 = p.position.x;
        this.doors.push(p); R.add(p);
        const hdl = new THREE.Mesh(boxGeo(V(-0.03, 1.0, 0.05), V(0.03, 1.35, 0.1)), col("#2a2f3a")); hdl.position.x = -s * (d.w / 4 - 0.12); p.add(hdl);
      }
      const sg = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), unlit(sign("signDir", "DIRETORIA", "#22324e", "#ffd23a")));
      sg.position.set(sx + d.x, d.h + 0.55, -8.98); R.add(sg);
      box(col("#7a5c3e"), sx - 3.4, 0, -6.6, sx - 1.8, 1.05, -6.0, 1); box(col("#efe6d2"), sx - 3.45, 1.05, -6.65, sx - 1.75, 1.1, -5.95);
      box(col("#2a2f3a"), sx - 3.0, 1.1, -6.55, sx - 2.4, 1.5, -6.5);
      for (const x of [-5.2, 5.2]) box(col("#e6e0d2"), sx + x - 0.3, 0, -8.6, sx + x + 0.3, h, -8.0);
      kp(b, kit, F + "loungeSofa", sx + 4.4, 0, -3.5, 0.9, -Math.PI / 2, () => prop(b, kit, "stall-bench", sx + 4.2, 0, -3.5, 0.75, Math.PI / 2));
      kp(b, kit, F + "computerScreen", sx - 2.6, 1.1, -6.3, 0.45); kp(b, kit, F + "lampRoundFloor", sx - 4.4, 0, -6.3, 1.5);
      pot(sx - 6.2, -8.3, 1.5); pot(sx + 6.2, -8.3, 1.5); pot(sx + 3.0, -8.4, 1.2);
    }
    // ======== BANK ========
    {
      const sx = SX.bank, h = 4.2, C = BK.counter;
      room(sx, -7, 7, -9, 5, h, M.marble, tex("wallBank", () => paintTex("wallBankT", "#ece0c4")));
      for (const x of [-6, -3.6, 4.4, 6]) { box(col("#f4ecd8"), sx + x - 0.3, 0, -9.0, sx + x + 0.3, h, -8.7); box(col("#d9c9a4"), sx + x - 0.4, 0, -9.0, sx + x + 0.4, 0.3, -8.6); }
      box(M.wood, sx + C.x0, 0, C.z0, sx + C.x1, C.h, C.z1, 1); box(col("#e8e0d0"), sx + C.x0 - 0.05, C.h, C.z0 - 0.05, sx + C.x1 + 0.05, C.h + 0.06, C.z1 + 0.05);
      box(col("#8a5a3c"), sx + C.x0, 0.1, C.z1, sx + C.x1, C.h - 0.1, C.z1 + 0.02);
      // the vault door: steel disc, frame ring, wheel with spokes, bolts
      const [vx, vy] = BK.vault, vz = -8.95;
      const steel = col("#a3acb8"), steelD = col("#6c7480"), M4 = (x: number, y: number, z: number, rx = Math.PI / 2) => new THREE.Matrix4().makeRotationX(rx).setPosition(sx + x, y, z);
      b.add(new THREE.CylinderGeometry(1.75, 1.75, 0.2, 48), steelD, M4(vx, vy, vz + 0.1));
      b.add(new THREE.CylinderGeometry(1.45, 1.45, 0.34, 48), steel, M4(vx, vy, vz + 0.2));
      b.add(new THREE.TorusGeometry(0.5, 0.06, 10, 32), steelD, new THREE.Matrix4().setPosition(sx + vx, vy, vz + 0.45));
      for (let k = 0; k < 3; k++) b.add(new THREE.CylinderGeometry(0.04, 0.04, 1.0, 8), steelD, new THREE.Matrix4().makeRotationZ((k * Math.PI) / 3).setPosition(sx + vx, vy, vz + 0.45));
      b.add(new THREE.CylinderGeometry(0.12, 0.12, 0.2, 16), col("#e8c45a"), M4(vx, vy, vz + 0.45));
      for (let k = 0; k < 12; k++) { const a = (k / 12) * 6.283; b.add(new THREE.SphereGeometry(0.06, 8, 6), steelD, new THREE.Matrix4().setPosition(sx + vx + Math.cos(a) * 1.25, vy + Math.sin(a) * 1.25, vz + 0.38)); }
      const sg = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.62), unlit(sign("signBank", "BANCO", "#2c4a3a", "#ffd23a")));
      sg.position.set(sx - 1.6, 3.2, -8.98); R.add(sg);
      for (const [x, z] of [[-1.9, -4.5], [1.9, -4.5]] as const) prop(b, kit, "lantern", sx + x, C.h + 0.06, z + 0.6, 0.45);
      box(col("#e8c45a"), sx - 2.2, C.h + 0.06, -4.2, sx - 1.8, C.h + 0.16, -4.0); box(col("#e8c45a"), sx - 2.15, C.h + 0.16, -4.18, sx - 1.85, C.h + 0.26, -4.02);
      pot(sx - 6.3, -8.2, 1.5); pot(sx + 6.3, -2.0, 1.4); pot(sx - 6.3, -2.0, 1.4);
      kp(b, kit, F + "computerScreen", sx + 1.9, C.h + 0.06, -4.1, 0.5); kp(b, kit, F + "computerScreen", sx - 1.2, C.h + 0.06, -4.1, 0.5); kp(b, kit, F + "books", sx + 0.4, C.h + 0.06, -4.1, 0.18);
      // the street behind the bank: commercial blocks above the back wall
      [["building-skyscraper-a", -9, 17], ["building-c", 0, 11], ["building-skyscraper-b", 10, 15], ["building-d", -17, 10], ["building-a", 18, 9]].forEach(([n, x, hh]) => kp(b, kit, CK + n, sx + (x as number), 0, -17, hh as number));
    }
    // ======== PARADE GROUND (yard) + BARRACKS ========
    const flag = (x: number, z: number, hgt: number) => {
      b.add(new THREE.CylinderGeometry(0.06, 0.08, hgt, 10).translate(0, hgt / 2, 0), col("#d9dde0"), new THREE.Matrix4().setPosition(x, 0, z));
      b.add(new THREE.SphereGeometry(0.13, 12, 8), col("#e8c45a"), new THREE.Matrix4().setPosition(x, hgt + 0.08, z));
      const ft = ctex("flagT", 300, 200, (g) => { g.fillStyle = "#2f6a3a"; g.fillRect(0, 0, 300, 200); g.fillStyle = "#f4f1ea"; g.fillRect(0, 70, 300, 60); g.fillStyle = "#e8c45a"; g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? 22 : 52; g.lineTo(150 + Math.cos(a) * rr, 100 + Math.sin(a) * rr); } g.fill(); });
      const fg = new THREE.PlaneGeometry(1.8, 1.2, 12, 1); const pp = fg.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pp.count; i++) pp.setZ(i, 0.12 * Math.sin((pp.getX(i) + 0.9) * 3.2) * ((pp.getX(i) + 0.9) / 1.8));
      fg.computeVertexNormals();
      b.add(fg, lam("flagM", () => ({ map: ft, side: THREE.DoubleSide })), new THREE.Matrix4().setPosition(x + 0.95, hgt - 0.7, z));
    };
    const blockB = (x0: number, x1: number, z0: number, z1: number, hgt: number, face: "+z" | "+x" | "-x", key: string) => {
      box(col("#cfc5a4"), x0, 0, z0, x1, hgt, z1);
      box(col("#8c5a3c"), x0 - 0.3, hgt, z0 - 0.3, x1 + 0.3, hgt + 0.35, z1 + 0.3);
      const wm = face === "+z" ? x1 - x0 : z1 - z0, ft = lam(key, () => ({ map: barrackTex(key + "T", Math.round(wm), hgt) }));
      if (face === "+z") b.add(wallFace("+z", z1 + 0.01, x0, x1, 0, hgt), ft);
      else if (face === "+x") b.add(wallFace("+x", x1 + 0.01, z0, z1, 0, hgt), ft);
      else b.add(wallFace("-x", x0 - 0.01, z0, z1, 0, hgt), ft);
    };
    {
      const sx = SX.yard;
      b.add(quadUp(sx - 16, sx + 16, -15, 8, 8, 6, 0.0), M.paving);
      blockB(sx - 15, sx + 15, -21, -15, 5.5, "+z", "barrackA");
      flag(sx + 4.6, -11.5, 8);
      [["building-skyscraper-c", -14, 20], ["building-a", -4, 13], ["building-skyscraper-a", 7, 22], ["building-d", 17, 12]].forEach(([n, x, hh]) => kp(b, kit, CK + n, sx + (x as number), 0, -27, hh as number));
      for (const x of [-21, 21]) { kp(b, kit, IK + "building-a", sx + x, 0, -6, 6, x < 0 ? Math.PI / 2 : -Math.PI / 2); kp(b, kit, IK + "shipping-container-a", sx + x * 0.8, 0, 2, 2.6, Math.PI / 2); }
      for (const x of [-3.6, -1.6, 1.6, 3.6]) kp(b, kit, RK + "construction-barrier", sx + x, 0, -12.2, 1.0); // behind the troop, in frame
      for (const x of [-13, 13]) kp(b, kit, RK + "light-square", sx + x, 0, -3, 6);
      for (const x of [-4.2, 4.2]) kp(b, kit, CA + "police", sx + x, 0, -10.5, CAR_H.police, x < 0 ? 0.5 : -0.5); // in frame behind the troop
      for (const [x, z, hh, n] of [[-12, -12, 6, "tree_fat"], [12, -12.5, 6.5, "tree_oak"], [-9, -13.5, 5, "tree_default"], [9.5, -13.8, 5.5, "tree_detailed"]] as const) prop(b, kit, n, sx + x, 0, z, hh);
      for (const x of [-7, -2.4, 2.4, 7]) box(col("#a8a290"), sx + x - 0.4, 0, -14.4, sx + x + 0.4, 0.5, -14.0);
    }
    {
      const sx = SX.barracks;
      b.add(quadUp(sx - 16, sx + 16, -18, 8, 8, 6, 0.0), M.paving);
      blockB(sx - 12, sx + 12, -22, -16, 6, "+z", "barrackB");
      blockB(sx - 16, sx - 9, -16, 0, 5, "+x", "barrackC");
      blockB(sx + 9, sx + 16, -16, 0, 5, "-x", "barrackD");
      flag(sx - 4.5, -12.5, 7.5); flag(sx + 4.5, -12.5, 7.5);
      [["building-skyscraper-b", -10, 18], ["building-c", 2, 12], ["building-skyscraper-a", 12, 21]].forEach(([n, x, hh]) => kp(b, kit, CK + n, sx + (x as number), 0, -30, hh as number));
      for (const x of [-4, 0, 4]) kp(b, kit, RK + "construction-cone", sx + x, 0, 4, 0.9);
      kp(b, kit, CA + "van", sx + 5, 0, -3, CAR_H.van, 0.4); kp(b, kit, CA + "suv", sx - 5, 0, -3, CAR_H.suv, -0.4);
      for (const [x, z, hh] of [[-7.5, -14.5, 5], [7.5, -14.5, 5.2]] as const) prop(b, kit, "tree_oak", sx + x, 0, z, hh);
    }
    // ======== STUDIO ========
    {
      const sx = SX.studio, h = 4.4;
      room(sx, -6, 6, -8, 4, h, M.marbleDark, tex("wallStudio", () => paintTex("wallStudioT", "#26385f")), "#1a2440");
      box(col("#15192a"), sx - 2.9, 1.65, -8.0, sx + 2.9, 3.62, -7.95);
      box(col("#efe9dc"), sx - 1.95, 0.78, -4.3, sx + 1.95, 0.84, -3.45);
      box(col("#3a5fa8"), sx - 1.9, 0, -4.2, sx + 1.9, 0.78, -3.5);
      const dsg = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 0.27), unlit(sign("signNews", "REDE NACIONAL", "#c0353a", "#ffffff", 1024, 180, 110)));
      dsg.position.set(sx, 3.95, -7.9); dsg.scale.set(1.7, 1.7, 1); R.add(dsg);
      kp(b, kit, F + "chairModernCushion", sx, 0, -5.0, 1.1, 0, () => box(col("#2a2f3a"), sx - 0.3, 0.4, -5.1, sx + 0.3, 1.1, -5.0)); // chair
      for (const s of [-1, 1]) { box(col("#2a2f3a"), sx + s * 4.6 - 0.04, 0, -5.5, sx + s * 4.6 + 0.04, 2.6, -5.42); box(col("#3a3f4c"), sx + s * 4.6 - 0.3, 2.5, -5.7, sx + s * 4.6 + 0.3, 2.9, -5.3); }
      const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.2, 1.8) });
      for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.34), lamp); m.position.set(sx + s * 4.6, 2.7, -5.29); m.layers.set(NOINK); R.add(m); }
      const live = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.45), unlit(sign("signLive", "AO VIVO", "#d63a3a", "#ffffff", 512, 160, 100)));
      live.position.set(sx + 3.7, 3.5, -7.97); R.add(live);
      void SCREENS;
    }
    // ======== THEATRE (stage) ========
    {
      const sx = SX.stage, h = 6, sz = ST.stageZ, sh = ST.stageH;
      const wall = tex("wallHall", () => paintTex("wallHallT", "#7a3444"));
      void wall; // open-air esplanade: no walls, paved ground out to the horizon
      b.add(quadUp(sx - 60, sx + 60, -12, 60, 24, 24, 0.0), M.paving);
      box(M.planks, sx - 6.5, 0, -10, sx + 6.5, sh, sz, 2); box(col("#c9a24e"), sx - 6.55, sh - 0.08, sz - 0.04, sx + 6.55, sh + 0.02, sz + 0.04);
      box(col("#5a2a22"), sx - 6.5, 0, sz, sx + 6.5, sh - 0.08, sz + 0.02);
      b.add(wallFace("+z", -9.98, sx - 6.5, sx + 6.5, sh, h), lam("curtainM", () => ({ map: rep(curtainTex().clone(), 2, 1) })));
      for (const s of [-1, 1]) b.add(boxGeo(V(sx + s * 6.0 - 0.7, sh, -9.9), V(sx + s * 6.0 + 0.7, h, -9.3)), lam("curtainSide", () => ({ map: rep(curtainTex().clone(), 0.5, 1) })));
      box(col("#c9a24e"), sx - 6.6, h - 0.5, -10.0, sx + 6.6, h - 0.3, -9.6);
      const seat = col("#a83a3a"), metal = col("#3a3f4c");
      for (const [x, z] of SEATS) kp(b, kit, F + "chairCushion", sx + x, 0, z, 0.95, Math.PI, () => {
        box(seat, sx + x - 0.3, 0.37, z - 0.24, sx + x + 0.3, 0.45, z + 0.22);
        box(seat, sx + x - 0.3, 0.45, z + 0.22, sx + x + 0.3, 0.98, z + 0.3);
        box(metal, sx + x - 0.28, 0, z - 0.2, sx + x - 0.24, 0.37, z + 0.26); box(metal, sx + x + 0.24, 0, z - 0.2, sx + x + 0.28, 0.37, z + 0.26);
      });
      // lava stage: cars, barriers and light posts around the crowd
      // behind the crowd (seats end at z 10.75) and inside the stage cameras' narrow frame; per-model heights
      [["taxi", -4.5, 15, 0.6], ["police", 4.5, 14.5, -0.7], ["sedan", -8, 13, -0.3], ["van", 8, 13.5, 0.4], ["suv", 0, 17, 0.2]].forEach(([n, x, z, yw]) => kp(b, kit, CA + n, sx + (x as number), 0, z as number, CAR_H[n as string], yw as number));
      for (let x = -9; x <= 9; x += 1.8) kp(b, kit, "racing-kit/barrierRed", sx + x, 0, 11.8, 0.9);
      for (const s2 of [-1, 1]) for (const z of [0, 7, 14]) { kp(b, kit, RK + "light-square", sx + s2 * 9.6, 0, z, 5, s2 * Math.PI / 2); kp(b, kit, "road-block-kit/pillar-long", sx + s2 * 8.6, 0, z + 3.5, 1.2); }
      [-26, -16, 16, 26].forEach((x) => kp(b, kit, CK + (Math.abs(x) > 20 ? "building-skyscraper-a" : "building-skyscraper-b"), sx + x, 0, -22, 22));
      // sound towers, side LED screens and flags (open-air stage)
      for (const sd of [-1, 1]) {
        const tx = sx + sd * 8.2;
        box(col("#2b2f3a"), tx - 0.7, 0, -9.0, tx + 0.7, 7.0, -8.0);
        for (let k = 0; k < 4; k++) box(col("#444a58"), tx - 0.6, 0.4 + k * 1.6, -7.98, tx + 0.6, 1.5 + k * 1.6, -7.9);
        const scr = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 4.6), unlit(sign("signSide" + sd, sd < 0 ? "AO VIVO" : "PALCO", "#1d3f7a", "#ffffff", 512, 900, 110)));
        scr.position.set(sx + sd * 11.2, 3.6, -7.5); scr.rotation.y = -sd * 0.28; R.add(scr);
        box(col("#2b2f3a"), sx + sd * 11.2 - 0.1, 0, -7.7, sx + sd * 11.2 + 0.1, 1.3, -7.6);
      }
      flag(sx - 5.0, -9.4, 8.5); flag(sx + 5.0, -9.4, 8.5); flag(sx - 12, -4, 8); flag(sx + 12, -4, 8);
      for (const [x, z, hh, n] of [[-14, 6, 7, "tree_fat"], [14, 8, 7, "tree_oak"], [-16, -2, 6, "tree_default"], [16, -1, 6.5, "tree_detailed"]] as const) prop(b, kit, n, sx + x, 0, z, hh);

    }
    b.build(R);
    // ---- the lava floor (theatre): a disc that grows from the stage front, glowing past the tone map's white ----
    this.lavaMat = new THREE.ShaderMaterial({
      uniforms: { uR: { value: 0 }, uT: { value: 0 }, uC: { value: new THREE.Vector2(SX.stage, ST.lavaZ) }, map: { value: (() => { const t = lavaTex(); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; })() } },
      vertexShader: "varying vec2 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: `uniform float uR, uT; uniform vec2 uC; uniform sampler2D map; varying vec2 vW;
        void main(){ vec2 q = vW - uC; float d = length(q), wob = 0.35 * sin(atan(q.y, q.x) * 7.0 + uT * 3.0);
          if (d > uR + wob) discard;
          vec3 a = texture2D(map, vW * 0.17 + vec2(uT * 0.03, uT * 0.02)).rgb, c = texture2D(map, vW * 0.11 - vec2(uT * 0.02, -uT * 0.025)).rgb;
          vec3 col = mix(a, c, 0.35);
          col = mix(col, vec3(1.0, 0.92, 0.55), smoothstep(uR + wob - 0.3, uR + wob, d));
          gl_FragColor = vec4(col * vec3(1.35, 1.0, 0.8), 1.0); }`,
    });
    this.lava = new THREE.Mesh(quadUp(SX.stage - 30, SX.stage + 30, -9, 30, 1, 1, 0.025), this.lavaMat);
    this.lava.layers.set(NOINK); this.lava.visible = false; this.lava.frustumCulled = false;
    R.add(this.lava);
    this.lava2 = new THREE.Mesh(quadUp(SX.stage - 6.5, SX.stage + 6.5, -10, ST.stageZ, 1, 1, ST.stageH + 0.03), this.lavaMat); // the stage top glows too
    this.lava2.layers.set(NOINK); this.lava2.visible = false; this.lava2.frustumCulled = false;
    R.add(this.lava2);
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
    const Rr = THREE.MathUtils.clamp(dist * 1.15 + 9, 14, 60);
    this.sun.position.copy(focus).addScaledVector(sunDir, 220); this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera;
    sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 20; sc.far = 480; sc.updateProjectionMatrix();
    this.sun.shadow.bias = L.bias; this.sun.shadow.normalBias = L.normalBias * (Rr / 12);
    // the lava glow: warm key, orange lift in the shade, warm cards (theatre after "lava")
    const lk = s.place === "stage" ? smooth((t - LAVA_AT) / 0.8) : 0;
    const mixv = (a: number[], b: number[]) => a.map((v, i) => v + (b[i] - v) * lk) as [number, number, number];
    TONE.uLitCol.value.set(...mixv(L.lit, [1.5, 1.02, 0.66])); TONE.uShadeCol.value.set(...mixv(L.shade, [0.42, 0.2, 0.14])); TONE.uShadeLift.value.set(...mixv(L.lift, [0.2, 0.07, 0.02]));
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(...K.bounce); TONE.uSat.value = K.sat;
    CHAR.uCharTint.value.set(...mixv(L.charTint, [1.08, 0.84, 0.7])); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);
    const su = this.skyMat.uniforms;
    K.sky.c.forEach((h, i) => untone(h, su["c" + i].value));
    const e = K.sky.e.map((deg) => THREE.MathUtils.degToRad(deg));
    su.e.value.set(e[1], e[2], e[3], e[4]);
    this.sky.position.copy(cam.position);
    untone(L.fog, this.fog.color); this.fog.near = OUTDOOR[s.place] ? L.fogNear : 60; this.fog.far = OUTDOOR[s.place] ? L.fogFar : 600;
    scene.fog = this.fog; scene.background = null;
    for (let i = 0; i < this.clouds.length; i++) {
      const { m, off } = this.clouds[i], mat = m.material as THREE.MeshBasicMaterial;
      m.position.set(cam.position.x + off.x, off.y, cam.position.z + off.z);
      m.lookAt(cam.position.x, m.position.y, cam.position.z);
      mat.map = this.cloudMaps[s.light][i % 4];
    }
    // lobby door + lava
    const op = doorOpen(t);
    for (const d of this.doors) d.position.x = d.userData.x0 + d.userData.s * (LB.door.w / 2 - 0.05) * op;
    this.lava.visible = s.place === "stage" && t >= PUDDLE_AT;
    this.lavaMat.uniforms.uR.value = t < LAVA_AT ? 0.25 + 1.0 * smooth((t - PUDDLE_AT) / (LAVA_AT - PUDDLE_AT)) : 1.25 + 21 * clamp01((t - LAVA_AT) / 1.3) ** 0.8;
    this.lava2.visible = s.place === "stage" && t >= LAVA_AT + 0.9;
    this.lavaMat.uniforms.uT.value = t;
    // ---- cast ----
    const right = V(0, 0, 0).setFromMatrixColumn(cam.matrixWorld, 0);
    const st = stage(id, t, { pos: cam.position, right, sun: sunDir });
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    let ai = 0;
    const used: Actor[] = [];
    for (const p of st.places) {
      const sc2 = p.scale ?? 1;
      if (!this.frustum.intersectsSphere(this.sph.set(this.v.set(p.x, p.y + 1.1 * sc2, p.z), 1.6 * sc2))) continue;
      const a = this.actor(ai++);
      const [w, h, k] = p.size ?? [300, 500, 0.5];
      a.r = this.pool.req(p.key, w, h, k, p.draw);
      a.mesh.visible = true;
      a.mesh.position.set(p.x, p.y, p.z);
      a.mesh.rotation.set(0, p.yaw ?? Math.atan2(cam.position.x - p.x, cam.position.z - p.z), p.roll ?? 0);
      a.mesh.scale.set(p.mirror ? -sc2 : sc2, sc2, sc2);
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
      else if (p.yaw !== undefined) e2.mesh.rotation.set(0, p.yaw, p.rot ?? 0);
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
