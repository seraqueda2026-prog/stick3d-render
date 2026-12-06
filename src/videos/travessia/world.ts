// "Travessia do mar" world: sky / sun / fog / two-tone light rig from the skill template; our places: the stormy sea
// with the production's storm rigs (truss towers, giant fans, storm clouds hung on cables) and the TV island far
// behind; the living room where the viewers watch; the painted horizon wall with its catwalk, stairs, landing,
// black EXIT door, horn speakers and hidden camera.
import * as THREE from "three";
import { Batch, boxGeo, V, lam, Kit, Ray, quad, prop, setSight } from "./build";
import { ctex, grassHD, cloudHD, planksHD, rep } from "./paint";
import { LIGHTS, LOOK, LightPreset, LName } from "./lights";
import { TONE, CHAR, twoTone, untone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import {
  FPS, SHOTS, ALL, camAt, ShotDef, smooth, V3, WALL_Z, WX0, WX1, WH, CW_Y, CW_D, ST_X0, ST_X1, LAND_Y, LAND_X0, LAND_X1,
  DOOR_X, DOOR_W, DOOR_HT, SPK, LENS, RM, RIGS, RIG_H, CLOUDS, waveY, boatAt, doorOpen, stormK,
} from "./story";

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
/** per-shot sun (camera-relative az/el overrides): behind the camera on the wall so the painted sky is sunlit */
const SUN_SHOT: Record<number, { az?: number; el?: number }> = { 2: { az: 120, el: 60 }, 3: { az: 155, el: 40 }, 4: { az: 160, el: 42 }, 5: { az: 165, el: 45 }, 6: { az: 150, el: 40 } };

const rng = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const cyl = (r0: number, r1: number, h: number, n = 12) => new THREE.CylinderGeometry(r0, r1, h, n);
const at = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1));
/** a thin bar from a to b (rails, cables, braces) */
const bar = (b: Batch, m: THREE.Material, a: V3, c: V3, r = 0.03, n = 6) => {
  const A = V(...a), C = V(...c), d = C.clone().sub(A), L = d.length();
  b.add(cyl(r, r, L, n), m, new THREE.Matrix4().compose(A.clone().add(C).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), V(1, 1, 1)));
};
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
const glowMat = (r: number, g: number, b: number, fog = true) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), fog });
const bx = (g: THREE.Object3D, m: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
  const o = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m); o.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  o.castShadow = true; o.receiveShadow = true; g.add(o); return o;
};
/** the little sailboat: local +z = bow, waterline at y = 0 */
const makeBoat = () => {
  const g = new THREE.Group(), hullM = mat("#f4f1ea"), stripe = mat("#e2453c"), deckM = mat("#c98a4f"), wood = mat("#8a5a3c"), sailM = mat("#fffaf0");
  const outline = (s: number) => { const sh = new THREE.Shape(); sh.moveTo(-0.62 * s, -1.75 * s); sh.lineTo(0.62 * s, -1.75 * s); sh.quadraticCurveTo(0.78 * s, 0.2 * s, 0, 1.85 * s); sh.quadraticCurveTo(-0.78 * s, 0.2 * s, -0.62 * s, -1.75 * s); return sh; };
  const ex = (s: number, depth: number, y: number, m: THREE.Material) => {
    const geo = new THREE.ExtrudeGeometry(outline(s), { depth, bevelEnabled: false, curveSegments: 10 }); geo.rotateX(Math.PI / 2); geo.translate(0, y, 0);
    const o = new THREE.Mesh(geo, m); o.castShadow = true; o.receiveShadow = true; g.add(o); return o;
  };
  ex(1, 0.62, 0.42, hullM);
  ex(1.012, 0.12, 0.2, stripe);
  ex(0.86, 0.02, 0.44, deckM);
  const mast = new THREE.Mesh(cyl(0.05, 0.06, 4.3, 10), wood); mast.position.set(0, 2.55, 0.35); mast.castShadow = true; g.add(mast);
  const boom = new THREE.Mesh(cyl(0.04, 0.04, 1.9, 8), wood); boom.rotation.x = Math.PI / 2; boom.position.set(0, 1.25, -0.55); g.add(boom);
  const sg = new THREE.BufferGeometry();
  sg.setAttribute("position", new THREE.Float32BufferAttribute([0, 1.3, 0.3, 0, 4.55, 0.33, 0, 1.3, -1.45], 3)); sg.computeVertexNormals();
  const sail = new THREE.Mesh(sg, sailM); sail.castShadow = true; (sail.material as THREE.Material).side = THREE.DoubleSide; g.add(sail);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.22), mat("#ffd23a")); flag.position.set(0, 4.6, 0.12); flag.rotation.y = Math.PI / 2; (flag.material as THREE.Material).side = THREE.DoubleSide; g.add(flag);
  return g;
};
/** truss tower (static, into the batch) */
const towerBatch = (b: Batch, x: number, z: number, steel: THREE.Material, H: number) => {
  const w0 = 1.6, w1 = 0.7;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const g = new THREE.CylinderGeometry(0.09, 0.14, Math.hypot(H, w0 - w1), 6);
    const tilt = Math.atan2(w0 - w1, H);
    b.add(g, steel, new THREE.Matrix4().compose(V(x + sx * (w0 + w1) / 2, H / 2 - 2, z + sz * (w0 + w1) / 2), new THREE.Quaternion().setFromEuler(new THREE.Euler(sz * tilt, 0, -sx * tilt)), V(1, 1, 1)));
  }
  for (let y = 1; y < H - 2; y += 3.2) {
    const k = (y + 2) / H, w = w0 + (w1 - w0) * k;
    for (const s of [-1, 1]) {
      b.add(boxGeo(V(x - w, y - 0.05, z + s * w - 0.05), V(x + w, y + 0.05, z + s * w + 0.05)), steel);
      b.add(boxGeo(V(x + s * w - 0.05, y - 0.05, z - w), V(x + s * w + 0.05, y + 0.05, z + w)), steel);
    }
  }
  b.add(boxGeo(V(x - 1.8, H - 2, z - 1.8), V(x + 1.8, H - 1.75, z + 1.8)), steel);
};
/** giant fan: a ring + 4 blades on a hub; local +z = the way it blows */
const makeFan = () => {
  const g = new THREE.Group(), steel = mat("#8d93a0"), dark = mat("#2b2833"), blade = mat("#e2453c");
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.22, 10, 40), steel); g.add(ring);
  const rot = new THREE.Group(); rot.name = "rotor"; g.add(rot);
  const hub = new THREE.Mesh(cyl(0.45, 0.45, 0.5, 16), dark); hub.rotation.x = Math.PI / 2; rot.add(hub);
  for (let i = 0; i < 4; i++) { const bl = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.7, 0.06), blade); bl.position.set(0, 1.6, 0); const piv = new THREE.Group(); piv.rotation.z = (i * Math.PI) / 2; bl.rotation.y = 0.35; piv.add(bl); rot.add(piv); }
  for (const s of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.6, 0.2), steel); leg.position.set(s * 1.6, -2.8, 0); leg.rotation.z = s * 0.45; g.add(leg); }
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.castShadow = true; });
  return g;
};
/** horn loudspeaker: the bell opens along local +z */
const makeSpeaker = () => {
  const g = new THREE.Group(), grey = mat("#c3c8d2"), dark = mat("#2b2833");
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.12, 0.75, 24, 1, true), grey); bell.rotation.x = Math.PI / 2; bell.position.z = 0.15; (bell.material as THREE.Material).side = THREE.DoubleSide; g.add(bell);
  const drv = new THREE.Mesh(cyl(0.2, 0.2, 0.35, 16), dark); drv.rotation.x = Math.PI / 2; drv.position.z = -0.35; g.add(drv);
  const inner = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), dark); inner.position.z = -0.21; g.add(inner);
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.castShadow = true; });
  return g;
};
/** the painted horizon: sea band, haze line, sky gradient, flat cartoon clouds and a painted sun (u: +x is the left) */
const SKY_W = 4096, SKY_H = 1024, WY0 = -1.5;
const skyPaint = () => ctex("fakeSky", SKY_W, SKY_H, (g, r) => {
  const ty = (y: number) => SKY_H - ((y - WY0) / (WH - WY0)) * SKY_H, tx = (x: number) => ((WX1 - x) / (WX1 - WX0)) * SKY_W;
  const hz = ty(2.4);
  const sky = g.createLinearGradient(0, 0, 0, hz);
  sky.addColorStop(0, "#3f7fd0"); sky.addColorStop(0.55, "#74a9e4"); sky.addColorStop(0.92, "#b6d3f0"); sky.addColorStop(1, "#d7e8f6");
  g.fillStyle = sky; g.fillRect(0, 0, SKY_W, hz);
  const sea = g.createLinearGradient(0, hz, 0, SKY_H);
  sea.addColorStop(0, "#5a9fd0"); sea.addColorStop(1, "#2a78b2");
  g.fillStyle = sea; g.fillRect(0, hz, SKY_W, SKY_H - hz);
  g.fillStyle = "#e8f2fa"; g.fillRect(0, hz - 3, SKY_W, 5);
  // brush strokes (painted, not air)
  for (let i = 0; i < 2600; i++) {
    const x = r() * SKY_W, y = r() * hz, w = 30 + r() * 90;
    g.strokeStyle = r() < 0.5 ? "rgba(255,255,255,.07)" : "rgba(30,60,140,.06)"; g.lineWidth = 4 + r() * 6; g.lineCap = "round";
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y - 5, x + w, y + 2); g.stroke();
  }
  for (let i = 0; i < 260; i++) {
    const x = r() * SKY_W, y = hz + 4 + r() * (SKY_H - hz - 8), w = 14 + r() * 30;
    g.strokeStyle = "rgba(220,240,255,.45)"; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y - 3, x + w, y); g.stroke();
  }
  // painted sun
  g.fillStyle = "#ffe58a"; g.beginPath(); g.arc(tx(-46), ty(34), 40, 0, 7); g.fill();
  g.strokeStyle = "#f2c94c"; g.lineWidth = 6; g.stroke();
  // flat cartoon clouds: [x, y, size m]
  const cl: [number, number, number][] = [[-70, 22, 9], [-28, 14, 6], [6, 12, 4.5], [28, 15, 5], [50, 26, 8], [-110, 30, 10], [95, 18, 7], [-160, 16, 8], [150, 28, 9], [-12, 30, 7], [22, 38, 9], [-48, 44, 10], [210, 20, 9], [-230, 24, 10], [300, 30, 12], [-320, 34, 12]];
  for (const [x, y, s] of cl) {
    const cx = tx(x), cy = ty(y), sx = (s / (WX1 - WX0)) * SKY_W, sy = (s / (WH - WY0)) * SKY_H;
    const bl: [number, number, number][] = [[-0.9, 0.1, 0.55], [-0.35, -0.25, 0.75], [0.35, -0.15, 0.7], [0.95, 0.12, 0.5]];
    g.fillStyle = "#dce6f3";
    for (const [ox, oy, rr] of bl) { g.beginPath(); g.ellipse(cx + ox * sx, cy + oy * sy + 0.08 * sy, rr * sx, rr * sy, 0, 0, 7); g.fill(); }
    g.fillStyle = "#ffffff";
    for (const [ox, oy, rr] of bl) { g.beginPath(); g.ellipse(cx + ox * sx, cy + oy * sy, rr * sx * 0.94, rr * sy * 0.94, 0, 0, 7); g.fill(); }
    g.fillStyle = "#dce6f3"; g.fillRect(cx - 1.45 * sx, cy + 0.32 * sy, 2.9 * sx, 0.3 * sy);
  }
});
/** front face of a wall piece with the painting mapped in world space */
const wallFace = (x0: number, x1: number, y0: number, y1: number) => {
  const W = WX1 - WX0, H = WH - WY0;
  return quad(V(x1, y0, WALL_Z), V(x0, y0, WALL_Z), V(x0, y1, WALL_Z), V(x1, y1, WALL_Z), (WX1 - x0) / W, (y1 - WY0) / H, (WX1 - x1) / W, (y0 - WY0) / H);
};
const doorTex = () => ctex("exitDoor", 256, 512, (g, r) => {
  g.fillStyle = "#1c1a22"; g.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 300; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,255,255,.03)" : "rgba(0,0,0,.08)"; g.fillRect(r() * 256, r() * 512, 2 + r() * 6, 2 + r() * 6); }
  g.strokeStyle = "rgba(255,255,255,.12)"; g.lineWidth = 6; g.strokeRect(14, 14, 228, 484);
  g.fillStyle = "#f4f1ea"; g.font = "900 62px Inter, Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("SAÍDA", 128, 62);
});
const tvBodyTex = () => ctex("tvBody", 64, 64, (g) => { g.fillStyle = "#26222e"; g.fillRect(0, 0, 64, 64); });
const waterTex = () => ctex("seaHD", 512, 512, (g, r) => {
  g.fillStyle = "#1f8fbf"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 140; i++) {
    const x = r() * 512, y = r() * 512, w = 20 + r() * 50;
    g.strokeStyle = r() < 0.5 ? "rgba(140,225,240,.55)" : "rgba(15,90,150,.45)"; g.lineWidth = 4; g.lineCap = "round";
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y - 6, x + w, y); g.stroke();
  }
});
const MOON_DIR = new THREE.Vector3(-0.14, 0.2, -1).normalize();
const ISLE: V3 = [10, 0, -110];
const PATCH = 70, PN = 140;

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
  private seaPatch: THREE.Mesh; private seaGeo: THREE.BufferGeometry;
  private boat: THREE.Group; private fans: THREE.Group[] = []; private stormSet = new THREE.Group(); private wallSet = new THREE.Group(); private room = new THREE.Group();
  private door: THREE.Group; private doorLight: THREE.Mesh; private speakers: THREE.Group[] = []; private tally: THREE.MeshBasicMaterial;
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
    const r = rng(11);
    const seaMat = lam("seaHD", () => ({ map: waterTex() }));
    // ---- the sea: a flat plane everywhere + a moving wavy patch around the boat ----
    {
      const b = new Batch();
      const sea = new THREE.PlaneGeometry(5000, 5000); sea.rotateX(-Math.PI / 2); sea.translate(0, -0.12, 150);
      { const uv = sea.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 250, uv.getY(i) * 250); }
      b.add(sea, seaMat);
      b.build(R, false);
    }
    this.seaGeo = new THREE.PlaneGeometry(2 * PATCH, 2 * PATCH, PN, PN); this.seaGeo.rotateX(-Math.PI / 2);
    this.seaPatch = new THREE.Mesh(this.seaGeo, seaMat); this.seaPatch.receiveShadow = true; this.seaPatch.frustumCulled = false; R.add(this.seaPatch);
    // ---- the TV island far behind (rim light towers glowing through the storm) ----
    {
      const b = new Batch(), S = this.stormSet;
      const disc = new THREE.CircleGeometry(70, 80); disc.rotateX(-Math.PI / 2); disc.translate(ISLE[0], 0.05, ISLE[2]);
      b.add(disc, lam("grassHD", () => ({ map: grassHD() })));
      for (let i = 0; i < 70; i++) { const a = r() * Math.PI * 2, d = 10 + 55 * Math.sqrt(r()); prop(b, kit, r() < 0.3 ? "tree_cone" : "tree_default", ISLE[0] + Math.cos(a) * d, 0, ISLE[2] + Math.sin(a) * d, 7 + 3 * r(), r() * 6); }
      const steel = lam("towerSteel", () => ({ color: "#8d93a0" }));
      // the production's storm rigs
      for (const p of RIGS) towerBatch(b, p[0], p[2], steel, RIG_H);
      const cable = lam("cable", () => ({ color: "#2b2833" }));
      for (const [c, w] of CLOUDS) for (const s of [-0.3, 0.3]) bar(b, cable, [c[0] + s * w, c[1] + 0.12 * w, c[2]], [c[0] + s * w * 0.6, 90, c[2]], 0.05);
      b.build(S);
      const lit = glowMat(5, 4.2, 2.6, false);
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; const m = new THREE.Mesh(new THREE.SphereGeometry(1.4, 10, 8), lit); m.position.set(ISLE[0] + Math.cos(a) * 66, 22, ISLE[2] + Math.sin(a) * 66); m.layers.set(NOINK); S.add(m); }
      for (const p of RIGS) {
        const f = makeFan(); f.position.set(p[0], RIG_H + 1.6, p[2]); f.lookAt(0, RIG_H - 4, 110); S.add(f); this.fans.push(f);
        const l = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), glowMat(4, 0.4, 0.4)); l.position.set(p[0], RIG_H - 1.4, p[2]); S.add(l);
      }
      R.add(S);
    }
    // ---- the viewers' living room ----
    {
      const b = new Batch(), [x0, , z0] = RM;
      const floor = new THREE.PlaneGeometry(9, 9); floor.rotateX(-Math.PI / 2); floor.translate(x0, 0.01, z0);
      { const uv = floor.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 3); }
      b.add(floor, lam("planksHD", () => ({ map: planksHD() })));
      const paper = lam("wallpaper", () => ({ color: "#f2d6a8" })), trim = lam("trim", () => ({ color: "#fffaf0" }));
      b.add(boxGeo(V(x0 - 4.5, 0, z0 - 4.3), V(x0 + 4.5, 2.9, z0 - 4.0)), paper);
      b.add(boxGeo(V(x0 - 4.5, 0, z0 - 4.0), V(x0 - 4.2, 2.9, z0 + 4.5)), paper);
      b.add(boxGeo(V(x0 - 4.5, 0, z0 + 4.6), V(x0 + 4.5, 2.9, z0 + 4.9)), paper);
      b.add(boxGeo(V(x0 - 4.5, 0, z0 - 4.0), V(x0 + 4.5, 0.14, z0 - 3.96)), trim);
      // window on the back wall (bright sky)
      b.add(boxGeo(V(x0 + 1.9, 1.0, z0 - 4.02), V(x0 + 3.5, 2.3, z0 - 3.98)), trim);
      const rug = new THREE.PlaneGeometry(3.6, 3.0); rug.rotateX(-Math.PI / 2); rug.translate(x0, 0.02, z0 - 0.2);
      b.add(rug, lam("rug", () => ({ color: "#c8523f" })));
      // the TV on its stand
      const wood = lam("standWood", () => ({ color: "#8a5a3c" })), tv = lam("tvBody", () => ({ map: tvBodyTex() }));
      b.add(boxGeo(V(x0 - 1.1, 0, z0 - 3.5), V(x0 + 1.1, 0.55, z0 - 2.95)), wood);
      b.add(boxGeo(V(x0 - 1.12, 0.62, z0 - 3.25), V(x0 + 1.12, 1.92, z0 - 3.12)), tv);
      b.add(boxGeo(V(x0 - 0.15, 0.55, z0 - 3.3), V(x0 + 0.15, 0.64, z0 - 3.1)), tv);
      // sofa (faces the TV, -z)
      const sofa = lam("sofa", () => ({ color: "#3f6fb5" })), cush = lam("cushion", () => ({ color: "#5a8bd0" }));
      b.add(boxGeo(V(x0 - 1.5, 0, z0 + 1.2), V(x0 + 1.5, 0.4, z0 + 2.1)), sofa);
      b.add(boxGeo(V(x0 - 1.45, 0.4, z0 + 1.25), V(x0 + 1.45, 0.5, z0 + 1.95)), cush);
      b.add(boxGeo(V(x0 - 1.5, 0, z0 + 1.95), V(x0 + 1.5, 1.0, z0 + 2.3)), sofa);
      for (const s of [-1, 1]) b.add(boxGeo(V(x0 + s * 1.5 - 0.22, 0, z0 + 1.2), V(x0 + s * 1.5 + 0.22, 0.68, z0 + 2.3)), sofa);
      prop(b, kit, "plant_bush", x0 - 3.4, 0, z0 - 3.3, 1.3, 1);
      b.build(this.room);
      const win = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.1), glowMat(1.6, 1.85, 2.1)); win.position.set(x0 + 2.7, 1.65, z0 - 3.97); win.layers.set(NOINK); this.room.add(win);
      R.add(this.room);
    }
    // ---- the painted horizon wall, catwalk, stairs, landing, door, speakers, lens ----
    {
      const b = new Batch(), W = this.wallSet;
      const paint = lam("fakeSky", () => ({ map: skyPaint() }));
      const hx0 = DOOR_X - DOOR_W / 2, hx1 = DOOR_X + DOOR_W / 2, hy0 = LAND_Y, hy1 = LAND_Y + DOOR_HT;
      for (const [a0, a1, c0, c1] of [[WX0, hx0, WY0, WH], [hx1, WX1, WY0, WH], [hx0, hx1, WY0, hy0], [hx0, hx1, hy1, WH]] as const) {
        b.add(wallFace(a0, a1, c0, c1), paint);
        b.add(boxGeo(V(a0, c0, WALL_Z + 0.002), V(a1, c1, WALL_Z + 0.5)), lam("wallBack", () => ({ color: "#9aa3b4" })));
      }
      const seam = lam("seam", () => ({ color: "#6f93c2" }));
      for (let x = -40; x <= 60; x += 5) b.add(boxGeo(V(x - 0.03, WY0, WALL_Z - 0.03), V(x + 0.03, 34, WALL_Z)), seam);
      for (let y = 5; y <= 34; y += 5) b.add(boxGeo(V(-40, y - 0.03, WALL_Z - 0.03), V(60, y + 0.03, WALL_Z)), seam);
      const steel = lam("cwSteel", () => ({ color: "#7d8494" })), grate = lam("cwGrate", () => ({ color: "#9aa0ad" }));
      // top edge: the wall ends, a truss runs along it
      b.add(boxGeo(V(WX0, WH, WALL_Z - 0.4), V(WX1, WH + 1.0, WALL_Z + 0.9)), steel);
      for (let x = -200; x <= 200; x += 10) bar(b, steel, [x, WH, WALL_Z + 0.5], [x, WH - 12, WALL_Z + 9], 0.15);
      // catwalk along the foot
      const zf = WALL_Z - CW_D;
      b.add(boxGeo(V(-34, CW_Y - 0.12, zf), V(ST_X0 + 0.4, CW_Y, WALL_Z)), grate);
      const rails = (xa: number, xb: number, ya: number, yb: number) => {
        for (const h of [0.5, 1.0]) bar(b, steel, [xa, ya + h, zf + 0.05], [xb, yb + h, zf + 0.05], 0.03);
      };
      rails(-34, ST_X0 + 0.4, CW_Y, CW_Y);
      for (let x = -34; x <= ST_X0; x += 1.5) bar(b, steel, [x, CW_Y, zf + 0.05], [x, CW_Y + 1.0, zf + 0.05], 0.03);
      for (let x = -33; x <= ST_X0; x += 3) { bar(b, steel, [x, CW_Y - 0.12, zf + 0.1], [x, CW_Y - 1.5, WALL_Z - 0.02], 0.05); bar(b, steel, [x, -1.5, zf + 0.15], [x, CW_Y - 0.12, zf + 0.15], 0.07); }
      // stairs along the wall
      const n = 16, dx = (ST_X1 - ST_X0) / n, dy = (LAND_Y - CW_Y) / n;
      for (let i = 0; i < n; i++) b.add(boxGeo(V(ST_X0 + i * dx, CW_Y + (i + 1) * dy - 0.08, WALL_Z - 1.25), V(ST_X0 + (i + 1) * dx + 0.04, CW_Y + (i + 1) * dy, WALL_Z)), grate);
      bar(b, steel, [ST_X0, CW_Y - 0.1, WALL_Z - 1.27], [ST_X1, LAND_Y - 0.1, WALL_Z - 1.27], 0.07);
      for (const h of [0.5, 1.0]) bar(b, steel, [ST_X0 + 0.3, CW_Y + h, WALL_Z - 1.25], [ST_X1, LAND_Y + h, WALL_Z - 1.25], 0.03);
      for (const x of [ST_X0 + 0.3, (ST_X0 + ST_X1) / 2]) { const y = CW_Y + (x - ST_X0) / (ST_X1 - ST_X0) * (LAND_Y - CW_Y); bar(b, steel, [x, y, WALL_Z - 1.25], [x, y + 1.0, WALL_Z - 1.25], 0.03); bar(b, steel, [x, -1.5, WALL_Z - 1.2], [x, y, WALL_Z - 1.2], 0.07); }
      // landing
      b.add(boxGeo(V(LAND_X0, LAND_Y - 0.12, zf), V(LAND_X1, LAND_Y, WALL_Z)), grate);
      rails(LAND_X0, LAND_X1, LAND_Y, LAND_Y);
      for (let x = LAND_X0; x <= LAND_X1; x += 1.7) bar(b, steel, [x, LAND_Y, zf + 0.05], [x, LAND_Y + 1.0, zf + 0.05], 0.03);
      for (const x of [LAND_X0 + 0.3, LAND_X1 - 0.3]) bar(b, steel, [x, -1.5, zf + 0.15], [x, LAND_Y - 0.12, zf + 0.15], 0.08);
      // door frame + the light behind it
      const frame = lam("doorFrame", () => ({ color: "#3a3d4a" }));
      b.add(boxGeo(V(hx0 - 0.1, hy0, WALL_Z - 0.06), V(hx0, hy1 + 0.1, WALL_Z + 0.5)), frame);
      b.add(boxGeo(V(hx1, hy0, WALL_Z - 0.06), V(hx1 + 0.1, hy1 + 0.1, WALL_Z + 0.5)), frame);
      b.add(boxGeo(V(hx0 - 0.1, hy1, WALL_Z - 0.06), V(hx1 + 0.1, hy1 + 0.1, WALL_Z + 0.5)), frame);
      // speaker brackets + the lens housing
      for (const p of SPK) bar(b, steel, [p[0], p[1] + 0.2, WALL_Z], [p[0], p[1] + 0.2, p[2] - 0.1], 0.04);
      b.add(cyl(0.16, 0.16, 0.08, 18), lam("lensRim", () => ({ color: "#5a6f95" })), at(LENS[0], LENS[1], WALL_Z - 0.02, 0, Math.PI / 2, 0));
      b.build(W);
      this.doorLight = new THREE.Mesh(new THREE.PlaneGeometry(3, 3.2), glowMat(4, 3.9, 3.6, false));
      this.doorLight.position.set(DOOR_X, LAND_Y + 1.4, WALL_Z + 0.55); this.doorLight.rotation.y = Math.PI; this.doorLight.layers.set(NOINK); W.add(this.doorLight);
      this.door = new THREE.Group(); this.door.position.set(hx0, hy0, WALL_Z + 0.03);
      const dm = twoTone(new THREE.MeshLambertMaterial({ map: doorTex() }));
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(DOOR_W, DOOR_HT, 0.06), [mat("#1c1a22"), mat("#1c1a22"), mat("#1c1a22"), mat("#1c1a22"), mat("#1c1a22"), dm]);
      leaf.position.set(DOOR_W / 2, DOOR_HT / 2, 0); leaf.rotation.y = 0; leaf.castShadow = true; this.door.add(leaf);
      // BoxGeometry face 5 = -z (front toward the catwalk) needs the texture mirrored back: flip u
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), mat("#e8b84a")); knob.position.set(DOOR_W - 0.14, 1.05, -0.07); this.door.add(knob);
      W.add(this.door);
      for (const p of SPK) { const s = makeSpeaker(); s.position.set(...p); s.lookAt(p[0], p[1] - 1.6, p[2] - 4); W.add(s); this.speakers.push(s); }
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.1, 20), glowMat(0.25, 0.35, 0.6)); lens.position.set(LENS[0], LENS[1], WALL_Z - 0.065); lens.rotation.y = Math.PI; lens.layers.set(NOINK); W.add(lens);
      this.tally = glowMat(3.5, 0.3, 0.3);
      const tl = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), this.tally); tl.position.set(LENS[0] + 0.12, LENS[1] + 0.12, WALL_Z - 0.03); W.add(tl);
      R.add(W);
    }
    setSight([]);
    this.boat = makeBoat(); R.add(this.boat);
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
  /** the wavy patch follows the boat (snapped to the grid, so the texture does not swim) and fades out at its rim */
  private waves(t: number, cx: number, cz: number) {
    const sx = Math.round(cx / 4) * 4, sz = Math.round(cz / 4) * 4;
    const pos = this.seaGeo.attributes.position as THREE.BufferAttribute, uv = this.seaGeo.attributes.uv as THREE.BufferAttribute;
    const step = (2 * PATCH) / PN;
    for (let j = 0, i = 0; j <= PN; j++) for (let k = 0; k <= PN; k++, i++) {
      const lx = -PATCH + k * step, lz = -PATCH + j * step, x = sx + lx, z = sz + lz;
      const rim = smooth((PATCH - Math.max(Math.abs(lx), Math.abs(lz))) / 18);
      pos.setXYZ(i, x, -0.1 + waveY(x, z, t) * rim, z);
      uv.setXY(i, x / 20, -z / 20);
    }
    pos.needsUpdate = true; uv.needsUpdate = true;
    this.seaGeo.computeVertexNormals();
  }

  update(id: number, f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene) {
    const t = f / FPS, s = ALL[id - 1], L = LIGHTS[s.light];
    const c = camAt(id, f);
    cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll);
    cam.fov = c.fov; cam.near = 0.1; cam.far = 3000; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look), dist = cam.position.distanceTo(focus);
    cam.layers.enable(NOINK);
    const ln = s.light as LName, K = LOOK[ln], sunDir = this.shotSun(id, s, L), night = ln === "night";
    const wide = (id === 1 && f >= 170 && f < 236) || (id === 3 && f >= 588);
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    let Rr = THREE.MathUtils.clamp(dist * 1.15 + 7, 12, 95);
    if (wide) Rr = 90;
    this.sun.position.copy(focus).addScaledVector(sunDir, 400); this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera;
    sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 20; sc.far = 900; sc.updateProjectionMatrix();
    this.sun.shadow.bias = L.bias; this.sun.shadow.normalBias = L.normalBias * (Rr / 12);
    // lightning: the world flashes cold white with the overlay pops
    const fl = id === 1 ? Math.max(0, ...[178, 205, 238, 290].map((a) => (f >= a && f < a + 5 ? [1, 0.8, 0.5, 0.25, 0.1][f - a] : 0))) : 0;
    const L3 = (a: number[], b: number[]) => a.map((v, i) => v + (b[i] - v) * fl) as [number, number, number];
    TONE.uLitCol.value.set(...L3(L.lit, [2.2, 2.3, 2.6])); TONE.uShadeCol.value.set(...L3(L.shade, [0.5, 0.55, 0.8])); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(...LOOK[ln].bounce); TONE.uSat.value = LOOK[ln].sat;
    CHAR.uCharTint.value.set(...L3(L.charTint, [1.3, 1.35, 1.5])); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);
    const su = this.skyMat.uniforms;
    K.sky.c.forEach((h, i) => untone(h, su["c" + i].value));
    if (night) { su.c0.value.set(0.06, 0.07, 0.1); su.c1.value.set(0.05, 0.06, 0.09); su.c2.value.set(0.035, 0.04, 0.065); }
    if (fl > 0) for (let i = 0; i < 5; i++) su["c" + i].value.lerp(new THREE.Color(0.7, 0.75, 0.95), fl * 0.6);
    const e = K.sky.e.map((deg) => THREE.MathUtils.degToRad(deg));
    su.e.value.set(e[1], e[2], e[3], e[4]);
    this.sky.position.copy(cam.position);
    untone(L.fog, this.fog.color); this.fog.near = L.fogNear; this.fog.far = L.fogFar;
    if (night) { this.fog.color.setRGB(0.05, 0.06, 0.09); this.fog.near = 20; this.fog.far = 260; }
    if (id === 1 && wide) { this.fog.near = 30; this.fog.far = 320; }
    if (id === 3 && f < 520) { this.fog.near = 6; this.fog.far = 140; }
    if (id === 3 && f >= 588) { this.fog.near = 120; this.fog.far = 900; }
    if (id === 2) { this.fog.near = 200; this.fog.far = 900; }
    scene.fog = this.fog; scene.background = null;
    this.sunDisc.visible = this.sunHalo.visible = false;
    this.moon.visible = this.moonHalo.visible = false; this.stars.visible = false;
    for (let i = 0; i < this.clouds.length; i++) {
      const m = this.clouds[i], mt = m.material as THREE.MeshBasicMaterial;
      m.visible = !night;
      if (!night) { m.lookAt(cam.position.x, m.position.y, cam.position.z); mt.map = this.cloudMaps[ln as "day" | "golden"][i % 4]; }
    }
    // ---- set pieces ----
    this.stormSet.visible = id === 1;
    this.room.visible = id === 2;
    this.wallSet.visible = id >= 3;
    this.seaPatch.visible = id !== 2;
    const bp = boatAt(t);
    this.boat.visible = id === 1 || id === 3 || id === 4 || (id >= 5 && t < 47);
    this.boat.position.set(...bp.p); this.boat.rotation.set(bp.pitch, 0, bp.roll, "YXZ");
    if (this.seaPatch.visible) this.waves(t, bp.p[0], bp.p[2]);
    for (const fan of this.fans) { const rt = fan.getObjectByName("rotor"); if (rt) rt.rotation.z = t * 9 * stormK(t); }
    this.door.rotation.y = -1.7 * doorOpen(t);
    this.doorLight.visible = doorOpen(t) > 0.001;
    const boom = id === 5 && t > 35.78 && t < 43.6 ? 1 + 0.06 * Math.abs(Math.sin(t * 23)) : 1;
    for (const sp of this.speakers) sp.scale.setScalar(boom);
    this.tally.color.setRGB(Math.floor(t * 2) % 2 ? 3.5 : 1.2, 0.25, 0.25);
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
      a.mesh.rotation.set(p.pitch ?? 0, p.yaw ?? Math.atan2(cam.position.x - p.x, cam.position.z - p.z), p.roll ?? 0);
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
    void rep; void LAND_X1; void RM;
    return focus;
  }
}
