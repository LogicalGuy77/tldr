import { detectManimBackend } from "@/lib/manim";
import { listRecentPlans } from "@/lib/storage";
import { diagnosePiper } from "@/lib/tts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const [manimBackend, plans, piper] = await Promise.all([
    detectManimBackend(),
    listRecentPlans(50),
    diagnosePiper(),
  ]);

  return Response.json({
    status: "ok",
    service: "tldr;",
    manimBackend,
    piper,
    cachedProjects: plans.length,
    hasFireworksKey: Boolean(process.env.FIREWORKS_API_KEY?.trim()),
    uptimeSec: Math.round(process.uptime()),
  });
}
