import fs from "node:fs";
import fsp from "node:fs/promises";
import { Readable } from "node:stream";
import { NextRequest } from "next/server";
import { getServerSession } from "@/lib/auth";
import {
  enqueueMp4Export,
  getExportFilePath,
  getExportStatus,
  getRemoteExportPublicUrl,
} from "@/lib/mp4-export";
import { getProjectPlan } from "@/lib/storage";
import { isSupabaseStorageConfigured } from "@/lib/supabase-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const plan = await getProjectPlan(id);
  if (!plan) {
    return Response.json({ error: "Project not found" }, { status: 404 });
  }

  const isDownload = req.nextUrl.searchParams.get("download") === "1";
  if (isDownload) {
    const filename = `tldr-${plan.repo.owner}-${plan.repo.name}.mp4`.replace(
      /[^a-zA-Z0-9._-]/g,
      "-"
    );
    const localPath = getExportFilePath(id);
    try {
      const stat = await fsp.stat(localPath);
      const stream = Readable.toWeb(
        fs.createReadStream(localPath)
      ) as ReadableStream<Uint8Array>;
      return new Response(stream, {
        status: 200,
        headers: {
          "Content-Type": "video/mp4",
          "Content-Length": String(stat.size),
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "public, max-age=3600",
        },
      });
    } catch {
      if (isSupabaseStorageConfigured()) {
        const remoteUrl = getRemoteExportPublicUrl(id);
        if (remoteUrl) {
          return Response.redirect(
            `${remoteUrl}?download=${encodeURIComponent(filename)}`,
            302
          );
        }
      }
      return Response.json(
        { error: "MP4 export has not been rendered yet." },
        { status: 404 }
      );
    }
  }

  const status = await getExportStatus(id);
  return Response.json(status);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession();
  if (!session || session.role !== "member") {
    return Response.json(
      { error: "Please sign in with your email to export MP4 videos." },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  const plan = await getProjectPlan(id);
  if (!plan) {
    return Response.json({ error: "Project not found" }, { status: 404 });
  }

  // Always use internal loopback so Remotion fetches local audio/media without reverse-proxy TLS overhead
  const port = process.env.PORT || "3000";
  const localOrigin = `http://127.0.0.1:${port}`;
  const body = (await req.json().catch(() => ({}))) as { force?: boolean };
  const status = await enqueueMp4Export(id, localOrigin, Boolean(body.force));
  return Response.json(status);
}
