import React, { useEffect, useRef } from "react";
import { AbsoluteFill, continueRender, delayRender, getInputProps } from "remotion";
import { Pen } from "./toon";
import { drawDino, Kind } from "./dino";
const KINDS: Kind[] = ["rex", "tri", "bra", "rap", "pte"];
export const DinoSheet: React.FC = () => {
  const ref = useRef<HTMLCanvasElement>(null);
  const [h] = React.useState(() => delayRender("dino sheet"));
  useEffect(() => {
    const g = ref.current!.getContext("2d")!;
    g.fillStyle = "#9fc4e8"; g.fillRect(0, 0, 1080, 1920);
    const pan = ((getInputProps() as { panic?: number }).panic) ?? 0;
    KINDS.forEach((k, i) => {
      for (let c = 0; c < 2; c++) {
        g.save(); g.translate(c * 540, i * 384); g.scale(0.54 * 0.64, 0.54 * 0.64);
        g.fillStyle = "#c9b98a"; g.fillRect(0, 560, 1000, 40);
        drawDino(new Pen(g), { kind: k, v: c, ph: 0.15 + 0.3 * c, panic: c ? 1 - 0.0 + pan : pan, mouth: c ? 0.9 : 0.1 });
        g.restore();
      }
    });
    continueRender(h);
  }, [h]);
  return <AbsoluteFill><canvas ref={ref} width={1080} height={1920} /></AbsoluteFill>;
};
