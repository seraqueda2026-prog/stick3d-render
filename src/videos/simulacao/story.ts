// "A simulação": an agent in a suit fires five point-blank shots, the hero bends back and the bullets crawl past in
// slow motion; the city turns out to be green code made by machines; he runs the rooftops and leaps a gap, agents bend
// the rules and take over anyone plugged in, and he ends cornered in a dead-end corridor facing the barrel, knowing his
// real body (in a chair, cables in his head) dies too. Shots are anchored on the ElevenLabs "Will" word timings
// (words.json): story time = output time (no warp).
export const FPS = 30;
export const VOICE_END = 37.68;
export const TOTAL = 1185;                      // 39.5 s: voice + 1.8 s tail
export const OUT_FRAMES = TOTAL;
export const storyF = (f: number) => f;
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 3;
export const easeIn = (u: number) => clamp01(u) ** 2;

// ---------------- places ----------------
/** city grid: towers centred on (i * PITCH, j * PITCH), half-size HALF; streets between (PITCH - 2 HALF wide) */
export const PITCH = 30, HALF = 10, GRID = 4;
/** roof A (centre tower, where it starts and the run begins) and roof B (east tower, the landing) */
export const RA = 30, RB = 26;
/** roof A spots: the agent and the hero, point blank */
export const AGENT_AT: V3 = [-1.5, RA, 0], HERO_AT: V3 = [0.5, RA, 0];
/** street corner where the people turn into agents */
export const CORNER: V3 = [15, 0, 15];
/** the dead-end corridor (far from town, x = CX), runs from z = 0 to the wall at z = CZ */
export const CX = 500, CZ = -26, CW = 1.3, CH = 2.9;
/** the real world: the chair room (x = PX) */
export const PX = -500;
/** run + jump on the rooftops (story time s) */
export const RUN0 = 18.3, JUMP0 = 20.08, LAND = 21.62;
export const runX = (t: number) => (t < JUMP0 ? -4 + 7.6 * (t - RUN0) : t < LAND ? 9.53 + (23.5 - 9.53) * (t - JUMP0) / (LAND - JUMP0) : 23.5 + 6 * (t - LAND));
export const runY = (t: number) => {
  if (t < JUMP0) return RA;
  if (t >= LAND) return RB;
  const u = (t - JUMP0) / (LAND - JUMP0);
  return RA + (RB - RA) * u + 4 * 4 * u * (1 - u) * 1.25;
};

// ---------------- shots ----------------
export type Light = "day" | "golden" | "night";
export type ShotDef = { id: number; a: number; b: number; light: Light; place: string; tau: (t: number) => number };
const S = (id: number, a: number, b: number, light: Light, place: string): ShotDef => ({ id, a, b, light, place, tau: (t) => t });
export const SHOTS: ShotDef[] = [
  S(1, 0, 69, "night", "shots"),         // 0.0-2.3   "Cinco tiros à queima-roupa."
  S(2, 69, 222, "night", "bullet"),      // 2.3-7.4   "Mas o seu corpo entorta o ar, e todas as balas passam em câmera lenta."
  S(3, 222, 303, "night", "truth"),      // 7.4-10.1  "Você acaba de descobrir a verdade:"
  S(4, 303, 468, "night", "city"),       // 10.1-15.6 "a cidade, os prédios, a própria gravidade... são só linhas de código."
  S(5, 468, 549, "night", "machines"),   // 15.6-18.3 "Uma simulação criada por máquinas."
  S(6, 549, 664, "night", "run"),        // 18.3-22.1 "Você corre pelos telhados, salta distâncias impossíveis."
  S(7, 664, 750, "night", "rules"),      // 22.1-25.0 "Mas os agentes dobram as regras do sistema"
  S(8, 750, 876, "night", "swarm"),      // 25.0-29.2 "e surgem em qualquer corpo conectado à rede, cercando você."
  S(9, 876, 969, "night", "hall"),       // 29.2-32.3 "Sem saída, num corredor de prédio, você encara"
  S(10, 969, 1005, "night", "barrel"),   // 32.3-33.5 "o cano da arma."
  S(11, 1005, 1090, "night", "face"),    // 33.5-36.3 "Porque morrer aqui dentro também mata o seu corpo"
  S(12, 1090, TOTAL, "night", "real"),   // 36.3-39.5 "real, lá fora."
];
export const EXTRA: ShotDef[] = [];
export const ALL: ShotDef[] = [...SHOTS, ...EXTRA];
export const XFADE: Record<number, number> = { 12: 10 };
/** 4-frame white pops: after the hook, on "código" */
export const FLASHES = [69, 448];
/** the frame fades to black at the very end (s, duration) */
export const BLACK_AT = 38.2, BLACK_DUR = 1.2;
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => {
  for (const s of SHOTS) {
    const x = XFADE[s.id];
    if (x && f >= s.a - x / 2 && f < s.a + x / 2) return [{ id: s.id - 1, alpha: 1 }, { id: s.id, alpha: (f - (s.a - x / 2) + 1) / (x + 1) }];
  }
  return [{ id: shotAt(f).id, alpha: 1 }];
};

// ---------------- beats (word onsets, s) ----------------
/** the five shots (muzzle flashes) */
export const SHOTS_T = [0.12, 0.5, 0.86, 1.2, 1.56];
export const W_ENTORTA = 3.2, W_AR = 3.92, W_BALAS = 5.28, W_CAMERA = 6.28, W_LENTA = 6.72;
export const W_DESCOBRIR = 8.6, W_VERDADE = 9.12;
export const W_CIDADE = 10.16, W_PREDIOS = 11.2, W_GRAVIDADE = 12.64, W_LINHAS = 14.32, W_CODIGO = 14.96;
export const W_SIMULACAO = 16.0, W_MAQUINAS = 17.36;
export const W_CORRE = 18.72, W_TELHADOS = 19.28, W_SALTA = 20.08, W_IMPOSSIVEIS = 21.08;
export const W_AGENTES = 22.76, W_DOBRAM = 23.28, W_REGRAS = 23.84, W_SISTEMA = 24.24;
export const W_SURGEM = 25.16, W_QUALQUER = 25.68, W_CORPO = 26.24, W_CONECTADO = 26.64, W_REDE = 27.2, W_CERCANDO = 27.72;
export const W_SEM = 29.24, W_CORREDOR = 30.24, W_ENCARA = 31.84, W_CANO = 32.44, W_ARMA = 32.88;
export const W_MORRER = 33.72, W_DENTRO = 34.32, W_MATA = 35.32, W_REAL = 36.44, W_FORA = 37.12;
/** the people who turn into agents (s) */
export const TURN = [W_SURGEM, W_QUALQUER, W_CORPO, W_CONECTADO];
/** code look 0..1 of the whole city per shot (the world swaps materials) */
export const codeAt = (id: number, t: number) => {
  if (id === 4) return t >= W_CODIGO - 0.02 ? 1 : 0;
  if (id === 5) return 1;
  if (id === 7) return (t > W_DOBRAM && t < W_DOBRAM + 0.2) || (t > W_SISTEMA && t < W_SISTEMA + 0.27) ? 1 : 0;
  return 0;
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
const [HX, , HZ] = HERO_AT;

// 1: side two-shot on roof A: the agent (left) fires five times into the hero (right), point blank
const S1a = (f: number) => dolly([-0.5, RA + 1.5, 6.2], [-0.5, RA + 1.15, 0], pushK(f, 0, 0.004), { fov: 50, roll: -0.03 });
// 2: bullet time: the camera orbits the leaning hero while the bullets crawl past
const S2a = (f: number): Shot => {
  const u = (f - 69) / 153, a = -1.05 + 2.0 * u, r = 5.2 - 0.6 * u;
  return { pos: [HX + r * Math.sin(a), RA + 1.25 + 0.4 * Math.sin(u * Math.PI), HZ + r * Math.cos(a)], look: [HX + 0.2, RA + 1.2, HZ], fov: 52, roll: 0.05 * Math.sin(u * 3) };
};
// 3: close on his face as he understands (code rain on screen)
const S3a = (f: number) => dolly([HX + 0.55, RA + 1.78, 2.3], [HX, RA + 1.62, 0], pushK(f, 222, 0.004), { fov: 38 });
// 4: crane over the night city; on "código" it turns into green code
const S4a = (f: number): Shot => ({ pos: [-34 + 0.02 * (f - 303), 34 + 0.08 * (f - 303), 52], look: [22, 16 + 0.03 * (f - 303), -18], fov: 56, roll: -0.04 });
// 5: the code city from above, the machines hanging in the sky
const S5a = (f: number) => dolly([-28, 52, 62], [18, 50, -14], pushK(f, 468, 0.003), { fov: 60, roll: 0.05 });
// 6: tracking beside him along roof A, the leap over the street to roof B
const S6a = (f: number): Shot => {
  const t = T(f), x = runX(t), y = runY(t), lift = smooth((t - JUMP0) / 0.4) * (1 - smooth((t - LAND + 0.1) / 0.5));
  return { pos: [x - 1.0, y + 1.9 + 1.0 * lift, 6.5 + 2.0 * lift], look: [x + 1.0, y + 1.0, 0], fov: 52 + 4 * lift, roll: -0.03 };
};
// 7: low angle on the agent at the far edge of roof B
const S7a = (f: number) => dolly([31.5, RB + 0.7, 5.0], [35, RB + 1.6, -1.5], pushK(f, 664, 0.004), { fov: 46, roll: 0.06 });
// 8: street corner: low among the people, then the crane up as the agents close in
const [CXr, , CZr] = CORNER;
const S8a = (f: number) => dolly([CXr + 1.2, 1.6, CZr + 6.8], [CXr, 1.25, CZr], pushK(f, 750, 0.0025), { fov: 54 });
const S8b = (f: number): Shot => ({ pos: [CXr + 0.8, 4.4 + 0.01 * (f - 822), CZr + 6.8], look: [CXr, 0.8, CZr], fov: 56, roll: 0.04 });
// 9: over the agent's shoulder down the dead-end corridor, the hero at the wall
const S9a = (f: number) => dolly([CX + 0.3, 1.85, CZ + 0.35], [CX - 0.15, 1.35, CZ + 9], pushK(f, 876, 0.0008), { fov: 56, roll: 0.02 });
// 10: his point of view: the barrel
const S10a = (f: number) => dolly([CX + 0.05, 1.68, CZ + 1.6], [CX, 1.55, CZ + 6.5], pushK(f, 969, 0.008), { fov: 44 });
// 11: close on his face
const S11a = (f: number) => dolly([CX + 0.4, 1.8, CZ + 3.0], [CX, 1.62, CZ + 0.8], pushK(f, 1005, 0.004), { fov: 40, roll: -0.05 });
// 12: the real world: his body in the chair, cables in the head, red light
const S12a = (f: number) => dolly([PX + 0.6, 1.45, 3.6], [PX, 1.1, 0], pushK(f, 1085, 0.003), { fov: 46 });

export const CAMS: Record<number, Key[]> = {
  1: [{ f: 0, s: S1a }],
  2: [{ f: 69, s: S2a }],
  3: [{ f: 222, s: S3a }],
  4: [{ f: 303, s: S4a }],
  5: [{ f: 468, s: S5a }],
  6: [{ f: 549, s: S6a }],
  7: [{ f: 664, s: S7a }],
  8: [{ f: 750, s: S8a }, { f: 822, dur: 36, s: S8b }],
  9: [{ f: 876, s: S9a }],
  10: [{ f: 969, s: S10a }],
  11: [{ f: 1005, s: S11a }],
  12: [{ f: 1080, s: S12a }],
};

/** impact kicks (s, gain): flip sign every frame, decay over 7 f */
const KICKS: [number, number][] = [...SHOTS_T.map((t) => [t, 0.5] as [number, number]), [W_ENTORTA, 0.3], [W_CODIGO, 0.8], [LAND, 1.0],
  [W_DOBRAM, 0.5], [W_SISTEMA, 0.5], [W_CERCANDO, 0.4], [W_CANO, 0.6], [W_REAL, 0.5]];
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
  { f: 0, cInf: 8, focus: () => [-0.5, RA + 1.4, 0] },
  { f: 69, cInf: 11, focus: () => [HX, RA + 1.2, HZ] },
  { f: 222, cInf: 14, focus: () => [HX, RA + 1.62, HZ] },
  { f: 303, cInf: 0 },
  { f: 549, cInf: 5, focus: (f) => [runX(T(f)), runY(T(f)) + 1.1, 0] },
  { f: 664, cInf: 10, focus: () => [35, RB + 1.6, -1.5] },
  { f: 750, cInf: 8, focus: () => [CXr, 1.3, CZr] },
  { f: 822, dur: 30, cInf: 0 },
  { f: 876, cInf: 6, focus: () => [CX, 1.4, CZ + 7] },
  { f: 969, cInf: 12, focus: () => [CX, 1.55, CZ + 5.4] },
  { f: 1005, cInf: 13, focus: () => [CX, 1.65, CZ + 0.8] },
  { f: 1090, cInf: 9, focus: () => [PX, 1.3, 0] },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};
