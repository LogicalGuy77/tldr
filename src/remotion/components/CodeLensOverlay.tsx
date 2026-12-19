import React from "react";
import { AbsoluteFill, interpolate, spring, useVideoConfig } from "remotion";
import type { Beat, VerifiedCodeSpotlight, VideoPlan } from "@/lib/schema";
import { B1B, clamp01, easeOutCubic } from "../theme";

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
    config: { damping: 18, stiffness: 120 },
  });

  // Yellow focus beam sweeps smoothly across lines after card lands
  const beamProgress = easeOutCubic(clamp01((beatElapsed - 12) / 28));
  // Progressive character-by-character typing reveal for the highlighted key lines (~2s so viewer has ample reading time!)
  const typingProgress = clamp01((beatElapsed - 16) / Math.min(beatDuration * 0.32, 115));
  const calloutArrowProgress = easeOutCubic(clamp01((beatElapsed - 36) / 30));
  const calloutCardSpring = spring({
    frame: Math.max(0, beatElapsed - 42),
    fps,
    config: { damping: 18, stiffness: 110 },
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

  // Locate vertical anchor center of the highlighted code rows for the curved SVG arrow
  const firstHighlightIdx = Math.max(
    0,
    spotlight.lines.findIndex((l) => l.lineNumber >= highlightStart)
  );
  const lastHighlightIdx = Math.max(
    firstHighlightIdx,
    spotlight.lines.findIndex((l) => l.lineNumber >= highlightEnd)
  );
  const midRowIdx = (firstHighlightIdx + lastHighlightIdx) / 2;
  const rowHeightPx = 38;
  const codeTopOffsetY = 232;
  const arrowStartY = Math.min(790, Math.max(260, codeTopOffsetY + midRowIdx * rowHeightPx));

  // Curved SVG arrow from code block right edge (x=1270) to callout card left edge (x=1395)
  const arrowPath = `M 1255 ${arrowStartY} C 1315 ${arrowStartY}, 1320 465, 1392 465`;
  const arrowLen = 280;

  return (
    <AbsoluteFill
      style={{
        opacity,
        backgroundColor: "rgba(5, 8, 17, 0.52)",
        pointerEvents: "none",
      }}
    >
      {/* Main Frosted 3b1b Code Window (Left/Center-Left 1160px) */}
      <div
        style={{
          position: "absolute",
          left: 96,
          top: 132,
          width: 1170,
          borderRadius: 20,
          border: "1.5px solid rgba(88, 196, 221, 0.42)",
          backgroundColor: "rgba(8, 13, 25, 0.96)",
          boxShadow:
            "0 28px 90px rgba(0, 0, 0, 0.78), 0 0 60px rgba(88, 196, 221, 0.14)",
          overflow: "hidden",
          transform: `scale(${0.92 + windowSpring * 0.08}) translateY(${(1 - windowSpring) * 28}px)`,
          opacity: windowSpring,
        }}
      >
        {/* Minimal Editor Header Bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "16px 26px",
            borderBottom: "1px solid rgba(51, 65, 85, 0.7)",
            backgroundColor: "rgba(15, 23, 42, 0.85)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{ display: "flex", gap: 8 }}>
              <span style={{ width: 12, height: 12, borderRadius: "50%", backgroundColor: "#FC6255" }} />
              <span style={{ width: 12, height: 12, borderRadius: "50%", backgroundColor: "#F0AC5F" }} />
              <span style={{ width: 12, height: 12, borderRadius: "50%", backgroundColor: "#83C167" }} />
            </div>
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
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span
              style={{
                padding: "4px 12px",
                borderRadius: 8,
                backgroundColor: "rgba(255, 255, 0, 0.12)",
                border: "1px solid rgba(255, 255, 0, 0.35)",
                color: B1B.yellow,
                fontFamily: "var(--font-mono), monospace",
                fontSize: 15,
                fontWeight: 600,
              }}
            >
              ƒ {spotlight.symbolName}
            </span>
            <span
              style={{
                padding: "4px 10px",
                borderRadius: 8,
                backgroundColor: "rgba(131, 193, 103, 0.14)",
                color: B1B.green,
                fontFamily: "var(--font-mono), monospace",
                fontSize: 13,
              }}
            >
              VERIFIED · L{highlightStart}–L{highlightEnd}
            </span>
          </div>
        </div>

        {/* Synchronous Pre-Tokenized Shiki Code Rows (Prefilled context + Live Typing on key lines!) */}
        <div
          style={{
            padding: "20px 0",
            fontFamily: "var(--font-mono), monospace",
            fontSize: 21,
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

              const lineCascade = clamp01((beatElapsed - lineIdx * 0.9) / 10);
              const rowOpacity =
                lineCascade *
                (isHighlighted
                  ? 1
                  : interpolate(beamProgress, [0, 1], [0.75, 0.28]));

              const lineLen = line.tokens.reduce((s, t) => s + t.content.length, 0);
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
                    padding: "0 28px",
                    opacity: rowOpacity,
                  }}
                >
                  {/* Glowing 3Blue1Brown Yellow Spotlight Beam */}
                  {isHighlighted && (
                    <div
                      style={{
                        position: "absolute",
                        left: 0,
                        top: 0,
                        bottom: 0,
                        width: `${beamProgress * 100}%`,
                        background:
                          "linear-gradient(90deg, rgba(255, 255, 0, 0.16) 0%, rgba(255, 255, 0, 0.08) 80%, transparent 100%)",
                        borderLeft: `4px solid ${B1B.yellow}`,
                        pointerEvents: "none",
                      }}
                    />
                  )}

                  <span
                    style={{
                      width: 58,
                      marginRight: 24,
                      textAlign: "right",
                      color: isHighlighted ? B1B.yellow : "#64748B",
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
                          height: 24,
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

      {/* Hand-Drawn Style Curved SVG Callout Arrow */}
      <svg
        width={1920}
        height={1080}
        viewBox="0 0 1920 1080"
        style={{ position: "absolute", inset: 0 }}
      >
        <defs>
          <marker
            id="calloutArrowYellow"
            viewBox="0 0 12 12"
            refX="9"
            refY="6"
            markerWidth="8"
            markerHeight="8"
            orient="auto"
          >
            <path d="M 1 1.5 L 11 6 L 1 10.5 z" fill={B1B.yellow} />
          </marker>
        </defs>
        <path
          d={arrowPath}
          fill="none"
          stroke={B1B.yellow}
          strokeWidth={3.5}
          strokeLinecap="round"
          strokeDasharray={arrowLen}
          strokeDashoffset={arrowLen * (1 - calloutArrowProgress)}
          markerEnd={calloutArrowProgress > 0.85 ? "url(#calloutArrowYellow)" : undefined}
        />
        <circle
          cx={1255}
          cy={arrowStartY}
          r={6 * calloutArrowProgress}
          fill={B1B.yellow}
        />
      </svg>

      {/* Right-Side Insight Callout Card */}
      <div
        style={{
          position: "absolute",
          left: 1405,
          top: 340,
          width: 425,
          padding: "28px 30px",
          borderRadius: 18,
          backgroundColor: "rgba(11, 17, 32, 0.96)",
          border: `1.5px solid rgba(255, 255, 0, 0.55)`,
          boxShadow: "0 20px 60px rgba(0, 0, 0, 0.65), 0 0 36px rgba(255, 255, 0, 0.12)",
          transform: `translateX(${(1 - calloutCardSpring) * 32}px)`,
          opacity: calloutCardSpring,
        }}
      >
        <div
          style={{
            fontFamily: "var(--font-mono), monospace",
            fontSize: 14,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: B1B.yellow,
            marginBottom: 14,
            fontWeight: 700,
          }}
        >
          ✦ Key Implementation Detail
        </div>
        <div
          style={{
            fontFamily: "var(--font-serif), Georgia, serif",
            fontSize: 31,
            lineHeight: 1.35,
            color: B1B.white,
          }}
        >
          {calloutText}
        </div>
        <div
          style={{
            marginTop: 22,
            paddingTop: 16,
            borderTop: "1px solid rgba(148, 163, 184, 0.2)",
            fontFamily: "var(--font-mono), monospace",
            fontSize: 15,
            color: B1B.cyan,
          }}
        >
          {spotlight.symbolName}() · lines {highlightStart}–{highlightEnd}
        </div>
      </div>
    </AbsoluteFill>
  );
};
