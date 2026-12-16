// tex.ts: biblioteca de texturas procedurais reutilizavel (TEXTURAS.md do skill cartoon-3d-short).
// Tudo e CanvasTexture 256/512 (nunca > 1024), tileavel, com cache por chave: cada processo de render distribuido
// desenha cada textura UMA vez. Sem dependencias alem de three e do ctex/rng de paint.ts.
import * as THREE from "three";
import { ctex, jit } from "./paint";

type G = CanvasRenderingContext2D;
type R = () => number;

// ---------------- ruido (tileavel: periodo `per` celulas) ----------------
const hash = (x: number, y: number, s: number) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 982451653)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** ruido de valor suave em (x, y) em celulas; repete a cada `per` celulas */
export const vnoise = (x: number, y: number, per: number, s = 0) => {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const w = (a: number) => ((a % per) + per) % per;
  const a = hash(w(xi), w(yi), s), b = hash(w(xi + 1), w(yi), s), c = hash(w(xi), w(yi + 1), s), d = hash(w(xi + 1), w(yi + 1), s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
/** fbm 0..1 tileavel: `oct` oitavas, cada uma com o dobro da frequencia */
export const fbm = (x: number, y: number, per: number, oct = 4, s = 0) => {
  let a = 0, k = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { a += k * vnoise(x * f, y * f, per * f, s + i * 17); n += k; k *= 0.5; f *= 2; }
  return a / n;
};
/** camada de ruido colorida por cima do que ja foi desenhado: alpha = lerp(a0, a1, fbm) */
export const noiseLayer = (g: G, size: number, o: { per?: number; oct?: number; seed?: number; rgb?: [number, number, number]; a0?: number; a1?: number; ridge?: boolean } = {}) => {
  const { per = 8, oct = 4, seed = 1, rgb = [0, 0, 0], a0 = 0, a1 = 0.2, ridge = false } = o;
  const cv = document.createElement("canvas"); cv.width = cv.height = size;
  const c = cv.getContext("2d")!, im = c.createImageData(size, size), d = im.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let n = fbm((x / size) * per, (y / size) * per, per, oct, seed);
    if (ridge) n = 1 - Math.abs(2 * n - 1);
    const i = (y * size + x) * 4; d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = 255 * (a0 + (a1 - a0) * n);
  }
  c.putImageData(im, 0, 0); g.drawImage(cv, 0, 0);
};

// ---------------- pecas pequenas ----------------
const U = (r: R, a: number, b: number) => a + (b - a) * r();
/** parafuso/rebite com brilho no canto de cima-esquerda e sombra embaixo-direita */
export const rivet = (g: G, x: number, y: number, rad: number, base = "#8f98ad") => {
  g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.arc(x + rad * 0.25, y + rad * 0.35, rad * 1.15, 0, 7); g.fill();
  g.fillStyle = base; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
  g.fillStyle = "rgba(255,255,255,.55)"; g.beginPath(); g.arc(x - rad * 0.3, y - rad * 0.3, rad * 0.42, 0, 7); g.fill();
};
/** arranhoes: tracos finos curtos, claros e escuros, quase horizontais */
export const scratches = (g: G, r: R, size: number, n: number, a = 0.25) => {
  g.lineWidth = 1;
  for (let i = 0; i < n; i++) {
    const x = r() * size, y = r() * size, L = U(r, 8, 46), an = (r() - 0.5) * 0.7;
    g.strokeStyle = r() < 0.6 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.2})`;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(an) * L, y + Math.sin(an) * L); g.stroke();
  }
};
/** sujeira de cantos (AO falso na propria textura): gradientes escuros nas 4 bordas de um retangulo */
export const edgeDirt = (g: G, x: number, y: number, w: number, h: number, k = 0.28, depth = 0.09) => {
  const d = Math.min(w, h) * depth;
  const side = (x0: number, y0: number, x1: number, y1: number, rx: number, ry: number, rw: number, rh: number) => {
    const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, `rgba(10,8,16,${k})`); gr.addColorStop(1, "rgba(10,8,16,0)");
    g.fillStyle = gr; g.fillRect(rx, ry, rw, rh);
  };
  side(x, y, x, y + d, x, y, w, d); side(x, y + h, x, y + h - d, x, y + h - d, w, d);
  side(x, y, x + d, y, x, y, d, h); side(x + w, y, x + w - d, y, x + w - d, y, d, h);
};
/** ferrugem: manchas laranja-marrom macias + escorridos verticais saindo de pontos (rebites) */
export const rust = (g: G, r: R, size: number, n = 6, a = 0.3) => {
  for (let i = 0; i < n; i++) {
    const x = r() * size, y = r() * size, rad = U(r, 8, 26);
    const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `rgba(150,78,34,${a})`); gr.addColorStop(1, "rgba(150,78,34,0)");
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    const L = U(r, 16, 60), gr2 = g.createLinearGradient(0, y, 0, y + L); gr2.addColorStop(0, `rgba(130,66,28,${a * 0.9})`); gr2.addColorStop(1, "rgba(130,66,28,0)");
    g.fillStyle = gr2; g.fillRect(x - 1.5, y, 3, L);
  }
};
/** mancha de oleo: elipse escura com brilho arco-iris fraco (so vale perto de pecas mecanicas) */
export const oilStain = (g: G, x: number, y: number, rx: number, ry: number) => {
  const gr = g.createRadialGradient(x, y, 0, x, y, rx); gr.addColorStop(0, "rgba(8,6,14,.5)"); gr.addColorStop(0.7, "rgba(20,14,30,.3)"); gr.addColorStop(1, "rgba(20,14,30,0)");
  g.save(); g.translate(x, y); g.scale(1, ry / rx); g.translate(-x, -y); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rx, 0, 7); g.fill(); g.restore();
  g.strokeStyle = "rgba(120,200,255,.18)"; g.lineWidth = 2; g.beginPath(); g.ellipse(x - rx * 0.1, y - ry * 0.1, rx * 0.5, ry * 0.45, 0, 0.2, 2.4); g.stroke();
};

// ---------------- texturas de superficie ----------------
/** painel metalico: chapas com tom proprio, chanfro, parafusos, metal escovado, riscos, sujeira de borda e ferrugem */
export const metalPanel = (key: string, o: { size?: number; base?: string; nx?: number; ny?: number; rivets?: boolean; rusty?: boolean } = {}) => {
  const { size = 512, base = "#566179", nx = 3, ny = 2, rivets = true, rusty = false } = o;
  return ctex(key, size, size, (g, r) => {
    g.fillStyle = base; g.fillRect(0, 0, size, size);
    const pw = size / nx, ph = size / ny;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = i * pw, y = j * ph;
      g.fillStyle = jit(r, base, 0.07, 3, 0.1); g.fillRect(x, y, pw, ph);
      g.save(); g.beginPath(); g.rect(x, y, pw, ph); g.clip();
      for (let k = 0; k < 90; k++) { g.fillStyle = r() < 0.5 ? "rgba(255,255,255,.035)" : "rgba(0,0,12,.05)"; g.fillRect(x + r() * pw, y + r() * ph, U(r, 20, 120), 1); } // escovado
      g.restore();
      edgeDirt(g, x, y, pw, ph, 0.3, 0.1);
      g.fillStyle = "rgba(255,255,255,.2)"; g.fillRect(x, y, pw, 2); g.fillRect(x, y, 2, ph);       // chanfro claro (luz de cima-esquerda)
      g.fillStyle = "rgba(0,0,10,.4)"; g.fillRect(x, y + ph - 2, pw, 2); g.fillRect(x + pw - 2, y, 2, ph); // chanfro escuro
      g.strokeStyle = "rgba(8,10,22,.8)"; g.lineWidth = 3; g.strokeRect(x, y, pw, ph);                // emenda
      if (rivets) for (const [rx, ry] of [[10, 10], [pw - 10, 10], [10, ph - 10], [pw - 10, ph - 10]]) rivet(g, x + rx, y + ry, 3.4, jit(r, "#8f98ad", 0.08, 2, 0.1));
    }
    noiseLayer(g, size, { per: 6, oct: 4, seed: 3, a0: 0, a1: 0.12 });
    scratches(g, r, size, 36);
    if (rusty) rust(g, r, size, 7, 0.28);
  });
};
/** piso de borracha/grade com pinos em relevo (uso: corredores, pontes). base escura, pinos mais claros, desgaste nos meios */
export const studFloor = (key: string, o: { size?: number; base?: string; stud?: string; n?: number } = {}) => {
  const { size = 512, base = "#2e3648", stud = "#4a556c", n = 16 } = o;
  return ctex(key, size, size, (g, r) => {
    g.fillStyle = base; g.fillRect(0, 0, size, size);
    const c = size / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * c, y = (j + 0.5) * c;
      g.fillStyle = "rgba(0,0,0,.4)"; g.beginPath(); g.arc(x + 1.5, y + 2, c * 0.3, 0, 7); g.fill();
      g.fillStyle = jit(r, stud, 0.1, 2, 0.1); g.beginPath(); g.arc(x, y, c * 0.3, 0, 7); g.fill();
      g.fillStyle = "rgba(255,255,255,.22)"; g.beginPath(); g.arc(x - c * 0.1, y - c * 0.1, c * 0.12, 0, 7); g.fill();
    }
    g.strokeStyle = "rgba(6,8,16,.75)"; g.lineWidth = 6;
    for (const v of [0, size / 2]) { g.beginPath(); g.moveTo(v, 0); g.lineTo(v, size); g.stroke(); g.beginPath(); g.moveTo(0, v); g.lineTo(size, v); g.stroke(); }
    noiseLayer(g, size, { per: 5, seed: 9, a0: 0, a1: 0.16 });
    oilStain(g, size * 0.3, size * 0.7, 46, 26); scratches(g, r, size, 24, 0.18);
  });
};
/** azulejo de piscina: n x n peças com matiz/valor variando, rejunte escuro, brilho de canto; `caust` soma luz de caustics */
export const poolTile = (key: string, o: { size?: number; n?: number; base?: string; grout?: string; caust?: boolean } = {}) => {
  const { size = 512, n = 4, base = "#58aebf", grout = "#1f5a72", caust = false } = o;
  return ctex(key, size, size, (g, r) => {
    g.fillStyle = grout; g.fillRect(0, 0, size, size);
    const c = size / n, gap = Math.max(3, size / 128);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = i * c + gap / 2, y = j * c + gap / 2, w = c - gap;
      g.fillStyle = jit(r, base, 0.1, 6, 0.12); g.beginPath(); g.roundRect(x, y, w, w, w * 0.06); g.fill();
      const gr = g.createLinearGradient(x, y, x + w, y + w); gr.addColorStop(0, "rgba(255,255,255,.22)"); gr.addColorStop(0.45, "rgba(255,255,255,0)"); gr.addColorStop(1, "rgba(0,30,50,.2)");
      g.fillStyle = gr; g.fillRect(x, y, w, w);
      g.fillStyle = "rgba(255,255,255,.35)"; g.fillRect(x + 2, y + 2, w * 0.4, 2); // brilho de quina
    }
    noiseLayer(g, size, { per: 7, seed: 5, a0: 0, a1: 0.1 });
    if (caust) caustics(g, size, 0.5);
  });
};
/** caustics: rede de linhas luminosas (ruido ridge duplo) somada em "lighter"; tileavel. Use sobre piso/parede de agua. */
export const caustics = (g: G, size: number, a = 0.5) => {
  const cv = document.createElement("canvas"); cv.width = cv.height = size;
  const c = cv.getContext("2d")!, im = c.createImageData(size, size), d = im.data, per = 5;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x / size) * per, v = (y / size) * per;
    const wx = (fbm(u, v, per, 2, 40) - 0.5) * 1.1, wy = (fbm(u, v, per, 2, 50) - 0.5) * 1.1;   // distorce o dominio
    const n1 = 1 - Math.abs(2 * fbm(u + wx, v + wy, per, 3, 60) - 1), n2 = 1 - Math.abs(2 * fbm(u * 1.3 - wy, v * 1.3 + wx, Math.round(per * 1.3), 3, 70) - 1);
    const k = Math.pow(n1 * n2, 6) * 2.6, i = (y * size + x) * 4;
    d[i] = 200; d[i + 1] = 245; d[i + 2] = 255; d[i + 3] = Math.min(255, 255 * k * a);
  }
  c.putImageData(im, 0, 0); g.save(); g.globalCompositeOperation = "lighter"; g.drawImage(cv, 0, 0); g.restore();
};
/** madeira: tabuas horizontais, veios por seno deformado por ruido, nos, emendas e pregos */
export const wood = (key: string, o: { size?: number; light?: string; dark?: string; planks?: number } = {}) => {
  const { size = 512, light = "#c98a4f", dark = "#7a4a26", planks = 4 } = o;
  return ctex(key, size, size, (g, r) => {
    const ph = size / planks;
    for (let p = 0; p < planks; p++) {
      const y0 = p * ph, tone = jit(r, light, 0.08, 3, 0.1);
      g.fillStyle = tone; g.fillRect(0, y0, size, ph);
      const cv = document.createElement("canvas"); cv.width = size; cv.height = Math.ceil(ph);
      const c = cv.getContext("2d")!, im = c.createImageData(size, cv.height), d = im.data, s = p * 31;
      for (let y = 0; y < cv.height; y++) for (let x = 0; x < size; x++) {
        const w = fbm((x / size) * 4, (y / ph) * 1, 4, 3, s) * 9;                       // deformacao do veio
        const grain = 0.5 + 0.5 * Math.sin(((y / ph) * 14 + w) * Math.PI * 2 / 1.5);
        const i = (y * size + x) * 4; d[i] = 70; d[i + 1] = 38; d[i + 2] = 14; d[i + 3] = 255 * 0.34 * grain * grain;
      }
      c.putImageData(im, 0, 0); g.drawImage(cv, 0, y0);
      if (r() < 0.7) { const kx = U(r, 40, size - 40), ky = y0 + U(r, ph * 0.3, ph * 0.7);   // no
        for (let k = 4; k > 0; k--) { g.strokeStyle = `rgba(60,30,12,${0.18 + 0.1 * k})`; g.lineWidth = 2; g.beginPath(); g.ellipse(kx, ky, k * 5, k * 2.6, 0, 0, 7); g.stroke(); } }
      g.fillStyle = dark; g.fillRect(0, y0, size, 3); g.fillStyle = "rgba(255,255,255,.12)"; g.fillRect(0, y0 + 3, size, 2);
      g.fillStyle = dark; g.fillRect(U(r, 100, size - 100) | 0, y0, 3, ph);                      // emenda de topo
      for (const nx of [14, size - 14]) { g.fillStyle = "#2c1a0e"; g.beginPath(); g.arc(nx, y0 + ph / 2, 2.6, 0, 7); g.fill(); }
    }
    edgeDirt(g, 0, 0, size, size, 0.12, 0.05);
  });
};
/** tecido: trama cruzada (duas direcoes de fio), ruido de fibra e costura tracejada opcional */
export const fabric = (key: string, o: { size?: number; base?: string; seam?: boolean } = {}) => {
  const { size = 256, base = "#e2453c", seam = true } = o;
  return ctex(key, size, size, (g, r) => {
    g.fillStyle = base; g.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 4) for (let x = 0; x < size; x += 4) {
      const odd = ((x + y) / 4) % 2;
      g.fillStyle = odd ? "rgba(255,255,255,.07)" : "rgba(0,0,0,.09)"; g.fillRect(x, y, 4, 2);
      g.fillStyle = odd ? "rgba(0,0,0,.05)" : "rgba(255,255,255,.05)"; g.fillRect(x, y + 2, 2, 2);
    }
    noiseLayer(g, size, { per: 10, seed: 11, a0: 0, a1: 0.1 });
    if (seam) { g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 2; g.setLineDash([7, 5]); g.beginPath(); g.moveTo(0, size * 0.5); g.lineTo(size, size * 0.5); g.stroke(); g.setLineDash([]); }
    edgeDirt(g, 0, 0, size, size, 0.1, 0.06);
    void r;
  });
};
/** faixas de perigo com bordas gastas, parafusos e sujeira (substitui listras chapadas) */
export const hazard = (key: string, o: { size?: number; a?: string; b?: string } = {}) => {
  const { size = 256, a = "#f2c230", b = "#241726" } = o;
  return ctex(key, size, size, (g, r) => {
    g.fillStyle = a; g.fillRect(0, 0, size, size); g.fillStyle = b;
    for (let y = -size; y < size * 2; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(size, y + size); g.lineTo(size, y + size + 34); g.lineTo(0, y + 34); g.fill(); }
    noiseLayer(g, size, { per: 6, seed: 21, a0: 0, a1: 0.22 }); scratches(g, r, size, 30, 0.3); edgeDirt(g, 0, 0, size, size, 0.35, 0.12);
  });
};
/** tela emissiva (monitor/console): scanlines, barras e linhas de "texto" em blocos; use com MeshBasicMaterial color > 1 para brilhar */
export const screenTex = (key: string, o: { w?: number; h?: number; col?: string; bg?: string } = {}) => {
  const { w = 256, h = 160, col = "#7dffb0", bg = "#04140e" } = o;
  return ctex(key, w, h, (g, r) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = col; g.globalAlpha = 0.85;
    for (let i = 0; i < 6; i++) g.fillRect(12, 14 + i * 12, U(r, 40, w * 0.45), 5);
    for (let i = 0; i < 14; i++) { const bh = U(r, 10, h * 0.5); g.fillRect(w * 0.55 + i * 11, h - 12 - bh, 7, bh); }
    g.globalAlpha = 1; g.fillStyle = "rgba(0,0,0,.28)"; for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);   // scanlines
    const gr = g.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.7); gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,.5)"); g.fillStyle = gr; g.fillRect(0, 0, w, h); // vinheta
    g.strokeStyle = "#0a0c14"; g.lineWidth = 6; g.strokeRect(0, 0, w, h);
  });
};
/** vidro: faixas diagonais de reflexo (alpha) + borda interna; para planos transparentes sobre janelas */
export const glassTex = (key: string, o: { size?: number } = {}) => {
  const { size = 512 } = o;
  return ctex(key, size, size, (g) => {
    g.clearRect(0, 0, size, size);
    for (const [x, wd, a] of [[0.18, 0.1, 0.16], [0.34, 0.03, 0.12], [0.6, 0.16, 0.1]] as const) {
      const gr = g.createLinearGradient((x - 0.2) * size, 0, (x + wd + 0.2) * size, size);
      gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(0.5, `rgba(235,248,255,${a})`); gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr; g.fillRect(0, 0, size, size);
    }
    g.strokeStyle = "rgba(200,230,255,.35)"; g.lineWidth = 6; g.strokeRect(3, 3, size - 6, size - 6);
  });
};
/** gradiente vertical de alpha para "AO falso": plano preto colado na parede, escuro no pe (dir "up") ou no teto ("down") */
export const aoStrip = (key: string, dir: "up" | "down" = "up", k = 0.55) => ctex(key, 4, 128, (g) => {
  const gr = g.createLinearGradient(0, dir === "up" ? 128 : 0, 0, dir === "up" ? 0 : 128);
  gr.addColorStop(0, `rgba(4,6,14,${k})`); gr.addColorStop(0.35, `rgba(4,6,14,${k * 0.35})`); gr.addColorStop(1, "rgba(4,6,14,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 4, 128);
});

// ---------------- materiais ----------------
/** gradientMap de n tons (3-5) para MeshToonMaterial: degraus duros, NearestFilter */
export const toonGradient = (tones: number[] = [0.35, 0.62, 0.86, 1]) => {
  const data = new Uint8Array(tones.map((t) => Math.round(255 * t)));
  const tex = new THREE.DataTexture(data, tones.length, 1, THREE.RedFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  return tex;
};
/** material toon pronto (cache pela chave): cor + gradientMap; `emissive` para telas/alarmes/neon */
const toonCache = new Map<string, THREE.MeshToonMaterial>();
export const toonMat = (key: string, color: string, o: { tones?: number[]; map?: THREE.Texture; emissive?: string; emissiveIntensity?: number } = {}) => {
  let m = toonCache.get(key);
  if (!m) {
    m = new THREE.MeshToonMaterial({ color, map: o.map, gradientMap: toonGradient(o.tones), emissive: o.emissive ?? "#000000", emissiveIntensity: o.emissiveIntensity ?? 1 });
    toonCache.set(key, m);
  }
  return m;
};
