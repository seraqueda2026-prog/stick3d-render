// "A locomotiva" world (built on "O trem sem fim"): sky / sun / fog / two-tone light rig from the skill template; the
// frozen plain with the train on its track (outside), the long train interior with the lit corridor and the round brass
// locomotive door, and the engine room: the sacred flywheel, pistons, candles and the control panel with its niches.
import * as THREE from "three";
import { Batch, boxGeo, V, lam, Kit, setSight } from "./build";
import { ctex, planksHD, rep } from "./paint";
import { LIGHTS, LOOK, LightPreset, LName } from "./lights";
import { TONE, CHAR, twoTone, untone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import {
  FPS, ALL, camAt, ShotDef, V3, CL, HW, CH, DOOR_W, DOOR_H, CARS, SEC_X, COR_X1, BQ, LASERS, SPIKE_X, NCARS, ECL, trainX, FROZEN,
  doorOpen, secFall, secShake, ramX, smooth, CDX, LX, LL, HW2, CH2, WHEEL, PANEL_X0, PANEL_X1, PANEL_Z, locoDoor, BOOM,
} from "./story";

export const loadKit = () => Promise.resolve({} as Kit);
const SUN_SHOT: Record<number, { az?: number; el?: number }> = { 2: { az: 125, el: 22 }, 9: { az: 140, el: 24 } };

const rng = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const cyl = (r0: number, r1: number, h: number, n = 12) => new THREE.CylinderGeometry(r0, r1, h, n);
const at = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(s, s, s));
const glowMat = (r: number, g: number, b: number, fog = true) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), fog });
const B = (b: Batch, m: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tile = 0) =>
  b.add(boxGeo(V(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), V(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)), tile), m);
const sph = (b: Batch, m: THREE.Material, x: number, y: number, z: number, r: number, sy = 1) => b.add(new THREE.SphereGeometry(r, 14, 10), m, new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion(), V(1, sy, 1)));
const cy = (b: Batch, m: THREE.Material, x: number, y: number, z: number, r: number, h: number, rx = 0, rz = 0, n = 14) => b.add(cyl(r, r, h, n), m, at(x, y, z, 0, rx, rz));

// ---------------- textures ----------------
const snowTex = () => ctex("snowField", 512, 512, (g, r) => {
  g.fillStyle = "#e9eef5"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i++) {
    const x = r() * 512, y = r() * 512, w = 20 + r() * 70;
    g.strokeStyle = r() < 0.6 ? "rgba(150,175,215,.35)" : "rgba(255,255,255,.8)"; g.lineWidth = 3 + r() * 4; g.lineCap = "round";
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y - 4, x + w, y + 1); g.stroke();
  }
});
const plateTex = (key: string, base: string, rust: number) => ctex(key, 512, 512, (g, r) => {
  g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  g.strokeStyle = "rgba(20,15,25,.45)"; g.lineWidth = 5;
  for (let y = 0; y <= 512; y += 128) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }
  for (let x = 0; x <= 512; x += 256) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 512); g.stroke(); }
  g.fillStyle = "rgba(20,15,25,.5)";
  for (let y = 12; y < 512; y += 128) for (let x = 12; x < 512; x += 32) { g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill(); }
  for (let i = 0; i < 60 * rust; i++) { g.fillStyle = r() < 0.5 ? "rgba(140,70,30,.22)" : "rgba(30,20,20,.16)"; g.beginPath(); g.ellipse(r() * 512, r() * 512, 8 + r() * 40, 4 + r() * 18, r() * 3, 0, 7); g.fill(); }
});
const hazardTex = () => ctex("hazard", 256, 256, (g) => {
  g.fillStyle = "#ffcf2e"; g.fillRect(0, 0, 256, 256); g.fillStyle = "#241726";
  for (let k = -256; k < 512; k += 64) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 32, 0); g.lineTo(k + 32 - 256, 256); g.lineTo(k - 256, 256); g.fill(); }
});
const secDoorTex = () => ctex("secDoor", 512, 640, (g, r) => {
  g.fillStyle = "#5c6370"; g.fillRect(0, 0, 512, 640);
  for (let i = 0; i < 200; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,255,255,.04)" : "rgba(0,0,0,.08)"; g.fillRect(r() * 512, r() * 640, 3 + r() * 10, 3 + r() * 10); }
  g.strokeStyle = "#241726"; g.lineWidth = 10; g.strokeRect(24, 24, 464, 592);
  g.fillStyle = "#ffcf2e"; g.fillRect(24, 500, 464, 116); g.fillStyle = "#241726";
  g.save(); g.beginPath(); g.rect(24, 500, 464, 116); g.clip();
  for (let k = -200; k < 700; k += 60) { g.beginPath(); g.moveTo(k, 500); g.lineTo(k + 30, 500); g.lineTo(k - 86, 616); g.lineTo(k - 116, 616); g.fill(); }
  g.restore();
  g.strokeStyle = "#241726"; g.lineWidth = 14; g.beginPath(); g.arc(256, 300, 110, 0, 7); g.stroke();
  g.lineWidth = 12; for (let a = 0; a < 3; a++) { const c = Math.cos(a * 2.09), s = Math.sin(a * 2.09); g.beginPath(); g.moveTo(256 - c * 110, 300 - s * 110); g.lineTo(256 + c * 110, 300 + s * 110); g.stroke(); }
  g.fillStyle = "#d8dde6"; g.beginPath(); g.arc(256, 300, 26, 0, 7); g.fill(); g.stroke();
  g.fillStyle = "#e2453c"; g.fillRect(170, 70, 172, 70); g.fillStyle = "#ffffff"; g.fillRect(196, 98, 120, 16);
});
const secSignTex = () => ctex("secSign", 512, 128, (g) => {
  g.fillStyle = "#241726"; g.fillRect(0, 0, 512, 128); g.fillStyle = "#e2453c"; g.fillRect(8, 8, 496, 112);
  g.fillStyle = "#ffffff"; for (let x = 40; x < 480; x += 80) { g.beginPath(); g.moveTo(x, 34); g.lineTo(x + 40, 64); g.lineTo(x, 94); g.lineTo(x + 18, 64); g.fill(); }
});
const steelDoorTex = () => ctex("steelDoor", 256, 512, (g, r) => {
  g.fillStyle = "#717986"; g.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 160; i++) { g.fillStyle = r() < 0.5 ? "rgba(140,70,30,.18)" : "rgba(0,0,0,.08)"; g.beginPath(); g.ellipse(r() * 256, r() * 512, 4 + r() * 18, 3 + r() * 9, r() * 3, 0, 7); g.fill(); }
  g.strokeStyle = "#241726"; g.lineWidth = 8; g.strokeRect(16, 16, 224, 480); g.strokeRect(40, 60, 176, 150); g.strokeRect(40, 290, 176, 170);
  g.fillStyle = "rgba(20,15,25,.6)"; for (let y = 30; y < 500; y += 40) for (const x of [28, 228]) { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
});
/** snow streaking past the windows (u scrolls) */
const winTex = () => ctex("winSnow", 256, 256, (g, r) => {
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, "#9fb8dc"); gr.addColorStop(1, "#e4edf8");
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = "rgba(255,255,255,.95)"; g.lineCap = "round";
  for (let i = 0; i < 70; i++) { const x = r() * 256, y = r() * 256, l = 10 + r() * 26; g.lineWidth = 2 + r() * 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x - l, y + l * 0.25); g.stroke(); }
});
const wallpaperTex = () => ctex("goldPaper", 256, 256, (g) => {
  g.fillStyle = "#b8862e"; g.fillRect(0, 0, 256, 256);
  g.fillStyle = "#d6a947";
  for (let y = 0; y < 256; y += 64) for (let x = 0; x < 256; x += 64) { g.beginPath(); g.moveTo(x + 32, y + 6); g.lineTo(x + 58, y + 32); g.lineTo(x + 32, y + 58); g.lineTo(x + 6, y + 32); g.fill(); }
  g.fillStyle = "#8c5f1c"; for (let y = 0; y < 256; y += 64) for (let x = 0; x < 256; x += 64) { g.beginPath(); g.arc(x + 32, y + 32, 6, 0, 7); g.fill(); }
});

/** the round brass locomotive door: rivets, porthole, the gear emblem */
const locoDoorTex = () => ctex("locoDoor", 512, 768, (g, r) => {
  g.fillStyle = "#b07a32"; g.fillRect(0, 0, 512, 768);
  for (let i = 0; i < 160; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,230,160,.10)" : "rgba(60,30,10,.12)"; g.beginPath(); g.ellipse(r() * 512, r() * 768, 6 + r() * 22, 4 + r() * 10, r() * 3, 0, 7); g.fill(); }
  g.strokeStyle = "#241726"; g.lineWidth = 12; g.strokeRect(20, 20, 472, 728);
  g.fillStyle = "rgba(36,23,38,.6)"; for (let y = 44; y < 740; y += 44) for (const x of [44, 468]) { g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); }
  const gear = (cx: number, cy: number, R: number, n: number) => {
    g.fillStyle = "#7a4a1c"; g.beginPath();
    for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2, rr = i % 2 ? R : R * 0.8; g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
    g.closePath(); g.fill(); g.strokeStyle = "#241726"; g.lineWidth = 10; g.stroke();
    g.fillStyle = "#e8b84a"; g.beginPath(); g.arc(cx, cy, R * 0.38, 0, 7); g.fill(); g.stroke();
  };
  gear(256, 470, 150, 12);
  g.fillStyle = "#241726"; g.beginPath(); g.arc(256, 170, 92, 0, 7); g.fill();
  const gr = g.createRadialGradient(236, 150, 10, 256, 170, 80); gr.addColorStop(0, "#ffe9a8"); gr.addColorStop(1, "#ff8a2a");
  g.fillStyle = gr; g.beginPath(); g.arc(256, 170, 76, 0, 7); g.fill();
});
const PAL: Record<string, { floor: string; wall: string; rust: number; win: number }> = {
  tail: { floor: "#5a4636", wall: "#6e655c", rust: 3, win: 0.35 },
  store: { floor: "#4e535c", wall: "#646c78", rust: 1.5, win: 0.6 },
  green: { floor: "#8a6a48", wall: "#dfe9d0", rust: 0, win: 1.4 },
  aqua: { floor: "#2b3f66", wall: "#33456a", rust: 0, win: 1.0 },
  guard: { floor: "#2c2e36", wall: "#3d414c", rust: 0.5, win: 0.25 },
  trap: { floor: "#3a3d46", wall: "#4b505c", rust: 0.5, win: 0.25 },
  hall: { floor: "#3a3d46", wall: "#5a616e", rust: 0.3, win: 0.3 },
};

export class World {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight;
  private sky: THREE.Mesh; private skyMat: THREE.ShaderMaterial;
  private fog = new THREE.Fog("#bccbec", 25, 420);
  private sunCache = new Map<number, THREE.Vector3>();
  private inside = new THREE.Group(); private outside = new THREE.Group(); private train = new THREE.Group();
  private doors: [number, THREE.Group][] = []; private secDoor: THREE.Group; private ram: THREE.Group; private spikes: THREE.Group;
  private wheel = new THREE.Group(); private rods: THREE.Mesh[] = []; private locoDoorG = new THREE.Group(); private corLight = glowMat(3.2, 3.2, 3.3); private core = glowMat(6, 3, 0.8, false);
  private lasers: THREE.MeshBasicMaterial; private winMats: THREE.MeshBasicMaterial[] = []; private bulbs: THREE.MeshBasicMaterial;
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();

  constructor(_kit: Kit) {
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
    this.hemi = new THREE.HemisphereLight("#cfe6ff", "#6c5c8c", 1.1);
    this.sun = new THREE.DirectionalLight("#fff0d6", 2.6);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048);
    R.add(this.hemi, this.sun, this.sun.target);
    setSight([]);
    this.buildOutside();
    this.buildInside();
    this.buildLoco();
    R.add(this.inside, this.outside);
    this.secDoor = this.inside.getObjectByName("secDoor") as THREE.Group;
    this.ram = this.inside.getObjectByName("ram") as THREE.Group;
    this.spikes = this.inside.getObjectByName("spikes") as THREE.Group;
    this.lasers = (this.inside.getObjectByName("lasers") as THREE.Mesh).material as THREE.MeshBasicMaterial;
    this.bulbs = (this.inside.getObjectByName("bulbs") as THREE.Mesh).material as THREE.MeshBasicMaterial;
  }

  // ---------------- outside: snow plain, track, mountains, the train ----------------
  private buildOutside() {
    const O = this.outside, r = rng(7), b = new Batch();
    const snow = lam("snowField", () => ({ map: snowTex() }));
    const ground = new THREE.PlaneGeometry(6000, 6000); ground.rotateX(-Math.PI / 2);
    { const uv = ground.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 300, uv.getY(i) * 300); }
    b.add(ground, snow);
    const ballast = lam("ballast", () => ({ color: "#5d6270" })), rail = lam("rail", () => ({ color: "#2f3240" })), tie = lam("tie", () => ({ color: "#4a3a30" }));
    B(b, ballast, -900, 0, -1.7, 1400, 0.22, 1.7);
    for (const z of [-0.75, 0.75]) B(b, rail, -900, 0.3, z - 0.05, 1400, 0.42, z + 0.05);
    for (let x = -900; x < 1400; x += 1.4) B(b, tie, x, 0.22, -1.25, x + 0.35, 0.3, 1.25);
    const pole = lam("pole", () => ({ color: "#3a3240" }));
    for (let x = -900; x < 1400; x += 28) { B(b, pole, x, 0, -5.2, x + 0.25, 7.5, -4.95); B(b, pole, x - 0.9, 6.8, -5.2, x + 1.15, 7.0, -4.95); }
    const drift = lam("drift", () => ({ color: "#f2f6fb" }));
    for (let i = 0; i < 260; i++) {
      const x = -900 + r() * 2300, z = (r() < 0.5 ? -1 : 1) * (8 + r() * 160), s = 2 + r() * 7;
      sph(b, drift, x, 0, z, s, 0.18 + 0.12 * r());
    }
    const rock = lam("rockIce", () => ({ color: "#8e9bb3" })), cap = lam("capSnow", () => ({ color: "#f4f7fc" }));
    for (let i = 0; i < 46; i++) {
      const a = r() * Math.PI * 2, d = 520 + r() * 420, h = 90 + r() * 170, w = h * (0.9 + r() * 0.6);
      const x = 200 + Math.cos(a) * d, z = Math.sin(a) * d;
      b.add(new THREE.ConeGeometry(w, h, 7), rock, at(x, h / 2 - 2, z, r() * 3));
      b.add(new THREE.ConeGeometry(w * 0.42, h * 0.42, 7), cap, at(x, h - h * 0.21 - 1.5, z, r() * 3));
    }
    // the frozen man's block of ice + a little crashed sled beside it
    b.build(O);
    const ice = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.25, 0.8), new THREE.MeshLambertMaterial({ color: "#bfe6ff", transparent: true, opacity: 0.38, depthWrite: false }));
    ice.position.set(FROZEN[0], 1.12, FROZEN[2]); ice.renderOrder = 2; O.add(ice);
    // ---- the train (local: nose of the locomotive at x = 0, cars behind toward -x) ----
    const tb = new Batch();
    const body = lam("carBody", () => ({ map: rep(plateTex("carPlate", "#7b8494", 1.2), 3, 1) })), roof = lam("carRoof", () => ({ color: "#e9eff7" }));
    const bodyTail = lam("carTail", () => ({ map: rep(plateTex("carPlateT", "#6d655c", 3), 3, 1) })), bodyFront = lam("carFront", () => ({ map: rep(plateTex("carPlateF", "#2f4f86", 0.2), 3, 1) }));
    const dark = lam("bogie", () => ({ color: "#26232e" })), stripe = lam("stripe", () => ({ color: "#ffcf2e" }));
    const winWarm = glowMat(1.9, 1.5, 0.8), winDim = glowMat(0.5, 0.42, 0.32);
    for (let i = 0; i < NCARS; i++) {
      const x1 = -16 - i * ECL, x0 = x1 - ECL + 0.6, tail = i > NCARS - 7, front = i < 6;
      const m = tail ? bodyTail : front ? bodyFront : body;
      B(tb, m, x0, 1.0, -1.7, x1, 4.2, 1.7);
      B(tb, roof, x0 + 0.1, 4.2, -1.55, x1 - 0.1, 4.55, 1.55);
      B(tb, dark, x0 + 0.6, 0.45, -1.3, x0 + 3.2, 1.0, 1.3); B(tb, dark, x1 - 3.2, 0.45, -1.3, x1 - 0.6, 1.0, 1.3);
      for (const xw of [x0 + 1.1, x1 - 2.1]) for (const s of [-1, 1]) cy(tb, dark, xw + 0.5, 0.55, s * 1.0, 0.45, 0.2, Math.PI / 2);
      B(tb, dark, x1 - 0.2, 1.6, -0.5, x1 + 0.6, 2.0, 0.5);
      for (let k = 0; k < 6; k++) for (const s of [-1, 1]) {
        const wx = x0 + 1.3 + k * 2.6;
        B(tb, tail ? winDim : winWarm, wx, 2.4, s * 1.705 - 0.005, wx + 1.4, 3.3, s * 1.705 + 0.005);
      }
      B(tb, stripe, x0, 1.75, -1.72, x1, 1.9, 1.72);
    }
    // locomotive: long hood, cab, snowplow wedge, headlight
    const loco = lam("loco", () => ({ color: "#c8352f" }));
    B(tb, loco, -15.6, 1.0, -1.8, -2.5, 4.6, 1.8);
    B(tb, roof, -15.4, 4.6, -1.6, -6, 5.0, 1.6);
    B(tb, dark, -14, 0.45, -1.4, -10, 1.0, 1.4); B(tb, dark, -7, 0.45, -1.4, -3, 1.0, 1.4);
    B(tb, stripe, -15.6, 1.8, -1.82, -2.5, 2.05, 1.82);
    B(tb, winWarm, -5.0, 3.3, -1.81, -3.0, 4.1, 1.81);
    const ps = new THREE.Shape(); ps.moveTo(-2.5, 0.15); ps.lineTo(1.6, 0.15); ps.lineTo(-2.5, 3.2); ps.closePath();
    const plow = new THREE.ExtrudeGeometry(ps, { depth: 3.6, bevelEnabled: false }); plow.translate(0, 0, -1.8); tb.add(plow, stripe);
    for (let i = 0; i < 40; i++) B(tb, roof, -16 - r() * NCARS * ECL, 4.5, -1.4 + r() * 2.0, -16 - r() * NCARS * ECL + 0.2, 4.6 + r() * 0.15, 1.5);
    tb.build(this.train);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), glowMat(6, 5.5, 4, false)); lamp.position.set(-0.2, 2.6, 0); lamp.layers.set(NOINK); this.train.add(lamp);
    O.add(this.train);
  }

  // ---------------- inside: the long train interior + the banquet car ----------------
  private buildInside() {
    const I = this.inside, r = rng(13), b = new Batch(), glow = new Batch();
    const win = new THREE.MeshBasicMaterial({ map: winTex(), color: new THREE.Color(1, 1, 1) }); this.winMats.push(win);
    const winGeo: THREE.BufferGeometry[] = [];
    const steel = lam("steel", () => ({ color: "#5d6472" })), black = lam("blackSteel", () => ({ color: "#2a2b33" }));
    const shell = (x0: number, x1: number, floor: THREE.Material, wall: THREE.Material, ceil: THREE.Material, winK: number, rib = true) => {
      B(b, floor, x0, -0.12, -HW, x1, 0, HW);
      for (const s of [-1, 1]) B(b, wall, x0, 0, s * HW, x1, CH, s * (HW + 0.12));
      B(b, ceil, x0, CH, -HW - 0.12, x1, CH + 0.12, HW + 0.12);
      if (rib) for (let x = x0 + 2; x < x1 - 0.5; x += 2.6) {
        for (const s of [-1, 1]) B(b, steel, x, 0, s * (HW - 0.06), x + 0.14, CH, s * HW);
        B(b, steel, x, CH - 0.08, -HW, x + 0.14, CH, HW);
      }
      if (winK > 0) for (let x = x0 + 2.6; x < x1 - 1.6; x += 3.2) for (const s of [-1, 1]) {
        const q = new THREE.PlaneGeometry(1.3, 0.75); q.rotateY(s < 0 ? 0 : Math.PI); q.translate(x + 0.65, 1.6, s * (HW - 0.012));
        winGeo.push(q);
        B(b, black, x - 0.06, 1.16, s * (HW - 0.04), x + 1.36, 1.22, s * HW); B(b, black, x - 0.06, 1.98, s * (HW - 0.04), x + 1.36, 2.04, s * HW);
      }
    };
    const bulkhead = (x: number, m: THREE.Material, w = DOOR_W, h = DOOR_H) => {
      B(b, m, x - 0.12, 0, -HW, x + 0.12, CH, -w / 2);
      B(b, m, x - 0.12, 0, w / 2, x + 0.12, CH, HW);
      B(b, m, x - 0.12, h, -w / 2, x + 0.12, CH, w / 2);
      B(b, black, x - 0.16, 0, -w / 2 - 0.08, x + 0.16, h + 0.08, -w / 2); B(b, black, x - 0.16, 0, w / 2, x + 0.16, h + 0.08, w / 2 + 0.08);
      B(b, black, x - 0.16, h, -w / 2, x + 0.16, h + 0.08, w / 2);
    };
    const doorM = twoTone(new THREE.MeshLambertMaterial({ map: steelDoorTex() }));
    const bulbs: THREE.BufferGeometry[] = [];
    const bulb = (x: number, y: number, z: number, rr = 0.09) => { const g = new THREE.SphereGeometry(rr, 10, 8); g.translate(x, y, z); bulbs.push(g); };
    CARS.forEach((kind, k) => {
      const x0 = CL * k, x1 = x0 + CL, P = PAL[kind];
      const wall = lam("wall_" + kind, () => ({ map: rep(plateTex("plate_" + kind, P.wall, P.rust), 4, 1) }));
      const floor = kind === "green" || kind === "tail" ? lam("floor_" + kind, () => ({ map: rep(planksHD(), 4, 1), color: P.floor })) : lam("floor_" + kind, () => ({ color: P.floor }));
      const ceil = lam("ceil_" + kind, () => ({ color: kind === "green" ? "#eef5e6" : "#3e3a40" }));
      shell(x0, x1, floor, wall, ceil, kind === "aqua" ? 0 : P.win);
      bulkhead(x0, k === 0 ? wall : steel, k === 0 ? 0.001 : DOOR_W);
      if (k >= 2 && k <= 4) {
        const g = new THREE.Group(); g.position.set(x0 + 0.13, 0, -DOOR_W / 2);
        const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.08, DOOR_H, DOOR_W), [doorM, doorM, doorM, doorM, doorM, doorM]); leaf.position.set(0.04, DOOR_H / 2, DOOR_W / 2); g.add(leaf);
        const hasp = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.12), lam("brass", () => ({ color: "#d9a441" }))); hasp.position.set(-0.04, 1.1, DOOR_W - 0.15); g.add(hasp);
        I.add(g); this.doors.push([k, g]);
      }
      if (kind === "tail") {
        const wood = lam("bunkWood", () => ({ color: "#6a4a32" })), mat = lam("mattress", () => ({ color: "#8a8478" })), rag = lam("rags", () => ({ color: "#7d6a58" })), rag2 = lam("rags2", () => ({ color: "#5f6a78" }));
        for (let x = x0 + 0.8; x < x1 - 2; x += 2.6) {
          for (const y of [0.45, 1.45]) { B(b, wood, x, y - 0.08, -HW, x + 2.0, y, -0.95); B(b, mat, x + 0.05, y, -HW + 0.05, x + 1.95, y + 0.14, -1.0); if (r() < 0.6) B(b, r() < 0.5 ? rag : rag2, x + 0.3 + r() * 0.6, y + 0.14, -HW + 0.05, x + 1.2 + r() * 0.6, y + 0.24, -1.0); }
          for (const xx of [x, x + 1.92]) B(b, wood, xx, 0, -1.0, xx + 0.08, 2.0, -0.92);
          if (r() < 0.8) { const h = 0.4 + r() * 0.5; B(b, lam("crate", () => ({ color: "#8a6a44" })), x + 0.2, 0, 1.0, x + 0.9, h, HW); }
          if (r() < 0.7) cy(b, lam("barrel", () => ({ color: "#5a6070" })), x + 1.6, 0.42, 1.25, 0.3, 0.84);
          bulb(x + 1.0, 2.45, 0.1);
          B(b, black, x + 0.99, 2.5, 0.09, x + 1.01, CH, 0.11);
        }
        for (const s of [-1, 1]) B(b, lam("line", () => ({ color: "#2b2833" })), x0 + 0.5, 2.25, s * 0.6, x1 - 0.5, 2.27, s * 0.6 + 0.02);
        for (let x = x0 + 1; x < x1 - 1; x += 1.3 + r()) { const s = r() < 0.5 ? -1 : 1; B(b, r() < 0.5 ? rag : rag2, x, 1.75 + r() * 0.2, s * 0.6 - 0.01, x + 0.5 + r() * 0.3, 2.25, s * 0.6 + 0.01); }
        if (k === 1) { cy(b, lam("fireBarrel", () => ({ color: "#4a4f5c" })), CL + 3.5, 0.4, -0.2, 0.32, 0.8); const f = new THREE.SphereGeometry(0.26, 10, 8); f.translate(CL + 3.5, 0.85, -0.2); glow.add(f, glowMat(4, 1.8, 0.5)); }
      }
      if (kind === "store") {
        const crate = lam("crate2", () => ({ color: "#9a7a4e" })), sack = lam("sack", () => ({ color: "#c9b48a" }));
        for (let x = x0 + 1.5; x < x1 - 2.6; x += 1.2) for (const s of [-1, 1]) {
          const n = 1 + Math.floor(r() * 3);
          for (let j = 0; j < n; j++) B(b, crate, x, j * 0.62, s * (HW - 0.05), x + 1.0, j * 0.62 + 0.6, s * (HW - 0.75));
          if (r() < 0.4) sph(b, sack, x + 0.5, n * 0.62 + 0.15, s * (HW - 0.4), 0.3, 0.6);
        }
        for (let x = x0 + 3; x < x1; x += 4) bulb(x, 2.5, 0);
      }
      if (kind === "green") {
        const planter = lam("planter", () => ({ color: "#9a6a42" })), soil = lam("soil", () => ({ color: "#4a3426" }));
        const leaves = ["#4fa14a", "#62b552", "#3f8f45"].map((c, i) => lam("leaf" + i, () => ({ color: c })));
        const flowers = ["#ff5fa8", "#ffd23a", "#ff7a3a", "#a86bff"].map((c, i) => lam("flower" + i, () => ({ color: c })));
        for (const s of [-1, 1]) {
          B(b, planter, x0 + 0.3, 0, s * HW, x1 - 0.3, 0.55, s * (HW - 0.65)); B(b, soil, x0 + 0.35, 0.55, s * (HW - 0.05), x1 - 0.35, 0.58, s * (HW - 0.6));
          for (let x = x0 + 0.7; x < x1 - 0.5; x += 0.55) {
            sph(b, leaves[Math.floor(r() * 3)], x, 0.75 + r() * 0.3, s * (HW - 0.32), 0.3 + r() * 0.15);
            if (r() < 0.5) sph(b, flowers[Math.floor(r() * 4)], x + 0.1, 1.05 + r() * 0.2, s * (HW - 0.45 - r() * 0.2), 0.08);
          }
          for (let x = x0 + 1; x < x1; x += 2.2) for (let j = 0; j < 5; j++) sph(b, leaves[j % 3], x + 0.2 * j, CH - 0.15 - 0.12 * j, s * (HW - 0.15), 0.16);
        }
        for (let x = x0 + 2; x < x1; x += 3) { const g = new THREE.BoxGeometry(1.4, 0.06, 0.25); g.translate(x, CH - 0.1, 0); glow.add(g, glowMat(2.2, 2.4, 1.6)); }
      }
      if (kind === "aqua") {
        const tank = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.75, 1.25) });
        for (const s of [-1, 1]) { const g = new THREE.BoxGeometry(CL - 1.0, 2.2, 0.05); g.translate(x0 + CL / 2, 1.35, s * (HW - 0.05)); glow.add(g, tank); }
        const sand = lam("sand", () => ({ color: "#e6cf98" })), weed = lam("weed", () => ({ color: "#2f9a6a" }));
        for (const s of [-1, 1]) {
          B(b, black, x0 + 0.3, 0, s * HW, x1 - 0.3, 0.28, s * (HW - 0.18)); B(b, black, x0 + 0.3, 2.45, s * HW, x1 - 0.3, CH, s * (HW - 0.18));
          for (let x = x0 + 0.6; x < x1 - 0.6; x += 0.7) { B(b, sand, x, 0.28, s * (HW - 0.02), x + 0.7, 0.36 + 0.06 * r(), s * (HW - 0.1)); if (r() < 0.5) cy(b, weed, x + 0.3, 0.6, s * (HW - 0.09), 0.04, 0.5 + r() * 0.6, 0, 0, 6); }
        }
      }
      if (kind === "guard") {
        for (let x = x0 + 2; x < x1; x += 4) { const g = new THREE.SphereGeometry(0.05, 8, 6); g.translate(x, CH - 0.15, 0); glow.add(g, glowMat(3, 0.3, 0.3)); }
        B(b, lam("sandbag", () => ({ color: "#7a7158" })), x0 + 9.6, 0, -HW, x0 + 10.2, 0.7, -0.75);
        B(b, lam("sandbag", () => ({ color: "#7a7158" })), x0 + 9.6, 0, 0.75, x0 + 10.2, 0.7, HW);
      }
      if (kind === "trap") {
        const haz = lam("hazardF", () => ({ map: rep(hazardTex(), 2, 1) }));
        for (const x of [SPIKE_X - 0.6, SPIKE_X + 0.6]) B(b, haz, x - 0.15, 0, -HW, x + 0.15, 0.012, HW);
        for (let x = x0 + 2; x < x1; x += 3) { const g = new THREE.SphereGeometry(0.07, 8, 6); g.translate(x, CH - 0.1, 0); glow.add(g, glowMat(3.5, 0.4, 0.3)); }
        for (const [lx, ly] of LASERS) for (const s of [-1, 1]) B(b, black, lx - 0.08, ly - 0.08, s * HW, lx + 0.08, ly + 0.08, s * (HW - 0.12));
      }
      if (kind === "hall") {
        const haz = lam("hazardW", () => ({ map: rep(hazardTex(), 1, 4) }));
        for (const s of [-1, 1]) B(b, haz, x1 - 0.42, 0, s * 0.96, x1 - 0.12, 2.6, s * 1.2);
        B(b, haz, x1 - 0.42, 2.5, -1.2, x1 - 0.12, 2.75, 1.2);
        for (let x = x0 + 2; x < x1 - 1; x += 3) bulb(x, 2.5, 0, 0.07);
      }
    });
    // the security door (heavy, falls forward into the corridor) + its sign
    {
      const x = SEC_X, w = 1.8, h = 2.45;
      bulkhead(x, steel, w, h);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.42), twoTone(new THREE.MeshLambertMaterial({ map: secSignTex() })));
      sign.position.set(x - 0.45, 2.62, 0); sign.rotation.y = -Math.PI / 2; I.add(sign);
      const g = new THREE.Group(); g.name = "secDoor"; g.position.set(x + 0.15, 0, 0);
      const face = twoTone(new THREE.MeshLambertMaterial({ map: secDoorTex() })), side = lam("secSide", () => ({ color: "#4a505c" }));
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.3, h - 0.02, w - 0.02), [side, face, side, side, side, side]);
      leaf.position.set(-0.15, h / 2, 0); g.add(leaf);
      I.add(g);
      const ram = new THREE.Group(); ram.name = "ram";
      const pipe = new THREE.Mesh(cyl(0.13, 0.13, 2.8, 16), lam("ramPipe", () => ({ color: "#8a6a44" }))); pipe.rotation.z = Math.PI / 2; pipe.position.x = -1.4; ram.add(pipe);
      const head = new THREE.Mesh(cyl(0.2, 0.2, 0.3, 16), lam("ramHead", () => ({ color: "#3a3d4a" }))); head.rotation.z = Math.PI / 2; head.position.x = -0.15; ram.add(head);
      for (const xx of [-0.9, -1.9]) { const hd = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 6, 14), black); hd.rotation.y = Math.PI / 2; hd.position.set(xx, 0, 0); ram.add(hd); }
      ram.position.set(0, 1.0, 0); ram.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.castShadow = false; });
      I.add(ram);
    }
    // traps: spikes in a floor slot, laser beams
    {
      const sp = new THREE.Group(); sp.name = "spikes";
      const m = lam("spike", () => ({ color: "#c9ced8" }));
      for (let z = -HW + 0.2; z < HW - 0.1; z += 0.3) for (const dx of [-0.2, 0.15]) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.55, 8), m); c.position.set(SPIKE_X + dx, 0.27, z + (dx > 0 ? 0.15 : 0)); sp.add(c); }
      I.add(sp);
      const lg: THREE.BufferGeometry[] = [];
      for (const [x, y] of LASERS) { const g = cyl(0.018, 0.018, 2 * HW - 0.2, 6); g.rotateX(Math.PI / 2); g.translate(x, y, 0); lg.push(g); }
      const lm = new THREE.Mesh(mergeAll(lg), glowMat(6, 0.3, 0.3)); lm.name = "lasers"; lm.layers.set(NOINK); I.add(lm);
    }
    // the lit corridor
    {
      const x0 = SEC_X, x1 = COR_X1;
      const white = lam("corWall", () => ({ color: "#eef2f6" })), fl = lam("corFloor", () => ({ color: "#cdd5de" })), cl = lam("corCeil", () => ({ color: "#f4f6f9" }));
      shell(x0, x1, fl, white, cl, 0, false);
      for (let x = x0 + 2; x < x1 - 1; x += 3) {
        const g = new THREE.BoxGeometry(1.6, 0.05, 0.9); g.translate(x, CH - 0.03, 0); glow.add(g, this.corLight);
        for (const s of [-1, 1]) B(b, lam("corPanel", () => ({ color: "#d9e0e8" })), x - 0.6, 0, s * (HW - 0.03), x + 0.6, 2.2, s * HW);
        for (const s of [-1, 1]) B(b, lam("corStripe", () => ({ color: "#9fb3c8" })), x - 1.5, 0.9, s * (HW - 0.02), x + 1.5, 0.98, s * HW);
      }
      const end = new THREE.BoxGeometry(0.1, CH, 2 * HW); end.translate(x1, CH / 2, 0); glow.add(end, glowMat(4, 4, 4));
      // the locomotive's round brass door + the furnace glow behind it
      const brass = lam("brass2", () => ({ color: "#a8742e" }));
      bulkhead(CDX, brass, 1.6, 2.4);
      const hot = new THREE.BoxGeometry(0.05, CH, 2 * HW); hot.translate(CDX + 0.7, CH / 2, 0); glow.add(hot, glowMat(3.2, 1.5, 0.45));
      const G = this.locoDoorG; G.position.set(CDX + 0.13, 0, -0.8);
      const face = twoTone(new THREE.MeshLambertMaterial({ map: locoDoorTex() }));
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.38, 1.58), [face, face, brass, brass, brass, brass]);
      leaf.position.set(0.0, 1.19, 0.8);
      G.add(leaf);
      const wheelH = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.045, 8, 20), lam("redWheel", () => ({ color: "#c8352f" })));
      wheelH.rotation.y = Math.PI / 2; wheelH.position.set(-0.12, 1.15, 0.8); G.add(wheelH);
      I.add(G);
    }
    // the banquet car (its own box, far ahead)
    {
      const x0 = BQ, x1 = BQ + CL;
      const paper = lam("goldPaper", () => ({ map: rep(wallpaperTex(), 8, 1.5) })), carpet = lam("carpet", () => ({ color: "#b0283a" })), cream = lam("cream", () => ({ color: "#f6ecd6" }));
      shell(x0, x1, lam("bqFloor", () => ({ map: rep(planksHD(), 4, 1), color: "#a8723e" })), paper, cream, 1.6, false);
      for (const x of [x0, x1]) B(b, paper, x - 0.12, 0, -HW, x + 0.12, CH, HW);
      B(b, carpet, x0 + 0.5, 0, -1.2, x1 - 0.5, 0.015, 1.2);
      const cloth = lam("cloth", () => ({ color: "#fffaf0" })), wood = lam("bqWood", () => ({ color: "#6a3a22" })), gold = lam("gold", () => ({ color: "#e8b84a" }));
      B(b, cloth, x0 + 2, 0.7, -0.55, x1 - 2, 0.78, 0.55);
      for (const s of [-1, 1]) B(b, cloth, x0 + 2, 0.45, s * 0.55, x1 - 2, 0.78, s * 0.57);
      for (const x of [x0 + 2.3, x1 - 2.3]) for (const s of [-1, 1]) B(b, wood, x - 0.06, 0, s * 0.45 - 0.06, x + 0.06, 0.7, s * 0.45 + 0.06);
      for (let x = x0 + 2.6; x < x1 - 2.2; x += 1.1) for (const s of [-1, 1]) {
        B(b, lam("chair", () => ({ color: "#7a1f2e" })), x - 0.22, 0.42, s * 0.85, x + 0.22, 0.5, s * 1.25);
        B(b, gold, x - 0.22, 0.5, s * 1.2, x + 0.22, 1.15, s * 1.27);
      }
      const foods = ["#c8772e", "#ff9ec2", "#e2453c", "#7fbf4f", "#ffd23a"].map((c, i) => lam("food" + i, () => ({ color: c })));
      for (let x = x0 + 2.6; x < x1 - 2.4; x += 0.8) {
        const k = Math.floor(r() * 5), z = (r() - 0.5) * 0.5;
        cy(b, lam("plate", () => ({ color: "#ffffff" })), x, 0.79, z, 0.17, 0.02);
        if (k === 1) cy(b, foods[1], x, 0.88, z, 0.12, 0.18); else sph(b, foods[k], x, 0.84, z, 0.1 + r() * 0.05, 0.8);
        if (r() < 0.5) { cy(b, lam("bottle", () => ({ color: "#2f6a3a" })), x + 0.35, 0.93, -z * 0.7, 0.04, 0.3, 0, 0, 8); }
        if (r() < 0.4) { cy(b, gold, x + 0.2, 0.86, z + 0.25, 0.025, 0.14, 0, 0, 6); const fl = new THREE.SphereGeometry(0.035, 8, 6); fl.translate(x + 0.2, 0.97, z + 0.25); glow.add(fl, glowMat(5, 3.6, 1.6)); }
      }
      for (let x = x0 + 3; x < x1 - 2; x += 3.4) {
        B(b, gold, x - 0.01, 2.35, -0.01, x + 0.01, CH, 0.01);
        b.add(new THREE.TorusGeometry(0.32, 0.03, 6, 18), gold, at(x, 2.35, 0, 0, Math.PI / 2));
        for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, g = new THREE.SphereGeometry(0.055, 8, 6); g.translate(x + Math.cos(a) * 0.32, 2.42, Math.sin(a) * 0.32); glow.add(g, glowMat(5, 4, 2.2)); }
      }
    }
    b.build(I, false);
    glow.build(I, false);
    I.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.Material).type === "MeshBasicMaterial") m.layers.set(NOINK); });
    const wm = new THREE.Mesh(mergeAll(winGeo), win); wm.layers.set(NOINK); I.add(wm);
    const bm = new THREE.Mesh(mergeAll(bulbs), glowMat(4, 2.6, 1.2)); bm.name = "bulbs"; bm.layers.set(NOINK); I.add(bm);
  }

  // ---------------- the engine room ----------------
  private buildLoco() {
    const I = this.inside, b = new Batch(), glow = new Batch(), r = rng(29), X0 = LX, X1 = LX + LL;
    const floor = lam("locoFloor", () => ({ map: rep(plateTex("locoFloorP", "#4a4044", 1), 6, 2) }));
    const wall = lam("locoWall", () => ({ map: rep(plateTex("brassPlate", "#9a6a34", 1.2), 6, 1.5) }));
    const ceil = lam("locoCeil", () => ({ color: "#3a2a26" })), dark = lam("locoDark", () => ({ color: "#2a2430" }));
    const copper = lam("copper", () => ({ color: "#c47a3e" })), gold = lam("goldL", () => ({ color: "#e8b84a" })), iron = lam("ironL", () => ({ color: "#4a4652" }));
    B(b, floor, X0, -0.12, -HW2, X1, 0, HW2);
    for (const s of [-1, 1]) B(b, wall, X0, 0, s * HW2, X1, CH2, s * (HW2 + 0.15));
    B(b, ceil, X0, CH2, -HW2 - 0.15, X1, CH2 + 0.15, HW2 + 0.15);
    B(b, wall, X0 - 0.15, 0, -HW2, X0, CH2, HW2);
    B(b, gold, X1, 0, -HW2, X1 + 0.15, CH2, HW2);
    for (let x = X0 + 1.5; x < X1; x += 2.5) { for (const s of [-1, 1]) B(b, iron, x, 0, s * (HW2 - 0.08), x + 0.18, CH2, s * HW2); B(b, iron, x, CH2 - 0.12, -HW2, x + 0.18, CH2, HW2); }
    for (const z of [-2.3, -1.9, 1.9, 2.3]) cy(b, copper, (X0 + X1) / 2, CH2 - 0.35, z, 0.09, LL, 0, Math.PI / 2, 10);
    for (let x = X0 + 2.7; x < X1 - 3; x += 2.5) cy(b, copper, x, CH2 / 2, HW2 - 0.25, 0.08, CH2, 0, 0, 10);
    // red carpet aisle with candles (the engine is worshipped)
    B(b, lam("carpetL", () => ({ color: "#a8242e" })), X0 + 0.4, 0, -0.65, X1 - 5.4, 0.015, 0.65);
    B(b, gold, X0 + 0.4, 0, -0.72, X1 - 5.4, 0.02, -0.65); B(b, gold, X0 + 0.4, 0, 0.65, X1 - 5.4, 0.02, 0.72);
    const wax = lam("wax", () => ({ color: "#f6ecd6" })), flame = glowMat(5, 3.2, 1.2);
    for (let x = X0 + 11.4; x < X1 - 5; x += 1.1) for (const s of [-1, 1]) {
      const h = 0.25 + 0.2 * r(); cy(b, iron, x, 0.3, s * 1.0, 0.07, 0.6, 0, 0, 8); cy(b, wax, x, 0.6 + h / 2, s * 1.0, 0.05, h, 0, 0, 8);
      const fl = new THREE.SphereGeometry(0.045, 8, 6); fl.scale(1, 1.6, 1); fl.translate(x, 0.66 + h, s * 1.0); glow.add(fl, flame);
    }
    // the sacred flywheel: rim, spokes, glowing hub; axle into the gold back wall; the halo ring behind
    const W = this.wheel; W.position.set(...WHEEL);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.16, 10, 40), lam("wheelRim", () => ({ color: "#5a4a52" }))); rim.rotation.y = Math.PI / 2; W.add(rim);
    const rim2 = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.05, 8, 40), gold); rim2.rotation.y = Math.PI / 2; rim2.position.x = -0.12; W.add(rim2);
    for (let k = 0; k < 6; k++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.3, 0.16), iron); sp.rotation.x = (k * Math.PI) / 6; W.add(sp); }
    const hub = new THREE.Mesh(cyl(0.38, 0.38, 0.3, 20), gold); hub.rotation.z = Math.PI / 2; W.add(hub);
    const coreM = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), this.core); coreM.position.x = -0.18; coreM.layers.set(NOINK); W.add(coreM);
    I.add(W);
    cy(b, iron, (WHEEL[0] + X1) / 2, WHEEL[1], 0, 0.22, X1 - WHEEL[0], 0, Math.PI / 2, 16);
    const halo = new THREE.TorusGeometry(2.05, 0.06, 8, 48); halo.rotateY(Math.PI / 2); halo.translate(X1 - 0.05, WHEEL[1], 0); glow.add(halo, glowMat(4.5, 3.4, 1.4));
    for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, ray = new THREE.BoxGeometry(0.03, 0.9, 0.07); ray.translate(0, 2.65, 0); ray.rotateX(a); ray.translate(X1 - 0.04, WHEEL[1], 0); glow.add(ray, glowMat(3.4, 2.5, 1.0)); }
    // pistons: housings + rods that pump
    for (const s of [-1, 1]) {
      cy(b, iron, WHEEL[0] - 0.4, 1.0, s * 2.35, 0.32, 2.0, 0, 0, 16); cy(b, copper, WHEEL[0] - 0.4, 2.05, s * 2.35, 0.36, 0.12, 0, 0, 16);
      const rod = new THREE.Mesh(cyl(0.12, 0.12, 1.6, 12), lam("rodSteel", () => ({ color: "#c9ced8" }))); rod.position.set(WHEEL[0] - 0.4, 2.6, s * 2.35); I.add(rod); this.rods.push(rod);
    }
    // the furnace grates under the wheel
    for (const s of [-1, 1]) { B(b, dark, WHEEL[0] - 1.2, 0, s * 0.5, WHEEL[0] + 0.6, 0.35, s * 1.6); const gl = new THREE.BoxGeometry(1.6, 0.04, 0.9); gl.translate(WHEEL[0] - 0.3, 0.36, s * 1.05); glow.add(gl, glowMat(4, 1.6, 0.4)); }
    // the control panel on the -z wall: a frame of niches (4 x 2) where kids sit in for broken parts, gauges on top
    const px0 = PANEL_X0, px1 = PANEL_X1, zb = -HW2, zf = PANEL_Z;
    const panelM = lam("panelGreen", () => ({ color: "#3f6a5a" })), back = lam("nicheBack", () => ({ color: "#1e1a24" }));
    B(b, back, px0, 0, zb, px1, 2.7, zf - 0.45);
    for (const y of [0, 1.42, 2.62]) B(b, panelM, px0 - 0.1, y, zb, px1 + 0.1, y + (y ? 0.12 : 0.32), zf);
    for (let i = 0; i <= 4; i++) { const x = px0 + i * 1.5; B(b, panelM, x - 0.1, 0, zb, x + 0.1, 2.74, zf); }
    B(b, panelM, px0 - 0.1, 2.74, zb, px1 + 0.1, 3.7, zf - 0.15);
    for (let i = 0; i < 6; i++) {
      const x = px0 + 0.55 + i * 0.98, dial = new THREE.CylinderGeometry(0.2, 0.2, 0.04, 20); dial.rotateX(Math.PI / 2); dial.translate(x, 3.25, zf - 0.13);
      b.add(dial, lam("dialFace", () => ({ color: "#fff6dc" })));
      const lampG = new THREE.SphereGeometry(0.06, 8, 6); lampG.translate(x + 0.32, 2.95, zf - 0.12); glow.add(lampG, i % 2 ? glowMat(0.4, 3.5, 0.6) : glowMat(4, 0.5, 0.3));
    }
    for (let i = 0; i < 3; i++) { B(b, iron, px1 + 0.4 + i * 0.5, 0.9, zb, px1 + 0.5 + i * 0.5, 1.6, zb + 0.5); sph(b, lam("knobRed", () => ({ color: "#e2453c" })), px1 + 0.45 + i * 0.5, 1.65, zb + 0.5, 0.09); }
    // hanging lamps
    for (let x = X0 + 2.5; x < X1 - 3; x += 4) { B(b, dark, x - 0.01, CH2 - 0.9, -0.01, x + 0.01, CH2, 0.01); const l = new THREE.SphereGeometry(0.16, 10, 8); l.translate(x, CH2 - 0.95, 0); glow.add(l, glowMat(4.5, 3, 1.4)); }
    b.build(I, false);
    glow.build(I, false);
    I.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.Material).type === "MeshBasicMaterial") m.layers.set(NOINK); });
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
    cam.fov = c.fov; cam.near = id === 2 || id === 9 ? 0.3 : 0.05; cam.far = 3000; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look), dist = cam.position.distanceTo(focus);
    cam.layers.enable(NOINK);
    const ln = s.light as LName, K = LOOK[ln], sunDir = this.shotSun(id, s, L), out = id === 2 || id === 9;
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    const Rr = out ? 40 : THREE.MathUtils.clamp(dist * 1.15 + 7, 12, 40);
    this.sun.position.copy(focus).addScaledVector(sunDir, 400); this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera;
    sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 20; sc.far = 900; sc.updateProjectionMatrix();
    this.sun.shadow.bias = L.bias; this.sun.shadow.normalBias = L.normalBias * (Rr / 12);
    // flashes: the world pops cold white on door bursts and ram hits
    const fl = Math.max(0, ...[1321, 1336].map((a) => (f >= a && f < a + 4 ? [0.8, 0.5, 0.25, 0.1][Math.floor(f - a)] : 0)));
    const L3 = (a: number[], b: number[]) => a.map((v, i) => v + (b[i] - v) * fl) as [number, number, number];
    let lit = L.lit, shade = L.shade;
    // cold snow light outside; very dark guard / trap cars; bright white corridor
    if (out) { lit = [1.25, 1.32, 1.5]; shade = [0.42, 0.47, 0.62]; }
    const alarm = id === 7 ? 0.55 + 0.45 * Math.max(0, Math.sin(t * 7)) : 0;
    if (id === 1) { lit = [0.9, 0.72, 0.62]; shade = [0.14, 0.12, 0.18]; }
    if (id === 3) { lit = [1.45, 1.48, 1.55]; shade = [0.55, 0.57, 0.66]; }
    if (id === 4 || id === 5 || id === 6 || id === 8) { lit = [1.55, 0.98, 0.6]; shade = [0.26, 0.17, 0.24]; }
    if (id === 7) { lit = [1.5 * alarm + 0.3, 0.32, 0.36]; shade = [0.18, 0.06, 0.1]; }
    TONE.uLitCol.value.set(...L3(lit, [2.2, 2.3, 2.6])); TONE.uShadeCol.value.set(...L3(shade, [0.5, 0.55, 0.8])); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(...LOOK[ln].bounce); TONE.uSat.value = LOOK[ln].sat;
    const ct: [number, number, number] = id === 7 ? [0.9 + 0.4 * alarm, 0.55, 0.6] : id === 3 ? [1.08, 1.08, 1.1] : id === 1 ? [0.85, 0.78, 0.8] : L.charTint;
    CHAR.uCharTint.value.set(...L3(ct, [1.3, 1.35, 1.5])); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);
    const su = this.skyMat.uniforms;
    K.sky.c.forEach((h, i) => untone(h, su["c" + i].value));
    if (out) ["#e6ecf2", "#d6e0ec", "#bccbe0", "#a3b6d2", "#8aa0c2"].forEach((h, i) => untone(h, su["c" + i].value));
    const e = K.sky.e.map((deg) => THREE.MathUtils.degToRad(deg));
    su.e.value.set(e[1], e[2], e[3], e[4]);
    this.sky.position.copy(cam.position);
    untone(L.fog, this.fog.color); this.fog.near = L.fogNear; this.fog.far = L.fogFar;
    const FOG: Record<number, [string, number, number]> = {
      1: ["#1a1210", 4, 28], 2: ["#e4eaf1", 30, 620], 3: ["#f4f7fb", 5, 46], 4: ["#3a2216", 10, 60], 5: ["#3a2216", 10, 60], 6: ["#3a2216", 10, 60],
      7: ["#2a0808", 3, 24], 8: ["#3a2216", 10, 60], 9: ["#e4eaf1", 30, 620],
    };
    const [fc, fn, ff] = FOG[id] ?? ["#000000", 10, 100];
    this.fog.color.set(fc); this.fog.near = fn; this.fog.far = ff;
    scene.fog = this.fog; scene.background = null;
    // ---- set pieces ----
    this.outside.visible = out; this.inside.visible = !out;
    this.train.position.x = trainX(t);
    for (const [k, g] of this.doors) { const o = doorOpen(k, t); g.rotation.y = 1.55 * o + (o > 0.98 ? 0 : 0); }
    this.secDoor.rotation.z = -Math.PI / 2 * secFall(t) * 0.985;
    this.secDoor.position.x = SEC_X + 0.15 + secShake(t) * 0.3;
    this.ram.position.x = ramX(t); this.ram.visible = false;
    this.spikes.position.y = -0.56 * (1 - smooth((t - 37.1) / 0.18));
    this.lasers.color.setRGB(5 + 1.5 * Math.sin(t * 40), 0.25, 0.25);
    for (const w of this.winMats) { w.map!.offset.x = (t * 1.7) % 1; w.color.setScalar(id === 1 ? 0.3 : 1.0); }
    const fk = 0.85 + 0.15 * Math.sin(t * 13) * Math.sin(t * 5.3);
    this.bulbs.color.setRGB(4 * fk, 2.6 * fk, 1.2 * fk);
    this.locoDoorG.rotation.y = 1.5 * locoDoor(t);
    this.corLight.color.setRGB(...(id === 7 ? [3.4 * alarm + 0.4, 0.25, 0.2] : [3.2, 3.2, 3.3]) as [number, number, number]);
    this.wheel.rotation.x = -t * 1.9;
    this.rods.forEach((rd, i) => { rd.position.y = 2.6 + 0.35 * Math.sin(t * 1.9 * 2 + i * Math.PI); });
    const ck = 0.8 + 0.2 * Math.sin(t * 9) * Math.sin(t * 3.1); this.core.color.setRGB(6 * ck, 3 * ck, 0.8 * ck);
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
      a.mesh.castShadow = out;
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
/** merge plain geometries (positions/normals/uvs) into one */
const mergeAll = (gs: THREE.BufferGeometry[]) => {
  const b = new Batch(), m = new THREE.MeshBasicMaterial(), tmp = new THREE.Group();
  for (const g of gs) b.add(g, m);
  b.build(tmp, false);
  return (tmp.children[0] as THREE.Mesh).geometry;
};
