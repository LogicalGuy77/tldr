import { ArchEdge, ArchNode, VIDEO_WIDTH } from "./schema";

const NODE_HEIGHT = 116;
const MIN_NODE_WIDTH = 300;
const MAX_NODE_WIDTH = 368;

// Safe inner stage inside 1920x1080 leaving generous room for top callout & bottom captions
const STAGE_LEFT = 120;
const STAGE_RIGHT = VIDEO_WIDTH - 120;
const TOP_ROW_Y = 350;
const BOTTOM_ROW_Y = 660;
const SINGLE_ROW_Y = 505;

function shortFileName(filePath: string): string {
  const parts = filePath.split("/").filter(Boolean);
  if (parts.length <= 2) return filePath;
  const tail = `${parts[parts.length - 2]}/${parts[parts.length - 1]}`;
  return tail.length <= 26 ? tail : parts[parts.length - 1].slice(0, 24);
}

function measureNodeWidth(node: ArchNode): number {
  const titleW = node.label.length * 11.8 + 104;
  const fileW = shortFileName(node.filePath).length * 8.2 + 104;
  return Math.round(Math.max(MIN_NODE_WIDTH, Math.min(MAX_NODE_WIDTH, Math.max(titleW, fileW))));
}

function topologicalOrder(nodes: ArchNode[], edges: ArchEdge[]): ArchNode[] {
  if (nodes.length <= 2) return nodes;
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const adj = new Map<string, string[]>();
  const inDeg = new Map<string, number>();

  for (const n of nodes) {
    adj.set(n.id, []);
    inDeg.set(n.id, 0);
  }
  for (const e of edges) {
    if (e.from !== e.to && nodeMap.has(e.from) && nodeMap.has(e.to)) {
      adj.get(e.from)!.push(e.to);
      inDeg.set(e.to, (inDeg.get(e.to) ?? 0) + 1);
    }
  }

  // Prefer the original first node (typically entry/API server) if there's a cycle
  const visited = new Set<string>();
  const ordered: ArchNode[] = [];

  const queue: string[] = [];
  for (const n of nodes) {
    if ((inDeg.get(n.id) ?? 0) === 0) queue.push(n.id);
  }
  if (queue.length === 0) {
    queue.push(nodes[0].id);
  }

  while (ordered.length < nodes.length) {
    if (queue.length === 0) {
      const nextUnvisited = nodes.find((n) => !visited.has(n.id));
      if (!nextUnvisited) break;
      queue.push(nextUnvisited.id);
    }
    const cur = queue.shift()!;
    if (visited.has(cur)) continue;
    visited.add(cur);
    const nodeObj = nodeMap.get(cur);
    if (nodeObj) ordered.push(nodeObj);

    for (const nxt of adj.get(cur) ?? []) {
      if (!visited.has(nxt)) {
        queue.push(nxt);
      }
    }
  }

  return ordered;
}

function routeEdgePoints(
  from: ArchNode,
  to: ArchNode,
  fromRow: number,
  toRow: number,
  fromIdxInRow: number,
  toIdxInRow: number
): Array<{ x: number; y: number }> {
  const fl = from.layout!;
  const tl = to.layout!;

  const fLeft = fl.x - fl.width / 2;
  const fRight = fl.x + fl.width / 2;
  const fTop = fl.y - fl.height / 2;
  const fBottom = fl.y + fl.height / 2;

  const tLeft = tl.x - tl.width / 2;
  const tRight = tl.x + tl.width / 2;
  const tTop = tl.y - tl.height / 2;
  const tBottom = tl.y + tl.height / 2;

  // Same row
  if (fromRow === toRow) {
    const isAdjacent = Math.abs(fromIdxInRow - toIdxInRow) === 1;
    if (isAdjacent) {
      if (tl.x > fl.x) {
        return [
          { x: fRight, y: fl.y },
          { x: Math.round((fRight + tLeft) / 2), y: fl.y },
          { x: tLeft, y: tl.y },
        ];
      }
      return [
        { x: fLeft, y: fl.y },
        { x: Math.round((fLeft + tRight) / 2), y: fl.y },
        { x: tRight, y: tl.y },
      ];
    }

    // Non-adjacent skip edge on the same row: arc cleanly above top row or below bottom row
    const arcY = fromRow === 0 ? Math.min(fTop, tTop) - 68 : Math.max(fBottom, tBottom) + 68;
    const startY = fromRow === 0 ? fTop : fBottom;
    const endY = fromRow === 0 ? tTop : tBottom;
    return [
      { x: fl.x, y: startY },
      { x: fl.x, y: arcY },
      { x: Math.round((fl.x + tl.x) / 2), y: arcY },
      { x: tl.x, y: arcY },
      { x: tl.x, y: endY },
    ];
  }

  // Top row -> Bottom row (smooth S-curve through the middle corridor)
  if (fromRow === 0 && toRow === 1) {
    const midY = Math.round((fBottom + tTop) / 2);
    if (Math.abs(fl.x - tl.x) < 90) {
      return [
        { x: fl.x, y: fBottom },
        { x: Math.round((fl.x + tl.x) / 2), y: midY },
        { x: tl.x, y: tTop },
      ];
    }
    return [
      { x: fl.x, y: fBottom },
      { x: fl.x, y: midY },
      { x: Math.round((fl.x + tl.x) / 2), y: midY },
      { x: tl.x, y: midY },
      { x: tl.x, y: tTop },
    ];
  }

  // Bottom row -> Top row (clean return path — e.g. Detokenizer streaming back to API Server)
  const midY = Math.round((tBottom + fTop) / 2);
  if (Math.abs(fl.x - tl.x) < 160) {
    return [
      { x: fl.x, y: fTop },
      { x: Math.round((fl.x + tl.x) / 2), y: midY },
      { x: tl.x, y: tBottom },
    ];
  }
  return [
    { x: fl.x, y: fTop },
    { x: fl.x, y: midY },
    { x: Math.round((fl.x + tl.x) / 2), y: midY },
    { x: tl.x, y: midY },
    { x: tl.x, y: tBottom },
  ];
}

function layoutRow(rowNodes: ArchNode[], y: number, reverseRightToLeft: boolean): void {
  if (rowNodes.length === 0) return;

  const widths = rowNodes.map(measureNodeWidth);
  const availWidth = STAGE_RIGHT - STAGE_LEFT;
  const totalCardsWidth = widths.reduce((a, b) => a + b, 0);
  const gapCount = Math.max(rowNodes.length - 1, 1);

  // Compute balanced spacing; shrink widths slightly ONLY if a row somehow exceeds 1680px
  let scale = 1;
  const minGap = 64;
  if (totalCardsWidth + gapCount * minGap > availWidth) {
    scale = (availWidth - gapCount * minGap) / totalCardsWidth;
  }

  const finalWidths = widths.map((w) => Math.max(260, Math.round(w * scale)));
  const finalTotalW = finalWidths.reduce((a, b) => a + b, 0);
  const maxGap = rowNodes.length <= 3 ? 130 : 96;
  const gap =
    rowNodes.length > 1
      ? Math.min(maxGap, Math.max(48, Math.floor((availWidth - finalTotalW) / (rowNodes.length - 1))))
      : 0;

  const spanW = finalTotalW + gap * Math.max(rowNodes.length - 1, 0);
  const startX = Math.round(STAGE_LEFT + (availWidth - spanW) / 2);

  // Build left-to-right visual slots
  const visualOrder = reverseRightToLeft ? [...rowNodes].reverse() : rowNodes;
  const visualWidths = reverseRightToLeft ? [...finalWidths].reverse() : finalWidths;

  let cursorX = startX;
  for (let i = 0; i < visualOrder.length; i++) {
    const w = visualWidths[i];
    const cx = Math.round(cursorX + w / 2);
    visualOrder[i].layout = {
      x: cx,
      y,
      width: w,
      height: NODE_HEIGHT,
    };
    cursorX += w + gap;
  }
}

export function computeArchitectureLayout(
  nodes: ArchNode[],
  edges: ArchEdge[]
): { nodes: ArchNode[]; edges: ArchEdge[] } {
  const ordered = topologicalOrder(nodes, edges).map((n) => ({ ...n }));
  const rowOf = new Map<string, number>();
  const idxInRow = new Map<string, number>();

  if (ordered.length <= 4) {
    layoutRow(ordered, SINGLE_ROW_Y, false);
    ordered.forEach((n, i) => {
      rowOf.set(n.id, 0);
      idxInRow.set(n.id, i);
    });
  } else {
    // Spacious 2-Row Serpentine Pipeline (ByteByteGo × Stripe style)
    // Top row flows Left -> Right; Bottom row flows Right -> Left so the return arrow glides up cleanly!
    const topCount = Math.ceil(ordered.length / 2);
    const topNodes = ordered.slice(0, topCount);
    const bottomNodes = ordered.slice(topCount);

    layoutRow(topNodes, TOP_ROW_Y, false);
    layoutRow(bottomNodes, BOTTOM_ROW_Y, true);

    topNodes.forEach((n, i) => {
      rowOf.set(n.id, 0);
      idxInRow.set(n.id, i);
    });
    // Store visual left-to-right index for adjacency detection
    const bottomVisual = [...bottomNodes].reverse();
    bottomVisual.forEach((n, i) => {
      rowOf.set(n.id, 1);
      idxInRow.set(n.id, i);
    });
  }

  const laidOutMap = new Map(ordered.map((n) => [n.id, n]));
  const laidOutNodes: ArchNode[] = nodes.map((orig) => laidOutMap.get(orig.id) ?? orig);

  const laidOutEdges: ArchEdge[] = edges.map((edge) => {
    const fromNode = laidOutMap.get(edge.from);
    const toNode = laidOutMap.get(edge.to);
    if (!fromNode?.layout || !toNode?.layout) return edge;
    const points = routeEdgePoints(
      fromNode,
      toNode,
      rowOf.get(edge.from) ?? 0,
      rowOf.get(edge.to) ?? 0,
      idxInRow.get(edge.from) ?? 0,
      idxInRow.get(edge.to) ?? 0
    );
    return {
      ...edge,
      points,
    };
  });

  return { nodes: laidOutNodes, edges: laidOutEdges };
}
