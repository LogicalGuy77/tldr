import fs from "node:fs/promises";
import path from "node:path";
import { getProjectDir } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function resolveContentType(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".mp3")) return "audio/mpeg";
  if (lower.endsWith(".wav")) return "audio/wav";
  if (lower.endsWith(".mp4")) return "video/mp4";
  return "application/octet-stream";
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

  const projectDir = getProjectDir(projectId);
  const subDir = safeFile.toLowerCase().endsWith(".mp4") ? "video" : "audio";
  const primaryPath = path.join(projectDir, subDir, safeFile);
  const fallbackPath = path.join(projectDir, subDir === "video" ? "audio" : "video", safeFile);
  let data: Buffer;
  try {
    data = await fs.readFile(primaryPath);
  } catch {
    try {
      data = await fs.readFile(fallbackPath);
    } catch {
      return new Response("Media not found", { status: 404 });
    }
  }

  const totalSize = data.length;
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

      const slice = data.subarray(start, end + 1);
      return new Response(new Uint8Array(slice), {
        status: 206,
        headers: {
          "Content-Type": contentType,
          "Content-Length": String(slice.length),
          "Content-Range": `bytes ${start}-${end}/${totalSize}`,
          "Accept-Ranges": "bytes",
          "Cache-Control": "public, max-age=31536000, immutable",
        },
      });
    }
  }

  return new Response(new Uint8Array(data), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(totalSize),
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
