import React from "react";
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { Act, VideoPlan } from "@/lib/schema";
import { B1B, clamp01 } from "../theme";

interface KineticCaptionsProps {
  plan: VideoPlan;
  activeAct: Act;
  activeActIndex: number;
  actLocalFrame: number;
  showCaptions: boolean;
}

const ACT_LABELS: Record<Act["type"], string> = {
  hook: "Why It Matters",
  insight: "CS Basics",
  architecture: "Architecture",
  request_flow: "Request Flow",
  code_lens: "Live Code",
  recap: "Takeaways",
};

export const KineticCaptions: React.FC<KineticCaptionsProps> = ({
  plan,
  activeAct,
  activeActIndex,
  actLocalFrame,
  showCaptions,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Locate active caption cue at current global frame
  const activeCue = plan.captions.find(
    (c) => frame >= c.startFrame && frame <= c.endFrame
  );

  // Word-level spoken progress using real Phase 2 wordTimings when available
  const currentActSec = actLocalFrame / fps;
  const activeCueWords = activeCue ? activeCue.text.split(/\s+/).filter(Boolean) : [];
  const cueDuration = activeCue ? Math.max(activeCue.endFrame - activeCue.startFrame, 1) : 1;
  const cueProgress = activeCue ? clamp01((frame - activeCue.startFrame) / cueDuration) : 0;

  // Match words against real wordTimings inside the active act if present
  const actWordTimings = activeAct.wordTimings ?? [];
  const hasRealWordTimings = actWordTimings.length > 0 && activeCue !== undefined;

  let activeWordIndex = Math.floor(cueProgress * activeCueWords.length);
  if (hasRealWordTimings && activeCue) {
    const cueStartSec = (activeCue.startFrame - activeAct.startFrame) / fps;
    const cueEndSec = (activeCue.endFrame - activeAct.startFrame) / fps;
    const windowWords = actWordTimings.filter(
      (w) => w.startSec >= cueStartSec - 0.08 && w.startSec <= cueEndSec + 0.08
    );
    if (windowWords.length > 0) {
      let matched = 0;
      for (let i = 0; i < windowWords.length; i++) {
        if (currentActSec >= windowWords[i].startSec - 0.03) {
          matched = i;
        }
      }
      activeWordIndex = Math.min(matched, Math.max(activeCueWords.length - 1, 0));
    }
  }

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {/* Top Cinema Chapter Progress HUD */}
      <div
        style={{
          position: "absolute",
          top: 26,
          left: 44,
          right: 44,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 24,
        }}
      >
        {/* Left Repo Badge */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "8px 16px",
            borderRadius: 10,
            backgroundColor: "rgba(8, 13, 25, 0.82)",
            border: "1px solid rgba(88, 196, 221, 0.25)",
          }}
        >
          <span
            style={{
              width: 9,
              height: 9,
              borderRadius: "50%",
              backgroundColor: B1B.cyan,
              boxShadow: `0 0 8px ${B1B.cyan}`,
            }}
          />
          <span
            style={{
              fontFamily: "var(--font-mono), monospace",
              fontSize: 15,
              color: B1B.white,
              fontWeight: 600,
            }}
          >
            {plan.repo.owner}/{plan.repo.name}
          </span>
        </div>

        {/* Center 6-Act Chapter Progress Pills */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "6px 10px",
            borderRadius: 12,
            backgroundColor: "rgba(8, 13, 25, 0.82)",
            border: "1px solid rgba(51, 65, 85, 0.65)",
          }}
        >
          {plan.acts.map((act, idx) => {
            const isPast = idx < activeActIndex;
            const isActive = idx === activeActIndex;
            const pct = isPast
              ? 100
              : isActive
              ? clamp01(actLocalFrame / Math.max(act.durationInFrames, 1)) * 100
              : 0;

            return (
              <div
                key={act.id}
                style={{
                  position: "relative",
                  overflow: "hidden",
                  padding: "6px 14px",
                  borderRadius: 8,
                  backgroundColor: isActive
                    ? "rgba(88, 196, 221, 0.14)"
                    : "rgba(15, 23, 42, 0.65)",
                  border: isActive
                    ? `1px solid rgba(88, 196, 221, 0.65)`
                    : "1px solid transparent",
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    left: 0,
                    bottom: 0,
                    height: 2.5,
                    width: `${pct}%`,
                    backgroundColor: isActive ? B1B.yellow : B1B.cyan,
                  }}
                />
                <span
                  style={{
                    fontFamily: "var(--font-mono), monospace",
                    fontSize: 13,
                    fontWeight: isActive ? 700 : 500,
                    color: isActive ? B1B.white : isPast ? B1B.cyan : "#64748B",
                  }}
                >
                  {idx + 1}. {ACT_LABELS[act.type]}
                </span>
              </div>
            );
          })}
        </div>

        {/* Right Fireworks Nexus Telemetry Pill */}
        <div
          style={{
            padding: "8px 14px",
            borderRadius: 10,
            backgroundColor: "rgba(8, 13, 25, 0.82)",
            border: "1px solid rgba(240, 172, 95, 0.3)",
            fontFamily: "var(--font-mono), monospace",
            fontSize: 14,
            color: B1B.gold,
          }}
        >
          ⚡ CodePlane · {plan.telemetry.overallTokPerSec} tok/s
        </div>
      </div>

      {/* Act 6 Takeaways Strip (comfortably above 2-line bottom captions) */}
      {activeAct.type === "recap" && plan.takeaways.length > 0 && (
        <div
          style={{
            position: "absolute",
            bottom: 184,
            left: 96,
            right: 96,
            display: "grid",
            gridTemplateColumns: `repeat(${Math.min(plan.takeaways.length, 3)}, 1fr)`,
            gap: 20,
          }}
        >
          {plan.takeaways.slice(0, 3).map((item, idx) => {
            const cardSpring = spring({
              frame: Math.max(0, actLocalFrame - 10 - idx * 14),
              fps,
              config: { damping: 18, stiffness: 110 },
            });
            return (
              <div
                key={idx}
                style={{
                  padding: "14px 20px",
                  borderRadius: 14,
                  backgroundColor: "rgba(8, 13, 25, 0.94)",
                  border: "1px solid rgba(88, 196, 221, 0.42)",
                  opacity: cardSpring,
                  transform: `translateY(${(1 - cardSpring) * 20}px)`,
                }}
              >
                <div
                  style={{
                    fontFamily: "var(--font-mono), monospace",
                    fontSize: 13,
                    color: B1B.cyan,
                    marginBottom: 6,
                    fontWeight: 700,
                  }}
                >
                  TAKEAWAY 0{idx + 1}
                </div>
                <div
                  style={{
                    fontFamily: "var(--font-sans), system-ui, sans-serif",
                    fontSize: 18,
                    lineHeight: 1.4,
                    color: B1B.white,
                  }}
                >
                  {item}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Bottom Broadcast Word-Synced Captions (clear of player scrub bar) */}
      {showCaptions && activeCue && (
        <div
          style={{
            position: "absolute",
            bottom: 64,
            left: "50%",
            transform: "translateX(-50%)",
            maxWidth: 1460,
            padding: "14px 32px",
            borderRadius: 14,
            backgroundColor: "rgba(5, 8, 17, 0.90)",
            border: "1px solid rgba(88, 196, 221, 0.28)",
            boxShadow: "0 12px 40px rgba(0, 0, 0, 0.7)",
            textAlign: "center",
          }}
        >
          <span
            style={{
              fontFamily: "var(--font-sans), system-ui, sans-serif",
              fontSize: 28,
              lineHeight: 1.38,
              fontWeight: 500,
              letterSpacing: "-0.01em",
            }}
          >
            {activeCueWords.map((word, idx) => {
              const isSpoken = idx < activeWordIndex;
              const isCurrent = idx === activeWordIndex;
              return (
                <span
                  key={idx}
                  style={{
                    display: "inline-block",
                    marginRight: 9,
                    color: isCurrent
                      ? B1B.yellow
                      : isSpoken
                      ? B1B.white
                      : "rgba(226, 232, 240, 0.72)",
                    textShadow: isCurrent
                      ? "0 0 18px rgba(255, 255, 0, 0.38)"
                      : "none",
                    transform: isCurrent ? "scale(1.04)" : "scale(1)",
                  }}
                >
                  {word}
                </span>
              );
            })}
          </span>
        </div>
      )}
    </AbsoluteFill>
  );
};
