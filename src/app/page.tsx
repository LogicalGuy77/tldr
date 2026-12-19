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
  Zap,
} from "lucide-react";
import { CinemaPlayer } from "@/components/CinemaPlayer";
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

export default function HomePage() {
  const [repoUrl, setRepoUrl] = useState(SAMPLE_REPOS[0]);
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
      {/* Top SaaS Studio Navigation Bar */}
      <nav className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#050811]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#58C4DD]/50 bg-[#58C4DD]/15 font-mono text-sm font-bold text-[#58C4DD]">
              t;
            </div>
            <span className="font-serif text-2xl font-semibold tracking-tight text-white">
              tldr<span className="text-[#58C4DD]">;</span>
            </span>
            <span className="hidden rounded-full border border-[#F0AC5F]/35 bg-[#F0AC5F]/10 px-2.5 py-0.5 font-mono text-[11px] text-[#F0AC5F] sm:inline-flex">
              Visual Explainers for GitHub
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#58C4DD]/30 bg-[#58C4DD]/10 px-3 py-1 font-mono text-[11px] text-[#58C4DD]">
              <Zap className="h-3 w-3" />
              Fireworks Nexus · Open Models
            </span>
          </div>
        </div>
      </nav>

      <main className="mx-auto max-w-6xl px-6 py-8">
        {/* Hero + Glass URL Composer */}
        <section className="mb-8 text-center">
          <h1 className="mx-auto max-w-3xl font-serif text-4xl font-semibold tracking-tight text-white sm:text-5xl">
            Turn any GitHub repo into an{" "}
            <span className="bg-gradient-to-r from-[#58C4DD] via-[#FFFF00] to-[#83C167] bg-clip-text text-transparent">
              animated visual
            </span>{" "}
            explainer.
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-slate-300 sm:text-base">
            Paste a public GitHub URL to animate its living architecture diagram,
            trace a real request through the code, spotlight verified functions,
            and export a narrated 60fps video in seconds.
          </p>

          <form
            onSubmit={handleGenerate}
            className="mx-auto mt-6 max-w-4xl rounded-2xl border border-slate-800/90 bg-[#0b1120]/90 p-5 text-left shadow-2xl backdrop-blur"
          >
            <div className="flex flex-col gap-3 md:flex-row">
              <div className="relative flex-1">
                <GitBranch className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-slate-400" />
                <input
                  type="text"
                  value={repoUrl}
                  onChange={(e) => setRepoUrl(e.target.value)}
                  placeholder="https://github.com/owner/repo"
                  className="w-full rounded-xl border border-slate-700 bg-[#050811] py-3 pl-11 pr-4 font-mono text-sm text-white placeholder-slate-500 focus:border-[#58C4DD] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={isRunning}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#58C4DD] px-6 py-3 text-sm font-semibold text-[#050811] transition hover:bg-[#7ad2e6] disabled:opacity-50"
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
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <div className="flex flex-wrap items-center gap-1.5">
                <span>Try:</span>
                {SAMPLE_REPOS.map((url) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => setRepoUrl(url)}
                    className="rounded-md border border-slate-800 bg-slate-900/80 px-2.5 py-1 font-mono text-[11px] text-slate-300 transition hover:border-[#58C4DD]/50 hover:text-[#58C4DD]"
                  >
                    {url.replace("https://github.com/", "")}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowSettings((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#050811] px-2.5 py-1 font-mono text-[11px] text-slate-300 hover:border-slate-600 hover:text-white"
              >
                <SlidersHorizontal className="h-3 w-3 text-[#58C4DD]" />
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
              <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-800/80 pt-4 sm:grid-cols-5">
                <label className="flex flex-col gap-1 text-xs text-slate-400">
                  Fireworks Routing
                  <select
                    value={routingMode}
                    onChange={(e) =>
                      setRoutingMode(e.target.value as ModelRoutingMode)
                    }
                    className="rounded-lg border border-slate-700 bg-[#050811] px-2.5 py-2 text-xs text-white"
                  >
                    <option value="ultrafast_dual">
                      Ultra-Fast Dual (Kimi Pro + DeepSeek)
                    </option>
                    <option value="nexus_auto">Nexus Auto (Open Only)</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-xs text-slate-400">
                  Video Length
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value as VideoMode)}
                    className="rounded-lg border border-slate-700 bg-[#050811] px-2.5 py-2 text-xs text-white"
                  >
                    <option value="masterclass_10m">~10m Full Masterclass (7 Chapters)</option>
                    <option value="deep_5m">~5m Deep Lecture (7 Chapters)</option>
                    <option value="full_cinema">~3m Standard Explainer</option>
                    <option value="fast_60s">~90s Quick Overview</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-xs text-slate-400">
                  Narrator Style
                  <select
                    value={tone}
                    onChange={(e) => setTone(e.target.value as NarratorTone)}
                    className="rounded-lg border border-slate-700 bg-[#050811] px-2.5 py-2 text-xs text-white"
                  >
                    <option value="3b1b_intuitive">Intuitive Teacher (First Principles)</option>
                    <option value="staff_engineer">Staff Engineer Deep Dive</option>
                    <option value="executive_pitch">Executive Technical Pitch</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-xs text-slate-400">
                  Voice Engine (TTS)
                  <select
                    value={ttsProvider}
                    onChange={(e) =>
                      setTtsProvider(e.target.value as TtsProviderChoice)
                    }
                    className="rounded-lg border border-slate-700 bg-[#050811] px-2.5 py-2 text-xs text-white"
                  >
                    <option value="auto">Auto Cascade (Studio → Free)</option>
                    <option value="edge_tts">Edge Neural ($0 Unlimited)</option>
                    <option value="deepgram">Deepgram Aura-2</option>
                    <option value="elevenlabs">ElevenLabs Studio</option>
                  </select>
                </label>

                <label className="flex items-center gap-2 self-end pb-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={forceRefresh}
                    onChange={(e) => setForceRefresh(e.target.checked)}
                    className="rounded border-slate-600 bg-[#050811]"
                  />
                  Bypass cache
                </label>
              </div>
            )}
          </form>
        </section>

        {/* Error */}
        {error && (
          <div className="mb-6 rounded-xl border border-[#FC6255]/50 bg-[#FC6255]/10 px-4 py-3 text-sm text-[#FC6255]">
            {error}
          </div>
        )}

        {/* Live SSE Pipeline Theater */}
        {steps.length > 0 && (
          <section className="mb-8 rounded-2xl border border-[#58C4DD]/30 bg-[#0b1120]/90 p-5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#58C4DD]">
                <Activity className="h-4 w-4" />
                Live Fireworks Ultra-Fast Pipeline
              </div>
              {isRunning && (
                <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#F0AC5F]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Streaming…
                </span>
              )}
            </div>
            <div className="space-y-2">
              {steps.map((s, idx) => (
                <div
                  key={`${s.stage}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-[#050811]/70 px-3.5 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#83C167]" />
                    <span className="font-medium text-slate-100">{s.label}</span>
                    {s.detail && (
                      <span className="font-mono text-slate-400">
                        · {s.detail}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 font-mono text-[11px]">
                    {s.tokPerSec !== undefined && (
                      <span className="rounded bg-[#58C4DD]/15 px-2 py-0.5 text-[#58C4DD]">
                        {s.tokPerSec} tok/s
                      </span>
                    )}
                    {s.elapsedMs !== undefined && (
                      <span className="text-slate-400">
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
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <Film className="h-3.5 w-3.5 text-[#58C4DD]" />
                Showcase Gallery ({recentProjects.length} ready to watch)
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {recentProjects.slice(0, 6).map((proj) => {
                const isActive = plan?.id === proj.id;
                return (
                  <div
                    key={proj.id}
                    className={`group flex flex-col justify-between gap-2 rounded-xl border p-4 transition ${
                      isActive
                        ? "border-[#58C4DD] bg-[#58C4DD]/10 shadow-[0_0_28px_rgba(88,196,221,0.12)]"
                        : "border-slate-800 bg-[#0b1120]/80 hover:border-[#58C4DD]/50"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => loadProjectById(proj.id)}
                      className="flex flex-col gap-1 text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-mono text-xs font-semibold text-white">
                          {proj.repo.owner}/{proj.repo.name}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-[#58C4DD]">
                          {loadingProjectId === proj.id
                            ? "…"
                            : `${Math.round(proj.totalDurationSec)}s ▶`}
                        </span>
                      </div>
                      <span className="truncate font-serif text-base text-[#F0AC5F]">
                        {proj.repo.architecturePattern}
                      </span>
                    </button>

                    <div className="flex items-center justify-between border-t border-slate-800/70 pt-2 font-mono text-[10px] text-slate-400">
                      <span>
                        {proj.repo.language} · {proj.telemetry.overallTokPerSec}{" "}
                        tok/s
                      </span>
                      <Link
                        href={`/v/${encodeURIComponent(proj.id)}`}
                        className="inline-flex items-center gap-1 text-slate-300 hover:text-[#58C4DD]"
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
              <div className="rounded-xl border border-slate-800 bg-[#0b1120] p-4">
                <div className="text-xs text-slate-400">
                  Fireworks Throughput
                </div>
                <div className="mt-1 font-mono text-2xl font-semibold text-[#58C4DD]">
                  {plan.telemetry.overallTokPerSec}{" "}
                  <span className="text-xs">tok/s</span>
                </div>
                <div className="mt-1 truncate font-mono text-[11px] text-slate-400">
                  {plan.telemetry.routedModels.join(", ")}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#0b1120] p-4">
                <div className="text-xs text-slate-400">Generation Time</div>
                <div className="mt-1 font-mono text-2xl font-semibold text-[#83C167]">
                  {(plan.telemetry.totalMs / 1000).toFixed(1)}s
                </div>
                <div className="mt-1 font-mono text-[11px] text-slate-400">
                  {plan.telemetry.filesAnalyzed} / {plan.telemetry.totalTreeFiles}{" "}
                  files
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#0b1120] p-4">
                <div className="text-xs text-slate-400">
                  Architecture Pattern
                </div>
                <div className="mt-1 truncate font-serif text-lg font-medium text-[#F0AC5F]">
                  {plan.repo.architecturePattern}
                </div>
                <div className="mt-1 font-mono text-[11px] text-slate-400">
                  {plan.architecture.nodes.length} nodes ·{" "}
                  {plan.requestHops.length} request hops
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#0b1120] p-4">
                <div className="text-xs text-slate-400">
                  Synced Audio Runtime
                </div>
                <div className="mt-1 font-mono text-2xl font-semibold text-white">
                  {Math.round(plan.totalDurationInFrames / plan.fps)}s
                </div>
                <div className="mt-1 truncate font-mono text-[11px] text-slate-400">
                  {plan.audio
                    ? `${plan.audio.voiceName} · ${plan.audio.alignmentMethod}`
                    : `6 acts · ${plan.captions.length} captions`}
                </div>
              </div>
            </section>

            {/* Tabbed Technical Breakdown Drawer */}
            <section className="rounded-2xl border border-slate-800 bg-[#0b1120] p-6">
              <div className="mb-5 flex flex-wrap items-center gap-2 border-b border-slate-800 pb-4">
                <button
                  type="button"
                  onClick={() => setActiveTab("storyboard")}
                  className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 font-mono text-xs transition ${
                    activeTab === "storyboard"
                      ? "bg-[#58C4DD]/15 text-[#58C4DD] border border-[#58C4DD]/40"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <Cpu className="h-3.5 w-3.5" />
                  6-Act Storyboard &amp; Audio
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("code")}
                  className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 font-mono text-xs transition ${
                    activeTab === "code"
                      ? "bg-[#FFFF00]/15 text-[#FFFF00] border border-[#FFFF00]/40"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <Code2 className="h-3.5 w-3.5" />
                  Verified Shiki Code ({plan.codeSpotlights.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("graph")}
                  className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 font-mono text-xs transition ${
                    activeTab === "graph"
                      ? "bg-[#83C167]/15 text-[#83C167] border border-[#83C167]/40"
                      : "text-slate-400 hover:text-white"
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
                      className="rounded-xl border border-slate-800 bg-[#050811]/80 p-4"
                    >
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-serif text-lg text-white">
                          Act {idx + 1}: {act.title}{" "}
                          <span className="ml-2 font-mono text-xs text-[#58C4DD]">
                            [{act.type}]
                          </span>
                        </h3>
                        <div className="flex items-center gap-3">
                          {act.audioUrl && (
                            <div className="flex items-center gap-2">
                              <Volume2 className="h-3.5 w-3.5 text-[#83C167]" />
                              <audio
                                controls
                                preload="none"
                                src={act.audioUrl}
                                className="h-7 w-48"
                              />
                            </div>
                          )}
                          <span className="font-mono text-xs text-slate-400">
                            {(act.durationInFrames / plan.fps).toFixed(1)}s ·{" "}
                            {act.beats.length} beats
                          </span>
                        </div>
                      </div>
                      <div className="space-y-2">
                        {act.beats.map((beat) => (
                          <div
                            key={beat.id}
                            className="rounded-lg border border-slate-800/70 bg-[#0b1120]/70 px-3.5 py-2.5 text-sm"
                          >
                            <div className="mb-1 flex items-center justify-between font-mono text-[11px] text-slate-400">
                              <span className="text-[#F0AC5F]">
                                {beat.action.kind}
                              </span>
                              <span>
                                cam:{beat.cameraTarget.mode} (
                                {beat.cameraTarget.zoom}x)
                              </span>
                            </div>
                            <p className="text-slate-200">{beat.narration}</p>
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
                      className="overflow-hidden rounded-xl border border-slate-800 bg-[#050811]"
                    >
                      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5 text-xs">
                        <span className="font-mono text-[#58C4DD]">
                          {spot.filePath} · {spot.symbolName}
                        </span>
                        <span className="rounded bg-[#83C167]/15 px-2 py-0.5 font-mono text-[11px] text-[#83C167]">
                          {spot.verificationMethod} (L{spot.highlightStart}–L
                          {spot.highlightEnd})
                        </span>
                      </div>
                      <div className="overflow-x-auto p-3 font-mono text-xs leading-5">
                        {spot.lines.map((line) => {
                          const active =
                            line.lineNumber >= spot.highlightStart &&
                            line.lineNumber <= spot.highlightEnd;
                          return (
                            <div
                              key={line.lineNumber}
                              className={`flex px-2 ${
                                active
                                  ? "border-l-2 border-[#FFFF00] bg-[#FFFF00]/10"
                                  : "opacity-45"
                              }`}
                            >
                              <span className="mr-3 w-8 select-none text-right text-slate-500">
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
                      <div className="border-t border-slate-800 bg-[#0b1120]/70 px-4 py-2.5 text-xs text-slate-300">
                        <Sparkles className="mr-1.5 inline h-3.5 w-3.5 text-[#FFFF00]" />
                        {spot.callout}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {activeTab === "graph" && (
                <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#050811]">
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
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="#58C4DD" />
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
                          stroke="#58C4DD"
                          strokeOpacity={0.65}
                          strokeWidth={3}
                          markerEnd="url(#arrowStatic)"
                        />
                      );
                    })}
                    {plan.architecture.nodes.map((node) => {
                      if (!node.layout) return null;
                      const layer = plan.architecture.layers.find(
                        (l) => l.id === node.layerId
                      );
                      const stroke = layer?.color || "#58C4DD";
                      const x = node.layout.x - node.layout.width / 2;
                      const y = node.layout.y - node.layout.height / 2;
                      return (
                        <g key={node.id}>
                          <rect
                            x={x}
                            y={y}
                            width={node.layout.width}
                            height={node.layout.height}
                            rx={14}
                            fill="#0b1120"
                            stroke={stroke}
                            strokeWidth={3}
                          />
                          <text
                            x={node.layout.x}
                            y={node.layout.y - 8}
                            fill="#ffffff"
                            fontSize={22}
                            fontWeight={600}
                            textAnchor="middle"
                          >
                            {node.label}
                          </text>
                          <text
                            x={node.layout.x}
                            y={node.layout.y + 22}
                            fill={stroke}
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
