// usage: node stills_m.mjs <outDir> <frame,frame,...> [scale]   (run from the project root)
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import fs from "node:fs"; import path from "node:path";
const [out, list, dpr = "0.5"] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const pw = fs.readdirSync("/opt/pw-browsers").filter((d) => /^chromium_headless_shell-\d+/.test(d)).map((d) => { const b = `/opt/pw-browsers/${d}`; const s = fs.readdirSync(b).find((x) => x.startsWith("chrome-headless-shell")); return `${b}/${s}/chrome-headless-shell`; })[0];
const chromiumOptions = { gl: "swangle" };
const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts") });
const inputProps = { post: { dpr: Number(dpr), ...(process.env.MSAA ? { msaa: Number(process.env.MSAA) } : {}) } };
const composition = await selectComposition({ serveUrl, id: process.env.COMP || "Mentiras2Cartoon", browserExecutable: pw, chromiumOptions, inputProps });
const onBrowserLog = (l) => { if (l.type === "error" || l.type === "warning") console.log("[" + l.type + "]", l.text.slice(0, 400)); };
for (const fr of list.split(",").map(Number)) {
  const t0 = Date.now();
  await renderStill({ serveUrl, composition, frame: fr, output: path.join(out, `f${String(fr).padStart(4, "0")}.jpg`), imageFormat: "jpeg", jpegQuality: 88, scale: Number(dpr), browserExecutable: pw, chromiumOptions, inputProps, timeoutInMilliseconds: 240000, onBrowserLog });
  console.log("still", fr, ((Date.now() - t0) / 1000).toFixed(1) + "s");
}
