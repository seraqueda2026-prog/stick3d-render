// "A plataforma": you wake in a concrete cell with a hole in the middle; a platform of food sinks floor by floor through
// the prison, the top eats everything, the low floors fight over cold scraps, silhouettes lunge at the crumbs when the
// chains creak, and waiting for leftovers is signing your own sentence. Shots are anchored on the ElevenLabs "Will"
// word timings (words.json) from the start: story time = output time (no warp).
export const FPS = 30;
export const VOICE_END = 31.36;
export const TOTAL = 1020;                      // 34.0 s: voice + 2.6 s tail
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
/** the platform: half-width PW, thickness PT, its top surface at platAt().y */
export const PW = 1.3, PT = 0.42;
export const Y = (k: number) => -k * LH;
/** the levels each shot happens on */
export const LV: Record<number, number> = { 1: 6, 2: 6, 3: 20, 4: 1, 5: 22, 6: 30, 7: 12, 8: 12, 9: 12 };
/** hero spot in his cell (level 12 / 6), at the edge of the hole */
export const HERO_AT: V3 = [-1.95, 0, 0.35];

// ---------------- shots ----------------
export type Light = "day" | "golden" | "night";
export type ShotDef = { id: number; a: number; b: number; light: Light; place: string; tau: (t: number) => number };
const S = (id: number, a: number, b: number, light: Light, place: string): ShotDef => ({ id, a, b, light, place, tau: (t) => t });
export const SHOTS: ShotDef[] = [
  S(1, 0, 108, "night", "wake"),        // 0.0-3.6  "Você acorda numa cela de concreto com um buraco no centro"
  S(2, 108, 252, "night", "descend"),   // 3.6-8.4  "e descobre que uma plataforma de comida desce de andar em andar pela prisão."
  S(3, 252, 300, "night", "below"),     // 8.4-10.0 "Nos níveis de baixo,"
  S(4, 300, 360, "golden", "feast"),    // 10.0-12.0 "quem está no topo já devorou tudo"
  S(5, 360, 474, "night", "scraps"),    // 12.0-15.8 "e só sobram restos frios disputados no desespero."
  S(6, 474, 684, "night", "chains"),    // 15.8-22.8 "Quando as correntes rangem no escuro, outros presos avançam ... parar."
  S(7, 684, 726, "night", "hunger"),    // 22.8-24.2 "Com a fome apertando"
  S(8, 726, 810, "night", "shaft"),     // 24.2-27.0 "sem saber em qual andar vai acordar amanhã,"
  S(9, 810, TOTAL, "night", "end"),     // 27.0-34.0 "você entende que esperar pelas sobras é assinar a própria sentença."
];
export const EXTRA: ShotDef[] = [];
export const ALL: ShotDef[] = [...SHOTS, ...EXTRA];
export const XFADE: Record<number, number> = { 8: 10, 9: 10 };
/** 4-frame white pop after the hook */
export const FLASHES = [252];
/** the frame fades to black at the very end (s, duration) */
export const BLACK_AT = 32.3, BLACK_DUR = 1.5;
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => {
  for (const s of SHOTS) {
    const x = XFADE[s.id];
    if (x && f >= s.a - x / 2 && f < s.a + x / 2) return [{ id: s.id - 1, alpha: 1 }, { id: s.id, alpha: (f - (s.a - x / 2) + 1) / (x + 1) }];
  }
  return [{ id: shotAt(f).id, alpha: 1 }];
};

// ---------------- beats (word onsets, s) ----------------
export const W_ACORDA = 0.32, W_BURACO = 2.56, W_PLATAFORMA = 4.76, W_DESCE = 6.08;
export const W_TOPO = 10.56, W_DEVOROU = 11.04, W_TUDO = 11.6, W_FRIOS = 13.52, W_DISPUTA = 14.04;
export const W_RANGEM = 16.88, W_ESCURO = 17.48, W_AVANCAM = 19.16, W_MIGALHAS = 20.0, W_PARAR = 22.08;
export const W_FOME = 23.12, W_QUAL = 25.04, W_ENTENDE = 27.28, W_SOBRAS = 28.68, W_ASSINAR = 29.52, W_SENTENCA = 30.6;

// ---------------- the platform per shot ----------------
export type Plat = { y: number; full: boolean; on: boolean };
export const platAt = (id: number, t: number): Plat => {
  const y0 = Y(LV[id] ?? 0);
  switch (id) {
    case 2: return { y: t < W_DESCE ? y0 + 1.2 + 2.3 * (W_DESCE - t) : y0 + 1.2 - 3.6 * (t - W_DESCE), full: true, on: true };
    case 3: return { y: y0 + 9.5 - 1.6 * (t - 8.4), full: false, on: true };
    case 4: return { y: y0, full: t < W_TUDO, on: true };
    case 5: return { y: y0 + LH * (1 - easeOut((t - 12.0) / 0.8)), full: false, on: true };
    case 6: return { y: y0 + 3.3 * (1 - clamp01((t - 15.8) / (W_PARAR - 15.8))), full: false, on: true };
    case 8: return { y: y0 - 16 - 1.6 * (t - 24.2), full: false, on: true };
    case 9: {
      const arrive = LH + 1.5;
      if (t < 29.0) return { y: y0 + arrive * (1 - easeOut((t - 27.4) / 1.6)), full: false, on: true };
      return { y: y0 - 2.4 * easeIn((t - 30.9) / 1.0) * Math.max(1, t - 30.9), full: false, on: true };
    }
    default: return { y: y0 + 40, full: true, on: false };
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

// 1: close on him waking (sitting on the floor) -> glide up and back: the cell, the hole in the middle
const S1a = (f: number) => dolly([-1.75, y(1) + 0.95, 2.6], [-2.4, y(1) + 0.78, 0.6], pushK(f, 0, 0.003), { fov: 42 });
const S1b = (f: number) => dolly([3.0, y(1) + 3.0, 3.7], [-0.5, y(1) + 0.25, -0.3], pushK(f, 42, 0.0025), { fov: 56, roll: 0.03 });
// 2: low by the hole looking up: the glowing platform comes down through the ceiling -> the shaft from above, riding down with it
const S2a = (f: number) => dolly([2.9, y(2) + 3.2, 3.4], [0, y(2) + 2.0, 0], pushK(f, 108, 0.0025), { fov: 60 });
const S2b = (f: number): Shot => { const p = platAt(2, T(f)).y; return { pos: [0.35, p + 7.5, 0.25], look: [-0.9, p - 24, -0.6], fov: 66, roll: 0.25 + 0.006 * (f - 183) }; };
// 3: a low floor, looking up the shaft: the platform far above, silhouettes waiting
const S3a = (f: number) => dolly([3.3, y(3) + 0.9, 3.2], [0, y(3) + 3.0, 0], pushK(f, 252, 0.003), { fov: 64 });
// 4: the top floor, warm: three fat prisoners around the full platform
const S4a = (f: number) => dolly([0.4, y(4) + 2.3, 3.9], [0, y(4) + 0.5, -0.6], pushK(f, 300, 0.004), { fov: 56 });
// 5: a cold low floor: the platform lands with scraps, the fight over a bone
const S5a = (f: number) => dolly([0.45, y(5) + 2.1, 3.95], [0, y(5) + 0.75, -0.3], pushK(f, 360, 0.0035), { fov: 60, roll: -0.07 });
// 6: in the dark, the chains creak (low, looking up at the sinking platform) -> wide: the silhouettes lunge
const S6a = (f: number) => dolly([2.8, y(6) + 0.9, 3.0], [-0.4, y(6) + 2.0, -0.7], pushK(f, 474, 0.0025), { fov: 56 });
const S6b = (f: number) => dolly([0.4, y(6) + 2.3, 4.0], [0, y(6) + 1.0, -0.5], pushK(f, 546, 0.0018), { fov: 62, roll: 0.06 });
// 7: close on him, hungry
const S7a = (f: number) => dolly([HERO_AT[0] + 0.45, y(7) + 1.45, HERO_AT[2] + 1.9], [HERO_AT[0], y(7) + 1.3, HERO_AT[2]], pushK(f, 684, 0.005), { fov: 40 });
// 8: the endless shaft from above his hole, sinking slowly, turning
const S8a = (f: number): Shot => { const c = y(8) + 3.2 - 0.7 * (T(f) - 24.2); return { pos: [0.3, c, 0.2], look: [-0.8, c - 30, -0.5], fov: 66, roll: -0.4 - 0.005 * (f - 726) }; };
// 9: him at the edge of the hole; the scraps come and go; push in on him as the light dies
const S9a = (f: number) => dolly([-4.1, y(9) + 1.7, 3.5], [-0.7, y(9) + 0.9, -0.2], pushK(f, 810, 0.002), { fov: 52 });
const S9b = (f: number) => dolly([-3.7, y(9) + 1.65, 3.2], [-1.3, y(9) + 0.95, -0.1], pushK(f, 885, 0.0025), { fov: 52, roll: 0.05 });

export const CAMS: Record<number, Key[]> = {
  1: [{ f: 0, s: S1a }, { f: 40, dur: 40, s: S1b }],
  2: [{ f: 108, s: S2a }, { f: 183, cut: true, s: S2b }],
  3: [{ f: 252, s: S3a }],
  4: [{ f: 300, s: S4a }],
  5: [{ f: 360, s: S5a }],
  6: [{ f: 474, s: S6a }, { f: 546, cut: true, s: S6b }],
  7: [{ f: 684, s: S7a }],
  8: [{ f: 726, s: S8a }],
  9: [{ f: 810, s: S9a }, { f: 885, dur: 40, s: S9b }],
};

/** impact kicks (s, gain): flip sign every frame, decay over 7 f */
const KICKS: [number, number][] = [[12.8, 0.45], [W_RANGEM, 0.3], [W_PARAR, 0.9], [29.0, 0.35]];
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
const plat = (id: number) => (f: number): V3 => [0, platAt(id, T(f)).y, 0];
export const DOF: Dof[] = [
  { f: 0, cInf: 12, focus: () => [-2.4, y(1) + 0.8, 0.6] },
  { f: 40, dur: 40, cInf: 2, focus: () => [-0.5, y(1), -0.3] },
  { f: 108, cInf: 3, focus: plat(2) },
  { f: 183, cInf: 0, focus: plat(2) },
  { f: 252, cInf: 3, focus: () => [-1.8, y(3) + 1.3, -1.8] },
  { f: 300, cInf: 9, focus: () => [0, y(4) + 0.9, 0] },
  { f: 360, cInf: 9, focus: () => [0, y(5) + 0.9, 0.3] },
  { f: 474, cInf: 6, focus: plat(6) },
  { f: 546, cInf: 3, focus: () => [0, y(6) + 1.2, -1.5] },
  { f: 684, cInf: 13, focus: () => [HERO_AT[0], y(7) + 1.3, HERO_AT[2]] },
  { f: 726, cInf: 0, focus: plat(8) },
  { f: 810, cInf: 6, focus: () => [HERO_AT[0], y(9) + 1.3, HERO_AT[2]] },
  { f: 885, dur: 40, cInf: 10, focus: () => [HERO_AT[0], y(9) + 1.3, HERO_AT[2]] },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};
