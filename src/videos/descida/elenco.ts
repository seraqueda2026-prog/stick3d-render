// "A descida" cast, new characters in the skill's style (bean heads, plum ink, stick limbs): same tower, new prisoners.
import { Outfit } from "./toon";
/** the hero: teal jumpsuit, short dark hair, clean-shaven */
export const HEROI: Outfit = { jacket: "#2f8f8a", pants: "#287a76", boots: "#2b2230", hat: "hair", hair: "#3a2418", skin: "#e8b48c", zip: true };
/** the well-fed top floor: stout, napkins */
export const TOPO: Outfit[] = [
  { jacket: "#e0913f", pants: "#c97a34", boots: "#2b2230", hat: "hair", hair: "#b8452c", moustache: "#b8452c", skin: "#ffd7b5", build: "stout", collar: "#ffffff" },
  { jacket: "#d6853a", pants: "#bf7032", boots: "#2b2230", hat: "hair", hair: "#e9d8a6", style: "bob", skin: "#f0c8a0", build: "stout", collar: "#ffffff" },
];
/** the hungry middle floors: faded jumpsuits */
export const FAMINTOS: Outfit[] = [
  { jacket: "#6d6a72", pants: "#5a5760", boots: "#2b2230", hat: "hair", hair: "#2a1d16", style: "curly", skin: "#a8744f" },
  { jacket: "#7a6f66", pants: "#5f5650", boots: "#2b2230", hat: "hair", hair: "#8a8a92", moustache: "#8a8a92", skin: "#f5c9a0" },
  { jacket: "#5f6670", pants: "#4c525c", boots: "#2b2230", hat: "hair", hair: "#4a3426", style: "ponytail", skin: "#ecd0b6" },
];
/** the bottom prisoner who never gets anything: thin build, pale, ragged grey */
export const MAGRO: Outfit = { jacket: "#8c8a90", pants: "#77757c", boots: "#3a3240", hat: "hair", hair: "#cfcfd6", moustache: "#cfcfd6", skin: "#ead9c6", build: "thin" };
