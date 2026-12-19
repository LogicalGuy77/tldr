import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { Beat, VerifiedCodeSpotlight, VideoPlan } from "@/lib/schema";
import { B1B, clamp01, easeOutCubic } from "../theme";
import { RoughAnnotation } from "./RoughAnnotation";

interface CodeLensOverlayProps {
  plan: VideoPlan;
  activeBeat: Beat;
  actLocalFrame: number;
  opacity: number;
}

export const CodeLensOverlay: React.FC<CodeLensOverlayProps> = ({
  plan,
  activeBeat,
  actLocalFrame,
  opacity,
}) => {
  const { fps } = useVideoConfig();
  const frame = useCurrentFrame();

  if (opacity <= 0.01) return null;

  const spotId =
    activeBeat.action.kind === "spotlight_code"
      ? activeBeat.action.spotlightId
      : plan.codeSpotlights[0]?.id;

  const spotlight: VerifiedCodeSpotlight | undefined =
    plan.codeSpotlights.find((s) => s.id === spotId) ?? plan.codeSpotlights[0];

  if (!spotlight) return null;

  const beatElapsed = Math.max(0, actLocalFrame - activeBeat.startFrame);
  const beatDuration = Math.max(activeBeat.endFrame - activeBeat.startFrame, 60);
  const windowSpring = spring({
    frame: beatElapsed,
    fps,
    config: { damping: 20, stiffness: 110 },
  });

  const beamProgress = easeOutCubic(clamp01((beatElapsed - 12) / 28));
  const typingProgress = clamp01(
    (beatElapsed - 16) / Math.min(beatDuration * 0.32, 115)
  );
  const roughArrowProgress = easeOutCubic(clamp01((beatElapsed - 34) / 34));
  const calloutCardSpring = spring({
    frame: Math.max(0, beatElapsed - 40),
    fps,
    config: { damping: 18, stiffness: 105 },
  });

  const calloutText =
    activeBeat.action.kind === "spotlight_code" && activeBeat.action.callout
      ? activeBeat.action.callout
      : spotlight.callout;

  const highlightStart =
    activeBeat.action.kind === "spotlight_code"
      ? activeBeat.action.highlightStart
      : spotlight.highlightStart;
  const highlightEnd =
    activeBeat.action.kind === "spotlight_code"
      ? activeBeat.action.highlightEnd
      : spotlight.highlightEnd;

  const firstHighlightIdx = Math.max(
    0,
    spotlight.lines.findIndex((l) => l.lineNumber >= highlightStart)
  );
  const lastHighlightIdx = Math.max(
    firstHighlightIdx,
    spotlight.lines.findIndex((l) => l.lineNumber >= highlightEnd)
  );
  const midRowIdx = (firstHighlightIdx + lastHighlightIdx) / 2;
  const rowHeightPx = 40;
  const codeTopOffsetY = 200;
  const arrowStartY = Math.min(760, Math.max(240, codeTopOffsetY + midRowIdx * rowHeightPx));

  const activeNode = plan.architecture.nodes.find((n) => n.id === spotlight.nodeId);
  const pulse = 0.55 + 0.45 * Math.sin(frame * 0.12);

  return (
    <AbsoluteFill
      style={{
        opacity,
        backgroundColor: "rgba(5, 8, 17, 0.76)",
        pointerEvents: "none",
      }}
    >
      {/* Frameless Editorial Code Stage (No tacky macOS traffic-light chrome!) */}
      <div
        style={{
          position: "absolute",
          left: 88,
          top: 96,
          width: 1180,
          borderRadius: 16,
          borderLeft: `2px solid rgba(88, 196, 221, 0.45)`,
          backgroundColor: "rgba(7, 11, 22, 0.90)",
          boxShadow: "0 28px 90px rgba(0, 0, 0, 0.72)",
          overflow: "hidden",
          transform: `scale(${0.95 + windowSpring * 0.05}) translateY(${(1 - windowSpring) * 20}px)`,
          opacity: windowSpring,
        }}
      >
        {/* Minimal Editorial File Header */}
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            justifyContent: "space-between",
            padding: "20px 30px 14px 30px",
            borderBottom: "1px solid rgba(51, 65, 85, 0.45)",
          }}
        >
          <div style={{ display: "flex", alignItems: "baseline", gap: 16 }}>
            <span
              style={{
                fontFamily: "var(--font-mono), monospace",
                fontSize: 19,
                color: B1B.cyan,
                fontWeight: 600,
              }}
            >
              {spotlight.filePath}
            </span>
            <span
              style={{
                fontFamily: "var(--font-mono), monospace",
                fontSize: 16,
                color: B1B.yellow,
                opacity: 0.9,
              }}
            >
              ƒ {spotlight.symbolName}()
            </span>
          </div>
          <span
            style={{
              fontFamily: "var(--font-mono), monospace",
              fontSize: 14,
              color: B1B.green,
              opacity: 0.85,
            }}
          >
            L{highlightStart}–L{highlightEnd}
          </span>
        </div>

        {/* Prefilled Context + Live Progressive Typing on Spotlighted Lines */}
        <div
          style={{
            padding: "18px 0 24px 0",
            fontFamily: "var(--font-mono), monospace",
            fontSize: 22,
            lineHeight: `${rowHeightPx}px`,
          }}
        >
          {(() => {
            const highlightedRows = spotlight.lines.filter(
              (l) => l.lineNumber >= highlightStart && l.lineNumber <= highlightEnd
            );
            const totalHighlightChars = Math.max(
              highlightedRows.reduce(
                (acc, l) =>
                  acc + l.tokens.reduce((s, t) => s + t.content.length, 0),
                0
              ),
              1
            );
            const charBudget = Math.floor(typingProgress * totalHighlightChars);
            let consumedChars = 0;

            return spotlight.lines.map((line, lineIdx) => {
              const isHighlighted =
                line.lineNumber >= highlightStart &&
                line.lineNumber <= highlightEnd;

              const lineCascade = clamp01((beatElapsed - lineIdx * 0.8) / 10);
              const rowOpacity =
                lineCascade *
                (isHighlighted
                  ? 1
                  : interpolate(beamProgress, [0, 1], [0.68, 0.25]));

              const lineLen = line.tokens.reduce(
                (s, t) => s + t.content.length,
                0
              );
              const visibleCharsForLine = isHighlighted
                ? Math.max(0, Math.min(lineLen, charBudget - consumedChars))
                : lineLen;
              const isCursorOnThisLine =
                isHighlighted &&
                typingProgress > 0.01 &&
                typingProgress < 0.99 &&
                charBudget >= consumedChars &&
                charBudget <= consumedChars + lineLen;

              if (isHighlighted) {
                consumedChars += lineLen;
              }

              let remaining = visibleCharsForLine;

              return (
                <div
                  key={line.lineNumber}
                  style={{
                    position: "relative",
                    display: "flex",
                    alignItems: "center",
                    padding: "0 30px",
                    opacity: rowOpacity,
                  }}
                >
                  {isHighlighted && (
                    <div
                      style={{
                        position: "absolute",
                        left: 0,
                        top: 0,
                        bottom: 0,
                        width: `${beamProgress * 100}%`,
                        background:
                          "linear-gradient(90deg, rgba(255, 255, 0, 0.14) 0%, rgba(255, 255, 0, 0.06) 75%, transparent 100%)",
                        borderLeft: `3.5px solid ${B1B.yellow}`,
                        pointerEvents: "none",
                      }}
                    />
                  )}

                  <span
                    style={{
                      width: 56,
                      marginRight: 24,
                      textAlign: "right",
                      color: isHighlighted ? B1B.yellow : "#475569",
                      fontSize: 16,
                      userSelect: "none",
                      flexShrink: 0,
                    }}
                  >
                    {line.lineNumber}
                  </span>

                  <span
                    style={{
                      whiteSpace: "pre",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      position: "relative",
                    }}
                  >
                    {line.tokens.map((tok, i) => {
                      if (!isHighlighted) {
                        return (
                          <span key={i} style={{ color: tok.color }}>
                            {tok.content}
                          </span>
                        );
                      }
                      if (remaining <= 0) return null;
                      const slice = tok.content.slice(0, remaining);
                      remaining -= slice.length;
                      return (
                        <span key={i} style={{ color: tok.color }}>
                          {slice}
                        </span>
                      );
                    })}
                    {isCursorOnThisLine && (
                      <span
                        style={{
                          display: "inline-block",
                          width: 10,
                          height: 25,
                          marginLeft: 2,
                          verticalAlign: "middle",
                          backgroundColor: B1B.yellow,
                          boxShadow: `0 0 12px ${B1B.yellow}`,
                        }}
                      />
                    )}
                  </span>
                </div>
              );
            });
          })()}
        </div>
      </div>

      {/* 3Blue1Brown Persistent Context: Docked 20% Architecture Minimap (Top-Right!) */}
      <div
        style={{
          position: "absolute",
          right: 76,
          top: 96,
          width: 430,
          padding: "16px 18px 12px 18px",
          borderRadius: 14,
          backgroundColor: "rgba(8, 13, 25, 0.84)",
          border: "1px solid rgba(88, 196, 221, 0.25)",
          opacity: windowSpring,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 8,
            fontFamily: "var(--font-mono), monospace",
            fontSize: 12,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: B1B.muted,
          }}
        >
          <span>WHERE WE ARE IN THE SYSTEM</span>
          <span style={{ color: B1B.yellow }}>{activeNode?.label}</span>
        </div>
        <svg viewBox="0 0 1920 1080" style={{ width: "100%", height: 175 }}>
          {plan.architecture.edges.map((e, i) => {
            const pts = e.points;
            if (!pts || pts.length < 2) return null;
            const d = pts
              .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x} ${p.y}`)
              .join(" ");
            return (
              <path
                key={`mini-${e.id}-${i}`}
                d={d}
                fill="none"
                stroke="#475569"
                strokeWidth={7}
                opacity={0.45}
              />
            );
          })}
          {plan.architecture.nodes.map((n) => {
            if (!n.layout) return null;
            const isHere = n.id === spotlight.nodeId;
            return (
              <g key={`mini-n-${n.id}`}>
                {isHere && (
                  <rect
                    x={n.layout.x - n.layout.width / 2 - 22}
                    y={n.layout.y - n.layout.height / 2 - 22}
                    width={n.layout.width + 44}
                    height={n.layout.height + 44}
                    rx={28}
                    fill="none"
                    stroke={B1B.yellow}
                    strokeWidth={14}
                    opacity={pulse * 0.75}
                  />
                )}
                <rect
                  x={n.layout.x - n.layout.width / 2}
                  y={n.layout.y - n.layout.height / 2}
                  width={n.layout.width}
                  height={n.layout.height}
                  rx={18}
                  fill={isHere ? "rgba(255, 255, 0, 0.28)" : "rgba(15, 23, 42, 0.9)"}
                  stroke={isHere ? B1B.yellow : "#64748B"}
                  strokeWidth={isHere ? 14 : 6}
                />
              </g>
            );
          })}
        </svg>
      </div>

      {/* Hand-Sketched RoughJS Chalk Curved Arrow from Highlighted Code -> Teacher Note */}
      <div
        style={{
          position: "absolute",
          left: 1255,
          top: Math.min(Math.max(arrowStartY - 85, 300), 540),
        }}
      >
        <RoughAnnotation
          kind="curve_arrow"
          width={158}
          height={145}
          color={B1B.yellow}
          progress={roughArrowProgress}
          strokeWidth={3.2}
          seed={77 + firstHighlightIdx}
        />
      </div>

      {/* Frameless Editorial Teacher Annotation (Right Side, below Minimap) */}
      <div
        style={{
          position: "absolute",
          right: 76,
          top: 375,
          width: 430,
          padding: "24px 26px",
          borderLeft: `3px solid ${B1B.yellow}`,
          backgroundColor: "rgba(10, 15, 28, 0.72)",
          borderRadius: "0 14px 14px 0",
          transform: `translateX(${(1 - calloutCardSpring) * 26}px)`,
          opacity: calloutCardSpring,
        }}
      >
        <div
          style={{
            fontFamily: "var(--font-mono), monospace",
            fontSize: 13,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            color: B1B.yellow,
            marginBottom: 12,
            fontWeight: 700,
          }}
        >
          WHY THESE LINES MATTER
        </div>
        <div
          style={{
            fontFamily: "var(--font-serif), Georgia, serif",
            fontSize: 33,
            lineHeight: 1.38,
            color: B1B.white,
          }}
        >
          {calloutText}
        </div>
        <RoughAnnotation
          kind="underline"
          width={240}
          height={16}
          color={B1B.yellow}
          progress={roughArrowProgress}
          seed={191}
          strokeWidth={2}
          style={{ marginTop: 14, opacity: 0.7 }}
        />
      </div>
    </AbsoluteFill>
  );
};
