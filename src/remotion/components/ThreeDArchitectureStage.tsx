import { useThree } from "@react-three/fiber";
import { ThreeCanvas } from "@remotion/three";
import React, { useEffect, useLayoutEffect, useMemo } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import type { Act, ArchNode, Beat, VideoPlan } from "@/lib/schema";
import { B1B, clamp01, easeInOutCubic, type CameraState } from "../theme";
import { WebGLBoundary } from "./WebGLBoundary";

interface ThreeDArchitectureStageProps {
  plan: VideoPlan;
  camera: CameraState;
  activeAct: Act;
  activeBeat: Beat;
  actLocalFrame: number;
  visibilityOpacity: number;
}

interface FloatingMote {
  x: number;
  y: number;
  z: number;
  size: number;
  phase: number;
  color: string;
}

const STAGE_MOTES: FloatingMote[] = Array.from({ length: 28 }, (_, i) => {
  const s1 = Math.sin(i * 15.73 + 2.3) * 43758.5453;
  const s2 = Math.sin(i * 67.41 + 5.9) * 24634.6345;
  const s3 = Math.sin(i * 31.19 + 8.4) * 19283.1234;
  const f1 = s1 - Math.floor(s1);
  const f2 = s2 - Math.floor(s2);
  const f3 = s3 - Math.floor(s3);
  return {
    x: (f1 - 0.5) * 18,
    y: -1.6 + f2 * 5.6,
    z: -4.8 - f3 * 10.5,
    size: 0.036 + (i % 3) * 0.018,
    phase: i * 0.85,
    color: i % 5 === 0 ? B1B.gold : i % 2 === 0 ? B1B.cyan : "#64748B",
  };
});

/**
 * Project a 2D architecture node onto the deep horizon floor band below the 2D cards,
 * creating clean 3D architectural reflection beacons without ever colliding with card text.
 */
function projectNodeToFloorBeacon(node: ArchNode): THREE.Vector3 {
  const lx = node.layout?.x ?? 960;
  const ly = node.layout?.y ?? 540;
  const wx = ((lx - 960) / 960) * 6.8;
  // Place cleanly along the lower-mid receding floor plane (far behind/below 2D cards)
  const wz = ((ly - 540) / 540) * 2.2 - 2.6;
  return new THREE.Vector3(wx, -3.55, wz);
}

function sampleParabolicArc(
  start: THREE.Vector3,
  end: THREE.Vector3,
  t: number,
  lift = 0.65
): THREE.Vector3 {
  const u = clamp01(t);
  const x = start.x + (end.x - start.x) * u;
  const z = start.z + (end.z - start.z) * u;
  const yBase = start.y + (end.y - start.y) * u;
  const arc = 4 * u * (1 - u) * lift;
  return new THREE.Vector3(x, yBase + arc, z);
}

function buildFloorGridGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const halfW = 22;
  const nearZ = 5;
  const farZ = -26;
  const step = 1.25;

  for (let x = -halfW; x <= halfW + 0.001; x += step) {
    positions.push(x, 0, nearZ, x, 0, farZ);
  }
  for (let z = farZ; z <= nearZ + 0.001; z += step) {
    positions.push(-halfW, 0, z, halfW, 0, z);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  return geo;
}

function computeNodeRevealMap(plan: VideoPlan): Map<string, number> {
  const map = new Map<string, number>();
  const act2 = plan.acts.find((a) => a.type === "architecture");
  if (!act2) return map;

  let fallbackOrder = 0;
  for (const b of act2.beats) {
    const bDur = Math.max(b.endFrame - b.startFrame, 40);
    if (b.action.kind === "reveal_nodes") {
      const count = Math.max(b.action.nodeIds.length, 1);
      const step = Math.round((bDur * 0.65) / count);
      b.action.nodeIds.forEach((id, idx) => {
        if (!map.has(id)) {
          map.set(id, act2.startFrame + b.startFrame + idx * step);
        }
      });
    }
  }
  for (const n of plan.architecture.nodes) {
    if (!map.has(n.id)) {
      map.set(n.id, act2.startFrame + fallbackOrder++ * 24);
    }
  }
  return map;
}

const ArchitectureWorldContent: React.FC<{
  plan: VideoPlan;
  cameraState: CameraState;
  activeAct: Act;
  activeBeat: Beat;
  actLocalFrame: number;
  frame: number;
  fps: number;
}> = ({ plan, cameraState, activeAct, activeBeat, actLocalFrame, frame, fps }) => {
  const threeCamera = useThree((state) => state.camera);
  const t = frame / Math.max(fps, 1);

  const layerColorMap = useMemo(
    () => new Map(plan.architecture.layers.map((l) => [l.id, l.color])),
    [plan.architecture.layers]
  );

  const nodeRevealStart = useMemo(() => computeNodeRevealMap(plan), [plan]);

  const nodePositions = useMemo(() => {
    const map = new Map<string, THREE.Vector3>();
    for (const node of plan.architecture.nodes) {
      map.set(node.id, projectNodeToFloorBeacon(node));
    }
    return map;
  }, [plan.architecture.nodes]);

  const floorGridGeo = useMemo(() => buildFloorGridGeometry(), []);

  useEffect(() => {
    return () => {
      floorGridGeo.dispose();
    };
  }, [floorGridGeo]);

  // Synchronize 3D perspective camera smoothly to the 2D virtual camera
  useLayoutEffect(() => {
    const nx = (cameraState.cx - 960) / 960;
    const ny = (cameraState.cy - 540) / 540;
    const zoom = Math.max(0.85, Math.min(1.6, cameraState.zoom));

    const orbitalDriftX = Math.sin(t * 0.25) * 0.32;
    const camX = nx * 2.2 + orbitalDriftX;
    const camY = 1.65 - ny * 0.55 + Math.cos(t * 0.2) * 0.06;
    const camZ = 9.4 / Math.pow(zoom, 0.65);

    threeCamera.position.set(camX, camY, camZ);
    threeCamera.lookAt(nx * 1.1, -1.1 - ny * 0.25, -3.2);
    threeCamera.updateProjectionMatrix();
  }, [threeCamera, cameraState.cx, cameraState.cy, cameraState.zoom, t]);

  // Active request packet tracking for synchronized 3D energy orb & floor shockwave
  const isFlowAct = activeAct.type === "request_flow";
  const isRecap = activeAct.type === "recap";
  const beatDuration = Math.max(activeBeat.endFrame - activeBeat.startFrame, 1);
  const beatProgress = clamp01(
    (actLocalFrame - activeBeat.startFrame) / beatDuration
  );

  let activeEdgeId: string | undefined;
  let packetT = 0;
  let packetColor: string = B1B.yellow;

  if (isFlowAct && activeBeat.action.kind === "send_packet") {
    activeEdgeId = activeBeat.action.edgeId;
    packetT = easeInOutCubic((beatProgress - 0.1) / 0.72);
    packetColor = B1B.yellow;
  } else if (isRecap && plan.requestHops.length > 0) {
    const circuitProgress = clamp01(
      (actLocalFrame - 12) / Math.max(activeAct.durationInFrames - 40, 60)
    );
    const hopFloat = circuitProgress * plan.requestHops.length;
    const hopIdx = Math.min(
      Math.floor(hopFloat),
      plan.requestHops.length - 1
    );
    activeEdgeId = plan.requestHops[hopIdx]?.edgeId;
    packetT = hopFloat - Math.floor(hopFloat);
    packetColor = B1B.cyan;
  }

  const activeEdge = activeEdgeId
    ? plan.architecture.edges.find((e) => e.id === activeEdgeId)
    : undefined;
  const activeStart = activeEdge ? nodePositions.get(activeEdge.from) : undefined;
  const activeEnd = activeEdge ? nodePositions.get(activeEdge.to) : undefined;

  const impactProgress =
    isFlowAct && activeEnd && beatProgress > 0.78
      ? clamp01((beatProgress - 0.78) / 0.22)
      : 0;

  const activeSpotlightNodeId =
    activeAct.type === "code_lens" && activeBeat.action.kind === "spotlight_code"
      ? plan.codeSpotlights.find(
          (s) =>
            s.id ===
            (activeBeat.action as { spotlightId: string }).spotlightId
        )?.nodeId
      : undefined;

  const packetPos = useMemo(() => {
    if (!activeStart || !activeEnd) return null;
    return sampleParabolicArc(activeStart, activeEnd, packetT, 0.55);
  }, [activeStart, activeEnd, packetT]);

  const packetTrail = useMemo(() => {
    if (!activeStart || !activeEnd) return [];
    return [0.05, 0.11, 0.18].map((d) =>
      sampleParabolicArc(activeStart, activeEnd, Math.max(0, packetT - d), 0.55)
    );
  }, [activeStart, activeEnd, packetT]);

  return (
    <>
      <fog attach="fog" args={["#050811", 8.5, 27]} />

      {/* Atmospheric Editorial Lighting */}
      <ambientLight intensity={0.48} color="#94A3B8" />
      <directionalLight position={[2, 8, 6]} intensity={0.85} color="#BAE6FD" />
      <pointLight position={[0, 1.8, 2]} intensity={18} color={B1B.cyan} />

      {/* 1. Deep Receding 3D Perspective Coordinate Floor (Below Cards) */}
      <group position={[0, -3.6, 0]}>
        <lineSegments geometry={floorGridGeo}>
          <lineBasicMaterial color={B1B.cyan} transparent opacity={0.16} />
        </lineSegments>

        {/* Subtle Glowing Origin Axes Along the 3D Horizon Floor */}
        <mesh position={[0, 0.008, -2.5]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[40, 0.028]} />
          <meshBasicMaterial color={B1B.cyan} transparent opacity={0.22} />
        </mesh>
        <mesh position={[0, 0.008, -8]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.028, 30]} />
          <meshBasicMaterial color={B1B.cyan} transparent opacity={0.22} />
        </mesh>
      </group>

      {/* 2. Distant Subtle 3D Geometric Monument (Cohesive with 3D Intro Sting) */}
      <group position={[0, 0.25, -10.5]} rotation={[t * 0.08, t * 0.12, 0.2]}>
        <mesh>
          <icosahedronGeometry args={[3.4, 1]} />
          <meshBasicMaterial
            color={B1B.cyan}
            wireframe
            transparent
            opacity={0.075}
          />
        </mesh>
        <mesh rotation={[0.7, 0.3, -t * 0.09]}>
          <torusGeometry args={[4.8, 0.016, 10, 96]} />
          <meshBasicMaterial
            color={B1B.gold}
            transparent
            opacity={0.1}
          />
        </mesh>
      </group>

      {/* 3. Reveal-Synced Low-Profile 3D Floor Beacons (Zero Overlap with 2D Cards) */}
      {plan.architecture.nodes.map((node, idx) => {
        const revealF = nodeRevealStart.get(node.id) ?? 0;
        const revealAlpha = clamp01((frame - revealF) / 24);
        if (revealAlpha <= 0.01) return null;

        const pos = nodePositions.get(node.id);
        if (!pos) return null;
        const baseColor = layerColorMap.get(node.layerId) ?? B1B.cyan;
        const isSource = activeEdge?.from === node.id;
        const isTarget = activeEdge?.to === node.id;
        const isSpotlight = activeSpotlightNodeId === node.id;
        const isEmphasized = isSource || isTarget || isSpotlight;
        const accentColor = isTarget || isSpotlight ? B1B.yellow : baseColor;
        const pulse = 0.85 + 0.15 * Math.sin(t * 2.2 + idx);

        return (
          <group key={node.id} position={[pos.x, pos.y, pos.z]}>
            {/* Flat Glowing Floor Beacon Ring */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} scale={[pulse, pulse, 1]}>
              <torusGeometry args={[isEmphasized ? 0.52 : 0.34, 0.018, 10, 40]} />
              <meshBasicMaterial
                color={accentColor}
                transparent
                opacity={(isEmphasized ? 0.65 : 0.26) * revealAlpha}
              />
            </mesh>

            {/* Subtle Translucent Core Disc */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
              <circleGeometry args={[isEmphasized ? 0.32 : 0.18, 24]} />
              <meshBasicMaterial
                color={accentColor}
                transparent
                opacity={(isEmphasized ? 0.24 : 0.09) * revealAlpha}
              />
            </mesh>

            {/* Expanding 3D Shockwave Ring on Request Packet Arrival */}
            {isTarget && impactProgress > 0.01 && (
              <mesh
                position={[0, 0.01, 0]}
                rotation={[-Math.PI / 2, 0, 0]}
                scale={[1 + impactProgress * 2.4, 1 + impactProgress * 2.4, 1]}
              >
                <torusGeometry args={[0.55, 0.022, 10, 48]} />
                <meshBasicMaterial
                  color={B1B.yellow}
                  transparent
                  opacity={(1 - impactProgress) * 0.82}
                />
              </mesh>
            )}
          </group>
        );
      })}

      {/* 4. Synchronized 3D Floor Reflection Energy Comet During Request Flow */}
      {packetPos && (beatProgress >= 0.08 || isRecap) && (
        <group>
          <mesh position={[packetPos.x, packetPos.y, packetPos.z]}>
            <sphereGeometry args={[0.11, 14, 14]} />
            <meshBasicMaterial color="#FFFFFF" />
          </mesh>
          <mesh position={[packetPos.x, packetPos.y, packetPos.z]}>
            <sphereGeometry args={[0.22, 14, 14]} />
            <meshBasicMaterial
              color={packetColor}
              transparent
              opacity={0.32}
            />
          </mesh>
          {packetTrail.map((tp, idx) => (
            <mesh key={idx} position={[tp.x, tp.y, tp.z]}>
              <sphereGeometry args={[0.085 - idx * 0.02, 10, 10]} />
              <meshBasicMaterial
                color={packetColor}
                transparent
                opacity={0.42 - idx * 0.12}
              />
            </mesh>
          ))}
        </group>
      )}

      {/* 5. Deep Background Ambient 3D Geometric Depth Particles */}
      <group>
        {STAGE_MOTES.map((m, idx) => {
          const yOff = Math.sin(t * 0.85 + m.phase) * 0.18;
          const xOff = Math.cos(t * 0.65 + m.phase) * 0.12;
          return (
            <mesh
              key={idx}
              position={[m.x + xOff, m.y + yOff, m.z]}
              rotation={[t * 0.4 + m.phase, t * 0.5, 0]}
            >
              <octahedronGeometry args={[m.size, 0]} />
              <meshBasicMaterial color={m.color} transparent opacity={0.44} />
            </mesh>
          );
        })}
      </group>
    </>
  );
};

export const ThreeDArchitectureStage: React.FC<ThreeDArchitectureStageProps> = ({
  plan,
  camera,
  activeAct,
  activeBeat,
  actLocalFrame,
  visibilityOpacity,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();

  // Only keep a WebGL context alive when the architecture/code/recap stage is visible
  if (visibilityOpacity <= 0.01) return null;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        opacity: Math.min(1, visibilityOpacity * 0.95),
        pointerEvents: "none",
      }}
    >
      <WebGLBoundary>
        <ThreeCanvas
          width={Math.max(2, Math.round(width))}
          height={Math.max(2, Math.round(height))}
          dpr={1}
          camera={{ position: [0, 1.65, 9.4], fov: 40, near: 0.1, far: 65 }}
          gl={{
            alpha: true,
            antialias: true,
            powerPreference: "default",
            preserveDrawingBuffer: true,
          }}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            pointerEvents: "none",
          }}
        >
          <ArchitectureWorldContent
            plan={plan}
            cameraState={camera}
            activeAct={activeAct}
            activeBeat={activeBeat}
            actLocalFrame={actLocalFrame}
            frame={frame}
            fps={fps}
          />
        </ThreeCanvas>
      </WebGLBoundary>
    </div>
  );
};
