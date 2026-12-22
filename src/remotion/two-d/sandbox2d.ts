import {
  buildThreeSceneContext,
  stripCodeCommentsAndStrings,
  type ThreeSceneContext,
} from "../three/sandbox";
import type { Tldr2DKit } from "./tldr2d-kit";

export type TwoDSceneContext = ThreeSceneContext;
export const buildTwoDSceneContext = buildThreeSceneContext;

export interface CompiledTwoDScene {
  draw: (
    c: CanvasRenderingContext2D,
    kit: Tldr2DKit,
    ctx: TwoDSceneContext
  ) => void;
}

const FORBIDDEN_2D_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  { re: /\b(?:window|document|globalThis|self|global|process)\b/, reason: "DOM/host globals are forbidden" },
  { re: /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|navigator|location|localStorage|sessionStorage|indexedDB)\b/, reason: "Network/browser storage APIs are forbidden" },
  { re: /\b(?:eval|Function|importScripts|require)\b/, reason: "Dynamic code loading is forbidden" },
  { re: /\bimport\s*\(/, reason: "Dynamic import() is forbidden" },
  { re: /^\s*(?:import|export)\s+/m, reason: "ES module import/export statements are not allowed" },
  { re: /(?:__proto__|prototype\s*\[|constructor\s*\()/, reason: "Prototype tampering is forbidden" },
  { re: /\b(?:setTimeout|setInterval|requestAnimationFrame|queueMicrotask)\b/, reason: "Timers/RAF are forbidden — animate deterministically from ctx.timeSec" },
  { re: /\bMath\s*\.\s*random\s*\(/, reason: "Math.random() is forbidden — use deterministic math" },
  { re: /\bwhile\s*\(\s*true\s*\)/, reason: "Unbounded while(true) loop is forbidden" },
];

export function checkTwoDSceneSafety(code: string): string[] {
  if (!code || code.trim().length < 30) {
    return ["2D scene code is empty or too short."];
  }
  if (code.length > 48_000) {
    return ["2D scene code exceeds maximum 48KB size limit."];
  }
  const stripped = stripCodeCommentsAndStrings(code);
  const errors: string[] = [];
  for (const rule of FORBIDDEN_2D_PATTERNS) {
    if (rule.re.test(stripped)) {
      errors.push(`Security/determinism violation: ${rule.reason}`);
    }
  }
  if (!/\bfunction\s+draw\b|\bconst\s+draw\s*=|\blet\s+draw\s*=/.test(stripped)) {
    errors.push("Missing required `draw(c, kit, ctx)` function.");
  }
  return errors;
}

export function compileTwoDScene(code: string): CompiledTwoDScene {
  const violations = checkTwoDSceneSafety(code);
  if (violations.length > 0) {
    throw new Error(violations.join(" | "));
  }

  const wrapped = `
    "use strict";
    ${code}
    if (typeof draw !== "function") {
      throw new Error("2D scene script must define a draw(c, kit, ctx) function.");
    }
    return { draw: draw };
  `;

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
  ) as CompiledTwoDScene;
}
