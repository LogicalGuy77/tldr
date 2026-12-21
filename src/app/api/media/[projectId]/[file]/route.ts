import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { getProjectDir } from "@/lib/storage";
import {
  getPublicObjectUrl,
  isSupabaseStorageConfigured,
} from "@/lib/supabase-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function resolveContentType(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".mp3")) return "audio/mpeg";
  if (lower.endsWith(".wav")) return "audio/wav";
  if (lower.endsWith(".mp4")) return "video/mp4";
  return "application/octet-stream";
}

async function resolveMediaPath(projectId: string, safeFile: string): Promise<string | null> {
  const projectDir = getProjectDir(projectId);
  const subDir = safeFile.toLowerCase().endsWith(".mp4") ? "video" : "audio";
  const primary = path.join(projectDir, subDir, safeFile);
  try {
    await fsp.access(primary);
    return primary;
  } catch {
    const fallback = path.join(projectDir, subDir === "video" ? "audio" : "video", safeFile);
    try {
      await fsp.access(fallback);
      return fallback;
    } catch {
      return null;
    }
  }
}

export async function GET(
  req: Request,
  context: { params: Promise<{ projectId: string; file: string }> }
) {
  const { projectId, file } = await context.params;
  const safeFile = path.basename(file).replace(/[^a-zA-Z0-9._-]/g, "");
  if (!safeFile || safeFile !== file) {
    return new Response("Invalid file name", { status: 400 });
  }

  const filePath = await resolveMediaPath(projectId, safeFile);
  if (!filePath) {
    if (isSupabaseStorageConfigured()) {
      const subDir = safeFile.toLowerCase().endsWith(".mp4") ? "video" : "audio";
      const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, "");
      const remoteUrl = getPublicObjectUrl(`projects/${safeId}/${subDir}/${safeFile}`);
      if (remoteUrl) {
        return Response.redirect(remoteUrl, 302);
      }
    }
    return new Response("Media not found", { status: 404 });
  }

  let totalSize: number;
  try {
    const stat = await fsp.stat(filePath);
    totalSize = stat.size;
  } catch {
    return new Response("Media not found", { status: 404 });
  }

  const contentType = resolveContentType(safeFile);
  const rangeHeader = req.headers.get("range");

  if (rangeHeader) {
    const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
    if (match) {
      const start = match[1] ? parseInt(match[1], 10) : 0;
      const end = match[2] ? parseInt(match[2], 10) : totalSize - 1;

      if (
        Number.isNaN(start) ||
        Number.isNaN(end) ||
        start < 0 ||
        end >= totalSize ||
        start > end
      ) {
        return new Response("Requested range not satisfiable", {
          status: 416,
          headers: { "Content-Range": `bytes */${totalSize}` },
        });
      }

      const chunkSize = end - start + 1;
      const nodeStream = fs.createReadStream(filePath, { start, end });
      const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;

      return new Response(webStream, {
        status: 206,
        headers: {
          "Content-Type": contentType,
          "Content-Length": String(chunkSize),
          "Content-Range": `bytes ${start}-${end}/${totalSize}`,
          "Accept-Ranges": "bytes",
          "Access-Control-Allow-Origin": "*",
          "Cache-Control": "public, max-age=31536000, immutable",
        },
      });
    }
  }

  const nodeStream = fs.createReadStream(filePath);
  const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;

  return new Response(webStream, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(totalSize),
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
