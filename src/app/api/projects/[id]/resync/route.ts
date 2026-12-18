import { NextRequest } from "next/server";
import { z } from "zod";
import { resyncSingleActAudio } from "@/lib/audio-sync";
import { TtsProviderChoiceSchema } from "@/lib/schema";
import { getProjectPlan } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ResyncSchema = z.object({
  actId: z.string().min(1),
  narrationByBeatId: z.record(z.string(), z.string().min(1)),
  ttsProvider: TtsProviderChoiceSchema.default("auto"),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const plan = await getProjectPlan(id);
  if (!plan) {
    return Response.json({ error: "Project not found" }, { status: 404 });
  }

  let body: z.infer<typeof ResyncSchema>;
  try {
    body = ResyncSchema.parse(await req.json());
  } catch (err) {
    return Response.json(
      { error: err instanceof z.ZodError ? err.message : "Invalid request body" },
      { status: 400 }
    );
  }

  try {
    const updated = await resyncSingleActAudio(
      plan,
      body.actId,
      body.narrationByBeatId,
      body.ttsProvider
    );
    return Response.json({ plan: updated });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Audio re-sync failed" },
      { status: 500 }
    );
  }
}
