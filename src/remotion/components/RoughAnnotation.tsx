import React, { useMemo } from "react";
import { evolvePath } from "@remotion/paths";
import rough from "roughjs";

interface RoughPathsProps {
  kind: "underline" | "ellipse" | "curve_arrow" | "bracket";
  width: number;
  height: number;
  color: string;
  progress: number; // 0..1
  strokeWidth?: number;
  seed?: number;
  style?: React.CSSProperties;
}

const generator = rough.generator();

function extractDrawablePaths(
  drawable: ReturnType<typeof generator.line>
): string[] {
  const pathsInfo = generator.toPaths(drawable);
  return pathsInfo.map((p) => p.d).filter(Boolean);
}

/**
 * Deterministic, headless-safe hand-sketched chalk/blackboard annotations
 * built with roughjs + @remotion/paths evolvePath().
 */
export const RoughAnnotation: React.FC<RoughPathsProps> = ({
  kind,
  width,
  height,
  color,
  progress,
  strokeWidth = 2.6,
  seed = 42,
  style,
}) => {
  const pathStrings = useMemo(() => {
    const opts = {
      seed,
      roughness: 1.45,
      bowing: 1.6,
      stroke: color,
      strokeWidth,
      disableMultiStroke: false,
    };

    if (kind === "underline") {
      const y = height * 0.55;
      const d = generator.curve(
        [
          [6, y + 3],
          [width * 0.35, y - 3],
          [width * 0.72, y + 2],
          [width - 6, y - 2],
        ],
        opts
      );
      return extractDrawablePaths(d);
    }

    if (kind === "ellipse") {
      const d = generator.ellipse(
        width / 2,
        height / 2,
        Math.max(width - 14, 20),
        Math.max(height - 14, 20),
        opts
      );
      return extractDrawablePaths(d);
    }

    if (kind === "bracket") {
      const d = generator.linearPath(
        [
          [width - 6, 8],
          [10, 12],
          [10, height - 12],
          [width - 6, height - 8],
        ],
        opts
      );
      return extractDrawablePaths(d);
    }

    // curve_arrow from left-mid to right-mid
    const curve = generator.curve(
      [
        [8, height * 0.72],
        [width * 0.45, height * 0.18],
        [width - 16, height * 0.34],
      ],
      opts
    );
    const head1 = generator.line(
      width - 16,
      height * 0.34,
      width - 30,
      height * 0.22,
      opts
    );
    const head2 = generator.line(
      width - 16,
      height * 0.34,
      width - 28,
      height * 0.48,
      opts
    );
    return [
      ...extractDrawablePaths(curve),
      ...extractDrawablePaths(head1),
      ...extractDrawablePaths(head2),
    ];
  }, [kind, width, height, color, strokeWidth, seed]);

  const clamped = Math.max(0, Math.min(1, progress));
  if (clamped <= 0.005) return null;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{ overflow: "visible", pointerEvents: "none", ...style }}
    >
      {pathStrings.map((d, idx) => {
        // Stagger multi-stroke roughjs passes slightly so it feels hand-drawn
        const localP = Math.max(0, Math.min(1, clamped * 1.18 - idx * 0.12));
        if (localP <= 0.005) return null;
        let strokeDasharray: string | undefined;
        let strokeDashoffset: number | undefined;
        try {
          const evolved = evolvePath(localP, d);
          strokeDasharray = evolved.strokeDasharray;
          strokeDashoffset = evolved.strokeDashoffset;
        } catch {
          // Graceful fallback if path is degenerate
        }
        return (
          <path
            key={idx}
            d={d}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={strokeDasharray}
            strokeDashoffset={strokeDashoffset}
            opacity={idx === 0 ? 0.95 : 0.65}
          />
        );
      })}
    </svg>
  );
};
