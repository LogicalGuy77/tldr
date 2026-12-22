import type * as THREE from "three";
import type { Act, VideoPlan } from "@/lib/schema";
import type { Tldr3DKit } from "./tldr3d-kit";

export interface ThreeSceneBeatInfo {
  id: string;
  index: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  narration: string;
}

export interface ThreeSceneContext {
  timeSec: number;
  durationSec: number;
  progress: number; // 0..1 across chapter
  frame: number;
  fps: number;
  beatIndex: number;
  beatProgress: number; // 0..1 within active beat
  beats: ThreeSceneBeatInfo[];
  act: {
    id: string;
    type: string;
    title: string;
    visualConcept?: string;
  };
  plan: {
    repo: VideoPlan["repo"];
    hookQuestion: string;
    requestScenario: string;
    architecture: VideoPlan["architecture"];
    requestHops: VideoPlan["requestHops"];
    codeSpotlights: VideoPlan["codeSpotlights"];
    useCases: VideoPlan["useCases"];
    firstPrinciples: VideoPlan["firstPrinciples"];
    insight: VideoPlan["insight"];
    takeaways: VideoPlan["takeaways"];
  };
}

export interface CompiledThreeScene {
  setup: (
    THREE: typeof import("three"),
    kit: Tldr3DKit,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    ctx: ThreeSceneContext
  ) => Record<string, unknown>;
  update: (
    state: Record<string, unknown>,
    THREE: typeof import("three"),
    kit: Tldr3DKit,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    ctx: ThreeSceneContext
  ) => void;
}

const FORBIDDEN_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  { re: /\b(?:window|document|globalThis|self|global|process)\b/, reason: "DOM/host globals are forbidden" },
  { re: /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|navigator|location|localStorage|sessionStorage|indexedDB)\b/, reason: "Network/browser storage APIs are forbidden" },
  { re: /\b(?:eval|Function|importScripts|require)\b/, reason: "Dynamic code loading is forbidden" },
  { re: /\bimport\s*\(/, reason: "Dynamic import() is forbidden" },
  { re: /^\s*(?:import|export)\s+/m, reason: "ES module import/export statements are not allowed (define setup and update functions directly)" },
  { re: /(?:__proto__|prototype\s*\[|constructor\s*\()/, reason: "Prototype tampering is forbidden" },
  { re: /\b(?:setTimeout|setInterval|requestAnimationFrame|queueMicrotask)\b/, reason: "Timers/RAF are forbidden — animate deterministically from ctx.timeSec" },
  { re: /\bMath\s*\.\s*random\s*\(/, reason: "Math.random() is forbidden — use deterministic sin/cos hashing" },
  { re: /\bwhile\s*\(\s*true\s*\)/, reason: "Unbounded while(true) loop is forbidden" },
];

export function stripCodeCommentsAndStrings(code: string): string {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/[^\n]*/g, " ")
    .replace(/(["'`])(?:\\.|(?!\1)[^\\\n])*\1/g, '""');
}

export function checkThreeSceneSafety(code: string): string[] {
  if (!code || code.trim().length < 30) {
    return ["Scene code is empty or too short."];
  }
  if (code.length > 48_000) {
    return ["Scene code exceeds maximum 48KB size limit."];
  }
  const stripped = stripCodeCommentsAndStrings(code);
  const errors: string[] = [];
  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.re.test(stripped)) {
      errors.push(`Security/determinism violation: ${rule.reason}`);
    }
  }
  if (!/\bfunction\s+setup\b|\bconst\s+setup\s*=|\blet\s+setup\s*=/.test(stripped)) {
    errors.push("Missing required `setup(THREE, kit, scene, camera, ctx)` function.");
  }
  if (!/\bfunction\s+update\b|\bconst\s+update\s*=|\blet\s+update\s*=/.test(stripped)) {
    errors.push("Missing required `update(state, THREE, kit, scene, camera, ctx)` function.");
  }
  return errors;
}

export function compileThreeScene(code: string): CompiledThreeScene {
  const violations = checkThreeSceneSafety(code);
  if (violations.length > 0) {
    throw new Error(violations.join(" | "));
  }

  const wrapped = `
    "use strict";
    ${code}
    if (typeof setup !== "function" || typeof update !== "function") {
      throw new Error("Scene script must define both setup() and update() functions.");
    }
    return { setup: setup, update: update };
  `;

  // Shadow globals explicitly as undefined so sandboxed scripts only see Math + passed args
  const factory = new Function(
    "window",
    "document",
    "globalThis",
    "self",
    "fetch",
    "process",
    "require",
    wrapped
  );
  return factory(
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined
  ) as CompiledThreeScene;
}

export function buildThreeSceneContext(
  plan: VideoPlan,
  act: Act,
  actLocalFrame: number
): ThreeSceneContext {
  const fps = Math.max(1, plan.fps || 30);
  const durationSec = Math.max(act.durationInFrames / fps, 0.1);
  const timeSec = Math.max(0, Math.min(durationSec, actLocalFrame / fps));
  const progress = Math.max(0, Math.min(1, timeSec / durationSec));

  const beats: ThreeSceneBeatInfo[] = act.beats.map((b, idx) => {
    const startSec = b.startFrame / fps;
    const endSec = Math.max(startSec + 0.1, b.endFrame / fps);
    return {
      id: b.id,
      index: idx,
      startSec: Number(startSec.toFixed(2)),
      endSec: Number(endSec.toFixed(2)),
      durationSec: Number((endSec - startSec).toFixed(2)),
      narration: b.narration,
    };
  });

  let beatIndex = beats.length - 1;
  for (let i = 0; i < beats.length; i++) {
    if (timeSec >= beats[i].startSec && timeSec < beats[i].endSec) {
      beatIndex = i;
      break;
    }
  }
  const activeBeat = beats[Math.max(0, beatIndex)] ?? beats[0];
  const beatProgress = activeBeat
    ? Math.max(
        0,
        Math.min(
          1,
          (timeSec - activeBeat.startSec) / Math.max(activeBeat.durationSec, 0.05)
        )
      )
    : progress;

  return {
    timeSec,
    durationSec,
    progress,
    frame: actLocalFrame,
    fps,
    beatIndex: Math.max(0, beatIndex),
    beatProgress,
    beats,
    act: {
      id: act.id,
      type: act.type,
      title: act.title,
      visualConcept: act.visualConcept,
    },
    plan: {
      repo: plan.repo,
      hookQuestion: plan.hookQuestion,
      requestScenario: plan.requestScenario,
      architecture: plan.architecture,
      requestHops: plan.requestHops,
      codeSpotlights: plan.codeSpotlights,
      useCases: plan.useCases,
      firstPrinciples: plan.firstPrinciples,
      insight: plan.insight,
      takeaways: plan.takeaways,
    },
  };
}
