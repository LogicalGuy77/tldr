import crypto from "node:crypto";
import OpenAI from "openai";
import { z } from "zod";
import { synthesizeAndSyncPlanAudio } from "./audio-sync";
import { fetchRepository, type FetchedRepo } from "./github";
import { verifyAndGroundArchitecture, type GroundedArchitecture } from "./grounding";
import { computeArchitectureLayout } from "./layout";
import { synthesizeHybridVisualsForPlan } from "./hybrid-director";
import {
  ArchitectPassSchema,
  DirectorPassSchema,
  VIDEO_FPS,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
  VideoPlanSchema,
  type Act,
  type Beat,
  type CaptionCue,
  type DirectorPass,
  type ModelRoutingMode,
  type NarratorTone,
  type TtsProviderChoice,
  type VideoMode,
  type VideoPlan,
} from "./schema";
import { getCachedPlan, saveProjectPlan } from "./storage";

export interface GenerationProgressEvent {
  stage:
    | "cache_hit"
    | "cartographer"
    | "architect_pass"
    | "grounding_verifier"
    | "director_pass"
    | "layout_assembly"
    | "audio_sync"
    | "complete"
    | "error";
  label: string;
  detail?: string;
  model?: string;
  tokPerSec?: number;
  elapsedMs?: number;
  plan?: VideoPlan;
  error?: string;
}

export interface GeneratePlanOptions {
  repoUrl: string;
  mode: VideoMode;
  tone: NarratorTone;
  routingMode: ModelRoutingMode;
  ttsProvider?: TtsProviderChoice;
  skipAudio?: boolean;
  forceRefresh?: boolean;
  onProgress?: (event: GenerationProgressEvent) => void;
}

function getFireworksClient(): OpenAI {
  const apiKey = process.env.FIREWORKS_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "Missing FIREWORKS_API_KEY in .env. Add your Fireworks Nexus API key and restart."
    );
  }
  const baseURL =
    process.env.FIREWORKS_BASE_URL?.trim() || "https://api.fireworks.ai/inference/v1";

  return new OpenAI({
    apiKey,
    baseURL,
  });
}

function extractJsonObject(rawText: string): string {
  // Strip <think>...</think> reasoning blocks emitted by DeepSeek / Kimi models
  let cleaned = rawText.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();

  // Strip fenced markdown json blocks
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return cleaned.slice(firstBrace, lastBrace + 1);
  }
  return cleaned;
}

interface StructuredCallResult<T> {
  data: T;
  servedModel: string;
  completionTokens: number;
  elapsedMs: number;
  tokPerSec: number;
}

function tryUnwrapAndParse<T>(
  rawJson: string,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>
): T {
  const parsed = JSON.parse(rawJson);
  const direct = schema.safeParse(parsed);
  if (direct.success) return direct.data;

  // Unwrap single-key wrapper objects (e.g. { "architecture": { ... } } or { "result": { ... } })
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    const keys = Object.keys(parsed);
    if (keys.length === 1) {
      const inner = (parsed as Record<string, unknown>)[keys[0]];
      if (inner && typeof inner === "object" && !Array.isArray(inner)) {
        const unwrapped = schema.safeParse(inner);
        if (unwrapped.success) return unwrapped.data;
      }
    }
  }

  // Throw the original ZodError with clear field diagnostics
  return schema.parse(parsed);
}

async function callFireworksStructured<T>(
  client: OpenAI,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  maxTokens: number
): Promise<StructuredCallResult<T>> {
  const startedAt = Date.now();

  const completion = await client.chat.completions.create({
    model,
    temperature: 0.25,
    max_tokens: maxTokens,
    reasoning_effort: "low",
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  });

  const elapsedMs = Math.max(Date.now() - startedAt, 1);
  const rawContent = completion.choices[0]?.message?.content ?? "";
  const servedModel = completion.model || model;
  const completionTokens =
    completion.usage?.completion_tokens ?? Math.max(Math.round(rawContent.length / 4), 1);

  if (!rawContent.trim()) {
    throw new Error(
      `Model ${servedModel} returned empty content (finish_reason=${completion.choices[0]?.finish_reason}).`
    );
  }

  const jsonStr = extractJsonObject(rawContent);

  try {
    const validated = tryUnwrapAndParse(jsonStr, schema);
    const tokPerSec = Math.round((completionTokens / (elapsedMs / 1000)) * 10) / 10;
    return {
      data: validated,
      servedModel,
      completionTokens,
      elapsedMs,
      tokPerSec,
    };
  } catch (firstErr) {
    // Sub-second single-shot self-healing repair pass
    const errorMessage =
      firstErr instanceof z.ZodError
        ? firstErr.issues
            .slice(0, 10)
            .map((i) => `${i.path.join(".")}: ${i.message}`)
            .join("; ")
        : firstErr instanceof Error
        ? firstErr.message
        : String(firstErr);

    const repairModel =
      model === "auto" ? "auto" : "deepseek-v4p1-flash-1214-ultrafast";

    const repairStart = Date.now();
    const repairCompletion = await client.chat.completions.create({
      model: repairModel,
      temperature: 0.1,
      max_tokens: maxTokens,
      reasoning_effort: "low",
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "You are a strict JSON schema repairer. Fix ONLY the reported validation/syntax errors and return a valid JSON object matching the schema. Output raw JSON only, no markdown or commentary.",
        },
        {
          role: "user",
          content: `Validation errors:\n${errorMessage}\n\nBroken JSON to fix:\n${jsonStr.slice(
            0,
            24_000
          )}`,
        },
      ],
    });

    const repairMs = Math.max(Date.now() - repairStart, 1);
    const repairedRaw = repairCompletion.choices[0]?.message?.content ?? "";
    const repairedTokens =
      repairCompletion.usage?.completion_tokens ??
      Math.max(Math.round(repairedRaw.length / 4), 1);
    const validated = tryUnwrapAndParse(extractJsonObject(repairedRaw), schema);

    const totalMs = elapsedMs + repairMs;
    const totalTokens = completionTokens + repairedTokens;
    const tokPerSec = Math.round((totalTokens / (totalMs / 1000)) * 10) / 10;

    return {
      data: validated,
      servedModel: repairCompletion.model || servedModel,
      completionTokens: totalTokens,
      elapsedMs: totalMs,
      tokPerSec,
    };
  }
}

function buildPass1Prompts(repo: FetchedRepo) {
  const system = `You are a Principal Systems Architect and Codebase Cartographer analyzing a real GitHub repository for an animated visual explainer video.
Return ONLY valid JSON matching the exact structure below. Do not invent files or functions that are not present in the provided source code.

JSON Structure:
{
  "architecturePattern": "Short 2-4 word pattern name (e.g. 'Reactive Closure Store', 'ASGI Middleware Pipeline')",
  "hookQuestion": "One sharp, curiosity-driven opening question (12-22 words)",
  "requestScenario": "One concrete end-to-end execution scenario (e.g. 'Calling setState() inside a React component and notifying subscribed listeners')",
  "layers": [
    { "id": "layer_edge", "label": "Public API", "color": "#58C4DD" }
  ],
  "nodes": [
    {
      "id": "node_slug",
      "label": "Short Node Name (max 24 chars)",
      "layerId": "must match a layer id above",
      "filePath": "exact file path from the repository",
      "role": "1-sentence engineering responsibility (max 100 chars)",
      "secondaryFiles": ["optional related real file paths"]
    }
  ],
  "edges": [
    {
      "id": "edge_1",
      "from": "source node id",
      "to": "target node id",
      "label": "short verb phrase (max 28 chars)",
      "kind": "sync" | "async" | "data"
    }
  ],
  "requestHops": [
    {
      "id": "hop_1",
      "stepNumber": 1,
      "fromNodeId": "node id",
      "toNodeId": "node id",
      "label": "Short plain-English verb phrase (max 28 chars)",
      "payloadBefore": "Simple beginner-friendly input example (e.g. 'User prompt: Explain gravity', max 44 chars — NO raw internal class dumps!)",
      "payloadAfter": "Simple beginner-friendly output example (e.g. 'Token IDs [412, 881, 903]', max 44 chars — NO raw internal class dumps!)",
      "filePath": "exact file path executing this step"
    }
  ],
  "codeSpotlights": [
    {
      "id": "spotlight_1",
      "nodeId": "matching node id",
      "filePath": "exact file path from RANKED CORE SOURCE FILES",
      "symbolName": "exact function/class/method name",
      "anchorSnippet": "1-2 VERBATIM lines copied exactly from the file (without L001: prefix)",
      "startLine": 10,
      "endLine": 16,
      "callout": "Plain-English teacher explanation (10-18 words) of WHAT these lines do and WHY"
    }
  ],
  "useCases": [
    {
      "id": "uc_1",
      "title": "Short 2-4 word use case name (e.g. 'Production Chatbots')",
      "audience": "Who uses this (e.g. 'AI Product Teams')",
      "scenario": "One crisp plain-English sentence describing a concrete real-world deployment",
      "impactMetric": "Short impact badge (e.g. '10x Higher Throughput' or 'Zero Boilerplate')",
      "iconKind": "chat" | "batch" | "agent" | "api" | "realtime" | "data"
    }
  ],
  "firstPrinciples": {
    "csFundamental": "Core Computer Science fundamental this repo builds on (e.g. 'OS Virtual Memory & Paging', 'Observer Pattern & Lexical Closures', 'Non-Blocking Event Loop & Type Reflection')",
    "archetype": "Pick the BEST matching CS visual animation: 'memory_paging' (for memory/KV-cache/databases/allocators), 'tree_broadcast' (for UI state/pub-sub/event trees), 'pipeline_collapse' (for web frameworks/compilers/middleware), or 'queue_throughput' (for async schedulers/workers/servers)",
    "problemTitle": "Short 2-4 word name of the naive CS bottleneck (e.g. 'Contiguous RAM Waste')",
    "problemAnalogy": "One simple everyday sentence explaining WHY the naive approach breaks down",
    "solutionTitle": "Short 2-4 word name of the CS breakthrough (e.g. 'Paged Virtual Blocks')",
    "solutionAnalogy": "One simple everyday sentence explaining HOW the CS fundamental solves it",
    "beforeMetric": "Short impact badge (e.g. '70% Memory Wasted' or 'All 50 Nodes Re-render')",
    "afterMetric": "Short impact badge (e.g. '96% Memory Packed' or 'Only 1 Node Updates')",
    "beforeLabels": ["3 short labels (2-4 words each) for the naive side"],
    "afterLabels": ["3 short labels (2-4 words each) for the breakthrough side"]
  },
  "insight": {
    "title": "The Core CS Principle",
    "subtitle": "How first-principles Computer Science unlocks this design",
    "leftTitle": "Naive Approach",
    "leftPoints": ["2-3 simple plain-English bullet points"],
    "rightTitle": "First-Principles Solution",
    "rightPoints": ["2-3 simple plain-English bullet points"]
  },
  "takeaways": ["3 timeless plain-English takeaways any developer can remember"]
}

Hard Constraints:
- MISSION FOCUS (CRITICAL): Always model the repository's PRIMARY, FLAGSHIP end-to-end execution flow described in README.md (for example, for an LLM inference server: API Server -> Async Engine -> Scheduler / Batching -> KV-Cache / Worker -> Streamed Output). NEVER build the video around a minor secondary utility such as snapshots, elastic scaling middleware, mocks, or benchmarks.
- layers: 2 to 4 layers ordered from entry/API to core/storage.
- nodes: 5 to 7 primary architectural modules (clean, readable at 1080p). Every node's filePath MUST point to a real source code file from the repository (NEVER use README.md or markdown docs as a code node's filePath).
- edges: 4 to 10 directed edges connecting valid node IDs (no self-loops).
- requestHops: 4 to 6 sequential hops tracing the concrete requestScenario through the nodes. Every hop's filePath MUST be a real source code file.
- codeSpotlights: 2 to 3 spotlights pointing ONLY to real code files shown in RANKED CORE SOURCE FILES, with VERBATIM anchorSnippet copied from the file and accurate L### line numbers.`;

  const user = `Analyze this GitHub repository and output the strictly grounded architecture JSON:\n\n${repo.promptContext}`;
  return { system, user };
}

function buildPass2Prompts(
  repo: FetchedRepo,
  grounded: GroundedArchitecture,
  mode: VideoMode,
  tone: NarratorTone
) {
  const toneGuide: Record<NarratorTone, string> = {
    "3b1b_intuitive":
      "Teach a bright newcomer from FIRST PRINCIPLES. Be a warm, patient, crystal-clear teacher. ALWAYS explain WHY a problem exists in plain everyday English and connect it to Computer Science fundamentals (like OS virtual memory, queues, trees, or pipelines) BEFORE naming classes or files. Avoid dense jargon dumps—whenever you introduce a technical term, explain it simply in one breath ('Think of this like a hotel booking system...', 'Just like your operating system splits RAM into fixed-size pages...').",
    staff_engineer:
      "Channel a beloved Staff Engineer teaching at a whiteboard from first principles: start with the fundamental CS bottleneck, explain the invariant clearly, and connect every module to that invariant.",
    executive_pitch:
      "Channel a crystal-clear technical founder explaining the core bottleneck, the Computer Science breakthrough, and how the system turns that breakthrough into real-world leverage.",
  };

  const wordBudget =
    mode === "fast_60s"
      ? "TOTAL script length: 220–280 words (~90–115 seconds spoken) across 5 custom repo-tailored chapters (2–3 beats per chapter)."
      : mode === "full_cinema"
      ? "TOTAL script length: 380–470 words (~2.5–3.2 minutes spoken) across 5–6 custom repo-tailored chapters."
      : mode === "deep_5m"
      ? "TOTAL script length: 650–780 words (~4.5–5.5 minutes spoken) across 6 custom repo-tailored chapters (~100–140 words per chapter, 2–4 beats each)."
      : "TOTAL script length: 1,100–1,350 words (~8–10 minutes spoken) across 6–7 custom repo-tailored chapters (~160–220 words per chapter, 3–5 beats each) so every idea breathes naturally.";

  const system = `You are a Master CS Teacher & Creative Visual Director designing a crystal-clear, structured visual explainer storyboard JSON for a real GitHub repository.

Voice & Style:
${toneGuide[tone]}

Pacing Target:
${wordBudget}

INTELLIGENT HYBRID 2D + 3D STRUCTURE (CLARITY FIRST!):
Design 5 to 6 tailored chapters for THIS repository and pick the single CLEAREST \`visualMode\` for each chapter:
1. \`visualMode: "2d_motion"\` — **Crisp 1920x1080 2D Editorial Motion Graphics** (DEFAULT for explaining WHY the repo exists, real-world problems/analogies, before-vs-after comparisons, use cases, and final mental-model takeaways! Huge readable bars, slot diagrams, side-by-side comparisons, clean arrows — zero 3D distortion!).
2. \`visualMode: "3d_showcase"\` — **Focused Sculptural 3D Showcase** (USE SELECTIVELY for ONLY 1, at most 2 chapters where true 3D volumetric/spatial depth genuinely makes the core Computer Science mechanism click — e.g. 3D PagedAttention memory blocks, 3D layered architecture stack, 3D tree broadcast! NEVER force 3D when 2D is clearer!).
3. \`visualMode: "2d_architecture"\` — **Crisp 2D System Architecture & Live Request Flow** (REQUIRED for:
   - Your Architecture chapter (\`type: "architecture"\`): reveal all grounded nodes progressively across Beats 1..(N-1) via \`{ "kind": "reveal_nodes", "nodeIds": [...] }\` and connect edges in the final beat via \`{ "kind": "draw_edges", "edgeIds": [...] }\`!
   - Your Request Journey chapter (\`type: "request_flow"\`): one beat per verified \`requestHop\` using \`{ "kind": "send_packet", "hopId": "...", "edgeId": "...", "payloadLabel": "...", "payloadBefore": "...", "payloadAfter": "..." }\`!).
4. \`visualMode: "2d_code"\` — **Crisp Full-Stage 2D Verified Code Walkthrough** (REQUIRED for your Code chapter (\`type: "code_lens"\`): one beat per verified \`codeSpotlight\` using \`{ "kind": "spotlight_code", "spotlightId": "...", "highlightStart": N, "highlightEnd": M, "callout": "..." }\` so viewers read real syntax-highlighted source code cleanly!).

You MUST output ONLY valid JSON matching:
{
  "acts": [
    {
      "id": "act_1",
      "type": "hook" | "use_cases" | "insight" | "architecture" | "request_flow" | "code_lens" | "recap" | "custom",
      "visualMode": "2d_motion" | "3d_showcase" | "2d_architecture" | "2d_code",
      "title": "Bespoke Plain-English Chapter Title Tailored to This Repo",
      "visualConcept": "2-3 concrete sentences describing the exact visual diagram, progressive steps, and clear labels to show for this chapter!",
      "beats": [
        {
          "id": "beat_1_1",
          "headline": "Short 4-9 word plain-English takeaway headline shown while this beat is spoken",
          "narration": "Warm, simple, teacher-style spoken voiceover (NO markdown, NO brackets, NO ugly internal class signatures—explain simply so a newcomer immediately gets it!).",
          "cameraTarget": {
            "mode": "overview" | "node" | "edge" | "code" | "insight",
            "targetId": "optional valid nodeId / edgeId / spotlightId",
            "zoom": 1.0
          },
          "action": { ...matching BeatAction for the chapter's visualMode... }
        }
      ]
    }
  ]
}

BeatAction Shapes:
- For \`2d_motion\` and \`3d_showcase\` chapters:
  \`{ "kind": "custom_3d", "visualDirection": "Concrete 1-sentence visual cue of what animates on screen during this exact spoken sentence", "focusNodeIds": [] }\`
- For \`2d_architecture\` (\`type: "architecture"\`):
  \`{ "kind": "reveal_nodes", "nodeIds": ["exact_node_id", ...] }\` and final beat \`{ "kind": "draw_edges", "edgeIds": ["exact_edge_id", ...] }\`
- For \`2d_architecture\` (\`type: "request_flow"\`):
  \`{ "kind": "send_packet", "hopId": "exact_hop_id", "edgeId": "exact_edge_id", "payloadLabel": "...", "payloadBefore": "readable input", "payloadAfter": "readable output" }\`
- For \`2d_code\` (\`type: "code_lens"\`):
  \`{ "kind": "spotlight_code", "spotlightId": "exact_spotlight_id", "highlightStart": exactStartNum, "highlightEnd": exactEndNum, "callout": "plain-English teacher explanation" }\`

CRITICAL RULES:
- Use ONLY exact \`nodeId\`, \`edgeId\`, \`hopId\`, and \`spotlightId\` values from the grounded input below.
- Include \`architecture\`, \`request_flow\`, and \`code_lens\` chapters alongside 2–3 custom concept/problem/recap chapters (total 5–6 chapters).
- Keep \`3d_showcase\` strictly to 1 (at most 2) chapters where 3D truly adds intuition — use crisp \`2d_motion\` everywhere else!
- Speak like a warm teacher talking to a curious friend—never read raw type signatures aloud!`;

  const groundedPayload = {
    repo: `${repo.ref.owner}/${repo.ref.repo}`,
    description: repo.description,
    architecturePattern: grounded.architecturePattern,
    hookQuestion: grounded.hookQuestion,
    requestScenario: grounded.requestScenario,
    layers: grounded.layers,
    nodes: grounded.nodes.map((n) => ({
      id: n.id,
      label: n.label,
      layerId: n.layerId,
      filePath: n.filePath,
      role: n.role,
    })),
    edges: grounded.edges.map((e) => ({
      id: e.id,
      from: e.from,
      to: e.to,
      label: e.label,
    })),
    requestHops: grounded.requestHops,
    codeSpotlights: grounded.codeSpotlights.map((s) => ({
      id: s.id,
      nodeId: s.nodeId,
      filePath: s.filePath,
      symbolName: s.symbolName,
      highlightStart: s.highlightStart,
      highlightEnd: s.highlightEnd,
      callout: s.callout,
      codePreview: s.lines
        .filter((l) => l.lineNumber >= s.highlightStart && l.lineNumber <= s.highlightEnd)
        .map((l) => `${l.lineNumber}: ${l.tokens.map((t) => t.content).join("")}`)
        .join("\n"),
    })),
    useCases: grounded.useCases,
    firstPrinciples: grounded.firstPrinciples,
    insight: grounded.insight,
    takeaways: grounded.takeaways,
  };

  const user = `Design a crystal-clear 5–6 chapter hybrid 2D + 3D visual storyboard JSON from this verified engineering graph:\n\n${JSON.stringify(
    groundedPayload,
    null,
    2
  )}`;

  return { system, user };
}

function sanitizeDirectorPass(
  director: DirectorPass,
  grounded: GroundedArchitecture
): DirectorPass {
  const validNodeIds = new Set(grounded.nodes.map((n) => n.id));
  const validEdgeIds = new Set(grounded.edges.map((e) => e.id));
  const allNodeIds = grounded.nodes.map((n) => n.id);
  const allEdgeIds = grounded.edges.map((e) => e.id);
  const hopById = new Map(grounded.requestHops.map((h) => [h.id, h]));
  const spotById = new Map(grounded.codeSpotlights.map((s) => [s.id, s]));

  const acts = director.acts.map((act) => {
    const cleanedBeats = act.beats.map((beat, idx) => {
      const action = beat.action;
      if (action.kind === "reveal_nodes") {
        const filtered = action.nodeIds.filter((id) => validNodeIds.has(id));
        return {
          ...beat,
          action: {
            ...action,
            nodeIds: filtered.length > 0 ? filtered : allNodeIds,
          },
        };
      }
      if (action.kind === "draw_edges") {
        const filtered = action.edgeIds.filter((id) => validEdgeIds.has(id));
        return {
          ...beat,
          action: {
            ...action,
            edgeIds: filtered.length > 0 ? filtered : allEdgeIds,
          },
        };
      }
      if (action.kind === "send_packet") {
        const hop =
          hopById.get(action.hopId) ??
          grounded.requestHops[idx % grounded.requestHops.length];
        return {
          ...beat,
          cameraTarget: { mode: "edge" as const, targetId: hop.edgeId, zoom: 1.25 },
          action: {
            kind: "send_packet" as const,
            hopId: hop.id,
            edgeId: hop.edgeId,
            payloadLabel: action.payloadLabel || hop.label,
            payloadBefore: action.payloadBefore || hop.payloadBefore,
            payloadAfter: action.payloadAfter || hop.payloadAfter,
          },
        };
      }
      if (action.kind === "spotlight_code") {
        const spot =
          spotById.get(action.spotlightId) ??
          grounded.codeSpotlights[idx % grounded.codeSpotlights.length];
        return {
          ...beat,
          cameraTarget: { mode: "code" as const, targetId: spot.id, zoom: 1.5 },
          action: {
            kind: "spotlight_code" as const,
            spotlightId: spot.id,
            highlightStart: spot.highlightStart,
            highlightEnd: spot.highlightEnd,
            callout: action.callout || spot.callout,
          },
        };
      }
      if (action.kind === "custom_3d") {
        // Ensure request_flow and code_lens chapters always drive crisp 2D packet/code animations
        if (act.type === "request_flow" && grounded.requestHops.length > 0) {
          const hop = grounded.requestHops[idx % grounded.requestHops.length];
          return {
            ...beat,
            cameraTarget: { mode: "edge" as const, targetId: hop.edgeId, zoom: 1.07 },
            action: {
              kind: "send_packet" as const,
              hopId: hop.id,
              edgeId: hop.edgeId,
              payloadLabel: hop.label,
              payloadBefore: hop.payloadBefore,
              payloadAfter: hop.payloadAfter,
            },
          };
        }
        if (act.type === "code_lens" && grounded.codeSpotlights.length > 0) {
          const spot =
            (action.spotlightId ? spotById.get(action.spotlightId) : undefined) ??
            grounded.codeSpotlights[idx % grounded.codeSpotlights.length];
          return {
            ...beat,
            cameraTarget: { mode: "code" as const, targetId: spot.id, zoom: 1.48 },
            action: {
              kind: "spotlight_code" as const,
              spotlightId: spot.id,
              highlightStart: spot.highlightStart,
              highlightEnd: spot.highlightEnd,
              callout: spot.callout,
            },
          };
        }
        const filteredNodes = (action.focusNodeIds ?? []).filter((id) =>
          validNodeIds.has(id)
        );
        const validSpot =
          action.spotlightId && spotById.has(action.spotlightId)
            ? action.spotlightId
            : undefined;
        return {
          ...beat,
          action: {
            kind: "custom_3d" as const,
            visualDirection: action.visualDirection,
            focusNodeIds: filteredNodes.length > 0 ? filteredNodes : undefined,
            spotlightId: validSpot,
          },
        };
      }
      return beat;
    });

    // Guarantee Act 2 always draws all architecture edges so arrows animate smoothly
    if (act.type === "architecture") {
      const hasDrawEdges = cleanedBeats.some((b) => b.action.kind === "draw_edges");
      if (!hasDrawEdges && cleanedBeats.length >= 2) {
        const last = cleanedBeats[cleanedBeats.length - 1];
        cleanedBeats[cleanedBeats.length - 1] = {
          ...last,
          action: { kind: "draw_edges", edgeIds: allEdgeIds },
        };
      }
    }

    return {
      ...act,
      beats: cleanedBeats,
    };
  });

  return { acts };
}

function splitCaptionChunks(
  text: string,
  startFrame: number,
  endFrame: number,
  actId: string,
  beatId: string
): CaptionCue[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const maxWordsPerCaption = 10;
  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += maxWordsPerCaption) {
    chunks.push(words.slice(i, i + maxWordsPerCaption).join(" "));
  }

  const totalChars = chunks.reduce((acc, c) => acc + c.length, 0) || 1;
  const totalFrames = Math.max(endFrame - startFrame, 1);

  let cursor = startFrame;
  return chunks.map((chunk, idx) => {
    const proportion = chunk.length / totalChars;
    const isLast = idx === chunks.length - 1;
    const chunkEnd = isLast
      ? endFrame
      : Math.min(endFrame, Math.max(cursor + 15, Math.round(cursor + totalFrames * proportion)));
    const cue: CaptionCue = {
      id: `${beatId}_cap_${idx + 1}`,
      text: chunk,
      startFrame: cursor,
      endFrame: chunkEnd,
      actId,
      beatId,
    };
    cursor = chunkEnd;
    return cue;
  });
}

function estimateInitialTimeline(director: DirectorPass): {
  acts: Act[];
  captions: CaptionCue[];
  totalDurationInFrames: number;
} {
  // ~2.6 words/sec calm teacher cadence (overwritten with real TTS durations in Phase 2)
  const WORDS_PER_SEC = 2.6;
  const ACT_BREATH_FRAMES = Math.round(0.45 * VIDEO_FPS);

  let globalCursor = 0;
  const acts: Act[] = [];
  const captions: CaptionCue[] = [];

  for (const rawAct of director.acts) {
    const actStart = globalCursor;
    let localCursor = 0;
    const timedBeats: Beat[] = [];

    for (const beat of rawAct.beats) {
      const wordCount = beat.narration.trim().split(/\s+/).filter(Boolean).length;
      const sec = Math.max(2.4, wordCount / WORDS_PER_SEC + 0.55);
      const frames = Math.round(sec * VIDEO_FPS);
      const beatStart = localCursor;
      const beatEnd = localCursor + frames;

      timedBeats.push({
        id: beat.id,
        narration: beat.narration.trim(),
        headline: beat.headline?.trim(),
        startFrame: beatStart,
        endFrame: beatEnd,
        cameraTarget: beat.cameraTarget,
        action: beat.action,
      });

      captions.push(
        ...splitCaptionChunks(
          beat.narration,
          actStart + beatStart,
          actStart + beatEnd,
          rawAct.id,
          beat.id
        )
      );

      localCursor = beatEnd;
    }

    const durationInFrames = Math.max(localCursor, VIDEO_FPS * 3);
    acts.push({
      id: rawAct.id,
      type: rawAct.type,
      title: rawAct.title,
      visualMode: rawAct.visualMode,
      visualConcept: rawAct.visualConcept,
      startFrame: actStart,
      durationInFrames,
      beats: timedBeats,
    });

    globalCursor = actStart + durationInFrames + ACT_BREATH_FRAMES;
  }

  return {
    acts,
    captions,
    totalDurationInFrames: Math.max(globalCursor, VIDEO_FPS * 10),
  };
}

// Global single-concurrency generation queue so concurrent requests never OOM Railway CPU/RAM
const genQueueState = globalThis as unknown as {
  __tldrGenActive?: boolean;
  __tldrGenWaiters?: Array<() => void>;
};

async function acquireGenerationSlot(
  onQueued: (position: number) => void
): Promise<() => void> {
  const waiters = (genQueueState.__tldrGenWaiters ??= []);
  if (genQueueState.__tldrGenActive) {
    const position = waiters.length + 1;
    onQueued(position);
    await new Promise<void>((resolve) => {
      waiters.push(resolve);
    });
  }
  genQueueState.__tldrGenActive = true;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const next = waiters.shift();
    if (next) {
      next();
    } else {
      genQueueState.__tldrGenActive = false;
    }
  };
}

export async function generateVideoPlan(options: GeneratePlanOptions): Promise<VideoPlan> {
  const pipelineStartedAt = Date.now();
  const emit = options.onProgress ?? (() => {});

  // Stage 1: GitHub Codebase Cartographer
  emit({
    stage: "cartographer",
    label: "Scanning repository tree & computing import graph",
    detail: options.repoUrl,
  });

  const repo = await fetchRepository(options.repoUrl);
  const ttsChoice: TtsProviderChoice = options.ttsProvider ?? "auto";
  const cacheKey = `${repo.ref.owner}/${repo.ref.repo}@${repo.commitSha}:${repo.ref.subpath || ""}:${options.mode}:${options.tone}:${options.routingMode}:${ttsChoice}:hybrid_v3`;

  if (!options.forceRefresh) {
    const cached = await getCachedPlan(cacheKey);
    if (cached && (options.skipAudio || cached.audio)) {
      emit({
        stage: "cache_hit",
        label: "Loaded verified audio-synced plan from instant cache",
        detail: `${repo.ref.owner}/${repo.ref.repo} (${cached.telemetry.overallTokPerSec} tok/s cached)`,
        elapsedMs: Date.now() - pipelineStartedAt,
        plan: cached,
      });
      return cached;
    }
  }

  // Acquire exclusive generation slot (prevents OOM under concurrent load)
  const releaseSlot = await acquireGenerationSlot((pos) => {
    emit({
      stage: "cartographer",
      label: `Queued (#${pos} in line) — waiting for active video generation to finish…`,
      detail: "Single-concurrency protection active for stable 3D cinema generation",
    });
  });

  try {
    // Re-check cache after acquiring slot (deduplicates concurrent requests for the same repo)
    if (!options.forceRefresh) {
      const postQueueCached = await getCachedPlan(cacheKey);
      if (postQueueCached && (options.skipAudio || postQueueCached.audio)) {
        emit({
          stage: "cache_hit",
          label: "Loaded verified audio-synced plan from instant cache",
          detail: `${repo.ref.owner}/${repo.ref.repo} (${postQueueCached.telemetry.overallTokPerSec} tok/s cached)`,
          elapsedMs: Date.now() - pipelineStartedAt,
          plan: postQueueCached,
        });
        return postQueueCached;
      }
    }

  emit({
    stage: "cartographer",
    label: `Mapped ${repo.totalTreeFiles} files -> ranked ${repo.files.length} core modules`,
    detail: `${repo.importEdges.length} internal import edges resolved via raw.githubusercontent.com (0 extra REST quota)`,
    elapsedMs: repo.elapsedMs,
  });

  const client = getFireworksClient();
  const pass1RequestedModel =
    options.routingMode === "nexus_auto" ? "auto" : "kimi-k3p1-pro-ultrafast";
  const pass2RequestedModel =
    options.routingMode === "nexus_auto" ? "auto" : "deepseek-v4p1-flash-1214-ultrafast";

  // Stage 2A: Pass 1 — Codebase Architect & Request Tracer
  emit({
    stage: "architect_pass",
    label: "Tracing architecture & request execution path",
    detail: `Fireworks ${pass1RequestedModel}`,
    model: pass1RequestedModel,
  });

  const pass1Prompts = buildPass1Prompts(repo);
  const pass1Res = await callFireworksStructured(
    client,
    pass1RequestedModel,
    pass1Prompts.system,
    pass1Prompts.user,
    ArchitectPassSchema,
    12000
  );

  emit({
    stage: "architect_pass",
    label: `Architect trace complete (${pass1Res.data.nodes.length} modules, ${pass1Res.data.requestHops.length} request hops)`,
    detail: `Routed -> ${pass1Res.servedModel}`,
    model: pass1Res.servedModel,
    tokPerSec: pass1Res.tokPerSec,
    elapsedMs: pass1Res.elapsedMs,
  });

  // Stage 2B: Deterministic Grounding Verifier & Server-Side Shiki Pre-Tokenizer
  emit({
    stage: "grounding_verifier",
    label: "Verifying code line anchors & pre-tokenizing Shiki syntax",
    detail: `${pass1Res.data.codeSpotlights.length} code spotlights`,
  });

  const grounded = await verifyAndGroundArchitecture(pass1Res.data, repo);
  const exactHits = grounded.codeSpotlights.filter(
    (s) => s.verificationMethod === "exact_snippet"
  ).length;

  emit({
    stage: "grounding_verifier",
    label: `Grounded ${grounded.codeSpotlights.length} real code windows (${exactHits} exact anchor hits)`,
    detail: `Pre-tokenized synchronously for zero-flicker 60fps rendering`,
    elapsedMs: grounded.elapsedMs,
  });

  // Stage 2C: Pass 2 — Free-Form Visual Screenwriter & 3D Curriculum Director
  emit({
    stage: "director_pass",
    label: "Designing custom repo-tailored chapters & 3D storyboard",
    detail: `Fireworks ${pass2RequestedModel}`,
    model: pass2RequestedModel,
  });

  const pass2Prompts = buildPass2Prompts(repo, grounded, options.mode, options.tone);
  const pass2Res = await callFireworksStructured(
    client,
    pass2RequestedModel,
    pass2Prompts.system,
    pass2Prompts.user,
    DirectorPassSchema,
    16000
  );

  emit({
    stage: "director_pass",
    label: `${pass2Res.data.acts.length}-chapter custom storyboard choreographed (${pass2Res.data.acts.reduce((a, b) => a + b.beats.length, 0)} beats)`,
    detail: `Routed -> ${pass2Res.servedModel}`,
    model: pass2Res.servedModel,
    tokPerSec: pass2Res.tokPerSec,
    elapsedMs: pass2Res.elapsedMs,
  });

  // Stage 2D: Dagre Hierarchical Auto-Layout + Timeline Assembly
  emit({
    stage: "layout_assembly",
    label: "Computing 2-row architecture layout & timeline contract",
  });

  const laidOut = computeArchitectureLayout(grounded.nodes, grounded.edges);
  const sanitizedDirector = sanitizeDirectorPass(pass2Res.data, grounded);
  const timeline = estimateInitialTimeline(sanitizedDirector);

  const totalTokens = pass1Res.completionTokens + pass2Res.completionTokens;
  const totalLlmSec = Math.max((pass1Res.elapsedMs + pass2Res.elapsedMs) / 1000, 0.01);
  const overallTokPerSec = Math.round((totalTokens / totalLlmSec) * 10) / 10;
  const routedModels = Array.from(new Set([pass1Res.servedModel, pass2Res.servedModel]));

  const planId = `${repo.ref.owner}-${repo.ref.repo}-${crypto.randomBytes(3).toString("hex")}`
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "");

  let finalPlan: VideoPlan = VideoPlanSchema.parse({
    id: planId,
    cacheKey,
    createdAt: new Date().toISOString(),
    mode: options.mode,
    tone: options.tone,
    fps: VIDEO_FPS,
    width: VIDEO_WIDTH,
    height: VIDEO_HEIGHT,
    totalDurationInFrames: timeline.totalDurationInFrames,
    repo: {
      url: repo.ref.canonicalUrl,
      owner: repo.ref.owner,
      name: repo.ref.repo,
      branch: repo.defaultBranch,
      subpath: repo.ref.subpath,
      commitSha: repo.commitSha,
      stars: repo.stars,
      language: repo.language,
      description: repo.description,
      architecturePattern: grounded.architecturePattern,
    },
    telemetry: {
      routingMode: options.routingMode,
      routedModels,
      pass1Model: pass1Res.servedModel,
      pass2Model: pass2Res.servedModel,
      pass1Tokens: pass1Res.completionTokens,
      pass2Tokens: pass2Res.completionTokens,
      totalTokens,
      pass1TokPerSec: pass1Res.tokPerSec,
      pass2TokPerSec: pass2Res.tokPerSec,
      overallTokPerSec,
      cartographerMs: repo.elapsedMs,
      pass1Ms: pass1Res.elapsedMs,
      verifierMs: grounded.elapsedMs,
      pass2Ms: pass2Res.elapsedMs,
      totalMs: Date.now() - pipelineStartedAt,
      filesAnalyzed: repo.files.length,
      totalTreeFiles: repo.totalTreeFiles,
    },
    hookQuestion: grounded.hookQuestion,
    requestScenario: grounded.requestScenario,
    architecture: {
      layers: grounded.layers,
      nodes: laidOut.nodes,
      edges: laidOut.edges,
    },
    requestHops: grounded.requestHops,
    codeSpotlights: grounded.codeSpotlights,
    useCases: grounded.useCases,
    firstPrinciples: grounded.firstPrinciples,
    insight: grounded.insight,
    takeaways: grounded.takeaways,
    acts: timeline.acts,
    captions: timeline.captions,
  });

  // Stage 3: Audio-First Beat Sync Engine (Kokoro-82M warm worker + frame lock)
  if (!options.skipAudio) {
    emit({
      stage: "audio_sync",
      label: "Synthesizing studio narration & locking beat frames",
      detail: `Provider mode: ${ttsChoice}`,
    });

    const audioResult = await synthesizeAndSyncPlanAudio(finalPlan, ttsChoice);
    finalPlan = {
      ...audioResult.plan,
      telemetry: {
        ...audioResult.plan.telemetry,
        totalMs: Date.now() - pipelineStartedAt,
      },
    };

    emit({
      stage: "audio_sync",
      label: `Audio synced (${audioResult.totalAudioSec}s narration via ${audioResult.voiceName})`,
      detail: `${audioResult.provider} · ${audioResult.alignmentMethod} · ${finalPlan.captions.length} synced captions`,
      elapsedMs: audioResult.synthesisMs,
    });
  }

  // Stage 4: Hybrid 2D + 3D Visual Director + Node Exact Overlap Verification
  const visualStarted = Date.now();
  emit({
    stage: "layout_assembly",
    label: "Directing hybrid 2D editorial & 3D showcase scenes",
    detail: `Choosing optimal 2D/3D visuals across ${finalPlan.acts.length} chapters with automated overlap checks`,
  });
  finalPlan = await synthesizeHybridVisualsForPlan(finalPlan, (msg) => {
    emit({
      stage: "layout_assembly",
      label: msg,
    });
  });
  finalPlan = {
    ...finalPlan,
    telemetry: {
      ...finalPlan.telemetry,
      totalMs: Date.now() - pipelineStartedAt,
    },
  };
  await saveProjectPlan(finalPlan);
  const twoDCount = finalPlan.acts.filter((a) => Boolean(a.twoDSceneCode)).length;
  const threeCount = finalPlan.acts.filter((a) => Boolean(a.threeSceneCode)).length;
  emit({
    stage: "layout_assembly",
    label: `Verified ${twoDCount} crisp 2D motion + ${threeCount} focused 3D showcase chapters (zero overlaps)`,
    elapsedMs: Date.now() - visualStarted,
  });

  emit({
    stage: "complete",
    label: `Verified audio-synced VideoPlan ready in ${((Date.now() - pipelineStartedAt) / 1000).toFixed(1)}s`,
    detail: `${overallTokPerSec} tok/s via ${routedModels.join(", ")}`,
    tokPerSec: overallTokPerSec,
    elapsedMs: Date.now() - pipelineStartedAt,
    plan: finalPlan,
  });

  return finalPlan;
  } finally {
    releaseSlot();
  }
}
