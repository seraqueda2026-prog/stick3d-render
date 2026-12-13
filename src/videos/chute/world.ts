// "Chute" world: a neighbourhood pickup pitch (worn dirt and grass, chipped chalk lines, two goals, chain-link fences, back walls with graffiti),
// ringed by colourful stucco houses with flat slab roofs, water tanks, antennas, poles and wires; the sky with the plane, and orbit space.
// Two-tone light rig from the skill template with real sun shadows, cards for the cast.
import * as THREE from "three";
import { Batch, boxGeo, V, lam } from "./build";
import { metalPanel, wood } from "./tex";
import { cloudHD, CLOUD_DAY, rep } from "./paint";
import * as SC from "./scen";
import { LIGHTS, LOOK } from "./lights";
import { TONE, CHAR, WARM, twoTone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import { FPS, ALL, camAt, ShotDef, smooth, lerp, GOALX, GOAL_HW, GOAL_H, GOAL_D, WALLX, WALL_H, HOLE, HOLE_R, R_BALL, PXS, EARTH, ballsAt, planePos, planeRoll, T, Ball } from "./story";

export const loadKit = () => Promise.resolve({} as Record<string, THREE.Object3D>);
const hr = (i: number, s = 0) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
const at = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) =>
  new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")), V(1, 1, 1));
const atS = (x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, rx = 0, rz = 0) =>
  new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")), V(sx, sy, sz));
const B = (b: Batch, m: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tile = 0) =>
  b.add(boxGeo(V(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), V(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)), tile, true), m);
const cyl = (b: Batch, m: THREE.Material, x: number, y: number, z: number, r: number, h: number, rx = 0, rz = 0, n = 14, r2 = r) => b.add(new THREE.CylinderGeometry(r2, r, h, n), m, at(x, y, z, 0, rx, rz));
const noink = (o: THREE.Object3D) => o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) m.layers.set(NOINK); });
/** thin box between two points (wires, rails) */
const seg = (b: Batch, m: THREE.Material, a: [number, number, number], c: [number, number, number], th = 0.04) => {
  const d = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]), L = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), d.clone().normalize());
  b.add(new THREE.BoxGeometry(L, th, th), m, new THREE.Matrix4().compose(V((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2), q, V(1, 1, 1)));
};

export class World {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight;
  private fog = new THREE.Fog("#c2d4ec", 70, 480);
  private sunCache = new Map<number, THREE.Vector3>();
  private skyDayMat = new THREE.MeshBasicMaterial({ map: SC.skyTex(LOOK.day.sky.c, LOOK.day.sky.e), side: THREE.BackSide, fog: false, depthWrite: false });
  private skyDaySph = new THREE.Mesh(new THREE.SphereGeometry(440, 32, 24), this.skyDayMat);
  private dayClouds: THREE.Mesh[] = [];
  private pitch = new THREE.Group(); private skyG = new THREE.Group(); private spaceG = new THREE.Group();
  private balls: THREE.Mesh[] = [];
  private plane = new THREE.Group();
  private plateOk!: THREE.Mesh; private plateHole!: THREE.Mesh; private holeTube!: THREE.Mesh;
  private net!: THREE.Mesh; private netBase!: Float32Array;
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();

  constructor(_kit: unknown) {
    const R = this.root;
    this.hemi = new THREE.HemisphereLight("#cfe6ff", "#8c8a6c", 1.1);
    this.sun = new THREE.DirectionalLight("#fff0d6", 2.6); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048);
    R.add(this.hemi, this.sun, this.sun.target);
    this.buildPitch(); this.buildHouses(); this.buildProps(); this.buildSky(); this.buildSpace(); this.buildBalls(); this.buildPlane();
    R.add(this.pitch, this.skyG, this.spaceG);
  }
  private finish(b: Batch, G: THREE.Group, cast = true) { b.build(G, cast); }

  // ---------------- the pitch ----------------
  private goal(b: Batch, side: number) {
    const post = lam("post9", () => ({ map: wood("post9", { light: "#f2eee4", dark: "#bdb7a6", planks: 1 }), color: "#ffffff" })), x = side * GOALX;
    for (const z of [-GOAL_HW, GOAL_HW]) { B(b, post, x - 0.07, 0, z - 0.07, x + 0.07, GOAL_H, z + 0.07); B(b, post, x - 0.05 + side * GOAL_D, 0, z - 0.05, x + 0.05 + side * GOAL_D, GOAL_H - 0.5, z + 0.05); B(b, post, Math.min(x, x + side * GOAL_D), GOAL_H - 0.5, z - 0.03, Math.max(x, x + side * GOAL_D), GOAL_H - 0.44, z + 0.03); }
    B(b, post, x - 0.07, GOAL_H - 0.07, -GOAL_HW, x + 0.07, GOAL_H + 0.07, GOAL_HW);
    const nt = rep(SC.netTex(), 7, 3);
    const nm = new THREE.MeshBasicMaterial({ map: nt, transparent: true, opacity: 0.8, alphaTest: 0.05, side: THREE.DoubleSide, depthWrite: false, color: "#eef2f6" });
    const xb = x + side * GOAL_D;
    const mk = (g: THREE.BufferGeometry, m: THREE.Matrix4) => { const o = new THREE.Mesh(g, nm); o.applyMatrix4(m); o.layers.set(NOINK); o.castShadow = false; this.pitch.add(o); return o; };
    for (const z of [-GOAL_HW, GOAL_HW]) mk(new THREE.PlaneGeometry(GOAL_D, GOAL_H - 0.5, 4, 3), at((x + xb) / 2, (GOAL_H - 0.5) / 2, z, Math.PI / 2));
    mk(new THREE.PlaneGeometry(GOAL_D, 2 * GOAL_HW, 5, 8), at((x + xb) / 2, GOAL_H - 0.25, 0, Math.PI / 2, -Math.PI / 2 + 0.28));
    if (side > 0) {
      const g = new THREE.PlaneGeometry(2 * GOAL_HW, GOAL_H - 0.5, 18, 10);
      this.net = new THREE.Mesh(g, nm); this.net.position.set(xb, (GOAL_H - 0.5) / 2, 0); this.net.rotation.y = -Math.PI / 2; this.net.castShadow = false; this.net.layers.set(NOINK); this.pitch.add(this.net);
      this.netBase = Float32Array.from(g.attributes.position.array as Float32Array);
    } else mk(new THREE.PlaneGeometry(2 * GOAL_HW, GOAL_H - 0.5, 4, 3), at(xb, (GOAL_H - 0.5) / 2, 0, -Math.PI / 2));
  }
  private buildPitch() {
    const b = new Batch(), G = this.pitch;
    const vg = lam("verge9", () => ({ map: SC.verge() })), top = lam("pitch9", () => ({ map: SC.pitchTex(), transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }));
    const walk = lam("walk4", () => ({ map: SC.walkTex() })), asph = twoTone(new THREE.MeshLambertMaterial({ map: SC.asphaltTex() }), 1, WARM);
    B(b, vg, -150, -0.6, -150, 150, -0.03, 150, 8);
    b.add(new THREE.PlaneGeometry(36, 22.5), top, at(0, 0.0, 0, 0, -Math.PI / 2));
    // sidewalks + street on the +z side, alley on the -z side
    B(b, walk, -150, -0.4, 11.4, 150, 0.1, 14.0, 4); B(b, asph, -150, -0.4, 14.0, 150, 0.0, 24.0, 8); B(b, walk, -150, -0.4, 24.0, 150, 0.1, 27.0, 4);
    B(b, walk, -150, -0.4, -14.5, 150, 0.08, -11.4, 4);
    // goals, back walls (the +x wall has the future hole), fences
    this.goal(b, 1); this.goal(b, -1);
    const wallM = lam("wall9", () => ({ map: SC.wallTex() })), plainM = lam("wallP9", () => ({ map: SC.wallTex() }));
    const wt = 0.4, wz = 11.4;
    for (const side of [-1, 1]) {
      const x0 = side > 0 ? WALLX : -WALLX - wt, x1 = side > 0 ? WALLX + wt : -WALLX;
      if (side < 0) B(b, wallM, x0, 0, -wz, x1, WALL_H, wz, 6);
      else {
        const hz0 = HOLE[2] - 0.5, hz1 = HOLE[2] + 0.5, hy0 = HOLE[1] - 0.5, hy1 = HOLE[1] + 0.5;
        B(b, wallM, x0, 0, -wz, x1, WALL_H, hz0, 6); B(b, wallM, x0, 0, hz1, x1, WALL_H, wz, 6); B(b, plainM, x0, 0, hz0, x1, hy0, hz1, 6); B(b, plainM, x0, hy1, hz0, x1, WALL_H, hz1, 6);
      }
      // coping
      B(b, lam("copeW", () => ({ color: "#b9ae98" })), x0 - 0.06, WALL_H, -wz - 0.06, x1 + 0.06, WALL_H + 0.12, wz + 0.06);
    }
    // chain-link fences along both sidelines, posts every 3 m
    const fm = new THREE.MeshBasicMaterial({ map: rep(SC.fenceTex(), 12, 3), transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, color: "#aeb6c4" }), rail = lam("rail9", () => ({ color: "#6f7480" }));
    for (const z of [-10.9, 10.9]) {
      b.add(new THREE.PlaneGeometry(2 * WALLX, 2.5, 1, 1), fm, at(0, 1.3, z)); B(b, rail, -WALLX, 2.5, z - 0.03, WALLX, 2.58, z + 0.03);
      for (let x = -WALLX; x <= WALLX + 0.1; x += 3.06) B(b, rail, x - 0.05, 0, z - 0.05, x + 0.05, 2.6, z + 0.05);
    }
    // gate gap + painted tyres at the corners
    const tyre = lam("tyre9", () => ({ color: "#26232b" })), tyreW = lam("tyreW9", () => ({ color: "#e8e4d8" }));
    for (const [x, z] of [[-17.5, -10.2], [17.5, -10.2], [-17.5, 10.2], [17.5, 10.2], [-17.0, -9.6], [17.0, 9.6]]) { for (let k = 0; k < 3; k++) b.add(new THREE.TorusGeometry(0.34, 0.14, 8, 14), k % 2 ? tyreW : tyre, at(x, 0.14 + 0.28 * k, z, 0, Math.PI / 2)); }
    this.finish(b, G); this.hole(G);
    // soft AO strips along walls and fences
    const ao = new THREE.MeshBasicMaterial({ color: "#2b2118", transparent: true, opacity: 0.22, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    for (const sx of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 22), ao); m.rotation.x = -Math.PI / 2; m.position.set(sx * (WALLX - 0.7), 0.012, 0); m.layers.set(NOINK); G.add(m); }
  }
  /** the ball-shaped hole: plates swapped on impact */
  private hole(G: THREE.Group) {
    const ok = lam("plateOk9", () => ({ map: SC.platTex(false) })), ho = lam("plateHole9", () => ({ map: SC.platTex(true), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }));
    this.plateOk = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), ok); this.plateOk.position.set(WALLX - 0.005, HOLE[1], HOLE[2]); this.plateOk.rotation.y = -Math.PI / 2;
    this.plateHole = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), ho); this.plateHole.position.set(WALLX - 0.01, HOLE[1], HOLE[2]); this.plateHole.rotation.y = -Math.PI / 2;
    this.holeTube = new THREE.Mesh(new THREE.CylinderGeometry(HOLE_R, HOLE_R, 0.42, 20, 1, true), lam("holeT9", () => ({ color: "#a5503a", side: THREE.DoubleSide })));
    this.holeTube.rotation.z = Math.PI / 2; this.holeTube.position.set(WALLX + 0.2, HOLE[1], HOLE[2]);
    for (const m of [this.plateOk, this.plateHole, this.holeTube]) { m.receiveShadow = true; G.add(m); }
  }

  // ---------------- houses ----------------
  private facades!: { mat: THREE.Material; trim: string }[];
  private house(b: Batch, x0: number, x1: number, z0: number, z1: number, H: number, k: number) {
    const f = this.facades[k % this.facades.length], trim = lam("trim9" + f.trim, () => ({ color: f.trim })), roofM = lam("roof4", () => ({ map: SC.roofTex() }));
    B(b, f.mat, x0, 0, z0, x1, H, z1, 12);
    B(b, trim, x0 - 0.15, H - 0.45, z0 - 0.15, x1 + 0.15, H + 0.05, z1 + 0.15); B(b, trim, x0 - 0.05, H + 0.05, z0 - 0.05, x1 + 0.05, H + 0.75, z1 + 0.05);
    B(b, roofM, x0 + 0.3, H + 0.1, z0 + 0.3, x1 - 0.3, H + 0.76, z1 - 0.3, 6);
    // slab-roof clutter: water tank, antenna, stairwell box
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = hr(k, 3);
    if (r < 0.55) { cyl(b, lam("tank9" + (k % 2), () => ({ color: k % 2 ? "#3a8fd0" : "#e9e4d6" })), cx + (x1 - x0) * 0.18, H + 0.76 + 0.8, cz, 0.85, 1.6, 0, 0, 14); b.add(new THREE.CylinderGeometry(0.9, 0.9, 0.12, 14), lam("tankLid9", () => ({ color: "#8a8a92" })), at(cx + (x1 - x0) * 0.18, H + 0.76 + 1.62, cz)); }
    if (r > 0.3) { const ax = cx - (x1 - x0) * 0.25; cyl(b, lam("ant9", () => ({ color: "#8a8f98" })), ax, H + 0.76 + 1.6, cz, 0.03, 3.2, 0, 0, 6); for (let i = 0; i < 4; i++) B(b, lam("ant9", () => ({ color: "#8a8f98" })), ax - 0.5 + 0.1 * (i % 2), H + 0.76 + 1.0 + 0.55 * i, cz - 0.02, ax + 0.5 - 0.1 * (i % 2), H + 0.76 + 1.05 + 0.55 * i, cz + 0.02); }
    if (hr(k, 5) < 0.4) B(b, lam("stair9", () => ({ color: "#d8cdb8" })), x1 - 2.4, H + 0.76, z0 + 0.6, x1 - 0.5, H + 0.76 + 2.3, z0 + 2.6);
  }
  private buildHouses() {
    const b = new Batch(), G = this.pitch;
    const F = (key: string, o: SC.FacadeOpts) => ({ mat: lam(key, () => ({ map: SC.facadeTex(key, o) })), trim: o.trim });
    this.facades = [
      F("hMust", { wall: "#e2b04a", trim: "#fff4d8", glass: "#3a5578", cols: 4, rows: 4, style: "stucco", lit: 0.18 }),
      F("hSalm", { wall: "#e08a78", trim: "#fff0e0", glass: "#3c5878", cols: 4, rows: 4, style: "stucco", lit: 0.2 }),
      F("hBlue", { wall: "#78aed6", trim: "#f2f6ff", glass: "#34507a", cols: 4, rows: 4, style: "stucco", lit: 0.2 }),
      F("hBrick", { wall: "#b5593f", trim: "#eadfc8", glass: "#34425e", cols: 4, rows: 4, style: "brick", lit: 0.2 }),
      F("hGreen", { wall: "#8cc48c", trim: "#f4f8ea", glass: "#3a5a6a", cols: 4, rows: 4, style: "stucco", lit: 0.18 }),
      F("hCream", { wall: "#efe1bf", trim: "#c4553f", glass: "#3c4f70", cols: 4, rows: 4, style: "stucco", lit: 0.2 }),
      F("hPink", { wall: "#e8a6c0", trim: "#fff4f8", glass: "#3c4f70", cols: 4, rows: 4, style: "stucco", lit: 0.2 }),
    ];
    let k = 0;
    const row = (axis: "x" | "z", lo: number, hi: number, near: number, depth: number, sign: number, hMin: number) => {
      let p = lo;
      while (p < hi) {
        const w = 6 + Math.floor(hr(k, 1) * 4), H = hMin + 3 * Math.floor(hr(k, 2) * 4), gap = hr(k, 4) < 0.25 ? 1.2 : 0;
        const a = near * sign, c = (near + depth) * sign, lo2 = Math.min(a, c), hi2 = Math.max(a, c);
        if (axis === "x") this.house(b, p, p + w, lo2, hi2, H, k); else this.house(b, lo2, hi2, p, p + w, H, k);
        p += w + gap; k++;
      }
    };
    row("x", -70, 70, 15.5, 8, -1, 6); row("x", -70, 70, 28.0, 9, 1, 6);
    row("z", -26, 26, 22.0, 9, 1, 6); row("z", -26, 26, 22.0, 9, -1, 6);
    row("x", -90, 90, 34, 14, -1, 12); row("x", -90, 90, 38, 14, 1, 12); row("z", -60, 60, 36, 14, 1, 12); row("z", -60, 60, 36, 14, -1, 12);
    this.finish(b, G);
  }

  // ---------------- props: trees, poles, wires, bench, clothesline, cars ----------------
  private tree(b: Batch, x: number, z: number, s = 1, seed = 0) {
    const trunk = lam("trunk4", () => ({ color: "#6a4a34" })), leaf = lam("leaf4", () => ({ map: SC.leafTex() }));
    cyl(b, trunk, x, 1.8 * s, z, 0.2 * s, 3.6 * s, 0, 0, 8, 0.3 * s);
    for (let i = 0; i < 5; i++) { const a = i * 1.5 + seed, r = 1.1 * s; b.add(new THREE.IcosahedronGeometry((1.5 + 0.5 * hr(seed, i)) * s, 1), leaf, atS(x + Math.cos(a) * r * (i ? 1 : 0), 4.2 * s + (i ? 0.1 : 1.0) * s + hr(seed, i + 5) * 0.8, z + Math.sin(a) * r * (i ? 1 : 0), 1, 0.85, 1, a)); }
  }
  private buildProps() {
    const b = new Batch(), G = this.pitch;
    const pole = lam("pole9", () => ({ map: wood("pole9", { light: "#8a6a4a", dark: "#4a3524", planks: 1 }) })), wire = lam("wire9", () => ({ color: "#1c1a22" }));
    for (let x = -42; x <= 42; x += 14) {
      B(b, pole, x - 0.14, 0, 12.6, x + 0.14, 8.4, 12.6 + 0.28); B(b, pole, x - 0.9, 7.9, 12.5, x + 0.9, 8.05, 12.9); B(b, pole, x - 0.7, 7.1, 12.5, x + 0.7, 7.22, 12.9);
      b.add(new THREE.CylinderGeometry(0.15, 0.15, 0.6, 10), lam("xfmr9", () => ({ color: "#6c7a6a" })), at(x + 0.45, 6.4, 13.4));
    }
    for (let x = -42; x < 42; x += 14) for (const [dy, dz] of [[7.95, 12.55], [7.95, 12.85], [7.16, 12.6], [7.16, 12.8]] as const) { let px = x - 0.9, py: number = dy; for (let i = 1; i <= 8; i++) { const u = i / 8, sag = 0.7 * 4 * u * (1 - u); const nx = x - 0.9 + 14 * u + 0.9 * u * 0, ny = dy - 0.9 * 4 * u * (1 - u) + 0; seg(b, wire, [px, py, dz], [nx, ny, dz], 0.035); px = nx; py = ny; void sag; } }
    // clothesline across the alley with a row of shirts, and a kid's bike + bench + cooler by the fence
    seg(b, wire, [-9, 3.3, -12.7], [-1, 3.3, -12.7], 0.03); for (const [x, c] of [[-8, "#e2453c"], [-6.6, "#2f7acf"], [-5.2, "#ffd23a"], [-3.8, "#3fb36a"], [-2.4, "#e8e4d8"]] as const) B(b, lam("cl9" + c, () => ({ color: c })), x - 0.35, 2.55, -12.74, x + 0.35, 3.3, -12.68);
    const bench = lam("bench4", () => ({ map: wood("bench4", { light: "#a8703c", dark: "#5a3a22", planks: 3 }) })), mdark = lam("md4", () => ({ color: "#3a3c46" }));
    B(b, bench, -8.6, 0.42, -10.3, -5.4, 0.5, -9.7, 0); B(b, bench, -8.6, 0.78, -10.34, -5.4, 0.86, -10.2); for (const x of [-8.4, -5.6]) B(b, mdark, x - 0.05, 0, -10.3, x + 0.05, 0.42, -9.7);
    B(b, lam("cooler9", () => ({ color: "#d9382c" })), -4.6, 0, -10.2, -3.9, 0.52, -9.6); B(b, lam("coolerL9", () => ({ color: "#f4f1ea" })), -4.64, 0.52, -10.24, -3.86, 0.6, -9.56);
    for (const [x, c] of [[-7.4, "#2f7acf"], [-6.4, "#e2453c"]] as const) B(b, lam("bag9" + c, () => ({ color: c })), x - 0.2, 0.0, -9.5, x + 0.2, 0.55, -9.2);
    // cones + a water jug
    for (const [x, z] of [[3, 7.5], [4.2, 7.9], [5.4, 8.2]]) b.add(new THREE.ConeGeometry(0.17, 0.45, 12), lam("cone9", () => ({ color: "#ff7a1a" })), at(x, 0.22, z));
    // trees outside the fence + corner mango trees
    for (const [x, z, s] of [[-24, 12.5, 1.5], [-10, 12.8, 1.2], [12, 12.8, 1.4], [26, 12.5, 1.5], [-26, -14.5, 1.4], [8, -14.5, 1.3], [24, -14.5, 1.5], [-22, -13.5, 1.2]] as const) this.tree(b, x, z, s, x);
    // two parked cars in the street
    this.car(b, -14, 20.2, 0, "#c0392b"); this.car(b, 3, 21.0, 0, "#2f6fb0"); this.car(b, 20, 19.8, Math.PI, "#e8e0d0"); this.car(b, -32, 21.0, Math.PI, "#2c8a60");
    this.finish(b, G);
  }
  private car(b: Batch, x: number, z: number, yaw: number, col: string) {
    const body = lam("cb" + col, () => ({ map: SC.carBodyTex(), color: col })), glass = lam("cglass", () => ({ map: SC.carGlassTex() })), tyre = lam("cwheel", () => ({ map: SC.wheelTex(), side: THREE.DoubleSide }));
    const L = 4.4, Wd = 1.8, m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
    const A = (g: THREE.BufferGeometry, mat: THREE.Material, lx: number, ly: number, lz: number) => b.add(g, mat, new THREE.Matrix4().multiplyMatrices(m, new THREE.Matrix4().makeTranslation(lx, ly, lz)));
    A(new THREE.BoxGeometry(L, 0.74, Wd), body, 0, 0.8, 0); A(new THREE.BoxGeometry(L * 0.52, 0.62, Wd * 0.88), glass, -0.2, 1.48, 0); A(new THREE.BoxGeometry(L * 0.5, 0.06, Wd * 0.84), body, -0.2, 1.82, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) A(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 14).rotateX(Math.PI / 2), tyre, sx * L * 0.33, 0.36, sz * (Wd / 2 - 0.05));
  }

  // ---------------- sky, plane, space, balls ----------------
  private buildSky() {
    const R = this.root;
    this.skyDaySph.layers.set(NOINK); this.skyDaySph.renderOrder = -9; R.add(this.skyDaySph);
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.5), new THREE.MeshBasicMaterial({ map: cloudHD(1 + (i % 4), CLOUD_DAY), transparent: true, depthWrite: false, fog: false }));
      m.layers.set(NOINK); m.renderOrder = -6; this.dayClouds.push(m); R.add(m);
    }
    // sky-place clouds at fixed spots around the plane (parallax)
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.5), new THREE.MeshBasicMaterial({ map: cloudHD(1 + (i % 4), CLOUD_DAY), transparent: true, depthWrite: false, fog: false }));
      const z = -60 - 140 * hr(i, 1), w = 90 + 110 * hr(i, 2);
      m.position.set(PXS.sky + (hr(i, 3) - 0.5) * 360, 330 + 150 * hr(i, 4), z); m.scale.set(w, w * 0.5, 1); m.layers.set(NOINK); m.renderOrder = -5; this.skyG.add(m);
    }
    const sun = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: SC.glowTex("glowHalo3", "255,230,180"), color: new THREE.Color(0.8, 0.7, 0.5), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    sun.position.set(PXS.sky + 140, 520, -300); sun.scale.set(260, 260, 1); sun.layers.set(NOINK); sun.renderOrder = -5; this.skyG.add(sun);
  }
  private starPts!: THREE.Points;
  private buildSpace() {
    const G = this.spaceG, N = 900, pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { const a = hr(i, 1) * Math.PI * 2, e = Math.asin(hr(i, 2) * 2 - 1), r = 900; pos[i * 3] = PXS.space + r * Math.cos(e) * Math.cos(a); pos[i * 3 + 1] = 60 + r * Math.sin(e); pos[i * 3 + 2] = -300 + r * Math.cos(e) * Math.sin(a); const k = 0.6 + 0.4 * hr(i, 3); col[i * 3] = k; col[i * 3 + 1] = k; col[i * 3 + 2] = k * (0.85 + 0.15 * hr(i, 4)); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.starPts = new THREE.Points(g, new THREE.PointsMaterial({ size: 3.2, sizeAttenuation: false, vertexColors: true, fog: false })); this.starPts.layers.set(NOINK); this.starPts.frustumCulled = false; G.add(this.starPts);
    const earth = new THREE.Mesh(new THREE.SphereGeometry(EARTH.r, 48, 32), new THREE.MeshBasicMaterial({ map: SC.earthTex(), fog: false })); earth.position.set(...EARTH.c); earth.rotation.y = -0.6; earth.layers.set(NOINK); G.add(earth);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: SC.glowTex("glowHalo3", "120,190,255"), color: new THREE.Color(0.9, 1.1, 1.5), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    halo.position.set(EARTH.c[0], EARTH.c[1] + 4, EARTH.c[2] + 10); halo.scale.set(EARTH.r * 2.9, EARTH.r * 2.9, 1); halo.layers.set(NOINK); halo.renderOrder = 0.4; G.add(halo);
    const sn = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: SC.glowTex("glowCore3", "255,246,220"), color: new THREE.Color(1.6, 1.4, 1.0), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    sn.position.set(PXS.space + 380, 260, -560); sn.scale.set(230, 230, 1); sn.layers.set(NOINK); G.add(sn);
  }
  private buildBalls() {
    const m = lam("ballM9", () => ({ map: SC.ballTex() }));
    for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), m); b.castShadow = true; b.visible = false; this.root.add(b); this.balls.push(b); }
  }
  private buildPlane() {
    const b = new Batch(), body = lam("plBody", () => ({ color: "#f3f1ea" })), blue = lam("plBlue", () => ({ color: "#2a64b8" })), dark = lam("plDark", () => ({ color: "#27303f" })), red = lam("plRed", () => ({ color: "#e2453c" })), eng = lam("plEng", () => ({ color: "#aeb4c0" }));
    cyl(b, body, 0, 0, 0, 1.7, 22, 0, Math.PI / 2, 20); b.add(new THREE.SphereGeometry(1.7, 20, 14), body, atS(11, 0, 0, 1.5, 1, 1));
    b.add(new THREE.ConeGeometry(1.7, 5, 20), body, at(-13.2, 0.3, 0, 0, 0, Math.PI / 2));
    B(b, blue, -11.5, 0.3, -1.72, 5, 0.36, 1.72); B(b, red, -11.5, 0.38, -1.74, 5, 0.46, 1.74);
    // wings (swept) + engines
    for (const s of [-1, 1]) { b.add(new THREE.BoxGeometry(5.5, 0.28, 13), body, at(-1.2, -0.7, s * 8.4, s * 0.38)); cyl(b, eng, 1.0, -1.9, s * 5.0, 0.75, 3.2, 0, Math.PI / 2, 14); b.add(new THREE.BoxGeometry(2.4, 0.2, 5), body, at(-11.5, 0.2, s * 3.6, s * 0.3)); }
    b.add(new THREE.BoxGeometry(4.2, 6.5, 0.26), blue, at(-11.4, 3.3, 0, 0, 0, 0.1));
    for (let i = 0; i < 12; i++) B(b, dark, 5.2 - i * 1.0, 0.65, 1.69, 5.2 - i * 1.0 + 0.5, 1.15, 1.72);
    B(b, dark, 10.6, 0.6, 1.0, 12.2, 1.25, 1.55); B(b, dark, 10.6, 0.6, -1.55, 12.2, 1.25, -1.0);
    b.build(this.plane, true); this.plane.scale.set(1.0, 1.0, 1.0); this.skyG.add(this.plane);
  }

  private shotSun(id: number, s: ShotDef) {
    let v = this.sunCache.get(id);
    if (v) return v;
    let fx = 0, fz = 0;
    for (let f = s.a; f < s.b; f += 3) { const c = camAt(id, f), x = c.look[0] - c.pos[0], z = c.look[2] - c.pos[2], n = Math.hypot(x, z) || 1; fx += x / n; fz += z / n; }
    const n = Math.hypot(fx, fz) || 1; fx /= n; fz /= n;
    const L = LIGHTS.day, az = THREE.MathUtils.degToRad(L.az), el = THREE.MathUtils.degToRad(L.el);
    const hx = fx * Math.cos(az) - fz * Math.sin(az), hz = fz * Math.cos(az) + fx * Math.sin(az);
    v = new THREE.Vector3(hx * Math.cos(el), Math.sin(el), hz * Math.cos(el)).normalize();
    this.sunCache.set(id, v);
    return v;
  }
  private actor(i: number) { while (this.actors.length <= i) this.actors.push(new Actor(this.root)); return this.actors[i]; }
  private fx(i: number) { while (this.fxs.length <= i) this.fxs.push(new Fx(this.root)); return this.fxs[i]; }

  update(id: number, f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene) {
    const t = f / FPS, s = ALL[id - 1], L = LIGHTS.day, place = s.place;
    const c = camAt(id, f);
    cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll);
    cam.fov = c.fov; cam.near = 0.05; cam.far = 2400; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look);
    cam.layers.enable(NOINK);
    const sunDir = this.shotSun(id, s);
    const isPitch = place === "pitch", isSky = place === "sky", isSpace = place === "space";
    this.pitch.visible = isPitch; this.skyG.visible = isSky; this.spaceG.visible = isSpace;
    this.hemi.color.set(L.sky); this.hemi.groundColor.set("#8c8a6c"); this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    this.sun.castShadow = isPitch;
    const dist = cam.position.distanceTo(focus), Rr = THREE.MathUtils.clamp(dist * 1.15 + 7, 14, 70);
    this.sun.position.copy(focus).addScaledVector(sunDir, 300); this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera; sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 10; sc.far = 700; sc.updateProjectionMatrix();
    this.sun.shadow.bias = L.bias; this.sun.shadow.normalBias = L.normalBias * (Rr / 12);
    TONE.uLitCol.value.set(1.5, 1.44, 1.3); TONE.uShadeCol.value.set(0.42, 0.42, 0.55); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(...LOOK.day.bounce); TONE.uSat.value = LOOK.day.sat;
    WARM.uLitCol.value.set(1.36, 1.3, 1.18); WARM.uShadeCol.value.set(0.5, 0.46, 0.43); WARM.uShadeLift.value.set(0.08, 0.07, 0.06); WARM.uSheen.value.set(0.12, 0.11, 0.1);
    CHAR.uCharTint.value.set(1.0, 0.97, 0.95); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad; CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);
    if (isSpace) { scene.fog = null; scene.background = new THREE.Color("#02030a"); }
    else { this.fog.color.set("#c2d4ec"); this.fog.near = isSky ? 900 : 70; this.fog.far = isSky ? 2200 : 480; scene.fog = this.fog; scene.background = this.fog.color; }
    this.skyDaySph.visible = !isSpace; this.skyDaySph.position.copy(cam.position);
    // clouds on a dome round the camera (pitch shots)
    const fwd = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 2).negate(); fwd.y = 0; fwd.normalize();
    const rgt = new THREE.Vector3(-fwd.z, 0, fwd.x);
    this.dayClouds.forEach((m, i) => {
      m.visible = isPitch;
      const az = (-0.62 + 1.24 * hr(i, 13)) + 0.004 * t, el = 0.1 + 0.34 * hr(i, 14), d = 380;
      m.position.copy(cam.position).addScaledVector(fwd, d * Math.cos(az)).addScaledVector(rgt, d * Math.sin(az)); m.position.y = cam.position.y + Math.tan(el) * d * 0.6 + 18;
      m.quaternion.copy(cam.quaternion); const w = 170 + 150 * hr(i, 15); m.scale.set(w, w * 0.5, 1);
    });
    // wall hole + net bulge
    const hit = t >= 12.27;
    this.plateOk.visible = !hit; this.plateHole.visible = hit; this.holeTube.visible = hit;
    if (this.net) {
      const a = t - 27.72, pos = this.net.geometry.attributes.position as THREE.BufferAttribute, base = this.netBase;
      const amp = a >= 0 ? 1.1 * Math.exp(-a * 2.6) * Math.cos(a * 14) : 0, by = 1.1, bz = 0.1;
      for (let i = 0; i < pos.count; i++) {
        const px = base[i * 3], py = base[i * 3 + 1] + (GOAL_H - 0.5) / 2, d2 = (px - bz) ** 2 + (py - by) ** 2;
        pos.setZ(i, a >= 0 ? -amp * Math.exp(-d2 / 0.9) * (GOAL_D / 1.7) - 0.0 : 0);
      }
      pos.needsUpdate = true; this.net.geometry.computeVertexNormals();
    }
    // balls (scaled up with distance so they read on screen)
    const bl = ballsAt(id, t);
    this.balls.forEach((m, i) => {
      const b: Ball | undefined = bl[i];
      m.visible = !!b && b.vis;
      if (!b || !b.vis) return;
      const d = cam.position.distanceTo(V(...b.p)), r = Math.max(R_BALL, 0.02 * d * (isPitch ? 0.8 : 1));
      m.position.set(...b.p); m.scale.setScalar(r);
      const sp = Math.hypot(...b.v); m.rotation.set(t * (3 + sp * 0.5 + i), t * (2 + sp * 0.2), 0);
    });
    // plane
    if (isSky) { const p = planePos(t); this.plane.position.set(...p); this.plane.rotation.set(planeRoll(t), 0, 0.06 + 0.12 * Math.sin(t * 0.0)); this.plane.rotation.order = "YXZ"; }
    // ---- cast + effects
    const right = V(0, 0, 0).setFromMatrixColumn(cam.matrixWorld, 0);
    const st = stage(id, t, { pos: cam.position, right });
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    let ai = 0;
    const used: Actor[] = [];
    for (const pl of st.places) {
      const sc2 = pl.scale ?? 1;
      if (!this.frustum.intersectsSphere(this.sph.set(this.v.set(pl.x, pl.y + 1.1 * sc2, pl.z), 3.5))) continue;
      const a = this.actor(ai++);
      const [w, h, k] = pl.size ?? [300, 500, 0.5];
      a.r = this.pool.req(pl.key, w, h, k, pl.draw);
      a.mesh.visible = true;
      a.mesh.position.set(pl.x, pl.y, pl.z);
      a.mesh.rotation.set(pl.pitch ?? 0, pl.yaw ?? Math.atan2(cam.position.x - pl.x, cam.position.z - pl.z), pl.roll ?? 0);
      a.mesh.scale.set((pl.mirror ? -sc2 : sc2) * (pl.sx ?? 1), sc2 * (pl.sy ?? 1), sc2);
      a.mesh.castShadow = L.actorShadow;
      used.push(a);
    }
    for (let i = ai; i < this.actors.length; i++) this.actors[i].mesh.visible = false;
    let fi = 0;
    const fused: Fx[] = [];
    for (const q of st.fx) {
      if (!this.frustum.intersectsSphere(this.sph.set(this.v.set(q.x, q.y, q.z), Math.max(q.w, q.h)))) continue;
      const e2 = this.fx(fi++);
      e2.r = this.pool.req(q.key, q.cw, q.ch, 1, q.draw);
      e2.use(!!q.soft);
      e2.mat.color.setScalar(q.hdr ?? 1); e2.soft.color.setScalar(q.hdr ?? 1);
      e2.mesh.visible = true;
      e2.mesh.position.set(q.x, q.y, q.z);
      if (q.flat) e2.mesh.rotation.set(-Math.PI / 2, 0, q.rot ?? 0);
      else if (q.wallYaw !== undefined) e2.mesh.rotation.set(0, q.wallYaw, q.rot ?? 0);
      else { e2.mesh.quaternion.copy(cam.quaternion); e2.mesh.rotateZ(q.rot ?? 0); }
      e2.mesh.scale.set(q.w, q.h, 1);
      fused.push(e2);
    }
    for (let i = fi; i < this.fxs.length; i++) this.fxs[i].mesh.visible = false;
    this.pool.flush();
    for (const a of used) a.bind();
    for (const e2 of fused) e2.bind();
    return focus;
  }
}
void metalPanel; void smooth; void lerp; void GOAL_HW; void noink; void T;
