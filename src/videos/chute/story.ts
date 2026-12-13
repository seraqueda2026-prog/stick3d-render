// "Chute": 30 s short. A neighbourhood pickup pitch (campinho), the hero's kick doubles in power every day:
// 2 m, over everybody, through the wall, every ball lost, the ball owner's bill, a plane dodges, the ball leaves the planet,
// comes back in flames and scores. One three.js world (world.ts) posed per frame from this timeline.
// Shots are anchored on the ElevenLabs "Will" word timings (words.json): story time = output time.
export const FPS = 30;
export const VOICE_END = 30.05;
export const TOTAL = 930; // 31.0 s: voice 30.05 s + tail
import { WARP } from "./warp";
export const OUT_FRAMES = WARP.length;
export const storyF = (f: number) => WARP[Math.min(Math.max(0, Math.round(f)), WARP.length - 1)];
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 3;
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const lerp3 = (a: V3, b: V3, u: number): V3 => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];

// ---------------- places ----------------
export type Place = "pitch" | "sky" | "space";
export const PXS = { sky: 5000, space: 9000 };
export const R_BALL = 0.16;
export const GOALX = 16.2, GOAL_HW = 2.4, GOAL_H = 2.1, GOAL_D = 1.7;
export const WALLX = 18.4, WALL_H = 3.4;
export const HOLE: V3 = [WALLX, 1.5, 6.5];
export const HOLE_R = 0.34;

// ---------------- beats (word onsets, s) ----------------
export const W = {
  MEU: 1.59, DOBRA: 2.23, TODODIA: 3.06,
  D1: 3.73, BOLA1: 5.16, METROS: 6.18,
  D3: 6.78, PASSOU: 8.28, MUNDO: 9.5,
  D5: 10.06, ATRAV: 12.07, MURO: 12.84,
  D6: 13.34, PERDI: 15.48, TODAS: 15.86 + 0.0, DONO: 16.4, CHOROU: 17.1, CONTA: 18.06, MIM: 18.45,
  D10: 18.89, AVIAO: 21.09, DESVIAR: 22.05,
  D17: 22.65, PLANETA: 24.75,
  D20: 25.38, VOLTA: 26.53, CHAMAS: 26.98, GOL: 27.7, VOCES: 28.43, NOVO: 29.65,
};
/** the on-screen counter: DIA n, xM (shown from t0 until the next entry) */
export const COUNTER: { t0: number; day: number; mult: string }[] = [
  { t0: 3.73, day: 1, mult: "x2" }, { t0: 6.78, day: 3, mult: "x8" }, { t0: 10.06, day: 5, mult: "x32" }, { t0: 13.34, day: 6, mult: "x64" },
  { t0: 18.89, day: 10, mult: "x1.024" }, { t0: 22.65, day: 17, mult: "x131.072" }, { t0: 25.38, day: 20, mult: "x1.048.576" },
];
export const COUNTER_END = 27.55;

// ---------------- shots ----------------
export type Light = "day" | "golden" | "night";
export type ShotDef = { id: number; a: number; b: number; light: Light; place: Place };
const S = (id: number, a: number, b: number, place: Place = "pitch"): ShotDef => ({ id, a, b, light: "day", place });
export const SHOTS: ShotDef[] = [
  S(1, 0, 48), S(2, 48, 111), S(3, 111, 201), S(4, 201, 300), S(5, 300, 359), S(6, 359, 399), S(7, 399, 462), S(8, 462, 492), S(9, 492, 567),
  S(10, 567, 635), S(11, 635, 680, "sky"), S(12, 680, 759, "space"), S(13, 759, 824), S(14, 824, 852), S(15, 852, TOTAL),
];
export const ALL: ShotDef[] = SHOTS;
export const BLACK_AT = 99, BLACK_DUR = 0.5; // unused (no fade to black)
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => [{ id: shotAt(f).id, alpha: 1 }];
export const dipAt = (_f: number) => 0;

// ---------------- the hero ----------------
export const T = (f: number) => f / FPS;
const U = (f: number, a: number, b: number) => clamp01((f - a) / (b - a));
const Ut = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
/** home spot of the hero and the practice ball (S1, S2, S3) */
export const HOME: V3 = [-4.4, 0, 0];
/** feet position of the hero in each shot at story time t */
export const heroAt = (id: number, t: number): V3 => {
  switch (id) {
    case 1: case 2: return HOME;
    case 3: return [t < 4.3 ? -7.4 : t < 5.1 ? lerp(-7.4, -4.5, Ut(t, 4.3, 5.1)) : -4.45, 0, 0];
    case 4: return [t < 7.5 ? -9.0 : t < 8.25 ? lerp(-9.0, -5.35, smooth(Ut(t, 7.5, 8.25) * 0.85 + 0.15 * Ut(t, 7.5, 8.25))) : -5.3, 0, 0.0];
    case 5: { const x = t < 11.58 ? -14.5 + 6.9 * (t - 10.0) : lerp(-3.6, -1.9, smooth(Ut(t, 11.58, 11.88))); return [x, 0, 0.0]; }
    case 6: return [-1.9, 0, 0];
    case 7: return [-2.6, 0, 0];
    case 8: return [2.4, 0, 0];
    case 9: return [4.2, 0, 0.7];
    case 10: return [t < 19.5 ? -8.4 : t < 20.2 ? lerp(-8.4, -4.75, Ut(t, 19.5, 20.2)) : -4.75, 0, 0];
    case 13: return [8.6, 0, -0.8];
    case 14: { const x = t < 27.95 ? 9.6 : lerp(9.6, 7.8, smooth(Ut(t, 27.95, 28.45))); return [x, 0, -1.0 + 0.0 * t]; }
    case 15: return [4.6, 0, 0];
    default: return [0, 0, 0];
  }
};

// ---------------- balls ----------------
export type Ball = { p: V3; v: V3; vis: boolean; flame: number; spin: number };
const G = 9.8;
/** velocity of a ball by finite difference of its position function */
const withV = (fn: (t: number) => { p: V3; vis: boolean; flame?: number }, t: number): Ball => {
  const a = fn(t - 0.016), b = fn(t + 0.016), c = fn(t);
  return { p: c.p, v: [(b.p[0] - a.p[0]) / 0.032, (b.p[1] - a.p[1]) / 0.032, (b.p[2] - a.p[2]) / 0.032], vis: c.vis, flame: c.flame ?? 0, spin: 0 };
};
const parab = (p0: V3, v0: V3, t: number): V3 => [p0[0] + v0[0] * t, Math.max(R_BALL, p0[1] + v0[1] * t - 0.5 * G * t * t), p0[2] + v0[2] * t];
/** the main ball (S1-S6, S10 and the return) */
const mainBall = (t: number): { p: V3; vis: boolean; flame?: number } => {
  const R = R_BALL;
  if (t < 1.05) return { p: [-5.1, R, 0.15], vis: true };
  if (t < 1.7) { const u = easeOut(Ut(t, 1.05, 1.7)); return { p: [-5.1, R, lerp(0.15, 2.7, u)], vis: true }; }
  if (t < 5.3) return { p: [-3.55, R, 0.0], vis: t < 6.7 }; // S2/S3 practice ball (ahead of the hero)
  if (t < 6.7) { const u = easeOut(Ut(t, 5.3, 6.5)); return { p: [lerp(-3.55, -1.55, u), R + 0.1 * Math.abs(Math.sin(u * 9)) * (1 - u), 0], vis: true }; }
  if (t < 8.3) return { p: [-4.6, R, 0], vis: true };
  if (t < 10.0) { const tt = t - 8.3; return { p: parab([-4.6, R, 0], [9.6, 9.6, 0.0], tt), vis: true }; }
  if (t < 11.88) return { p: [-1.0, R, 0], vis: true };
  if (t < 12.3) { const u = Ut(t, 11.88, 12.27); return { p: lerp3([-1.0, 0.4, 0], [HOLE[0], HOLE[1], HOLE[2]], u), vis: u < 1 }; }
  if (t < 20.4) return { p: [-4.0, R, 0], vis: t >= 18.8 && t < 20.4 };
  if (t < 21.2) { const tt = t - 20.4; return { p: [-4.0 + 22 * tt, R + 90 * tt, 1.5 * tt], vis: true, flame: 0 }; }
  if (t < 25.4) return { p: [0, -50, 0], vis: false };
  if (t < 27.72) {
    const u = Ut(t, 25.4, 27.72);
    return { p: [lerp(2, GOALX + 0.25, u) + 0.0, lerp(1.1, 135, (1 - u) ** 2), lerp(-3.0, 0.1, u)], vis: true, flame: 1 };
  }
  if (t < 28.5) { const u = Ut(t, 27.72, 28.5); return { p: [lerp(GOALX + 0.25, GOALX + 1.0, easeOut(u * 1.5)), Math.max(R, lerp(1.1, R, u) + 0.5 * Math.sin(u * 3.2)), lerp(0.1, 0.45, u)], vis: true, flame: 1 - u }; }
  return { p: [GOALX + 1.0, R, 0.45], vis: true, flame: 0 };
};
/** S7: five balls, kicked one after another into the sky (all are lost) */
export const KICK7 = [14.18, 14.5, 14.82, 15.12, 15.34];
const PILE7: V3[] = [[-1.7, R_BALL, 0.55], [-1.5, R_BALL, -0.45], [-2.0, R_BALL, -0.9], [-1.35, R_BALL, 0.1], [-1.9, R_BALL, 0.95]];
const ball7 = (i: number, t: number): { p: V3; vis: boolean } => {
  if (t < 13.0 || t > 15.9) return { p: PILE7[i], vis: false };
  if (t < KICK7[i]) return { p: PILE7[i], vis: true };
  const tt = t - KICK7[i], a = 0.6 + 0.12 * i, vx = 26 * Math.cos(a) * (i % 2 ? 1 : -0.6), vy = 62 * Math.sin(a) + 20, vz = (i - 2) * 6;
  return { p: [PILE7[i][0] + vx * tt, PILE7[i][1] + vy * tt, PILE7[i][2] + vz * tt], vis: tt < 0.7 };
};
// plane + sky ball (S11)
export const PLANE_BASE: V3 = [PXS.sky, 400, 0];
export const planePos = (t: number): V3 => {
  const tt = t - 21.0, dodge = smooth(Ut(t, 21.55, 22.0)) * (1 - smooth(Ut(t, 22.0, 22.55)));
  return [PXS.sky - 26 + 20 * tt, 400 + 9 * dodge * 1.0 + 2.2 * tt, -6 * dodge];
};
export const planeRoll = (t: number) => 0.62 * smooth(Ut(t, 21.5, 21.95)) * (1 - smooth(Ut(t, 22.0, 22.6)));
export const skyBall = (t: number): { p: V3; vis: boolean } => {
  const tt = t - 21.0;
  return { p: [PXS.sky - 0.6, 330 + 130 * tt + 0.0 * tt, 0.5], vis: t >= 21.0 && t < 22.6 };
};
// space (S12): the ball leaves the planet
export const EARTH: { c: V3; r: number } = { c: [PXS.space + 10, -230, -330], r: 250 };
export const spaceBall = (t: number): { p: V3; vis: boolean } => {
  const u = Ut(t, 22.65, 25.3);
  return { p: [PXS.space - 20 + 38 * u, 22 + 190 * u * u + 28 * u, -300 - 360 * u * u], vis: true };
};
export const ballsAt = (id: number, t: number): Ball[] => {
  const out: Ball[] = [];
  if (id === 11) { const b = withV(skyBall, t); out.push(b); return out; }
  if (id === 12) { out.push(withV(spaceBall, t)); return out; }
  if (id === 7) { for (let i = 0; i < 5; i++) out.push(withV((tt) => ball7(i, tt), t)); return out; }
  out.push(withV(mainBall, t));
  return out;
};

// ---------------- camera ----------------
export type Cam = { pos: V3; look: V3; fov: number; roll: number };
export const glide = (u: number) => { const x = clamp01(u); return x * x * x * (x * (6 * x - 15) + 10); };
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const H = (id: number, f: number) => heroAt(id, T(f));
type Shot = Partial<Cam> & { pos: V3; look: V3 };
const C: Record<number, (f: number) => Shot> = {
  // 1 HOOK: front medium of the loser hero, friends laughing behind
  1: (f) => { const u = U(f, 0, 48), h = H(1, f); return { pos: [-9.6 + 1.1 * u, 1.05, 0.9 - 0.7 * u], look: add(h, [0, 0.92, 0.1]), fov: 36 - 2 * u, roll: 0.02 }; },
  // 2 flexing: low 3/4
  2: (f) => { const u = U(f, 48, 111), h = H(2, f); return { pos: [-7.5 + 0.9 * u, 0.85, -2.9 + 0.5 * u], look: add(h, [0, 1.0, 0]), fov: 38 - 3 * u, roll: -0.03 + 0.04 * u }; },
  // 3 DIA 1: side tracking of the run-up and the weak kick
  3: (f) => { const t = T(f), h = H(3, f), cx = h[0] + 0.1, u = U(f, 111, 201); void t; return { pos: [cx + 0.2, 0.85 + 0.1 * u, 5.6 - 0.5 * u], look: [cx + 0.6, 0.95, 0], fov: 38 - 2 * u, roll: 0.0 }; },
  // 4 DIA 3: from behind, the hero runs up and the ball sails over everybody
  4: (f) => {
    const t = T(f), h = H(4, f), u = U(f, 201, 300), k = smooth(Ut(t, 8.32, 9.0)), ball = mainBall(t).p;
    const base: V3 = [h[0] - 4.4, 1.25 + 0.15 * u, 0.5];
    const look0: V3 = [h[0] + 5.5, 1.2, 0], look1: V3 = [lerp(h[0] + 5.5, ball[0], 0.7), lerp(1.2, ball[1] * 0.8 + 0.7, 0.8), 0];
    return { pos: [lerp(base[0], h[0] - 5.0, k), base[1] + 0.2 * k, base[2]], look: lerp3(look0, look1, k), fov: 50 + 6 * k, roll: 0.02 };
  },
  // 5 DIA 5: the camera runs backwards in front of the hero (front run cycle), the ball whooshes past the lens
  5: (f) => { const t = T(f), h = H(5, f); const s = smooth(Ut(t, 11.6, 11.95)); return { pos: [h[0] + 4.75 - 0.0 * s, 1.1, 0.35 + 0.5 * s], look: add(h, [0.1, 0.95, 0]), fov: 40 - 2 * s, roll: 0.03 * Math.sin(t * 7) }; },
  // 6 the camera flies down the ball's path to the wall
  6: (f) => {
    const u = glide(U(f, 361, 389));
    const a: Shot = { pos: [-5.9, 1.5, 0.6], look: [0, 1.3, 0.0], fov: 46 };
    const b: Shot = { pos: [12.3, 1.9, 4.3], look: [HOLE[0], HOLE[1] - 0.1, HOLE[2] - 0.2], fov: 46 };
    return { pos: lerp3(a.pos, b.pos, u), look: lerp3(a.look, b.look, u), fov: lerp(46, 40, u), roll: 0.03 * (1 - u) };
  },
  // 7 DIA 6: five balls into the sky
  7: (f) => { const u = U(f, 399, 462); return { pos: [-0.9 + 0.5 * u, 0.9, -3.9 + 0.2 * u], look: [-2.35, 1.35 + 0.3 * Math.sin(u * 3), 0.1], fov: 44 - 2 * u, roll: 0.03 - 0.05 * u }; },
  // 8 the hero shades his eyes: where did the ball go
  8: (f) => { const u = U(f, 462, 492); return { pos: [-1.5 + 0.4 * u, 1.0, -2.8 + 0.2 * u], look: [2.4, 1.05, 0.1], fov: 40 - 2 * u, roll: -0.02 }; },
  // 9 the ball's owner cries over the bill
  9: (f) => { const u = U(f, 492, 567); return { pos: [0.0 + 0.7 * u, 1.0, 0.1], look: [4.2, 0.95, 0.05], fov: 42 - 3 * u, roll: 0.02 - 0.03 * u }; },
  // 10 DIA 10: the big kick, 3/4 side view of the run-up, then the camera tilts up with the ball
  10: (f) => {
    const t = T(f), h = H(10, f), k = smooth(Ut(t, 20.45, 20.95)), u = U(f, 567, 635);
    const cx = h[0] - 0.1;
    return { pos: [cx + 2.2, 0.85 + 0.35 * k, 5.0 - 0.3 * u], look: [cx + 1.0 + 0.5 * k + 0 * h[0], lerp(1.0, 3.2, k), 0], fov: 46 + 8 * k, roll: 0.02 - 0.04 * k };
  },
  // 11 SKY: the plane crosses the frame, the ball shoots through, the plane banks away
  11: (f) => { const t = T(f), u = U(f, 635, 680), p = planePos(t); void p; return { pos: [PXS.sky - 8 + 2 * u, 392, 62 - 8 * u], look: [PXS.sky - 6 + 6 * u, 403 + 2 * u, 0], fov: 52 - 5 * u, roll: -0.05 + 0.1 * u }; },
  // 12 SPACE: the ball leaves the planet
  12: (f) => { const u = U(f, 680, 759); return { pos: [PXS.space - 4 + 6 * u, 40 + 20 * u, 40], look: [PXS.space + 4 * u, 70 + 60 * glide(u), -330], fov: 62 - 8 * u, roll: 0.03 - 0.05 * u }; },
  // 13 it returns in flames: low, the hero shades his eyes, the fireball falls over the goal
  13: (f) => { const u = U(f, 759, 824), h = H(13, f); return { pos: [h[0] - 3.7 + 0.5 * u, 0.75, h[2] - 3.7 + 0.5 * u], look: [h[0] + 3.8, 2.2 + 2.2 * u, h[2] + 0.4], fov: 56 - 6 * u, roll: 0.05 - 0.07 * u }; },
  // 14 GOL: behind the hero, jump, the goal erupts; then the front run toward the lens
  14: (f) => {
    const t = T(f), h = H(14, f), u = U(f, 824, 852);
    const back: V3 = [7.0, 1.3, -2.6], front: V3 = [h[0] - 4.2, 1.1, h[2] + 0.2];
    const k = smooth(Ut(t, 27.9, 28.2));
    return { pos: lerp3(back, front, k), look: lerp3([13.0, 1.4, 0.4], add(h, [0, 0.95, 0]), k), fov: lerp(50, 40, k), roll: 0.04 * (1 - k) * Math.sin(u * 20) };
  },
  // 15 the question to the camera
  15: (f) => { const u = U(f, 852, TOTAL); return { pos: [4.6 - 3.9 + (-0.6) * (1 - u), 1.15 - 0.0 * u, 0.25], look: [4.6, 1.0 + 0.04 * u, 0.0], fov: 38 - 3 * u, roll: 0.0 }; },
};
export const camAt = (id: number, f: number): Cam => {
  const c = C[id](f);
  const a = kickAt2(T(f));
  const base: Cam = { fov: 40, roll: 0, ...c };
  if (!a) return base;
  const d: V3 = [base.look[0] - base.pos[0], base.look[1] - base.pos[1], base.look[2] - base.pos[2]];
  const L = Math.hypot(...d), h = Math.hypot(d[0], d[2]) || 1;
  const m = (3 / 640) * Math.tan((base.fov * Math.PI) / 360) * L * a;
  return { ...base, look: [base.look[0] - (d[2] / h) * m, base.look[1] + 0.6 * m, base.look[2] + (d[0] / h) * m], roll: base.roll + a * 0.004 };
};
/** impact kicks (s, gain): flip sign every frame, decay over 7 f */
const KICKS: [number, number][] = [[1.15, 0.2], [5.32, 0.35], [8.32, 0.5], [11.9, 0.8], [12.27, 1.3], [12.4, 0.6], [20.42, 1.6], [20.5, 0.8], [27.72, 1.8], [27.8, 0.8], [28.0, 0.4]];
for (const k of KICK7) KICKS.push([k, 0.45]);
export const kickAt2 = (t: number) => {
  let a = 0;
  for (const [t0, g] of KICKS) { const n = Math.floor((t - t0) * FPS + 1e-6); if (n >= 0 && n < 7) a += g * (n % 2 ? -1 : 1) * (1 - n / 7) ** 1.5; }
  return a;
};

// ---------------- lens ----------------
export type Dof = { f: number; cInf: number; focus?: (f: number) => V3 };
const hf = (id: number) => (f: number): V3 => { const h = heroAt(id, T(f)); return [h[0], 1.0, h[2]]; };
export const DOF: Dof[] = [
  { f: 0, cInf: 8, focus: hf(1) }, { f: 48, cInf: 6, focus: hf(2) }, { f: 111, cInf: 5, focus: hf(3) }, { f: 201, cInf: 4, focus: hf(4) }, { f: 300, cInf: 6, focus: hf(5) },
  { f: 359, cInf: 0 }, { f: 399, cInf: 5, focus: hf(7) }, { f: 462, cInf: 7, focus: hf(8) }, { f: 492, cInf: 7, focus: () => [4.2, 1.0, 0.0] },
  { f: 567, cInf: 4, focus: hf(10) }, { f: 635, cInf: 0 }, { f: 680, cInf: 0 }, { f: 759, cInf: 5, focus: hf(13) }, { f: 824, cInf: 3, focus: hf(14) }, { f: 852, cInf: 6, focus: hf(15) },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i];
  return { cInf: d.cInf, focus: d.focus };
};
