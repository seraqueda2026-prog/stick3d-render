import React from "react";
import "@fontsource/inter/900.css";
import { Composition } from "remotion";
import { VidaShort, VIDA_FRAMES } from "./videos/vida/Bridge";
import { ForcaShort, FORCA_FRAMES } from "./videos/forca/Forca";
import { ElencoSheet } from "./videos/forca/Elenco";
export const RemotionRoot: React.FC = () => (<>
  <Composition id="VidaCartoon" component={VidaShort} durationInFrames={VIDA_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="ForcaCartoon" component={ForcaShort} durationInFrames={FORCA_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="ForcaElenco" component={ElencoSheet} durationInFrames={1} fps={30} width={1080} height={1920} />
</>);
