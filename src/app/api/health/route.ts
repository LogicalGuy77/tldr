import { detectManimBackend } from "@/lib/manim";
import { listRecentPlans } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const [manimBackend, plans] = await Promise.all([
    detectManimBackend(),
    listRecentPlans(50),
  ]);

  return Response.json({
    status: "ok",
    service: "tldr;",
    manimBackend,
    cachedProjects: plans.length,
    hasFireworksKey: Boolean(process.env.FIREWORKS_API_KEY?.trim()),
    uptimeSec: Math.round(process.uptime()),
  });
}
