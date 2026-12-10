// "Meteoro nos Dinossauros": original 36 s short. A white flash tears the blue sky, a fireball falls on a plain full of giant
// dinosaurs, the air turns hot, the ground shakes, the herds stampede, the impact throws a shock wave, a heat wave reaches the
// valley and the light swallows the sky. Shots are anchored on the ElevenLabs "Will" word timings (words.json): story time = output time.
export const FPS = 30;
export const TOTAL = 1080; // 36.0 s: voice 34.88 s + short tail
export const OUT_FRAMES = TOTAL;
export const storyF = (f: number) => f;
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 3;
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
export const T = (f: number) => f / FPS;

// ---------------- beats (word onsets, s) ----------------
export const W = {
  CLARAO: 0.28, RASGA: 1.12, CEU: 1.76, TRANSF: 2.92, HORIZ: 3.36, BOLA: 4.4, FOGO: 4.88, CAINDO: 5.24, PLANICIE: 6.76, DINOS: 7.92, GIGANTES: 8.68,
  SEGUNDOS: 10.12, AR: 11.12, QUENTE: 11.68, RESPIRAR: 12.76, CHAO: 13.68, TREME: 14.04, ROCHA: 15.6, TOCAR: 16.56, TERRA: 17.12,
  MANADAS: 18.04, CORREM: 19.28, PANICO: 19.88, POEIRA: 21.6, IMPACTO: 22.8, ONDAS: 23.72, CHOQUE: 24.24, VARREM: 25.04, ARVORES: 25.48, ROCHAS: 26.08,
  ONDACALOR: 27.84, VALE: 29.28, PREDADORES: 30.84, FUGIR: 31.92, LUZ: 32.52, ENGOLE: 33.12, CEU2: 33.76, INTEIRO: 34.0,
};
export const T_IMPACT = 22.8;
/** impact point (the valley is ~260 m ahead of the herd, looking -z) */
export const IM: V3 = [28, 0, -260];
export const HERO: V3 = [-3, 0, 3];

// ---------------- shots ----------------
export type Light = "day" | "golden" | "night";
export type ShotDef = { id: number; a: number; b: number; light: Light; place: string; tau: (t: number) => number };
const S = (id: number, a: number, b: number): ShotDef => ({ id, a, b, light: "day", place: "plain", tau: (t) => t });
const CUTS = [0, 36, 78, 120, 168, 215, 264, 300, 345, 395, 440, 490, 540, 585, 630, 675, 715, 760, 805, 835, 885, 935, 985, 1020, TOTAL];
export const SHOTS: ShotDef[] = CUTS.slice(0, -1).map((a, i) => S(i + 1, a, CUTS[i + 1]));
export const ALL: ShotDef[] = SHOTS;
export const XFADE: Record<number, number> = {};
/** planned white flashes (4 frames): the clarao, the impact, the light swallowing the sky */
export const FLASHES: number[] = [8, 684, 1020];
export const BLACK_AT = 35.55, BLACK_DUR = 0.45;
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => [{ id: shotAt(f).id, alpha: 1 }];

// ---------------- the meteor ----------------
export const P0: V3 = [260, 300, -1100];
const S_FAST = 0.2;
/** flight parameter 0..1: a quick atmospheric entry (the white slash), a slow crawl at the horizon, then a falling acceleration */
export const meteorS = (t: number) => S_FAST * smooth((t - 0.95) / 1.7) + (1 - S_FAST) * clamp01((t - 3.6) / (T_IMPACT - 3.6)) ** 2.3;
export const meteorPos = (t: number): V3 => { const s = meteorS(t); return [lerp(P0[0], IM[0], s), lerp(P0[1], IM[1] + 8, s), lerp(P0[2], IM[2], s)]; };
export const meteorR = (t: number) => lerp(36, 62, clamp01((t - 1) / 21.8) ** 1.4);
export const meteorVisible = (t: number) => t > 0.9 && t < T_IMPACT;
const GD0 = (x: number) => (x < 1 ? x ** 3 - (x ** 4) / 2 : x - 0.5);
/** shock-wave radius from the impact (m): a speed ramp (slow motion for the first 0.7 s, then ~100 m/s), reaches the herd (260 m) at ~25.6 s */
export const shockR = (t: number) => (t < T_IMPACT ? 0 : 100 * (0.28 * (t - T_IMPACT) + 0.72 * 1.1 * GD0((t - T_IMPACT) / 1.1)) + 7 * (t - T_IMPACT) ** 2);
export const VOLC: V3 = [-230, 0, -760];
/** the hero: stands, runs to the right with the herd panicking (18-22.8), crouches, is shoved by the shock wave at ~26 */
export const heroPos = (t: number): V3 => [HERO[0] + 22 * smooth((t - 18.0) / 4.8) + 4 * easeOut((t - 25.9) / 0.7), 0, HERO[2]];
/** heat 0..1: the air burns from "em segundos", peaks at the impact and the heat wave */
export const heatAt = (t: number) => Math.min(1, 0.45 * smooth((t - 9.9) / 5) + 0.3 * smooth((t - 15) / 7.5) + 0.25 * smooth((t - T_IMPACT) / 2));
/** the light swallowing the sky (33.1 s onward), 0..1 */
export const engulfAt = (t: number) => smooth((t - 31.4) / 3.4);
/** screen heat-haze strength (hot air before and after the impact) */
export const hazeAt = (t: number) => smooth((t - 10.2) / 2.5);

// ---------------- the herd ----------------
export type Kind = "rex" | "tri" | "bra" | "rap" | "pte";
export type Dino = { id: string; k: Kind; x: number; z: number; face: 1 | -1; vw: number; vr: number; tp: number; v: number; sc: number; flee: 1 | -1; bias?: number };
const D = (id: string, k: Kind, x: number, z: number, face: 1 | -1, vw: number, vr: number, tp: number, v = 0, sc = 1, flee: 1 | -1 = -1, bias = 0.35): Dino => ({ id, k, x, z, face, vw, vr, tp, v, sc, flee, bias });
export const HERD: Dino[] = [
  // brachiosaurs: tall, slow
  D("b1", "bra", -46, -50, 1, 1.0, 5.5, 18.6, 0, 1.0), D("b2", "bra", -18, -78, -1, 0.9, 5.0, 18.4, 1, 1.15), D("b3", "bra", 14, -104, 1, 1.0, 5.0, 18.9, 2, 0.95),
  D("b4", "bra", 44, -66, -1, 0.9, 5.5, 18.2, 0, 1.05, 1), D("b5", "bra", -78, -104, 1, 0.8, 4.8, 19.0, 1, 1.2), D("b6", "bra", 78, -116, -1, 0.9, 5.0, 18.6, 2, 1.1, 1),
  // triceratops
  D("t1", "tri", 12, -14, -1, 0.8, 9.5, 18.1, 0, 1.0), D("t2", "tri", -26, -22, 1, 0.9, 9.0, 18.3, 1, 0.95), D("t3", "tri", 32, -32, -1, 0.7, 9.5, 18.5, 2, 1.05, 1),
  D("t4", "tri", -54, -30, 1, 0.8, 9.0, 18.0, 0, 1.1), D("t5", "tri", 58, -24, -1, 0.8, 9.0, 18.4, 1, 0.9, 1), D("t6", "tri", -9, -50, 1, 0.9, 9.0, 18.7, 2, 1.0),
  D("t7", "tri", 26, -56, -1, 0.7, 9.5, 18.2, 0, 1.05), D("t8", "tri", -66, -70, 1, 0.8, 9.0, 18.9, 1, 1.0),
  // tyrannosaurs
  D("r1", "rex", -16, -34, 1, 0.9, 11.5, 28.2, 0, 1.0, -1, 0.2), D("r2", "rex", 52, -50, -1, 0.9, 11.0, 18.3, 1, 0.88, 1),
  // raptors
  D("p1", "rap", -20, -9, 1, 1.4, 15, 18.0, 0, 1.0), D("p2", "rap", -23, -12, 1, 1.4, 15, 18.1, 1, 0.9), D("p3", "rap", -17, -13, 1, 1.4, 14.5, 18.2, 2, 0.95),
  D("p4", "rap", 40, -17, -1, 1.4, 14, 18.0, 0, 0.95, 1), D("p5", "rap", 43, -19, -1, 1.4, 14.5, 18.1, 1, 1.0, 1), D("p6", "rap", -44, -14, 1, 1.4, 15, 18.2, 2, 1.0),
  D("p7", "rap", 66, -12, -1, 1.4, 15, 18.0, 0, 0.9, 1), D("p8", "rap", -74, -32, 1, 1.4, 14.5, 18.3, 1, 1.0),
];
/** pterodactyls circle the sky; they scatter from 18 s */
export const PTE = Array.from({ length: 7 }, (_, i) => ({ id: "w" + i, cx: -40 + 22 * i, cz: -120 - 14 * (i % 3), r: 24 + 5 * (i % 3), h: 42 + 7 * (i % 4), w: 0.22 + 0.04 * (i % 3), a0: i * 1.3, v: i % 3 }));
export const pteAt = (i: number, t: number): { p: V3; yaw: number } => {
  const q = PTE[i], sc = smooth((t - 18.0) / 1.2), a = q.a0 + q.w * t;
  const p: V3 = [q.cx + q.r * Math.cos(a) - 40 * sc * (t - 18) * 0.5 * (i % 2 ? -1 : 1), q.h + 6 * Math.sin(t * 0.7 + i) + 8 * sc * (t - 18) * 0.4, q.cz + q.r * Math.sin(a) + 12 * sc * (t - 18)];
  const a2 = a + 0.05, dx = -q.r * Math.sin(a2) * q.w - 20 * sc * (i % 2 ? -1 : 1), dz = q.r * Math.cos(a2) * q.w + 6 * sc;
  return { p, yaw: Math.atan2(dz, dx) };
};
const GD = (x: number) => (x < 1 ? x ** 3 - (x ** 4) / 2 : x - 0.5);
/** distance travelled along the path by time t (walk, then a smooth ramp to the stampede speed) */
export const along = (d: Dino, t: number) => d.vw * t + (d.vr - d.vw) * 0.9 * GD(Math.max(0, (t - d.tp) / 0.9));
export const dinoPos = (d: Dino, t: number): V3 => {
  const tw = Math.min(t, d.tp), run = along(d, t) - d.vw * d.tp, fx = d.flee, fz = d.bias ?? 0.35, L = Math.hypot(1, fz);
  const walk = d.vw * tw, rr = Math.max(0, run);
  const sway = t > d.tp ? 0.9 * Math.sin((t - d.tp) * 2.1 + d.v * 2) * Math.min(1, (t - d.tp) / 2) : 0;
  return [d.x + d.face * walk * 0.96 + (fx * rr) / L, 0, d.z + walk * 0.05 * (d.v - 1) + (fz * rr) / L + sway * (d.k === "rap" ? 1.6 : 0.5)];
};
/** unit heading */
export const dinoDir = (d: Dino, t: number): [number, number] => {
  if (t < d.tp - 0.05) return [d.face, 0];
  const L = Math.hypot(1, d.bias ?? 0.35); const k = smooth((t - d.tp + 0.05) / 0.3);
  return [lerp(d.face, d.flee / L, k), lerp(0, (d.bias ?? 0.35) / L, k)];
};
export const dinoById = (id: string) => HERD.find((d) => d.id === id)!;
const dp = (id: string, t: number) => dinoPos(dinoById(id), t);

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
const pushK = (f: number, f0: number, rate: number) => Math.exp(-rate * Math.max(0, f - f0));
const dolly = (pos: V3, look: V3, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos: [look[0] + (pos[0] - look[0]) * k, look[1] + (pos[1] - look[1]) * k, look[2] + (pos[2] - look[2]) * k], look, ...rest });
const mixV = (a: V3, b: V3, u: number): V3 => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
const sweep = (a: V3, b: V3, la: V3, lb: V3, f: number, f0: number, f1: number, rest: Partial<Cam> = {}): Shot => {
  const u = glide((f - f0) / (f1 - f0));
  return { pos: mixV(a, b, u), look: mixV(la, lb, u), ...rest };
};
const [hx, , hz] = HERO;
// ---- 1-3: the clarao, the slash, the hero sees it
const C1 = (f: number) => dolly([hx + 1.1, 1.05, hz + 3.6], [hx + 0.1, 1.45, hz], pushK(f, 0, 0.014), { fov: 38, roll: -0.04 });
const C2 = (f: number) => sweep([hx + 7, 2.6, hz + 8], [hx + 8, 3.0, hz + 8], [hx + 40, 52, hz - 190], [hx + 60, 70, hz - 220], f, 36, 78, { fov: 52, roll: 0.05 });
const C3 = (f: number) => dolly([hx - 0.15, 1.5, hz + 2.5], [hx, 1.55, hz], pushK(f, 78, 0.01), { fov: 32, roll: 0.03 });
// ---- 4-7: the fireball, the plain, the giants
const C4 = (f: number) => dolly([-26, 3.2, -16], [8, 38, -300], pushK(f, 120, 0.003), { fov: 46, roll: -0.05 });
const C5 = (f: number) => sweep([-30, 14, 16], [-6, 62, 22], [10, 4, -90], [14, 10, -110], f, 168, 215, { fov: 54, roll: 0.04 });
const C6 = (f: number) => { const a = dp("t1", T(f)); return sweep([a[0] - 22, 1.6, a[2] + 12], [a[0] + 8, 1.9, a[2] + 12], [a[0] - 4, 3.5, a[2] - 6], [a[0] + 24, 3.5, a[2] - 6], f, 215, 264, { fov: 52, roll: -0.03 }); };
const C7 = (f: number) => { const r = dp("r1", T(f)); return dolly([r[0] - 3.5, 1.8, r[2] + 12], [r[0] + 0.5, 4.8, r[2]], pushK(f, 264, 0.005), { fov: 50, roll: 0.06 }); };
// ---- 8-12: the hot air, the tremor
const C8 = (f: number) => dolly([hx + 0.35, 1.55, hz + 2.6], [hx, 1.55, hz], pushK(f, 300, 0.01), { fov: 30, roll: -0.03 });
const C9 = (f: number) => { const a = dp("t1", T(f)); return dolly([a[0] - 4, 2.8, a[2] + 12], [a[0], 2.6, a[2]], pushK(f, 345, 0.006), { fov: 42, roll: 0.04 }); };
const C10 = (f: number) => dolly([hx + 5, 1.5, hz + 6], [hx - 8, 1.6, hz - 28], pushK(f, 395, 0.004), { fov: 58, roll: -0.05 });
const C11 = (f: number) => { const a = dp("b1", T(f)); return dolly([a[0] + 7, 3.2, a[2] + 22], [a[0] + 2, 4.5, a[2]], pushK(f, 440, 0.004), { fov: 52, roll: 0.05 }); };
const C12 = (f: number) => dolly([hx + 2, 1.0, hz + 6], [IM[0] * 0.3, 40, IM[2] * 0.7], pushK(f, 490, 0.003), { fov: 60, roll: -0.04 });
// ---- 13-15: the stampede
const C13 = (f: number) => sweep([-70, 2.2, 14], [10, 2.2, 14], [-40, 2.4, -14], [30, 2.4, -14], f, 540, 585, { fov: 56, roll: 0.03 });
const C14 = (f: number) => { const h = heroPos(T(f)); return dolly([h[0] - 1.3, 1.7, h[2] + 5], [h[0] + 0.4, 1.4, h[2]], pushK(f, 585, 0.008), { fov: 36, roll: 0.05 }); };
const C15 = (f: number) => sweep([-6, 1.4, 14], [8, 1.6, 10], [14, 3.5, -24], [-4, 3.5, -22], f, 630, 675, { fov: 62, roll: -0.05 });
// ---- 16-19: the impact and the shock wave
const C16 = (f: number) => { const h = heroPos(T(f)); return dolly([h[0] + 3, 2.4, h[2] + 4], [IM[0] * 0.9, 18, IM[2]], pushK(f, 675, 0.003), { fov: 58, roll: 0.03 }); };
const C17 = (f: number) => sweep([-60, 30, 36], [30, 24, 26], [28, 6, -150], [20, 8, -150], f, 715, 760, { fov: 56, roll: -0.04 });
const C18 = (f: number) => sweep([4, 1.6, 6], [48, 2.4, 0], [8, 6, -75], [26, 5, -75], f, 760, 805, { fov: 60, roll: 0.05 });
const C19 = (f: number) => { const h = heroPos(T(f)); return dolly([h[0] - 0.3, 1.4, h[2] + 3.2], [h[0], 1.05, h[2]], pushK(f, 805, 0.012), { fov: 34, roll: -0.06 }); };
// ---- 20-24: the heat wave, the fleeing predators, the sky swallowed
const C20 = (f: number) => { const h = heroPos(T(f)); return dolly([h[0] + 2, 1.3, h[2] + 7], [h[0] - 6, 7, h[2] - 90], pushK(f, 835, 0.004), { fov: 50, roll: 0.04 }); };
const C21 = (f: number) => { const r = dp("r1", T(f)); return dolly([r[0] + 8, 1.4, r[2] + 12], [r[0] - 2, 4.2, r[2]], pushK(f, 885, 0.003), { fov: 50, roll: -0.05 }); };
const C22 = (f: number) => { const r = dp("r1", T(f)); return sweep([r[0] + 6, 1.1, r[2] + 15], [r[0] - 8, 3.0, r[2] + 15], [r[0] - 3, 4.4, r[2]], [r[0] - 12, 4.4, r[2]], f, 935, 985, { fov: 54, roll: 0.05 }); };
const C23 = (f: number) => { const h = heroPos(T(f)); return dolly([h[0] - 1.4, 1.7, h[2] + 5.2], [h[0] + 0.2, 1.45, h[2]], pushK(f, 985, 0.008), { fov: 36, roll: -0.03 }); };
const C24 = (f: number) => { const h = heroPos(T(f)); return dolly([h[0] - 2.6, 2.0, h[2] + 10], [h[0] + 0.4, 2.2, h[2] - 4], pushK(f, 1020, 0.006), { fov: 44, roll: 0.02 }); };

export const CAMS: Record<number, Key[]> = Object.fromEntries([C1, C2, C3, C4, C5, C6, C7, C8, C9, C10, C11, C12, C13, C14, C15, C16, C17, C18, C19, C20, C21, C22, C23, C24].map((c, i) => [i + 1, [{ f: CUTS[i], s: c }]]));

/** impact kicks (s, gain): flip sign every frame, decay over 7 f */
const KICKS: [number, number][] = [[0.28, 0.7], [W.RASGA, 0.4], [W.CHAO, 0.5], [T_IMPACT, 1.8], [W.ONDAS, 0.8], [W.VARREM, 0.9], [W.ONDACALOR, 0.7], [W.ENGOLE, 0.6]];
for (let t = 13.7; t < 18.0; t += 0.34) KICKS.push([t, 0.2 + 0.14 * smooth((t - 13.7) / 3.5)]); // the ground trembles before the rock lands
for (let t = 18.1; t < 22.7; t += 0.27) KICKS.push([t, 0.26]); // herd footfalls
for (let t = 23.0; t < 27.0; t += 0.4) KICKS.push([t, 0.3]); // aftershocks
export const kickAt2 = (t: number) => {
  let a = 0;
  for (const [t0, g] of KICKS) {
    const n = Math.floor((t - t0) * FPS + 1e-6);
    if (n >= 0 && n < 7) a += g * (n % 2 ? -1 : 1) * (1 - n / 7) ** 1.5;
  }
  return a;
};
/** quick zoom-in on a scare (fov multiplier) */
const ZOOMS: [number, number][] = [[0.28, 0.08], [T_IMPACT, 0.1], [W.ENGOLE, 0.08]];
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
export const DOF: Dof[] = [
  { f: 0, cInf: 13, focus: () => [hx + 0.1, 1.5, hz] }, { f: 36, cInf: 0 }, { f: 78, cInf: 14, focus: () => [hx, 1.6, hz] }, { f: 120, cInf: 4 }, { f: 168, cInf: 0 }, { f: 215, cInf: 5 },
  { f: 264, cInf: 7 }, { f: 300, cInf: 14, focus: () => [hx, 1.6, hz] }, { f: 345, cInf: 8 }, { f: 395, cInf: 6 }, { f: 440, cInf: 5 }, { f: 490, cInf: 2 }, { f: 540, cInf: 3 },
  { f: 585, cInf: 14, focus: () => [hx, 1.55, hz] }, { f: 630, cInf: 6 }, { f: 675, cInf: 0 }, { f: 715, cInf: 0 }, { f: 760, cInf: 5 }, { f: 805, cInf: 14, focus: () => [hx, 1.55, hz] },
  { f: 835, cInf: 3 }, { f: 885, cInf: 6 }, { f: 935, cInf: 5 }, { f: 985, cInf: 4 }, { f: 1020, cInf: 0 },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};
export const freezeAt = (_t: number) => 0;
export const slowAt = (_t: number) => 0;
export const T_CLASH = T_IMPACT;

/** shots whose camera corridor (first 14 m of the view ray, 45 m in shot 17) is kept free of scenery so no leaf, trunk or rock blocks the frame */
const CLEAR_SHOTS = [9, 10, 15, 17, 20, 23, 24];
const CLEAR_LEN: Record<number, number> = { 17: 45 };
const CLEAR: { x0: number; z0: number; dx: number; dz: number; l: number }[] = [];
for (const id of CLEAR_SHOTS) {
  const sh = SHOTS[id - 1];
  for (let f = sh.a; f < sh.b; f += 4) {
    const c = camAt(id, f), dx = c.look[0] - c.pos[0], dz = c.look[2] - c.pos[2], n = Math.hypot(dx, dz) || 1;
    CLEAR.push({ x0: c.pos[0], z0: c.pos[2], dx: dx / n, dz: dz / n, l: Math.min(CLEAR_LEN[id] ?? 14, n) });
  }
}
/** true when (x,z) sits in a protected camera corridor (radius r metres) */
export const inCorridor = (x: number, z: number, r = 4) => CLEAR.some((c) => {
  const u = Math.max(0, Math.min(c.l, (x - c.x0) * c.dx + (z - c.z0) * c.dz));
  return Math.hypot(x - (c.x0 + c.dx * u), z - (c.z0 + c.dz * u)) < r;
});
/** the hero's run area: no knock-down tree or rock may stand (or fall) there */
export const inRun = (x: number, z: number) => x > -22 && x < 46 && z > -26 && z < 12;
