// Loop: procedural textures of the beach and the helicopter (all cached by key, each drawn once per render process).
import { ctex, jit } from "./paint";
import { fbm, noiseLayer, scratches, edgeDirt, rivet, metalPanel } from "./tex";

type G = CanvasRenderingContext2D;
const U = (r: () => number, a: number, b: number) => a + (b - a) * r();

/** dawn sand: warm tan with ripple lines, speckles, tiny shells, damp dark patches (tileable, 512) */
export const sandTex = () => ctex("sand3", 512, 512, (g, r) => {
  g.fillStyle = "#cdb083"; g.fillRect(0, 0, 512, 512);
  noiseLayer(g, 512, { per: 5, oct: 4, seed: 4, rgb: [150, 112, 70], a0: 0, a1: 0.32 });
  noiseLayer(g, 512, { per: 9, oct: 3, seed: 8, rgb: [250, 232, 190], a0: 0, a1: 0.16 });
  // wind ripples: wavy light crest + dark trough lines
  for (let k = 0; k < 26; k++) {
    const y0 = (k + r() * 0.6) * (512 / 26), amp = U(r, 3, 7), ph = r() * 6.28, f = U(r, 0.012, 0.03);
    for (const [dy, col, lw] of [[0, "rgba(255,240,205,.30)", 3], [4, "rgba(110,78,48,.22)", 3]] as const) {
      g.strokeStyle = col; g.lineWidth = lw; g.beginPath();
      for (let x = 0; x <= 512; x += 8) { const y = y0 + dy + amp * Math.sin(x * f + ph) + 2 * Math.sin(x * f * 3.1); x ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
    }
  }
  for (let i = 0; i < 900; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,244,214,.45)" : "rgba(92,66,42,.4)"; g.fillRect(r() * 512, r() * 512, U(r, 1, 3), U(r, 1, 3)); }
  for (let i = 0; i < 9; i++) { const x = r() * 512, y = r() * 512; g.fillStyle = "#f2e6d2"; g.beginPath(); g.ellipse(x, y, 6, 4, r() * 3, 0, 7); g.fill(); g.strokeStyle = "rgba(120,90,70,.7)"; g.lineWidth = 1.5; g.stroke(); }
});
/** wet sand near the water: darker, shiny streaks */
export const wetTex = () => ctex("wet3", 256, 256, (g, r) => {
  g.fillStyle = "#8c7253"; g.fillRect(0, 0, 256, 256);
  noiseLayer(g, 256, { per: 4, oct: 3, seed: 12, rgb: [60, 44, 34], a0: 0, a1: 0.35 });
  for (let k = 0; k < 14; k++) { const y = r() * 256; g.strokeStyle = "rgba(255,240,220,.18)"; g.lineWidth = 3; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(80, y + 8, 160, y - 8, 256, y + 2); g.stroke(); }
});
/** sea surface: teal gradient noise with crest dashes */
export const seaTex = () => ctex("sea3", 512, 512, (g, r) => {
  g.fillStyle = "#2c8aa0"; g.fillRect(0, 0, 512, 512);
  noiseLayer(g, 512, { per: 6, oct: 4, seed: 21, rgb: [20, 90, 140], a0: 0, a1: 0.5 });
  noiseLayer(g, 512, { per: 10, oct: 3, seed: 22, rgb: [150, 230, 235], a0: 0, a1: 0.22, ridge: true });
  for (let i = 0; i < 70; i++) { const x = r() * 512, y = r() * 512, L = U(r, 18, 60); g.strokeStyle = "rgba(235,250,250,.5)"; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + L / 2, y - 4, x + L, y); g.stroke(); }
});
/** foam strip (alpha): white blobs along a wavy band, 512 x 128 */
export const foamTex = () => ctex("foam3", 512, 128, (g, r) => {
  g.clearRect(0, 0, 512, 128);
  for (let i = 0; i < 160; i++) { const x = r() * 512, y = 64 + (r() - 0.5) * 36 * Math.sin(x * 0.03 + 1) + (r() - 0.5) * 26, rad = U(r, 4, 13); g.fillStyle = `rgba(250,253,255,${U(r, 0.5, 0.95).toFixed(2)})`; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); }
  g.fillStyle = "rgba(250,253,255,.55)"; g.beginPath(); g.moveTo(0, 62);
  for (let x = 0; x <= 512; x += 16) g.lineTo(x, 60 + 6 * Math.sin(x * 0.05) + 4 * Math.sin(x * 0.13)); g.lineTo(512, 74); g.lineTo(0, 74); g.fill();
  // holes (lace)
  g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 70; i++) { g.fillStyle = "rgba(0,0,0,.6)"; g.beginPath(); g.arc(r() * 512, 64 + (r() - 0.5) * 40, U(r, 2, 6), 0, 7); g.fill(); }
  g.globalCompositeOperation = "source-over";
});
/** sun glitter on water: dashes (additive), 256 x 512 */
export const glitterTex = () => ctex("glit3", 256, 512, (g, r) => {
  g.clearRect(0, 0, 256, 512);
  for (let i = 0; i < 260; i++) { const y = r() * 512, w = 128 * Math.exp(-((y / 512 - 0.2) ** 2) * 2) , x = 128 + (r() - 0.5) * w * 1.6, L = U(r, 6, 22); g.fillStyle = `rgba(255,${210 + 40 * r() | 0},${150 + 60 * r() | 0},${U(r, 0.35, 0.9).toFixed(2)})`; g.fillRect(x, y, L, U(r, 1.5, 3)); }
});
/** rock: grey-brown with strata, cracks, moss at the foot, 256 */
export const rockTex = () => ctex("rock3", 256, 256, (g, r) => {
  g.fillStyle = "#79706c"; g.fillRect(0, 0, 256, 256);
  noiseLayer(g, 256, { per: 4, oct: 4, seed: 31, rgb: [40, 34, 40], a0: 0, a1: 0.5 });
  noiseLayer(g, 256, { per: 7, oct: 3, seed: 32, rgb: [190, 170, 150], a0: 0, a1: 0.22 });
  for (let k = 0; k < 9; k++) { const y = (k + r() * 0.5) * 28; g.strokeStyle = "rgba(30,24,30,.35)"; g.lineWidth = 3; g.beginPath(); g.moveTo(0, y); g.lineTo(256, y + U(r, -10, 10)); g.stroke(); g.strokeStyle = "rgba(255,240,220,.16)"; g.lineWidth = 2; g.beginPath(); g.moveTo(0, y + 4); g.lineTo(256, y + 4 + U(r, -10, 10)); g.stroke(); }
  for (let i = 0; i < 5; i++) { let x = r() * 256, y = r() * 256; g.strokeStyle = "rgba(20,16,22,.7)"; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); for (let s = 0; s < 6; s++) { x += U(r, -14, 14); y += U(r, 6, 18); g.lineTo(x, y); } g.stroke(); }
  const gr = g.createLinearGradient(0, 180, 0, 256); gr.addColorStop(0, "rgba(70,100,60,0)"); gr.addColorStop(1, "rgba(70,100,60,.45)"); g.fillStyle = gr; g.fillRect(0, 180, 256, 76);
});
/** palm frond (alpha), 256 x 512: center rib + leaflets */
export const frondTex = () => ctex("frond3", 256, 512, (g, r) => {
  g.clearRect(0, 0, 256, 512);
  g.strokeStyle = "#3a5a2a"; g.lineWidth = 6; g.beginPath(); g.moveTo(128, 512); g.quadraticCurveTo(122, 260, 128, 10); g.stroke();
  for (let i = 0; i < 26; i++) {
    const y = 500 - i * 18.5, L = 118 * Math.sin(Math.PI * (0.12 + 0.8 * (i / 26))) ** 0.8 + 20;
    for (const s of [-1, 1]) {
      g.fillStyle = jit(r, "#78c850", 0.1, 6, 0.1); g.beginPath(); g.moveTo(128, y);
      g.quadraticCurveTo(128 + s * L * 0.55, y - 16, 128 + s * L, y + 22); g.quadraticCurveTo(128 + s * L * 0.55, y + 4, 128, y + 8); g.fill();
      g.strokeStyle = "rgba(30,60,24,.5)"; g.lineWidth = 1.5; g.stroke();
    }
  }
});
export const trunkTex = () => ctex("trunk3", 128, 256, (g, r) => {
  g.fillStyle = "#8a6a48"; g.fillRect(0, 0, 128, 256);
  for (let y = 0; y < 256; y += 14) { g.fillStyle = "rgba(50,34,22,.5)"; g.fillRect(0, y, 128, 4); g.fillStyle = "rgba(255,230,190,.14)"; g.fillRect(0, y + 4, 128, 3); }
  noiseLayer(g, 128, { per: 4, seed: 41, rgb: [40, 28, 20], a0: 0, a1: 0.3 }); void r;
});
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
/** footprint decals (alpha), 64 x 128: two shoes */
export const printTex = () => ctex("print3", 64, 128, (g) => {
  g.clearRect(0, 0, 64, 128); g.fillStyle = "rgba(70,48,30,.55)";
  for (const [x, y] of [[20, 90], [44, 38]]) { g.beginPath(); g.ellipse(x, y, 12, 26, 0, 0, 7); g.fill(); g.fillStyle = "rgba(255,238,205,.25)"; g.beginPath(); g.ellipse(x - 3, y - 6, 5, 14, 0, 0, 7); g.fill(); g.fillStyle = "rgba(70,48,30,.55)"; }
});
/** alien hull: violet plates, lime veins, 256 */
export const alienTex = () => ctex("alien3", 256, 256, (g, r) => {
  g.fillStyle = "#34264f"; g.fillRect(0, 0, 256, 256);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { g.fillStyle = jit(r, "#3f2f66", 0.12, 6, 0.1); g.beginPath(); g.roundRect(i * 64 + 3, j * 64 + 3, 58, 58, 12); g.fill(); g.strokeStyle = "rgba(14,8,26,.8)"; g.lineWidth = 3; g.stroke(); }
  noiseLayer(g, 256, { per: 5, seed: 51, rgb: [20, 10, 40], a0: 0, a1: 0.3 });
  for (let k = 0; k < 6; k++) { let x = r() * 256, y = r() * 256; g.strokeStyle = "rgba(170,240,90,.75)"; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); for (let s = 0; s < 5; s++) { x += U(r, -30, 30); y += U(r, -30, 30); g.lineTo(x, y); } g.stroke(); }
});
/** canvas for sandbag / burlap */
export const burlapTex = () => ctex("burlap3", 128, 128, (g, r) => {
  g.fillStyle = "#a79368"; g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 4) { g.fillStyle = y % 8 ? "rgba(255,240,200,.1)" : "rgba(60,44,24,.14)"; g.fillRect(0, y, 128, 2); }
  noiseLayer(g, 128, { per: 6, seed: 61, rgb: [60, 44, 24], a0: 0, a1: 0.25 }); void r;
});
/** helicopter: olive painted hull (re-uses metalPanel) with stencil marks */
export const heliHull = () => metalPanel("heliHull", { base: "#5b6a4a", nx: 3, ny: 2, rusty: false });
export const heliFloor = () => ctex("heliFloor", 512, 512, (g, r) => {
  g.fillStyle = "#3a4046"; g.fillRect(0, 0, 512, 512);
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const x = i * 64, y = j * 64; g.fillStyle = jit(r, "#444b53", 0.08, 3, 0.1); g.fillRect(x + 2, y + 2, 60, 60);
    g.strokeStyle = "rgba(230,235,245,.28)"; g.lineWidth = 3; for (let k = 0; k < 4; k++) { const o = 10 + k * 14; g.beginPath(); g.moveTo(x + o, y + 8); g.lineTo(x + o + (j % 2 ? 10 : -10), y + 56); g.stroke(); } }
  g.strokeStyle = "rgba(6,8,16,.8)"; g.lineWidth = 4; for (let k = 0; k <= 8; k++) { g.beginPath(); g.moveTo(k * 64, 0); g.lineTo(k * 64, 512); g.stroke(); g.beginPath(); g.moveTo(0, k * 64); g.lineTo(512, k * 64); g.stroke(); }
  noiseLayer(g, 512, { per: 6, seed: 71, a0: 0, a1: 0.18 }); scratches(g, r, 512, 40, 0.2); edgeDirt(g, 0, 0, 512, 512, 0.2, 0.05);
});
/** seat leather/webbing, 128 */
export const seatTex = () => ctex("seat3", 128, 128, (g, r) => {
  g.fillStyle = "#6b5a3a"; g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 32) { g.fillStyle = "rgba(0,0,0,.22)"; g.fillRect(0, y, 128, 3); g.fillStyle = "rgba(255,230,180,.16)"; g.fillRect(0, y + 3, 128, 3); }
  noiseLayer(g, 128, { per: 5, seed: 81, rgb: [30, 20, 10], a0: 0, a1: 0.25 }); void r;
});
/** analog gauge face, 128 */
export const gaugeTex = (key: string, ang: number) => ctex("gauge3" + key, 128, 128, (g) => {
  g.fillStyle = "#14161c"; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill();
  g.strokeStyle = "#cfd5dd"; g.lineWidth = 3; g.beginPath(); g.arc(64, 64, 56, 0, 7); g.stroke();
  for (let i = 0; i < 11; i++) { const a = Math.PI * (0.75 + 1.5 * i / 10); g.strokeStyle = "#e8ecf2"; g.lineWidth = i % 5 ? 2 : 4; g.beginPath(); g.moveTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46); g.lineTo(64 + Math.cos(a) * 54, 64 + Math.sin(a) * 54); g.stroke(); }
  g.strokeStyle = "#ff5a3a"; g.lineWidth = 4; const a = Math.PI * (0.75 + 1.5 * ang); g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(a) * 44, 64 + Math.sin(a) * 44); g.stroke();
  g.fillStyle = "#e8ecf2"; g.beginPath(); g.arc(64, 64, 6, 0, 7); g.fill();
});
/** wall clock + digital 06:00 screen */
export const digitalTex = (txt: string, col = "#7dffb0") => ctex("dig3" + txt + col, 256, 96, (g) => {
  g.fillStyle = "#04120c"; g.fillRect(0, 0, 256, 96);
  g.fillStyle = col; g.font = "900 70px Inter, Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(txt, 128, 52);
  g.fillStyle = "rgba(0,0,0,.28)"; for (let y = 0; y < 96; y += 3) g.fillRect(0, y, 256, 1);
  g.strokeStyle = "#0a0c14"; g.lineWidth = 8; g.strokeRect(0, 0, 256, 96); void rivet;
});
export const fbmUnused = fbm;
