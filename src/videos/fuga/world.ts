// "Fuga da ilha" world: sky / sun / fog / two-tone light rig from the skill template; our places: the home street on
// the TV island, the one road out (a causeway over the sea), the forest with its grid of trails (the "board"), the
// giant spotlight towers, camera drones, the beach and the open sea.
import * as THREE from "three";
import { Batch, boxGeo, V, lam, Kit, Ray, house, prop, setSight } from "./build";
import { ctex, grassHD, stoneHD, cloudHD, rep } from "./paint";
import { LIGHTS, LOOK, LightPreset, LName } from "./lights";
import { TONE, CHAR, twoTone, untone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import { FPS, SHOTS, ALL, camAt, ShotDef, smooth, clamp01, HOUSE_Z, ISL, ISL_R, SHORE, SPOT_AT, FB, TX, TZ, TRAIL_N, TOWERS, TOWER_H, towerOn, floodK, N_JAM, jamCar, dadoCar, northZ, beachZ, CarPose, V3 } from "./story";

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
const SUN_SHOT: Record<number, { az?: number; el?: number }> = { 3: { az: 150, el: 14 }, 4: { az: 140, el: 14 } };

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
/** giant spotlight tower: lattice legs + platform (static, into the batch) */
const towerBatch = (b: Batch, x: number, z: number, steel: THREE.Material) => {
  const H = TOWER_H, w0 = 1.6, w1 = 0.7;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const g = new THREE.CylinderGeometry(0.09, 0.14, Math.hypot(H, w0 - w1), 6);
    const tilt = Math.atan2(w0 - w1, H);
    b.add(g, steel, new THREE.Matrix4().compose(V(x + sx * (w0 + w1) / 2, H / 2, z + sz * (w0 + w1) / 2), new THREE.Quaternion().setFromEuler(new THREE.Euler(sz * tilt, 0, -sx * tilt)), V(1, 1, 1)));
  }
  for (let y = 3; y < H; y += 3.2) {
    const k = y / H, w = w0 + (w1 - w0) * k;
    for (const s of [-1, 1]) {
      b.add(boxGeo(V(x - w, y - 0.05, z + s * w - 0.05), V(x + w, y + 0.05, z + s * w + 0.05)), steel);
      b.add(boxGeo(V(x + s * w - 0.05, y - 0.05, z - w), V(x + s * w + 0.05, y + 0.05, z + w)), steel);
    }
  }
  b.add(boxGeo(V(x - 1.6, H, z - 1.6), V(x + 1.6, H + 0.25, z + 1.6)), steel);
};
/** the tower's lamp head: housing along local +z, lens at the front (aimed with lookAt) */
const makeHead = (lens: THREE.Material) => {
  const g = new THREE.Group(), black = mat("#2b2833");
  const hg = new THREE.CylinderGeometry(1.5, 1.25, 1.8, 24); hg.rotateX(Math.PI / 2);
  const h = new THREE.Mesh(hg, black); g.add(h);
  const lg = new THREE.CircleGeometry(1.35, 28); lg.translate(0, 0, 0.91);
  const l = new THREE.Mesh(lg, lens); l.layers.set(NOINK); g.add(l);
  return g;
};
/** soft light cone, apex at the origin, opening along local -y (length 1, scaled per frame) */
const BEAM_GEO = (() => { const g = new THREE.ConeGeometry(1, 1, 28, 1, true); g.translate(0, -0.5, 0); return g; })();
const beamTex = () => ctex("beamGrad", 64, 256, (g) => {
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0.3)");
  g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
});
/** camera drone: body, arms, rotors, a lens and a red tally light; local +z = lens */
const makeDrone = (tally: THREE.Material) => {
  const g = new THREE.Group(), black = mat("#2b2833"), grey = mat("#8d93a0"), blue = mat("#3f6fb5");
  bx(g, blue, -0.35, -0.12, -0.35, 0.35, 0.12, 0.35);
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.06, 0.06), grey); arm.position.set(sx * 0.38, 0.05, sz * 0.38); arm.rotation.y = -sx * sz * Math.PI / 4; g.add(arm);
    const rot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.02, 18), mat("#c3c8d2")); rot.position.set(sx * 0.72, 0.16, sz * 0.72); g.add(rot);
  }
  const lg = new THREE.CylinderGeometry(0.14, 0.16, 0.3, 16); lg.rotateX(Math.PI / 2);
  const lens = new THREE.Mesh(lg, black); lens.position.set(0, -0.2, 0.36); g.add(lens);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.11, 16), glowMat(0.35, 0.55, 0.9)); glass.position.set(0, -0.2, 0.515); glass.layers.set(NOINK); g.add(glass);
  const t = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), tally); t.position.set(0, 0.18, 0.3); g.add(t);
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.castShadow = true; });
  return g;
};
const waterTex = () => ctex("seaHD", 512, 512, (g, r) => {
  g.fillStyle = "#1f8fbf"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 140; i++) {
    const x = r() * 512, y = r() * 512, w = 20 + r() * 50;
    g.strokeStyle = r() < 0.5 ? "rgba(140,225,240,.55)" : "rgba(15,90,150,.45)"; g.lineWidth = 4; g.lineCap = "round";
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y - 6, x + w, y); g.stroke();
  }
});
const ring = (r0: number, r1: number, y: number) => { const g = new THREE.RingGeometry(r0, r1, 160, 1); g.rotateX(-Math.PI / 2); g.translate(ISL[0], y, ISL[2]); return g; };
const inIsland = (x: number, z: number, m = 0) => Math.hypot(x - ISL[0], z - ISL[2]) < ISL_R - m;
const onTrail = (x: number, z: number, m: number) =>
  TX.some((tx) => Math.abs(x - tx) < m && z > 76 && z < (tx === FB[0] ? TRAIL_N + 4 : 124)) || TZ.some((tz) => Math.abs(z - tz) < m && x > 76 && x < 144);
const MOON_DIR = new THREE.Vector3(-0.14, 0.2, 1).normalize();
/** each tower's beam target (sweeps a little) */
const beamTarget = (i: number, t: number): V3 => {
  const z0 = t > 48.5 ? 150 : northZ(t);
  return [110 + 12 * Math.sin(t * 0.9 + i * 1.7), 0, z0 - 6 + 14 * Math.cos(t * 0.7 + i * 2.3)];
};
export const dronePos = (i: number, t: number): V3 => {
  const z = t > 48.6 ? beachZ(t) : northZ(t);
  const sea = t > 48.6, ox = (sea ? [-4.5, 3.8, -1.6, 6.0] : [-3.2, 2.6, -1.0, 4.2])[i], oy = (sea ? [5.2, 6.4, 7.6, 4.6] : [4.6, 5.4, 6.6, 3.8])[i], oz = (sea ? [7, 9.5, 13, 11] : [-4.5, -3.2, -7.5, -6.5])[i];
  return [110 + ox + 0.4 * Math.sin(t * 2.1 + i), oy + 0.25 * Math.sin(t * 3.3 + i * 2), z + oz];
};
export const droneIn = (t: number) => smooth((t - 47.5) / 0.6);

export class World {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight;
  private sky: THREE.Mesh; private skyMat: THREE.ShaderMaterial;
  private fog = new THREE.Fog("#bccbec", 25, 420);
  private sunDisc: THREE.Sprite; private sunHalo: THREE.Sprite;
  private moon: THREE.Sprite; private moonHalo: THREE.Sprite; private stars: THREE.Points;
  private sunCache = new Map<number, THREE.Vector3>();
  private cloudMaps: Record<"day" | "golden", THREE.Texture[]>;
  private clouds: THREE.Mesh[] = [];
  private car: THREE.Group; private jam: THREE.Group[] = []; private spot: THREE.Group;
  private heads: THREE.Group[] = []; private lenses: THREE.MeshBasicMaterial[] = []; private beams: THREE.Mesh[] = [];
  private drones: THREE.Group[] = []; private tally: THREE.MeshBasicMaterial;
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
    this.moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: discTex(), color: new THREE.Color(2.0, 2.0, 1.85), fog: false, depthWrite: false }));
    this.moonHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: new THREE.Color(0.35, 0.4, 0.6), fog: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending }));
    this.moon.renderOrder = -0.5; this.moonHalo.renderOrder = -0.4;
    for (const m of [this.moon, this.moonHalo]) { m.frustumCulled = false; m.layers.set(NOINK); R.add(m); }
    {
      const r = rng(5), n = 900, pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2, y = 0.06 + 0.94 * Math.sqrt(r()), h = Math.sqrt(1 - y * y);
        pos.set([Math.cos(a) * h * 1000, y * 1000, Math.sin(a) * h * 1000], i * 3);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: new THREE.Color(1.3, 1.3, 1.5), size: 2.2, sizeAttenuation: false, fog: false, depthWrite: false }));
      this.stars.frustumCulled = false; this.stars.layers.set(NOINK); this.stars.renderOrder = -0.6; R.add(this.stars);
    }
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
    // ---- island, beach, sea ----
    const grass = lam("grassHD", () => ({ map: grassHD() }));
    const disc = new THREE.CircleGeometry(ISL_R, 160); disc.rotateX(-Math.PI / 2); disc.translate(ISL[0], 0, ISL[2]);
    { const uv = disc.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 80, uv.getY(i) * 80); }
    b.add(disc, grass);
    b.add(ring(ISL_R - 1, SHORE, 0.015), lam("sand", () => ({ color: "#e9d3a0" })));
    b.add(ring(SHORE - 0.3, SHORE + 1.4, -0.07), lam("foam", () => ({ color: "#f4fbff" })));
    const sea = new THREE.PlaneGeometry(5000, 5000); sea.rotateX(-Math.PI / 2); sea.translate(ISL[0], -0.12, ISL[2]);
    { const uv = sea.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 250, uv.getY(i) * 250); }
    b.add(sea, lam("seaHD", () => ({ map: waterTex() })));
    const road = lam("asphaltHD", () => ({ map: rep(asphalt(), 1, 1) }));
    const walk = lam("walkHD", () => ({ map: stoneHD("walkHD", ["#d9d4cb", "#cfc9bf", "#e0dbd2", "#c9c3b8"], "#a9a296") }));
    const paintW = lam("roadPaint", () => ({ color: "#f4f1e6" })), curb = lam("curb", () => ({ color: "#bdb7ad" }));
    const walkBox = (x0: number, x1: number, z0: number, z1: number) => b.add(boxGeo(V(x0, 0, z0), V(x1, 0.12, z1), 3), walk);
    // ---- the home street (along x) and the one road out (east, then a causeway over the sea) ----
    b.add(quadUp(-70, 230, -3.5, 3.5, 60, 1.4, 0.01), road);
    for (let x = -68; x < 1400; x += 4) b.add(quadUp(x, x + 2, -0.07, 0.07, 1, 1, 0.016), paintW);
    walkBox(-70, 80, 3.5, 6.2); walkBox(-70, 80, -6.2, -3.5);
    for (const z of [3.5, -3.5]) b.add(boxGeo(V(-70, 0, z - 0.06), V(80, 0.14, z + 0.06)), curb);
    const conc = lam("concrete", () => ({ color: "#c9c4bb" }));
    b.add(boxGeo(V(225, -2.5, -4.4), V(1400, 0.0, 4.4)), conc);
    b.add(quadUp(225, 1400, -3.5, 3.5, 230, 1.4, 0.01), road);
    for (const s of [-1, 1]) b.add(boxGeo(V(225, 0, s * 4.1 - 0.3), V(1400, 0.55, s * 4.1 + 0.3)), conc);
    for (let x = 240; x < 1400; x += 30) b.add(boxGeo(V(x - 1, -8, -3.2), V(x + 1, -2.5, 3.2)), conc);
    // houses (north side front faces -z, DADO's at x = 0; south side front faces +z)
    for (const [x, si, h] of [[-36, 2, 8.4], [-24, 5, 7.2], [-12, 1, 9.8], [0, 0, 7.2], [12, 3, 8.4], [24, 6, 7.2], [36, 4, 9.8], [48, 7, 7.2], [60, 2, 8.4]] as const)
      house(b, x, HOUSE_Z, Math.PI, 10, 8, h, si);
    for (const [x, si, h] of [[-36, 6, 7.2], [-24, 3, 8.4], [-12, 4, 7.2], [0, 1, 8.4], [12, 7, 9.8], [24, 0, 7.2], [36, 5, 8.4], [48, 2, 7.2], [60, 6, 9.8]] as const)
      house(b, x, -HOUSE_Z, 0, 10, 8, h, si);
    for (const x of [-30, -18, -6, 6, 18, 30, 54]) prop(b, kit, "tree_default", x, 0, 7.0, 5.0 + r(), r() * 6);
    for (const x of [-30, -18, -6, 6, 18, 42, 54]) prop(b, kit, "tree_default", x, 0, -7.0, 5.0 + r(), r() * 6);
    for (const x of [-4.4, 4.4, 2.8]) prop(b, kit, "plant_bush", x, 0, 7.4, 1.1, r() * 6);
    const pole = lam("lampPole", () => ({ color: "#3d414c" }));
    for (const x of [-26, -14, -2.2, 10, 22, 34]) {
      b.add(cyl(0.07, 0.09, 3.8, 8), pole, at(x, 1.9, 5.7)); b.add(boxGeo(V(x - 0.08, 3.7, 5.0), V(x + 0.08, 3.8, 5.8)), pole);
      b.add(boxGeo(V(x - 0.2, 3.5, 4.8), V(x + 0.2, 3.72, 5.2)), lam("lampHead", () => ({ color: "#fff4c8" })));
    }
    // the giveaways from ep. 12: a boom mic in the tree, a camera lens in the bush
    const mic = lam("micFur", () => ({ color: "#8a8f99" }));
    b.add(cyl(0.03, 0.03, 1.1, 6), pole, at(-1.65, 3.55, 5.7, 0, 0, Math.PI / 2));
    b.add(cyl(0.16, 0.16, 0.5, 10), mic, at(-0.9, 3.4, 5.7, 0, 0, Math.PI / 2));
    b.add(cyl(0.12, 0.14, 0.4, 14), lam("lensBody", () => ({ color: "#26222e" })), at(2.8, 0.7, 6.9, 0, Math.PI / 2, 0));
    // ---- woods: along the road out (both sides) and the forest north-east ----
    for (let x = 84; x < 222; x += 5.5) for (const s of [-1, 1]) for (let k = 0; k < 4; k++) {
      const z = s * (8 + k * 6 + r() * 3), xx = x + r() * 3;
      if (s > 0 && xx > 60 && z > 18) continue; // the forest grid covers the north side
      if (inIsland(xx, z, 6)) prop(b, kit, "tree_default", xx, 0, z, 6 + 2 * r(), r() * 6);
    }
    for (let x = 62; x < 170; x += 6.2) for (let z = 18; z < 188; z += 6.2) {
      const xx = x + (r() - 0.5) * 3.4, zz = z + (r() - 0.5) * 3.4;
      if (!inIsland(xx, zz, 10)) continue;
      if (xx > 89 && xx < 131 && zz > 79 && zz < 121) continue;           // the board clearing
      if (onTrail(xx, zz, 3.2)) continue;
      if (TOWERS.some((p) => Math.hypot(xx - p[0], zz - p[2]) < 4)) continue;
      prop(b, kit, r() < 0.3 ? "tree_cone" : "tree_default", xx, 0, zz, 6.5 + 3 * r(), r() * 6);
    }
    const dirt = lam("dirt", () => ({ color: "#b48d5c" }));
    for (const tx of TX) b.add(quadUp(tx - 1.2, tx + 1.2, 78, tx === FB[0] ? TRAIL_N : 122, 1, 1, 0.025), dirt);
    for (const tz of TZ) b.add(quadUp(78, 142, tz - 1.2, tz + 1.2, 1, 1, 0.026), dirt);
    const steel = lam("towerSteel", () => ({ color: "#8d93a0" }));
    for (const p of TOWERS) towerBatch(b, p[0], p[2], steel);
    // light towers around the island rim (the "artificial" giveaway from the air)
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + 0.2; towerBatch(b, ISL[0] + Math.cos(a) * (ISL_R - 4), ISL[2] + Math.sin(a) * (ISL_R - 4), steel); }
    b.build(R);
    // ---- set pieces built after the sight-line culler ----
    setSight([]);
    this.car = makeCar("#e2453c"); R.add(this.car);
    const cols = ["#3f8be0", "#ffd23a", "#3fae5f", "#8e4fd6", "#ff8a1c", "#f4f1ea", "#2b303d", "#ff7eb6"];
    for (let i = 0; i < N_JAM; i++) { const c = makeCar(cols[i % cols.length]); this.jam.push(c); R.add(c); }
    this.spot = makeSpot(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.5, 1.2) }));
    this.spot.position.set(SPOT_AT[0], 0.42, SPOT_AT[2]); this.spot.rotation.set(0.4, 2.37, 0.3); R.add(this.spot);
    const bt = beamTex();
    TOWERS.forEach((p) => {
      const lens = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.15, 0.15, 0.17) }); this.lenses.push(lens);
      const h = makeHead(lens); h.position.set(p[0], TOWER_H + 1.4, p[2]); R.add(h); this.heads.push(h);
      const beam = new THREE.Mesh(BEAM_GEO, new THREE.MeshBasicMaterial({ map: bt, color: new THREE.Color(0.55, 0.55, 0.45), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      beam.layers.set(NOINK); beam.frustumCulled = false; beam.visible = false; R.add(beam); this.beams.push(beam);
    });
    this.tally = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.5, 0.3, 0.3) });
    for (let i = 0; i < 4; i++) { const d = makeDrone(this.tally); d.visible = false; R.add(d); this.drones.push(d); }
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
    cam.fov = c.fov; cam.near = 0.15; cam.far = 3000; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look), dist = cam.position.distanceTo(focus);
    cam.layers.enable(NOINK);
    const ln = s.light as LName, K = LOOK[ln], sunDir = this.shotSun(id, s, L), night = ln === "night";
    const aerial = (id === 2 && f >= 520) || (id === 3 && f >= 672 && f < 750);
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    let Rr = THREE.MathUtils.clamp(dist * 1.15 + 7, 12, 95);
    if (s.light === "golden") Rr = Math.max(Rr, 30);
    if (aerial) Rr = id === 2 ? 260 : 120;
    this.sun.position.copy(focus).addScaledVector(sunDir, 400); this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera;
    sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 20; sc.far = 900; sc.updateProjectionMatrix();
    this.sun.shadow.bias = L.bias; this.sun.shadow.normalBias = L.normalBias * (Rr / 12);
    // flood: the giant spotlights switch on (chase from 44.3 s, the whole beach shot)
    const fl = night ? (id === 7 ? 0.5 : id === 6 ? floodK(t) * (f >= 1420 ? 0.75 : 1) : 0) : 0;
    const L3 = (a: number[], b: number[]) => a.map((v, i) => v + (b[i] - v) * fl) as [number, number, number];
    TONE.uLitCol.value.set(...L3(L.lit, [1.55, 1.55, 1.5])); TONE.uShadeCol.value.set(...L3(L.shade, [0.2, 0.22, 0.34])); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(...LOOK[ln].bounce); TONE.uSat.value = LOOK[ln].sat;
    CHAR.uCharTint.value.set(...L3(L.charTint, [1.06, 1.04, 1.0])); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);
    const su = this.skyMat.uniforms;
    K.sky.c.forEach((h, i) => untone(h, su["c" + i].value));
    const e = K.sky.e.map((deg) => THREE.MathUtils.degToRad(deg));
    su.e.value.set(e[1], e[2], e[3], e[4]);
    this.sky.position.copy(cam.position);
    untone(L.fog, this.fog.color); this.fog.near = L.fogNear; this.fog.far = L.fogFar;
    if (aerial) { this.fog.near = id === 2 ? 450 : 120; this.fog.far = id === 2 ? 2600 : 900; }
    if (id === 6 && f >= 1320 && f < 1420) { this.fog.near = 40; this.fog.far = 320; }
    if (id === 7) { this.fog.near = 60; this.fog.far = 900; }
    scene.fog = this.fog; scene.background = null;
    this.sunDisc.visible = this.sunHalo.visible = false;
    this.moon.visible = this.moonHalo.visible = this.stars.visible = night;
    if (night) {
      this.moon.position.copy(cam.position).addScaledVector(MOON_DIR, 900); this.moon.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(2.4)));
      this.moonHalo.position.copy(this.moon.position); this.moonHalo.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(14)));
      this.stars.position.copy(cam.position);
    }
    for (let i = 0; i < this.clouds.length; i++) {
      const m = this.clouds[i], mt = m.material as THREE.MeshBasicMaterial;
      m.visible = !night;
      if (!night) { m.lookAt(cam.position.x, m.position.y, cam.position.z); mt.map = this.cloudMaps[ln as "day" | "golden"][i % 4]; }
    }
    // ---- set pieces ----
    const pl = s.place;
    this.car.visible = id <= 4;
    placeCar(this.car, dadoCar(t));
    for (let i = 0; i < this.jam.length; i++) {
      const j = jamCar(i, t);
      this.jam[i].visible = (id === 3 || id === 4) && j.on;
      placeCar(this.jam[i], { p: j.p, yaw: j.yaw });
    }
    this.spot.visible = id <= 2;
    TOWERS.forEach((p, i) => {
      const on = night && (id === 7 || (id === 6 && t >= towerOn(i)));
      const k = on ? (id === 7 ? 1 : smooth((t - towerOn(i)) / 0.12)) : 0;
      this.lenses[i].color.setRGB(0.15 + 7 * k, 0.15 + 6.8 * k, 0.17 + 6 * k);
      const tg = beamTarget(i, t), hd = this.heads[i];
      hd.lookAt(tg[0], tg[1], tg[2]);
      const bm = this.beams[i];
      bm.visible = k > 0.01;
      if (bm.visible) {
        const from = V(p[0], TOWER_H + 1.4, p[2]), to = V(...tg), d = to.clone().sub(from), len = d.length();
        bm.position.copy(from); bm.quaternion.setFromUnitVectors(V(0, -1, 0), d.normalize());
        bm.scale.set(7, len, 7);
        (bm.material as THREE.MeshBasicMaterial).opacity = (id === 6 && f < 1420 ? 0.42 : 0.2) * k;
      }
    });
    const di = droneIn(t), showDr = night && ((id === 6 && f >= 1420) || id === 7);
    this.tally.color.setRGB(Math.floor(t * 3) % 2 ? 3.5 : 1.6, 0.25, 0.25);
    this.drones.forEach((d, i) => {
      d.visible = showDr && di > 0.01;
      const p = dronePos(i, t);
      d.position.set(p[0], p[1] + 6 * (1 - di), p[2]);
      d.lookAt(110, 1.2, (t > 48.6 ? beachZ(t) : northZ(t)) + 1);
    });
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
    void pl; void clamp01;
    return focus;
  }
}
