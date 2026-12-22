import React, { useMemo } from "react";
import {
  AbsoluteFill,
  Audio,
  Loop,
  OffthreadVideo,
  Sequence,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { ArchEdge, ArchNode, VideoPlan } from "@/lib/schema";
import { CodeLensOverlay } from "./components/CodeLensOverlay";
import { Dynamic2DScene } from "./components/Dynamic2DScene";
import { DynamicThreeScene } from "./components/DynamicThreeScene";
import { FilmGrain } from "./components/FilmGrain";
import { FirstPrinciplesScene } from "./components/FirstPrinciplesScene";
import { HookScene } from "./components/HookScene";
import { KineticCaptions } from "./components/KineticCaptions";
import { LivingArchitectureGraph } from "./components/LivingArchitectureGraph";
import { NumberPlane } from "./components/NumberPlane";
import { ThreeDArchitectureStage } from "./components/ThreeDArchitectureStage";
import { INTRO_STING_SEC, TldrIntroSting } from "./components/TldrIntroSting";
import { UseCasesScene } from "./components/UseCasesScene";
import { clamp01, computeContinuousCamera, findActiveActAndBeat } from "./theme";

export type CodePlaneCompositionProps = {
  plan: VideoPlan;
  showCaptions?: boolean;
  enableAmbient?: boolean;
  enableSfx?: boolean;
  mediaBaseUrl?: string;
};

const MainTimelineComposition: React.FC<CodePlaneCompositionProps> = ({
  plan,
  showCaptions = true,
  enableAmbient = true,
  enableSfx = true,
  mediaBaseUrl = "",
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const durationInFrames = plan.totalDurationInFrames;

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
  const useCasesAct = plan.acts.find((a) => a.type === "use_cases");
  const archAct = plan.acts.find((a) => a.type === "architecture");
  const codeAct = plan.acts.find((a) => a.type === "code_lens");
  const insightAct = plan.acts.find((a) => a.type === "insight");

  const activeActHasTwoD = Boolean(act.twoDSceneCode);
  const activeActHasThree = Boolean(act.threeSceneCode);
  const activeActHasManim = Boolean(act.manimVideoUrl);
  const isCustomVisualAct = activeActHasTwoD || activeActHasThree;

  const hookOpacity = (() => {
    if (!hookAct || hookAct.manimVideoUrl) return 0;
    const end = hookAct.startFrame + hookAct.durationInFrames;
    if (frame < hookAct.startFrame || frame > end + 24) return 0;
    const fadeIn = clamp01((frame - hookAct.startFrame) / 22);
    const fadeOut = clamp01((end + 12 - frame) / 26);
    return Math.min(fadeIn, fadeOut);
  })();

  const useCasesOpacity = (() => {
    if (!useCasesAct || useCasesAct.manimVideoUrl || act.type !== "use_cases") return 0;
    const fadeIn = clamp01(localFrame / 24);
    const fadeOut = clamp01((useCasesAct.durationInFrames - localFrame) / 22);
    return Math.min(fadeIn, fadeOut);
  })();

  const graphOpacity = (() => {
    if (activeActHasManim || isCustomVisualAct) return 0;
    if (!archAct) return act.type === "code_lens" ? 0.22 : 1;
    if (act.type === "code_lens") return 0.22;
    if (act.type === "insight" || act.type === "use_cases" || act.type === "hook") return 0;
    if (frame < archAct.startFrame - 12 && act.type !== "request_flow") return 0;
    return clamp01((frame - Math.max(0, archAct.startFrame - 12)) / 22) || 1;
  })();

  const codeOverlayOpacity = (() => {
    if (!codeAct || act.type !== "code_lens") return 0;
    const fadeIn = clamp01(localFrame / 22);
    const fadeOut = clamp01((codeAct.durationInFrames - localFrame) / 20);
    return Math.min(fadeIn, fadeOut);
  })();

  const insightOpacity = (() => {
    if (!insightAct || insightAct.manimVideoUrl || act.type !== "insight") return 0;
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
      if (a.twoDSceneCode || a.threeSceneCode) {
        cues.push({
          id: `sfx-scene-enter-${a.id}`,
          from: Math.max(0, a.startFrame),
          src: "/audio/sfx-whoosh.wav",
          volume: 0.14,
          dur: 40,
        });
        a.beats.forEach((b, idx) => {
          if (idx === 0) return;
          cues.push({
            id: `sfx-scene-beat-${a.id}-${idx}`,
            from: Math.max(0, a.startFrame + b.startFrame + 4),
            src:
              a.type === "request_flow"
                ? "/audio/sfx-chime.wav"
                : "/audio/sfx-tick.wav",
            volume: a.type === "request_flow" ? 0.16 : 0.11,
            dur: a.type === "request_flow" ? 45 : 20,
          });
        });
        continue;
      }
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

  // Only show subtle background 3D stage on legacy non-hybrid videos (keep hybrid 2d_architecture/2d_code razor-clean 2D!)
  const isHybridPlan = plan.acts.some((a) => Boolean(a.visualMode || a.twoDSceneCode));
  const threeDStageOpacity =
    isHybridPlan || activeActHasManim || isCustomVisualAct || graphOpacity <= 0.01
      ? 0
      : act.type === "code_lens"
      ? 0.55
      : graphOpacity;

  return (
    <AbsoluteFill style={{ backgroundColor: "#050811" }}>
      {/* HYBRID ENGINE (v3): Intelligent per-chapter switching between Crisp 2D Motion & Focused 3D Showcase */}
      {activeActHasTwoD ? (
        <Dynamic2DScene plan={plan} act={act} actLocalFrame={localFrame} />
      ) : activeActHasThree ? (
        <DynamicThreeScene plan={plan} act={act} actLocalFrame={localFrame} />
      ) : (
        <>
          {/* CRISP 2D ARCHITECTURE, LIVE REQUEST FLOW, FULL-STAGE SHIKI CODE & LEGACY SCENES */}
          <NumberPlane
            camera={camera}
            showFourierRibbon={hookOpacity}
            gridOpacityScale={threeDStageOpacity > 0.05 ? 0.22 : 1}
          />

          <ThreeDArchitectureStage
            plan={plan}
            camera={camera}
            activeAct={act}
            activeBeat={beat}
            actLocalFrame={localFrame}
            visibilityOpacity={threeDStageOpacity}
          />

          {plan.acts.map((a) =>
            a.manimVideoUrl ? (
              <Sequence
                key={`manim-${a.id}`}
                from={a.startFrame}
                durationInFrames={a.durationInFrames}
              >
                <AbsoluteFill
                  style={{
                    backgroundColor: "#080D1A",
                    opacity: Math.min(
                      clamp01((frame - a.startFrame) / 16),
                      clamp01((a.startFrame + a.durationInFrames - frame) / 16)
                    ),
                  }}
                >
                  <OffthreadVideo
                    src={resolveMedia(a.manimVideoUrl)}
                    muted
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                    }}
                  />
                </AbsoluteFill>
              </Sequence>
            ) : null
          )}

          <LivingArchitectureGraph
            plan={plan}
            camera={camera}
            activeAct={act}
            activeBeat={beat}
            actLocalFrame={localFrame}
            visibilityOpacity={graphOpacity}
            backgroundBlurPx={Math.max(codeOverlayOpacity, insightOpacity) * 4.5}
          />

          <HookScene
            plan={plan}
            opacity={hookOpacity}
            actLocalFrame={hookAct ? Math.max(0, frame - hookAct.startFrame) : 0}
          />

          {useCasesAct && (
            <UseCasesScene
              plan={plan}
              act={useCasesAct}
              activeBeat={beat}
              actLocalFrame={localFrame}
              opacity={useCasesOpacity}
            />
          )}

          {insightAct && (
            <FirstPrinciplesScene
              plan={plan}
              act={insightAct}
              actLocalFrame={localFrame}
              opacity={insightOpacity}
            />
          )}

          <CodeLensOverlay
            plan={plan}
            activeBeat={beat}
            actLocalFrame={localFrame}
            opacity={codeOverlayOpacity}
          />
        </>
      )}

      {/* 7. Chrome-Free Editorial Captions, Top 2px Hairline & Takeaways */}
      <KineticCaptions
        plan={plan}
        activeAct={act}
        activeActIndex={actIndex}
        actLocalFrame={localFrame}
        showCaptions={showCaptions}
      />

      {/* 8. Subtle Editorial Film Grain Overlay */}
      <FilmGrain />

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

      {/* 9. Audio Mix: Choreographed Sound Effects (Ticks, Packet Chimes, Zoom Whooshes) */}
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

export const CodePlaneComposition: React.FC<CodePlaneCompositionProps> = (props) => {
  const { plan, enableSfx = true, mediaBaseUrl = "" } = props;
  const introFrames = Math.round((plan.fps || 30) * INTRO_STING_SEC);
  const introAudioFrames = Math.round((plan.fps || 30) * 2.4);
  const resolveMedia = (url: string) =>
    url.startsWith("http") ? url : `${mediaBaseUrl}${url}`;

  return (
    <AbsoluteFill style={{ backgroundColor: "#050811" }}>
      {/* 2.0-Second Cinematic tldr Brand Intro Sting */}
      <Sequence from={0} durationInFrames={introFrames}>
        <TldrIntroSting repoFullName={`${plan.repo.owner} / ${plan.repo.name}`} />
        <FilmGrain />
      </Sequence>

      {/* Warm Cmaj9 Felt-Piano Cinematic Intro Music Sting (2.4s smooth tail into Chapter 1) */}
      {enableSfx && (
        <Sequence from={0} durationInFrames={introAudioFrames} layout="none">
          <Audio src={resolveMedia("/audio/tldr-intro.wav")} volume={0.68} />
        </Sequence>
      )}

      {/* Main 7-Chapter Masterclass Timeline */}
      <Sequence from={introFrames} durationInFrames={plan.totalDurationInFrames}>
        <MainTimelineComposition {...props} />
      </Sequence>
    </AbsoluteFill>
  );
};
