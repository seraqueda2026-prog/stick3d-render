// Our channel cast redrawn in the skill's style (bean heads, plum ink, stick limbs), keeping each one's clothes.
import { Outfit } from "./toon";
export const DADO: Outfit = { jacket: "#ff8a1c", pants: "#141c3f", boots: "#f4f1ea", hat: "hair", hair: "#3a2618", hood: true, pocket: true, skin: "#ffe2c2" };
export const PIPA: Outfit = { jacket: "#ff7eb6", dress: "#ff5fa8", pants: "#5a2a40", boots: "#ff3f8f", hat: "hair", hair: "#8a4a22", style: "ponytail", scrunchie: "#ffe14a", build: "kid", skin: "#f5c9a0" };
export const MAE: Outfit = { jacket: "#8e4fd6", dress: "#7a3cc4", pants: "#4a1f7a", boots: "#4a1f7a", hat: "hair", hair: "#7a4a2a", style: "bun", skin: "#ecd0b6" };
export const BETO: Outfit = { jacket: "#2b303d", pants: "#1d2230", boots: "#1b1b2a", hat: "cap", cap: "#ffd23a", fire: true, build: "stout", moustache: "#3a2618", skin: "#c99067" };
export const VO: Outfit = { jacket: "#3fae5f", dress: "#2f9a52", pants: "#2a4a30", boots: "#6a3e1e", hat: "hair", hair: "#d9dbe6", style: "curly", glasses: true, skin: "#ffe2c2" };
export const TUTA: Outfit = { jacket: "#2a2e3a", pants: "#3a5ea8", boots: "#f4f1ea", hat: "cap", cap: "#ffd23a", capBack: true, build: "kid", skin: "#c99067" };
export const CAST: [string, Outfit][] = [["DADO", DADO], ["PIPA", PIPA], ["MÃE", MAE], ["BETO", BETO], ["VÓ", VO], ["TUTA", TUTA]];
