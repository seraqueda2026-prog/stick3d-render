// "Cidade cenário" world: sky / sun / fog / two-tone light rig from the skill template; our places: the home street,
// the block the cars circle, the new street of cardboard flats with the building at its end, and the TV studio.
import * as THREE from "three";
import { Batch, boxGeo, quad, V, lam, Kit, Ray, house, prop, setSight } from "./build";
import { ctex, grassHD, stoneHD, cloudHD, facadeHD, rep } from "./paint";
import { LIGHTS, LOOK, LightPreset } from "./lights";
import { TONE, CHAR, twoTone, untone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import { FPS, SHOTS, ALL, camAt, ShotDef, smooth, clamp01, HOUSE_Z, BLOCK, RING, SET_X, SET_L, SET_R, BLD_Z, FLAT_Z, FLAT_W, FLAT_H, FLAT_T, flatRise, DOOR, DOOR_W, DOOR_HT, doorOpen, SC, S_DOOR, SCREEN, SCREEN_W, SCREEN_H, TVCAMS, LAMPS, CRATES, N_RING_CARS, ringCar, dadoCar, spotAt, CarPose } from "./story";

export const loadKit = () => Promise.resolve({} as Kit);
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
/** per-shot sun (camera-relative az/el overrides): the room has no ceiling, so its sun stays high */
const SUN_SHOT: Record<number, { az?: number; el?: number }> = { 6: { az: 150, el: 72 } };

const asphalt = () => ctex("asphaltHD", 1024, 1024, (g, r) => {
  g.fillStyle = "#5a5d6e"; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 2600; i++) { g.fillStyle = r() < 0.5 ? "rgba(0,0,0,.08)" : "rgba(255,255,255,.06)"; g.fillRect(r() * 1024, r() * 1024, 3 + r() * 5, 3 + r() * 5); }
});
const unlit = (key: string, w: number, h: number, map: THREE.Texture, glow = 1) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, color: new THREE.Color(glow, glow, glow), side: THREE.DoubleSide }));
  m.layers.set(NOINK); m.name = key;
  return m;
};
function quadUp(x0: number, x1: number, z0: number, z1: number, u: number, v: number, y = 0) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z1, x1, y, z0, x0, y, z0], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  return g;
}
const rng = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const cyl = (r0: number, r1: number, h: number, n = 12) => new THREE.CylinderGeometry(r0, r1, h, n);
const at = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1));
const sightLines = (): Ray[] => {
  const out: Ray[] = [];
  for (const s of ALL) for (let f = s.a - 8; f < s.b + 8; f += 3) {
    const c = camAt(s.id, Math.min(SHOTS[SHOTS.length - 1].b - 1, Math.max(0, f))), o = V(...c.pos), look = V(...c.look);
    const fw = look.clone().sub(o), len = fw.length();
    fw.normalize();
    const rt = fw.clone().cross(V(0, 1, 0)).normalize(), up = rt.clone().cross(fw);
    const ty = Math.tan((c.fov * Math.PI) / 360), tx = ty * (9 / 16);
    for (const [sx, sy] of [[0, 0], [-0.6, 0], [0.6, 0], [0, 0.6], [0, -0.4]])
      out.push({ o, d: fw.clone().addScaledVector(rt, sx * tx).addScaledVector(up, sy * ty), len, core: sx === 0 && sy === 0 });
  }
  return out;
};

const mat = (col: THREE.ColorRepresentation) => twoTone(new THREE.MeshLambertMaterial({ color: col }));
const glowMat = (r: number, g: number, b: number) => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) }); return m; };
const bx = (g: THREE.Object3D, m: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
  const o = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m); o.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  o.castShadow = true; o.receiveShadow = true; g.add(o); return o;
};
/** cartoon convertible, local +x forward, wheels on y = 0 */
const makeCar = (col: string) => {
  const g = new THREE.Group(), body = mat(col), dark = mat("#2a2632"), chrome = mat("#d9dde4"), seat = mat("#5a3424");
  bx(g, body, -2.0, 0.3, -0.9, 2.0, 0.82, 0.9);
  bx(g, body, 0.7, 0.82, -0.88, 2.0, 0.94, 0.88);            // hood
  bx(g, body, -2.0, 0.82, -0.88, -1.05, 0.98, 0.88);         // rear deck
  for (const s of [-1, 1]) bx(g, body, -1.05, 0.82, s * 0.88 - 0.08, 0.7, 0.98, s * 0.88 + 0.08); // doors' top rail
  bx(g, seat, -1.0, 0.6, -0.78, -0.62, 1.22, 0.78);          // back seat rest
  bx(g, seat, -0.95, 0.6, -0.78, -0.2, 0.78, 0.78);
  const ws = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 1.6), new THREE.MeshLambertMaterial({ color: "#bfe4ff", transparent: true, opacity: 0.45 }));
  ws.position.set(0.66, 1.18, 0); ws.rotation.z = 0.35; g.add(ws);
  bx(g, chrome, 2.0, 0.32, -0.92, 2.12, 0.48, 0.92); bx(g, chrome, -2.12, 0.32, -0.92, -2.0, 0.48, 0.92);
  const hl = glowMat(2.2, 2.1, 1.6);
  for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.3), hl); l.position.set(2.02, 0.66, s * 0.58); g.add(l); }
  const tl = glowMat(1.6, 0.15, 0.15);
  for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.26), tl); l.position.set(-2.02, 0.7, s * 0.6); g.add(l); }
  const wg = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 20); wg.rotateX(Math.PI / 2);
  const hg = new THREE.CylinderGeometry(0.16, 0.16, 0.28, 12); hg.rotateX(Math.PI / 2);
  for (const x of [-1.3, 1.3]) for (const s of [-1, 1]) {
    const w = new THREE.Mesh(wg, dark); w.position.set(x, 0.34, s * 0.82); w.castShadow = true; g.add(w);
    const h = new THREE.Mesh(hg, chrome); h.position.set(x, 0.34, s * 0.82); g.add(h);
  }
  return g;
};
const placeCar = (g: THREE.Object3D, c: CarPose) => { g.position.set(...c.p); g.rotation.set(0, c.yaw, 0); g.scale.setScalar(0.8); };
/** studio spotlight (fresnel): housing along local +z, lens at the front */
const makeSpot = (lens: THREE.Material) => {
  const g = new THREE.Group(), black = mat("#2b2833"), steel = mat("#8d93a0");
  const hg = new THREE.CylinderGeometry(0.5, 0.42, 0.9, 24); hg.rotateX(Math.PI / 2);
  const h = new THREE.Mesh(hg, black); h.castShadow = true; g.add(h);
  const lg = new THREE.CircleGeometry(0.43, 28); lg.translate(0, 0, 0.455);
  const l = new THREE.Mesh(lg, lens); l.layers.set(NOINK); g.add(l);
  for (const [x, y, w, hh] of [[0, 0.62, 1.0, 0.04], [0, -0.62, 1.0, 0.04], [0.62, 0, 0.04, 1.0], [-0.62, 0, 0.04, 1.0]] as const) {
    const d = new THREE.Mesh(new THREE.BoxGeometry(w, hh, 0.36), black); d.position.set(x * 0.9, y * 0.9, 0.62); d.rotation.set(-y * 0.5, x * 0.5, 0); g.add(d);
  }
  bx(g, steel, -0.62, -0.08, -0.06, -0.56, 0.08, 0.06); bx(g, steel, 0.56, -0.08, -0.06, 0.62, 0.08, 0.06);
  bx(g, steel, -0.62, -0.72, -0.06, 0.62, -0.62, 0.06); bx(g, steel, -0.62, -0.72, -0.06, -0.56, 0.0, 0.06); bx(g, steel, 0.56, -0.72, -0.06, 0.62, 0.0, 0.06);
  return g;
};
/** a cardboard flat: painted facade in front (+z), plywood and braces behind; pivot on its base line */
const makeFlat = (i: number) => {
  const g = new THREE.Group(), inner = new THREE.Group();
  const st = [{ wall: "#ecdab2", shutter: "#3f6fb5" }, { wall: "#d8a95f", shutter: "#2f6a43" }, { wall: "#c47a5c", shutter: "#2f5f6a" }, { wall: "#e2c49a", shutter: "#8c3b4a" }, { wall: "#cc9a6c", shutter: "#3f6fb5" }][i % 5];
  const front = lam(`flat${i % 5}`, () => ({ map: facadeHD(`flat${i % 5}`, FLAT_W, FLAT_H, { ...st, door: true }) }));
  const pg = new THREE.PlaneGeometry(FLAT_W, FLAT_H); pg.translate(0, FLAT_H / 2, 0.035);
  const fm = new THREE.Mesh(pg, front); fm.castShadow = true; fm.receiveShadow = true; inner.add(fm);
  const ply = mat("#c9a774"), brace = mat("#9a7448");
  bx(inner, ply, -FLAT_W / 2, 0, -0.03, FLAT_W / 2, FLAT_H, 0.03);
  for (const x of [-FLAT_W / 2 + 0.1, 0, FLAT_W / 2 - 0.1]) bx(inner, brace, x - 0.06, 0, -0.12, x + 0.06, FLAT_H, -0.03);
  bx(inner, brace, -FLAT_W / 2, FLAT_H * 0.5 - 0.06, -0.12, FLAT_W / 2, FLAT_H * 0.5 + 0.06, -0.03);
  const d = new THREE.Mesh(new THREE.BoxGeometry(0.1, Math.hypot(FLAT_W / 2, FLAT_H * 0.5), 0.08), brace);
  d.position.set(-FLAT_W / 4, FLAT_H * 0.25, -0.16); d.rotation.z = -Math.atan2(FLAT_W / 2, FLAT_H * 0.5); d.castShadow = true; inner.add(d);
  g.add(inner); g.rotation.order = "YXZ";
  return g;
};
/** TV camera on a tripod, lens along local +z */
const makeTvCam = (tally: THREE.Material) => {
  const g = new THREE.Group(), black = mat("#2b2833"), grey = mat("#5d6170"), blue = mat("#3f6fb5");
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + 0.5, leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.35, 8), grey);
    leg.position.set(Math.cos(a) * 0.22, 0.62, Math.sin(a) * 0.22); leg.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35); leg.castShadow = true; g.add(leg);
  }
  bx(g, black, -0.08, 1.15, -0.08, 0.08, 1.3, 0.08);
  bx(g, blue, -0.22, 1.3, -0.45, 0.22, 1.72, 0.35);
  const lg = new THREE.CylinderGeometry(0.15, 0.17, 0.4, 18); lg.rotateX(Math.PI / 2);
  const lens = new THREE.Mesh(lg, black); lens.position.set(0, 1.5, 0.55); lens.castShadow = true; g.add(lens);
  const gl = new THREE.CircleGeometry(0.12, 18); const glass = new THREE.Mesh(gl, glowMat(0.35, 0.55, 0.9)); glass.position.set(0, 1.5, 0.755); glass.layers.set(NOINK); g.add(glass);
  bx(g, black, 0.22, 1.5, -0.5, 0.42, 1.72, -0.2);         // viewfinder
  bx(g, grey, -0.04, 1.38, -1.0, 0.04, 1.44, -0.45);        // pan handle
  const t = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.06), tally); t.position.set(0, 1.78, 0.32); g.add(t);
  const t2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.06), tally); t2.position.set(0, 1.78, -0.46); g.add(t2);
  return g;
};
/** studio lamp on a stand; the head (child 0) aims with lookAt */
const makeLamp = (face: THREE.Material) => {
  const g = new THREE.Group(), black = mat("#2b2833"), grey = mat("#5d6170");
  const head = new THREE.Group(); head.position.set(0, 2.85, 0);
  const hg = new THREE.CylinderGeometry(0.42, 0.36, 0.6, 22); hg.rotateX(Math.PI / 2);
  const h = new THREE.Mesh(hg, black); h.castShadow = true; head.add(h);
  const fg = new THREE.CircleGeometry(0.37, 24); fg.translate(0, 0, 0.305);
  const fm = new THREE.Mesh(fg, face); fm.layers.set(NOINK); head.add(fm);
  for (const s of [-1, 1]) { const d = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.8, 0.4), black); d.position.set(s * 0.55, 0, 0.45); d.rotation.y = s * 0.5; head.add(d); }
  g.add(head);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.5, 8), grey); pole.position.y = 1.4; pole.castShadow = true; g.add(pole);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2, leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.8, 6), grey);
    leg.position.set(Math.cos(a) * 0.3, 0.3, Math.sin(a) * 0.3); leg.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9); g.add(leg);
  }
  return { g, head };
};

export class World {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight;
  private sky: THREE.Mesh; private skyMat: THREE.ShaderMaterial;
  private fog = new THREE.Fog("#bccbec", 25, 420);
  private sunDisc: THREE.Sprite; private sunHalo: THREE.Sprite;
  private sunCache = new Map<number, THREE.Vector3>();
  private cloudMaps: Record<"day" | "golden", THREE.Texture[]>;
  private clouds: THREE.Mesh[] = [];
  private car: THREE.Group; private ringCars: THREE.Group[] = []; private spot: THREE.Group; private spotLens: THREE.MeshBasicMaterial;
  private flats: { g: THREE.Group; t0: number; side: number }[] = [];
  private door: THREE.Group;
  private tally: THREE.MeshBasicMaterial; private lampFace: THREE.MeshBasicMaterial; private lampHeads: THREE.Group[] = [];
  private screenCv: HTMLCanvasElement; private screenTex: THREE.CanvasTexture; private screenF = -1;
  private onAir: THREE.MeshBasicMaterial;
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();

  constructor(kit: Kit) {
    const R = this.root;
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
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048);
    R.add(this.hemi, this.sun, this.sun.target);
    this.cloudMaps = { day: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.day.cloud)), golden: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.golden.cloud)) };
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.3, d = 620 + (i % 3) * 60;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.cloudMaps.day[i % 4], color: new THREE.Color(1.1, 1.1, 1.1), transparent: true, depthWrite: false, fog: false }));
      const w = 130 + (i % 4) * 30;
      m.position.set(Math.cos(a) * d, 110 + (i % 4) * 38, Math.sin(a) * d + 30); m.scale.set(w, w / 2, 1);
      m.layers.set(NOINK); this.clouds.push(m); R.add(m);
    }

    setSight(sightLines());
    const b = new Batch(), r = rng(11);
    const grass = lam("grassHD", () => ({ map: grassHD() }));
    for (let gx = -900; gx < 900; gx += 60) for (let gz = -900; gz < 900; gz += 60) b.add(quadUp(gx, gx + 60, gz, gz + 60, 15, 15, 0), grass);
    const road = lam("asphaltHD", () => ({ map: rep(asphalt(), 1, 1) }));
    const walk = lam("walkHD", () => ({ map: stoneHD("walkHD", ["#d9d4cb", "#cfc9bf", "#e0dbd2", "#c9c3b8"], "#a9a296") }));
    const paintW = lam("roadPaint", () => ({ color: "#f4f1e6" })), curb = lam("curb", () => ({ color: "#bdb7ad" }));
    const walkBox = (x0: number, x1: number, z0: number, z1: number) => b.add(boxGeo(V(x0, 0, z0), V(x1, 0.12, z1), 3), walk);
    // ---- the home street (along x) ----
    b.add(quadUp(-70, 80, -3.5, 3.5, 30, 1.4, 0.01), road);
    for (let x = -68; x < 78; x += 4) b.add(quadUp(x, x + 2, -0.07, 0.07, 1, 1, 0.016), paintW);
    walkBox(-70, 80, 3.5, 6.2);
    walkBox(-70, 36, -6.2, -3.5); walkBox(44, 80, -6.2, -3.5);
    for (const z of [3.5, -3.5]) b.add(boxGeo(V(-70, 0, z - 0.06), V(80, 0.14, z + 0.06)), curb);
    // north side houses (front faces -z), DADO's at x = 0; south side (front faces +z) with the gap for the new street
    for (const [x, si, h] of [[-36, 2, 8.4], [-24, 5, 7.2], [-12, 1, 9.8], [0, 0, 7.2], [12, 3, 8.4], [24, 6, 7.2], [36, 4, 9.8], [48, 7, 7.2], [60, 2, 8.4]] as const)
      house(b, x, HOUSE_Z, Math.PI, 10, 8, h, si);
    for (const [x, si, h] of [[-36, 6, 7.2], [-24, 3, 8.4], [-12, 4, 7.2], [0, 1, 8.4], [12, 7, 9.8], [24, 0, 7.2], [66, 5, 8.4]] as const)
      house(b, x, -HOUSE_Z, 0, 10, 8, h, si);
    for (const x of [-30, -18, -6, 6, 18, 30, 54]) prop(b, kit, "tree_default", x, 0, 7.0, 5.0 + r(), r() * 6);
    for (const x of [-30, -18, -6, 6, 18, 70]) prop(b, kit, "tree_default", x, 0, -7.0, 5.0 + r(), r() * 6);
    for (const x of [-4.4, 4.4, 2.8]) prop(b, kit, "plant_bush", x, 0, 7.4, 1.1, r() * 6);
    // lamp posts
    const pole = lam("lampPole", () => ({ color: "#3d414c" }));
    for (const x of [-26, -14, -2.2, 10, 22, 34]) {
      b.add(cyl(0.07, 0.09, 3.8, 8), pole, at(x, 1.9, 5.7)); b.add(boxGeo(V(x - 0.08, 3.7, 5.0), V(x + 0.08, 3.8, 5.8)), pole);
      b.add(boxGeo(V(x - 0.2, 3.5, 4.8), V(x + 0.2, 3.72, 5.2)), lam("lampHead", () => ({ color: "#fff4c8" })));
    }
    // the giveaways: a boom mic in the tree, a camera lens in the bush
    const mic = lam("micFur", () => ({ color: "#8a8f99" }));
    b.add(cyl(0.03, 0.03, 1.1, 6), pole, at(-1.65, 3.55, 5.7, 0, 0, Math.PI / 2));
    b.add(cyl(0.16, 0.16, 0.5, 10), mic, at(-0.9, 3.4, 5.7, 0, 0, Math.PI / 2));
    b.add(cyl(0.12, 0.14, 0.4, 14), lam("lensBody", () => ({ color: "#26222e" })), at(2.8, 0.7, 6.9, 0, Math.PI / 2, 0));
    // ---- the block the cars circle ----
    const [kx, , kz] = BLOCK, OUT = RING + 3.5, IN = RING - 3.5;
    b.add(quadUp(kx - OUT, kx + OUT, kz - OUT, kz + OUT, 12, 12, 0.01), road);
    b.add(boxGeo(V(kx - IN, 0, kz - IN), V(kx + IN, 0.12, kz + IN), 3), walk);
    b.add(quadUp(kx - IN + 1.5, kx + IN - 1.5, kz - IN + 1.5, kz + IN - 1.5, 8, 8, 0.125), grass);
    for (const [x, z, yaw, si] of [[-7, -7, Math.PI, 0], [7, -7, Math.PI, 3], [-7, 7, 0, 5], [7, 7, 0, 1]] as const) house(b, kx + x, kz + z, yaw, 9, 7, 7.2, si);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.26, d = 34;
      house(b, kx + Math.cos(a) * d, kz + Math.sin(a) * d, -a - Math.PI / 2, 10, 8, [7.2, 8.4, 9.8][i % 3], i);
    }
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, d = 25.5; prop(b, kit, "tree_default", kx + Math.cos(a) * d, 0, kz + Math.sin(a) * d, 5.0 + r(), r() * 6); }
    // ---- the new street (south at x = 40) and the building at its end ----
    b.add(quadUp(SET_X - 4, SET_X + 4, BLD_Z, -3.5, 1.4, 9, 0.01), road);
    for (let z = -6; z > BLD_Z + 2; z -= 4) b.add(quadUp(SET_X - 0.07, SET_X + 0.07, z - 2, z, 1, 1, 0.016), paintW);
    walkBox(SET_X - 6.2, SET_X - 4, BLD_Z, -6.2); walkBox(SET_X + 4, SET_X + 6.2, BLD_Z, -6.2);
    walkBox(SET_X - 9, SET_X + 9, BLD_Z - 0.5, BLD_Z + 3);
    const bw = lam("bldWall", () => ({ map: facadeHD("bldFront", 14, 13, { wall: "#b98a6c", shutter: "#2f5f6a", brick: true }) }));
    const bs = lam("bldSide", () => ({ color: "#a8735a" }));
    const [dx0, , dz0] = DOOR, hw = DOOR_W / 2;
    b.add(quad(V(dx0 - 7, 0, dz0), V(dx0 - hw, 0, dz0), V(dx0 - hw, 13, dz0), V(dx0 - 7, 13, dz0), (7 - hw) / 14, 1), bw);
    b.add(quad(V(dx0 + hw, 0, dz0), V(dx0 + 7, 0, dz0), V(dx0 + 7, 13, dz0), V(dx0 + hw, 13, dz0), 1, 1, (7 + hw) / 14, 0), bw);
    b.add(quad(V(dx0 - hw, DOOR_HT, dz0), V(dx0 + hw, DOOR_HT, dz0), V(dx0 + hw, 13, dz0), V(dx0 - hw, 13, dz0), (7 + hw) / 14, 1, (7 - hw) / 14, DOOR_HT / 13), bw);
    b.add(boxGeo(V(dx0 - 7, 0, dz0 - 10), V(dx0 + 7, 13, dz0 - 0.01)), bs);
    b.add(boxGeo(V(dx0 - hw - 0.15, 0, dz0), V(dx0 + hw + 0.15, DOOR_HT + 0.15, dz0 + 0.1)), lam("doorFrame", () => ({ color: "#efe3c8" })));
    // ---- the studio ----
    const [cx, , cz] = SC;
    const floorM = lam("studioFloor", () => ({ color: "#4a4658" })), wallM = lam("studioWall", () => ({ map: ctex("acoustic", 512, 512, (g) => {
      g.fillStyle = "#2c2a3c"; g.fillRect(0, 0, 512, 512);
      for (let y = 0; y < 512; y += 64) for (let x = 0; x < 512; x += 64) { g.fillStyle = (x + y) % 128 ? "#34324a" : "#292738"; g.fillRect(x + 4, y + 4, 56, 56); }
    }) }));
    b.add(quadUp(cx - 12, cx + 12, cz - 10, cz + 10, 6, 5, 0.08), floorM);
    const tape = lam("tape", () => ({ color: "#ffd23a" }));
    for (const [x, z] of [[cx, cz + 7.6], [cx - 2, cz + 2.6], [cx + 2.4, cz + 2.8]]) { b.add(quadUp(x - 0.3, x + 0.3, z - 0.04, z + 0.04, 1, 1, 0.09), tape); b.add(quadUp(x - 0.04, x + 0.04, z - 0.3, z + 0.3, 1, 1, 0.09), tape); }
    b.add(boxGeo(V(cx - 12.3, 0, cz - 10.3), V(cx + 12.3, 9, cz - 10), 2), wallM);
    for (const s of [-1, 1]) b.add(boxGeo(V(cx + s * 12 - (s > 0 ? 0 : 0.3), 0, cz - 10.3), V(cx + s * 12 + (s > 0 ? 0.3 : 0), 9, cz + 10.3), 2), wallM);
    const [sdx, , sdz] = S_DOOR;
    b.add(boxGeo(V(cx - 12.3, 0, cz + 10), V(sdx - hw, 9, cz + 10.3), 2), wallM);
    b.add(boxGeo(V(sdx + hw, 0, cz + 10), V(cx + 12.3, 9, cz + 10.3), 2), wallM);
    b.add(boxGeo(V(sdx - hw, DOOR_HT, cz + 10), V(sdx + hw, 9, cz + 10.3), 2), wallM);
    const truss = lam("truss", () => ({ color: "#8d93a0" }));
    for (const z of [-6, 0, 6]) b.add(boxGeo(V(cx - 12, 7.6, cz + z - 0.12), V(cx + 12, 7.84, cz + z + 0.12)), truss);
    for (const x of [-8, 0, 8]) b.add(boxGeo(V(cx + x - 0.12, 7.84, cz - 10), V(cx + x + 0.12, 8.08, cz + 10)), truss);
    const crate = lam("crate", () => ({ color: "#3a3d4a" })), edge = lam("crateEdge", () => ({ color: "#b8bcc6" }));
    for (const [x, , z] of CRATES) {
      b.add(boxGeo(V(x - 0.65, 0, z - 0.45), V(x + 0.65, 0.95, z + 0.45)), crate);
      for (const ex of [-0.65, 0.65]) b.add(boxGeo(V(x + ex - 0.04, 0, z - 0.47), V(x + ex + 0.04, 0.97, z + 0.47)), edge);
    }
    // screen frame
    b.add(boxGeo(V(SCREEN[0] - SCREEN_W / 2 - 0.25, SCREEN[1] - SCREEN_H / 2 - 0.25, SCREEN[2] - 0.15), V(SCREEN[0] + SCREEN_W / 2 + 0.25, SCREEN[1] + SCREEN_H / 2 + 0.25, SCREEN[2] - 0.02)), lam("screenFrame", () => ({ color: "#1c1b26" })));
    b.build(R);
    // ---- set pieces built after the sight-line culler ----
    setSight([]);
    this.car = makeCar("#e2453c"); R.add(this.car);
    const ringCols = ["#3f8be0", "#ffd23a", "#3fae5f", "#8e4fd6", "#ff8a1c", "#f4f1ea", "#e2453c"];
    for (let i = 0; i < N_RING_CARS; i++) { const c = makeCar(ringCols[i % ringCols.length]); this.ringCars.push(c); R.add(c); }
    this.spotLens = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 4.1, 3.2) });
    this.spot = makeSpot(this.spotLens); R.add(this.spot);
    FLAT_Z.forEach((z, k) => {
      for (const [side, x] of [[0, SET_L], [1, SET_R]] as const) {
        const g = makeFlat(k * 2 + side);
        g.position.set(x, 0, z); g.rotation.y = side ? -Math.PI / 2 : Math.PI / 2;
        this.flats.push({ g, t0: FLAT_T[k][side], side }); R.add(g);
      }
    });
    // the door: pivot on its left edge, opens inward (-z); white light behind it
    this.door = new THREE.Group(); this.door.position.set(DOOR[0] - hw, 0, DOOR[2]);
    const dm = mat("#7a4a2a");
    bx(this.door, dm, 0, 0, -0.06, DOOR_W, DOOR_HT, 0);
    bx(this.door, mat("#5e3720"), 0.15, 0.25, -0.0, DOOR_W - 0.15, 1.15, 0.02); bx(this.door, mat("#5e3720"), 0.15, 1.35, -0.0, DOOR_W - 0.15, 2.4, 0.02);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), mat("#e8c45a")); knob.position.set(DOOR_W - 0.18, 1.05, 0.06); this.door.add(knob);
    R.add(this.door);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(DOOR_W + 0.4, DOOR_HT + 0.3), glowMat(3.2, 3.1, 2.8)); glow.position.set(DOOR[0], DOOR_HT / 2, DOOR[2] - 0.6); glow.layers.set(NOINK); R.add(glow);
    // studio: outside light through the doorway, cameras, lamps, the screen
    const out = new THREE.Mesh(new THREE.PlaneGeometry(5, 4), glowMat(2.8, 2.75, 2.5)); out.position.set(sdx, 2, cz + 10.9); out.rotation.y = Math.PI; out.layers.set(NOINK); R.add(out);
    this.tally = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.05, 0.05) });
    for (const p of TVCAMS) { const g = makeTvCam(this.tally); g.position.set(...p); g.rotation.y = Math.atan2(sdx - p[0], sdz - p[2]); R.add(g); }
    this.lampFace = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.35, 1.2) });
    for (const p of LAMPS) {
      const { g, head } = makeLamp(this.lampFace); g.position.set(p[0], p[1] - 2.85, p[2]);
      g.children.slice(1).forEach((c) => (c.visible = false));
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 7.6 - p[1], 6), mat("#5d6170")); pipe.position.set(p[0], (7.6 + p[1]) / 2, p[2]); R.add(pipe);
      R.add(g); g.updateMatrixWorld(true); head.lookAt(sdx, 1.6, sdz); this.lampHeads.push(head);
    }
    for (const x of [-8, 8]) for (const z of [-6, 6]) {
      const { g, head } = makeLamp(this.lampFace); g.position.set(cx + x, 7.6 - 2.85 - 0.3, cz + z);
      g.children.slice(1).forEach((c) => (c.visible = false)); R.add(g); g.updateMatrixWorld(true); head.lookAt(cx + x * 0.3, 0, cz + z * 0.3 + 3);
    }
    this.screenCv = document.createElement("canvas"); this.screenCv.width = 720; this.screenCv.height = 800;
    this.screenTex = new THREE.CanvasTexture(this.screenCv); this.screenTex.colorSpace = THREE.SRGBColorSpace; this.screenTex.anisotropy = 8;
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN_W, SCREEN_H), new THREE.MeshBasicMaterial({ map: this.screenTex, toneMapped: false }));
    scr.position.set(...SCREEN); scr.layers.set(NOINK); R.add(scr);
    this.onAir = new THREE.MeshBasicMaterial({ map: ctex("onAir", 512, 128, (g) => {
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, 512, 128); g.fillStyle = "#ffffff"; g.font = "900 84px Inter, Arial"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillStyle = "#c81e2a"; g.fillRect(0, 0, 512, 128); g.fillStyle = "#ffffff"; g.fillText("AO VIVO", 256, 68);
    }), color: new THREE.Color(0.4, 0.4, 0.4) });
    const oa = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), this.onAir); oa.position.set(SCREEN[0], SCREEN[1] + SCREEN_H / 2 + 0.75, SCREEN[2] + 0.02); oa.layers.set(NOINK); R.add(oa);
  }

  /** the studio screen: colour bars, then the live feed of his heart */
  private drawScreen(t: number) {
    const g = this.screenCv.getContext("2d")!, W = 720, H = 800;
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (t < 48.74) {
      const cols = ["#d8d8d8", "#e8e030", "#30d8e0", "#30d040", "#d030c8", "#e03030", "#3040d8"];
      cols.forEach((c, i) => { g.fillStyle = c; g.fillRect((i * W) / 7, 0, W / 7 + 1, H * 0.72); });
      g.fillStyle = "#15141c"; g.fillRect(0, H * 0.72, W, H * 0.28);
      g.fillStyle = "#ffffff"; g.font = "900 60px Inter, Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("AGUARDE...", W / 2, H * 0.86);
      return;
    }
    const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "#1b2140"); gr.addColorStop(1, "#0d0f1e"); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // live badge
    const live = t > 51.3 ? 1 + 0.12 * Math.max(0, 1 - (t - 51.3) / 0.4) : 1, blink = Math.floor(t * 2) % 2 === 0;
    g.save(); g.translate(40, 40); g.scale(live, live);
    g.fillStyle = "#e0202e"; g.beginPath(); g.roundRect(0, 0, 330, 96, 48); g.fill();
    g.fillStyle = blink ? "#ffffff" : "#ff9aa2"; g.beginPath(); g.arc(52, 48, 18, 0, 7); g.fill();
    g.fillStyle = "#ffffff"; g.font = "900 56px Inter, Arial"; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText("AO VIVO", 86, 52);
    g.restore();
    // heart, beating from "batimento"
    const ph = Math.max(0, t - 49.9) * 1.9, beat = t > 49.9 ? Math.exp(-((ph % 1) * 7)) : 0;
    const s = 1.0 + 0.22 * beat;
    g.save(); g.translate(W / 2, 330); g.scale(s * 1.5, s * 1.5);
    g.beginPath(); g.moveTo(0, 95); g.bezierCurveTo(-170, -10, -95, -135, 0, -55); g.bezierCurveTo(95, -135, 170, -10, 0, 95); g.closePath();
    g.fillStyle = "#e8344a"; g.fill(); g.lineWidth = 12; g.strokeStyle = "#241726"; g.stroke();
    g.beginPath(); g.ellipse(-48, -40, 22, 13, -0.7, 0, Math.PI * 2); g.fillStyle = "#ff9aa6"; g.fill();
    g.restore();
    // ECG
    g.strokeStyle = "#3dff7a"; g.lineWidth = 8; g.lineJoin = "round"; g.beginPath();
    for (let x = 0; x <= W; x += 4) {
      const u = (x / W) * 2.2 - t * 1.9, k = u - Math.floor(u);
      const y = k < 0.1 ? 0 : k < 0.14 ? -150 * Math.sin(((k - 0.1) / 0.04) * Math.PI) : k < 0.18 ? 60 * Math.sin(((k - 0.14) / 0.04) * Math.PI) : k < 0.35 ? -18 * Math.sin(((k - 0.18) / 0.17) * Math.PI) : 0;
      if (x === 0) g.moveTo(x, 590 + y); else g.lineTo(x, 590 + y);
    }
    g.stroke();
    g.fillStyle = "#3dff7a"; g.font = "900 64px Inter, Arial"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(`♥ ${142 + Math.round(6 * Math.sin(t * 1.3))} BPM`, W / 2, 690);
    if (t > 52.4) {
      const k = clamp01((t - 52.4) / 0.3);
      g.globalAlpha = k; g.fillStyle = "#ffd23a"; g.fillRect(0, 735, W, 65);
      g.fillStyle = "#241726"; g.font = "900 40px Inter, Arial, \"Noto Color Emoji\""; g.fillText("🌍 AUDIÊNCIA: O MUNDO INTEIRO", W / 2, 770); g.globalAlpha = 1;
    }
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
    const az = THREE.MathUtils.degToRad(SUN_SHOT[id]?.az ?? L.az), el = THREE.MathUtils.degToRad(SUN_SHOT[id]?.el ?? L.el);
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
    cam.fov = c.fov; cam.near = 0.15; cam.far = 1500; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look), dist = cam.position.distanceTo(focus);
    cam.layers.enable(NOINK);
    const K = LOOK[s.light], sunDir = this.shotSun(id, s, L);
    const inside = false;
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI * (inside ? 1.25 : 1);
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    let Rr = THREE.MathUtils.clamp(dist * 1.15 + 7, 12, 95);
    if (s.light === "golden") Rr = Math.max(Rr, 30);
    if (s.place === "studio" || f >= 612 && f < 718) Rr = Math.max(Rr, 30);
    this.sun.position.copy(focus).addScaledVector(sunDir, 220); this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera;
    sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 20; sc.far = 480; sc.updateProjectionMatrix();
    this.sun.shadow.bias = L.bias; this.sun.shadow.normalBias = L.normalBias * (Rr / 12);
    TONE.uLitCol.value.set(...L.lit); TONE.uShadeCol.value.set(...L.shade); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(...LOOK[s.light].bounce); TONE.uSat.value = LOOK[s.light].sat;
    CHAR.uCharTint.value.set(...L.charTint); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);
    const su = this.skyMat.uniforms;
    K.sky.c.forEach((h, i) => untone(h, su["c" + i].value));
    const e = K.sky.e.map((deg) => THREE.MathUtils.degToRad(deg));
    su.e.value.set(e[1], e[2], e[3], e[4]);
    this.sky.position.copy(cam.position);
    untone(L.fog, this.fog.color); this.fog.near = L.fogNear; this.fog.far = L.fogFar;
    scene.fog = this.fog; scene.background = null;
    const showSun = false;
    this.sunDisc.visible = this.sunHalo.visible = showSun;
    if (showSun) {
      this.sunDisc.position.copy(cam.position).addScaledVector(sunDir, 900);
      this.sunDisc.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(1.7)));
      this.sunHalo.position.copy(this.sunDisc.position); this.sunHalo.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(24)));
      (this.sunHalo.material as THREE.SpriteMaterial).color.set(L.sunDisc).multiplyScalar(1.3);
    }
    for (let i = 0; i < this.clouds.length; i++) {
      const m = this.clouds[i], mat = m.material as THREE.MeshBasicMaterial;
      m.lookAt(cam.position.x, m.position.y, cam.position.z); mat.map = this.cloudMaps[s.light][i % 4];
    }
    // ---- set pieces ----
    const pl = s.place;
    this.car.visible = pl !== "studio";
    placeCar(this.car, dadoCar(t));
    for (let i = 0; i < this.ringCars.length; i++) placeCar(this.ringCars[i], ringCar(i, t));
    const sp = spotAt(t);
    this.spot.visible = sp.on; this.spot.position.set(...sp.p); this.spot.rotation.set(sp.rx, sp.ry, sp.rz);
    for (const fl of this.flats) {
      const u = pl === "drive" || pl === "door" ? flatRise(t, fl.t0) : 1;
      fl.g.rotation.x = -(Math.PI / 2) * (1 - Math.min(1, u)) - (u > 1 ? (u - 1) : 0);
    }
    this.door.rotation.y = pl === "door" ? 1.75 * doorOpen(t) : 0;
    const tal = t > 45.76 ? 1 : 0;
    this.tally.color.setRGB(0.25 + 3.8 * tal, 0.05 + 0.3 * tal, 0.05 + 0.3 * tal);
    const flare = smooth((t - 46.5) / 0.25);
    this.lampFace.color.setRGB(1.2 + 1.5 * flare, 1.15 + 1.4 * flare, 1.0 + 1.1 * flare);
    this.onAir.color.setScalar(t > 51.3 ? 1.6 + 0.6 * (Math.floor(t * 2) % 2) : 0.4);
    if (pl === "studio" && this.screenF !== f) { this.screenF = f; this.drawScreen(t); this.screenTex.needsUpdate = true; }
    // ---- cast + effects ----
    const right = V(0, 0, 0).setFromMatrixColumn(cam.matrixWorld, 0);
    const st = stage(id, t, { pos: cam.position, right });
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    let ai = 0;
    const used: Actor[] = [];
    for (const p of st.places) {
      const sc2 = p.scale ?? 1;
      if (!this.frustum.intersectsSphere(this.sph.set(this.v.set(p.x, p.y + 1.1 * sc2, p.z), 3.5))) continue;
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
      else if (p.wallYaw !== undefined) e2.mesh.rotation.set(0, p.wallYaw, p.rot ?? 0);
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
