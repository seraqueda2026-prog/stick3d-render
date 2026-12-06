// "Fuga da ilha": sequel to "Cidade cenário" — he runs from the TV island. Shots timed to the narration words
// (fuga/voice/words_raw.json).
export const FPS = 30;
export const TOTAL = 1614;
export const D0 = 0;
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 4;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const lerp3 = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

// ---------------- places ----------------
// the island: grass disc centre ISL, sand ring to SHORE, sea beyond. Home street along x at z = 0 (from ep. 12),
// the one road out continues east over a causeway; the forest (trail grid = the "board") north-east; beach north.
export const ISL: V3 = [60, 0, 40];
export const ISL_R = 158, SHORE = 170;
export const HOUSE_Z = 12;
export const DOOR_H: V3 = [0, 0, 7.6];
export const D1: V3 = [1.6, 0, 4.3];                    // DADO on the sidewalk (shot 1)
export const CAR0: V3 = [5.5, 0, 2.0];                  // his parked car (heading +x)
export const SPOT_AT: V3 = [8.6, 0, 2.2];               // the fallen studio spotlight (ep. 12)
// the fake cast lined up on the road (shot 2)
export const D2: V3 = [-1.1, 0, 4.4];
export const C_VO: V3 = [-2.5, 0, -1.4], C_POL: V3 = [-1.25, 0, -2.5], C_ATT: V3 = [0.1, 0, -2.9], C_MAE: V3 = [1.45, 0, -2.5], C_PIPA: V3 = [2.7, 0, -1.4];
// the forest board: trails along x at TZ, along z at TX
export const FB: V3 = [110, 0, 100];
export const TX = [95, 110, 125], TZ = [85, 100, 115];
export const TRAIL_N = 192;                              // the north trail (x = 110) runs to the beach
export const TOWERS: V3[] = [[84, 0, 74], [136, 0, 74], [84, 0, 126], [136, 0, 126], [70, 0, 100], [150, 0, 100], [98, 0, 152], [124, 0, 152]];
export const TOWER_H = 30;
export const towerOn = (i: number) => 44.3 + 0.17 * i;   // each tower switches on (s)
export const floodK = (t: number) => smooth((t - 44.3) / 1.4);
export const JAM_X0 = 158.5, JAM_DX = 4.2, N_JAM = 12;
export const jamT = (i: number) => 25.42 + 0.115 * i;    // each jam car drops in

// ---------------- shots ----------------
export type Light = "day" | "golden" | "night";
export type ShotDef = { id: number; a: number; b: number; light: Light; place: string; tau: (t: number) => number };
const S = (id: number, a: number, b: number, light: Light, place: string): ShotDef => ({ id, a, b, light, place, tau: (t) => t });
export const SHOTS: ShotDef[] = [
  S(1, 0, 240, "day", "home"),
  S(2, 240, 600, "day", "cast"),
  S(3, 600, 860, "golden", "drive"),
  S(4, 860, 945, "golden", "abandon"),
  S(5, 945, 1200, "night", "forest"),
  S(6, 1200, 1460, "night", "chase"),
  S(7, 1460, TOTAL, "night", "sea"),
];
export const EXTRA: ShotDef[] = [];
export const ALL: ShotDef[] = [...SHOTS, ...EXTRA];
export const XFADE: Record<number, number> = { 3: 10, 5: 12 };
export const FLASH_AT = 1364;
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => {
  for (const s of SHOTS) {
    const x = XFADE[s.id];
    if (x && f >= s.a - x / 2 && f < s.a + x / 2) return [{ id: s.id - 1, alpha: 1 }, { id: s.id, alpha: (f - (s.a - x / 2) + 1) / (x + 1) }];
  }
  return [{ id: shotAt(f).id, alpha: 1 }];
};

// ---------------- the car ----------------
export type CarPose = { p: V3; yaw: number };
export const S_STOP = 146.5;
/** distance along the road (+x from CAR0) at time t */
export const carS = (t: number) => {
  if (t < 20.75) return 0;
  if (t < 21.5) return 6 * (t - 20.75) ** 2;
  const u = t - 21.5;
  if (u < 0.95) return 3.375 + 9 * u + 10 * u * u;
  const tb = 25.93 - 21.5;
  if (u < tb) return 20.95 + 28 * (u - 0.95);
  const v = Math.min(u - tb, 2);
  return Math.min(S_STOP, 20.95 + 28 * (tb - 0.95) + 28 * v - 7 * v * v);
};
export const dadoCar = (t: number): CarPose => ({ p: [CAR0[0] + carS(t), 0, CAR0[2]], yaw: 0 });
export const carSpeed = (t: number) => (carS(t + 0.02) - carS(t - 0.02)) / 0.04;
/** the jam: two lanes of cars dropping in from the sky, nearest first */
export const jamCar = (i: number, t: number): { p: V3; yaw: number; on: boolean } => {
  const k = Math.floor(i / 2), lane = i % 2, x = JAM_X0 + JAM_DX * k + (lane ? 1.3 : 0), z = lane ? -1.9 : 2.0;
  const t0 = jamT(i);
  if (t < t0) return { p: [x, 12, z], yaw: 0, on: false };
  const u = (t - t0) / 0.3;
  const y = u < 1 ? 9 * (1 - u * u) : 0.35 * Math.abs(Math.sin((t - t0 - 0.3) * 14)) * Math.exp(-(t - t0 - 0.3) * 7);
  return { p: [x, y, z], yaw: lane ? Math.PI : 0, on: true };
};

// ---------------- DADO's runs ----------------
/** shot 4: out of the car and north into the trees */
export const abandonAt = (t: number): { p: V3; inCar: boolean; run: boolean } => {
  const c = dadoCar(t).p;
  if (t < 29.64) return { p: c, inCar: true, run: false };
  if (t < 30.0) { const u = (t - 29.64) / 0.36; return { p: [c[0] + 0.2 * u, 0.9 * Math.sin(u * Math.PI), c[2] + 2.6 * u], inCar: false, run: false }; }
  return { p: [c[0] + 0.2, 0, c[2] + 2.6 + 6.2 * (t - 30.0)], inCar: false, run: true };
};
/** shot 5a: along the z = 100 trail, braking when the extras pop up */
export const trailX = (t: number) => {
  const tb = 33.7;
  if (t < tb) return 96 + 5 * (t - 31.5);
  const v = Math.min(t - tb, 0.5);
  return 96 + 5 * (tb - 31.5) + 5 * v - 5 * v * v;
};
/** shot 6: north along the x = 110 trail, stops to look up (42.1 .. 43.9) */
export const northZ = (t: number) => {
  if (t < 42.1) return 118 + 5.2 * (t - 40);
  if (t < 43.9) return 118 + 5.2 * 2.1;
  return 118 + 5.2 * 2.1 + 5.2 * (t - 43.9);
};
/** shot 7: out of the trees, over the sand, into the sea */
export const beachZ = (t: number) => {
  const tw = 51.8;
  if (t < tw) return 183 + 6 * (t - 48.67);
  const v = Math.min(t - tw, 1.2);
  return 183 + 6 * (tw - 48.67) + 3 * v - 1.25 * v * v;
};
export const shoreZAt = (x: number) => ISL[2] + Math.sqrt(SHORE * SHORE - (x - ISL[0]) ** 2);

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

// 1: home: across the street (the fallen spotlight, the hidden lens; REC, day 1) -> MS: he decides and runs
const S1a = (f: number) => dolly([6.8, 2.1, -4.2], [1.9, 1.55, 4.6], pushK(f, 0, 0.0022), { fov: 46 });
const S1b = (f: number) => dolly([2.3, 1.65, 0.6], [1.6, 1.55, 4.4], pushK(f, 150, 0.002, 0.008, 18, 162), { fov: 42 });
// 2: the cast: behind him, the line of "neighbours" -> close on mum + sister -> aerial pull-out: an island in the sea
const S2w = (f: number) => dolly([0.3, 1.75, 4.2], [0.1, 1.15, -2.0], pushK(f, 240, 0.0012), { fov: 62 });
const S2on = (p: V3, y: number) => (f: number) => dolly([0.3, 1.75, 3.6], [p[0], y, p[2]], pushK(f, 270, 0.0008), { fov: 44 });
const S2b = (f: number) => dolly([2.2, 1.9, 3.2], [2.1, 1.75, -2.0], pushK(f, 410, 0.002, 0.007, 20, 470), { fov: 46 });
const S2c = (f: number): Shot => {
  const u = glide((f - 520) / 78);
  return { pos: lerp3([0.6, 16, 3.5], [-120, 230, -300], u), look: lerp3([0.5, 1, -1], [62, 0, 52], u), fov: 50 };
};
// 3: drive: side-on as he jumps in and floors it -> aerial: the one road out over the sea -> chase: the jam drops in
const S3a = (f: number): Shot => { const c = dadoCar(T(f)); return { pos: [c.p[0] + 1.2, 1.5, -6.2], look: [c.p[0] + 0.4, 1.0, 2.6], fov: 48 }; };
const S3b = (f: number): Shot => { const c = dadoCar(T(f)); return { pos: [c.p[0] - 30, 24, -26], look: [c.p[0] + 70, 0, 4], fov: 50 }; };
const S3c = (f: number): Shot => { const c = dadoCar(T(f)); return { pos: [c.p[0] - 7.5, 2.9, 3.4], look: [c.p[0] + 14, 1.3, 1.4], fov: 50 }; };
// 4: abandon: from the jam side, he jumps out and runs into the trees
const S4a = (f: number) => dolly([146.6, 2.0, -5.6], [153.2, 1.2, 6.0], pushK(f, 860, 0.0018), { fov: 54 });
// 5: forest at night: tracking him along the trail -> the board: high orbit over the trail grid
const S5a = (f: number): Shot => { const x = trailX(T(f)); return { pos: [x + 2.0, 2.0, 111], look: [x + 2.0, 1.2, 100], fov: 56 }; };
const S5b = (f: number): Shot => {
  const a = 0.35 + 0.35 * glide((f - 1050) / 150), r = 17, [bx, , bz] = FB;
  return { pos: [bx + r * Math.sin(a), 19, bz + r * Math.cos(a)], look: [bx, 0, bz], fov: 55 };
};
// 6: chase: ahead of him running at us, chasers with torches -> low, looking up into the dark sky ->
//    wide over the forest as the giant spotlights switch on -> the camera drones close in
const S6a = (f: number): Shot => { const z = northZ(T(f)); return { pos: [110.8, 1.7, z + 6.8], look: [110, 1.3, z - 3], fov: 50 }; };
const S6b = (f: number): Shot => { const z = northZ(T(f)), u = glide((f - 1262) / 58); return { pos: [110.6, 0.5, z - 2.4], look: [110.0, 3.0 + 3.0 * u, z + 6], fov: 56 }; };
const S6c = (f: number) => dolly([166, 42, 178], [111, 4, 116], pushK(f, 1320, 0.0018), { fov: 52 });
const S6d = (f: number): Shot => { const z = northZ(T(f)); return { pos: [112.6, 2.0, z + 4.5], look: [110.2, 2.6, z - 3], fov: 52 }; };
// 7: the beach: behind him, low, the open sea ahead -> crane up as he reaches the water
const S7a = (f: number): Shot => { const z = beachZ(T(f)); return { pos: [110.9, 1.55, z - 6.0], look: [110, 1.7, z + 12], fov: 50 }; };
const S7b = (f: number): Shot => {
  const u = glide((f - 1545) / 69), z = beachZ(T(f));
  return { pos: [111.0 + 0.4 * u, 1.9 + 3.6 * u, z - 6.5 - 2 * u], look: [110, 1.6 - 0.6 * u, z + 12 + 8 * (1 - u)], fov: 50 + 4 * u };
};

export const CAMS: Record<number, Key[]> = {
  1: [{ f: 0, s: S1a }, { f: 150, cut: true, s: S1b }],
  2: [{ f: 240, s: S2w }, { f: 279, dur: 12, s: S2on(C_VO, 1.55) }, { f: 302, dur: 12, s: S2on(C_POL, 1.6) }, { f: 330, dur: 14, s: S2on(C_ATT, 1.35) }, { f: 410, cut: true, s: S2b }, { f: 520, cut: true, s: S2c }],
  3: [{ f: 595, s: S3a }, { f: 672, cut: true, s: S3b }, { f: 750, cut: true, s: S3c }],
  4: [{ f: 860, s: S4a }],
  5: [{ f: 939, s: S5a }, { f: 1050, cut: true, s: S5b }],
  6: [{ f: 1200, s: S6a }, { f: 1262, cut: true, s: S6b }, { f: 1320, cut: true, s: S6c }, { f: 1420, cut: true, s: S6d }],
  7: [{ f: 1460, s: S7a }, { f: 1545, cut: true, s: S7b }],
};

/** impact kicks (s, gain): flip sign every frame, decay over 7 f */
const KICKS: [number, number][] = [[25.72, 0.8], [26.2, 0.5], [27.9, 0.6], [33.68, 0.5], [45.46, 0.9]];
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

// ---------------- lens ----------------
export type Dof = { f: number; dur?: number; cInf: number; focus?: (f: number) => V3 };
export const DOF: Dof[] = [
  { f: 0, cInf: 5, focus: () => [D1[0], 1.3, D1[2]] },
  { f: 150, cInf: 7, focus: () => [D1[0], 1.5, D1[2]] },
  { f: 240, cInf: 4, focus: () => [0.1, 1.2, -2.6] },
  { f: 410, cInf: 6, focus: () => [2.2, 1.3, -2.4] },
  { f: 520, cInf: 0.5, focus: () => [60, 0, 50] },
  { f: 595, cInf: 6, focus: (f) => dadoCar(T(f)).p },
  { f: 672, cInf: 1.5, focus: (f) => dadoCar(T(f)).p },
  { f: 750, cInf: 4, focus: (f) => { const p = dadoCar(T(f)).p; return [p[0] + 4, 1, p[2]]; } },
  { f: 860, cInf: 5, focus: () => [152, 1.2, 6] },
  { f: 939, cInf: 6, focus: (f) => [trailX(T(f)), 1.2, 100] },
  { f: 1050, cInf: 2, focus: () => FB },
  { f: 1200, cInf: 6, focus: (f) => [110, 1.3, northZ(T(f))] },
  { f: 1262, cInf: 4, focus: (f) => [110, 1.6, northZ(T(f))] },
  { f: 1320, cInf: 1.5, focus: () => [111, 4, 116] },
  { f: 1420, cInf: 5, focus: (f) => [110, 1.5, northZ(T(f)) - 1] },
  { f: 1460, cInf: 4, focus: (f) => [110, 1.2, beachZ(T(f))] },
  { f: 1545, cInf: 3, focus: (f) => [110, 1.2, beachZ(T(f))] },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};
