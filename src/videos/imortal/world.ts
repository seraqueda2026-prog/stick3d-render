// "Imortal" world: sky / sun / fog / two-tone light rig from the skill template; our places: the street of houses, the
// living room (money), a park that becomes a graveyard, the city sign, a rubble pile, the ocean floor and deep space.
import * as THREE from "three";
import { Batch, boxGeo, V, lam, Kit, Ray, house, prop, setSight } from "./build";
import { ctex, grassHD, cobbleHD, stoneHD, cloudHD, planksHD, rep } from "./paint";
import { LIGHTS, LOOK, LightPreset } from "./lights";
import { TONE, CHAR, twoTone, untone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import { FPS, SHOTS, ALL, camAt, ShotDef, P1, RX, RZ, PARK, GRAVES, SIGN, RUB, SEA, SPACE, SUN_DIR, smooth, clamp01 } from "./story";
const WIN = [RX - 1.2, 1.75, RZ + 3.97];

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
const SUN_SHOT: Record<number, { az?: number; el?: number }> = { 3: { az: 60, el: 62 }, 4: { az: 40, el: 14 }, 5: { az: 35, el: 38 }, 8: { az: 100, el: 75 }, 11: { az: 60, el: 50 }, 12: { az: 50, el: 38 }, 13: { az: 50, el: 38 }, 15: { az: 50, el: 38 }, 16: { az: 50, el: 38 } };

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
  private crate: THREE.Group; private money: THREE.Object3D[] = []; private graves: THREE.Object3D[] = []; private graveField = new THREE.Group();
  private signs: THREE.Mesh[] = []; private rubble: { o: THREE.Object3D; y: number; t0: number; r: THREE.Euler }[] = [];
  private stars: THREE.Points; private bigSun: THREE.Mesh; private bigHalo: THREE.Sprite; private sea = new THREE.Group();
  private viewDay: THREE.Mesh; private viewGold: THREE.Mesh; private furniture = new THREE.Group();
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
    house(b, 13.5, 0, -Math.PI / 2, 8, 8, 7, 2);
    for (const sx of [-1, 1]) {
      let z = -58;
      while (z < 115) {
        const w = [7, 9, 8][Math.floor(r() * 3)], h = [7, 8.4, 9.8][Math.floor(r() * 3)];
        const busy = sx > 0 && z + w > -4.5 && z < 4.5;
        if (!busy) house(b, sx * 13.5, z + w / 2, sx < 0 ? Math.PI / 2 : -Math.PI / 2, w, 8, h, Math.floor(r() * 8));
        z += w + 0.3;
      }
    }
    for (let z = -50; z < 110; z += 15) for (const sx of [-1, 1]) if (!(sx > 0 && (Math.abs(z) < 8 || Math.abs(z + 4 - SIGN[2]) < 4))) prop(b, kit, "tree_default", sx * 8.4, 0, z + 4 + r() * 3, 6 + r() * 1.5, r() * 6);
    const iron = twoTone(new THREE.MeshPhongMaterial({ color: "#3d414c", specular: "#8a8a8a", shininess: 60 }), 0.15);
    const lampHead = lam("lampHead", () => ({ color: "#fff1b8" }));
    for (let z = -50; z < 110; z += 13) for (const sx of [-1, 1]) if (!(sx > 0 && (Math.abs(z + 3) < 9 || Math.abs(z - SIGN[2]) < 5))) {
      b.add(cyl(0.07, 0.1, 4.6, 8), iron, at(sx * 5.6, 2.3, z));
      b.add(boxGeo(V(sx * 5.6 - 0.22, 4.45, z - 0.22), V(sx * 5.6 + 0.22, 4.95, z + 0.22)), lampHead);
    }
    // the park behind the left row: trees around a lawn
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2, d = 14 + 6 * r();
      prop(b, kit, "tree_default", PARK[0] + Math.cos(a) * d, 0, PARK[2] + 6 + Math.sin(a) * d, 5.5 + r() * 2, r() * 6);
    }
    // the city sign post (the boards are swapped per name)
    b.add(cyl(0.06, 0.06, 2.6, 8), iron, at(SIGN[0], 1.3, SIGN[2] - 0.7));
    b.add(cyl(0.06, 0.06, 2.6, 8), iron, at(SIGN[0], 1.3, SIGN[2] + 0.7));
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
    // ---- set pieces built after the sight-line culler (they sit on the lines on purpose) ----
    setSight([]);
    const sb = new Batch();
    for (let i = 0; i < 3; i++) {
      const names = ["VILA DADO", "NEO VILA", "ZONA 9-X"], cols = ["#2f7d4f", "#2f5fa8", "#7a3cc4"];
      const tex = ctex("sign" + i, 1024, 320, (g) => {
        g.fillStyle = "#f6f1e4"; g.fillRect(0, 0, 1024, 320); g.fillStyle = cols[i]; g.fillRect(18, 18, 988, 284);
        g.strokeStyle = "#ffffff"; g.lineWidth = 10; g.strokeRect(38, 38, 948, 244);
        g.fillStyle = "#ffffff"; g.font = "900 150px Inter, Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(names[i], 512, 168);
      });
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.62, 1.95), lam("signEdge", () => ({ color: "#3d414c" })));
      const face = new THREE.Mesh(new THREE.PlaneGeometry(1.86, 0.56), lam("signFace" + i, () => ({ map: tex }))); face.rotation.y = -Math.PI / 2; face.position.x = -0.045; m.add(face);
      m.position.set(SIGN[0], 2.25, SIGN[2]); m.castShadow = true; this.signs.push(m); R.add(m);
    }
    // the crate that falls on him (day 1 street)
    const wd = lam("crateWood", () => ({ color: "#b07a45" })), wdd = lam("crateDark", () => ({ color: "#7d5230" }));
    this.crate = new THREE.Group();
    const cb = new Batch();
    cb.add(boxGeo(V(-0.6, 0, -0.6), V(0.6, 1.2, 0.6)), wd);
    for (const y of [0.05, 1.05]) cb.add(boxGeo(V(-0.62, y, -0.62), V(0.62, y + 0.1, 0.62)), wdd);
    for (const [x, z] of [[-0.62, -0.62], [0.52, -0.62], [-0.62, 0.52], [0.52, 0.52]]) cb.add(boxGeo(V(x, 0, z), V(x + 0.1, 1.2, z + 0.1)), wdd);
    cb.build(this.crate); R.add(this.crate);
    // money in the room: green bill bricks and gold coin columns, each grows in on its own beat
    const bill = lam("bill", () => ({ color: "#5fae5a" })), band = lam("billBand", () => ({ color: "#f3ead6" })), gold = twoTone(new THREE.MeshPhongMaterial({ color: "#ffc42e", specular: "#fff2c0", shininess: 70 }), 0.25);
    const stacks: [number, number, number, number][] = [[-0.95, -0.4, 1.0, 0], [0.95, -0.3, 1.2, 1], [-0.75, 0.75, 1.3, 2], [0.8, 0.9, 1.5, 3], [-1.6, 0.6, 1.6, 4], [1.6, 0.5, 1.7, 5], [-0.3, 1.6, 1.1, 6], [0.4, -1.1, 0.6, 7]];
    for (const [dx, dz, h, i] of stacks) {
      const g2 = new THREE.Group(), mb = new Batch();
      if (i % 2 === 0) for (let k = 0; k < Math.round(h / 0.12); k++) { const y = k * 0.12, j = (k % 3) * 0.03; mb.add(boxGeo(V(-0.3 + j, y, -0.16), V(0.3 + j, y + 0.11, 0.16)), bill); mb.add(boxGeo(V(-0.06 + j, y - 0.003, -0.165), V(0.06 + j, y + 0.113, 0.165)), band); }
      else for (const [cx, cz] of [[0, 0], [0.22, 0.1], [-0.12, 0.2]]) mb.add(cyl(0.12, 0.12, h * (cx ? 0.75 : 1), 18), gold, at(cx, (h * (cx ? 0.75 : 1)) / 2, cz));
      mb.build(g2); g2.position.set(RX + dx, 0.03, RZ + 1.0 + dz); g2.rotation.y = i * 0.7; g2.userData.s = 1.5; this.money.push(g2); R.add(g2);
    }
    // graves: four for the family (rise), and a field of older ones
    const stoneM = lam("grave", () => ({ map: stoneHD("graveHD", ["#a9adb8", "#9ea3ae", "#b4b8c2", "#989ca8"], "#7d818c") }));
    const grave = (bt: Batch, x: number, z: number, s2: number, yaw: number) => {
      const m = at(x, 0, z, yaw), sc = new THREE.Matrix4().makeScale(s2, s2, s2);
      bt.add(boxGeo(V(-0.32, 0, -0.08), V(0.32, 0.72, 0.08)), stoneM, m.clone().multiply(sc));
      const top = new THREE.CylinderGeometry(0.32, 0.32, 0.16, 18, 1, false, 0, Math.PI); top.rotateZ(Math.PI / 2); top.rotateY(Math.PI / 2);
      bt.add(top, stoneM, m.clone().multiply(sc).multiply(at(0, 0.72, 0, 0, 0, 0)));
      bt.add(boxGeo(V(-0.4, 0, -0.2), V(0.4, 0.08, 0.2)), stoneM, m.clone().multiply(sc));
    };
    for (const G of GRAVES) { const g2 = new THREE.Group(), gb = new Batch(); grave(gb, 0, 0, 1, 0); gb.build(g2); g2.position.set(G[0], 0, G[2]); this.graves.push(g2); R.add(g2); }
    const fb2 = new Batch(), rr = rng(5);
    for (let i = 0; i < 40; i++) {
      const gx = PARK[0] - 9 + (i % 8) * 2.4 + rr() * 0.6, gz = PARK[2] + 3 + Math.floor(i / 8) * 2.3 + rr() * 0.5;
      if (Math.abs(gx - PARK[0]) < 1.2 && gz < PARK[2] + 4) continue;
      grave(fb2, gx, gz, 0.85 + 0.3 * rr(), (rr() - 0.5) * 0.25);
    }
    for (let i = 0; i < 10; i++) grave(fb2, PARK[0] - 6 + (i % 5) * 2.6 + (i > 4 ? 1.3 : 0), PARK[2] - 1.5 - (i > 4 ? 2.2 : 0), 0.9 + 0.2 * rr(), (rr() - 0.5) * 0.2);
    fb2.build(this.graveField); R.add(this.graveField);
    // rubble: concrete blocks that rain down onto him
    const conc = lam("concrete", () => ({ map: stoneHD("concHD", ["#b9b4ac", "#aea99f", "#c4bfb6", "#a6a196"], "#8a857c") })), brickM = lam("brickRed", () => ({ color: "#b0573f" }));
    const rb = rng(9);
    const pile: [number, number, number, number, number, number][] = [
      [-0.9, 0.3, -0.75, 1.0, 0.6, 0.7], [0.25, 0.3, -0.95, 1.1, 0.6, 0.6], [1.05, 0.25, -0.5, 0.8, 0.5, 0.8], [-0.35, 0.85, -0.8, 1.2, 0.5, 0.5],
      [0.7, 0.8, -0.85, 0.7, 0.55, 0.55], [-1.3, 0.75, -0.3, 0.6, 0.7, 0.9], [1.35, 0.7, 0.1, 0.6, 0.6, 0.8], [-0.2, 1.22, -0.6, 0.9, 0.3, 0.4],
      [0.0, 0.3, 0.7, 2.6, 0.6, 0.8], [-0.95, 1.15, 0.5, 0.9, 0.5, 0.6], [0.9, 1.25, 0.45, 0.8, 0.5, 0.6], [0.35, 1.9, 0.75, 2.2, 0.25, 0.9],
    ];
    pile.forEach(([dx, y, dz, w, h, d], i) => {
      const g2 = new THREE.Group(), bt = new Batch();
      bt.add(boxGeo(V(-w / 2, -h / 2, -d / 2), V(w / 2, h / 2, d / 2)), i % 5 === 4 ? brickM : conc);
      bt.build(g2); g2.position.set(RUB[0] + dx, y, RUB[2] + dz);
      const e = new THREE.Euler((rb() - 0.5) * 0.5, (rb() - 0.5) * 0.9, (rb() - 0.5) * 0.5);
      this.rubble.push({ o: g2, y, t0: 39.15 + i * 0.035 + rb() * 0.06, r: e }); R.add(g2);
    });
    // the ocean floor (own fog / sky in update)
    const sand = lam("sand", () => ({ map: rep(ctex("sandHD", 1024, 1024, (g, r2) => {
      g.fillStyle = "#d8c08a"; g.fillRect(0, 0, 1024, 1024);
      for (let i = 0; i < 3000; i++) { g.fillStyle = r2() < 0.5 ? "rgba(140,110,60,.12)" : "rgba(255,245,210,.15)"; g.beginPath(); g.arc(r2() * 1024, r2() * 1024, 2 + r2() * 5, 0, 7); g.fill(); }
      g.strokeStyle = "rgba(150,120,70,.25)"; g.lineWidth = 6; for (let y = 30; y < 1024; y += 64) { g.beginPath(); for (let x = 0; x <= 1024; x += 32) g.lineTo(x, y + 10 * Math.sin(x / 60 + y)); g.stroke(); }
    }), 12, 12) }));
    const sbt = new Batch();
    sbt.add(quadUp(SEA[0] - 70, SEA[0] + 70, SEA[2] - 70, SEA[2] + 70, 1, 1, 0.02), sand);
    const rock = lam("seaRock", () => ({ color: "#6d7f8f" })), weed = lam("seaweed", () => ({ color: "#3f9a5a" })), coral = lam("coral", () => ({ color: "#ff7a6b" }));
    const rs = rng(21);
    for (let i = 0; i < 26; i++) {
      const a2 = rs() * Math.PI * 2, d2 = 2.5 + rs() * 22, x = SEA[0] + Math.cos(a2) * d2, z = SEA[2] + 3 + Math.sin(a2) * d2, s3 = 0.4 + rs() * 1.4;
      if (z < SEA[2] - 1) continue;
      sbt.add(new THREE.DodecahedronGeometry(s3, 0), rock, at(x, s3 * 0.45, z, rs() * 3, rs(), rs()));
      for (let k = 0; k < 3; k++) sbt.add(new THREE.ConeGeometry(0.09, 1.2 + rs() * 1.6, 6), weed, at(x + s3 + 0.2 * k, 0.8, z - 0.3 + 0.25 * k, 0, (rs() - 0.5) * 0.4, (rs() - 0.5) * 0.4));
      if (i % 3 === 0) sbt.add(new THREE.IcosahedronGeometry(0.35, 0), coral, at(x - s3, 0.3, z, rs()));
    }
    sbt.build(this.sea); R.add(this.sea);
    // space: stars around the camera, the dying sun
    const sp: number[] = [], sc2: number[] = [], st = rng(33);
    for (let i = 0; i < 2600; i++) {
      const u = st() * 2 - 1, th = st() * Math.PI * 2, rr2 = Math.sqrt(1 - u * u), k = 0.35 + 0.65 * st() ** 3;
      sp.push(rr2 * Math.cos(th) * 900, u * 900, rr2 * Math.sin(th) * 900); sc2.push(k, k, k * (0.9 + 0.2 * st()));
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute("color", new THREE.Float32BufferAttribute(sc2, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false }));
    this.stars.layers.set(NOINK); this.stars.frustumCulled = false; this.stars.renderOrder = -0.8; R.add(this.stars);
    this.bigSun = new THREE.Mesh(new THREE.SphereGeometry(40, 48, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 4.4, 2.4), fog: false }));
    this.bigSun.layers.set(NOINK); this.bigSun.frustumCulled = false; R.add(this.bigSun);
    this.bigHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: new THREE.Color(1, 0.8, 0.5), fog: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending }));
    this.bigHalo.layers.set(NOINK); this.bigHalo.frustumCulled = false; R.add(this.bigHalo);
    sb.build(R);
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
    const inside = s.place === "rich";
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI * (inside ? 1.25 : 1);
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    let Rr = THREE.MathUtils.clamp(dist * 1.15 + 7, 12, 95);
    if (s.light === "golden") Rr = Math.max(Rr, 30);
    if (s.place === "farewell" || s.place === "rubble") Rr = Math.max(Rr, 24);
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
    // crate: falls 7 m onto him at 8.12 s, then gone (dust hides the swap)
    const cu = clamp01((t - 7.55) / 0.57);
    this.crate.visible = pl === "sick" && f >= 205 && t < 8.2;
    this.crate.position.set(P1[0] + 0.05, 2.25 + 6.5 * (1 - cu * cu), P1[2] + 0.05); this.crate.rotation.set(0.15 * (1 - cu), 0.4 + 0.3 * cu, 0.1);
    const mt = [9.5, 9.75, 10.0, 10.2, 9.6, 9.9, 10.4, 10.6];
    this.money.forEach((m, i) => { const k = pl === "rich" ? (f < 315 ? smooth((t - mt[i]) / 0.5) : [0, 1, 7].includes(i) ? 0 : 1) : 0; m.visible = k > 0.01; m.scale.set(1.5, 1.5 * Math.max(0.01, k), 1.5); });
    const gk = (i: number) => (pl === "farewell" ? (f >= 790 ? 1 : smooth((t - (25.5 + 0.2 * i) - 0.1) / 0.45)) : 0);
    this.graves.forEach((g2, i) => { const k = gk(i); g2.visible = k > 0.01; g2.position.y = -0.9 * (1 - k); });
    this.graveField.visible = pl === "farewell" && f >= 790;
    const si = t < 33.8 ? 0 : t < 34.3 ? 1 : 2;
    this.signs.forEach((m, i) => { m.visible = pl === "city" && i === si; });
    for (const rb of this.rubble) {
      const u = clamp01((t - rb.t0) / 0.42), on = pl === "rubble" && t > rb.t0 - 0.01;
      rb.o.visible = on;
      rb.o.position.y = rb.y + 7 * (1 - u * u); rb.o.rotation.set(rb.r.x * (0.4 + 0.6 * u), rb.r.y + (1 - u) * 1.5, rb.r.z * (0.4 + 0.6 * u));
    }
    this.sea.visible = pl === "sea";
    this.viewDay.visible = s.light === "day"; this.viewGold.visible = s.light === "golden";
    // ---- environments: the sea and space override sky, fog and the tone rig ----
    const space = pl === "sun" || pl === "space";
    this.stars.visible = space; this.bigSun.visible = this.bigHalo.visible = pl === "sun";
    for (const m of this.clouds) m.visible = !space && pl !== "sea";
    if (pl === "sea") {
      ["#0e3a5e", "#155a86", "#1f77a6", "#3c9ac4", "#6ec0de"].forEach((h, i) => untone(h, su["c" + i].value));
      su.e.value.set(...([-30, -5, 20, 70].map((d) => THREE.MathUtils.degToRad(d)) as [number, number, number, number]));
      untone("#1d6a96", this.fog.color); this.fog.near = 3; this.fog.far = 34;
      TONE.uLitCol.value.set(0.95, 1.3, 1.45); TONE.uShadeCol.value.set(0.16, 0.3, 0.42); TONE.uShadeLift.value.set(0.04, 0.1, 0.16);
      CHAR.uCharTint.value.set(0.72, 0.95, 1.08); CHAR.uSideTint.value.set(0.7, 0.85, 1.0);
      this.hemi.color.set("#8fd0ff"); this.hemi.groundColor.set("#2a5a6a");
    }
    if (pl === "bannerP" || pl === "profileP") {
      ["#f2a0c8", "#d886d0", "#a96ad0", "#7a4cc4", "#4a2a9a"].forEach((h, i) => untone(h, su["c" + i].value));
      untone("#d99ac8", this.fog.color);
      TONE.uLitCol.value.set(1.45, 0.85, 1.15); CHAR.uCharTint.value.set(1.0, 0.86, 0.92);
      for (let i = 0; i < this.clouds.length; i++) (this.clouds[i].material as THREE.MeshBasicMaterial).color.setRGB(1.05, 0.85, 1.1);
    } else for (const m of this.clouds) (m.material as THREE.MeshBasicMaterial).color.setRGB(1.1, 1.1, 1.1);
    if (space) {
      const life = pl === "sun" ? 1 - smooth((t - 47.3) / 1.2) : 0, red = pl === "sun" ? smooth((t - 46.9) / 1.0) : 1;
      ["#000000", "#02030a", "#03040d", "#05061a", "#070820"].forEach((h, i) => untone(h, su["c" + i].value));
      su.e.value.set(...([-40, -10, 10, 50].map((d) => THREE.MathUtils.degToRad(d)) as [number, number, number, number]));
      this.fog.color.set(0, 0, 0); this.fog.near = 3000; this.fog.far = 6000;
      const sd = V(...SUN_DIR).normalize();
      this.sun.position.copy(focus).addScaledVector(sd, 220);
      const k = Math.max(0.06, life);
      TONE.uLitCol.value.set(1.6 * k, (1.2 - 0.6 * red) * k, (0.9 - 0.6 * red) * k); TONE.uShadeCol.value.set(0.05, 0.05, 0.1); TONE.uShadeLift.value.set(0.02, 0.02, 0.05);
      CHAR.uCharTint.value.set(0.4 + 0.6 * k, 0.42 + (0.5 - 0.3 * red) * k, 0.62 + (0.2 - 0.3 * red) * k); CHAR.uSideTint.value.set(0.55, 0.6, 0.85);
      this.stars.position.copy(cam.position);
      if (pl === "sun") {
        this.bigSun.position.set(SPACE[0], SPACE[1], SPACE[2]).addScaledVector(sd, 380);
        const c = (this.bigSun.material as THREE.MeshBasicMaterial).color;
        const lf = Math.max(0, life);
        c.setRGB(6 * lf + 0.6 * (1 - lf) * (1 - smooth((t - 48.3) / 0.6)), (4.4 - 3.6 * red) * lf, (2.4 - 2.2 * red) * lf);
        this.bigSun.scale.setScalar(1 - 0.35 * (1 - lf));
        this.bigHalo.position.copy(this.bigSun.position); this.bigHalo.scale.setScalar(520 * (0.4 + 0.6 * lf));
        (this.bigHalo.material as THREE.SpriteMaterial).color.setRGB(1.2 * lf, (0.9 - 0.6 * red) * lf, (0.6 - 0.5 * red) * lf);
      }
    }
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
