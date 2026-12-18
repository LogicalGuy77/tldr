export interface ParsedGitHubRef {
  owner: string;
  repo: string;
  branch?: string;
  subpath?: string;
  canonicalUrl: string;
}

export interface FetchedFile {
  path: string;
  size: number;
  language: string;
  content: string;
  rawLines: string[];
  score: number;
  inDegree: number;
  outDegree: number;
  imports: string[];
}

export interface FetchedRepo {
  ref: ParsedGitHubRef;
  defaultBranch: string;
  commitSha: string;
  stars: number;
  language: string;
  description: string;
  totalTreeFiles: number;
  treePaths: string[];
  files: FetchedFile[];
  importEdges: Array<{ from: string; to: string }>;
  promptContext: string;
  elapsedMs: number;
}

const EXCLUDED_DIRS = [
  "node_modules/",
  ".git/",
  ".next/",
  "dist/",
  "build/",
  "out/",
  "vendor/",
  "target/",
  "__pycache__/",
  ".venv/",
  "venv/",
  "coverage/",
  ".turbo/",
  ".cache/",
  "docs/assets/",
  "public/images/",
  "assets/",
];

const EXCLUDED_FILES = new Set([
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lockb",
  "cargo.lock",
  "poetry.lock",
  "composer.lock",
  "gemfile.lock",
  "go.sum",
  "license",
  "license.md",
  "changelog.md",
  "contributing.md",
  "code_of_conduct.md",
]);

const CODE_EXTENSIONS: Record<string, string> = {
  ts: "typescript",
  tsx: "tsx",
  js: "javascript",
  jsx: "jsx",
  mjs: "javascript",
  cjs: "javascript",
  py: "python",
  go: "go",
  rs: "rust",
  java: "java",
  kt: "kotlin",
  rb: "ruby",
  php: "php",
  cs: "csharp",
  cpp: "cpp",
  c: "c",
  h: "c",
  swift: "swift",
  sql: "sql",
  json: "json",
  toml: "toml",
  yaml: "yaml",
  yml: "yaml",
  md: "markdown",
};

const MANIFEST_NAMES = new Set([
  "package.json",
  "pyproject.toml",
  "cargo.toml",
  "go.mod",
  "requirements.txt",
  "readme.md",
]);

export function parseGitHubUrl(rawInput: string): ParsedGitHubRef {
  const cleaned = rawInput.trim().replace(/\/+$/, "");
  if (!cleaned) {
    throw new Error("Please enter a GitHub repository URL.");
  }

  // Handle shorthand "owner/repo"
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cleaned)) {
    const [owner, repoRaw] = cleaned.split("/");
    const repo = repoRaw.replace(/\.git$/, "");
    return {
      owner,
      repo,
      canonicalUrl: `https://github.com/${owner}/${repo}`,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(cleaned.startsWith("http") ? cleaned : `https://${cleaned}`);
  } catch {
    throw new Error("Invalid URL format. Example: https://github.com/pmndrs/zustand");
  }

  if (!parsed.hostname.endsWith("github.com")) {
    throw new Error("URL must point to github.com (e.g., https://github.com/owner/repo).");
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  if (segments.length < 2) {
    throw new Error("GitHub URL must include both owner and repository name.");
  }

  const owner = segments[0];
  const repo = segments[1].replace(/\.git$/, "");

  // Support monorepo URLs: /owner/repo/tree/<branch>/<subpath...>
  let branch: string | undefined;
  let subpath: string | undefined;
  if (segments.length >= 4 && (segments[2] === "tree" || segments[2] === "blob")) {
    branch = segments[3];
    if (segments.length > 4) {
      subpath = segments.slice(4).join("/");
    }
  }

  return {
    owner,
    repo,
    branch,
    subpath,
    canonicalUrl: `https://github.com/${owner}/${repo}`,
  };
}

export function detectLanguageFromPath(filePath: string): string {
  const lower = filePath.toLowerCase();
  const base = lower.split("/").pop() ?? lower;
  if (base === "dockerfile") return "dockerfile";
  const ext = base.includes(".") ? base.split(".").pop() ?? "" : "";
  return CODE_EXTENSIONS[ext] ?? "text";
}

function isExcludedPath(path: string, size?: number): boolean {
  const lower = path.toLowerCase();
  const base = lower.split("/").pop() ?? lower;

  if (size !== undefined && (size === 0 || size > 90_000)) return true;
  if (EXCLUDED_FILES.has(base)) return true;
  if (EXCLUDED_DIRS.some((dir) => lower.startsWith(dir) || lower.includes(`/${dir}`))) {
    return true;
  }
  if (
    lower.endsWith(".min.js") ||
    lower.endsWith(".min.css") ||
    lower.endsWith(".map") ||
    lower.endsWith(".d.ts") ||
    lower.endsWith(".snap") ||
    lower.endsWith(".svg") ||
    lower.endsWith(".png") ||
    lower.endsWith(".jpg") ||
    lower.endsWith(".jpeg") ||
    lower.endsWith(".gif") ||
    lower.endsWith(".ico") ||
    lower.endsWith(".woff") ||
    lower.endsWith(".woff2") ||
    lower.endsWith(".ttf") ||
    lower.endsWith(".mp4") ||
    lower.endsWith(".mp3") ||
    lower.endsWith(".pdf") ||
    lower.endsWith(".zip") ||
    lower.endsWith(".wasm")
  ) {
    return true;
  }

  const ext = base.includes(".") ? base.split(".").pop() ?? "" : "";
  if (!CODE_EXTENSIONS[ext] && base !== "dockerfile") {
    return true;
  }

  return false;
}

function normalizePrimaryLanguage(lang?: string | null): string | null {
  if (!lang) return null;
  const lower = lang.toLowerCase();
  if (lower === "typescript") return "typescript";
  if (lower === "javascript") return "javascript";
  if (lower === "python") return "python";
  if (lower === "go") return "go";
  if (lower === "rust") return "rust";
  if (lower === "java") return "java";
  if (lower === "c++") return "cpp";
  if (lower === "c#") return "csharp";
  return lower;
}

function preScoreFilePath(
  path: string,
  size: number,
  repoName: string,
  primaryLang: string | null,
  subpath?: string
): number {
  const lower = path.toLowerCase();
  const base = lower.split("/").pop() ?? lower;
  const depth = path.split("/").length;
  const repoSlug = repoName.toLowerCase().replace(/-/g, "_");
  const repoDash = repoName.toLowerCase();
  const fileLang = detectLanguageFromPath(path);
  let score = 10;

  if (subpath) {
    const normalizedSub = subpath.toLowerCase().replace(/\/+$/, "");
    if (lower.startsWith(`${normalizedSub}/`)) {
      score += 55;
    } else if (!MANIFEST_NAMES.has(base)) {
      score -= 35;
    }
  }

  // Root README & manifests (avoid grabbing nested subpackage READMEs as core code)
  if (base === "readme.md" && depth === 1) score += 42;
  else if (base === "readme.md") score -= 18;
  if (MANIFEST_NAMES.has(base) && depth <= 2) score += 28;

  // Strongly boost the repository's own top-level package directory (e.g. vllm/, fastapi/, flask/)
  if (
    lower.startsWith(`${repoDash}/`) ||
    lower.startsWith(`${repoSlug}/`) ||
    lower.startsWith(`packages/${repoDash}/`)
  ) {
    score += 36;
  }

  // Match repository's primary programming language so side folders (e.g. rust/ in a Python repo) don't hijack
  if (primaryLang && fileLang !== "markdown" && fileLang !== "json" && fileLang !== "toml" && fileLang !== "yaml") {
    const langFamilyMatch =
      fileLang === primaryLang ||
      (primaryLang === "typescript" && (fileLang === "tsx" || fileLang === "javascript")) ||
      (primaryLang === "javascript" && fileLang === "jsx");
    if (langFamilyMatch) {
      score += 22;
    } else if (!subpath) {
      score -= 18;
    }
  }

  // Strongly prefer core source directories
  if (
    lower.startsWith("src/") ||
    lower.startsWith("lib/") ||
    lower.startsWith("app/") ||
    lower.startsWith("pkg/") ||
    lower.startsWith("internal/") ||
    lower.startsWith("core/")
  ) {
    score += 20;
  }

  // Entrypoints, schedulers, engines, routers & architectural hubs
  if (
    /^(index|main|app|server|api_server|serving_chat|router|routes|api|client|store|engine|llm_engine|async_llm|async_llm_engine|scheduler|worker|gpu_worker|core|cli|middleware|handler|controller|pipeline|schema|types|vanilla|react|application)\.(ts|tsx|js|jsx|mjs|py|go|rs)$/.test(
      base
    )
  ) {
    score += 26;
  }
  if (
    lower.includes("/entrypoints/openai/") ||
    lower.includes("/v1/engine/") ||
    lower.includes("/v1/core/sched/") ||
    lower.includes("/v1/worker/") ||
    lower.includes("/entrypoints/") ||
    lower.includes("/engine/") ||
    lower.includes("/core/") ||
    lower.includes("/routing/")
  ) {
    score += 18;
  }

  // Mildly deprioritize secondary/auxiliary subsystems unless user explicitly passed a subpath
  if (
    !subpath &&
    (lower.includes("/snapshot/") ||
      lower.includes("/elastic_ep/") ||
      lower.includes("/spec_decode/") ||
      lower.includes("/lora/") ||
      lower.includes("/plugins/") ||
      lower.includes("/benchmarks/") ||
      lower.includes("/profiler/"))
  ) {
    score -= 22;
  }

  // Deprioritize tests, mocks, benchmarks, tools, scripts, examples, docs
  if (
    lower.includes("__tests__") ||
    lower.includes("/test/") ||
    lower.includes("/tests/") ||
    lower.startsWith("test/") ||
    lower.startsWith("tests/") ||
    lower.includes(".test.") ||
    lower.includes(".spec.") ||
    lower.includes("/examples/") ||
    lower.startsWith("examples/") ||
    lower.includes("/benchmarks/") ||
    lower.startsWith("benchmarks/") ||
    lower.includes("/bench/") ||
    lower.includes("mock") ||
    lower.startsWith("tools/") ||
    lower.startsWith("scripts/") ||
    lower.startsWith("docs/") ||
    lower.startsWith(".github/") ||
    lower.startsWith(".buildkite/") ||
    lower.includes(".stories.")
  ) {
    score -= 48;
  }

  // Prefer substantive non-tiny code files (600B - 30KB)
  if (size >= 600 && size <= 30_000) score += 10;
  else if (size > 50_000) score -= 10;

  // Prefer shallower files slightly
  score -= Math.min(depth * 2, 12);

  return score;
}

function extractRelativeImports(content: string, language: string): string[] {
  const results = new Set<string>();

  if (["typescript", "tsx", "javascript", "jsx"].includes(language)) {
    const patterns = [
      /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g,
      /require\(\s*['"]([^'"]+)['"]\s*\)/g,
    ];
    for (const regex of patterns) {
      let m: RegExpExecArray | null;
      while ((m = regex.exec(content)) !== null) {
        if (m[1].startsWith(".") || m[1].startsWith("@/") || m[1].startsWith("~/")) {
          results.add(m[1]);
        }
      }
    }
  } else if (language === "python") {
    const pyPattern = /^\s*(?:from\s+([.\w]+)\s+import|import\s+([\w.]+))/gm;
    let m: RegExpExecArray | null;
    while ((m = pyPattern.exec(content)) !== null) {
      const mod = m[1] || m[2];
      if (mod) results.add(mod);
    }
  } else if (language === "rust") {
    const rsPattern = /^\s*(?:pub\s+)?(?:mod|use\s+crate::)\s*([\w:]+)/gm;
    let m: RegExpExecArray | null;
    while ((m = rsPattern.exec(content)) !== null) {
      if (m[1]) results.add(m[1]);
    }
  } else if (language === "go") {
    const goPattern = /"([^"\n]+)"/g;
    let m: RegExpExecArray | null;
    while ((m = goPattern.exec(content)) !== null) {
      if (m[1].includes("/")) results.add(m[1]);
    }
  }

  return Array.from(results);
}

function resolveImportTarget(
  fromPath: string,
  specifier: string,
  knownPathSet: Set<string>
): string | null {
  const normalizedSpec = specifier.replace(/^(@\/|~\/)/, "src/");
  const dirParts = fromPath.split("/").slice(0, -1);

  const candidates: string[] = [];

  if (specifier.startsWith(".")) {
    const parts = [...dirParts];
    for (const seg of specifier.split("/")) {
      if (seg === "." || seg === "") continue;
      if (seg === "..") parts.pop();
      else parts.push(seg);
    }
    const base = parts.join("/");
    candidates.push(
      base,
      `${base}.ts`,
      `${base}.tsx`,
      `${base}.js`,
      `${base}.jsx`,
      `${base}.mjs`,
      `${base}.py`,
      `${base}/index.ts`,
      `${base}/index.tsx`,
      `${base}/index.js`,
      `${base}/__init__.py`
    );
  } else {
    const slashSpec = normalizedSpec.replace(/\./g, "/").replace(/::/g, "/");
    candidates.push(
      slashSpec,
      `${slashSpec}.ts`,
      `${slashSpec}.tsx`,
      `${slashSpec}.js`,
      `${slashSpec}.py`,
      `${slashSpec}.rs`,
      `${slashSpec}/index.ts`,
      `${slashSpec}/__init__.py`,
      `${slashSpec}/mod.rs`
    );
  }

  for (const cand of candidates) {
    if (knownPathSet.has(cand)) return cand;
  }

  // Suffix fallback for Python / Go internal packages
  const tail = normalizedSpec.split(/[/.:]/).filter(Boolean).pop();
  if (tail && tail.length > 2) {
    for (const candidatePath of knownPathSet) {
      if (candidatePath === fromPath) continue;
      const baseName = candidatePath.split("/").pop()?.replace(/\.[^.]+$/, "");
      if (baseName === tail) return candidatePath;
    }
  }

  return null;
}

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "CodePlane-Buildathon/1.0",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return headers;
}

function formatNumberedFileForPrompt(file: FetchedFile, maxLines = 280): string {
  const slice = file.rawLines.slice(0, maxLines);
  const body = slice
    .map((line, idx) => `L${String(idx + 1).padStart(3, "0")}: ${line}`)
    .join("\n");
  const truncatedNote =
    file.rawLines.length > maxLines
      ? `\n... [truncated ${file.rawLines.length - maxLines} remaining lines]`
      : "";
  return `=== FILE: ${file.path} (lang=${file.language}, lines=${file.rawLines.length}, inDegree=${file.inDegree}, outDegree=${file.outDegree}) ===\n${body}${truncatedNote}`;
}

export async function fetchRepository(rawUrl: string): Promise<FetchedRepo> {
  const startedAt = Date.now();
  const ref = parseGitHubUrl(rawUrl);

  // REST Call 1 of 2: Repository Metadata
  const metaRes = await fetch(
    `https://api.github.com/repos/${ref.owner}/${ref.repo}`,
    { headers: githubHeaders(), cache: "no-store" }
  );

  if (metaRes.status === 404) {
    throw new Error(`Repository "${ref.owner}/${ref.repo}" was not found or is private.`);
  }
  if (metaRes.status === 403) {
    throw new Error(
      "GitHub API rate limit reached. Add a GITHUB_TOKEN to .env to unlock 5,000 req/hr."
    );
  }
  if (!metaRes.ok) {
    throw new Error(`GitHub API error (${metaRes.status}) while loading repository metadata.`);
  }

  const meta = (await metaRes.json()) as {
    default_branch?: string;
    stargazers_count?: number;
    language?: string | null;
    description?: string | null;
  };

  const branch = ref.branch || meta.default_branch || "main";

  // REST Call 2 of 2: Recursive Git Tree
  const treeRes = await fetch(
    `https://api.github.com/repos/${ref.owner}/${ref.repo}/git/trees/${encodeURIComponent(
      branch
    )}?recursive=1`,
    { headers: githubHeaders(), cache: "no-store" }
  );

  if (!treeRes.ok) {
    throw new Error(`Failed to fetch repository tree for branch "${branch}" (${treeRes.status}).`);
  }

  const treeData = (await treeRes.json()) as {
    sha?: string;
    tree?: Array<{ path: string; type: string; size?: number }>;
  };

  const blobs = (treeData.tree ?? []).filter((entry) => entry.type === "blob");
  const eligible = blobs.filter((entry) => !isExcludedPath(entry.path, entry.size));

  const primaryLang = normalizePrimaryLanguage(meta.language);
  const scoredEligible = eligible
    .map((entry) => ({
      path: entry.path,
      size: entry.size ?? 0,
      preScore: preScoreFilePath(
        entry.path,
        entry.size ?? 0,
        ref.repo,
        primaryLang,
        ref.subpath
      ),
    }))
    .sort((a, b) => b.preScore - a.preScore);

  const rankedCandidates = scoredEligible.slice(0, 16);

  // Zero-REST-quota parallel fetch via raw.githubusercontent.com
  const rawBase = `https://raw.githubusercontent.com/${ref.owner}/${ref.repo}/${encodeURIComponent(
    branch
  )}`;

  const fetchResults = await Promise.allSettled(
    rankedCandidates.map(async (cand) => {
      const encodedPath = cand.path
        .split("/")
        .map((seg) => encodeURIComponent(seg))
        .join("/");
      const res = await fetch(`${rawBase}/${encodedPath}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(4500),
      });
      if (!res.ok) throw new Error(`Failed raw fetch for ${cand.path}`);
      const content = await res.text();
      const language = detectLanguageFromPath(cand.path);
      const rawLines = content.replace(/\r\n/g, "\n").split("\n");
      return {
        path: cand.path,
        size: cand.size || content.length,
        language,
        content,
        rawLines,
        score: cand.preScore,
        inDegree: 0,
        outDegree: 0,
        imports: extractRelativeImports(content, language),
      } satisfies FetchedFile;
    })
  );

  const fetchedFiles: FetchedFile[] = [];
  for (const r of fetchResults) {
    if (r.status === "fulfilled") {
      fetchedFiles.push(r.value);
    }
  }

  if (fetchedFiles.length === 0) {
    throw new Error("Could not fetch readable source files from this repository.");
  }

  // Build real lightweight import dependency graph across fetched files
  const knownPathSet = new Set(fetchedFiles.map((f) => f.path));
  const fileByPath = new Map(fetchedFiles.map((f) => [f.path, f]));
  const importEdges: Array<{ from: string; to: string }> = [];
  const edgeDedup = new Set<string>();

  for (const file of fetchedFiles) {
    for (const spec of file.imports) {
      const target = resolveImportTarget(file.path, spec, knownPathSet);
      if (target && target !== file.path) {
        const key = `${file.path}->${target}`;
        if (!edgeDedup.has(key)) {
          edgeDedup.add(key);
          importEdges.push({ from: file.path, to: target });
          file.outDegree += 1;
          const targetFile = fileByPath.get(target);
          if (targetFile) targetFile.inDegree += 1;
        }
      }
    }
  }

  // Final centrality-boosted selection (top 14 files)
  for (const file of fetchedFiles) {
    file.score += file.inDegree * 12 + file.outDegree * 5;
  }

  const topFiles = fetchedFiles.sort((a, b) => b.score - a.score).slice(0, 14);

  // Build high-signal directory tree summary (top 100 scored paths, NOT alphabetical!)
  const treeOverview = scoredEligible
    .slice(0, 100)
    .map((b) => b.path)
    .join("\n");

  const importGraphSummary =
    importEdges.length > 0
      ? importEdges
          .slice(0, 40)
          .map((e) => `${e.from} -> ${e.to}`)
          .join("\n")
      : "(No local relative imports resolved across sampled files)";

  // Budget total prompt chars (~55k chars max so Pass 1 stays lightning fast)
  const fileBlocks: string[] = [];
  let charBudget = 52_000;
  for (const file of topFiles) {
    const isReadme = file.path.toLowerCase().endsWith("readme.md");
    const block = formatNumberedFileForPrompt(file, isReadme ? 120 : 240);
    if (block.length <= charBudget || fileBlocks.length < 4) {
      fileBlocks.push(block);
      charBudget -= block.length;
    }
  }

  const promptContext = [
    `REPOSITORY: ${ref.owner}/${ref.repo} (branch: ${branch}${ref.subpath ? `, subpath: ${ref.subpath}` : ""})`,
    `DESCRIPTION: ${meta.description || "None provided"}`,
    `PRIMARY LANGUAGE: ${meta.language || topFiles[0]?.language || "Unknown"} | STARS: ${meta.stargazers_count ?? 0}`,
    "",
    "--- REPOSITORY FILE TREE (SAMPLED) ---",
    treeOverview,
    "",
    "--- DETECTED INTERNAL IMPORT GRAPH ---",
    importGraphSummary,
    "",
    "--- RANKED CORE SOURCE FILES (WITH EXACT LINE NUMBERS) ---",
    fileBlocks.join("\n\n"),
  ].join("\n");

  return {
    ref,
    defaultBranch: branch,
    commitSha: (treeData.sha || "head").slice(0, 10),
    stars: meta.stargazers_count ?? 0,
    language: meta.language || topFiles[0]?.language || "Code",
    description: meta.description || `Open-source repository ${ref.owner}/${ref.repo}`,
    totalTreeFiles: blobs.length,
    treePaths: blobs.map((b) => b.path),
    files: fetchedFiles,
    importEdges,
    promptContext,
    elapsedMs: Date.now() - startedAt,
  };
}
