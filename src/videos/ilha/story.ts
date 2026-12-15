// "A ilha": YouTube short (16:9, 24 fps) in the flat-characters-in-a-3D-toon-world style. One castaway, one island.
// Shots are anchored on the ElevenLabs "Will" narration: words.json = script words with start/end seconds, story time = output time.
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

// ---------------- word anchors ----------------
type Wd = { w: string; start: number; end: number };
const WD = words as Wd[];
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
const TOK = WD.map((x) => norm(x.w));
export const VOICE_END = WD[WD.length - 1].end;
export const TOTAL = Math.round((VOICE_END + 1.6) * FPS);
export const OUT_FRAMES = TOTAL;
/** start (s) of the n-th occurrence of a phrase (normalised words) */
export const tw = (phrase: string, nth = 0): number => {
  const p = phrase.split(/\s+/).map(norm); let seen = 0;
  for (let i = 0; i + p.length <= TOK.length; i++) if (p.every((q, k) => TOK[i + k] === q)) { if (seen++ === nth) return WD[i].start; }
  throw new Error("anchor not found: " + phrase + " #" + nth);
};

// ---------------- places (metres; x east, z toward the sea, y up) ----------------
export const LAND: V3 = [3, 0, 7];       // where you wake up
export const WELL: V3 = [-2.6, 0, 5.2];
export const FIRE: V3 = [1.2, 0, 4.4];
export const SHEL: V3 = [-6.6, 0, 4.8];
export const KILN: V3 = [-6, 0, -2.4];
export const ORE: V3 = [-8.4, 0, -4.4];
export const HOUSE: V3 = [5.8, 0, -0.8];
export const GARD: V3 = [9.2, 0, 2.6];
export const TRAPS: V3 = [13.2, 0, 7.0];
export const WHEEL: V3 = [3.2, 0, -4.7];
export const RADIO: V3 = [9.6, 0, -6.2];
export const LAMP: V3 = [3.4, 0, 2.2];
export const BOAT0: V3 = [-1.4, 0, 8.6];
export const CHAIR: V3 = [2.6, 0, 3.2];   // your seat by the lamp; the empty one is 1.1 m to the right
export const PALM_TALK: V3 = [6.4, 0, 4.4];
export const FILTER: V3 = [-0.4, 0, 6.2];

// ---------------- piece timeline (when each thing is built) ----------------
export const TP = {
  well: [tw("cava"), 3.0], filter: [tw("filtra"), 1.2], fire: [tw("ferve"), 0.6], shelter: [tw("cobre"), 3.0],
  kiln: [tw("forno"), 3.0], house: [tw("levanta"), 4.0], garden: [tw("horta"), 2.5], traps: [tw("armadilhas"), 1.5], barrels: [tw("coleta"), 1.5],
  wheel: [tw("com fio"), 2.0], boat: [tw("barco a vela"), 4.0], radio: [tw("transmissor"), 3.5], lamp: [tw("mas na noite"), 0.3], chairs: [tw("no fim do"), 1.0],
} as Record<string, [number, number]>;
/** boat: pushed to the water, then sails off. Returns [x, z, heading yaw, sail 0..1] */
export const T_PUSH = tw("empurra"), T_SAIL = tw("e parte");
export const boatAt = (t: number): V3 => {
  const p = glide((t - T_PUSH) / 4.2), s = clamp01((t - T_SAIL) / (VOICE_END + 1.6 - T_SAIL));
  return [BOAT0[0] + 1.2 * p + 3 * s * s * 20, 0, BOAT0[2] + 3.4 * p + 150 * (s * s * 0.45 + s * 0.55)];
};

// ---------------- shots ----------------
export type Tod = "day" | "gold" | "night";
export type Era = 0 | 1 | 2; // 0 bare island, 1 built by timeline, 2 fully built (flash-forward)
export type ShotDef = { id: number; a: number; b: number; tod: Tod; era: Era; cInf: number };
export type Cam = { pos: V3; look: V3; fov: number; roll: number };
type Shot = Partial<Cam> & { pos: V3; look: V3 };
/** orbit rig: camera at distance d / azimuth az (deg, 0 = from the sea looking inland) / height h above the look point */
const R = (l: V3, d: number, az: number, h: number, fov = 38, o: { da?: number; dd?: number; dh?: number; dl?: V3 } = {}) => (u: number): Shot => {
  const k = glide(u), a = ((az + (o.da ?? 0) * k) * Math.PI) / 180, dd = d + (o.dd ?? 0) * k, dl = o.dl ?? [0, 0, 0];
  const L: V3 = [l[0] + dl[0] * k, l[1] + dl[1] * k, l[2] + dl[2] * k];
  return { pos: [L[0] + dd * Math.sin(a), L[1] + h + (o.dh ?? 0) * k, L[2] + dd * Math.cos(a)], look: L, fov };
};
const up = (p: V3, y: number): V3 => [p[0], p[1] + y, p[2]];
const H = 1.45; // head height of the standing castaway
type Spec = { k: string; tod: Tod; era: Era; cInf?: number; cam: (u: number, t: number) => Shot };
const hero = (l: V3 = LAND) => up(l, H);
const seat = (l: V3 = CHAIR) => up(l, 1.05);
const SPEC: Spec[] = [
  // ---- hook
  { k: "você acorda", tod: "day", era: 0, cInf: 5, cam: R(up(LAND, 0.3), 3.8, 25, 1.8, 40, { dd: -1.0, dh: -1.0 }) },
  { k: "sem nada", tod: "day", era: 0, cInf: 8, cam: R(up(LAND, 0.95), 3.6, 20, 0.3, 36, { dd: -0.7 }) },
  { k: "com a mente", tod: "day", era: 0, cInf: 8, cam: R(hero(), 3.2, 12, 0.05, 32, { dd: -0.5 }) },
  { k: "em um dia", tod: "day", era: 2, cInf: 3, cam: R([0, 0.8, 2], 26, 12, 7, 42, { da: 28 }) },
  { k: "em poucos anos", tod: "day", era: 2, cInf: 4, cam: R([4, 1.2, 1.5], 14, 5, 3.5, 40, { da: 30 }) },
  { k: "e mesmo assim", tod: "gold", era: 2, cInf: 5, cam: R(up(BOAT0, 0.9), 9, 90, 1.2, 38, { dd: -2.5 }) },
  { k: "por que", tod: "gold", era: 2, cInf: 8, cam: R([BOAT0[0] + 1.6, 1.4, BOAT0[2]], 3.4, 70, 0, 30, { dd: -0.9 }) },
  // ---- day one
  { k: "dia um", tod: "day", era: 1, cInf: 4, cam: R([2.5, 0.6, 6.5], 14, -22, 3, 40, { dd: -3.5 }) },
  { k: "qualquer pessoa", tod: "day", era: 1, cInf: 7, cam: R(hero(), 4.6, 22, 0.1, 36, { da: -14 }) },
  { k: "você não", tod: "day", era: 1, cInf: 8, cam: R(hero(), 3.4, -12, 0.1, 32, { dd: -0.7 }) },
  { k: "em dez minutos", tod: "day", era: 1, cInf: 4, cam: R([-2, 1.3, -1], 7, -35, 0.8, 38, { da: 32 }) },
  { k: "sabe onde", tod: "day", era: 1, cInf: 6, cam: R([1, 0.9, -3.8], 5.2, 40, 1.2, 38, { da: -35 }) },
  { k: "e sabe que", tod: "day", era: 1, cInf: 8, cam: R(hero([1, 0, -3]), 2.8, 15, 0.05, 30, { dd: -0.5 }) },
  { k: "então cava", tod: "day", era: 1, cInf: 5, cam: R(up(WELL, 0.8), 6.2, 32, 1.6, 38, { da: -28 }) },
  { k: "filtra", tod: "day", era: 1, cInf: 8, cam: R(up(FILTER, 0.65), 2.7, 38, 0.5, 32, { dd: -0.5 }) },
  { k: "ferve", tod: "day", era: 1, cInf: 8, cam: R(up(FIRE, 0.5), 3.0, 25, 0.8, 32, { dd: -0.6 }) },
  { k: "faz fogo", tod: "day", era: 1, cInf: 9, cam: R(up(FIRE, 0.75), 2.8, -20, 0.5, 32, { dd: -0.4 }) },
  { k: "cobre o abrigo", tod: "day", era: 1, cInf: 5, cam: R(up(SHEL, 1), 7, 40, 1.6, 38, { da: -30 }) },
  { k: "um sobrevivente", tod: "day", era: 1, cInf: 4, cam: R([-2, 1.2, 3.5], 10, -5, 2.5, 40, { dd: 3 }) },
  { k: "você levou", tod: "gold", era: 1, cInf: 8, cam: R(up(SHEL, 1.3), 4.2, 58, 0.3, 34, { dd: -0.7 }) },
  // ---- year one
  { k: "mas inteligência", tod: "day", era: 1, cInf: 8, cam: R(hero([-3.3, 0, 0.5]), 4.4, 40, 0.2, 34, { da: 14 }) },
  { k: "você não tem", tod: "day", era: 1, cInf: 3, cam: R([0, 0.8, 0], 20, 22, 6, 40, { da: 22 }) },
  { k: "então o primeiro", tod: "day", era: 1, cInf: 5, cam: R([-3, 1.2, 1.2], 8, 82, 1, 36, { dl: [2, 0, 0.6] }) },
  { k: "você acha rochas", tod: "day", era: 1, cInf: 5, cam: R(up(ORE, 0.9), 5.4, 62, 1, 36, { da: -28 }) },
  { k: "constrói um forno", tod: "day", era: 1, cInf: 5, cam: R(up(KILN, 0.9), 6.2, 48, 1.5, 38, { da: -32 }) },
  { k: "e funde", tod: "day", era: 1, cInf: 7, cam: R(up(KILN, 1.4), 5.2, 10, 0.6, 36, { dd: -0.8 }) },
  { k: "com elas", tod: "day", era: 1, cInf: 4, cam: R(up(HOUSE, 1.3), 10.5, -42, 2.6, 40, { da: 36 }) },
  { k: "uma horta", tod: "day", era: 1, cInf: 4, cam: R(up(GARD, 0.6), 12, 28, 3.2, 40, { da: -34, dl: [2.5, 0, 1.5] }) },
  { k: "calcula", tod: "day", era: 1, cInf: 6, cam: R(up(HOUSE, 1.2), 7, 10, 1, 36, { da: -22 }) },
  { k: "no fim do ano", tod: "gold", era: 1, cInf: 6, cam: R(up(CHAIR, 1.0), 6.2, 24, 0.8, 36, { da: -18 }) },
  { k: "e surge", tod: "gold", era: 1, cInf: 9, cam: R(seat(), 2.6, 8, -0.2, 30, { dd: -0.5 }) },
  // ---- the mind gets bored
  { k: "agora o cérebro", tod: "day", era: 1, cInf: 7, cam: R(up(CHAIR, 1.0), 4.6, 32, 0.4, 34, { da: -12 }) },
  { k: "o mesmo forno", tod: "day", era: 1, cInf: 5, cam: R(up(KILN, 1.5), 8.2, 28, 2, 38, { da: -32, dl: [-1.6, 0.6, -2.4] }) },
  { k: "com fio", tod: "day", era: 1, cInf: 8, cam: R(up(WHEEL, 0.9), 3.6, 42, 0.7, 34, { da: -22 }) },
  { k: "nasce", tod: "day", era: 1, cInf: 5, cam: R(up(WHEEL, 1), 7.4, -34, 1.6, 38, { da: 28 }) },
  { k: "depois um barco", tod: "day", era: 1, cInf: 5, cam: R(up(BOAT0, 1), 8.2, 62, 1.6, 38, { da: -36 }) },
  { k: "por fim", tod: "day", era: 1, cInf: 4, cam: R(up(RADIO, 2.2), 9, 22, -1.4, 50, { dh: 3.4, dl: [0, 0.6, 0] }) },
  { k: "em código", tod: "day", era: 1, cInf: 8, cam: R(up(RADIO, 4.4), 3.6, 28, 0.2, 34, { dd: -0.6 }) },
  { k: "pronto", tod: "day", era: 1, cInf: 3, cam: R([2.5, 1.2, 1.5], 28, 0, 6.5, 42, { da: 16 }) },
  { k: "mas na noite", tod: "night", era: 1, cInf: 8, cam: R(up(LAMP, 1.8), 6.4, 30, 0.2, 36, { dd: -1.2 }) },
  { k: "você se vira", tod: "night", era: 1, cInf: 7, cam: R(up(CHAIR, 1.0), 6.8, -14, 0.4, 36, { da: -10, dl: [0.5, 0, 0] }) },
  { k: "e não tem", tod: "night", era: 1, cInf: 4, cam: R([3.2, 1, 3], 12, 0, 2, 36, { dd: 3 }) },
  // ---- loneliness
  { k: "é aí que", tod: "night", era: 1, cInf: 3, cam: R([3, 0, 1], 22, 0, 13, 40, { da: 12, dh: -2 }) },
  { k: "seu cérebro", tod: "night", era: 1, cInf: 8, cam: R(seat(), 2.7, -4, 0, 30, { dd: -0.4 }) },
  { k: "só que entender", tod: "night", era: 1, cInf: 9, cam: R(seat(), 2.9, 10, -0.1, 30, { dd: -0.8 }) },
  { k: "você começa", tod: "day", era: 1, cInf: 6, cam: R(hero([5.2, 0, 4.4]), 5, 30, 0.2, 36, { da: -18 }) },
  { k: "dá nome", tod: "day", era: 1, cInf: 5, cam: R([5.6, 1.6, 4.4], 7, 70, 0.8, 38, { da: -20 }) },
  { k: "resolve um problema", tod: "gold", era: 1, cInf: 6, cam: R([4.4, 0, 6.2], 3.8, 12, 3.2, 38, { da: 18 }) },
  { k: "e a única", tod: "gold", era: 1, cInf: 5, cam: R([4.4, 1.3, 8], 7, 180, 0.4, 40, { dd: 3.5 }) },
  { k: "uma ideia genial", tod: "night", era: 1, cInf: 9, cam: R(seat(), 2.2, 0, 0, 30, { dd: -0.5 }) },
  { k: "as pessoas não", tod: "night", era: 1, cInf: 7, cam: R(up(CHAIR, 1.0), 5.2, -26, 0.6, 36, { da: 14 }) },
  { k: "importam porque dão", tod: "night", era: 1, cInf: 8, cam: R(up(CHAIR, 1.0), 4.4, 24, 0.2, 34, { dd: -1.2, dl: [0.5, 0, 0] }) },
  { k: "o barco está", tod: "gold", era: 1, cInf: 5, cam: R(up(BOAT0, 1), 8, 108, 1.2, 38, { da: -24 }) },
  { k: "o rádio também", tod: "gold", era: 1, cInf: 4, cam: R(up(RADIO, 3), 10, 8, 0, 40, { dd: -2 }) },
  { k: "saber que", tod: "night", era: 1, cInf: 8, cam: R(seat(), 3.1, -8, 0, 30, { dd: -0.5 }) },
  { k: "o problema era", tod: "night", era: 1, cInf: 9, cam: R(seat(), 2.4, 6, -0.1, 28, { dd: -0.7 }) },
  // ---- leaving
  { k: "então numa", tod: "gold", era: 1, cInf: 3, cam: R([4.5, 1.3, 2.4], 20, 170, 2.6, 40, { da: -12, dd: -2 }) },
  { k: "você liga", tod: "gold", era: 1, cInf: 8, cam: R(up(RADIO, 1.2), 4, 52, 0.5, 34, { dd: -0.7 }) },
  { k: "empurra", tod: "gold", era: 1, cInf: 5, cam: (u, t) => { const b = boatAt(t); return R(up(b, 1), 8.4, 92, 1.1, 38)(u); } },
  { k: "atrás de você", tod: "gold", era: 1, cInf: 2, cam: (u, t) => { const b = boatAt(t); return { pos: [b[0] + 1.1, 2.1, b[2] - 5.2], look: [0, 2.5, -4], fov: 38 }; } },
  { k: "até virar", tod: "gold", era: 1, cInf: 2, cam: (u, t) => { const b = boatAt(t); const k = glide(u); return { pos: [lerp(b[0] + 1.1, 24, k), lerp(2.1, 70, k), lerp(b[2] - 5.2, b[2] + 90, k)], look: [lerp(0, b[0], k * 0.35), lerp(2.5, 0, k), lerp(-4, b[2] * 0.35, k)], fov: 40 }; } },
  { k: "a inteligência te", tod: "gold", era: 1, cInf: 8, cam: (u, t) => { const b = boatAt(t); return R(up(b, 1.3), 3.4, 75, 0.1, 32, { dd: -0.5 })(u); } },
  { k: "mas foram", tod: "gold", era: 1, cInf: 9, cam: (u, t) => { const b = boatAt(t); return R(up(b, 1.35), 2.9, 70, 0, 30, { dd: -0.7 })(u); } },
  { k: "e você o que", tod: "gold", era: 1, cInf: 8, cam: (u, t) => { const b = boatAt(t); return R(up(b, 1.3), 3.8, 72, 0.1, 34, { dd: -0.4 })(u); } },
];
const startsRaw = (() => { let last = -1; return SPEC.map((s) => { const t = tw(s.k.replace(/^e parte$/, "e parte").replace(/^por que$/, "por quê")); if (t <= last) throw new Error("anchor order: " + s.k); last = t; return t; }); })();
export const SHOTS: ShotDef[] = SPEC.map((s, i) => ({ id: i + 1, a: i === 0 ? 0 : Math.round(startsRaw[i] * FPS), b: i + 1 < SPEC.length ? Math.round(startsRaw[i + 1] * FPS) : TOTAL, tod: s.tod, era: s.era, cInf: s.cInf ?? 6 }));
export const ALL = SHOTS;
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => [{ id: shotAt(f).id, alpha: 1 }];
export const blackAt = (_f: number) => false;
export const camAt = (id: number, f: number): Cam => {
  const s = SHOTS[id - 1], u = clamp01((f - s.a) / Math.max(1, s.b - s.a));
  const c = SPEC[id - 1].cam(u, T(f));
  return { fov: 40, roll: 0, ...c };
};
export const dofAt = (f: number) => ({ cInf: shotAt(f).cInf, focus: undefined as undefined | ((f: number) => V3) });
