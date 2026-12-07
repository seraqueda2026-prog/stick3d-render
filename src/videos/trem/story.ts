// "O trem sem fim": original short — he walks the dark tail cars of a giant train circling a frozen planet, leads a
// revolt through the locked steel doors, crosses strange cars, guards and traps, breaks the security door and enters the
// lit corridor. Shots timed to the narration words (trem/voice/words_raw.json).
export const FPS = 30;
export const TOTAL = 1680;
export const D0 = 0;
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 4;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const lerp3 = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

// ---------------- places ----------------
// INSIDE: one long train interior along +x (toward the locomotive), floor y = 0, walls z = +-HW, ceiling CH.
// car k spans x in [CL k, CL (k + 1)]; bulkheads with door openings at x = CL k.
export const CL = 16, HW = 1.7, CH = 2.9;
export const DOOR_W = 1.15, DOOR_H = 2.15;
/** car themes: 0-1 tail, 2-3 storage, 4 greenhouse, 5 aquarium, 6 guards, 7 traps, 8 security hall; corridor after */
export const CARS = ["tail", "tail", "store", "store", "green", "aqua", "guard", "trap", "hall"] as const;
export const SEC_X = CL * 9;                     // the heavy security door
export const COR_X1 = SEC_X + 60;                // end of the lit corridor
export const BQ = 300;                           // the banquet car (far away, its own box) spans [BQ, BQ + CL]
export const LASERS: [number, number][] = [[118.5, 0.45], [119.6, 1.05], [120.7, 0.7], [121.8, 1.35], [122.9, 0.9]]; // x, height
export const SPIKE_X = 116.2;
// OUTSIDE: the train on its track along +x at z = 0 over the snow plain, moving at VX
export const VX = 22, NCARS = 26, ECL = 17;
export const trainX = (t: number) => -260 + VX * t;   // nose of the locomotive
export const FROZEN: V3 = [-300, 0, -9];               // the man frozen in ice by the track

// ---------------- shots ----------------
export type Light = "day" | "golden" | "night";
export type ShotDef = { id: number; a: number; b: number; light: Light; place: string; tau: (t: number) => number };
const S = (id: number, a: number, b: number, light: Light, place: string): ShotDef => ({ id, a, b, light, place, tau: (t) => t });
export const SHOTS: ShotDef[] = [
  S(1, 0, 117, "night", "tail"),
  S(2, 117, 390, "day", "outside"),
  S(3, 390, 582, "night", "doors"),
  S(4, 582, 633, "golden", "banquet"),
  S(5, 633, 711, "night", "bars"),
  S(6, 711, 779, "golden", "banquet"),
  S(7, 779, 929, "night", "revolt"),
  S(8, 929, 1019, "day", "worlds"),
  S(9, 1019, 1092, "night", "guards"),
  S(10, 1092, 1200, "night", "traps"),
  S(11, 1200, 1344, "night", "security"),
  S(12, 1344, TOTAL, "day", "corridor"),
];
export const EXTRA: ShotDef[] = [];
export const ALL: ShotDef[] = [...SHOTS, ...EXTRA];
export const XFADE: Record<number, number> = { 2: 10, 3: 10, 12: 8 };
/** 4-frame white pops: door burst open, ram hits, the security door falls */
export const FLASHES = [841, 856, 868, 1269, 1297, 1315];
export const WHITE_AT = 55.0;                     // the corridor light takes the frame at the end
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => {
  for (const s of SHOTS) {
    const x = XFADE[s.id];
    if (x && f >= s.a - x / 2 && f < s.a + x / 2) return [{ id: s.id - 1, alpha: 1 }, { id: s.id, alpha: (f - (s.a - x / 2) + 1) / (x + 1) }];
  }
  return [{ id: shotAt(f).id, alpha: 1 }];
};

// ---------------- doors ----------------
/** kicks that burst the three steel doors (contact times) */
export const KICK1 = 28.04, KICK2 = 28.56, KICK3 = 28.96;
/** door leaf at bulkhead k: 0 shut .. 1 swung open (null = no leaf, always open) */
export const doorOpen = (k: number, t: number) => {
  if (k === 2) return smooth((t - KICK1) / 0.18);
  if (k === 3) return smooth((t - KICK2) / 0.15);
  if (k === 4) return smooth((t - KICK3) / 0.15);
  return 1;
};
/** the security door: ram hits, then it falls flat forward at IMPACT */
export const HIT1 = 42.3, HIT2 = 43.22, IMPACT = 43.82;
export const secFall = (t: number) => (t < IMPACT ? 0 : Math.min(1, ((t - IMPACT) / 0.5) ** 2));
export const secShake = (t: number) => {
  let a = 0;
  for (const h of [HIT1, HIT2]) { const v = t - h; if (v > 0 && v < 0.5) a += 0.05 * Math.sin(v * 50) * Math.exp(-v * 8); }
  return a;
};
/** the battering ram's x (its head): pulled back, swung in at each hit */
export const ramX = (t: number) => {
  const x0 = SEC_X - 0.15, back = 1.3;
  const sw = (h: number) => { const v = t - h; return v < -0.45 ? 0 : v < 0 ? smooth((v + 0.45) / 0.45) : v < 0.4 ? 1 - smooth(v / 0.4) : 0; };
  const k = Math.max(sw(HIT1), sw(HIT2), t > IMPACT - 0.45 ? (t < IMPACT ? smooth((t - IMPACT + 0.45) / 0.45) : 1) : 0);
  return x0 - back + back * k + (t > IMPACT ? Math.min(1.2, (t - IMPACT) * 3) : 0);
};

// ---------------- his walk ----------------
export type Walk = { p: V3; mode: "stand" | "walk" | "kick" | "run"; dir: number; pose?: number };
const kickAt = (t: number, k: number, xd: number): Walk => ({ p: [xd - 0.75, 0, 0.25], mode: "kick", dir: 1, pose: t < k - 0.3 ? 0 : t < k ? 0.5 * smooth((t - k + 0.3) / 0.3) : 0.5 + 0.5 * smooth((t - k) / 0.3) });
/** the hero's position through the whole story */
export const heroAt = (t: number): Walk => {
  if (t < 4) return { p: [2.2 + 1.0 * t, 0, 0.05], mode: "walk", dir: 1 };
  if (t < 21) return { p: [CL * 2 - 1.3, 0, 0], mode: "stand", dir: 1 };
  if (t < 24) return { p: [6.5, 0, -0.75], mode: "stand", dir: 0 };
  if (t < 27.58) return { p: [CL * 2 - 2.2, 0, 0], mode: "stand", dir: 0 };
  if (t < 28.44) return kickAt(t, KICK1, CL * 2);
  if (t < 28.84) return kickAt(t, KICK2, CL * 3);
  if (t < 29.2) return kickAt(t, KICK3, CL * 4);
  if (t < 30.95) return { p: [CL * 4 + 1 + 4.2 * (t - 29.2), 0, 0.1], mode: "run", dir: 1 };
  if (t < 32.26) return { p: [CL * 4 + 2.5 + 0.9 * (t - 30.95), 0, 0], mode: "walk", dir: 1 };
  if (t < 33.95) return { p: [CL * 5 + 3 + 0.7 * (t - 32.26), 0, 0], mode: "walk", dir: 1 };
  if (t < 36.4) return { p: [CL * 6 + 2.4, 0, 0], mode: "stand", dir: 1 };
  if (t < 40) return { p: [CL * 7 + 1.6, 0, 0], mode: "stand", dir: 1 };
  if (t < 44.8) return { p: [SEC_X - 4.2, 0, 1.0], mode: "stand", dir: 1 };
  if (t < 46.6) return { p: [SEC_X - 1.8 + 1.0 * (t - 44.8), 0, 0.5 * clamp01((45.5 - t) / 0.7)], mode: "walk", dir: 1 };
  if (t < 47.7) return { p: [SEC_X, 0, 0], mode: "stand", dir: 0 };
  return { p: [SEC_X + 0.75 * (t - 47.7), 0, 0], mode: "walk", dir: 1 };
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
const hx = (f: number) => heroAt(T(f)).p[0];

// 1: the dark tail: in front of him, looking back down the aisle as he walks toward us
const S1a = (f: number): Shot => { const x = hx(f); return { pos: [x + 3.4, 1.62, 0.35], look: [x - 0.5, 1.05, -0.05], fov: 52 }; };
// 2: outside: low by the track as the giant train thunders past -> aerial over the white plain -> the frozen man
const S2a = (f: number): Shot => { const xf = trainX(T(f)), X0 = trainX(5.4); return { pos: [X0, 1.6, -13], look: [Math.min(xf - 4, X0 + 16), 4.0, 0], fov: 52 }; };
const S2b = (f: number): Shot => { const xf = trainX(T(f)); return { pos: [xf + 30, 46 + 0.06 * (f - 234), -95], look: [xf - 90, 0, 0], fov: 56 }; };
const S2c = (f: number) => dolly([FROZEN[0] - 1.9, 1.5, FROZEN[2] - 3.9], [FROZEN[0] + 0.3, 1.25, FROZEN[2] + 0.6], pushK(f, 270, 0.0022), { fov: 48 });
// 3: the tail people huddled at a barrel fire -> the locked steel door -> looking back over the misery
const S3a = (f: number) => dolly([CL + 6.5, 1.55, 1.25], [CL + 3.5, 0.95, -0.6], pushK(f, 390, 0.002), { fov: 50 });
const S3b = (f: number) => dolly([CL * 2 - 4.2, 1.5, 0.75], [CL * 2, 1.25, 0], pushK(f, 460, 0.003), { fov: 48 });
const S3c = (f: number): Shot => { const u = glide((f - 530) / 52); return { pos: [CL * 2 - 2.4, 2.25 - 0.2 * u, 0.9], look: [CL * 2 - 8 - 2 * u, 0.7, 0], fov: 54 }; };
// 4 / 6: the banquet car (golden): down the long table -> close at the table
const S4a = (f: number) => dolly([BQ + 0.8, 2.0, 0.9], [BQ + 8, 0.9, 0], pushK(f, 582, 0.004), { fov: 54 });
const S6a = (f: number): Shot => { const u = glide((f - 711) / 68); return { pos: [BQ + 5.6 + 1.6 * u, 1.55, -1.35], look: [BQ + 7.2 + 1.6 * u, 0.95, 0.5], fov: 50 }; };
// 5: close on him with the dark bar
const S5a = (f: number) => dolly([6.5 + 2.3, 1.5, -0.2], [6.5, 1.32, -0.75], pushK(f, 633, 0.002), { fov: 42 });
// 7: the revolt: he raises his fists at the head of the crowd -> three kicks, three doors -> charging toward the front
const S7a = (f: number) => dolly([CL * 2 - 0.4, 1.35, 0.4], [CL * 2 - 4.5, 1.15, -0.1], pushK(f, 779, 0.003), { fov: 52 });
const kickCam = (xd: number) => (f: number): Shot => ({ pos: [xd - 1.25, 1.25, -1.45], look: [xd - 0.2, 1.1, 0.4], fov: 56 });
const S7e = (f: number): Shot => { const x = hx(f); return { pos: [x - 3.6, 1.55, -0.6], look: [x + 6, 1.2, 0.1], fov: 52 }; };
// 8: the worlds: a greenhouse car -> an aquarium car
const S8a = (f: number): Shot => { const x = hx(f); return { pos: [x + 3.2, 1.5, -0.9], look: [x - 0.2, 1.3, 0.3], fov: 56 }; };
const S8b = (f: number): Shot => { const x = hx(f); return { pos: [x + 2.6, 1.15, 0.9], look: [x - 0.6, 1.5, -0.4], fov: 58 }; };
// 9: guards waiting in the dark -> over the guards' shoulders at him
const S9a = (f: number) => dolly([CL * 6 + 4.0, 1.5, 0.5], [CL * 6 + 9, 1.25, 0], pushK(f, 1019, 0.003), { fov: 48 });
const S9b = (f: number) => dolly([CL * 6 + 11.2, 1.95, -0.45], [CL * 6 + 3, 1.2, 0.1], pushK(f, 1053, 0.002), { fov: 46 });
// 10: the traps: low through the lasers at him -> side, the spikes
const S10a = (f: number) => dolly([CL * 7 + 7.2, 0.9, -0.7], [CL * 7 + 2.0, 1.2, 0.1], pushK(f, 1092, 0.0025), { fov: 54 });
const S10b = (f: number) => dolly([SPIKE_X - 1.2, 1.0, -1.45], [SPIKE_X + 0.4, 0.45, 0.4], pushK(f, 1150, 0.002), { fov: 52 });
// 11: the security door: wide on the vault door and the ram crew -> side-on on the ram -> it falls, light pours in
const S11a = (f: number) => dolly([SEC_X - 7.5, 1.6, -0.8], [SEC_X, 1.3, 0.1], pushK(f, 1200, 0.0025), { fov: 52 });
const S11b = (f: number): Shot => ({ pos: [SEC_X - 2.2, 1.35, -1.5], look: [SEC_X - 0.6, 1.15, 0.4], fov: 58 });
const S11c = (f: number) => dolly([SEC_X - 3.2, 1.5, 0.3], [SEC_X + 2, 1.35, 0], pushK(f, 1310, 0.004), { fov: 54 });
// 12: the lit corridor: behind him as he walks in -> close on his face -> wide, walking into the light
const S12a = (f: number): Shot => { const x = hx(f); return { pos: [x - 2.6, 1.6, 0.3], look: [x + 3, 1.3, 0], fov: 52 }; };
const S12b = (f: number) => dolly([SEC_X + 2.0, 1.55, 0.25], [SEC_X, 1.5, 0], pushK(f, 1398, 0.002), { fov: 42 });
const S12c = (f: number): Shot => { const x = hx(f); return { pos: [x - 3.2 - 0.02 * (f - 1461), 1.7, -0.15], look: [x + 4, 1.25, 0], fov: 50 }; };

export const CAMS: Record<number, Key[]> = {
  1: [{ f: 0, s: S1a }],
  2: [{ f: 112, s: S2a }, { f: 234, cut: true, s: S2b }, { f: 270, cut: true, s: S2c }],
  3: [{ f: 385, s: S3a }, { f: 460, cut: true, s: S3b }, { f: 530, cut: true, s: S3c }],
  4: [{ f: 577, s: S4a }],
  5: [{ f: 628, s: S5a }],
  6: [{ f: 706, s: S6a }],
  7: [{ f: 774, s: S7a }, { f: 827, cut: true, s: kickCam(CL * 2) }, { f: 853, cut: true, s: kickCam(CL * 3) }, { f: 865, cut: true, s: kickCam(CL * 4) }, { f: 876, cut: true, s: S7e }],
  8: [{ f: 924, s: S8a }, { f: 968, cut: true, s: S8b }],
  9: [{ f: 1014, s: S9a }, { f: 1053, cut: true, s: S9b }],
  10: [{ f: 1087, s: S10a }, { f: 1150, cut: true, s: S10b }],
  11: [{ f: 1195, s: S11a }, { f: 1257, cut: true, s: S11b }, { f: 1310, cut: true, s: S11c }],
  12: [{ f: 1339, s: S12a }, { f: 1398, cut: true, s: S12b }, { f: 1461, cut: true, s: S12c }],
};

/** impact kicks (s, gain): flip sign every frame, decay over 7 f */
const KICKS: [number, number][] = [[KICK1, 0.6], [KICK2, 0.6], [KICK3, 0.6], [HIT1, 0.7], [HIT2, 0.8], [IMPACT, 1.0], [IMPACT + 0.4, 0.4]];
export const kickAt2 = (t: number) => {
  let a = 0;
  for (const [t0, g] of KICKS) {
    const n = Math.floor((t - t0) * FPS + 1e-6);
    if (n >= 0 && n < 7) a += g * (n % 2 ? -1 : 1) * (1 - n / 7) ** 1.5;
  }
  return a;
};
/** the train rocks a little all the time (inside shots) */
const rock = (id: number, f: number) => (id === 2 || id === 4 || id === 6 ? 0 : 0.006 * Math.sin(f * 0.21) + 0.004 * Math.sin(f * 0.53));
export const camAt = (id: number, f: number): Cam => {
  const c0 = run(CAMS[id], f), a = kickAt2(T(f));
  const c = { ...c0, roll: c0.roll + rock(id, f) };
  if (!a) return c;
  const d: V3 = [c.look[0] - c.pos[0], c.look[1] - c.pos[1], c.look[2] - c.pos[2]];
  const L = Math.hypot(...d), h = Math.hypot(d[0], d[2]) || 1;
  const m = (3 / 640) * Math.tan((c.fov * Math.PI) / 360) * L * a;
  return { ...c, look: [c.look[0] - (d[2] / h) * m, c.look[1] + 0.6 * m, c.look[2] + (d[0] / h) * m], roll: c.roll + a * 0.004 };
};

// ---------------- lens ----------------
export type Dof = { f: number; dur?: number; cInf: number; focus?: (f: number) => V3 };
const hp = (f: number): V3 => { const p = heroAt(T(f)).p; return [p[0], p[1] + 1.25, p[2]]; };
export const DOF: Dof[] = [
  { f: 0, cInf: 5, focus: hp },
  { f: 112, cInf: 1.5, focus: (f) => [Math.min(trainX(T(f)) - 4, trainX(5.4) + 16), 4, 0] },
  { f: 234, cInf: 0.6, focus: (f) => [trainX(T(f)) - 90, 0, 0] },
  { f: 270, cInf: 4, focus: () => [FROZEN[0], 1.3, FROZEN[2]] },
  { f: 385, cInf: 5, focus: () => [CL + 3.5, 1.0, -0.6] },
  { f: 460, cInf: 5, focus: () => [CL * 2, 1.3, 0] },
  { f: 530, cInf: 3, focus: () => [CL * 2 - 6, 1.0, 0] },
  { f: 577, cInf: 4, focus: () => [BQ + 6, 1.0, 0] },
  { f: 628, cInf: 7, focus: hp },
  { f: 706, cInf: 5, focus: (f) => [BQ + 7.5 + 1.6 * glide((f - 711) / 68), 1.0, 0.6] },
  { f: 774, cInf: 5, focus: hp },
  { f: 827, cInf: 4, focus: hp },
  { f: 876, cInf: 4, focus: hp },
  { f: 924, cInf: 5, focus: hp },
  { f: 1014, cInf: 4, focus: () => [CL * 6 + 8.5, 1.2, 0] },
  { f: 1053, cInf: 5, focus: hp },
  { f: 1087, cInf: 4, focus: hp },
  { f: 1150, cInf: 5, focus: () => [SPIKE_X, 0.4, 0] },
  { f: 1195, cInf: 4, focus: () => [SEC_X - 0.5, 1.2, 0] },
  { f: 1257, cInf: 5, focus: () => [SEC_X - 0.4, 1.1, 0] },
  { f: 1310, cInf: 4, focus: () => [SEC_X, 1.2, 0] },
  { f: 1339, cInf: 4, focus: hp },
  { f: 1398, cInf: 7, focus: hp },
  { f: 1461, cInf: 4, focus: hp },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};
