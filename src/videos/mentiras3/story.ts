// "Ninguem mente, so voce": shot plan, camera grammar (skill: smootherstep glides, creeping holds, flip-kicks on impacts),
// lens/DOF table. Video time = narration time (voice starts at frame 0, words.json). 8 sets laid out 100 m apart on x.
export const FPS = 30;
export const TOTAL = 1530; // 51.0 s: narration 48.52 s + 2.5 s tail
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const T = (f: number) => f / FPS;

export type Light = "day" | "golden";
export type Place = "office" | "tv" | "lobby" | "bank" | "yard" | "barracks" | "studio" | "stage";
export const SX: Record<Place, number> = { office: 0, tv: 100, lobby: 200, bank: 300, yard: 400, barracks: 500, studio: 600, stage: 700 };
export const OUTDOOR: Record<Place, boolean> = { office: false, tv: false, lobby: false, bank: false, yard: true, barracks: true, studio: false, stage: true };
export type ShotDef = { id: number; a: number; b: number; light: Light; place: Place };
// frame = seconds * 30 at the narration's phrase boundaries (whisper medium word starts)
export const SHOTS: ShotDef[] = [
  { id: 1, a: 0, b: 74, light: "day", place: "office" },        // 0.0  "Ninguem no mundo consegue mentir."
  { id: 2, a: 74, b: 114, light: "day", place: "office" },      // 2.5  "So voce."
  { id: 3, a: 114, b: 186, light: "day", place: "office" },     // 3.7  "O chefe sobe na mesa e grita:"
  { id: 4, a: 186, b: 286, light: "day", place: "office" },     // 6.2  "Odeio todos voces e vou demitir metade."
  { id: 5, a: 286, b: 360, light: "day", place: "tv" },         // 9.5  "Na TV, o prefeito confessa:"
  { id: 6, a: 360, b: 432, light: "day", place: "tv" },         // 12.0 "Eu nunca li uma lei na vida."
  { id: 7, a: 432, b: 473, light: "day", place: "lobby" },      // 14.3 "Voce testa."
  { id: 8, a: 473, b: 548, light: "day", place: "lobby" },      // 15.7 "Diz ao seguranca que o diretor te liberou,"
  { id: 9, a: 548, b: 589, light: "day", place: "lobby" },      // 18.3 "e ele abre a porta."
  { id: 10, a: 589, b: 652, light: "day", place: "bank" },      // 19.5 "Diz ao gerente do banco que e o dono,"
  { id: 11, a: 652, b: 725, light: "day", place: "bank" },      // 21.7 "e ele te entrega a chave do cofre."
  { id: 12, a: 725, b: 800, light: "day", place: "yard" },      // 24.1 "Diz a um coronel que e o presidente,"
  { id: 13, a: 800, b: 871, light: "day", place: "yard" },      // 26.7 "e ele bate continencia sem perguntar nada."
  { id: 14, a: 871, b: 973, light: "day", place: "yard" },      // 28.9 "Se ninguem mente, ninguem duvida."
  { id: 15, a: 973, b: 1051, light: "day", place: "barracks" }, // 32.3 "Em uma hora, os quarteis te obedecem."
  { id: 16, a: 1051, b: 1124, light: "day", place: "studio" },  // 34.9 "Em duas, o mundo inteiro te escuta"
  { id: 17, a: 1124, b: 1167, light: "day", place: "studio" },  // 37.5 "em rede nacional."
  { id: 18, a: 1167, b: 1222, light: "day", place: "stage" },   // 38.8 "No palco, milhoes te ouvem"
  { id: 19, a: 1222, b: 1262, light: "day", place: "stage" },   // 40.7 "calados."
  { id: 20, a: 1262, b: 1297, light: "day", place: "stage" },   // 41.9 "Voce sorri."
  { id: 21, a: 1297, b: 1343, light: "day", place: "stage" },   // 43.1 "Entao diz: O chao e"
  { id: 22, a: 1343, b: 1365, light: "day", place: "stage" },   // 44.8 "lava." the floor turns to lava
  { id: 23, a: 1365, b: 1456, light: "day", place: "stage" },   // 46.7 "nao ha um unico pe"
  { id: 24, a: 1456, b: TOTAL, light: "day", place: "stage" },  // 48.4 "no chao." + tail
];
export const XFADE: Record<number, number> = {};
export const FLASH_AT = 1343; // white 4-frame flash on "lava"
export const LAVA_AT = 44.78; // seconds: the word "lava"
export const PUDDLE_AT = 43.22; // seconds: "Entao diz": a small puddle starts to bubble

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
export const o = (p: Place, v: V3): V3 => [v[0] + SX[p], v[1], v[2]];
/** creeping dolly in set coordinates */
const D = (p: Place, f0: number, pos: V3, look: V3, rate: number, rest: Partial<Cam> = {}, punch = 0) =>
  (f: number): Shot => dolly(o(p, pos), o(p, look), pushK(f, f0, rate, punch), rest);

// ---- set anchors (local coordinates; x is offset by SX[place]) ----
export const OF = { voce: [-1.25, -1.55] as [number, number], table: { x0: -1.7, x1: 1.7, z0: -3.7, z1: -2.3, h: 0.76 } };
export const TVS = { x: -0.7, y: 1.95, z: -7.84, w: 2.2, h: 1.24 };
export const LB = { door: { x: 0.8, w: 2.2, h: 2.9 }, guard: [-0.75, -7.4] as [number, number] };
export const BK = { counter: { x0: -2.6, x1: 2.6, z0: -4.4, z1: -3.8, h: 0.98 }, mgr: [0.25, -5.0] as [number, number], voce: [-0.95, -3.15] as [number, number], vault: [2.0, 1.75] as [number, number] };
export const YD = { colonel: [0.9, -5.2] as [number, number], voce: [-0.45, -4.5] as [number, number] };
export const ST = { stageZ: -6.0, stageH: 1.0, voce: [0, -7.4] as [number, number], lavaZ: -5.3 };

const CAMS: Record<number, Key[]> = {};
// 1 hook: the meeting, you in the front seat, slow push
CAMS[1] = [{ f: 0, s: D("office", 0, [1.3, 2.0, 1.4], [0.3, 2.4, -3.0], 0.0045, { fov: 44 }) }];
// 2 "so voce": tight on your smirk
CAMS[2] = [{ f: 74, s: D("office", 74, [0.3, 1.6, 1.6], [-1.3, 1.0, -1.55], 0.003, { fov: 52 }) }];
// 3 the boss climbs onto the table: low medium-wide, tilting up as he rises
CAMS[3] = [{ f: 114, s: D("office", 114, [1.4, 1.3, 2.3], [0.3, 1.9, -3.0], 0.002, { fov: 48 }) }];
// 4 shouting: low angle, up close, crawling in
CAMS[4] = [{ f: 186, s: D("office", 186, [0.75, 0.95, 0.5], [0.3, 2.25, -3.0], 0.0026, { fov: 50 }) },
  { f: 214, cut: true, s: D("office", 214, [3.7, 1.4, -0.6], [2.45, 1.15, -3.0], 0.003, { fov: 42 }) },
  { f: 232, cut: true, s: D("office", 232, [-0.3, 1.0, 0.5], [0.3, 2.3, -3.0], 0.0026, { fov: 48, roll: 0.05 }) },
  { f: 250, cut: true, s: D("office", 250, [-3.7, 1.4, -0.6], [-2.45, 1.15, -3.0], 0.003, { fov: 42 }) },
  { f: 266, cut: true, s: D("office", 266, [0.1, 1.45, -1.6], [0.9, 1.15, -4.5], 0.003, { fov: 44 }) }];
// 5 living room: the TV and you watching in profile
CAMS[5] = [{ f: 286, s: D("tv", 286, [0.25, 1.55, -0.9], [0.0, 1.45, -6.2], 0.0026, { fov: 50 }) }];
// 6 the screen: the mayor's confession
CAMS[6] = [{ f: 360, s: D("tv", 360, [TVS.x, TVS.y, -4.3], [TVS.x, TVS.y, TVS.z], 0.0036, { fov: 38 }) }];
// 7 you walk into the lobby
CAMS[7] = [{ f: 432, s: D("lobby", 432, [2.2, 1.6, 0.6], [1.6, 1.4, -5.0], 0.003, { fov: 48 }) }];
// 8 you and the guard
CAMS[8] = [{ f: 473, s: D("lobby", 473, [-0.05, 1.5, -1.6], [-0.15, 1.3, -7.0], 0.0026, { fov: 46 }) }];
// 9 the door slides open: from behind, the light floods out
CAMS[9] = [{ f: 548, s: D("lobby", 548, [1.1, 1.6, -2.2], [0.55, 1.4, -9.0], 0.0024, { fov: 50 }) }];
// 10 bank counter
CAMS[10] = [{ f: 589, s: D("bank", 589, [-0.75, 1.65, 0.9], [-0.35, 1.5, -4.4], 0.0028, { fov: 46 }) }];
// 11 the key travels across the counter, vault behind
CAMS[11] = [{ f: 652, s: D("bank", 652, [0.55, 1.55, 0.5], [-0.55, 1.3, -4.2], 0.003, { fov: 46, roll: -0.04 }) }];
// 12 you and the colonel on the parade ground
CAMS[12] = [{ f: 725, s: D("yard", 725, [-0.55, 1.5, -0.3], [-0.05, 1.3, -5.0], 0.0026, { fov: 48 }) }];
// 13 the salute: tight on the colonel
CAMS[13] = [{ f: 800, s: D("yard", 800, [1.45, 1.5, -2.65], [0.9, 1.3, -5.2], 0.0034, { fov: 40 }, 0.007) }];
// 14 nobody doubts: you in front of the saluting troop
CAMS[14] = [{ f: 871, s: D("yard", 871, [-0.1, 1.45, -0.4], [-0.35, 1.4, -6.0], 0.0026, { fov: 50, roll: 0.04 }) }];
// 15 barracks: the whole formation salutes
CAMS[15] = [{ f: 973, s: D("barracks", 973, [0.4, 1.5, 2.4], [0.0, 1.35, -5.0], 0.0022, { fov: 48 }) }];
// 16 studio: you at the anchor desk
CAMS[16] = [{ f: 1051, s: D("studio", 1051, [-0.3, 1.75, 0.4], [0.0, 1.55, -5.0], 0.0028, { fov: 44 }) }];
// 17 the wall of screens with your face
CAMS[17] = [{ f: 1124, s: D("studio", 1124, [0.0, 2.0, -0.4], [0.0, 2.1, -8.0], 0.0042, { fov: 56 }, 0.008) }];
// 18 the silent crowd seen from the stage
CAMS[18] = [{ f: 1167, s: D("stage", 1167, [0.8, 3.6, -6.8], [0.0, 0.9, 1.5], 0.0018, { fov: 54 }) }];
// 19 close on the quiet faces of the front rows
CAMS[19] = [{ f: 1222, s: D("stage", 1222, [0.4, 1.65, -6.9], [0.0, 1.2, -2.0], 0.0035, { fov: 40 }) }];
// 20 you smile
CAMS[20] = [{ f: 1262, s: D("stage", 1262, [-0.5, 2.15, -3.3], [0.0, 2.25, -7.4], 0.0036, { fov: 34, roll: 0.05 }) }];
// 21 "o chao e ..." tight on you and the mic
CAMS[21] = [{ f: 1297, s: D("stage", 1297, [0.4, 3.0, -1.6], [0.0, 0.1, -5.3], 0.0022, { fov: 52 }) }];
// 22 lava spreads over the hall, everybody leaps
CAMS[22] = [{ f: 1343, s: D("stage", 1343, [0.5, 3.5, -7.2], [0.0, 0.5, 2.0], 0.0014, { fov: 56 }) }];
// 23 the crowd on the chairs
CAMS[23] = [{ f: 1365, s: D("stage", 1365, [0.6, 5.2, -7.6], [0.0, 1.0, 1.5], 0.0018, { fov: 58, roll: -0.04 }) }];
// 24 final: not a single foot on the floor (side, high, slow crane)
CAMS[24] = [{ f: 1456, s: D("stage", 1456, [0.3, 3.4, -1.5], [0.0, 1.4, -6.8], 0.0012, { fov: 52 }) },
  { f: 1480, dur: 50, s: D("stage", 1456, [0.5, 4.3, -0.6], [0.0, 1.4, -6.8], 0.0012, { fov: 54 }) }];

// impact kicks: image offset flips sign every frame and decays over 7 f
const KICKS: [number, number][] = [[4.9, 0.5], [6.26, 0.6], [8.5, 0.6], [27.1, 0.35], [33.4, 0.5], [44.78, 0.9], [47.88, 0.35]];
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
// Fixed vs "monstros": nothing stands between lens and subject and near blur is off (nearScale 0 in the composer);
// DOF only softens the background of tight shots.
export type Dof = { f: number; dur?: number; cInf: number; focus?: (f: number) => V3 };
export const DOF: Dof[] = [
  { f: 0, cInf: 6 }, { f: 74, cInf: 10 }, { f: 114, cInf: 0 }, { f: 186, cInf: 6 }, { f: 286, cInf: 0 }, { f: 360, cInf: 0 },
  { f: 432, cInf: 5 }, { f: 473, cInf: 7 }, { f: 548, cInf: 0 }, { f: 589, cInf: 7 }, { f: 652, cInf: 7 }, { f: 725, cInf: 6 },
  { f: 800, cInf: 10 }, { f: 871, cInf: 5 }, { f: 973, cInf: 0 }, { f: 1051, cInf: 7 }, { f: 1124, cInf: 0 }, { f: 1167, cInf: 0 },
  { f: 1222, cInf: 8 }, { f: 1262, cInf: 10 }, { f: 1297, cInf: 10 }, { f: 1343, cInf: 0 }, { f: 1365, cInf: 5 }, { f: 1456, cInf: 0 },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};

/** near framing props: none (the blurred foreground blob of the previous short was a defect) */
export type Fg = { a: number; b: number; kit: string; pos: V3; s?: number; yaw?: number };
export const FOREGROUND: Fg[] = [];
