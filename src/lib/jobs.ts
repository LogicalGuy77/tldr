import crypto from "node:crypto";
import {
  generateVideoPlan,
  type GeneratePlanOptions,
  type GenerationProgressEvent,
} from "./fireworks";
import {
  getJobRow,
  listJobRows,
  upsertJobRow,
  type GenerationJobRow,
  type JobStepRecord,
} from "./supabase-db";

export const MAX_GLOBAL_QUEUE = 5;

export class QueueFullError extends Error {
  readonly status = 429;
  constructor(activeCount: number, maxSize = MAX_GLOBAL_QUEUE) {
    super(
      `The generation queue is full (${activeCount}/${maxSize} active jobs). Please wait for a video to finish before queuing another repository.`
    );
    this.name = "QueueFullError";
  }
}

export interface EnrichedGenerationJob extends GenerationJobRow {
  queuePosition?: number; // 1 = next in line behind active job
}

const jobState = globalThis as unknown as {
  __tldrJobs?: Map<string, GenerationJobRow>;
  __tldrActiveJobIds?: Set<string>;
};

const memJobs = (jobState.__tldrJobs ??= new Map<string, GenerationJobRow>());
const activeJobIds = (jobState.__tldrActiveJobIds ??= new Set<string>());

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

function normalizeStaleRemoteJob(job: GenerationJobRow): GenerationJobRow {
  // If this container is actively running/queuing this job in memory, trust memory
  if (activeJobIds.has(job.id)) return job;

  const ageMs = Date.now() - new Date(job.updated_at).getTime();
  if (
    (job.status === "running" || job.status === "queued") &&
    ageMs > 240_000
  ) {
    const fixed: GenerationJobRow = {
      ...job,
      status: job.project_id ? "complete" : "error",
      error: job.project_id
        ? null
        : "Server restarted mid-generation — please try generating again.",
      updated_at: new Date().toISOString(),
    };
    void upsertJobRow(fixed);
    return fixed;
  }
  return job;
}

export async function getGenerationJob(
  jobId: string
): Promise<EnrichedGenerationJob | null> {
  const local = memJobs.get(jobId);
  if (local) return attachQueuePosition(local);
  const remote = await getJobRow(jobId);
  if (remote) {
    const normalized = normalizeStaleRemoteJob(remote);
    memJobs.set(jobId, normalized);
    return attachQueuePosition(normalized);
  }
  return null;
}

function attachQueuePosition(job: GenerationJobRow): EnrichedGenerationJob {
  if (job.status !== "queued") return job;
  const queuedInOrder = Array.from(memJobs.values())
    .filter((j) => j.status === "queued")
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const idx = queuedInOrder.findIndex((j) => j.id === job.id);
  return idx >= 0 ? { ...job, queuePosition: idx + 1 } : job;
}

export async function listRecentGenerationJobs(
  limit = 12
): Promise<EnrichedGenerationJob[]> {
  const merged = new Map<string, GenerationJobRow>();

  // Load remote rows first so live in-memory state always takes precedence
  const remote = await listJobRows(limit);
  if (remote) {
    for (const row of remote) {
      merged.set(row.id, normalizeStaleRemoteJob(row));
    }
  }
  for (const [id, local] of memJobs.entries()) {
    merged.set(id, local);
  }

  const all = Array.from(merged.values()).sort((a, b) =>
    b.created_at.localeCompare(a.created_at)
  );

  // Compute live queue positions for queued items
  const queuedIds = all
    .filter((j) => j.status === "queued")
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((j) => j.id);

  return all.slice(0, limit).map((job) => {
    if (job.status === "queued") {
      const pos = queuedIds.indexOf(job.id);
      if (pos >= 0) return { ...job, queuePosition: pos + 1 };
    }
    return job;
  });
}

export function getActiveQueueCount(): number {
  let count = 0;
  for (const jobId of activeJobIds) {
    const j = memJobs.get(jobId);
    if (j && (j.status === "running" || j.status === "queued")) {
      count += 1;
    }
  }
  return count;
}

export async function startBackgroundGenerationJob(
  options: Omit<GeneratePlanOptions, "onProgress"> & {
    createdByEmail?: string | null;
  }
): Promise<EnrichedGenerationJob> {
  const activeCount = getActiveQueueCount();
  if (activeCount >= MAX_GLOBAL_QUEUE) {
    throw new QueueFullError(activeCount, MAX_GLOBAL_QUEUE);
  }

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
    steps: [
      {
        stage: "cartographer",
        label: "Job submitted to background queue",
        detail: "Safe to navigate away — progress is tracked live in the navbar & library",
      },
    ],
    created_at: now,
    updated_at: now,
  };

  memJobs.set(jobId, job);
  activeJobIds.add(jobId);
  await upsertJobRow(job);

  // Serialize DB writes per job so an older "running" write can NEVER overwrite "complete"
  let writeChain: Promise<void> = Promise.resolve();
  const syncJob = (awaitWrite = false): Promise<void> => {
    job.updated_at = new Date().toISOString();
    const snapshot: GenerationJobRow = { ...job, steps: [...job.steps] };
    memJobs.set(jobId, snapshot);
    writeChain = writeChain.then(() => upsertJobRow(snapshot)).catch(() => {});
    return awaitWrite ? writeChain : Promise.resolve();
  };

  // Fire and forget in background (guarded by generateVideoPlan's single-concurrency FIFO queue)
  void (async () => {
    try {
      const plan = await generateVideoPlan({
        ...options,
        onProgress: (evt) => {
          if (evt.stage === "error") {
            job.status = "error";
            job.error = evt.error || evt.label;
          } else {
            // Stay "queued" while waiting in FIFO slot; flip to "running" once actively processing
            if (evt.label.startsWith("Queued (#")) {
              job.status = "queued";
            } else if (job.status === "queued") {
              job.status = "running";
            }
            job.steps.push(toStepRecord(evt));
            if (evt.plan) {
              job.project_id = evt.plan.id;
            }
          }
          void syncJob(false);
        },
      });

      job.status = "complete";
      job.project_id = plan.id;
      await syncJob(true);
    } catch (err) {
      job.status = "error";
      job.error = err instanceof Error ? err.message : "Pipeline failed";
      await syncJob(true);
    } finally {
      activeJobIds.delete(jobId);
    }
  })();

  return attachQueuePosition(job);
}
