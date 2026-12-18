// "Monstros no escritorio": shot plan, camera grammar (skill: smootherstep glides 18-40 f, creeping holds, flip-kicks on
// impacts), lens/DOF table and near-framing props. Video time = narration time (voice starts at frame 0, words.json).
export const FPS = 30;
export const TOTAL = 1764; // 58.8 s: narration 56.96 s + 1.8 s tail
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const T = (f: number) => f / FPS;

export type Light = "day" | "golden";
export type Place = "office" | "street";
export type ShotDef = { id: number; a: number; b: number; light: Light; place: Place };
// frame = seconds * 30 at the narration's phrase boundaries
export const SHOTS: ShotDef[] = [
  { id: 1, a: 0, b: 171, light: "day", place: "office" },       // 0.0  "Tem uma serpente ... so voce enxerga."
  { id: 2, a: 171, b: 261, light: "day", place: "office" },     // 5.7  "Todo mundo ... esconde um monstro."
  { id: 3, a: 261, b: 357, light: "day", place: "office" },     // 8.7  "O gerente, uma aranha do tamanho de um sofa."
  { id: 4, a: 357, b: 465, light: "day", place: "office" },     // 11.9 "Quando o gerente passa, a serpente afunda"
  { id: 5, a: 465, b: 567, light: "day", place: "office" },     // 15.5 "os monstros se escondem ..."
  { id: 6, a: 567, b: 642, light: "day", place: "office" },     // 18.9 "Voce finge ..."
  { id: 7, a: 642, b: 750, light: "day", place: "office" },     // 21.4 "So o Davi ... nenhum."
  { id: 8, a: 750, b: 906, light: "day", place: "office" },     // 25.0 "Perto dele ... relaxa."
  { id: 9, a: 906, b: 990, light: "day", place: "office" },     // 30.2 "Ele traz cafe, ri das suas piadas,"
  { id: 10, a: 990, b: 1107, light: "day", place: "office" },   // 33.0 "e na sexta voce conta o seu segredo."
  { id: 11, a: 1107, b: 1176, light: "day", place: "office" },  // 36.9 "Davi nao duvida. So assente e pergunta:"
  { id: 12, a: 1176, b: 1245, light: "day", place: "office" },  // 39.2 "E eles fazem o que quando eu chego?"
  { id: 13, a: 1245, b: 1374, light: "day", place: "office" },  // 41.5 "Voce olha em volta: ..."
  { id: 14, a: 1374, b: 1485, light: "day", place: "office" },  // 45.8 "e a contadora tranca a gaveta ..."
  { id: 15, a: 1485, b: 1590, light: "golden", place: "office" }, // 49.5 "Na saida, Davi sorri: ..."
  { id: 16, a: 1590, b: TOTAL, light: "golden", place: "street" }, // 53.0 "Atras dele, os monstros ... tremem."
];
/** crossfades (frames) at place / time changes */
export const XFADE: Record<number, number> = { 15: 8, 16: 10 };
export const FLASH_AT = 171; // white 4-frame flash after the hook

export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => {
  for (const s of SHOTS) {
    const x = XFADE[s.id];
    if (x && f >= s.a - x / 2 && f < s.a + x / 2) return [{ id: s.id - 1, alpha: 1 }, { id: s.id, alpha: (f - (s.a - x / 2) + 1) / (x + 1) }];
  }
  return [{ id: shotAt(f).id, alpha: 1 }];
};

// ---------------- camera ----------------
export type Cam = { pos: V3; look: V3; fov: number; roll: number };
type Shot = Partial<Cam> & { pos: V3; look: V3 };
type Key = { f: number; dur?: number; cut?: boolean; s: (f: number) => Shot };
export const glide = (u: number) => { const x = clamp01(u); return x * x * x * (x * (6 * x - 15) + 10); };
const mixc = (a: Cam, b: Cam, k: number): Cam => ({
  pos: a.pos.map((v, i) => v + (b.pos[i] - v) * k) as V3, look: a.look.map((v, i) => v + (b.look[i] - v) * k) as V3,
  fov: a.fov + (b.fov - a.fov) * k, roll: a.roll + (b.roll - a.roll) * k,
});
const full = (c: Shot): Cam => ({ fov: 40, roll: 0, ...c });
const run = (keys: Key[], f: number) => {
  let cur = full(keys[0].s(f));
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i];
    if (f < k.f) break;
    cur = k.cut ? full(k.s(f)) : mixc(cur, full(k.s(f)), glide((f - k.f) / (k.dur ?? 24)));
  }
  return cur;
};
/** push-in factor since f0 (subject grows ~rate per frame), `punch` raises it for the first n frames */
const pushK = (f: number, f0: number, rate: number, punch = 0, n = 35) => {
  const x = Math.max(0, f - f0);
  let s = rate * x;
  if (punch > rate) for (let i = 0; i < Math.min(x, n); i++) s += (punch - rate) * Math.max(0, Math.min(1, (i + 0.5) / 8, (n - i - 0.5) / 8));
  return Math.exp(-s);
};
/** dolly push: camera slides toward the look point by factor k */
const dolly = (pos: V3, look: V3, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos: [look[0] + (pos[0] - look[0]) * k, look[1] + (pos[1] - look[1]) * k, look[2] + (pos[2] - look[2]) * k], look, ...rest });
/** a creeping hold from frame f0 */
const hold = (pos: V3, look: V3, f0: number, rate = 0.0022, rest: Partial<Cam> = {}) => (f: number): Shot => dolly(pos, look, pushK(f, f0, rate), rest);
const rolled = (s: (f: number) => Shot, roll: number) => (f: number): Shot => ({ ...s(f), roll });
const at = (f: number, a: number, b: number) => a + (b - a) * clamp01(f);

// ---- fixed world anchors (office) ----
export const MARTA: V3 = [-3, 0.45, -3.7];
export const VOCE: V3 = [0.9, 0.45, -3.7];
export const OFFICE = { x0: -9, x1: 9, z0: -9, z1: 7, h: 3.5 };
export const X0 = 120; // street scene offset

// Davi's walk (the plan: arrives from the door, crosses the office, brings coffee) -- see cast.ts
const CAMS: Record<number, Key[]> = {};
// 1 hook: Marta + the snake on her neck, creeping push, a roll on "so voce enxerga"
CAMS[1] = [
  { f: 0, s: (f) => dolly([-4.5, 1.55, 0.0], [-3.0, 1.12, -3.7], pushK(f, 0, 0.0035), { fov: 40 }) },
  { f: 92, dur: 34, s: (f) => dolly([-4.3, 1.5, -0.3], [-3.0, 1.18, -3.7], pushK(f, 0, 0.0035) * 0.92, { roll: 0.07, fov: 40 }) },
];
// 2 wide: the whole office from above the front wall
CAMS[2] = [{ f: 171, s: (f) => dolly([-4.5, 5.6, 6.6], [-0.5, 0.2, -3.3], pushK(f, 171, 0.0016), { fov: 54 }) }];
// 3 manager + spider
CAMS[3] = [
  { f: 261, s: (f) => dolly([0.2, 2.5, -1.0], [-6.5, 1.15, -7.2], pushK(f, 261, 0.0024), { fov: 46 }) },
  { f: 311, dur: 26, s: (f) => dolly([-0.4, 2.3, -2.0], [-7.0, 1.0, -6.9], pushK(f, 311, 0.0022), { fov: 46, roll: -0.05 }) },
];
// 4 manager passes behind Marta: the snake sinks into her collar
CAMS[4] = [{ f: 357, s: (f) => dolly([-4.6, 1.45, -1.0], [-3.0, 1.0, -4.0], pushK(f, 357, 0.0016), { fov: 46 }) }];
// 5 every monster ducks as the spider crosses: wide high
CAMS[5] = [{ f: 465, s: (f) => dolly([3.5, 4.2, 6.2], [-1.5, 0.5, -3.0], pushK(f, 465, 0.0016), { fov: 54 }) }];
// 6 you pretend
CAMS[6] = [{ f: 567, s: (f) => dolly([3.1, 1.35, -1.0], [0.9, 0.98, -3.7], pushK(f, 567, 0.003), { fov: 38 }) }];
// 7 Davi enters
CAMS[7] = [{ f: 642, s: (f) => dolly([-0.6, 1.2, 3.4], [-0.9, 0.95, -0.4], pushK(f, 642, 0.0026), { fov: 46 }) }];
// 8 Davi crosses, monsters vanish, you relax
CAMS[8] = [
  { f: 750, s: (f) => dolly([-3.4, 1.5, 3.6], [0.4, 0.95, -1.0], pushK(f, 750, 0.0018), { fov: 52 }) },
  { f: 840, dur: 26, cut: false, s: (f) => dolly([3.1, 1.3, -1.0], [0.9, 0.98, -3.7], pushK(f, 840, 0.003), { fov: 38 }) },
];
// 9 coffee
CAMS[9] = [{ f: 906, s: (f) => dolly([3.2, 1.3, 0.2], [0.2, 1.05, -3.0], pushK(f, 906, 0.0025), { fov: 46 }) }];
// 10 the secret (leaning close)
CAMS[10] = [{ f: 990, s: (f) => rolled(hold([2.8, 1.25, -0.4], [0.25, 1.1, -3.0], 990, 0.002, { fov: 38 }), 0.05)(f) }];
// 11 Davi nods
CAMS[11] = [{ f: 1107, s: (f) => dolly([1.0, 1.2, 1.4], [-0.5, 1.08, -2.0], pushK(f, 1107, 0.003), { fov: 40 }) }];
// 12 the question: tight on Davi
CAMS[12] = [{ f: 1176, s: (f) => dolly([0.6, 1.2, 0.9], [-0.5, 1.1, -2.0], pushK(f, 1176, 0.0042, 0.006), { fov: 36 }) }];
// 13 you look around: slow whip across the empty office
CAMS[13] = [
  { f: 1245, s: (f) => dolly([-1.8, 1.45, 0.3], [-3.0, 1.0, -3.6], pushK(f, 1245, 0.002), { fov: 46 }) },
  { f: 1288, dur: 40, s: (f) => dolly([-5.0, 1.5, -1.0], [-7.2, 1.05, -7.0], pushK(f, 1288, 0.002), { fov: 46, roll: 0.05 }) },
];
// 14 Marta locks the drawer
CAMS[14] = [
  { f: 1374, s: (f) => dolly([-4.0, 0.95, -0.9], [-2.3, 0.62, -2.4], pushK(f, 1374, 0.0035), { fov: 38 }) },
  { f: 1428, dur: 26, s: (f) => dolly([-4.2, 1.45, -1.0], [-3.0, 1.12, -3.7], pushK(f, 1428, 0.004), { fov: 40, roll: 0.05 }) },
];
// 15 golden exit: Davi at the door
CAMS[15] = [{ f: 1485, s: (f) => dolly([-4.6, 1.3, 0.2], [-7.6, 1.1, 2.4], pushK(f, 1485, 0.0026), { fov: 44 }) }];
// 16 street: building, windows trembling, Davi walks away; slow crane back
CAMS[16] = [
  { f: 1590, s: (f) => dolly([X0 - 3.0, 1.6, 9.0], [X0 + 1.0, 4.4, -9], pushK(f, 1590, 0.0012), { fov: 50 }) },
  { f: 1660, dur: 60, s: (f) => ({ pos: [X0 - 2.0, 3.0 + 0.012 * (f - 1660), 15 + 0.03 * (f - 1660)], look: [X0 + 1.0, 5.2, -9], fov: 54 }) },
];

// impact kicks: image offset flips sign every frame and decays over 7 f
const KICKS: [number, number][] = [[13.0, 0.6], [42.0, 0.8], [53.1, 0.5]];
export const kickAt = (t: number) => {
  let a = 0;
  for (const [t0, g] of KICKS) {
    const n = Math.floor((t - t0) * FPS + 1e-6);
    if (n >= 0 && n < 7) a += g * (n % 2 ? -1 : 1) * (1 - n / 7) ** 1.5;
  }
  return a;
};
export const camAt = (id: number, f: number): Cam => {
  const c = run(CAMS[id], f), a = kickAt(T(f));
  if (!a) return c;
  const d: V3 = [c.look[0] - c.pos[0], c.look[1] - c.pos[1], c.look[2] - c.pos[2]];
  const L = Math.hypot(...d), h = Math.hypot(d[0], d[2]) || 1;
  const m = (3 / 640) * Math.tan((c.fov * Math.PI) / 360) * L * a;
  return { ...c, look: [c.look[0] - (d[2] / h) * m, c.look[1] + 0.6 * m, c.look[2] + (d[0] / h) * m], roll: c.roll + a * 0.004 };
};

// ---------------- lens ----------------
export type Dof = { f: number; dur?: number; cInf: number; focus?: (f: number) => V3 };
export const DOF: Dof[] = [
  { f: 0, cInf: 14, focus: () => [-3.0, 1.2, -3.7] },     // hook: Marta's face + snake sharp, office soft
  { f: 171, cInf: 0 },                                      // wide
  { f: 261, cInf: 11 },                                     // manager MS, focus = look
  { f: 357, cInf: 12, focus: () => [-3.0, 1.1, -3.7] },     // Marta MS
  { f: 465, cInf: 0 },                                      // wide hide
  { f: 567, cInf: 12 },                                     // you
  { f: 642, cInf: 10, focus: () => [-0.9, 1.1, -0.4] },     // Davi
  { f: 750, cInf: 0 },                                      // crossing
  { f: 840, dur: 20, cInf: 13 },                            // you relax
  { f: 906, cInf: 11 },                                     // coffee
  { f: 990, cInf: 13 },                                     // secret
  { f: 1107, cInf: 14 },                                    // nod
  { f: 1176, cInf: 15 },                                    // question
  { f: 1245, cInf: 8 },                                     // look around
  { f: 1374, cInf: 13 },                                    // drawer
  { f: 1485, cInf: 9 },                                     // exit
  { f: 1590, cInf: 0 },                                     // street wide
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};

/** near framing props: visible while a <= f < b (inside one shot) */
export type Fg = { a: number; b: number; kit: string; pos: V3; s?: number; yaw?: number };
export const FOREGROUND: Fg[] = [
  { a: 0, b: 171, kit: "plant_bushDetailed", pos: [-1.15, 0, -1.6], s: 0.9, yaw: 0.4 },
  { a: 567, b: 642, kit: "plant_bushLarge", pos: [2.7, 0, -2.0], s: 1.0, yaw: 1.2 },
  { a: 906, b: 990, kit: "plant_bush", pos: [-1.2, 0, -1.2], s: 0.8, yaw: 0.2 },
  { a: 1245, b: 1290, kit: "lantern", pos: [-0.2, 0, -0.3], s: 0.9, yaw: 0.3 },
];
