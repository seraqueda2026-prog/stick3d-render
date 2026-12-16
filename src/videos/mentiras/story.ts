// "Mentiras": 50 s vertical short (24 fps). Everyone has a number over the head = the lies they have told in their life.
// Girlfriend 3, best friend 4.812 (ticks up while he talks), boss 2.000, father steady, you (only in the mirror) 1, her 4.
// Shots are anchored on the ElevenLabs "Will" narration: words.json = script words with whisper start/end (s), story time = output time.
import words from "./words.json";
export const FPS = 24;
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 3;
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
export const T = (f: number) => f / FPS;
export const storyF = (f: number) => Math.round(f);
export const glide = (u: number) => { const x = clamp01(u); return x * x * x * (x * (6 * x - 15) + 10); };
const Ut = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));

type Wd = { w: string; start: number; end: number };
const WD = words as Wd[];
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
const TOK = WD.map((x) => norm(x.w));
export const VOICE_END = WD[WD.length - 1].end;
export const TOTAL = Math.round((VOICE_END + 1.3) * FPS);
export const OUT_FRAMES = TOTAL;
/** start (s) of the n-th occurrence of a phrase (normalised words) */
export const tw = (phrase: string, nth = 0): number => {
  const p = phrase.split(/\s+/).map(norm); let seen = 0;
  for (let i = 0; i + p.length <= TOK.length; i++) if (p.every((q, k) => TOK[i + k] === q)) { if (seen++ === nth) return WD[i].start; }
  throw new Error("anchor not found: " + phrase + " #" + nth);
};

// ---------------- places ----------------
export const XO = 40, XB = 80, XH = 20;
export const LZ = 3.0;                              // people stand at z = 3 in the lobby, camera looks toward +z
export const DESK: V3 = [XO + 12, 0, -1.0];         // boss seated
export const HERO_D: V3 = [XO + 12.1, 0, 0.5];      // you, standing at his desk
export const HERO_H: V3 = [XH, 0, -1.0];            // you, in the dark hallway
export const MIRROR_Z = -2.0;
export const HERO_B: V3 = [XB - 0.25, 0, -0.85];
export const REFL_B: V3 = [XB - 0.25, 0, 2 * MIRROR_Z + 0.85];
export const HZ = 1.4;                              // home: people stand at z = 1.4

// ---------------- beats (word onsets, s) ----------------
export const W = {
  N3: tw("3"), AMIGO: tw("sobre", 1), N4812: tw("4.812"), RI: tw("ri"), PERC: tw("perceber"), SOBE: tw("sobe"),
  TK: [tw("cada", 0), tw("frase"), tw("ele", 0), tw("fala")],
  ENTENDE: tw("entende"), TOTAL: tw("total"), SO: tw("só"), MENTE: tw("mente"), FRENTE: tw("frente"),
  CHEFE: tw("chefe"), DEMITIR: tw("demitir"), SALTA: tw("salta"), D2000: tw("2.000"), PERG2: tw("pergunta", 1),
  PAI: tw("pai"), ORGULHO: tw("orgulho"), MEXE: tw("mexe"), PELA: tw("pela"), CHORA: tw("chora"), ALIVIO: tw("alívio"),
  CASA: tw("em casa"), AMA: tw("você me ama"), RESP: tw("responde"), SIM: tw("sim"), ESPELHO: tw("espelho"), N1: tw("1"),
  SORRI: tw("sorri"), DELA: tw("dela"), N4: tw("4"), VEND: tw("você", 1),
};

// ---------------- shots ----------------
export type Place = "lobby" | "office" | "bath";
export type ShotDef = { id: number; a: number; b: number; light: "day"; place: Place; dark?: boolean };
const fr = (s: number) => Math.round(s * FPS);
const S = (id: number, a: number, b: number, place: Place, dark = false): ShotDef => ({ id, a: fr(a), b: b < 0 ? TOTAL : fr(b), light: "day", place, dark });
export const SHOTS: ShotDef[] = [
  S(1, 0, W.AMIGO, "lobby"), S(2, W.AMIGO, tw("você", 0), "lobby"), S(3, tw("você", 0), W.SOBE, "lobby"), S(4, W.SOBE, W.ENTENDE, "lobby"),
  S(5, W.ENTENDE, W.TOTAL, "lobby"), S(6, W.TOTAL, W.SO, "lobby"), S(7, W.SO, W.VEND, "lobby"),
  S(8, W.VEND, 25.2, "office"), S(9, 25.2, W.PERG2, "office"), S(10, W.PERG2, 29.5, "lobby"), S(11, 29.5, W.PELA, "lobby"),
  S(12, W.PELA, W.CASA, "office", true), S(13, W.CASA, W.RESP - 0.1, "bath"), S(14, W.RESP - 0.1, tw("olha", 0), "bath"),
  S(15, tw("olha", 0), W.SORRI - 0.12, "bath"), S(16, W.SORRI - 0.12, tw("sobre", 2), "bath"), S(17, tw("sobre", 2), -1, "bath"),
];
export const ALL: ShotDef[] = SHOTS;
export const layersAt = (f: number): { id: number; alpha: number }[] => [{ id: (SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1]).id, alpha: 1 }];
/** the last 3 frames are black (hard cut) */
export const blackAt = (f: number) => f >= TOTAL - 3;

// ---------------- camera ----------------
export type Cam = { pos: V3; look: V3; fov: number; roll: number };
type Shot = Partial<Cam> & { pos: V3; look: V3 };
const g = (t: number, a: number, b: number) => glide(Ut(t, a, b));
const C: Record<number, (t: number) => Shot> = {
  1: (t) => ({ pos: [0.05, 1.55, lerp(0.4, 1.0, g(t, 0, W.AMIGO))], look: [0, 1.62, LZ], fov: 34 }),
  2: (t) => { const u = Ut(t, W.AMIGO, 8.72); return { pos: [0.65, 0.8, 0.5], look: [0, lerp(1.45, 1.55, u), LZ], fov: lerp(46, 40, u) }; },
  3: (t) => ({ pos: [0, 1.5, lerp(1.0, 0.4, g(t, 8.72, W.SOBE))], look: [0, 1.55, LZ], fov: 36 }),
  4: (t) => ({ pos: [0.25, 1.5, 0.5 + 0.2 * Ut(t, W.SOBE, W.ENTENDE)], look: [0.0, 1.5, LZ], fov: 40 }),
  5: (t) => { const u = g(t, W.ENTENDE, W.TOTAL); return { pos: [0.02, 1.5, lerp(1.7, 0.5, u)], look: [0, lerp(1.5, 1.4, u), LZ], fov: lerp(28, 38, u) }; },
  6: (t) => { const x = lerp(-1.65, 1.65, smooth(Ut(t, W.TOTAL, W.SO))); return { pos: [x, 1.5, -0.4], look: [x, 1.6, LZ], fov: 48 }; },
  7: (t) => ({ pos: [-0.2, 1.5, 0.5 + 0.4 * Ut(t, W.SO, W.VEND)], look: [0.05, 1.5, LZ], fov: 40 }),
  8: (t) => { const u = Ut(t, W.VEND, 25.2); return { pos: [DESK[0] + 5.2 - 0.3 * u, 1.4, -0.25], look: [DESK[0], 1.35, -0.25], fov: 42 }; },
  9: (t) => { const k = g(t, 25.34, 25.8); return { pos: [DESK[0] + 0.45, lerp(1.3, 1.35, k), lerp(2.0, 1.5, k)], look: [DESK[0] - 0.05, lerp(1.4, 1.55, k), DESK[2]], fov: lerp(46, 40, k) }; },
  10: (t) => ({ pos: [-0.05, 1.45, 0.3 + 0.2 * Ut(t, W.PERG2, 29.5)], look: [0.25, 1.5, 3.1], fov: 42 }),
  11: (t) => ({ pos: [0.3, 1.55, lerp(1.2, 1.0, Ut(t, 29.5, W.PELA))], look: [0.3, 1.6, 3.1], fov: 34 }),
  12: (t) => { const u = Ut(t, W.PELA, W.CASA); return { pos: [XH, 1.4, lerp(1.5, 0.9, u)], look: [XH, 1.4, HERO_H[2]], fov: lerp(38, 34, u) }; },
  13: (t) => ({ pos: [XB, 1.5, lerp(-1.6, -1.2, Ut(t, W.CASA, W.RESP))], look: [XB, 1.45, HZ], fov: 50 }),
  14: () => ({ pos: [XB + 0.42, 1.5, -0.5], look: [XB + 0.42, 1.55, HZ], fov: 44 }),
  15: (t) => { const u = g(t, tw("olha", 0), W.SORRI - 0.12); return { pos: [XB + 0.32, 1.6, lerp(1.0, 0.45, u)], look: [XB - 0.15, 1.6, -3.0], fov: 40 }; },
  16: (t) => ({ pos: [XB, 1.6, lerp(-0.3, -0.1, Ut(t, W.SORRI - 0.12, tw("sobre", 2)))], look: [XB, 1.72, HZ], fov: 36 }),
  17: (t) => ({ pos: [XB, 1.55, -0.6], look: [XB, lerp(1.25, 1.62, g(t, tw("sobre", 2), tw("sobre", 2) + 1.8)), HZ], fov: 36 }),
};
/** impact kicks (s, gain): flip sign every frame, decay over 7 f */
const KICKS: [number, number][] = [[W.N4812, 0.5], [W.D2000, 0.7], [W.N1, 1.0], [W.N4, 1.3]];
export const kickAt = (t: number) => {
  let a = 0;
  for (const [t0, k] of KICKS) { const n = Math.floor((t - t0) * FPS + 1e-6); if (n >= 0 && n < 7) a += k * (n % 2 ? -1 : 1) * (1 - n / 7) ** 1.5; }
  return a;
};
export const camAt = (id: number, f: number): Cam => {
  const base: Cam = { fov: 40, roll: 0, ...C[id](T(f)) };
  const a = kickAt(T(f));
  if (!a) return base;
  const d: V3 = [base.look[0] - base.pos[0], base.look[1] - base.pos[1], base.look[2] - base.pos[2]];
  const L = Math.hypot(...d), h = Math.hypot(d[0], d[2]) || 1;
  const m = (3 / 640) * Math.tan((base.fov * Math.PI) / 360) * L * a;
  return { ...base, look: [base.look[0] - (d[2] / h) * m, base.look[1] + 0.6 * m, base.look[2] + (d[0] / h) * m], roll: base.roll + a * 0.004 };
};

// ---------------- lens ----------------
export type Dof = { f: number; cInf: number; focus?: (f: number) => V3 };
const at = (x: number, y: number, z: number): ((f: number) => V3) => () => [x, y, z];
const FOC: Record<number, ((f: number) => V3) | undefined> = {
  1: at(0, 1.6, LZ), 2: at(0, 1.6, LZ), 3: at(0, 1.6, LZ), 4: at(0, 1.6, LZ), 5: at(0, 1.6, LZ), 6: (f) => [lerp(-1.65, 1.65, smooth(Ut(T(f), W.TOTAL, W.SO))), 1.6, LZ],
  7: at(0, 1.6, LZ), 8: at(DESK[0], 1.5, -0.1), 9: at(DESK[0], 1.5, DESK[2]), 10: at(0.3, 1.6, 3.1), 11: at(0.3, 1.6, 3.1), 12: at(XH, 1.6, HERO_H[2]),
  13: at(XB, 1.6, HZ), 14: at(XB + 0.42, 1.6, HZ), 15: at(REFL_B[0], 1.8, REFL_B[2]), 16: at(XB, 1.7, HZ), 17: at(XB, 1.7, HZ),
};
export const DOF: Dof[] = SHOTS.map((s) => ({ f: s.a, cInf: s.id === 6 ? 5 : 7, focus: FOC[s.id] }));
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  return { cInf: DOF[i].cInf, focus: DOF[i].focus };
};
