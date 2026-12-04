// "Craque": skill that doubles every day. Shots timed to the narration words (craque/voice/words_raw.json).
export const FPS = 30;
export const TOTAL = 1755;
export const D0 = 0;
export type V3 = [number, number, number];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 4;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const lerp3 = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

// ---------------- places ----------------
export const YARD: V3 = [-200, 0, 0];                 // the backyard (day 1)
export const PC: V3 = [300, 0, 0];                    // centre spot of the pitch
export const HALF_W = 20, HALF_L = 25;                // pitch: x 280..320, z -25..25
export const GOAL_Z = 25, GOAL_HW = 3.66, GOAL_H = 2.44;
export const BR = 0.12;                               // ball radius
// shot anchors
export const Y_DADO: V3 = [YARD[0], 0, 0], Y_TUTA: V3 = [YARD[0] + 1.6, 0, 2.6];
export const D2: V3 = [300, 0, 8];                    // day 5: DADO with the ball
export const BETO2: V3 = [300.15, 0, 12.2];           // the marker
export const D3: V3 = [300, 0, 6];                    // day 12
export const TUTA3: V3 = [300.2, 0, 10.6];
export const KICK3: V3 = [300.2, 0, 12.6];            // the curling shot
export const D4: V3 = [300, 0, -6];                   // the problem
export const PIPA4: V3 = [303.4, 0, -1.4], TUTA4: V3 = [296.4, 0, -0.6];
export const D5: V3 = [300, 0, 14];                   // the blast
export const POST_L: V3 = [300 - GOAL_HW, 0, GOAL_Z];
export const D6: V3 = [300, 0, 0.55];                 // day 20, centre circle, facing the far goal (-z)

// ---------------- shots ----------------
export type Light = "day" | "golden";
export type ShotDef = { id: number; a: number; b: number; light: Light; place: string; tau: (t: number) => number };
const S = (id: number, a: number, b: number, light: Light, place: string): ShotDef => ({ id, a, b, light, place, tau: (t) => t });
export const SHOTS: ShotDef[] = [
  S(1, 0, 186, "day", "yard"),
  S(2, 186, 461, "day", "day5"),
  S(3, 461, 796, "day", "day12"),
  S(4, 796, 1137, "golden", "problem"),
  S(5, 1137, 1404, "golden", "blast"),
  S(6, 1404, TOTAL, "golden", "day20"),
];
export const EXTRA: ShotDef[] = [];
export const ALL: ShotDef[] = [...SHOTS, ...EXTRA];
export const XFADE: Record<number, number> = { 2: 10, 4: 10, 6: 12 };
export const FLASH_AT = -100;
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => {
  for (const s of SHOTS) {
    const x = XFADE[s.id];
    if (x && f >= s.a - x / 2 && f < s.a + x / 2) return [{ id: s.id - 1, alpha: 1 }, { id: s.id, alpha: (f - (s.a - x / 2) + 1) / (x + 1) }];
  }
  return [{ id: shotAt(f).id, alpha: 1 }];
};

// ---------------- the ball (world position per shot and time) ----------------
export type Ball = { p: V3; spin: number; sq: number; on: boolean; hot?: number };
const roll = (a: V3, b: V3, t: number, t0: number, t1: number, ease = (u: number) => 1 - (1 - u) ** 2): V3 => lerp3(a, b, ease(clamp01((t - t0) / (t1 - t0))));
const hop = (a: V3, b: V3, h: number, u: number): V3 => { const k = clamp01(u), p = lerp3(a, b, k); p[1] += 4 * h * k * (1 - k); return p; };
const yb = (p: V3): V3 => [p[0], BR, p[2]];
/** quadratic bezier */
export const bez = (a: V3, c: V3, b: V3, u: number): V3 => { const k = clamp01(u), m = 1 - k; return [m * m * a[0] + 2 * m * k * c[0] + k * k * b[0], m * m * a[1] + 2 * m * k * c[1] + k * k * b[1], m * m * a[2] + 2 * m * k * c[2] + k * k * b[2]]; };
// the curler: from his boot, bending out and back into the top corner
export const CURL: [V3, V3, V3] = [[KICK3[0] + 0.1, BR, KICK3[2] + 0.25], [306.5, 2.6, 19.5], [302.6, 2.05, GOAL_Z + 0.3]];
export const CURL_T: [number, number] = [22.42, 23.55];
// day 20: the golden line to the far goal
export const SEE: [V3, V3, V3] = [[D6[0], BR, D6[2] - 0.45], [301.6, 3.2, -12], [301.2, 1.6, -GOAL_Z]];
export const ballAt = (place: string, f: number, t: number): Ball => {
  const B = (p: V3, spin = 0, sq = 0, on = true, hot = 0): Ball => ({ p, spin, sq, on, hot });
  switch (place) {
    case "yard": {
      const [x, , z] = Y_DADO;
      if (f < 105) {
        // rolled in by TUTA, bounces off his shin, away to the left
        const from: V3 = [Y_TUTA[0] - 0.3, BR, Y_TUTA[2] - 0.3], hit: V3 = [x + 0.18, BR, z - 0.3];
        if (t < 0.7) return B(yb(from));
        if (t < 1.98) return B(roll(from, hit, t, 0.7, 1.98, (u) => u), t * 9);
        const away: V3 = [x - 1.7, BR, z - 1.1];
        const u = clamp01((t - 1.98) / 0.9);
        const p = lerp3(hit, away, 1 - (1 - u) ** 1.6); p[1] = BR + 0.55 * Math.abs(Math.sin(Math.PI * Math.min(1, u * 1.6))) * (1 - u);
        return B(p, 18 + t * 6);
      }
      // the accidental pass: poke at 3.82 s, rolls dead to TUTA's feet
      const at: V3 = [x + 0.2, BR, z - 0.32], to: V3 = [Y_TUTA[0] - 0.28, BR, Y_TUTA[2] - 0.3];
      return B(roll(at, to, t, 3.82, 4.75), t > 3.82 ? Math.min(t, 4.75) * 12 : 0);
    }
    case "day5": {
      if (f < 377) return B([D2[0] + 0.05, BR, D2[2] - 0.42], 0);
      // he runs +z past BETO; the ball always 0.55 m ahead of his boot
      const z = runZ5(t);
      return B([D2[0] + 0.75 + 0.1 * Math.sin(t * 9), BR, z + 0.55], z * 8.3);
    }
    case "day12": {
      if (f < 636) {
        // keepy-ups: foot, knee, foot, head ... in front of him
        const T0 = 15.3, per = 0.62, k = Math.max(0, t - T0), i = Math.floor(k / per), u = (k % per) / per;
        const lows = [0.35, 0.62, 0.35, 1.85, 0.35, 0.62], highs = [1.7, 1.9, 2.35, 2.6, 1.8, 2.2];
        const lo = lows[i % 6], hi = highs[i % 6], lo2 = lows[(i + 1) % 6];
        const y = u < 0.5 ? lo + (hi - lo) * (1 - (1 - 2 * u) ** 2) : hi - (hi - lo2) * (2 * u - 1) ** 2;
        return B([D3[0] + 0.12 * Math.sin(i * 2.1), y, D3[2] - 0.38], t * 11);
      }
      if (f < 668) { const p = dribble3(t); return B([p[0], BR, p[2]], t * 20); }
      if (t < CURL_T[0]) return B([CURL[0][0], BR, CURL[0][2]]);
      const u = (t - CURL_T[0]) / (CURL_T[1] - CURL_T[0]);
      if (u <= 1) return B(bez(...CURL, u), t * 30);
      return B([302.6, BR + 0.4 * Math.abs(Math.sin((t - CURL_T[1]) * 9)) * Math.max(0, 1 - (t - CURL_T[1]) * 1.5), GOAL_Z + 1.2], 0);
    }
    case "problem": {
      if (f < 994) return B([D4[0] + 0.05, BR, D4[2] - 0.45], 0);
      if (f < 1035) {
        // the rocket pass: leaves at 33.2 s, past PIPA before she turns
        const a: V3 = [D4[0] + 0.15, BR, D4[2] - 0.4], b: V3 = [PIPA4[0] + 6, BR, PIPA4[2] + 7];
        const u = clamp01((t - 33.2) / 0.55);
        return B(u <= 0 ? a : lerp3(a, b, u), t * 40);
      }
      // the CU: the boot meets the ball, it squashes past what a ball can take
      const hit = 35.25, sq = t < hit ? 0 : Math.max(0, 0.42 * Math.exp(-(t - hit) * 2.2) * Math.cos((t - hit) * 18) + (t > hit + 0.05 && t < 36.4 ? 0.1 : 0));
      return B([D4[0] + 0.05, BR * (1 - 0.35 * Math.max(0, sq)), D4[2] - 0.45], 0, sq);
    }
    case "blast": {
      const at: V3 = [D5[0] + 0.05, BR, D5[2] + 0.42];
      if (f < 1181) {
        if (t < 39.07) return B(at);
        const u = clamp01((t - 39.07) / 0.45);
        return B(lerp3(at, [300.9, 1.4, GOAL_Z + 1.2], u), t * 50, 0.25, true, 1);
      }
      if (f < 1214) {
        // the net: the ball goes through it at 39.55 s, toward the lens
        const a: V3 = [300.6, 1.3, GOAL_Z - 3], net: V3 = [300.9, 1.4, GOAL_Z + 1.25], out: V3 = [301.4, 1.55, GOAL_Z + 14];
        if (t < 39.55) return B(lerp3(a, net, clamp01((t - 39.35) / 0.2)), t * 50, 0.2, true, 1);
        return B(lerp3(net, out, clamp01((t - 39.55) / 0.5)), t * 50, 0.2, true, 1);
      }
      if (f < 1249) {
        // hits the left post at 40.76 s, rebounds away
        const a: V3 = [POST_L[0] + 2.8, 1.05, GOAL_Z - 7], hit: V3 = [POST_L[0] + 0.17, 1.15, GOAL_Z - 0.05], back: V3 = [POST_L[0] + 2.5, 0.6, GOAL_Z - 5.5];
        if (t < 40.76) return B(lerp3(a, hit, clamp01((t - 40.5) / 0.26)), t * 50, 0.15, true, 1);
        return B(hop(hit, back, 0.6, (t - 40.76) / 0.8), t * 20, t < 40.85 ? 0.35 : 0);
      }
      if (f < 1310) {
        // the millimetre touch at 42.65 s: 4 cm, exactly
        const a: V3 = [D5[0] + 0.05, BR, D5[2] + 0.42], b: V3 = [D5[0] + 0.05, BR, D5[2] + 0.46];
        return B(roll(a, b, t, 42.65, 42.95), t > 42.65 ? 1.2 : 0);
      }
      return B([D5[0] + 0.05, BR, D5[2] - 4 + 0.42], 0);
    }
    case "day20":
      return B(SEE[0], 0, 0, true, f >= 1623 ? smooth((t - 54.4) / 0.6) : 0);
  }
  return B([0, -10, 0], 0, 0, false);
};
/** day 5 run: from D2 to past BETO */
export const runZ5 = (t: number) => D2[2] + 7.5 * smooth((t - 12.75) / 1.55) - 0.6;
/** day 12 dribble: ball zigzags around TUTA */
export const dribble3 = (t: number): V3 => {
  const u = clamp01((t - 21.2) / 1.0);
  return [TUTA3[0] + 0.15 + 0.85 * Math.sin(u * Math.PI) * (u < 0.5 ? -1 : 1) * Math.min(1, 2 * Math.min(u, 1 - u) + 0.4), BR, D3[2] + 0.5 + (KICK3[2] - D3[2]) * u];
};
export const dadoRun3 = (t: number): V3 => { const b = dribble3(t); return [b[0] - 0.2, 0, b[2] - 0.55]; };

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

const [yx, , yz] = Y_DADO;
// 1: the backyard: wide (fumble) -> MS two-shot (the accidental pass)
const S1a = (f: number) => dolly([yx - 0.3, 1.55, yz - 6.6], [yx + 0.8, 0.95, yz + 1.0], pushK(f, 0, 0.0022), { fov: 44 });
const S1b = (f: number) => dolly([yx + 0.55, 1.4, yz - 6.0], [yx + 0.7, 0.85, yz + 1.2], pushK(f, 105, 0.002, 0.006, 25, 140), { fov: 44, roll: 0.02 });
// 2: day 5: MS with the ball -> high angle on the gaps -> the side-on run past BETO
const S2a = (f: number) => dolly([D2[0] + 0.7, 1.6, D2[2] - 4.8], [D2[0], 1.3, D2[2] + 0.2], pushK(f, 182, 0.0025, 0.007, 25, 262), { fov: 42 });
const S2b = (f: number) => dolly([D2[0] - 4.5, 9.5, D2[2] - 4.5], [D2[0] + 0.6, 0, D2[2] + 5.5], pushK(f, 320, 0.002), { fov: 46 });
const S2c = (f: number): Shot => { const z = runZ5(T(f)), lz = 0.55 * z + 0.45 * BETO2[2]; return { pos: [D2[0] - 6.8, 1.45, lz], look: [D2[0] + 0.4, 1.0, lz], fov: 42 }; };
// 3: day 12: keepy-ups MS -> dribble side-on -> the curler from behind -> CU with the maths
const S3a = (f: number) => dolly([D3[0] + 0.5, 1.6, D3[2] - 5.4], [D3[0], 1.5, D3[2]], pushK(f, 457, 0.0018, 0.006, 25, 590), { fov: 42 });
const S3b = (f: number): Shot => { const p = dadoRun3(T(f)); return { pos: [p[0] - 5.2, 1.4, p[2] + 0.4], look: [p[0] + 0.4, 0.95, p[2] + 0.6], fov: 40 }; };
const S3c = (f: number) => dolly([KICK3[0] - 1.2, 2.3, KICK3[2] - 4.6], [301.4, 1.4, 20], pushK(f, 668, 0.0015), { fov: 48 });
const S3d = (f: number) => dolly([D3[0] + 0.25, 1.65, D3[2] - 3.3], [D3[0], 1.65, D3[2]], pushK(f, 736, 0.003), { fov: 40, roll: -0.03 });
// 4 (golden): the geometry around him -> the rocket pass past the team -> the ball CU squashing
const S4a = (f: number) => dolly([D4[0] - 0.8, 1.75, D4[2] - 5.0], [D4[0], 1.1, D4[2] - 0.2], pushK(f, 792, 0.0022, 0.006, 25, 947), { fov: 44 });
const S4b = (f: number) => dolly([D4[0] - 3.5, 2.6, D4[2] - 5.0], [D4[0] + 1.4, 0.9, D4[2] + 3.6], pushK(f, 994, 0.002), { fov: 50 });
const S4c = (f: number) => dolly([D4[0] - 2.1, 0.75, D4[2] - 0.6], [D4[0] + 0.05, 0.42, D4[2] - 0.6], pushK(f, 1035, 0.002, 0.008, 25, 1057), { fov: 40 });
// 5 (golden): the blast side-on -> through the net (behind the goal) -> the post bends -> the touch CU -> no space (high)
const S5a = (f: number) => dolly([D5[0] - 7.0, 1.35, D5[2] + 0.8], [D5[0] + 0.3, 1.0, D5[2] + 0.8], pushK(f, 1137, 0.002, 0.008, 20, 1172), { fov: 44 });
const S5b = (f: number) => dolly([301.3, 1.35, GOAL_Z + 4.2], [300.6, 1.4, GOAL_Z - 2], pushK(f, 1181, 0.003), { fov: 46 });
const S5c = (f: number) => dolly([POST_L[0] + 2.4, 1.35, GOAL_Z - 3.3], [POST_L[0], 1.25, GOAL_Z], pushK(f, 1214, 0.002, 0.008, 20, 1223), { fov: 42 });
const S5d = (f: number) => dolly([D5[0] + 2.1, 0.75, D5[2] + 0.4], [D5[0], 0.42, D5[2] + 0.2], pushK(f, 1249, 0.0025), { fov: 40 });
const S5e = (f: number) => dolly([D5[0] - 1.5, 8.5, D5[2] - 4 - 6.5], [D5[0] + 0.3, 0, D5[2] - 4 + 3.4], pushK(f, 1310, 0.002), { fov: 46 });
// 6 (golden): day 20: MS facing him -> over the shoulder to the ball -> crane up: the golden line to the far goal
const S6a = (f: number) => dolly([D6[0] + 0.5, 1.6, D6[2] - 5.0], [D6[0], 1.4, D6[2]], pushK(f, 1398, 0.0018, 0.006, 25, 1445), { fov: 42 });
const S6b = (f: number) => dolly([D6[0] + 1.2, 2.3, D6[2] + 2.4], [D6[0] - 0.1, 0.3, D6[2] - 1.6], pushK(f, 1555, 0.002), { fov: 44 });
const S6c = (f: number): Shot => { const u = glide((f - 1623) / 132); return { pos: [D6[0] + 0.7 + 1.3 * u, 1.9 + 5.5 * u, D6[2] + 2.2 + 4.5 * u], look: [D6[0] + 0.2, 0.4 - 0.2 * u, D6[2] - 3 - 9 * u], fov: 46 - 4 * u }; };

export const CAMS: Record<number, Key[]> = {
  1: [{ f: 0, s: S1a }, { f: 105, cut: true, s: S1b }],
  2: [{ f: 182, s: S2a }, { f: 320, cut: true, s: S2b }, { f: 377, cut: true, s: S2c }],
  3: [{ f: 457, s: S3a }, { f: 636, cut: true, s: S3b }, { f: 668, cut: true, s: S3c }, { f: 736, cut: true, s: S3d }],
  4: [{ f: 792, s: S4a }, { f: 994, cut: true, s: S4b }, { f: 1035, cut: true, s: S4c }],
  5: [{ f: 1137, s: S5a }, { f: 1181, cut: true, s: S5b }, { f: 1214, cut: true, s: S5c }, { f: 1249, cut: true, s: S5d }, { f: 1310, cut: true, s: S5e }],
  6: [{ f: 1398, s: S6a }, { f: 1555, cut: true, s: S6b }, { f: 1623, cut: true, s: S6c }],
};

/** impact kicks (s, gain): flip sign every frame, decay over 7 f */
const KICKS: [number, number][] = [[1.98, 0.35], [22.42, 0.5], [35.25, 0.9], [39.07, 1.6], [39.55, 1.6], [39.62, 0.9], [40.76, 1.8], [40.84, 1.0]];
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
  { f: 0, cInf: 6, focus: () => [yx + 0.6, 1.0, yz + 0.3] },
  { f: 105, cInf: 8, focus: () => [yx + 0.8, 0.9, yz + 0.6] },
  { f: 186, cInf: 9, focus: () => [D2[0], 1.3, D2[2]] },
  { f: 320, cInf: 4, focus: () => [D2[0], 0.5, D2[2] + 3] },
  { f: 377, cInf: 6, focus: (f) => [D2[0] + 0.4, 1.0, Math.min(runZ5(T(f)), BETO2[2] + 2.2)] },
  { f: 461, cInf: 10, focus: () => [D3[0], 1.4, D3[2]] },
  { f: 636, cInf: 7, focus: (f) => dadoRun3(T(f)) },
  { f: 668, cInf: 3, focus: () => [KICK3[0], 1.0, KICK3[2] + 3] },
  { f: 736, cInf: 13, focus: () => [D3[0], 1.6, D3[2]] },
  { f: 796, cInf: 8, focus: () => [D4[0], 1.0, D4[2]] },
  { f: 994, cInf: 4, focus: () => [D4[0] + 1, 1.0, D4[2] + 3] },
  { f: 1035, cInf: 14, focus: () => [D4[0] + 0.05, 0.15, D4[2] - 0.45] },
  { f: 1137, cInf: 6, focus: () => [D5[0], 1.0, D5[2] + 0.5] },
  { f: 1181, cInf: 6, focus: () => [300.8, 1.4, GOAL_Z + 1] },
  { f: 1214, cInf: 8, focus: () => [POST_L[0], 1.2, GOAL_Z] },
  { f: 1249, cInf: 14, focus: () => [D5[0], 0.2, D5[2] + 0.4] },
  { f: 1310, cInf: 4, focus: () => [D5[0], 0.6, D5[2]] },
  { f: 1404, cInf: 9, focus: () => [D6[0], 1.3, D6[2]] },
  { f: 1555, cInf: 9, focus: () => [D6[0], 0.3, D6[2] - 0.45] },
  { f: 1623, cInf: 3, focus: () => [D6[0], 0.5, D6[2] - 4] },
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};
