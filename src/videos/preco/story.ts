// "Preco": vertical short (24 fps). The number over each head = the price they would accept to betray you.
// Julia 2 mi (0 at the door, hidden at the end), Beto 300 -> 5 mil -> 80 mil -> 900 mil -> 9 mi.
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
export const XD = 40, XB = 80;          // door (night) / home
export const LZ = 3.0;                  // people stand at z = 3 in the lobby (empresa/cafe), camera looks toward +z
export const PZ0 = 2.5;                 // the two of you at the door
export const HZ = 1.4;                  // home: people stand at z = 1.4
export const DJ: V3 = [XD + 0.3, 0, 2.9];   // Julia at the door
export const DH: V3 = [XD - 0.5, 0, 1.7];  // you at the door

// ---------------- beats (word onsets, s) ----------------
export const W = {
  N2: tw("2"), BETO: tw("sobre", 1), N300: tw("300"), VE: tw("você entende"), OBETO: tw("o beto"), VIRA: tw("vira"), VP: tw("você paga"),
  ALMOCO: tw("almoço"), AUMENTO: tw("aumento"), CARRO: tw("carro"), ELE: tw("ele devolve"), CHAVES: tw("chaves"), NUNCA: tw("nunca"), SOTAVA: tw("só tava"),
  MESMO: tw("mesmo assim"), SOBE: tw("sobe"), N5: tw("5"), N80: tw("80"), N900: tw("900"), CASA: tw("em casa"), OLHANDO: tw("olhando"), PARA: tw("ela para"),
  NOITE: tw("na noite"), N9: tw("9"), CORRE: tw("corre"), ESTA: tw("está"), NUMDELA: tw("número dela"), ZERO: tw("zero"), VPERG: tw("você pergunta"),
  EUSO: tw("eu só"), VFECHA: tw("você fecha"), SEGURA: tw("segura"), PELA: tw("pela primeira"), VALE: tw("vale"), FICA: tw("e ela fica"),
};

// ---------------- shots ----------------
export type Place = "lobby" | "home" | "door";
export type ShotDef = { id: number; a: number; b: number; light: "day"; place: Place; dark?: boolean };
const fr = (s: number) => Math.round(s * FPS);
const S = (id: number, a: number, b: number, place: Place, dark = false): ShotDef => ({ id, a: fr(a), b: b < 0 ? TOTAL : fr(b), light: "day", place, dark });
export const SHOTS: ShotDef[] = [
  S(1, 0, W.BETO, "lobby"), S(2, W.BETO, W.VE, "lobby"), S(3, W.VE, W.OBETO, "lobby"), S(4, W.OBETO, W.VIRA, "lobby"), S(5, W.VIRA, W.VP, "lobby"),
  S(6, W.VP, W.ELE, "lobby"), S(7, W.ELE, W.MESMO, "lobby"), S(8, W.MESMO, W.CASA, "lobby"),
  S(9, W.CASA, W.OLHANDO, "home"), S(10, W.OLHANDO, W.PARA, "home"), S(11, W.PARA, W.NOITE, "home"),
  S(12, W.NOITE, W.CORRE, "lobby", true), S(13, W.CORRE, W.ESTA, "lobby", true),
  S(14, W.ESTA, W.NUMDELA, "door", true), S(15, W.NUMDELA, W.VPERG, "door", true), S(16, W.VPERG, W.EUSO, "door", true),
  S(17, W.EUSO, W.VFECHA, "door", true), S(18, W.VFECHA, W.PELA, "door", true), S(19, W.PELA, W.FICA, "door", true), S(20, W.FICA, -1, "door", true),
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
  1: (t) => ({ pos: [0.05, 1.55, lerp(0.4, 1.0, g(t, 0, W.BETO))], look: [0, 1.7, LZ], fov: 34 }),
  2: (t) => { const u = Ut(t, W.BETO, W.VE); return { pos: [0.65, 0.8, 0.5], look: [0, lerp(1.45, 1.6, u), LZ], fov: lerp(46, 40, u) }; },
  3: (t) => ({ pos: [0, 1.5, lerp(1.0, 0.4, g(t, W.VE, W.OBETO))], look: [0, 1.55, LZ], fov: 36 }),
  4: (t) => ({ pos: [0.25, 1.5, 0.5 + 0.2 * Ut(t, W.OBETO, W.VIRA)], look: [0.0, 1.5, LZ], fov: 40 }),
  5: (t) => { const u = g(t, W.VIRA, W.VP); return { pos: [0.02, 1.5, lerp(1.7, 0.5, u)], look: [0, lerp(1.5, 1.4, u), LZ], fov: lerp(28, 38, u) }; },
  6: (t) => ({ pos: [-0.2, 1.5, 0.5 + 0.4 * Ut(t, W.VP, W.ELE)], look: [0.05, 1.55, LZ], fov: 42 }),
  7: (t) => ({ pos: [0.1, 1.5, lerp(0.5, 0.9, Ut(t, W.ELE, W.MESMO))], look: [0, 1.5, LZ], fov: 38 }),
  8: (t) => { const u = g(t, W.MESMO, W.N5 - 0.3); return { pos: [0.05, 1.5, 0.6], look: [0, lerp(1.45, 1.85, u), LZ], fov: lerp(38, 42, u) }; },
  9: (t) => ({ pos: [XB, 1.5, lerp(-1.5, -1.1, Ut(t, W.CASA, W.OLHANDO))], look: [XB, 1.45, HZ], fov: 44 }),
  10: (t) => { const u = g(t, W.OLHANDO, W.PARA); return { pos: [XB - 0.1, 1.5, -0.9], look: [XB - 0.42, lerp(1.5, 1.95, u), HZ], fov: 42 }; },
  11: (t) => ({ pos: [XB - 0.42, 1.6, lerp(-1.0, -0.6, Ut(t, W.PARA, W.NOITE))], look: [XB - 0.42, 1.75, HZ], fov: 36 }),
  12: (t) => ({ pos: [0.1, 1.5, 0.5 + 0.3 * Ut(t, W.NOITE, W.CORRE)], look: [0.0, 1.7, LZ], fov: 38 }),
  13: (t) => { const x = lerp(-2.4, 2.4, smooth(Ut(t, W.CORRE, W.ESTA))); return { pos: [x, 1.2, -0.2], look: [x, 1.1, LZ], fov: 36 }; },
  14: (t) => ({ pos: [XD - 0.1, 1.5, lerp(-0.8, -0.3, Ut(t, W.ESTA, W.NUMDELA))], look: [XD + 0.25, 1.4, DJ[2]], fov: 44 }),
  15: (t) => { const u = g(t, W.NUMDELA, W.ZERO); return { pos: [XD + 0.3, 1.55, lerp(1.2, 0.7, u)], look: [XD + 0.3, 1.8, DJ[2]], fov: 36 }; },
  16: (t) => ({ pos: [XD - 0.1, 1.5, -0.4 + 0.2 * Ut(t, W.VPERG, W.EUSO)], look: [XD + 0.3, 1.5, DJ[2]], fov: 40 }),
  17: (t) => ({ pos: [XD + 0.3, 1.5, lerp(0.6, 0.3, Ut(t, W.EUSO, W.VFECHA))], look: [XD + 0.3, 1.65, DJ[2]], fov: 36 }),
  18: (t) => ({ pos: [XD, 1.3, lerp(-2.2, -1.6, Ut(t, W.VFECHA, W.PELA))], look: [XD, 1.35, PZ0], fov: 46 }),
  19: (t) => { const u = g(t, W.PELA, W.VALE); return { pos: [XD + 0.3, 1.5, 0.4], look: [XD + 0.3, lerp(1.3, 2.0, u), DJ[2]], fov: 40 }; },
  20: (t) => ({ pos: [XD, 1.3, lerp(-1.9, -1.2, Ut(t, W.FICA, TOTAL / FPS))], look: [XD, 1.35, PZ0], fov: 46 }),
};
/** impact kicks (s, gain): flip sign every frame, decay over 7 f */
const KICKS: [number, number][] = [[W.N300, 0.5], [W.N5, 0.5], [W.N80, 0.7], [W.N900, 0.9], [W.N9, 1.3], [W.ZERO, 1.3]];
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
  1: at(0, 1.6, LZ), 2: at(0, 1.6, LZ), 3: at(0, 1.6, LZ), 4: at(0, 1.6, LZ), 5: at(0, 1.6, LZ), 6: at(0, 1.6, LZ), 7: at(0, 1.6, LZ), 8: at(0, 1.6, LZ),
  9: at(XB, 1.6, HZ), 10: at(XB - 0.3, 1.6, HZ), 11: at(XB - 0.42, 1.6, HZ), 12: at(0, 1.6, LZ), 13: at(0, 1.2, LZ),
  14: at(XD + 0.3, 1.5, DJ[2]), 15: at(XD + 0.3, 1.6, DJ[2]), 16: at(XD + 0.3, 1.6, DJ[2]), 17: at(XD + 0.3, 1.6, DJ[2]), 18: at(XD, 1.4, PZ0), 19: at(XD + 0.3, 1.6, DJ[2]), 20: at(XD, 1.4, PZ0),
};
export const DOF: Dof[] = SHOTS.map((s) => ({ f: s.a, cInf: 7, focus: FOC[s.id] }));
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  return { cInf: DOF[i].cInf, focus: DOF[i].focus };
};
