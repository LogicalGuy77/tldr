import { useThree } from "@react-three/fiber";
import { ThreeCanvas } from "@remotion/three";
import React, { useEffect, useLayoutEffect, useMemo } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { B1B, clamp01, easeOutCubic } from "../theme";
import { WebGLBoundary } from "./WebGLBoundary";

interface StarNode {
  x: number;
  y: number;
  z: number;
  scale: number;
  phase: number;
  color: string;
}

const INTRO_STARS: StarNode[] = Array.from({ length: 34 }, (_, i) => {
  const s1 = Math.sin(i * 19.31 + 1.7) * 43758.5453;
  const s2 = Math.sin(i * 73.17 + 4.3) * 24634.6345;
  const s3 = Math.sin(i * 41.89 + 9.1) * 19283.1234;
  const f1 = s1 - Math.floor(s1);
  const f2 = s2 - Math.floor(s2);
  const f3 = s3 - Math.floor(s3);
  return {
    x: (f1 - 0.5) * 13.5,
    y: (f2 - 0.5) * 6.8,
    z: -1.8 - f3 * 7.5,
    scale: 0.032 + (i % 3) * 0.016,
    phase: i * 0.72,
    color: i % 4 === 0 ? B1B.gold : i % 2 === 0 ? B1B.cyan : "#94A3B8",
  };
});

function createPerspectiveGridGeometry(
  halfWidth: number,
  depthNear: number,
  depthFar: number,
  step: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  for (let x = -halfWidth; x <= halfWidth + 0.001; x += step) {
    positions.push(x, 0, depthNear, x, 0, depthFar);
  }
  for (let z = depthFar; z <= depthNear + 0.001; z += step) {
    positions.push(-halfWidth, 0, z, halfWidth, 0, z);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3)
  );
  return geometry;
}

const IntroSceneContent: React.FC<{
  frame: number;
  fps: number;
  durationInFrames: number;
}> = ({ frame, fps, durationInFrames }) => {
  const camera = useThree((state) => state.camera);
  const t = frame / Math.max(fps, 1);
  const progress = clamp01(frame / Math.max(durationInFrames, 1));
  const eased = easeOutCubic(progress);

  // Deterministic 3D camera dolly-in & subtle orbital glide (full gyro rings framed cleanly in 16:9)
  useLayoutEffect(() => {
    const camZ = 8.4 - eased * 1.45;
    const camX = Math.sin(progress * Math.PI) * 0.42;
    const camY = 0.42 - eased * 0.28;
    camera.position.set(camX, camY, camZ);
    camera.lookAt(0, -0.02, 0);
    camera.updateProjectionMatrix();
  }, [camera, eased, progress]);

  const floorGridGeo = useMemo(
    () => createPerspectiveGridGeometry(14, 4, -18, 1.0),
    []
  );

  useEffect(() => {
    return () => {
      floorGridGeo.dispose();
    };
  }, [floorGridGeo]);

  // Smooth deterministic rotations for the centerpiece 3D sculpture
  const coreScale = 0.84 + eased * 0.18;
  const coreRotX = 0.32 + t * 0.48;
  const coreRotY = 0.65 + t * 0.72;
  const coreRotZ = t * 0.22;

  const ring1Angle = t * 1.15;
  const ring2Angle = -t * 0.92 + 1.1;

  return (
    <>
      <fog attach="fog" args={["#050811", 6.0, 20.5]} />

      {/* Studio 3-Point Editorial Lighting */}
      <ambientLight intensity={0.58} color="#94A3B8" />
      <directionalLight position={[0, 6, 5]} intensity={1.15} color="#E0F2FE" />
      <pointLight position={[4.5, 3.2, 4.5]} intensity={32} color={B1B.cyan} />
      <pointLight position={[-4.5, -2.0, 3.8]} intensity={20} color={B1B.gold} />

      {/* Hero Centerpiece: Faceted Glass Icosahedron + Glowing Wireframe Cage + Twin Gyro Rings */}
      <group position={[0, 0.08, -0.6]} scale={[coreScale, coreScale, coreScale]}>
        {/* Inner Faceted Dark Glass Polyhedron */}
        <mesh rotation={[coreRotX, coreRotY, coreRotZ]}>
          <icosahedronGeometry args={[1.48, 1]} />
          <meshStandardMaterial
            color="#0B1930"
            emissive="#0C2A44"
            emissiveIntensity={0.65}
            metalness={0.8}
            roughness={0.22}
            flatShading
            transparent
            opacity={0.72}
          />
        </mesh>

        {/* Outer Luminous Wireframe Lattice */}
        <mesh rotation={[coreRotX, coreRotY, coreRotZ]}>
          <icosahedronGeometry args={[1.56, 1]} />
          <meshBasicMaterial
            color={B1B.cyan}
            wireframe
            transparent
            opacity={0.44}
          />
        </mesh>

        {/* Outer Subtle Dual Geodesic Accent */}
        <mesh rotation={[-coreRotX * 0.6, coreRotY * 0.55, 0.4]}>
          <octahedronGeometry args={[1.95, 0]} />
          <meshBasicMaterial
            color={B1B.gold}
            wireframe
            transparent
            opacity={0.2}
          />
        </mesh>

        {/* Tilted 3D Orbital Gyro Ring 1 (Cyan) */}
        <group rotation={[0.68, 0.28, ring1Angle * 0.35]}>
          <mesh>
            <torusGeometry args={[2.32, 0.017, 12, 96]} />
            <meshStandardMaterial
              color={B1B.cyan}
              emissive={B1B.cyan}
              emissiveIntensity={0.85}
              transparent
              opacity={0.68}
            />
          </mesh>
          <mesh
            position={[
              Math.cos(ring1Angle) * 2.32,
              Math.sin(ring1Angle) * 2.32,
              0,
            ]}
          >
            <sphereGeometry args={[0.075, 14, 14]} />
            <meshBasicMaterial color="#E0F2FE" />
          </mesh>
          <mesh
            position={[
              Math.cos(ring1Angle + Math.PI) * 2.32,
              Math.sin(ring1Angle + Math.PI) * 2.32,
              0,
            ]}
          >
            <sphereGeometry args={[0.055, 12, 12]} />
            <meshBasicMaterial color={B1B.cyan} />
          </mesh>
        </group>

        {/* Counter-Tilted 3D Orbital Gyro Ring 2 (Warm Gold) */}
        <group rotation={[-0.64, -0.34, ring2Angle * 0.3]}>
          <mesh>
            <torusGeometry args={[2.86, 0.013, 12, 96]} />
            <meshStandardMaterial
              color={B1B.gold}
              emissive={B1B.gold}
              emissiveIntensity={0.75}
              transparent
              opacity={0.48}
            />
          </mesh>
          <mesh
            position={[
              Math.cos(ring2Angle) * 2.86,
              Math.sin(ring2Angle) * 2.86,
              0,
            ]}
          >
            <sphereGeometry args={[0.068, 12, 12]} />
            <meshBasicMaterial color={B1B.yellow} />
          </mesh>
        </group>
      </group>

      {/* Receding 3D Perspective Coordinate Floor */}
      <group position={[0, -2.35, 0]}>
        <lineSegments geometry={floorGridGeo}>
          <lineBasicMaterial
            color={B1B.cyan}
            transparent
            opacity={0.18}
          />
        </lineSegments>
      </group>

      {/* Deterministic 3D Depth Field Particles */}
      <group>
        {INTRO_STARS.map((star, idx) => {
          const driftY = Math.sin(t * 1.4 + star.phase) * 0.14;
          const driftX = Math.cos(t * 0.9 + star.phase) * 0.08;
          return (
            <mesh
              key={idx}
              position={[star.x + driftX, star.y + driftY, star.z]}
              rotation={[t * 0.8 + star.phase, t * 0.6, 0]}
            >
              <octahedronGeometry args={[star.scale, 0]} />
              <meshBasicMaterial
                color={star.color}
                transparent
                opacity={0.55}
              />
            </mesh>
          );
        })}
      </group>
    </>
  );
};

export const ThreeDIntroCanvas: React.FC = () => {
  const frame = useCurrentFrame();
  const { width, height, fps, durationInFrames } = useVideoConfig();

  return (
    <WebGLBoundary>
      <ThreeCanvas
        width={Math.max(2, Math.round(width))}
        height={Math.max(2, Math.round(height))}
        dpr={1}
        camera={{ position: [0, 0.42, 8.4], fov: 42, near: 0.1, far: 60 }}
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
        <IntroSceneContent
          frame={frame}
          fps={fps}
          durationInFrames={durationInFrames}
        />
      </ThreeCanvas>
    </WebGLBoundary>
  );
};
