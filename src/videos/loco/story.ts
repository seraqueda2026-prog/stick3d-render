// "A locomotiva" (sequel to "O trem sem fim"): after the war through the cars he reaches the locomotive door, finds the
// sacred engine, its creator, the panel run by kids fitted in as parts, the guards closing in, and blows the engine up
// to stop the train for good. Shots timed to the Piper narration words; retimed to the ElevenLabs take by WARP below.
export const FPS = 30;
export const TOTAL = 1470;
/** Narration v2 (ElevenLabs "Will", 50.7 s): the picture keeps its story time (TOTAL frames, the old 49 s timeline)
 *  and is retimed to the new voice by a piecewise-linear warp anchored on the beat words: [story s, output s].
 *  Same anchors drive the SFX/music timing (sfx_loco.py reads this line). After the last word: +7 s, slope 1. */
export const WARP: [number, number][] = [[0, 0], [3.6, 4.48], [6.44, 7.6], [10.34, 11.84], [13.9, 16.48], [19.46, 23.44], [21.04, 25.2], [23.76, 28.56], [27.62, 32.24], [30.82, 35.92], [32.22, 37.28], [34.38, 40.2], [37.98, 43.92], [40.76, 47.2], [42.1, 48.96], [43.02, 50.02], [49, 56]];
export const OUT_FRAMES = TOTAL + 210;
/** output frame -> story frame (fractional) */
export const storyF = (f: number) => {
  const t = f / FPS; let i = 0;
  while (i + 2 < WARP.length && t >= WARP[i + 1][1]) i++;
  const [a0, b0] = WARP[i], [a1, b1] = WARP[i + 1];
  return (a0 + ((t - b0) * (a1 - a0)) / (b1 - b0)) * FPS;
};
export const D0 = 0;
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 4;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const lerp3 = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

// ---------------- places ----------------
// INSIDE: one long train interior along +x (toward the locomotive), floor y = 0, walls z = +-HW, ceiling CH.
export const CL = 16, HW = 1.7, CH = 2.9;
export const DOOR_W = 1.15, DOOR_H = 2.15;
export const CARS = ["tail", "tail", "store", "store", "green", "aqua", "guard", "trap", "hall"] as const;
export const SEC_X = CL * 9;                     // the security door (already broken down in this episode)
export const COR_X1 = SEC_X + 60;                // end of the lit corridor
export const CDX = SEC_X + 26;                   // the locomotive's round brass door, in the corridor
export const BQ = 300;                           // (banquet car of episode 1, unused)
/** the engine room: its own big box far ahead, x in [LX, LX + LL], half width HW2, ceiling CH2 */
export const LX = 400, LL = 22, HW2 = 3.0, CH2 = 4.4;
export const WHEEL: V3 = [LX + 18, 2.2, 0];      // the sacred flywheel (axis along x)
export const PANEL_X0 = LX + 4.6, PANEL_X1 = LX + 10.6, PANEL_Z = -HW2 + 0.55; // the control panel on the -z wall
export const LASERS: [number, number][] = [[118.5, 0.45], [119.6, 1.05], [120.7, 0.7], [121.8, 1.35], [122.9, 0.9]];
export const SPIKE_X = 116.2;
// OUTSIDE: the train on its track along +x at z = 0 over the snow plain
export const VX = 22, NCARS = 26, ECL = 17;
/** the explosion, and the train coasting to a stop after it */
export const BOOM = 44.05, STOP_T = 1.6;
export const trainX = (t: number) => {
  if (t < BOOM) return -260 + VX * t;
  const u = Math.min(STOP_T, t - BOOM);
  return -260 + VX * BOOM + VX * (u - (u * u) / (2 * STOP_T));
};
export const STOPX = trainX(BOOM + STOP_T);
export const FROZEN: V3 = [-300, 0, -9];

// ---------------- shots ----------------
export type Light = "day" | "golden" | "night";
export type ShotDef = { id: number; a: number; b: number; light: Light; place: string; tau: (t: number) => number };
const S = (id: number, a: number, b: number, light: Light, place: string): ShotDef => ({ id, a, b, light, place, tau: (t) => t });
export const SHOTS: ShotDef[] = [
  S(1, 0, 108, "night", "war"),
  S(2, 108, 192, "day", "outside"),
  S(3, 192, 300, "day", "locodoor"),
  S(4, 300, 570, "golden", "engine"),
  S(5, 570, 810, "golden", "creator"),
  S(6, 810, 1110, "golden", "panel"),
  S(7, 1110, 1215, "night", "alarm"),
  S(8, 1215, 1321, "golden", "bomb"),
  S(9, 1321, TOTAL, "day", "boom"),
];
export const EXTRA: ShotDef[] = [];
export const ALL: ShotDef[] = [...SHOTS, ...EXTRA];
export const XFADE: Record<number, number> = { 2: 8, 3: 8, 4: 10, 7: 6, 8: 6 };
/** 4-frame white pops: the explosion */
export const FLASHES = [1321, 1336];
export const WHITE_AT = 48.3;                     // the frame fades to white at the very end
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => {
  for (const s of SHOTS) {
    const x = XFADE[s.id];
    if (x && f >= s.a - x / 2 && f < s.a + x / 2) return [{ id: s.id - 1, alpha: 1 }, { id: s.id, alpha: (f - (s.a - x / 2) + 1) / (x + 1) }];
  }
  return [{ id: shotAt(f).id, alpha: 1 }];
};

// ---------------- doors ----------------
/** episode 1's steel doors are all burst open now, the security door lies flat */
export const KICK1 = -9, KICK2 = -9, KICK3 = -9;
export const doorOpen = (_k: number, _t: number) => 1;
export const HIT1 = -9, HIT2 = -9, IMPACT = -9;
export const secFall = (_t: number) => 1;
export const secShake = (_t: number) => 0;
export const ramX = (_t: number) => SEC_X - 1.5;
/** the locomotive door swings open on "Ali dentro" */
export const LOCO_OPEN = 9.3;
export const locoDoor = (t: number) => smooth((t - LOCO_OPEN) / 0.6);
/** the dynamite: picked up, thrown at the wheel hub, stuck there until BOOM */
export const GRAB = 40.7, THROW = 42.55, STICK = 42.95;

// ---------------- his walk ----------------
export type Walk = { p: V3; mode: "stand" | "walk" | "kick" | "run"; dir: number; pose?: number };
export const heroAt = (t: number): Walk => {
  if (t < 3.6) return { p: [CL * 8 + 1.5 + 1.0 * t, 0, 0.05], mode: "walk", dir: 1 };
  if (t < 8.3) return { p: [CDX - 6.6 + 2.5 * Math.max(0, t - 6.4), 0, -0.4], mode: "walk", dir: 1 };
  if (t < 10) return { p: [CDX - 1.85, 0, -0.4], mode: "stand", dir: 1 };
  if (t < 13.9) return { p: [LX + 2.6 + 0.55 * (t - 10), 0, 0.1], mode: "walk", dir: 1 };
  if (t < 19) return { p: [LX + 4.8, 0, 0], mode: "stand", dir: 1 };
  if (t < 42.2) return { p: [LX + 8.85, 0, -1.0], mode: "stand", dir: 0 };
  return { p: [LX + 15.0, 0, 0.3], mode: "stand", dir: 1 };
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
const pushK = (f: number, f0: number, rate: number) => Math.exp(-rate * Math.max(0, f - f0));
const dolly = (pos: V3, look: V3, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos: [look[0] + (pos[0] - look[0]) * k, look[1] + (pos[1] - look[1]) * k, look[2] + (pos[2] - look[2]) * k], look, ...rest });
const hx = (f: number) => heroAt(T(f)).p[0];

// 1: the war-torn hall car: in front of him as he walks toward us, the fight behind him
const S1a = (f: number): Shot => { const x = hx(f); return { pos: [x + 3.4, 1.62, 0.35], look: [x - 0.5, 1.15, -0.05], fov: 52 }; };
// 2: outside: low by the track as the train thunders past, the frozen planet over it
const S2a = (f: number): Shot => { const xf = trainX(T(f)), X0 = trainX(4.6); return { pos: [X0, 1.6, -13], look: [Math.min(xf - 4, X0 + 16), 4.0, 0], fov: 52 }; };
// 3: the lit corridor, behind him, up to the round brass door
const S3a = (f: number) => { const x = Math.min(hx(f), CDX - 1.85); return dolly([x - 3.4, 1.75, 0.55], [CDX, 1.35, 0], pushK(f, 249, 0.0015), { fov: 52 }); };
// 4: the engine room: down the aisle at the sacred wheel -> close on the wheel and pistons
const S4a = (f: number) => dolly([LX + 0.6, 1.95, 0.9], [LX + 18, 2.2, 0], pushK(f, 300, 0.0012), { fov: 56 });
const S4b = (f: number) => dolly([LX + 12.6, 1.45, 2.1], [WHEEL[0] - 0.2, 2.25, 0], pushK(f, 417, 0.002), { fov: 52 });
// 5: the creator and him in front of the panel
const S5a = (f: number) => dolly([LX + 8.3, 1.6, 2.7], [LX + 8.3, 1.3, -1.3], pushK(f, 570, 0.0012), { fov: 58 }); // lens stays inside the room (wall at z = HW2)
// 6: the panel's kids -> close on his face
const S6a = (f: number) => dolly([LX + 7.4, 1.5, 0.3], [LX + 7.4, 1.45, PANEL_Z], pushK(f, 810, 0.0022), { fov: 54 });
const S6b = (f: number) => dolly([LX + 9.4, 1.5, 0.9], [LX + 8.85, 1.42, -1.0], pushK(f, 966, 0.0022), { fov: 44 });
// 7: the guards closing in on the cab door, red alarm in the corridor
const S7a = (f: number) => dolly([CDX - 0.8, 1.55, 0.6], [CDX - 9, 1.3, -0.2], pushK(f, 1110, 0.002), { fov: 52 });
// 8: close on him with the charge -> at the wheel as he throws it
const S8a = (f: number) => dolly([LX + 10.15, 1.45, 0.35], [LX + 8.85, 1.25, -1.0], pushK(f, 1215, 0.003), { fov: 46 });
const S8b = (f: number) => dolly([LX + 12.9, 1.65, 1.7], [LX + 16.8, 1.85, -0.3], pushK(f, 1266, 0.003), { fov: 56 });
// 9: outside, the locomotive blows up, the train coasts to a stop in the snow
const S9a = (f: number): Shot => { const Lx = Math.min(trainX(T(f)) - 7, STOPX - 7), k = pushK(f, 1395, 0.0015);
  return dolly([Lx + 3, 4.2, -25], [Lx, 3.0, 0], k, { fov: 52 }); };

export const CAMS: Record<number, Key[]> = {
  1: [{ f: 0, s: S1a }],
  2: [{ f: 104, s: S2a }],
  3: [{ f: 188, s: S3a }],
  4: [{ f: 295, s: S4a }, { f: 417, cut: true, s: S4b }],
  5: [{ f: 565, s: S5a }],
  6: [{ f: 805, s: S6a }, { f: 966, cut: true, s: S6b }],
  7: [{ f: 1107, s: S7a }],
  8: [{ f: 1212, s: S8a }, { f: 1266, cut: true, s: S8b }],
  9: [{ f: 1321, s: S9a }],
};

/** impact kicks (s, gain): flip sign every frame, decay over 7 f */
const KICKS: [number, number][] = [[BOOM, 1.0], [BOOM + 0.5, 0.5], [STICK, 0.3]];
export const kickAt2 = (t: number) => {
  let a = 0;
  for (const [t0, g] of KICKS) {
    const n = Math.floor((t - t0) * FPS + 1e-6);
    if (n >= 0 && n < 7) a += g * (n % 2 ? -1 : 1) * (1 - n / 7) ** 1.5;
  }
  return a;
};
/** the train rocks a little all the time (inside shots) */
const rock = (id: number, f: number) => (id === 2 || id === 9 ? 0 : 0.006 * Math.sin(f * 0.21) + 0.004 * Math.sin(f * 0.53));
export const camAt = (id: number, f: number): Cam => {
  const c0 = run(CAMS[id], f), a = kickAt2(T(f));
  const c = { ...c0, roll: c0.roll + rock(id, f) };
  if (!a) return c;
  const d: V3 = [c.look[0] - c.pos[0], c.look[1] - c.pos[1], c.look[2] - c.pos[2]];
  const L = Math.hypot(...d), h = Math.hypot(d[0], d[2]) || 1;
  const m = (3 / 640) * Math.tan((c.fov * Math.PI) / 360) * L * a;
  return { ...c, look: [c.look[0] - (d[2] / h) * m, c.look[1] + 0.6 * m, c.look[2] + (d[0] / h) * m], roll: c.roll + a * 0.004 };
};

// ---------------- lens ----------------
export type Dof = { f: number; dur?: number; cInf: number; focus?: (f: number) => V3 };
const hp = (f: number): V3 => { const p = heroAt(T(f)).p; return [p[0], p[1] + 1.25, p[2]]; };
export const DOF: Dof[] = [
  { f: 0, cInf: 5, focus: hp },
  { f: 104, cInf: 1.5, focus: (f) => [Math.min(trainX(T(f)) - 4, trainX(4.6) + 16), 4, 0] },
  { f: 188, cInf: 4, focus: () => [CDX, 1.3, 0] },
  { f: 295, cInf: 1.5, focus: () => [LX + 10, 1.8, 0] },
  { f: 417, cInf: 4, focus: () => [WHEEL[0] - 0.3, 2.2, 0] },
  { f: 565, cInf: 5, focus: () => [LX + 8.3, 1.3, -1.2] },
  { f: 805, cInf: 5, focus: () => [LX + 7.4, 1.4, PANEL_Z] },
  { f: 966, cInf: 9, focus: hp },
  { f: 1107, cInf: 4, focus: () => [CDX - 5, 1.3, 0] },
  { f: 1212, cInf: 9, focus: hp },
  { f: 1266, cInf: 4, focus: () => [WHEEL[0] - 0.3, 2.0, 0] },
  { f: 1321, cInf: 0, focus: () => [STOPX - 7, 2.8, 0] },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};
