import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { VideoPlan } from "@/lib/schema";
import { B1B, easeOutCubic } from "../theme";

interface HookSceneProps {
  plan: VideoPlan;
  opacity: number;
  actLocalFrame: number;
}

export const HookScene: React.FC<HookSceneProps> = ({
  plan,
  opacity,
  actLocalFrame,
}) => {
  const { fps } = useVideoConfig();
  const frame = useCurrentFrame();

  if (opacity <= 0.01) return null;

  const badgeSpring = spring({
    frame: actLocalFrame,
    fps,
    config: { damping: 18, stiffness: 120 },
  });

  const titleSpring = spring({
    frame: Math.max(0, actLocalFrame - 10),
    fps,
    config: { damping: 20, stiffness: 100 },
  });

  // Hairline sweep across center (Remocn hairline-open inspired)
  const hairlineProgress = easeOutCubic(Math.min(1, Math.max(0, (actLocalFrame - 20) / 36)));

  const questionSpring = spring({
    frame: Math.max(0, actLocalFrame - 34),
    fps,
    config: { damping: 22, stiffness: 90 },
  });

  const metaOpacity = interpolate(actLocalFrame, [45, 70], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const formattedStars =
    plan.repo.stars >= 1000
      ? `${(plan.repo.stars / 1000).toFixed(1)}k`
      : String(plan.repo.stars);

  // Subtle word-by-word reveal for the hook question
  const questionWords = plan.hookQuestion.split(/\s+/);

  return (
    <AbsoluteFill
      style={{
        opacity,
        justifyContent: "center",
        alignItems: "center",
        padding: "0 140px",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          maxWidth: 1420,
        }}
      >
        {/* Top Architectural Pattern Pill */}
        <div
          style={{
            transform: `translateY(${(1 - badgeSpring) * 18}px)`,
            opacity: badgeSpring,
            display: "inline-flex",
            alignItems: "center",
            gap: 12,
            padding: "10px 24px",
            borderRadius: 999,
            border: `1.5px solid rgba(240, 172, 95, 0.45)`,
            backgroundColor: "rgba(240, 172, 95, 0.10)",
            marginBottom: 28,
          }}
        >
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: "50%",
              backgroundColor: B1B.gold,
              boxShadow: `0 0 12px ${B1B.gold}`,
            }}
          />
          <span
            style={{
              fontFamily: "var(--font-mono), monospace",
              fontSize: 20,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: B1B.gold,
              fontWeight: 600,
            }}
          >
            {plan.repo.architecturePattern}
          </span>
        </div>

        {/* Repository Title (Classic 3Blue1Brown Serif Lockup) */}
        <div
          style={{
            transform: `translateY(${(1 - titleSpring) * 26}px) scale(${0.96 + titleSpring * 0.04})`,
            opacity: titleSpring,
            filter: `blur(${(1 - titleSpring) * 8}px)`,
            display: "flex",
            alignItems: "baseline",
            gap: 14,
            flexWrap: "wrap",
            justifyContent: "center",
          }}
        >
          <span
            style={{
              fontFamily: "var(--font-serif), Georgia, serif",
              fontSize: 54,
              color: B1B.muted,
              fontWeight: 400,
            }}
          >
            {plan.repo.owner} /
          </span>
          <span
            style={{
              fontFamily: "var(--font-serif), Georgia, serif",
              fontSize: 96,
              color: B1B.white,
              fontWeight: 600,
              letterSpacing: "-0.02em",
              textShadow: "0 0 42px rgba(88, 196, 221, 0.25)",
            }}
          >
            {plan.repo.name}
          </span>
        </div>

        {/* Glowing Horizontal Hairline Rule */}
        <div
          style={{
            marginTop: 26,
            marginBottom: 34,
            height: 2,
            width: `${hairlineProgress * 640}px`,
            background: `linear-gradient(90deg, transparent, ${B1B.cyan}, ${B1B.yellow}, ${B1B.cyan}, transparent)`,
            boxShadow: `0 0 16px ${B1B.cyan}`,
          }}
        />

        {/* Intuition Hook Question */}
        <div
          style={{
            opacity: questionSpring,
            transform: `translateY(${(1 - questionSpring) * 20}px)`,
            fontFamily: "var(--font-serif), Georgia, serif",
            fontSize: 48,
            lineHeight: 1.32,
            fontStyle: "italic",
            color: "#E2E8F0",
            maxWidth: 1220,
          }}
        >
          {questionWords.map((word, idx) => {
            const wordStart = 32 + idx * 3;
            const wOpacity = interpolate(actLocalFrame, [wordStart, wordStart + 14], [0.15, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            return (
              <span
                key={idx}
                style={{
                  opacity: wOpacity,
                  display: "inline-block",
                  marginRight: 13,
                }}
              >
                {word}
              </span>
            );
          })}
        </div>

        {/* Grounded Repo DNA Pills */}
        <div
          style={{
            marginTop: 46,
            opacity: metaOpacity,
            display: "flex",
            alignItems: "center",
            gap: 20,
            fontFamily: "var(--font-mono), monospace",
            fontSize: 19,
            color: B1B.muted,
          }}
        >
          <span
            style={{
              padding: "8px 18px",
              borderRadius: 10,
              border: "1px solid rgba(88,196,221,0.3)",
              backgroundColor: "rgba(11,17,32,0.8)",
              color: B1B.cyan,
            }}
          >
            {plan.repo.language}
          </span>
          <span
            style={{
              padding: "8px 18px",
              borderRadius: 10,
              border: "1px solid rgba(148,163,184,0.25)",
              backgroundColor: "rgba(11,17,32,0.8)",
            }}
          >
            ★ {formattedStars} stars
          </span>
          <span
            style={{
              padding: "8px 18px",
              borderRadius: 10,
              border: "1px solid rgba(131,193,103,0.35)",
              backgroundColor: "rgba(11,17,32,0.8)",
              color: B1B.green,
            }}
          >
            {plan.architecture.nodes.length} Core Modules · {plan.requestHops.length} Request Hops
          </span>
          <span
            style={{
              padding: "8px 18px",
              borderRadius: 10,
              border: "1px solid rgba(88,196,221,0.25)",
              backgroundColor: "rgba(11,17,32,0.8)",
              opacity: 0.85 + 0.15 * Math.sin(frame * 0.08),
            }}
          >
            ⚡ {plan.telemetry.overallTokPerSec} tok/s Fireworks
          </span>
        </div>
      </div>
    </AbsoluteFill>
  );
};
