// "Gravidade": our original 43.5 s short in the flat-characters-in-a-3D-toon-world style (sleeper ship, command bridge, window on space).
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
import { OUT_FRAMES, alarmAt, storyF, FLASHES, BLACK_AT, BLACK_DUR, ALL, layersAt, dofAt, V3 } from "./story";
import { Captions } from "./captions";

export const GRAVIDADE2_FRAMES = OUT_FRAMES;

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
  const [handle] = useState(() => delayRender("gravidade kit"));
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

const ThumbTitle: React.FC<{ size: number; top: number; lines?: [string, string] }> = ({ size, top, lines = ["GRAVIDADE", "DESLIGOU!"] }) => (
  <div style={{ position: "absolute", top, left: 0, right: 0, textAlign: "center", fontFamily: "Inter, Arial", fontWeight: 900, fontSize: size, lineHeight: 1.0, color: "#ffd23a",
    WebkitTextStroke: `${Math.round(size * 0.16)}px #241726`, paintOrder: "stroke fill", textShadow: `0 ${Math.round(size * 0.09)}px 0 rgba(36,23,38,.55)` }}>
    <div style={{ color: "#ffffff" }}>{lines[0]}</div><div>{lines[1]}</div>
  </div>
);
/** horizontal cover 1280x720 */
export const GravidadeV2ThumbH: React.FC = () => {
  const kit = useKit();
  if (!kit) return null;
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <ShotView id={14} kit={kit} alpha={1} w={1280} h={720} />
      <ThumbTitle size={92} top={40} />
    </AbsoluteFill>
  );
};
export const GravidadeV2Short: React.FC = () => {
  const f = storyF(useCurrentFrame()); // story time (captions keep the real frame)
  const thumb = !!(getInputProps() as { thumb?: boolean }).thumb;
  const kit = useKit();
  if (!kit) return null;
  const flash = Math.max(0, ...FLASHES.map((a) => (f >= a && f < a + 4 ? [0.55, 0.38, 0.2, 0.08][Math.floor(f - a)] : 0)));
  const alarm = alarmAt(f / 30);
  const black = Math.min(1, Math.max(0, (f / 30 - BLACK_AT) / BLACK_DUR));
  return (
    <AbsoluteFill style={{ background: "#000000" }}>
      {layersAt(f).map((l, i) => <ShotView key={i ? "over" : "base"} id={l.id} kit={kit} alpha={l.alpha} />)}
      {alarm > 0.01 && !thumb && <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 45%, rgba(255,0,0,0) 25%, rgba(255,20,10,.85) 100%)", opacity: alarm, mixBlendMode: "screen" }} />}
      {alarm > 0.01 && !thumb && <AbsoluteFill style={{ background: "#ff1a10", opacity: alarm * 0.16, mixBlendMode: "multiply" }} />}
      {flash > 0 && <AbsoluteFill style={{ background: "#ffffff", opacity: flash }} />}
      {black > 0 && <AbsoluteFill style={{ background: "#000000", opacity: black }} />}
      {thumb ? <ThumbTitle size={118} top={150} /> : <Captions />}
    </AbsoluteFill>
  );
};
