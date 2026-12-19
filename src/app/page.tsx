"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Cpu,
  ExternalLink,
  Film,
  GitBranch,
  Layers,
  Loader2,
  Play,
  SlidersHorizontal,
  Sparkles,
  Volume2,
} from "lucide-react";
import { CinemaPlayer } from "@/components/CinemaPlayer";
import { Select } from "@/components/Select";
import { TldrLogo } from "@/components/TldrLogo";
import type {
  ModelRoutingMode,
  NarratorTone,
  TtsProviderChoice,
  VideoMode,
  VideoPlan,
} from "@/lib/schema";

interface ProgressStep {
  stage: string;
  label: string;
  detail?: string;
  model?: string;
  tokPerSec?: number;
  elapsedMs?: number;
}

interface RecentProjectSummary {
  id: string;
  createdAt: string;
  mode: VideoMode;
  tone: NarratorTone;
  repo: {
    owner: string;
    name: string;
    architecturePattern: string;
    language: string;
  };
  telemetry: { overallTokPerSec: number };
  totalDurationSec: number;
}

const SAMPLE_REPOS = [
  "https://github.com/vllm-project/vllm",
  "https://github.com/fastapi/fastapi",
  "https://github.com/pmndrs/zustand",
  "https://github.com/expressjs/express",
];

type InspectorTab = "storyboard" | "code" | "graph";

// Blueprint fills, one per architecture layer.
const LAYER_FILLS = ["#ffe14d", "#ffb3db", "#ffc48a", "#c9e0a5"];

export default function HomePage() {
  const [repoUrl, setRepoUrl] = useState("");
  const [mode, setMode] = useState<VideoMode>("masterclass_10m");
  const [tone, setTone] = useState<NarratorTone>("3b1b_intuitive");
  const [routingMode, setRoutingMode] =
    useState<ModelRoutingMode>("ultrafast_dual");
  const [ttsProvider, setTtsProvider] = useState<TtsProviderChoice>("auto");
  const [forceRefresh, setForceRefresh] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const [isRunning, setIsRunning] = useState(false);
  const [steps, setSteps] = useState<ProgressStep[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<VideoPlan | null>(null);
  const [recentProjects, setRecentProjects] = useState<RecentProjectSummary[]>(
    []
  );
  const [loadingProjectId, setLoadingProjectId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<InspectorTab>("storyboard");

  async function refreshRecentProjects(autoLoadFirst = false) {
    try {
      const res = await fetch("/api/projects");
      if (!res.ok) return;
      const data = (await res.json()) as { projects?: RecentProjectSummary[] };
      const list = data.projects ?? [];
      setRecentProjects(list);
      if (autoLoadFirst && list.length > 0) {
        void loadProjectById(list[0].id);
      }
    } catch {
      // ignore
    }
  }

  async function loadProjectById(id: string) {
    setLoadingProjectId(id);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(id)}`);
      if (!res.ok) throw new Error("Failed to load cached project");
      const data = (await res.json()) as { plan: VideoPlan };
      setPlan(data.plan);
      setRepoUrl(data.plan.repo.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load project");
    } finally {
      setLoadingProjectId(null);
    }
  }

  useEffect(() => {
    void refreshRecentProjects(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setIsRunning(true);
    setError(null);
    setSteps([]);

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repoUrl,
          mode,
          tone,
          routingMode,
          ttsProvider,
          forceRefresh,
        }),
      });

      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Request failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() ?? "";

        for (const chunk of chunks) {
          const line = chunk.split("\n").find((l) => l.startsWith("data: "));
          if (!line) continue;
          const payload = JSON.parse(line.slice(6));

          if (payload.stage === "error") {
            setError(payload.error || payload.label);
            continue;
          }

          setSteps((prev) => [...prev, payload]);
          if (payload.plan) {
            setPlan(payload.plan);
            void refreshRecentProjects(false);
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run pipeline");
    } finally {
      setIsRunning(false);
    }
  }

  return (
    <div className="min-h-screen">
      <nav className="mx-auto flex max-w-6xl items-center px-5 pt-6 sm:px-6">
        <TldrLogo />
      </nav>

      <main className="mx-auto max-w-6xl px-5 pb-20 pt-12 sm:px-6 sm:pt-16">
        {/* Hero + Glass URL Composer */}
        <section className="mb-12">
          <h1 className="max-w-4xl text-[2.6rem] font-extrabold leading-[0.95] tracking-[-0.035em] text-ink sm:text-7xl">
            Turn any GitHub repo into an{" "}
            <span className="marker">animated visual</span> explainer.
          </h1>
          <p className="mt-7 max-w-2xl text-lg text-soft">
            Paste a public GitHub URL to animate its living architecture diagram,
            trace a real request through the code, spotlight verified functions,
            and export a narrated 60fps video in seconds.
          </p>

          <form
            onSubmit={handleGenerate}
            className="mt-10 border-2 border-ink bg-card p-5 shadow-hard-pink sm:p-6"
          >
            <div className="flex flex-col gap-3 md:flex-row">
              <div className="relative flex-1">
                <GitBranch className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-soft" />
                <input
                  type="text"
                  value={repoUrl}
                  onChange={(e) => setRepoUrl(e.target.value)}
                  placeholder="https://github.com/owner/repo"
                  className="w-full border border-ink bg-paper py-3 pl-11 pr-4 font-space text-sm text-ink placeholder-soft focus:border-berry focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={isRunning || !repoUrl.trim()}
                className="inline-flex items-center justify-center gap-2 border-2 border-ink bg-sun px-6 py-3 text-base font-extrabold text-ink shadow-hard transition enabled:hover:-translate-x-0.5 enabled:hover:-translate-y-0.5 enabled:hover:bg-pink disabled:cursor-not-allowed disabled:bg-sun/40 disabled:text-soft"
              >
                {isRunning ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Directing Video…
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 fill-current" />
                    Generate Video
                  </>
                )}
              </button>
            </div>

            {/* Quick-pick sample repos + Studio Settings toggle */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-soft">
              <div className="flex flex-wrap items-center gap-1.5">
                <span>Try:</span>
                {SAMPLE_REPOS.map((url) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => setRepoUrl(url)}
                    className="border border-ink bg-paper px-2.5 py-1 font-space text-[11px] text-ink transition hover:bg-sun"
                  >
                    {url.replace("https://github.com/", "")}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowSettings((v) => !v)}
                className="inline-flex items-center gap-1.5 border border-ink bg-paper px-2.5 py-1 font-space text-[11px] text-ink hover:bg-sun hover:text-ink"
              >
                <SlidersHorizontal className="h-3 w-3 text-berry" />
                Studio Settings
                {showSettings ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
              </button>
            </div>

            {/* Collapsible Studio Settings */}
            {showSettings && (
              <div className="mt-4 grid grid-cols-1 gap-3 border-t border-ink pt-4 sm:grid-cols-5">
                <Select
                  label="Fireworks Routing"
                  value={routingMode}
                  onChange={setRoutingMode}
                  options={[
                    { value: "ultrafast_dual", label: "Ultra-Fast Dual (Kimi Pro + DeepSeek)" },
                    { value: "nexus_auto", label: "Nexus Auto (Open Only)" },
                  ]}
                />

                <Select
                  label="Video Length"
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: "masterclass_10m", label: "~10m Full Masterclass (7 Chapters)" },
                    { value: "deep_5m", label: "~5m Deep Lecture (7 Chapters)" },
                    { value: "full_cinema", label: "~3m Standard Explainer" },
                    { value: "fast_60s", label: "~90s Quick Overview" },
                  ]}
                />

                <Select
                  label="Narrator Style"
                  value={tone}
                  onChange={setTone}
                  options={[
                    { value: "3b1b_intuitive", label: "Intuitive Teacher (First Principles)" },
                    { value: "staff_engineer", label: "Staff Engineer Deep Dive" },
                    { value: "executive_pitch", label: "Executive Technical Pitch" },
                  ]}
                />

                <Select
                  label="Voice Engine (TTS)"
                  value={ttsProvider}
                  onChange={setTtsProvider}
                  options={[
                    { value: "auto", label: "Auto Cascade (Studio → Free)" },
                    { value: "edge_tts", label: "Edge Neural ($0 Unlimited)" },
                    { value: "deepgram", label: "Deepgram Aura-2" },
                    { value: "elevenlabs", label: "ElevenLabs Studio" },
                  ]}
                />

                <label className="flex items-center gap-2 self-end pb-2 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={forceRefresh}
                    onChange={(e) => setForceRefresh(e.target.checked)}
                    className="h-4 w-4 accent-berry"
                  />
                  Bypass cache
                </label>
              </div>
            )}
          </form>
        </section>

        {/* Error */}
        {error && (
          <div className="mb-6 border border-danger bg-danger/10 px-4 py-3 text-sm text-danger">
            {error}
          </div>
        )}

        {/* Live SSE Pipeline Theater */}
        {steps.length > 0 && (
          <section className="mb-8 border-2 border-ink bg-card p-5 shadow-hard">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-berry">
                <Activity className="h-4 w-4" />
                Live Fireworks Ultra-Fast Pipeline
              </div>
              {isRunning && (
                <span className="inline-flex items-center gap-1.5 font-space text-xs text-berry">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Streaming…
                </span>
              )}
            </div>
            <div className="space-y-2">
              {steps.map((s, idx) => (
                <div
                  key={`${s.stage}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 border border-ink bg-paper px-3.5 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-leaf" />
                    <span className="font-medium text-ink">{s.label}</span>
                    {s.detail && (
                      <span className="font-space text-soft">
                        · {s.detail}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 font-space text-[11px]">
                    {s.tokPerSec !== undefined && (
                      <span className="bg-sun px-2 py-0.5 text-ink">
                        {s.tokPerSec} tok/s
                      </span>
                    )}
                    {s.elapsedMs !== undefined && (
                      <span className="text-soft">
                        {(s.elapsedMs / 1000).toFixed(2)}s
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Flagship Showcase Gallery (1-click instant playback + /v/[id] permalink) */}
        {recentProjects.length > 0 && (
          <section className="mb-8">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-soft">
                <Film className="h-3.5 w-3.5 text-berry" />
                Showcase Gallery ({recentProjects.length} ready to watch)
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {recentProjects.slice(0, 6).map((proj) => {
                const isActive = plan?.id === proj.id;
                return (
                  <div
                    key={proj.id}
                    className={`group flex flex-col justify-between gap-2 border p-4 transition ${
                      isActive
                        ? "border-ink bg-sun/40 shadow-hard-pink"
                        : "border-ink bg-card hover:shadow-hard"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => loadProjectById(proj.id)}
                      className="flex flex-col gap-1 text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-space text-xs font-semibold text-ink">
                          {proj.repo.owner}/{proj.repo.name}
                        </span>
                        <span className="font-space text-[11px] font-semibold text-berry">
                          {loadingProjectId === proj.id
                            ? "…"
                            : `${Math.round(proj.totalDurationSec)}s ▶`}
                        </span>
                      </div>
                      <span className="truncate font-display font-extrabold tracking-tight text-base text-berry">
                        {proj.repo.architecturePattern}
                      </span>
                    </button>

                    <div className="flex items-center justify-between border-t border-ink pt-2 font-space text-[10px] text-soft">
                      <span>
                        {proj.repo.language} · {proj.telemetry.overallTokPerSec}{" "}
                        tok/s
                      </span>
                      <Link
                        href={`/v/${encodeURIComponent(proj.id)}`}
                        className="inline-flex items-center gap-1 text-ink hover:text-berry"
                      >
                        /v/{proj.id.slice(-6)}
                        <ExternalLink className="h-2.5 w-2.5" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Active Cinema Studio Workspace */}
        {plan && (
          <div className="space-y-8">
            <CinemaPlayer plan={plan} onPlanChange={setPlan} />

            {/* Telemetry Summary Strip */}
            <section className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="border border-ink bg-card p-4">
                <div className="text-xs text-soft">
                  Fireworks Throughput
                </div>
                <div className="mt-1 font-space text-2xl font-semibold text-berry">
                  {plan.telemetry.overallTokPerSec}{" "}
                  <span className="text-xs">tok/s</span>
                </div>
                <div className="mt-1 truncate font-space text-[11px] text-soft">
                  {plan.telemetry.routedModels.join(", ")}
                </div>
              </div>
              <div className="border border-ink bg-card p-4">
                <div className="text-xs text-soft">Generation Time</div>
                <div className="mt-1 font-space text-2xl font-semibold text-leaf">
                  {(plan.telemetry.totalMs / 1000).toFixed(1)}s
                </div>
                <div className="mt-1 font-space text-[11px] text-soft">
                  {plan.telemetry.filesAnalyzed} / {plan.telemetry.totalTreeFiles}{" "}
                  files
                </div>
              </div>
              <div className="border border-ink bg-card p-4">
                <div className="text-xs text-soft">
                  Architecture Pattern
                </div>
                <div className="mt-1 truncate font-display font-extrabold text-lg text-berry">
                  {plan.repo.architecturePattern}
                </div>
                <div className="mt-1 font-space text-[11px] text-soft">
                  {plan.architecture.nodes.length} nodes ·{" "}
                  {plan.requestHops.length} request hops
                </div>
              </div>
              <div className="border border-ink bg-card p-4">
                <div className="text-xs text-soft">
                  Synced Audio Runtime
                </div>
                <div className="mt-1 font-space text-2xl font-semibold text-ink">
                  {Math.round(plan.totalDurationInFrames / plan.fps)}s
                </div>
                <div className="mt-1 truncate font-space text-[11px] text-soft">
                  {plan.audio
                    ? `${plan.audio.voiceName} · ${plan.audio.alignmentMethod}`
                    : `6 acts · ${plan.captions.length} captions`}
                </div>
              </div>
            </section>

            {/* Tabbed Technical Breakdown Drawer */}
            <section className="border-2 border-ink bg-card p-4 shadow-hard sm:p-6">
              <div className="mb-5 flex flex-wrap items-center gap-2 border-b border-ink pb-4">
                <button
                  type="button"
                  onClick={() => setActiveTab("storyboard")}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 font-space text-xs transition ${
                    activeTab === "storyboard"
                      ? "bg-sun text-ink border-2 border-ink"
                      : "border-2 border-transparent text-soft hover:border-ink hover:text-ink"
                  }`}
                >
                  <Cpu className="h-3.5 w-3.5" />
                  6-Act Storyboard &amp; Audio
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("code")}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 font-space text-xs transition ${
                    activeTab === "code"
                      ? "bg-sun text-ink border-2 border-ink"
                      : "border-2 border-transparent text-soft hover:border-ink hover:text-ink"
                  }`}
                >
                  <Code2 className="h-3.5 w-3.5" />
                  Verified Shiki Code ({plan.codeSpotlights.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("graph")}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 font-space text-xs transition ${
                    activeTab === "graph"
                      ? "bg-sun text-ink border-2 border-ink"
                      : "border-2 border-transparent text-soft hover:border-ink hover:text-ink"
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  Dagre Architecture Blueprint
                </button>
              </div>

              {activeTab === "storyboard" && (
                <div className="space-y-4">
                  {plan.acts.map((act, idx) => (
                    <div
                      key={act.id}
                      className="border border-ink bg-paper p-4"
                    >
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-display font-extrabold tracking-tight text-lg text-ink">
                          Act {idx + 1}: {act.title}{" "}
                          <span className="ml-2 font-space text-xs text-berry">
                            [{act.type}]
                          </span>
                        </h3>
                        <div className="flex items-center gap-3">
                          {act.audioUrl && (
                            <div className="flex items-center gap-2">
                              <Volume2 className="h-3.5 w-3.5 text-leaf" />
                              <audio
                                controls
                                preload="none"
                                src={act.audioUrl}
                                className="h-7 w-48"
                              />
                            </div>
                          )}
                          <span className="font-space text-xs text-soft">
                            {(act.durationInFrames / plan.fps).toFixed(1)}s ·{" "}
                            {act.beats.length} beats
                          </span>
                        </div>
                      </div>
                      <div className="space-y-2">
                        {act.beats.map((beat) => (
                          <div
                            key={beat.id}
                            className="border border-ink bg-card px-3.5 py-2.5 text-sm"
                          >
                            <div className="mb-1 flex items-center justify-between font-space text-[11px] text-soft">
                              <span className="text-berry">
                                {beat.action.kind}
                              </span>
                              <span>
                                cam:{beat.cameraTarget.mode} (
                                {beat.cameraTarget.zoom}x)
                              </span>
                            </div>
                            <p className="text-ink">{beat.narration}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {activeTab === "code" && (
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  {plan.codeSpotlights.map((spot) => (
                    <div
                      key={spot.id}
                      className="overflow-hidden border-2 border-ink bg-card"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-ink px-4 py-2.5 text-xs">
                        <span className="font-space text-berry">
                          {spot.filePath} · {spot.symbolName}
                        </span>
                        <span className="bg-sun px-2 py-0.5 font-space text-[11px] text-ink">
                          {spot.verificationMethod} (L{spot.highlightStart}–L
                          {spot.highlightEnd})
                        </span>
                      </div>
                      <div className="overflow-x-auto bg-ink p-3 font-space text-xs leading-5">
                        {spot.lines.map((line) => {
                          const active =
                            line.lineNumber >= spot.highlightStart &&
                            line.lineNumber <= spot.highlightEnd;
                          return (
                            <div
                              key={line.lineNumber}
                              className={`flex px-2 ${
                                active
                                  ? "border-l-2 border-sun bg-sun/15"
                                  : "opacity-45"
                              }`}
                            >
                              <span className="mr-3 w-8 select-none text-right text-paper/60">
                                {line.lineNumber}
                              </span>
                              <span className="whitespace-pre">
                                {line.tokens.map((tok, i) => (
                                  <span key={i} style={{ color: tok.color }}>
                                    {tok.content}
                                  </span>
                                ))}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                      <div className="border-t border-ink bg-card px-4 py-2.5 text-xs text-ink">
                        <Sparkles className="mr-1.5 inline h-3.5 w-3.5 text-berry" />
                        {spot.callout}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {activeTab === "graph" && (
                <div className="overflow-hidden border border-ink bg-paper">
                  <svg viewBox="0 0 1920 1080" className="h-auto w-full">
                    <defs>
                      <marker
                        id="arrowStatic"
                        viewBox="0 0 10 10"
                        refX="8"
                        refY="5"
                        markerWidth="6"
                        markerHeight="6"
                        orient="auto-start-reverse"
                      >
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="#2a1a2e" />
                      </marker>
                    </defs>
                    {plan.architecture.edges.map((edge, idx) => {
                      const pts = edge.points;
                      if (!pts || pts.length < 2) return null;
                      const d = pts
                        .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`)
                        .join(" ");
                      return (
                        <path
                          key={`${edge.id}-${idx}`}
                          d={d}
                          fill="none"
                          stroke="#2a1a2e"
                          strokeOpacity={0.75}
                          strokeWidth={3}
                          markerEnd="url(#arrowStatic)"
                        />
                      );
                    })}
                    {plan.architecture.nodes.map((node) => {
                      if (!node.layout) return null;
                      const layerIndex = plan.architecture.layers.findIndex(
                        (l) => l.id === node.layerId
                      );
                      const fill =
                        LAYER_FILLS[Math.max(0, layerIndex) % LAYER_FILLS.length];
                      const x = node.layout.x - node.layout.width / 2;
                      const y = node.layout.y - node.layout.height / 2;
                      return (
                        <g key={node.id}>
                          <rect
                            x={x}
                            y={y}
                            width={node.layout.width}
                            height={node.layout.height}
                            fill={fill}
                            stroke="#2a1a2e"
                            strokeWidth={3}
                          />
                          <text
                            x={node.layout.x}
                            y={node.layout.y - 8}
                            fill="#2a1a2e"
                            fontSize={22}
                            fontWeight={600}
                            textAnchor="middle"
                          >
                            {node.label}
                          </text>
                          <text
                            x={node.layout.x}
                            y={node.layout.y + 22}
                            fill="#2a1a2e"
                            fontSize={14}
                            textAnchor="middle"
                            fontFamily="monospace"
                          >
                            {node.filePath.split("/").slice(-2).join("/")}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
