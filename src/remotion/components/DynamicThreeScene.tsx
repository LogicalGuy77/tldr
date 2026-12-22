import { useThree } from "@react-three/fiber";
import { ThreeCanvas } from "@remotion/three";
import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";
import * as THREE from "three";
import type { Act, VideoPlan } from "@/lib/schema";
import { clamp01 } from "../theme";
import {
  buildThreeSceneContext,
  compileThreeScene,
  type CompiledThreeScene,
} from "../three/sandbox";
import { createTldr3DKit, disposeThreeObject } from "../three/tldr3d-kit";
import { WebGLBoundary } from "./WebGLBoundary";

interface DynamicThreeSceneProps {
  plan: VideoPlan;
  act: Act;
  actLocalFrame: number;
}

interface MountedSceneRuntime {
  actId: string;
  code: string;
  compiled: CompiledThreeScene;
  state: Record<string, unknown>;
}

const DynamicSceneRunner: React.FC<{
  plan: VideoPlan;
  act: Act;
  actLocalFrame: number;
}> = ({ plan, act, actLocalFrame }) => {
  const { scene, camera } = useThree();
  const kit = useMemo(() => createTldr3DKit(THREE, { headless: false }), []);
  const runtimeRef = useRef<MountedSceneRuntime | null>(null);
  const actCode = act.threeSceneCode ?? "";

  // Clean up entire Three.js scene graph when unmounting
  useEffect(() => {
    return () => {
      while (scene.children.length > 0) {
        const child = scene.children[0];
        scene.remove(child);
        disposeThreeObject(child);
      }
      runtimeRef.current = null;
    };
  }, [scene]);

  // Deterministically initialize on chapter swap and update on every frame BEFORE paint
  useLayoutEffect(() => {
    if (!actCode) return;

    const perspCam = camera as THREE.PerspectiveCamera;
    const ctx = buildThreeSceneContext(plan, act, actLocalFrame);

    // Swap chapter scene cleanly & dispose previous GPU resources
    if (
      !runtimeRef.current ||
      runtimeRef.current.actId !== act.id ||
      runtimeRef.current.code !== actCode
    ) {
      while (scene.children.length > 0) {
        const child = scene.children[0];
        scene.remove(child);
        disposeThreeObject(child);
      }
      scene.fog = null;
      scene.background = new THREE.Color("#050811");
      perspCam.position.set(0, 1.5, 11);
      perspCam.fov = 42;
      perspCam.lookAt(0, 0, 0);
      perspCam.updateProjectionMatrix();

      try {
        const compiled = compileThreeScene(actCode);
        const state =
          compiled.setup(THREE, kit, scene, perspCam, ctx) ?? {};
        runtimeRef.current = {
          actId: act.id,
          code: actCode,
          compiled,
          state,
        };
      } catch (err) {
        console.error(`[tldr; 3D] Failed to setup scene for ${act.id}:`, err);
        runtimeRef.current = null;
        return;
      }
    }

    // Run deterministic frame update
    const rt = runtimeRef.current;
    if (rt) {
      try {
        rt.compiled.update(rt.state, THREE, kit, scene, perspCam, ctx);
        perspCam.updateProjectionMatrix();
      } catch (err) {
        console.error(`[tldr; 3D] Update error in ${act.id} @f=${actLocalFrame}:`, err);
      }
    }
  }, [act, actCode, actLocalFrame, camera, kit, plan, scene]);

  return null;
};

export const DynamicThreeScene: React.FC<DynamicThreeSceneProps> = ({
  plan,
  act,
  actLocalFrame,
}) => {
  const { width, height } = useVideoConfig();

  if (!act.threeSceneCode) return null;

  // Silky 0.35s cross-fade at chapter boundaries
  const fadeFrames = Math.max(8, Math.round((plan.fps || 30) * 0.35));
  const fadeIn = clamp01(actLocalFrame / fadeFrames);
  const fadeOut = clamp01((act.durationInFrames - actLocalFrame) / fadeFrames);
  const opacity = Math.min(fadeIn, fadeOut);

  return (
    <AbsoluteFill style={{ backgroundColor: "#050811", opacity }}>
      <WebGLBoundary>
        <ThreeCanvas
          width={Math.max(2, Math.round(width))}
          height={Math.max(2, Math.round(height))}
          dpr={1}
          camera={{ position: [0, 1.5, 11], fov: 42, near: 0.1, far: 140 }}
          gl={{
            alpha: false,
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
          <DynamicSceneRunner
            plan={plan}
            act={act}
            actLocalFrame={actLocalFrame}
          />
        </ThreeCanvas>
      </WebGLBoundary>
    </AbsoluteFill>
  );
};
