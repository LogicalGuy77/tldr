import { listRecentGenerationJobs, MAX_GLOBAL_QUEUE } from "@/lib/jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const jobs = await listRecentGenerationJobs(12);
  const activeCount = jobs.filter(
    (j) => j.status === "running" || j.status === "queued"
  ).length;
  return Response.json({ jobs, activeCount, maxQueueSize: MAX_GLOBAL_QUEUE });
}
