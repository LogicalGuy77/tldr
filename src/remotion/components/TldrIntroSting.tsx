import { evolvePath } from "@remotion/paths";
import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { B1B, clamp01, easeOutCubic } from "../theme";
import { ThreeDIntroCanvas } from "./ThreeDIntroCanvas";

interface TldrIntroStingProps {
  repoFullName: string;
}

export const INTRO_STING_SEC = 2.0;

export const TldrIntroSting: React.FC<TldrIntroStingProps> = ({ repoFullName }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const fadeOut = interpolate(
    frame,
    [Math.max(durationInFrames - Math.round(fps * 0.35), 1), durationInFrames],
    [1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  const logoSpring = spring({
    frame,
    fps,
    config: { damping: 18, stiffness: 110 },
  });
  // Keep frame 0 crisp as a poster thumbnail when paused at 0:00
  const logoOpacity = Math.max(0.88, logoSpring);
  const ringProgress = Math.max(0.32, easeOutCubic(clamp01(frame / Math.round(fps * 0.85))));
  const underlineProgress = Math.max(0.45, easeOutCubic(clamp01((frame - 6) / Math.round(fps * 0.55))));
  const repoOpacity = Math.max(0.55, interpolate(frame, [10, 28], [0.55, 0.82], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  }));

  const letterSpacingEm = interpolate(logoSpring, [0, 1], [0.46, 0.24]);
  const ringRotateDeg = interpolate(frame, [0, durationInFrames], [-22, 14]);

  // Geometric circular iris paths around center (960, 500)
  const outerCircleD = "M 960 315 A 185 185 0 1 1 959.9 315 Z";
  const innerCircleD = "M 960 340 A 160 160 0 1 0 960.1 340 Z";
  const outerEvolved = evolvePath(ringProgress, outerCircleD);
  const innerEvolved = evolvePath(clamp01((ringProgress - 0.12) / 0.88), innerCircleD);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#050811",
        opacity: fadeOut,
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      {/* Real-time 3D WebGL Sculptural Intro Stage (@remotion/three) */}
      <ThreeDIntroCanvas />

      {/* Subtle Radial Text-Contrast Backdrop Behind Lockup */}
      <div
        style={{
          position: "absolute",
          width: 760,
          height: 520,
          borderRadius: "50%",
          background:
            "radial-gradient(circle, rgba(5, 8, 17, 0.72) 0%, rgba(5, 8, 17, 0.36) 44%, rgba(5, 8, 17, 0) 74%)",
          transform: `scale(${0.86 + logoSpring * 0.16})`,
        }}
      />

      {/* Precision Self-Drawing Geometric Iris Hairlines (Harmonized with 3D Gyro Rings) */}
      <svg
        width={1920}
        height={1080}
        viewBox="0 0 1920 1080"
        style={{ position: "absolute", inset: 0 }}
      >
        <g transform={`rotate(${ringRotateDeg} 960 500)`}>
          <path
            d={outerCircleD}
            fill="none"
            stroke={B1B.cyan}
            strokeWidth={1.2}
            strokeOpacity={0.28}
            strokeDasharray={outerEvolved.strokeDasharray}
            strokeDashoffset={outerEvolved.strokeDashoffset}
          />
          <path
            d={innerCircleD}
            fill="none"
            stroke={B1B.yellow}
            strokeWidth={1.0}
            strokeOpacity={0.22}
            strokeDasharray={innerEvolved.strokeDasharray}
            strokeDashoffset={innerEvolved.strokeDashoffset}
          />
        </g>

        {/* Horizontal Editorial Hairline Accent */}
        <line
          x1={960 - 150 * underlineProgress}
          y1={566}
          x2={960 + 150 * underlineProgress}
          y2={566}
          stroke={B1B.cyan}
          strokeWidth={1.8}
          strokeOpacity={0.82}
        />
      </svg>

      {/* Center Small-Caps Brand Lockup */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          transform: `translateY(${(1 - logoSpring) * 10 - 28}px) scale(${0.95 + logoSpring * 0.05})`,
          opacity: logoOpacity,
        }}
      >
        <div
          style={{
            fontFamily: "var(--font-serif), Georgia, serif",
            fontSize: 132,
            fontWeight: 600,
            textTransform: "lowercase",
            letterSpacing: `${letterSpacingEm}em`,
            paddingLeft: `${letterSpacingEm}em`,
            lineHeight: 1,
            color: "#FFFFFF",
          }}
        >
          <span
            style={{
              background: "linear-gradient(180deg, #FFFFFF 20%, #BAE6FD 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
            }}
          >
            tldr
          </span>
          <span style={{ color: B1B.cyan }}>;</span>
        </div>

        <div
          style={{
            marginTop: 42,
            fontFamily: "var(--font-mono), monospace",
            fontSize: 20,
            letterSpacing: "0.14em",
            color: "#94A3B8",
            opacity: repoOpacity,
          }}
        >
          {repoFullName}
        </div>
      </div>
    </AbsoluteFill>
  );
};
