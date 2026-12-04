// "Força x500 mil" (cartoon-3d-short skill TEST 2): shots timed to the narration words (forca/voice/words_raw.json).
export const FPS = 30;
export const TOTAL = 1610;
export const D0 = 0;
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 4;

// ---------------- places ----------------
export const D1: V3 = [7.0, 0, -3.0];             // day 1: DADO + the box on the sidewalk
export const DOOR: V3 = [9.44, 0, 0];             // his front door (facade plane x = 9.5, door spans z -0.55..0.55)
export const KNOB: V3 = [9.25, 1.0, -0.38];
export const doorWalkZ = (t: number) => -4.2 + 3.4 * smooth((t - 6.6) / 3.6);   // day 4: walks up the sidewalk to the door
export const DOOR_P: V3 = [8.7, 0, -0.85];
export const RX = 200, RZ = 0;                    // the living room
export const ROOM_MID: V3 = [RX, 0, RZ + 1.0];
export const tipX = (t: number) => RX - 2.0 + 3.2 * clamp01((t - 19.7) / 4.0);    // day 10: tiptoes across the floor
export const TIP_Z = RZ + 1.8;
export const WALL_P: V3 = [RX + 1.91, 0, RZ + 3.28], TOUCH: V3 = [RX + 1.78, 1.25, RZ + 3.96];
export const RDOOR: V3 = [RX + 3.47, 0, RZ + 1.0], RKNOB: V3 = [RX + 3.4, 1.0, RZ + 0.62], RDOOR_P: V3 = [RX + 2.78, 0, RZ + 0.4];
export const MAE_P: V3 = [RX - 1.1, 0, RZ + 2.25], ARM_P: V3 = [RX - 0.3, 0, RZ + 2.0];
export const WIN: V3 = [RX - 1.2, 1.75, RZ + 3.97], WIN_P: V3 = [RX - 1.2, 0, RZ + 3.0];
export const TOWER: V3 = [-16, 0, 62];             // the apartment block (front facing +x at x = -10)

// ---------------- shots ----------------
export type Light = "day" | "golden";
export type ShotDef = { id: number; a: number; b: number; light: Light; place: string; tau: (t: number) => number };
const S = (id: number, a: number, b: number, light: Light, place: string): ShotDef => ({ id, a, b, light, place, tau: (t) => t });
export const SHOTS: ShotDef[] = [
  S(1, 0, 193, "day", "street"),
  S(2, 193, 460, "day", "door"),
  S(3, 460, 752, "day", "room"),
  S(4, 752, 962, "day", "power"),
  S(5, 962, 1125, "day", "risk"),
  S(6, 1125, 1192, "golden", "window"),
  S(7, 1192, 1520, "golden", "empty"),
  S(8, 1520, TOTAL, "golden", "tower"),
];
export const XFADE: Record<number, number> = { 3: 8, 6: 8, 8: 8 };
export const FLASH_AT = 833; // "explode"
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
const pushK = (f: number, f0: number, rate: number, punch = 0, n = 35, at = f0) => {
  const x = Math.max(0, f - f0), y = Math.max(0, f - at);
  let s = rate * x;
  if (punch > rate) for (let i = 0; i < Math.min(y, n); i++) s += (punch - rate) * Math.max(0, Math.min(1, (i + 0.5) / 8, (n - i - 0.5) / 8));
  return Math.exp(-s);
};
const dolly = (pos: V3, look: V3, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos: [look[0] + (pos[0] - look[0]) * k, look[1] + (pos[1] - look[1]) * k, look[2] + (pos[2] - look[2]) * k], look, ...rest });

// 1: wide of DADO by the box -> MS, the lift and the laugh
const S1a = (f: number) => dolly([3.0, 1.75, -9.2], [7.1, 1.05, -3.0], pushK(f, 0, 0.0025), { fov: 42 });
const S1b = (f: number) => dolly([4.9, 1.55, -5.9], [7.0, 1.45, -3.0], pushK(f, 59, 0.0025, 0.006, 30, 132), { fov: 40, roll: -0.03 });
// 2: walking to the door -> side MCU at the door (the crush) -> his face
const S2a = (f: number) => { const z = doorWalkZ(T(f)); return dolly([5.2, 1.65, z - 4.4], [8.7, 1.15, z + 0.6], pushK(f, 193, 0.002), { fov: 42 }); };
const S2b = (f: number) => dolly([5.9, 1.45, 0.6], [9.0, 1.1, -0.7], pushK(f, 330, 0.0025, 0.007, 30, 352), { fov: 38, roll: 0.035 });
const S2c = (f: number) => dolly([7.0, 1.55, -2.75], [8.7, 1.5, -0.85], pushK(f, 417, 0.004), { fov: 36, roll: -0.03 });
// 3: the room (DIA 10) -> low track on the tiptoe -> the glass CU
const S3a = (f: number) => dolly([RX - 1.6, 1.75, RZ - 3.4], [RX + 0.2, 1.15, RZ + 1.2], pushK(f, 460, 0.0022, 0.006, 30, 563), { fov: 42 });
const S3b = (f: number) => { const x = tipX(T(f)); return dolly([x - 1.3, 1.05, TIP_Z - 4.4], [x + 0.2, 0.55, TIP_Z], pushK(f, 596, 0.0015), { fov: 44, roll: 0.04 }); };
const S3c = (f: number) => dolly([RX + 1.45, 1.42, TIP_Z - 1.95], [RX + 1.15, 1.25, TIP_Z], pushK(f, 700, 0.003, 0.008, 25, 716), { fov: 38 });
// 4: standing in the room -> the power burst (low wide) -> CU face, trembling
const S4a = (f: number) => dolly([RX - 0.5, 1.5, RZ - 2.3], [RX, 1.3, RZ + 1.0], pushK(f, 752, 0.0025), { fov: 40 });
const S4b = (f: number) => dolly([RX - 2.3, 0.75, RZ - 2.8], [RX, 1.35, RZ + 1.0], pushK(f, 830, 0.0015), { fov: 46, roll: -0.05 });
const S4c = (f: number) => dolly([RX + 0.35, 1.58, RZ - 0.35], [RX, 1.48, RZ + 1.0], pushK(f, 885, 0.0035), { fov: 36 });
// 5: finger on the wall -> the door comes off -> holding mum's arm
const S5a = (f: number) => dolly([RX - 1.3, 1.45, RZ + 1.2], [RX + 1.8, 1.2, RZ + 3.4], pushK(f, 962, 0.003, 0.008, 25, 998), { fov: 40, roll: 0.03 });
const S5b = (f: number) => dolly([RX + 0.65, 1.5, RZ - 1.55], [RX + 3.1, 1.15, RZ + 0.85], pushK(f, 1020, 0.003), { fov: 42, roll: -0.03 });
const S5c = (f: number) => dolly([RX - 0.7, 1.5, RZ - 1.4], [RX - 0.7, 1.3, RZ + 2.1], pushK(f, 1056, 0.003, 0.007, 30, 1120), { fov: 40 });
// 6 (golden): from behind him at the window
const S6a = (f: number) => dolly([RX - 0.55, 1.62, RZ + 0.5], [RX - 1.2, 1.6, RZ + 4.0], pushK(f, 1125, 0.0025), { fov: 40, roll: 0.03 });
// 7 (golden): the empty room, high wide -> his face, breathing
const S7a = (f: number) => dolly([RX + 2.7, 3.0, RZ - 2.5], [RX, 0.9, RZ + 1.2], pushK(f, 1192, 0.0018, 0.005, 30, 1272), { fov: 42 });
const S7b = (f: number) => dolly([RX + 0.22, 1.52, RZ - 0.45], [RX, 1.46, RZ + 1.2], pushK(f, 1340, 0.0022), { fov: 36 });
// 8 (golden): the whole block, crane up and back
const S8a = (f: number): Shot => { const u = glide((f - 1516) / 94); return { pos: [4 + 3 * u, 1.8 + 5 * u, 30 - 8 * u], look: [-9, 9 + 2 * u, 60], fov: 44 + 4 * u, roll: 0 }; };

export const CAMS: Record<number, Key[]> = {
  1: [{ f: 0, s: S1a }, { f: 59, cut: true, s: S1b }],
  2: [{ f: 193, s: S2a }, { f: 330, cut: true, s: S2b }, { f: 417, cut: true, s: S2c }],
  3: [{ f: 456, s: S3a }, { f: 596, cut: true, s: S3b }, { f: 700, cut: true, s: S3c }],
  4: [{ f: 752, s: S4a }, { f: 830, cut: true, s: S4b }, { f: 885, cut: true, s: S4c }],
  5: [{ f: 962, s: S5a }, { f: 1020, cut: true, s: S5b }, { f: 1056, cut: true, s: S5c }],
  6: [{ f: 1121, s: S6a }],
  7: [{ f: 1192, s: S7a }, { f: 1340, cut: true, s: S7b }],
  8: [{ f: 1516, s: S8a }],
};

/** impact kicks (s, gain): flip sign every frame, decay over 7 f */
const KICKS: [number, number][] = [[2.85, 0.5], [11.8, 1.0], [12.65, 0.6], [22.16, 0.7], [23.95, 0.6], [27.76, 2.0], [28.1, 1.2], [33.3, 1.0], [34.4, 1.2], [50.7, 1.4], [51.45, 1.0], [52.2, 0.8]];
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
export const wristShot = (_id: number, _f: number) => false;

// ---------------- lens ----------------
export type Dof = { f: number; dur?: number; cInf: number; focus?: (f: number) => V3 };
export const DOF: Dof[] = [
  { f: 0, cInf: 6, focus: () => [D1[0], 1.4, D1[2]] },
  { f: 59, cInf: 11, focus: () => [D1[0], 1.5, D1[2]] },
  { f: 193, cInf: 6, focus: (f) => [8.7, 1.4, doorWalkZ(T(f))] },
  { f: 330, cInf: 11, focus: () => [9.1, 1.2, -0.6] },
  { f: 417, cInf: 13, focus: () => [DOOR_P[0], 1.55, DOOR_P[2]] },
  { f: 460, cInf: 7, focus: () => [ROOM_MID[0], 1.5, ROOM_MID[2]] },
  { f: 596, cInf: 9, focus: (f) => [tipX(T(f)), 0.6, TIP_Z] },
  { f: 700, cInf: 14, focus: () => [RX + 1.2, 1.3, TIP_Z] },
  { f: 752, cInf: 10, focus: () => [RX, 1.5, RZ + 1.0] },
  { f: 830, cInf: 0 },
  { f: 885, cInf: 13, focus: () => [RX, 1.5, RZ + 1.0] },
  { f: 962, cInf: 10, focus: () => [WALL_P[0], 1.4, WALL_P[2]] },
  { f: 1020, cInf: 9, focus: () => [RDOOR_P[0], 1.3, RDOOR_P[2]] },
  { f: 1056, cInf: 10, focus: () => [RX - 0.7, 1.45, RZ + 2.1] },
  { f: 1125, cInf: 8, focus: () => [WIN_P[0], 1.5, WIN_P[2]] },
  { f: 1192, cInf: 5, focus: () => [RX, 1.2, RZ + 1.2] },
  { f: 1340, cInf: 13, focus: () => [RX, 1.5, RZ + 1.2] },
  { f: 1520, cInf: 0 },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};
