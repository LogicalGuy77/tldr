import fs from "node:fs/promises";
import path from "node:path";
import type { VideoPlan } from "./schema";
import { getProjectDir, getProjectPlan } from "./storage";
import {
  deleteObjects,
  getPublicObjectUrl,
  isSupabaseStorageConfigured,
  objectExists,
  uploadFileFromDisk,
} from "./supabase-storage";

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

const globalState = globalThis as unknown as {
  __tldrExportJobs?: Map<string, ExportJobStatus>;
  __tldrExportQueue?: PendingJob[];
  __tldrExportRunning?: boolean;
  __tldrBundleUrl?: string;
};

const jobs = (globalState.__tldrExportJobs ??= new Map<string, ExportJobStatus>());
const queue = (globalState.__tldrExportQueue ??= []);

export function getExportFilePath(projectId: string): string {
  return path.join(getProjectDir(projectId), "export.mp4");
}

export function getRemoteExportObjectPath(projectId: string): string {
  const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, "");
  return `projects/${safeId}/export.mp4`;
}

export async function invalidateCachedExport(projectId: string): Promise<void> {
  jobs.delete(projectId);
  await fs.rm(getExportFilePath(projectId), { force: true }).catch(() => {});
  if (isSupabaseStorageConfigured()) {
    await deleteObjects([getRemoteExportObjectPath(projectId)]);
  }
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

function scalePlanTo30Fps(plan: VideoPlan): VideoPlan {
  const safeWidth = Math.max(2, Math.round(plan.width || 1920));
  const safeHeight = Math.max(2, Math.round(plan.height || 1080));
  if (plan.fps === 30) {
    return {
      ...plan,
      width: safeWidth,
      height: safeHeight,
      totalDurationInFrames: Math.max(30, Math.round(plan.totalDurationInFrames)),
    };
  }
  const ratio = 30 / plan.fps;
  const scaleF = (f: number) => Math.max(0, Math.round(f * ratio));

  const scaledActs = plan.acts.map((act) => ({
    ...act,
    startFrame: scaleF(act.startFrame),
    durationInFrames: Math.max(15, scaleF(act.durationInFrames)),
    beats: act.beats.map((b) => ({
      ...b,
      startFrame: scaleF(b.startFrame),
      endFrame: Math.max(scaleF(b.startFrame) + 1, scaleF(b.endFrame)),
    })),
  }));

  const maxActEnd = scaledActs.reduce(
    (acc, a) => Math.max(acc, a.startFrame + a.durationInFrames),
    30
  );

  return {
    ...plan,
    fps: 30,
    width: safeWidth,
    height: safeHeight,
    totalDurationInFrames: Math.max(maxActEnd, scaleF(plan.totalDurationInFrames)),
    acts: scaledActs,
    captions: plan.captions.map((c) => ({
      ...c,
      startFrame: scaleF(c.startFrame),
      endFrame: Math.max(scaleF(c.startFrame) + 1, scaleF(c.endFrame)),
    })),
  };
}

export async function getExportStatus(projectId: string): Promise<ExportJobStatus> {
  const existing = jobs.get(projectId);
  if (
    existing &&
    (existing.status === "queued" ||
      existing.status === "bundling" ||
      existing.status === "rendering")
  ) {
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
    // Check Supabase Storage for persisted export
    if (isSupabaseStorageConfigured()) {
      const existsRemote = await objectExists(getRemoteExportObjectPath(projectId));
      if (existsRemote) {
        return setJob(projectId, {
          status: "ready",
          progress: 100,
          message: "MP4 ready for download",
          downloadUrl: `/api/projects/${encodeURIComponent(projectId)}/export?download=1`,
          error: undefined,
        });
      }
    }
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
  // 1. Prefer Docker pre-built bundle (ZERO Webpack RAM overhead at runtime!)
  const prebuiltDir = path.join(process.cwd(), "remotion-bundle");
  try {
    await fs.access(path.join(prebuiltDir, "index.html"));
    return prebuiltDir;
  } catch {
    // Not prebuilt (e.g. local dev) — bundle once and cache
  }

  if (globalState.__tldrBundleUrl) {
    try {
      await fs.access(globalState.__tldrBundleUrl);
      return globalState.__tldrBundleUrl;
    } catch {
      globalState.__tldrBundleUrl = undefined;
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

  globalState.__tldrBundleUrl = serveUrl;
  return serveUrl;
}

async function processQueue(): Promise<void> {
  if (globalState.__tldrExportRunning) return;
  globalState.__tldrExportRunning = true;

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
          message: "Preparing cinema renderer...",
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

        // Guarantee exact integer output dimensions for stitchFramesToVideo()
        const twoThirdsW = composition.width * (2 / 3);
        const twoThirdsH = composition.height * (2 / 3);
        const exportScale =
          Number.isInteger(twoThirdsW) &&
          Number.isInteger(twoThirdsH) &&
          twoThirdsW % 2 === 0 &&
          twoThirdsH % 2 === 0
            ? 2 / 3
            : 1;

        setJob(projectId, {
          status: "rendering",
          progress: 10,
          message: `Rendering ${composition.durationInFrames} frames at ${Math.round(composition.width * exportScale)}x${Math.round(composition.height * exportScale)}@30fps...`,
        });

        // Memory-safe + fast settings tuned for cloud containers (concurrency: 1, exact 1280x720, JPEG capture + veryfast x264)
        await renderMedia({
          composition,
          serveUrl,
          codec: "h264",
          x264Preset: "veryfast",
          imageFormat: "jpeg",
          jpegQuality: 90,
          outputLocation,
          inputProps,
          scale: exportScale,
          concurrency: 1,
          timeoutInMilliseconds: 90_000,
          offthreadVideoCacheSizeInBytes: 32 * 1024 * 1024,
          chromiumOptions: {
            disableWebSecurity: true,
            gl: "swangle",
          },
          onProgress: ({ progress }) => {
            const pct = Math.min(99, Math.max(10, Math.round(10 + progress * 89)));
            setJob(projectId, {
              status: "rendering",
              progress: pct,
              message: `Encoding tldr; video (${pct}%)...`,
            });
          },
        });

        const stat = await fs.stat(outputLocation);
        if (isSupabaseStorageConfigured()) {
          await uploadFileFromDisk(
            getRemoteExportObjectPath(projectId),
            outputLocation,
            "video/mp4"
          );
        }

        setJob(projectId, {
          status: "ready",
          progress: 100,
          message: "MP4 ready for download",
          downloadUrl: `/api/projects/${encodeURIComponent(projectId)}/export?download=1`,
          sizeBytes: stat.size,
        });
      } catch (err) {
        console.error(`[Export:${projectId}] failed:`, err);
        setJob(projectId, {
          status: "error",
          progress: 0,
          message: "MP4 export failed",
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  } finally {
    globalState.__tldrExportRunning = false;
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
    await invalidateCachedExport(projectId);
  }

  const activeExports =
    queue.length + (globalState.__tldrExportRunning ? 1 : 0);
  if (activeExports >= 5 && !queue.some((j) => j.projectId === projectId)) {
    return {
      projectId,
      status: "error",
      progress: 0,
      message: "Export queue is full (5/5)",
      error:
        "The MP4 export queue is full (5/5 active renders). Please try again in a couple of minutes.",
      updatedAt: new Date().toISOString(),
    };
  }

  const queued = setJob(projectId, {
    status: "queued",
    progress: 2,
    message:
      queue.length > 0
        ? `Queued (#${queue.length + 1} in render queue)...`
        : "Starting MP4 render...",
    error: undefined,
  });

  if (!queue.some((j) => j.projectId === projectId)) {
    queue.push({ projectId, mediaBaseUrl });
  }

  void processQueue();
  return queued;
}

export function getRemoteExportPublicUrl(projectId: string): string | null {
  return getPublicObjectUrl(getRemoteExportObjectPath(projectId));
}
