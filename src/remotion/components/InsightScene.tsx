import React from "react";
import { AbsoluteFill, spring, useVideoConfig } from "remotion";
import type { VideoPlan } from "@/lib/schema";
import { B1B, clamp01, easeOutCubic } from "../theme";

interface InsightSceneProps {
  plan: VideoPlan;
  actLocalFrame: number;
  opacity: number;
}

export const InsightScene: React.FC<InsightSceneProps> = ({
  plan,
  actLocalFrame,
  opacity,
}) => {
  const { fps } = useVideoConfig();

  if (opacity <= 0.01) return null;

  const headerSpring = spring({
    frame: actLocalFrame,
    fps,
    config: { damping: 18, stiffness: 110 },
  });

  const leftSpring = spring({
    frame: Math.max(0, actLocalFrame - 14),
    fps,
    config: { damping: 18, stiffness: 100 },
  });

  const dividerProgress = easeOutCubic(clamp01((actLocalFrame - 24) / 28));

  const rightSpring = spring({
    frame: Math.max(0, actLocalFrame - 34),
    fps,
    config: { damping: 18, stiffness: 100 },
  });

  const { insight } = plan;

  return (
    <AbsoluteFill
      style={{
        opacity,
        backgroundColor: "rgba(5, 8, 17, 0.68)",
        justifyContent: "center",
        alignItems: "center",
        padding: "80px 120px 150px 120px",
        pointerEvents: "none",
      }}
    >
      <div style={{ width: "100%", maxWidth: 1620 }}>
        {/* Header */}
        <div
          style={{
            textAlign: "center",
            marginBottom: 46,
            opacity: headerSpring,
            transform: `translateY(${(1 - headerSpring) * 20}px)`,
          }}
        >
          <div
            style={{
              fontFamily: "var(--font-mono), monospace",
              fontSize: 16,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: B1B.gold,
              marginBottom: 10,
            }}
          >
            Architectural Design Insight
          </div>
          <div
            style={{
              fontFamily: "var(--font-serif), Georgia, serif",
              fontSize: 56,
              color: B1B.white,
              fontWeight: 600,
            }}
          >
            {insight.title}
          </div>
          <div
            style={{
              fontFamily: "var(--font-serif), Georgia, serif",
              fontSize: 28,
              fontStyle: "italic",
              color: B1B.muted,
              marginTop: 8,
            }}
          >
            {insight.subtitle}
          </div>
        </div>

        {/* Split Comparison Cards */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 4px 1fr",
            gap: 44,
            alignItems: "stretch",
          }}
        >
          {/* Left: Naive Bottleneck (Coral #FC6255) */}
          <div
            style={{
              borderRadius: 22,
              padding: "36px 40px",
              backgroundColor: "rgba(18, 13, 22, 0.9)",
              border: "1.5px solid rgba(252, 98, 85, 0.42)",
              opacity: leftSpring,
              transform: `translateX(${(1 - leftSpring) * -36}px)`,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                marginBottom: 24,
              }}
            >
              <span
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  backgroundColor: "rgba(252, 98, 85, 0.16)",
                  color: B1B.coral,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 20,
                  fontWeight: 700,
                }}
              >
                ✕
              </span>
              <span
                style={{
                  fontFamily: "var(--font-serif), Georgia, serif",
                  fontSize: 34,
                  color: B1B.coral,
                  fontWeight: 600,
                }}
              >
                {insight.leftTitle}
              </span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              {insight.leftPoints.map((pt, idx) => {
                const ptSpring = spring({
                  frame: Math.max(0, actLocalFrame - 22 - idx * 10),
                  fps,
                  config: { damping: 20, stiffness: 120 },
                });
                return (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      gap: 16,
                      alignItems: "flex-start",
                      opacity: ptSpring,
                      transform: `translateY(${(1 - ptSpring) * 14}px)`,
                    }}
                  >
                    <span
                      style={{
                        color: B1B.coral,
                        fontSize: 22,
                        lineHeight: 1.4,
                      }}
                    >
                      •
                    </span>
                    <span
                      style={{
                        fontFamily: "var(--font-sans), system-ui, sans-serif",
                        fontSize: 24,
                        lineHeight: 1.45,
                        color: "#CBD5E1",
                      }}
                    >
                      {pt}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Center Self-Drawing Golden Divider */}
          <div style={{ display: "flex", justifyContent: "center" }}>
            <div
              style={{
                width: 3,
                height: `${dividerProgress * 100}%`,
                background: `linear-gradient(180deg, transparent, ${B1B.gold}, ${B1B.cyan}, transparent)`,
                borderRadius: 2,
              }}
            />
          </div>

          {/* Right: Winning Architecture (3b1b Green #83C167) */}
          <div
            style={{
              borderRadius: 22,
              padding: "36px 40px",
              backgroundColor: "rgba(10, 22, 24, 0.92)",
              border: "1.5px solid rgba(131, 193, 103, 0.55)",
              boxShadow: "0 0 60px rgba(131, 193, 103, 0.12)",
              opacity: rightSpring,
              transform: `translateX(${(1 - rightSpring) * 36}px)`,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                marginBottom: 24,
              }}
            >
              <span
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  backgroundColor: "rgba(131, 193, 103, 0.18)",
                  color: B1B.green,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 20,
                  fontWeight: 700,
                }}
              >
                ✓
              </span>
              <span
                style={{
                  fontFamily: "var(--font-serif), Georgia, serif",
                  fontSize: 34,
                  color: B1B.green,
                  fontWeight: 600,
                }}
              >
                {insight.rightTitle}
              </span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              {insight.rightPoints.map((pt, idx) => {
                const ptSpring = spring({
                  frame: Math.max(0, actLocalFrame - 42 - idx * 10),
                  fps,
                  config: { damping: 20, stiffness: 120 },
                });
                return (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      gap: 16,
                      alignItems: "flex-start",
                      opacity: ptSpring,
                      transform: `translateY(${(1 - ptSpring) * 14}px)`,
                    }}
                  >
                    <span
                      style={{
                        color: B1B.green,
                        fontSize: 22,
                        lineHeight: 1.4,
                      }}
                    >
                      ✦
                    </span>
                    <span
                      style={{
                        fontFamily: "var(--font-sans), system-ui, sans-serif",
                        fontSize: 24,
                        lineHeight: 1.45,
                        color: B1B.white,
                      }}
                    >
                      {pt}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
