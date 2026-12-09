// "Hibernação": our original 43.5 s short in the flat-characters-in-a-3D-toon-world style. A man wakes alone in a
// colony ship with 90 years to go: giant corridors of sealed sleepers, armoured doors, a hacked command bridge,
// "no way back to sleep", phrase-repeating robots and the window on infinite space. Shots are anchored on the
// ElevenLabs "Will" word timings (words.json): story time = output time (no warp).
export const FPS = 30;
export const VOICE_END = 42.72;
export const TOTAL = 1305;                      // 43.5 s: voice + short tail
export const OUT_FRAMES = TOTAL;
export const storyF = (f: number) => f;
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 3;
export const easeIn = (u: number) => clamp01(u) ** 2;

// ---------------- places ----------------
/** pod room (x = PX), giant sleeper corridor (x = 0, z from +8 to ZD), command bridge (x = BX) */
export const PX = -500, BX = 600, ZD = -118;
export const TUBE_DZ = 1.3, TUBE_Z0 = 6, TUBE_X = 5.6, TUBE_N = 92;
export const tubeZ = (k: number) => TUBE_Z0 - TUBE_DZ * k;
export const TIER_Y = [0.15, 2.85, 5.55];
/** the bridge: monitors on the right, window at the back (z = WZ) */
export const WZ = -10;
export const HACK_AT: V3 = [BX - 0.2, 0, -4.3];
export const ROB_AT: V3 = [BX, 0, -3.2];
export const HER_AT: V3 = [BX, 0, -6.4];
export const SCR_AT: V3 = [BX + 1.2, 2.0, -6.2];
export const POD_X = PX - 2.6;
export const PAN_AT: V3 = [PX + 0.7, 1.7, -3.1];
/** the tube the hero studies in shot 6 (left wall, tier 1) */
export const K6 = 34;
/** hero walks down the corridor (m/s) */
export const WALK_V = 1.5, WALK_T0 = 9.7;
export const walkZ = (t: number) => 2 - WALK_V * (t - WALK_T0);

// ---------------- shots ----------------
export type Light = "day" | "golden" | "night";
export type ShotDef = { id: number; a: number; b: number; light: Light; place: string; tau: (t: number) => number };
const S = (id: number, a: number, b: number, place: string): ShotDef => ({ id, a, b, light: "night", place, tau: (t) => t });
export const SHOTS: ShotDef[] = [
  S(1, 0, 123, "pod"),         // 0.0-4.1   "As luzes da sua cápsula acendem sozinhas, no escuro."
  S(2, 123, 291, "panel"),     // 4.1-9.7   "O painel da nave mostra: ainda faltam noventa anos inteiros para o pouso."
  S(3, 291, 372, "walk"),      // 9.7-12.4  "Você sai caminhando por corredores gigantes,"
  S(4, 372, 429, "empty"),     // 12.4-14.3 "completamente vazios,"
  S(5, 429, 495, "tubes"),     // 14.3-16.5 "onde outros cinco mil passageiros dormem"
  S(6, 495, 594, "frozen"),    // 16.5-19.8 "congelados, dentro de tubos selados."
  S(7, 594, 672, "door"),      // 19.8-22.4 "Você tenta abrir as portas blindadas."
  S(8, 672, 750, "hack"),      // 22.4-25.0 "Tenta hackear o sistema da ponte de comando."
  S(9, 750, 855, "learn"),     // 25.0-28.5 "E então descobre: ninguém pode voltar a dormir,"
  S(10, 855, 918, "cycle"),    // 28.5-30.6 "depois que o ciclo é interrompido."
  S(11, 918, 972, "robots"),   // 30.6-32.4 "Cercado apenas por robôs"
  S(12, 972, 1050, "phrases"), // 32.4-35.0 "programados para repetir frases prontas,"
  S(13, 1050, 1140, "window"), // 35.0-38.0 "você encara o vidro do espaço infinito,"
  S(14, 1140, TOTAL, "old"),   // 38.0-43.5 "sabendo que vai envelhecer e morrer, antes mesmo de a viagem terminar."
];
export const ALL: ShotDef[] = SHOTS;
export const XFADE: Record<number, number> = {};
export const FLASHES: number[] = [];
/** the frame fades to black at the very end (s, duration) */
export const BLACK_AT = 42.85, BLACK_DUR = 0.65;
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => [{ id: shotAt(f).id, alpha: 1 }];

// ---------------- beats (word onsets, s) ----------------
export const W_LUZES = 0.32, W_ACENDEM = 1.64, W_SOZINHAS = 2.2, W_ESCURO = 3.2;
export const W_PAINEL = 4.28, W_MOSTRA = 5.04, W_FALTAM = 6.28, W_NOVENTA = 6.72, W_ANOS = 7.36, W_INTEIROS = 7.84, W_POUSO = 8.72;
export const W_SAI = 9.973, W_CORREDORES = 10.88, W_GIGANTES = 11.44, W_COMPL = 12.48, W_VAZIOS = 13.36;
export const W_CINCO = 15.04, W_MIL = 15.44, W_PASSAGEIROS = 15.68, W_DORMEM = 16.48, W_CONGELADOS = 16.92, W_TUBOS = 18.56, W_SELADOS = 19.0;
export const W_TENTA = 20.32, W_ABRIR = 20.64, W_PORTAS = 21.12, W_BLINDADAS = 21.44;
export const W_HACKEAR = 22.76, W_SISTEMA = 23.413, W_PONTE = 23.92, W_COMANDO = 24.32;
export const W_DESCOBRE = 25.6, W_NINGUEM = 26.72, W_VOLTAR = 27.44, W_DORMIR = 27.84, W_CICLO = 29.12, W_INTERROMPIDO = 29.64;
export const W_CERCADO = 30.8, W_ROBOS = 31.96, W_PROGRAMADOS = 32.4, W_REPETIR = 33.28, W_PRONTAS = 34.24;
export const W_ENCARA = 35.4, W_VIDRO = 35.92, W_ESPACO = 36.48, W_INFINITO = 36.88;
export const W_ENVELHECER = 38.64, W_MORRER = 39.6, W_VIAGEM = 41.52, W_TERMINAR = 42.08;
/** screen state on the bridge monitor */
export const screenAt = (t: number): "code" | "grant" | "list" | "nosleep" | "cycle" =>
  t < W_COMANDO + 0.45 ? "code" : t < W_DESCOBRE - 0.2 ? "grant" : t < W_NINGUEM - 0.05 ? "list" : t < W_CICLO - 0.05 ? "nosleep" : "cycle";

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

// 1: the pod, seen from its foot end, hero asleep in it
const S1a = (f: number) => dolly([POD_X + 1.8, 1.8, 5.2], [POD_X - 0.3, 0.95, 0], pushK(f, 0, 0.004), { fov: 50, roll: -0.03 });
// 2: the wall panel and the man in front of it
const S2a = (f: number) => dolly([PX + 0.05, 1.6, 3.2], [PX + 0.05, 1.5, -3.2], pushK(f, 123, 0.0035), { fov: 56, roll: 0.03 });
// 3: tracking beside him as he walks down the giant corridor
const S3a = (f: number): Shot => { const z = walkZ(T(f)); return { pos: [3.5, 1.3, z + 1.3], look: [-0.2, 1.15, z - 0.5], fov: 54, roll: -0.03 }; };
// 4: high and wide: the empty corridor to the vanishing point, the hero a speck
const S4a = (f: number) => dolly([0.6, 4.4, 12], [0, 3.2, -45], pushK(f, 372, 0.003), { fov: 64, roll: 0.04 });
// 5: dolly past the wall of tubes
const S5a = (f: number): Shot => { const z = -30 - 3.0 * (T(f) - 14.3); return { pos: [-1.0, 1.7, z], look: [-TUBE_X, 1.55, z - 2.0], fov: 62, roll: 0.03 }; };
// 6: close on one frozen sleeper behind frosted glass, the hero beside it
const Z6 = tubeZ(K6);
const S6a = (f: number) => dolly([-0.6, 1.6, Z6], [-TUBE_X, 1.5, Z6 - 0.15], pushK(f, 495, 0.003), { fov: 58, roll: -0.04 });
// 7: the armoured door
const S7a = (f: number) => dolly([1.7, 1.6, ZD + 5.8], [0, 2.3, ZD], pushK(f, 594, 0.003), { fov: 56, roll: 0.03 });
// 8-10: the bridge console
const S8a = (f: number) => dolly([BX + 0.6, 1.6, -0.3], [BX + 0.65, 1.7, -6], pushK(f, 672, 0.004), { fov: 64, roll: -0.03 });
const S9a = (f: number) => dolly([BX + 0.6, 1.7, -0.6], [BX + 0.65, 1.9, -6.2], pushK(f, 750, 0.003), { fov: 62, roll: 0.04 });
const S10a = (f: number) => dolly([BX + 0.9, 1.75, -1.8], [BX + 0.9, 1.8, -5.0], pushK(f, 855, 0.004), { fov: 56, roll: -0.05 });
// 11-12: the robots close in
const S11a = (f: number) => dolly([BX, 1.6, 2.9], [BX, 1.35, -3.2], pushK(f, 918, 0.004), { fov: 52, roll: 0.03 });
const S12a = (f: number) => dolly([BX + 0.2, 1.4, 1.3], [BX - 0.1, 1.4, -3.3], pushK(f, 972, 0.004), { fov: 56, roll: -0.04 });
// 13: from behind him at the window
const S13a = (f: number) => dolly([BX + 0.3, 1.75, -0.8], [BX, 2.2, -10], pushK(f, 1050, 0.003), { fov: 56, roll: 0.02 });
// 14: his face, then a long pull back to the tiny old man at the glass
const S14a = (f: number) => dolly([BX + 0.5, 1.75, -3.8], [BX, 1.72, -6.4], pushK(f, 1140, 0.003), { fov: 38, roll: -0.04 });
const S14b = (): Shot => ({ pos: [BX + 0.4, 2.4, 0.8], look: [BX, 2.1, -8], fov: 58, roll: 0.03 });

export const CAMS: Record<number, Key[]> = {
  1: [{ f: 0, s: S1a }], 2: [{ f: 123, s: S2a }], 3: [{ f: 291, s: S3a }], 4: [{ f: 372, s: S4a }], 5: [{ f: 429, s: S5a }],
  6: [{ f: 495, s: S6a }], 7: [{ f: 594, s: S7a }], 8: [{ f: 672, s: S8a }], 9: [{ f: 750, s: S9a }], 10: [{ f: 855, s: S10a }],
  11: [{ f: 918, s: S11a }], 12: [{ f: 972, s: S12a }], 13: [{ f: 1050, s: S13a }], 14: [{ f: 1140, s: S14a }, { f: 1215, dur: 75, s: S14b }],
};

/** impact kicks (s, gain): flip sign every frame, decay over 7 f */
const KICKS: [number, number][] = [[W_ACENDEM, 0.3], [W_NOVENTA, 0.6], [W_TENTA + 0.1, 0.6], [W_ABRIR + 0.1, 0.6], [W_PORTAS + 0.1, 0.6], [W_BLINDADAS + 0.3, 0.8],
  [W_COMANDO + 0.45, 0.5], [W_NINGUEM, 0.6], [W_INTERROMPIDO, 0.9], [W_ROBOS, 0.4], [W_ENVELHECER, 0.5]];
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
export const DOF: Dof[] = [
  { f: 0, cInf: 12, focus: () => [POD_X - 0.3, 0.95, 0] },
  { f: 123, cInf: 8, focus: () => [PX, 1.5, -2.4] },
  { f: 291, cInf: 5, focus: (f) => [0, 1.1, walkZ(T(f))] },
  { f: 372, cInf: 0 },
  { f: 429, cInf: 9, focus: (f) => [-TUBE_X, 1.5, -30 - 3.0 * (T(f) - 14.3) - 2] },
  { f: 495, cInf: 13, focus: () => [-TUBE_X, 1.5, Z6 - 0.15] },
  { f: 594, cInf: 8, focus: () => [0, 1.4, ZD + 0.8] },
  { f: 672, cInf: 9, focus: () => [BX - 0.2, 1.5, -4.3] },
  { f: 750, cInf: 8, focus: () => [BX - 0.2, 1.6, -4.3] },
  { f: 855, cInf: 12, focus: () => [BX + 0.3, 1.7, -4.3] },
  { f: 918, cInf: 7, focus: () => [BX, 1.4, -3.2] },
  { f: 972, cInf: 11, focus: () => [BX, 1.4, -3.2] },
  { f: 1050, cInf: 8, focus: () => [BX, 1.6, -6.4] },
  { f: 1140, cInf: 13, focus: () => [BX, 1.72, -6.4] },
  { f: 1215, dur: 60, cInf: 4, focus: () => [BX, 1.4, -6.4] },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};
