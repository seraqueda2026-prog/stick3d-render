// Flash: procedural textures of the city and the lab (all cached by key, each drawn once per render process).
import { ctex, jit } from "./paint";
import { fbm, noiseLayer, scratches, edgeDirt, rivet, metalPanel } from "./tex";

type G = CanvasRenderingContext2D;
const U = (r: () => number, a: number, b: number) => a + (b - a) * r();
export const fbmUnused = fbm;
/** vertical sky gradient for the dawn: v = 0.5 is the horizon */
export const skyTex = (stops: string[], elev: number[]) => ctex("sky3" + stops[0] + stops[4], 8, 512, (g) => {
  const gr = g.createLinearGradient(0, 0, 0, 512);
  const at = (deg: number) => 0.5 - (deg / 90) * 0.5; // top of the canvas = zenith
  const order = [...elev.keys()].reverse();
  for (const i of order) gr.addColorStop(Math.max(0, Math.min(1, at(elev[i]))), stops[i]);
  gr.addColorStop(0.5, stops[0]); gr.addColorStop(1, stops[0]);
  g.fillStyle = gr; g.fillRect(0, 0, 8, 512);
});
/** soft radial light (sun glow / light shaft), 256 */
export const glowTex = (key = "glow3", core = "255,246,220") => ctex(key, 256, 256, (g) => {
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, `rgba(${core},1)`); gr.addColorStop(0.18, `rgba(${core},.85)`); gr.addColorStop(0.5, `rgba(${core},.22)`); gr.addColorStop(1, `rgba(${core},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
});
/** vertical shaft: soft horizontally, fades along its length */
export const shaftTex = () => ctex("shaft3", 64, 256, (g) => {
  const h = g.createLinearGradient(0, 0, 64, 0); h.addColorStop(0, "rgba(255,225,170,0)"); h.addColorStop(0.5, "rgba(255,225,170,1)"); h.addColorStop(1, "rgba(255,225,170,0)");
  g.fillStyle = h; g.fillRect(0, 0, 64, 256);
  g.globalCompositeOperation = "destination-in"; const v = g.createLinearGradient(0, 0, 0, 256); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(0.3, "rgba(0,0,0,1)"); v.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = v; g.fillRect(0, 0, 64, 256);
});
/** round soft contact shadow (alpha black), 128 */
export const shadowTex = () => ctex("shadow3", 128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64); gr.addColorStop(0, "rgba(20,12,30,.62)"); gr.addColorStop(0.6, "rgba(20,12,30,.28)"); gr.addColorStop(1, "rgba(20,12,30,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
});

// ---------------- street ----------------
/** wet-dark city asphalt: aggregate speckle, repaired patches, cracks, tyre-worn lanes, oil (tile 8 m, 512) */
export const asphaltTex = () => ctex("asph5", 512, 512, (g, r) => {
  // warm city asphalt: brown-grey aggregate, oil stains and patches in warm darks (never blue), lighter worn tyre lanes
  g.fillStyle = "#6e645e"; g.fillRect(0, 0, 512, 512);
  noiseLayer(g, 512, { per: 4, oct: 4, seed: 61, rgb: [40, 32, 28], a0: 0, a1: 0.4 });
  noiseLayer(g, 512, { per: 9, oct: 3, seed: 62, rgb: [176, 156, 136], a0: 0, a1: 0.16 });
  for (let i = 0; i < 1800; i++) { g.fillStyle = r() < 0.5 ? "rgba(214,184,150,.38)" : "rgba(34,22,16,.45)"; g.fillRect(r() * 512, r() * 512, U(r, 1, 3), U(r, 1, 3)); }
  for (let k = 0; k < 4; k++) { const x = r() * 400, y = r() * 400, w = U(r, 50, 110), h = U(r, 40, 90); g.fillStyle = "rgba(48,32,22,.3)"; g.fillRect(x, y, w, h); g.strokeStyle = "rgba(26,16,12,.5)"; g.lineWidth = 3; g.strokeRect(x, y, w, h); }
  for (let i = 0; i < 6; i++) { let x = r() * 512, y = r() * 512; g.strokeStyle = "rgba(24,14,10,.75)"; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x, y); for (let s = 0; s < 9; s++) { x += U(r, -26, 26); y += U(r, 10, 30); g.lineTo(x, y); } g.stroke(); }
  for (const y of [120, 392]) { const gr = g.createLinearGradient(0, y - 40, 0, y + 40); gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(0.5, "rgba(210,170,130,.16)"); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(0, y - 40, 512, 80); }
  for (let i = 0; i < 3; i++) { const x = r() * 512, y = r() * 512, gr = g.createRadialGradient(x, y, 0, x, y, 36); gr.addColorStop(0, "rgba(28,16,10,.55)"); gr.addColorStop(1, "rgba(28,16,10,0)"); g.fillStyle = gr; g.fillRect(x - 36, y - 36, 72, 72); }
});
/** sidewalk slabs (4 x 4 per tile, 1 m each at tile 4 m): joints, gum, stains, chips (512) */
export const walkTex = () => ctex("walk4", 512, 512, (g, r) => {
  g.fillStyle = "#b8b1ac"; g.fillRect(0, 0, 512, 512);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { g.fillStyle = jit(r, "#b9b2ad", 0.07, 4, 0.1); g.fillRect(i * 128 + 3, j * 128 + 3, 122, 122); }
  g.strokeStyle = "rgba(40,36,44,.8)"; g.lineWidth = 5; for (let k = 0; k <= 4; k++) { g.beginPath(); g.moveTo(k * 128, 0); g.lineTo(k * 128, 512); g.stroke(); g.beginPath(); g.moveTo(0, k * 128); g.lineTo(512, k * 128); g.stroke(); }
  noiseLayer(g, 512, { per: 5, oct: 4, seed: 71, rgb: [60, 52, 58], a0: 0, a1: 0.3 });
  for (let i = 0; i < 24; i++) { g.fillStyle = "rgba(70,60,66,.45)"; g.beginPath(); g.ellipse(r() * 512, r() * 512, U(r, 3, 7), U(r, 3, 6), 0, 0, 7); g.fill(); }
  for (let i = 0; i < 5; i++) { const x = r() * 512, y = r() * 512, gr = g.createRadialGradient(x, y, 0, x, y, 30); gr.addColorStop(0, "rgba(60,50,56,.35)"); gr.addColorStop(1, "rgba(60,50,56,0)"); g.fillStyle = gr; g.fillRect(x - 30, y - 30, 60, 60); }
  scratches(g, r, 512, 24, 0.12);
});
/** lane markings decal (alpha), 512 x 128, covers 8 m x 2 m: broken white centre dash, worn */
export const dashTex = () => ctex("dash4", 512, 64, (g, r) => {
  g.clearRect(0, 0, 512, 64);
  for (const x of [20, 280]) { g.fillStyle = "rgba(226,212,184,.92)"; g.fillRect(x, 20, 200, 24); }
  g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(0,0,0,${U(r, 0.2, 0.7).toFixed(2)})`; g.fillRect(r() * 512, r() * 64, U(r, 2, 9), U(r, 1, 4)); }
  g.globalCompositeOperation = "source-over";
});
/** double yellow centre line + zebra crossing share this; zebra = white bars (alpha), 256 x 256 (1 bar set per 4 m) */
export const zebraTex = () => ctex("zebra4", 256, 256, (g, r) => {
  g.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 4; i++) { g.fillStyle = "rgba(228,214,186,.94)"; g.fillRect(i * 64 + 8, 0, 40, 256); }
  g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 220; i++) { g.fillStyle = `rgba(0,0,0,${U(r, 0.2, 0.8).toFixed(2)})`; g.fillRect(r() * 256, r() * 256, U(r, 2, 9), U(r, 1, 5)); }
  g.globalCompositeOperation = "source-over";
});
export const yellowTex = () => ctex("yel4", 256, 32, (g, r) => {
  g.clearRect(0, 0, 256, 32); g.fillStyle = "rgba(236,190,50,.96)"; g.fillRect(0, 4, 256, 8); g.fillRect(0, 20, 256, 8);
  g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(0,0,0,${U(r, 0.2, 0.8).toFixed(2)})`; g.fillRect(r() * 256, r() * 32, U(r, 2, 10), U(r, 1, 3)); }
  g.globalCompositeOperation = "source-over";
});
/** manhole / drain cover (alpha disc), 128 */
export const manholeTex = () => ctex("mh4", 128, 128, (g) => {
  g.clearRect(0, 0, 128, 128); g.fillStyle = "#2c2a34"; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill(); g.strokeStyle = "#16141c"; g.lineWidth = 5; g.stroke();
  g.strokeStyle = "#5a566a"; g.lineWidth = 3; for (let k = -3; k <= 3; k++) { g.beginPath(); g.moveTo(14, 64 + k * 14); g.lineTo(114, 64 + k * 14); g.stroke(); }
  g.beginPath(); g.arc(64, 64, 36, 0, 7); g.stroke();
});
/** crack / skid decal (alpha) 256: dark scar lines */
export const scarTex = () => ctex("scar4", 256, 256, (g, r) => {
  g.clearRect(0, 0, 256, 256);
  for (let k = 0; k < 9; k++) { let x = 128, y = 128; const a = (k / 9) * 6.28 + r(), n = 5 + Math.floor(r() * 4); g.strokeStyle = "rgba(8,6,14,.9)"; g.lineWidth = U(r, 2.5, 5); g.beginPath(); g.moveTo(x, y); for (let s = 0; s < n; s++) { x += Math.cos(a + U(r, -0.6, 0.6)) * U(r, 12, 24); y += Math.sin(a + U(r, -0.6, 0.6)) * U(r, 12, 24); g.lineTo(x, y); } g.stroke(); }
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 70); gr.addColorStop(0, "rgba(8,6,14,.7)"); gr.addColorStop(1, "rgba(8,6,14,0)"); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
});

// ---------------- buildings ----------------
export type FacadeOpts = { wall: string; trim: string; glass: string; cols: number; rows: number; style: "brick" | "stucco" | "glass" | "ribbon" | "fins"; lit?: number; curtain?: string[] };
/** a facade tile (512 x 512 = 12 m x 12 m): `cols` x `rows` window bays. Warm lit windows, blinds, curtains, plants, AC boxes,
 *  sills + lintels, brick courses (stylised 65 x 28 cm bricks), glass panes with a painted sunset reflection. */
export const facadeTex = (key: string, o: FacadeOpts) => ctex(key, 512, 512, (g, r) => {
  const { wall, trim, glass, cols, rows, style, lit = 0.28 } = o, cw = 512 / cols, ch = 512 / rows;
  g.fillStyle = wall; g.fillRect(0, 0, 512, 512);
  if (style === "brick") {
    for (let y = 0, j = 0; y < 512; y += 14, j++) for (let x = -(j % 2) * 14; x < 512; x += 28) { g.fillStyle = jit(r, wall, 0.1, 4, 0.12); g.fillRect(x + 1, y + 1, 26, 12); }
    g.fillStyle = "rgba(30,16,16,.35)"; for (let y = 0; y < 512; y += 14) g.fillRect(0, y, 512, 1.5);
  }
  noiseLayer(g, 512, { per: 4, oct: 4, seed: 81 + cols, rgb: [20, 14, 24], a0: 0, a1: style === "glass" ? 0.04 : 0.2 });
  if (style === "stucco") for (let y = 0; y < 512; y += ch) { g.fillStyle = "rgba(255,248,230,.18)"; g.fillRect(0, y + ch - 7, 512, 3); g.fillStyle = "rgba(40,30,30,.22)"; g.fillRect(0, y + ch - 4, 512, 4); }
  if (style === "ribbon") for (let y = 0; y < 512; y += ch) { g.fillStyle = trim; g.fillRect(0, y + ch * 0.72, 512, ch * 0.28); g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(0, y + ch * 0.72, 512, 3); }
  if (style === "fins") for (let x = 0; x < 512; x += cw) { g.fillStyle = trim; g.fillRect(x - 5, 0, 10, 512); g.fillStyle = "rgba(0,0,0,.18)"; g.fillRect(x + 5, 0, 3, 512); }
  const curt = o.curtain ?? ["#e8d4b0", "#c25a4a", "#4a6a9a", "#d8c06a", "#8aa27a"];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    let x = i * cw + cw * 0.17, y = j * ch + ch * 0.16, w = cw * 0.66, h = ch * 0.62;
    if (style === "glass") { x = i * cw + 4; y = j * ch + 4; w = cw - 8; h = ch - 8; }
    if (style === "ribbon") { x = i * cw + 3; w = cw - 6; y = j * ch + ch * 0.12; h = ch * 0.56; }
    const L = r() < lit, kind = r();
    if (style !== "glass") { g.fillStyle = "rgba(0,0,0,.28)"; g.fillRect(x - 3, y - 3, w + 8, h + 9); g.fillStyle = trim; g.fillRect(x - 5, y - 5, w + 10, h + 10); }
    // glass
    const gr = g.createLinearGradient(x, y, x + w, y + h);
    if (L) { gr.addColorStop(0, "#ffe9a8"); gr.addColorStop(1, "#ffb860"); } else { gr.addColorStop(0, glass); gr.addColorStop(0.55, jit(r, glass, 0.3, 6, 0.1)); gr.addColorStop(1, "#16213a"); }
    g.fillStyle = gr; g.fillRect(x, y, w, h);
    if (!L) { g.fillStyle = "rgba(255,190,120,.24)"; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w * 0.55, y); g.lineTo(x, y + h * 0.65); g.closePath(); g.fill(); g.fillStyle = "rgba(255,255,255,.1)"; g.fillRect(x + w * 0.62, y, w * 0.09, h); }
    if (style !== "glass" && kind < 0.4) { g.fillStyle = curt[Math.floor(r() * curt.length)]; g.globalAlpha = L ? 0.7 : 0.85; g.fillRect(x, y, w * U(r, 0.25, 0.45), h); g.fillRect(x + w * 0.62, y, w * 0.38, h * U(r, 0.6, 1)); g.globalAlpha = 1; }
    else if (style !== "glass" && kind < 0.62) { g.fillStyle = "rgba(240,232,214,.55)"; g.fillRect(x, y, w, h * U(r, 0.3, 0.9)); for (let b = 0; b < 8; b++) { g.fillStyle = "rgba(90,80,70,.25)"; g.fillRect(x, y + b * h / 8, w, 1.5); } }
    else if (style !== "glass" && kind < 0.72) { g.fillStyle = "#5a8a4a"; for (let b = 0; b < 4; b++) { g.beginPath(); g.ellipse(x + w * (0.2 + 0.2 * b), y + h - 6, 10, 9, 0, 0, 7); g.fill(); } g.fillStyle = "#8a4a32"; g.fillRect(x + 2, y + h - 4, w - 4, 5); }
    // mullions
    g.strokeStyle = style === "glass" ? "rgba(20,26,36,.9)" : trim; g.lineWidth = style === "glass" ? 4 : 3.5;
    g.beginPath(); g.moveTo(x + w / 2, y); g.lineTo(x + w / 2, y + h); g.moveTo(x, y + h * 0.42); g.lineTo(x + w, y + h * 0.42); g.stroke();
    if (style !== "glass") { g.fillStyle = "rgba(255,250,235,.8)"; g.fillRect(x - 8, y + h + 5, w + 16, 7); g.fillStyle = "rgba(0,0,0,.3)"; g.fillRect(x - 8, y + h + 12, w + 16, 4); if (style === "brick") { g.fillStyle = "rgba(30,20,22,.7)"; g.fillRect(x - 6, y - 12, w + 12, 7); } }
    if (style !== "glass" && r() < 0.1) { g.fillStyle = "#c9ced6"; g.fillRect(x + 4, y + h + 14, w * 0.5, 14); g.fillStyle = "rgba(0,0,0,.3)"; g.fillRect(x + 4, y + h + 24, w * 0.5, 4); }
  }
  edgeDirt(g, 0, 0, 512, 512, 0.16, 0.03);
});
/** ground-floor shop band (512 x 192 = 12 m x 4.5 m): shop windows with warm interiors, doors, striped awnings, named signs */
export const shopTex = (key: string, name: string, col: string, awn: [string, string], wall = "#6a5048") => ctex(key, 512, 192, (g, r) => {
  g.fillStyle = wall; g.fillRect(0, 0, 512, 192); noiseLayer(g, 192, { per: 4, seed: 91, a0: 0, a1: 0.16 });
  g.fillStyle = "#241a20"; g.fillRect(0, 150, 512, 42);
  // glass shopfront
  const gx = 40, gy = 62, gw = 300, gh = 100;
  const gr = g.createLinearGradient(gx, gy, gx + gw, gy + gh); gr.addColorStop(0, "#ffe2a0"); gr.addColorStop(1, "#d98a4a"); g.fillStyle = gr; g.fillRect(gx, gy, gw, gh);
  for (let i = 0; i < 6; i++) { g.fillStyle = jit(r, i % 2 ? "#c0504a" : "#4a7ab0", 0.2, 6, 0.1); g.fillRect(gx + 14 + i * 46, gy + 56 + (i % 3) * 6, 34, 40 - (i % 3) * 6); g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(gx + 10 + i * 46, gy + 94, 42, 4); }
  g.fillStyle = "rgba(255,255,255,.2)"; g.beginPath(); g.moveTo(gx, gy); g.lineTo(gx + 120, gy); g.lineTo(gx, gy + 80); g.closePath(); g.fill();
  g.strokeStyle = "#1a1218"; g.lineWidth = 6; g.strokeRect(gx, gy, gw, gh); g.beginPath(); g.moveTo(gx + gw / 2, gy); g.lineTo(gx + gw / 2, gy + gh); g.stroke();
  // door
  g.fillStyle = "#2a1a1a"; g.fillRect(372, 70, 70, 90); g.fillStyle = "#ffcf80"; g.fillRect(380, 78, 54, 56); g.fillStyle = "#d8c8a0"; g.fillRect(426, 112, 4, 14);
  // awning
  for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? awn[0] : awn[1]; g.beginPath(); g.moveTo(10 + i * 41, 40); g.lineTo(51 + i * 41, 40); g.lineTo(55 + i * 41, 70); g.lineTo(14 + i * 41, 70); g.fill(); }
  g.fillStyle = "rgba(0,0,0,.32)"; g.fillRect(8, 68, 500, 6);
  // sign
  g.fillStyle = col; g.fillRect(70, 6, 372, 32); g.strokeStyle = "#1a1218"; g.lineWidth = 5; g.strokeRect(70, 6, 372, 32);
  g.fillStyle = "#fff6dc"; g.font = "900 26px Inter, Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(name, 256, 24);
  edgeDirt(g, 0, 0, 512, 192, 0.2, 0.05);
});
/** rooftop gravel + tar (256) */
export const roofTex = () => ctex("roof4", 256, 256, (g, r) => {
  g.fillStyle = "#6a6670"; g.fillRect(0, 0, 256, 256); noiseLayer(g, 256, { per: 6, seed: 95, rgb: [20, 20, 30], a0: 0, a1: 0.35 });
  for (let i = 0; i < 400; i++) { g.fillStyle = r() < 0.5 ? "rgba(200,196,206,.4)" : "rgba(20,18,26,.4)"; g.fillRect(r() * 256, r() * 256, 2, 2); }
  for (let k = 0; k < 5; k++) { const x = r() * 256, y = r() * 256, gr = g.createRadialGradient(x, y, 0, x, y, 30); gr.addColorStop(0, "rgba(20,18,26,.4)"); gr.addColorStop(1, "rgba(20,18,26,0)"); g.fillStyle = gr; g.fillRect(x - 30, y - 30, 60, 60); }
});
/** poster for billboards / bus stop (256 x 384) */
export const posterTex = (key: string, a: string, b: string, line1: string, line2: string) => ctex(key, 256, 384, (g) => {
  const gr = g.createLinearGradient(0, 0, 256, 384); gr.addColorStop(0, a); gr.addColorStop(1, b); g.fillStyle = gr; g.fillRect(0, 0, 256, 384);
  g.fillStyle = "rgba(255,255,255,.2)"; g.beginPath(); g.arc(190, 120, 90, 0, 7); g.fill(); g.fillStyle = "rgba(0,0,0,.18)"; g.beginPath(); g.arc(60, 300, 120, 0, 7); g.fill();
  g.fillStyle = "#fff6dc"; g.strokeStyle = "#1a1218"; g.lineWidth = 9; g.font = "900 54px Inter, Arial"; g.textAlign = "center"; g.lineJoin = "round";
  g.strokeText(line1, 128, 250); g.fillText(line1, 128, 250); g.font = "900 34px Inter, Arial"; g.strokeText(line2, 128, 304); g.fillText(line2, 128, 304);
  g.strokeStyle = "#1a1218"; g.lineWidth = 8; g.strokeRect(4, 4, 248, 376);
});
/** tree foliage blob texture (alpha disc of leaves), 256 */
export const leafTex = () => ctex("leaf4", 256, 256, (g, r) => {
  g.fillStyle = "#4f8f3e"; g.fillRect(0, 0, 256, 256); noiseLayer(g, 256, { per: 6, oct: 4, seed: 99, rgb: [20, 60, 30], a0: 0, a1: 0.4 });
  for (let i = 0; i < 160; i++) { g.fillStyle = jit(r, r() < 0.5 ? "#6fb04c" : "#3f7a35", 0.15, 8, 0.15); g.beginPath(); g.ellipse(r() * 256, r() * 256, U(r, 8, 18), U(r, 5, 10), r() * 3, 0, 7); g.fill(); }
  for (let i = 0; i < 40; i++) { g.fillStyle = "rgba(255,230,160,.35)"; g.beginPath(); g.ellipse(r() * 256, r() * 256, 7, 4, r() * 3, 0, 7); g.fill(); }
});
/** car window glass (dark, sky streak) 128 */
export const carGlassTex = () => ctex("cglass4", 128, 64, (g) => {
  const gr = g.createLinearGradient(0, 0, 128, 64); gr.addColorStop(0, "#5a6a8a"); gr.addColorStop(0.5, "#202840"); gr.addColorStop(1, "#10141f"); g.fillStyle = gr; g.fillRect(0, 0, 128, 64);
  g.fillStyle = "rgba(255,190,120,.35)"; g.beginPath(); g.moveTo(0, 0); g.lineTo(60, 0); g.lineTo(0, 40); g.fill(); g.fillStyle = "rgba(255,255,255,.14)"; g.fillRect(74, 0, 14, 64);
});
/** painted body panel with a highlight line, 128 (tinted by material colour) */
export const carBodyTex = () => ctex("cbody4", 128, 128, (g, r) => {
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, 128, 128); noiseLayer(g, 128, { per: 4, seed: 33, rgb: [40, 40, 60], a0: 0, a1: 0.12 });
  g.fillStyle = "rgba(255,255,255,.4)"; g.fillRect(0, 34, 128, 6); g.fillStyle = "rgba(0,0,20,.25)"; g.fillRect(0, 70, 128, 4); g.fillStyle = "rgba(0,0,20,.35)"; g.fillRect(0, 0, 128, 3);
  for (let i = 0; i < 20; i++) { g.fillStyle = "rgba(0,0,20,.12)"; g.fillRect(r() * 128, r() * 128, 6, 1.5); }
});
/** tyre / wheel (disc), 128 */
export const wheelTex = () => ctex("wheel4", 128, 128, (g) => {
  g.fillStyle = "#17141c"; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill(); g.fillStyle = "#b8bcc8"; g.beginPath(); g.arc(64, 64, 34, 0, 7); g.fill();
  g.fillStyle = "#6a6e7a"; g.beginPath(); g.arc(64, 64, 22, 0, 7); g.fill(); g.fillStyle = "#e8eaf0"; for (let k = 0; k < 5; k++) { const a = k * 1.257; g.beginPath(); g.arc(64 + 14 * Math.cos(a), 64 + 14 * Math.sin(a), 3.5, 0, 7); g.fill(); }
});
/** rain streaks on the lab window + a hazy night skyline (alpha), 256 x 256 */
export const stormWindowTex = () => ctex("storm4", 256, 256, (g, r) => {
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, "#1c2250"); gr.addColorStop(1, "#4a3a68"); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 18; i++) { const x = i * 15 + U(r, -4, 4), h = U(r, 40, 120); g.fillStyle = "#171a38"; g.fillRect(x, 256 - h, 13, h); for (let k = 0; k < 8; k++) if (r() < 0.5) { g.fillStyle = "#ffcf7a"; g.fillRect(x + 2 + (k % 2) * 6, 256 - h + 6 + k * 12, 4, 6); } }
  g.strokeStyle = "rgba(190,210,255,.5)"; g.lineWidth = 1.6; for (let i = 0; i < 90; i++) { const x = r() * 256, y = r() * 256; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 6, y + 22); g.stroke(); }
});
/** a row of chemical bottles on a shelf (alpha), 512 x 128: 8 flasks of varied shape/colour, glass highlight */
export const bottlesTex = (key: string, cols: string[]) => ctex(key, 512, 128, (g, r) => {
  g.clearRect(0, 0, 512, 128);
  cols.forEach((c, i) => {
    const x = 32 + i * 62 + U(r, -4, 4), h = U(r, 60, 96), w = U(r, 30, 42), y = 120 - h, kind = i % 3;
    g.fillStyle = "#1a1218"; g.beginPath();
    if (kind === 0) { g.roundRect(x - w / 2 - 3, y - 3, w + 6, h + 6, 10); } else if (kind === 1) { g.moveTo(x - 6, y - 3); g.lineTo(x + 6, y - 3); g.lineTo(x + 6, y + h * 0.35); g.lineTo(x + w / 2 + 3, y + h + 3); g.lineTo(x - w / 2 - 3, y + h + 3); g.lineTo(x - 6, y + h * 0.35); g.closePath(); } else { g.roundRect(x - w * 0.35 - 3, y - 3, w * 0.7 + 6, h + 6, 16); }
    g.fill();
    const gr = g.createLinearGradient(x - w / 2, y, x + w / 2, y + h); gr.addColorStop(0, c); gr.addColorStop(1, jit(r, c, 0.25, 8, 0.1)); g.fillStyle = gr; g.beginPath();
    if (kind === 0) g.roundRect(x - w / 2, y, w, h, 8); else if (kind === 1) { g.moveTo(x - 4, y); g.lineTo(x + 4, y); g.lineTo(x + 4, y + h * 0.35); g.lineTo(x + w / 2, y + h); g.lineTo(x - w / 2, y + h); g.lineTo(x - 4, y + h * 0.35); g.closePath(); } else g.roundRect(x - w * 0.35, y, w * 0.7, h, 14);
    g.fill(); g.fillStyle = "#f4efe0"; g.fillRect(x - 6, y - 8, 12, 8); g.fillStyle = "rgba(255,255,255,.5)"; g.fillRect(x - w / 2 + 4, y + 8, 4, h * 0.5);
    g.fillStyle = "rgba(255,255,255,.7)"; g.fillRect(x - w / 2 + 3, y + h * 0.5, w - 6, h * 0.22); g.fillStyle = "rgba(20,20,30,.5)"; g.fillRect(x - w / 4, y + h * 0.55, w / 2, 3);
  });
});
// ---------------- the finish line ----------------
/** pillar: red/white spiral stripes with a worn painted edge (256) */
export const pillarTex = () => ctex("pillar6", 256, 256, (g, r) => {
  g.fillStyle = "#e8e0cc"; g.fillRect(0, 0, 256, 256);
  g.fillStyle = "#c8382f"; for (let y = -256; y < 512; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y + 128); g.lineTo(256, y + 160); g.lineTo(0, y + 32); g.fill(); }
  noiseLayer(g, 256, { per: 5, seed: 41, rgb: [40, 24, 20], a0: 0, a1: 0.18 }); scratches(g, r, 256, 26, 0.22); edgeDirt(g, 0, 0, 256, 256, 0.2, 0.08);
});
/** banner "CHEGADA": red cloth, yellow letters with an ink outline, two bolt marks, stitched hems (1024 x 96 = 17.4 m x 1.6 m) */
export const bannerTex = () => ctex("banner6", 1024, 96, (g, r) => {
  const gr = g.createLinearGradient(0, 0, 0, 96); gr.addColorStop(0, "#d8402f"); gr.addColorStop(1, "#a82a24"); g.fillStyle = gr; g.fillRect(0, 0, 1024, 96);
  for (let x = 0; x < 1024; x += 64) { g.fillStyle = "rgba(255,255,255,.05)"; g.fillRect(x, 0, 30, 96); }
  g.strokeStyle = "rgba(255,236,200,.6)"; g.lineWidth = 2; g.setLineDash([8, 6]); for (const y of [8, 88]) { g.beginPath(); g.moveTo(0, y); g.lineTo(1024, y); g.stroke(); } g.setLineDash([]);
  g.font = "900 66px Inter, Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
  g.strokeStyle = "#1a1218"; g.lineWidth = 12; g.strokeText("CHEGADA", 512, 50); g.fillStyle = "#ffd23a"; g.fillText("CHEGADA", 512, 50);
  for (const bx of [250, 774]) { const s = 34; g.fillStyle = "#ffd23a"; g.strokeStyle = "#1a1218"; g.lineWidth = 5; g.beginPath(); g.moveTo(bx + 0.2 * s, 48 - s); g.lineTo(bx - 0.6 * s, 52); g.lineTo(bx, 52); g.lineTo(bx - 0.25 * s, 48 + s); g.lineTo(bx + 0.65 * s, 42); g.lineTo(bx + 0.08 * s, 42); g.closePath(); g.stroke(); g.fill(); }
  for (let i = 0; i < 10; i++) { const x = 60 + i * 100, y = 14 + 64 * hrnd(r); g.fillStyle = "rgba(0,0,0,.05)"; g.beginPath(); g.ellipse(x, y, 30, 10, 0.4, 0, 7); g.fill(); }
});
const hrnd = (r: () => number) => r();
/** checkered finish strip (alpha edges), 64 x 512 across the road */
export const checkerTex = () => ctex("checker6", 64, 512, (g, r) => {
  g.clearRect(0, 0, 64, 512);
  for (let j = 0; j < 32; j++) for (let i = 0; i < 4; i++) { g.fillStyle = (i + j) % 2 ? "rgba(236,226,206,.96)" : "rgba(26,22,28,.96)"; g.fillRect(i * 16, j * 16, 16, 16); }
  g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(0,0,0,${U(r, 0.2, 0.7).toFixed(2)})`; g.fillRect(r() * 64, r() * 512, U(r, 2, 6), U(r, 1, 4)); }
  g.globalCompositeOperation = "source-over";
});
export { metalPanel, rivet };

// ======================= Chute: the neighbourhood pitch =======================
const noiseBlob = (g: G, r: () => number, n: number, cols: string[], rmin: number, rmax: number, W: number, H: number) => {
  for (let i = 0; i < n; i++) { g.fillStyle = cols[Math.floor(r() * cols.length)]; g.beginPath(); g.ellipse(r() * W, r() * H, U(r, rmin, rmax), U(r, rmin * 0.6, rmax * 0.8), r() * 3, 0, 7); g.fill(); }
};
/** worn dirt pitch (36 m x 22.5 m on 1536 x 960): patchy grass, bald centre and goalmouth, chalk lines, stones, studs marks */
export const pitchTex = () => ctex("pitch9", 1536, 960, (g, r) => {
  const W = 1536, H = 960, mx = 42.67; // px per m
  g.clearRect(0, 0, W, H);
  g.fillStyle = "#6faa45"; g.fillRect(0, 0, W, H);
  noiseLayer(g, 1024, { per: 5, oct: 4, seed: 411, rgb: [30, 80, 30], a0: 0, a1: 0.35 });
  noiseBlob(g, r, 260, ["#7fb852", "#5e9a3c", "#89c25a"], 10, 40, W, H);
  // bald dirt patches: centre, goalmouths, run-up lanes
  const dirt = (cx: number, cy: number, rx: number, ry: number, a = 0.95) => {
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, 1); void gr;
    for (let k = 0; k < 26; k++) { const px = cx + (r() - 0.5) * rx * 1.5, py = cy + (r() - 0.5) * ry * 1.5, rr = U(r, 0.35, 0.7) * Math.min(rx, ry); g.fillStyle = k % 3 ? `rgba(198,152,96,${a})` : `rgba(176,130,82,${a})`; g.beginPath(); g.ellipse(px, py, rr * 1.2, rr, r() * 3, 0, 7); g.fill(); }
  };
  dirt(W * 0.5, H * 0.5, 480, 320); dirt(W * 0.9, H * 0.5, 200, 220); dirt(W * 0.1, H * 0.5, 200, 220); dirt(W * 0.3, H * 0.55, 300, 140); dirt(W * 0.68, H * 0.45, 300, 160); dirt(W * 0.5, H * 0.1, 260, 90, 0.7); dirt(W * 0.5, H * 0.92, 260, 80, 0.7);
  noiseLayer(g, 1024, { per: 6, oct: 3, seed: 412, rgb: [90, 60, 34], a0: 0, a1: 0.28 });
  for (let i = 0; i < 2600; i++) { g.fillStyle = r() < 0.5 ? "rgba(120,80,44,.55)" : "rgba(230,196,150,.5)"; g.fillRect(r() * W, r() * H, U(r, 1.5, 4), U(r, 1.5, 3.5)); }
  for (let i = 0; i < 180; i++) { g.fillStyle = r() < 0.5 ? "#8a8274" : "#b9b09c"; g.beginPath(); g.ellipse(r() * W, r() * H, U(r, 2, 6), U(r, 2, 5), 0, 0, 7); g.fill(); }
  // grass tufts + clover
  for (let i = 0; i < 900; i++) { const x = r() * W, y = r() * H; g.strokeStyle = r() < 0.5 ? "#4d8a30" : "#9ad06a"; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + U(r, -6, 6), y - U(r, 6, 14)); g.stroke(); }
  // chalk lines, faded
  g.strokeStyle = "rgba(250,248,236,.78)"; g.lineWidth = 7; g.lineCap = "round";
  const line = (pts: [number, number][]) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
  const m = (v: number) => v * mx;
  line([[m(1.8), m(1)], [m(34.2), m(1)], [m(34.2), m(21.5)], [m(1.8), m(21.5)], [m(1.8), m(1)]]);
  line([[m(18), m(1)], [m(18), m(21.5)]]); g.beginPath(); g.arc(m(18), m(11.25), m(3), 0, 7); g.stroke();
  line([[m(34.2), m(6)], [m(29.7), m(6)], [m(29.7), m(16.5)], [m(34.2), m(16.5)]]); line([[m(1.8), m(6)], [m(6.3), m(6)], [m(6.3), m(16.5)], [m(1.8), m(16.5)]]);
  // erode the chalk
  g.globalCompositeOperation = "destination-out"; for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(0,0,0,${U(r, 0.2, 0.7)})`; g.fillRect(r() * W, r() * H, U(r, 3, 12), U(r, 2, 6)); } g.globalCompositeOperation = "source-over";
  // irregular fade to the verge (alpha mask)
  g.globalCompositeOperation = "destination-in";
  const gx = g.createLinearGradient(0, 0, W, 0); gx.addColorStop(0, "rgba(0,0,0,.0)"); gx.addColorStop(0.03, "rgba(0,0,0,1)"); gx.addColorStop(0.97, "rgba(0,0,0,1)"); gx.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gx; g.fillRect(0, 0, W, H);
  const gy = g.createLinearGradient(0, 0, 0, H); gy.addColorStop(0, "rgba(0,0,0,0)"); gy.addColorStop(0.04, "rgba(0,0,0,1)"); gy.addColorStop(0.96, "rgba(0,0,0,1)"); gy.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gy; g.fillRect(0, 0, W, H); g.globalCompositeOperation = "source-over";
});
/** the street grass (tile 8 m, 512) */
export const verge = () => ctex("verge9", 512, 512, (g, r) => {
  g.fillStyle = "#7db34c"; g.fillRect(0, 0, 512, 512);
  noiseLayer(g, 512, { per: 4, oct: 4, seed: 421, rgb: [30, 90, 30], a0: 0, a1: 0.4 });
  noiseBlob(g, r, 120, ["#8ec45a", "#6aa23e", "#9bd066"], 10, 36, 512, 512);
  for (let i = 0; i < 700; i++) { const x = r() * 512, y = r() * 512; g.strokeStyle = r() < 0.5 ? "#4d8a30" : "#a6d872"; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + U(r, -5, 5), y - U(r, 5, 11)); g.stroke(); }
  for (let i = 0; i < 40; i++) { g.fillStyle = r() < 0.5 ? "#fff3a0" : "#fffdf5"; g.beginPath(); g.arc(r() * 512, r() * 512, 2.5, 0, 7); g.fill(); }
  for (let i = 0; i < 6; i++) { const x = r() * 480, y = r() * 480, w = U(r, 50, 110); g.fillStyle = "rgba(190,150,100,.55)"; g.beginPath(); g.ellipse(x, y, w, w * 0.5, r() * 3, 0, 7); g.fill(); }
});
/** the back wall: whitewash gone grey, chipped to brick, mould, a painted goal-and-name, 6 m x 3.4 m on 1024 x 580 */
export const wallTex = () => ctex("wall9", 1024, 580, (g, r) => {
  g.fillStyle = "#e6d6b4"; g.fillRect(0, 0, 1024, 580);
  noiseLayer(g, 580, { per: 4, oct: 4, seed: 431, rgb: [90, 70, 50], a0: 0, a1: 0.28 });
  // dirt band at the bottom + painted stripe
  const gr = g.createLinearGradient(0, 380, 0, 580); gr.addColorStop(0, "rgba(90,68,44,0)"); gr.addColorStop(1, "rgba(90,68,44,.55)"); g.fillStyle = gr; g.fillRect(0, 380, 1024, 200);
  g.fillStyle = "#2f8a54"; g.fillRect(0, 470, 1024, 56); g.fillStyle = "#e9c640"; g.fillRect(0, 526, 1024, 12);
  // chipped patches showing brick
  for (let k = 0; k < 7; k++) {
    const x = r() * 900, y = r() * 300 + 20, w = U(r, 70, 170), h = U(r, 50, 120);
    g.fillStyle = "#b45a42"; g.beginPath(); g.moveTo(x, y); for (let i = 1; i <= 8; i++) { const a = (i / 8) * Math.PI * 2; g.lineTo(x + w / 2 + Math.cos(a) * w * U(r, 0.35, 0.55), y + h / 2 + Math.sin(a) * h * U(r, 0.35, 0.55)); } g.closePath(); g.fill();
    g.save(); g.clip(); g.strokeStyle = "rgba(60,26,20,.5)"; g.lineWidth = 2; for (let yy = y; yy < y + h; yy += 14) { g.beginPath(); g.moveTo(x, yy); g.lineTo(x + w, yy); g.stroke(); for (let xx = x + (((yy - y) / 14) % 2) * 14; xx < x + w; xx += 28) { g.beginPath(); g.moveTo(xx, yy); g.lineTo(xx, yy + 14); g.stroke(); } } g.restore();
    g.strokeStyle = "rgba(60,40,28,.55)"; g.lineWidth = 3; g.stroke();
  }
  // graffiti
  g.fillStyle = "#d8362c"; g.strokeStyle = "#241726"; g.lineWidth = 8; g.lineJoin = "round"; g.font = "900 96px Inter, Arial"; g.textAlign = "left"; g.strokeText("PELADA FC", 60, 150); g.fillText("PELADA FC", 60, 150);
  g.font = "900 54px Inter, Arial"; g.fillStyle = "#2f7acf"; g.strokeText("10", 760, 250); g.fillText("10", 760, 250);
  g.fillStyle = "#ffd23a"; g.beginPath(); g.moveTo(870, 150); g.bezierCurveTo(820, 100, 800, 160, 870, 205); g.bezierCurveTo(940, 160, 920, 100, 870, 150); g.fill(); g.stroke();
  // stains + moss
  for (let i = 0; i < 14; i++) { const x = r() * 1024; const gg = g.createLinearGradient(x, 0, x, 300); gg.addColorStop(0, "rgba(70,60,50,.0)"); gg.addColorStop(1, `rgba(70,60,50,${U(r, 0.12, 0.28)})`); g.fillStyle = gg; g.fillRect(x, 0, U(r, 8, 24), 330); }
  edgeDirt(g, 0, 0, 1024, 580, 0.18, 0.04);
});
/** plain wall-colour plate with the chipped, cracked ring (hole in alpha when `hole` is set), 256 */
export const platTex = (hole: boolean) => ctex(hole ? "plateHole9" : "plateOk9", 256, 256, (g, r) => {
  g.clearRect(0, 0, 256, 256); g.fillStyle = "#e0d0ae"; g.fillRect(0, 0, 256, 256);
  noiseLayer(g, 256, { per: 4, oct: 3, seed: 433, rgb: [90, 70, 50], a0: 0, a1: 0.25 });
  if (!hole) return;
  // chipped brick halo + radial cracks, then cut the ball-shaped hole
  g.fillStyle = "#b45a42"; g.beginPath(); for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2, rr = 96 + 22 * Math.sin(i * 2.7) + 8 * r(); g.lineTo(128 + Math.cos(a) * rr, 128 + Math.sin(a) * rr); } g.closePath(); g.fill();
  g.strokeStyle = "rgba(60,26,20,.55)"; g.lineWidth = 2; for (let yy = 20; yy < 240; yy += 14) { g.beginPath(); g.moveTo(20, yy); g.lineTo(236, yy); g.stroke(); }
  g.strokeStyle = "rgba(40,30,26,.85)"; g.lineWidth = 3; for (let k = 0; k < 10; k++) { let x = 128, y = 128; const a = (k / 10) * Math.PI * 2 + r() * 0.3; g.beginPath(); g.moveTo(x, y); for (let s = 0; s < 5; s++) { x += Math.cos(a + (r() - 0.5) * 0.7) * 28; y += Math.sin(a + (r() - 0.5) * 0.7) * 28; g.lineTo(x, y); } g.stroke(); }
  g.globalCompositeOperation = "destination-out"; g.fillStyle = "#000"; g.beginPath(); g.arc(128, 128, 69, 0, 7); g.fill(); g.globalCompositeOperation = "source-over";
  g.strokeStyle = "rgba(30,20,18,.9)"; g.lineWidth = 5; g.beginPath(); g.arc(128, 128, 69, 0, 7); g.stroke();
});
/** football: white leather, black pentagons, 512 x 256 equirect */
export const ballTex = () => ctex("ball9", 512, 256, (g) => {
  g.fillStyle = "#fbfaf4"; g.fillRect(0, 0, 512, 256);
  const pent = (cx: number, cy: number, s: number) => { g.fillStyle = "#1c1822"; g.beginPath(); for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5; g.lineTo(cx + Math.cos(a) * s, cy + Math.sin(a) * s * 1.1); } g.closePath(); g.fill(); };
  for (let i = 0; i < 4; i++) { pent(64 + i * 128, 128, 26); pent(i * 128, 50, 22); pent(i * 128, 206, 22); pent(128 + i * 128 - 64, 20, 18); pent(128 + i * 128 - 64, 236, 18); }
  g.strokeStyle = "rgba(60,50,60,.55)"; g.lineWidth = 3; for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64 + 32, 128); g.lineTo(i * 64, 256); g.stroke(); }
});
/** goal net: white diamond mesh on alpha, 256 */
export const netTex = () => ctex("net10", 128, 128, (g) => {
  g.clearRect(0, 0, 128, 128); g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 5; g.lineCap = "round";
  for (let i = -4; i <= 8; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32 + 128, 128); g.stroke(); g.beginPath(); g.moveTo(i * 32, 128); g.lineTo(i * 32 + 128, 0); g.stroke(); }
});
/** chain-link fence, 256 */
export const fenceTex = () => ctex("fence9", 256, 256, (g) => {
  g.clearRect(0, 0, 256, 256); g.strokeStyle = "rgba(120,128,140,.95)"; g.lineWidth = 3.5;
  for (let i = -8; i <= 16; i++) { g.beginPath(); g.moveTo(i * 20, 0); g.lineTo(i * 20 + 256, 256); g.stroke(); g.beginPath(); g.moveTo(i * 20, 256); g.lineTo(i * 20 + 256, 0); g.stroke(); }
});
/** the Earth, seen from orbit: ocean, continents, cloud swirls, 1024 x 512 */
export const earthTex = () => ctex("earth9", 1024, 512, (g, r) => {
  const gr = g.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, "#2d7fd0"); gr.addColorStop(0.5, "#1f6fc4"); gr.addColorStop(1, "#2d7fd0"); g.fillStyle = gr; g.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 18; i++) { const x = r() * 1024, y = 60 + r() * 380; for (let k = 0; k < 9; k++) { g.fillStyle = k % 3 ? "#4aa04a" : "#c8b36a"; g.beginPath(); g.ellipse(x + U(r, -70, 70), y + U(r, -40, 40), U(r, 20, 70), U(r, 14, 40), r() * 3, 0, 7); g.fill(); } }
  g.fillStyle = "#f4f8ff"; g.fillRect(0, 0, 1024, 26); g.fillRect(0, 486, 1024, 26);
  for (let i = 0; i < 46; i++) { g.fillStyle = `rgba(255,255,255,${U(r, 0.55, 0.9)})`; g.beginPath(); g.ellipse(r() * 1024, r() * 512, U(r, 30, 110), U(r, 8, 20), U(r, -0.4, 0.4), 0, 7); g.fill(); }
});
