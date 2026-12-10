// "Gravidade": original 43.5 s short. A swimmer in a spaceship pool loses artificial gravity, the water forms a giant sphere
// that traps him, the reactor overheats, gravity slams back and he runs to the exhaust chamber to open the valve in the vacuum.
// Shots are anchored on the ElevenLabs "Will" word timings (words.json): story time = output time.
export const FPS = 30;
export const VOICE_END = 41.76;
export const TOTAL = 1305; // 43.5 s: voice + short tail
export const OUT_FRAMES = TOTAL;
export const storyF = (f: number) => f;
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 3;
export const easeIn = (u: number) => clamp01(u) ** 2;
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

// ---------------- places (far apart in x) ----------------
/** pool hall x = 0 (pool at y 0, sphere centre SPH), corridor x = CX, reactor room x = RX, pod bay x = PBX, exhaust gantry x = GX */
export const CX = 300, RX = 600, PBX = 900, GX = 1200;
export const SPH: V3 = [0, 4.6, 0], SPH_R = 3.5;
export const POOL = { x0: -6, x1: 6, z0: -4, z1: 4, depth: 2 };
export const CHAIR: V3 = [-8.5, 0, -4.5];
export const REACTOR_AT: V3 = [RX, 0, -7];
export const VALVE_AT: V3 = [GX, 1.7, -4.4];

// ---------------- beats (word onsets, s) ----------------
export const W = {
  DESLIGA: 2.0, REPENTE: 2.72, NADA: 3.88, AGUA: 5.2, SOBE: 6.24, ESFERA: 7.44, GIGANTE: 7.84, FLUT: 8.64, AR: 10.0,
  PRESO: 10.72, BOLHA: 11.6, SEM: 12.48, ALCANCAR: 13.2, BORDA: 13.76, PUXAR: 14.56, PULMOES: 15.44, LUTA: 16.64, LENTA: 17.6,
  ALARMES: 18.64, VERMELHOS: 19.08, PISCAM: 19.76, CORREDORES: 21.0,
  REATOR: 22.36, SUPER: 24.08, IMPACTO: 25.28, ASTEROIDE: 26.0, AMEACA: 26.8, EXPLODIR: 27.32, CINCO: 28.64, PASSAGEIROS: 29.36, ADORM: 30.0, JUNTO: 30.8,
  QUANDO: 31.6, GRAVIDADE: 31.96, VOLTA: 32.48, GOLPE: 33.04, DERRUB: 33.4, TON: 34.0, AGUA2: 34.96, CHAO: 35.36, VOCE: 35.88, CORRE: 36.24, CAMARA: 36.88, EXAUSTAO: 37.36,
  ABRIR: 38.32, VALVULA: 38.72, MANUAL: 39.32, FORA: 39.92, NO: 40.4, VACUO: 41.08,
};
/** the sphere collapses and hits the floor */
export const FALL_T0 = W.GOLPE, FALL_T = 0.95, IMPACT_T = FALL_T0 + FALL_T;

// ---------------- shots ----------------
export type Light = "day" | "golden" | "night";
export type ShotDef = { id: number; a: number; b: number; light: Light; place: string; tau: (t: number) => number };
const S = (id: number, a: number, b: number, place: string): ShotDef => ({ id, a, b, light: "night", place, tau: (t) => t });
export const SHOTS: ShotDef[] = [
  S(1, 0, 60, "hall"), S(2, 60, 96, "hall"), S(3, 96, 150, "hall"), S(4, 150, 186, "hall"), S(5, 186, 258, "hall"), S(6, 258, 321, "hall"),
  S(7, 321, 378, "hall"), S(8, 378, 432, "hall"), S(9, 432, 486, "hall"), S(10, 486, 558, "hall"),
  S(11, 558, 606, "corridor"), S(12, 606, 669, "hall"),
  S(13, 669, 726, "reactor"), S(14, 726, 780, "reactor"), S(15, 780, 849, "reactor"), S(16, 849, 912, "bay"), S(17, 912, 948, "hall"),
  S(18, 948, 990, "hall"), S(19, 990, 1047, "hall"), S(20, 1047, 1086, "hall"),
  S(21, 1086, 1119, "run"), S(22, 1119, 1149, "run2"), S(23, 1149, 1200, "gantry"), S(24, 1200, 1233, "gantry"), S(25, 1233, TOTAL, "gantry"),
];
export const ALL: ShotDef[] = SHOTS;
export const XFADE: Record<number, number> = {};
/** white flashes: lights die, gravity returns */
export const FLASHES: number[] = [Math.round(W.VOLTA * FPS) - 1, Math.round(IMPACT_T * FPS) - 1, Math.round(W.IMPACTO * FPS)];
export const BLACK_AT = 42.85, BLACK_DUR = 0.65;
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

/** where the hero is (centre of his body), shared by the cast and by tracking cameras: see heroState in cast.ts */
/** hero x inside the sphere (10.7-33 s) */
export const HX = (t: number) => t < 12.72 ? 0 : t < 14.3 ? lerp(0, 2.15, smooth((t - 12.72) / 0.88)) - 0.9 * smooth((t - 13.85) / 0.35) : 1.25 - 0.95 * smooth((t - 14.3) / 2.2);
export const HERO_C = (t: number): V3 => {
  // hall path only (t < 35.9): swimming, floating up into the sphere, falling back down
  if (t < 2.0) return [lerp(-4.2, -2.0, t / 2.0), -0.55, 0.6];
  if (t < 3.2) return [lerp(-2.0, -1.4, (t - 2) / 1.2), lerp(-0.5, 0.15, smooth((t - 2) / 1.2)), 0.6];
  if (t < 6.4) return [lerp(-1.4, -0.2, smooth((t - 3.2) / 3.2)), lerp(0.15, 2.9, smooth((t - 3.2) / 3.2)), lerp(0.6, 0.2, smooth((t - 3.2) / 3.2))];
  if (t < 10.7) return [lerp(-0.2, 0, smooth((t - 6.4) / 2)), lerp(2.9, SPH[1], smooth((t - 6.4) / 2.6)), lerp(0.2, 1.7, smooth((t - 9.2) / 1.5))];
  return [0, SPH[1], 1.7];
};

// 1: swimming crawl, side-on at the waterline, lifeguard in the back
const C1 = (f: number) => dolly([-0.6, 1.5, 6.4], [-3.0, -0.3, 0.6], pushK(f, 0, 0.006), { fov: 46, roll: -0.03 });
// 2: punch in on his stunned face
const C2 = (f: number) => dolly([-1.0, 0.8, 4.6], [-1.9, -0.2, 0.6], pushK(f, 60, 0.01), { fov: 38, roll: 0.05 });
// 3: floating up, hair and arms rising
const C3 = (f: number) => dolly([1.8, 1.0, 5.4], [-1.0, 1.3, 0.4], pushK(f, 96, 0.004), { fov: 46, roll: -0.05 });
// 4: wide: the pool drains upward, lifeguard gripping the chair
const C4 = (f: number) => dolly([5.5, 1.1, 10.5], [-1.5, 3.0, 0], pushK(f, 150, 0.003), { fov: 56, roll: 0.04 });
// 5: low angle up at the forming sphere
const C5 = (f: number) => dolly([4.0, 0.5, 8.6], [0, 3.8, 0], pushK(f, 186, 0.003), { fov: 56, roll: -0.04 });
// 6: wide pull-back: giant floating sphere in the hall
const C6 = (f: number) => dolly([1.5, 3.6, 14.5], [0, 4.4, 0], pushK(f, 258, -0.0014), { fov: 52, roll: 0.03 });
// 7: close on the sphere skin: palm slap / punch
const C7 = (f: number) => { const x = HX(T(f)); return dolly([x + 0.9, 5.0, 6.0], [x + 0.1, 4.7, 1.7], pushK(f, 321, 0.004), { fov: 46, roll: -0.04 }); };
// 8: from outside, reaching for the edge
const C8 = (f: number) => { const x = HX(T(f)); return dolly([x - 0.5, 4.8, 6.4], [x + 0.8, 4.7, 1.7], pushK(f, 378, 0.003), { fov: 50, roll: 0.05 }); };
// 9: face close-up: cheeks, throat
const C9 = (f: number) => { const x = HX(T(f)); return dolly([x + 0.2, 5.0, 7.4], [x, 4.6, 1.7], pushK(f, 432, 0.005), { fov: 36, roll: -0.04 }); };
// 10: slow motion, dolly toward the eyes
const C10 = (f: number) => { const x = HX(T(f)); return dolly([x + 0.1, 4.9, 8.2], [x, 4.55, 1.7], pushK(f, 486, 0.012), { fov: 36, roll: 0.05 }); };
// 11: corridor with running passengers
const C11 = (f: number) => dolly([CX, 1.5, 5.5], [CX, 1.4, -6], pushK(f, 558, 0.003), { fov: 62, roll: -0.05 });
// 12: red-lit face in the bubble
const C12 = (f: number) => { const x = HX(T(f)); return dolly([x - 0.6, 5.0, 7.3], [x, 4.6, 1.7], pushK(f, 606, 0.005), { fov: 34, roll: -0.03 }); };
// 13: reactor: engineer robot at the panel
const C13 = (f: number) => dolly([RX + 1.2, 1.7, 3.0], [RX - 0.4, 1.4, -4.2], pushK(f, 669, 0.004), { fov: 54, roll: 0.03 });
// 14: temperature screen + window (asteroid)
const C14 = (f: number) => dolly([RX - 0.2, 1.8, 1.8], [RX, 1.8, -4.6], pushK(f, 726, 0.004), { fov: 50, roll: -0.04 });
// 15: the captain shouting, reactor glowing behind
const C15 = (f: number) => dolly([RX + 0.3, 1.6, 0.0], [RX + 1.8, 1.5, -5], pushK(f, 780, 0.004), { fov: 46, roll: 0.05 });
// 16: pod bay: sleepers, one stirs
const C16 = (f: number) => dolly([PBX + 1.3, 1.5, 5], [PBX - 0.2, 1.0, -3], pushK(f, 849, 0.003), { fov: 52, roll: -0.03 });
// 17: hero gulps
const C17 = (f: number) => { const x = HX(T(f)); return dolly([x + 0.4, 5.0, 6.9], [x, 4.6, 1.7], pushK(f, 912, 0.006), { fov: 32, roll: 0.03 }); };
// 18: bubble about to drop
const C18 = (f: number) => dolly([2.8, 3.0, 9.5], [0, 4.2, 0.6], pushK(f, 948, 0.004), { fov: 50, roll: -0.04 });
// 19: low floor view: the crash
const C19 = (f: number) => dolly([3.0, 0.5, 8.0], [0, 1.4, 0.8], pushK(f, 990, 0.002), { fov: 56, roll: 0.05 });
// 20: after the flood: coughing on hands and knees
const C20 = (f: number) => dolly([1.6, 1.0, 4.4], [0.2, 0.9, 1.0], pushK(f, 1047, 0.004), { fov: 48, roll: -0.04 });
// 21: tracking beside him as he runs
const C21 = (f: number): Shot => { const z = RUN.z(T(f)); return { pos: [CX + 3.05, 1.2, z + 0.3], look: [CX, 1.0, z - 0.2], fov: 66, roll: -0.05 }; };
// 22: from the front as he arrives at the door
const C22 = (f: number): Shot => { const z = RUN.z(T(f)); return { pos: [CX + 2.9, 1.3, z + 0.8], look: [CX, 1.1, z - 0.9], fov: 62, roll: 0.05 }; };
// 23: the valve on the outside of the hull
const C23 = (f: number) => dolly([GX + 1.0, 1.5, 0.4], [GX - 0.1, 1.2, -3.4], pushK(f, 1149, 0.004), { fov: 48, roll: -0.04 });
// 24: vacuum: eyes wide, hair pulled
const C24 = (f: number) => dolly([GX + 0.6, 1.7, 0.4], [GX - 0.1, 1.55, -3.4], pushK(f, 1200, 0.006), { fov: 40, roll: 0.06 });
// 25: courage on the valve, long pull back to the tiny hero in space
const C25a = (f: number) => dolly([GX + 0.5, 1.7, 0.2], [GX - 0.1, 1.6, -3.4], pushK(f, 1233, 0.003), { fov: 38, roll: -0.04 });
const C25b = (): Shot => ({ pos: [GX + 3.4, 3.0, 5.8], look: [GX, 1.4, -3.4], fov: 58, roll: 0.03 });

/** running route in the corridor (z decreasing) with the hero's bounds */
export const RUN = { z: (t: number) => -2 - 7.2 * (t - 36.24) - (t > 36.9 ? 1.5 * (t - 36.9) : 0) };

export const CAMS: Record<number, Key[]> = {
  1: [{ f: 0, s: C1 }], 2: [{ f: 60, s: C2 }], 3: [{ f: 96, s: C3 }], 4: [{ f: 150, s: C4 }], 5: [{ f: 186, s: C5 }], 6: [{ f: 258, s: C6 }], 7: [{ f: 321, s: C7 }],
  8: [{ f: 378, s: C8 }], 9: [{ f: 432, s: C9 }], 10: [{ f: 486, s: C10 }], 11: [{ f: 558, s: C11 }], 12: [{ f: 606, s: C12 }], 13: [{ f: 669, s: C13 }],
  14: [{ f: 726, s: C14 }], 15: [{ f: 780, s: C15 }], 16: [{ f: 849, s: C16 }], 17: [{ f: 912, s: C17 }], 18: [{ f: 948, s: C18 }], 19: [{ f: 990, s: C19 }],
  20: [{ f: 1047, s: C20 }], 21: [{ f: 1086, s: C21 }], 22: [{ f: 1119, s: C22 }], 23: [{ f: 1149, s: C23 }], 24: [{ f: 1200, s: C24 }], 25: [{ f: 1233, s: C25a }, { f: 1260, dur: 45, s: C25b }],
};

/** impact kicks (s, gain): flip sign every frame, decay over 7 f. Reactor shaking = repeated small kicks */
const KICKS: [number, number][] = [[W.DESLIGA, 0.8], [W.REPENTE, 0.5], [W.AGUA, 0.4], [W.FLUT - 0.1, 0.4], [W.PRESO + 0.2, 0.7], [W.BOLHA + 0.05, 0.9], [W.SEM + 0.3, 0.6],
  [W.PULMOES, 0.6], [W.IMPACTO, 1.2], [W.EXPLODIR, 0.8], [W.CINCO, 0.5], [W.VOLTA, 0.9], [W.GOLPE, 1.1], [IMPACT_T, 1.3], [IMPACT_T + 0.5, 0.7], [W.VOCE, 0.5], [W.EXAUSTAO, 0.7],
  [W.VALVULA, 0.5], [W.NO, 0.6]];
// reactor trembling (shots 13-16): small kicks every 0.2 s
for (let t = 22.4; t < 31; t += 0.2) KICKS.push([t, 0.18]);
export const kickAt2 = (t: number) => {
  let a = 0;
  for (const [t0, g] of KICKS) {
    const n = Math.floor((t - t0) * FPS + 1e-6);
    if (n >= 0 && n < 7) a += g * (n % 2 ? -1 : 1) * (1 - n / 7) ** 1.5;
  }
  return a;
};
/** quick zoom-in on a scare (fov multiplier) */
const ZOOMS: [number, number][] = [[W.DESLIGA, 0.12], [W.PRESO, 0.06], [W.PULMOES, 0.08], [W.IMPACTO, 0.1], [W.GOLPE, 0.1]];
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
const hf = (f: number): V3 => [HX(T(f)), SPH[1], 1.7];
export const DOF: Dof[] = [
  { f: 0, cInf: 8, focus: (f) => HERO_C(T(f)) }, { f: 60, cInf: 12, focus: (f) => HERO_C(T(f)) }, { f: 96, cInf: 7, focus: (f) => HERO_C(T(f)) },
  { f: 150, cInf: 0 }, { f: 186, cInf: 4, focus: () => [0, 3.8, 0] }, { f: 258, cInf: 0 },
  { f: 321, cInf: 12, focus: hf }, { f: 378, cInf: 9, focus: hf }, { f: 432, cInf: 14, focus: hf }, { f: 486, cInf: 14, focus: hf },
  { f: 558, cInf: 4, focus: () => [CX, 1.2, -1] }, { f: 606, cInf: 14, focus: hf },
  { f: 669, cInf: 9, focus: () => [RX, 1.4, -3.4] }, { f: 726, cInf: 8, focus: () => [RX + 0.1, 1.8, -4.4] }, { f: 780, cInf: 12, focus: () => [RX, 1.55, -5.2] },
  { f: 849, cInf: 5, focus: () => [PBX, 1.0, -3] }, { f: 912, cInf: 14, focus: hf }, { f: 948, cInf: 3, focus: () => [0, 4.2, 0.6] },
  { f: 990, cInf: 5, focus: () => [0, 1.0, 0.8] }, { f: 1047, cInf: 10, focus: () => [0.2, 0.9, 1.0] },
  { f: 1086, cInf: 5, focus: (f) => [CX, 1.1, RUN.z(T(f)) - 0.2] }, { f: 1119, cInf: 5, focus: (f) => [CX, 1.1, RUN.z(T(f)) - 0.9] },
  { f: 1149, cInf: 9, focus: () => [GX - 0.1, 1.2, -3.4] }, { f: 1200, cInf: 12, focus: () => [GX - 0.1, 1.6, -3.4] }, { f: 1233, cInf: 12, focus: () => [GX - 0.1, 1.6, -3.4] }, { f: 1290, dur: 15, cInf: 3, focus: () => [GX, 1.4, -3.4] },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};

/** red alarm strobe 0..1 (3 Hz) from "alarmes" until the gravity returns */
export const alarmAt = (t: number) => {
  if (t < W.ALARMES - 0.1 || t > W.GOLPE - 0.1) return 0;
  const on = clamp01((t - W.ALARMES) / 0.3);
  return on * (0.5 + 0.5 * Math.sin(t * 6.3 * 1.0)) ** 1.5 * lerp(0.6, 1, smooth((t - W.VERMELHOS) / 0.3));
};
/** knocks on the sphere skin (s): the water jiggles after each */
export const HITS = [10.88, 11.05, 11.75, 12.35, 13.9, 15.5, 19.4];
export const wob = (t: number) => { let a = 0; for (const h of HITS) if (t >= h) a += Math.exp(-(t - h) * 3.5) * Math.sin((t - h) * 24) * 0.07; return a; };
