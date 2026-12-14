// "O porteiro": 39 s short. Everyone carries a golden number over the head: the fortune they will have in ten years.
// Lobby (porter 4M, boss 12k, a stranger's note -> 9M), the hero gets the rule, the glass corridor of numbers,
// the colleague 800k -> 30M, the mirror (R$ 200), the greedy demand, both numbers crash, the porter has none either.
// Shots are anchored on the ElevenLabs "Will" word timings (words.json, time-compressed take): story time = output time.
export const FPS = 30;
export const TOTAL = 1170; // 39.0 s: voice 38.4 s + tail
import { WARP } from "./warp";
export const OUT_FRAMES = TOTAL;
export const storyF = (f: number) => WARP[Math.min(Math.max(0, Math.round(f)), WARP.length - 1)];
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 3;
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const lerp3 = (a: V3, b: V3, u: number): V3 => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
export const T = (f: number) => f / FPS;
const Ut = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));

// ---------------- places (x offsets of the sets) ----------------
export type Place = "lobby" | "office" | "bath";
export const XO = 40, XB = 80;                 // office corridor / bathroom set origins
export const PORT: V3 = [0, 0, -2.5];          // porter behind the lobby counter
export const HERO_L: V3 = [0, 0, 3.0];         // hero in the lobby
export const DESK: V3 = [XO + 12, 0, -1.0];    // colleague seated at his desk
export const HERO_D: V3 = [XO + 12.1, 0, 0.5]; // hero standing at the desk
export const XH = 20;                           // dark hallway (shots 12-13)
export const PORT_C: V3 = [XH, 0, -2.6];       // porter in the dark hallway
export const HERO_C: V3 = [XH + 0.25, 0, 0.9];
export const MIRROR_Z = -2.0;
export const HERO_B: V3 = [XB - 0.25, 0, -0.85];
export const REFL_B: V3 = [XB - 0.25, 0, 2 * MIRROR_Z + 0.85]; // reflection behind the glass

// ---------------- beats (word onsets, s) ----------------
export const W = {
  MILHOES4: 2.36, CHEFE: 3.18, MIL12: 4.37, DESC: 5.25, BILHETE: 6.37, SOBE: 8.2, NOVE: 8.7, VOCE: 9.81, REGRA: 10.4,
  MUDA: 14.26, COLEGA: 16.59, OITOC: 17.62, IDEIA: 19.6, DISPARA: 20.69, TRINTA: 21.47, FELIZ: 22.61, ESPELHO: 24.12, DUZ: 24.88,
  ENTAO: 26.06, EXIGE: 26.38, DESPENCA: 28.96, ZERO: 31.06, PORT: 31.75, NADA: 35.42, SORRI: 36.14, EU: 36.9, END: 38.27, BLACK: 38.3,
};

// ---------------- shots ----------------
export type Light = "day" | "golden" | "night";
export type ShotDef = { id: number; a: number; b: number; light: Light; place: Place };
const fr = (s: number) => Math.round(s * FPS);
const S = (id: number, a: number, b: number, place: Place): ShotDef => ({ id, a: fr(a), b: fr(b), light: "day", place });
export const SHOTS: ShotDef[] = [
  S(1, 0, 3.18, "lobby"), S(2, 3.18, 5.24, "lobby"), S(3, 5.24, 7.55, "lobby"), S(4, 7.55, 9.8, "lobby"), S(5, 9.8, 14.26, "lobby"),
  S(6, 14.26, 16.59, "office"), S(7, 16.59, 20.07, "office"), S(8, 20.07, 22.6, "office"), S(9, 22.6, 26.06, "bath"),
  S(10, 26.06, 28.35, "office"), S(11, 28.35, 31.75, "office"), S(12, 31.75, 36.14, "office"), { id: 13, a: fr(36.14), b: TOTAL, light: "day", place: "office" },
];
export const ALL: ShotDef[] = SHOTS;
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => [{ id: shotAt(f).id, alpha: 1 }];
/** black frame after the last word (hard cut) */
export const blackAt = (f: number) => T(f) >= W.BLACK;

// ---------------- moving people ----------------
/** the boss walks out of the elevator toward the lobby */
export const bossAt = (t: number): V3 => [3.2 - 0.6 * Ut(t, 3.4, 5.3), 0, lerp(-5.0, -3.0, Ut(t, 3.4, 5.3))];
/** the stranger: at the counter, then walks off toward the revolving door (screen left) */
export const strangerAt = (t: number): V3 => (t < 7.3 ? [-0.3, 0, -0.35] : [lerp(-0.3, -5.5, Ut(t, 7.3, 9.8)), 0, lerp(-0.35, -3.6, Ut(t, 7.3, 9.8))]);
/** hero walking down the glass corridor (S6) */
export const heroCorr = (t: number): V3 => [XO - 3.4 + 2.3 * (t - 14.26), 0, 0.4];

// ---------------- camera ----------------
export type Cam = { pos: V3; look: V3; fov: number; roll: number };
export const glide = (u: number) => { const x = clamp01(u); return x * x * x * (x * (6 * x - 15) + 10); };
type Shot = Partial<Cam> & { pos: V3; look: V3 };
const C: Record<number, (t: number) => Shot> = {
  // 1 close-up on the porter, slow push-in; the number glows over the cap
  1: (t) => { const u = Ut(t, 0, 3.18); return { pos: [0.05, 1.55, lerp(0.6, 0.0, glide(u))], look: [0, 1.62, -2.5], fov: 34 }; },
  // 2 boss out of the elevator, low angle medium
  2: (t) => { const u = Ut(t, 3.18, 5.24), b = bossAt(t); return { pos: [2.5, 0.75, 0.2 - 0.3 * u], look: [b[0], 1.45, b[2]], fov: 44 - 3 * u }; },
  // 3 over the stranger's shoulder, the porter and his number beyond
  3: (t) => { const u = Ut(t, 5.24, 7.55); return { pos: [0.55 - 0.1 * u, 1.55, 1.3 - 0.2 * u], look: [-0.05, 1.45, -2.5], fov: 40 }; },
  // 4 porter close-up with a dry zoom into the number at the rise
  4: (t) => { const k = glide(Ut(t, 8.15, 8.55)); return { pos: [0, lerp(1.55, 1.65, k), lerp(0.6, 0.3, k)], look: [0, lerp(1.6, 1.75, k), -2.5], fov: lerp(38, 33, k) }; },
  // 5 the hero: extreme close-up pulling back to a medium, no number in frame
  5: (t) => { const u = glide(Ut(t, 9.9, 14.2)); return { pos: [0.02, 1.5, lerp(5.0, 6.6, u)], look: [0, lerp(1.5, 1.3, u), 3.0], fov: lerp(30, 38, u) }; },
  // 6 lateral tracking down the glass corridor
  6: (t) => { const h = heroCorr(t); return { pos: [h[0] + 0.6, 1.35, 4.3], look: [h[0] + 0.3, 1.35, -2.5], fov: 46 }; },
  // 7 over the hero's shoulder, the colleague seated facing us
  7: (t) => { const u = Ut(t, 16.59, 20.07); return { pos: [DESK[0] + 1.15 - 0.1 * u, 1.5, 2.45 - 0.25 * u], look: [DESK[0] - 0.15, 1.3, DESK[2]], fov: 40 - 3 * u }; },
  // 8 low angle on the colleague, fast zoom into the number
  8: (t) => { const k = glide(Ut(t, 21.3, 21.75)); return { pos: [DESK[0] + 0.45, lerp(1.3, 1.35, k), lerp(2.0, 1.5, k)], look: [DESK[0] - 0.05, lerp(1.4, 1.55, k), DESK[2]], fov: lerp(46, 40, k) }; },
  // 9 the mirror, reflection centred, slow push-in
  9: (t) => { const u = glide(Ut(t, 22.6, 26.06)); return { pos: [XB + 0.32, 1.6, lerp(1.0, 0.45, u)], look: [XB - 0.15, 1.6, -3.0], fov: 40 }; },
  // 10/11 lateral medium of both at the desk
  10: (t) => { const u = Ut(t, 26.06, 28.35); return { pos: [DESK[0] + 5.6 - 0.3 * u, 1.4, -0.25], look: [DESK[0], 1.35, -0.25], fov: 38 }; },
  11: (t) => { const u = Ut(t, 28.35, 31.75); return { pos: [DESK[0] + 5.3 - 0.2 * u, 1.4, -0.25], look: [DESK[0], 1.4, -0.25], fov: 38 }; },
  // 12 from behind the hero, the porter under a lone lamp; rack focus
  12: (t) => { const u = Ut(t, 31.75, 36.14); return { pos: [HERO_C[0] + 0.55, 1.55, HERO_C[2] + 1.9 - 0.3 * u], look: [PORT_C[0], 1.5, PORT_C[2]], fov: 38 - 2 * u }; },
  // 13 symmetric static close-up of the porter
  13: () => ({ pos: [PORT_C[0], 1.55, PORT_C[2] + 2.3], look: [PORT_C[0], 1.5, PORT_C[2]], fov: 34 }),
};
/** impact kicks (s, gain): flip sign every frame, decay over 7 f */
const KICKS: [number, number][] = [[W.SOBE, 0.4], [W.TRINTA - 0.05, 0.9], [W.DESPENCA, 1.4], [29.3, 0.8], [29.7, 0.6], [W.ZERO, 1.2]];
export const kickAt2 = (t: number) => {
  let a = 0;
  for (const [t0, g] of KICKS) { const n = Math.floor((t - t0) * FPS + 1e-6); if (n >= 0 && n < 7) a += g * (n % 2 ? -1 : 1) * (1 - n / 7) ** 1.5; }
  return a;
};
export const camAt = (id: number, f: number): Cam => {
  const base: Cam = { fov: 40, roll: 0, ...C[id](T(f)) };
  const a = kickAt2(T(f));
  if (!a) return base;
  const d: V3 = [base.look[0] - base.pos[0], base.look[1] - base.pos[1], base.look[2] - base.pos[2]];
  const L = Math.hypot(...d), h = Math.hypot(d[0], d[2]) || 1;
  const m = (3 / 640) * Math.tan((base.fov * Math.PI) / 360) * L * a;
  return { ...base, look: [base.look[0] - (d[2] / h) * m, base.look[1] + 0.6 * m, base.look[2] + (d[0] / h) * m], roll: base.roll + a * 0.004 };
};
void lerp3;

// ---------------- lens ----------------
export type Dof = { f: number; cInf: number; focus?: (f: number) => V3 };
const at = (p: V3, y = 1.6) => (): V3 => [p[0], y, p[2]];
export const DOF: Dof[] = [
  { f: fr(0), cInf: 9, focus: at(PORT) }, { f: fr(3.18), cInf: 6, focus: (f) => { const b = bossAt(T(f)); return [b[0], 1.6, b[2]]; } },
  { f: fr(5.24), cInf: 7, focus: at(PORT) }, { f: fr(7.55), cInf: 9, focus: at(PORT) }, { f: fr(9.8), cInf: 10, focus: at(HERO_L) },
  { f: fr(14.26), cInf: 4, focus: (f) => { const h = heroCorr(T(f)); return [h[0], 1.5, h[2]]; } },
  { f: fr(16.59), cInf: 6, focus: at(DESK, 1.4) }, { f: fr(20.07), cInf: 7, focus: at(DESK, 1.6) }, { f: fr(22.6), cInf: 6, focus: at(REFL_B, 1.8) },
  { f: fr(26.06), cInf: 5, focus: () => [DESK[0], 1.5, -0.1] }, { f: fr(28.35), cInf: 5, focus: () => [DESK[0], 1.5, -0.1] },
  { f: fr(31.75), cInf: 8, focus: (f) => (T(f) < 33.4 ? [HERO_C[0], 1.6, HERO_C[2]] : [PORT_C[0], 1.7, PORT_C[2]]) },
  { f: fr(36.14), cInf: 10, focus: at(PORT_C, 1.7) },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  return { cInf: DOF[i].cInf, focus: DOF[i].focus };
};
