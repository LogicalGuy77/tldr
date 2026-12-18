import type { Act, ArchEdge, ArchNode, Point, VideoPlan } from "@/lib/schema";

export const B1B = {
  bg: "#050811",
  surface: "#0b1120",
  panel: "#11192e",
  cyan: "#58C4DD",
  blue: "#236B8E",
  yellow: "#FFFF00",
  gold: "#F0AC5F",
  green: "#83C167",
  coral: "#FC6255",
  purple: "#9A72AC",
  teal: "#5CD0B3",
  white: "#F8FAFC",
  muted: "#94A3B8",
} as const;

export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

/**
 * Resolve reliable polyline waypoints for an edge, falling back to node centers
 * if Dagre points are absent.
 */
export function getEdgePoints(edge: ArchEdge, nodeMap: Map<string, ArchNode>): Point[] {
  if (edge.points && edge.points.length >= 2) {
    return edge.points;
  }
  const from = nodeMap.get(edge.from)?.layout;
  const to = nodeMap.get(edge.to)?.layout;
  if (!from || !to) {
    return [
      { x: 400, y: 540 },
      { x: 1520, y: 540 },
    ];
  }
  const midX = (from.x + to.x) / 2;
  return [
    { x: from.x + from.width / 2, y: from.y },
    { x: midX, y: (from.y + to.y) / 2 },
    { x: to.x - to.width / 2, y: to.y },
  ];
}

/**
 * Convert waypoints into a silky smooth quadratic-blended SVG path.
 */
export function buildSmoothEdgePath(points: Point[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  if (points.length === 2) {
    const [a, b] = points;
    const cx = (a.x + b.x) / 2;
    return `M ${a.x} ${a.y} C ${cx} ${a.y}, ${cx} ${b.y}, ${b.x} ${b.y}`;
  }

  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i];
    const next = points[i + 1];
    const midX = (prev.x + next.x) / 2;
    const midY = (prev.y + next.y) / 2;
    d += ` Q ${prev.x} ${prev.y}, ${midX} ${midY}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}

export function polylineLength(points: Point[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    len += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return Math.max(len, 1);
}

/**
 * Sample a smooth position and tangent angle (degrees) at normalized progress t in [0, 1]
 * using quadratic midpoint interpolation matching buildSmoothEdgePath.
 */
export function sampleSmoothEdge(
  points: Point[],
  tInput: number
): { x: number; y: number; angleDeg: number } {
  const t = clamp01(tInput);
  if (points.length < 2) {
    return { x: points[0]?.x ?? 960, y: points[0]?.y ?? 540, angleDeg: 0 };
  }

  // Subdivide into dense polyline segments for uniform-speed arc-length sampling
  const dense: Point[] = [];
  const samplesPerSeg = 14;

  if (points.length === 2) {
    const [a, b] = points;
    const cx = (a.x + b.x) / 2;
    for (let s = 0; s <= samplesPerSeg; s++) {
      const u = s / samplesPerSeg;
      const mt = 1 - u;
      const x =
        mt * mt * mt * a.x +
        3 * mt * mt * u * cx +
        3 * mt * u * u * cx +
        u * u * u * b.x;
      const y =
        mt * mt * mt * a.y +
        3 * mt * mt * u * a.y +
        3 * mt * u * u * b.y +
        u * u * u * b.y;
      dense.push({ x, y });
    }
  } else {
    let curr = points[0];
    dense.push(curr);
    for (let i = 1; i < points.length - 1; i++) {
      const ctrl = points[i];
      const next = points[i + 1];
      const end =
        i === points.length - 2
          ? next
          : { x: (ctrl.x + next.x) / 2, y: (ctrl.y + next.y) / 2 };
      for (let s = 1; s <= samplesPerSeg; s++) {
        const u = s / samplesPerSeg;
        const mt = 1 - u;
        dense.push({
          x: mt * mt * curr.x + 2 * mt * u * ctrl.x + u * u * end.x,
          y: mt * mt * curr.y + 2 * mt * u * ctrl.y + u * u * end.y,
        });
      }
      curr = end;
    }
  }

  // Arc-length lookup
  const cumLengths: number[] = [0];
  let total = 0;
  for (let i = 1; i < dense.length; i++) {
    total += Math.hypot(dense[i].x - dense[i - 1].x, dense[i].y - dense[i - 1].y);
    cumLengths.push(total);
  }

  const targetDist = t * Math.max(total, 1e-4);
  let idx = 1;
  while (idx < cumLengths.length - 1 && cumLengths[idx] < targetDist) {
    idx++;
  }

  const prevDist = cumLengths[idx - 1];
  const segDist = Math.max(cumLengths[idx] - prevDist, 1e-4);
  const localT = clamp01((targetDist - prevDist) / segDist);
  const p0 = dense[idx - 1];
  const p1 = dense[idx];

  const x = p0.x + (p1.x - p0.x) * localT;
  const y = p0.y + (p1.y - p0.y) * localT;
  const angleDeg = (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI;
  return { x, y, angleDeg };
}

export interface CameraState {
  cx: number;
  cy: number;
  zoom: number;
}

export function findActiveActAndBeat(plan: VideoPlan, frame: number) {
  let actIndex = plan.acts.length - 1;
  for (let i = 0; i < plan.acts.length; i++) {
    const act = plan.acts[i];
    const nextStart = plan.acts[i + 1]?.startFrame ?? plan.totalDurationInFrames;
    if (frame >= act.startFrame && frame < nextStart) {
      actIndex = i;
      break;
    }
  }

  const act: Act = plan.acts[actIndex] ?? plan.acts[0];
  const localFrame = Math.max(0, frame - act.startFrame);

  let beatIndex = act.beats.length - 1;
  for (let i = 0; i < act.beats.length; i++) {
    if (localFrame >= act.beats[i].startFrame && localFrame < act.beats[i].endFrame) {
      beatIndex = i;
      break;
    }
  }

  const beat = act.beats[beatIndex] ?? act.beats[0];
  return { act, actIndex, beat, beatIndex, localFrame };
}

function getCameraGoalForBeat(
  plan: VideoPlan,
  act: Act,
  beatIdx: number,
  nodeMap: Map<string, ArchNode>,
  edgeMap: Map<string, ArchEdge>
): CameraState {
  const beat = act.beats[beatIdx] ?? act.beats[0];
  const fallback: CameraState = { cx: 960, cy: 520, zoom: 1.0 };

  if (act.type === "hook" || act.type === "insight" || act.type === "recap") {
    return fallback;
  }

  if (act.type === "architecture") {
    return { cx: 960, cy: 530, zoom: 0.96 };
  }

  if (act.type === "request_flow" && beat.action.kind === "send_packet") {
    const edge = edgeMap.get(beat.action.edgeId);
    if (edge) {
      const pts = getEdgePoints(edge, nodeMap);
      const mid = sampleSmoothEdge(pts, 0.52);
      // Gentle cinematic pan & 1.07x zoom so peripheral nodes never clip off-screen
      return {
        cx: Math.max(895, Math.min(1025, 960 + (mid.x - 960) * 0.25)),
        cy: Math.max(495, Math.min(550, 520 + (mid.y - 520) * 0.25)),
        zoom: 1.07,
      };
    }
  }

  if (act.type === "code_lens" && beat.action.kind === "spotlight_code") {
    const spotlightId = beat.action.spotlightId;
    const spot = plan.codeSpotlights.find((s) => s.id === spotlightId);
    const node = spot ? nodeMap.get(spot.nodeId) : undefined;
    if (node?.layout) {
      return {
        cx: 960 + (node.layout.x - 960) * 0.65,
        cy: 520 + (node.layout.y - 520) * 0.65,
        zoom: 1.48,
      };
    }
    return { cx: 960, cy: 520, zoom: 1.35 };
  }

  return fallback;
}

/**
 * Continuous smooth Virtual Camera across all acts & beats (no jarring jump cuts).
 */
export function computeContinuousCamera(
  plan: VideoPlan,
  frame: number,
  nodeMap: Map<string, ArchNode>,
  edgeMap: Map<string, ArchEdge>
): CameraState {
  const { act, actIndex, beat, beatIndex, localFrame } = findActiveActAndBeat(plan, frame);
  const target = getCameraGoalForBeat(plan, act, beatIndex, nodeMap, edgeMap);

  // Determine previous beat's camera goal for silky beat-to-beat interpolation
  let prev: CameraState = { cx: 960, cy: 520, zoom: 1.0 };
  if (beatIndex > 0) {
    prev = getCameraGoalForBeat(plan, act, beatIndex - 1, nodeMap, edgeMap);
  } else if (actIndex > 0) {
    const prevAct = plan.acts[actIndex - 1];
    prev = getCameraGoalForBeat(
      plan,
      prevAct,
      prevAct.beats.length - 1,
      nodeMap,
      edgeMap
    );
  }

  const transitionFrames = 38; // ~0.63s at 60fps
  const elapsedInBeat = Math.max(0, localFrame - beat.startFrame);
  const t = easeInOutCubic(elapsedInBeat / transitionFrames);

  // Add subtle continuous cinematic breathing drift
  const driftZoom = Math.sin(frame / 140) * 0.012;

  return {
    cx: prev.cx + (target.cx - prev.cx) * t,
    cy: prev.cy + (target.cy - prev.cy) * t,
    zoom: prev.zoom + (target.zoom - prev.zoom) * t + driftZoom,
  };
}
