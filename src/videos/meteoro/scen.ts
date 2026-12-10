// Meteoro: procedural textures of the prehistoric plain (all cached by key, each drawn once per render process).
// Layer order from TEXTURAS.md: base -> per-piece variation -> structure -> bevel -> detail -> soft noise -> wear -> seams.
import { ctex, jit } from "./paint";
import { fbm, noiseLayer, scratches, edgeDirt } from "./tex";

type G = CanvasRenderingContext2D;
const U = (r: () => number, a: number, b: number) => a + (b - a) * r();
const TAU = Math.PI * 2;
const hex = (c: string): [number, number, number] => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mixc = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** vertical sky gradient: v = 0.5 is the horizon */
export const skyTex = (stops: string[], elev: number[]) => ctex("sky3" + stops.join(""), 8, 512, (g) => {
  const gr = g.createLinearGradient(0, 0, 0, 512);
  const at = (deg: number) => 0.5 - (deg / 90) * 0.5;
  const order = [...elev.keys()].reverse();
  for (const i of order) gr.addColorStop(Math.max(0, Math.min(1, at(elev[i]))), stops[i]);
  gr.addColorStop(0.5, stops[0]); gr.addColorStop(1, stops[0]);
  g.fillStyle = gr; g.fillRect(0, 0, 8, 512);
});
/** soft radial light (sun glow / fireball halo), 256 */
export const glowTex = (key = "glow3", core = "255,246,220") => ctex(key, 256, 256, (g) => {
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, `rgba(${core},1)`); gr.addColorStop(0.18, `rgba(${core},.85)`); gr.addColorStop(0.5, `rgba(${core},.22)`); gr.addColorStop(1, `rgba(${core},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
});

/** per-pixel field texture helper: colour from f(x, y) in 0..1 cells */
const field = (g: G, size: number, f: (u: number, v: number, x: number, y: number) => [number, number, number]) => {
  const im = g.createImageData(size, size), d = im.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const c = f(x / size, y / size, x, y), i = (y * size + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; }
  g.putImageData(im, 0, 0);
};

/** savanna ground: dry soil patches, grass clumps, pebbles, dried cracks, darker trampled paths */
export const groundTex = (key = "ground") => ctex(key, 512, 512, (g, r) => {
  const S = 512, soil = hex("#b8935a"), soil2 = hex("#9c7646"), grassA = hex("#86a24a"), grassB = hex("#6a8f3c"), dry = hex("#c4ae6c");
  field(g, S, (u, v) => {
    const n = fbm(u * 5, v * 5, 5, 4, 3), m = fbm(u * 11, v * 11, 11, 3, 8), w = fbm(u * 3, v * 3, 3, 3, 21);
    const patch = Math.min(1, Math.max(0, (n - 0.42) * 5)); // 0 = soil, 1 = grass
    let c = mixc(mixc(soil, soil2, w), mixc(grassA, grassB, m), patch);
    c = mixc(c, dry, Math.max(0, (m - 0.62) * 2.4) * (1 - patch * 0.5));
    const k = 0.93 + 0.14 * fbm(u * 40, v * 40, 40, 2, 5);
    return [c[0] * k, c[1] * k, c[2] * k];
  });
  // grass blades and tufts
  for (let i = 0; i < 1700; i++) {
    const x = r() * S, y = r() * S, hgt = U(r, 6, 17), a = U(r, -0.5, 0.5);
    g.strokeStyle = r() < 0.5 ? "rgba(70,110,40,.5)" : "rgba(170,190,90,.4)"; g.lineWidth = U(r, 1.2, 2.4);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.sin(a) * hgt, y - Math.cos(a) * hgt); g.stroke();
  }
  // pebbles with a lit top and a dark underside
  for (let i = 0; i < 260; i++) {
    const x = r() * S, y = r() * S, rr = U(r, 2, 5.5);
    g.fillStyle = "rgba(40,28,20,.35)"; g.beginPath(); g.ellipse(x + 1, y + 1.6, rr * 1.15, rr * 0.8, 0, 0, TAU); g.fill();
    g.fillStyle = jit(r, "#a89a86", 0.12, 4, 0.1); g.beginPath(); g.ellipse(x, y, rr, rr * 0.75, 0, 0, TAU); g.fill();
    g.fillStyle = "rgba(255,255,255,.28)"; g.beginPath(); g.ellipse(x - rr * 0.25, y - rr * 0.25, rr * 0.4, rr * 0.25, 0, 0, TAU); g.fill();
  }
  // dried mud cracks in the soil areas
  g.strokeStyle = "rgba(60,38,18,.4)"; g.lineWidth = 1.6; g.lineCap = "round";
  for (let i = 0; i < 38; i++) { let x = r() * S, y = r() * S; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += U(r, -22, 22); y += U(r, -22, 22); g.lineTo(x, y); } g.stroke(); }
  noiseLayer(g, S, { per: 7, oct: 3, seed: 6, rgb: [30, 20, 10], a0: 0, a1: 0.14 });
});
/** layered rock: strata bands bent by noise, dark cracks, lichen specks, bevelled chips */
export const rockTex = (key = "rock", base = "#8e8070") => ctex(key, 512, 512, (g, r) => {
  const S = 512, c0 = hex(base), c1 = mixc(hex(base), hex("#c9b49a"), 0.55), c2 = mixc(hex(base), hex("#4c3f46"), 0.55);
  field(g, S, (u, v) => {
    const w = fbm(u * 4, v * 4, 4, 3, 2) * 1.4, band = 0.5 + 0.5 * Math.sin((v * 9 + w) * TAU), n = fbm(u * 9, v * 9, 9, 4, 7);
    let c = mixc(c2, c1, band * 0.65 + n * 0.45);
    c = mixc(c, c0, 0.35);
    const k = 0.9 + 0.2 * fbm(u * 30, v * 30, 30, 2, 9);
    return [c[0] * k, c[1] * k, c[2] * k];
  });
  noiseLayer(g, S, { per: 5, oct: 4, seed: 4, rgb: [20, 12, 24], a0: 0, a1: 0.3, ridge: true }); // cracks
  for (let i = 0; i < 70; i++) { const x = r() * S, y = r() * S, rr = U(r, 3, 9); g.fillStyle = `rgba(150,170,70,${U(r, 0.12, 0.3)})`; g.beginPath(); g.ellipse(x, y, rr, rr * 0.6, U(r, 0, 3), 0, TAU); g.fill(); }
  scratches(g, r, S, 40, 0.18);
  edgeDirt(g, 0, 0, S, S, 0.2, 0.06);
});
/** bark: vertical furrows, knots, lichen */
export const barkTex = (key = "bark", base = "#6a4a32") => ctex(key, 256, 256, (g, r) => {
  const S = 256, c0 = hex(base);
  field(g, S, (u, v) => {
    const f = fbm(u * 9, v * 1.3, 9, 3, 11), ridge = 0.5 + 0.5 * Math.sin((u * 18 + f * 3) * TAU / 2), k = 0.62 + 0.55 * ridge * (0.7 + 0.3 * f);
    return [c0[0] * k, c0[1] * k, c0[2] * k];
  });
  for (let i = 0; i < 5; i++) { const x = r() * S, y = r() * S; for (let k = 4; k > 0; k--) { g.strokeStyle = `rgba(30,18,10,${0.2 + 0.1 * k})`; g.lineWidth = 2; g.beginPath(); g.ellipse(x, y, k * 4, k * 6.5, 0, 0, TAU); g.stroke(); } }
  for (let i = 0; i < 18; i++) { g.fillStyle = "rgba(160,190,90,.22)"; g.beginPath(); g.ellipse(r() * S, r() * S, U(r, 3, 8), U(r, 2, 5), 0, 0, TAU); g.fill(); }
});
/** foliage: leaf blotches with a lighter vein pattern */
export const leafTex = (key = "leaf", base = "#4f9a3c", lite = "#8cc455") => ctex(key, 256, 256, (g, r) => {
  const S = 256, a = hex(base), b = hex(lite);
  field(g, S, (u, v) => { const n = fbm(u * 6, v * 6, 6, 3, 14), m = fbm(u * 18, v * 18, 18, 2, 3), c = mixc(a, b, Math.min(1, n * 1.2 + m * 0.25)); const k = 0.82 + 0.3 * m; return [c[0] * k, c[1] * k, c[2] * k]; });
  g.strokeStyle = "rgba(30,60,20,.28)"; g.lineWidth = 2;
  for (let i = 0; i < 36; i++) { const x = r() * S, y = r() * S; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + U(r, -18, 18), y + 14, x + U(r, -10, 10), y + 30); g.stroke(); }
  for (let i = 0; i < 40; i++) { g.fillStyle = "rgba(255,255,200,.1)"; g.beginPath(); g.ellipse(r() * S, r() * S, U(r, 3, 9), U(r, 2, 4), U(r, 0, 3), 0, TAU); g.fill(); }
});
/** shallow river: deep teal centre fading to bright shallows, caustic web, glints and foam flecks */
export const waterTex = (key = "water") => ctex(key, 512, 512, (g, r) => {
  const S = 512, deep = hex("#1d7fa6"), shallow = hex("#4fc4c8");
  field(g, S, (u, v) => {
    const n = fbm(u * 6, v * 6, 6, 3, 31), w = fbm(u * 3 + n, v * 3, 3, 2, 9), c = mixc(deep, shallow, 0.25 + 0.6 * w);
    return [c[0], c[1], c[2]];
  });
  noiseLayer(g, S, { per: 8, oct: 3, seed: 5, rgb: [210, 250, 255], a0: 0, a1: 0.5, ridge: true }); // caustic web
  for (let i = 0; i < 90; i++) { const x = r() * S, y = r() * S; g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = U(r, 1.5, 3); g.beginPath(); g.moveTo(x, y); g.lineTo(x + U(r, 14, 46), y + U(r, -2, 2)); g.stroke(); }
});
/** far mountains / volcano flank: stratified purple-brown rock */
export const mountTex = () => rockTex("mount", "#8a6f7a");
/** giant footprint decal (three toes + pad), transparent, 256 */
export const printTex = () => ctex("print", 256, 256, (g) => {
  const draw = (dx: number, dy: number, col: string, grow = 0) => {
    g.fillStyle = col;
    g.beginPath(); g.ellipse(128 + dx, 168 + dy, 52 + grow, 46 + grow, 0, 0, TAU); g.fill();
    for (const [a, l] of [[-0.62, 1], [0, 1.15], [0.62, 1]] as const) { g.save(); g.translate(128 + dx, 150 + dy); g.rotate(a); g.beginPath(); g.ellipse(0, -62, 22 + grow, 36 * l + grow, 0, 0, TAU); g.fill(); g.restore(); }
  };
  draw(2, 3, "rgba(255,240,200,.35)", 6); draw(0, 0, "rgba(60,38,20,.78)");
  draw(-2, -3, "rgba(30,18,10,.0)", -8);
});
/** dinosaur egg: cream shell with brown freckles */
export const eggTex = () => ctex("egg", 128, 128, (g, r) => {
  g.fillStyle = "#f2e6c4"; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(130,90,50,${U(r, 0.25, 0.55)})`; g.beginPath(); g.ellipse(r() * 128, r() * 128, U(r, 2, 6), U(r, 1.5, 4), U(r, 0, 3), 0, TAU); g.fill(); }
  noiseLayer(g, 128, { per: 4, oct: 3, seed: 3, rgb: [90, 60, 30], a0: 0, a1: 0.18 });
});
/** burnt ground after the wave (scorched overlay, 256) */
export const scorchTex = () => ctex("scorch", 256, 256, (g) => {
  const gr = g.createRadialGradient(128, 128, 10, 128, 128, 128); gr.addColorStop(0, "rgba(20,12,10,.75)"); gr.addColorStop(1, "rgba(20,12,10,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
});
/** soft cloud-shadow blobs painted over the ground (day), 256 */
export const cloudShadowTex = () => ctex("cshadow", 256, 256, (g) => {
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128); gr.addColorStop(0, "rgba(30,40,80,.5)"); gr.addColorStop(1, "rgba(30,40,80,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
});
