// "Cidade cenário": your town is a TV set. Shots timed to the narration words (cidade/voice/words_raw.json).
export const FPS = 30;
export const TOTAL = 1665;
export const D0 = 0;
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 4;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const lerp3 = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

// ---------------- places ----------------
// home street runs along x (road z -3.5..3.5, sidewalks 3.5..6 / -6..-3.5); DADO's house at (0, 12), front at z = 8
export const HOUSE_Z = 12;
export const DOOR_H: V3 = [0, 0, 7.6];
export const D_SIDE: V3 = [0.6, 0, 4.3];               // DADO on the sidewalk
export const CAR0: V3 = [5.5, 0, 2.0];                  // his parked car (heading +x)
export const SPOT_AT: V3 = [8.6, 0, 2.2];               // where the studio spotlight lands
export const SPOT_T: [number, number] = [4.95, 5.4];    // falls from the sky .. hits the road
// neighbours on the sidewalk
export const N_BETO: V3 = [-3.4, 0, 4.7], N_VO: V3 = [-2.2, 0, 5.1], N_PIPA: V3 = [-1.1, 0, 4.6];
// the block the cars circle (far west)
export const BLOCK: V3 = [-300, 0, 0];
export const RING = 18, RING_R = 5;                     // ring road centre-line half size / corner radius
// the new street: turns south at x = 40, flats on both sides, the building at its end
export const SET_X = 40, SET_L = 33, SET_R = 47, BLD_Z = -46;
export const FLAT_Z = [-8, -15, -22, -29, -36];
export const FLAT_W = 6.5, FLAT_H = 5.5;
/** rise time of each flat [left, right] (s); before it the flat lies on its back */
export const FLAT_T: [number, number][] = [[33.9, 33.6], [34.6, 34.3], [35.4, 35.0], [36.2, 37.0], [38.4, 39.6]];
export const flatRise = (t: number, t0: number) => {
  if (t < t0) return 0;
  const u = (t - t0) / 0.5;
  return u >= 1 ? 1 + 0.03 * Math.exp(-(t - t0 - 0.5) * 6) * Math.sin((t - t0 - 0.5) * 30) : 1 - (1 - u) ** 2.2;
};
export const DOOR: V3 = [SET_X, 0, BLD_Z];
export const DOOR_W = 1.5, DOOR_HT = 2.6;
export const doorOpen = (t: number) => smooth((t - 43.25) / 0.6);
// the studio (far east): room x 588..612, z -10..10, doorway at z = 10
export const SC: V3 = [600, 0, 0];
export const S_DOOR: V3 = [600, 0, 9.55];
export const S_IN: V3 = [599.6, 0, 7.6];   // a few steps in (shots 6c, 6d)
export const SCREEN: V3 = [600, 4.2, -9.85];
export const SCREEN_W = 5.4, SCREEN_H = 6.0;
export const TVCAMS: V3[] = [[599.3, 0, 4.6], [601.15, 0, 5.1]];
export const LAMPS: V3[] = [[598.2, 4.0, 3.0], [602.6, 4.0, 3.2]];
export const CRATES: V3[] = [[597.8, 0, 0.4], [601.3, 0, 0.1], [599.8, 0, -2.4]];

// ---------------- shots ----------------
export type Light = "day" | "golden";
export type ShotDef = { id: number; a: number; b: number; light: Light; place: string; tau: (t: number) => number };
const S = (id: number, a: number, b: number, light: Light, place: string): ShotDef => ({ id, a, b, light, place, tau: (t) => t });
export const SHOTS: ShotDef[] = [
  S(1, 0, 239, "day", "home"),
  S(2, 239, 487, "day", "street"),
  S(3, 487, 877, "day", "loop"),
  S(4, 877, 1209, "day", "drive"),
  S(5, 1209, 1343, "day", "door"),
  S(6, 1343, TOTAL, "day", "studio"),
];
export const EXTRA: ShotDef[] = [];
export const ALL: ShotDef[] = [...SHOTS, ...EXTRA];
export const XFADE: Record<number, number> = { 2: 10, 4: 10 };
export const FLASH_AT = 1343;
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => {
  for (const s of SHOTS) {
    const x = XFADE[s.id];
    if (x && f >= s.a - x / 2 && f < s.a + x / 2) return [{ id: s.id - 1, alpha: 1 }, { id: s.id, alpha: (f - (s.a - x / 2) + 1) / (x + 1) }];
  }
  return [{ id: shotAt(f).id, alpha: 1 }];
};

// ---------------- cars ----------------
export type CarPose = { p: V3; yaw: number };
const yawOf = (dx: number, dz: number) => Math.atan2(-dz, dx);
/** DADO's drive: along the home street (+x), a left turn at x = 40 into the new street (-z) */
const A_LEN = 30, ARC_R = 4, ARC_LEN = (Math.PI / 2) * ARC_R;
export const drivePath = (s: number): CarPose => {
  if (s <= A_LEN) return { p: [6 + s, 0, 2], yaw: 0 };
  if (s <= A_LEN + ARC_LEN) {
    const a = Math.PI / 2 - (s - A_LEN) / ARC_R; // angle about the arc centre (36, -2): from +90 deg down to 0
    return { p: [36 + ARC_R * Math.cos(a), 0, -2 + ARC_R * Math.sin(a)], yaw: yawOf(Math.sin(a), -Math.cos(a)) };
  }
  return { p: [SET_X, 0, -2 - (s - A_LEN - ARC_LEN)], yaw: yawOf(0, -1) };
};
export const S_STOP = 71.8;
/** distance along the path at time t (jumps only across cuts) */
export const carS = (t: number) => {
  if (t < 30.3) return 0;
  if (t < 31.0) return 3 * (t - 30.3) ** 2;
  if (t < 33.33) return 20 + 8 * (t - 31);
  if (t < 40.3) return Math.min(S_STOP, 40 + 4.6 * (t - 33.33) - 0.6 * smooth((t - 39.3) / 1.0));
  return S_STOP;
};
export const dadoCar = (t: number): CarPose => {
  const s = carS(t);
  if (s === 0) return { p: [...CAR0] as V3, yaw: 0 };
  const c = drivePath(s - 0.5);
  return c;
};
/** the cars circling the block in perfect file */
export const N_RING_CARS = 7;
const RING_LEN = 4 * (2 * (RING - RING_R)) + 2 * Math.PI * RING_R;
export const ringCar = (i: number, t: number): CarPose => {
  let s = (((t * 9 + (i * RING_LEN) / N_RING_CARS) % RING_LEN) + RING_LEN) % RING_LEN;
  const L = 2 * (RING - RING_R), Q = (Math.PI / 2) * RING_R;
  const [bx, , bz] = BLOCK;
  // counter-clockwise seen from above: side 0 along +x at z = +RING, corner, side 1 along -z at x = +RING, ...
  const sides: { o: [number, number]; d: [number, number]; c: [number, number] }[] = [
    { o: [-RING + RING_R, RING], d: [1, 0], c: [RING - RING_R, RING - RING_R] },
    { o: [RING, RING - RING_R], d: [0, -1], c: [RING - RING_R, -RING + RING_R] },
    { o: [RING - RING_R, -RING], d: [-1, 0], c: [-RING + RING_R, -RING + RING_R] },
    { o: [-RING, -RING + RING_R], d: [0, 1], c: [-RING + RING_R, RING - RING_R] },
  ];
  for (const sd of sides) {
    if (s < L) return { p: [bx + sd.o[0] + sd.d[0] * s, 0, bz + sd.o[1] + sd.d[1] * s], yaw: yawOf(sd.d[0], sd.d[1]) };
    s -= L;
    if (s < Q) {
      const a0 = Math.atan2(sd.o[1] + sd.d[1] * L - sd.c[1], sd.o[0] + sd.d[0] * L - sd.c[0]), a = a0 - s / RING_R;
      return { p: [bx + sd.c[0] + RING_R * Math.cos(a), 0, bz + sd.c[1] + RING_R * Math.sin(a)], yaw: yawOf(Math.sin(a), -Math.cos(a)) };
    }
    s -= Q;
  }
  return { p: [bx, 0, bz], yaw: 0 };
};

// ---------------- the studio spotlight ----------------
export type SpotPose = { on: boolean; p: V3; rx: number; ry: number; rz: number };
export const spotAt = (t: number): SpotPose => {
  const [x, , z] = SPOT_AT;
  if (t < SPOT_T[0]) return { on: false, p: [x, 30, z], rx: 0, ry: 0, rz: 0 };
  if (t < SPOT_T[1]) {
    const u = (t - SPOT_T[0]) / (SPOT_T[1] - SPOT_T[0]);
    return { on: true, p: [x - 0.3 * (1 - u), 0.45 + 9 * (1 - u * u), z], rx: 0.4 * u, ry: 1.2 + 1.17 * u, rz: 0.3 * u };
  }
  const k = t - SPOT_T[1], b = 0.25 * Math.abs(Math.sin(k * 11)) * Math.exp(-k * 5);
  return { on: true, p: [x, 0.42 + b, z], rx: 0.4, ry: 2.37, rz: 0.3 };
};

// ---------------- camera ----------------
export type Cam = { pos: V3; look: V3; fov: number; roll: number };
type Shot = Partial<Cam> & { pos: V3; look: V3 };
type Key = { f: number; dur?: number; cut?: boolean; s: (f: number) => Shot };
export const glide = (u: number) => { const x = clamp01(u); return x * x * x * (x * (6 * x - 15) + 10); };
const mix = (a: Cam, b: Cam, k: number): Cam => ({
  pos: a.pos.map((v, i) => v + (b.pos[i] - v) * k) as V3, look: a.look.map((v, i) => v + (b.look[i] - v) * k) as V3,
  fov: a.fov + (b.fov - a.fov) * k, roll: a.roll + (b.roll - a.roll) * k,
});
const full = (c: Shot): Cam => ({ fov: 40, roll: 0, ...c });
const run = (keys: Key[], f: number) => {
  let cur = full(keys[0].s(f));
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i];
    if (f < k.f) break;
    cur = k.cut ? full(k.s(f)) : mix(cur, full(k.s(f)), glide((f - k.f) / (k.dur ?? 24)));
  }
  return cur;
};
const T = (f: number) => f / FPS;
const pushK = (f: number, f0: number, rate: number, punch = 0, n = 35, at = f0) => {
  const x = Math.max(0, f - f0), y = Math.max(0, f - at);
  let s = rate * x;
  if (punch > rate) for (let i = 0; i < Math.min(y, n); i++) s += (punch - rate) * Math.max(0, Math.min(1, (i + 0.5) / 8, (n - i - 0.5) / 8));
  return Math.exp(-s);
};
const dolly = (pos: V3, look: V3, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos: [look[0] + (pos[0] - look[0]) * k, look[1] + (pos[1] - look[1]) * k, look[2] + (pos[2] - look[2]) * k], look, ...rest });

const [dx, , dz] = D_SIDE;
// 1: home: wide across the street (he walks out, the spotlight falls) -> low CU on the spotlight, DADO behind
const S1a = (f: number) => dolly([14.5, 2.6, -2.5], [4.0, 1.4, 4.5], pushK(f, 0, 0.0018), { fov: 50 });
const S1b = (f: number) => dolly([14.8, 1.2, -3.4], [6.0, 1.1, 4.4], pushK(f, 165, 0.003, 0.008, 20, 168), { fov: 46, roll: 0.03 });
// 2: street: MS on him with the house behind (details pop) -> rising wide of the whole street
const S2a = (f: number) => dolly([dx + 1.4, 1.85, dz - 7.4], [dx - 0.2, 1.9, dz + 3.2], pushK(f, 235, 0.002, 0.009, 25, 372), { fov: 46 });
const S2b = (f: number): Shot => { const u = glide((f - 392) / 95); return { pos: [dx + 3.5, 2.4 + 6.5 * u, dz - 8.5 - 3 * u], look: [dx - 1.0, 1.3, dz + 3.5], fov: 50 }; };
// 3: loop: the neighbours repeating -> high over the block, cars circling -> the rain cloud over his head
const S3a = (f: number) => dolly([-1.6, 1.75, -6.4], [-1.5, 1.45, 4.8], pushK(f, 483, 0.0018), { fov: 50 });
const S3b = (f: number): Shot => { const u = (f - 612) / 106; return { pos: [BLOCK[0] + 30 - 8 * u, 34, BLOCK[2] + 38 - 4 * u], look: [BLOCK[0], 0, BLOCK[2] + 2], fov: 46 }; };
const S3c = (f: number) => dolly([dx - 0.2, 1.9, dz - 9.5], [dx + 0.1, 2.0, dz + 1.0], pushK(f, 718, 0.0025), { fov: 48 });
// 4: drive: side-on as he gets in and pulls off -> high on the turn -> chase down the new street -> behind the flats
const S4a = (f: number): Shot => { const c = dadoCar(T(f)); return { pos: [c.p[0] + 1.0, 1.5, -6.0], look: [c.p[0] + 0.3, 1.0, 2.6], fov: 46 }; };
const S4b = (_f: number): Shot => ({ pos: [27, 10, 13], look: [38.5, 0.5, -3], fov: 48 });
const S4c = (f: number): Shot => { const c = dadoCar(T(f)); return { pos: [c.p[0] + 0.9, 3.4, c.p[2] + 7.0], look: [c.p[0], 1.6, c.p[2] - 12], fov: 56 }; };
const S4d = (f: number) => dolly([SET_R + 9, 12, -22], [SET_X + 1.5, 0, -33], pushK(f, 1074, 0.0015), { fov: 50 });
// 5: door: over his shoulder to the building -> close on the lock, the door opens on white light
const S5a = (f: number) => dolly([36.6, 2.0, -33.6], [40.0, 1.6, BLD_Z], pushK(f, 1209, 0.0025), { fov: 44 });
const S5b = (f: number) => dolly([36.6, 1.9, -38.8], [40.2, 1.35, BLD_Z], pushK(f, 1278, 0.002, 0.008, 20, 1300), { fov: 42 });
// 6: studio: his face in the doorway (cameras foreground) -> his POV: lenses, lights, the crew pop up ->
//    behind him, the screen with his heart live -> crane up over the whole set
const [sx, , sz] = S_DOOR;
const S6a = (f: number) => dolly([sx + 0.5, 1.6, 0.2], [sx, 1.45, sz], pushK(f, 1343, 0.004, 0.012, 20, 1343), { fov: 44 });
const S6b = (f: number) => dolly([sx, 1.65, sz - 0.4], [sx, 1.95, -2.0], pushK(f, 1392, 0.0025, 0.007, 20, 1424), { fov: 62 });
const S6c = (f: number) => dolly([sx + 0.7, 2.0, sz + 0.05], [sx, 3.6, SCREEN[2]], pushK(f, 1468, 0.0045), { fov: 44 });
const S6d = (f: number): Shot => { const u = glide((f - 1560) / 105); return { pos: [sx + 1.3 + 1.2 * u, 2.4 + 5.6 * u, sz - 0.2 + 0.3 * u], look: [sx, 3.0 - 1.6 * u, SCREEN[2] + 1], fov: 46 + 4 * u }; };

export const CAMS: Record<number, Key[]> = {
  1: [{ f: 0, s: S1a }, { f: 168, cut: true, s: S1b }],
  2: [{ f: 235, s: S2a }, { f: 392, cut: true, s: S2b }],
  3: [{ f: 483, s: S3a }, { f: 612, cut: true, s: S3b }, { f: 718, cut: true, s: S3c }],
  4: [{ f: 873, s: S4a }, { f: 930, cut: true, s: S4b }, { f: 1000, cut: true, s: S4c }, { f: 1074, cut: true, s: S4d }],
  5: [{ f: 1209, s: S5a }, { f: 1278, cut: true, s: S5b }],
  6: [{ f: 1343, s: S6a }, { f: 1392, cut: true, s: S6b }, { f: 1468, cut: true, s: S6c }, { f: 1560, cut: true, s: S6d }],
};

/** impact kicks (s, gain): flip sign every frame, decay over 7 f */
const KICKS: [number, number][] = [[5.4, 1.8], [5.47, 0.9], [40.1, 0.7], [43.02, 0.3], [44.78, 0.6]];
export const kickAt = (t: number) => {
  let a = 0;
  for (const [t0, g] of KICKS) {
    const n = Math.floor((t - t0) * FPS + 1e-6);
    if (n >= 0 && n < 7) a += g * (n % 2 ? -1 : 1) * (1 - n / 7) ** 1.5;
  }
  return a;
};
export const camAt = (id: number, f: number): Cam => {
  const c = run(CAMS[id], f), a = kickAt(T(f));
  if (!a) return c;
  const d: V3 = [c.look[0] - c.pos[0], c.look[1] - c.pos[1], c.look[2] - c.pos[2]];
  const L = Math.hypot(...d), h = Math.hypot(d[0], d[2]) || 1;
  const m = (3 / 640) * Math.tan((c.fov * Math.PI) / 360) * L * a;
  return { ...c, look: [c.look[0] - (d[2] / h) * m, c.look[1] + 0.6 * m, c.look[2] + (d[0] / h) * m], roll: c.roll + a * 0.004 };
};
export const wristShot = (_id: number, _f: number) => false;

// ---------------- lens ----------------
export type Dof = { f: number; dur?: number; cInf: number; focus?: (f: number) => V3 };
export const DOF: Dof[] = [
  { f: 0, cInf: 5, focus: () => [dx, 1.2, dz] },
  { f: 168, cInf: 5, focus: () => [SPOT_AT[0], 0.5, SPOT_AT[2]] },
  { f: 239, cInf: 7, focus: () => [dx, 1.6, dz] },
  { f: 392, cInf: 3, focus: () => [dx, 1.2, dz + 1] },
  { f: 487, cInf: 6, focus: () => [-1.8, 1.4, 4.8] },
  { f: 612, cInf: 2, focus: () => [BLOCK[0], 0, BLOCK[2]] },
  { f: 718, cInf: 6, focus: () => [dx, 1.6, dz] },
  { f: 877, cInf: 6, focus: (f) => dadoCar(T(f)).p },
  { f: 930, cInf: 3, focus: (f) => dadoCar(T(f)).p },
  { f: 1000, cInf: 4, focus: (f) => { const p = dadoCar(T(f)).p; return [p[0], 1, p[2] - 6]; } },
  { f: 1074, cInf: 6, focus: () => [SET_R - 1, 1.5, -29] },
  { f: 1209, cInf: 5, focus: () => [40, 1.5, BLD_Z + 1] },
  { f: 1278, cInf: 9, focus: () => [40, 1.3, BLD_Z + 0.3] },
  { f: 1343, cInf: 8, focus: () => [sx, 1.4, sz] },
  { f: 1392, cInf: 5, focus: () => [sx, 1.3, 2.5] },
  { f: 1468, cInf: 4, focus: () => [sx, 2.5, 0] },
  { f: 1560, cInf: 3, focus: () => [sx, 2, 0] },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};
