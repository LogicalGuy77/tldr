import * as THREE from "three";
import type { Act, ArchEdge, ArchNode, Beat, VideoPlan } from "./schema";
import {
  B1B,
  clamp01,
  easeInOutCubic,
  easeOutCubic,
  getEdgePoints,
  sampleSmoothEdge,
  type CameraState,
} from "@/remotion/theme";

function roundedRect(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + rad, y);
  c.arcTo(x + w, y, x + w, y + h, rad);
  c.arcTo(x + w, y + h, x, y + h, rad);
  c.arcTo(x, y + h, x, y, rad);
  c.arcTo(x, y, x + w, y, rad);
  c.closePath();
}

function wrapLines(
  c: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  maxLines: number
): string[] {
  const words = String(text ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (c.measureText(next).width <= maxW) {
      cur = next;
    } else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

function formatCleanPath(filePath: string): string {
  const parts = filePath.split("/").filter(Boolean);
  if (parts.length <= 2) return filePath;
  const tail = `${parts[parts.length - 2]}/${parts[parts.length - 1]}`;
  return tail.length <= 28 ? tail : parts[parts.length - 1].slice(0, 26);
}

/**
 * Build the 3D Intro Sting sculpture in a Three.js scene for offscreen WebGL rendering.
 */
export function buildIntroThreeScene(scene: THREE.Scene) {
  scene.background = new THREE.Color("#050811");
  scene.fog = new THREE.Fog("#050811", 6.0, 20.5);

  scene.add(new THREE.AmbientLight("#94A3B8", 0.58));
  const dir = new THREE.DirectionalLight("#E0F2FE", 1.15);
  dir.position.set(0, 6, 5);
  const p1 = new THREE.PointLight(B1B.cyan, 32);
  p1.position.set(4.5, 3.2, 4.5);
  const p2 = new THREE.PointLight(B1B.gold, 20);
  p2.position.set(-4.5, -2.0, 3.8);
  scene.add(dir, p1, p2);

  const hero = new THREE.Group();
  hero.position.set(0, 0.08, -0.6);

  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.48, 1),
    new THREE.MeshStandardMaterial({
      color: "#0B1930",
      emissive: "#0C2A44",
      emissiveIntensity: 0.65,
      metalness: 0.8,
      roughness: 0.22,
      flatShading: true,
      transparent: true,
      opacity: 0.72,
    })
  );
  const lattice = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.56, 1),
    new THREE.MeshBasicMaterial({
      color: B1B.cyan,
      wireframe: true,
      transparent: true,
      opacity: 0.44,
    })
  );
  const ring1 = new THREE.Mesh(
    new THREE.TorusGeometry(2.32, 0.017, 12, 96),
    new THREE.MeshStandardMaterial({
      color: B1B.cyan,
      emissive: B1B.cyan,
      emissiveIntensity: 0.85,
      transparent: true,
      opacity: 0.68,
    })
  );
  ring1.rotation.set(0.68, 0.28, 0);

  const ring2 = new THREE.Mesh(
    new THREE.TorusGeometry(2.86, 0.013, 12, 96),
    new THREE.MeshStandardMaterial({
      color: B1B.gold,
      emissive: B1B.gold,
      emissiveIntensity: 0.75,
      transparent: true,
      opacity: 0.48,
    })
  );
  ring2.rotation.set(-0.64, -0.34, 0.2);

  hero.add(core, lattice, ring1, ring2);
  scene.add(hero);

  // Receding perspective floor grid
  const pos: number[] = [];
  for (let x = -14; x <= 14; x += 1) pos.push(x, 0, 4, x, 0, -18);
  for (let z = -18; z <= 4; z += 1) pos.push(-14, 0, z, 14, 0, z);
  const gridGeo = new THREE.BufferGeometry();
  gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  const floor = new THREE.LineSegments(
    gridGeo,
    new THREE.LineBasicMaterial({ color: B1B.cyan, transparent: true, opacity: 0.18 })
  );
  floor.position.set(0, -2.35, 0);
  scene.add(floor);

  return {
    update(camera: THREE.PerspectiveCamera, frame: number, fps: number, durFrames: number) {
      const t = frame / Math.max(fps, 1);
      const progress = clamp01(frame / Math.max(durFrames, 1));
      const eased = easeOutCubic(progress);

      camera.position.set(
        Math.sin(progress * Math.PI) * 0.42,
        0.42 - eased * 0.28,
        8.4 - eased * 1.45
      );
      camera.lookAt(0, -0.02, 0);
      camera.updateProjectionMatrix();

      const sc = 0.84 + eased * 0.18;
      hero.scale.set(sc, sc, sc);
      core.rotation.set(0.32 + t * 0.48, 0.65 + t * 0.72, t * 0.22);
      lattice.rotation.copy(core.rotation);
      ring1.rotation.z = t * 0.4;
      ring2.rotation.z = -t * 0.3;
    },
  };
}

export function drawIntroOverlay2D(
  c: CanvasRenderingContext2D,
  repoFullName: string,
  frame: number,
  fps: number,
  durationInFrames: number
) {
  const fadeOut = clamp01((durationInFrames - frame) / Math.max(Math.round(fps * 0.35), 1));
  const p = easeOutCubic(clamp01(frame / Math.max(Math.round(fps * 0.6), 1)));
  const underlineP = Math.max(0.45, easeOutCubic(clamp01((frame - 3) / Math.max(Math.round(fps * 0.55), 1))));

  c.save();
  c.globalAlpha = fadeOut;

  // Radial contrast halo behind lockup
  const rad = c.createRadialGradient(960, 520, 40, 960, 520, 380);
  rad.addColorStop(0, "rgba(5, 8, 17, 0.74)");
  rad.addColorStop(0.55, "rgba(5, 8, 17, 0.34)");
  rad.addColorStop(1, "rgba(5, 8, 17, 0)");
  c.fillStyle = rad;
  c.fillRect(540, 160, 840, 700);

  // Horizontal editorial hairline
  c.strokeStyle = B1B.cyan;
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(960 - 150 * underlineP, 566);
  c.lineTo(960 + 150 * underlineP, 566);
  c.stroke();

  // Lowercase tldr; serif lockup
  const yOff = (1 - p) * 14;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = "600 132px Georgia, 'Times New Roman', serif";
  const tldrW = c.measureText("t l d r").width;
  c.fillStyle = "#FFFFFF";
  c.fillText("t l d r", 960 - 26, 488 + yOff);
  c.fillStyle = B1B.cyan;
  c.fillText(";", 960 + tldrW / 2 + 12, 488 + yOff);

  // Repo subtitle
  c.font = "500 22px 'JetBrains Mono', monospace";
  c.fillStyle = "#94A3B8";
  c.fillText(repoFullName, 960, 616 + yOff);
  c.restore();
}

export function drawThreeHud2D(c: CanvasRenderingContext2D, headline: string) {
  c.save();
  c.font = "600 28px Georgia, serif";
  const textW = Math.min(1100, c.measureText(headline).width);
  const totalW = Math.min(1320, textW + 140);
  const x = 960 - totalW / 2;
  const y = 64;

  c.fillStyle = "rgba(5, 8, 17, 0.74)";
  c.fillRect(x, y, totalW, 52);
  c.fillStyle = "rgba(88, 196, 221, 0.38)";
  c.fillRect(x, y + 51, totalW, 1.5);

  c.textAlign = "left";
  c.textBaseline = "middle";
  c.font = "700 14px 'JetBrains Mono', monospace";
  c.fillStyle = B1B.cyan;
  c.fillText("3D VIEW", x + 22, y + 26);

  c.font = "600 27px Georgia, serif";
  c.fillStyle = "#F8FAFC";
  const clipped = wrapLines(c, headline, totalW - 125, 1)[0] ?? headline;
  c.fillText(clipped, x + 104, y + 26);
  c.restore();
}

export function drawNumberPlane2D(
  c: CanvasRenderingContext2D,
  camera: CameraState
) {
  c.save();
  c.fillStyle = B1B.bg;
  c.fillRect(0, 0, 1920, 1080);

  const rad = c.createRadialGradient(960, 450, 60, 960, 450, 960);
  rad.addColorStop(0, "rgba(35, 107, 142, 0.22)");
  rad.addColorStop(0.55, "rgba(11, 17, 32, 0.35)");
  rad.addColorStop(1, "rgba(5, 8, 17, 0.96)");
  c.fillStyle = rad;
  c.fillRect(0, 0, 1920, 1080);

  const px = (960 - camera.cx) * 0.32;
  const py = (540 - camera.cy) * 0.32;
  const pScale = 1 + (camera.zoom - 1) * 0.32;

  c.translate(960 + px, 540 + py);
  c.scale(pScale, pScale);
  c.translate(-960, -540);

  c.strokeStyle = "rgba(88, 196, 221, 0.06)";
  c.lineWidth = 1;
  c.beginPath();
  for (let x = -384; x <= 2304; x += 64) {
    c.moveTo(x, -256);
    c.lineTo(x, 1344);
  }
  for (let y = -256; y <= 1344; y += 64) {
    c.moveTo(-384, y);
    c.lineTo(2304, y);
  }
  c.stroke();

  c.strokeStyle = "rgba(88, 196, 221, 0.16)";
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(-384, 540);
  c.lineTo(2304, 540);
  c.moveTo(960, -256);
  c.lineTo(960, 1344);
  c.stroke();
  c.restore();
}

export function drawArchitectureGraph2D(
  c: CanvasRenderingContext2D,
  plan: VideoPlan,
  camera: CameraState,
  activeAct: Act,
  activeBeat: Beat,
  actLocalFrame: number,
  globalFrame: number,
  fps: number,
  opacity: number
) {
  if (opacity <= 0.01) return;

  const nodeMap = new Map<string, ArchNode>(plan.architecture.nodes.map((n) => [n.id, n]));
  const layerMap = new Map(plan.architecture.layers.map((l) => [l.id, l]));
  const act2 = plan.acts.find((a) => a.type === "architecture");
  const nodeRevealStart = new Map<string, number>();
  const edgeRevealStart = new Map<string, number>();

  if (act2) {
    let fallbackNodeOrder = 0;
    for (const b of act2.beats) {
      const bDur = Math.max(b.endFrame - b.startFrame, 24);
      if (b.action.kind === "reveal_nodes") {
        const step = Math.round((bDur * 0.65) / Math.max(b.action.nodeIds.length, 1));
        b.action.nodeIds.forEach((id, idx) => {
          if (!nodeRevealStart.has(id)) {
            nodeRevealStart.set(id, act2.startFrame + b.startFrame + idx * step);
          }
        });
      }
      if (b.action.kind === "draw_edges") {
        const step = Math.round((bDur * 0.68) / Math.max(b.action.edgeIds.length, 1));
        b.action.edgeIds.forEach((id, idx) => {
          if (!edgeRevealStart.has(id)) {
            edgeRevealStart.set(id, act2.startFrame + b.startFrame + idx * step);
          }
        });
      }
    }
    for (const n of plan.architecture.nodes) {
      if (!nodeRevealStart.has(n.id)) {
        nodeRevealStart.set(n.id, act2.startFrame + fallbackNodeOrder++ * 16);
      }
    }
    const edgeBase = act2.startFrame + Math.round(act2.durationInFrames * 0.58);
    plan.architecture.edges.forEach((e, idx) => {
      if (!edgeRevealStart.has(e.id)) {
        edgeRevealStart.set(e.id, edgeBase + idx * 12);
      }
    });
  }

  const isFlowAct = activeAct.type === "request_flow";
  const activePacketAction =
    isFlowAct && activeBeat.action.kind === "send_packet" ? activeBeat.action : null;
  const beatDuration = Math.max(activeBeat.endFrame - activeBeat.startFrame, 1);
  const beatProgress = clamp01((actLocalFrame - activeBeat.startFrame) / beatDuration);
  const packetT = activePacketAction ? easeInOutCubic((beatProgress - 0.1) / 0.72) : 0;
  const activeEdgeObj = activePacketAction
    ? plan.architecture.edges.find((e) => e.id === activePacketAction.edgeId)
    : undefined;

  const latestAct2Node =
    activeAct.type === "architecture"
      ? plan.architecture.nodes
          .filter((n) => (nodeRevealStart.get(n.id) ?? 0) <= globalFrame)
          .sort(
            (a, b) =>
              (nodeRevealStart.get(b.id) ?? 0) - (nodeRevealStart.get(a.id) ?? 0)
          )[0]
      : undefined;

  c.save();
  c.globalAlpha = opacity;

  // Virtual Camera World Transform
  c.save();
  c.translate(960, 520);
  c.scale(camera.zoom, camera.zoom);
  c.translate(-camera.cx, -camera.cy);

  // 1. Layer bands
  for (const layer of plan.architecture.layers) {
    const members = plan.architecture.nodes.filter((n) => n.layerId === layer.id && n.layout);
    if (members.length === 0) continue;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const m of members) {
      const l = m.layout!;
      minX = Math.min(minX, l.x - l.width / 2);
      maxX = Math.max(maxX, l.x + l.width / 2);
      minY = Math.min(minY, l.y - l.height / 2);
      maxY = Math.max(maxY, l.y + l.height / 2);
    }
    if (maxY - minY > 180) continue;
    const bx = minX - 24, by = minY - 42, bw = maxX - minX + 48, bh = maxY - minY + 66;
    c.save();
    roundedRect(c, bx, by, bw, bh, 20);
    c.fillStyle = `${layer.color}10`;
    c.fill();
    c.strokeStyle = `${layer.color}44`;
    c.lineWidth = 1.5;
    c.setLineDash([6, 6]);
    c.stroke();
    c.setLineDash([]);
    c.font = "700 13px 'JetBrains Mono', monospace";
    c.fillStyle = layer.color;
    c.textAlign = "left";
    c.textBaseline = "top";
    c.fillText(layer.label.toUpperCase(), bx + 18, by + 12);
    c.restore();
  }

  // 2. Edges
  for (const edge of plan.architecture.edges) {
    const startF = edgeRevealStart.get(edge.id) ?? 0;
    const drawP = easeOutCubic(clamp01((globalFrame - startF) / Math.max(12, Math.round(fps * 0.55))));
    if (drawP <= 0.01) continue;

    const pts = getEdgePoints(edge, nodeMap);
    const isActive = activeEdgeObj?.id === edge.id;
    const strokeCol = isActive ? B1B.yellow : "#7DD3FC";
    const steps = 28;
    const maxS = Math.max(1, Math.round(steps * drawP));

    c.save();
    c.strokeStyle = strokeCol;
    c.globalAlpha = opacity * (isActive ? 0.98 : isFlowAct ? 0.42 : 0.75);
    c.lineWidth = isActive ? 4.4 : 2.6;
    c.lineCap = "round";
    c.beginPath();
    const p0 = sampleSmoothEdge(pts, 0);
    c.moveTo(p0.x, p0.y);
    for (let s = 1; s <= maxS; s++) {
      const pt = sampleSmoothEdge(pts, (s / steps) * (drawP / (maxS / steps)));
      c.lineTo(pt.x, pt.y);
    }
    c.stroke();

    if (drawP > 0.85) {
      const tip = sampleSmoothEdge(pts, 1);
      const rad = (tip.angleDeg * Math.PI) / 180;
      c.fillStyle = strokeCol;
      c.beginPath();
      c.moveTo(tip.x, tip.y);
      c.lineTo(tip.x - 13 * Math.cos(rad - 0.45), tip.y - 13 * Math.sin(rad - 0.45));
      c.lineTo(tip.x - 13 * Math.cos(rad + 0.45), tip.y - 13 * Math.sin(rad + 0.45));
      c.closePath();
      c.fill();
    }
    c.restore();
  }

  // 3. Nodes
  for (const node of plan.architecture.nodes) {
    if (!node.layout) continue;
    const startF = nodeRevealStart.get(node.id) ?? 0;
    const nProg = easeOutCubic(clamp01((globalFrame - startF) / Math.max(10, Math.round(fps * 0.4))));
    if (nProg <= 0.01) continue;

    const { x: cx, y: cy, width, height } = node.layout;
    const left = cx - width / 2;
    const top = cy - height / 2;
    const layerColor = layerMap.get(node.layerId)?.color ?? B1B.cyan;
    const isSource = activeEdgeObj?.from === node.id;
    const isTarget = activeEdgeObj?.to === node.id;
    const isSpot = latestAct2Node?.id === node.id;
    const dim = isFlowAct && !isSource && !isTarget ? 0.52 : 1;
    const borderCol = isTarget ? B1B.yellow : isSource ? B1B.cyan : layerColor;

    c.save();
    c.globalAlpha = opacity * nProg * dim;

    // Shadow + card fill
    roundedRect(c, left + 2, top + 10, width, height, 16);
    c.fillStyle = "rgba(0,0,0,0.48)";
    c.fill();

    roundedRect(c, left, top, width, height, 16);
    c.fillStyle = "rgba(12, 19, 36, 0.96)";
    c.fill();
    c.strokeStyle = borderCol;
    c.lineWidth = isSource || isTarget || isSpot ? 2.8 : 1.9;
    c.stroke();

    // Icon badge
    roundedRect(c, left + 16, cy - 22, 44, 44, 11);
    c.fillStyle = `${borderCol}22`;
    c.fill();
    c.strokeStyle = `${borderCol}77`;
    c.lineWidth = 1.2;
    c.stroke();
    c.fillStyle = borderCol;
    c.beginPath();
    c.arc(left + 38, cy, 7, 0, Math.PI * 2);
    c.fill();

    // Texts
    c.textAlign = "left";
    c.textBaseline = "top";
    c.font = "700 10.5px 'JetBrains Mono', monospace";
    c.fillStyle = borderCol;
    c.fillText((layerMap.get(node.layerId)?.label ?? "MODULE").toUpperCase().slice(0, 22), left + 74, top + 18);

    c.font = "700 19px Inter, system-ui, sans-serif";
    c.fillStyle = B1B.white;
    const labelStr = node.label.length > 22 ? `${node.label.slice(0, 21)}…` : node.label;
    c.fillText(labelStr, left + 74, cy - 8);

    c.font = "500 12.5px 'JetBrains Mono', monospace";
    c.fillStyle = "#94A3B8";
    c.fillText(formatCleanPath(node.filePath), left + 74, top + height - 26);

    c.restore();
  }

  // 4. Active packet comet + non-overlapping edge verb label
  if (activeEdgeObj && beatProgress >= 0.08) {
    const pts = getEdgePoints(activeEdgeObj, nodeMap);
    const head = sampleSmoothEdge(pts, packetT);
    const mid = sampleSmoothEdge(pts, 0.5);
    const fL = nodeMap.get(activeEdgeObj.from)?.layout;
    const tL = nodeMap.get(activeEdgeObj.to)?.layout;
    const isShortH =
      fL && tL && Math.abs(fL.y - tL.y) < 40 && Math.abs(fL.x - tL.x) - (fL.width + tL.width) / 2 < 240;
    const labelY = isShortH ? Math.min(fL!.y - fL!.height / 2, tL!.y - tL!.height / 2) - 56 : mid.y - 26;

    // Packet comet + trail
    for (const [idx, d] of [0.025, 0.055, 0.09, 0.13].entries()) {
      const tp = sampleSmoothEdge(pts, Math.max(0, packetT - d));
      c.fillStyle = B1B.yellow;
      c.globalAlpha = opacity * (0.5 - idx * 0.1);
      c.beginPath();
      c.arc(tp.x, tp.y, 9 - idx * 1.5, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = opacity * 0.25;
    c.fillStyle = B1B.yellow;
    c.beginPath();
    c.arc(head.x, head.y, 22, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = opacity;
    c.beginPath();
    c.arc(head.x, head.y, 11, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#FFFFFF";
    c.beginPath();
    c.arc(head.x, head.y, 5, 0, Math.PI * 2);
    c.fill();

    // Verb pill
    const shortLbl = activeEdgeObj.label.length > 28 ? `${activeEdgeObj.label.slice(0, 26)}…` : activeEdgeObj.label;
    c.font = "600 13.5px 'JetBrains Mono', monospace";
    const pillW = Math.min(c.measureText(shortLbl).width + 28, 264);
    roundedRect(c, mid.x - pillW / 2, labelY - 13, pillW, 26, 7);
    c.fillStyle = "rgba(5, 8, 17, 0.96)";
    c.fill();
    c.strokeStyle = B1B.yellow;
    c.lineWidth = 1.4;
    c.stroke();
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = B1B.yellow;
    c.fillText(shortLbl, mid.x, labelY + 1);
  }

  c.restore(); // end camera transform

  // 5. Floating top editorial callout strip
  if (activePacketAction) {
    const flowIdx = activeAct.beats.findIndex((b) => b.id === activeBeat.id);
    const barText = `${flowIdx + 1}/${activeAct.beats.length}   ${activePacketAction.payloadBefore}   →   ${activePacketAction.payloadAfter}`;
    c.font = "600 22px Georgia, serif";
    const tw = Math.min(1560, c.measureText(barText).width + 56);
    c.fillStyle = "rgba(5, 8, 17, 0.78)";
    c.fillRect(960 - tw / 2, 70, tw, 46);
    c.fillStyle = "rgba(255, 255, 0, 0.4)";
    c.fillRect(960 - tw / 2, 115, tw, 1.5);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = "#F8FAFC";
    c.fillText(wrapLines(c, barText, 1520, 1)[0] ?? barText, 960, 93);
  } else if (activeAct.type === "architecture") {
    const tag = latestAct2Node ? latestAct2Node.label.toUpperCase() : "ARCHITECTURE";
    const role = latestAct2Node ? latestAct2Node.role : plan.repo.architecturePattern;
    const barText = `${tag}   ·   ${role}`;
    c.font = "600 22px Georgia, serif";
    const tw = Math.min(1480, c.measureText(barText).width + 56);
    c.fillStyle = "rgba(5, 8, 17, 0.74)";
    c.fillRect(960 - tw / 2, 70, tw, 46);
    c.fillStyle = "rgba(88, 196, 221, 0.35)";
    c.fillRect(960 - tw / 2, 115, tw, 1.5);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = B1B.white;
    c.fillText(wrapLines(c, barText, 1440, 1)[0] ?? barText, 960, 93);
  }

  c.restore();
}

export function drawCodeLens2D(
  c: CanvasRenderingContext2D,
  plan: VideoPlan,
  activeBeat: Beat,
  actLocalFrame: number,
  fps: number,
  opacity: number
) {
  if (opacity <= 0.01) return;
  const spotId =
    activeBeat.action.kind === "spotlight_code"
      ? activeBeat.action.spotlightId
      : plan.codeSpotlights[0]?.id;
  const spot =
    plan.codeSpotlights.find((s) => s.id === spotId) ?? plan.codeSpotlights[0];
  if (!spot) return;

  const beatElapsed = Math.max(0, actLocalFrame - activeBeat.startFrame);
  const beatDur = Math.max(activeBeat.endFrame - activeBeat.startFrame, 30);
  const beamP = easeOutCubic(clamp01((beatElapsed - 6) / Math.max(14, Math.round(fps * 0.45))));
  const typingP = clamp01((beatElapsed - 8) / Math.min(beatDur * 0.32, Math.round(fps * 2)));
  const hlStart = activeBeat.action.kind === "spotlight_code" ? activeBeat.action.highlightStart : spot.highlightStart;
  const hlEnd = activeBeat.action.kind === "spotlight_code" ? activeBeat.action.highlightEnd : spot.highlightEnd;
  const calloutText = activeBeat.action.kind === "spotlight_code" && activeBeat.action.callout ? activeBeat.action.callout : spot.callout;

  c.save();
  c.globalAlpha = opacity;
  c.fillStyle = "rgba(5, 8, 17, 0.80)";
  c.fillRect(0, 0, 1920, 1080);

  // Main Code Panel (left)
  const panelX = 88, panelY = 96, panelW = 1180, rowH = 40;
  const panelH = Math.min(760, 94 + spot.lines.length * rowH + 24);
  roundedRect(c, panelX, panelY, panelW, panelH, 16);
  c.fillStyle = "rgba(7, 11, 22, 0.94)";
  c.fill();
  c.strokeStyle = "rgba(88, 196, 221, 0.42)";
  c.lineWidth = 2;
  c.stroke();

  // File header
  c.textAlign = "left";
  c.textBaseline = "middle";
  c.font = "600 19px 'JetBrains Mono', monospace";
  c.fillStyle = B1B.cyan;
  c.fillText(spot.filePath, panelX + 30, panelY + 36);
  const fpW = c.measureText(spot.filePath).width;
  c.fillStyle = B1B.yellow;
  c.font = "600 16px 'JetBrains Mono', monospace";
  c.fillText(`ƒ ${spot.symbolName}()`, panelX + 46 + fpW, panelY + 36);
  c.textAlign = "right";
  c.fillStyle = B1B.green;
  c.fillText(`L${hlStart}–L${hlEnd}`, panelX + panelW - 30, panelY + 36);

  c.strokeStyle = "rgba(51, 65, 85, 0.5)";
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(panelX, panelY + 66);
  c.lineTo(panelX + panelW, panelY + 66);
  c.stroke();

  // Pre-tokenized Shiki lines
  const hlRows = spot.lines.filter((l) => l.lineNumber >= hlStart && l.lineNumber <= hlEnd);
  const totalHlChars = Math.max(
    hlRows.reduce((a, l) => a + l.tokens.reduce((s, t) => s + t.content.length, 0), 0),
    1
  );
  const charBudget = Math.floor(typingP * totalHlChars);
  let consumed = 0;

  c.font = "500 22px 'JetBrains Mono', monospace";
  c.textAlign = "left";

  spot.lines.slice(0, 16).forEach((line, idx) => {
    const ry = panelY + 86 + idx * rowH;
    const isHl = line.lineNumber >= hlStart && line.lineNumber <= hlEnd;
    if (isHl) {
      c.fillStyle = "rgba(255, 255, 0, 0.13)";
      c.fillRect(panelX, ry - rowH / 2 + 4, panelW * beamP, rowH);
      c.fillStyle = B1B.yellow;
      c.fillRect(panelX, ry - rowH / 2 + 4, 4, rowH);
    }

    c.save();
    c.globalAlpha = opacity * (isHl ? 1 : 0.32);
    c.textAlign = "right";
    c.font = "500 16px 'JetBrains Mono', monospace";
    c.fillStyle = isHl ? B1B.yellow : "#475569";
    c.fillText(String(line.lineNumber), panelX + 76, ry + 4);

    c.textAlign = "left";
    c.font = "500 21px 'JetBrains Mono', monospace";
    const lineLen = line.tokens.reduce((s, t) => s + t.content.length, 0);
    let rem = isHl ? Math.max(0, Math.min(lineLen, charBudget - consumed)) : lineLen;
    if (isHl) consumed += lineLen;

    let tx = panelX + 102;
    for (const tok of line.tokens) {
      if (tx > panelX + panelW - 24) break;
      const piece = isHl ? tok.content.slice(0, rem) : tok.content;
      if (isHl) rem -= piece.length;
      if (!piece) continue;
      c.fillStyle = tok.color || "#E2E8F0";
      c.fillText(piece, tx, ry + 4);
      tx += c.measureText(piece).width;
    }
    c.restore();
  });

  // Right-side Teacher Callout Card
  const cardX = 1414, cardY = 260, cardW = 430, cardH = 310;
  roundedRect(c, cardX, cardY, cardW, cardH, 14);
  c.fillStyle = "rgba(10, 15, 28, 0.88)";
  c.fill();
  c.fillStyle = B1B.yellow;
  c.fillRect(cardX, cardY, 4, cardH);

  c.textAlign = "left";
  c.textBaseline = "top";
  c.font = "700 13px 'JetBrains Mono', monospace";
  c.fillStyle = B1B.yellow;
  c.fillText("WHY THESE LINES MATTER", cardX + 26, cardY + 26);

  c.font = "500 31px Georgia, serif";
  c.fillStyle = B1B.white;
  const callLines = wrapLines(c, calloutText, cardW - 52, 5);
  callLines.forEach((ln, i) => {
    c.fillText(ln, cardX + 26, cardY + 60 + i * 44);
  });

  c.restore();
}

export function drawKineticCaptions2D(
  c: CanvasRenderingContext2D,
  plan: VideoPlan,
  activeAct: Act,
  activeActIndex: number,
  actLocalFrame: number,
  globalFrame: number,
  totalFrames: number,
  fps: number,
  showCaptions: boolean
) {
  c.save();

  // 1. Top 3px gradient hairline progress bar
  const pct = clamp01(globalFrame / Math.max(totalFrames, 1));
  c.fillStyle = "rgba(148, 163, 184, 0.14)";
  c.fillRect(0, 0, 1920, 3);
  const grad = c.createLinearGradient(0, 0, 1920 * pct, 0);
  grad.addColorStop(0, B1B.cyan);
  grad.addColorStop(1, B1B.yellow);
  c.fillStyle = grad;
  c.fillRect(0, 0, 1920 * pct, 3);

  // 2. Top-left chapter watermark
  c.globalAlpha = 0.65;
  c.textAlign = "left";
  c.textBaseline = "top";
  c.font = "700 14px 'JetBrains Mono', monospace";
  c.fillStyle = B1B.cyan;
  const chapNum = `${String(activeActIndex + 1).padStart(2, "0")} / ${String(plan.acts.length).padStart(2, "0")}`;
  c.fillText(chapNum, 48, 28);
  c.font = "italic 20px Georgia, serif";
  c.fillStyle = "#E2E8F0";
  c.fillText(activeAct.title, 126, 24);
  c.globalAlpha = 1;

  // 3. Bottom broadcast karaoke caption pill
  if (showCaptions) {
    const activeCue = plan.captions.find(
      (cue) => globalFrame >= cue.startFrame && globalFrame <= cue.endFrame
    );
    if (activeCue) {
      const words = activeCue.text.split(/\s+/).filter(Boolean);
      const cueDur = Math.max(activeCue.endFrame - activeCue.startFrame, 1);
      const cueProg = clamp01((globalFrame - activeCue.startFrame) / cueDur);
      let activeWordIdx = Math.floor(cueProg * words.length);

      const timings = activeAct.wordTimings ?? [];
      if (timings.length > 0) {
        const curSec = actLocalFrame / fps;
        const cStart = (activeCue.startFrame - activeAct.startFrame) / fps;
        const cEnd = (activeCue.endFrame - activeAct.startFrame) / fps;
        const win = timings.filter((w) => w.startSec >= cStart - 0.08 && w.startSec <= cEnd + 0.08);
        if (win.length > 0) {
          let m = 0;
          for (let i = 0; i < win.length; i++) {
            if (curSec >= win[i].startSec - 0.03) m = i;
          }
          activeWordIdx = Math.min(m, Math.max(words.length - 1, 0));
        }
      }

      c.font = "500 28px Inter, system-ui, sans-serif";
      const totalW = Math.min(1460, c.measureText(activeCue.text).width + 64);
      const bx = 960 - totalW / 2;
      const by = 962;
      roundedRect(c, bx, by, totalW, 56, 12);
      c.fillStyle = "rgba(4, 6, 13, 0.80)";
      c.fill();

      c.textAlign = "left";
      c.textBaseline = "middle";
      const textStartX = 960 - c.measureText(activeCue.text).width / 2;
      let wx = textStartX;
      words.forEach((word, idx) => {
        c.fillStyle =
          idx === activeWordIdx
            ? B1B.yellow
            : idx < activeWordIdx
            ? B1B.white
            : "rgba(226, 232, 240, 0.72)";
        c.fillText(word, wx, by + 29);
        wx += c.measureText(`${word} `).width;
      });
    }
  }

  c.restore();
}
