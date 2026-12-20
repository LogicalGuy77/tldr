import fs from "node:fs/promises";
import path from "node:path";
import { VideoPlanSchema, type VideoPlan } from "./schema";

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
    return {};
  }
}

async function writeCacheIndex(index: CacheIndex): Promise<void> {
  await ensureDirs();
  await fs.writeFile(CACHE_INDEX_PATH, JSON.stringify(index, null, 2), "utf-8");
}

export function getProjectDir(projectId: string): string {
  const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, "");
  return path.join(PROJECTS_DIR, safeId);
}

export async function saveProjectPlan(plan: VideoPlan): Promise<void> {
  await ensureDirs();
  const dir = getProjectDir(plan.id);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, "plan.json"), JSON.stringify(plan, null, 2), "utf-8");

  const index = await readCacheIndex();
  index[plan.cacheKey] = plan.id;
  await writeCacheIndex(index);
}

export async function getProjectPlan(projectId: string): Promise<VideoPlan | null> {
  try {
    const planPath = path.join(getProjectDir(projectId), "plan.json");
    const raw = await fs.readFile(planPath, "utf-8");
    return VideoPlanSchema.parse(JSON.parse(raw));
  } catch {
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
    const entries = await fs.readdir(PROJECTS_DIR, { withFileTypes: true });
    const plans: VideoPlan[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const plan = await getProjectPlan(entry.name);
      if (plan) plans.push(plan);
    }
    return plans
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, limit);
  } catch {
    return [];
  }
}
