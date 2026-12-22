import { evolvePath } from "@remotion/paths";
import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { Act, ArchEdge, ArchNode, Beat, VideoPlan } from "@/lib/schema";
import {
  B1B,
  buildSmoothEdgePath,
  clamp01,
  easeInOutCubic,
  easeOutCubic,
  getEdgePoints,
  polylineLength,
  sampleSmoothEdge,
  type CameraState,
} from "../theme";

interface LivingArchitectureGraphProps {
  plan: VideoPlan;
  camera: CameraState;
  activeAct: Act;
  activeBeat: Beat;
  actLocalFrame: number;
  visibilityOpacity: number;
  backgroundBlurPx?: number;
}

function formatCleanPath(filePath: string): string {
  const parts = filePath.split("/").filter(Boolean);
  if (parts.length <= 2) return filePath;
  const tail = `${parts[parts.length - 2]}/${parts[parts.length - 1]}`;
  return tail.length <= 28 ? tail : parts[parts.length - 1].slice(0, 26);
}

function renderRoleIcon(node: ArchNode, x: number, y: number, color: string) {
  const hay = `${node.label} ${node.role} ${node.filePath}`.toLowerCase();
  if (/api|server|http|route|endpoint|gateway|cli|entry/.test(hay)) {
    return (
      <g transform={`translate(${x}, ${y})`} stroke={color} strokeWidth={1.8} fill="none">
        <rect x={-9} y={-8} width={18} height={6} rx={1.5} />
        <rect x={-9} y={1} width={18} height={6} rx={1.5} />
        <circle cx={-5} cy={-5} r={1} fill={color} />
        <circle cx={-5} cy={4} r={1} fill={color} />
      </g>
    );
  }
  if (/auth|guard|gate|middleware|filter|policy|valid/.test(hay)) {
    return (
      <g transform={`translate(${x}, ${y})`} stroke={color} strokeWidth={1.8} fill="none">
        <path d="M 0 -9 L 8 -5 V 1 C 8 6 4 9 0 10 C -4 9 -8 6 -8 1 V -5 Z" />
      </g>
    );
  }
  if (/sched|queue|batch|router|dispatch|orchestr|control/.test(hay)) {
    return (
      <g transform={`translate(${x}, ${y})`} stroke={color} strokeWidth={1.8} fill="none">
        <path d="M 0 -8 L 9 -3 L 0 2 L -9 -3 Z" />
        <path d="M -9 2 L 0 7 L 9 2" />
      </g>
    );
  }
  if (/cache|store|db|state|kv|memory|block|storage|snapshot/.test(hay)) {
    return (
      <g transform={`translate(${x}, ${y})`} stroke={color} strokeWidth={1.8} fill="none">
        <ellipse cx={0} cy={-6} rx={8} ry={3} />
        <path d="M -8 -6 V 5 C -8 7 8 7 8 5 V -6" />
        <path d="M -8 -0.5 C -8 1.5 8 1.5 8 -0.5" />
      </g>
    );
  }
  return (
    <g transform={`translate(${x}, ${y})`} stroke={color} strokeWidth={1.8} fill="none">
      <rect x={-6} y={-6} width={12} height={12} rx={2} />
      <path d="M -3 -9 V -6 M 3 -9 V -6 M -3 6 V 9 M 3 6 V 9 M -9 -3 H -6 M -9 3 H -6 M 6 -3 H 9 M 6 3 H 9" />
    </g>
  );
}

export const LivingArchitectureGraph: React.FC<LivingArchitectureGraphProps> = ({
  plan,
  camera,
  activeAct,
  activeBeat,
  actLocalFrame,
  visibilityOpacity,
  backgroundBlurPx = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  if (visibilityOpacity <= 0.01) return null;

  const nodeMap = new Map<string, ArchNode>(plan.architecture.nodes.map((n) => [n.id, n]));
  const layerMap = new Map(plan.architecture.layers.map((l) => [l.id, l]));

  // Determine exact beat-proportional reveal frames for each node & edge during Act 2
  const act2 = plan.acts.find((a) => a.type === "architecture");
  const nodeRevealStart = new Map<string, number>();
  const edgeRevealStart = new Map<string, number>();

  if (act2) {
    let fallbackNodeOrder = 0;
    for (const b of act2.beats) {
      const bDur = Math.max(b.endFrame - b.startFrame, 40);
      if (b.action.kind === "reveal_nodes") {
        const count = Math.max(b.action.nodeIds.length, 1);
        const step = Math.round((bDur * 0.65) / count);
        b.action.nodeIds.forEach((id, idx) => {
          if (!nodeRevealStart.has(id)) {
            nodeRevealStart.set(id, act2.startFrame + b.startFrame + idx * step);
          }
        });
      }
      if (b.action.kind === "draw_edges") {
        const count = Math.max(b.action.edgeIds.length, 1);
        const step = Math.round((bDur * 0.68) / count);
        b.action.edgeIds.forEach((id, idx) => {
          if (!edgeRevealStart.has(id)) {
            edgeRevealStart.set(id, act2.startFrame + b.startFrame + idx * step);
          }
        });
      }
    }
    for (const n of plan.architecture.nodes) {
      if (!nodeRevealStart.has(n.id)) {
        nodeRevealStart.set(n.id, act2.startFrame + fallbackNodeOrder++ * 24);
      }
    }
    const edgeBase = act2.startFrame + Math.round(act2.durationInFrames * 0.58);
    plan.architecture.edges.forEach((e, idx) => {
      if (!edgeRevealStart.has(e.id)) {
        edgeRevealStart.set(e.id, edgeBase + idx * 18);
      }
    });
  }

  const latestAct2Node =
    activeAct.type === "architecture"
      ? plan.architecture.nodes
          .filter((n) => (nodeRevealStart.get(n.id) ?? 0) <= frame)
          .sort(
            (a, b) =>
              (nodeRevealStart.get(b.id) ?? 0) - (nodeRevealStart.get(a.id) ?? 0)
          )[0]
      : undefined;

  const flowBeatIndex =
    activeAct.type === "request_flow"
      ? activeAct.beats.findIndex((b) => b.id === activeBeat.id)
      : -1;
  const totalFlowBeats =
    activeAct.type === "request_flow" ? activeAct.beats.length : 0;

  // Active packet tracking in Act 3 (Request Flow)
  const isFlowAct = activeAct.type === "request_flow";
  const activePacketAction =
    isFlowAct && activeBeat.action.kind === "send_packet" ? activeBeat.action : null;

  const beatDuration = Math.max(activeBeat.endFrame - activeBeat.startFrame, 1);
  const beatProgress = clamp01((actLocalFrame - activeBeat.startFrame) / beatDuration);

  // Packet travels across [0.12 -> 0.84] of beat, then pulses target node on impact [0.82 -> 1.0]
  const packetT = activePacketAction
    ? easeInOutCubic((beatProgress - 0.1) / 0.72)
    : 0;
  const activeEdgeObj = activePacketAction
    ? plan.architecture.edges.find((e) => e.id === activePacketAction.edgeId)
    : undefined;
  const completedHopEdgeIds = new Set<string>();
  if (isFlowAct) {
    for (const b of activeAct.beats) {
      if (b.endFrame <= actLocalFrame && b.action.kind === "send_packet") {
        completedHopEdgeIds.add(b.action.edgeId);
      }
    }
  } else if (
    activeAct.type === "code_lens" ||
    activeAct.type === "insight" ||
    activeAct.type === "recap"
  ) {
    for (const h of plan.requestHops) {
      completedHopEdgeIds.add(h.edgeId);
    }
  }

  // Act 6 Recap full-circuit luminous wave
  const isRecap = activeAct.type === "recap";
  const recapCircuitProgress = isRecap
    ? clamp01((actLocalFrame - 12) / Math.max(activeAct.durationInFrames - 40, 60))
    : 0;
  const recapHopFloat = recapCircuitProgress * plan.requestHops.length;
  const recapActiveHopIdx = Math.min(
    Math.floor(recapHopFloat),
    Math.max(plan.requestHops.length - 1, 0)
  );
  const recapLocalT = recapHopFloat - Math.floor(recapHopFloat);
  const recapEdgeObj = isRecap
    ? plan.architecture.edges.find(
        (e) => e.id === plan.requestHops[recapActiveHopIdx]?.edgeId
      )
    : undefined;

  // Code Lens highlighted node in Act 4
  const activeSpotlightId =
    activeAct.type === "code_lens" && activeBeat.action.kind === "spotlight_code"
      ? activeBeat.action.spotlightId
      : undefined;
  const activeSpotlightNodeId = activeSpotlightId
    ? plan.codeSpotlights.find((s) => s.id === activeSpotlightId)?.nodeId
    : undefined;

  // Compute translucent layer band bounding boxes from laid-out nodes
  const layerBands = plan.architecture.layers
    .map((layer) => {
      const members = plan.architecture.nodes.filter(
        (n) => n.layerId === layer.id && n.layout
      );
      if (members.length === 0) return null;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const m of members) {
        const l = m.layout!;
        minX = Math.min(minX, l.x - l.width / 2);
        maxX = Math.max(maxX, l.x + l.width / 2);
        minY = Math.min(minY, l.y - l.height / 2);
        maxY = Math.max(maxY, l.y + l.height / 2);
      }
      const boxH = maxY - minY;
      // Only draw a shared dashed band if all members of this layer sit on the same row
      if (boxH > 180) return null;
      return {
        layer,
        x: minX - 24,
        y: minY - 42,
        width: maxX - minX + 48,
        height: boxH + 66,
      };
    })
    .filter((b): b is NonNullable<typeof b> => b !== null);

  // Camera transform translating camera (cx, cy, zoom) to viewport center (960, 520)
  const camTransform = `translate(960px, 520px) scale(${camera.zoom.toFixed(4)}) translate(${-camera.cx.toFixed(1)}px, ${-camera.cy.toFixed(1)}px)`;

  const renderPacketOnEdge = (edge: ArchEdge, t: number, color: string) => {
    const pts = getEdgePoints(edge, nodeMap);
    const head = sampleSmoothEdge(pts, t);
    const trailSteps = [0.02, 0.045, 0.075, 0.11, 0.15];
    return (
      <g>
        {trailSteps.map((delta, idx) => {
          const sample = sampleSmoothEdge(pts, Math.max(0, t - delta));
          return (
            <circle
              key={idx}
              cx={sample.x}
              cy={sample.y}
              r={10 - idx * 1.6}
              fill={color}
              opacity={0.55 - idx * 0.1}
            />
          );
        })}
        <circle cx={head.x} cy={head.y} r={22} fill={color} opacity={0.22} />
        <circle cx={head.x} cy={head.y} r={11} fill={color} />
        <circle cx={head.x} cy={head.y} r={5.5} fill="#FFFFFF" />
      </g>
    );
  };

  return (
    <AbsoluteFill
      style={{
        opacity: visibilityOpacity,
        pointerEvents: "none",
        filter: backgroundBlurPx > 0.1 ? `blur(${backgroundBlurPx.toFixed(1)}px)` : undefined,
      }}
    >
      {/* Virtual Camera World Container */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          transform: camTransform,
          transformOrigin: "0 0",
        }}
      >
        <svg width={1920} height={1080} viewBox="0 0 1920 1080">
          <defs>
            <filter id="b1bGlow" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <marker
              id="arrowCyan"
              viewBox="0 0 12 12"
              refX="10"
              refY="6"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 1 1.5 L 11 6 L 1 10.5 z" fill={B1B.cyan} />
            </marker>
            <marker
              id="arrowYellow"
              viewBox="0 0 12 12"
              refX="10"
              refY="6"
              markerWidth="8"
              markerHeight="8"
              orient="auto-start-reverse"
            >
              <path d="M 1 1.5 L 11 6 L 1 10.5 z" fill={B1B.yellow} />
            </marker>
          </defs>

          {/* 1. Translucent Architectural Layer Bands */}
          {layerBands.map((band, idx) => {
            const bandAppear = act2
              ? clamp01((frame - (act2.startFrame + idx * 8)) / 24)
              : 1;
            return (
              <g key={band.layer.id} opacity={bandAppear * 0.9}>
                <rect
                  x={band.x}
                  y={band.y}
                  width={band.width}
                  height={band.height}
                  rx={20}
                  fill={band.layer.color}
                  fillOpacity={0.045}
                  stroke={band.layer.color}
                  strokeOpacity={0.22}
                  strokeWidth={1.5}
                  strokeDasharray="6 6"
                />
                <text
                  x={band.x + 18}
                  y={band.y + 24}
                  fill={band.layer.color}
                  fontSize={14}
                  fontWeight={600}
                  letterSpacing="0.12em"
                  fontFamily="var(--font-mono), monospace"
                  opacity={0.85}
                >
                  {band.layer.label.toUpperCase()}
                </text>
              </g>
            );
          })}

          {/* 2. Self-Drawing Curved Architecture Edges (lines only; labels rendered cleanly on top) */}
          {plan.architecture.edges.map((edge, edgeIdx) => {
            const startF = edgeRevealStart.get(edge.id) ?? 0;
            const drawProgress = easeOutCubic(clamp01((frame - startF) / 34));
            if (drawProgress <= 0.01) return null;

            const pts = getEdgePoints(edge, nodeMap);
            const pathD = buildSmoothEdgePath(pts);
            let evolvedDashArray: string | number = polylineLength(pts) * 1.15;
            let evolvedDashOffset: number =
              polylineLength(pts) * 1.15 * (1 - drawProgress);
            try {
              const evolved = evolvePath(drawProgress, pathD);
              evolvedDashArray = evolved.strokeDasharray;
              evolvedDashOffset = evolved.strokeDashoffset;
            } catch {
              // fallback to polylineLength
            }

            const isActiveEdge = activeEdgeObj?.id === edge.id || recapEdgeObj?.id === edge.id;
            const isVisitedEdge = completedHopEdgeIds.has(edge.id);

            const strokeColor = isActiveEdge
              ? B1B.yellow
              : isVisitedEdge
              ? B1B.cyan
              : "#7DD3FC";
            const strokeOpacity = isActiveEdge
              ? 0.98
              : isVisitedEdge
              ? 0.85
              : isFlowAct
              ? 0.38
              : 0.72;
            const strokeWidth = isActiveEdge ? 4.4 : isVisitedEdge ? 3.2 : 2.6;

            return (
              <g key={`${edge.id}-${edgeIdx}`}>
                {isActiveEdge && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke={B1B.yellow}
                    strokeOpacity={0.28}
                    strokeWidth={12}
                    strokeLinecap="round"
                  />
                )}
                <path
                  d={pathD}
                  fill="none"
                  stroke={strokeColor}
                  strokeOpacity={strokeOpacity}
                  strokeWidth={strokeWidth}
                  strokeDasharray={evolvedDashArray}
                  strokeDashoffset={evolvedDashOffset}
                  strokeLinecap="round"
                  markerEnd={
                    drawProgress > 0.85
                      ? isActiveEdge
                        ? "url(#arrowYellow)"
                        : "url(#arrowCyan)"
                      : undefined
                  }
                />
                {isVisitedEdge && !isActiveEdge && drawProgress > 0.95 && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke={B1B.cyan}
                    strokeOpacity={0.55}
                    strokeWidth={2.5}
                    strokeDasharray="10 18"
                    strokeDashoffset={-frame * 1.3}
                    strokeLinecap="round"
                  />
                )}
              </g>
            );
          })}

          {/* 3. Progressive Vector Module Nodes */}
          {plan.architecture.nodes.map((node) => {
            if (!node.layout) return null;
            const startF = nodeRevealStart.get(node.id) ?? 0;
            const nodeSpring = spring({
              frame: Math.max(0, frame - startF),
              fps,
              config: { damping: 16, stiffness: 120 },
            });
            const strokeDraw = easeOutCubic(clamp01((frame - startF) / 28));
            if (nodeSpring <= 0.01) return null;

            const { x: cx, y: cy, width, height } = node.layout;
            const left = cx - width / 2;
            const top = cy - height / 2;
            const perimeter = (width + height) * 2;
            const layerColor = layerMap.get(node.layerId)?.color ?? B1B.cyan;

            const isSource = activeEdgeObj?.from === node.id;
            const isTarget = activeEdgeObj?.to === node.id;
            const isCodeTarget = activeSpotlightNodeId === node.id;
            const impactProgress =
              isTarget && beatProgress > 0.78 ? clamp01((beatProgress - 0.78) / 0.22) : 0;

            const isEmphasized = isSource || isTarget || isCodeTarget || isRecap;
            const dimOpacity =
              isFlowAct && !isSource && !isTarget ? 0.52 : 1;

            const borderColor =
              isTarget && impactProgress > 0.05
                ? B1B.yellow
                : isCodeTarget
                ? B1B.yellow
                : isSource
                ? B1B.cyan
                : layerColor;

            const shortFile = formatCleanPath(node.filePath);
            const displayLabel =
              node.label.length > 22 ? `${node.label.slice(0, 21)}…` : node.label;
            const layerLabel = (layerMap.get(node.layerId)?.label ?? "MODULE").toUpperCase();
            const isAct2Spotlight = latestAct2Node?.id === node.id;

            return (
              <g
                key={node.id}
                opacity={nodeSpring * dimOpacity}
                transform={`translate(${cx}, ${cy}) scale(${0.86 + nodeSpring * 0.14}) translate(${-cx}, ${-cy})`}
              >
                {/* Concentric 3b1b Halo Ripple on Request Packet Arrival */}
                {impactProgress > 0.01 && (
                  <rect
                    x={left - impactProgress * 28}
                    y={top - impactProgress * 20}
                    width={width + impactProgress * 56}
                    height={height + impactProgress * 40}
                    rx={20 + impactProgress * 8}
                    fill="none"
                    stroke={B1B.yellow}
                    strokeWidth={3.2 * (1 - impactProgress)}
                    opacity={(1 - impactProgress) * 0.9}
                  />
                )}

                {/* Layered Soft Depth Shadow */}
                <rect
                  x={left + 2}
                  y={top + 10}
                  width={width}
                  height={height}
                  rx={16}
                  fill="rgba(0, 0, 0, 0.48)"
                />

                {/* Subtle Ambient Back-Glow for Active Node */}
                {(isEmphasized || isAct2Spotlight) && (
                  <rect
                    x={left - 5}
                    y={top - 5}
                    width={width + 10}
                    height={height + 10}
                    rx={20}
                    fill="none"
                    stroke={borderColor}
                    strokeOpacity={isAct2Spotlight ? 0.36 : 0.3}
                    strokeWidth={9}
                  />
                )}

                {/* Glass Depth Card Fill */}
                <rect
                  x={left}
                  y={top}
                  width={width}
                  height={height}
                  rx={16}
                  fill="rgba(12, 19, 36, 0.96)"
                />

                {/* Subtle Top Specular Accent Line */}
                <line
                  x1={left + 20}
                  y1={top + 1.5}
                  x2={left + width - 20}
                  y2={top + 1.5}
                  stroke={borderColor}
                  strokeOpacity={0.55}
                  strokeWidth={1.5}
                />

                {/* Self-Drawing Vector Border (Manim Create() style) */}
                <rect
                  x={left}
                  y={top}
                  width={width}
                  height={height}
                  rx={16}
                  fill="none"
                  stroke={borderColor}
                  strokeWidth={isEmphasized || isAct2Spotlight ? 2.8 : 1.9}
                  strokeDasharray={perimeter}
                  strokeDashoffset={perimeter * (1 - strokeDraw)}
                />

                {/* Dedicated Tinted Icon Badge on Left */}
                <rect
                  x={left + 16}
                  y={cy - 24}
                  width={48}
                  height={48}
                  rx={12}
                  fill={borderColor}
                  fillOpacity={0.12}
                  stroke={borderColor}
                  strokeOpacity={0.38}
                  strokeWidth={1.2}
                />
                {renderRoleIcon(node, left + 40, cy, borderColor)}

                {/* Crisp Layer Micro-Tag */}
                <text
                  x={left + 78}
                  y={top + 28}
                  fill={borderColor}
                  fontSize={10.5}
                  fontWeight={700}
                  letterSpacing="0.1em"
                  textAnchor="start"
                  fontFamily="var(--font-mono), monospace"
                  opacity={0.78}
                >
                  {layerLabel.slice(0, 22)}
                </text>

                {/* Left-Aligned Node Title (Guaranteed Zero Overflow) */}
                <text
                  x={left + 78}
                  y={cy + 6}
                  fill={B1B.white}
                  fontSize={19}
                  fontWeight={700}
                  textAnchor="start"
                  fontFamily="var(--font-sans), system-ui, sans-serif"
                >
                  {displayLabel}
                </text>

                {/* Verified Clean Source Path */}
                <text
                  x={left + 78}
                  y={top + height - 20}
                  fill="#94A3B8"
                  fontSize={12.5}
                  textAnchor="start"
                  fontFamily="var(--font-mono), monospace"
                >
                  {shortFile}
                </text>
              </g>
            );
          })}

          {/* 4. Focused Edge Verb Label (Positioned cleanly outside node bounds so it never clips cards) */}
          {(() => {
            const labeledEdge = activeEdgeObj ?? recapEdgeObj;
            if (!labeledEdge) return null;
            const pts = getEdgePoints(labeledEdge, nodeMap);
            const mid = sampleSmoothEdge(pts, 0.5);
            const fromNode = nodeMap.get(labeledEdge.from)?.layout;
            const toNode = nodeMap.get(labeledEdge.to)?.layout;
            const isShortHorizontal =
              fromNode &&
              toNode &&
              Math.abs(fromNode.y - toNode.y) < 40 &&
              Math.abs(fromNode.x - toNode.x) - (fromNode.width + toNode.width) / 2 < 240;
            // Lift label cleanly above the card row if it sits in a tight horizontal gap
            const labelCenterY = isShortHorizontal
              ? Math.min(fromNode!.y - fromNode!.height / 2, toNode!.y - toNode!.height / 2) - 56
              : mid.y - 24;
            const shortLabel =
              labeledEdge.label.length > 28
                ? `${labeledEdge.label.slice(0, 26)}…`
                : labeledEdge.label;
            const pillW = Math.min(shortLabel.length * 8.6 + 26, 264);
            return (
              <g>
                {isShortHorizontal && (
                  <line
                    x1={mid.x}
                    y1={labelCenterY + 14}
                    x2={mid.x}
                    y2={mid.y - 8}
                    stroke={B1B.yellow}
                    strokeOpacity={0.55}
                    strokeWidth={1.4}
                    strokeDasharray="3 3"
                  />
                )}
                <rect
                  x={mid.x - pillW / 2}
                  y={labelCenterY - 13}
                  width={pillW}
                  height={26}
                  rx={7}
                  fill="rgba(5, 8, 17, 0.96)"
                  stroke={B1B.yellow}
                  strokeWidth={1.4}
                />
                <text
                  x={mid.x}
                  y={labelCenterY + 4}
                  fill={B1B.yellow}
                  fontSize={13.5}
                  fontWeight={600}
                  textAnchor="middle"
                  fontFamily="var(--font-mono), monospace"
                >
                  {shortLabel}
                </text>
              </g>
            );
          })()}

          {/* 5. Glowing Request Packet Comet (Act 3 Live Request Flight) */}
          {activeEdgeObj && beatProgress >= 0.08 && (
            <g filter="url(#b1bGlow)">
              {renderPacketOnEdge(activeEdgeObj, packetT, B1B.yellow)}
            </g>
          )}

          {/* 5. Full-System Circuit Pulse (Act 6 Recap) */}
          {isRecap && recapEdgeObj && recapCircuitProgress < 0.98 && (
            <g filter="url(#b1bGlow)">
              {renderPacketOnEdge(recapEdgeObj, recapLocalT, B1B.cyan)}
            </g>
          )}
        </svg>
      </div>

      {/* Clean Floating Editorial Request Flow Callout (No Heavy Dashboard Box) */}
      {activePacketAction && (
        <div
          style={{
            position: "absolute",
            top: 72,
            left: "50%",
            transform: "translateX(-50%)",
            maxWidth: 1620,
            display: "flex",
            alignItems: "center",
            gap: 18,
            padding: "8px 24px",
            borderBottom: "1px solid rgba(255, 255, 0, 0.35)",
            backgroundColor: "rgba(5, 8, 17, 0.72)",
            opacity: interpolate(beatProgress, [0, 0.12, 0.92, 1], [0, 1, 1, 0.85], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
          }}
        >
          <span
            style={{
              color: B1B.yellow,
              fontFamily: "var(--font-mono), monospace",
              fontSize: 14,
              fontWeight: 700,
              letterSpacing: "0.08em",
              flexShrink: 0,
            }}
          >
            {flowBeatIndex + 1}/{totalFlowBeats}
          </span>
          <span
            style={{
              fontFamily: "var(--font-serif), Georgia, serif",
              fontSize: 24,
              color: "#E2E8F0",
              maxWidth: 620,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {activePacketAction.payloadBefore}
          </span>
          <span style={{ color: B1B.cyan, fontSize: 20, fontWeight: 700, flexShrink: 0 }}>
            ➜
          </span>
          <span
            style={{
              fontFamily: "var(--font-serif), Georgia, serif",
              fontSize: 24,
              color: B1B.green,
              fontWeight: 600,
              maxWidth: 620,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {activePacketAction.payloadAfter}
          </span>
        </div>
      )}

      {/* Clean Floating Editorial Module Role Callout */}
      {activeAct.type === "architecture" && (
        <div
          style={{
            position: "absolute",
            top: 72,
            left: "50%",
            transform: "translateX(-50%)",
            maxWidth: 1480,
            display: "flex",
            alignItems: "baseline",
            gap: 16,
            padding: "8px 24px",
            borderBottom: "1px solid rgba(88, 196, 221, 0.3)",
            backgroundColor: "rgba(5, 8, 17, 0.7)",
          }}
        >
          <span
            style={{
              color: B1B.cyan,
              fontFamily: "var(--font-mono), monospace",
              fontSize: 14,
              fontWeight: 700,
              letterSpacing: "0.08em",
              flexShrink: 0,
            }}
          >
            {latestAct2Node ? latestAct2Node.label.toUpperCase() : "ARCHITECTURE"}
          </span>
          <span
            style={{
              fontFamily: "var(--font-serif), Georgia, serif",
              fontSize: 25,
              color: B1B.white,
            }}
          >
            {latestAct2Node ? latestAct2Node.role : plan.repo.architecturePattern}
          </span>
        </div>
      )}
    </AbsoluteFill>
  );
};
