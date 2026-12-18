import React from "react";
import "@fontsource/inter/900.css";
import { Composition } from "remotion";
import { VidaShort, VIDA_FRAMES } from "./videos/vida/Bridge";
import { ForcaShort, FORCA_FRAMES } from "./videos/forca/Forca";
import { ElencoSheet } from "./videos/forca/Elenco";
import { ImortalShort, IMORTAL_FRAMES, ImortalThumbH } from "./videos/imortal/Imortal";
import { CraqueShort, CRAQUE_FRAMES, CraqueThumbH } from "./videos/craque/Craque";
import { CidadeShort, CIDADE_FRAMES, CidadeThumbH } from "./videos/cidade/Cidade";
import { FugaShort, FUGA_FRAMES, FugaThumbH } from "./videos/fuga/Fuga";
import { TravessiaShort, TRAVESSIA_FRAMES, TravessiaThumbH } from "./videos/travessia/Travessia";
import { TremShort, TREM_FRAMES, TremThumbH } from "./videos/trem/Trem";
import { LocoShort, LOCO_FRAMES, LocoThumbH } from "./videos/loco/Loco";
import { PrisaoShort, PRISAO_FRAMES } from "./videos/prisao/Prisao";
import { DescidaShort, DESCIDA_FRAMES } from "./videos/descida/Descida";
import { SimulacaoShort, SIMULACAO_FRAMES } from "./videos/simulacao/Simulacao";
import { HibernacaoShort, HIBERNACAO_FRAMES } from "./videos/hibernacao/Hibernacao";
import { GravidadeShort, GRAVIDADE_FRAMES } from "./videos/gravidade/Gravidade";
import { GravidadeV2Short, GRAVIDADE2_FRAMES } from "./videos/gravidade2/Gravidade2";
import { LoopShort, LOOP_FRAMES } from "./videos/loop/Loop";
import { FlashShort, FLASH_FRAMES } from "./videos/flash/Flash";
import { FlashPrevShort, PREV_FRAMES } from "./videos/flashprev/Flash";
import { MeteoroShort, METEORO_FRAMES } from "./videos/meteoro/Meteoro";
import { Flash2Short, FLASH2_FRAMES } from "./videos/flash2/Flash2";
import { Gravidade3Short, GRAVIDADE3_FRAMES } from "./videos/gravidade3/Gravidade3";
import { ChuteShort, CHUTE_FRAMES } from "./videos/chute/Chute";
import { PorteiroShort, PORTEIRO_FRAMES } from "./videos/porteiro/Porteiro";
import { IlhaShort, ILHA_FRAMES } from "./videos/ilha/Ilha";
import { MentirasShort, MENTIRAS_FRAMES } from "./videos/mentiras/Mentiras";
import { PrecoShort, PRECO_FRAMES } from "./videos/preco/Preco";
import { MonstrosShort, MONSTROS_FRAMES } from "./videos/monstros/Monstros";
import { Mentiras2Short, MENTIRAS2_FRAMES } from "./videos/mentiras2/Mentiras2";
import { Mentiras3Short, MENTIRAS3_FRAMES } from "./videos/mentiras3/Mentiras3";
import { DinoSheet } from "./videos/meteoro/DinoSheet";
import { MarcaBanner, MarcaPerfil, MarcaAgua } from "./videos/imortal/Marca";
export const RemotionRoot: React.FC = () => (<>
  <Composition id="VidaCartoon" component={VidaShort} durationInFrames={VIDA_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="ForcaCartoon" component={ForcaShort} durationInFrames={FORCA_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="ForcaElenco" component={ElencoSheet} durationInFrames={1} fps={30} width={1080} height={1920} />
  <Composition id="ImortalCartoon" component={ImortalShort} durationInFrames={IMORTAL_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="CraqueCartoon" component={CraqueShort} durationInFrames={CRAQUE_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="CraqueThumbH" component={CraqueThumbH} durationInFrames={CRAQUE_FRAMES} fps={30} width={1280} height={720} />
  <Composition id="CidadeCartoon" component={CidadeShort} durationInFrames={CIDADE_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="CidadeThumbH" component={CidadeThumbH} durationInFrames={CIDADE_FRAMES} fps={30} width={1280} height={720} />
  <Composition id="FugaCartoon" component={FugaShort} durationInFrames={FUGA_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="FugaThumbH" component={FugaThumbH} durationInFrames={FUGA_FRAMES} fps={30} width={1280} height={720} />
  <Composition id="TravessiaCartoon" component={TravessiaShort} durationInFrames={TRAVESSIA_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="TravessiaThumbH" component={TravessiaThumbH} durationInFrames={TRAVESSIA_FRAMES} fps={30} width={1280} height={720} />
  <Composition id="TremCartoon" component={TremShort} durationInFrames={TREM_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="TremThumbH" component={TremThumbH} durationInFrames={TREM_FRAMES} fps={30} width={1280} height={720} />
  <Composition id="LocoCartoon" component={LocoShort} durationInFrames={LOCO_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="LocoThumbH" component={LocoThumbH} durationInFrames={LOCO_FRAMES} fps={30} width={1280} height={720} />
  <Composition id="PrisaoCartoon" component={PrisaoShort} durationInFrames={PRISAO_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="DescidaCartoon" component={DescidaShort} durationInFrames={DESCIDA_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="SimulacaoCartoon" component={SimulacaoShort} durationInFrames={SIMULACAO_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="HibernacaoCartoon" component={HibernacaoShort} durationInFrames={HIBERNACAO_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="GravidadeCartoon" component={GravidadeShort} durationInFrames={GRAVIDADE_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="GravidadeV2Cartoon" component={GravidadeV2Short} durationInFrames={GRAVIDADE2_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="LoopCartoon" component={LoopShort} durationInFrames={LOOP_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="FlashCartoon" component={FlashShort} durationInFrames={FLASH_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="FlashPreview" component={FlashPrevShort} durationInFrames={PREV_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="MeteoroCartoon" component={MeteoroShort} durationInFrames={METEORO_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="Flash2Cartoon" component={Flash2Short} durationInFrames={FLASH2_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="Gravidade3Cartoon" component={Gravidade3Short} durationInFrames={GRAVIDADE3_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="PorteiroCartoon" component={PorteiroShort} durationInFrames={PORTEIRO_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="MentirasCartoon" component={MentirasShort} durationInFrames={MENTIRAS_FRAMES} fps={24} width={1080} height={1920} />
  <Composition id="PrecoCartoon" component={PrecoShort} durationInFrames={PRECO_FRAMES} fps={24} width={1080} height={1920} />
  <Composition id="IlhaCartoon" component={IlhaShort} durationInFrames={ILHA_FRAMES} fps={24} width={1920} height={1080} />
  <Composition id="ChuteCartoon" component={ChuteShort} durationInFrames={CHUTE_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="MonstrosCartoon" component={MonstrosShort} durationInFrames={MONSTROS_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="Mentiras2Cartoon" component={Mentiras2Short} durationInFrames={MENTIRAS2_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="Mentiras3Cartoon" component={Mentiras3Short} durationInFrames={MENTIRAS3_FRAMES} fps={30} width={1080} height={1920} />
  <Composition id="DinoSheet" component={DinoSheet} durationInFrames={1} fps={30} width={1080} height={1920} />
  <Composition id="MarcaBanner" component={MarcaBanner} durationInFrames={1} fps={30} width={2560} height={1440} defaultProps={{ canal: 0 }} />
  <Composition id="MarcaPerfil" component={MarcaPerfil} durationInFrames={1} fps={30} width={800} height={800} defaultProps={{ canal: 0 }} />
  <Composition id="MarcaAgua" component={MarcaAgua} durationInFrames={1} fps={30} width={600} height={600} defaultProps={{ canal: 0 }} />
  <Composition id="ImortalThumbH" component={ImortalThumbH} durationInFrames={IMORTAL_FRAMES} fps={30} width={1280} height={720} />
</>);
