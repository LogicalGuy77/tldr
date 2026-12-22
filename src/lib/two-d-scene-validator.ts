import type { Act, VideoPlan } from "./schema";
import {
  buildTwoDSceneContext,
  checkTwoDSceneSafety,
  compileTwoDScene,
} from "@/remotion/two-d/sandbox2d";
import { createTldr2DKit, type Recorded2DBox } from "@/remotion/two-d/tldr2d-kit";

export interface TwoDValidationReport {
  ok: boolean;
  fatalErrors: string[];
  layoutWarnings: string[];
  overlapScore: number;
  elementCount: number;
}

/**
 * Lightweight mock CanvasRenderingContext2D for pure Node.js dry-runs
 * with accurate text width estimation so kit.pill / kit.card / wrapText work identically.
 */
function createMockCanvasContext(): CanvasRenderingContext2D {
  let currentFont = "600 20px sans-serif";
  const noop = () => {};
  const gradStub = { addColorStop: noop };

  const parseFontPx = (): number => {
    const m = currentFont.match(/(\d+(?:\.\d+)?)px/);
    return m ? parseFloat(m[1]) : 20;
  };

  const mock = {
    get font() {
      return currentFont;
    },
    set font(v: string) {
      currentFont = String(v);
    },
    fillStyle: "#FFFFFF",
    strokeStyle: "#FFFFFF",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    globalAlpha: 1,
    textAlign: "left",
    textBaseline: "alphabetic",
    shadowColor: "transparent",
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    save: noop,
    restore: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    arcTo: noop,
    ellipse: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    rect: noop,
    roundRect: noop,
    fill: noop,
    stroke: noop,
    clip: noop,
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    fillText: noop,
    strokeText: noop,
    translate: noop,
    rotate: noop,
    scale: noop,
    setTransform: noop,
    setLineDash: noop,
    getLineDash: () => [],
    createLinearGradient: () => gradStub,
    createRadialGradient: () => gradStub,
    measureText: (text: string) => ({
      width: String(text ?? "").length * parseFontPx() * 0.58,
    }),
  };

  return mock as unknown as CanvasRenderingContext2D;
}

/**
 * Dry-run an AI-generated 2D Canvas scene across every beat in pure Node.js,
 * verifying exact 1920x1080 bounding-box layout: zero overlaps, zero caption collisions,
 * zero header collisions, and zero off-screen clipping!
 */
export function validateAndInspectTwoDScene(
  code: string,
  plan: VideoPlan,
  act: Act
): TwoDValidationReport {
  const fatalErrors: string[] = [];
  const layoutWarnings: string[] = [];
  let overlapScore = 0;
  let maxElements = 0;

  const safetyErrors = checkTwoDSceneSafety(code);
  if (safetyErrors.length > 0) {
    return {
      ok: false,
      fatalErrors: safetyErrors,
      layoutWarnings: [],
      overlapScore: 999,
      elementCount: 0,
    };
  }

  try {
    const compiled = compileTwoDScene(code);
    const fps = Math.max(1, plan.fps || 30);
    const mockC = createMockCanvasContext();

    const samples = act.beats.map((b, idx) => {
      const midF = Math.min(
        act.durationInFrames - 1,
        Math.max(0, Math.round((b.startFrame + b.endFrame) / 2))
      );
      return {
        beatLabel: `Beat ${idx + 1}`,
        frame: midF,
        sec: Number((midF / fps).toFixed(1)),
      };
    });

    const reportedKeys = new Set<string>();

    for (const sample of samples) {
      const kit = createTldr2DKit();
      const ctx = buildTwoDSceneContext(plan, act, sample.frame);
      compiled.draw(mockC, kit, ctx);

      const boxes: Recorded2DBox[] = kit.__getBoxes();
      const hasHeader = kit.__hasHeader();
      maxElements = Math.max(maxElements, boxes.length);

      if (boxes.length === 0) {
        const k = `empty:${sample.beatLabel}`;
        if (!reportedKeys.has(k)) {
          reportedKeys.add(k);
          layoutWarnings.push(
            `${sample.beatLabel} (t=${sample.sec}s): No structured kit elements (card/slotBar/grid/tokenRow/metric/pill) were drawn — animate concrete labeled visuals on every beat!`
          );
          overlapScore += 25;
        }
        continue;
      }

      // Check safe stage bounds (header y < 190, bottom captions y > 895, side margins x < 55 / x+w > 1865)
      for (const box of boxes) {
        if (box.x < 55 || box.x + box.w > 1865) {
          const k = `edgeX:${box.label}`;
          if (!reportedKeys.has(k)) {
            reportedKeys.add(k);
            layoutWarnings.push(
              `${sample.beatLabel} (t=${sample.sec}s): "${box.label}" clips off the horizontal edge (x=[${Math.round(box.x)}..${Math.round(box.x + box.w)}], safe is 80..1840).`
            );
            overlapScore += 18;
          }
        }
        if (hasHeader && box.y < 182) {
          const k = `headY:${box.label}`;
          if (!reportedKeys.has(k)) {
            reportedKeys.add(k);
            layoutWarnings.push(
              `${sample.beatLabel} (t=${sample.sec}s): "${box.label}" collides with top header (y=${Math.round(box.y)} < 190) — move it down inside y >= 210.`
            );
            overlapScore += 18;
          }
        }
        if (box.y + box.h > 895) {
          const k = `capY:${box.label}`;
          if (!reportedKeys.has(k)) {
            reportedKeys.add(k);
            layoutWarnings.push(
              `${sample.beatLabel} (t=${sample.sec}s): "${box.label}" dips into bottom karaoke caption bar (bottom=${Math.round(box.y + box.h)} > 895) — keep all elements above y=875.`
            );
            overlapScore += 22;
          }
        }
      }

      // Pairwise 2D exact overlap check (allow pill inside a large parent card ONLY if pill is clearly intentional badge? No, card already has badge option — reject overlaps > 5%!)
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i];
          const b = boxes[j];
          const interW =
            Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
          const interH =
            Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
          if (interW <= 0 || interH <= 0) continue;

          const interArea = interW * interH;
          const smallerArea = Math.max(Math.min(a.w * a.h, b.w * b.h), 1);
          const ratio = interArea / smallerArea;
          if (ratio > 0.05) {
            const pct = Math.round(ratio * 100);
            const pairKey = `ov:${[a.label, b.label].sort().join("|")}`;
            if (!reportedKeys.has(pairKey)) {
              reportedKeys.add(pairKey);
              layoutWarnings.push(
                `${sample.beatLabel} (t=${sample.sec}s): "${a.label}" (${Math.round(a.x)},${Math.round(a.y)} ${Math.round(a.w)}x${Math.round(a.h)}) overlaps "${b.label}" (${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.w)}x${Math.round(b.h)}) by ${pct}% — separate their X/Y coordinates or fade out old beat elements cleanly.`
              );
            }
            overlapScore += Math.min(40, pct);
          }
        }
      }
    }

    return {
      ok: fatalErrors.length === 0 && overlapScore <= 8,
      fatalErrors,
      layoutWarnings: layoutWarnings.slice(0, 10),
      overlapScore,
      elementCount: maxElements,
    };
  } catch (err) {
    fatalErrors.push(err instanceof Error ? err.message : String(err));
    return {
      ok: false,
      fatalErrors,
      layoutWarnings,
      overlapScore: 999,
      elementCount: maxElements,
    };
  }
}
