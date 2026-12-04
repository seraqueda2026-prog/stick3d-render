// "Tempo de Vida" world: one three.js city posed per frame from story.ts. Sky / sun / fog / two-tone light rig are the
// bridge template's; the place is ours: an avenue with a bus stop + turnstile, a kiosk and rent door, a traffic jam,
// a plaza, the rich district at golden hour and the border wall with its glowing gate.
import * as THREE from "three";
import { Batch, boxGeo, V, lam, Kit, Ray, house, prop, setSight } from "./build";
import { ctex, cobbleHD, grassHD, stoneHD, cloudHD, rep } from "./paint";
import { LIGHTS, LOOK, LightPreset } from "./lights";
import { TONE, CHAR, twoTone, untone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import { heroSec } from "./cast";
import { Pen, mix } from "./toon";
import { FPS, SHOTS, camAt, V3, ShotDef, wristShot, TURN, BUS_X, BUS_Z0, BUS_Z1, KIOSK, RENT, RICH_X, BORDER_Z } from "./story";
import { fxArmCU, fmt, GREEN, signTurnstile, signKiosk, signRent, signBillboard, signBus } from "./props";

/** our puppet cards: 2:3 canvas, feet at 98.3 % of the height, unit height (scaled per character) */
const PUP_GEO = (() => { const g = new THREE.PlaneGeometry(2 / 3, 1); g.translate(0, 0.5 - 0.017, 0); return g; })();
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
/** per-shot sun (camera-relative az/el overrides) */
const SUN_SHOT: Record<number, { az?: number; el?: number }> = { 3: { az: 120, el: 40 }, 5: { az: 20, el: 9 }, 10: { az: 8, el: 8 } };

const asphalt = () => ctex("asphaltHD", 1024, 1024, (g, r) => {
  g.fillStyle = "#5a5d6e"; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 2600; i++) { g.fillStyle = r() < 0.5 ? "rgba(0,0,0,.08)" : "rgba(255,255,255,.06)"; g.fillRect(r() * 1024, r() * 1024, 3 + r() * 5, 3 + r() * 5); }
  for (let i = 0; i < 9; i++) { g.strokeStyle = "rgba(20,20,30,.18)"; g.lineWidth = 3; g.beginPath(); let x = r() * 1024, y = r() * 1024; g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 120; y += (r() - 0.5) * 120; g.lineTo(x, y); } g.stroke(); }
});
const busTex = () => ctex("busSide", 1024, 256, (g) => {
  g.fillStyle = "#f0a73a"; g.fillRect(0, 0, 1024, 256);
  g.fillStyle = "#c9372f"; g.fillRect(0, 196, 1024, 26);
  for (let i = 0; i < 6; i++) { g.fillStyle = "#1f2a44"; g.beginPath(); g.roundRect(30 + i * 165, 40, 140, 100, 14); g.fill(); g.fillStyle = "rgba(160,200,255,.35)"; g.fillRect(44 + i * 165, 52, 40, 76); }
  g.strokeStyle = "#241726"; g.lineWidth = 8; g.strokeRect(4, 4, 1016, 248);
});
/** the vertical sign / screen faces are unlit (side sun turned painted signs grey-blue in the bridge short) */
const signMesh = (key: string, w: number, h: number, cw: number, ch: number, draw: (g: CanvasRenderingContext2D) => void, glow = 1) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: ctex(key, cw, ch, (g) => draw(g)), color: new THREE.Color(glow, glow, glow), side: THREE.DoubleSide }));
  m.layers.set(NOINK);
  return m;
};

const sightLines = (): Ray[] => {
  const out: Ray[] = [];
  for (const s of SHOTS) for (let f = s.a - 8; f < s.b + 8; f += 2) {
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

export class World {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private pups: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight;
  private sky: THREE.Mesh; private skyMat: THREE.ShaderMaterial;
  private fog = new THREE.Fog("#bccbec", 25, 420);
  private sunDisc: THREE.Sprite; private sunHalo: THREE.Sprite;
  private sunCache = new Map<number, THREE.Vector3>();
  private cloudMaps: Record<"day" | "golden", THREE.Texture[]>;
  private clouds: THREE.Mesh[] = [];
  private jam = new THREE.Group(); private traffic: THREE.Object3D[] = [];
  private turnA: THREE.Mesh; private turnB: THREE.Mesh;
  private arm: THREE.Mesh; private armMat: THREE.MeshBasicMaterial; private armKey = ""; private armCv: HTMLCanvasElement; private armTex: THREE.CanvasTexture;
  private gateGlow: THREE.Mesh;
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();

  constructor(kit: Kit) {
    const R = this.root;
    // ---- sky + light (template) ----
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
      m.position.set(Math.cos(a) * d + (i % 2 ? 150 : 0), 110 + (i % 4) * 38, Math.sin(a) * d + 60); m.scale.set(w, w / 2, 1);
      m.layers.set(NOINK); this.clouds.push(m); R.add(m);
    }

    // ---- ground ----
    setSight(sightLines());
    const b = new Batch(), r = rng(7);
    const grass = lam("grassHD", () => ({ map: grassHD() })), cob = lam("cobbleHD", () => ({ map: cobbleHD() }));
    const road = lam("asphalt", () => ({ map: rep(asphalt(), 1, 1) })), white = lam("paintW", () => ({ color: "#eeeadf" })), yel = lam("paintY", () => ({ color: "#f2c33a" }));
    const curb = lam("curbHD", () => ({ map: stoneHD("curbHD", ["#d9d2c4", "#cfc7b8", "#e2dbcd", "#c8c0b0"], "#a39888") }));
    b.add(quadUp(-900, 900, -900, 900, 450, 450, 0), grass);
    b.add(quadUp(-5, 5, -70, 215, 2.5, 71, 0.01), road);
    for (const s of [-1, 1]) {
      b.add(quadUp(s < 0 ? -9.5 : 5, s < 0 ? -5 : 9.5, -70, 112, 1.1, 45.5, 0.012), cob);
      b.add(boxGeo(V(s * 5 - 0.18, 0, -70), V(s * 5 + 0.18, 0.06, 112), 2), curb);
    }
    b.add(quadUp(-34, 34, 112, 172, 17, 15, 0.014), cob);
    for (let z = -66; z < 110; z += 6) if (z < 16 || z > 24) b.add(quadUp(-0.09, 0.09, z, z + 3, 1, 1, 0.02), yel);
    for (const zc of [20, 109]) for (let x = -4.4; x < 4.5; x += 1.1) b.add(quadUp(x, x + 0.6, zc - 1.6, zc + 1.6, 1, 1, 0.021), white);

    // ---- avenue buildings (fronts on |x| = 9.5) ----
    for (const sx of [-1, 1]) {
      let z = -70;
      while (z < 108) {
        const w = [7, 9, 8][Math.floor(r() * 3)], h = [7, 8.4, 9.8, 11.2, 12.6][Math.floor(r() * 5)];
        house(b, sx * 13.5, z + w / 2, sx < 0 ? Math.PI / 2 : -Math.PI / 2, w, 8, h, Math.floor(r() * 8));
        z += w + (r() < 0.15 ? 2 : 0.25);
      }
      // back rows for the aerial
      for (const xb of [27, 40]) { let zz = -70; while (zz < 104) { const w = [8, 9][Math.floor(r() * 2)], h = [8.4, 9.8, 12.6, 14][Math.floor(r() * 4)]; if (r() > 0.2) house(b, sx * xb, zz + w / 2, sx < 0 ? Math.PI / 2 : -Math.PI / 2, w, 8, h, Math.floor(r() * 8)); zz += w + 1 + r() * 3; } }
    }
    // ---- plaza edges ----
    for (const sx of [-1, 1]) { let z = 114; while (z < 168) { const w = [8, 9][Math.floor(r() * 2)], h = [9.8, 11.2, 12.6][Math.floor(r() * 3)]; house(b, sx * 39, z + w / 2, sx < 0 ? Math.PI / 2 : -Math.PI / 2, w, 8, h, Math.floor(r() * 8)); z += w + 0.3; } }
    for (const sx of [-1, 1]) { let x = 9; while (x < 40) { const w = [8, 9][Math.floor(r() * 2)]; house(b, sx * (x + w / 2), 177, Math.PI, w, 8, [9.8, 11.2][Math.floor(r() * 2)], Math.floor(r() * 8)); x += w + 0.3; } }
    for (const z of [116, 128, 140, 152, 164]) for (const sx of [-1, 1]) prop(b, kit, "tree_oak", sx * 22, 0, z, 7.5 + r() * 2, r() * 6);
    // fountain in the plaza
    const stoneM = lam("fstone", () => ({ map: stoneHD("fstoneHD") })), waterM = lam("fwater", () => ({ color: "#4fa8d8" }));
    const fountain = (x: number, z: number, s = 1) => {
      b.add(cyl(3.2 * s, 3.4 * s, 0.7, 28), stoneM, at(x, 0.35, z));
      b.add(cyl(2.9 * s, 2.9 * s, 0.1, 28), waterM, at(x, 0.62, z));
      b.add(cyl(0.45 * s, 0.6 * s, 2.0, 14), stoneM, at(x, 1.3, z));
      b.add(cyl(1.3 * s, 0.4 * s, 0.35, 20), stoneM, at(x, 2.3, z));
    };
    fountain(-12, 150);

    // ---- street furniture along the avenue ----
    const iron = twoTone(new THREE.MeshPhongMaterial({ color: "#3d414c", specular: "#8a8a8a", shininess: 60 }), 0.15);
    const lampHead = lam("lampHead", () => ({ color: "#fff1b8" }));
    const lamp = (x: number, z: number, gold = false) => {
      const m = gold ? lam("goldIron", () => ({ color: "#b8913a" })) : iron;
      b.add(cyl(0.07, 0.1, 4.6, 8), m, at(x, 2.3, z));
      b.add(boxGeo(V(x - 0.22, 4.45, z - 0.22), V(x + 0.22, 4.95, z + 0.22)), lampHead);
      b.add(boxGeo(V(x - 0.3, 4.95, z - 0.3), V(x + 0.3, 5.05, z + 0.3)), m);
    };
    for (let z = -64; z < 110; z += 13) for (const sx of [-1, 1]) if (Math.abs(z - KIOSK[2]) > 3 && !(sx > 0 && z > -14 && z < -2)) lamp(sx * 5.6, z + (sx > 0 ? 6 : 0));
    for (let z = -60; z < 110; z += 17) for (const sx of [-1, 1]) if (!(sx > 0 && z > -18 && z < 0) && Math.abs(z - KIOSK[2]) > 4) prop(b, kit, "tree_default", sx * 8.6, 0, z + 3 + r() * 3, 6.5 + r() * 1.5, r() * 6);
    const benchM = lam("bench", () => ({ color: "#a8724a" })), binM = lam("bin", () => ({ color: "#3a7a4a" }));
    const bench = (x: number, z: number, yaw: number) => {
      b.add(new THREE.BoxGeometry(1.8, 0.08, 0.5), benchM, at(x, 0.48, z, yaw));
      b.add(new THREE.BoxGeometry(1.8, 0.45, 0.07), benchM, at(x + Math.sin(yaw) * -0.25, 0.78, z + Math.cos(yaw) * -0.25, yaw));
      for (const s of [-0.75, 0.75]) b.add(new THREE.BoxGeometry(0.08, 0.48, 0.45), iron, at(x + Math.cos(yaw) * s, 0.24, z - Math.sin(yaw) * s, yaw));
    };
    for (const [x, z, y] of [[-8.6, 12, Math.PI / 2], [8.6, 41, -Math.PI / 2], [-8.6, 88, Math.PI / 2], [-14, 130, 0.4], [14, 138, -0.5], [-6, 160, Math.PI], [8, 158, Math.PI]] as const) bench(x, z, y);
    for (const [x, z] of [[-5.7, 30], [5.7, 52], [-5.7, 76], [5.7, 98], [10, 120], [-9, 145]]) b.add(cyl(0.32, 0.28, 0.95, 12), binM, at(x, 0.475, z));
    for (const [x, z] of [[-7, 118], [7, 118], [-18, 160], [18, 160], [0, 170]]) lamp(x, z);
    // bus shelter behind the hook spot
    const glassM = lam("glass", () => ({ color: "#9cc4e0" })), redM = lam("shelterRed", () => ({ color: "#c0353a" }));
    for (const z of [-8.6, -3.4]) b.add(new THREE.BoxGeometry(0.12, 2.6, 0.12), iron, at(8.9, 1.3, z));
    b.add(boxGeo(V(8.0, 2.6, -9.0), V(9.3, 2.78, -3.0)), redM);
    b.add(boxGeo(V(9.05, 0.3, -8.6), V(9.12, 2.5, -3.4)), glassM);
    const poster = signMesh("poster", 1.7, 1.0, 1024, 512, signBillboard); poster.position.set(9.0, 1.6, -6.0); poster.rotation.y = -Math.PI / 2; R.add(poster);
    bench(8.5, -6.8, -Math.PI / 2);
    // the bus
    const busM = lam("busSide", () => ({ map: busTex() })), busTop = lam("busTop", () => ({ color: "#f0a73a" })), tyre = lam("tyre", () => ({ color: "#24242c" }));
    const bl = BUS_Z1 - BUS_Z0, bz = (BUS_Z0 + BUS_Z1) / 2;
    b.add(boxGeo(V(BUS_X - 1.25, 0.45, BUS_Z0), V(BUS_X + 1.25, 3.3, BUS_Z1)), busTop);
    for (const s of [-1, 1]) { const g = new THREE.PlaneGeometry(bl, 2.85); b.add(g, busM, at(BUS_X + s * 1.26, 1.875, bz, s * Math.PI / 2)); }
    b.add(boxGeo(V(BUS_X + 1.2, 0.45, -11.9), V(BUS_X + 1.3, 2.7, -10.3)), lam("busDoor", () => ({ color: "#1f2a44" })));
    for (const z of [BUS_Z0 + 2, BUS_Z1 - 2]) for (const s of [-1, 1]) { const w = cyl(0.5, 0.5, 0.35, 18); w.rotateZ(Math.PI / 2); b.add(w, tyre, at(BUS_X + s * 1.12, 0.5, z)); }
    const bsign = signMesh("busSign", 2.0, 0.5, 512, 128, signBus, 1.6); bsign.position.set(BUS_X, 2.95, BUS_Z1 + 0.02); R.add(bsign);
    // turnstile: post + three arms + display box (unlit faces)
    b.add(boxGeo(V(TURN[0] - 0.18, 0, TURN[2] - 0.18), V(TURN[0] + 0.18, 1.0, TURN[2] + 0.18)), lam("turnBody", () => ({ color: "#8d949c" })));
    for (let k = 0; k < 3; k++) { const a = cyl(0.035, 0.035, 0.75, 8); a.rotateZ(Math.PI / 2); b.add(a, iron, at(TURN[0] - 0.35, 0.92, TURN[2], (k * 2 * Math.PI) / 3, 0, 0).multiply(new THREE.Matrix4().makeRotationX(0.6))); }
    b.add(new THREE.BoxGeometry(0.1, 1.3, 0.1), iron, at(TURN[0] + 0.05, 1.0, TURN[2] - 0.3));
    this.turnA = signMesh("turnA", 0.62, 0.39, 512, 320, signTurnstile(0), 1.4);
    this.turnB = signMesh("turnB", 0.62, 0.39, 512, 320, signTurnstile(1), 1.4);
    for (const m of [this.turnA, this.turnB]) { m.position.set(TURN[0] + 0.05, 1.36, TURN[2] - 0.2); m.rotation.y = 0.45; R.add(m); }
    // kiosk + rent sign
    const kred = lam("kred", () => ({ color: "#c0353a" })), kcream = lam("kcream", () => ({ color: "#f1e4c6" }));
    b.add(boxGeo(V(KIOSK[0] - 1.6, 0, KIOSK[2] - 1.4), V(KIOSK[0] + 0.2, 1.1, KIOSK[2] + 1.4)), kcream);
    b.add(boxGeo(V(KIOSK[0] - 1.6, 1.1, KIOSK[2] - 1.4), V(KIOSK[0] - 1.45, 2.6, KIOSK[2] + 1.4)), kcream);
    for (let i = 0; i < 6; i++) b.add(boxGeo(V(KIOSK[0] - 1.7, 2.6, KIOSK[2] - 1.5 + i * 0.5), V(KIOSK[0] + 0.5, 2.75, KIOSK[2] - 1.0 + i * 0.5)), i % 2 ? kcream : kred);
    for (const z of [-1.35, 1.35]) b.add(new THREE.BoxGeometry(0.08, 1.5, 0.08), iron, at(KIOSK[0] + 0.15, 1.85, KIOSK[2] + z));
    const ks = signMesh("kioskSign", 1.15, 0.86, 512, 384, signKiosk, 1.05); ks.position.set(KIOSK[0] + 0.22, 2.05, KIOSK[2] + 0.3); ks.rotation.y = Math.PI / 2; R.add(ks);
    const rs = signMesh("rentSign", 1.4, 0.88, 512, 320, signRent, 1.05); rs.position.set(RENT[0] + 0.05, 2.6, RENT[2]); rs.rotation.y = Math.PI / 2; R.add(rs);
    // plaza billboard
    const bb = signMesh("billboard", 6.4, 3.2, 1024, 512, signBillboard, 1.1); bb.position.set(-17, 6.2, 132); bb.rotation.y = 0.9; R.add(bb);
    b.add(new THREE.BoxGeometry(0.25, 4.6, 0.25), iron, at(-17 - 1.6 * Math.cos(0.9), 2.3, 132 + 1.6 * Math.sin(0.9)));
    b.add(new THREE.BoxGeometry(0.25, 4.6, 0.25), iron, at(-17 + 1.6 * Math.cos(0.9), 2.3, 132 - 1.6 * Math.sin(0.9)));
    for (const [x, z] of [[-8.6, 22], [8.6, 70], [-8.6, 100]] as const) prop(b, kit, "plant_bushLarge", x, 0, z, 1.1);

    // ---- traffic jam (shot 7 only) + passing traffic (aerial) ----
    const carCols = ["#d23b3b", "#3f6fb5", "#f3d35a", "#2f8a4f", "#f7f1e1", "#e0703a", "#7b5ac9", "#2f5f6a"];
    const carGeo = (jb: Batch, x: number, z: number, col: string, yaw = 0) => {
      const cm = lam("car" + col, () => ({ color: col })), win = lam("carWin", () => ({ color: "#2c3a58" }));
      jb.add(new THREE.BoxGeometry(1.9, 0.75, 4.1), cm, at(x, 0.72, z, yaw));
      jb.add(new THREE.BoxGeometry(1.65, 0.62, 2.2), win, at(x, 1.4, z - 0.15, yaw));
      jb.add(new THREE.BoxGeometry(1.7, 0.1, 2.3), cm, at(x, 1.74, z - 0.15, yaw));
      for (const dz of [-1.35, 1.35]) for (const s of [-1, 1]) { const w = cyl(0.36, 0.36, 0.3, 14); w.rotateZ(Math.PI / 2); jb.add(w, tyre, at(x + s * 0.92, 0.36, z + dz, yaw)); }
      jb.add(new THREE.BoxGeometry(1.5, 0.18, 0.05), lam("carLight", () => ({ color: "#ff5a4a" })), at(x, 0.85, z + 2.06, yaw));
    };
    const jb = new Batch();
    let ci = 0;
    for (const x of [-2.4, 2.5]) for (let z = 62; z < 104; z += 5.4 + (ci % 3) * 0.4) carGeo(jb, x + (ci % 2 ? 0.15 : -0.1), z, carCols[ci++ % 8]);
    jb.build(this.jam); R.add(this.jam);
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group(), tb = new Batch();
      carGeo(tb, 0, 0, carCols[(i * 3) % 8], i % 2 ? Math.PI : 0); tb.build(g, true);
      g.userData = { lane: i % 2 ? -2.4 : 2.5, z0: -60 + i * 29, v: i % 2 ? 9 : -9 };
      this.traffic.push(g); R.add(g);
    }

    // ---- rich district (x ~ 300) ----
    const path = lam("pathHD", () => ({ map: stoneHD("pathHD", ["#e8dcc4", "#dfd2b8", "#efe5d0", "#d8cbb0"], "#b5a68a") }));
    b.add(quadUp(RICH_X - 2.2, RICH_X + 2.2, -40, 70, 1.1, 27.5, 0.014), path);
    for (const s of [-1, 1]) for (let z = -38; z < 68; z += 3.2) prop(b, kit, "hedge", RICH_X + s * 3.4, 0, z, 1.25);
    for (const s of [-1, 1]) for (let z = -34; z < 66; z += 11) prop(b, kit, s > 0 ? "tree_fat" : "tree-high-round", RICH_X + s * 7.5, 0, z + 2, 8 + r() * 2, r() * 6);
    for (let z = -36; z < 66; z += 9) for (const s of [-1, 1]) lamp(RICH_X + s * 2.75, z, true);
    for (const s of [-1, 1]) { let z = -40; while (z < 70) { const w = [14, 16, 18][Math.floor(r() * 3)]; house(b, RICH_X + s * 20, z + w / 2, s < 0 ? Math.PI / 2 : -Math.PI / 2, w, 11, 11.2, [0, 3, 6, 1][Math.floor(r() * 4)]); z += w + 4; } }
    fountain(RICH_X, 19, 1.0);
    for (const [x, z] of [[RICH_X - 5, 12], [RICH_X + 5, 26], [RICH_X + 5.2, 8]]) prop(b, kit, "plant_bushLarge", x, 0, z, 1.2);
    prop(b, kit, "banner-red", RICH_X + 2.6, 0, 30, 3.6, Math.PI);
    prop(b, kit, "banner-green", RICH_X - 2.6, 0, 30, 3.6, Math.PI);

    // ---- the border: wall, towers, the glowing gate ----
    const wallM = lam("borderHD", () => ({ map: stoneHD("borderHD", ["#b9ab98", "#ad9f8b", "#c4b7a4", "#a3957f"], "#857664") }));
    for (const [x0, x1] of [[-260, -6], [6, 260]]) b.add(boxGeo(V(x0, 0, BORDER_Z), V(x1, 22, BORDER_Z + 4), 4), wallM);
    b.add(boxGeo(V(-6, 16, BORDER_Z), V(6, 22, BORDER_Z + 4), 4), wallM);
    for (const x of [-9, 9, -60, 60, -120, 120]) { b.add(boxGeo(V(x - 3, 0, BORDER_Z - 1), V(x + 3, 28, BORDER_Z + 5), 4), wallM); b.add(boxGeo(V(x - 3.4, 28, BORDER_Z - 1.4), V(x + 3.4, 29.2, BORDER_Z + 5.4), 4), wallM); }
    for (const x of [-9, 9]) prop(b, kit, "banner-red", x, 0, BORDER_Z - 1.15, 9, Math.PI);
    for (let x = -40; x <= 40; x += 2.5) if (Math.abs(x) > 6) b.add(new THREE.BoxGeometry(0.1, 1.3, 0.1), iron, at(x, 0.65, 196));
    b.add(boxGeo(V(-40, 1.0, 195.95), V(-6, 1.08, 196.05)), iron); b.add(boxGeo(V(6, 1.0, 195.95), V(40, 1.08, 196.05)), iron);
    this.gateGlow = new THREE.Mesh(new THREE.PlaneGeometry(12, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.9, 1.0), fog: false }));
    this.gateGlow.position.set(0, 8, BORDER_Z + 2); this.gateGlow.rotation.y = Math.PI; this.gateGlow.layers.set(NOINK); R.add(this.gateGlow);
    // far hills
    const hill = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2);
    const hm = [lam("hillA", () => ({ color: "#78b257" })), lam("hillB", () => ({ color: "#6aa24e" })), lam("hillC", () => ({ color: "#8bbf63" }))];
    ([[-360, 250, 190, 52, 120], [140, 420, 240, 64, 140], [430, 150, 170, 48, 130], [-440, -130, 190, 44, 150], [-90, -390, 250, 58, 140],
      [320, -330, 210, 54, 130], [560, -60, 160, 40, 120], [-560, 60, 200, 46, 140]] as const).forEach(([x, z, sx, sy, sz], i) =>
      b.add(hill, hm[i % 3], new THREE.Matrix4().compose(V(x, -2, z), new THREE.Quaternion(), V(sx, sy, sz))));
    for (let i = 0; i < 70; i++) { const a = r() * Math.PI * 2, d = 240 + r() * 160; prop(b, kit, ["tree_cone", "tree_default", "tree_oak"][i % 3], Math.cos(a) * d * 1.3, 0, Math.sin(a) * d + 60, 12 + r() * 6, r() * 6); }
    b.build(R);
    setSight([]);

    // ---- wrist insert card (rides in front of the lens) ----
    this.armCv = document.createElement("canvas"); this.armCv.width = this.armCv.height = 1600;
    this.armTex = new THREE.CanvasTexture(this.armCv); this.armTex.colorSpace = THREE.SRGBColorSpace; this.armTex.anisotropy = 8;
    this.armMat = new THREE.MeshBasicMaterial({ map: this.armTex, alphaTest: 0.5, fog: false, color: new THREE.Color(0.93, 0.93, 0.93) });
    this.arm = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.armMat);
    this.arm.renderOrder = 10; this.arm.layers.set(NOINK); this.arm.frustumCulled = false; this.arm.visible = false; R.add(this.arm);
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
  private pupA(i: number) { while (this.pups.length <= i) this.pups.push(new Actor(this.root, PUP_GEO)); return this.pups[i]; }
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
    if (s.place === "aerial") Rr = 95;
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
    const showSun = s.light === "golden";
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
    // ---- dynamic set pieces ----
    this.jam.visible = s.place === "walk";
    for (const g of this.traffic) {
      const u = g.userData as { lane: number; z0: number; v: number };
      g.visible = s.place === "aerial";
      g.position.set(u.lane, 0, -60 + ((((u.z0 + 60 + u.v * t) % 170) + 170) % 170));
    }
    const denied = t > 7.5 && Math.floor((t - 7.5) * 5) % 2 === 0;
    this.turnA.visible = !denied; this.turnB.visible = denied;
    this.gateGlow.visible = true;
    // wrist insert
    this.arm.visible = wristShot(id, f);
    if (this.arm.visible) {
      const sec = heroSec(t), txt = fmt(sec), key = `${txt}`;
      if (key !== this.armKey) {
        const g = this.armCv.getContext("2d")!;
        g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 1600, 1600); g.setTransform(1.6, 0, 0, 1.6, 0, 0);
        fxArmCU(new Pen(g), txt, GREEN, "#ff8a1c");
        this.armTex.needsUpdate = true; this.armKey = key;
      }
      const fw = V(0, 0, -1).applyQuaternion(cam.quaternion), rt = V(1, 0, 0).applyQuaternion(cam.quaternion), up = V(0, 1, 0).applyQuaternion(cam.quaternion);
      const d = 1.0, hgt = 2 * d * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), sz = hgt * 0.78;
      this.arm.position.copy(cam.position).addScaledVector(fw, d).addScaledVector(rt, 0.1 * hgt).addScaledVector(up, -0.02 * hgt);
      this.arm.quaternion.copy(cam.quaternion); this.arm.scale.set(sz, sz, 1);
    }
    // ---- cast + effects ----
    const right = V(0, 0, 0).setFromMatrixColumn(cam.matrixWorld, 0);
    const st = stage(id, t, { pos: cam.position, right });
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    let ai = 0, pi = 0;
    const used: Actor[] = [];
    for (const p of st.places) {
      const sc2 = p.scale ?? 1;
      if (!this.frustum.intersectsSphere(this.sph.set(this.v.set(p.x, p.y + (p.geo === "pup" ? 0.5 : 1.1) * sc2, p.z), 3.5))) continue;
      const a = p.geo === "pup" ? this.pupA(pi++) : this.actor(ai++);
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
    for (let i = pi; i < this.pups.length; i++) this.pups[i].mesh.visible = false;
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
    if (wristShot(id, f)) return V(...((): V3 => { const fw = V(0, 0, -1).applyQuaternion(cam.quaternion); return [cam.position.x + fw.x, cam.position.y + fw.y, cam.position.z + fw.z]; })());
    return focus;
  }
}
