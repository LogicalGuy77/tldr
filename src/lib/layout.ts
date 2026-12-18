import dagre from "@dagrejs/dagre";
import { ArchEdge, ArchNode, VIDEO_HEIGHT, VIDEO_WIDTH } from "./schema";

const NODE_WIDTH = 270;
const NODE_HEIGHT = 104;

// Safe inner stage inside 1920x1080 leaving room for top title bar and bottom captions
const STAGE_LEFT = 150;
const STAGE_RIGHT = VIDEO_WIDTH - 150;
const STAGE_TOP = 190;
const STAGE_BOTTOM = VIDEO_HEIGHT - 220;

export function computeArchitectureLayout(
  nodes: ArchNode[],
  edges: ArchEdge[]
): { nodes: ArchNode[]; edges: ArchEdge[] } {
  const g = new dagre.graphlib.Graph();
  g.setGraph({
    rankdir: "LR",
    nodesep: 84,
    ranksep: 175,
    marginx: 40,
    marginy: 40,
    edgesep: 38,
  });
  g.setDefaultEdgeLabel(() => ({}));

  for (const node of nodes) {
    g.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }

  for (const edge of edges) {
    if (edge.from !== edge.to && g.hasNode(edge.from) && g.hasNode(edge.to)) {
      g.setEdge(edge.from, edge.to);
    }
  }

  dagre.layout(g);

  // Measure bounding box to center and scale cleanly inside the 16:9 safe stage
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const node of nodes) {
    const pos = g.node(node.id);
    if (!pos) continue;
    minX = Math.min(minX, pos.x - NODE_WIDTH / 2);
    maxX = Math.max(maxX, pos.x + NODE_WIDTH / 2);
    minY = Math.min(minY, pos.y - NODE_HEIGHT / 2);
    maxY = Math.max(maxY, pos.y + NODE_HEIGHT / 2);
  }

  const rawWidth = Math.max(maxX - minX, 1);
  const rawHeight = Math.max(maxY - minY, 1);
  const availWidth = STAGE_RIGHT - STAGE_LEFT;
  const availHeight = STAGE_BOTTOM - STAGE_TOP;

  // Never stretch awkwardly past 1.05x, only shrink proportionally when needed
  const scale = Math.min(availWidth / rawWidth, availHeight / rawHeight, 1.05);
  const scaledWidth = rawWidth * scale;
  const scaledHeight = rawHeight * scale;
  const offsetX = STAGE_LEFT + (availWidth - scaledWidth) / 2 - minX * scale;
  const offsetY = STAGE_TOP + (availHeight - scaledHeight) / 2 - minY * scale;

  const transformPoint = (x: number, y: number) => ({
    x: Math.round(x * scale + offsetX),
    y: Math.round(y * scale + offsetY),
  });

  const laidOutNodes: ArchNode[] = nodes.map((node) => {
    const pos = g.node(node.id);
    const center = pos ? transformPoint(pos.x, pos.y) : { x: VIDEO_WIDTH / 2, y: VIDEO_HEIGHT / 2 };
    const width = Math.round(NODE_WIDTH * scale);
    const height = Math.round(NODE_HEIGHT * scale);
    return {
      ...node,
      layout: {
        x: center.x,
        y: center.y,
        width,
        height,
      },
    };
  });

  const laidOutEdges: ArchEdge[] = edges.map((edge) => {
    const dagreEdge = g.edge(edge.from, edge.to);
    const points = dagreEdge?.points?.map((p) => transformPoint(p.x, p.y));
    return {
      ...edge,
      points,
    };
  });

  return { nodes: laidOutNodes, edges: laidOutEdges };
}
