import { listProjectSummaries } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const projects = await listProjectSummaries(24);
  return Response.json({ projects });
}
