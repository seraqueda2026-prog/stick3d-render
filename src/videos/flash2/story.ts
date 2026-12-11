// "Velocidade Maxima / The Flash Parte 2": original 30 s short. The speedster pushes to the absolute speed limit under a sunset
// storm: blue lightning crackles round his body, the asphalt turns into a blur, the barrier breaks and he sees a sunny day that already
// passed, every step shakes the timeline (the street clock goes mad), lightning tears the sky, a time fissure opens behind him and pulls,
// he breaks free across a finish line in a flash of light and the whole street is rewritten. Shots are anchored on the ElevenLabs
// "Will" word timings (words.json): story time = output time.
export const FPS = 30;
export const VOICE_END = 27.2;
export const TOTAL = 900; // 30.0 s: voice 27.12 s + the rewrite tail
export const OUT_FRAMES = TOTAL;
export const storyF = (f: number) => f;
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 3;
export const easeIn = (u: number) => clamp01(u) ** 2;
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

// ---------------- places (same avenue as part 1: x axis, road |z| < RW, sidewalks to SW) ----------------
export const LX = 3000, LABX = -45, RW = 9, SW = 14;
export const CLK: V3 = [14, 0, -11.6];
/** compatibility with the part-1 cast helpers (unused places) */
export const CA: V3 = [24, 0, 0], FC: V3 = [83, 0, 0], CRX = 62;
/** the time fissure (hangs over the avenue behind the hero), the finish line, the stop point */
export const FIS: V3 = [160, 0, 0];
export const FINISH_X = 238;
export const STOP: V3 = [249.9, 0, 0];

// ---------------- beats (word onsets, s) ----------------
export const W = {
  VOCE: 0, ACELERA: 0.32, LIMITE: 1.2, VELOC: 1.92, RAIOS: 2.96, AZUIS: 3.4, ESTALAM: 3.92, CORPO: 4.8, CHAO: 5.68, BORRAO: 6.24,
  FORCAR: 7.28, BARREIRA: 7.92, MOSTRA: 8.48, CENAS: 8.96, DIA: 9.6, PASSOU: 10.24, MAS: 11.2, PASSO: 11.84, ABALA: 12.32, LINHA: 13.0, TEMPO: 13.28,
  RELAMPAGOS: 14.16, RASGAM: 14.88, CEU: 15.52, ENERGIA: 16.24, PUXAR: 17.12, FISSURA: 18.16, VOLTA: 19.04,
  CRUZAR: 20.08, FINAL: 20.88, CLARAO: 21.56, DESCOBRE: 22.4, MUDAR: 23.32, UNICO: 23.92, SEGUNDO: 24.32, PASSADO: 24.88, REESCREVE: 25.68, TUDO: 26.56,
};
/** compatibility exports of part 1 (not used by this story) */
export const T_RUN = 99, T_CLASH = 99;

// ---------------- shots ----------------
export type Light = "day" | "golden" | "night";
export type ShotDef = { id: number; a: number; b: number; light: Light; place: string; tau: (t: number) => number };
const S = (id: number, a: number, b: number, place = "storm", light: Light = "golden"): ShotDef => ({ id, a, b, light, place, tau: (t) => t });
export const SHOTS: ShotDef[] = [
  S(1, 0, 42), S(2, 42, 86), S(3, 86, 128), S(4, 128, 160), S(5, 160, 212), S(6, 212, 252),
  S(7, 252, 300, "past", "day"), S(8, 300, 336, "past", "day"),
  S(9, 336, 376), S(10, 376, 414), S(11, 414, 470), S(12, 470, 530), S(13, 530, 596),
  S(14, 596, 640), S(15, 640, 668), S(16, 668, 760, "final"), S(17, 760, 830, "final"), S(18, 830, TOTAL, "final"),
];
export const ALL: ShotDef[] = SHOTS;
export const XFADE: Record<number, number> = {};
export const FLASHES: number[] = [];
export const BLACK_AT = 99, BLACK_DUR = 0.5;
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => [{ id: shotAt(f).id, alpha: 1 }];

/** lightning strikes in the sky (frame of the main stroke): each pulses the sky + the world light for ~9 frames */
export const STRIKES: number[] = [96, 238, 426, 441, 455, 466, 548, 586];
const PULSE = [0.3, 1, 0.5, 0.14, 0.75, 0.45, 0.22, 0.1, 0.04];
export const strikeAt = (f: number) => { let m = 0; for (const s of STRIKES) { const k = Math.round(f) - (s - 1); if (k >= 0 && k < PULSE.length) m = Math.max(m, PULSE[k]); } return m; };
export const STRIKE = STRIKES[0];
/** the crossing flash (frame), max overlay 0.42 so the hero never washes out */
export const CROSS_F = 641;
export const crossFlash = (f: number) => { const u = f - CROSS_F; return u < -2 ? 0 : u < 0 ? 0.18 * (u + 3) : 0.42 * Math.exp(-u / 4.5); };
/** the rewrite of the present: 0 = storm, 1 = sunny new present (sky, light, people) */
export const rwAt = (t: number) => smooth((t - 22.5) / 3.6);
/** fissure size 0..1 (opens with "energia", full on "fissura", collapses with the flash) */
export const fisAt = (t: number) => smooth((t - 15.7) / 2.3) * (1 - smooth((t - 21.3) / 0.5));
/** pull of the fissure on the hero 0..1 */
export const pullAt = (t: number) => smooth((t - 16.1) / 1.2) * (1 - smooth((t - 19.75) / 0.3));

// ---------------- hero paths (each segment is its own stretch of the avenue; cuts hide the jumps) ----------------
/** A (0-8.4): the sprint at the limit, 22 m/s along z = -2 */
export const runA = (t: number): V3 => [-125 + 22 * t, 0, -2];
/** P (8.4-11.2): the past, seen in slow motion (5 m/s) on the sunny avenue */
export const runP = (t: number): V3 => [118 + 5 * (t - 8.4), 0, -1.5];
/** S (11.2-13.8): steps that shake the timeline, past the street clock */
export const runS = (t: number): V3 => [-6 + 9 * (t - 11.2), 0, -5.2];
/** B (13.8-22.3): runs into the storm, is held by the fissure (treadmill), breaks free, crosses the line and brakes */
export const runB = (t: number): V3 => {
  if (t < 15.9) return [181 - 22 * (15.9 - t), 0, 0];
  if (t < 19.9) return [181 - 0.8 * smooth((t - 15.9) / 3.0) + 0.12 * Math.sin(t * 23) * pullAt(t), 0, 0];
  const u = t - 19.9, x0 = 180.2;
  if (u < 1.45) return [x0 + 41 * u * smooth(u / 0.12 + 0.5), 0, 0];
  return [x0 + 41 * 1.45 + 41 * 0.25 * (1 - Math.exp(-(u - 1.45) / 0.25)), 0, 0];
};
export const heroPos = (t: number): V3 => (t < 8.4 ? runA(t) : t < 11.2 ? runP(t) : t < 13.8 ? runS(t) : t < 22.3 ? runB(t) : STOP);
/** forward lean of the runner (rad, 0..0.45) */
export const leanAt = (t: number) => (t < 8.4 ? 0.22 + 0.14 * smooth((t - 6.9) / 0.6) : t < 11.2 ? 0.12 : t < 13.8 ? 0.2 : t < 22.3 ? 0.2 + 0.2 * pullAt(t) - 0.18 * smooth((t - 21.4) / 0.6) : 0);
/** ground blur (asphalt stretched along the run) 0..1 */
export const blurAt = (id: number, t: number) => (id === 5 ? 1 : id <= 6 ? 0.55 : id === 14 || id === 15 ? 0.6 : id === 9 ? 0.25 : 0);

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
const U = (f: number, a: number, b: number) => clamp01((f - a) / (b - a));

// 1 (0-1.4 s) HOOK: tracking close-up beside the sprinting face, blue sparks, the city streaming behind
const C1 = (f: number) => { const h = runA(T(f)), u = U(f, 0, 42); return { pos: [h[0] + 0.9 - 0.3 * u, 1.5 + 0.05 * u, -2 + 2.5 - 0.5 * u] as V3, look: [h[0] + 0.35, 1.42, -2] as V3, fov: 38 - 4 * u, roll: -0.05 + 0.03 * u }; };
// 2 (1.4-2.9 s): low front camera, he charges at the lens and gains on it
const C2 = (f: number) => { const h = runA(T(f)), u = U(f, 42, 86); return { pos: [h[0] + 10 - 6.5 * glide(u), 0.55 + 0.25 * u, -2.6 + 0.3 * u] as V3, look: [h[0], 1.05, -2] as V3, fov: 50 - 6 * u, roll: 0.06 - 0.08 * u }; };
// 3 (2.9-4.3 s): 3/4 orbit round the runner while the blue bolts crackle
const C3 = (f: number) => { const h = runA(T(f)), u = U(f, 86, 128), a = 0.95 - 0.75 * glide(u); return { pos: [h[0] + 3.4 * Math.cos(a), 1.75 - 0.3 * u, -2 + 3.4 * Math.sin(a)] as V3, look: [h[0] + 0.3, 1.15, -2] as V3, fov: 46, roll: -0.04 + 0.07 * u }; };
// 4 (4.3-5.3 s): close-up from below, face in the storm light, arcs on the skin
const C4 = (f: number) => { const h = runA(T(f)), u = U(f, 128, 160); return { pos: [h[0] + 1.9 - 0.25 * u, 1.05, -2 + 0.75 + 0.1 * u] as V3, look: [h[0] + 0.1, 1.5, -2] as V3, fov: 34 - 3 * u, roll: 0.05 }; };
// 5 (5.3-7.1 s): ground-level camera chasing the feet, the asphalt turns into a blur
const C5 = (f: number) => { const h = runA(T(f)), u = U(f, 160, 212); return { pos: [h[0] - 3.2 + 0.6 * u, 0.35 + 0.1 * u, -2 + 1.2] as V3, look: [h[0] + 3, 0.7, -2.15] as V3, fov: 62, roll: -0.06 + 0.04 * u }; };
// 6 (7.1-8.4 s): front 3/4, leaning into the barrier: the vapour cone forms and breaks
const C6 = (f: number) => { const h = runA(T(f)), u = U(f, 212, 252); return { pos: [h[0] + 4.6 - 1.2 * u, 1.25, -2 + 2.1 - 0.3 * u] as V3, look: [h[0] + 0.6, 1.25, -2] as V3, fov: 46 - 5 * u, roll: 0.05 - 0.09 * u }; };
// 7 (8.4-10 s) PAST: crane down over the sunny avenue of a day that already passed
const C7 = (f: number) => { const h = runP(T(f)), u = glide(U(f, 252, 300)); return { pos: [h[0] - 7 + 2 * u, 7.5 - 4.2 * u, 9.5 - 2 * u] as V3, look: [h[0] + 2.5, 1.2, -2.5] as V3, fov: 52, roll: 0.03 }; };
// 8 (10-11.2 s) PAST: slow-motion profile, he passes the girl with the red balloon and looks at her
const C8 = (f: number) => { const h = runP(T(f)), u = U(f, 300, 336); return { pos: [h[0] + 0.5 + 0.3 * u, 1.45, -1.5 + 4.4 - 0.4 * u] as V3, look: [h[0] + 0.25, 1.2, -1.9] as V3, fov: 42 - 3 * u, roll: -0.03 }; };
// 9 (11.2-12.5 s): low side camera on the stamping feet: blue cracks and rings at every step
const C9 = (f: number) => { const h = runS(T(f)), u = U(f, 336, 376); return { pos: [h[0] + 0.9, 0.42 + 0.1 * u, -5.2 + 2.7] as V3, look: [h[0] + 0.5, 0.55, -5.2] as V3, fov: 46, roll: 0.05 }; };
// 10 (12.5-13.8 s): the street clock goes mad (hands spinning both ways, the glass cracks), he streaks past in front
const C10 = (f: number) => dolly([CLK[0] - 1.4, 2.6, CLK[2] + 13.6], [CLK[0], 3.6, CLK[2]], pushK(f, 376, 0.012), { fov: 30, roll: 0.07 * Math.sin((f - 376) * 0.05) });
// 11 (13.8-15.7 s): wide low angle into the storm: lightning tears the sky over the avenue, he runs into it
const C11 = (f: number) => { const u = U(f, 414, 470); return { pos: [122 + 6 * u, 1.0 + 0.6 * u, 5.2] as V3, look: [182, 15 - 3 * u, -1] as V3, fov: 64 - 4 * u, roll: -0.06 + 0.03 * u }; };
// 12 (15.7-17.7 s): side view: running in place, the fissure opens behind him and pulls
const C12 = (f: number) => { const u = U(f, 470, 530); return { pos: [187.5 - 1.5 * u, 0.95 + 0.25 * u, 3.0 + 0.3 * u] as V3, look: [174, 1.7 + 0.5 * u, -1.65] as V3, fov: 62, roll: 0.04 }; };
// 13 (17.7-19.9 s): the reveal from the front, a vertigo dolly (camera backs off, lens tightens): the fissure looms
const C13 = (f: number) => { const u = glide(U(f, 530, 596)), d = 9 + 9 * u, fov = 2 * Math.atan((9 * Math.tan((64 * Math.PI) / 360)) / d) * (180 / Math.PI); return { pos: [181 + d, 1.6 + 0.6 * u, 1.4] as V3, look: [172, 3.4, 0] as V3, fov, roll: -0.05 }; };
// 14 (19.9-21.3 s): low at the finish line looking back: he breaks free and charges at the arch
const C14 = (f: number) => { const u = U(f, 596, 640), h = runB(T(f)); return { pos: [Math.min(h[0] + 7.5, FINISH_X + 4), 0.6 + 0.2 * u, 2.3] as V3, look: [h[0] - 4, 1.3, -0.3] as V3, fov: 50 - 4 * u, roll: 0.05 }; };
// 15 (21.3-22.3 s): profile under the arch: he crosses the line in a flash of light
const C15 = (f: number) => { const h = runB(T(f)); return { pos: [h[0] - 1.2, 1.2, 7.2] as V3, look: [h[0] + 0.3, 1.25, 0] as V3, fov: 48, roll: -0.04 }; };
// 16 (22.3-25.3 s): he brakes and turns: the second hand jumps back one tick and the storm starts to rewrite into a sunny day
const C16 = (f: number) => dolly([STOP[0] + 4.2, 1.55, 2.6], [STOP[0], 1.55, 0], pushK(f, 668, 0.0035), { fov: 44, roll: 0.03 * Math.sin((f - 668) * 0.02) });
// 17 (25.3-27.7 s): reaction close-up as the light wave passes and the new present settles
const C17 = (f: number) => { const u = U(f, 760, 830); return dolly([STOP[0] + 2.3 + 0.3 * u, 1.6, -0.9 + 1.6 * u], [STOP[0], 1.55, 0], pushK(f, 760, 0.002), { fov: 34, roll: -0.03 + 0.05 * u }); };
// 18 (27.7-30 s): crane up and back over the rewritten avenue, hero centred and readable
const C18 = (f: number) => { const u = glide(U(f, 830, 900)); return { pos: [STOP[0] + 4.6 + 3 * u, 1.9 + 2.8 * u, 2.6 + 1.3 * u] as V3, look: [STOP[0] - 1, 1.5 - 0.2 * u, -0.3] as V3, fov: 50, roll: 0.02 }; };

export const CAMS: Record<number, Key[]> = {
  1: [{ f: 0, s: C1 }], 2: [{ f: 42, s: C2 }], 3: [{ f: 86, s: C3 }], 4: [{ f: 128, s: C4 }], 5: [{ f: 160, s: C5 }], 6: [{ f: 212, s: C6 }],
  7: [{ f: 252, s: C7 }], 8: [{ f: 300, s: C8 }], 9: [{ f: 336, s: C9 }], 10: [{ f: 376, s: C10 }], 11: [{ f: 414, s: C11 }], 12: [{ f: 470, s: C12 }],
  13: [{ f: 530, s: C13 }], 14: [{ f: 596, s: C14 }], 15: [{ f: 640, s: C15 }], 16: [{ f: 668, s: C16 }], 17: [{ f: 760, s: C17 }], 18: [{ f: 830, s: C18 }],
};

/** impact kicks (s, gain): flip sign every frame, decay over 7 f */
const KICKS: [number, number][] = [[0.0, 0.5], [W.RAIOS, 0.6], [W.ESTALAM, 0.5], [W.BARREIRA + 0.3, 1.3], [W.RELAMPAGOS, 0.9], [14.7, 0.6], [15.17, 0.7], [15.53, 0.6], [W.FISSURA, 0.8], [19.53, 0.6], [W.CRUZAR, 0.6], [21.36, 1.5], [W.SEGUNDO, 0.5], [W.REESCREVE, 0.4]];
for (let t = 11.3; t < 12.5; t += 0.2) KICKS.push([t, 0.35]); // every step shakes the timeline
for (let t = 16.3; t < 19.9; t += 0.45) KICKS.push([t, 0.18]); // the fissure rumbles
export const kickAt2 = (t: number) => {
  let a = 0;
  for (const [t0, g] of KICKS) {
    const n = Math.floor((t - t0) * FPS + 1e-6);
    if (n >= 0 && n < 7) a += g * (n % 2 ? -1 : 1) * (1 - n / 7) ** 1.5;
  }
  return a;
};
/** quick zoom-in on a beat (fov multiplier) */
const ZOOMS: [number, number][] = [[W.RAIOS, 0.06], [W.BARREIRA + 0.3, 0.1], [W.FISSURA, 0.08], [21.36, 0.1], [W.SEGUNDO, 0.06]];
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
const hf = (f: number, y = 1.45): V3 => { const h = heroPos(T(f)); return [h[0], y, h[2]]; };
export const DOF: Dof[] = [
  { f: 0, cInf: 13, focus: (f) => hf(f, 1.5) }, { f: 42, cInf: 7, focus: (f) => hf(f, 1.2) }, { f: 86, cInf: 6, focus: (f) => hf(f, 1.2) }, { f: 128, cInf: 13, focus: (f) => hf(f, 1.55) },
  { f: 160, cInf: 9, focus: (f) => hf(f, 0.4) }, { f: 212, cInf: 8, focus: (f) => hf(f, 1.3) }, { f: 252, cInf: 0 }, { f: 300, cInf: 10, focus: (f) => hf(f, 1.4) },
  { f: 336, cInf: 9, focus: (f) => hf(f, 0.5) }, { f: 376, cInf: 7, focus: () => [CLK[0], 3.9, CLK[2]] }, { f: 414, cInf: 0 }, { f: 470, cInf: 4, focus: (f) => hf(f, 1.3) },
  { f: 530, cInf: 3, focus: (f) => hf(f, 1.3) }, { f: 596, cInf: 6, focus: (f) => hf(f, 1.3) }, { f: 640, cInf: 5, focus: (f) => hf(f, 1.3) },
  { f: 668, cInf: 9, focus: () => [STOP[0], 1.55, 0] }, { f: 760, cInf: 13, focus: () => [STOP[0], 1.6, 0] }, { f: 830, cInf: 3, focus: () => [STOP[0], 1.3, 0] },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};

/** the "memory" look of the past (sepia + electric rim), 0..1 */
export const pastAt = (t: number) => smooth((t - 8.3) / 0.25) * (1 - smooth((t - 11.12) / 0.15));
export const freezeAt = (_t: number) => 0;
export const slowAt = (_t: number) => 0;

/** blue ribbons laid on the asphalt behind the runner */
const BLUE: V3 = [0.1, 0.4, 1.25], CYAN: V3 = [0.12, 0.6, 1.1];
export const TRAILS_DEF: { fn: (t: number) => V3; t0: number; t1: number; life: number; rgb: V3; w: number }[] = [
  { fn: runA, t0: 0, t1: 8.4, life: 1.2, rgb: BLUE, w: 0.6 },
  { fn: runP, t0: 8.4, t1: 11.2, life: 1.0, rgb: CYAN, w: 0.45 },
  { fn: runS, t0: 11.2, t1: 13.8, life: 1.2, rgb: BLUE, w: 0.55 },
  { fn: runB, t0: 13.8, t1: 22.3, life: 1.2, rgb: BLUE, w: 0.6 },
];
// part-1 compatibility (cast helpers reference these names)
export const heroRing = runA, RUN1 = runA, ZIG = runA;
export const orbit = (t: number, _w: 0 | 1) => runA(t);
export const charge = (t: number, _w: 0 | 1) => runA(t);
export const VIL: V3 = [0, 0, 0], HER: V3 = [0, 0, 0];
