import { listRecentPlans } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const plans = await listRecentPlans(12);
  return Response.json({
    projects: plans.map((p) => ({
      id: p.id,
      createdAt: p.createdAt,
      mode: p.mode,
      tone: p.tone,
      repo: p.repo,
      telemetry: p.telemetry,
      totalDurationSec: Math.round((p.totalDurationInFrames / p.fps) * 10) / 10,
    })),
  });
}
