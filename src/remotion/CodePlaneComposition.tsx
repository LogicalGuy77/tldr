import React, { useMemo } from "react";
import {
  AbsoluteFill,
  Audio,
  Loop,
  Sequence,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { ArchEdge, ArchNode, VideoPlan } from "@/lib/schema";
import { CodeLensOverlay } from "./components/CodeLensOverlay";
import { FirstPrinciplesScene } from "./components/FirstPrinciplesScene";
import { HookScene } from "./components/HookScene";
import { KineticCaptions } from "./components/KineticCaptions";
import { LivingArchitectureGraph } from "./components/LivingArchitectureGraph";
import { NumberPlane } from "./components/NumberPlane";
import { clamp01, computeContinuousCamera, findActiveActAndBeat } from "./theme";

export type CodePlaneCompositionProps = {
  plan: VideoPlan;
  showCaptions?: boolean;
  enableAmbient?: boolean;
  enableSfx?: boolean;
  mediaBaseUrl?: string;
};

export const CodePlaneComposition: React.FC<CodePlaneCompositionProps> = ({
  plan,
  showCaptions = true,
  enableAmbient = true,
  enableSfx = true,
  mediaBaseUrl = "",
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const nodeMap = useMemo(
    () => new Map<string, ArchNode>(plan.architecture.nodes.map((n) => [n.id, n])),
    [plan.architecture.nodes]
  );
  const edgeMap = useMemo(
    () => new Map<string, ArchEdge>(plan.architecture.edges.map((e) => [e.id, e])),
    [plan.architecture.edges]
  );

  const { act, actIndex, beat, localFrame } = findActiveActAndBeat(plan, frame);
  const camera = computeContinuousCamera(plan, frame, nodeMap, edgeMap);

  const resolveMedia = (url: string) =>
    url.startsWith("http") ? url : `${mediaBaseUrl}${url}`;

  // Smooth cross-fade opacities between narrative layers over the single continuous plane
  const hookAct = plan.acts.find((a) => a.type === "hook");
  const archAct = plan.acts.find((a) => a.type === "architecture");
  const codeAct = plan.acts.find((a) => a.type === "code_lens");
  const insightAct = plan.acts.find((a) => a.type === "insight");

  const hookOpacity = (() => {
    if (!hookAct) return 0;
    const end = hookAct.startFrame + hookAct.durationInFrames;
    if (frame < hookAct.startFrame || frame > end + 24) return 0;
    const fadeIn = clamp01((frame - hookAct.startFrame) / 18);
    const fadeOut = clamp01((end + 12 - frame) / 24);
    return Math.min(fadeIn, fadeOut);
  })();

  const graphOpacity = (() => {
    if (!archAct) return 1;
    if (frame < archAct.startFrame - 12) return 0;
    const enter = clamp01((frame - (archAct.startFrame - 12)) / 26);
    if (act.type === "code_lens") return enter * 0.42;
    if (act.type === "insight") return enter * 0.28;
    return enter;
  })();

  const codeOverlayOpacity = (() => {
    if (!codeAct || act.type !== "code_lens") return 0;
    const fadeIn = clamp01(localFrame / 22);
    const fadeOut = clamp01((codeAct.durationInFrames - localFrame) / 20);
    return Math.min(fadeIn, fadeOut);
  })();

  const insightOpacity = (() => {
    if (!insightAct || act.type !== "insight") return 0;
    const fadeIn = clamp01(localFrame / 22);
    const fadeOut = clamp01((insightAct.durationInFrames - localFrame) / 20);
    return Math.min(fadeIn, fadeOut);
  })();

  // Ambient music volume gently ducks in at start and fades out cleanly at end
  const ambientVolume = (f: number) => {
    const fadeIn = interpolate(f, [0, fps * 1.5], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const fadeOut = interpolate(
      f,
      [Math.max(durationInFrames - fps * 2, 1), durationInFrames],
      [1, 0],
      {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      }
    );
    return 0.075 * Math.min(fadeIn, fadeOut);
  };

  // Pre-compute choreographed SFX trigger frames
  const sfxCues = useMemo(() => {
    const cues: Array<{ id: string; from: number; src: string; volume: number; dur: number }> = [];
    for (const a of plan.acts) {
      if (a.type === "architecture") {
        a.beats.forEach((b, idx) => {
          cues.push({
            id: `sfx-tick-${a.id}-${idx}`,
            from: a.startFrame + b.startFrame + 6,
            src: "/audio/sfx-tick.wav",
            volume: 0.16,
            dur: 20,
          });
        });
      }
      if (a.type === "request_flow") {
        a.beats.forEach((b, idx) => {
          const hitFrame =
            a.startFrame +
            b.startFrame +
            Math.round((b.endFrame - b.startFrame) * 0.78);
          cues.push({
            id: `sfx-chime-${a.id}-${idx}`,
            from: Math.max(0, hitFrame),
            src: "/audio/sfx-chime.wav",
            volume: 0.22,
            dur: 45,
          });
        });
      }
      if (a.type === "code_lens") {
        a.beats.forEach((b, idx) => {
          cues.push({
            id: `sfx-whoosh-${a.id}-${idx}`,
            from: a.startFrame + b.startFrame,
            src: "/audio/sfx-whoosh.wav",
            volume: 0.2,
            dur: 40,
          });
        });
      }
    }
    return cues;
  }, [plan.acts]);

  return (
    <AbsoluteFill style={{ backgroundColor: "#050811" }}>
      {/* 1. Infinite 3Blue1Brown Mathematical Coordinate Plane */}
      <NumberPlane camera={camera} showFourierRibbon={hookOpacity} />

      {/* 2. Continuous Virtual-Camera Living Architecture & Request Trace World */}
      <LivingArchitectureGraph
        plan={plan}
        camera={camera}
        activeAct={act}
        activeBeat={beat}
        actLocalFrame={localFrame}
        visibilityOpacity={graphOpacity}
        backgroundBlurPx={Math.max(codeOverlayOpacity, insightOpacity) * 4.5}
      />

      {/* 3. Act 1 Intuition Hook Title Lockup */}
      <HookScene
        plan={plan}
        opacity={hookOpacity}
        actLocalFrame={hookAct ? Math.max(0, frame - hookAct.startFrame) : 0}
      />

      {/* 4. Act 4 Code Lens Zoom-In (Pre-Tokenized Shiki + Yellow Beam + Curved Callout) */}
      <CodeLensOverlay
        plan={plan}
        activeBeat={beat}
        actLocalFrame={localFrame}
        opacity={codeOverlayOpacity}
      />

      {/* 5. First-Principles CS Fundamentals Animated Blackboard (Act 2!) */}
      {insightAct && (
        <FirstPrinciplesScene
          plan={plan}
          act={insightAct}
          actLocalFrame={localFrame}
          opacity={insightOpacity}
        />
      )}

      {/* 6. Broadcast Word-Synced Captions, 6-Act Chapter HUD & Act 6 Takeaways */}
      <KineticCaptions
        plan={plan}
        activeAct={act}
        activeActIndex={actIndex}
        actLocalFrame={localFrame}
        showCaptions={showCaptions}
      />

      {/* 7. Audio Mix: Ducked Ambient Synth Pad (24s seamless loop) */}
      {enableAmbient && plan.audio?.ambientBedUrl && (
        <Loop durationInFrames={24 * fps}>
          <Audio
            src={resolveMedia(plan.audio.ambientBedUrl)}
            volume={ambientVolume}
          />
        </Loop>
      )}

      {/* 8. Audio Mix: 6-Act Synchronized Studio Narration Tracks */}
      {plan.acts.map((a) =>
        a.audioUrl ? (
          <Sequence
            key={`audio-${a.id}`}
            from={a.startFrame}
            durationInFrames={a.durationInFrames}
            layout="none"
          >
            <Audio src={resolveMedia(a.audioUrl)} volume={1.0} />
          </Sequence>
        ) : null
      )}

      {/* 9. Audio Mix: Choreographed 3b1b Sound Effects (Ticks, Packet Chimes, Zoom Whooshes) */}
      {enableSfx &&
        sfxCues.map((cue) => (
          <Sequence
            key={cue.id}
            from={cue.from}
            durationInFrames={cue.dur}
            layout="none"
          >
            <Audio src={resolveMedia(cue.src)} volume={cue.volume} />
          </Sequence>
        ))}
    </AbsoluteFill>
  );
};
