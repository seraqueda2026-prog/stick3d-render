// "Imortal" world: sky / sun / fog / two-tone light rig from the skill template; our places: the street of houses, the
// living room (money), a park that becomes a graveyard, the city sign, a rubble pile, the ocean floor and deep space.
import * as THREE from "three";
import { Batch, boxGeo, V, lam, Kit, Ray, house, prop, setSight } from "./build";
import { ctex, grassHD, cobbleHD, stoneHD, cloudHD, planksHD, rep } from "./paint";
import { LIGHTS, LOOK, LightPreset } from "./lights";
import { TONE, CHAR, twoTone, untone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import { FPS, SHOTS, ALL, camAt, ShotDef, YARD, PC, HALF_W, HALF_L, GOAL_Z, GOAL_HW, GOAL_H, BR, ballAt, smooth, clamp01 } from "./story";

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
const SUN_SHOT: Record<number, { az?: number; el?: number }> = { 4: { az: 40, el: 16 }, 5: { az: 55, el: 20 }, 6: { az: 25, el: 17 } };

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
  private ball: THREE.Mesh; private netTorn!: THREE.Mesh; private netOk!: THREE.Mesh; private postOk!: THREE.Mesh; private postBent: THREE.Mesh;
  private farGoal: THREE.Mesh[] = []; private glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.5, 0.9) }); private postMat!: THREE.Material;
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
    b.add(quadUp(-900, 900, -900, 900, 450, 450, 0), grass);
    const iron = twoTone(new THREE.MeshPhongMaterial({ color: "#3d414c", specular: "#8a8a8a", shininess: 60 }), 0.15);
    // ---- the backyard (day 1): the house behind, wooden fences, a tree, two bricks for a goal ----
    const [yx, , yz] = YARD;
    house(b, yx + 0.6, yz + 8.6, Math.PI, 10, 8, 7.2, 3);
    house(b, yx - 11, yz + 9.5, Math.PI, 9, 8, 8.4, 5);
    house(b, yx + 12, yz + 9.5, Math.PI, 9, 8, 9.8, 1);
    const wood = lam("fenceWood", () => ({ color: "#b98a55" })), woodD = lam("fenceWoodD", () => ({ color: "#94683a" }));
    for (const fx of [yx - 5.8, yx + 7.0]) {
      for (let zz = yz - 10; zz < yz + 4.6; zz += 0.32) b.add(boxGeo(V(fx - 0.04, 0, zz), V(fx + 0.04, 1.6 + 0.08 * Math.sin(zz * 9), zz + 0.26)), wood);
      for (const yy of [0.45, 1.25]) b.add(boxGeo(V(fx - 0.09, yy, yz - 10), V(fx - 0.04, yy + 0.12, yz + 4.6)), woodD);
    }
    prop(b, kit, "tree_default", yx - 4.2, 0, yz + 2.6, 5.2, 1.3);
    prop(b, kit, "tree_default", yx + 5.6, 0, yz + 3.4, 4.6, 2.1);
    const brick = lam("brickY", () => ({ color: "#b0573f" }));
    for (const dz of [-1.6, 0.4]) b.add(boxGeo(V(yx + 4.6, 0, yz + dz), V(yx + 4.9, 0.2, yz + dz + 0.4)), brick);
    // ---- the pitch ----
    const [cx, , cz] = PC;
    const g1 = lam("pitchA", () => ({ map: grassHD(), color: "#d7f0b8" })), g2 = lam("pitchB", () => ({ map: grassHD(), color: "#a8d48a" }));
    for (let i = 0; i < 14; i++) {
      const z0 = cz - HALF_L - 4 + i * ((2 * HALF_L + 8) / 14), z1 = z0 + (2 * HALF_L + 8) / 14;
      b.add(quadUp(cx - HALF_W - 4, cx + HALF_W + 4, z0, z1, 6, 1.5, 0.008), i % 2 ? g1 : g2);
    }
    const chalk = lam("chalk", () => ({ color: "#f6f6ee" })), lw = 0.07, ly = 0.014;
    const line = (x0: number, z0: number, x1: number, z1: number) => b.add(quadUp(Math.min(x0, x1) - lw, Math.max(x0, x1) + lw, Math.min(z0, z1) - lw, Math.max(z0, z1) + lw, 1, 1, ly), chalk);
    line(cx - HALF_W, cz - HALF_L, cx - HALF_W, cz + HALF_L); line(cx + HALF_W, cz - HALF_L, cx + HALF_W, cz + HALF_L);
    line(cx - HALF_W, cz - HALF_L, cx + HALF_W, cz - HALF_L); line(cx - HALF_W, cz + HALF_L, cx + HALF_W, cz + HALF_L);
    line(cx - HALF_W, cz, cx + HALF_W, cz);
    for (const s of [-1, 1]) {
      const gz = cz + s * HALF_L;
      line(cx - 10, gz - s * 8, cx + 10, gz - s * 8); line(cx - 10, gz, cx - 10, gz - s * 8); line(cx + 10, gz, cx + 10, gz - s * 8);
      line(cx - 4.5, gz - s * 3, cx + 4.5, gz - s * 3); line(cx - 4.5, gz, cx - 4.5, gz - s * 3); line(cx + 4.5, gz, cx + 4.5, gz - s * 3);
      const spot = new THREE.CircleGeometry(0.14, 16); spot.rotateX(-Math.PI / 2); b.add(spot, chalk, at(cx, ly, gz - s * 6));
    }
    const ring = new THREE.RingGeometry(4.5 - lw, 4.5 + lw, 96); ring.rotateX(-Math.PI / 2); b.add(ring, chalk, at(cx, ly, cz));
    const cs = new THREE.CircleGeometry(0.14, 16); cs.rotateX(-Math.PI / 2); b.add(cs, chalk, at(cx, ly, cz));
    // ad boards around the pitch
    const adCols = ["#ff8a1c", "#3f8be0", "#8e4fd6", "#3fae5f", "#ffd23a", "#e2453c"];
    const adTex = adCols.map((c, i) => lam("ad" + i, () => ({ map: ctex("adTex" + i, 1024, 128, (g) => {
      g.fillStyle = c; g.fillRect(0, 0, 1024, 128); g.fillStyle = "#ffffff"; g.font = "900 84px Inter, Arial"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(["SERÁ QUE DÁ", "E SE FOSSE VOCÊ?", "SERÁ QUE DÁ TV", "CRAQUE", "x2 POR DIA", "GOL!"][i], 512, 68);
    }) })));
    let ai2 = 0;
    for (const s of [-1, 1]) {
      for (let zz = cz - HALF_L + 1; zz < cz + HALF_L - 1; zz += 6) { const g = new THREE.PlaneGeometry(5.6, 0.9); b.add(g, adTex[ai2++ % 6], at(cx + s * (HALF_W + 2.5), 0.45, zz + 3, -s * Math.PI / 2)); }
      for (let xx = cx - 15; xx < cx + 15; xx += 6) { if (Math.abs(xx + 3 - cx) < 5) continue; const g = new THREE.PlaneGeometry(5.6, 0.9); b.add(g, adTex[ai2++ % 6], at(xx + 3, 0.45, cz + s * (HALF_L + 3.2), s > 0 ? Math.PI : 0)); }
    }
    // bleachers on the far side, with a painted crowd
    const conc = lam("bleach", () => ({ color: "#c9c4bb" }));
    const crowd = lam("crowd", () => ({ map: rep(ctex("crowdTex", 512, 128, (g, r2) => {
      g.fillStyle = "#8a8f9e"; g.fillRect(0, 0, 512, 128);
      for (let i = 0; i < 60; i++) { const x = (i + 0.5) * (512 / 60) + (r2() - 0.5) * 3, y = 60 + (r2() - 0.5) * 10; g.fillStyle = adCols[Math.floor(r2() * 6)]; g.fillRect(x - 3.5, y, 7, 40); g.fillStyle = ["#ffe2c2", "#c99067", "#ecd0b6", "#f5c9a0"][Math.floor(r2() * 4)]; g.beginPath(); g.arc(x, y - 6, 5, 0, 7); g.fill(); }
    }), 8, 1) }));
    for (let k = 0; k < 6; k++) {
      const x0 = cx + HALF_W + 6 + k * 1.1;
      b.add(boxGeo(V(x0, 0, cz - HALF_L), V(x0 + 1.1, 0.5 + k * 0.55, cz + HALF_L)), conc);
      const pl = new THREE.PlaneGeometry(2 * HALF_L, 0.8); b.add(pl, crowd, at(x0 + 0.2, 0.5 + k * 0.55 + 0.4, cz, -Math.PI / 2));
    }
    // trees and houses around
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2, d = 42 + 8 * r();
      prop(b, kit, "tree_default", cx + Math.cos(a) * d * 0.9, 0, cz + Math.sin(a) * d, 6 + r() * 2.5, r() * 6);
    }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + 0.2, d = 62;
      house(b, cx + Math.cos(a) * d, cz + Math.sin(a) * d, -a - Math.PI / 2, 9, 8, [7, 8.4, 9.8][i % 3], i);
    }
    b.build(R);
    // ---- set pieces built after the sight-line culler ----
    setSight([]);
    // goals: white posts + crossbar, nets (cut-out texture, no ink); the near-end (+z) left post can bend, its net can tear
    this.postMat = twoTone(new THREE.MeshPhongMaterial({ color: "#ffffff", specular: "#ffffff", shininess: 40 }), 0.3);
    const netTex = (torn: boolean) => ctex(torn ? "netTorn" : "netOk", 512, 512, (g) => {
      g.clearRect(0, 0, 512, 512); g.strokeStyle = "rgba(255,255,255,1)"; g.lineWidth = 5;
      for (let i = 0; i <= 512; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke(); }
      if (torn) {
        g.globalCompositeOperation = "destination-out"; g.fillStyle = "#000"; g.beginPath();
        for (let k = 0; k < 18; k++) { const a = (k / 18) * Math.PI * 2, rr = 95 + 40 * Math.sin(k * 2.7); g.lineTo(300 + rr * Math.cos(a), 250 + rr * Math.sin(a)); }
        g.closePath(); g.fill(); g.globalCompositeOperation = "source-over";
        g.strokeStyle = "#fff"; g.lineWidth = 5;
        for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2, r0 = 100 + 35 * Math.sin(k * 2.7); g.beginPath(); g.moveTo(300 + r0 * Math.cos(a), 250 + r0 * Math.sin(a)); g.lineTo(300 + (r0 - 40) * Math.cos(a + 0.3), 250 + (r0 - 40) * Math.sin(a + 0.3) + 25); g.stroke(); }
      }
    });
    const netMat = (torn: boolean) => { const t = netTex(torn); t.wrapS = t.wrapT = THREE.RepeatWrapping; const m = new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.4, side: THREE.DoubleSide, color: "#e8e8e8" }); return m; };
    const nOk = netMat(false), nTorn = netMat(true);
    const D = 1.6;
    for (const s of [-1, 1]) {
      const gz = cz + s * GOAL_Z, gb = new Batch();
      const posts: THREE.Mesh[] = [];
      for (const px of [-GOAL_HW, GOAL_HW]) { const m = new THREE.Mesh(cyl(0.06, 0.06, GOAL_H + 0.06, 12), this.postMat); m.position.set(cx + px, (GOAL_H + 0.06) / 2, gz); m.castShadow = true; posts.push(m); R.add(m); }
      const bar = new THREE.Mesh(cyl(0.06, 0.06, 2 * GOAL_HW + 0.12, 12), this.postMat); bar.rotation.z = Math.PI / 2; bar.position.set(cx, GOAL_H, gz); bar.castShadow = true; R.add(bar);
      posts.push(bar);
      if (s < 0) this.farGoal = posts;
      if (s > 0) { this.postOk = posts[0]; }
      // nets: back, roof, sides (a single group of planes, NOINK)
      const mkNet = (mat: THREE.Material, back: boolean) => {
        const grp = new THREE.Group();
        const add = (w: number, h: number, x: number, y: number, z: number, rx: number, ry: number, rep2: [number, number]) => {
          const geo = new THREE.PlaneGeometry(w, h); const uv = geo.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rep2[0], uv.getY(i) * rep2[1]);
          const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); m.layers.set(NOINK); grp.add(m);
        };
        if (back) add(2 * GOAL_HW, GOAL_H * 0.85, cx, GOAL_H * 0.425, gz + s * D, 0, 0, [7, 2]);
        else {
          const sl = Math.hypot(D, GOAL_H * 0.15);
          add(2 * GOAL_HW, sl, cx, GOAL_H * 0.925, gz + s * D / 2, -Math.PI / 2 + s * Math.atan2(GOAL_H * 0.15, D), 0, [7, 1.5]);
          for (const px of [-GOAL_HW, GOAL_HW]) add(D, GOAL_H, cx + px, GOAL_H / 2, gz + s * D / 2, 0, Math.PI / 2, [1.5, 2.4]);
        }
        return grp;
      };
      R.add(mkNet(nOk, false));
      const back = mkNet(nOk, true); R.add(back);
      if (s > 0) { this.netOk = back.children[0] as THREE.Mesh; const torn = mkNet(nTorn, true); this.netTorn = torn.children[0] as THREE.Mesh; R.add(torn); }
      gb.build(R);
    }
    // the bent post: a tube bowed backward at ball height
    const pb = new THREE.QuadraticBezierCurve3(V(0, 0, 0), V(0.05, 1.15, 0.75), V(0.0, GOAL_H + 0.03, 0.25));
    this.postBent = new THREE.Mesh(new THREE.TubeGeometry(pb, 24, 0.06, 12, false), this.postMat);
    this.postBent.position.set(cx - GOAL_HW, 0, cz + GOAL_Z); this.postBent.castShadow = true; R.add(this.postBent);
    // the ball: white with dark pentagons
    const ballTex = ctex("ballTex", 512, 256, (g) => {
      g.fillStyle = "#fbfbf6"; g.fillRect(0, 0, 512, 256);
      const pent = (x: number, y: number, r0: number) => { g.beginPath(); for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + (k * 2 * Math.PI) / 5; g.lineTo(x + r0 * Math.cos(a), y + r0 * Math.sin(a)); } g.closePath(); g.fill(); };
      g.fillStyle = "#26222e";
      for (let i = 0; i < 6; i++) { pent(i * 85 + 20, 128, 26); pent(i * 85 + 62, 50, 22); pent(i * 85 + 62, 206, 22); }
      g.fillRect(0, 0, 512, 10); g.fillRect(0, 246, 512, 10);
      g.strokeStyle = "rgba(60,50,70,.35)"; g.lineWidth = 3;
      for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo(i * 42.6, 0); g.lineTo(i * 42.6 + 20, 256); g.stroke(); }
    });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BR, 32, 20), new THREE.MeshLambertMaterial({ map: ballTex }));
    this.ball.castShadow = true; R.add(this.ball);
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
    const bl = ballAt(pl, f, t);
    this.ball.visible = bl.on; this.ball.position.set(...bl.p);
    this.ball.rotation.set(bl.spin, bl.spin * 0.3, 0);
    const sq = Math.max(-0.2, Math.min(0.6, bl.sq));
    this.ball.scale.set(1 + 0.5 * sq, 1 - 0.45 * sq, 1 + 0.5 * sq);
    const torn = pl === "blast" && t >= 39.55;
    this.netTorn.visible = torn; this.netOk.visible = !torn;
    const bent = pl === "blast" && t >= 40.76;
    this.postBent.visible = bent; this.postOk.visible = !bent;
    const glow = pl === "day20" && t > 54.9;
    for (const m of this.farGoal) m.material = glow ? this.glowMat : this.postMat;
    if (glow) this.glowMat.color.setRGB(1 + 2.2 * smooth((t - 54.9) / 0.6), 1 + 1.5 * smooth((t - 54.9) / 0.6), 1 - 0.1 * smooth((t - 54.9) / 0.6));
    for (const m of this.clouds) (m.material as THREE.MeshBasicMaterial).color.setRGB(1.1, 1.1, 1.1);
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
