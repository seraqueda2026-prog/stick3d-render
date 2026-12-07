// Our channel captions (same rule as the main pack): 1-2 words, uppercase, box centred at y≈1460, x 110..900 (1080x1920).
import React from "react";
import { useCurrentFrame, interpolate, Easing } from "remotion";
import words from "./words.json";
const CAP = { cy: 1460, x0: 110, x1: 900, max: 88 * 1.5 };
type G = { text: string; a: number };
const groups: G[] = (() => {
  const W = words as { w: string; start: number }[], g: G[] = []; let cur: number[] = [];
  const flush = () => { if (cur.length) { g.push({ text: cur.map((i) => W[i].w.replace(/[.,!?;:]$/, "")).join(" "), a: W[cur[0]].start }); cur = []; } };
  W.forEach((x, i) => { const long = cur.length === 1 && (W[cur[0]].w.length + x.w.length > 13); if (long) flush(); cur.push(i); if (cur.length === 2 || /[.,!?;:]$/.test(x.w)) flush(); });
  flush(); return g;
})();
export const Captions: React.FC = () => {
  const t = useCurrentFrame() / 30;
  const idx = groups.findIndex((g, i) => t >= g.a - 0.03 && t < (groups[i + 1]?.a ?? 1e9) - 0.03); const g = groups[Math.max(0, idx)];
  if (!g || (idx === groups.length - 1 && t > g.a + 1.5)) return null; // narration over: clear the frame
  const sc = interpolate(t - g.a, [0, 0.12], [0.75, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.back(2.6)) });
  const w = CAP.x1 - CAP.x0, size = Math.min(CAP.max, Math.floor((w - 24) / (g.text.length * 0.74)));
  return <div style={{ position: "absolute", left: CAP.x0, width: w, top: CAP.cy, transform: `translateY(-50%) scale(${sc})`, textAlign: "center", whiteSpace: "normal", overflowWrap: "break-word", fontFamily: "Inter, Arial", fontWeight: 900, fontSize: size, lineHeight: 1.05, color: "#fff", WebkitTextStroke: `${Math.round(size * 0.14)}px #000`, paintOrder: "stroke fill", textShadow: "0 12px 0 rgba(0,0,0,.35)", textTransform: "uppercase" }}>{g.text}</div>;
};
