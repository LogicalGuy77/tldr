import { z } from "zod";

export const VIDEO_FPS = 60;
export const VIDEO_WIDTH = 1920;
export const VIDEO_HEIGHT = 1080;

export const NarratorToneSchema = z.enum([
  "3b1b_intuitive",
  "staff_engineer",
  "executive_pitch",
]);
export type NarratorTone = z.infer<typeof NarratorToneSchema>;

export const VideoModeSchema = z.enum([
  "fast_60s",
  "full_cinema",
  "deep_5m",
  "masterclass_10m",
]);
export type VideoMode = z.infer<typeof VideoModeSchema>;

export const ModelRoutingModeSchema = z.enum(["nexus_auto", "ultrafast_dual"]);
export type ModelRoutingMode = z.infer<typeof ModelRoutingModeSchema>;

export const TtsProviderChoiceSchema = z.enum([
  "auto",
  "elevenlabs",
  "deepgram",
  "edge_tts",
]);
export type TtsProviderChoice = z.infer<typeof TtsProviderChoiceSchema>;

export const ResolvedTtsProviderSchema = z.enum([
  "elevenlabs",
  "deepgram",
  "edge_tts",
  "piper_local",
  "none",
]);
export type ResolvedTtsProvider = z.infer<typeof ResolvedTtsProviderSchema>;

export const WordTimingSchema = z.object({
  word: z.string(),
  startSec: z.number().nonnegative(),
  endSec: z.number().nonnegative(),
});
export type WordTiming = z.infer<typeof WordTimingSchema>;

export const AudioSummarySchema = z.object({
  provider: ResolvedTtsProviderSchema,
  voiceName: z.string(),
  synthesisMs: z.number().int().nonnegative(),
  totalAudioSec: z.number().nonnegative(),
  alignmentMethod: z.enum(["word_timestamps", "proportional_duration", "estimated"]),
  ambientBedUrl: z.string(),
});
export type AudioSummary = z.infer<typeof AudioSummarySchema>;

export const SyntaxTokenSchema = z.object({
  content: z.string(),
  color: z.string(),
});
export type SyntaxToken = z.infer<typeof SyntaxTokenSchema>;

export const PreTokenizedLineSchema = z.object({
  lineNumber: z.number().int().positive(),
  tokens: z.array(SyntaxTokenSchema),
});
export type PreTokenizedLine = z.infer<typeof PreTokenizedLineSchema>;

export const PointSchema = z.object({
  x: z.number(),
  y: z.number(),
});
export type Point = z.infer<typeof PointSchema>;

export const NodeLayoutSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
});
export type NodeLayout = z.infer<typeof NodeLayoutSchema>;

export const LayerSchema = z.object({
  id: z.string(),
  label: z.string(),
  color: z.string(),
});
export type Layer = z.infer<typeof LayerSchema>;

export const ArchNodeSchema = z.object({
  id: z.string(),
  label: z.string(),
  layerId: z.string(),
  filePath: z.string(),
  role: z.string(),
  secondaryFiles: z.array(z.string()).default([]),
  layout: NodeLayoutSchema.optional(),
});
export type ArchNode = z.infer<typeof ArchNodeSchema>;

export const ArchEdgeSchema = z.object({
  id: z.string(),
  from: z.string(),
  to: z.string(),
  label: z.string(),
  kind: z.enum(["sync", "async", "data"]).default("sync"),
  points: z.array(PointSchema).optional(),
});
export type ArchEdge = z.infer<typeof ArchEdgeSchema>;

export const RequestHopSchema = z.object({
  id: z.string(),
  stepNumber: z.number().int().positive(),
  edgeId: z.string(),
  fromNodeId: z.string(),
  toNodeId: z.string(),
  label: z.string(),
  payloadBefore: z.string(),
  payloadAfter: z.string(),
  filePath: z.string(),
});
export type RequestHop = z.infer<typeof RequestHopSchema>;

export const VerifiedCodeSpotlightSchema = z.object({
  id: z.string(),
  nodeId: z.string(),
  filePath: z.string(),
  symbolName: z.string(),
  language: z.string(),
  windowStartLine: z.number().int().positive(),
  windowEndLine: z.number().int().positive(),
  highlightStart: z.number().int().positive(),
  highlightEnd: z.number().int().positive(),
  callout: z.string(),
  verificationMethod: z.enum(["exact_snippet", "symbol_match", "line_clamp"]),
  lines: z.array(PreTokenizedLineSchema),
});
export type VerifiedCodeSpotlight = z.infer<typeof VerifiedCodeSpotlightSchema>;

export const CsVisualArchetypeSchema = z.enum([
  "memory_paging",
  "tree_broadcast",
  "pipeline_collapse",
  "queue_throughput",
]);
export type CsVisualArchetype = z.infer<typeof CsVisualArchetypeSchema>;

export const FirstPrinciplesConceptSchema = z.object({
  csFundamental: z.string(), // e.g. "Operating System Virtual Memory & Paging"
  archetype: CsVisualArchetypeSchema,
  problemTitle: z.string(), // e.g. "Contiguous Memory Waste"
  problemAnalogy: z.string(), // Simple 1-sentence everyday analogy
  solutionTitle: z.string(), // e.g. "Fixed-Size Paged Blocks"
  solutionAnalogy: z.string(), // Simple 1-sentence intuition of the breakthrough
  beforeMetric: z.string(), // e.g. "70% GPU RAM Wasted"
  afterMetric: z.string(), // e.g. "96% Memory Utilized"
  beforeLabels: z.array(z.string()).min(2).max(4),
  afterLabels: z.array(z.string()).min(2).max(4),
});
export type FirstPrinciplesConcept = z.infer<typeof FirstPrinciplesConceptSchema>;

export const UseCaseItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  audience: z.string(),
  scenario: z.string(),
  impactMetric: z.string(),
  iconKind: z.enum(["chat", "batch", "agent", "api", "realtime", "data"]).default("api"),
});
export type UseCaseItem = z.infer<typeof UseCaseItemSchema>;

export const InsightComparisonSchema = z.object({
  title: z.string(),
  subtitle: z.string(),
  leftTitle: z.string(),
  leftPoints: z.array(z.string()),
  rightTitle: z.string(),
  rightPoints: z.array(z.string()),
});
export type InsightComparison = z.infer<typeof InsightComparisonSchema>;

export const CameraTargetSchema = z.object({
  mode: z.enum(["overview", "node", "edge", "code", "insight"]),
  targetId: z.string().optional(),
  zoom: z.number().min(0.6).max(2.5).default(1),
});
export type CameraTarget = z.infer<typeof CameraTargetSchema>;

export const BeatActionSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("hook_intro"),
    question: z.string(),
    patternTag: z.string(),
  }),
  z.object({
    kind: z.literal("show_use_cases"),
    highlightIndex: z.number().int().min(0).max(3).default(0),
  }),
  z.object({
    kind: z.literal("reveal_nodes"),
    nodeIds: z.array(z.string()),
  }),
  z.object({
    kind: z.literal("draw_edges"),
    edgeIds: z.array(z.string()),
  }),
  z.object({
    kind: z.literal("send_packet"),
    hopId: z.string(),
    edgeId: z.string(),
    payloadLabel: z.string(),
    payloadBefore: z.string(),
    payloadAfter: z.string(),
  }),
  z.object({
    kind: z.literal("spotlight_code"),
    spotlightId: z.string(),
    highlightStart: z.number().int().positive(),
    highlightEnd: z.number().int().positive(),
    callout: z.string(),
  }),
  z.object({
    kind: z.literal("show_insight"),
    leftTitle: z.string(),
    leftPoints: z.array(z.string()),
    rightTitle: z.string(),
    rightPoints: z.array(z.string()),
  }),
  z.object({
    kind: z.literal("recap_pulse"),
    takeaways: z.array(z.string()),
  }),
  z.object({
    kind: z.literal("custom_3d"),
    visualDirection: z.string(),
    focusNodeIds: z.array(z.string()).optional(),
    spotlightId: z.string().optional(),
  }),
]);
export type BeatAction = z.infer<typeof BeatActionSchema>;

export const VisualModeSchema = z.enum([
  "2d_motion",
  "2d_architecture",
  "2d_code",
  "3d_showcase",
]);
export type VisualMode = z.infer<typeof VisualModeSchema>;

export const BeatSchema = z.object({
  id: z.string(),
  narration: z.string(),
  headline: z.string().optional(),
  startFrame: z.number().int().nonnegative(),
  endFrame: z.number().int().positive(),
  cameraTarget: CameraTargetSchema,
  action: BeatActionSchema,
});
export type Beat = z.infer<typeof BeatSchema>;

export const ActTypeSchema = z.enum([
  "hook",
  "use_cases",
  "architecture",
  "request_flow",
  "code_lens",
  "insight",
  "recap",
  "custom",
]);
export type ActType = z.infer<typeof ActTypeSchema>;

export const ActSchema = z.object({
  id: z.string(),
  type: ActTypeSchema,
  title: z.string(),
  visualMode: VisualModeSchema.optional(),
  visualConcept: z.string().optional(),
  twoDSceneCode: z.string().optional(),
  threeSceneCode: z.string().optional(),
  audioUrl: z.string().optional(),
  audioDurationSec: z.number().optional(),
  wordTimings: z.array(WordTimingSchema).optional(),
  manimVideoUrl: z.string().optional(),
  startFrame: z.number().int().nonnegative(),
  durationInFrames: z.number().int().positive(),
  beats: z.array(BeatSchema).min(1),
});
export type Act = z.infer<typeof ActSchema>;

export const CaptionCueSchema = z.object({
  id: z.string(),
  text: z.string(),
  startFrame: z.number().int().nonnegative(),
  endFrame: z.number().int().positive(),
  actId: z.string(),
  beatId: z.string(),
});
export type CaptionCue = z.infer<typeof CaptionCueSchema>;

export const RepoMetadataSchema = z.object({
  url: z.string(),
  owner: z.string(),
  name: z.string(),
  branch: z.string(),
  subpath: z.string().optional(),
  commitSha: z.string(),
  stars: z.number().int().nonnegative(),
  language: z.string(),
  description: z.string(),
  architecturePattern: z.string(),
});
export type RepoMetadata = z.infer<typeof RepoMetadataSchema>;

export const TelemetrySchema = z.object({
  routingMode: ModelRoutingModeSchema,
  routedModels: z.array(z.string()),
  pass1Model: z.string(),
  pass2Model: z.string(),
  pass1Tokens: z.number().int().nonnegative(),
  pass2Tokens: z.number().int().nonnegative(),
  totalTokens: z.number().int().nonnegative(),
  pass1TokPerSec: z.number().nonnegative(),
  pass2TokPerSec: z.number().nonnegative(),
  overallTokPerSec: z.number().nonnegative(),
  cartographerMs: z.number().int().nonnegative(),
  pass1Ms: z.number().int().nonnegative(),
  verifierMs: z.number().int().nonnegative(),
  pass2Ms: z.number().int().nonnegative(),
  totalMs: z.number().int().nonnegative(),
  filesAnalyzed: z.number().int().nonnegative(),
  totalTreeFiles: z.number().int().nonnegative(),
});
export type Telemetry = z.infer<typeof TelemetrySchema>;

export const VideoPlanSchema = z.object({
  id: z.string(),
  cacheKey: z.string(),
  createdAt: z.string(),
  mode: VideoModeSchema,
  tone: NarratorToneSchema,
  fps: z.number().int().default(VIDEO_FPS),
  width: z.number().int().default(VIDEO_WIDTH),
  height: z.number().int().default(VIDEO_HEIGHT),
  totalDurationInFrames: z.number().int().positive(),
  repo: RepoMetadataSchema,
  telemetry: TelemetrySchema,
  audio: AudioSummarySchema.optional(),
  hookQuestion: z.string(),
  requestScenario: z.string(),
  architecture: z.object({
    layers: z.array(LayerSchema).min(1),
    nodes: z.array(ArchNodeSchema).min(2),
    edges: z.array(ArchEdgeSchema).min(1),
  }),
  requestHops: z.array(RequestHopSchema).min(1),
  codeSpotlights: z.array(VerifiedCodeSpotlightSchema).min(1),
  useCases: z.array(UseCaseItemSchema).optional(),
  firstPrinciples: FirstPrinciplesConceptSchema.optional(),
  insight: InsightComparisonSchema,
  takeaways: z.array(z.string()).min(1),
  acts: z.array(ActSchema).min(1),
  captions: z.array(CaptionCueSchema),
});
export type VideoPlan = z.infer<typeof VideoPlanSchema>;

// ============================================================================
// Intermediate LLM Pass Schemas (Pass 1 Architect & Pass 2 3b1b Screenwriter)
// ============================================================================

export const RawCodeSpotlightSchema = z.object({
  id: z.string(),
  nodeId: z.string(),
  filePath: z.string(),
  symbolName: z.string(),
  anchorSnippet: z.string(),
  startLine: z.number().int().positive(),
  endLine: z.number().int().positive(),
  callout: z.string(),
});

export const ArchitectPassSchema = z.object({
  architecturePattern: z.string(),
  hookQuestion: z.string(),
  requestScenario: z.string(),
  layers: z.array(LayerSchema).min(2).max(4),
  nodes: z.array(ArchNodeSchema.omit({ layout: true })).min(4).max(8),
  edges: z.array(ArchEdgeSchema.omit({ points: true })).min(3).max(12),
  requestHops: z
    .array(
      z.object({
        id: z.string(),
        stepNumber: z.number().int().positive(),
        fromNodeId: z.string(),
        toNodeId: z.string(),
        label: z.string(),
        payloadBefore: z.string(),
        payloadAfter: z.string(),
        filePath: z.string(),
      })
    )
    .min(3)
    .max(7),
  codeSpotlights: z.array(RawCodeSpotlightSchema).min(2).max(3),
  useCases: z.array(UseCaseItemSchema).min(3).max(3),
  firstPrinciples: FirstPrinciplesConceptSchema,
  insight: InsightComparisonSchema,
  takeaways: z.array(z.string()).min(3).max(4),
});
export type ArchitectPass = z.infer<typeof ArchitectPassSchema>;

export const DirectorBeatInputSchema = z.object({
  id: z.string(),
  narration: z.string(),
  headline: z.string().optional(),
  cameraTarget: CameraTargetSchema,
  action: BeatActionSchema,
});

export const DirectorActInputSchema = z.object({
  id: z.string(),
  type: ActTypeSchema.default("custom"),
  title: z.string(),
  visualMode: VisualModeSchema.optional(),
  visualConcept: z.string().optional(),
  beats: z.array(DirectorBeatInputSchema).min(1).max(8),
});

export const DirectorPassSchema = z.object({
  acts: z.array(DirectorActInputSchema).min(4).max(7),
});
export type DirectorPass = z.infer<typeof DirectorPassSchema>;
