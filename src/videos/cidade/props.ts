// Story props for "Tempo de Vida": 2D effect cards (wrist close-up, speech bubble, heart, +3h burst, honks, floating
// digits) and the painted sign faces (turnstile display, kiosk, rent, billboard), all in the skill's plum-ink style.
import { Pen, INK, mix } from "./toon";

export const fmt = (sec: number) => {
  const s = Math.max(0, Math.ceil(sec - 1e-6)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
};
export const GREEN = "#3dff7a", RED = "#ff4a4a", GOLD = "#ffd23a";

const rr = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
const glowText = (g: CanvasRenderingContext2D, txt: string, x: number, y: number, px: number, col: string, blur: number) => {
  g.font = `900 ${px}px Arial`; g.textAlign = "center"; g.textBaseline = "middle";
  g.shadowColor = col; g.shadowBlur = blur; g.fillStyle = col; g.fillText(txt, x, y);
  g.shadowBlur = blur * 0.4; g.fillStyle = mix(col, "#ffffff", 0.35); g.fillText(txt, x, y); g.shadowBlur = 0;
};

/** forearm close-up on a 1000 x 1000 canvas: the cast's stick arm (sleeve colour stroke + ink rim), ink-dot hand,
 *  and the glowing wrist display turned to the lens */
export const fxArmCU = (p: Pen, txt: string, col: string, sleeve: string) => {
  const g = p.g;
  const A: [number, number] = [1080, 1010], E: [number, number] = [640, 640], H: [number, number] = [330, 470];
  p.stroke([A, E], 170, INK); p.stroke([A, E], 140, sleeve);
  p.stroke([E, H], 120, INK); p.stroke([E, H], 92, mix(sleeve, "#ffe2c2", 0.0));
  p.stroke([[E[0] + 40, E[1] + 30], [E[0] - 10, E[1] - 10]], 150, INK); p.stroke([[E[0] + 40, E[1] + 30], [E[0] - 5, E[1] - 5]], 124, sleeve); // cuff
  p.dot(H[0], H[1], 82, INK);
  const wx = E[0] + (H[0] - E[0]) * 0.48, wy = E[1] + (H[1] - E[1]) * 0.48, ang = Math.atan2(H[1] - E[1], H[0] - E[0]);
  g.save(); g.translate(wx, wy); g.rotate(ang + Math.PI);
  g.fillStyle = INK; rr(g, -250, -125, 500, 250, 50); g.fill();
  g.fillStyle = "#0b1610"; rr(g, -222, -98, 444, 196, 34); g.fill();
  g.fillStyle = mix(col, "#0b1610", 0.82); rr(g, -205, -80, 410, 160, 26); g.fill();
  glowText(g, txt, 0, 6, txt.length > 8 ? 96 : 116, col, 40);
  g.restore();
};

/** speech bubble on a 520 x 380 canvas (no words: scribbles) */
export const fxBubble = (p: Pen, k: number) => {
  const g = p.g;
  g.save(); g.lineJoin = "round";
  g.beginPath(); g.ellipse(260, 160, 230, 135, 0, 0, Math.PI * 2); g.moveTo(170, 270); g.lineTo(120, 370); g.lineTo(240, 285);
  g.fillStyle = "#ffffff"; g.fill(); g.lineWidth = 14; g.strokeStyle = INK; g.stroke();
  g.beginPath(); g.ellipse(260, 160, 222, 127, 0, 0, Math.PI * 2); g.fillStyle = "#ffffff"; g.fill();
  g.font = "900 70px Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = INK;
  g.fillText(k % 2 ? "BLÁ BLÁ" : "BLÁ BLÁ!", 260, 132); g.font = "900 52px Arial"; g.fillText("blá blá blá...", 260, 205);
  g.restore();
};

/** beating heart on a 400 x 420 canvas with the "-1s" it costs */
export const fxHeart = (p: Pen, beat: number) => {
  const g = p.g, s = 1 + 0.14 * beat;
  g.save(); g.translate(200, 175); g.scale(s, s);
  g.beginPath(); g.moveTo(0, 95); g.bezierCurveTo(-170, -10, -95, -135, 0, -55); g.bezierCurveTo(95, -135, 170, -10, 0, 95); g.closePath();
  g.fillStyle = "#e8344a"; g.fill(); g.lineWidth = 13; g.strokeStyle = INK; g.stroke();
  g.beginPath(); g.ellipse(-48, -40, 22, 13, -0.7, 0, Math.PI * 2); g.fillStyle = "#ff9aa6"; g.fill();
  g.restore();
  g.save(); g.font = "900 88px Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 14; g.strokeStyle = INK; g.lineJoin = "round";
  g.strokeText("-1s", 200, 360); g.fillStyle = RED; g.fillText("-1s", 200, 360); g.restore();
};

/** "+03:00:00" transfer burst on an 800 x 360 canvas (u = 0..1 age) */
export const fxPlus = (p: Pen, u: number) => {
  const g = p.g, a = u < 0.15 ? u / 0.15 : u > 0.8 ? (1 - u) / 0.2 : 1;
  g.save(); g.globalAlpha = Math.max(0, a);
  for (let i = 0; i < 14; i++) {
    const ang = (i / 14) * Math.PI * 2, r0 = 90 + 60 * u, r1 = 170 + 160 * u;
    g.beginPath(); g.moveTo(400 + Math.cos(ang) * r0, 180 + Math.sin(ang) * r0 * 0.55); g.lineTo(400 + Math.cos(ang) * r1, 180 + Math.sin(ang) * r1 * 0.55);
    g.strokeStyle = i % 2 ? "#b8ffcf" : GREEN; g.lineWidth = 12; g.lineCap = "round"; g.stroke();
  }
  rr(g, 120, 110, 560, 140, 40); g.fillStyle = INK; g.fill();
  rr(g, 136, 126, 528, 108, 30); g.fillStyle = "#0b1610"; g.fill();
  glowText(g, "+03:00:00", 400, 184, 92, GREEN, 30);
  g.restore();
};

/** car horn squiggles on a 300 x 300 canvas */
export const fxHonk = (p: Pen, u: number) => {
  const g = p.g;
  for (let k = 0; k < 3; k++) {
    const r = 40 + k * 40 + 30 * u;
    g.beginPath(); g.arc(80, 150, r, -0.6, 0.6); g.strokeStyle = INK; g.lineWidth = 22; g.lineCap = "round"; g.stroke();
    g.strokeStyle = "#ffe14a"; g.lineWidth = 11; g.stroke();
  }
};

/** floating digits plate on a 520 x 180 canvas */
export const fxDigits = (p: Pen, txt: string, col: string) => {
  const g = p.g;
  rr(g, 10, 20, 500, 140, 34); g.fillStyle = INK; g.fill();
  rr(g, 24, 34, 472, 112, 26); g.fillStyle = "#0b1610"; g.fill();
  glowText(g, txt, 260, 92, txt.length > 8 ? 62 : 78, col, 22);
};

// ---------------- painted sign faces (canvas draw fns for world.ts) ----------------
export const signTurnstile = (state: 0 | 1) => (g: CanvasRenderingContext2D) => {
  g.fillStyle = "#15161f"; g.fillRect(0, 0, 512, 320);
  g.strokeStyle = "#2a2d3a"; g.lineWidth = 18; g.strokeRect(9, 9, 494, 302);
  if (state === 0) { glowText(g, "10 MIN", 256, 130, 120, RED, 30); glowText(g, "▼ PULSO AQUI", 256, 250, 46, "#ffb0b0", 12); }
  else { glowText(g, "✕", 256, 150, 220, RED, 40); }
};
export const signKiosk = (g: CanvasRenderingContext2D) => {
  g.fillStyle = "#f6ecd2"; g.fillRect(0, 0, 512, 384); g.lineWidth = 18; g.strokeStyle = INK; g.strokeRect(9, 9, 494, 366);
  // cup
  g.fillStyle = "#ffffff"; g.beginPath(); g.moveTo(70, 90); g.lineTo(210, 90); g.lineTo(190, 270); g.lineTo(90, 270); g.closePath(); g.fill();
  g.lineWidth = 12; g.stroke();
  g.beginPath(); g.arc(215, 160, 36, -1.2, 1.2); g.stroke();
  g.fillStyle = "#7a4b2a"; g.fillRect(84, 104, 112, 30);
  for (const x of [110, 150]) { g.beginPath(); g.moveTo(x, 75); g.bezierCurveTo(x - 20, 50, x + 20, 35, x, 10); g.lineWidth = 9; g.stroke(); }
  g.font = "900 96px Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#c62f2f"; g.fillText("5", 355, 150);
  g.font = "900 64px Arial"; g.fillText("MIN", 355, 240);
};
export const signRent = (g: CanvasRenderingContext2D) => {
  g.fillStyle = "#2f5f6a"; g.fillRect(0, 0, 512, 320); g.lineWidth = 16; g.strokeStyle = INK; g.strokeRect(8, 8, 496, 304);
  g.font = "900 82px Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#f6ecd2"; g.fillText("ALUGUEL", 256, 110);
  g.fillStyle = "#ffd23a"; g.font = "900 96px Arial"; g.fillText("30 DIAS", 256, 225);
};
/** billboard pictogram: hourglass = coin */
export const signBillboard = (g: CanvasRenderingContext2D) => {
  g.fillStyle = "#ffcf4a"; g.fillRect(0, 0, 1024, 512); g.lineWidth = 26; g.strokeStyle = INK; g.strokeRect(13, 13, 998, 486);
  g.lineWidth = 16; g.fillStyle = "#fff6dc";
  g.beginPath(); g.moveTo(150, 90); g.lineTo(350, 90); g.lineTo(265, 256); g.lineTo(350, 422); g.lineTo(150, 422); g.lineTo(235, 256); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = "#d9a441"; g.beginPath(); g.moveTo(190, 380); g.lineTo(310, 380); g.lineTo(250, 320); g.closePath(); g.fill();
  g.fillStyle = INK; g.fillRect(120, 70, 260, 26); g.fillRect(120, 416, 260, 26);
  g.font = "900 200px Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = INK; g.fillText("=", 512, 262);
  g.beginPath(); g.arc(790, 256, 150, 0, Math.PI * 2); g.fillStyle = "#3dbb6a"; g.fill(); g.stroke();
  g.beginPath(); g.arc(790, 256, 108, 0, Math.PI * 2); g.lineWidth = 10; g.stroke();
  g.font = "900 120px Arial"; g.fillStyle = "#eaffef"; g.fillText("⏱", 790, 262);
};
export const signBus = (g: CanvasRenderingContext2D) => {
  g.fillStyle = "#15161f"; g.fillRect(0, 0, 512, 128);
  g.font = "900 84px Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#ffb43a"; g.shadowColor = "#ffb43a"; g.shadowBlur = 14;
  g.fillText("42 CENTRO", 256, 68);
};
