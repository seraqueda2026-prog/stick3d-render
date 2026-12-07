// "A plataforma" cast, new characters in the skill's style (bean heads, plum ink, stick limbs): prison jumpsuits.
import { Outfit } from "./toon";
/** the hero: rust-orange jumpsuit, scruffy beard */
export const PRESO: Outfit = { jacket: "#c8763a", pants: "#b8692f", boots: "#2b2230", hat: "hair", hair: "#2a1d16", moustache: "#2a1d16", skin: "#f0c8a0", zip: true };
/** the well-fed top floor: same jumpsuits, stout, napkins (collar) */
export const TOPO: Outfit[] = [
  { jacket: "#d9843e", pants: "#c4733a", boots: "#2b2230", hat: "hair", hair: "#e9d8a6", moustache: "#e9d8a6", skin: "#ffd7b5", build: "stout", collar: "#ffffff" },
  { jacket: "#d07a36", pants: "#b8692f", boots: "#2b2230", hat: "hair", hair: "#2a1d16", style: "bun", skin: "#c99067", build: "stout", collar: "#ffffff" },
  { jacket: "#dc8a44", pants: "#c4733a", boots: "#2b2230", hat: "cap", cap: "#7a5a3a", skin: "#ecd0b6", build: "stout", collar: "#ffffff" },
];
/** the hungry low floors: faded grey jumpsuits */
export const FUNDO: Outfit[] = [
  { jacket: "#6d6a72", pants: "#5a5760", boots: "#2b2230", hat: "hair", hair: "#4a3426", skin: "#ecd0b6" },
  { jacket: "#7a6f66", pants: "#5f5650", boots: "#2b2230", hat: "hair", hair: "#2a1d16", style: "curly", skin: "#a8744f" },
  { jacket: "#5f6670", pants: "#4c525c", boots: "#2b2230", hat: "hair", hair: "#8a8a92", skin: "#f5c9a0", moustache: "#8a8a92" },
];
