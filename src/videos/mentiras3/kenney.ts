// Single Kenney glb loader + placer. Names are "<pack>/<file>" (public/bridge/kenney/<pack>/<file>.glb) or a legacy flat name.
// A model that fails to load is simply absent from the kit; kp() then runs the caller's fallback (the old box prop).
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { staticFile } from "remotion";
import { Batch, Kit, prop } from "./build";

export const loadKenney = (names: string[]): Promise<Kit> => {
  const loader = new GLTFLoader();
  return Promise.all(names.map((n) => loader.loadAsync(staticFile(`bridge/kenney/${n}.glb`)).then((g) => [n, g.scene] as const)
    .catch(() => { console.log("kenney model missing: " + n); return [n, null] as const; })))
    .then((list) => Object.fromEntries(list.filter((e) => e[1]).map(([n, s]) => [n, s!])) as Kit);
};

/** place `name` with its base on y, scaled (uniformly, from its bounding box) to height h; runs `fallback` when the model is not in the kit */
export const kp = (b: Batch, kit: Kit, name: string, x: number, y: number, z: number, h: number, yaw = 0, fallback?: () => void) => {
  if (kit[name]) prop(b, kit, name, x, y, z, h, yaw); else fallback?.();
};
