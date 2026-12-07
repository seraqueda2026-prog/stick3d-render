// "A descida": same vertical prison as "A plataforma". Tired of the top wasting food while the low floors starve, the
// hero rides the platform down to the bottom holding one intact plate, fends off hungry prisoners at every stop and
// hands it to the starving man at the very bottom: the platform (the system) cracks. Shots are anchored on the
// ElevenLabs "Will" word timings (words.json): story time = output time (no warp).
export const FPS = 30;
export const VOICE_END = 33.84;
export const TOTAL = 1095;                      // 36.5 s: voice + 2.66 s tail
export const OUT_FRAMES = TOTAL;
export const storyF = (f: number) => f;
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 3;
export const easeIn = (u: number) => clamp01(u) ** 2;

// ---------------- the prison: a vertical stack of identical concrete cells ----------------
/** floor k sits at y = -k * LH; slab SLAB thick; room half-width RW; central square hole half-width HOLE */
export const LH = 4.6, SLAB = 0.6, RH = LH - SLAB, RW = 4.2, HOLE = 1.5, LEVELS = 36;
/** the bottom level: its hole is filled, the platform lands on it */
export const BOT = LEVELS - 1;
/** the platform: half-width PW, thickness PT, its top surface at platAt().y */
export const PW = 1.3, PT = 0.42;
export const Y = (k: number) => -k * LH;
/** the levels each shot happens on */
export const LV: Record<number, number> = { 1: 10, 2: 1, 3: 10, 4: 26, 5: 12, 6: 15, 7: 17, 8: 22, 9: 28, 10: BOT, 11: BOT, 12: BOT };
/** hero spot in his cell (level 10), at the edge of the hole */
export const HERO_AT: V3 = [-1.95, 0, 0.35];
/** the starving man's corner at the bottom */
export const MAGRO_AT: V3 = [-3.0, 0, -1.6];

// ---------------- shots ----------------
export type Light = "day" | "golden" | "night";
export type ShotDef = { id: number; a: number; b: number; light: Light; place: string; tau: (t: number) => number };
const S = (id: number, a: number, b: number, light: Light, place: string): ShotDef => ({ id, a, b, light, place, tau: (t) => t });
export const SHOTS: ShotDef[] = [
  S(1, 0, 98, "night", "starve"),      // 0.0-3.3   "Cansado de ver os andares de baixo morrerem de fome"
  S(2, 98, 172, "golden", "waste"),    // 3.3-5.7   "enquanto o topo desperdiça comida,"
  S(3, 172, 290, "night", "board"),    // 5.7-9.7   "você decide descer junto com a plataforma até o fundo."
  S(4, 290, 340, "night", "tower"),    // 9.7-11.3  "Naquela torre vertical,"
  S(5, 340, 422, "night", "plate"),    // 11.3-14.1 "levar um prato intacto até o último nível"
  S(6, 422, 546, "night", "guard"),    // 14.1-18.2 "exige proteger a comida contra quem tenta devorá-la no caminho."
  S(7, 546, 630, "night", "cling"),    // 18.2-21.0 "Você se agarra à plataforma enquanto ela desce,"
  S(8, 630, 676, "night", "stop1"),    // 21.0-22.5 "enfrentando presos famintos"
  S(9, 676, 720, "night", "stop2"),    // 22.5-24.0 "a cada parada."
  S(10, 720, 800, "night", "bottom"),  // 24.0-26.7 "Quando a descida termina no fundo escuro,"
  S(11, 800, 925, "night", "give"),    // 26.7-30.8 "você entrega o último prato intacto a quem nunca recebe nada"
  S(12, 925, TOTAL, "night", "broken"),// 30.8-36.5 "e prova que o sistema pode ser quebrado."
];
export const EXTRA: ShotDef[] = [];
export const ALL: ShotDef[] = [...SHOTS, ...EXTRA];
export const XFADE: Record<number, number> = { 4: 10, 10: 10 };
/** 4-frame white pop after the hook */
export const FLASHES = [172];
/** the frame fades to black at the very end (s, duration) */
export const BLACK_AT = 35.0, BLACK_DUR = 1.3;
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => {
  for (const s of SHOTS) {
    const x = XFADE[s.id];
    if (x && f >= s.a - x / 2 && f < s.a + x / 2) return [{ id: s.id - 1, alpha: 1 }, { id: s.id, alpha: (f - (s.a - x / 2) + 1) / (x + 1) }];
  }
  return [{ id: shotAt(f).id, alpha: 1 }];
};

// ---------------- beats (word onsets, s) ----------------
export const W_CANSADO = 0.0, W_BAIXO = 1.6, W_FOME = 2.88, W_TOPO = 3.84, W_DESPERDICA = 4.28, W_COMIDA = 5.0;
export const W_DECIDE = 6.0, W_DESCER = 6.4, W_PLATAFORMA = 7.52, W_FUNDO = 8.88;
export const W_TORRE = 10.16, W_PRATO = 11.76, W_INTACTO = 12.16, W_ULTIMO = 13.12;
export const W_PROTEGER = 14.56, W_TENTA = 16.32, W_DEVORA = 16.64, W_CAMINHO = 17.47;
export const W_AGARRA = 18.56, W_DESCE = 20.32, W_PRESOS = 21.6, W_FAMINTOS = 22.0, W_PARADA = 23.2;
export const W_TERMINA = 24.8, W_ESCURO = 25.96, W_ENTREGA = 26.96, W_INTACTO2 = 28.36, W_NUNCA = 29.44, W_NADA = 30.32;
export const W_PROVA = 31.24, W_SISTEMA = 31.88, W_QUEBRADO = 33.04;

// ---------------- the platform per shot ----------------
/** y = top surface; full = feast on it (else scraps); glow 0..1 = the lit frame under it; broken = cracked */
export type Plat = { y: number; full: boolean; on: boolean; glow: number; broken: boolean };
const P = (y: number, full = false, glow = 1, broken = false): Plat => ({ y, full, on: true, glow, broken });
export const platAt = (id: number, t: number): Plat => {
  const y0 = Y(LV[id] ?? 0);
  switch (id) {
    case 2: return P(y0, true);
    case 3: // comes down to his floor, he steps on, it sinks on
      if (t < W_DESCER) return P(y0 + LH * (1 - easeOut((t - 5.73) / 0.67)));
      return P(t < 7.3 ? y0 : y0 - 2.6 * (t - 7.3) ** 1.25);
    case 4: return P(Y(21) - 2.6 * (t - 9.67));
    case 5: return P(Y(12) - 1.2 * (t - 11.33));
    case 6: return P(y0 + 2.2 * (1 - easeOut((t - 14.07) / 0.45)));
    case 7: return P(Y(17) - 5.0 * (t - 18.2));
    case 8: return P(y0 + 4.0 * (1 - easeOut((t - 21.0) / 0.6)));
    case 9: return P(y0 + 4.0 * (1 - easeOut((t - 22.53) / 0.67)) - (t > 23.55 ? 1.6 * (t - 23.55) ** 2 : 0));
    case 10: { const u = clamp01((t - 24.0) / 0.8); return P(y0 + PT + 7.0 * (1 - u * u), false, 1); }
    case 11: return P(y0 + PT, false, 0.9);
    case 12: return P(y0 + PT, false, t < W_QUEBRADO ? 0.9 : Math.max(0, 1 - (t - W_QUEBRADO) / 0.25) * 0.9, t >= W_QUEBRADO - 0.03);
    default: return { y: y0 + 40, full: true, on: false, glow: 0, broken: false };
  }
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
const y = (id: number) => Y(LV[id]);
const py = (id: number, f: number) => platAt(id, T(f)).y;

// 1: close on him at the edge of the hole, looking down -> glide over the hole: the shaft, eyes in the dark below
const S1a = (f: number) => dolly([-0.6, y(1) + 1.75, 3.3], [-1.95, y(1) + 1.25, 0.35], pushK(f, 0, 0.003), { fov: 46 });
const S1b = (f: number): Shot => ({ pos: [0.45, y(1) + 2.9 - 0.004 * (f - 45), 0.8], look: [-0.25, y(1) - 26, -0.35], fov: 62, roll: 0.2 + 0.004 * (f - 45) });
// 2: the top floor, warm: two stout prisoners around the full platform, one tosses food into the hole
const S2a = (f: number) => dolly([0.5, y(2) + 2.3, 3.9], [0, y(2) + 0.6, -0.6], pushK(f, 98, 0.004), { fov: 56 });
// 3: his cell: the platform comes down, he steps on -> the camera drops into the hole and rides down with him
const S3a = (f: number) => dolly([1.3, y(3) + 2.1, 3.0], [-1.1, y(3) + 1.0, 0.1], pushK(f, 172, 0.003), { fov: 56 });
const S3b = (f: number): Shot => { const p = py(3, f); return { pos: [0.55, Math.min(y(3) + 3.0, p + 3.0), 1.0], look: [-0.45, p + 0.7, -0.15], fov: 58, roll: 0.05 }; };
// 4: the tower from far below: floors and lamps stacked up to the light of the platform
const S4a = (f: number): Shot => ({ pos: [0.6, y(4) + 1.0, 0.7], look: [-0.35, y(4) + 40, -0.45], fov: 66, roll: -0.3 - 0.006 * (f - 290) });
// 5: close on him riding the platform with the intact plate, the floors sliding up behind
const S5a = (f: number): Shot => { const p = py(5, f), k = pushK(f, 340, 0.004); return dolly([0.85, p + 1.95, 1.45], [-0.45, p + 1.55, -0.2], k, { fov: 46, roll: 0.04 }); };
// 6: a stop: wide, hungry prisoners close in from the cell, he lifts the plate out of reach
const S6a = (f: number) => dolly([0.4, y(6) + 2.6, 4.0], [0, y(6) + 1.1, -0.6], pushK(f, 422, 0.0022), { fov: 62 });
// 7: clinging to the chain while it drops fast: the camera rides in the hole, slabs whip past
const S7a = (f: number): Shot => { const p = py(7, f), s = Math.sin(T(f) * 2.3); return { pos: [1.1, p + 1.7, 1.25], look: [-0.5, p + 1.1 + 0.05 * s, -0.6], fov: 62, roll: 0.09 + 0.03 * s }; };
// 8: stop one: the platform slams into a floor, two prisoners lunge
const S8a = (f: number) => dolly([-0.4, y(8) + 1.9, 3.5], [0, y(8) + 1.0, -0.3], pushK(f, 630, 0.003), { fov: 56, roll: 0.05 });
// 9: stop two, another floor, the other side
const S9a = (f: number) => dolly([3.0, y(9) + 1.5, 0.9], [-0.3, y(9) + 1.2, -0.3], pushK(f, 676, 0.003), { fov: 56, roll: -0.06 });
// 10: the bottom: low in the dark cell, the platform comes down and lands
const S10a = (f: number) => dolly([3.0, y(10) + 0.8, 1.1], [0, y(10) + 1.9, 0], pushK(f, 720, 0.0025), { fov: 60 });
// 11: he carries the plate to the starving man in the corner
const S11a = (f: number) => dolly([0.2, y(11) + 1.5, 2.9], [-2.0, y(11) + 1.0, -1.6], pushK(f, 800, 0.0022), { fov: 52 });
// 12: wide on the two of them and the platform; it cracks on "quebrado"; slow push as the light dies
const S12a = (f: number) => dolly([1.6, y(12) + 1.5, 3.2], [-1.0, y(12) + 0.8, -1.0], pushK(f, 925, 0.0018), { fov: 58 });

export const CAMS: Record<number, Key[]> = {
  1: [{ f: 0, s: S1a }, { f: 45, dur: 40, s: S1b }],
  2: [{ f: 98, s: S2a }],
  3: [{ f: 172, s: S3a }, { f: 222, dur: 36, s: S3b }],
  4: [{ f: 290, s: S4a }],
  5: [{ f: 340, s: S5a }],
  6: [{ f: 422, s: S6a }],
  7: [{ f: 546, s: S7a }],
  8: [{ f: 630, s: S8a }],
  9: [{ f: 676, s: S9a }],
  10: [{ f: 720, s: S10a }],
  11: [{ f: 800, s: S11a }],
  12: [{ f: 925, s: S12a }],
};

/** impact kicks (s, gain): flip sign every frame, decay over 7 f */
const KICKS: [number, number][] = [[6.5, 0.3], [W_DEVORA, 0.35], [W_AGARRA, 0.3], [W_PRESOS, 0.8], [W_PARADA, 0.8], [W_TERMINA, 1.0], [W_QUEBRADO, 1.0]];
export const kickAt2 = (t: number) => {
  let a = 0;
  for (const [t0, g] of KICKS) {
    const n = Math.floor((t - t0) * FPS + 1e-6);
    if (n >= 0 && n < 7) a += g * (n % 2 ? -1 : 1) * (1 - n / 7) ** 1.5;
  }
  return a;
};
export const camAt = (id: number, f: number): Cam => {
  const c = run(CAMS[id], f), a = kickAt2(T(f));
  if (!a) return c;
  const d: V3 = [c.look[0] - c.pos[0], c.look[1] - c.pos[1], c.look[2] - c.pos[2]];
  const L = Math.hypot(...d), h = Math.hypot(d[0], d[2]) || 1;
  const m = (3 / 640) * Math.tan((c.fov * Math.PI) / 360) * L * a;
  return { ...c, look: [c.look[0] - (d[2] / h) * m, c.look[1] + 0.6 * m, c.look[2] + (d[0] / h) * m], roll: c.roll + a * 0.004 };
};

// ---------------- lens ----------------
export type Dof = { f: number; dur?: number; cInf: number; focus?: (f: number) => V3 };
const onPlat = (id: number, x = 0, z = 0, dy = 1.2) => (f: number): V3 => [x, py(id, f) + dy, z];
export const DOF: Dof[] = [
  { f: 0, cInf: 12, focus: () => [-1.95, y(1) + 1.6, 0.35] },
  { f: 45, dur: 40, cInf: 0 },
  { f: 98, cInf: 9, focus: () => [0, y(2) + 0.9, -0.6] },
  { f: 172, cInf: 6, focus: () => [-1.2, y(3) + 1.4, 0.2] },
  { f: 222, dur: 36, cInf: 6, focus: onPlat(3, -0.45, -0.15) },
  { f: 290, cInf: 0 },
  { f: 340, cInf: 13, focus: onPlat(5, -0.45, -0.2, 1.4) },
  { f: 422, cInf: 6, focus: () => [0, y(6) + 1.3, 0] },
  { f: 546, cInf: 11, focus: onPlat(7, -0.55, -0.65) },
  { f: 630, cInf: 7, focus: () => [0, y(8) + 1.3, 0] },
  { f: 676, cInf: 8, focus: () => [0, y(9) + 1.3, 0] },
  { f: 720, cInf: 5, focus: () => [0, y(10) + 1.0, 0] },
  { f: 800, cInf: 9, focus: () => [-2.3, y(11) + 1.3, -1.6] },
  { f: 925, cInf: 6, focus: () => [-1.7, y(12) + 1.2, -1.6] },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};
