// "Imortal": shots timed to the narration words (imortal/voice/words_raw.json).
export const FPS = 30;
export const TOTAL = 1755;
export const D0 = 0;
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 4;

// ---------------- places ----------------
export const P1: V3 = [7.0, 0, -3.0];              // street: trophy, sneeze, crate
export const BETO_P: V3 = [7.95, 0, -2.35];
export const RX = 200, RZ = 0;                     // the living room (money, languages, skills)
export const ROOM_MID: V3 = [RX, 0, RZ + 1.0];
export const P4: V3 = [7.0, 0, 10.0];              // time-lapse on the sidewalk
export const PARK: V3 = [-60, 0, 20];              // the farewell + the graves
export const GRAVES: V3[] = [[-61.55, 0, 20.5], [-60.8, 0, 20.7], [-59.2, 0, 20.7], [-58.45, 0, 20.5]];
export const SIGN: V3 = [5.75, 0, 17.0];           // the city sign
export const P6: V3 = [7.1, 0, 15.6];
export const RUB: V3 = [7.4, 0, 30.0];             // the rubble
export const SEA: V3 = [400, 0, 0];                // the ocean floor
export const SPACE: V3 = [0, 2000, 0];             // floating in space
export const SUN_DIR: V3 = [-0.42, 0.3, 0.86];     // where the dying sun sits (seen behind him)

// ---------------- shots ----------------
export type Light = "day" | "golden";
export type ShotDef = { id: number; a: number; b: number; light: Light; place: string; tau: (t: number) => number };
const S = (id: number, a: number, b: number, light: Light, place: string): ShotDef => ({ id, a, b, light, place, tau: (t) => t });
export const SHOTS: ShotDef[] = [
  S(1, 0, 132, "day", "trophy"),
  S(2, 132, 279, "day", "sick"),
  S(3, 279, 442, "day", "rich"),
  S(4, 442, 620, "golden", "time"),
  S(5, 620, 954, "golden", "farewell"),
  S(6, 954, 1136, "day", "city"),
  S(7, 1136, 1218, "day", "rubble"),
  S(8, 1218, 1404, "day", "sea"),
  S(9, 1404, 1512, "golden", "sun"),
  S(10, 1512, TOTAL, "golden", "space"),
];
/** channel branding shots (not in the video): banner lineup per channel and the profile close-up */
export const EXTRA: ShotDef[] = [
  S(11, 0, 1, "day", "banner"), S(12, 0, 1, "golden", "banner"), S(13, 0, 1, "golden", "bannerP"),
  S(14, 0, 1, "day", "profile"), S(15, 0, 1, "golden", "profile"), S(16, 0, 1, "golden", "profileP"),
];
export const ALL: ShotDef[] = [...SHOTS, ...EXTRA];
export const XFADE: Record<number, number> = { 4: 8, 5: 10, 9: 10, 10: 12 };
export const FLASH_AT = -100;
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => {
  for (const s of SHOTS) {
    const x = XFADE[s.id];
    if (x && f >= s.a - x / 2 && f < s.a + x / 2) return [{ id: s.id - 1, alpha: 1 }, { id: s.id, alpha: (f - (s.a - x / 2) + 1) / (x + 1) }];
  }
  return [{ id: shotAt(f).id, alpha: 1 }];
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

const [px, , pz] = PARK, [sx, sy, sz] = SPACE, [ex, , ez] = SEA;
// 1: wide street -> MS with the trophy (punch on "prêmio")
const S1a = (f: number) => dolly([3.0, 1.75, -9.2], [7.1, 1.1, -3.0], pushK(f, 0, 0.0025), { fov: 42 });
const S1b = (f: number) => dolly([4.7, 1.75, -6.4], [7.0, 1.8, -3.0], pushK(f, 59, 0.002, 0.006, 30, 83), { fov: 40, roll: -0.03 });
// 2: BETO sneezes -> calendar flips -> the crate
const S2a = (f: number) => dolly([4.7, 1.6, -6.7], [7.45, 1.3, -2.7], pushK(f, 132, 0.0025), { fov: 42 });
const S2b = (f: number) => dolly([5.0, 1.7, -5.9], [7.0, 1.75, -3.0], pushK(f, 175, 0.003), { fov: 38, roll: 0.03 });
const S2c = (f: number) => dolly([3.3, 1.05, -9.6], [7.0, 2.0, -3.0], pushK(f, 205, 0.0015), { fov: 46 });
// 3: the room fills with money -> languages + skills around him -> smug CU
const S3a = (f: number) => dolly([RX - 1.7, 1.7, RZ - 3.0], [RX + 0.1, 1.05, RZ + 1.1], pushK(f, 279, 0.003), { fov: 42 });
const S3b = (f: number) => dolly([RX + 0.15, 1.75, RZ - 3.0], [RX, 1.75, RZ + 1.0], pushK(f, 315, 0.002), { fov: 42, roll: -0.03 });
const S3c = (f: number) => dolly([RX + 0.25, 1.58, RZ - 0.4], [RX, 1.5, RZ + 1.0], pushK(f, 363, 0.003), { fov: 36 });
// 4 (golden): time-lapse on the sidewalk -> his face goes quiet
const S4a = (f: number) => dolly([3.2, 1.45, 3.4], [7.0, 1.35, 10.0], pushK(f, 438, 0.0012), { fov: 44 });
const S4b = (f: number) => dolly([6.15, 1.6, 8.45], [7.0, 1.5, 10.0], pushK(f, 512, 0.0025), { fov: 36 });
// 5 (golden): the family -> they age and vanish -> his eyes -> alone among the graves (crane up)
const S5a = (f: number) => dolly([px + 0.3, 1.7, pz - 10.5], [px, 1.25, pz + 0.5], pushK(f, 616, 0.0018), { fov: 42 });
const S5b = (f: number) => dolly([px + 0.2, 1.56, pz - 1.4], [px, 1.5, pz], pushK(f, 790, 0.0025), { fov: 36, roll: 0.025 });
const S5c = (f: number): Shot => { const u = glide((f - 855) / 99); return { pos: [px + 4 - 2 * u, 2.2 + 4.5 * u, pz - 8 - 3 * u], look: [px, 0.9, pz + 1.5], fov: 44 }; };
// 6: the city sign changes name -> the languages die
const S6a = (f: number) => dolly([1.8, 1.8, 9.8], [6.3, 1.7, 16.3], pushK(f, 954, 0.002), { fov: 44 });
const S6b = (f: number) => dolly([5.2, 1.75, 12.5], [7.1, 1.75, 15.6], pushK(f, 1050, 0.0025), { fov: 40, roll: -0.03 });
// 7: the wall comes down on him
const S7a = (f: number) => dolly([4.6, 1.55, 25.6], [7.4, 1.35, 30.0], pushK(f, 1136, 0.002, 0.007, 25, 1182), { fov: 44 });
// 8: the ocean floor -> MCU -> CU push
const S8a = (f: number) => dolly([ex - 2.0, 1.1, ez - 6.0], [ex, 1.6, ez], pushK(f, 1218, 0.002), { fov: 44 });
const S8b = (f: number) => dolly([ex + 0.3, 1.5, ez - 1.6], [ex, 1.45, ez], pushK(f, 1282, 0.0025, 0.007, 25, 1282), { fov: 40, roll: 0.03 });
const S8c = (f: number) => dolly([ex + 0.15, 1.6, ez - 1.6], [ex, 1.52, ez], pushK(f, 1329, 0.003), { fov: 38 });
// 9: the sun dies behind him
const S9a = (f: number) => dolly([sx + 1.6, sy + 0.3, sz - 4.2], [sx - 0.4, sy + 1.6, sz + 1.0], pushK(f, 1399, 0.0015), { fov: 46, roll: -0.04 });
// 10: floating in the dark, pulling away
const S10a = (f: number): Shot => { const u = glide((f - 1506) / 249); return { pos: [sx + 0.25 + 1.5 * u, sy + 1.4 + 1.2 * u, sz - 1.9 - 14 * u], look: [sx, sy + 1.3, sz], fov: 40, roll: 0.05 * Math.sin(f / 60) }; };

const BAN = (): Shot => ({ pos: [px, 1.15, pz - 13.5], look: [px, 1.12, pz], fov: 29 });
const PRO = (): Shot => ({ pos: [px + 0.1, 1.62, pz - 1.5], look: [px, 1.56, pz], fov: 40 });
export const CAMS: Record<number, Key[]> = {
  11: [{ f: 0, s: BAN }], 12: [{ f: 0, s: BAN }], 13: [{ f: 0, s: BAN }], 14: [{ f: 0, s: PRO }], 15: [{ f: 0, s: PRO }], 16: [{ f: 0, s: PRO }],
  1: [{ f: 0, s: S1a }, { f: 59, cut: true, s: S1b }],
  2: [{ f: 132, s: S2a }, { f: 175, cut: true, s: S2b }, { f: 205, cut: true, s: S2c }],
  3: [{ f: 279, s: S3a }, { f: 315, cut: true, s: S3b }, { f: 363, cut: true, s: S3c }],
  4: [{ f: 438, s: S4a }, { f: 512, cut: true, s: S4b }],
  5: [{ f: 615, s: S5a }, { f: 790, cut: true, s: S5b }, { f: 855, cut: true, s: S5c }],
  6: [{ f: 954, s: S6a }, { f: 1050, cut: true, s: S6b }],
  7: [{ f: 1136, s: S7a }],
  8: [{ f: 1218, s: S8a }, { f: 1282, cut: true, s: S8b }, { f: 1329, cut: true, s: S8c }],
  9: [{ f: 1399, s: S9a }],
  10: [{ f: 1506, s: S10a }],
};

/** impact kicks (s, gain): flip sign every frame, decay over 7 f */
const KICKS: [number, number][] = [[2.76, 0.4], [8.12, 1.4], [8.2, 0.8], [39.4, 1.8], [39.55, 1.2], [39.75, 0.8], [42.74, 0.5]];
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
  { f: 0, cInf: 6, focus: () => [P1[0], 1.4, P1[2]] },
  { f: 59, cInf: 11, focus: () => [P1[0], 1.5, P1[2]] },
  { f: 132, cInf: 7, focus: () => [7.4, 1.4, -2.8] },
  { f: 175, cInf: 12, focus: () => [P1[0], 1.5, P1[2]] },
  { f: 205, cInf: 5, focus: () => [P1[0], 1.4, P1[2]] },
  { f: 279, cInf: 7, focus: () => [RX, 1.3, RZ + 1.0] },
  { f: 315, cInf: 10, focus: () => [RX, 1.5, RZ + 1.0] },
  { f: 363, cInf: 13, focus: () => [RX, 1.5, RZ + 1.0] },
  { f: 442, cInf: 6, focus: () => [P4[0], 1.4, P4[2]] },
  { f: 512, cInf: 13, focus: () => [P4[0], 1.5, P4[2]] },
  { f: 620, cInf: 7, focus: () => [px, 1.3, pz] },
  { f: 790, cInf: 13, focus: () => [px, 1.5, pz] },
  { f: 855, cInf: 4, focus: () => [px, 1.0, pz] },
  { f: 954, cInf: 6, focus: () => [6.6, 1.5, 16.0] },
  { f: 1050, cInf: 11, focus: () => [P6[0], 1.5, P6[2]] },
  { f: 1136, cInf: 7, focus: () => [RUB[0], 1.3, RUB[2]] },
  { f: 1218, cInf: 7, focus: () => [ex, 1.4, ez] },
  { f: 1282, cInf: 12, focus: () => [ex, 1.5, ez] },
  { f: 1329, cInf: 14, focus: () => [ex, 1.5, ez] },
  { f: 1404, cInf: 6, focus: () => [sx, sy + 1.3, sz] },
  { f: 1512, cInf: 8, focus: () => [sx, sy + 1.3, sz] },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};
