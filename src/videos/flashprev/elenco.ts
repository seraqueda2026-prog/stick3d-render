// "Flash" cast: new characters in the skill's style (bean heads, plum ink, stick limbs).
import { Outfit } from "./toon";
/** the speedster: red suit, gold boots, gold bolt emblem + belt, original spiky hair (#3a2618) */
export const HEROF: Outfit = { jacket: "#d3262b", pants: "#c2272c", boots: "#f2b92a", hat: "hair", hair: "#3a2618", skin: "#f0c8a0", bolt: "#ffcf3a", belt: null };
/** the same man before the lightning: white lab coat over a blue shirt and tie */
export const HEROC: Outfit = { jacket: "#f1efe9", pants: "#3a4660", boots: "#241726", hat: "hair", hair: "#3a2618", skin: "#f0c8a0", shirt: "#4a7bd0", tie: "#e2453c" };
/** the rival: yellow suit, black bolt, black hair */
export const VILAO: Outfit = { jacket: "#f2c230", pants: "#e5b324", boots: "#1c1822", hat: "hair", hair: "#1c1822", skin: "#e0b088", bolt: "#1c1822", belt: null };
/** criminals (heavy weapons): sunglasses + dark cap, one jacket colour each. The boss has no shades (his blink matters). */
const CRIM = (jacket: string, pants: string, skin: string, o: Partial<Outfit> = {}): Outfit => ({ jacket, pants, boots: "#241726", hat: "cap", cap: "#1c1c22", shades: true, skin, build: "stout", ...o });
export const BOSS: Outfit = CRIM("#4a5d3a", "#2b2f36", "#c99067", { shades: false, capBack: false });
export const CRIMS: Outfit[] = [
  BOSS,
  CRIM("#6b3b3b", "#2e2a30", "#e8b48c"),
  CRIM("#33495f", "#262a33", "#a8744f", { build: "adult" }),
  CRIM("#5d5d66", "#2b2b33", "#f0c8a0"),
  CRIM("#8a6a3a", "#2e2b27", "#c99067", { build: "adult" }),
];
/** bystanders */
export const CIVIS: Outfit[] = [
  { jacket: "#7b5ac9", pants: "#3b3f52", boots: "#5a3b2a", hat: "hair", hair: "#5a3b2a", skin: "#f0c8a0" },
  { jacket: "#4fa14a", pants: "#3a3f4a", boots: "#f4f1ea", hat: "hair", hair: "#e9d8a6", skin: "#c99067", style: "ponytail" },
  { jacket: "#2fa8c4", pants: "#2e3a56", boots: "#241726", hat: "hair", hair: "#141014", skin: "#a8744f", style: "curly" },
  { jacket: "#d96aa7", pants: "#3b5b9a", boots: "#f4f1ea", hat: "hair", hair: "#8a6a4a", skin: "#ffd7b5", style: "bob" },
  { jacket: "#e8e0cf", pants: "#6a4a3a", boots: "#241726", hat: "hair", hair: "#2a1d16", skin: "#f5c9a0", build: "stout" },
  { jacket: "#f08a2c", pants: "#2b2f45", boots: "#f4f1ea", hat: "hair", hair: "#6a3a1a", skin: "#ecd0b6", style: "bun" },
];
