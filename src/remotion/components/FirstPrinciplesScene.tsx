import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { Act, FirstPrinciplesConcept, VideoPlan } from "@/lib/schema";
import { B1B, clamp01, easeOutCubic } from "../theme";
import { InsightScene } from "./InsightScene";
import { RoughAnnotation } from "./RoughAnnotation";

interface FirstPrinciplesSceneProps {
  plan: VideoPlan;
  act: Act;
  actLocalFrame: number;
  opacity: number;
}

const MemoryPagingVisual: React.FC<{
  side: "before" | "after";
  progress: number;
  frame: number;
}> = ({ side, progress, frame }) => {
  if (side === "before") {
    // Giant contiguous slabs with massive red wasted gaps (classic fragmentation)
    const slabs = [
      { label: "Req A", used: 0.38, y: 18 },
      { label: "Req B", used: 0.28, y: 76 },
      { label: "Req C", used: 0.45, y: 134 },
    ];
    return (
      <svg viewBox="0 0 640 210" style={{ width: "100%", height: 210 }}>
        {slabs.map((s, idx) => {
          const p = easeOutCubic(clamp01((progress - idx * 0.16) / 0.45));
          const usedW = 470 * s.used * p;
          const wasteW = 470 * (1 - s.used) * p;
          return (
            <g key={s.label}>
              <text
                x={12}
                y={s.y + 28}
                fill="#CBD5E1"
                fontSize={16}
                fontFamily="var(--font-mono), monospace"
              >
                {s.label}
              </text>
              {/* Reserved outer contiguous block */}
              <rect
                x={92}
                y={s.y}
                width={470}
                height={42}
                rx={8}
                fill="rgba(252, 98, 85, 0.08)"
                stroke="rgba(252, 98, 85, 0.45)"
                strokeWidth={1.5}
              />
              {/* Active used portion */}
              <rect
                x={92}
                y={s.y}
                width={usedW}
                height={42}
                rx={8}
                fill="rgba(88, 196, 221, 0.35)"
                stroke={B1B.cyan}
                strokeWidth={1.5}
              />
              {/* Wasted reserved gap */}
              {wasteW > 40 && (
                <>
                  <rect
                    x={92 + usedW + 4}
                    y={s.y + 4}
                    width={Math.max(0, wasteW - 8)}
                    height={34}
                    rx={6}
                    fill="rgba(252, 98, 85, 0.18)"
                    stroke={B1B.coral}
                    strokeDasharray="6 6"
                    strokeWidth={1.2}
                  />
                  <text
                    x={92 + usedW + wasteW / 2}
                    y={s.y + 26}
                    fill={B1B.coral}
                    fontSize={14}
                    fontWeight={600}
                    textAnchor="middle"
                    fontFamily="var(--font-mono), monospace"
                    opacity={p}
                  >
                    EMPTY RESERVED RAM
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>
    );
  }

  // After: OS Virtual Memory Page Table -> tightly packed non-contiguous fixed-size blocks!
  const colors = [B1B.cyan, B1B.green, B1B.gold];
  const blocks = [0, 1, 0, 2, 1, 0, 2, 2, 1, 0, 2, 1];
  const pulseIdx = Math.floor(frame / 14) % blocks.length;

  return (
    <svg viewBox="0 0 640 210" style={{ width: "100%", height: 210 }}>
      {/* Left: Logical Page Table */}
      <text
        x={16}
        y={22}
        fill={B1B.gold}
        fontSize={14}
        fontWeight={700}
        fontFamily="var(--font-mono), monospace"
      >
        PAGE TABLE
      </text>
      {["Req A", "Req B", "Req C"].map((lbl, i) => {
        const y = 38 + i * 54;
        const p = easeOutCubic(clamp01((progress - i * 0.12) / 0.4));
        return (
          <g key={lbl} opacity={p}>
            <rect
              x={16}
              y={y}
              width={118}
              height={38}
              rx={8}
              fill="rgba(11, 17, 32, 0.9)"
              stroke={colors[i]}
              strokeWidth={2}
            />
            <text
              x={75}
              y={y + 24}
              fill={B1B.white}
              fontSize={15}
              fontWeight={600}
              textAnchor="middle"
              fontFamily="var(--font-mono), monospace"
            >
              {lbl}
            </text>
            <path
              d={`M 134 ${y + 19} C 185 ${y + 19}, 190 ${56 + i * 52}, 232 ${56 + i * 52}`}
              fill="none"
              stroke={colors[i]}
              strokeWidth={2}
              strokeDasharray="6 6"
              strokeDashoffset={-frame * 0.9}
              opacity={0.75}
            />
          </g>
        );
      })}

      {/* Right: Physical Fixed-Size Packed Blocks (4x3 grid) */}
      <text
        x={244}
        y={22}
        fill={B1B.green}
        fontSize={14}
        fontWeight={700}
        fontFamily="var(--font-mono), monospace"
      >
        PACKED FIXED-SIZE BLOCKS (ZERO WASTE)
      </text>
      {blocks.map((ownerIdx, idx) => {
        const col = idx % 4;
        const row = Math.floor(idx / 4);
        const bx = 244 + col * 94;
        const by = 38 + row * 54;
        const p = easeOutCubic(clamp01((progress - idx * 0.05) / 0.3));
        const c = colors[ownerIdx];
        const isActive = idx === pulseIdx && progress > 0.8;
        return (
          <g key={idx} opacity={p}>
            <rect
              x={bx}
              y={by}
              width={82}
              height={40}
              rx={8}
              fill={c}
              fillOpacity={isActive ? 0.42 : 0.2}
              stroke={isActive ? B1B.yellow : c}
              strokeWidth={isActive ? 2.5 : 1.8}
            />
            <text
              x={bx + 41}
              y={by + 25}
              fill={B1B.white}
              fontSize={14}
              fontWeight={600}
              textAnchor="middle"
              fontFamily="var(--font-mono), monospace"
            >
              P{idx + 1} · {["A", "B", "C"][ownerIdx]}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

const TreeBroadcastVisual: React.FC<{
  side: "before" | "after";
  progress: number;
  frame: number;
}> = ({ side, progress, frame }) => {
  const nodes = [
    { id: 0, x: 320, y: 34, label: "Root" },
    { id: 1, x: 180, y: 102, label: "Nav" },
    { id: 2, x: 460, y: 102, label: "Main" },
    { id: 3, x: 110, y: 174, label: "Logo" },
    { id: 4, x: 250, y: 174, label: "Menu" },
    { id: 5, x: 390, y: 174, label: "Card" },
    { id: 6, x: 530, y: 174, label: "Badge" },
  ];
  const edges = [
    [0, 1],
    [0, 2],
    [1, 3],
    [1, 4],
    [2, 5],
    [2, 6],
  ];
  const pulse = 0.5 + 0.5 * Math.sin(frame * 0.12);

  return (
    <svg viewBox="0 0 640 210" style={{ width: "100%", height: 210 }}>
      {edges.map(([a, b], i) => (
        <line
          key={i}
          x1={nodes[a].x}
          y1={nodes[a].y}
          x2={nodes[b].x}
          y2={nodes[b].y}
          stroke={side === "before" ? B1B.coral : "#334155"}
          strokeWidth={side === "before" ? 2.2 : 1.5}
          opacity={progress * (side === "before" ? 0.75 : 0.5)}
        />
      ))}

      {side === "after" && (
        <>
          {/* Direct laser subscription from Store -> target leaf node 6 */}
          <rect
            x={26}
            y={74}
            width={106}
            height={46}
            rx={10}
            fill="rgba(88,196,221,0.18)"
            stroke={B1B.cyan}
            strokeWidth={2.2}
          />
          <text
            x={79}
            y={102}
            fill={B1B.cyan}
            fontSize={15}
            fontWeight={700}
            textAnchor="middle"
            fontFamily="var(--font-mono), monospace"
          >
            STORE
          </text>
          <path
            d="M 132 97 C 280 97, 360 174, 492 174"
            fill="none"
            stroke={B1B.green}
            strokeWidth={3.2}
            strokeDasharray="10 8"
            strokeDashoffset={-frame * 1.4}
            opacity={progress}
          />
        </>
      )}

      {nodes.map((n, idx) => {
        const p = easeOutCubic(clamp01((progress - idx * 0.08) / 0.35));
        const isTarget = n.id === 6;
        const fill =
          side === "before"
            ? `rgba(252, 98, 85, ${0.18 + pulse * 0.22})`
            : isTarget
            ? `rgba(131, 193, 103, ${0.25 + pulse * 0.28})`
            : "rgba(15, 23, 42, 0.8)";
        const stroke =
          side === "before" ? B1B.coral : isTarget ? B1B.green : "#475569";
        return (
          <g key={n.id} opacity={p}>
            <rect
              x={n.x - 42}
              y={n.y - 18}
              width={84}
              height={36}
              rx={8}
              fill={fill}
              stroke={stroke}
              strokeWidth={isTarget || side === "before" ? 2.2 : 1.4}
            />
            <text
              x={n.x}
              y={n.y + 5}
              fill={B1B.white}
              fontSize={14}
              fontWeight={600}
              textAnchor="middle"
              fontFamily="var(--font-mono), monospace"
            >
              {n.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

const PipelineOrQueueVisual: React.FC<{
  side: "before" | "after";
  progress: number;
  frame: number;
  labels: string[];
}> = ({ side, progress, frame, labels }) => {
  const safeLabels = labels.length >= 3 ? labels.slice(0, 3) : ["Step 1", "Step 2", "Step 3"];
  const accent = side === "before" ? B1B.coral : B1B.green;

  return (
    <svg viewBox="0 0 640 210" style={{ width: "100%", height: 210 }}>
      {safeLabels.map((lbl, idx) => {
        const y = 26 + idx * 58;
        const p = easeOutCubic(clamp01((progress - idx * 0.14) / 0.4));
        const barW = side === "before" ? 410 - idx * 35 : 460;
        const travelX = 48 + ((frame * (side === "before" ? 1.4 : 4.2) + idx * 90) % barW);
        return (
          <g key={idx} opacity={p}>
            <rect
              x={36}
              y={y}
              width={568}
              height={42}
              rx={10}
              fill={side === "before" ? "rgba(252,98,85,0.09)" : "rgba(131,193,103,0.11)"}
              stroke={accent}
              strokeOpacity={0.55}
              strokeWidth={1.6}
            />
            <circle cx={travelX} cy={y + 21} r={7} fill={side === "before" ? B1B.coral : B1B.yellow} />
            <text
              x={58}
              y={y + 26}
              fill={B1B.white}
              fontSize={16}
              fontWeight={600}
              fontFamily="var(--font-mono), monospace"
            >
              {lbl}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

export const FirstPrinciplesScene: React.FC<FirstPrinciplesSceneProps> = ({
  plan,
  act,
  actLocalFrame,
  opacity,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  if (opacity <= 0.01) return null;

  const fp: FirstPrinciplesConcept | undefined = plan.firstPrinciples;
  if (!fp) {
    return (
      <InsightScene
        plan={plan}
        actLocalFrame={actLocalFrame}
        opacity={opacity}
      />
    );
  }

  // First half of Act 2 beats explain the Naive CS Problem (left);
  // Second half reveal the First-Principles CS Breakthrough (right)!
  const splitIdx = Math.max(1, Math.floor(act.beats.length / 2));
  const beat2Start =
    act.beats[splitIdx]?.startFrame ?? Math.round(act.durationInFrames * 0.48);

  const headerSpring = spring({
    frame: actLocalFrame,
    fps,
    config: { damping: 18, stiffness: 110 },
  });
  const leftProgress = easeOutCubic(clamp01((actLocalFrame - 12) / 52));
  const rightProgress = easeOutCubic(clamp01((actLocalFrame - beat2Start) / 52));
  const rightCardSpring = spring({
    frame: Math.max(0, actLocalFrame - beat2Start),
    fps,
    config: { damping: 18, stiffness: 100 },
  });

  const renderDiagram = (side: "before" | "after", prog: number) => {
    if (fp.archetype === "memory_paging") {
      return <MemoryPagingVisual side={side} progress={prog} frame={frame} />;
    }
    if (fp.archetype === "tree_broadcast") {
      return <TreeBroadcastVisual side={side} progress={prog} frame={frame} />;
    }
    return (
      <PipelineOrQueueVisual
        side={side}
        progress={prog}
        frame={frame}
        labels={side === "before" ? fp.beforeLabels : fp.afterLabels}
      />
    );
  };

  return (
    <AbsoluteFill
      style={{
        opacity,
        justifyContent: "center",
        alignItems: "center",
        padding: "82px 96px 140px 96px",
        pointerEvents: "none",
      }}
    >
      <div style={{ width: "100%", maxWidth: 1680 }}>
        {/* Top CS Fundamental Blackboard Header */}
        <div
          style={{
            textAlign: "center",
            marginBottom: 34,
            opacity: headerSpring,
            transform: `translateY(${(1 - headerSpring) * 18}px)`,
          }}
        >
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 10,
              padding: "6px 18px",
              borderRadius: 999,
              border: "1px solid rgba(88, 196, 221, 0.45)",
              backgroundColor: "rgba(88, 196, 221, 0.12)",
              fontFamily: "var(--font-mono), monospace",
              fontSize: 15,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              color: B1B.cyan,
              marginBottom: 12,
              fontWeight: 700,
            }}
          >
            CS FUNDAMENTAL · FIRST PRINCIPLES
          </div>
          <div
            style={{
              fontFamily: "var(--font-serif), Georgia, serif",
              fontSize: 56,
              color: B1B.white,
              fontWeight: 500,
              display: "inline-block",
            }}
          >
            {fp.csFundamental}
            <RoughAnnotation
              kind="underline"
              width={Math.min(Math.max(fp.csFundamental.length * 24, 320), 680)}
              height={18}
              color={B1B.cyan}
              progress={easeOutCubic(clamp01((actLocalFrame - 10) / 36))}
              seed={55}
              strokeWidth={2.8}
              style={{ display: "block", margin: "2px auto 0 auto" }}
            />
          </div>
        </div>

        {/* Two-Stage Animated CS Blackboard (Problem -> Breakthrough) */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 56px 1fr",
            gap: 20,
            alignItems: "stretch",
          }}
        >
          {/* Left: The Naive Problem */}
          <div
            style={{
              borderRadius: 22,
              padding: "26px 30px",
              backgroundColor: "rgba(18, 12, 22, 0.92)",
              border: "1.5px solid rgba(252, 98, 85, 0.45)",
              boxShadow: "0 18px 50px rgba(0,0,0,0.55)",
              opacity: clamp01(actLocalFrame / 20),
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 14,
              }}
            >
              <span
                style={{
                  fontFamily: "var(--font-serif), Georgia, serif",
                  fontSize: 32,
                  color: B1B.coral,
                  fontWeight: 600,
                }}
              >
                ✕ {fp.problemTitle}
              </span>
              <span
                style={{
                  padding: "5px 12px",
                  borderRadius: 8,
                  backgroundColor: "rgba(252, 98, 85, 0.18)",
                  color: B1B.coral,
                  fontFamily: "var(--font-mono), monospace",
                  fontSize: 14,
                  fontWeight: 700,
                }}
              >
                {fp.beforeMetric}
              </span>
            </div>

            {renderDiagram("before", leftProgress)}

            <p
              style={{
                marginTop: 14,
                fontFamily: "var(--font-sans), system-ui, sans-serif",
                fontSize: 21,
                lineHeight: 1.45,
                color: "#CBD5E1",
              }}
            >
              {fp.problemAnalogy}
            </p>
          </div>

          {/* Center Animated Arrow */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              opacity: rightCardSpring,
              transform: `scale(${0.7 + rightCardSpring * 0.3})`,
            }}
          >
            <span
              style={{
                fontSize: 38,
                color: B1B.yellow,
                textShadow: `0 0 22px ${B1B.yellow}`,
              }}
            >
              ➜
            </span>
          </div>

          {/* Right: The First-Principles CS Breakthrough */}
          <div
            style={{
              borderRadius: 22,
              padding: "26px 30px",
              backgroundColor: "rgba(9, 22, 26, 0.94)",
              border: "1.5px solid rgba(131, 193, 103, 0.58)",
              boxShadow:
                "0 18px 60px rgba(0,0,0,0.6), 0 0 45px rgba(131, 193, 103, 0.14)",
              opacity: 0.22 + rightCardSpring * 0.78,
              transform: `translateX(${(1 - rightCardSpring) * 28}px)`,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 14,
              }}
            >
              <span
                style={{
                  fontFamily: "var(--font-serif), Georgia, serif",
                  fontSize: 32,
                  color: B1B.green,
                  fontWeight: 600,
                }}
              >
                ✓ {fp.solutionTitle}
              </span>
              <span
                style={{
                  padding: "5px 12px",
                  borderRadius: 8,
                  backgroundColor: "rgba(131, 193, 103, 0.2)",
                  color: B1B.green,
                  fontFamily: "var(--font-mono), monospace",
                  fontSize: 14,
                  fontWeight: 700,
                }}
              >
                {fp.afterMetric}
              </span>
            </div>

            {renderDiagram("after", rightProgress)}

            <p
              style={{
                marginTop: 14,
                fontFamily: "var(--font-sans), system-ui, sans-serif",
                fontSize: 21,
                lineHeight: 1.45,
                color: B1B.white,
              }}
            >
              {fp.solutionAnalogy}
            </p>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
