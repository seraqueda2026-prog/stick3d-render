// "Loop": original 39 s short. An alien creature crushes the hero on a dawn beach; he wakes up in a helicopter on the same
// morning, trapped in a time loop. On try 100 he dodges the leap; a small mistake breaks the run in the shootout and he dies again.
// Shots are anchored on the ElevenLabs "Will" word timings (words.json): story time = output time.
export const FPS = 30;
export const VOICE_END = 37.12;
export const TOTAL = 1170; // 39 s: voice + short tail
export const OUT_FRAMES = TOTAL;
export const storyF = (f: number) => f;
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 3;
export const easeIn = (u: number) => clamp01(u) ** 2;
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

// ---------------- places ----------------
/** beach x = 0 (sea toward -z), helicopter cabin x = HX0 */
export const HX0 = 3000;
export const BENCH: V3 = [HX0 - 1.45, 0, 0.3]; // hero seat (feet on the floor)
export const PILOT: V3 = [HX0 + 0.5, 0, -2.2];

// ---------------- beats (word onsets, s) ----------------
export const W = {
  CRIATURA: 0.24, ALIEN: 0.84, ESMAGA: 1.52, VOCE: 2.04, AREIA: 2.56, PRAIA: 2.96, E: 3.6, SEGUNDO: 3.96, SEGUINTE: 4.4,
  VOCE2: 5.08, ABRE: 5.44, OLHOS: 5.84, VOLTA: 6.32, HELI: 7.36, MESMA: 8.24, MANHA: 8.64,
  VOCE3: 9.44, PRESO: 10.04, LOOP: 10.64, TEMPORAL: 10.92, MORTE: 12.24, REINICIA: 12.72, DIA: 13.52, INTEIRO: 13.68,
  MAS: 14.6, MANTEM: 14.84, CABECA: 15.24, EXATO: 16.16, RASTRO: 16.72, ATAQUE: 17.84, INIMIGO: 18.16,
  NA: 19.12, CENTESIMA: 19.28, TENTATIVA: 19.92, VOCE4: 20.76, ANTECIPA: 21.04, SALTO: 21.88, MONSTRO: 22.24, MILI: 22.8, ANTES: 23.76, TOCAR: 24.44, CHAO: 24.8,
  E2: 25.28, DESVIA: 25.52, SEM: 26.08, OLHAR: 26.32, TRAS: 26.8,
  QUANDO: 27.6, ERRO: 28.0, PEQUENO: 28.28, QUEBRA: 28.88, SEQ: 29.28, MEIO: 30.0, TIRO: 30.32,
  VOCE5: 31.16, MORRE: 31.52, NOVO: 32.08, SABENDO: 32.72, SO: 33.44, REPET: 33.76, PERFEITA: 34.4, ABRE2: 35.28, CAMINHO: 35.64, SOBREVIVER: 36.24,
};
/** attempt-100 jump: wind-up, take-off, touch-down */
export const J0 = 21.5, JT0 = 22.05, JT1 = 25.04;
/** first death (0-3.6): leap and landing */
export const L0 = 0.2, LT1 = 1.58;

// ---------------- shots ----------------
export type Light = "day" | "golden" | "night";
export type ShotDef = { id: number; a: number; b: number; light: Light; place: string; tau: (t: number) => number };
const S = (id: number, a: number, b: number, place: string, light: Light = "golden"): ShotDef => ({ id, a, b, light, place, tau: (t) => t });
export const SHOTS: ShotDef[] = [
  S(1, 0, 27, "beach"), S(2, 27, 48, "beach"), S(3, 48, 84, "beach"), S(4, 84, 108, "beach"),
  S(5, 108, 150, "heli", "day"), S(6, 150, 186, "heli", "day"), S(7, 186, 240, "heli", "day"), S(8, 240, 285, "heli", "day"), S(9, 285, 345, "heli", "day"),
  S(10, 345, 375, "beach"), S(11, 375, 405, "beach"), S(12, 405, 435, "beach"),
  S(13, 435, 465, "heli", "day"), S(14, 465, 540, "heli", "day"), S(15, 540, 570, "heli", "day"), S(16, 570, 630, "heli", "day"),
  S(17, 630, 690, "beach"), S(18, 690, 758, "beach"), S(19, 758, 810, "beach"),
  S(20, 810, 838, "beach"), S(21, 838, 880, "beach"), S(22, 880, 930, "beach"), S(23, 930, 975, "beach"),
  S(24, 975, 1050, "heli", "day"), S(25, 1050, TOTAL, "heli", "day"),
];
export const ALL: ShotDef[] = SHOTS;
export const XFADE: Record<number, number> = {};
/** planned white flashes (death -> wake-up cuts), 4 frames each */
export const FLASHES: number[] = [106, 345, 375, 405, 435, 972];
export const BLACK_AT = 38.2, BLACK_DUR = 0.8;
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => [{ id: shotAt(f).id, alpha: 1 }];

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
export const T = (f: number) => f / FPS;
const pushK = (f: number, f0: number, rate: number) => Math.exp(-rate * Math.max(0, f - f0));
const dolly = (pos: V3, look: V3, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos: [look[0] + (pos[0] - look[0]) * k, look[1] + (pos[1] - look[1]) * k, look[2] + (pos[2] - look[2]) * k], look, ...rest });

/** hero on the beach (feet), attempt 1: runs right, is crushed at LT1 */
export const H1X = (t: number) => lerp(-3.9, 1.4, clamp01(t / LT1));
/** hero on the beach in attempt 100: stands, sidesteps right just before touch-down, then walks to the camera */
export const H100 = (t: number): V3 => {
  const side = smooth((t - 24.2) / 0.75);
  const walk = smooth((t - 25.6) / 1.8);
  return [lerp(0, 1.9, side) + 0.5 * walk, 0, lerp(1.4, 1.4 + 3.2, walk)];
};
/** monster in attempt 100: crouch at (-1,0,-4.6), leap, land at (0,0,1.2) */
export const M100 = (t: number): { p: V3; leap: number; air: number } => {
  const u = clamp01((t - JT0) / (JT1 - JT0));
  const y = 5.4 * 4 * u * (1 - u);
  return { p: [lerp(-1.0, 0.1, u), y, lerp(-4.6, 1.2, u)], leap: u, air: t >= JT0 && t < JT1 ? 1 : 0 };
};
/** monster in attempt 1: leaps from the left, lands on the hero */
export const M1 = (t: number): { p: V3; u: number } => {
  const u = clamp01((t - L0) / (LT1 - L0));
  return { p: [lerp(-9, 1.4, u), 6.2 * 4 * u * (1 - u), lerp(-3.0, 0.1, u)], u };
};

// ---- beach cameras ----
const C1 = (f: number) => dolly([3.2, 1.0, 8.6], [-2.4, 1.5, 0], pushK(f, 0, 0.006), { fov: 56, roll: -0.03 });
const C2 = (f: number) => dolly([-0.6, 0.5, 6.4], [0.4, 3.2, 0], pushK(f, 27, 0.01), { fov: 60, roll: 0.05 });
const C3 = (f: number) => dolly([3.6, 1.0, 10.0], [1.4, 1.5, 0.2], pushK(f, 48, 0.004), { fov: 50, roll: -0.04 });
const C4 = (f: number) => dolly([0.4, 0.6, 4.2], [1.7, 0.4, 1.0], pushK(f, 84, 0.008), { fov: 38, roll: 0.05 });
const C10 = (f: number) => dolly([2.0, 1.0, 6.5], [0.6, 1.6, 0], pushK(f, 345, 0.008), { fov: 50, roll: 0.05 });
const C11 = (f: number) => dolly([-2.4, 0.8, 6.0], [0.0, 1.5, 0], pushK(f, 375, 0.008), { fov: 52, roll: -0.05 });
const C12 = (f: number) => dolly([1.6, 1.8, 7.5], [0.4, 1.4, 0], pushK(f, 405, 0.008), { fov: 54, roll: 0.04 });
const C17 = (f: number) => dolly([1.2, 1.2, 5.6], [0.0, 1.5, 0.2], pushK(f, 630, 0.004), { fov: 46, roll: -0.03 });
const C18 = (f: number) => dolly([1.4, 0.9, 5.8], [0.3, 2.0, 0.6], pushK(f, 690, 0.004), { fov: 42, roll: 0.04 });
const C19 = (f: number) => { const h = H100(T(f)); return dolly([h[0] + 0.5, 1.0, h[2] + 4.2], [h[0] - 0.2, 1.3, h[2] - 1.0], pushK(f, 758, 0.002), { fov: 48, roll: -0.04 }); };
const C20 = (f: number) => dolly([-1.8, 1.0, 5.6], [1.0, 1.3, 0.3], pushK(f, 810, 0.004), { fov: 52, roll: 0.04 });
const C21 = (f: number) => dolly([0.8, 0.8, 5.0], [-0.1, 0.8, 0.8], pushK(f, 838, 0.005), { fov: 46, roll: -0.06 });
const C22 = (f: number) => dolly([2.4, 0.9, 6.2], [-0.4, 1.0, 0.6], pushK(f, 880, 0.004), { fov: 54, roll: 0.07 });
const C23 = (f: number) => dolly([1.2, 0.9, 8.4], [0.2, 2.0, 0.6], pushK(f, 930, 0.008), { fov: 54, roll: -0.04 });
// ---- cabin cameras ----
const bx = BENCH[0], hxp = BENCH[0] + 0.28; // hero seat centre x
const C5 = (f: number) => dolly([HX0 + 1.2, 1.5, 2.8], [HX0 - 0.7, 1.15, -0.3], pushK(f, 108, 0.004), { fov: 62, roll: -0.05 });
const C6 = (f: number) => dolly([HX0 + 1.2, 1.42, 1.5], [hxp, 1.36, 0.3], pushK(f, 150, 0.006), { fov: 55, roll: 0.04 });
const C7 = (f: number) => dolly([HX0 + 1.3, 1.3, 2.8], [HX0 - 0.6, 1.35, -1.4], pushK(f, 186, 0.003), { fov: 66, roll: 0.03 });
const C8 = (f: number) => dolly([HX0 + 1.3, 1.35, 1.8], [hxp, 1.35, 0.3], pushK(f, 240, 0.004), { fov: 60, roll: -0.04 });
const C9 = (f: number) => dolly([HX0 + 1.2, 1.35, 1.4], [hxp, 1.38, 0.3], pushK(f, 285, 0.006), { fov: 58, roll: 0.07 * Math.sin(f * 0.05) });
const C13 = (f: number) => dolly([HX0 + 1.25, 1.4, 1.0], [hxp, 1.38, 0.3], pushK(f, 435, 0.006), { fov: 51, roll: -0.05 });
const C14 = (f: number) => dolly([HX0 + 1.0, 1.65, 2.5], [hxp + 0.2, 1.7, 0.0], pushK(f, 465, 0.003), { fov: 50, roll: 0.03 });
const C15 = (f: number) => dolly([HX0 + 1.3, 1.4, 1.2], [hxp, 1.38, 0.3], pushK(f, 540, 0.005), { fov: 58, roll: -0.05 });
const C16 = (f: number) => dolly([HX0 + 1.25, 1.4, 1.5], [hxp, 1.38, 0.3], pushK(f, 570, 0.006), { fov: 53, roll: 0.03 });
const C24 = (f: number) => dolly([HX0 + 1.25, 1.4, 1.2], [hxp, 1.38, 0.3], pushK(f, 975, 0.004), { fov: 50, roll: 0.0 });
const C25 = (f: number) => dolly([HX0 + 1.3, 1.4, 1.3], [hxp, 1.38, 0.3], pushK(f, 1050, 0.0025), { fov: 46, roll: 0.0 });

export const CAMS: Record<number, Key[]> = {
  1: [{ f: 0, s: C1 }], 2: [{ f: 27, s: C2 }], 3: [{ f: 48, s: C3 }], 4: [{ f: 84, s: C4 }], 5: [{ f: 108, s: C5 }], 6: [{ f: 150, s: C6 }], 7: [{ f: 186, s: C7 }],
  8: [{ f: 240, s: C8 }], 9: [{ f: 285, s: C9 }], 10: [{ f: 345, s: C10 }], 11: [{ f: 375, s: C11 }], 12: [{ f: 405, s: C12 }], 13: [{ f: 435, s: C13 }],
  14: [{ f: 465, s: C14 }], 15: [{ f: 540, s: C15 }], 16: [{ f: 570, s: C16 }], 17: [{ f: 630, s: C17 }], 18: [{ f: 690, s: C18 }], 19: [{ f: 758, s: C19 }],
  20: [{ f: 810, s: C20 }], 21: [{ f: 838, s: C21 }], 22: [{ f: 880, s: C22 }], 23: [{ f: 930, s: C23 }], 24: [{ f: 975, s: C24 }], 25: [{ f: 1050, s: C25 }],
};

/** impact kicks (s, gain): flip sign every frame, decay over 7 f */
const KICKS: [number, number][] = [[LT1, 1.3], [LT1 + 0.4, 0.6], [W.E, 0.6], [W.ABRE, 0.6], [W.LOOP, 0.5], [12.0, 0.9], [13.0, 0.9], [14.0, 0.9], [W.CENTESIMA, 0.4],
  [JT1, 1.2], [W.QUANDO, 0.4], [28.1, 0.8], [W.QUEBRA, 0.6], [30.5, 0.4], [30.8, 0.5], [31.2, 0.6], [W.MORRE, 1.2], [W.NOVO, 0.4], [W.ABRE2, 0.3]];
for (let t = 27.1; t < 31.3; t += 0.24) KICKS.push([t, 0.16]); // gun recoil during the shootout
export const kickAt2 = (t: number) => {
  let a = 0;
  for (const [t0, g] of KICKS) {
    const n = Math.floor((t - t0) * FPS + 1e-6);
    if (n >= 0 && n < 7) a += g * (n % 2 ? -1 : 1) * (1 - n / 7) ** 1.5;
  }
  return a;
};
/** quick zoom-in on a scare (fov multiplier) */
const ZOOMS: [number, number][] = [[LT1, 0.12], [W.ABRE, 0.1], [W.PRESO, 0.06], [W.CENTESIMA, 0.08], [JT0, 0.06], [JT1, 0.1], [28.1, 0.1], [W.MORRE, 0.1]];
const zoomAt = (t: number) => { let k = 0; for (const [t0, g] of ZOOMS) { const u = (t - t0) * FPS; if (u >= 0 && u < 9) k += g * Math.sin((Math.PI * u) / 9); } return 1 - k; };
export const camAt = (id: number, f: number): Cam => {
  const c0 = run(CAMS[id], f), z = zoomAt(T(f)), c = z === 1 ? c0 : { ...c0, fov: c0.fov * z }, a = kickAt2(T(f));
  if (!a) return c;
  const d: V3 = [c.look[0] - c.pos[0], c.look[1] - c.pos[1], c.look[2] - c.pos[2]];
  const L = Math.hypot(...d), h = Math.hypot(d[0], d[2]) || 1;
  const m = (3 / 640) * Math.tan((c.fov * Math.PI) / 360) * L * a;
  return { ...c, look: [c.look[0] - (d[2] / h) * m, c.look[1] + 0.6 * m, c.look[2] + (d[0] / h) * m], roll: c.roll + a * 0.004 };
};

// ---------------- lens ----------------
export type Dof = { f: number; dur?: number; cInf: number; focus?: (f: number) => V3 };
const hb = (f: number): V3 => { const t = T(f); const h = H100(t); return [h[0], 1.1, h[2]]; };
export const DOF: Dof[] = [
  { f: 0, cInf: 5, focus: (f) => [H1X(T(f)), 1.0, 0.5] }, { f: 27, cInf: 4, focus: () => [0.4, 3.0, 0] }, { f: 48, cInf: 9, focus: () => [1.4, 1.0, 0.4] }, { f: 84, cInf: 14, focus: () => [1.2, 0.35, 0.6] },
  { f: 108, cInf: 6, focus: () => [hxp, 1.2, 0.3] }, { f: 150, cInf: 14, focus: () => [hxp, 1.3, 0.3] }, { f: 186, cInf: 5, focus: () => [HX0, 1.2, -0.5] }, { f: 240, cInf: 10, focus: () => [hxp, 1.3, 0.3] },
  { f: 285, cInf: 12, focus: () => [hxp, 1.3, 0.3] }, { f: 345, cInf: 6, focus: () => [0.6, 1.2, 0] }, { f: 375, cInf: 6, focus: () => [0, 1.3, 0] }, { f: 405, cInf: 5, focus: () => [0.4, 1.2, 0] },
  { f: 435, cInf: 14, focus: () => [bx, 1.3, 0.3] }, { f: 465, cInf: 14, focus: () => [hxp, 1.35, 0.3] }, { f: 540, cInf: 9, focus: () => [hxp, 1.3, 0.3] }, { f: 570, cInf: 12, focus: () => [bx, 1.25, 0.3] },
  { f: 630, cInf: 3, focus: () => [0, 1.3, 1.4] }, { f: 690, cInf: 10, focus: () => [0.3, 2.0, 0.6] }, { f: 758, cInf: 6, focus: hb },
  { f: 810, cInf: 4, focus: () => [1.0, 1.2, 0.3] }, { f: 838, cInf: 10, focus: () => [0.4, 0.7, 0.6] }, { f: 880, cInf: 5, focus: () => [0.4, 1.0, 0.4] }, { f: 930, cInf: 8, focus: () => [0.6, 1.5, 0] },
  { f: 975, cInf: 14, focus: () => [hxp, 1.3, 0.3] }, { f: 1050, cInf: 14, focus: () => [hxp, 1.3, 0.3] },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};

/** slow motion factor for the dodge (story-time -> visual time), exposed so cast/world can slow effects */
export const slow = (t: number) => (t >= 22.8 && t < 25.8 ? 0.35 : 1);
/** glitch intensity 0..1 (rewind cuts, sequence break) */
export const glitchAt = (t: number) => {
  const pulse = (a: number, d: number) => (t >= a && t < a + d ? Math.sin(((t - a) / d) * Math.PI) : 0);
  return Math.max(pulse(3.5, 1.0), pulse(11.4, 0.18), pulse(12.4, 0.18), pulse(13.4, 0.18), pulse(14.4, 0.2), pulse(28.8, 0.8), pulse(29.5, 0.3), pulse(31.9, 0.7), pulse(32.5, 0.4));
};
/** attempt counter shown on the montage (value, visible 0..1) */
export const COUNT: [number, number, number][] = [[11.5, 12.5, 7], [12.5, 13.5, 23], [13.5, 14.5, 64]];
