import { ImageResponse } from "next/og";

export const runtime = "nodejs";
export const alt = "tldr; — Understand any GitHub repo in one animated video";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#fdf7ee",
          color: "#2a1a2e",
          padding: "54px 64px",
          fontFamily: "sans-serif",
          position: "relative",
        }}
      >
        {/* Top Row: Brand + Tag */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "baseline", fontSize: 48, fontWeight: 800 }}>
            <span>tldr</span>
            <span style={{ color: "#ff48b0" }}>;</span>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              backgroundColor: "#ffe14d",
              border: "3px solid #2a1a2e",
              borderRadius: 999,
              padding: "10px 24px",
              fontSize: 20,
              fontWeight: 700,
              boxShadow: "4px 4px 0 #2a1a2e",
            }}
          >
            GITHUB → ANIMATED EXPLAINER
          </div>
        </div>

        {/* Center: Editorial Headline + Mini Cinema Stage Preview */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 44,
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              width: 600,
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                fontSize: 54,
                fontWeight: 800,
                lineHeight: 1.1,
                letterSpacing: "-0.03em",
              }}
            >
              <span>Understand any GitHub</span>
              <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 6 }}>
                <span>repo in</span>
                <span
                  style={{
                    backgroundColor: "#ff48b0",
                    color: "#ffffff",
                    padding: "2px 16px",
                    borderRadius: 10,
                  }}
                >
                  one video.
                </span>
              </div>
            </div>
            <div
              style={{
                marginTop: 22,
                fontSize: 23,
                color: "#5c4a60",
                lineHeight: 1.45,
              }}
            >
              First-principles 2D &amp; 3D animations, live request tracing,
              studio narration, and verified source code walkthroughs.
            </div>
          </div>

          {/* Mini Midnight-Navy Cinema Stage Card */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              width: 420,
              height: 295,
              backgroundColor: "#080d1a",
              border: "4px solid #2a1a2e",
              borderRadius: 24,
              padding: 26,
              boxShadow: "8px 8px 0 #ff48b0",
              color: "#f8fafc",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: 14,
                color: "#58c4dd",
                fontWeight: 700,
              }}
            >
              <span>01 / 06 · ARCHITECTURE</span>
              <span style={{ color: "#ffe14d" }}>HD 60FPS</span>
            </div>

            {/* Mini Architecture Nodes */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  padding: "12px 14px",
                  borderRadius: 12,
                  border: "2px solid #58c4dd",
                  backgroundColor: "#111c33",
                  width: 112,
                }}
              >
                <span style={{ fontSize: 11, color: "#58c4dd", fontWeight: 700 }}>API</span>
                <span style={{ fontSize: 15, fontWeight: 700, marginTop: 4 }}>Server</span>
              </div>
              <span style={{ color: "#ffff00", fontSize: 22, fontWeight: 800 }}>→</span>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  padding: "12px 14px",
                  borderRadius: 12,
                  border: "2px solid #ffff00",
                  backgroundColor: "#14223d",
                  width: 118,
                }}
              >
                <span style={{ fontSize: 11, color: "#ffff00", fontWeight: 700 }}>CORE</span>
                <span style={{ fontSize: 15, fontWeight: 700, marginTop: 4 }}>Engine</span>
              </div>
              <span style={{ color: "#58c4dd", fontSize: 22, fontWeight: 800 }}>→</span>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  padding: "12px 14px",
                  borderRadius: 12,
                  border: "2px solid #83c167",
                  backgroundColor: "#111c33",
                  width: 100,
                }}
              >
                <span style={{ fontSize: 11, color: "#83c167", fontWeight: 700 }}>EXEC</span>
                <span style={{ fontSize: 15, fontWeight: 700, marginTop: 4 }}>Worker</span>
              </div>
            </div>

            {/* Bottom Play Pill */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                backgroundColor: "#101a2e",
                borderRadius: 12,
                padding: "10px 16px",
                border: "1px solid #243554",
              }}
            >
              <span style={{ fontSize: 15, color: "#cbd5e1" }}>
                ▶ Watch &amp; Export MP4
              </span>
              <span style={{ fontSize: 14, color: "#ffe14d", fontWeight: 700 }}>
                tldr;
              </span>
            </div>
          </div>
        </div>

        {/* Bottom Feature Strip */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "2px solid rgba(42, 26, 46, 0.16)",
            paddingTop: 20,
            fontSize: 19,
            fontWeight: 700,
            color: "#5c4a60",
          }}
        >
          <span>2D Motion + 3D Showcases · Verified Code Spotlights · Studio Voiceover</span>
          <span style={{ color: "#2a1a2e" }}>tldr-explainer-production.up.railway.app</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
