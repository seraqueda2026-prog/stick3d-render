import React, { useEffect, useRef, useState } from "react";
import { AbsoluteFill, continueRender, delayRender } from "remotion";
import { Pen, bodyFront, bodySide } from "./toon";
import { CAST } from "./elenco";
export const ElencoSheet: React.FC = () => {
  const ref = useRef<HTMLCanvasElement>(null);
  const [h] = useState(() => delayRender("sheet"));
  useEffect(() => {
    const g = ref.current!.getContext("2d")!;
    const bg = g.createLinearGradient(0, 0, 0, 1920); bg.addColorStop(0, "#9cc4ec"); bg.addColorStop(1, "#f3e6cf");
    g.fillStyle = bg; g.fillRect(0, 0, 1080, 1920);
    CAST.forEach(([name, o], i) => {
      const col = i % 3, row = Math.floor(i / 3), x = 20 + col * 350, y = 130 + row * 880;
      const s = o.build === "kid" ? 0.5 : 0.6;
      g.save(); g.translate(x + 170 - 300 * s, y + 700 - 975 * s); g.scale(s, s);
      bodyFront(new Pen(g), o, { mode: "stand", expr: i === 0 ? "grin" : "smile", seed: i + 1, facing: 0 });
      g.restore();
      g.save(); g.translate(x + 250 - 300 * 0.22, y + 700 - 975 * 0.22); g.scale(0.22, 0.22);
      bodySide(new Pen(g), o, { mode: "march", phase: 0.15, expr: "neutral", seed: i + 1 });
      g.restore();
      g.font = "900 54px Inter, Arial"; g.textAlign = "center"; g.lineJoin = "round"; g.lineWidth = 10; g.strokeStyle = "#241726"; g.fillStyle = "#fff";
      g.strokeText(name, x + 170, y + 790); g.fillText(name, x + 170, y + 790);
    });
    g.font = "900 64px Inter, Arial"; g.textAlign = "center"; g.lineJoin = "round"; g.lineWidth = 12; g.strokeStyle = "#241726"; g.fillStyle = "#ffd23a";
    g.strokeText("ELENCO · ESTILO SKILL", 540, 90); g.fillText("ELENCO · ESTILO SKILL", 540, 90);
    continueRender(h);
  }, [h]);
  return <AbsoluteFill><canvas ref={ref} width={1080} height={1920} style={{ width: "100%", height: "100%" }} /></AbsoluteFill>;
};
