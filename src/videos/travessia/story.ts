// "Travessia do mar": sequel to "Fuga da ilha" — he sails through the fake storms, hits the painted horizon wall,
// climbs to the black EXIT door and walks out. Shots timed to the narration words (travessia/voice/words_raw.json).
export const FPS = 30;
export const TOTAL = 1650;
export const D0 = 0;
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 4;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const lerp3 = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

// ---------------- places ----------------
// the sea everywhere; the painted horizon wall runs along x at z = WALL_Z (front face toward -z), from WX0 to WX1,
// sea level up to WH. A steel catwalk hugs its foot (top at CW_Y), stairs climb along it to a landing with the
// black EXIT door, two horn speakers above and a hidden camera lens in the paint. The storm rigs stand far out at sea.
export const WALL_Z = 300, WX0 = -420, WX1 = 420, WH = 95;
export const CW_Y = 1.3, CW_D = 1.5;                    // catwalk top height, depth (z from WALL_Z - CW_D to WALL_Z)
export const ST_X0 = 8.6, ST_X1 = 15.0, LAND_Y = 6.3;   // stairs foot / top x, landing height
export const LAND_X0 = 15.0, LAND_X1 = 23.5;
export const DOOR_X = 18.5, DOOR_W = 1.2, DOOR_HT = 2.5; // door centre x, width, height (from LAND_Y)
export const SPK: V3[] = [[16.4, 9.9, WALL_Z - 0.35], [20.6, 9.9, WALL_Z - 0.35]];
export const LENS: V3 = [22.4, 7.85, WALL_Z - 0.06];
export const PZ = WALL_Z - 0.75;                        // where he walks on the catwalk / landing
// the living room of the viewers (far away on its own floor)
export const RM: V3 = [-900, 0, 0];
// the storm rigs at sea: truss towers with giant fans and rain bars
export const RIGS: V3[] = [[-17, 0, 118], [19, 0, 126], [-6, 0, 150], [30, 0, 96]];
export const RIG_H = 24;
/** the fake storm clouds hanging on cables over the boat's course: centre, width (m) */
export const CLOUDS: [V3, number][] = [[[-9, 15, 124], 13], [[7, 17, 116], 12], [[15, 14, 138], 14], [[-15, 18, 142], 15], [[2, 19, 152], 16], [[-3, 13, 132], 10]];

// ---------------- shots ----------------
export type Light = "day" | "golden" | "night";
export type ShotDef = { id: number; a: number; b: number; light: Light; place: string; tau: (t: number) => number };
const S = (id: number, a: number, b: number, light: Light, place: string): ShotDef => ({ id, a, b, light, place, tau: (t) => t });
export const SHOTS: ShotDef[] = [
  S(1, 0, 312, "night", "storm"),
  S(2, 312, 456, "day", "viewers"),
  S(3, 456, 675, "day", "wall"),
  S(4, 675, 1005, "day", "catwalk"),
  S(5, 1005, 1318, "day", "voice"),
  S(6, 1318, TOTAL, "day", "exit"),
];
export const EXTRA: ShotDef[] = [];
export const ALL: ShotDef[] = [...SHOTS, ...EXTRA];
export const XFADE: Record<number, number> = { 2: 10, 3: 12 };
/** lightning flashes (frames): 4-frame white pops */
export const FLASHES = [178, 205, 238, 290];
export const WHITE_AT = 52.85;                          // the light of the real world takes the frame
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => {
  for (const s of SHOTS) {
    const x = XFADE[s.id];
    if (x && f >= s.a - x / 2 && f < s.a + x / 2) return [{ id: s.id - 1, alpha: 1 }, { id: s.id, alpha: (f - (s.a - x / 2) + 1) / (x + 1) }];
  }
  return [{ id: shotAt(f).id, alpha: 1 }];
};

// ---------------- the sea and the boat ----------------
/** storm strength by time: the artificial storm at sea, calm in front of the wall */
export const stormK = (t: number) => (t < 10.6 ? 1 : 0.12);
/** sea surface height at (x, z, t) */
export const waveY = (x: number, z: number, t: number) => {
  const k = stormK(t);
  return k * (0.55 * Math.sin(0.32 * z + 0.11 * x - 2.1 * t) + 0.3 * Math.sin(0.21 * x - 0.47 * z - 1.6 * t + 1.3) + 0.12 * Math.sin(0.9 * x + 0.7 * z - 3.3 * t));
};
export const IMPACT = 17.45;
/** boat centre z: struggling forward in the storm; then racing at the wall, the bump and the bounce */
export const boatZ = (t: number) => {
  if (t < 12) return 100 + 0.9 * t;
  const zc = WALL_Z - 1.8;                                // bow tip touches the wall
  if (t < IMPACT) { const u = clamp01((t - 15.0) / (IMPACT - 15.0)); return zc - 15 * (1 - u); }
  const v = t - IMPACT;
  return zc - 0.75 * (1 - Math.exp(-v * 4)) - 0.12 * Math.sin(v * 9) * Math.exp(-v * 3);
};
export type BoatPose = { p: V3; pitch: number; roll: number };
export const boatAt = (t: number): BoatPose => {
  const z = boatZ(t), x = 0, h = 0.25;
  const y = waveY(x, z, t), fz = waveY(x, z + 1.6, t) - waveY(x, z - 1.6, t), fx = waveY(x + 0.7, z, t) - waveY(x - 0.7, z, t);
  const v = t - IMPACT, jolt = v > 0 && v < 1.2 ? 0.12 * Math.sin(v * 14) * Math.exp(-v * 4) : 0;
  return { p: [x, y - h * 0, z], pitch: -Math.atan2(fz, 3.2) + jolt, roll: Math.atan2(fx, 1.4) * 0.8 + 0.05 * Math.sin(t * 1.3) * stormK(t) };
};

// ---------------- his walk ----------------
export type Walk = { p: V3; mode: "boat" | "jump" | "stand" | "walk" | "climb" | "in"; dir: number };
/** DADO's position on the boat, the catwalk, the stairs, the landing and through the door */
export const dadoAt = (t: number): Walk => {
  if (t < 22.98) { const b = boatAt(t); return { p: [0.35, b.p[1] + 0.32, b.p[2] - 0.35], mode: "boat", dir: 0 }; }
  if (t < 23.6) {
    const b = boatAt(22.98), u = (t - 22.98) / 0.62, a: V3 = [0.35, b.p[1] + 0.32, b.p[2] - 0.35], c: V3 = [0, CW_Y, PZ];
    const p = lerp3(a, c, smooth(u)); p[1] += 0.9 * Math.sin(Math.PI * u); return { p, mode: "jump", dir: 0 };
  }
  if (t < 24.58) return { p: [0, CW_Y, PZ], mode: "stand", dir: 0 };
  if (t < 28.0) return { p: [ST_X0 * (t - 24.58) / (28.0 - 24.58), CW_Y, PZ], mode: "walk", dir: 1 };
  if (t < 28.4) return { p: [ST_X0, CW_Y, PZ], mode: "stand", dir: 1 };
  if (t < 30.4) { const u = (t - 28.4) / 2.0; return { p: [lerp(ST_X0, ST_X1, u), lerp(CW_Y, LAND_Y, u), PZ], mode: "climb", dir: 1 }; }
  if (t < 31.6) { const u = (t - 30.4) / 1.2; return { p: [lerp(ST_X1, DOOR_X, smooth(u)), LAND_Y, PZ], mode: "walk", dir: 1 }; }
  if (t < 51.55) return { p: [DOOR_X, LAND_Y, PZ], mode: "stand", dir: 0 };
  const u = (t - 51.55) / 1.6;
  return { p: [DOOR_X, LAND_Y, PZ + 2.4 * clamp01(u)], mode: "in", dir: 0 };
};
/** the door: 0 shut .. 1 open (swings inward) */
export const doorOpen = (t: number) => smooth((t - 50.95) / 0.7);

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
const pushK = (f: number, f0: number, rate: number, punch = 0, n = 35, at = f0) => {
  const x = Math.max(0, f - f0), y = Math.max(0, f - at);
  let s = rate * x;
  if (punch > rate) for (let i = 0; i < Math.min(y, n); i++) s += (punch - rate) * Math.max(0, Math.min(1, (i + 0.5) / 8, (n - i - 0.5) / 8));
  return Math.exp(-s);
};
const dolly = (pos: V3, look: V3, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos: [look[0] + (pos[0] - look[0]) * k, look[1] + (pos[1] - look[1]) * k, look[2] + (pos[2] - look[2]) * k], look, ...rest });
/** a camera riding the swell a little (storm shots) */
const sway = (f: number, k: number): V3 => [0.25 * k * Math.sin(f * 0.07), 0.35 * k * Math.sin(f * 0.11 + 1), 0];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

// 1: storm: front three-quarter on the little sailboat in the swell -> wide: the rigs firing the storm -> close on him
const S1a = (f: number): Shot => { const z = boatZ(T(f)); return { pos: add([4.6, 2.3, z + 7.4], sway(f, 1)), look: [0, 1.5, z], fov: 50, roll: 0.03 * Math.sin(f * 0.05) }; };
const S1b = (f: number): Shot => { const z = boatZ(T(f)), u = glide((f - 170) / 70); return { pos: [-34 + 4 * u, 9 + 2 * u, z - 30], look: [6, 9, z + 22], fov: 58 }; };
const S1c = (f: number): Shot => { const z = boatZ(T(f)); return dolly(add([3.0, 2.0, z + 3.6], sway(f, 0.6)), [0.35, 1.55, z - 0.35], pushK(f, 236, 0.002), { fov: 44, roll: 0.04 * Math.sin(f * 0.06) }); };
// 2: the viewers: over their shoulders at the TV -> from beside the TV, their silent faces
const S2a = (f: number) => dolly([RM[0] + 0.9, 2.15, 4.4], [RM[0], 1.0, -3.0], pushK(f, 312, 0.0025), { fov: 46 });
const S2b = (f: number) => dolly([RM[0] + 0.55, 1.2, -1.6], [RM[0], 0.95, 1.6], pushK(f, 378, 0.0018), { fov: 52 });
// 3: the wall: behind the boat racing at the "horizon" -> side-on at the impact -> pulling back: it is a painted wall
const S3a = (f: number): Shot => { const z = boatZ(T(f)); return { pos: [1.5, 1.9, z - 7.0], look: [0, 3.0, z + 30], fov: 50 }; };
const S3b = (f: number) => dolly([4.2, 1.6, WALL_Z - 7.5], [0.1, 1.5, WALL_Z - 2.2], pushK(f, 520, 0.0012, 0.006, 16, 523), { fov: 48 });
const S3c = (f: number): Shot => {
  const u = glide((f - 588) / 85);
  return { pos: lerp3([-14, 4, WALL_Z - 16], [-70, 24, WALL_Z - 82], u), look: lerp3([0, 3, WALL_Z], [10, 26, WALL_Z], u), fov: 52 };
};
// 4: the catwalk: he climbs out -> tracking side-on along the painted sky -> up the stairs -> the black door
const S4a = (f: number) => dolly([-4.6, 2.5, WALL_Z - 5.4], [0, 1.45, WALL_Z - 1.3], pushK(f, 675, 0.0015), { fov: 48 });
const S4b = (f: number): Shot => { const x = dadoAt(T(f)).p[0]; return { pos: [x + 0.8, 2.3, WALL_Z - 5.6], look: [x + 1.0, 2.0, WALL_Z], fov: 50 }; };
const S4c = (f: number) => dolly([4.4, 2.0, WALL_Z - 7.0], [11.8, 4.2, WALL_Z - 0.6], pushK(f, 840, 0.0015), { fov: 54 });
const S4d = (f: number) => dolly([DOOR_X - 1.6, 7.6, WALL_Z - 5.6], [DOOR_X, 8.0, WALL_Z], pushK(f, 905, 0.0016, 0.006, 16, 971), { fov: 48 });
// 5: the voice: over his shoulder at the knob -> low, the speakers booming -> close on his face
const S5a = (f: number) => dolly([DOOR_X - 1.1, 7.9, WALL_Z - 2.9], [DOOR_X + 0.2, 7.3, WALL_Z], pushK(f, 1005, 0.002), { fov: 44 });
const S5b = (f: number) => dolly([DOOR_X - 0.6, 6.95, WALL_Z - 7.2], [DOOR_X + 0.1, 9.2, WALL_Z], pushK(f, 1068, 0.0012), { fov: 54 });
const S5c = (f: number) => dolly([DOOR_X - 0.9, 7.75, WALL_Z - 3.0], [DOOR_X, 7.45, PZ], pushK(f, 1230, 0.002), { fov: 42 });
// 6: the hidden camera's view: he looks into the lens, smiles, bows -> behind him, the door opens onto white light
const S6a = (f: number) => dolly([LENS[0] - 0.1, LENS[1], LENS[2] - 0.6], [DOOR_X, 7.35, PZ], pushK(f, 1318, 0.0012), { fov: 40 });
const S6b = (f: number) => dolly([DOOR_X - 0.4, 8.0, WALL_Z - 5.0], [DOOR_X, 7.5, WALL_Z + 1], pushK(f, 1535, 0.002), { fov: 46 });

export const CAMS: Record<number, Key[]> = {
  1: [{ f: 0, s: S1a }, { f: 170, cut: true, s: S1b }, { f: 236, cut: true, s: S1c }],
  2: [{ f: 307, s: S2a }, { f: 372, cut: true, s: S2b }],
  3: [{ f: 450, s: S3a }, { f: 520, cut: true, s: S3b }, { f: 588, cut: true, s: S3c }],
  4: [{ f: 675, s: S4a }, { f: 735, cut: true, s: S4b }, { f: 840, cut: true, s: S4c }, { f: 905, cut: true, s: S4d }],
  5: [{ f: 1005, s: S5a }, { f: 1068, cut: true, s: S5b }, { f: 1230, cut: true, s: S5c }],
  6: [{ f: 1318, s: S6a }, { f: 1535, cut: true, s: S6b }],
};

/** impact kicks (s, gain): flip sign every frame, decay over 7 f */
const KICKS: [number, number][] = [[5.94, 0.5], [IMPACT, 1.0], [IMPACT + 0.4, 0.4]];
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
const dp = (f: number): V3 => { const p = dadoAt(T(f)).p; return [p[0], p[1] + 1.2, p[2]]; };
export const DOF: Dof[] = [
  { f: 0, cInf: 5, focus: dp },
  { f: 170, cInf: 1.2, focus: (f) => [0, 6, boatZ(T(f)) + 8] },
  { f: 236, cInf: 7, focus: dp },
  { f: 307, cInf: 5, focus: () => [RM[0], 1.0, -2.9] },
  { f: 372, cInf: 5, focus: () => [RM[0], 0.95, 1.5] },
  { f: 450, cInf: 4, focus: dp },
  { f: 520, cInf: 5, focus: () => [0, 1.3, WALL_Z - 1.4] },
  { f: 588, cInf: 0.8, focus: () => [0, 4, WALL_Z] },
  { f: 675, cInf: 5, focus: dp },
  { f: 735, cInf: 5, focus: dp },
  { f: 840, cInf: 3, focus: dp },
  { f: 905, cInf: 4, focus: () => [DOOR_X, 7.6, WALL_Z - 0.3] },
  { f: 1005, cInf: 6, focus: () => [DOOR_X, 7.3, WALL_Z - 0.1] },
  { f: 1068, cInf: 3, focus: () => [DOOR_X, 9.4, WALL_Z - 0.3] },
  { f: 1230, cInf: 6, focus: dp },
  { f: 1318, cInf: 5, focus: dp },
  { f: 1535, cInf: 4, focus: dp },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};
