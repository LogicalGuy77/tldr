import React from "react";
import { AbsoluteFill } from "remotion";

/**
 * Ultra-subtle editorial film grain & soft optical vignette.
 * Eliminates the flat "sterile HTML dashboard" look at zero render-speed cost.
 */
export const FilmGrain: React.FC = () => {
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <svg
        width="100%"
        height="100%"
        style={{
          position: "absolute",
          inset: 0,
          opacity: 0.032,
          mixBlendMode: "overlay",
        }}
      >
        <filter id="codeplaneFilmGrain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.78"
            numOctaves={3}
            stitchTiles="stitch"
          />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#codeplaneFilmGrain)" />
      </svg>
    </AbsoluteFill>
  );
};
