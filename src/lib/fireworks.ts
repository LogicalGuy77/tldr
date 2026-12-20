import crypto from "node:crypto";
import OpenAI from "openai";
import { z } from "zod";
import { synthesizeAndSyncPlanAudio } from "./audio-sync";
import { fetchRepository, type FetchedRepo } from "./github";
import { verifyAndGroundArchitecture, type GroundedArchitecture } from "./grounding";
import { computeArchitectureLayout } from "./layout";
import { synthesizeManimClipsForPlan } from "./manim";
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
      ? "TOTAL script length: 220–270 words (~90–110 seconds spoken). Keep every sentence crystal clear, warm, and easy to follow on the first listen."
      : mode === "full_cinema"
      ? "TOTAL script length: 380–470 words (~2.5–3.2 minutes spoken). Teach patiently from first principles across all 7 chapters."
      : mode === "deep_5m"
      ? `TOTAL script length: 650–780 words (~4.5 to 5.5 MINUTES spoken — an unhurried visual mini-lecture across all 7 chapters!).
Hit these per-chapter targets:
- act_1 (hook / Why This Repo Exists, 2 beats): 85–105 words
- act_2 (use_cases / Real-World Use Cases, 3 beats — one per use case!): 95–120 words
- act_3 (insight / CS Fundamentals, 3 beats): 125–155 words
- act_4 (architecture / Mapping to Real Modules, 3 beats): 110–135 words
- act_5 (request_flow / Live Request Journey, 5–6 beats): 125–150 words
- act_6 (code_lens / Guided Code Walkthrough, 3 beats): 110–135 words
- act_7 (recap / Timeless Mental Model, 1–2 beats): 55–75 words`
      : `TOTAL script length: 1,150–1,350 words (~8.5 to 10.5 MINUTES spoken — a calm, rich, full-length visual masterclass where ZERO concepts are rushed!).
Hit these generous per-chapter targets so every single concept breathes naturally:
- act_1 (hook / Why This Repo Exists, 3 beats): 140–170 words (~1.2 min). Paint the vivid real-world problem BEFORE this repo existed so the viewer genuinely feels why it had to be built.
- act_2 (use_cases / Real-World Use Cases, 3 beats — one beat per use case, highlightIndex 0, 1, 2): 150–185 words (~1.3 min). Walk through all 3 real-world use cases with concrete examples.
- act_3 (insight / CS Fundamentals From First Principles, 4 beats): 220–260 words (~1.8 min). Teach the foundational Computer Science principle patiently from scratch (naive bottleneck first, then the CS breakthrough) BEFORE mentioning a single source file.
- act_4 (architecture / Mapping Theory to Real Modules, 4 beats): 185–220 words (~1.5 min). Connect each CS concept onto the real repository modules and edges cleanly.
- act_5 (request_flow / Watching One Real Request End-to-End, 5–6 beats): 215–255 words (~1.8 min). Trace one concrete human example step by step (~40 words per hop) so the viewer watches every transformation calmly.
- act_6 (code_lens / Guided Code Walkthrough, 3 beats): 190–230 words (~1.7 min — ~65–75 words per code file!). Explain what the highlighted lines actually do in plain English so a newcomer can read along comfortably.
- act_7 (recap / The Timeless Mental Model, 2 beats): 85–110 words (~0.8 min). Zoom out and leave the viewer with the big CS mental model forever.`;

  const system = `You are a Master CS Teacher & Visual Director turning a verified software architecture into a 7-Chapter FIRST-PRINCIPLES Masterclass Storyboard JSON.

Voice & Style:
${toneGuide[tone]}

Pacing Target:
${wordBudget}

You MUST output ONLY valid JSON matching:
{
  "acts": [
    {
      "id": "act_1",
      "type": "hook" | "use_cases" | "insight" | "architecture" | "request_flow" | "code_lens" | "recap",
      "title": "Short Plain-English Chapter Title",
      "beats": [
        {
          "id": "beat_1_1",
          "narration": "Warm, simple, teacher-style spoken voiceover (NO markdown, NO brackets, NO ugly internal class signatures—explain simply so a newcomer immediately gets it!).",
          "cameraTarget": {
            "mode": "overview" | "node" | "edge" | "code" | "insight",
            "targetId": "optional valid nodeId / edgeId / spotlightId",
            "zoom": 1.0
          },
          "action": { ...one of the exact BeatAction shapes below... }
        }
      ]
    }
  ]
}

Exact 7 Chapters (IN THIS EXACT FIRST-PRINCIPLES TEACHING ORDER!):
1. act_1 (type="hook", 2–3 beats — WHY DOES THIS REPO EXIST?):
   - Introduce the real-world pain & purpose of the repo simply with ZERO jargon or filenames, ending on the core curiosity question.
   action: { "kind": "hook_intro", "question": "...", "patternTag": "..." }
   cameraTarget: { "mode": "overview", "zoom": 1.0 }
2. act_2 (type="use_cases", 3 beats — REAL-WORLD USE CASES):
   - Walk through the 3 grounded useCases one by one (Beat 1 uses highlightIndex: 0, Beat 2 uses highlightIndex: 1, Beat 3 uses highlightIndex: 2).
   action: { "kind": "show_use_cases", "highlightIndex": 0 | 1 | 2 }
   cameraTarget: { "mode": "insight", "zoom": 1.0 }
3. act_3 (type="insight", 3–4 beats — CS FUNDAMENTALS FROM FIRST PRINCIPLES):
   - First half of beats explain WHY the naive CS approach breaks down; second half reveal the CS fundamental breakthrough. Still ZERO filenames!
   action: { "kind": "show_insight", "leftTitle": "...", "leftPoints": [...], "rightTitle": "...", "rightPoints": [...] }
   cameraTarget: { "mode": "insight", "zoom": 1.0 }
4. act_4 (type="architecture", 3–4 beats — MAPPING THE CS IDEA TO REAL MODULES):
   - Connect the CS concept onto the real repository modules! Reveal all nodes progressively across Beats 1–(N-1) using { "kind": "reveal_nodes", "nodeIds": [...] }, and draw all connecting edges in the final beat using { "kind": "draw_edges", "edgeIds": [...] }.
   cameraTarget: { "mode": "overview", "zoom": 1.0 }
5. act_5 (type="request_flow", one beat per verified requestHop — 4 to 6 beats — WATCHING ONE REAL REQUEST):
   - Walk a newcomer through one concrete user prompt step-by-step in plain English!
   action: { "kind": "send_packet", "hopId": "exact hop id", "edgeId": "exact edge id", "payloadLabel": "...", "payloadBefore": "simple readable input", "payloadAfter": "simple readable output" }
   cameraTarget: { "mode": "edge", "targetId": "exact edge id", "zoom": 1.07 }
6. act_6 (type="code_lens", one beat per verified codeSpotlight — 2 to 3 beats — GUIDED CODE WALKTHROUGH):
   - Zoom into the real source code and teach what the highlighted lines actually do in plain English ("Look at these lines right here...").
   action: { "kind": "spotlight_code", "spotlightId": "exact spotlight id", "highlightStart": exactStartNum, "highlightEnd": exactEndNum, "callout": "simple teacher insight" }
   cameraTarget: { "mode": "code", "targetId": "exact spotlight id", "zoom": 1.48 }
7. act_7 (type="recap", 1–2 beats — THE TIMELESS MENTAL MODEL):
   - Tie the codebase back to the Computer Science fundamental so the viewer remembers the big idea forever.
   action: { "kind": "recap_pulse", "takeaways": [...] }
   cameraTarget: { "mode": "overview", "zoom": 1.0 }

CRITICAL RULES:
- Use ONLY the exact node IDs, edge IDs, hop IDs, spotlight IDs, and verified line numbers provided in the grounded input below.
- Speak like a warm teacher talking to a curious friend—never read raw Python/TypeScript type signatures aloud!`;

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

  const user = `Choreograph the 7-Chapter visual storyboard JSON from this verified engineering graph:\n\n${JSON.stringify(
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
  const cacheKey = `${repo.ref.owner}/${repo.ref.repo}@${repo.commitSha}:${repo.ref.subpath || ""}:${options.mode}:${options.tone}:${options.routingMode}:${ttsChoice}`;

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
      label: `Queued (#${pos} in line) — waiting for active video render to finish…`,
      detail: "Single-concurrency protection active for stable 1080p Manim rendering",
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

  // Stage 2C: Pass 2 — Visual Screenwriter & Beat Director
  emit({
    stage: "director_pass",
    label: "Choreographing 7-chapter visual storyboard & narration",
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
    label: `6-Act storyboard choreographed (${pass2Res.data.acts.reduce((a, b) => a + b.beats.length, 0)} beats)`,
    detail: `Routed -> ${pass2Res.servedModel}`,
    model: pass2Res.servedModel,
    tokPerSec: pass2Res.tokPerSec,
    elapsedMs: pass2Res.elapsedMs,
  });

  // Stage 2D: Dagre Hierarchical Auto-Layout + Timeline Assembly
  emit({
    stage: "layout_assembly",
    label: "Computing collision-free Dagre layout & timeline contract",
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

  await saveProjectPlan(finalPlan);

  // Stage 3: Audio-First Beat Sync Engine (parallel 6-act TTS + frame lock)
  if (!options.skipAudio) {
    emit({
      stage: "audio_sync",
      label: "Synthesizing 6-act studio narration in parallel & locking beat frames",
      detail: `Provider cascade: ${ttsChoice}`,
    });

    const audioResult = await synthesizeAndSyncPlanAudio(finalPlan, ttsChoice);
    finalPlan = {
      ...audioResult.plan,
      telemetry: {
        ...audioResult.plan.telemetry,
        totalMs: Date.now() - pipelineStartedAt,
      },
    };
    await saveProjectPlan(finalPlan);

    emit({
      stage: "audio_sync",
      label: `Audio synced (${audioResult.totalAudioSec}s narration via ${audioResult.voiceName})`,
      detail: `${audioResult.provider} · ${audioResult.alignmentMethod} · ${finalPlan.captions.length} synced captions`,
      elapsedMs: audioResult.synthesisMs,
    });
  }

  // Stage 4: Bespoke Manim CE Motion Animation Synthesis (Docker)
  const manimStarted = Date.now();
  emit({
    stage: "layout_assembly",
    label: "Rendering bespoke Manim CE animations",
    detail: "Choreographing beat-locked vector morphing scenes for Hook, Use Cases, CS Principles & Recap",
  });
  finalPlan = await synthesizeManimClipsForPlan(finalPlan, (msg) => {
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
  const manimCount = finalPlan.acts.filter((a) => Boolean(a.manimVideoUrl)).length;
  if (manimCount > 0) {
    emit({
      stage: "layout_assembly",
      label: `Rendered ${manimCount} bespoke Manim CE motion chapters`,
      elapsedMs: Date.now() - manimStarted,
    });
  }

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
