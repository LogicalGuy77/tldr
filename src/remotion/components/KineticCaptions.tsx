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

export const KineticCaptions: React.FC<KineticCaptionsProps> = ({
  plan,
  activeAct,
  activeActIndex,
  actLocalFrame,
  showCaptions,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const globalPct = clamp01(frame / Math.max(durationInFrames, 1)) * 100;

  // Locate active caption cue at current global frame
  const activeCue = plan.captions.find(
    (c) => frame >= c.startFrame && frame <= c.endFrame
  );

  // Word-level spoken progress using real Phase 2 wordTimings when available
  const currentActSec = actLocalFrame / fps;
  const activeCueWords = activeCue
    ? activeCue.text.split(/\s+/).filter(Boolean)
    : [];
  const cueDuration = activeCue
    ? Math.max(activeCue.endFrame - activeCue.startFrame, 1)
    : 1;
  const cueProgress = activeCue
    ? clamp01((frame - activeCue.startFrame) / cueDuration)
    : 0;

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

  const chapterNum = String(activeActIndex + 1).padStart(2, "0");

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {/* Whisper-Thin Top Cinema Progress Hairline (Zero Dashboard Chrome!) */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 3,
          backgroundColor: "rgba(148, 163, 184, 0.12)",
        }}
      >
        <div
          style={{
            height: "100%",
            width: `${globalPct}%`,
            background: `linear-gradient(90deg, ${B1B.cyan}, ${B1B.yellow})`,
            boxShadow: `0 0 12px ${B1B.cyan}`,
          }}
        />
      </div>

      {/* Minimal Documentary Chapter Watermark (Top-Left, 55% Opacity, Frameless) */}
      <div
        style={{
          position: "absolute",
          top: 26,
          left: 48,
          display: "flex",
          alignItems: "baseline",
          gap: 12,
          opacity: 0.62,
        }}
      >
        <span
          style={{
            fontFamily: "var(--font-mono), monospace",
            fontSize: 14,
            color: B1B.cyan,
            letterSpacing: "0.1em",
          }}
        >
          {chapterNum} / {String(plan.acts.length).padStart(2, "0")}
        </span>
        <span
          style={{
            fontFamily: "var(--font-serif), Georgia, serif",
            fontSize: 20,
            color: "#E2E8F0",
            fontStyle: "italic",
          }}
        >
          {activeAct.title}
        </span>
      </div>

      {/* Final Chapter Takeaways Strip (Only when legacy fallback React Recap is active) */}
      {activeAct.type === "recap" &&
        !activeAct.manimVideoUrl &&
        !activeAct.threeSceneCode &&
        !activeAct.twoDSceneCode &&
        plan.takeaways.length > 0 && (
        <div
          style={{
            position: "absolute",
            bottom: 184,
            left: 104,
            right: 104,
            display: "grid",
            gridTemplateColumns: `repeat(${Math.min(plan.takeaways.length, 3)}, 1fr)`,
            gap: 28,
          }}
        >
          {plan.takeaways.slice(0, 3).map((item, idx) => {
            const cardSpring = spring({
              frame: Math.max(0, actLocalFrame - 10 - idx * 16),
              fps,
              config: { damping: 18, stiffness: 105 },
            });
            return (
              <div
                key={idx}
                style={{
                  padding: "18px 22px",
                  borderRadius: 12,
                  backgroundColor: "rgba(6, 9, 18, 0.88)",
                  borderTop: `2px solid ${[B1B.cyan, B1B.gold, B1B.green][idx % 3]}`,
                  opacity: cardSpring,
                  transform: `translateY(${(1 - cardSpring) * 20}px)`,
                }}
              >
                <div
                  style={{
                    fontFamily: "var(--font-mono), monospace",
                    fontSize: 13,
                    color: [B1B.cyan, B1B.gold, B1B.green][idx % 3],
                    marginBottom: 6,
                    fontWeight: 700,
                    letterSpacing: "0.1em",
                  }}
                >
                  0{idx + 1}
                </div>
                <div
                  style={{
                    fontFamily: "var(--font-serif), Georgia, serif",
                    fontSize: 23,
                    lineHeight: 1.38,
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

      {/* Clean Editorial Broadcast Captions (Clear Above Player Bar) */}
      {showCaptions && activeCue && (
        <div
          style={{
            position: "absolute",
            bottom: 58,
            left: "50%",
            transform: "translateX(-50%)",
            maxWidth: 1460,
            padding: "12px 28px",
            borderRadius: 12,
            backgroundColor: "rgba(4, 6, 13, 0.78)",
            textAlign: "center",
          }}
        >
          <span
            style={{
              fontFamily: "var(--font-sans), system-ui, sans-serif",
              fontSize: 28,
              lineHeight: 1.4,
              fontWeight: 500,
              letterSpacing: "-0.01em",
              textShadow: "0 2px 14px rgba(0, 0, 0, 0.9)",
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
                      ? "0 0 18px rgba(255, 255, 0, 0.35)"
                      : "0 2px 10px rgba(0, 0, 0, 0.85)",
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
