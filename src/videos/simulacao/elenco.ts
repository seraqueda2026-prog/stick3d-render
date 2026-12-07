// "A simulação" cast, new characters in the skill's style (bean heads, plum ink, stick limbs).
import { Outfit } from "./toon";
/** the hero: long black coat, black shades once he knows */
export const HEROI: Outfit = { jacket: "#24232b", pants: "#1d1c24", boots: "#141218", hat: "hair", hair: "#1e1612", skin: "#e8b48c", zip: true };
export const HEROI_SHADES: Outfit = { ...HEROI, shades: true };
/** the agents: dark suit, white shirt, thin dark tie, black shades, short hair */
export const AGENTES: Outfit[] = [
  { jacket: "#2c3038", pants: "#262a31", boots: "#131318", hat: "hair", hair: "#3a2a20", skin: "#f0c8a0", shirt: "#f4f4f2", tie: "#1a1c22", shades: true },
  { jacket: "#2a2e36", pants: "#24282f", boots: "#131318", hat: "hair", hair: "#141014", skin: "#c99067", shirt: "#f4f4f2", tie: "#1a1c22", shades: true },
  { jacket: "#30343c", pants: "#272b32", boots: "#131318", hat: "hair", hair: "#8a6a4a", skin: "#ffd7b5", shirt: "#f4f4f2", tie: "#1a1c22", shades: true },
];
/** ordinary people plugged into the network (they turn into agents) */
export const PESSOAS: Outfit[] = [
  { jacket: "#e0913f", pants: "#3b5b9a", boots: "#2b2230", hat: "hair", hair: "#b8452c", skin: "#ffd7b5", style: "bob" },
  { jacket: "#2f8f8a", pants: "#3d4440", boots: "#2b2230", hat: "hair", hair: "#2a1d16", skin: "#a8744f", style: "curly" },
  { jacket: "#c2436a", pants: "#2a2d3a", boots: "#2b2230", hat: "hair", hair: "#e9d8a6", skin: "#f5c9a0", style: "ponytail" },
  { jacket: "#7b5ac9", pants: "#3b3f52", boots: "#2b2230", hat: "hair", hair: "#8a8a92", moustache: "#8a8a92", skin: "#ecd0b6" },
];
