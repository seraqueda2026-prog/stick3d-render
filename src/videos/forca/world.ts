// "Força" world: sky / sun / fog / two-tone light rig from the skill template; our places: a street of houses with
// DADO's front door (3D knob that crumples), his living room (wallpaper, planks, sofa, table, a door that comes off,
// a window), and a tall apartment block for the last crane.
import * as THREE from "three";
import { Batch, boxGeo, V, lam, Kit, Ray, house, prop, setSight } from "./build";
import { ctex, grassHD, cobbleHD, stoneHD, cloudHD, planksHD, rep } from "./paint";
import { LIGHTS, LOOK, LightPreset } from "./lights";
import { TONE, CHAR, twoTone, untone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import { FPS, SHOTS, camAt, ShotDef, D1, DOOR, KNOB, RX, RZ, RDOOR, RKNOB, WIN, TOWER, smooth, clamp01 } from "./story";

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
const SUN_SHOT: Record<number, { az?: number; el?: number }> = { 3: { az: 60, el: 62 }, 4: { az: 60, el: 62 }, 5: { az: 70, el: 62 }, 6: { az: 160, el: 38 }, 7: { az: 40, el: 70 }, 8: { az: 70, el: 12 } };

const asphalt = () => ctex("asphaltHD", 1024, 1024, (g, r) => {
  g.fillStyle = "#5a5d6e"; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 2600; i++) { g.fillStyle = r() < 0.5 ? "rgba(0,0,0,.08)" : "rgba(255,255,255,.06)"; g.fillRect(r() * 1024, r() * 1024, 3 + r() * 5, 3 + r() * 5); }
});
const wallpaper = () => ctex("wallpaperHD", 1024, 1024, (g, r) => {
  g.fillStyle = "#e9d7a8"; g.fillRect(0, 0, 1024, 1024);
  for (let x = 0; x < 1024; x += 128) { g.fillStyle = "rgba(190,120,80,.22)"; g.fillRect(x + 54, 0, 20, 1024); }
  for (let y = 40; y < 1024; y += 128) for (let x = 0; x < 1024; x += 128) { g.fillStyle = "rgba(200,110,90,.35)"; g.beginPath(); g.arc(x + 20 + (y % 256 ? 64 : 0), y, 9, 0, 7); g.fill(); }
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(120,90,60,${0.03 + r() * 0.03})`; g.beginPath(); g.arc(r() * 1024, r() * 1024, 40 + r() * 80, 0, 7); g.fill(); }
});
const rugTex = () => ctex("rug", 512, 512, (g) => {
  g.fillStyle = "#b8433f"; g.fillRect(0, 0, 512, 512);
  g.strokeStyle = "#f1d58a"; g.lineWidth = 18; g.strokeRect(30, 30, 452, 452);
  g.strokeStyle = "#2f5f6a"; g.lineWidth = 12; g.strokeRect(70, 70, 372, 372);
  g.fillStyle = "#f1d58a"; g.beginPath(); g.moveTo(256, 140); g.lineTo(372, 256); g.lineTo(256, 372); g.lineTo(140, 256); g.closePath(); g.fill();
});
/** the view through the window, painted (unlit): day sky + far roofs, or golden morning */
const viewTex = (gold: boolean) => ctex(gold ? "viewGold" : "viewDay", 512, 448, (g) => {
  const gr = g.createLinearGradient(0, 0, 0, 448);
  if (gold) { gr.addColorStop(0, "#8a6fa8"); gr.addColorStop(0.55, "#ffb877"); gr.addColorStop(1, "#ffe0a0"); }
  else { gr.addColorStop(0, "#5e93d9"); gr.addColorStop(1, "#cfe2f6"); }
  g.fillStyle = gr; g.fillRect(0, 0, 512, 448);
  if (gold) { g.fillStyle = "#fff2c8"; g.beginPath(); g.arc(330, 300, 46, 0, 7); g.fill(); }
  const cols = gold ? ["#6a4f7a", "#7d5a86", "#5d4670"] : ["#8fa6c8", "#9db3d2", "#7f98bd"];
  let x = -10; let i = 0;
  while (x < 520) { const w = 50 + ((i * 37) % 40), h = 90 + ((i * 53) % 110); g.fillStyle = cols[i % 3]; g.fillRect(x, 448 - h, w, h);
    g.fillStyle = gold ? "rgba(255,220,140,.6)" : "rgba(255,255,255,.35)"; for (let yy = 448 - h + 14; yy < 440; yy += 24) for (let xx = x + 8; xx < x + w - 10; xx += 16) g.fillRect(xx, yy, 7, 10);
    x += w + 4; i++; }
});
const frameTex = () => ctex("picture", 512, 384, (g) => {
  g.fillStyle = "#9cc8e8"; g.fillRect(0, 0, 512, 384); g.fillStyle = "#6aa24e"; g.beginPath(); g.moveTo(0, 384); g.lineTo(0, 250); g.quadraticCurveTo(200, 150, 512, 260); g.lineTo(512, 384); g.fill();
  g.fillStyle = "#ffd23a"; g.beginPath(); g.arc(400, 100, 40, 0, 7); g.fill();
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
  for (const s of SHOTS) for (let f = s.a - 8; f < s.b + 8; f += 3) {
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
  private box: THREE.Group; private knob: THREE.Group; private rdoor: THREE.Group; private furniture = new THREE.Group();
  private viewDay: THREE.Mesh; private viewGold: THREE.Mesh; private towerWin: THREE.Mesh;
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

    // ---- the street ----
    setSight(sightLines());
    const b = new Batch(), r = rng(11);
    const grass = lam("grassHD", () => ({ map: grassHD() })), cob = lam("cobbleHD", () => ({ map: cobbleHD() }));
    const road = lam("asphalt", () => ({ map: rep(asphalt(), 1, 1) })), yel = lam("paintY", () => ({ color: "#f2c33a" }));
    const curb = lam("curbHD", () => ({ map: stoneHD("curbHD", ["#d9d2c4", "#cfc7b8", "#e2dbcd", "#c8c0b0"], "#a39888") }));
    b.add(quadUp(-900, 900, -900, 900, 450, 450, 0), grass);
    b.add(quadUp(-5, 5, -60, 120, 2.5, 45, 0.01), road);
    for (const s of [-1, 1]) {
      b.add(quadUp(s < 0 ? -9.5 : 5, s < 0 ? -5 : 9.5, -60, 120, 1.1, 45, 0.012), cob);
      b.add(boxGeo(V(s * 5 - 0.18, 0, -60), V(s * 5 + 0.18, 0.06, 120), 2), curb);
    }
    for (let z = -56; z < 118; z += 6) b.add(quadUp(-0.09, 0.09, z, z + 3, 1, 1, 0.02), yel);
    // DADO's house (front on x = 9.5) + neighbours; the far side; the apartment block
    house(b, 13.5, 0, -Math.PI / 2, 8, 8, 7, 2);
    for (const sx of [-1, 1]) {
      let z = -58;
      while (z < 115) {
        const w = [7, 9, 8][Math.floor(r() * 3)], h = [7, 8.4, 9.8][Math.floor(r() * 3)];
        const busy = sx > 0 ? (z + w > -4.5 && z < 4.5) : (z + w > TOWER[2] - 9 && z < TOWER[2] + 9);
        if (!busy) house(b, sx * 13.5, z + w / 2, sx < 0 ? Math.PI / 2 : -Math.PI / 2, w, 8, h, Math.floor(r() * 8));
        z += w + 0.3;
      }
    }
    for (let z = -50; z < 110; z += 15) for (const sx of [-1, 1]) if (!(sx > 0 && Math.abs(z) < 8)) prop(b, kit, "tree_default", sx * 8.4, 0, z + 4 + r() * 3, 6 + r() * 1.5, r() * 6);
    const iron = twoTone(new THREE.MeshPhongMaterial({ color: "#3d414c", specular: "#8a8a8a", shininess: 60 }), 0.15);
    const lampHead = lam("lampHead", () => ({ color: "#fff1b8" }));
    for (let z = -50; z < 110; z += 13) for (const sx of [-1, 1]) if (!(sx > 0 && Math.abs(z + 3) < 9)) {
      b.add(cyl(0.07, 0.1, 4.6, 8), iron, at(sx * 5.6, 2.3, z));
      b.add(boxGeo(V(sx * 5.6 - 0.22, 4.45, z - 0.22), V(sx * 5.6 + 0.22, 4.95, z + 0.22)), lampHead);
    }
    // front door: frame, panel, step (the panel covers the painted door)
    const wood = lam("doorWood", () => ({ color: "#8a3a2f" })), trim = lam("doorTrim", () => ({ color: "#efe3c8" }));
    b.add(boxGeo(V(DOOR[0] - 0.08, 0, -0.75), V(DOOR[0] + 0.05, 2.45, 0.75)), trim);
    b.add(boxGeo(V(DOOR[0] - 0.12, 0.08, -0.58), V(DOOR[0] - 0.06, 2.3, 0.58)), wood);
    b.add(boxGeo(V(DOOR[0] - 0.7, 0, -0.9), V(DOOR[0] + 0.05, 0.16, 0.9)), lam("stepStone", () => ({ map: stoneHD("copeHD") })));
    for (const y of [0.55, 1.45]) b.add(boxGeo(V(DOOR[0] - 0.135, y, -0.45), V(DOOR[0] - 0.12, y + 0.6, 0.45)), lam("doorPanel", () => ({ color: "#7a3028" })));
    // the moving box (day 1, on the ground)
    const card = lam("cardboard", () => ({ color: "#c98a4f" })), tape = lam("tape", () => ({ color: "#e6c48a" }));
    this.box = new THREE.Group();
    const bb = new Batch();
    bb.add(boxGeo(V(-0.33, 0, -0.27), V(0.33, 0.5, 0.27)), card);
    bb.add(boxGeo(V(-0.06, 0.5, -0.275), V(0.06, 0.505, 0.275)), tape);
    bb.build(this.box); this.box.position.set(D1[0] + 0.62, 0, D1[2] + 0.25); this.box.rotation.y = 0.3; R.add(this.box);
    // the knob (crumples on day 4)
    const brass = twoTone(new THREE.MeshPhongMaterial({ color: "#c9b46a", specular: "#fff2c0", shininess: 80 }), 0.2);
    this.knob = new THREE.Group();
    const ks = new THREE.Mesh(new THREE.SphereGeometry(0.055, 20, 14), brass), kn = new THREE.Mesh(cyl(0.02, 0.02, 0.08, 10), brass), kp = new THREE.Mesh(cyl(0.045, 0.045, 0.02, 16), brass);
    kn.rotation.z = Math.PI / 2; kn.position.x = 0.04; kp.rotation.z = Math.PI / 2; kp.position.x = 0.075; ks.position.x = -0.01;
    this.knob.add(ks, kn, kp); this.knob.position.set(KNOB[0], KNOB[1], KNOB[2]); R.add(this.knob);

    // ---- the living room (no ceiling: the sun stays high) ----
    const floor = lam("floorPlanks", () => ({ map: rep(planksHD(), 2, 2) })), wallM = lam("wallpaper", () => ({ map: rep(wallpaper(), 2, 1) }));
    const skirt = lam("skirting", () => ({ color: "#f3ead6" }));
    b.add(quadUp(RX - 3.5, RX + 3.5, RZ - 4, RZ + 4, 1, 1, 0.03), floor);
    const W = (x0: number, z0: number, x1: number, z1: number, h0 = 0, h1 = 4.2) => {
      const g = new THREE.PlaneGeometry(Math.hypot(x1 - x0, z1 - z0), h1 - h0), ang = Math.atan2(-(z1 - z0), x1 - x0);
      b.add(g, wallM, at((x0 + x1) / 2, (h0 + h1) / 2, (z0 + z1) / 2, ang));
    };
    // back wall (z = RZ+4, facing -z) with the window hole at WIN, side walls facing in, front wall facing +z
    const wx0 = WIN[0] - 0.85, wx1 = WIN[0] + 0.85, wy0 = WIN[1] - 0.75, wy1 = WIN[1] + 0.75, bz = RZ + 4;
    W(RX + 3.5, bz, wx1, bz); W(wx0, bz, RX - 3.5, bz); W(wx1, bz, wx0, bz, 0, wy0); W(wx1, bz, wx0, bz, wy1, 4.2);
    W(RX - 3.5, bz, RX - 3.5, RZ - 4); W(RX + 3.5, RZ - 4, RX + 3.5, bz); W(RX - 3.5, RZ - 4, RX + 3.5, RZ - 4);
    for (const [x0, z0, x1, z1] of [[RX - 3.5, bz - 0.03, RX + 3.5, bz - 0.03], [RX - 3.47, RZ - 4, RX - 3.47, bz], [RX + 3.47, RZ - 4, RX + 3.47, bz]] as const)
      b.add(boxGeo(V(Math.min(x0, x1) - 0.02, 0, Math.min(z0, z1) - 0.02), V(Math.max(x0, x1) + 0.02, 0.14, Math.max(z0, z1) + 0.02)), skirt);
    // window frame + sill + the painted view
    const wf = lam("winFrame", () => ({ color: "#f6f1e4" }));
    b.add(boxGeo(V(wx0 - 0.08, wy0 - 0.12, bz - 0.12), V(wx1 + 0.08, wy0, bz + 0.02)), wf);
    b.add(boxGeo(V(wx0 - 0.08, wy1, bz - 0.06), V(wx1 + 0.08, wy1 + 0.08, bz + 0.02)), wf);
    for (const x of [wx0 - 0.08, wx1, WIN[0] - 0.03]) b.add(boxGeo(V(x, wy0, bz - 0.06), V(x + (x === WIN[0] - 0.03 ? 0.06 : 0.08), wy1, bz + 0.02)), wf);
    b.add(boxGeo(V(wx0, WIN[1] - 0.03, bz - 0.05), V(wx1, WIN[1] + 0.03, bz)), wf);
    this.viewDay = unlit("viewDay", 2.4, 2.1, viewTex(false), 1.0); this.viewGold = unlit("viewGold", 2.4, 2.1, viewTex(true), 1.25);
    for (const m of [this.viewDay, this.viewGold]) { m.position.set(WIN[0], WIN[1], bz + 0.45); m.rotation.y = Math.PI; R.add(m); }
    // the room door on the right wall (comes off its hinges)
    this.rdoor = new THREE.Group();
    const db = new Batch();
    db.add(boxGeo(V(-0.04, 0, -0.5), V(0.04, 2.1, 0.5)), lam("rdoorWood", () => ({ color: "#b5653f" })));
    for (const y of [0.35, 1.2]) db.add(boxGeo(V(-0.05, y, -0.36), V(-0.04, y + 0.62, 0.36)), lam("rdoorPanel", () => ({ color: "#9a5232" })));
    const rk = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), brass); rk.position.set(RKNOB[0] - RDOOR[0], 1.0, RKNOB[2] - RDOOR[2]);
    db.build(this.rdoor); this.rdoor.add(rk); this.rdoor.position.set(RDOOR[0], 0, RDOOR[2]); R.add(this.rdoor);
    b.add(boxGeo(V(RDOOR[0] - 0.02, 0, RDOOR[2] - 0.62), V(RDOOR[0] + 0.03, 2.22, RDOOR[2] + 0.62)), lam("rdoorDark", () => ({ color: "#3a2a2a" })));
    for (const z of [RDOOR[2] - 0.62, RDOOR[2] + 0.56]) b.add(boxGeo(V(RDOOR[0] - 0.06, 0, z), V(RDOOR[0] + 0.03, 2.25, z + 0.06)), wf);
    b.add(boxGeo(V(RDOOR[0] - 0.06, 2.2, RDOOR[2] - 0.62), V(RDOOR[0] + 0.03, 2.28, RDOOR[2] + 0.62)), wf);
    b.build(R);
    // furniture (hidden in the empty room)
    const fb = new Batch();
    const sofa = lam("sofa", () => ({ color: "#3f6fb5" })), sofaD = lam("sofaD", () => ({ color: "#335c98" }));
    fb.add(boxGeo(V(RX - 3.4, 0, RZ - 0.8), V(RX - 2.5, 0.45, RZ + 1.6)), sofa);
    fb.add(boxGeo(V(RX - 3.45, 0, RZ - 0.8), V(RX - 3.1, 0.95, RZ + 1.6)), sofaD);
    for (const z of [RZ - 0.95, RZ + 1.6]) fb.add(boxGeo(V(RX - 3.45, 0, z), V(RX - 2.45, 0.65, z + 0.15)), sofaD);
    const tbl = lam("table", () => ({ color: "#a8724a" }));
    fb.add(boxGeo(V(RX - 1.9, 0.42, RZ - 0.1), V(RX - 1.0, 0.48, RZ + 0.8)), tbl);
    for (const [x, z] of [[-1.85, -0.05], [-1.1, -0.05], [-1.85, 0.7], [-1.1, 0.7]]) fb.add(boxGeo(V(RX + x, 0, RZ + z), V(RX + x + 0.06, 0.42, RZ + z + 0.06)), tbl);
    fb.add(quadUp(RX - 2.3, RX + 0.4, RZ - 0.6, RZ + 2.6, 1, 1, 0.045), lam("rug", () => ({ map: rugTex() })));
    fb.add(cyl(0.18, 0.14, 0.4, 14), lam("pot", () => ({ color: "#c0603a" })), at(RX + 3.0, 0.2, RZ + 3.5));
    fb.add(new THREE.SphereGeometry(0.42, 16, 12), lam("plant", () => ({ color: "#5d9a3a" })), at(RX + 3.0, 0.78, RZ + 3.5));
    fb.add(cyl(0.03, 0.03, 1.5, 8), iron, at(RX - 3.0, 0.75, RZ + 2.4));
    fb.add(cyl(0.12, 0.25, 0.3, 14), lam("shade", () => ({ color: "#f2c33a" })), at(RX - 3.0, 1.6, RZ + 2.4));
    fb.build(this.furniture);
    const pic = unlit("picture", 0.9, 0.68, frameTex(), 0.95); pic.position.set(RX - 3.44, 1.9, RZ + 0.4); pic.rotation.y = Math.PI / 2; this.furniture.add(pic);
    R.add(this.furniture);
    // the lit window on the block (golden)
    this.towerWin = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.6, 0.8), fog: false }));
    this.towerWin.position.set(TOWER[0] + 6.06, 14.4, TOWER[2] - 1.5); this.towerWin.rotation.y = Math.PI / 2; this.towerWin.layers.set(NOINK); R.add(this.towerWin);
    setSight([]);
    const tb = new Batch(); house(tb, TOWER[0], TOWER[2], Math.PI / 2, 16, 12, 25.2, 1); tb.build(R);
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
    const t = f / FPS, s = SHOTS[id - 1], L = LIGHTS[s.light];
    const c = camAt(id, f);
    cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll);
    cam.fov = c.fov; cam.near = 0.15; cam.far = 1500; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look), dist = cam.position.distanceTo(focus);
    cam.layers.enable(NOINK);
    const K = LOOK[s.light], sunDir = this.shotSun(id, s, L);
    const inside = s.place !== "street" && s.place !== "door" && s.place !== "tower";
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI * (inside ? 1.25 : 1);
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    let Rr = THREE.MathUtils.clamp(dist * 1.15 + 7, 12, 95);
    if (s.light === "golden") Rr = Math.max(Rr, 30);
    if (s.place === "tower") Rr = 70;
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
    const showSun = s.light === "golden" && s.place === "tower";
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
    this.box.visible = id === 1 && f < 59;
    const crush = id === 2 ? smooth((t - 11.78) / 0.25) : 0, gone = id === 2 && f >= 417;
    this.knob.visible = !gone;
    this.knob.scale.set(1 - 0.35 * crush, 1 - 0.55 * crush, 1 - 0.3 * crush);
    this.knob.rotation.set(0.5 * crush, 0, 0.35 * crush);
    // room door: off its hinges at 34.4 s, falls into the room
    const fall = s.place === "risk" ? clamp01((t - 34.4) / 0.55) : 0, pull = s.place === "risk" ? smooth((t - 34.25) / 0.15) : 0;
    this.rdoor.visible = s.place !== "empty";
    this.rdoor.position.set(RDOOR[0] - 0.35 * pull - 0.25 * fall, 0, RDOOR[2] - 0.1 * pull);
    this.rdoor.rotation.set(0, 0.15 * pull, (Math.PI / 2 - 0.05) * fall * fall);
    this.furniture.visible = s.place !== "empty";
    this.viewDay.visible = s.light === "day"; this.viewGold.visible = s.light === "golden";
    this.towerWin.visible = s.place === "tower";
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
