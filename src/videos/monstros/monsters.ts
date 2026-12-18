// Monsters of the office, drawn as the same ink-outlined flat cards as the cast (600 x 1000 design space, base near y = 960).
// Snake (coiled on the neck), giant spider, six small office monsters. All take the card light angle like bodyFront.
import { Pen, INK, shade, mix } from "./toon";
type P2 = [number, number];
const rad = (d: number) => (d * Math.PI) / 180;
const ep = (cx: number, cy: number, rx: number, ry: number, a0 = 0, a1 = 360, n = 40, rot = 0): P2[] => {
  const out: P2[] = [], r = rad(rot);
  for (let i = 0; i <= n; i++) {
    const a = rad(a0 + ((a1 - a0) * i) / n), x = rx * Math.cos(a), y = ry * Math.sin(a);
    out.push([cx + x * Math.cos(r) - y * Math.sin(r), cy + x * Math.sin(r) + y * Math.cos(r)]);
  }
  return out;
};
/** shaded blob: crescent away from the light + ink ring */
const blob = (p: Pen, pts: P2[], col: string, light: number, R: number, ol = 12) => {
  p.shadedFill(pts, col, shade(col, 0.72), light, R);
  p.poly(pts, null, ol);
};
const eye = (p: Pen, x: number, y: number, rx: number, ry: number, lid: number, look = 0, col = "#ffffff") => {
  p.ell(x, y, rx, ry * (1 - 0.85 * lid), col, 7);
  if (lid < 0.8) p.ell(x + look * rx * 0.35, y + ry * 0.1, rx * 0.42, ry * 0.5 * (1 - lid), INK, 0);
};
export type MonOpts = { light: number; blink?: number; t?: number; tongue?: number };

// ---------------- snake: coiled twice, head up on the right ----------------
const SNAKE = "#4fa34a", BELLY = "#cfe58a", SPOT = "#2f7a3c";
export const drawSnake = (p: Pen, o: MonOpts) => {
  const t = o.t ?? 0, bob = 6 * Math.sin(t * 3);
  const ring = (cy: number, rx: number, ry: number, a0: number, a1: number) => ep(300, cy, rx, ry, a0, a1, 28);
  // back arcs
  p.line(ring(818, 236, 52, 180, 360), SNAKE, 56);
  p.line(ring(762, 206, 48, 180, 360), SNAKE, 52);
  // neck rising from the right end of the upper ring to the head
  const neck: P2[] = [];
  for (let i = 0; i <= 16; i++) { const u = i / 16; neck.push([506 - 40 * Math.sin(u * 2.2) + 20 * u, 762 - 330 * u + bob * u]); }
  p.line(neck, SNAKE, 50);
  p.stroke(neck.slice(2, 14).map(([x, y]) => [x + 12, y] as P2), 8, SPOT);
  // front arcs with belly stripe + spots
  const fa = ring(818, 236, 52, 0, 180), fb = ring(762, 206, 48, 0, 180);
  p.line(fa, SNAKE, 56); p.stroke(fa.slice(2, 27), 14, BELLY);
  p.line(fb, SNAKE, 52); p.stroke(fb.slice(2, 27), 14, BELLY);
  for (const arc of [fa, fb]) for (let i = 4; i < arc.length - 3; i += 5) p.dot(arc[i][0], arc[i][1] - 14, 7, SPOT);
  // head
  const hx = 478 + 6, hy = 422 + bob;
  blob(p, ep(hx, hy, 74, 52, 0, 360, 36, -12), SNAKE, o.light, 74);
  p.stroke(ep(hx + 8, hy + 22, 58, 20, 10, 170, 12, -12), 9, BELLY);
  const lid = o.blink ?? 0;
  p.ell(hx + 14, hy - 12, 17, 17 * (1 - 0.9 * lid), "#ffe14a", 6);
  if (lid < 0.7) p.stroke([[hx + 14, hy - 24], [hx + 14, hy]], 6, INK);
  p.dot(hx + 54, hy - 2, 4, INK);
  // forked tongue
  const tg = o.tongue ?? Math.max(0, Math.sin(t * 5)) ** 2;
  if (tg > 0.05) {
    const L = 70 * tg, x0 = hx + 70, y0 = hy + 14;
    p.stroke([[x0, y0], [x0 + L, y0 + 4]], 8, "#e0334c");
    p.stroke([[x0 + L, y0 + 4], [x0 + L + 20, y0 - 8]], 7, "#e0334c");
    p.stroke([[x0 + L, y0 + 4], [x0 + L + 20, y0 + 16]], 7, "#e0334c");
  }
};

// ---------------- spider: sofa-sized ----------------
const SP = "#4b2f6e", SPL = "#6a4690";
export const drawSpider = (p: Pen, o: MonOpts) => {
  const t = o.t ?? 0, step = (i: number) => 14 * Math.sin(t * 4 + i * 1.7);
  const cx = 300, by = 700;
  // eight legs: two segments up to a knee, down to the foot; drawn behind the body
  for (let i = 0; i < 8; i++) {
    const side = i < 4 ? -1 : 1, k = i % 4;
    const sy = by - 40 + k * 22, kx = cx + side * (170 + 40 * (k === 1 || k === 2 ? 1 : 0.6)), ky = by - 200 + k * 36 + step(i) * 0.5;
    const fx = cx + side * (270 + 14 * (k % 2)), fy = 950 - (3 - k) * 14 + step(i) * 0.3;
    p.line([[cx + side * 70, sy], [kx, ky], [fx, fy]], SP, 24);
    p.dot(kx, ky, 16, SPL);
  }
  // abdomen + cephalothorax
  blob(p, ep(cx, by + 30, 150, 130), SP, o.light, 150);
  p.stroke(ep(cx, by + 30, 70, 100, -70, 70, 14), 10, "#d93f68");
  p.poly([[cx - 26, by - 10], [cx + 26, by - 10], [cx + 10, by + 40], [cx + 26, by + 100], [cx - 26, by + 100], [cx - 10, by + 40]], "#d93f68", 6);
  blob(p, ep(cx, by - 120, 98, 82), SPL, o.light, 98);
  const lid = o.blink ?? 0;
  eye(p, cx - 36, by - 134, 22, 26, lid, 0, "#fff6c0"); eye(p, cx + 36, by - 134, 22, 26, lid, 0, "#fff6c0");
  for (const [x, y, r] of [[-70, -150, 11], [70, -150, 11], [-58, -110, 9], [58, -110, 9]] as const) p.ell(cx + x, by + y, r, r, "#ffd23a", 5);
  // fangs
  for (const s of [-1, 1]) p.poly([[cx + s * 20, by - 78], [cx + s * 44, by - 78], [cx + s * 34, by - 36]], "#f4f1ea", 6);
};

// ---------------- six small office monsters ----------------
export const MINI = 6;
export const drawMini = (p: Pen, kind: number, o: MonOpts) => {
  const t = o.t ?? 0, lid = o.blink ?? 0, L = o.light, w = 5 * Math.sin(t * 3 + kind);
  switch (kind % MINI) {
    case 0: { // slime with one eye
      const pts: P2[] = [...ep(300, 900, 190, 190, 180, 360, 28), [490, 940], [420, 960 + w], [300, 950], [190, 960 - w], [110, 940]];
      blob(p, pts, "#7ac943", L, 190);
      eye(p, 300, 800, 62, 70, lid);
      p.stroke(ep(300, 870, 50, 24, 10, 170, 10), 8, INK);
      p.ell(400, 960, 22, 30, "#7ac943", 7);
      break;
    }
    case 1: { // imp
      p.stroke([[390, 900], [470, 930], [490, 860 + w * 2]], 14, "#c43a3a");
      p.poly([[478, 840 + w * 2], [506, 868 + w * 2], [470, 874 + w * 2]], "#c43a3a", 7);
      blob(p, ep(300, 880, 100, 90), "#d84a42", L, 100);
      p.poly([[225, 665], [250, 740], [200, 730]], "#f4f1ea", 8); p.poly([[375, 665], [350, 740], [400, 730]], "#f4f1ea", 8);
      blob(p, ep(300, 780, 96, 88), "#e0584c", L, 96);
      eye(p, 265, 770, 20, 22, lid, 0, "#ffe14a"); eye(p, 335, 770, 20, 22, lid, 0, "#ffe14a");
      p.stroke(ep(300, 815, 36, 16, 10, 170, 10), 8, INK);
      p.stroke([[200, 880], [150, 930 + w]], 12, "#c43a3a"); p.stroke([[400, 880], [450, 930 - w]], 12, "#c43a3a");
      break;
    }
    case 2: { // ghost
      const top = ep(300, 800, 120, 150, 180, 360, 24), wave: P2[] = [[420, 800]];
      for (let i = 0; i <= 6; i++) wave.push([420 - i * 40, 940 + (i % 2 ? 18 : -10) + w]);
      blob(p, [...top, ...wave.slice(1)], "#e6ecff", L, 150);
      p.ell(262, 770, 20, 28 * (1 - 0.85 * lid), "#2b2f4a", 0); p.ell(338, 770, 20, 28 * (1 - 0.85 * lid), "#2b2f4a", 0);
      p.ell(300, 840, 18, 26, "#2b2f4a", 0);
      break;
    }
    case 3: { // purple cyclops with tentacles
      for (let i = 0; i < 3; i++) {
        const x = 220 + i * 80, s = (i - 1) * 40;
        p.line([[x, 850], [x + s, 910 + w], [x + s * 1.6 + 20 * Math.sin(t * 3 + i), 955]], "#8a4fb8", 34);
      }
      blob(p, ep(300, 780, 130, 120), "#9a5cc8", L, 130);
      eye(p, 300, 760, 56, 62, lid, Math.sin(t) * 0.6);
      p.stroke([[240, 835], [260, 852], [280, 835], [300, 852], [320, 835], [340, 852], [360, 835]], 8, INK);
      break;
    }
    case 4: { // gremlin with bat wings
      p.poly([[250, 790], [120, 690 + w], [150, 790], [100, 830], [200, 840], [250, 860]], "#3f5a8a", 8);
      p.poly([[350, 790], [480, 690 + w], [450, 790], [500, 830], [400, 840], [350, 860]], "#3f5a8a", 8);
      blob(p, ep(300, 860, 90, 100), "#5778b0", L, 100);
      p.poly([[238, 700], [260, 770], [215, 765]], "#5778b0", 8); p.poly([[362, 700], [340, 770], [385, 765]], "#5778b0", 8);
      blob(p, ep(300, 790, 82, 76), "#6c8cc6", L, 82);
      eye(p, 270, 785, 17, 19, lid, 0, "#ff6a5a"); eye(p, 330, 785, 17, 19, lid, 0, "#ff6a5a");
      p.stroke([[270, 825], [285, 838], [300, 825], [315, 838], [330, 825]], 7, INK);
      break;
    }
    default: { // floating eyeball on stalks
      for (let i = 0; i < 4; i++) { const x = 230 + i * 47; p.line([[x, 850], [x + (i - 1.5) * 10, 910], [x + (i - 1.5) * 24 + 12 * Math.sin(t * 3 + i), 955]], "#c46a7a", 20); }
      blob(p, ep(300, 780, 140, 140), "#f6efe6", L, 140);
      for (const [x, y, x2, y2] of [[190, 740, 235, 765], [410, 740, 365, 765], [230, 860, 262, 825], [372, 850, 340, 820]] as const) p.stroke([[x, y], [x2, y2]], 5, "#d9504f");
      p.ell(300 + Math.sin(t * 1.5) * 20, 780, 62, 62 * (1 - 0.8 * lid), "#d83a5a", 8);
      if (lid < 0.7) p.ell(300 + Math.sin(t * 1.5) * 20, 780, 26, 36, INK, 0);
      break;
    }
  }
  void mix;
};
