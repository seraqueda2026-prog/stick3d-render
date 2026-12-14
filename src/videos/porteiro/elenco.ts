// "O porteiro" cast, in the channel's flat-toon style.
import { Outfit } from "./toon";
/** you: ~30, light-blue shirt, short dark hair, badge (gold collar reads as the lanyard) */
export const HEROF: Outfit = { jacket: "#9cc7ea", pants: "#2b3346", boots: "#241726", hat: "hair", hair: "#2a1d16", skin: "#f0c8a0", shirt: "#bcdcf4", tie: "#2b4f7a" };
/** the porter: ~55, charcoal-grey uniform with peaked cap, grey moustache */
export const PORTF: Outfit = { jacket: "#4a4f58", pants: "#3a3e46", boots: "#1c1822", hat: "cap", cap: "#33363e", capBack: false, moustache: "#cfd2d8", skin: "#d9a57c", build: "stout", buttons: "#d9a93a" };
/** the boss: ~50, expensive black suit, wine tie */
export const BOSSF: Outfit = { jacket: "#1c1d22", pants: "#18191e", boots: "#0e0e12", hat: "hair", hair: "#8a8f98", skin: "#e8b48c", shirt: "#f2f2f2", tie: "#7a1f2e", build: "stout" };
/** the stranger: beige trench coat, hat */
export const STRF: Outfit = { jacket: "#c8b48a", pants: "#4a4238", boots: "#241726", hat: "tophat", skin: "#c99067", shades: true };
/** the colleague: ~30, olive sweater, thick glasses */
export const COLF: Outfit = { jacket: "#6b7a3a", pants: "#2e3340", boots: "#241726", hat: "hair", hair: "#5a3b2a", skin: "#ecd0b6", glasses: true, style: "curly" };
/** office workers behind the glass */
export const CIVIS: Outfit[] = [
  { jacket: "#7b5ac9", pants: "#3b3f52", boots: "#5a3b2a", hat: "hair", hair: "#5a3b2a", skin: "#f0c8a0" },
  { jacket: "#e8e0cf", pants: "#3a3f4a", boots: "#241726", hat: "hair", hair: "#e9d8a6", skin: "#c99067", style: "ponytail" },
  { jacket: "#2fa8c4", pants: "#2e3a56", boots: "#241726", hat: "hair", hair: "#141014", skin: "#a8744f", style: "curly" },
  { jacket: "#d96aa7", pants: "#3b5b9a", boots: "#241726", hat: "hair", hair: "#8a6a4a", skin: "#ffd7b5", style: "bob" },
];
