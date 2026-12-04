// 2D stick-figure puppet v3: thick bean body, thin sticks, shading, physics-driven transforms, nervous acting.
export type Look = {
  skin: string; body: string; outfit?: "suit" | "leather" | "blazer" | "hoodie" | "shirt"; tie?: string; shirt?: string;
  hair?: "none" | "short" | "bob" | "swept" | "grey"; hairColor?: string; glasses?: boolean; badge?: string; hat?: string; shoe?: string;
  head?: "orb" /* glossy black sphere head, white eyes, small talking mouth */; pants?: string; sneaker?: boolean; pocket?: boolean; /* orange hoodie: kangaroo pocket + white drawstrings */
  dress?: string /* A-line skirt colour (torso = body) */; orbHair?: "ponytail" | "bun" | "curly" | "bob" | "nemes" | "helmet" | "laurel"; collar?: string /* broad gold necklace */; cap?: string; capBack?: boolean; fire?: boolean /* firefighter coat bands */; scrunchie?: string;
};
export type Arms = "down" | "up" | "hold" | "point" | "head" | "chest" | "box" | "shrug";
export type Pose = {
  t: number; walk?: number /* phase radians */; speed?: number /* 0..1 stride amplitude */; mood?: "grin" | "smile" | "shock" | "deadpan" | "worry" | "angry" | "laugh" | "gulp";
  arms?: Arms; armK?: number; armR?: [number, number]; armL?: [number, number]; armRK?: number; armLK?: number; /* IK hand targets in puppet-height units: x from body centre (screen right +), y from feet up */ nerv?: number; sweat?: number; squash?: number; tilt?: number; lookX?: number; lookY?: number; talk?: number /* mouth openness 0..1 (lip-sync) */; zap?: number /* static electricity 0..1: arm hairs/strings/ponytail stand up, sparks */; crouch?: number /* lightning crouch 0..1: squat low, head between knees, feet together */; flip?: boolean; hunch?: number; air?: number; back?: boolean /* seen from behind: no face */;
};
export const INK = "#0b0d1a";
const sh = (c: CanvasRenderingContext2D, color: string, f: () => void) => { c.save(); f(); c.restore(); };
export function drawPuppet(c: CanvasRenderingContext2D, W: number, H: number, look: Look, p: Pose) {
  c.clearRect(0, 0, W, H); c.save();
  const S = W / 400, cx = W / 2, feetY = H * 0.983, nerv = p.nerv ?? 0;
  const sq = p.squash ?? 0, tilt = p.tilt ?? 0;
  if (p.flip) { c.translate(W, 0); c.scale(-1, 1); }
  // shiver: whole-body jitter
  const jx = nerv > 0.5 ? Math.sin(p.t * 2.9) * 1.6 * S * (nerv - 0.5) * 2 : 0, jy = 0;
  c.translate(cx + jx, feetY + jy); c.rotate(tilt); c.scale(1 - sq * 0.55, 1 + sq); c.translate(-cx, -feetY);
  c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = INK;
  const w = p.walk, amp = p.speed ?? 0, moving = w !== undefined && amp > 0;
  const breath = Math.sin(p.t * 0.12) * 0.012, hunch = p.hunch ?? 0;
  const bodyTopBase = H * 0.47, bodyH = H * 0.27 * (1 + breath), bodyW = W * 0.48;
  const bob = moving ? Math.abs(Math.sin(w!)) * 9 * S * amp : 0;
  const cr = Math.max(0, Math.min(1, p.crouch ?? 0)), zap = p.zap ?? 0;
  const bodyTop = bodyTopBase - bob + hunch * 8 * S + cr * H * 0.17;
  const shoe = look.shoe ?? INK;
  // legs (drawn after the head when crouching so the knees frame the head)
  const drawLegs = () => {
  for (const s of [-1, 1]) {
    const ph = moving ? Math.sin(w! + (s > 0 ? Math.PI : 0)) : 0, lift = moving ? Math.max(0, Math.cos(w! + (s > 0 ? Math.PI : 0))) : 0;
    const sw = moving ? ph * 44 * S * amp : s * 12 * S + (p.air ? s * 14 * S : 0);
    const x0 = cx + s * 24 * S, y0 = bodyTop + bodyH - 8 * S, fy = feetY - 12 * S - (moving ? lift * 14 * S * amp : 0) - (p.air ?? 0) * 18 * S;
    const swN = sw; void swN;
    const hrL = W * 0.275, kx = cx + s * hrL * 1.02, ky = bodyTop - hrL * 0.5 + cr * hrL * 0.6 + hrL * 0.3;
    const fx = cr > 0 ? (x0 + sw) + ((cx + s * 6 * S - 10 * S) - (x0 + sw)) * cr : x0 + sw;
    c.lineWidth = look.pants ? 15 * S : 10 * S; c.beginPath(); c.moveTo(x0, y0);
    if (cr > 0) { const mx = (x0 + fx) / 2 + (kx - (x0 + fx) / 2) * cr, my = (y0 + fy) / 2 + (ky - (y0 + fy) / 2) * cr; c.quadraticCurveTo(mx, my - 10 * S * cr, mx, my); c.quadraticCurveTo(mx + s * 6 * S, (my + fy) / 2, fx, fy); } else c.quadraticCurveTo(x0 + sw * 0.2, (y0 + fy) / 2, x0 + sw, fy);
    c.stroke();
    if (cr > 0.35) { const mx = (x0 + fx) / 2 + (kx - (x0 + fx) / 2) * cr, my = (y0 + fy) / 2 + (ky - (y0 + fy) / 2) * cr; c.fillStyle = look.pants ?? INK; c.lineWidth = 5 * S; c.beginPath(); c.arc(mx, my, 13 * S, 0, 7); c.fill(); c.stroke(); }
    if (look.pants) { c.strokeStyle = look.pants; c.lineWidth = 9.5 * S; c.stroke(); c.strokeStyle = "rgba(255,255,255,.14)"; c.lineWidth = 2.5 * S; c.stroke(); c.strokeStyle = INK; }
    if (look.sneaker) {
      const sx0 = fx + 10 * S, sy0 = fy + 6 * S;
      c.fillStyle = "#fff"; c.lineWidth = 5.5 * S; c.beginPath(); c.ellipse(sx0, sy0, 24 * S, 12.5 * S, 0, 0, 7); c.fill(); c.stroke();
      c.fillStyle = "#c9cfe0"; c.beginPath(); c.ellipse(sx0, sy0 + 7 * S, 23 * S, 5.5 * S, 0, 0, Math.PI); c.fill();
      c.lineWidth = 3 * S; c.beginPath(); c.moveTo(sx0 - 3 * S, sy0 - 10 * S); c.lineTo(sx0 + 3 * S, sy0 - 3 * S); c.moveTo(sx0 + 4 * S, sy0 - 11 * S); c.lineTo(sx0 + 10 * S, sy0 - 3 * S); c.stroke();
    } else { c.fillStyle = shoe; c.lineWidth = 5 * S; c.beginPath(); c.ellipse(fx + 10 * S, fy + 6 * S, 21 * S, 10 * S, 0, 0, 7); c.fill(); c.stroke(); }
  }
  };
  if (cr <= 0.35) drawLegs();
  // arms
  const mode = p.arms ?? "down", ak = p.armK ?? 1;
  const hr = W * 0.275;
  const hyBase = bodyTop - hr * 0.5, hxBase = cx + hunch * 14 * S;
  for (const s of [-1, 1]) {
    const swing = moving ? Math.sin(w! + (s > 0 ? 0 : Math.PI)) * 30 * S * amp : 0;
    const sx = cx + s * bodyW * 0.46, sy = bodyTop + bodyH * 0.22;
    let ex = sx + s * 38 * S, ey = bodyTop + bodyH * 0.85 + swing * 0.3, bend = 12 * S;
    const tremble = nerv ? Math.sin(p.t * 3.1 + s) * 5 * S * nerv : 0;
    const target = (tx: number, ty: number) => { ex = ex + (tx - ex) * ak; ey = ey + (ty - ey) * ak; };
    if (mode === "up") target(sx + s * 20 * S, sy - 118 * S);
    if (mode === "head") { target(hxBase + s * hr * 0.98, hyBase + hr * 0.05); bend = 40 * S; }
    if (mode === "chest") target(cx + s * 14 * S, bodyTop + bodyH * 0.38);
    if (mode === "hold") target(cx + s * 30 * S, bodyTop + bodyH * 0.5);
    if (mode === "box") target(cx + s * 52 * S, bodyTop + bodyH * 0.6);
    if (mode === "shrug") target(sx + s * 52 * S, sy + 24 * S);
    if (mode === "point" && s > 0) target(sx + 120 * S, sy - 14 * S);
    const ik = s > 0 ? p.armR : p.armL, ikK = s > 0 ? (p.armRK ?? 1) : (p.armLK ?? 1);
    if (ik) { const tx = cx + ik[0] * H, ty = (0.983 - ik[1]) * H; ex = ex + (tx - ex) * ikK; ey = ey + (ty - ey) * ikK; bend = 14 * S; }
    ex += tremble; ey += tremble * 0.6;
    const sleeve = look.head === "orb";
    c.lineWidth = sleeve ? 14 * S : 9 * S; c.beginPath(); c.moveTo(sx, sy); c.quadraticCurveTo((sx + ex) / 2 + s * bend, (sy + ey) / 2 + 12 * S, ex, ey); c.stroke();
    if (sleeve) { c.strokeStyle = look.body; c.lineWidth = 9 * S; c.stroke(); c.strokeStyle = "rgba(255,255,255,.22)"; c.lineWidth = 2.5 * S; c.stroke(); c.strokeStyle = INK; }
    c.fillStyle = INK; c.beginPath(); c.arc(ex, ey, 13 * S, 0, 7); c.fill();
    if (sleeve && zap > 0.05) { c.strokeStyle = INK; c.lineWidth = 3.2 * S; for (let k = 0; k < 7; k++) { const u = 0.3 + k * 0.09, ax = sx + (ex - sx) * u, ay = sy + (ey - sy) * u, dx = ex - sx, dy = ey - sy, L = Math.hypot(dx, dy) || 1, nx = -dy / L * s, ny = dx / L * s, len = (5 + 22 * zap) * S, j = Math.sin(p.t * 0.9 + k * 2) * 2 * S * zap; for (const side of [1, -1]) { c.beginPath(); c.moveTo(ax + nx * side * 7 * S, ay + ny * side * 7 * S); c.lineTo(ax + nx * side * (7 * S + len) + j, ay + ny * side * (7 * S + len) - Math.abs(j)); c.stroke(); } } }
    if (sleeve) { c.fillStyle = "rgba(255,255,255,.55)"; c.beginPath(); c.ellipse(ex - 4 * S, ey - 5 * S, 3.5 * S, 2.2 * S, -0.6, 0, 7); c.fill(); }
  }
  // torso
  const torso = () => { c.beginPath(); c.moveTo(cx - bodyW / 2, bodyTop + 26 * S); c.quadraticCurveTo(cx - bodyW / 2 - 10 * S, bodyTop + bodyH * 0.9, cx, bodyTop + bodyH); c.quadraticCurveTo(cx + bodyW / 2 + 10 * S, bodyTop + bodyH * 0.9, cx + bodyW / 2, bodyTop + 26 * S); c.quadraticCurveTo(cx, bodyTop - 16 * S, cx - bodyW / 2, bodyTop + 26 * S); };
  c.lineWidth = 10 * S; c.fillStyle = look.body; torso(); c.fill();
  c.save(); torso(); c.clip();
  const o = look.outfit ?? "shirt"; c.lineWidth = 6 * S;
  if (o === "suit" || o === "blazer") {
    c.fillStyle = look.shirt ?? "#f4f4f4"; c.beginPath(); c.moveTo(cx - 28 * S, bodyTop - 4 * S); c.lineTo(cx + 28 * S, bodyTop - 4 * S); c.lineTo(cx, bodyTop + bodyH * 0.64); c.closePath(); c.fill(); c.stroke();
    if (look.tie && o === "suit") { const sway = Math.sin(p.t * 0.2) * 3 * S + (moving ? Math.sin(w!) * 5 * S : 0); c.fillStyle = look.tie; c.beginPath(); c.moveTo(cx, bodyTop + 8 * S); c.lineTo(cx + 14 * S, bodyTop + 34 * S); c.lineTo(cx + sway, bodyTop + bodyH * 0.74); c.lineTo(cx - 14 * S, bodyTop + 34 * S); c.closePath(); c.fill(); c.stroke(); }
    c.beginPath(); c.moveTo(cx - 40 * S, bodyTop - 6 * S); c.lineTo(cx, bodyTop + bodyH * 0.68); c.lineTo(cx + 40 * S, bodyTop - 6 * S); c.stroke();
    c.fillStyle = INK; for (const k of [0.8, 0.92]) { c.beginPath(); c.arc(cx, bodyTop + bodyH * k, 4.5 * S, 0, 7); c.fill(); }
    c.fillStyle = "rgba(255,255,255,.55)"; c.fillRect(cx - bodyW * 0.35, bodyTop + bodyH * 0.35, 18 * S, 6 * S); // pocket square
  } else if (o === "leather") {
    c.fillStyle = "#eceef5"; c.beginPath(); c.moveTo(cx - 30 * S, bodyTop - 4 * S); c.lineTo(cx + 30 * S, bodyTop - 4 * S); c.lineTo(cx, bodyTop + bodyH * 0.58); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = "#3a3d4a";
    for (const s of [-1, 1]) { c.beginPath(); c.moveTo(cx + s * 44 * S, bodyTop - 8 * S); c.lineTo(cx + s * 7 * S, bodyTop + 22 * S); c.lineTo(cx + s * 11 * S, bodyTop + bodyH + 6); c.lineTo(cx + s * bodyW, bodyTop + bodyH); c.closePath(); c.fill(); c.stroke(); }
    c.strokeStyle = "#9aa0b8"; c.lineWidth = 4 * S; c.beginPath(); c.moveTo(cx - 8 * S, bodyTop + bodyH * 0.45); c.lineTo(cx - 12 * S, bodyTop + bodyH * 0.95); c.moveTo(cx + 8 * S, bodyTop + bodyH * 0.45); c.lineTo(cx + 12 * S, bodyTop + bodyH * 0.95); c.stroke();
    c.fillStyle = "rgba(255,255,255,.22)"; c.beginPath(); c.ellipse(cx - bodyW * 0.3, bodyTop + bodyH * 0.3, 10 * S, 28 * S, 0.3, 0, 7); c.fill(); // leather shine
  } else if (o === "hoodie") {
    c.fillStyle = "rgba(0,0,0,.18)"; c.beginPath(); c.ellipse(cx, bodyTop + 6 * S, 46 * S, 18 * S, 0, 0, 7); c.fill();
    c.strokeStyle = "#fff"; c.lineWidth = 4 * S; c.beginPath(); c.moveTo(cx - 12 * S, bodyTop + 16 * S); c.lineTo(cx - 12 * S, bodyTop + 70 * S); c.moveTo(cx + 12 * S, bodyTop + 16 * S); c.lineTo(cx + 12 * S, bodyTop + 70 * S); c.stroke();
  } else { c.fillStyle = "rgba(255,255,255,.3)"; c.beginPath(); c.ellipse(cx - 34 * S, bodyTop + 44 * S, 14 * S, 42 * S, 0.2, 0, 7); c.fill(); c.strokeStyle = "rgba(0,0,0,.25)"; c.lineWidth = 4 * S; c.beginPath(); c.moveTo(cx - 20 * S, bodyTop + bodyH * 0.8); c.quadraticCurveTo(cx, bodyTop + bodyH * 0.68, cx + 24 * S, bodyTop + bodyH * 0.8); c.stroke(); }
  if (look.fire) { // firefighter coat: reflective bands + zipper
    for (const k of [0.5, 0.8]) { c.fillStyle = "#ffd23a"; c.fillRect(cx - bodyW, bodyTop + bodyH * k, bodyW * 2, 16 * S); c.fillStyle = "#e8ecf6"; c.fillRect(cx - bodyW, bodyTop + bodyH * k + 5.5 * S, bodyW * 2, 5 * S); }
    c.strokeStyle = INK; c.lineWidth = 4 * S; c.beginPath(); c.moveTo(cx, bodyTop + 10 * S); c.lineTo(cx, bodyTop + bodyH); c.stroke();
  }
  if (look.pocket) { // kangaroo pocket
    const py0 = bodyTop + bodyH * 0.56, py1 = bodyTop + bodyH * 0.97, pw = bodyW * 0.3;
    c.fillStyle = "rgba(0,0,0,.14)"; c.strokeStyle = INK; c.lineWidth = 5 * S; c.beginPath(); c.moveTo(cx - pw * 0.8, py0); c.lineTo(cx + pw * 0.8, py0); c.lineTo(cx + pw * 1.15, py1); c.lineTo(cx - pw * 1.15, py1); c.closePath(); c.fill(); c.stroke();
    c.lineWidth = 3.5 * S; c.beginPath(); c.moveTo(cx - pw * 0.8, py0 + 2 * S); c.lineTo(cx - pw * 1.0, py0 + 26 * S); c.moveTo(cx + pw * 0.8, py0 + 2 * S); c.lineTo(cx + pw * 1.0, py0 + 26 * S); c.stroke();
  }
  // form shading (right side darker, bottom darker)
  const g = c.createLinearGradient(cx - bodyW / 2, 0, cx + bodyW / 2, 0); g.addColorStop(0, "rgba(255,255,255,.10)"); g.addColorStop(0.55, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,20,.34)"); c.fillStyle = g; c.fillRect(cx - bodyW, bodyTop - 20, bodyW * 2, bodyH + 40);
  c.restore();
  c.lineWidth = 10 * S; torso(); c.stroke();
  if (look.badge) { const sw = Math.sin(p.t * 0.15) * 2 * S + (moving ? Math.sin(w!) * 4 * S : 0); c.fillStyle = "#fff"; c.strokeStyle = INK; c.lineWidth = 4 * S; c.fillRect(cx + 22 * S + sw, bodyTop + bodyH * 0.42, 36 * S, 46 * S); c.strokeRect(cx + 22 * S + sw, bodyTop + bodyH * 0.42, 36 * S, 46 * S); c.fillStyle = look.badge; c.fillRect(cx + 26 * S + sw, bodyTop + bodyH * 0.42 + 4 * S, 28 * S, 11 * S); c.fillStyle = "#99a"; c.fillRect(cx + 28 * S + sw, bodyTop + bodyH * 0.42 + 22 * S, 24 * S, 4 * S); c.fillRect(cx + 28 * S + sw, bodyTop + bodyH * 0.42 + 31 * S, 16 * S, 4 * S); }
  if (look.dress) { // A-line skirt over the legs
    const y0 = bodyTop + bodyH * 0.6, y1 = bodyTop + bodyH + 48 * S, w0 = bodyW * 0.48, w1 = bodyW * 0.66, sw3 = moving ? Math.sin(w! * 2) * 4 * S : Math.sin(p.t * 0.15) * 1.5 * S;
    c.fillStyle = look.dress; c.strokeStyle = INK; c.lineWidth = 8 * S; c.beginPath(); c.moveTo(cx - w0, y0); c.lineTo(cx - w1 + sw3, y1);
    for (let i = 0; i < 4; i++) { const xa = cx - w1 + sw3 + (i + 0.5) * (2 * w1 / 4), xb = cx - w1 + sw3 + (i + 1) * (2 * w1 / 4); c.quadraticCurveTo(xa, y1 + 10 * S, xb, y1); }
    c.lineTo(cx + w0, y0); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = "rgba(255,255,255,.28)"; c.fillRect(cx - w1 + 12 * S + sw3, y1 - 16 * S, 2 * w1 - 24 * S, 6 * S);
    c.fillStyle = "rgba(0,0,0,.18)"; c.beginPath(); c.moveTo(cx + w0 * 0.3, y0); c.lineTo(cx + w1 * 0.55 + sw3, y1); c.lineTo(cx + w1 * 0.95 + sw3, y1); c.lineTo(cx + w0, y0); c.fill();
  }
  if (look.head === "orb" && look.pocket) { // hood collar behind the head + white drawstrings with tips
    c.lineWidth = 8 * S; c.fillStyle = look.body; c.beginPath(); c.ellipse(hxBase, bodyTop + 2 * S, 58 * S, 24 * S, 0, 0, 7); c.fill(); c.stroke();
    c.fillStyle = "rgba(0,0,0,.2)"; c.beginPath(); c.ellipse(hxBase, bodyTop + 6 * S, 40 * S, 14 * S, 0, 0, 7); c.fill();
    for (const s of [-1, 1]) {
      const sw2 = Math.sin(p.t * 0.17 + s) * 2.5 * S + (moving ? Math.sin(w! * 2 + s) * 4 * S : 0), x0 = cx + s * 17 * S, y0 = bodyTop + 14 * S, x1 = x0 + s * 3 * S + sw2 + s * 34 * S * zap, y1 = bodyTop + 74 * S - 110 * S * zap;
      c.lineCap = "round"; c.strokeStyle = INK; c.lineWidth = 11 * S; c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(x0 + sw2 * 0.4, (y0 + y1) / 2, x1, y1); c.stroke();
      c.strokeStyle = "#fff"; c.lineWidth = 5.5 * S; c.stroke(); c.strokeStyle = INK;
      c.fillStyle = "#fff"; c.lineWidth = 4 * S; c.beginPath(); c.roundRect(x1 - 5 * S, y1 - 2 * S, 10 * S, 14 * S, 4 * S); c.fill(); c.stroke();
    }
  }
  // head
  const hy = hyBase + cr * hr * 0.6 + Math.sin(p.t * 0.12) * 1.5 * S + (moving ? Math.sin((w ?? 0) * 2) * 3 * S * amp : 0), hx = hxBase;
  if (look.head === "orb") { drawOrbHair(c, S, hx, hy, hr, p, look, false); drawOrbHead(c, S, hx, hy, hr, p, nerv); drawOrbHair(c, S, hx, hy, hr, p, look, true); if (look.glasses) { c.strokeStyle = "#fff"; c.lineWidth = 5 * S; for (const ex of [hx - hr * 0.37, hx + hr * 0.37]) { c.beginPath(); c.arc(ex, hy - hr * 0.04, 29 * S, 0, 7); c.stroke(); } c.beginPath(); c.moveTo(hx - hr * 0.37 + 29 * S, hy - hr * 0.08); c.lineTo(hx + hr * 0.37 - 29 * S, hy - hr * 0.08); c.stroke(); c.strokeStyle = INK; } drawSweat(c, S, hx, hy, hr, p); if (cr > 0.35) drawLegs(); if (zap > 0.3) drawZap(c, S, hx, hy, hr, p.t, zap); if (look.hat) { c.fillStyle = look.hat; c.strokeStyle = INK; c.lineWidth = 8 * S; c.beginPath(); c.ellipse(hx, hy - hr * 0.8, hr * 0.95, hr * 0.28, 0, Math.PI, 0); c.fill(); c.stroke(); } c.restore(); return; }
  const hc = look.hairColor ?? "#2a1a12", hair = look.hair ?? "none";
  c.lineWidth = 11 * S;
  if (hair === "bob") { c.fillStyle = hc; c.beginPath(); c.ellipse(hx, hy + hr * 0.18, hr * 1.05, hr * 1.12, 0, 0, 7); c.fill(); c.stroke(); }
  c.fillStyle = look.skin; c.beginPath(); c.arc(hx, hy, hair === "bob" ? hr * 0.88 : hr, 0, 7); c.fill();
  c.save(); c.beginPath(); c.arc(hx, hy, hair === "bob" ? hr * 0.88 : hr, 0, 7); c.clip();
  const hg = c.createRadialGradient(hx - hr * 0.35, hy - hr * 0.35, hr * 0.1, hx, hy, hr * 1.1); hg.addColorStop(0, "rgba(255,255,255,.28)"); hg.addColorStop(0.6, "rgba(0,0,0,0)"); hg.addColorStop(1, "rgba(60,20,0,.25)"); c.fillStyle = hg; c.fillRect(hx - hr, hy - hr, hr * 2, hr * 2);
  if (nerv > 0.2 || p.mood === "shock" || p.mood === "worry") { c.fillStyle = `rgba(255,90,90,${0.18 + nerv * 0.2})`; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(hx + s * hr * 0.55, hy + hr * 0.3, hr * 0.2, hr * 0.12, 0, 0, 7); c.fill(); } }
  c.restore(); c.strokeStyle = INK; c.lineWidth = 11 * S; c.beginPath(); c.arc(hx, hy, hair === "bob" ? hr * 0.88 : hr, 0, 7); c.stroke();
  if (hair !== "none" && hair !== "bob") {
    c.fillStyle = hair === "grey" ? "#a9aab4" : hc; c.lineWidth = 8 * S; c.beginPath(); c.arc(hx, hy, hr - 4 * S, Math.PI * 1.04, Math.PI * 1.96);
    if (hair === "swept") c.quadraticCurveTo(hx + hr * 0.35, hy - hr * 0.7, hx - hr * 0.95, hy - hr * 0.18); else c.quadraticCurveTo(hx, hy - hr * 0.3, hx - hr * 0.95, hy - hr * 0.3);
    c.fill(); c.stroke();
    c.strokeStyle = "rgba(255,255,255,.25)"; c.lineWidth = 4 * S; c.beginPath(); c.arc(hx, hy, hr * 0.78, Math.PI * 1.2, Math.PI * 1.45); c.stroke(); c.strokeStyle = INK;
  }
  if (hair === "bob") { c.fillStyle = hc; c.lineWidth = 7 * S; c.beginPath(); c.arc(hx, hy - hr * 0.1, hr * 0.85, Math.PI * 1.03, Math.PI * 1.97); c.quadraticCurveTo(hx, hy - hr * 0.4, hx - hr * 0.82, hy - hr * 0.1); c.fill(); }
  // face
  c.lineWidth = 6 * S; c.strokeStyle = INK; const m = p.mood ?? "smile";
  const blink = (p.t % 100) > 96, eyeY = hy + hr * 0.03, ex0 = hx - hr * 0.38, ex1 = hx + hr * 0.38;
  const dartX = (nerv ? Math.sin(p.t * 0.33) * 6 * S * nerv : 0) + (p.lookX ?? 0) * 7 * S;
  const eye = (ex: number) => {
    if (m === "grin" || m === "laugh") { c.beginPath(); c.arc(ex, eyeY + 9 * S, 16 * S, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); return; }
    if (blink) { c.beginPath(); c.moveTo(ex - 14 * S, eyeY); c.lineTo(ex + 14 * S, eyeY); c.stroke(); return; }
    const r = m === "shock" ? 23 * S : 14.5 * S; c.fillStyle = "#fff"; c.beginPath(); c.arc(ex, eyeY, r, 0, 7); c.fill(); c.stroke();
    c.fillStyle = INK; c.beginPath(); c.arc(ex + dartX, eyeY + 1, m === "shock" ? 4.5 * S : 5.8 * S, 0, 7); c.fill();
    c.fillStyle = "#fff"; c.beginPath(); c.arc(ex + dartX - 1.5 * S, eyeY - 1.5 * S, 1.6 * S, 0, 7); c.fill();
  };
  eye(ex0); eye(ex1);
  c.lineWidth = 6 * S; c.strokeStyle = INK; c.beginPath();
  if (m === "angry") { c.moveTo(ex0 - 20 * S, eyeY - 32 * S); c.lineTo(ex0 + 16 * S, eyeY - 17 * S); c.moveTo(ex1 + 20 * S, eyeY - 32 * S); c.lineTo(ex1 - 16 * S, eyeY - 17 * S); }
  else if (m === "worry" || m === "gulp") { const tw = nerv ? Math.sin(p.t * 0.7) * 3 * S : 0; c.moveTo(ex0 - 16 * S, eyeY - 16 * S + tw); c.lineTo(ex0 + 16 * S, eyeY - 32 * S); c.moveTo(ex1 + 16 * S, eyeY - 16 * S - tw); c.lineTo(ex1 - 16 * S, eyeY - 32 * S); }
  else if (m === "shock") { c.moveTo(ex0 - 16 * S, eyeY - 40 * S); c.lineTo(ex0 + 16 * S, eyeY - 40 * S); c.moveTo(ex1 - 16 * S, eyeY - 40 * S); c.lineTo(ex1 + 16 * S, eyeY - 40 * S); }
  else if (m === "deadpan") { c.moveTo(ex0 - 16 * S, eyeY - 26 * S); c.lineTo(ex0 + 16 * S, eyeY - 22 * S); c.moveTo(ex1 - 16 * S, eyeY - 22 * S); c.lineTo(ex1 + 16 * S, eyeY - 26 * S); }
  c.stroke();
  const my = hy + hr * 0.46; c.beginPath();
  if (m === "grin" || m === "laugh") { c.fillStyle = "#fff"; c.roundRect(hx - 34 * S, my - 12 * S, 68 * S, m === "laugh" ? 46 * S : 30 * S, 9 * S); c.fill(); c.stroke(); c.lineWidth = 3 * S; for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(hx + i * 13 * S, my - 12 * S); c.lineTo(hx + i * 13 * S, my + 18 * S); c.stroke(); } }
  else if (m === "shock") { c.fillStyle = "#3a1020"; c.ellipse(hx, my + 8 * S, 13 * S, 21 * S, 0, 0, 7); c.fill(); c.stroke(); }
  else if (m === "worry" || m === "gulp") { const wob = nerv ? Math.sin(p.t * 1.9) * 3 * S : 0; c.moveTo(hx - 26 * S, my + 12 * S); c.quadraticCurveTo(hx, my - 6 * S + wob, hx + 26 * S, my + 12 * S); c.stroke(); }
  else if (m === "angry") { c.moveTo(hx - 26 * S, my + 14 * S); c.quadraticCurveTo(hx, my - 8 * S, hx + 26 * S, my + 14 * S); c.stroke(); }
  else if (m === "deadpan") { c.moveTo(hx - 20 * S, my + 4 * S); c.lineTo(hx + 20 * S, my + 4 * S); c.stroke(); }
  else { c.arc(hx, my - 14 * S, 30 * S, 0.35, Math.PI - 0.35); c.stroke(); }
  if (look.glasses) { c.lineWidth = 6 * S; c.fillStyle = "rgba(190,225,255,.28)"; for (const ex of [ex0, ex1]) { c.beginPath(); c.arc(ex, eyeY, 28 * S, 0, 7); c.fill(); c.stroke(); } c.beginPath(); c.moveTo(ex0 + 28 * S, eyeY); c.lineTo(ex1 - 28 * S, eyeY); c.stroke(); }
  // sweat: drops sliding down the face + flung drops
  const sw = p.sweat ?? 0;
  if (sw > 0) {
    c.fillStyle = "#9bdcff"; c.strokeStyle = "#3f8fc4"; c.lineWidth = 3 * S;
    for (let k = 0; k < 3; k++) {
      const u = ((p.t * 0.035 + k / 3) % 1), x = hx + hr * (0.7 + 0.1 * k) * (k % 2 ? -1 : 1), y = hy - hr * 0.6 + u * hr * 1.4, r = (1 - u * 0.5) * 11 * S * sw;
      c.beginPath(); c.moveTo(x, y - r * 1.6); c.quadraticCurveTo(x + r, y, x, y + r * 0.6); c.quadraticCurveTo(x - r, y, x, y - r * 1.6); c.fill(); c.stroke();
    }
    if (sw > 0.6) for (let k = 0; k < 2; k++) { const u = ((p.t * 0.06 + k * 0.5) % 1), dir = k ? -1 : 1, x = hx + dir * (hr + u * 70 * S), y = hy - hr * 0.5 - Math.sin(u * Math.PI) * 40 * S + u * u * 60 * S; c.globalAlpha = 1 - u; c.beginPath(); c.arc(x, y, 6 * S, 0, 7); c.fill(); c.globalAlpha = 1; }
  }
  if (look.hat) { c.fillStyle = look.hat; c.lineWidth = 8 * S; c.beginPath(); c.ellipse(hx, hy - hr * 0.8, hr * 0.95, hr * 0.28, 0, Math.PI, 0); c.fill(); c.stroke(); }
  if (cr > 0.35) drawLegs();
  c.restore();
}

function drawSweat(c: CanvasRenderingContext2D, S: number, hx: number, hy: number, hr: number, p: Pose) {
  const sw = p.sweat ?? 0; if (sw <= 0) return;
  c.fillStyle = "#9bdcff"; c.strokeStyle = "#3f8fc4"; c.lineWidth = 3 * S;
  for (let k = 0; k < 3; k++) {
    const u = ((p.t * 0.035 + k / 3) % 1), x = hx + hr * (0.7 + 0.1 * k) * (k % 2 ? -1 : 1), y = hy - hr * 0.6 + u * hr * 1.4, r = (1 - u * 0.5) * 11 * S * sw;
    c.beginPath(); c.moveTo(x, y - r * 1.6); c.quadraticCurveTo(x + r, y, x, y + r * 0.6); c.quadraticCurveTo(x - r, y, x, y - r * 1.6); c.fill(); c.stroke();
  }
  if (sw > 0.6) for (let k = 0; k < 2; k++) { const u = ((p.t * 0.06 + k * 0.5) % 1), dir = k ? -1 : 1, x = hx + dir * (hr + u * 70 * S), y = hy - hr * 0.5 - Math.sin(u * Math.PI) * 40 * S + u * u * 60 * S; c.globalAlpha = 1 - u; c.beginPath(); c.arc(x, y, 6 * S, 0, 7); c.fill(); c.globalAlpha = 1; }
}

// Default hero head: glossy black sphere, big white eyes (pupils move + react), small mouth that follows p.talk
function drawOrbHead(c: CanvasRenderingContext2D, S: number, hx: number, hy: number, hr: number, p: Pose, nerv: number) {
  const m = p.mood ?? "smile", W = "#ffffff";
  // sphere
  const g = c.createRadialGradient(hx - hr * 0.38, hy - hr * 0.42, hr * 0.08, hx, hy, hr * 1.05);
  g.addColorStop(0, "#5a5e74"); g.addColorStop(0.18, "#25272f"); g.addColorStop(0.7, "#0c0d13"); g.addColorStop(1, "#030307");
  c.fillStyle = g; c.strokeStyle = INK; c.lineWidth = 11 * S; c.beginPath(); c.arc(hx, hy, hr, 0, 7); c.fill(); c.stroke();
  c.save(); c.beginPath(); c.arc(hx, hy, hr - 3 * S, 0, 7); c.clip();
  c.strokeStyle = "rgba(110,160,255,.38)"; c.lineWidth = 7 * S; c.beginPath(); c.arc(hx, hy, hr - 6 * S, 0.15, 1.25); c.stroke(); // cool rim light
  c.restore();
  c.fillStyle = "rgba(255,255,255,.9)"; c.beginPath(); c.ellipse(hx - hr * 0.5, hy - hr * 0.56, hr * 0.2, hr * 0.095, -0.62, 0, 7); c.fill(); // specular
  c.fillStyle = "rgba(255,255,255,.55)"; c.beginPath(); c.arc(hx - hr * 0.2, hy - hr * 0.8, hr * 0.045, 0, 7); c.fill();
  if (p.back) return;
  // eyes
  const blink = (p.t % 100) > 96, eyeY = hy - hr * 0.04, ex0 = hx - hr * 0.37, ex1 = hx + hr * 0.37;
  const R = m === "shock" ? 27 * S : m === "deadpan" ? 20 * S : 22.5 * S;
  const lx = ((p.lookX ?? 0) + (nerv ? Math.sin(p.t * 0.33) * 0.9 * nerv : 0)) * 7 * S, ly = (p.lookY ?? 0) * 6 * S;
  c.lineWidth = 5 * S;
  for (const ex of [ex0, ex1]) {
    if (m === "grin" || m === "laugh") { c.strokeStyle = W; c.lineWidth = 6.5 * S; c.beginPath(); c.arc(ex, eyeY + 10 * S, 17 * S, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); continue; }
    if (blink) { c.strokeStyle = W; c.lineWidth = 6 * S; c.beginPath(); c.moveTo(ex - 16 * S, eyeY); c.lineTo(ex + 16 * S, eyeY); c.stroke(); continue; }
    c.fillStyle = W; c.strokeStyle = INK; c.beginPath(); c.ellipse(ex, eyeY, R, R * (m === "deadpan" ? 0.8 : 1.04), 0, 0, 7); c.fill(); c.stroke();
    const pr = (m === "shock" ? 7 : 12.5) * S, mx = (R - pr) * 0.82, px = Math.max(-mx, Math.min(mx, lx)), py = Math.max(-mx, Math.min(mx, ly + (m === "worry" ? 3 * S : 0)));
    c.fillStyle = INK; c.beginPath(); c.arc(ex + px, eyeY + py, pr, 0, 7); c.fill();
    c.fillStyle = W; c.beginPath(); c.arc(ex + px - pr * 0.32, eyeY + py - pr * 0.34, pr * 0.3, 0, 7); c.fill();
    if (m === "deadpan") { c.fillStyle = "#0b0d14"; c.fillRect(ex - R - 2 * S, eyeY - R - 2 * S, R * 2 + 4 * S, R * 0.62); } // heavy lid
  }
  // brows (white, readable on black)
  c.strokeStyle = W; c.lineWidth = 6 * S; c.lineCap = "round"; c.beginPath();
  const by = eyeY - R - 12 * S, tw = nerv ? Math.sin(p.t * 0.7) * 3 * S : 0;
  if (m === "angry") { c.moveTo(ex0 - 22 * S, by - 8 * S); c.lineTo(ex0 + 18 * S, by + 8 * S); c.moveTo(ex1 + 22 * S, by - 8 * S); c.lineTo(ex1 - 18 * S, by + 8 * S); }
  else if (m === "worry" || m === "gulp") { c.moveTo(ex0 - 18 * S, by + 8 * S + tw); c.lineTo(ex0 + 18 * S, by - 8 * S); c.moveTo(ex1 + 18 * S, by + 8 * S - tw); c.lineTo(ex1 - 18 * S, by - 8 * S); }
  else if (m === "shock") { c.moveTo(ex0 - 17 * S, by - 12 * S); c.quadraticCurveTo(ex0, by - 22 * S, ex0 + 17 * S, by - 12 * S); c.moveTo(ex1 - 17 * S, by - 12 * S); c.quadraticCurveTo(ex1, by - 22 * S, ex1 + 17 * S, by - 12 * S); }
  else if (m === "deadpan") { c.moveTo(ex0 - 16 * S, by + 2 * S); c.lineTo(ex0 + 16 * S, by + 5 * S); c.moveTo(ex1 - 16 * S, by + 5 * S); c.lineTo(ex1 + 16 * S, by + 2 * S); }
  else { c.moveTo(ex0 - 16 * S, by + 2 * S); c.quadraticCurveTo(ex0, by - 6 * S, ex0 + 16 * S, by + 2 * S); c.moveTo(ex1 - 16 * S, by + 2 * S); c.quadraticCurveTo(ex1, by - 6 * S, ex1 + 16 * S, by + 2 * S); }
  c.stroke();
  // mouth: small + simple, opens/closes with the voice
  const my = hy + hr * 0.5, tk = Math.max(0, Math.min(1, p.talk ?? 0));
  c.strokeStyle = W; c.lineWidth = 4.5 * S; c.fillStyle = "#4a1020";
  const open = (rw: number, rh: number) => { c.beginPath(); c.ellipse(hx, my + rh * 0.4, rw, rh, 0, 0, 7); c.fill(); c.stroke(); };
  if (m === "shock") open(10 * S + tk * 2 * S, 17 * S + tk * 4 * S);
  else if (tk > 0.06) open(9 * S + tk * 5 * S, 2.5 * S + tk * 15 * S);
  else if (m === "grin" || m === "laugh") { c.beginPath(); c.arc(hx, my - 8 * S, 20 * S, 0.25, Math.PI - 0.25); c.stroke(); }
  else if (m === "worry" || m === "gulp") { c.beginPath(); c.moveTo(hx - 14 * S, my + 8 * S); c.quadraticCurveTo(hx, my - 2 * S + (nerv ? Math.sin(p.t * 1.9) * 2 * S : 0), hx + 14 * S, my + 8 * S); c.stroke(); }
  else if (m === "angry") { c.beginPath(); c.moveTo(hx - 15 * S, my + 8 * S); c.quadraticCurveTo(hx, my - 3 * S, hx + 15 * S, my + 8 * S); c.stroke(); }
  else if (m === "deadpan") { c.beginPath(); c.moveTo(hx - 12 * S, my + 4 * S); c.lineTo(hx + 12 * S, my + 4 * S); c.stroke(); }
  else { c.beginPath(); c.arc(hx, my - 10 * S, 17 * S, 0.45, Math.PI - 0.45); c.stroke(); }
}

// hair / caps for orb heads. back = drawn behind the sphere (ponytail, bun, cap brim when worn backwards)
function drawOrbHair(c: CanvasRenderingContext2D, S: number, hx: number, hy: number, hr: number, p: Pose, look: Look, front: boolean) {
  const zap = p.zap ?? 0; const hc = look.hairColor ?? "#7a4a2a", st = look.orbHair; c.strokeStyle = INK; c.lineJoin = "round";
  const swing = Math.sin(p.t * 0.16) * 0.06 + (p.walk !== undefined && (p.speed ?? 0) > 0 ? Math.sin(p.walk * 2) * 0.12 : 0);
  if (!front) {
    if (st === "ponytail") { c.save(); c.translate(hx + hr * 0.82, hy - hr * 0.5); c.rotate(-0.15 + swing * (1 - zap) - 2.1 * zap + Math.sin(p.t * 1.3) * 0.06 * zap); c.fillStyle = hc; c.lineWidth = 7 * S; c.beginPath(); c.moveTo(-18 * S, 0); c.quadraticCurveTo(hr * 1.0, hr * 0.05, hr * 0.62, hr * 1.25); c.quadraticCurveTo(hr * 0.35, hr * 0.55, 14 * S, 16 * S); c.closePath(); c.fill(); c.stroke(); c.restore(); }
    if (st === "bun") { c.fillStyle = hc; c.lineWidth = 7 * S; c.beginPath(); c.arc(hx + hr * 0.1, hy - hr * 1.02, hr * 0.36, 0, 7); c.fill(); c.stroke(); c.strokeStyle = "rgba(255,255,255,.3)"; c.lineWidth = 4 * S; c.beginPath(); c.arc(hx + hr * 0.1, hy - hr * 1.02, hr * 0.2, 3.6, 5.2); c.stroke(); }
    if (st === "bob") { c.fillStyle = hc; c.lineWidth = 7 * S; c.beginPath(); c.moveTo(hx - hr * 1.12, hy - hr * 0.2); c.lineTo(hx - hr * 1.15, hy + hr * 0.95); c.lineTo(hx + hr * 1.15, hy + hr * 0.95); c.lineTo(hx + hr * 1.12, hy - hr * 0.2); c.arc(hx, hy - hr * 0.1, hr * 1.12, 0, Math.PI, true); c.closePath(); c.fill(); c.stroke(); c.strokeStyle = "rgba(255,255,255,.18)"; c.lineWidth = 4 * S; for (const dx of [-0.95, 0.95]) { c.beginPath(); c.moveTo(hx + dx * hr, hy); c.lineTo(hx + dx * hr, hy + hr * 0.85); c.stroke(); } c.strokeStyle = INK; }
    if (st === "nemes") { c.lineWidth = 7 * S; c.beginPath(); c.moveTo(hx - hr * 1.1, hy - hr * 0.3); c.lineTo(hx - hr * 1.45, hy + hr * 1.05); c.lineTo(hx + hr * 1.45, hy + hr * 1.05); c.lineTo(hx + hr * 1.1, hy - hr * 0.3); c.closePath(); c.fillStyle = "#ffd23a"; c.fill(); c.save(); c.clip(); c.fillStyle = "#2a5fd0"; for (let i = 0; i < 8; i++) c.fillRect(hx - hr * 1.6, hy - hr * 0.3 + i * hr * 0.19, hr * 3.2, hr * 0.095); c.restore(); c.stroke(); }
    if (look.cap && look.capBack) { c.fillStyle = look.cap; c.lineWidth = 6 * S; c.beginPath(); c.ellipse(hx - hr * 0.45, hy - hr * 0.88, hr * 0.55, hr * 0.16, -0.35, 0, 7); c.fill(); c.stroke(); }
    return;
  }
  if (st && st !== "nemes" && st !== "helmet") { // hair cap on top of the sphere
    c.fillStyle = hc; c.lineWidth = 7 * S; c.beginPath(); c.arc(hx, hy, hr - 2 * S, Math.PI * 1.08, Math.PI * 1.92);
    c.quadraticCurveTo(hx + hr * 0.25, hy - hr * 0.52, hx, hy - hr * 0.58); c.quadraticCurveTo(hx - hr * 0.3, hy - hr * 0.5, hx - hr * 0.93, hy - hr * 0.34); c.fill(); c.stroke();
    c.strokeStyle = "rgba(255,255,255,.3)"; c.lineWidth = 4 * S; c.beginPath(); c.arc(hx, hy, hr * 0.8, Math.PI * 1.22, Math.PI * 1.42); c.stroke(); c.strokeStyle = INK;
    if (st === "curly") { c.fillStyle = hc; c.lineWidth = 5 * S; for (let i = 0; i < 9; i++) { const a = Math.PI * (1.0 + i / 8), r = hr * 0.98; c.beginPath(); c.arc(hx + Math.cos(a) * r, hy + Math.sin(a) * r + (i === 0 || i === 8 ? hr * 0.12 : 0), hr * 0.2, 0, 7); c.fill(); c.stroke(); } }
    if (st === "bob") { c.fillStyle = hc; c.lineWidth = 6 * S; c.beginPath(); c.moveTo(hx - hr * 0.93, hy - hr * 0.34); c.lineTo(hx - hr * 0.9, hy - hr * 0.22); c.lineTo(hx + hr * 0.9, hy - hr * 0.22); c.lineTo(hx + hr * 0.93, hy - hr * 0.34); c.arc(hx, hy, hr - 2 * S, Math.PI * 1.92, Math.PI * 1.08, true); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = "#ffd23a"; c.lineWidth = 5 * S; c.beginPath(); c.arc(hx, hy + hr * 0.05, hr * 1.0, Math.PI * 1.13, Math.PI * 1.87); c.arc(hx, hy + hr * 0.05, hr * 0.86, Math.PI * 1.87, Math.PI * 1.13, true); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = "#ffd23a"; c.beginPath(); c.moveTo(hx - hr * 0.08, hy - hr * 0.86); c.quadraticCurveTo(hx - hr * 0.16, hy - hr * 1.2, hx + hr * 0.02, hy - hr * 1.22); c.quadraticCurveTo(hx + hr * 0.16, hy - hr * 1.1, hx + hr * 0.08, hy - hr * 0.86); c.closePath(); c.fill(); c.stroke(); c.fillStyle = "#e5233a"; c.beginPath(); c.arc(hx, hy - hr * 1.08, hr * 0.05, 0, 7); c.fill(); }
    if (st === "laurel") { c.fillStyle = "#3f9a3a"; c.lineWidth = 3 * S; for (let i = 0; i < 11; i++) { const a = Math.PI * (1.05 + i * 0.09), x = hx + Math.cos(a) * hr * 0.98, y = hy + Math.sin(a) * hr * 0.98; c.beginPath(); c.ellipse(x, y, hr * 0.14, hr * 0.07, a + 1.2, 0, 7); c.fill(); c.stroke(); } }
    if (st === "ponytail") { c.fillStyle = look.scrunchie ?? "#ff5fa8"; c.lineWidth = 5 * S; c.beginPath(); c.ellipse(hx + hr * 0.84, hy - hr * 0.5, hr * 0.13, hr * 0.2, 0.3, 0, 7); c.fill(); c.stroke(); }
  }
  if (st === "nemes") { c.lineWidth = 7 * S; c.beginPath(); c.arc(hx, hy - hr * 0.02, hr * 1.04, Math.PI * 1.04, Math.PI * 1.96); c.lineTo(hx + hr * 0.95, hy - hr * 0.3); c.quadraticCurveTo(hx, hy - hr * 0.5, hx - hr * 0.95, hy - hr * 0.3); c.closePath(); c.fillStyle = "#ffd23a"; c.fill(); c.save(); c.clip(); c.fillStyle = "#2a5fd0"; for (let i = 0; i < 6; i++) c.fillRect(hx - hr * 1.2, hy - hr * 1.1 + i * hr * 0.17, hr * 2.4, hr * 0.085); c.restore(); c.stroke();
    c.fillStyle = "#ffd23a"; c.beginPath(); c.ellipse(hx, hy - hr * 0.42, hr * 0.1, hr * 0.16, 0, 0, 7); c.fill(); c.stroke(); }
  if (st === "helmet") { c.lineWidth = 7 * S; c.fillStyle = "#d9a441"; c.beginPath(); c.arc(hx, hy, hr * 1.04, Math.PI * 1.0, Math.PI * 2.0); c.lineTo(hx + hr * 1.04, hy + hr * 0.25); c.lineTo(hx + hr * 0.7, hy + hr * 0.25); c.lineTo(hx + hr * 0.62, hy - hr * 0.3); c.lineTo(hx - hr * 0.62, hy - hr * 0.3); c.lineTo(hx - hr * 0.7, hy + hr * 0.25); c.lineTo(hx - hr * 1.04, hy + hr * 0.25); c.closePath(); c.fill(); c.stroke();
    c.fillRect(hx - hr * 0.07, hy - hr * 0.3, hr * 0.14, hr * 0.38); c.strokeRect(hx - hr * 0.07, hy - hr * 0.3, hr * 0.14, hr * 0.38);
    c.fillStyle = "#e5233a"; c.beginPath(); c.moveTo(hx - hr * 0.95, hy - hr * 0.95); c.quadraticCurveTo(hx - hr * 0.2, hy - hr * 1.75, hx + hr * 0.9, hy - hr * 1.05); c.quadraticCurveTo(hx, hy - hr * 1.2, hx - hr * 0.95, hy - hr * 0.95); c.fill(); c.stroke(); }
  if (look.collar) { c.fillStyle = look.collar; c.lineWidth = 5 * S; c.beginPath(); c.arc(hx, hy + hr * 0.62, hr * 0.78, Math.PI * 0.12, Math.PI * 0.88); c.arc(hx, hy + hr * 0.62, hr * 0.5, Math.PI * 0.88, Math.PI * 0.12, true); c.closePath(); c.fill(); c.stroke(); c.fillStyle = "#2a8fd0"; for (let i = 0; i < 5; i++) { const a = Math.PI * (0.22 + i * 0.14); c.beginPath(); c.arc(hx + Math.cos(a) * hr * 0.64, hy + hr * 0.62 + Math.sin(a) * hr * 0.64, hr * 0.06, 0, 7); c.fill(); } }
  if (look.cap) { // cap dome (+ forward brim)
    c.fillStyle = look.cap; c.lineWidth = 7 * S; c.beginPath(); c.arc(hx, hy - hr * 0.02, hr * 1.02, Math.PI * 1.06, Math.PI * 1.94); c.quadraticCurveTo(hx, hy - hr * 0.62, hx - hr * 1.0, hy - hr * 0.33); c.fill(); c.stroke();
    c.strokeStyle = "rgba(0,0,0,.25)"; c.lineWidth = 3 * S; c.beginPath(); c.moveTo(hx, hy - hr * 1.0); c.lineTo(hx, hy - hr * 0.6); c.stroke(); c.strokeStyle = INK;
    c.fillStyle = INK; c.beginPath(); c.arc(hx, hy - hr * 1.0, 5 * S, 0, 7); c.fill();
    if (!look.capBack) { c.fillStyle = "#e3a910"; c.lineWidth = 7 * S; c.beginPath(); c.moveTo(hx - hr * 0.95, hy - hr * 0.42); c.quadraticCurveTo(hx + hr * 0.2, hy - hr * 0.62, hx + hr * 1.45, hy - hr * 0.3); c.quadraticCurveTo(hx + hr * 0.4, hy - hr * 0.12, hx - hr * 0.95, hy - hr * 0.42); c.fill(); c.stroke(); }
    else { c.fillStyle = "#111"; c.beginPath(); c.ellipse(hx, hy - hr * 0.55, hr * 0.22, hr * 0.08, 0, Math.PI, 0); c.fill(); }
    if (look.badge === "fire") { c.fillStyle = "#e5233a"; c.beginPath(); c.arc(hx, hy - hr * 0.8, hr * 0.13, 0, 7); c.fill(); c.lineWidth = 3 * S; c.stroke(); }
  }
}

// ---------- Biscoito: black cat, amber eyes, yellow collar (side view, faces right; flip for left) ----------
export type CatPose = { t: number; walk?: number; speed?: number; flip?: boolean; mood?: "calm" | "happy" | "shock" | "sleep"; lookX?: number; sit?: number; tail?: number; jump?: number };
export function drawCat(c: CanvasRenderingContext2D, W: number, H: number, p: CatPose) {
  c.clearRect(0, 0, W, H); c.save(); if (p.flip) { c.translate(W, 0); c.scale(-1, 1); }
  const S = W / 400, gy = H * 0.983, mv = p.walk !== undefined && (p.speed ?? 0) > 0, w = p.walk ?? 0, amp = p.speed ?? 0, sit = p.sit ?? 0;
  const BODY = "#1b1c25", RIM = "rgba(140,160,255,.45)"; c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = INK;
  const bx = W * 0.47, by = gy - 120 * S - (mv ? Math.abs(Math.sin(w)) * 6 * S * amp : 0) + sit * 22 * S - (p.jump ?? 0) * 60 * S, bw = 120 * S, bh = 58 * S;
  // tail
  const tw = Math.sin(p.t * 0.12 * (1 + (p.tail ?? 0) * 3)) * 0.5 + (p.mood === "shock" ? -0.9 : 0);
  c.lineWidth = 26 * S; c.beginPath(); c.moveTo(bx - bw * 0.85, by); c.quadraticCurveTo(bx - bw * 1.35, by - 40 * S + tw * 20 * S, bx - bw * 1.25 + tw * 40 * S, by - 120 * S + (p.mood === "shock" ? -20 * S : 0)); c.stroke();
  c.strokeStyle = BODY; c.lineWidth = 15 * S; c.stroke(); c.strokeStyle = INK;
  // legs (back pair darker)
  for (const [lx, ph, back] of [[-0.62, 0, 1], [0.55, Math.PI, 1], [-0.42, Math.PI, 0], [0.75, 0, 0]] as [number, number, number][]) {
    const sw = mv ? Math.sin(w + ph) * 26 * S * amp : 0, lift = mv ? Math.max(0, Math.cos(w + ph)) * 12 * S * amp : 0;
    const x0 = bx + lx * bw, x1 = x0 + sw, y1 = gy - 8 * S - lift - (p.jump ?? 0) * 60 * S;
    const yy = sit > 0.5 && lx < 0 ? y1 : y1;
    c.lineWidth = 22 * S; c.strokeStyle = INK; c.beginPath(); c.moveTo(x0, by + 10 * S); c.lineTo(x1, yy); c.stroke();
    c.strokeStyle = back ? "#121219" : BODY; c.lineWidth = 12 * S; c.stroke();
    c.fillStyle = back ? "#121219" : BODY; c.lineWidth = 5 * S; c.strokeStyle = INK; c.beginPath(); c.ellipse(x1 + 6 * S, yy + 2 * S, 16 * S, 9 * S, 0, 0, 7); c.fill(); c.stroke();
  }
  // body
  c.fillStyle = BODY; c.lineWidth = 9 * S; c.beginPath(); c.ellipse(bx, by, bw, bh, -sit * 0.35, 0, 7); c.fill(); c.stroke();
  c.strokeStyle = RIM; c.lineWidth = 5 * S; c.beginPath(); c.ellipse(bx, by, bw - 10 * S, bh - 10 * S, -sit * 0.35, 3.6, 5.6); c.stroke(); c.strokeStyle = INK;
  // head
  const hx = bx + bw * 0.95, hy = by - 62 * S - sit * 30 * S + (mv ? Math.sin(w * 2) * 3 * S * amp : 0), hr = 58 * S;
  for (const ex of [-0.55, 0.45]) { c.fillStyle = BODY; c.lineWidth = 8 * S; c.beginPath(); c.moveTo(hx + ex * hr - 26 * S, hy - hr * 0.55); c.lineTo(hx + ex * hr + 4 * S, hy - hr * 1.45); c.lineTo(hx + ex * hr + 34 * S, hy - hr * 0.6); c.closePath(); c.fill(); c.stroke(); c.fillStyle = "#e57aa0"; c.beginPath(); c.moveTo(hx + ex * hr - 10 * S, hy - hr * 0.7); c.lineTo(hx + ex * hr + 4 * S, hy - hr * 1.15); c.lineTo(hx + ex * hr + 18 * S, hy - hr * 0.72); c.closePath(); c.fill(); }
  const g = c.createRadialGradient(hx - hr * 0.35, hy - hr * 0.4, hr * 0.1, hx, hy, hr * 1.05); g.addColorStop(0, "#4a4d62"); g.addColorStop(0.3, BODY); g.addColorStop(1, "#08080d");
  c.fillStyle = g; c.lineWidth = 9 * S; c.beginPath(); c.arc(hx, hy, hr, 0, 7); c.fill(); c.stroke();
  // collar + tag
  c.strokeStyle = INK; c.lineWidth = 16 * S; c.beginPath(); c.arc(hx - 6 * S, hy + 8 * S, hr * 0.95, 1.2, 2.5); c.stroke(); c.strokeStyle = "#ffd23a"; c.lineWidth = 10 * S; c.stroke();
  c.fillStyle = "#ffd23a"; c.strokeStyle = INK; c.lineWidth = 4 * S; c.beginPath(); c.arc(hx - 10 * S, hy + hr * 1.0, 10 * S, 0, 7); c.fill(); c.stroke();
  // eyes: amber, vertical slit
  const m = p.mood ?? "calm", blink = (p.t % 110) > 106 || m === "sleep", lx = (p.lookX ?? 0) * 4 * S;
  for (const ex of [hx - hr * 0.32, hx + hr * 0.36]) {
    if (blink || m === "happy") { c.strokeStyle = "#ffb21a"; c.lineWidth = 6 * S; c.beginPath(); m === "happy" ? c.arc(ex, hy + 4 * S, 13 * S, Math.PI * 1.1, Math.PI * 1.9) : (c.moveTo(ex - 13 * S, hy), c.lineTo(ex + 13 * S, hy)); c.stroke(); continue; }
    const r = m === "shock" ? 19 * S : 15 * S; c.fillStyle = "#ffb21a"; c.strokeStyle = INK; c.lineWidth = 4 * S; c.beginPath(); c.ellipse(ex, hy - 2 * S, r, r * 1.1, 0, 0, 7); c.fill(); c.stroke();
    c.fillStyle = INK; c.beginPath(); c.ellipse(ex + lx, hy - 2 * S, m === "shock" ? 7 * S : 3.5 * S, r * 0.85, 0, 0, 7); c.fill();
    c.fillStyle = "#fff"; c.beginPath(); c.arc(ex + lx - 5 * S, hy - 8 * S, 3 * S, 0, 7); c.fill();
  }
  // nose, mouth, whiskers
  const ny = hy + hr * 0.35; c.fillStyle = "#e57aa0"; c.beginPath(); c.moveTo(hx + 2 * S - 7 * S, ny - 4 * S); c.lineTo(hx + 2 * S + 7 * S, ny - 4 * S); c.lineTo(hx + 2 * S, ny + 4 * S); c.closePath(); c.fill();
  c.strokeStyle = "#fff"; c.lineWidth = 3 * S; c.beginPath(); c.moveTo(hx + 2 * S, ny + 4 * S); c.quadraticCurveTo(hx - 6 * S, ny + 14 * S, hx - 12 * S, ny + 8 * S); c.moveTo(hx + 2 * S, ny + 4 * S); c.quadraticCurveTo(hx + 10 * S, ny + 14 * S, hx + 16 * S, ny + 8 * S); c.stroke();
  c.strokeStyle = "rgba(255,255,255,.8)"; c.lineWidth = 2.5 * S; for (const s of [-1, 1]) for (const k of [-1, 0, 1]) { c.beginPath(); c.moveTo(hx + s * 22 * S, ny + k * 5 * S); c.lineTo(hx + s * 70 * S, ny + k * 14 * S - 4 * S); c.stroke(); }
  c.restore();
}

function drawZap(c: CanvasRenderingContext2D, S: number, hx: number, hy: number, hr: number, t: number, zap: number) {
  c.save(); c.strokeStyle = "#a8e6ff"; c.lineWidth = 4 * S; c.shadowColor = "#6fd0ff"; c.shadowBlur = 12 * S; c.lineCap = "round";
  for (let i = 0; i < 5; i++) { if (Math.sin(t * 1.7 + i * 2.3) < 0.1) continue; const a = -Math.PI * (0.15 + i * 0.17) + Math.sin(t * 0.7 + i) * 0.2, r0 = hr * 1.08, r1 = hr * (1.35 + 0.25 * zap);
    c.beginPath(); for (let k = 0; k <= 4; k++) { const r = r0 + (r1 - r0) * k / 4, aa = a + (k % 2 ? 0.07 : -0.07); const x = hx + Math.cos(aa) * r, y = hy + Math.sin(aa) * r; k ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); }
  c.restore();
}
