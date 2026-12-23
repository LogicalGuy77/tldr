import { ImageResponse } from "next/og";
import { getProjectPlan } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const alt = "tldr; — Animated Repository Architecture Explainer";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

function formatDur(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m > 0 ? `${m}m ${String(s).padStart(2, "0")}s` : `${s}s`;
}

export default async function VideoOpenGraphImage(context: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await context.params;
  const plan = await getProjectPlan(id);

  if (!plan) {
    return new ImageResponse(
      (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "#080d1a",
            color: "#f8fafc",
            fontFamily: "sans-serif",
          }}
        >
          <div style={{ display: "flex", fontSize: 72, fontWeight: 800 }}>
            <span>tldr</span>
            <span style={{ color: "#58c4dd" }}>;</span>
          </div>
          <div style={{ marginTop: 18, fontSize: 28, color: "#94a3b8" }}>
            Visual Architecture Explainers for GitHub
          </div>
        </div>
      ),
      { ...size }
    );
  }

  const durSec = Math.round(plan.totalDurationInFrames / (plan.fps || 30));
  const topNodes = plan.architecture.nodes.slice(0, 4);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#080d1a",
          color: "#f8fafc",
          padding: "52px 64px",
          fontFamily: "sans-serif",
        }}
      >
        {/* Top Brand + Play Pill */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "baseline", fontSize: 44, fontWeight: 800 }}>
            <span>tldr</span>
            <span style={{ color: "#58c4dd" }}>;</span>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              backgroundColor: "#ff48b0",
              color: "#ffffff",
              borderRadius: 999,
              padding: "10px 26px",
              fontSize: 20,
              fontWeight: 700,
            }}
          >
            {`▶ WATCH EXPLAINER · ${formatDur(durSec)}`}
          </div>
        </div>

        {/* Center: Repo Title + Pattern + Hook */}
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div
              style={{
                backgroundColor: "#ffe14d",
                color: "#2a1a2e",
                borderRadius: 8,
                padding: "6px 16px",
                fontSize: 18,
                fontWeight: 800,
              }}
            >
              {plan.repo.architecturePattern}
            </div>
            <div
              style={{
                border: "2px solid #334155",
                color: "#58c4dd",
                borderRadius: 8,
                padding: "6px 14px",
                fontSize: 18,
                fontWeight: 700,
              }}
            >
              {plan.repo.language}
            </div>
            <div
              style={{
                display: "flex",
                border: "2px solid #334155",
                color: "#cbd5e1",
                borderRadius: 8,
                padding: "6px 14px",
                fontSize: 18,
                fontWeight: 700,
              }}
            >
              {`${plan.acts.length} chapters · ${plan.architecture.nodes.length} verified modules`}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              marginTop: 22,
              fontSize: 62,
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: "-0.02em",
              color: "#ffffff",
            }}
          >
            {`${plan.repo.owner}/${plan.repo.name}`}
          </div>

          <div
            style={{
              marginTop: 18,
              fontSize: 26,
              color: "#cbd5e1",
              lineHeight: 1.38,
              maxWidth: 1040,
            }}
          >
            {plan.hookQuestion.length > 130
              ? `${plan.hookQuestion.slice(0, 128)}…`
              : plan.hookQuestion}
          </div>
        </div>

        {/* Bottom: Grounded Architecture Flow Strip */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            borderTop: "2px solid #1e293b",
            paddingTop: 24,
          }}
        >
          {topNodes.map((node, idx) => (
            <div
              key={node.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  padding: "12px 18px",
                  borderRadius: 12,
                  border: `2px solid ${idx === 1 ? "#ffff00" : "#58c4dd"}`,
                  backgroundColor: "#0f1a30",
                  minWidth: 210,
                }}
              >
                <span style={{ fontSize: 16, fontWeight: 700, color: "#ffffff" }}>
                  {node.label.slice(0, 22)}
                </span>
                <span style={{ fontSize: 13, color: "#94a3b8", marginTop: 4 }}>
                  {node.filePath.split("/").pop()?.slice(0, 24)}
                </span>
              </div>
              {idx < topNodes.length - 1 && (
                <span style={{ color: "#58c4dd", fontSize: 22, fontWeight: 800 }}>→</span>
              )}
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size }
  );
}
