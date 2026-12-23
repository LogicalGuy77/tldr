import { NextRequest } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/lib/auth";
import { generateVideoPlan, type GenerationProgressEvent } from "@/lib/fireworks";
import {
  getActiveQueueCount,
  MAX_GLOBAL_QUEUE,
  QueueFullError,
  startBackgroundGenerationJob,
} from "@/lib/jobs";
import {
  ModelRoutingModeSchema,
  NarratorToneSchema,
  TtsProviderChoiceSchema,
  VideoModeSchema,
} from "@/lib/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GenerateRequestSchema = z.object({
  repoUrl: z.string().min(1),
  mode: VideoModeSchema.default("masterclass_10m"),
  tone: NarratorToneSchema.default("3b1b_intuitive"),
  routingMode: ModelRoutingModeSchema.default("ultrafast_dual"),
  ttsProvider: TtsProviderChoiceSchema.default("auto"),
  skipAudio: z.boolean().default(false),
  forceRefresh: z.boolean().default(false),
  async: z.boolean().default(false),
});

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session || session.role !== "member") {
    return Response.json(
      { error: "Please sign in with your email to generate videos." },
      { status: 401 }
    );
  }

  let parsedBody: z.infer<typeof GenerateRequestSchema>;
  try {
    const json = await req.json();
    parsedBody = GenerateRequestSchema.parse(json);
  } catch (err) {
    return Response.json(
      {
        error:
          err instanceof z.ZodError
            ? err.issues.map((i) => i.message).join("; ")
            : "Invalid JSON request body.",
      },
      { status: 400 }
    );
  }

  // Resilient background job mode: returns jobId immediately so page refreshes / Wi-Fi blips never drop progress
  if (parsedBody.async) {
    try {
      const job = await startBackgroundGenerationJob({
        repoUrl: parsedBody.repoUrl,
        mode: parsedBody.mode,
        tone: parsedBody.tone,
        routingMode: parsedBody.routingMode,
        ttsProvider: parsedBody.ttsProvider,
        skipAudio: parsedBody.skipAudio,
        forceRefresh: parsedBody.forceRefresh,
        createdByEmail: session.email,
      });
      return Response.json({ jobId: job.id, job }, { status: 202 });
    } catch (err) {
      if (err instanceof QueueFullError) {
        return Response.json({ error: err.message }, { status: 429 });
      }
      throw err;
    }
  }

  // Enforce the same max-5 global queue cap on synchronous SSE requests too
  const activeCount = getActiveQueueCount();
  if (activeCount >= MAX_GLOBAL_QUEUE) {
    return Response.json(
      { error: new QueueFullError(activeCount, MAX_GLOBAL_QUEUE).message },
      { status: 429 }
    );
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (event: GenerationProgressEvent) => {
        if (closed) return;
        const line = `data: ${JSON.stringify(event)}\n\n`;
        controller.enqueue(encoder.encode(line));
      };

      // 15-second SSE keepalive heartbeat so reverse proxies (Railway/Render/Cloudflare) never drop long renders
      const heartbeat = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(": keepalive\n\n"));
        } catch {
          // stream already closed
        }
      }, 15_000);

      try {
        await generateVideoPlan({
          repoUrl: parsedBody.repoUrl,
          mode: parsedBody.mode,
          tone: parsedBody.tone,
          routingMode: parsedBody.routingMode,
          ttsProvider: parsedBody.ttsProvider,
          skipAudio: parsedBody.skipAudio,
          forceRefresh: parsedBody.forceRefresh,
          onProgress: send,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Unknown pipeline error";
        send({
          stage: "error",
          label: "Pipeline failed",
          error: message,
        });
      } finally {
        clearInterval(heartbeat);
        closed = true;
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
