import fs from "node:fs/promises";
import path from "node:path";
import { VideoPlanSchema, type VideoPlan } from "./schema";
import {
  deleteProjectRow,
  findProjectIdByCacheKey,
  isSupabaseDbConfigured,
  listProjectRows,
  upsertProjectRow,
} from "./supabase-db";
import {
  deleteProjectPrefix,
  downloadTextObject,
  isSupabaseStorageConfigured,
  listPrefixEntries,
  uploadObject,
} from "./supabase-storage";

const DATA_ROOT = path.join(process.cwd(), "data");
const PROJECTS_DIR = path.join(DATA_ROOT, "projects");
const CACHE_INDEX_PATH = path.join(DATA_ROOT, "cache-index.json");

type CacheIndex = Record<string, string>; // cacheKey -> projectId

export interface ProjectSummaryItem {
  id: string;
  createdAt: string;
  mode: string;
  tone: string;
  repo: {
    owner: string;
    name: string;
    architecturePattern: string;
    language: string;
  };
  telemetry: { overallTokPerSec: number };
  totalDurationSec: number;
}

async function ensureDirs(): Promise<void> {
  await fs.mkdir(PROJECTS_DIR, { recursive: true });
}

async function readCacheIndex(): Promise<CacheIndex> {
  try {
    const raw = await fs.readFile(CACHE_INDEX_PATH, "utf-8");
    return JSON.parse(raw) as CacheIndex;
  } catch {
    if (isSupabaseStorageConfigured()) {
      const remote = await downloadTextObject("cache-index.json");
      if (remote) {
        try {
          const parsed = JSON.parse(remote) as CacheIndex;
          await ensureDirs();
          await fs.writeFile(CACHE_INDEX_PATH, remote, "utf-8").catch(() => {});
          return parsed;
        } catch {
          // ignore malformed
        }
      }
    }
    return {};
  }
}

async function writeCacheIndex(index: CacheIndex): Promise<void> {
  await ensureDirs();
  const serialized = JSON.stringify(index, null, 2);
  await fs.writeFile(CACHE_INDEX_PATH, serialized, "utf-8");
  if (isSupabaseStorageConfigured()) {
    await uploadObject("cache-index.json", serialized, "application/json");
  }
}

export function getProjectDir(projectId: string): string {
  const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, "");
  return path.join(PROJECTS_DIR, safeId);
}

export async function saveProjectPlan(
  plan: VideoPlan,
  createdByEmail?: string | null
): Promise<void> {
  await ensureDirs();
  const dir = getProjectDir(plan.id);
  await fs.mkdir(dir, { recursive: true });
  const serialized = JSON.stringify(plan, null, 2);
  await fs.writeFile(path.join(dir, "plan.json"), serialized, "utf-8");

  await Promise.all([
    isSupabaseStorageConfigured()
      ? uploadObject(`projects/${plan.id}/plan.json`, serialized, "application/json")
      : Promise.resolve(false),
    isSupabaseDbConfigured()
      ? upsertProjectRow(plan, createdByEmail)
      : Promise.resolve(),
  ]);

  const index = await readCacheIndex();
  index[plan.cacheKey] = plan.id;
  await writeCacheIndex(index);
}

export async function getProjectPlan(projectId: string): Promise<VideoPlan | null> {
  const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeId) return null;

  try {
    const planPath = path.join(getProjectDir(safeId), "plan.json");
    const raw = await fs.readFile(planPath, "utf-8");
    return VideoPlanSchema.parse(JSON.parse(raw));
  } catch {
    if (isSupabaseStorageConfigured()) {
      const remote = await downloadTextObject(`projects/${safeId}/plan.json`);
      if (remote) {
        try {
          const parsed = VideoPlanSchema.parse(JSON.parse(remote));
          const dir = getProjectDir(safeId);
          await fs.mkdir(dir, { recursive: true }).catch(() => {});
          await fs.writeFile(path.join(dir, "plan.json"), remote, "utf-8").catch(() => {});
          return parsed;
        } catch {
          return null;
        }
      }
    }
    return null;
  }
}

export async function getCachedPlan(cacheKey: string): Promise<VideoPlan | null> {
  // 1. Prefer indexed Postgres lookup (zero race conditions!)
  if (isSupabaseDbConfigured()) {
    const pgId = await findProjectIdByCacheKey(cacheKey);
    if (pgId) {
      const plan = await getProjectPlan(pgId);
      if (plan) return plan;
    }
  }

  // 2. Fallback to local/storage index
  const index = await readCacheIndex();
  const projectId = index[cacheKey];
  if (!projectId) return null;
  return getProjectPlan(projectId);
}

export async function deleteProjectPlan(projectId: string): Promise<boolean> {
  const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeId) return false;
  const dir = getProjectDir(safeId);
  try {
    await fs.rm(dir, { recursive: true, force: true });
    await Promise.all([
      isSupabaseStorageConfigured() ? deleteProjectPrefix(safeId) : Promise.resolve(),
      isSupabaseDbConfigured() ? deleteProjectRow(safeId) : Promise.resolve(),
    ]);
    const index = await readCacheIndex();
    let changed = false;
    for (const [k, v] of Object.entries(index)) {
      if (v === safeId) {
        delete index[k];
        changed = true;
      }
    }
    if (changed) {
      await writeCacheIndex(index);
    }
    return true;
  } catch {
    return false;
  }
}

export async function listRecentPlans(limit = 24): Promise<VideoPlan[]> {
  try {
    await ensureDirs();
    const ids = new Set<string>();

    const localEntries = await fs.readdir(PROJECTS_DIR, { withFileTypes: true });
    for (const entry of localEntries) {
      if (entry.isDirectory()) ids.add(entry.name);
    }

    if (isSupabaseStorageConfigured()) {
      const remoteFolders = await listPrefixEntries("projects", 100);
      for (const f of remoteFolders) {
        if (f.name && f.id === null) {
          ids.add(f.name);
        }
      }
    }

    const plans = (
      await Promise.all(Array.from(ids).map((id) => getProjectPlan(id)))
    ).filter((p): p is VideoPlan => p !== null);

    return plans
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )
      .slice(0, limit);
  } catch {
    return [];
  }
}

export async function listProjectSummaries(limit = 24): Promise<ProjectSummaryItem[]> {
  // Fast <30ms Postgres metadata query when Supabase is configured
  if (isSupabaseDbConfigured()) {
    const rows = await listProjectRows(limit);
    if (rows && rows.length > 0) {
      return rows.map((r) => ({
        id: r.id,
        createdAt: r.created_at,
        mode: r.mode,
        tone: r.tone,
        repo: {
          owner: r.repo_owner,
          name: r.repo_name,
          architecturePattern: r.architecture_pattern,
          language: r.language,
        },
        telemetry: { overallTokPerSec: Number(r.overall_tok_per_sec) || 0 },
        totalDurationSec: Number(r.total_duration_sec) || 0,
      }));
    }
  }

  // Fallback for local dev or pre-migration Storage items (auto-backfills Postgres if configured!)
  const plans = await listRecentPlans(limit);
  if (isSupabaseDbConfigured() && plans.length > 0) {
    void Promise.all(plans.map((p) => upsertProjectRow(p)));
  }
  return plans.map((p) => ({
    id: p.id,
    createdAt: p.createdAt,
    mode: p.mode,
    tone: p.tone,
    repo: {
      owner: p.repo.owner,
      name: p.repo.name,
      architecturePattern: p.repo.architecturePattern,
      language: p.repo.language,
    },
    telemetry: { overallTokPerSec: p.telemetry.overallTokPerSec },
    totalDurationSec: Math.round((p.totalDurationInFrames / (p.fps || 30)) * 10) / 10,
  }));
}
