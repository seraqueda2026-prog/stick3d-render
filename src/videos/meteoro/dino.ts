// Cartoon dinosaurs in the skill style: flat side-view cards with a thick plum ink line, soft painted shading, belly + spots/stripes,
// big expressive eyes and walk cycles. Design space 1000 x 600 units, facing screen-right, soles at y = 570.
// Every drawing is a pure function of (kind, variant, phase, panic, mouth) so the card pool can cache it.
import { Pen, INK, mix, shade } from "./toon";

export type Kind = "rex" | "tri" | "bra" | "rap" | "pte";
export type DinoOpts = { kind: Kind; v: number; ph: number; panic: number; mouth: number; look?: number };
type P2 = [number, number];
const TAU = Math.PI * 2;
const GROUND = 570;
const hh = (i: number, s = 0) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
const mid = (a: P2, b: P2): P2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

/** palette per kind and variant: body, belly, marking, accent (frill / crest / spots) */
const PAL: Record<Kind, { body: string; belly: string; mark: string; acc: string }[]> = {
  rex: [{ body: "#7aa347", belly: "#ecdca0", mark: "#3f6a2a", acc: "#d9803a" }, { body: "#c9693a", belly: "#f3dcae", mark: "#8a3d22", acc: "#f2c24a" }, { body: "#4aa090", belly: "#e6eeb8", mark: "#2a6a60", acc: "#e86a8a" }],
  tri: [{ body: "#c98a3a", belly: "#f0d8a0", mark: "#8a5a22", acc: "#e0503a" }, { body: "#7a9ad0", belly: "#e6e8d0", mark: "#4a68a0", acc: "#f0c04a" }, { body: "#b0709a", belly: "#f0d8b8", mark: "#7a4670", acc: "#f0a03a" }],
  bra: [{ body: "#8fb85a", belly: "#e8e2a8", mark: "#5a7a2e", acc: "#7a4a2a" }, { body: "#6fb0a0", belly: "#e6eac0", mark: "#3a7a70", acc: "#d8a030" }, { body: "#cfa860", belly: "#f2e2b0", mark: "#9a7430", acc: "#6a4a2a" }],
  rap: [{ body: "#e07e3a", belly: "#f6dca8", mark: "#7a3a1a", acc: "#2a8aa0" }, { body: "#5a8ad0", belly: "#e8eed8", mark: "#2a4a8a", acc: "#f0c040" }, { body: "#a05ab8", belly: "#f0e0d0", mark: "#5a2a78", acc: "#f08a3a" }],
  pte: [{ body: "#d86a4a", belly: "#f6d8b0", mark: "#8a3a2a", acc: "#f0c040" }, { body: "#8a6ad0", belly: "#e8e0f0", mark: "#4a3a8a", acc: "#f08a5a" }, { body: "#e0a840", belly: "#f8ecc0", mark: "#8a6420", acc: "#d84a4a" }],
};

/** closed smooth path through points (quadratic through the mid-points) */
const sp = (g: CanvasRenderingContext2D, pts: P2[]) => {
  const n = pts.length, m0 = mid(pts[n - 1], pts[0]);
  g.beginPath(); g.moveTo(m0[0], m0[1]);
  for (let i = 0; i < n; i++) { const m = mid(pts[i], pts[(i + 1) % n]); g.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]); }
  g.closePath();
};
const bbox = (pts: P2[]) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return { x0, y0, x1, y1 }; };

/** organic body part: vertical light-to-shade gradient, optional belly patch / spots / stripes (clipped), top-left highlight, ink outline */
const part = (p: Pen, pts: P2[], col: string, o: { belly?: string; bellyY?: number; spots?: string; stripes?: string; seed?: number; ol?: number; hi?: number } = {}) => {
  const g = p.g, b = bbox(pts), ol = o.ol ?? p.ol;
  const gr = g.createLinearGradient(0, b.y0, 0, b.y1);
  gr.addColorStop(0, mix(col, "#ffffff", 0.22)); gr.addColorStop(0.45, col); gr.addColorStop(1, shade(col, 0.7));
  g.save(); sp(g, pts); g.fillStyle = gr; g.fill(); g.clip();
  if (o.belly) { // light belly band along the bottom
    const by = o.bellyY ?? 0.62, gb = g.createLinearGradient(0, b.y0 + (b.y1 - b.y0) * by, 0, b.y1);
    gb.addColorStop(0, "rgba(255,255,255,0)"); gb.addColorStop(0.35, o.belly); gb.addColorStop(1, shade(o.belly, 0.8));
    g.fillStyle = gb; g.fillRect(b.x0, b.y0 + (b.y1 - b.y0) * by, b.x1 - b.x0, (b.y1 - b.y0) * (1 - by) + 2);
  }
  if (o.spots) { g.fillStyle = o.spots; for (let i = 0; i < 12; i++) { const x = lerp(b.x0, b.x1, hh(i, (o.seed ?? 1) + 3)), y = lerp(b.y0, b.y0 + (b.y1 - b.y0) * 0.6, hh(i, (o.seed ?? 1) + 9)), r = 9 + 15 * hh(i, 5); g.beginPath(); g.ellipse(x, y, r, r * 0.8, hh(i, 2), 0, TAU); g.fill(); } }
  if (o.stripes) { g.strokeStyle = o.stripes; g.lineCap = "round"; for (let i = 0; i < 9; i++) { const x = lerp(b.x0 + 10, b.x1 - 10, (i + 0.5) / 9); g.lineWidth = 9 + 5 * hh(i, 1); g.beginPath(); g.moveTo(x - 10, b.y0 - 4); g.quadraticCurveTo(x + 6, lerp(b.y0, b.y1, 0.35), x - 14, lerp(b.y0, b.y1, 0.62 + 0.1 * hh(i, 4))); g.stroke(); } }
  // scale / skin texture dots
  g.fillStyle = "rgba(0,0,0,.07)"; for (let i = 0; i < 26; i++) { const x = lerp(b.x0, b.x1, hh(i, 21)), y = lerp(b.y0, b.y1, hh(i, 22)); g.beginPath(); g.arc(x, y, 3 + 4 * hh(i, 23), 0, TAU); g.fill(); }
  // soft highlight crescent top-left
  const hg = g.createLinearGradient(b.x0, b.y0, b.x0 + (b.x1 - b.x0) * 0.6, b.y0 + (b.y1 - b.y0) * 0.5);
  hg.addColorStop(0, `rgba(255,255,255,${o.hi ?? 0.22})`); hg.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = hg; g.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
  g.restore();
  if (ol) { sp(g, pts); g.lineWidth = ol; g.strokeStyle = INK; g.lineJoin = "round"; g.stroke(); }
};
/** tapered ribbon along a centre line (neck / tail), widths per point */
const ribbon = (c: P2[], w: number[]): P2[] => {
  const L: P2[] = [], R: P2[] = [];
  for (let i = 0; i < c.length; i++) {
    const a = c[Math.max(0, i - 1)], b = c[Math.min(c.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    L.push([c[i][0] + (nx * w[i]) / 2, c[i][1] + (ny * w[i]) / 2]); R.push([c[i][0] - (nx * w[i]) / 2, c[i][1] - (ny * w[i]) / 2]);
  }
  return [...L, ...R.reverse()];
};
const bez = (a: P2, b: P2, c: P2, n: number): P2[] => Array.from({ length: n }, (_, i) => { const t = i / (n - 1), s = 1 - t; return [s * s * a[0] + 2 * s * t * b[0] + t * t * c[0], s * s * a[1] + 2 * s * t * b[1] + t * t * c[1]] as P2; });
const ik = (hip: P2, foot: P2, l1: number, l2: number, fwd = 1): P2 => {
  const dx = foot[0] - hip[0], dy = foot[1] - hip[1], d = Math.max(1, Math.min(Math.hypot(dx, dy), l1 + l2 - 0.5));
  const A = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)))), k = Math.atan2(dy, dx) - fwd * A;
  return [hip[0] + l1 * Math.cos(k), hip[1] + l1 * Math.sin(k)];
};
/** foot offset of a walk cycle: stance (60 %) slides back on the ground, swing lifts and goes forward */
const gait = (ph: number, A: number, lift: number): P2 => {
  const f = ((ph % 1) + 1) % 1;
  if (f < 0.6) return [A - (2 * A * f) / 0.6, 0];
  const u = (f - 0.6) / 0.4;
  return [-A + 2 * A * u, -lift * Math.sin(Math.PI * u)];
};
const limb = (p: Pen, pts: P2[], col: string, w: number[]) => {
  // ink rim then fill, two segments with round joints
  const g = p.g; g.lineCap = "round"; g.lineJoin = "round";
  for (let i = 0; i + 1 < pts.length; i++) {
    p.path([pts[i], pts[i + 1]], false); g.strokeStyle = INK; g.lineWidth = w[i] + 2 * p.ol * 0.9; g.stroke();
  }
  for (let i = 0; i + 1 < pts.length; i++) {
    p.path([pts[i], pts[i + 1]], false); g.strokeStyle = col; g.lineWidth = w[i]; g.stroke();
  }
};
const dot = (g: CanvasRenderingContext2D, x: number, y: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
/** the big cartoon eye: white, ink ring, pupil that shrinks with panic, a brow that tilts */
const eye = (p: Pen, x: number, y: number, r: number, panic: number, look = 1, brow = 1) => {
  const g = p.g, R = r * (1 + 0.45 * panic), pr = R * (0.52 - 0.22 * panic);
  g.fillStyle = "#ffffff"; g.beginPath(); g.arc(x, y, R, 0, TAU); g.fill(); g.lineWidth = 6; g.strokeStyle = INK; g.stroke();
  dot(g, x + look * R * (0.22 + 0.2 * panic), y + R * 0.05, pr, INK); dot(g, x + look * R * 0.3 + pr * 0.25, y - pr * 0.3, pr * 0.28, "#ffffff");
  g.lineCap = "round"; g.strokeStyle = INK; g.lineWidth = 9;
  const tilt = lerp(-0.1, 0.55, panic); // inner end up when scared
  g.beginPath(); g.moveTo(x - R * 0.95 * brow, y - R * (1.35 - tilt * 0.55)); g.lineTo(x + R * 0.95 * brow, y - R * (1.05 + tilt * 0.4)); g.stroke();
};
const sweat = (p: Pen, x: number, y: number, s: number) => p.poly([[x, y - 28 * s], [x + 15 * s, y + 4 * s], [x, y + 18 * s], [x - 15 * s, y + 4 * s]], "#9fdcff", 5);
const claw = (p: Pen, x: number, y: number, dx: number, dy: number, s = 1) => p.poly([[x, y - 5 * s], [x + dx * s, y + dy * s], [x, y + 6 * s]], "#f4efe0", 5);
const teeth = (p: Pen, x0: number, y0: number, x1: number, y1: number, n: number, s: number, down = 1) => {
  for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, x = lerp(x0, x1, u), y = lerp(y0, y1, u); p.poly([[x - 6 * s, y], [x + 6 * s, y], [x, y + down * 15 * s]], "#fffdf0", 3.5); }
};
const foot3 = (p: Pen, x: number, y: number, col: string, s = 1) => {
  for (const [dx, dy, r] of [[34, 4, 17], [16, 10, 18], [-6, 8, 15]] as const) p.ell(x + dx * s, y - 6 + dy * 0.2 * s, r * s * 1.1, 11 * s, col, 7);
  for (const dx of [46, 30, 8]) claw(p, x + dx * s + 8, y - 2, 10, 4, s * 0.9);
};

// ---------------- T. rex ----------------
const rex = (p: Pen, o: DinoOpts) => {
  const g = p.g, c = PAL.rex[o.v % 3], bob = 7 * Math.sin(o.ph * TAU * 2), m = o.mouth, lean = -0.02;
  void lean;
  const tail = (k: number): P2[] => bez([335, 285 + bob], [190, 280 + 8 * Math.sin(o.ph * TAU)], [34, 365 + 22 * Math.sin(o.ph * TAU + 0.8) * k], 14);
  const tl = tail(1), tw = tl.map((_, i) => lerp(92, 6, (i / (tl.length - 1)) ** 0.85));
  const hipN: P2 = [455, 372 + bob], hipF: P2 = [405, 378 + bob];
  const legFar = (() => { const f = gait(o.ph + 0.5, 62, 52), foot: P2 = [hipF[0] + f[0] - 6, GROUND + f[1] - 8]; return [hipF, ik(hipF, foot, 130, 130), foot] as P2[]; })();
  const legNear = (() => { const f = gait(o.ph, 62, 52), foot: P2 = [hipN[0] + f[0], GROUND + f[1] - 8]; return [hipN, ik(hipN, foot, 130, 130), foot] as P2[]; })();
  // far leg + far arm (darker)
  limb(p, legFar, shade(c.body, 0.74), [66, 40]); foot3(p, legFar[2][0] + 6, legFar[2][1] + 8, shade(c.body, 0.74), 1.05);
  // tail
  part(p, ribbon(tl, tw), c.body, { stripes: c.mark, seed: 1 });
  // body
  part(p, [[322, 290 + bob], [350, 226 + bob], [440, 186 + bob], [560, 196 + bob], [642, 236 + bob], [676, 300 + bob], [634, 368 + bob], [540, 402 + bob], [430, 412 + bob], [350, 384 + bob]], c.body, { belly: c.belly, bellyY: 0.58, stripes: c.mark, seed: 2 });
  // neck
  part(p, [[566, 226 + bob], [640, 150 + bob * 0.5], [742, 128 + bob * 0.4], [776, 240 + bob * 0.4], [700, 304 + bob], [616, 300 + bob]], c.body, { belly: c.belly, bellyY: 0.7, seed: 3 });
  // near leg
  limb(p, legNear, c.body, [74, 44]); foot3(p, legNear[2][0] + 6, legNear[2][1] + 8, c.body, 1.1);
  const bl = 0.5 * Math.sin(o.ph * TAU * 2 + 1);
  // tiny arm
  limb(p, [[640, 300 + bob], [676, 334 + bob + bl * 6], [704, 322 + bob + bl * 10]], c.body, [26, 18]); claw(p, 708, 322 + bob + bl * 10, 14, 6); claw(p, 704, 330 + bob + bl * 10, 12, 10);
  // lower jaw (hinged at the back of the mouth), then the dark mouth, then the upper head
  const hinge: P2 = [738, 228 + bob * 0.4], th = m * 0.62 + 0.03 * Math.sin(o.ph * TAU);
  const rot = (x: number, y: number): P2 => [hinge[0] + (x - hinge[0]) * Math.cos(th) - (y - hinge[1]) * Math.sin(th), hinge[1] + (x - hinge[0]) * Math.sin(th) + (y - hinge[1]) * Math.cos(th)];
  const jawPts = ([[738, 226], [900, 232], [926, 246], [906, 268], [800, 276], [736, 258]] as P2[]).map(([x, y]) => rot(x, y + bob * 0.4));
  if (m > 0.04) { p.poly([hinge, rot(905, 226 + bob * 0.4), ...jawPts.slice(1, 3), [930, 218 + bob * 0.4], [736, 226 + bob * 0.4]] as P2[], "#7a1e34", 0); }
  part(p, jawPts, mix(c.body, c.belly, 0.45), { ol: p.ol * 0.9 });
  if (m > 0.04) { const ta = rot(900, 228 + bob * 0.4), tb = rot(780, 228 + bob * 0.4); teeth(p, ta[0], ta[1], tb[0], tb[1], 5, 0.9, -1); }
  part(p, [[690, 176 + bob * 0.4], [724, 124 + bob * 0.4], [800, 108 + bob * 0.4], [900, 138 + bob * 0.4], [942, 176 + bob * 0.4], [940, 206 + bob * 0.4], [904, 224 + bob * 0.4], [800, 226 + bob * 0.4], [724, 238 + bob * 0.4]], c.body, { belly: c.belly, bellyY: 0.78, seed: 4 });
  teeth(p, 930, 222 + bob * 0.4, 790, 226 + bob * 0.4, 6, 0.9, 1);
  dot(g, 922, 168 + bob * 0.4, 6, INK); // nostril
  eye(p, 796, 156 + bob * 0.4, 19, o.panic, 1, 1);
  if (o.panic > 0.55) { sweat(p, 700, 140 + bob * 0.4, 1.2); sweat(p, 668, 188 + bob * 0.4, 0.9); }
};

// ---------------- Triceratops ----------------
const tri = (p: Pen, o: DinoOpts) => {
  const g = p.g, c = PAL.tri[o.v % 3], bob = 6 * Math.sin(o.ph * TAU * 2), m = o.mouth;
  const legs: [P2, number, boolean][] = [[[600, 436 + bob], 0.5, true], [[330, 446 + bob], 0, true], [[570, 440 + bob], 0, false], [[296, 448 + bob], 0.5, false]];
  const draw = (far: boolean) => {
    for (const [hip, off, isNear] of legs) {
      if (isNear === far) continue;
      const f = gait(o.ph + off, 46, 40), foot: P2 = [hip[0] + f[0], GROUND + f[1] - 6], col = far ? shade(c.body, 0.74) : c.body;
      limb(p, [hip, ik(hip, foot, 74, 76), foot], col, [64, 46]);
      for (const dx of [-20, 0, 20]) p.ell(foot[0] + 14 + dx * 0.7, foot[1] + 4, 15, 12, col === c.body ? c.belly : shade(c.belly, 0.8), 6);
    }
  };
  draw(true);
  part(p, ribbon(bez([270, 350 + bob], [180, 380 + bob], [96, 430 + 14 * Math.sin(o.ph * TAU)], 8), [96, 78, 60, 46, 34, 22, 12, 5]), c.body, { stripes: c.mark, seed: 5 });
  part(p, [[240, 360 + bob], [270, 292 + bob], [380, 250 + bob], [520, 248 + bob], [624, 282 + bob], [668, 352 + bob], [636, 430 + bob], [520, 474 + bob], [380, 476 + bob], [286, 446 + bob]], c.body, { belly: c.belly, bellyY: 0.6, stripes: c.mark, seed: 6 });
  draw(false);
  // frill: scalloped fan behind the head
  const fr: P2[] = []; const N = 14, cx = 706, cy = 300 + bob * 0.5;
  for (let i = 0; i < N; i++) { const a = -2.0 + (i / (N - 1)) * 3.5, R = (i % 2 ? 96 : 118) * (1 + 0.08 * Math.sin(i)); fr.push([cx + R * 0.8 * Math.cos(a) - 6, cy + R * 1.08 * Math.sin(a)]); }
  fr.push([706, 400 + bob * 0.5]);
  part(p, fr, c.acc, { stripes: shade(c.acc, 0.7), seed: 7 });
  for (let i = 0; i < 7; i++) { const a = -1.85 + (i / 6) * 3.1; dot(g, cx - 4 + 70 * 0.8 * Math.cos(a), cy + 70 * 1.08 * Math.sin(a), 9, mix(c.acc, "#fff6d0", 0.6)); p.ell(cx - 4 + 70 * 0.8 * Math.cos(a), cy + 70 * 1.08 * Math.sin(a), 9, 9, mix(c.acc, "#fff6d0", 0.6), 4); }
  // head
  const hy = bob * 0.5, th = m * 0.4;
  const jaw: P2[] = [[760, 392 + hy], [870, 396 + hy], [904, 412 + hy], [880, 432 + hy], [780, 432 + hy]].map(([x, y]) => [760 + (x - 760) * Math.cos(th) - (y - 392 - hy) * Math.sin(th), 392 + hy + (x - 760) * Math.sin(th) + (y - 392 - hy) * Math.cos(th)] as P2);
  if (m > 0.05) p.poly([[760, 392 + hy], [880, 394 + hy], jaw[2], jaw[1]] as P2[], "#7a1e34", 0);
  part(p, jaw, mix(c.body, c.belly, 0.5), { ol: p.ol * 0.9 });
  // brow horns + nose horn (behind the face)
  p.poly([[800, 292 + hy], [834, 286 + hy], [946, 212 + hy + 8 * o.panic], [940, 206 + hy + 8 * o.panic]], "#f6efd8", 8);
  p.poly([[760, 300 + hy], [790, 296 + hy], [884, 232 + hy], [876, 226 + hy]], "#efe5c8", 8);
  part(p, [[700, 316 + hy], [740, 280 + hy], [824, 270 + hy], [904, 316 + hy], [938, 366 + hy], [918, 398 + hy], [850, 404 + hy], [760, 398 + hy], [708, 372 + hy]], c.body, { belly: c.belly, bellyY: 0.8, seed: 8 });
  p.poly([[880, 330 + hy], [908, 322 + hy], [934, 280 + hy - 6 * o.panic], [920, 330 + hy]], "#f6efd8", 7);
  p.poly([[906, 358 + hy], [950, 380 + hy], [936, 408 + hy], [890, 396 + hy]], mix(c.body, "#6a4a30", 0.5), 7); // beak
  dot(g, 902, 338 + hy, 5, INK);
  eye(p, 800, 322 + hy, 18, o.panic, 1, 1);
  if (m > 0.2) { p.stroke([[740, 392 + hy], [880, 394 + hy]], 5, INK); }
  if (o.panic > 0.55) sweat(p, 640, 270 + hy, 1.2);
};

// ---------------- Brachiosaurus ----------------
const bra = (p: Pen, o: DinoOpts) => {
  const g = p.g, c = PAL.bra[o.v % 3], bob = 5 * Math.sin(o.ph * TAU * 2), m = o.mouth, sway = 12 * Math.sin(o.ph * TAU * 2 + 1);
  const hips: [P2, number, boolean][] = [[[690, 396 + bob], 0.5, true], [[430, 404 + bob], 0, true], [[650, 400 + bob], 0, false], [[394, 408 + bob], 0.5, false]];
  const legs = (far: boolean) => {
    for (const [hip, off, near] of hips) {
      if (near === far) continue;
      const f = gait(o.ph + off, 30, 24), foot: P2 = [hip[0] + f[0], GROUND + f[1] - 8], col = far ? shade(c.body, 0.74) : c.body;
      limb(p, [hip, ik(hip, foot, 90, 90, 0.3), foot], col, [78, 66]);
      p.ell(foot[0] + 8, foot[1] + 2, 44, 17, far ? shade(c.belly, 0.78) : c.belly, 7);
      for (const dx of [-22, 0, 22]) claw(p, foot[0] + 40 + dx * 0.3, foot[1] + dx * 0.05, 10, 2, 0.8);
    }
  };
  legs(true);
  part(p, ribbon(bez([410, 340 + bob], [250, 360 + bob], [34, 520 + 18 * Math.sin(o.ph * TAU)], 10), [140, 112, 90, 72, 56, 42, 30, 20, 12, 5]), c.body, { spots: c.mark, seed: 9 });
  part(p, [[372, 356 + bob], [410, 280 + bob], [520, 240 + bob], [660, 252 + bob], [756, 296 + bob], [782, 360 + bob], [730, 420 + bob], [600, 444 + bob], [460, 440 + bob], [392, 410 + bob]], c.body, { belly: c.belly, bellyY: 0.62, spots: c.mark, seed: 10 });
  legs(false);
  // long neck
  const nk = bez([730, 296 + bob], [880 + sway, 230], [872 + sway * 1.4, 96], 14);
  part(p, ribbon(nk, nk.map((_, i) => lerp(128, 44, i / (nk.length - 1)))), c.body, { belly: c.belly, bellyY: 0.7, spots: c.mark, seed: 11 });
  const hx = nk[nk.length - 1][0], hy = nk[nk.length - 1][1];
  const th = m * 0.35;
  part(p, [[hx - 30, hy - 40], [hx + 20, hy - 56], [hx + 70, hy - 30], [hx + 84, hy + 4], [hx + 60, hy + 26], [hx - 6, hy + 30], [hx - 38, hy + 8]], c.body, { belly: c.belly, bellyY: 0.8, seed: 12 });
  if (m > 0.05) { p.poly([[hx + 6, hy + 22], [hx + 78, hy + 14], [hx + 84 + 4, hy + 22 + 26 * th * 3], [hx + 10, hy + 30 + 10 * th * 3]] as P2[], "#7a1e34", 0); }
  dot(g, hx + 64, hy - 14, 5, INK);
  eye(p, hx + 10, hy - 14, 15, o.panic, 1, 1);
  if (o.panic > 0.55) sweat(p, hx - 52, hy - 30, 1.1);
};

// ---------------- Velociraptor ----------------
const rap = (p: Pen, o: DinoOpts) => {
  const g = p.g, c = PAL.rap[o.v % 3], bob = 8 * Math.sin(o.ph * TAU * 2), m = o.mouth, k = Math.sin(o.ph * TAU * 2);
  const hipN: P2 = [486, 348 + bob], hipF: P2 = [452, 352 + bob];
  const leg = (hip: P2, off: number, col: string) => {
    const f = gait(o.ph + off, 78, 60), foot: P2 = [hip[0] + f[0] - 20, GROUND + f[1] - 10], knee = ik(hip, foot, 96, 104, 1);
    limb(p, [hip, knee, foot], col, [48, 30]);
    p.ell(foot[0] + 22, foot[1] + 4, 34, 12, col, 6);
    claw(p, foot[0] + 56, foot[1] + 2, 16, 4, 1.1); p.poly([[foot[0] - 4, foot[1] - 12], [foot[0] + 22, foot[1] - 30], [foot[0] + 18, foot[1] - 8]], "#f4efe0", 5);
  };
  leg(hipF, 0.5, shade(c.body, 0.72));
  part(p, ribbon(bez([372, 308 + bob], [210, 280 - 18 * k], [38, 262 + 16 * k], 12), [60, 52, 44, 36, 30, 24, 18, 13, 9, 6, 4, 3]), c.body, { stripes: c.mark, seed: 13 });
  part(p, [[360, 302 + bob], [394, 250 + bob], [486, 232 + bob], [580, 252 + bob], [622, 296 + bob], [596, 344 + bob], [504, 362 + bob], [398, 348 + bob]], c.body, { belly: c.belly, bellyY: 0.55, stripes: c.mark, seed: 14 });
  leg(hipN, 0, c.body);
  const nk = bez([590, 282 + bob], [650, 240 + bob], [700, 190 + bob * 0.6], 8);
  part(p, ribbon(nk, nk.map((_, i) => lerp(56, 38, i / 7))), c.body, { belly: c.belly, bellyY: 0.65, seed: 15 });
  // arms with claws (reaching forward)
  limb(p, [[590, 306 + bob], [630, 332 + bob + 6 * k], [668, 322 + bob + 8 * k]], c.body, [20, 14]); for (const d of [-8, 0, 8]) claw(p, 668, 322 + bob + 8 * k + d * 0.6, 20, d * 0.9, 0.9);
  const hy = bob * 0.6, th = m * 0.5, hg: P2 = [706, 214 + hy];
  const rot = (x: number, y: number): P2 => [hg[0] + (x - hg[0]) * Math.cos(th) - (y - hg[1]) * Math.sin(th), hg[1] + (x - hg[0]) * Math.sin(th) + (y - hg[1]) * Math.cos(th)];
  const jaw = ([[706, 212], [820, 218], [848, 230], [820, 244], [716, 242]] as P2[]).map(([x, y]) => rot(x, y + hy));
  if (m > 0.05) p.poly([[706, 212 + hy], [840, 208 + hy], jaw[2], jaw[1]] as P2[], "#7a1e34", 0);
  part(p, jaw, mix(c.body, c.belly, 0.5), { ol: p.ol * 0.9 });
  if (m > 0.1) teeth(p, jaw[2][0] - 10, jaw[2][1] - 6, jaw[1][0] - 30, jaw[1][1] - 4, 4, 0.7, -1);
  part(p, [[684, 178 + hy], [724, 150 + hy], [790, 156 + hy], [852, 186 + hy], [860, 206 + hy], [826, 214 + hy], [740, 218 + hy], [690, 214 + hy]], c.body, { belly: c.belly, bellyY: 0.8, seed: 16 });
  teeth(p, 850, 210 + hy, 780, 214 + hy, 5, 0.7, 1);
  eye(p, 770, 178 + hy, 15, o.panic, 1, 1);
  // head quills in the accent colour
  for (const [dx, dy, a] of [[0, 0, -0.8], [16, -4, -0.5], [-14, 6, -1.1]] as const) p.poly([[704 + dx, 172 + hy + dy], [700 + dx + 36 * Math.cos(a), 160 + hy + dy + 36 * Math.sin(a)], [716 + dx, 164 + hy + dy]] as P2[], c.acc, 5);
  for (const [dx, dy, a] of [[0, 0, -0.5], [-12, 4, -0.8]] as const) p.poly([[48 + dx, 262 + dy + 16 * k], [24 + dx + 30 * Math.cos(a), 250 + dy + 30 * Math.sin(a) + 16 * k], [60 + dx, 258 + dy + 16 * k]] as P2[], c.acc, 5);
  if (o.panic > 0.55) sweat(p, 660, 168 + hy, 1.0);
};

// ---------------- Pteranodon ----------------
const pte = (p: Pen, o: DinoOpts) => {
  const c = PAL.pte[o.v % 3], fl = Math.sin(o.ph * TAU), m = o.mouth;
  const wing = (a: number, col: string, far: boolean) => {
    const sa = Math.sin(a), sh: P2 = [506, 296], el: P2 = [sh[0] + 70, sh[1] - 170 * sa - 14], tip: P2 = [sh[0] - 70 + 40 * Math.cos(a), sh[1] - 330 * sa - 20], rr: P2 = [sh[0] - 300, sh[1] - 120 * sa + 70];
    p.poly([sh, el, tip, [lerp(tip[0], rr[0], 0.55) + 20, lerp(tip[1], rr[1], 0.5) + 22], rr, [404, 338]], col, p.ol);
    p.stroke([sh, el, tip], 12, shade(col, 0.6));
    for (const t of [0.4, 0.7]) p.stroke([[lerp(tip[0], rr[0], t), lerp(tip[1], rr[1], t)], sh], 5, shade(col, 0.7));
    void far;
  };
  wing(0.45 - 0.95 * fl, shade(mix(c.body, c.mark, 0.4), 0.78), true);
  part(p, ribbon(bez([420, 330], [330, 340], [240, 372], 6), [48, 34, 24, 16, 10, 6]), c.body, { seed: 17 });
  part(p, [[400, 322], [430, 280], [510, 262], [580, 280], [604, 316], [560, 352], [480, 360], [418, 352]], c.body, { belly: c.belly, bellyY: 0.5, seed: 18 });
  part(p, ribbon(bez([560, 290], [610, 270], [640, 262], 5), [44, 38, 32, 28, 26]), c.body, { seed: 19 });
  const th = m * 0.3;
  p.poly([[650, 262], [820, 290 + 20 * th], [832, 300 + 30 * th], [650, 288]], mix(c.body, "#f0d8a0", 0.5), p.ol);
  p.poly([[640, 244], [700, 250], [826, 284], [650, 276]], c.body, p.ol);
  p.poly([[620, 246], [520, 214 - 10 * fl], [610, 262]], c.acc, p.ol); // crest
  dot(p.g, 700, 268, 5, INK);
  eye(p, 662, 258, 14, o.panic, 1, 1);
  wing(0.7 - 0.95 * fl, c.body, false);
  if (o.panic > 0.55) sweat(p, 600, 230, 0.9);
};

export const drawDino = (p: Pen, o: DinoOpts) => {
  p.ol = 11;
  const g = p.g; g.lineJoin = "round"; g.lineCap = "round";
  ({ rex, tri, bra, rap, pte }[o.kind])(p, o);
};
/** card size in metres for one kind (1000 x 600 design units) */
export const CARD_M: Record<Kind, [number, number]> = { rex: [13.5, 8.1], tri: [11, 6.6], bra: [30, 18], rap: [4.4, 2.64], pte: [9, 5.4] };
/** feet at 570/600 of the card */
export const FOOT_FRAC = 0.05;
