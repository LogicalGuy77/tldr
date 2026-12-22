import React from "react";
import { Composition } from "remotion";
import { VIDEO_FPS, VIDEO_HEIGHT, VIDEO_WIDTH, type VideoPlan } from "@/lib/schema";
import {
  CodePlaneComposition,
  type CodePlaneCompositionProps,
} from "./CodePlaneComposition";
import { INTRO_STING_SEC } from "./components/TldrIntroSting";

// Fallback placeholder plan used only when launching Remotion Studio without inputProps
const FALLBACK_PLAN: VideoPlan = {
  id: "preview",
  cacheKey: "preview",
  createdAt: "2026-12-19T00:00:00Z",
  mode: "fast_60s",
  tone: "3b1b_intuitive",
  fps: VIDEO_FPS,
  width: VIDEO_WIDTH,
  height: VIDEO_HEIGHT,
  totalDurationInFrames: VIDEO_FPS * 12,
  repo: {
    url: "https://github.com/pmndrs/zustand",
    owner: "pmndrs",
    name: "zustand",
    branch: "main",
    commitSha: "head",
    stars: 50000,
    language: "TypeScript",
    description: "Bear necessities for state management in React",
    architecturePattern: "Reactive Closure Store",
  },
  telemetry: {
    routingMode: "nexus_auto",
    routedModels: ["deepseek-v4p1-flash-1214-ultrafast"],
    pass1Model: "deepseek-v4p1-flash-1214-ultrafast",
    pass2Model: "deepseek-v4p1-flash-1214-ultrafast",
    pass1Tokens: 1200,
    pass2Tokens: 900,
    totalTokens: 2100,
    pass1TokPerSec: 1000,
    pass2TokPerSec: 1000,
    overallTokPerSec: 1000,
    cartographerMs: 1200,
    pass1Ms: 1200,
    verifierMs: 100,
    pass2Ms: 900,
    totalMs: 3400,
    filesAnalyzed: 10,
    totalTreeFiles: 100,
  },
  hookQuestion: "How does a 1-kilobyte closure replace Redux without React Context?",
  requestScenario: "Calling setState and notifying subscribed React components",
  architecture: {
    layers: [{ id: "l1", label: "Core", color: "#58C4DD" }],
    nodes: [
      {
        id: "n1",
        label: "React Hook",
        layerId: "l1",
        filePath: "src/react.ts",
        role: "Subscribes via useSyncExternalStore",
        secondaryFiles: [],
        layout: { x: 560, y: 520, width: 260, height: 100 },
      },
      {
        id: "n2",
        label: "Vanilla Store",
        layerId: "l1",
        filePath: "src/vanilla.ts",
        role: "Holds state closure and listeners",
        secondaryFiles: [],
        layout: { x: 1360, y: 520, width: 260, height: 100 },
      },
    ],
    edges: [
      {
        id: "e1",
        from: "n1",
        to: "n2",
        label: "subscribes & mutates",
        kind: "sync",
      },
    ],
  },
  requestHops: [
    {
      id: "h1",
      stepNumber: 1,
      edgeId: "e1",
      fromNodeId: "n1",
      toNodeId: "n2",
      label: "Updates state",
      payloadBefore: "partial state",
      payloadAfter: "notified listeners",
      filePath: "src/vanilla.ts",
    },
  ],
  codeSpotlights: [
    {
      id: "s1",
      nodeId: "n2",
      filePath: "src/vanilla.ts",
      symbolName: "createStoreImpl",
      language: "typescript",
      windowStartLine: 1,
      windowEndLine: 3,
      highlightStart: 1,
      highlightEnd: 3,
      callout: "Closure holds state cleanly with zero Context overhead.",
      verificationMethod: "exact_snippet",
      lines: [
        { lineNumber: 1, tokens: [{ content: "const setState = (partial) => {", color: "#58C4DD" }] },
        { lineNumber: 2, tokens: [{ content: "  listeners.forEach((l) => l(state));", color: "#E2E8F0" }] },
        { lineNumber: 3, tokens: [{ content: "};", color: "#58C4DD" }] },
      ],
    },
  ],
  insight: {
    title: "External Store Subscriptions",
    subtitle: "Why components only re-render on selected slices",
    leftTitle: "React Context",
    leftPoints: ["Re-renders every consumer under the provider"],
    rightTitle: "Zustand Closure",
    rightPoints: ["Subscribes directly via useSyncExternalStore selectors"],
  },
  takeaways: ["Zero provider boilerplate", "Selector-scoped updates", "Tiny closure core"],
  acts: [
    {
      id: "act_1",
      type: "hook",
      title: "Intuition",
      startFrame: 0,
      durationInFrames: VIDEO_FPS * 12,
      beats: [
        {
          id: "b1",
          narration: "How does a tiny closure replace heavy React state boilerplate?",
          startFrame: 0,
          endFrame: VIDEO_FPS * 12,
          cameraTarget: { mode: "overview", zoom: 1 },
          action: {
            kind: "hook_intro",
            question: "How does a tiny closure replace heavy React state boilerplate?",
            patternTag: "Reactive Closure Store",
          },
        },
      ],
    },
  ],
  captions: [],
};

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="CodePlaneExplainer"
      component={CodePlaneComposition as unknown as React.FC<Record<string, unknown>>}
      durationInFrames={FALLBACK_PLAN.totalDurationInFrames}
      fps={VIDEO_FPS}
      width={VIDEO_WIDTH}
      height={VIDEO_HEIGHT}
      defaultProps={
        {
          plan: FALLBACK_PLAN,
          showCaptions: true,
          enableAmbient: true,
          enableSfx: true,
          mediaBaseUrl: "",
        } satisfies CodePlaneCompositionProps
      }
      calculateMetadata={({ props }) => {
        const typed = props as unknown as CodePlaneCompositionProps;
        const p = typed.plan ?? FALLBACK_PLAN;
        const fpsVal = Math.max(1, Math.round(p.fps || VIDEO_FPS));
        const introFrames = Math.round(fpsVal * INTRO_STING_SEC);
        return {
          durationInFrames: Math.max(
            1,
            Math.round(p.totalDurationInFrames) + introFrames
          ),
          fps: fpsVal,
          width: Math.max(2, Math.round(p.width || VIDEO_WIDTH)),
          height: Math.max(2, Math.round(p.height || VIDEO_HEIGHT)),
        };
      }}
    />
  );
};
