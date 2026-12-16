// "Mentiras" cast, in the channel's flat-toon style.
import { Outfit } from "./toon";
/** you: ~30, light-blue shirt, short dark hair */
export const HEROF: Outfit = { jacket: "#9cc7ea", pants: "#2b3346", boots: "#241726", hat: "hair", hair: "#2a1d16", skin: "#f0c8a0", shirt: "#bcdcf4", tie: "#2b4f7a" };
/** your girlfriend: coral sweater, long dark ponytail */
export const GIRLF: Outfit = { jacket: "#e0556f", pants: "#2e3a56", boots: "#241726", hat: "hair", hair: "#3a1f14", skin: "#f0c8a0", style: "ponytail" };
/** your best friend: mustard hoodie, curly hair */
export const BESTF: Outfit = { jacket: "#e8a33a", pants: "#3b4a6a", boots: "#241726", hat: "hair", hair: "#2a1d16", skin: "#d9a57c", style: "curly", hood: true, pocket: true };
/** the boss: ~50, expensive black suit, wine tie */
export const BOSSF: Outfit = { jacket: "#1c1d22", pants: "#18191e", boots: "#0e0e12", hat: "hair", hair: "#8a8f98", skin: "#e8b48c", shirt: "#f2f2f2", tie: "#7a1f2e", build: "stout" };
/** your father: ~62, brown cardigan, grey hair and moustache */
export const DADF: Outfit = { jacket: "#7a5a3a", pants: "#4a4238", boots: "#241726", hat: "hair", hair: "#cfd2d8", moustache: "#cfd2d8", skin: "#e0aa82", build: "stout", glasses: true };
/** bystanders */
export const CIVIS: Outfit[] = [
  { jacket: "#7b5ac9", pants: "#3b3f52", boots: "#5a3b2a", hat: "hair", hair: "#5a3b2a", skin: "#f0c8a0" },
  { jacket: "#2fa8c4", pants: "#2e3a56", boots: "#241726", hat: "hair", hair: "#141014", skin: "#a8744f", style: "curly" },
];
