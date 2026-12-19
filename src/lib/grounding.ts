import { codeToTokens, type BundledLanguage } from "shiki";
import { detectLanguageFromPath, type FetchedFile, type FetchedRepo } from "./github";
import {
  type ArchEdge,
  type ArchitectPass,
  type ArchNode,
  type FirstPrinciplesConcept,
  type InsightComparison,
  type Layer,
  type PreTokenizedLine,
  type RequestHop,
  type UseCaseItem,
  type VerifiedCodeSpotlight,
} from "./schema";

const B1B_LAYER_PALETTE = ["#58C4DD", "#83C167", "#F0AC5F", "#9A72AC"];

const SUPPORTED_SHIKI_LANGS = new Set<string>([
  "typescript",
  "tsx",
  "javascript",
  "jsx",
  "python",
  "go",
  "rust",
  "java",
  "kotlin",
  "ruby",
  "php",
  "csharp",
  "cpp",
  "c",
  "swift",
  "sql",
  "json",
  "toml",
  "yaml",
  "markdown",
  "dockerfile",
]);

export interface GroundedArchitecture {
  architecturePattern: string;
  hookQuestion: string;
  requestScenario: string;
  layers: Layer[];
  nodes: ArchNode[];
  edges: ArchEdge[];
  requestHops: RequestHop[];
  codeSpotlights: VerifiedCodeSpotlight[];
  useCases: UseCaseItem[];
  firstPrinciples: FirstPrinciplesConcept;
  insight: InsightComparison;
  takeaways: string[];
  elapsedMs: number;
}

function resolveRealFilePath(candidate: string, repo: FetchedRepo): string {
  const clean = candidate.trim().replace(/^\/+/, "");
  const isMarkdown = (p: string) => p.toLowerCase().endsWith(".md");
  const topCodeFile = repo.files.find((f) => f.language !== "markdown")?.path;

  if (!isMarkdown(clean) && repo.treePaths.includes(clean)) return clean;

  const lower = clean.toLowerCase();
  if (!isMarkdown(clean)) {
    const exactInsensitive = repo.treePaths.find((p) => p.toLowerCase() === lower);
    if (exactInsensitive) return exactInsensitive;

    const suffixMatch = repo.treePaths.find((p) => p.toLowerCase().endsWith(`/${lower}`));
    if (suffixMatch) return suffixMatch;

    const base = lower.split("/").pop() ?? lower;
    const fetchedMatch = repo.files.find(
      (f) => f.path.toLowerCase().split("/").pop() === base
    );
    if (fetchedMatch) return fetchedMatch.path;
  }

  return topCodeFile ?? repo.files[0]?.path ?? clean;
}

function findFetchedFile(filePath: string, repo: FetchedRepo): FetchedFile {
  const clean = filePath.trim().replace(/^\/+/, "");
  const exact = repo.files.find((f) => f.path === clean);
  if (exact) return exact;

  const lower = clean.toLowerCase();
  const insensitive = repo.files.find((f) => f.path.toLowerCase() === lower);
  if (insensitive) return insensitive;

  const suffix = repo.files.find((f) => f.path.toLowerCase().endsWith(`/${lower}`));
  if (suffix) return suffix;

  const base = lower.split("/").pop() ?? lower;
  const baseMatch = repo.files.find((f) => f.path.toLowerCase().split("/").pop() === base);
  if (baseMatch) return baseMatch;

  // Fall back to highest-ranked non-markdown source file
  const topCodeFile = repo.files.find((f) => f.language !== "markdown");
  return topCodeFile ?? repo.files[0];
}

function locateAnchorLines(
  file: FetchedFile,
  anchorSnippet: string,
  symbolName: string,
  hintStart: number,
  hintEnd: number
): {
  highlightStart: number;
  highlightEnd: number;
  verificationMethod: "exact_snippet" | "symbol_match" | "line_clamp";
} {
  const totalLines = Math.max(file.rawLines.length, 1);
  const desiredSpan = Math.min(Math.max(hintEnd - hintStart + 1, 3), 8);

  // Strategy 1: Exact trimmed snippet line match inside real GitHub file
  const snippetLines = anchorSnippet
    .split("\n")
    .map((l) => l.replace(/^L\d+:\s*/, "").trim())
    .filter((l) => l.length >= 6);

  for (const needle of snippetLines) {
    const idx = file.rawLines.findIndex((raw) => raw.trim().includes(needle));
    if (idx !== -1) {
      const start = idx + 1;
      const end = Math.min(totalLines, start + desiredSpan - 1);
      return {
        highlightStart: start,
        highlightEnd: end,
        verificationMethod: "exact_snippet",
      };
    }
  }

  // Strategy 2: Symbol definition match in real GitHub file
  const cleanSymbol = symbolName.replace(/[^A-Za-z0-9_$]/g, "");
  if (cleanSymbol.length >= 2) {
    const defRegex = new RegExp(
      `\\b(function|const|let|var|class|def|async\\s+def|fn|func|export|interface|type)\\b[^\\n]*\\b${cleanSymbol}\\b`
    );
    const defIdx = file.rawLines.findIndex((raw) => defRegex.test(raw));
    if (defIdx !== -1) {
      const start = defIdx + 1;
      const end = Math.min(totalLines, start + desiredSpan - 1);
      return {
        highlightStart: start,
        highlightEnd: end,
        verificationMethod: "symbol_match",
      };
    }

    const anyIdx = file.rawLines.findIndex((raw) => raw.includes(cleanSymbol));
    if (anyIdx !== -1) {
      const start = anyIdx + 1;
      const end = Math.min(totalLines, start + desiredSpan - 1);
      return {
        highlightStart: start,
        highlightEnd: end,
        verificationMethod: "symbol_match",
      };
    }
  }

  // Strategy 3: Clamped hint lines
  const clampedStart = Math.min(Math.max(1, hintStart), totalLines);
  const clampedEnd = Math.min(totalLines, Math.max(clampedStart, clampedStart + desiredSpan - 1));
  return {
    highlightStart: clampedStart,
    highlightEnd: clampedEnd,
    verificationMethod: "line_clamp",
  };
}

async function tokenizeWindow(
  lines: string[],
  startLineNumber: number,
  language: string
): Promise<PreTokenizedLine[]> {
  const codeText = lines.join("\n");
  const lang = SUPPORTED_SHIKI_LANGS.has(language)
    ? (language as BundledLanguage)
    : "text";

  try {
    const result = await codeToTokens(codeText, {
      lang,
      theme: "tokyo-night",
    });

    return result.tokens.map((tokenLine, idx) => ({
      lineNumber: startLineNumber + idx,
      tokens:
        tokenLine.length > 0
          ? tokenLine.map((t) => ({
              content: t.content,
              color: t.color || "#E2E8F0",
            }))
          : [{ content: " ", color: "#E2E8F0" }],
    }));
  } catch {
    return lines.map((line, idx) => ({
      lineNumber: startLineNumber + idx,
      tokens: [{ content: line || " ", color: "#E2E8F0" }],
    }));
  }
}

export async function verifyAndGroundArchitecture(
  raw: ArchitectPass,
  repo: FetchedRepo
): Promise<GroundedArchitecture> {
  const startedAt = Date.now();

  // 1. Normalize layers with curated midnight-navy editorial palette
  const layers: Layer[] = raw.layers.slice(0, 4).map((layer, idx) => ({
    id: layer.id.trim() || `layer_${idx + 1}`,
    label: layer.label.trim(),
    color: B1B_LAYER_PALETTE[idx % B1B_LAYER_PALETTE.length],
  }));
  const validLayerIds = new Set(layers.map((l) => l.id));
  const defaultLayerId = layers[0].id;

  // 2. Enforce visual legibility guardrail: cap at 5-8 primary nodes + verify paths
  const seenNodeIds = new Set<string>();
  const nodes: ArchNode[] = [];
  for (const n of raw.nodes.slice(0, 8)) {
    const id = n.id.trim();
    if (!id || seenNodeIds.has(id)) continue;
    seenNodeIds.add(id);
    nodes.push({
      id,
      label: n.label.trim().slice(0, 32),
      layerId: validLayerIds.has(n.layerId) ? n.layerId : defaultLayerId,
      filePath: resolveRealFilePath(n.filePath, repo),
      role: n.role.trim().slice(0, 120),
      secondaryFiles: (n.secondaryFiles ?? [])
        .slice(0, 4)
        .map((p) => resolveRealFilePath(p, repo)),
    });
  }

  // 3. Prune dangling edges & self-loops (with guaranteed unique edge IDs)
  const validNodeIds = new Set(nodes.map((n) => n.id));
  const edgeMap = new Map<string, ArchEdge>();
  const usedEdgeIds = new Set<string>();
  let edgeCounter = 1;
  const allocEdgeId = (preferred?: string): string => {
    const clean = preferred?.trim();
    if (clean && !usedEdgeIds.has(clean)) {
      usedEdgeIds.add(clean);
      return clean;
    }
    while (usedEdgeIds.has(`edge_${edgeCounter}`)) {
      edgeCounter++;
    }
    const next = `edge_${edgeCounter++}`;
    usedEdgeIds.add(next);
    return next;
  };

  for (const e of raw.edges) {
    if (!validNodeIds.has(e.from) || !validNodeIds.has(e.to) || e.from === e.to) {
      continue;
    }
    const pairKey = `${e.from}->${e.to}`;
    if (edgeMap.has(pairKey)) continue;
    edgeMap.set(pairKey, {
      id: allocEdgeId(e.id),
      from: e.from,
      to: e.to,
      label: e.label.trim().slice(0, 32),
      kind: e.kind ?? "sync",
    });
  }

  // Ensure connected graph fallback if LLM emitted mismatched edge IDs
  if (edgeMap.size === 0 && nodes.length >= 2) {
    for (let i = 0; i < nodes.length - 1; i++) {
      const from = nodes[i].id;
      const to = nodes[i + 1].id;
      edgeMap.set(`${from}->${to}`, {
        id: allocEdgeId(),
        from,
        to,
        label: "passes data",
        kind: "sync",
      });
    }
  }

  // 4. Verify request hops & link each hop to a real ArchEdge
  const requestHops: RequestHop[] = [];
  let hopNum = 1;
  for (const hop of raw.requestHops) {
    if (!validNodeIds.has(hop.fromNodeId) || !validNodeIds.has(hop.toNodeId)) {
      continue;
    }
    if (hop.fromNodeId === hop.toNodeId) continue;

    const pairKey = `${hop.fromNodeId}->${hop.toNodeId}`;
    let edge = edgeMap.get(pairKey);
    if (!edge) {
      edge = {
        id: allocEdgeId(),
        from: hop.fromNodeId,
        to: hop.toNodeId,
        label: hop.label.trim().slice(0, 32),
        kind: "sync",
      };
      edgeMap.set(pairKey, edge);
    }

    requestHops.push({
      id: hop.id?.trim() || `hop_${hopNum}`,
      stepNumber: hopNum++,
      edgeId: edge.id,
      fromNodeId: hop.fromNodeId,
      toNodeId: hop.toNodeId,
      label: hop.label.trim(),
      payloadBefore: hop.payloadBefore.trim().slice(0, 72),
      payloadAfter: hop.payloadAfter.trim().slice(0, 72),
      filePath: resolveRealFilePath(hop.filePath, repo),
    });
  }

  const edges = Array.from(edgeMap.values());

  // Fallback hop if none survived pruning
  if (requestHops.length === 0 && edges.length > 0) {
    const first = edges[0];
    requestHops.push({
      id: "hop_1",
      stepNumber: 1,
      edgeId: first.id,
      fromNodeId: first.from,
      toNodeId: first.to,
      label: first.label,
      payloadBefore: "Incoming request",
      payloadAfter: "Processed state",
      filePath: nodes.find((n) => n.id === first.to)?.filePath ?? repo.files[0].path,
    });
  }

  // 5. Ground & Pre-Tokenize Code Spotlights (14–18 lines directly from GitHub source!)
  const codeSpotlights: VerifiedCodeSpotlight[] = await Promise.all(
    raw.codeSpotlights.slice(0, 3).map(async (spot, idx) => {
      const file = findFetchedFile(spot.filePath, repo);
      const { highlightStart, highlightEnd, verificationMethod } = locateAnchorLines(
        file,
        spot.anchorSnippet,
        spot.symbolName,
        spot.startLine,
        spot.endLine
      );

      // Build clean 16-line window centered on the verified highlight range
      const maxWindow = 16;
      const totalLines = Math.max(file.rawLines.length, 1);
      const highlightSpan = highlightEnd - highlightStart + 1;
      const padding = Math.max(0, Math.floor((maxWindow - highlightSpan) / 2));

      let windowStartLine = Math.max(1, highlightStart - padding);
      let windowEndLine = Math.min(totalLines, windowStartLine + maxWindow - 1);
      if (windowEndLine - windowStartLine + 1 < maxWindow) {
        windowStartLine = Math.max(1, windowEndLine - maxWindow + 1);
      }

      const rawWindowLines = file.rawLines.slice(windowStartLine - 1, windowEndLine);
      const language = detectLanguageFromPath(file.path);
      const tokenizedLines = await tokenizeWindow(rawWindowLines, windowStartLine, language);

      const resolvedNodeId = validNodeIds.has(spot.nodeId)
        ? spot.nodeId
        : nodes.find((n) => n.filePath === file.path)?.id ?? nodes[0].id;

      return {
        id: spot.id?.trim() || `spotlight_${idx + 1}`,
        nodeId: resolvedNodeId,
        filePath: file.path,
        symbolName: spot.symbolName.trim(),
        language,
        windowStartLine,
        windowEndLine,
        highlightStart,
        highlightEnd: Math.min(highlightEnd, windowEndLine),
        callout: spot.callout.trim(),
        verificationMethod,
        lines: tokenizedLines,
      };
    })
  );

  return {
    architecturePattern: raw.architecturePattern.trim(),
    hookQuestion: raw.hookQuestion.trim(),
    requestScenario: raw.requestScenario.trim(),
    layers,
    nodes,
    edges,
    requestHops,
    codeSpotlights,
    useCases: raw.useCases,
    firstPrinciples: raw.firstPrinciples,
    insight: raw.insight,
    takeaways: raw.takeaways,
    elapsedMs: Date.now() - startedAt,
  };
}
