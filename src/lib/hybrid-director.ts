import type { Act, VideoPlan, VisualMode } from "./schema";
import { generateThreeSceneForAct } from "./three-director";
import { generateTwoDSceneForAct } from "./two-d-director";

function getVisualConcurrency(): number {
  const raw = parseInt(process.env.VISUAL_SCENE_CONCURRENCY?.trim() || "3", 10);
  if (Number.isNaN(raw) || raw < 1) return 2;
  return Math.min(raw, 4);
}

/**
 * Determine the clearest visual medium for each chapter if the Director omitted visualMode,
 * and enforce clarity guardrails (architecture/request_flow -> crisp 2D architecture,
 * code_lens -> crisp full-screen 2D Shiki code, max 2 chapters in 3D showcase).
 */
export function resolveActVisualModes(acts: Act[]): VisualMode[] {
  let threeCount = 0;

  return acts.map((act) => {
    // Hard clarity anchors: architecture, request_flow, and code_lens are ALWAYS clearest in crisp 2D!
    if (act.type === "architecture" || act.type === "request_flow") {
      return "2d_architecture";
    }
    if (act.type === "code_lens") {
      return "2d_code";
    }

    if (act.visualMode === "2d_architecture") return "2d_architecture";
    if (act.visualMode === "2d_code") return "2d_code";

    if (act.visualMode === "3d_showcase" && threeCount < 2) {
      threeCount += 1;
      return "3d_showcase";
    }

    // Default to crystal-clear 2D editorial motion graphics!
    return "2d_motion";
  });
}

/**
 * Hybrid 2D + 3D Visual Synthesizer:
 * - "2d_motion" chapters -> AI-directed crisp 1920x1080 2D vector motion graphics (overlap-verified!)
 * - "3d_showcase" chapters -> Focused, high-clarity AI 3D Three.js showcase (overlap-verified!)
 * - "2d_architecture" & "2d_code" -> Instant crisp 2D architecture graph / Shiki code walkthrough!
 */
export async function synthesizeHybridVisualsForPlan(
  plan: VideoPlan,
  onStatus?: (msg: string) => void
): Promise<VideoPlan> {
  const resolvedModes = resolveActVisualModes(plan.acts);
  const updatedActs: Act[] = plan.acts.map((act, idx) => ({
    ...act,
    visualMode: resolvedModes[idx],
  }));

  // Only "2d_motion" and "3d_showcase" chapters require custom LLM scene synthesis
  const tasks = updatedActs
    .map((act, idx) => ({ act, idx, mode: resolvedModes[idx] }))
    .filter((t) => t.mode === "2d_motion" || t.mode === "3d_showcase");

  const concurrency = getVisualConcurrency();
  let cursor = 0;

  const worker = async () => {
    while (cursor < tasks.length) {
      const item = tasks[cursor++];
      if (item.mode === "3d_showcase") {
        const threeCode = await generateThreeSceneForAct(
          plan,
          item.act,
          item.idx,
          onStatus
        );
        updatedActs[item.idx] = {
          ...updatedActs[item.idx],
          visualMode: "3d_showcase",
          threeSceneCode: threeCode,
          twoDSceneCode: undefined,
        };
      } else {
        const twoDCode = await generateTwoDSceneForAct(
          plan,
          item.act,
          item.idx,
          onStatus
        );
        updatedActs[item.idx] = {
          ...updatedActs[item.idx],
          visualMode: "2d_motion",
          twoDSceneCode: twoDCode,
          threeSceneCode: undefined,
        };
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, tasks.length) }, worker)
  );

  return {
    ...plan,
    acts: updatedActs,
  };
}
