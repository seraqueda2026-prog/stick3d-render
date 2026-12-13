// "Gravidade 3": original 36.7 s short. Gravity switches off: an avenue full of cars lifts off the asphalt, the sea rises in giant glowing
// spheres, trees tear out their roots (earth and rocks rain upward), a glass tower creaks and cracks, a bus tears the facade off a New York
// skyscraper and everything that is not tied down becomes a suspended swarm rising to the sky. One hero floats through every place.
// Shots are anchored on the ElevenLabs "Will" word timings (words.json): story time = output time.
export const FPS = 30;
export const VOICE_END = 35.12;
export const TOTAL = 1100; // 36.67 s: voice 35.04 s + tail
export const OUT_FRAMES = TOTAL;
export const storyF = (f: number) => f;
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 3;
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

// ---------------- places (x offset of each set; they are far apart so fog hides the others) ----------------
export const PX = { ave: 0, coast: 3000, forest: 6000, tower: 9000, nyc: 12000, sky: 15000 } as const;
export type Place = keyof typeof PX;
export const RW = 9, SW = 14;
/** gravity switches off at this time in each place (s) */
export const GOFF: Record<Place, number> = { ave: 0.9, coast: 8.1, forest: 13.3, tower: 18.6, nyc: 22.6, sky: -5 };
/** lazy lift: starts flat, then rises almost linearly (m per m/s) */
export const lift = (t: number, t0: number) => { const u = Math.max(0, t - t0); return (u * u) / (u + 1.3); };

// ---------------- beats (word onsets, s) ----------------
export const W = {
  DESLIGA: 0.88, AVENIDA: 1.96, SOLTA: 3.48, ASFALTO: 3.84, CARROS: 4.8, GIRAM: 5.32, SACOLAS: 6.36, FLUTUAM: 7.0,
  LITORAL: 8.2, MAR: 9.16, SOBE: 9.44, ESFERAS: 10.0, GIGANTES: 10.48, BRILHAM: 12.0, SOL: 12.64,
  ARVORES: 13.36, ARRANCAM: 13.96, RAIZES: 14.64, TERRA: 15.6, PEDRAS: 16.16, SOBEM: 16.64, CHUVA: 17.6, CONTRARIO: 18.0,
  PREDIOS: 18.88, RANGEM: 19.52, VIDRO: 20.32, RACHA: 20.72, LINHAS: 21.28, FINAS: 21.68,
  NOVAYORK: 22.84, ONIBUS: 23.84, PASSA: 24.32, RASPANDO: 24.76, ARRANHA: 25.6, ARRANCA: 26.56, FACHADA: 27.12, INTEIRA: 27.68,
  DEZ: 28.96, TUDO: 30.08, PRESO: 31.04, ENXAME: 31.92, SUSPENSO: 32.48, SUBINDO: 33.52, CEU: 34.64,
};

// ---------------- shots ----------------
export type Light = "day" | "golden" | "night";
export type ShotDef = { id: number; a: number; b: number; light: Light; place: Place; tau: (t: number) => number };
const S = (id: number, a: number, b: number, place: Place, light: Light): ShotDef => ({ id, a, b, light, place, tau: (t) => t });
export const SHOTS: ShotDef[] = [
  S(1, 0, 50, "ave", "day"), S(2, 50, 96, "ave", "day"), S(3, 96, 146, "ave", "day"), S(4, 146, 200, "ave", "day"), S(5, 200, 242, "ave", "day"),
  S(6, 242, 284, "coast", "day"), S(7, 284, 342, "coast", "day"), S(8, 342, 402, "coast", "day"),
  S(9, 402, 446, "forest", "day"), S(10, 446, 502, "forest", "day"), S(11, 502, 566, "forest", "day"),
  S(12, 566, 622, "tower", "day"), S(13, 622, 680, "tower", "day"),
  S(14, 680, 734, "nyc", "day"), S(15, 734, 790, "nyc", "day"), S(16, 790, 830, "nyc", "day"), S(17, 830, 872, "nyc", "day"),
  S(18, 872, 940, "sky", "day"), S(19, 940, 1008, "sky", "day"), S(20, 1008, TOTAL, "sky", "day"),
];
export const ALL: ShotDef[] = SHOTS;
export const BLACK_AT = 99, BLACK_DUR = 0.5;
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => [{ id: shotAt(f).id, alpha: 1 }];
/** place changes get a soft white dip (6 f) so there is no pop between sets */
export const dipAt = (f: number) => { let m = 0; for (const s of SHOTS) if (s.a > 0 && SHOTS[s.id - 2].place !== s.place) { const u = Math.abs(f - s.a); if (u < 4) m = Math.max(m, 0.55 * (1 - u / 4)); } return m; };

// ---------------- the hero: centre of the body per place ----------------
/** running on the avenue until the gravity goes off (0.9 s), then floating */
export const HERO_RUN_V = 4.2;
export const heroC = (place: Place, t: number): V3 => {
  const x0 = PX[place];
  switch (place) {
    case "ave": {
      if (t < GOFF.ave) return [22 + HERO_RUN_V * t, 0.86, 1.5];
      const l = lift(t, GOFF.ave);
      return [22 + HERO_RUN_V * GOFF.ave + 0.55 * (t - GOFF.ave) + 0.5 * Math.sin(t * 0.9), 0.86 + 1.05 * l, 1.5 - 0.1 * (t - GOFF.ave)];
    }
    case "coast": { const l = lift(t, GOFF.coast), u = t - GOFF.coast, k = smooth(u / 4.3); return [x0 - 1.5 + 6.5 * k + 0.3 * Math.sin(t * 0.8), 1.04 + 0.85 * l + 10.6 * k, 13 - 31.5 * k]; }
    case "forest": { const l = lift(t, GOFF.forest), u = t - GOFF.forest; return [x0 + 1.5 - 0.4 * u + 0.4 * Math.sin(t * 0.7), 0.86 + 0.15 + 1.0 * l, 8 - 0.35 * u]; }
    case "tower": { const l = lift(t, GOFF.tower), u = t - GOFF.tower; return [x0 + 4 - 0.25 * u + 0.3 * Math.sin(t * 0.9), 3.4 + 0.6 * l, 6 - 16 * smooth((t - 18.8) / 3.8)]; }
    case "nyc": { const l = lift(t, GOFF.nyc), u = t - GOFF.nyc; return [x0 - 8 + 0.5 * u, 4.2 + 0.7 * l + 2.2 * Math.max(0, t - 28.6) ** 1.5, 2.2 + 0.2 * Math.sin(t * 0.8)]; }
    default: { const u = t - 28.9; return [x0 + 1.2 * Math.sin(t * 0.6), 70 + 3.6 * u + 0.15 * u * u, 0.6 * Math.cos(t * 0.5)]; }
  }
};
export const heroAt = (id: number, t: number): V3 => heroC(ALL[id - 1].place, t);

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
const U = (f: number, a: number, b: number) => clamp01((f - a) / (b - a));
const H = (id: number, f: number) => heroAt(id, T(f));
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

// NYC bus + facade timing (shared with world.ts)
export const BUS = { z: -7.2, y0: 7.5, x0: -70, v: 24, tT: 25.9 }; // bus reaches the tower face (x = 0) at tT
export const busX = (t: number) => PX.nyc + BUS.x0 + (BUS.v * (t - 23.0)) * (1 - 0.0);
export const TOWER_FACE_X = [PX.nyc - 3, PX.nyc + 29]; // facade panels span these x

// 1 (0-1.7 s) HOOK: low front tracking, the hero sprints toward the lens in the middle of a packed avenue
const C1 = (f: number): Shot => { const h = H(1, f), u = U(f, 0, 50); return { pos: add(h, [4.6 - 0.9 * u, 0.45 - 0.1 * u, 0.9]), look: add(h, [0, 0.35 + 0.25 * u, 0]), fov: 44 - 4 * u, roll: -0.04 + 0.05 * u }; };
// 2 (1.7-3.2 s): from behind, the hero lifts into the air above the traffic
const C2 = (f: number): Shot => { const h = H(2, f), u = U(f, 50, 96); return { pos: add(h, [-6.5 + 1.0 * u, 0.2 + 0.4 * u, 1.9]), look: add(h, [3.5, 0.5 + 0.7 * u, -0.4]), fov: 50 - 5 * u, roll: 0.05 - 0.07 * u }; };
// 3 (3.2-4.9 s): low wide down the avenue: the asphalt lets go of cars
const C3 = (f: number): Shot => { const u = U(f, 96, 146); return { pos: [4 + 3 * u, 0.7 + 0.3 * u, 6.8], look: [58, 2.6 + 1.6 * u, -1.5], fov: 62 - 6 * u, roll: -0.05 + 0.08 * u }; };
// 4 (4.9-6.7 s): orbit around the hero among the spinning cars
const C4 = (f: number): Shot => { const h = H(4, f), u = U(f, 146, 200), a = -0.6 + 1.5 * glide(u); return { pos: add(h, [4.6 * Math.cos(a), 0.8 + 0.5 * u, 4.6 * Math.sin(a) + 1.0]), look: add(h, [0.2, 0, 0]), fov: 46, roll: 0.05 - 0.1 * u }; };
// 5 (6.7-8.1 s): close on the floating shopping bags, the hero reaches for one
const C5 = (f: number): Shot => { const h = H(5, f), u = U(f, 200, 242); return { pos: add(h, [1.2 - 0.9 * u, 0.5, 4.2 - 1.0 * u]), look: add(h, [0.1, 0.0, 0]), fov: 40 - 4 * u, roll: -0.04 + 0.05 * u }; };
// 6 (8.1-9.5 s) COAST: wide golden beach, the hero floats up above the sand, the sea shivers behind him
const C6 = (f: number): Shot => { const h = H(6, f), u = U(f, 242, 284); return { pos: [PX.coast - 10 + 3 * u, 2.2 + 0.8 * u, h[2] + 12 - 2 * u], look: add(h, [3, 2.5, -9]), fov: 58 - 4 * u, roll: 0.03 }; };
// 7 (9.5-11.4 s): low from the sand, spheres of water break away from the sea; the hero small in the foreground
const C7 = (f: number): Shot => { const h = H(7, f), u = U(f, 284, 342); return { pos: add(h, [-3.2 + 1.6 * u, -0.9 + 0.9 * u, 5.4 - 1.0 * u]), look: [(h[0] + PX.coast + 5) / 2, (h[1] + 12) / 2 + 1, (h[2] - 18) / 2], fov: 56, roll: -0.05 + 0.03 * u }; };
// 8 (11.4-13.4 s): the hero swims into the biggest sphere, sun glints, camera orbits
const SPH_BIG: V3 = [PX.coast + 5, 12.5, -20];
const C8 = (f: number): Shot => { const u = U(f, 342, 402), h = H(8, f), a = -0.9 + 1.3 * glide(u); return { pos: add(SPH_BIG, [20 * Math.sin(a) - 4, -6 + 3 * u, 20 * Math.cos(a) * 0.9]), look: add(SPH_BIG, [-1 * u, -1 + 0.5 * u, 0]), fov: 44 - 4 * u, roll: 0.04 - 0.07 * u + 0 * h[0] }; };
// 9 (13.4-14.9 s) FOREST: low angle, trunks tear out of the ground with root balls
const C9 = (f: number): Shot => { const h = H(9, f), u = U(f, 402, 446); return { pos: add(h, [-1.6 + 1.2 * u, -0.5, 6.4 - 0.8 * u]), look: add(h, [0.2, 1.2 + 0.6 * u, -4]), fov: 56 - 4 * u, roll: 0.06 - 0.09 * u }; };
// 10 (14.9-16.7 s): ground level looking up: earth and rocks rise like reverse rain, hero from behind swimming up
const C10 = (f: number): Shot => { const h = H(10, f), u = U(f, 446, 502); return { pos: ((q: V3): V3 => [q[0], Math.max(0.7, q[1]), q[2]])(add(h, [1.0 - 1.2 * u, -4.2 + 0.3 * u, 6.6 - 1.0 * u])), look: add(h, [0, 2.2 + 1.2 * u, -2]), fov: 60 - 6 * u, roll: -0.05 + 0.1 * u }; };
// 11 (16.7-18.9 s): wide: trees, soil, stones rising, hero spinning in the foreground
const C11 = (f: number): Shot => { const h = H(11, f), u = U(f, 502, 566); return { pos: add(h, [-2.0 + 4.0 * glide(u), -1.0 + 1.5 * u, 8.6 - 2.4 * u]), look: add(h, [0.5, 2.6 + 1.6 * u, -3]), fov: 54 - 4 * u, roll: 0.05 - 0.08 * u }; };
// 12 (18.9-20.7 s) TOWER: low and tilted up the glass tower while it creaks, hero in front, camera shaking
const C12 = (f: number): Shot => { const h = H(12, f), u = U(f, 566, 622); return { pos: add(h, [-3.2 + 1.4 * u, -2.6 + 0.8 * u, 7.0 - 1.0 * u]), look: add(h, [0.6, 3.4 + 1.2 * u, -7]), fov: 58 - 6 * u, roll: 0.06 - 0.1 * u }; };
// 13 (20.7-22.6 s): close on the glass: hair-line cracks race across the panes, hero pressed in the foreground
const C13 = (f: number): Shot => { const h = H(13, f), u = U(f, 622, 680); return { pos: add(h, [1.6 - 1.4 * u, 0.2 + 0.2 * u, 4.5 - 0.6 * u]), look: add(h, [-0.4, 0.6 + 0.3 * u, -2]), fov: 40 - 4 * u, roll: -0.04 + 0.06 * u }; };
// 14 (22.6-24.4 s) NYC: wide canyon at golden hour, taxis floating, hero drifting by, bus far down the street
const C14 = (f: number): Shot => { const h = H(14, f), u = U(f, 680, 734); return { pos: add(h, [-4.8 + 2.0 * u, -0.2 + 0.4 * u, 12.6 - 1.6 * u]), look: add(h, [8, 1.8, -5]), fov: 62 - 6 * u, roll: 0.05 - 0.07 * u }; };
// 15 (24.4-26.3 s): low side view of the bus roaring toward the tower, hero front view scared in the foreground
const C15 = (f: number): Shot => { const h = H(15, f), u = U(f, 734, 790); return { pos: add(h, [4.5 - 1.4 * u, 0.6, 10.5 - 0.8 * u]), look: add(h, [-3.5, 1.2, -4.6]), fov: 56 - 4 * u, roll: -0.06 + 0.07 * u }; };
// 16 (26.3-27.6 s): the bus scrapes the skyscraper: side tracking along the facade
const C16 = (f: number): Shot => { const t = T(f), bx = busX(t), u = U(f, 790, 830); return { pos: [bx + 10 - 2.5 * u, BUS.y0 + 1.2 - 0.5 * u, BUS.z + 19 - 2 * u], look: [bx - 3, BUS.y0 + 1.5, BUS.z - 1.5], fov: 54 - 5 * u, roll: 0.05 - 0.09 * u }; };
// 17 (27.6-29.0 s): wide slow-motion: the entire facade peels off and floats away
const C17 = (f: number): Shot => { const u = U(f, 830, 872), bx = busX(T(f)); return { pos: [PX.nyc + 4 - 3 * u, 6.5 + 4 * u, 31 - 3 * u], look: [Math.min(bx, PX.nyc + 40) - 24, 14 + 4 * u, -9], fov: 58 - 4 * u, roll: -0.04 + 0.06 * u }; };
// 18 (29.0-31.3 s) SWARM: from far below, a skyline's worth of stuff rising, hero tiny above the city
const C18 = (f: number): Shot => { const h = H(18, f), u = U(f, 872, 940); return { pos: add(h, [3.0 - 6.0 * u, -34 + 6 * u, 24 - 4 * u]), look: add(h, [0, 3 + 3 * u, 0]), fov: 62 - 6 * u, roll: 0.05 - 0.08 * u }; };
// 19 (31.3-33.6 s): inside the swarm, orbit around the swimming hero
const C19 = (f: number): Shot => { const h = H(19, f), u = U(f, 940, 1008), a = 0.7 - 1.7 * glide(u); return { pos: add(h, [6.2 * Math.sin(a), 0.8 + 0.5 * u, 6.2 * Math.cos(a)]), look: add(h, [0, 0.1, 0]), fov: 44, roll: -0.05 + 0.1 * u }; };
// 20 (33.6-36.7 s): crane back: the whole swarm rises into the golden sky, hero a small silhouette
const C20 = (f: number): Shot => { const h = H(20, f), u = glide(U(f, 1008, TOTAL)); return { pos: add(h, [0, -6 - 30 * u, 8 + 28 * u]), look: add(h, [0, 3 + 6 * u, 0]), fov: 52 + 4 * u, roll: 0.03 * Math.sin(u * 3) }; };

export const CAMS: Record<number, Key[]> = {
  1: [{ f: 0, s: C1 }], 2: [{ f: 50, s: C2 }], 3: [{ f: 96, s: C3 }], 4: [{ f: 146, s: C4 }], 5: [{ f: 200, s: C5 }], 6: [{ f: 242, s: C6 }], 7: [{ f: 284, s: C7 }],
  8: [{ f: 342, s: C8 }], 9: [{ f: 402, s: C9 }], 10: [{ f: 446, s: C10 }], 11: [{ f: 502, s: C11 }], 12: [{ f: 566, s: C12 }], 13: [{ f: 622, s: C13 }],
  14: [{ f: 680, s: C14 }], 15: [{ f: 734, s: C15 }], 16: [{ f: 790, s: C16 }], 17: [{ f: 830, s: C17 }], 18: [{ f: 872, s: C18 }], 19: [{ f: 940, s: C19 }], 20: [{ f: 1008, s: C20 }],
};

/** impact kicks (s, gain): flip sign every frame, decay over 7 f */
const KICKS: [number, number][] = [[W.DESLIGA, 0.7], [W.SOLTA, 0.5], [W.GIRAM, 0.4], [W.MAR, 0.5], [W.ESFERAS, 0.4], [W.ARRANCAM, 0.8], [W.RAIZES, 0.7], [W.PEDRAS, 0.4], [W.RANGEM, 0.9], [W.RACHA, 1.0], [W.LINHAS, 0.6],
  [W.RASPANDO + 0.5, 1.0], [W.ARRANCA, 1.4], [W.FACHADA, 0.8], [W.TUDO, 0.4]];
for (let t = 19.5; t < 22.5; t += 0.3) KICKS.push([t, 0.22]); // the building creaks
for (let t = 26.2; t < 27.6; t += 0.14) KICKS.push([t, 0.5]); // scraping
export const kickAt2 = (t: number) => {
  let a = 0;
  for (const [t0, g] of KICKS) {
    const n = Math.floor((t - t0) * FPS + 1e-6);
    if (n >= 0 && n < 7) a += g * (n % 2 ? -1 : 1) * (1 - n / 7) ** 1.5;
  }
  return a;
};
const ZOOMS: [number, number][] = [[W.DESLIGA, 0.08], [W.ARRANCAM, 0.07], [W.RACHA, 0.07], [W.ARRANCA, 0.1], [W.ENXAME, 0.06]];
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
const hf = (id: number) => (f: number): V3 => heroAt(id, T(f));
export const DOF: Dof[] = [
  { f: 0, cInf: 12, focus: hf(1) }, { f: 50, cInf: 8, focus: hf(2) }, { f: 96, cInf: 0 }, { f: 146, cInf: 7, focus: hf(4) }, { f: 200, cInf: 12, focus: hf(5) },
  { f: 242, cInf: 0 }, { f: 284, cInf: 6, focus: hf(7) }, { f: 342, cInf: 4, focus: () => SPH_BIG }, { f: 402, cInf: 5, focus: hf(9) },
  { f: 446, cInf: 6, focus: hf(10) }, { f: 502, cInf: 4, focus: hf(11) }, { f: 566, cInf: 6, focus: hf(12) }, { f: 622, cInf: 11, focus: hf(13) },
  { f: 680, cInf: 3, focus: hf(14) }, { f: 734, cInf: 8, focus: hf(15) }, { f: 790, cInf: 6, focus: (f) => [busX(T(f)), BUS.y0 + 1.5, BUS.z] }, { f: 830, cInf: 0 },
  { f: 872, cInf: 0 }, { f: 940, cInf: 7, focus: hf(19) }, { f: 1008, cInf: 3, focus: hf(20) },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};

// ---- compat exports used by the avenue builder copied from the previous project
export const LX = 3000, LABX = -45, CRX = 62;
export const CLK: V3 = [14, 0, -11.6];
