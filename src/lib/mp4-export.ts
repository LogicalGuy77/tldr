import fs from "node:fs/promises";
import path from "node:path";
import type { VideoPlan } from "./schema";
import { getProjectDir, getProjectPlan } from "./storage";

export interface ExportJobStatus {
  projectId: string;
  status: "idle" | "queued" | "bundling" | "rendering" | "ready" | "error";
  progress: number; // 0..100
  message: string;
  downloadUrl?: string;
  sizeBytes?: number;
  error?: string;
  updatedAt: string;
}

interface PendingJob {
  projectId: string;
  mediaBaseUrl: string;
}

// Persist queue & bundle cache across Next.js dev HMR reloads via globalThis
const globalState = globalThis as unknown as {
  __codeplaneExportJobs?: Map<string, ExportJobStatus>;
  __codeplaneExportQueue?: PendingJob[];
  __codeplaneExportRunning?: boolean;
  __codeplaneBundleUrl?: string;
};

const jobs = (globalState.__codeplaneExportJobs ??= new Map<string, ExportJobStatus>());
const queue = (globalState.__codeplaneExportQueue ??= []);

export function getExportFilePath(projectId: string): string {
  return path.join(getProjectDir(projectId), "export.mp4");
}

function setJob(projectId: string, patch: Partial<ExportJobStatus>): ExportJobStatus {
  const prev = jobs.get(projectId) ?? {
    projectId,
    status: "idle" as const,
    progress: 0,
    message: "Ready to export",
    updatedAt: new Date().toISOString(),
  };
  const next: ExportJobStatus = {
    ...prev,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  jobs.set(projectId, next);
  return next;
}

/**
 * Downscale a 60fps VideoPlan cleanly to 30fps for 2x faster, OOM-safe MP4 rendering
 * while preserving exact real-world audio/beat timing.
 */
function scalePlanTo30Fps(plan: VideoPlan): VideoPlan {
  if (plan.fps === 30) return plan;
  const ratio = 30 / plan.fps;
  const scaleF = (f: number) => Math.max(0, Math.round(f * ratio));

  return {
    ...plan,
    fps: 30,
    totalDurationInFrames: Math.max(30, scaleF(plan.totalDurationInFrames)),
    acts: plan.acts.map((act) => ({
      ...act,
      startFrame: scaleF(act.startFrame),
      durationInFrames: Math.max(15, scaleF(act.durationInFrames)),
      beats: act.beats.map((b) => ({
        ...b,
        startFrame: scaleF(b.startFrame),
        endFrame: Math.max(scaleF(b.startFrame) + 1, scaleF(b.endFrame)),
      })),
    })),
    captions: plan.captions.map((c) => ({
      ...c,
      startFrame: scaleF(c.startFrame),
      endFrame: Math.max(scaleF(c.startFrame) + 1, scaleF(c.endFrame)),
    })),
  };
}

export async function getExportStatus(projectId: string): Promise<ExportJobStatus> {
  const existing = jobs.get(projectId);
  if (existing && (existing.status === "queued" || existing.status === "bundling" || existing.status === "rendering")) {
    return existing;
  }

  try {
    const stat = await fs.stat(getExportFilePath(projectId));
    if (stat.size > 10_000) {
      return setJob(projectId, {
        status: "ready",
        progress: 100,
        message: "MP4 ready for download",
        downloadUrl: `/api/projects/${encodeURIComponent(projectId)}/export?download=1`,
        sizeBytes: stat.size,
        error: undefined,
      });
    }
  } catch {
    // No cached MP4 yet
  }

  return (
    existing ?? {
      projectId,
      status: "idle",
      progress: 0,
      message: "Not exported yet",
      updatedAt: new Date().toISOString(),
    }
  );
}

async function ensureRemotionBundle(): Promise<string> {
  if (globalState.__codeplaneBundleUrl) {
    try {
      await fs.access(globalState.__codeplaneBundleUrl);
      return globalState.__codeplaneBundleUrl;
    } catch {
      globalState.__codeplaneBundleUrl = undefined;
    }
  }

  const { bundle } = await import("@remotion/bundler");
  const entryPoint = path.join(process.cwd(), "src", "remotion", "index.ts");

  const serveUrl = await bundle({
    entryPoint,
    webpackOverride: (config) => ({
      ...config,
      resolve: {
        ...config.resolve,
        alias: {
          ...(config.resolve?.alias ?? {}),
          "@": path.join(process.cwd(), "src"),
        },
      },
    }),
  });

  globalState.__codeplaneBundleUrl = serveUrl;
  return serveUrl;
}

async function processQueue(): Promise<void> {
  if (globalState.__codeplaneExportRunning) return;
  globalState.__codeplaneExportRunning = true;

  try {
    while (queue.length > 0) {
      const next = queue.shift();
      if (!next) break;
      const { projectId, mediaBaseUrl } = next;

      try {
        const plan = await getProjectPlan(projectId);
        if (!plan) {
          setJob(projectId, {
            status: "error",
            error: "Project plan not found",
            message: "Project not found",
          });
          continue;
        }

        setJob(projectId, {
          status: "bundling",
          progress: 5,
          message: "Preparing Remotion cinema bundle...",
          error: undefined,
        });

        const serveUrl = await ensureRemotionBundle();
        const { selectComposition, renderMedia } = await import("@remotion/renderer");

        const plan30 = scalePlanTo30Fps(plan);
        const inputProps = {
          plan: plan30,
          showCaptions: true,
          enableAmbient: true,
          enableSfx: true,
          mediaBaseUrl,
        };

        const composition = await selectComposition({
          serveUrl,
          id: "CodePlaneExplainer",
          inputProps,
        });

        const outputLocation = getExportFilePath(projectId);
        await fs.mkdir(path.dirname(outputLocation), { recursive: true });

        setJob(projectId, {
          status: "rendering",
          progress: 10,
          message: `Rendering ${plan30.totalDurationInFrames} frames at 30fps...`,
        });

        await renderMedia({
          composition,
          serveUrl,
          codec: "h264",
          outputLocation,
          inputProps,
          scale: 0.75, // Crisp 1440x810 HD render — ~2x faster & OOM-safe!
          concurrency: 2,
          onProgress: ({ progress }) => {
            const pct = Math.min(99, Math.max(10, Math.round(10 + progress * 89)));
            setJob(projectId, {
              status: "rendering",
              progress: pct,
              message: `Encoding 3b1b video (${pct}%)...`,
            });
          },
        });

        const stat = await fs.stat(outputLocation);
        setJob(projectId, {
          status: "ready",
          progress: 100,
          message: "MP4 ready for download",
          downloadUrl: `/api/projects/${encodeURIComponent(projectId)}/export?download=1`,
          sizeBytes: stat.size,
        });
      } catch (err) {
        setJob(projectId, {
          status: "error",
          progress: 0,
          message: "MP4 export failed",
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  } finally {
    globalState.__codeplaneExportRunning = false;
  }
}

export async function enqueueMp4Export(
  projectId: string,
  mediaBaseUrl: string,
  forceRerender = false
): Promise<ExportJobStatus> {
  if (!forceRerender) {
    const current = await getExportStatus(projectId);
    if (
      current.status === "ready" ||
      current.status === "queued" ||
      current.status === "bundling" ||
      current.status === "rendering"
    ) {
      return current;
    }
  } else {
    await fs.rm(getExportFilePath(projectId), { force: true }).catch(() => {});
  }

  const queued = setJob(projectId, {
    status: "queued",
    progress: 2,
    message: queue.length > 0 ? `Queued (#${queue.length + 1} in render queue)...` : "Starting MP4 render...",
    error: undefined,
  });

  if (!queue.some((j) => j.projectId === projectId)) {
    queue.push({ projectId, mediaBaseUrl });
  }

  void processQueue();
  return queued;
}
