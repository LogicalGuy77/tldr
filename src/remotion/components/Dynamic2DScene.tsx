import React, { useLayoutEffect, useMemo, useRef } from "react";
import { AbsoluteFill } from "remotion";
import type { Act, VideoPlan } from "@/lib/schema";
import { clamp01 } from "../theme";
import {
  buildTwoDSceneContext,
  compileTwoDScene,
  type CompiledTwoDScene,
} from "../two-d/sandbox2d";
import { createTldr2DKit } from "../two-d/tldr2d-kit";

interface Dynamic2DSceneProps {
  plan: VideoPlan;
  act: Act;
  actLocalFrame: number;
}

export const Dynamic2DScene: React.FC<Dynamic2DSceneProps> = ({
  plan,
  act,
  actLocalFrame,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const code = act.twoDSceneCode ?? "";

  const compiled = useMemo<CompiledTwoDScene | null>(() => {
    if (!code) return null;
    try {
      return compileTwoDScene(code);
    } catch (err) {
      console.error(`[tldr; 2D] Compile error for ${act.id}:`, err);
      return null;
    }
  }, [act.id, code]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !compiled) return;
    const c = canvas.getContext("2d");
    if (!c) return;

    const kit = createTldr2DKit();
    const ctx = buildTwoDSceneContext(plan, act, actLocalFrame);

    c.save();
    kit.clear(c);
    try {
      compiled.draw(c, kit, ctx);
    } catch (err) {
      console.error(`[tldr; 2D] Draw error in ${act.id} @f=${actLocalFrame}:`, err);
    }
    c.restore();
  }, [act, actLocalFrame, compiled, plan]);

  if (!code) return null;

  const fadeFrames = Math.max(8, Math.round((plan.fps || 30) * 0.32));
  const fadeIn = clamp01(actLocalFrame / fadeFrames);
  const fadeOut = clamp01((act.durationInFrames - actLocalFrame) / fadeFrames);
  const opacity = Math.min(fadeIn, fadeOut);

  return (
    <AbsoluteFill style={{ backgroundColor: "#050811", opacity }}>
      <canvas
        ref={canvasRef}
        width={1920}
        height={1080}
        style={{
          width: "100%",
          height: "100%",
          display: "block",
        }}
      />
    </AbsoluteFill>
  );
};
