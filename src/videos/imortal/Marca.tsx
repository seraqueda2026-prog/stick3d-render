// Channel branding in the cartoon-3D style: banner (2560x1440), profile picture (800x800) and the watermark (badge
// drawn with the same toon pen, transparent outside). Props: { canal: 0 | 1 | 2 } = Será Que Dá / Será Que Dá TV / E Se Fosse Você?
import React, { useEffect, useRef } from "react";
import { AbsoluteFill, continueRender, delayRender, getInputProps } from "remotion";
import { ShotView, useKit } from "./Imortal";
import { PARK } from "./story";
import { Pen, bodyFront } from "./toon";
import { DADO } from "./elenco";

export const CANAIS = [
  { nome: ["SERÁ QUE", "DÁ"], cor: "#3f8be0", cor2: "#2a5fb0" },
  { nome: ["SERÁ QUE", "DÁ TV"], cor: "#ff8a1c", cor2: "#d45a10" },
  { nome: ["E SE FOSSE", "VOCÊ?"], cor: "#8e4fd6", cor2: "#5a2aa8" },
];
const canal = () => Math.max(0, Math.min(2, Number((getInputProps() as { canal?: number }).canal ?? 0)));
const INK = "#241726";
const Title: React.FC<{ lines: string[]; size: number }> = ({ lines, size }) => (
  <div style={{ textAlign: "center", fontFamily: "Inter, Arial", fontWeight: 900, fontSize: size, lineHeight: 0.98, color: "#ffd23a",
    WebkitTextStroke: `${Math.round(size * 0.16)}px ${INK}`, paintOrder: "stroke fill", textShadow: `0 ${Math.round(size * 0.09)}px 0 rgba(36,23,38,.55)`, letterSpacing: size * 0.01 }}>
    {lines.map((l) => <div key={l}>{l}</div>)}
  </div>
);

export const MarcaBanner: React.FC = () => {
  const kit = useKit(), c = canal();
  if (!kit) return null;
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <ShotView id={11 + c} kit={kit} alpha={1} w={2560} h={1440} dof={{ cInf: 3, focus: [PARK[0], 1.1, PARK[2]] }} />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
        <div style={{ marginTop: 10 }}><Title lines={CANAIS[c].nome} size={112} /></div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const MarcaPerfil: React.FC = () => {
  const kit = useKit(), c = canal();
  if (!kit) return null;
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <ShotView id={14 + c} kit={kit} alpha={1} w={800} h={800} dof={{ cInf: 16, focus: [PARK[0], 1.55, PARK[2]] }} />
    </AbsoluteFill>
  );
};

/** watermark: DADO's head in a round badge with the channel ring (600x600, scaled to 150 later) */
export const MarcaAgua: React.FC = () => {
  const ref = useRef<HTMLCanvasElement>(null), c = canal();
  const [h] = React.useState(() => delayRender("agua"));
  useEffect(() => {
    const cv = ref.current!, g = cv.getContext("2d")!;
    g.clearRect(0, 0, 600, 600);
    g.fillStyle = INK; g.beginPath(); g.arc(300, 300, 296, 0, 7); g.fill();
    g.fillStyle = CANAIS[c].cor; g.beginPath(); g.arc(300, 300, 270, 0, 7); g.fill();
    const gr = g.createRadialGradient(300, 240, 20, 300, 300, 250); gr.addColorStop(0, "#fff6dc"); gr.addColorStop(1, "#ffe3a8");
    g.fillStyle = gr; g.beginPath(); g.arc(300, 300, 226, 0, 7); g.fill();
    g.save(); g.beginPath(); g.arc(300, 300, 226, 0, 7); g.clip();
    // the 600 x 1000 body drawing, scaled so the head fills the badge
    g.translate(300, 300); g.scale(1.55, 1.55); g.translate(-300, -330);
    bodyFront(new Pen(g), DADO, { mode: "stand", expr: "grin", blink: 0, light: -Math.PI / 4, seed: 4, look: 0 });
    g.restore();
    g.lineWidth = 14; g.strokeStyle = INK; g.beginPath(); g.arc(300, 300, 226, 0, 7); g.stroke();
    continueRender(h);
  }, [c, h]);
  return <AbsoluteFill style={{ background: "transparent" }}><canvas ref={ref} width={600} height={600} style={{ width: 600, height: 600 }} /></AbsoluteFill>;
};
