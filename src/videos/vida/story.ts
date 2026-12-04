// "Tempo de Vida" (cartoon-3d-short skill TEST): shots timed to the narration words (voice/words_raw.json),
// camera grammar from the bridge template (smootherstep glides, push-ins on every hold, cuts on big jumps, flip kicks).
export const FPS = 30;
export const TOTAL = 1716;
export const D0 = 0; // ground height (build.ts houses sit on it)
export type V3 = [number, number, number];

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 4;

// ---------------- places + story motion (t = seconds) ----------------
export const HOOK_P: V3 = [6.5, 0, -6];          // protagonist at the bus stop (shot 1)
export const TURN: V3 = [5.2, 0, -11];           // turnstile on the sidewalk by the bus door
export const QUEUE_P: V3 = [5.25, 0, -9.35];      // protagonist in front of the turnstile
export const BUS_X = 2.4, BUS_Z0 = -16, BUS_Z1 = -4.5;
export const DEAD_X = 7.1;
export const deadZ = (t: number) => 34 - 1.25 * (Math.min(t, 13.08) - 12.6);
export const FALL_T = 16.6;
export const RICH_X = 300;
export const richZ = (t: number) => 6.3 - 0.3 * (t - 18.1);
export const KIOSK: V3 = [-7.3, 0, 58];
export const RENT: V3 = [-9.02, 0, 64.5];
export const runZ = (i: number, t: number) => 76 + (i % 7) * 2.3 + ((i * 37) % 11) * 0.4 - 3.1 * (t - 23);
export const runX = (i: number) => [-2.6, -0.6, 1.4, 3.4, 5.6, 6.9, 7.9][i % 7] + (((i * 13) % 5) - 2) * 0.12;
export const HERO_RUN = 4; // runner index followed by the heart close-up
export const walkZ = (t: number) => 104 - 1.45 * (t - 29.3); // protagonist walking -z on the right sidewalk (shot 7)
export const WALK_X = 7.0;
export const NEIGH: V3 = [8.35, 0, 95.2];
export const plazaZ = (t: number) => 121.8 + 1.15 * (Math.min(t, 40.2) - 39.0);  // protagonist in the plaza, walks +z, stops at the touch
export const PLAZA_X = 0.9;
export const BORDER_Z = 215;

// ---------------- shots ----------------
export type Light = "day" | "golden";
export type ShotDef = { id: number; a: number; b: number; light: Light; place: string; tau: (t: number) => number };
const S = (id: number, a: number, b: number, light: Light, place: string): ShotDef => ({ id, a, b, light, place, tau: (t) => t });
export const SHOTS: ShotDef[] = [
  S(1, 0, 135, "day", "stop"),
  S(2, 135, 270, "day", "stop"),
  S(3, 270, 380, "day", "aerial"),
  S(4, 380, 545, "day", "dead"),
  S(5, 545, 690, "golden", "rich"),
  S(6, 690, 880, "day", "run"),
  S(7, 880, 1170, "day", "walk"),
  S(8, 1170, 1410, "day", "plaza"),
  S(9, 1410, 1500, "day", "plaza"),
  S(10, 1500, TOTAL, "golden", "plaza"),
];
export const XFADE: Record<number, number> = { 3: 8, 5: 8, 6: 8, 10: 8 };
export const FLASH_AT = 135;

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
const pushK = (f: number, f0: number, rate: number, punch = 0, n = 35) => {
  const x = Math.max(0, f - f0);
  let s = rate * x;
  if (punch > rate) for (let i = 0; i < Math.min(x, n); i++) s += (punch - rate) * Math.max(0, Math.min(1, (i + 0.5) / 8, (n - i - 0.5) / 8));
  return Math.exp(-s);
};
const dolly = (pos: V3, look: V3, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos: [look[0] + (pos[0] - look[0]) * k, look[1] + (pos[1] - look[1]) * k, look[2] + (pos[2] - look[2]) * k], look, ...rest });
const zoom = (pos: V3, look: V3, fov: number, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos, look, fov: (360 / Math.PI) * Math.atan(Math.tan((fov * Math.PI) / 360) * k), ...rest });
const rolled = (s: (f: number) => Shot, roll: number) => (f: number): Shot => ({ ...s(f), roll });

// shot 1: wrist insert (the arm card rides in front of this lens) -> MS of the protagonist reading his wrist
export const WRIST1 = (f: number) => dolly([4.3, 1.55, -1.2], [7.0, 1.3, -7.6], pushK(f, 0, 0.0025, 0.006, 30), { fov: 40 });
const S1b = (f: number) => dolly([5.3, 1.6, -2.6], [6.5, 1.42, -6], pushK(f, 56, 0.003), { fov: 38, roll: -0.03 });
// shot 2: queue at the turnstile -> the price display -> his face
const S2a = (f: number) => dolly([8.7, 1.75, -4.9], [5.2, 1.25, -10.6], pushK(f, 135, 0.0025), { fov: 44 });
const S2b = (f: number) => dolly([6.35, 1.42, -9.05], [5.2, 1.36, -11], pushK(f, 202, 0.003, 0.006, 25), { fov: 34 });
const S2c = (f: number) => dolly([6.75, 1.62, -7.0], [5.25, 1.55, -9.35], pushK(f, 240, 0.004), { fov: 36, roll: 0.04 });
// shot 3: the city from above (crane down)
const S3a = (f: number) => { const u = glide((f - 266) / 120); return { pos: [26 - 8 * u, 40 - 12 * u, 196 - 26 * u] as V3, look: [0, 0, 70 - 8 * u] as V3, fov: 46 }; };
// shot 4: the walker who stops (side, from the road) -> low on the fallen man
const S4a = (f: number) => dolly([1.6, 1.6, 26.6], [7.0, 1.25, 32.6], pushK(f, 380, 0.0025), { fov: 42 });
const S4b = (f: number) => dolly([4.8, 1.1, 29.9], [7.7, 0.5, 32.5], pushK(f, 470, 0.0025, 0.006, 30), { fov: 46, roll: -0.04 });
// shot 5: the rich district at golden hour, slow push + slow side glide
const S5a = (f: number) => dolly([RICH_X + 1.3, 1.3, richZ(T(f)) - 5.6], [RICH_X, 1.75, richZ(T(f)) + 1.5], pushK(f, 545, 0.0018), { fov: 40 });
const S5b = (f: number) => dolly([RICH_X - 4.2, 1.85, richZ(T(f)) - 1.2], [RICH_X, 1.55, richZ(T(f)) + 0.6], pushK(f, 630, 0.0015), { fov: 38, roll: 0.03 });
// shot 6: runners toward the lens -> kiosk price -> rent sign -> heart close-up tracking one runner
const S6a = (f: number) => dolly([2.4, 0.95, 40.5], [4.6, 1.5, 54], pushK(f, 690, 0.0025), { fov: 46, roll: 0.03 });
const S6b = (f: number) => zoom([-2.6, 1.8, 53.6], [-7.3, 2.25, 58.2], 40, pushK(f, 780, 0.003));
const S6c = (f: number) => zoom([-3.6, 1.95, 59.4], [-8.25, 2.6, 64.6], 40, pushK(f, 809, 0.003));
const S6d = (f: number) => { const z = runZ(HERO_RUN, T(f)); return dolly([runX(HERO_RUN) - 1.4, 1.5, z - 3.1], [runX(HERO_RUN), 1.35, z], pushK(f, 840, 0.003), { fov: 38, roll: -0.04 }); };
// shot 7: tracking him on the sidewalk -> the neighbour's chatter -> the jam -> his face
const S7a = (f: number) => { const z = walkZ(T(f)); return dolly([2.5, 1.55, z + 0.4], [WALK_X, 1.35, z - 0.8], pushK(f, 880, 0.0015), { fov: 40 }); };
const S7b = (f: number) => dolly([3.3, 1.6, 92.0], [7.8, 1.45, 96.0], pushK(f, 1019, 0.003), { fov: 38, roll: 0.03 });
const S7c = (f: number) => dolly([-3.6, 2.7, 51.5], [0.6, 1.0, 69], pushK(f, 1052, 0.0025), { fov: 44, roll: -0.035 });
const S7d = (f: number) => { const z = walkZ(T(f)); return dolly([4.7, 1.62, z - 2.6], [WALK_X, 1.52, z], pushK(f, 1100, 0.004, 0.007, 30), { fov: 34 }); };
// shot 8: plaza crowd -> the touch on the arm -> the stranger dissolves into the flow
const S8a = (f: number) => { const z = plazaZ(T(f)); return dolly([-1.9, 1.65, z + 4.6], [PLAZA_X - 0.2, 1.35, z], pushK(f, 1170, 0.0025), { fov: 42 }); };
const S8b = (f: number) => dolly([3.4, 1.7, 129.6], [0.35, 1.45, 124.2], pushK(f, 1273, 0.003, 0.007, 30), { fov: 40 });
const S8c = (f: number) => dolly([4.2, 2.1, 131.0], [-1.6, 1.3, 123.2], pushK(f, 1350, 0.0025), { fov: 44 });
// shot 9: wrist insert again (the numbers climb)
export const WRIST9 = (f: number) => dolly([2.4, 1.6, 128.4], [-0.4, 1.35, 121.6], pushK(f, 1410, 0.0025, 0.006, 30), { fov: 40 });
// shot 10 (golden): relief MS -> crane up behind him to the border gate
const S10a = (f: number) => dolly([1.45, 1.58, 127.5], [0.95, 1.52, 124.4], pushK(f, 1500, 0.003), { fov: 38 });
const S10b = (f: number): Shot => {
  const u = glide((f - 1590) / 115);
  return { pos: [0.5 - 0.5 * u, 1.85 + 15 * u, 121.6 - 13 * u], look: [1.0 - 1.0 * u, 1.65 + 7 * u, 140 + 75 * u], fov: 40 + 6 * u, roll: 0 };
};

export const CAMS: Record<number, Key[]> = {
  1: [{ f: 0, s: WRIST1 }, { f: 56, cut: true, s: S1b }],
  2: [{ f: 135, s: S2a }, { f: 202, cut: true, s: S2b }, { f: 240, cut: true, s: S2c }],
  3: [{ f: 262, s: S3a }],
  4: [{ f: 376, s: S4a }, { f: 470, cut: true, s: S4b }],
  5: [{ f: 541, s: S5a }, { f: 630, dur: 40, s: S5b }],
  6: [{ f: 686, s: S6a }, { f: 780, cut: true, s: S6b }, { f: 797, dur: 26, s: S6c }, { f: 840, cut: true, s: S6d }],
  7: [{ f: 880, s: S7a }, { f: 1019, cut: true, s: S7b }, { f: 1052, cut: true, s: S7c }, { f: 1100, cut: true, s: S7d }],
  8: [{ f: 1170, s: S8a }, { f: 1273, cut: true, s: S8b }, { f: 1350, cut: true, s: S8c }],
  9: [{ f: 1410, s: WRIST9 }],
  10: [{ f: 1496, s: S10a }, { f: 1590, cut: true, s: S10b }],
};

/** impact kicks (s, gain): flip sign every frame, decay over 7 f */
const KICKS: [number, number][] = [[7.5, 0.7], [FALL_T + 0.2, 1.4], [42.42, 0.8], [45.4, 0.5]];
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
/** is the wrist insert card in front of the lens at this frame? */
export const wristShot = (id: number, f: number) => (id === 1 && f < 56) || id === 9;

// ---------------- lens ----------------
export type Dof = { f: number; dur?: number; cInf: number; focus?: (f: number) => V3 };
const along = (fn: (f: number) => Shot, d: number) => (f: number): V3 => {
  const c = fn(f), v = [c.look[0] - c.pos[0], c.look[1] - c.pos[1], c.look[2] - c.pos[2]], n = Math.hypot(v[0], v[1], v[2]);
  return [c.pos[0] + (v[0] / n) * d, c.pos[1] + (v[1] / n) * d, c.pos[2] + (v[2] / n) * d];
};
export const DOF: Dof[] = [
  { f: 0, cInf: 16, focus: along(WRIST1, 1.0) },                    // wrist insert: card sharp, street soft
  { f: 56, cInf: 12, focus: () => [6.5, 1.65, -6] },                  // MS protagonist
  { f: 135, cInf: 8, focus: () => [5.25, 1.6, -9.35] },              // queue
  { f: 202, cInf: 14 },                                              // display CU (focus = look)
  { f: 240, cInf: 13, focus: () => [5.25, 1.62, -9.35] },            // his face
  { f: 270, cInf: 0 },                                               // aerial
  { f: 380, cInf: 6, focus: (f) => [DEAD_X, 1.5, deadZ(T(f))] },     // walker stops
  { f: 470, cInf: 12, focus: () => [DEAD_X, 0.5, 33.45] },           // fallen man
  { f: 545, cInf: 10, focus: (f) => [RICH_X, 1.65, richZ(T(f))] },   // rich man
  { f: 630, dur: 40, cInf: 7, focus: (f) => [RICH_X, 1.6, richZ(T(f))] },
  { f: 690, cInf: 0 },                                               // runners
  { f: 780, cInf: 9, focus: () => [-7.3, 2.2, 58.4] },             // kiosk sign
  { f: 809, dur: 14, cInf: 9, focus: () => [-8.95, 2.5, 64.5] },  // rent sign
  { f: 840, cInf: 13, focus: (f) => [runX(HERO_RUN), 1.5, runZ(HERO_RUN, T(f))] },
  { f: 880, cInf: 8, focus: (f) => [WALK_X, 1.5, walkZ(T(f))] },
  { f: 1019, cInf: 9, focus: () => [7.8, 1.6, 96.0] },
  { f: 1052, cInf: 0 },                                              // jam
  { f: 1100, cInf: 13, focus: (f) => [WALK_X, 1.6, walkZ(T(f))] },
  { f: 1170, cInf: 7, focus: (f) => [PLAZA_X, 1.6, plazaZ(T(f))] },
  { f: 1273, cInf: 13 },
  { f: 1350, cInf: 0 },
  { f: 1410, cInf: 16, focus: along(WRIST9, 1.0) },
  { f: 1500, cInf: 12, focus: () => [0.95, 1.62, 124.4] },
  { f: 1590, dur: 60, cInf: 0 },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};
