import type { VideoPlan } from "./schema";

export interface ProjectSummaryRow {
  id: string;
  cache_key: string;
  created_at: string;
  mode: string;
  tone: string;
  repo_owner: string;
  repo_name: string;
  repo_url: string;
  architecture_pattern: string;
  language: string;
  overall_tok_per_sec: number;
  total_duration_sec: number;
  created_by_email: string | null;
}

export interface JobStepRecord {
  stage: string;
  label: string;
  detail?: string;
  model?: string;
  tokPerSec?: number;
  elapsedMs?: number;
}

export interface GenerationJobRow {
  id: string;
  status: "queued" | "running" | "complete" | "error";
  repo_url: string;
  mode: string;
  tone: string;
  created_by_email: string | null;
  project_id: string | null;
  error: string | null;
  steps: JobStepRecord[];
  created_at: string;
  updated_at: string;
}

function getRestConfig(): { url: string; serviceKey: string } | null {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) return null;
  return { url, serviceKey };
}

export function isSupabaseDbConfigured(): boolean {
  return getRestConfig() !== null;
}

function restHeaders(serviceKey: string, extra?: Record<string, string>) {
  return {
    Authorization: `Bearer ${serviceKey}`,
    apikey: serviceKey,
    "Content-Type": "application/json",
    ...extra,
  };
}

export async function upsertProjectRow(
  plan: VideoPlan,
  createdByEmail?: string | null
): Promise<void> {
  const cfg = getRestConfig();
  if (!cfg) return;

  const row: ProjectSummaryRow = {
    id: plan.id,
    cache_key: plan.cacheKey,
    created_at: plan.createdAt,
    mode: plan.mode,
    tone: plan.tone,
    repo_owner: plan.repo.owner,
    repo_name: plan.repo.name,
    repo_url: plan.repo.url,
    architecture_pattern: plan.repo.architecturePattern,
    language: plan.repo.language,
    overall_tok_per_sec: plan.telemetry.overallTokPerSec,
    total_duration_sec: Math.round((plan.totalDurationInFrames / (plan.fps || 30)) * 10) / 10,
    created_by_email: createdByEmail ?? null,
  };

  try {
    const res = await fetch(`${cfg.url}/rest/v1/tldr_projects?on_conflict=id`, {
      method: "POST",
      headers: restHeaders(cfg.serviceKey, {
        Prefer: "resolution=merge-duplicates,return=minimal",
      }),
      body: JSON.stringify(row),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.error("[SupabaseDB] upsertProjectRow failed:", res.status, await res.text().catch(() => ""));
    }
  } catch (err) {
    console.error("[SupabaseDB] upsertProjectRow error:", err);
  }
}

export async function listProjectRows(limit = 24): Promise<ProjectSummaryRow[] | null> {
  const cfg = getRestConfig();
  if (!cfg) return null;

  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/tldr_projects?select=*&order=created_at.desc&limit=${limit}`,
      {
        headers: restHeaders(cfg.serviceKey),
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as ProjectSummaryRow[];
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

export async function findProjectIdByCacheKey(cacheKey: string): Promise<string | null> {
  const cfg = getRestConfig();
  if (!cfg) return null;

  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/tldr_projects?select=id&cache_key=eq.${encodeURIComponent(cacheKey)}&order=created_at.desc&limit=1`,
      {
        headers: restHeaders(cfg.serviceKey),
        cache: "no-store",
        signal: AbortSignal.timeout(8_000),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{ id: string }>;
    return data[0]?.id ?? null;
  } catch {
    return null;
  }
}

export async function deleteProjectRow(projectId: string): Promise<void> {
  const cfg = getRestConfig();
  if (!cfg) return;

  try {
    await fetch(
      `${cfg.url}/rest/v1/tldr_projects?id=eq.${encodeURIComponent(projectId)}`,
      {
        method: "DELETE",
        headers: restHeaders(cfg.serviceKey),
        signal: AbortSignal.timeout(10_000),
      }
    );
  } catch (err) {
    console.error("[SupabaseDB] deleteProjectRow error:", err);
  }
}

export async function upsertJobRow(job: GenerationJobRow): Promise<void> {
  const cfg = getRestConfig();
  if (!cfg) return;

  try {
    const res = await fetch(`${cfg.url}/rest/v1/tldr_jobs?on_conflict=id`, {
      method: "POST",
      headers: restHeaders(cfg.serviceKey, {
        Prefer: "resolution=merge-duplicates,return=minimal",
      }),
      body: JSON.stringify(job),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.error("[SupabaseDB] upsertJobRow failed:", res.status, await res.text().catch(() => ""));
    }
  } catch (err) {
    console.error("[SupabaseDB] upsertJobRow error:", err);
  }
}

export async function getJobRow(jobId: string): Promise<GenerationJobRow | null> {
  const cfg = getRestConfig();
  if (!cfg) return null;

  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/tldr_jobs?select=*&id=eq.${encodeURIComponent(jobId)}&limit=1`,
      {
        headers: restHeaders(cfg.serviceKey),
        cache: "no-store",
        signal: AbortSignal.timeout(8_000),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as GenerationJobRow[];
    return data[0] ?? null;
  } catch {
    return null;
  }
}

export async function listJobRows(limit = 16): Promise<GenerationJobRow[] | null> {
  const cfg = getRestConfig();
  if (!cfg) return null;

  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/tldr_jobs?select=*&order=created_at.desc&limit=${limit}`,
      {
        headers: restHeaders(cfg.serviceKey),
        cache: "no-store",
        signal: AbortSignal.timeout(8_000),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as GenerationJobRow[];
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}
