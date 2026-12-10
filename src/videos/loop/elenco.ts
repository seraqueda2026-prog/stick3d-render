// "Gravidade" cast: new characters in the skill's style (bean heads, plum ink, stick limbs).
import { Outfit } from "./toon";
/** the swimmer: orange rash-guard, blue trunks, bare feet */
export const HEROI: Outfit = { jacket: "#ff7a3d", pants: "#2b5fb5", boots: "#e8b48c", hat: "hair", hair: "#3a2618", skin: "#e8b48c" };
/** the lifeguard: red top, white cap */
export const SALVA: Outfit = { jacket: "#e2453c", pants: "#f4f1ea", boots: "#f4f1ea", hat: "cap", cap: "#f4f1ea", skin: "#c99067", build: "stout" };
/** the captain: navy coat, gold buttons, big moustache */
export const CAPITAO: Outfit = { jacket: "#25395f", pants: "#1d2a46", boots: "#241726", hat: "shako_tall", buttons: "#e8c45a", sash: "#e8c45a", moustache: "#d8d8e0", skin: "#f0c8a0", build: "stout" };
/** passengers in the corridor */
export const PASSAGEIROS: Outfit[] = [
  { jacket: "#7b5ac9", pants: "#3b3f52", boots: "#5a3b2a", hat: "hair", hair: "#5a3b2a", skin: "#f0c8a0" },
  { jacket: "#4fa14a", pants: "#3a3f4a", boots: "#f4f1ea", hat: "hair", hair: "#e9d8a6", skin: "#c99067", style: "ponytail" },
  { jacket: "#f2c230", pants: "#2e3a56", boots: "#241726", hat: "hair", hair: "#141014", skin: "#a8744f", style: "curly" },
  { jacket: "#d96aa7", pants: "#3b5b9a", boots: "#f4f1ea", hat: "hair", hair: "#8a6a4a", skin: "#ffd7b5", style: "bob" },
];
/** the sleepers in the pods: pale pyjamas */
export const DORMENTES: Outfit[] = [
  { jacket: "#b9d6f0", pants: "#8fb0d6", boots: "#e8eef6", hat: "hair", hair: "#2a1d16", skin: "#f0c8a0" },
  { jacket: "#f0d6b9", pants: "#d6b08f", boots: "#e8eef6", hat: "hair", hair: "#8a6a4a", skin: "#c99067", style: "bob" },
  { jacket: "#c6f0d8", pants: "#97dab3", boots: "#e8eef6", hat: "hair", hair: "#141014", skin: "#ffd7b5", style: "curly" },
  { jacket: "#f0b9d6", pants: "#d68fb0", boots: "#e8eef6", hat: "hair", hair: "#e9d8a6", skin: "#a8744f", style: "ponytail" },
];
/** the hero in "Loop": same orange jacket, original dark hair, tactical trousers and belt */
export const HEROL: Outfit = { ...HEROI, pants: "#3a4660", boots: "#241726", belt: null };
export const PILOTO: Outfit = { jacket: "#5b6a4a", pants: "#3a4034", boots: "#241726", hat: "hair", hair: "#8a6a4a", skin: "#c99067", build: "stout" };
