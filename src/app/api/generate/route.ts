import { NextRequest } from "next/server";
import { z } from "zod";
import { generateVideoPlan, type GenerationProgressEvent } from "@/lib/fireworks";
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
});

export async function POST(req: NextRequest) {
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

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: GenerationProgressEvent) => {
        const line = `data: ${JSON.stringify(event)}\n\n`;
        controller.enqueue(encoder.encode(line));
      };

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
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
