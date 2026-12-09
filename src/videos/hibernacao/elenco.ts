// "Hibernação" cast, new characters in the skill's style (bean heads, plum ink, stick limbs).
import { Outfit } from "./toon";
/** the passenger who wakes up: pale-blue hibernation suit */
export const HEROI: Outfit = { jacket: "#8db7e3", pants: "#6f93c0", boots: "#e8eef6", hat: "hair", hair: "#3a2618", skin: "#e8b48c", zip: true };
/** the 5000 sleepers: same suit family, different heads */
export const DORMENTES: Outfit[] = [
  { jacket: "#b9d6f0", pants: "#8fb0d6", boots: "#e8eef6", hat: "hair", hair: "#2a1d16", skin: "#f0c8a0" },
  { jacket: "#a9cfe0", pants: "#7fa6c0", boots: "#e8eef6", hat: "hair", hair: "#8a6a4a", skin: "#c99067", style: "bob" },
  { jacket: "#c6d8f0", pants: "#97b3da", boots: "#e8eef6", hat: "hair", hair: "#141014", skin: "#ffd7b5", style: "curly" },
  { jacket: "#b0c8e8", pants: "#86a5cf", boots: "#e8eef6", hat: "hair", hair: "#e9d8a6", skin: "#a8744f", style: "ponytail" },
];
