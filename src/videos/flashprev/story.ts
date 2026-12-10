// "Flash": original 36.5 s short. A speedster in a frozen firefight, the lightning accident that made him fast, a golden trail through
// the city, criminals aiming at where he was, and a rival as fast as he is. Shots are anchored on the ElevenLabs "Will" word timings
// (words.json): story time = output time.
export const FPS = 30;
export const VOICE_END = 35.08;
export const TOTAL = 308; // PREVIEW: 10.27 s (ends after the word "produtos")
export const OUT_FRAMES = TOTAL;
export const storyF = (f: number) => f;
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 3;
export const easeIn = (u: number) => clamp01(u) ** 2;
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

// ---------------- places ----------------
/** avenue along x (road z -7..7, sidewalks 7..11 / -7..-11); lab interior at x = LX */
export const LX = 3000;
/** the frozen firefight: hero in the middle, four shooters around him */
export const CA: V3 = [24, 0, 0];
/** street layout: road |z| < RW, sidewalk to SW, building fronts at |z| = SW */
export const RW = 9, SW = 14;
/** final face-off in the middle of the avenue */
export const FC: V3 = [83, 0, 0];
/** lab building front (night exterior) */
export const LABX = -45;
export const CLK: V3 = [14, 0, -11.6];

// ---------------- beats (word onsets, s) ----------------
export const W = {
  UMA: 0, BALA: 0.32, CENTIM: 1.84, ROSTO: 2.72, CONGELADA: 3.52, CORRE: 5.36, ATIRADORES: 6.32, ANTES: 7.16, PISCAREM: 8.12,
  RAIO: 9.28, QUIMICOS: 9.84, TRANSF: 11.0, VOCE: 11.55, RAPIDO: 12.64, VIVO: 13.12,
  SEGUNDO: 14.64, MINUTOS: 15.88, INTEIROS: 16.4,
  DISPARA: 17.96, RASTRO: 19.52, ASFALTO: 20.64, CRIMINOSOS: 21.4, MIRAR: 23.6, ONDE: 23.96, FRACOES: 25.08,
  INIMIGO: 26.88, SURGE: 28.8, MEIO: 29.32, AVENIDA: 29.68, VELOC: 30.48, VANTAGEM: 31.96, VIRA: 32.76, DISPUTA: 33.12, MILI: 33.92,
};
/** instant the bullet hangs frozen (hook), and the clash */
export const T_CLASH = 34.86;

// ---------------- shots ----------------
export type Light = "day" | "golden" | "night";
export type ShotDef = { id: number; a: number; b: number; light: Light; place: string; tau: (t: number) => number };
const S = (id: number, a: number, b: number, place = "city", light: Light = "golden"): ShotDef => ({ id, a, b, light, place, tau: (t) => t });
export const SHOTS: ShotDef[] = [
  S(1, 0, 50), S(2, 50, 98), S(3, 98, 146), S(4, 146, 190), S(5, 190, 215), S(6, 215, 244), S(7, 244, 274),
  S(8, 274, TOTAL, "city", "night"),
];
export const ALL: ShotDef[] = SHOTS;
export const XFADE: Record<number, number> = {};
/** the lightning strike: main bolt on frame STRIKE (SFX crack at 9.45 s), leader one frame before, restrikes decaying. 0..1 */
export const STRIKE = 283;
const PULSE = [0.3, 1, 0.5, 0.14, 0.9, 0.55, 0.28, 0.12, 0.04];
export const strikeAt = (f: number) => { const k = Math.round(f) - (STRIKE - 1); return k >= 0 && k < PULSE.length ? PULSE[k] : 0; };
export const FLASHES: number[] = [];
export const BLACK_AT = 99, BLACK_DUR = 0.5;
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => [{ id: shotAt(f).id, alpha: 1 }];

// ---------------- hero + villain paths ----------------
/** 4.88-7.7: bursts out of the middle of the ring, circles the shooters twice a second, comes back to the centre */
export const T_RUN = 4.88;
export const heroRing = (t: number): V3 => {
  const u = t - T_RUN, th = 0.3 + (Math.PI * 2 * u) / 0.85;
  const R = 6 * smooth(u / 0.3) * (1 - smooth((t - 7.35) / 0.4));
  return [CA[0] + R * Math.cos(th), 0, CA[2] + R * Math.sin(th)];
};
/** the avenue sprint (17.44-21): ~58 m/s along z = -2 */
export const RUN1 = (t: number): V3 => [-10 + 58 * (t - 17.44), 0, -2];
/** zig-zag in front of the criminals (23.3-26.5) */
export const CRX = 62;
export const ZIG = (t: number): V3 => {
  const u = t - 23.3, a = smooth(u / 0.4);
  return [CRX + 4.2 * a * Math.sin((Math.PI * 2 * u) / 0.95), 0, -2.6 + 0.5 * a * Math.cos((Math.PI * 2 * u) / 0.95)];
};
/** face-off circling (30.4-31.9): both orbit the middle */
export const orbit = (t: number, who: 0 | 1): V3 => {
  const u = t - 30.4, k = smooth(u / 0.3) * (1 - smooth((t - 31.6) / 0.3)), th = (who ? Math.PI : 0) + (Math.PI * 2 * u) / 0.8;
  const hx = who ? FC[0] + 4.5 : FC[0] - 4.5;
  return [lerp(hx, FC[0] + 5.2 * Math.cos(th), k), 0, 5.2 * k * Math.sin(th)];
};
export const VIL: V3 = [FC[0] + 4.5, 0, 0], HER: V3 = [FC[0] - 4.5, 0, 0];
/** charge (34.0-T_CLASH) towards the middle */
export const charge = (t: number, who: 0 | 1): V3 => {
  const u = smooth((t - 34.0) / (T_CLASH - 34.0));
  return [lerp(who ? VIL[0] : HER[0], FC[0] + (who ? 0.9 : -0.9), u ** 1.6), 0, 0];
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
export const T = (f: number) => f / FPS;
const pushK = (f: number, f0: number, rate: number) => Math.exp(-rate * Math.max(0, f - f0));
const dolly = (pos: V3, look: V3, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos: [look[0] + (pos[0] - look[0]) * k, look[1] + (pos[1] - look[1]) * k, look[2] + (pos[2] - look[2]) * k], look, ...rest });
const orb = (c: V3, r: number, a0: number, da: number, h: number, f: number, f0: number, look: V3, rest: Partial<Cam> = {}): Shot => {
  const a = a0 + da * (f - f0) / 30;
  return { pos: [c[0] + r * Math.sin(a), h, c[2] + r * Math.cos(a)], look, ...rest };
};

const [cx, , cz] = CA, [fx] = FC;
// ---- hook ----
const BUL: V3 = [cx + 0.62, 1.55, cz]; // the frozen bullet 5 cm from his face
const FACE: V3 = [cx, 1.5, cz];
const lerp3 = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
// 1 (0-1.67 s): face close-up, slow push + a small arc toward the bullet
const C1 = (f: number) => { const u = f / 50; return dolly([cx + 1.55 + 0.1 * u, 1.62, cz + 0.25 + 0.5 * u], [cx, 1.5, cz - 0.04], pushK(f, 0, 0.016), { fov: 40, roll: -0.05 + 0.05 * u }); };
// 2 (1.67-3.27 s): profile, tracks sideways along the 5 cm gap while pushing in
const C2 = (f: number) => { const u = (f - 50) / 48; return dolly([cx + 0.75 - 0.9 * u, 1.46, cz + 4.0 - 0.5 * u], [cx + 0.28, 1.3, cz], pushK(f, 50, 0.006), { fov: 34 - 2.5 * u, roll: 0.03 - 0.055 * u }); };
// 3 (3.27-4.87 s): macro on the frozen bullet and its golden trail, then an arc round it and a pull-back to the face
const C3 = (f: number) => {
  const u = glide((f - 98) / 48), a = 0.1 + 0.85 * u, r = 1.3 + 1.9 * u;
  const look = lerp3(BUL, [cx + 0.1, 1.5, cz], u);
  return { pos: [BUL[0] + r * Math.sin(a), 1.5 + 0.12 * u + 0.002 * (f - 98), BUL[2] + r * Math.cos(a)] as V3, look, fov: 38 - 4 * u, roll: -0.06 + 0.09 * u };
};
// 4 (4.87-6.33 s): the ring run, a low camera that sweeps with him
const C4 = (f: number) => {
  const u = (f - 146) / 44, h = heroRing(Math.max(T(f), T_RUN)), k = 0.5 * smooth(u * 3);
  return { pos: [cx - 1.2 + 2.0 * u, 2.7 - 0.4 * u, cz + 9.0 - 1.0 * u] as V3, look: [cx + (h[0] - cx) * k, 0.95, cz + (h[2] - cz) * k] as V3, fov: 52 - 3 * u, roll: 0.05 - 0.06 * u };
};
// 5 (6.33-7.17 s): crane over the ring, spinning
const C5 = (f: number) => orb(CA, 4.6, 0.2, 1.1, 11.5 + 0.03 * (f - 190), f, 190, [cx, 0, cz + 0.2], { fov: 46, roll: 0.07 });
// 6 (7.17-8.13 s): the boss's face, arc + push
const C6 = (f: number) => { const u = (f - 215) / 29; return dolly([cx + 3.45 - 0.75 * u, 1.62, cz + 1.7 - 0.15 * u], [cx + 3.0, 1.6, cz], pushK(f, 215, 0.006), { fov: 32, roll: -0.04 + 0.05 * u }); };
// 7 (8.13-9.13 s): he is back in the middle, the guns are gone: closer, readable, a slow crane down
const C7 = (f: number) => { const u = (f - 244) / 30; return dolly([cx - 1.3 + 1.9 * u, 1.55 - 0.6 * u, cz + 7.4 - 1.0 * u], [cx, 1.25, cz], pushK(f, 244, 0.004), { fov: 44, roll: 0.04 - 0.06 * u }); };
// ---- the lightning accident ----
// 8 (9.13-10.27 s): tilt up the glass tower to the rod while pushing in
const C8 = (f: number) => {
  const u = glide((f - 274) / 34);
  return { pos: [LABX + 3 - 1.5 * u, 1.7 + 2.0 * u, 8.0 - 3.5 * u] as V3, look: [LABX + 3.5, 16 + 17 * u, -9] as V3, fov: 62 - 8 * u, roll: -0.05 + 0.03 * u };
};

export const CAMS: Record<number, Key[]> = {
  1: [{ f: 0, s: C1 }], 2: [{ f: 50, s: C2 }], 3: [{ f: 98, s: C3 }], 4: [{ f: 146, s: C4 }], 5: [{ f: 190, s: C5 }], 6: [{ f: 215, s: C6 }], 7: [{ f: 244, s: C7 }], 8: [{ f: 274, s: C8 }],
};

/** impact kicks (s, gain): flip sign every frame, decay over 7 f */
const KICKS: [number, number][] = [[0.0, 0.5], [0.35, 0.4], [T_RUN, 0.7], [9.45, 1.2], [11.72, 1.0], [W.RAPIDO, 0.5], [16.9, 0.6], [W.DISPARA, 0.4], [29.45, 1.3], [W.MILI, 0.4], [T_CLASH, 1.5]];
for (let t = 24.35; t < 26.2; t += 0.3) KICKS.push([t, 0.45]); // rockets landing where he was
for (let t = 21.9; t < 23.2; t += 0.38) KICKS.push([t, 0.12]); // heavy weapons idling
export const kickAt2 = (t: number) => {
  let a = 0;
  for (const [t0, g] of KICKS) {
    const n = Math.floor((t - t0) * FPS + 1e-6);
    if (n >= 0 && n < 7) a += g * (n % 2 ? -1 : 1) * (1 - n / 7) ** 1.5;
  }
  return a;
};
/** quick zoom-in on a scare (fov multiplier) */
const ZOOMS: [number, number][] = [[T_RUN, 0.08], [9.45, 0.1], [11.72, 0.1], [29.45, 0.1], [T_CLASH, 0.12]];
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
  { f: 0, cInf: 12, focus: () => [cx + 0.55, 1.5, cz + 0.12] }, { f: 50, cInf: 7, focus: () => [cx + 0.5, 1.5, cz] }, { f: 98, cInf: 15, focus: () => BUL },
  { f: 122, dur: 20, cInf: 7, focus: () => [cx + 0.1, 1.5, cz] }, { f: 146, cInf: 5, focus: undefined }, { f: 190, cInf: 0 }, { f: 215, cInf: 13 },
  { f: 244, cInf: 4 }, { f: 274, cInf: 3 },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};

/** time-freeze look 0..1: the hook and the frozen street (0-5.2 s), released as he starts to run; frozen again at the end */
export const freezeAt = (t: number) => 1 - smooth((t - 4.86) / 0.5);
/** slow-motion look 0..1 around the cup catch */
export const slowAt = (t: number) => smooth((t - 14.7) / 0.5) * (1 - smooth((t - 17.1) / 0.4));

/** golden / yellow ribbons laid on the asphalt behind the runners */
const GOLD: V3 = [2.6, 1.5, 0.2], YEL: V3 = [2.4, 2.0, 0.1];
export const TRAILS_DEF: { fn: (t: number) => V3; t0: number; t1: number; life: number; rgb: V3; w: number }[] = [
  { fn: heroRing, t0: 4.9, t1: 7.7, life: 3.2, rgb: GOLD, w: 0.9 },
];
