// "O trem sem fim" / "A locomotiva" cast, new characters in the skill's style (bean heads, plum ink, stick limbs).
import { Outfit } from "./toon";
/** the hero: worn brown coat with a hood, scruffy beard */
export const HEROI: Outfit = { jacket: "#8a5a36", pants: "#3b3a46", boots: "#2b2230", hat: "hair", hair: "#2a1d16", hood: true, pocket: true, moustache: "#2a1d16", skin: "#f0c8a0" };
/** the tail people: patched greys and browns */
export const RAGS: Outfit[] = [
  { jacket: "#6d6a72", pants: "#4a4650", boots: "#2b2230", hat: "hair", hair: "#4a3426", skin: "#ecd0b6" },
  { jacket: "#7a6a58", pants: "#3f3a36", boots: "#2b2230", hat: "cap", cap: "#5a5f6e", skin: "#c99067", moustache: "#2a201a", build: "stout" },
  { jacket: "#5a5f6e", dress: "#6a6474", pants: "#3f3a36", boots: "#2b2230", hat: "hair", hair: "#8a8a92", style: "bun", skin: "#f5c9a0" },
  { jacket: "#7d7266", pants: "#4a4650", boots: "#2b2230", hat: "hair", hair: "#2a1d16", style: "curly", skin: "#a8744f" },
  { jacket: "#6a5a4e", pants: "#3b3a46", boots: "#2b2230", hat: "hair", hair: "#7a4a2a", style: "ponytail", build: "kid", skin: "#f5c9a0" },
  { jacket: "#585c66", pants: "#3f3a36", boots: "#2b2230", hat: "cap", cap: "#7a6a58", capBack: true, skin: "#ffe2c2" },
];
/** the front: velvet, gold and white shirts */
export const RICH: Outfit[] = [
  { jacket: "#5a2a7a", pants: "#2a1d3a", boots: "#1b1b2a", hat: "hair", hair: "#e9d8a6", shirt: "#fffaf0", tie: "#ffd23a", skin: "#ffe2c2", build: "stout", moustache: "#e9d8a6" },
  { jacket: "#c23a6a", dress: "#d94a7a", pants: "#7a1f3a", boots: "#7a1f3a", hat: "hair", hair: "#2a1d16", style: "bun", collar: "#ffd23a", skin: "#f5c9a0" },
  { jacket: "#1f6a5a", pants: "#163a34", boots: "#1b1b2a", hat: "tophat", shirt: "#fffaf0", tie: "#e2453c", skin: "#ecd0b6", glasses: true },
  { jacket: "#e8b84a", dress: "#f2c94c", pants: "#8a5a1c", boots: "#8a5a1c", hat: "hair", hair: "#c9862e", style: "curly", collar: "#ffffff", skin: "#ffe2c2" },
];
/** the guards: dark armour-ish coats, caps, rifles */
export const GUARDA: Outfit = { jacket: "#232833", pants: "#1a1d26", boots: "#141218", hat: "cap", cap: "#2f3644", rifle: true, belt: "#4a505c", buttons: "#c9ced8", build: "stout", skin: "#ecd0b6" };
/** the man frozen in the ice outside */
export const GELO: Outfit = { jacket: "#a9c7e6", pants: "#8fb1d6", boots: "#7a9cc4", hat: "hair", hair: "#eaf4ff", skin: "#d6ecff", moustache: "#eaf4ff" };
/** the train's creator: old man in a white suit, white hair and moustache, glasses */
export const CRIADOR: Outfit = { jacket: "#f2efe6", pants: "#d9d4c8", boots: "#5a4a3a", hat: "hair", hair: "#f4f4f8", moustache: "#f4f4f8", glasses: true, shirt: "#ffffff", tie: "#2f4f86", skin: "#f5d2b4", build: "stout" };
/** the kids fitted into the panel's niches, grey work clothes */
export const KIDS: Outfit[] = [
  { jacket: "#6d7a8a", pants: "#4a4650", boots: "#2b2230", hat: "hair", hair: "#4a3426", build: "kid", skin: "#f5c9a0" },
  { jacket: "#7a6a58", pants: "#3f3a36", boots: "#2b2230", hat: "cap", cap: "#5a5f6e", build: "kid", skin: "#c99067" },
  { jacket: "#5a6a62", pants: "#3f3a36", boots: "#2b2230", hat: "hair", hair: "#2a1d16", style: "ponytail", build: "kid", skin: "#a8744f" },
  { jacket: "#7d7266", pants: "#4a4650", boots: "#2b2230", hat: "hair", hair: "#c9862e", style: "curly", build: "kid", skin: "#ffe2c2" },
];
