import React from "react";
import { AbsoluteFill, spring, useVideoConfig } from "remotion";
import type { Act, Beat, UseCaseItem, VideoPlan } from "@/lib/schema";
import { B1B, clamp01, easeOutCubic } from "../theme";
import { RoughAnnotation } from "./RoughAnnotation";

interface UseCasesSceneProps {
  plan: VideoPlan;
  act: Act;
  activeBeat: Beat;
  actLocalFrame: number;
  opacity: number;
}

function renderUseCaseGlyph(kind: UseCaseItem["iconKind"], color: string) {
  switch (kind) {
    case "chat":
      return (
        <svg width={44} height={44} viewBox="0 0 44 44" fill="none">
          <path
            d="M8 12C8 9.8 9.8 8 12 8H32C34.2 8 36 9.8 36 12V26C36 28.2 34.2 30 32 30H18L10 36V30H12C9.8 30 8 28.2 8 26V12Z"
            stroke={color}
            strokeWidth={2.2}
            strokeLinejoin="round"
          />
          <circle cx={16} cy={19} r={2} fill={color} />
          <circle cx={22} cy={19} r={2} fill={color} />
          <circle cx={28} cy={19} r={2} fill={color} />
        </svg>
      );
    case "batch":
      return (
        <svg width={44} height={44} viewBox="0 0 44 44" fill="none">
          <rect x={8} y={10} width={28} height={7} rx={2} stroke={color} strokeWidth={2.2} />
          <rect x={8} y={20} width={28} height={7} rx={2} stroke={color} strokeWidth={2.2} />
          <rect x={8} y={30} width={20} height={6} rx={2} stroke={color} strokeWidth={2.2} />
        </svg>
      );
    case "agent":
      return (
        <svg width={44} height={44} viewBox="0 0 44 44" fill="none">
          <circle cx={22} cy={14} r={6} stroke={color} strokeWidth={2.2} />
          <circle cx={11} cy={32} r={4.5} stroke={color} strokeWidth={2.2} />
          <circle cx={33} cy={32} r={4.5} stroke={color} strokeWidth={2.2} />
          <path d="M18 19L13 28M26 19L31 28M15.5 32H28.5" stroke={color} strokeWidth={2} />
        </svg>
      );
    case "realtime":
      return (
        <svg width={44} height={44} viewBox="0 0 44 44" fill="none">
          <path
            d="M24 6L11 24H21L19 38L33 20H23L24 6Z"
            stroke={color}
            strokeWidth={2.2}
            strokeLinejoin="round"
          />
        </svg>
      );
    case "data":
      return (
        <svg width={44} height={44} viewBox="0 0 44 44" fill="none">
          <ellipse cx={22} cy={12} rx={13} ry={5} stroke={color} strokeWidth={2.2} />
          <path d="M9 12V32C9 34.8 14.8 37 22 37C29.2 37 35 34.8 35 32V12" stroke={color} strokeWidth={2.2} />
          <path d="M9 22C9 24.8 14.8 27 22 27C29.2 27 35 24.8 35 22" stroke={color} strokeWidth={2.2} />
        </svg>
      );
    case "api":
    default:
      return (
        <svg width={44} height={44} viewBox="0 0 44 44" fill="none">
          <path d="M16 14L8 22L16 30" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
          <path d="M28 14L36 22L28 30" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
          <path d="M25 10L19 34" stroke={color} strokeWidth={2.2} strokeLinecap="round" />
        </svg>
      );
  }
}

export const UseCasesScene: React.FC<UseCasesSceneProps> = ({
  plan,
  act,
  activeBeat,
  actLocalFrame,
  opacity,
}) => {
  const { fps } = useVideoConfig();
  if (opacity <= 0.01) return null;

  const items = plan.useCases ?? [];
  if (items.length === 0) return null;

  const activeBeatIdx = Math.max(
    0,
    act.beats.findIndex((b) => b.id === activeBeat.id)
  );
  const focusedIndex =
    activeBeat.action.kind === "show_use_cases"
      ? activeBeat.action.highlightIndex
      : Math.min(activeBeatIdx, items.length - 1);

  const headerSpring = spring({
    frame: actLocalFrame,
    fps,
    config: { damping: 20, stiffness: 110 },
  });

  const palette = [B1B.cyan, B1B.gold, B1B.green];

  return (
    <AbsoluteFill
      style={{
        opacity,
        justifyContent: "center",
        alignItems: "center",
        padding: "70px 110px 150px 110px",
        pointerEvents: "none",
      }}
    >
      <div style={{ width: "100%", maxWidth: 1660 }}>
        {/* Clean Editorial Header */}
        <div
          style={{
            textAlign: "center",
            marginBottom: 56,
            opacity: headerSpring,
            transform: `translateY(${(1 - headerSpring) * 18}px)`,
          }}
        >
          <div
            style={{
              fontFamily: "var(--font-mono), monospace",
              fontSize: 15,
              letterSpacing: "0.18em",
              textTransform: "uppercase",
              color: B1B.cyan,
              marginBottom: 14,
              opacity: 0.85,
            }}
          >
            WHERE IT SHINES IN PRODUCTION
          </div>
          <div
            style={{
              fontFamily: "var(--font-serif), Georgia, serif",
              fontSize: 60,
              color: B1B.white,
              fontWeight: 500,
              letterSpacing: "-0.015em",
            }}
          >
            Real-World Use Cases
          </div>
        </div>

        {/* 3 Minimal Editorial Pillars (No Heavy Dashboard Card Borders) */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${Math.min(items.length, 3)}, 1fr)`,
            gap: 48,
            alignItems: "stretch",
          }}
        >
          {items.slice(0, 3).map((uc, idx) => {
            const accent = palette[idx % palette.length];
            const isFocused = idx === focusedIndex;
            const isRevealed = idx <= focusedIndex;
            const beatForCard = act.beats[idx] ?? act.beats[0];
            const localSinceReveal = Math.max(
              0,
              actLocalFrame - (beatForCard?.startFrame ?? idx * 30)
            );
            const cardSpring = spring({
              frame: isRevealed ? localSinceReveal : 0,
              fps,
              config: { damping: 18, stiffness: 95 },
            });
            const underlineProg = isFocused
              ? easeOutCubic(clamp01((localSinceReveal - 14) / 36))
              : isRevealed
              ? 1
              : 0;

            return (
              <div
                key={uc.id}
                style={{
                  position: "relative",
                  padding: "36px 34px",
                  borderRadius: 20,
                  backgroundColor: isFocused
                    ? "rgba(15, 23, 42, 0.72)"
                    : "rgba(10, 14, 24, 0.38)",
                  borderTop: `2.5px solid ${isFocused ? accent : "rgba(148,163,184,0.16)"}`,
                  boxShadow: isFocused
                    ? `0 24px 64px rgba(0, 0, 0, 0.55), 0 0 42px ${accent}1A`
                    : "none",
                  opacity: isRevealed ? (isFocused ? 1 : 0.44) * cardSpring : 0.12,
                  transform: `translateY(${(1 - cardSpring) * 28}px) scale(${
                    isFocused ? 1.03 : 0.97
                  })`,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: 24,
                  }}
                >
                  {renderUseCaseGlyph(uc.iconKind, accent)}
                  <span
                    style={{
                      fontFamily: "var(--font-mono), monospace",
                      fontSize: 13,
                      letterSpacing: "0.08em",
                      textTransform: "uppercase",
                      color: B1B.muted,
                    }}
                  >
                    0{idx + 1} · {uc.audience}
                  </span>
                </div>

                <div
                  style={{
                    fontFamily: "var(--font-serif), Georgia, serif",
                    fontSize: 36,
                    lineHeight: 1.2,
                    color: B1B.white,
                    fontWeight: 600,
                    marginBottom: 16,
                  }}
                >
                  {uc.title}
                </div>

                <p
                  style={{
                    fontFamily: "var(--font-sans), system-ui, sans-serif",
                    fontSize: 22,
                    lineHeight: 1.5,
                    color: "#CBD5E1",
                    minHeight: 112,
                  }}
                >
                  {uc.scenario}
                </p>

                {/* Hand-Sketched RoughJS Chalk Impact Underline */}
                <div style={{ marginTop: 24, display: "inline-block" }}>
                  <div
                    style={{
                      fontFamily: "var(--font-mono), monospace",
                      fontSize: 19,
                      fontWeight: 700,
                      color: accent,
                    }}
                  >
                    {uc.impactMetric}
                  </div>
                  <RoughAnnotation
                    kind="underline"
                    width={Math.min(Math.max(uc.impactMetric.length * 12, 160), 340)}
                    height={16}
                    color={accent}
                    progress={underlineProg}
                    seed={100 + idx * 17}
                    strokeWidth={2.5}
                    style={{ marginTop: -2 }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};
