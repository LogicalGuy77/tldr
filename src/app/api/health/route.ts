import { detectManimBackend } from "@/lib/manim";
import { listRecentPlans } from "@/lib/storage";
import { isSupabaseStorageConfigured } from "@/lib/supabase-storage";
import { diagnoseKokoro, diagnosePiper } from "@/lib/tts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const [manimBackend, plans, kokoro, piper] = await Promise.all([
    detectManimBackend(),
    listRecentPlans(50),
    diagnoseKokoro(),
    diagnosePiper(),
  ]);

  return Response.json({
    status: "ok",
    service: "tldr;",
    manimBackend,
    kokoro,
    piper,
    supabaseStorage: isSupabaseStorageConfigured(),
    hasDeepgramKey: Boolean(process.env.DEEPGRAM_API_KEY?.trim()),
    cachedProjects: plans.length,
    hasFireworksKey: Boolean(process.env.FIREWORKS_API_KEY?.trim()),
    uptimeSec: Math.round(process.uptime()),
  });
}
