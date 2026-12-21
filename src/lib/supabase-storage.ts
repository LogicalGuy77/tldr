import fs from "node:fs/promises";

const BUCKET = process.env.SUPABASE_STORAGE_BUCKET?.trim() || "tldr-media";

function getConfig(): { url: string; serviceKey: string } | null {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) return null;
  return { url, serviceKey };
}

export function isSupabaseStorageConfigured(): boolean {
  return getConfig() !== null;
}

export function getPublicObjectUrl(objectPath: string): string | null {
  const cfg = getConfig();
  if (!cfg) return null;
  const clean = objectPath.replace(/^\/+/, "");
  return `${cfg.url}/storage/v1/object/public/${BUCKET}/${clean}`;
}

export async function uploadObject(
  objectPath: string,
  body: Buffer | string,
  contentType: string
): Promise<boolean> {
  const cfg = getConfig();
  if (!cfg) return false;
  const clean = objectPath.replace(/^\/+/, "");
  const payload = typeof body === "string" ? Buffer.from(body, "utf8") : body;

  const res = await fetch(`${cfg.url}/storage/v1/object/${BUCKET}/${clean}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.serviceKey}`,
      apikey: cfg.serviceKey,
      "Content-Type": contentType,
      "x-upsert": "true",
    },
    body: new Uint8Array(payload),
    signal: AbortSignal.timeout(60_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    console.error(`[SupabaseStorage] upload failed for ${clean} (${res.status}):`, errText.slice(0, 200));
    return false;
  }
  return true;
}

export async function uploadFileFromDisk(
  objectPath: string,
  localFilePath: string,
  contentType: string
): Promise<boolean> {
  if (!isSupabaseStorageConfigured()) return false;
  try {
    const data = await fs.readFile(localFilePath);
    return await uploadObject(objectPath, data, contentType);
  } catch (err) {
    console.error(`[SupabaseStorage] failed reading ${localFilePath}:`, err);
    return false;
  }
}

export async function downloadTextObject(objectPath: string): Promise<string | null> {
  const cfg = getConfig();
  if (!cfg) return null;
  const clean = objectPath.replace(/^\/+/, "");

  try {
    const res = await fetch(`${cfg.url}/storage/v1/object/${BUCKET}/${clean}`, {
      headers: {
        Authorization: `Bearer ${cfg.serviceKey}`,
        apikey: cfg.serviceKey,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

export async function objectExists(objectPath: string): Promise<boolean> {
  const publicUrl = getPublicObjectUrl(objectPath);
  if (!publicUrl) return false;
  try {
    const res = await fetch(publicUrl, {
      method: "HEAD",
      signal: AbortSignal.timeout(8_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function listPrefixEntries(
  prefix: string,
  limit = 100
): Promise<Array<{ name: string; id: string | null }>> {
  const cfg = getConfig();
  if (!cfg) return [];
  const cleanPrefix = prefix.replace(/^\/+|\/+$/g, "");

  try {
    const res = await fetch(`${cfg.url}/storage/v1/object/list/${BUCKET}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.serviceKey}`,
        apikey: cfg.serviceKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        prefix: cleanPrefix,
        limit,
        offset: 0,
        sortBy: { column: "name", order: "asc" },
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as Array<{ name: string; id: string | null }>;
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function deleteObjects(objectPaths: string[]): Promise<void> {
  const cfg = getConfig();
  if (!cfg || objectPaths.length === 0) return;

  try {
    await fetch(`${cfg.url}/storage/v1/object/${BUCKET}`, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${cfg.serviceKey}`,
        apikey: cfg.serviceKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        prefixes: objectPaths.map((p) => p.replace(/^\/+/, "")),
      }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    console.error("[SupabaseStorage] delete failed:", err);
  }
}

export async function deleteProjectPrefix(projectId: string): Promise<void> {
  if (!isSupabaseStorageConfigured()) return;
  const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, "");
  const toDelete: string[] = [`projects/${safeId}/plan.json`];

  for (const sub of ["audio", "video"]) {
    const files = await listPrefixEntries(`projects/${safeId}/${sub}`, 100);
    for (const f of files) {
      if (f.name && f.id) {
        toDelete.push(`projects/${safeId}/${sub}/${f.name}`);
      }
    }
  }
  await deleteObjects(toDelete);
}
