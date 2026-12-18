import fs from "node:fs/promises";
import { NextRequest } from "next/server";
import {
  enqueueMp4Export,
  getExportFilePath,
  getExportStatus,
} from "@/lib/mp4-export";
import { getProjectPlan } from "@/lib/storage";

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
    try {
      const mp4 = await fs.readFile(getExportFilePath(id));
      const filename = `codeplane-${plan.repo.owner}-${plan.repo.name}.mp4`.replace(
        /[^a-zA-Z0-9._-]/g,
        "-"
      );
      return new Response(new Uint8Array(mp4), {
        status: 200,
        headers: {
          "Content-Type": "video/mp4",
          "Content-Length": String(mp4.length),
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "public, max-age=3600",
        },
      });
    } catch {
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
  const { id } = await context.params;
  const plan = await getProjectPlan(id);
  if (!plan) {
    return Response.json({ error: "Project not found" }, { status: 404 });
  }

  const origin = req.nextUrl.origin || "http://127.0.0.1:3000";
  const body = (await req.json().catch(() => ({}))) as { force?: boolean };
  const status = await enqueueMp4Export(id, origin, Boolean(body.force));
  return Response.json(status);
}
