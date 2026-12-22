import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { B1B, type CameraState } from "../theme";

interface NumberPlaneProps {
  camera: CameraState;
  showFourierRibbon?: number; // 0..1 opacity during Act 1 Hook
  gridOpacityScale?: number; // Softly dim flat 2D grid when 3D perspective stage is active
}

// Deterministic seeded particles (never Math.random() inside Remotion!)
const AMBIENT_MOTES = Array.from({ length: 28 }, (_, i) => {
  const s1 = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
  const s2 = Math.sin(i * 78.233 + 1.618) * 24634.6345;
  const frac1 = s1 - Math.floor(s1);
  const frac2 = s2 - Math.floor(s2);
  return {
    id: i,
    x: frac1 * 1920,
    y: frac2 * 1080,
    r: 1.5 + (i % 3) * 1.1,
    speedX: ((i % 2 === 0 ? 1 : -1) * (0.14 + (i % 5) * 0.05)),
    speedY: -0.08 - (i % 4) * 0.04,
    color: i % 5 === 0 ? B1B.gold : i % 3 === 0 ? B1B.cyan : "#94A3B8",
    baseOpacity: 0.14 + (i % 4) * 0.06,
  };
});

export const NumberPlane: React.FC<NumberPlaneProps> = ({
  camera,
  showFourierRibbon = 0,
  gridOpacityScale = 1,
}) => {
  const frame = useCurrentFrame();

  // Parallax grid motion (0.32x camera movement creates lush spatial depth)
  const parallaxX = (960 - camera.cx) * 0.32;
  const parallaxY = (540 - camera.cy) * 0.32;
  const parallaxScale = 1 + (camera.zoom - 1) * 0.32;

  // Build gentle harmonic wave path along bottom during Hook
  let fourierPath = "";
  if (showFourierRibbon > 0.01) {
    const pts: string[] = [];
    const phase = frame * 0.032;
    for (let x = 140; x <= 1780; x += 18) {
      const nx = (x - 140) / 1640;
      const env = Math.sin(nx * Math.PI);
      const y =
        870 +
        env *
          (22 * Math.sin(nx * Math.PI * 4 + phase) +
            10 * Math.sin(nx * Math.PI * 10 - phase * 1.4) +
            5 * Math.sin(nx * Math.PI * 18 + phase * 0.8));
      pts.push(`${x === 140 ? "M" : "L"} ${x} ${y.toFixed(1)}`);
    }
    fourierPath = pts.join(" ");
  }

  return (
    <AbsoluteFill style={{ backgroundColor: B1B.bg, overflow: "hidden" }}>
      {/* Soft radial ambient glow */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(ellipse 75% 65% at 50% 42%, rgba(35, 107, 142, 0.22) 0%, rgba(11, 17, 32, 0.35) 55%, rgba(5, 8, 17, 0.96) 100%)",
        }}
      />

      {/* Parallax Mathematical Coordinate Plane */}
      <svg
        width={1920}
        height={1080}
        viewBox="0 0 1920 1080"
        style={{
          position: "absolute",
          inset: 0,
          opacity: gridOpacityScale,
          transform: `translate(${parallaxX}px, ${parallaxY}px) scale(${parallaxScale})`,
          transformOrigin: "960px 540px",
        }}
      >
        <defs>
          <pattern
            id="minorGrid"
            width="48"
            height="48"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 48 0 L 0 0 0 48"
              fill="none"
              stroke={B1B.cyan}
              strokeOpacity="0.055"
              strokeWidth="1"
            />
          </pattern>
          <pattern
            id="majorGrid"
            width="192"
            height="192"
            patternUnits="userSpaceOnUse"
          >
            <rect width="192" height="192" fill="url(#minorGrid)" />
            <path
              d="M 192 0 L 0 0 0 192"
              fill="none"
              stroke={B1B.cyan}
              strokeOpacity="0.13"
              strokeWidth="1.25"
            />
          </pattern>
        </defs>

        <rect x="-480" y="-270" width="2880" height="1620" fill="url(#majorGrid)" />

        {/* Subtle Cartesian Center Axes */}
        <line
          x1="-480"
          y1="540"
          x2="2400"
          y2="540"
          stroke={B1B.cyan}
          strokeOpacity="0.16"
          strokeWidth="1.5"
        />
        <line
          x1="960"
          y1="-270"
          x2="960"
          y2="1350"
          stroke={B1B.cyan}
          strokeOpacity="0.16"
          strokeWidth="1.5"
        />

        {/* Subtle tick marks along horizontal axis */}
        {Array.from({ length: 11 }, (_, idx) => {
          const x = 960 + (idx - 5) * 192;
          return (
            <line
              key={idx}
              x1={x}
              y1="533"
              x2={x}
              y2="547"
              stroke={B1B.cyan}
              strokeOpacity="0.28"
              strokeWidth="1.5"
            />
          );
        })}
      </svg>

      {/* Subtle Ambient Dust Particles */}
      <svg
        width={1920}
        height={1080}
        viewBox="0 0 1920 1080"
        style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
      >
        {AMBIENT_MOTES.map((m) => {
          const x = ((m.x + frame * m.speedX) % 1920 + 1920) % 1920;
          const y = ((m.y + frame * m.speedY) % 1080 + 1080) % 1080;
          const pulse = 0.65 + 0.35 * Math.sin(frame * 0.04 + m.id);
          return (
            <circle
              key={m.id}
              cx={x}
              cy={y}
              r={m.r}
              fill={m.color}
              opacity={m.baseOpacity * pulse}
            />
          );
        })}

        {/* Animated Fourier Harmonic Wave during Hook */}
        {showFourierRibbon > 0.01 && fourierPath && (
          <g opacity={showFourierRibbon * 0.5}>
            <path
              d={fourierPath}
              fill="none"
              stroke={B1B.cyan}
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <path
              d={fourierPath}
              fill="none"
              stroke={B1B.cyan}
              strokeWidth="9"
              strokeOpacity="0.18"
              strokeLinecap="round"
            />
          </g>
        )}
      </svg>

      {/* Cinematic edge vignette */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          background:
            "radial-gradient(circle at 50% 50%, transparent 58%, rgba(2, 4, 10, 0.72) 100%)",
        }}
      />
    </AbsoluteFill>
  );
};
