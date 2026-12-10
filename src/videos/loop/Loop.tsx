// "Loop": our original 39 s short in the flat-characters-in-a-3D-toon-world style (sleeper ship, command bridge, window on space).
// One three.js world (world.ts) posed per frame from the story timeline (story.ts). Post chain (look-match pass):
//   InkPass (world ink lines, own pass) -> lens blur pre + main (thin-lens DOF per shot from dofAt) ->
//   [bloom (emissive only) + NEUTRAL tone mapping + colour grade] (one merged EffectPass), MSAA 4.
// Ink runs before the DOF so lines blur with what they belong to; bloom after the DOF so glows defocus with their
// source; the grade is display-referred, so it comes after tone mapping. Every pixel-sized parameter is specified at
// 1080x1920 and scaled with the output size, so stills at --scale 0.5 and the 1440x2560 final match.
// Place changes crossfade by stacking a second canvas for the fade frames; the hook ends on a 4-frame white flash.
import React, { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { AbsoluteFill, continueRender, delayRender, getInputProps, useCurrentFrame } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { EffectComposer } from "@react-three/postprocessing";
import { BlendFunction, BloomEffect, ToneMappingEffect, ToneMappingMode } from "postprocessing";
import { World, loadKit } from "./world";
import { InkPass, noInkFallback } from "./ink";
import { LensBlur, GrainEffect } from "./lensblur";
import { GradeEffect, GRADES, GRADE_STRENGTH, gradeFor } from "./grade";
import { Kit } from "./build";
import { OUT_FRAMES, storyF, FLASHES, BLACK_AT, BLACK_DUR, ALL, layersAt, dofAt, V3, glitchAt, smooth, clamp01, W as WD, COUNT } from "./story";
import { Captions } from "./captions";

export const LOOP_FRAMES = OUT_FRAMES;

/** A/B switches for test stills only (Remotion inputProps `{ post: { ink: false, ... } }`); everything is on by default. */
type PostToggles = { ink: boolean; lens: boolean; pre: boolean; bloom: boolean; grade: boolean; grain: boolean };
const toggles = (): PostToggles => ({ ink: true, lens: true, pre: true, bloom: true, grade: true, grain: false, ...((getInputProps() as { post?: Partial<PostToggles> }).post ?? {}) });

/** Bloom for emissive sources only (depth.md 6.4). Its MIP chain always starts at 540x960 (half of 1080x1920),
 *  whatever the output size, so the glow keeps the same size relative to the frame (e-fold ~30 px at 1080p,
 *  ~1.5 % of the frame height) at 540, 1080 and 1440 widths. ADD blend: HDR-safe (SCREEN darkens values > 1). */
const makeBloom = () => {
  const b = new BloomEffect({ blendFunction: BlendFunction.ADD, intensity: 0.5, luminanceThreshold: 1.0, luminanceSmoothing: 0.2, mipmapBlur: true, levels: 6, radius: 0.6 });
  const mip = b.mipmapBlurPass;
  const setSize = mip.setSize.bind(mip);
  mip.setSize = (w: number, h: number) => setSize(Math.round((1920 * w) / Math.max(h, 1)), 1920);
  return b;
};

const fwd = new THREE.Vector3(), fpt = new THREE.Vector3();
const MSAA = (getInputProps() as { post?: { msaa?: number } }).post?.msaa ?? 4;

export const useKit = () => {
  const [kit, setKit] = useState<Kit | null>(null);
  const [handle] = useState(() => delayRender("loop kit"));
  useEffect(() => { loadKit().then((k) => { setKit(k); continueRender(handle); }); }, [handle]);
  return kit;
};

export type DofOver = { cInf: number; focus: V3 };
const Inner: React.FC<{ id: number; kit: Kit; dof?: DofOver }> = ({ id, kit, dof }) => {
  const f = storyF(useCurrentFrame()); // story time (captions keep the real frame)
  const { camera, scene } = useThree();
  const world = useMemo(() => new World(kit), [kit]);
  const target = useMemo(() => new THREE.Vector3(), []);
  const on = useMemo(toggles, []);
  const fx = useMemo(() => ({
    ink: new InkPass(scene, camera as THREE.PerspectiveCamera),
    lens: new LensBlur({ maxCoC: 24, nearScale: 1.2 }),
    bloom: makeBloom(),
    tone: new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }),
    grade: new GradeEffect(GRADES.day, GRADE_STRENGTH.day),
    grain: new GrainEffect({ amount: 0.025, cellPx: 1.5 }), // film grain, OFF by default (inputProps post.grain): the reference measures no grain and it quadruples the file size
  }), [camera, scene]);
  useEffect(() => () => { try { if (typeof fx.ink.dispose === "function") fx.ink.dispose(); } catch { /* already disposed */ } }, [fx]);
  const post = useMemo(() => (
    <EffectComposer multisampling={MSAA}>
      {on.ink ? <primitive object={fx.ink} dispose={null} /> : null}
      {on.lens && on.pre ? <primitive object={fx.lens.pre} dispose={null} /> : null}
      {on.lens ? <primitive object={fx.lens.main} dispose={null} /> : null}
      {on.bloom ? <primitive object={fx.bloom} dispose={null} /> : null}
      <primitive object={fx.tone} dispose={null} />
      {on.grade ? <primitive object={fx.grade} dispose={null} /> : null}
      {on.grain ? <primitive object={fx.grain} dispose={null} /> : null}
    </EffectComposer>
  ), [fx, on]);
  const cam = camera as THREE.PerspectiveCamera;
  target.copy(world.update(id, f, cam, scene));
  noInkFallback(world.root);
  // thin-lens focus: distance along the view axis to the shot's focus point (default: the camera's look target)
  const d = dof ? { cInf: dof.cInf, focus: () => dof.focus } : dofAt(f);
  cam.getWorldDirection(fwd);
  if (d.focus) fpt.set(...d.focus(f)); else fpt.copy(target);
  fx.lens.focus = Math.max(0.3, fpt.sub(cam.position).dot(fwd));
  fx.lens.cInf = d.cInf;
  gradeFor(fx.grade, ALL[id - 1].light);
  fx.grain.seed = f; // deterministic per frame
  return (
    <>
      <primitive object={world.root} dispose={null} />
      {post}
    </>
  );
};

/** test stills only: inputProps `{ post: { dpr: 0.5 } }` forces the WebGL buffer size (R3F clamps dpr to >= 1 by default) */
const dprOverride = () => (getInputProps() as { post?: { dpr?: number } }).post?.dpr;
export const ShotView: React.FC<{ id: number; kit: Kit; alpha: number; w?: number; h?: number; dof?: DofOver }> = ({ id, kit, alpha, w = 1080, h = 1920, dof }) => (
  <AbsoluteFill style={{ opacity: alpha }}>
    <ThreeCanvas width={w} height={h} {...(dprOverride() ? { dpr: dprOverride() } : {})} shadows gl={{ antialias: false, stencil: false, powerPreference: "high-performance", toneMappingExposure: 1.0 }}
      camera={{ fov: 40, near: 0.2, far: 1500 }}>
      <Inner id={id} kit={kit} dof={dof} />
    </ThreeCanvas>
  </AbsoluteFill>
);

const ThumbTitle: React.FC<{ size: number; top: number; lines?: [string, string] }> = ({ size, top, lines = ["MORRI 100X", "AGORA DESVIO"] }) => (
  <div style={{ position: "absolute", top, left: 0, right: 0, textAlign: "center", fontFamily: "Inter, Arial", fontWeight: 900, fontSize: size, lineHeight: 1.0, color: "#ffd23a",
    WebkitTextStroke: `${Math.round(size * 0.16)}px #241726`, paintOrder: "stroke fill", textShadow: `0 ${Math.round(size * 0.09)}px 0 rgba(36,23,38,.55)` }}>
    <div style={{ color: "#ffffff" }}>{lines[0]}</div><div>{lines[1]}</div>
  </div>
);
const TXT = (size: number): React.CSSProperties => ({ fontFamily: "Inter, Arial", fontWeight: 900, fontSize: size, lineHeight: 1.0, textAlign: "center", WebkitTextStroke: `${Math.round(size * 0.14)}px #000`, paintOrder: "stroke fill", textShadow: "0 10px 0 rgba(0,0,0,.35)" });
const pad2 = (n: number) => String(n).padStart(2, "0");

/** time-rewind clock: analog face, hands spinning backwards with ease-out, "06:00" lands at the end */
const RewindClock: React.FC<{ t: number; a: number; b: number }> = ({ t, a, b }) => {
  const k = smooth((t - a) / 0.25) * (1 - smooth((t - (b - 0.3)) / 0.3));
  if (k <= 0.01) return null;
  const u = clamp01((t - a) / (b - a)), e = 1 - (1 - u) ** 3;
  const min = 360 * 4 * (1 - e), hr = 360 * (1 - e) * 0.33 + 180;
  return (
    <AbsoluteFill style={{ opacity: k * 0.92, pointerEvents: "none" }}>
      <svg viewBox="0 0 1080 1920" width="1080" height="1920" style={{ position: "absolute", inset: 0 }}>
        <g transform="translate(540 560) scale(0.78)">
          <circle r="270" fill="rgba(10,12,28,.55)" stroke="#000" strokeWidth="30" />
          <circle r="270" fill="none" stroke="#ffd23a" strokeWidth="14" />
          {Array.from({ length: 12 }).map((_, i) => <line key={i} x1="0" y1="-236" x2="0" y2={i % 3 ? -214 : -196} stroke="#fff" strokeWidth={i % 3 ? 8 : 14} strokeLinecap="round" transform={`rotate(${i * 30})`} />)}
          <line x1="0" y1="0" x2="0" y2="-120" stroke="#000" strokeWidth="36" strokeLinecap="round" transform={`rotate(${hr})`} /><line x1="0" y1="0" x2="0" y2="-120" stroke="#fff" strokeWidth="20" strokeLinecap="round" transform={`rotate(${hr})`} />
          <line x1="0" y1="0" x2="0" y2="-200" stroke="#000" strokeWidth="28" strokeLinecap="round" transform={`rotate(${min})`} /><line x1="0" y1="0" x2="0" y2="-200" stroke="#ffd23a" strokeWidth="14" strokeLinecap="round" transform={`rotate(${min})`} />
          <circle r="20" fill="#ffd23a" stroke="#000" strokeWidth="8" />
        </g>
        <g transform="translate(540 860)" style={{ opacity: smooth((u - 0.55) / 0.3) }}><text textAnchor="middle" fontFamily="Inter, Arial" fontWeight="900" fontSize="120" fill="#7dffb0" stroke="#000" strokeWidth="18" paintOrder="stroke">06:00</text></g>
        <g transform="translate(540 960)" opacity={1 - smooth((u - 0.8) / 0.2)}><path d="M-70 0 L-10 -44 L-10 44 Z M10 0 L70 -44 L70 44 Z" fill="#fff" stroke="#000" strokeWidth="10" strokeLinejoin="round" transform="scale(1.2)" /></g>
      </svg>
    </AbsoluteFill>
  );
};
/** two arrows chasing each other: the loop */
const LoopSign: React.FC<{ t: number }> = ({ t }) => {
  const k = smooth((t - 10.0) / 0.3) * (1 - smooth((t - 11.2) / 0.3));
  if (k <= 0.01) return null;
  const sc = 0.85 + 0.15 * smooth((t - 10.0) / 0.4);
  return (
    <AbsoluteFill style={{ opacity: k, pointerEvents: "none" }}>
      <svg viewBox="0 0 1080 1920" width="1080" height="1920" style={{ position: "absolute", inset: 0 }}>
        <g transform={`translate(540 520) scale(${sc}) rotate(${(t - 10.0) * 160})`}>
          {[0, 180].map((r) => <g key={r} transform={`rotate(${r})`}>
            <path d="M-190 0 A190 190 0 0 1 120 -146" fill="none" stroke="#000" strokeWidth="64" strokeLinecap="round" /><path d="M-190 0 A190 190 0 0 1 120 -146" fill="none" stroke="#ffd23a" strokeWidth="42" strokeLinecap="round" />
            <path d="M80 -230 L190 -112 L50 -90 Z" fill="#ffd23a" stroke="#000" strokeWidth="14" strokeLinejoin="round" />
          </g>)}
        </g>
      </svg>
    </AbsoluteFill>
  );
};
/** RGB-split style glitch bands (deterministic per frame) + VHS scanlines */
const Glitch: React.FC<{ f: number; g: number }> = ({ f, g }) => {
  if (g <= 0.02) return null;
  const hr = (i: number, s = 0) => { const v = Math.sin(i * 127.1 + s * 311.7 + f * 17.3) * 43758.5453; return v - Math.floor(v); };
  const n = 3 + Math.floor(6 * g);
  return (
    <AbsoluteFill style={{ pointerEvents: "none", opacity: Math.min(1, g * 1.1) }}>
      {Array.from({ length: n }).map((_, i) => {
        const y = hr(i, 1) * 1800, h = 14 + hr(i, 2) * 120 * g, dx = (hr(i, 3) - 0.5) * 180 * g;
        const c = i % 3 === 0 ? "rgba(0,255,255,.55)" : i % 3 === 1 ? "rgba(255,0,170,.5)" : "rgba(255,255,255,.35)";
        return <div key={i} style={{ position: "absolute", left: dx, right: -dx, top: y, height: h, background: c, mixBlendMode: "screen" }} />;
      })}
      <AbsoluteFill style={{ background: "repeating-linear-gradient(0deg, rgba(0,0,0,.18) 0px, rgba(0,0,0,.18) 2px, rgba(0,0,0,0) 4px)", opacity: 0.6 * g }} />
    </AbsoluteFill>
  );
};
/** attempt counter (top of the frame) */
const Counter: React.FC<{ t: number }> = ({ t }) => {
  let label: string | null = null, size = 120, col = "#ffffff", k = 1, n = 0;
  for (const [a, b, v] of COUNT) if (t >= a && t < b) { label = "TENTATIVA " + pad2(v); k = smooth((t - a) / 0.08); n = v; }
  if (t >= 19.1 && t < 21.1) { label = "TENTATIVA 100"; size = 128; col = "#ffd23a"; k = smooth((t - 19.1) / 0.3) * (1 - smooth((t - 20.8) / 0.3)); }
  if (t >= 32.9 && t < 34.7) { label = "TENTATIVA 101"; size = 112; col = "#ffffff"; k = smooth((t - 32.9) / 0.4) * (1 - smooth((t - 34.4) / 0.3)); }
  if (!label || k <= 0.01) return null;
  const pulse = 1 + 0.05 * Math.sin(t * 14) * (n ? 1 : 0.4);
  return <div style={{ position: "absolute", left: 40, right: 40, top: 200, ...TXT(size), color: col, transform: `scale(${(0.7 + 0.3 * k) * pulse})`, opacity: k }}>{label}</div>;
};
const LoopOverlays: React.FC<{ f: number }> = ({ f }) => {
  const t = f / 30;
  const slowK = smooth((t - 22.7) / 0.4) * (1 - smooth((t - 25.7) / 0.5));
  const deadK = smooth((t - WD.MORRE) / 0.8) * (1 - smooth((t - 32.45) / 0.05));
  return (
    <>
      {slowK > 0.01 && <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 45%, rgba(10,20,60,0) 38%, rgba(10,20,70,.78) 100%)", opacity: slowK }} />}
      {slowK > 0.01 && <AbsoluteFill style={{ background: "#7fa8ff", opacity: slowK * 0.1, mixBlendMode: "multiply" }} />}
      {deadK > 0.01 && <AbsoluteFill style={{ background: "#808080", opacity: deadK * 0.85, mixBlendMode: "saturation" }} />}
      {deadK > 0.01 && <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 45%, rgba(120,0,0,0) 30%, rgba(120,0,0,.7) 100%)", opacity: deadK }} />}
      <RewindClock t={t} a={3.62} b={5.0} /><RewindClock t={t} a={32.5} b={33.9} />
      <LoopSign t={t} /><Glitch f={f} g={glitchAt(t)} /><Counter t={t} />
    </>
  );
};
export const LoopThumbH: React.FC = () => {
  const kit = useKit();
  if (!kit) return null;
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <ShotView id={17} kit={kit} alpha={1} w={1280} h={720} />
      <ThumbTitle size={92} top={40} />
    </AbsoluteFill>
  );
};
export const LoopShort: React.FC = () => {
  const f = storyF(useCurrentFrame()); // story time (captions keep the real frame)
  const thumb = !!(getInputProps() as { thumb?: boolean }).thumb;
  const kit = useKit();
  if (!kit) return null;
  const flash = Math.max(0, ...FLASHES.map((a) => (f >= a && f < a + 4 ? [0.55, 0.38, 0.2, 0.08][Math.floor(f - a)] : 0)));
  const black = Math.min(1, Math.max(0, (f / 30 - BLACK_AT) / BLACK_DUR));
  return (
    <AbsoluteFill style={{ background: "#000000" }}>
      {layersAt(f).map((l, i) => <ShotView key={i ? "over" : "base"} id={l.id} kit={kit} alpha={l.alpha} />)}
      {!thumb && <LoopOverlays f={f} />}
      {flash > 0 && <AbsoluteFill style={{ background: "#ffffff", opacity: flash }} />}
      {black > 0 && <AbsoluteFill style={{ background: "#000000", opacity: black }} />}
      {thumb ? <ThumbTitle size={118} top={150} /> : <Captions />}
    </AbsoluteFill>
  );
};
