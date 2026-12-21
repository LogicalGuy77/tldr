import crypto from "node:crypto";
import {
  generateVideoPlan,
  type GeneratePlanOptions,
  type GenerationProgressEvent,
} from "./fireworks";
import {
  getJobRow,
  upsertJobRow,
  type GenerationJobRow,
  type JobStepRecord,
} from "./supabase-db";

const jobState = globalThis as unknown as {
  __tldrJobs?: Map<string, GenerationJobRow>;
};

const memJobs = (jobState.__tldrJobs ??= new Map<string, GenerationJobRow>());

function toStepRecord(evt: GenerationProgressEvent): JobStepRecord {
  return {
    stage: evt.stage,
    label: evt.label,
    detail: evt.detail,
    model: evt.model,
    tokPerSec: evt.tokPerSec,
    elapsedMs: evt.elapsedMs,
  };
}

export async function getGenerationJob(
  jobId: string
): Promise<GenerationJobRow | null> {
  const local = memJobs.get(jobId);
  if (local) return local;
  const remote = await getJobRow(jobId);
  if (remote) {
    // Detect stale job orphaned by a container restart
    const ageMs = Date.now() - new Date(remote.updated_at).getTime();
    if (
      (remote.status === "running" || remote.status === "queued") &&
      ageMs > 180_000
    ) {
      remote.status = "error";
      remote.error = "Server restarted mid-render — please try generating again.";
      remote.updated_at = new Date().toISOString();
      void upsertJobRow(remote);
    }
    memJobs.set(jobId, remote);
  }
  return remote;
}

export async function startBackgroundGenerationJob(
  options: Omit<GeneratePlanOptions, "onProgress"> & { createdByEmail?: string | null }
): Promise<GenerationJobRow> {
  const now = new Date().toISOString();
  const jobId = `job_${crypto.randomBytes(6).toString("hex")}`;

  const job: GenerationJobRow = {
    id: jobId,
    status: "queued",
    repo_url: options.repoUrl,
    mode: options.mode,
    tone: options.tone,
    created_by_email: options.createdByEmail ?? null,
    project_id: null,
    error: null,
    steps: [],
    created_at: now,
    updated_at: now,
  };

  memJobs.set(jobId, job);
  await upsertJobRow(job);

  // Fire and forget in background (guarded by generateVideoPlan's single-concurrency queue)
  void (async () => {
    const syncJob = () => {
      job.updated_at = new Date().toISOString();
      memJobs.set(jobId, { ...job, steps: [...job.steps] });
      void upsertJobRow({ ...job, steps: [...job.steps] });
    };

    try {
      job.status = "running";
      syncJob();

      const plan = await generateVideoPlan({
        ...options,
        onProgress: (evt) => {
          if (evt.stage === "error") {
            job.status = "error";
            job.error = evt.error || evt.label;
          } else {
            job.steps.push(toStepRecord(evt));
            if (evt.plan) {
              job.project_id = evt.plan.id;
            }
          }
          syncJob();
        },
      });

      job.status = "complete";
      job.project_id = plan.id;
      syncJob();
    } catch (err) {
      job.status = "error";
      job.error = err instanceof Error ? err.message : "Pipeline failed";
      syncJob();
    }
  })();

  return job;
}
