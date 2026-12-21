import fs from "node:fs/promises";
import path from "node:path";
import { VideoPlanSchema, type VideoPlan } from "./schema";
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

export async function saveProjectPlan(plan: VideoPlan): Promise<void> {
  await ensureDirs();
  const dir = getProjectDir(plan.id);
  await fs.mkdir(dir, { recursive: true });
  const serialized = JSON.stringify(plan, null, 2);
  await fs.writeFile(path.join(dir, "plan.json"), serialized, "utf-8");

  if (isSupabaseStorageConfigured()) {
    await uploadObject(
      `projects/${plan.id}/plan.json`,
      serialized,
      "application/json"
    );
  }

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
    if (isSupabaseStorageConfigured()) {
      await deleteProjectPrefix(safeId);
    }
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
