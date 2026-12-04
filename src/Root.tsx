import React from "react";
import "@fontsource/inter/900.css";
import { Composition } from "remotion";
import { VidaShort, VIDA_FRAMES } from "./videos/vida/Bridge";
export const RemotionRoot: React.FC = () => (<>
  <Composition id="VidaCartoon" component={VidaShort} durationInFrames={VIDA_FRAMES} fps={30} width={1080} height={1920} />
</>);
