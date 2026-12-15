// Legendas por FRASE (2-4 palavras, quebra em pontuacao, sem palavra solta): o grupo inteiro fica na tela do inicio da
// primeira palavra ate o inicio do grupo seguinte e a palavra falada no momento acende em amarelo (sincronia palavra a palavra).
// Caixa centrada em y~1460, x 110..900 (1080x1920).
import React from "react";
import { useCurrentFrame, interpolate, Easing } from "remotion";
import words from "./words.json";
import { FPS } from "./story";
const CAP = { cy: 930, x0: 200, x1: 1720, max: 84 };
type W = { w: string; start: number; end: number };
type G = { idx: number[]; a: number };
const END = /[.,!?;:]$/;
export const groupWords = (W: { w: string }[]): number[][] => {
  const g: number[][] = []; let cur: number[] = [];
  const len = (c: number[]) => c.map((i) => W[i].w.replace(/[.,!?;:]$/, "")).join(" ").length;
  W.forEach((x, i) => {
    if (cur.length && (cur.length >= 4 || len([...cur, i]) > 22)) { g.push(cur); cur = []; }
    cur.push(i);
    if (END.test(x.w)) { g.push(cur); cur = []; }
  });
  if (cur.length) g.push(cur);
  // nao termina grupo em artigo/preposicao: a palavra vai para o inicio do proximo grupo
  const STOP = new Set(["a", "o", "e", "os", "as", "um", "uma", "de", "da", "do", "no", "na", "em", "por", "para", "que", "nem", "até", "ate"]);
  for (let k = 0; k < g.length - 1; k++) {
    const l = g[k][g[k].length - 1];
    if (g[k].length > 1 && !END.test(W[l].w) && STOP.has(W[l].w.toLowerCase())) { g[k].pop(); g[k + 1].unshift(l); }
  }
  // sem orfaos: grupo de 1 palavra cola no anterior (se couber) ou puxa a ultima palavra do anterior
  for (let k = g.length - 1; k > 0; k--) {
    if (g[k].length === 1 && !END.test(W[g[k - 1][g[k - 1].length - 1]].w)) {
      if (g[k - 1].length < 4 && len([...g[k - 1], ...g[k]]) <= 24) { g[k - 1] = [...g[k - 1], ...g[k]]; g.splice(k, 1); }
      else if (g[k - 1].length >= 3) g[k] = [g[k - 1].pop()!, ...g[k]];
    }
  }
  return g;
};
const Wd = words as W[];
// frases escolhidas a mao (2-4 palavras, nenhuma termina em artigo/preposicao)
const STARTS = [0, 3, 7, 10, 13, 16, 18, 21, 23, 26, 29, 33, 37, 39, 41, 44, 47, 50, 52, 54, 57, 59, 61, 65, 67];
const manual = STARTS.map((a, k) => Array.from({ length: (STARTS[k + 1] ?? Wd.length) - a }, (_, i) => a + i));
const groups: G[] = groupWords(Wd).map((idx) => ({ idx, a: Wd[idx[0]].start }));
export const Captions: React.FC = () => {
  const t = useCurrentFrame() / FPS;
  const idx = groups.findIndex((g, i) => t >= g.a - 0.03 && t < (groups[i + 1]?.a ?? 1e9) - 0.03); const g = groups[Math.max(0, idx)];
  if (!g || (idx === groups.length - 1 && t > Wd[g.idx[g.idx.length - 1]].end + 1.0)) return null; // narration over: clear the frame
  const sc = interpolate(t - g.a, [0, 0.12], [0.8, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.back(2.2)) });
  const text = g.idx.map((i) => Wd[i].w.replace(/[.,!?;:]$/, ""));
  const w = CAP.x1 - CAP.x0, per = Math.ceil(text.join(" ").length / (text.join(" ").length > 14 ? 2 : 1)) + 1, size = Math.min(CAP.max, Math.floor((w - 24) / (per * 0.72)));
  const cur = g.idx.reduce((c, i, k) => (t >= Wd[i].start - 0.03 ? k : c), 0);
  return <div style={{ position: "absolute", left: CAP.x0, width: w, top: CAP.cy, transform: `translateY(-50%) scale(${sc})`, textAlign: "center", whiteSpace: "normal", fontFamily: "Inter, Arial", fontWeight: 900, fontSize: size, lineHeight: 1.05, WebkitTextStroke: `${Math.round(size * 0.14)}px #000`, paintOrder: "stroke fill", textShadow: "0 12px 0 rgba(0,0,0,.35)", textTransform: "uppercase" }}>
    {text.map((s, k) => <span key={k} style={{ color: k === cur ? "#ffd23a" : "#fff" }}>{s}{k < text.length - 1 ? " " : ""}</span>)}
  </div>;
};
