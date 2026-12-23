"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GitBranch,
  Loader2,
  Play,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Select } from "@/components/Select";
import type {
  ModelRoutingMode,
  NarratorTone,
  TtsProviderChoice,
  VideoMode,
} from "@/lib/schema";

interface ProgressStep {
  stage: string;
  label: string;
  detail?: string;
  model?: string;
  tokPerSec?: number;
  elapsedMs?: number;
}

interface QueueJobItem {
  id: string;
  status: "queued" | "running" | "complete" | "error";
  repo_url: string;
  mode: string;
  project_id: string | null;
  error: string | null;
  queuePosition?: number;
  steps: ProgressStep[];
  created_at: string;
  updated_at: string;
}

function repoSlug(url: string): string {
  return url
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/\/+$/, "");
}

const MODE_OPTIONS: Array<{
  id: VideoMode;
  title: string;
  duration: string;
  desc: string;
  badge?: string;
}> = [
  {
    id: "masterclass_10m",
    title: "Masterclass",
    duration: "~8–10 min",
    desc: "Custom repo-tailored chapters intelligently blending crisp 2D motion diagrams, focused 3D showcases, and full-stage code walkthroughs.",
    badge: "Recommended",
  },
  {
    id: "deep_5m",
    title: "Deep Dive",
    duration: "~5 min",
    desc: "Focused 6-chapter hybrid 2D + 3D architectural breakdown with crisp narration pacing.",
  },
  {
    id: "fast_60s",
    title: "Quick Brief",
    duration: "~90 sec",
    desc: "Fast 5-chapter visual overview switching cleanly between 2D diagrams, 3D intuition, and real code.",
  },
];

const TONE_OPTIONS: Array<{ id: NarratorTone; label: string }> = [
  { id: "3b1b_intuitive", label: "Intuitive teacher" },
  { id: "staff_engineer", label: "Staff engineer" },
  { id: "executive_pitch", label: "Executive brief" },
];

const SAMPLE_REPOS = [
  "https://github.com/vllm-project/vllm",
  "https://github.com/fastapi/fastapi",
  "https://github.com/pmndrs/zustand",
  "https://github.com/expressjs/express",
];

function CreateStudioContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [repoUrl, setRepoUrl] = useState(searchParams.get("repo") || "");
  const [mode, setMode] = useState<VideoMode>("masterclass_10m");
  const [tone, setTone] = useState<NarratorTone>("3b1b_intuitive");
  const [routingMode, setRoutingMode] =
    useState<ModelRoutingMode>("ultrafast_dual");
  const [ttsProvider, setTtsProvider] = useState<TtsProviderChoice>("auto");
  const [forceRefresh, setForceRefresh] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [activeJobId, setActiveJobId] = useState<string | null>(
    searchParams.get("job")
  );
  const [recentJobs, setRecentJobs] = useState<QueueJobItem[]>([]);
  const [steps, setSteps] = useState<ProgressStep[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [completedProjectId, setCompletedProjectId] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/auth")
      .then((r) => (r.ok ? r.json() : { user: null }))
      .then((data: { user?: { role?: string } | null }) => {
        if (!active) return;
        if (!data.user || data.user.role !== "member") {
          const qs = searchParams.toString();
          const nextPath = qs ? `/create?${qs}` : "/create";
          router.replace(`/login?next=${encodeURIComponent(nextPath)}`);
          return;
        }
        setAuthChecked(true);
      })
      .catch(() => {
        if (active) {
          router.replace("/login?next=%2Fcreate");
        }
      });
    return () => {
      active = false;
    };
  }, [router, searchParams]);

  useEffect(() => {
    const qRepo = searchParams.get("repo");
    if (qRepo) setRepoUrl(qRepo);
    const qJob = searchParams.get("job");
    if (qJob && qJob !== activeJobId) setActiveJobId(qJob);
  }, [searchParams, activeJobId]);

  // Keep the studio's background queue list synced so navigating away & returning ALWAYS shows active/queued jobs!
  useEffect(() => {
    if (!authChecked) return;
    let cancelled = false;

    const refreshQueue = async () => {
      try {
        const res = await fetch("/api/jobs", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { jobs?: QueueJobItem[] };
        const list = data.jobs ?? [];
        setRecentJobs(list);
        // If user came back to bare /create while a job is running/queued, auto-attach to it!
        if (!activeJobId && !searchParams.get("job")) {
          const live = list.find(
            (j) => j.status === "running" || j.status === "queued"
          );
          if (live) {
            setActiveJobId(live.id);
          }
        }
      } catch {
        // ignore transient errors
      }
    };

    void refreshQueue();
    const timer = setInterval(() => void refreshQueue(), 4000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [authChecked, activeJobId, searchParams]);

  // Resilient polling loop: reconnects cleanly across refreshes and transient Wi-Fi blips
  useEffect(() => {
    if (!activeJobId) return;
    let cancelled = false;
    setIsRunning(true);
    setError(null);

    const poll = async () => {
      let sawActiveState = false;
      while (!cancelled) {
        try {
          const res = await fetch(`/api/jobs/${encodeURIComponent(activeJobId)}`, {
            cache: "no-store",
          });
          if (res.status === 404) {
            if (!cancelled) {
              setIsRunning(false);
              setError("This generation job was not found or expired.");
            }
            return;
          }
          if (res.ok) {
            const data = (await res.json()) as {
              job: {
                status: "queued" | "running" | "complete" | "error";
                steps: ProgressStep[];
                project_id: string | null;
                error: string | null;
                repo_url?: string;
              };
            };
            if (cancelled) return;
            const job = data.job;
            if (job.status === "running" || job.status === "queued") {
              sawActiveState = true;
            }
            if (job.repo_url) setRepoUrl(job.repo_url);
            setSteps(job.steps ?? []);

            if (job.status === "complete" && job.project_id) {
              setCompletedProjectId(job.project_id);
              setIsRunning(false);
              if (sawActiveState) {
                router.push(`/v/${job.project_id}`);
              }
              return;
            }
            if (job.status === "error") {
              setError(job.error || "Video generation failed.");
              setIsRunning(false);
              return;
            }
          }
        } catch {
          // Transient network blip — keep polling automatically instead of aborting!
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
    };

    void poll();
    return () => {
      cancelled = true;
    };
  }, [activeJobId, router]);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (!repoUrl.trim() || isSubmitting) return;

    setIsSubmitting(true);
    setError(null);
    setCompletedProjectId(null);

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repoUrl: repoUrl.trim(),
          mode,
          tone,
          routingMode,
          ttsProvider,
          forceRefresh,
          async: true,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        jobId?: string;
        job?: QueueJobItem;
        error?: string;
      };
      if (!res.ok || !data.jobId) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }

      if (data.job) {
        setRecentJobs((prev) => [
          data.job!,
          ...prev.filter((j) => j.id !== data.job!.id),
        ]);
      }
      setSteps(data.job?.steps ?? []);
      setActiveJobId(data.jobId);
      setIsRunning(true);
      router.replace(`/create?job=${encodeURIComponent(data.jobId)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start video job");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!authChecked) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-4xl items-center justify-center px-6 py-12">
        <div className="inline-flex items-center gap-2.5 rounded-2xl border-2 border-ink bg-card px-5 py-3 font-space text-xs font-bold text-ink shadow-hard">
          <Loader2 className="h-4 w-4 animate-spin text-berry" />
          Checking studio session…
        </div>
      </main>
    );
  }

  const activeQueueCount = recentJobs.filter(
    (j) => j.status === "running" || j.status === "queued"
  ).length;
  const isQueueFull = activeQueueCount >= 5;

  return (
    <main className="mx-auto max-w-4xl px-6 py-12">
      <div className="mb-8">
        <div className="mb-2 inline-flex items-center gap-1.5 font-space text-xs font-bold uppercase tracking-widest text-berry">
          <Sparkles className="h-3.5 w-3.5" />
          Director studio
        </div>
        <h1 className="font-display text-4xl font-extrabold tracking-tight text-ink">
          Create a repository <span className="marker">explainer</span>
        </h1>
        <p className="mt-2 text-sm text-soft">
          Choose a public GitHub repository and pacing style. We map the
          codebase, intelligently switch between crisp 2D editorial diagrams and
          focused 3D showcases with automated overlap checks, and sync studio
          narration.
        </p>
      </div>

      <form
        onSubmit={handleGenerate}
        className="space-y-7 rounded-3xl border-2 border-ink bg-card p-6 shadow-hard-lg sm:p-8"
      >
        {/* 1. Repository URL */}
        <div>
          <label className="mb-2 block font-space text-xs font-bold uppercase tracking-wider text-ink">
            1. GitHub repository URL
          </label>
          <div className="relative">
            <GitBranch className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-soft" />
            <input
              type="text"
              required
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
              placeholder="https://github.com/owner/repo"
              className="w-full rounded-xl border-2 border-ink/25 bg-paper/60 py-3.5 pl-11 pr-4 font-space text-sm text-ink placeholder-soft/70 focus:border-ink focus:bg-white focus:outline-none"
            />
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="font-space text-xs text-soft">Examples:</span>
            {SAMPLE_REPOS.map((url) => (
              <button
                key={url}
                type="button"
                onClick={() => setRepoUrl(url)}
                className={`rounded-lg border-2 px-2.5 py-1 font-space text-[11px] font-bold transition ${
                  repoUrl === url
                    ? "border-ink bg-sun text-ink"
                    : "border-ink/20 bg-paper/70 text-soft hover:border-ink hover:text-ink"
                }`}
              >
                {url.replace("https://github.com/", "")}
              </button>
            ))}
          </div>
        </div>

        {/* 2. Format & Depth Cards */}
        <div>
          <label className="mb-2.5 block font-space text-xs font-bold uppercase tracking-wider text-ink">
            2. Video format
          </label>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            {MODE_OPTIONS.map((opt) => {
              const selected = mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMode(opt.id)}
                  className={`rounded-2xl border-2 p-4 text-left transition ${
                    selected
                      ? "border-ink bg-sun/50 shadow-hard"
                      : "border-ink/20 bg-paper/50 hover:border-ink hover:bg-paper"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-lg font-extrabold text-ink">
                      {opt.title}
                    </span>
                    <span className="font-space text-[11px] font-bold text-berry">
                      {opt.duration}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-soft">
                    {opt.desc}
                  </p>
                  {opt.badge && (
                    <span className="mt-2.5 inline-block rounded-full border border-ink bg-pink px-2.5 py-0.5 font-space text-[10px] font-bold text-white">
                      {opt.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Narrator Tone */}
        <div>
          <label className="mb-2.5 block font-space text-xs font-bold uppercase tracking-wider text-ink">
            3. Narrator tone
          </label>
          <div className="flex flex-wrap gap-2">
            {TONE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTone(opt.id)}
                className={`rounded-xl border-2 px-4 py-2 font-space text-xs font-bold transition ${
                  tone === opt.id
                    ? "border-ink bg-ink text-card shadow-[2px_2px_0_#ff48b0]"
                    : "border-ink/25 bg-paper/60 text-ink hover:border-ink hover:bg-paper"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Collapsible Advanced Settings using Saylee's Select */}
        <div className="border-t-2 border-ink/10 pt-4">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-1.5 font-space text-xs font-bold text-soft transition hover:text-ink"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-berry" />
            Advanced engine settings
            {showAdvanced ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>

          {showAdvanced && (
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Select<ModelRoutingMode>
                label="Fireworks routing"
                value={routingMode}
                onChange={setRoutingMode}
                options={[
                  {
                    value: "ultrafast_dual",
                    label: "Ultra-Fast Dual (Kimi + DeepSeek)",
                  },
                  { value: "nexus_auto", label: "Nexus Auto (Open Only)" },
                ]}
              />

              <Select<TtsProviderChoice>
                label="Voice engine (TTS)"
                value={ttsProvider}
                onChange={setTtsProvider}
                options={[
                  { value: "auto", label: "Auto (Deepgram Aura-2)" },
                  { value: "edge_tts", label: "Edge Neural (Local fallback)" },
                  { value: "deepgram", label: "Deepgram Aura-2" },
                  { value: "elevenlabs", label: "ElevenLabs Studio" },
                ]}
              />

              <label className="flex items-center gap-2.5 self-end pb-2.5 font-space text-xs font-bold text-ink">
                <input
                  type="checkbox"
                  checked={forceRefresh}
                  onChange={(e) => setForceRefresh(e.target.checked)}
                  className="h-4 w-4 rounded border-2 border-ink accent-pink"
                />
                Bypass cache
              </label>
            </div>
          )}
        </div>

        {/* Submit Row */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
          <p className="font-space text-[11px] text-soft">
            {isQueueFull
              ? "Queue is full (5/5 active). Wait for one video to finish before adding another."
              : `Runs in the background (${activeQueueCount}/5 queue slots used) — browse Library freely.`}
          </p>
          <button
            type="submit"
            disabled={isSubmitting || isQueueFull}
            className="inline-flex items-center gap-2 rounded-xl border-2 border-ink bg-sun px-7 py-3.5 font-space text-sm font-bold text-ink shadow-hard transition hover:-translate-x-0.5 hover:-translate-y-0.5 disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Adding to queue…
              </>
            ) : isQueueFull ? (
              <>Queue full (5/5)</>
            ) : isRunning ? (
              <>
                <Play className="h-4 w-4 fill-current" />
                Queue another video
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" />
                Generate video
              </>
            )}
          </button>
        </div>
      </form>

      {/* Active & Recent Background Queue */}
      {recentJobs.length > 0 && (
        <section className="mt-6 rounded-3xl border-2 border-ink bg-card p-5 shadow-hard">
          <div className="mb-3 flex items-center justify-between">
            <span className="font-space text-xs font-bold uppercase tracking-wider text-berry">
              Background queue &amp; recent jobs
            </span>
            <span className="font-space text-[11px] text-soft">
              FIFO single-worker queue (OOM-safe)
            </span>
          </div>
          <div className="space-y-2">
            {recentJobs.slice(0, 6).map((j) => {
              const selected = j.id === activeJobId;
              const lastStep =
                j.steps && j.steps.length > 0
                  ? j.steps[j.steps.length - 1]
                  : null;
              return (
                <div
                  key={j.id}
                  onClick={() => {
                    setActiveJobId(j.id);
                    router.replace(`/create?job=${encodeURIComponent(j.id)}`);
                  }}
                  className={`flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded-xl border-2 px-4 py-2.5 text-xs transition ${
                    selected
                      ? "border-ink bg-sun/40"
                      : "border-ink/15 bg-paper/60 hover:border-ink/50"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-display text-sm font-extrabold text-ink">
                        {repoSlug(j.repo_url)}
                      </span>
                      <span
                        className={`rounded-md border border-ink/25 px-2 py-0.5 font-space text-[10px] font-bold uppercase ${
                          j.status === "running"
                            ? "bg-pink text-white"
                            : j.status === "queued"
                            ? "bg-sun text-ink"
                            : j.status === "complete"
                            ? "bg-[#c9e0a5] text-ink"
                            : "bg-danger/15 text-danger"
                        }`}
                      >
                        {j.status === "queued"
                          ? `Queued #${j.queuePosition ?? 1}`
                          : j.status}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate font-space text-[11px] text-soft">
                      {j.status === "error"
                        ? j.error || "Failed"
                        : lastStep?.label || "Waiting in queue…"}
                    </div>
                  </div>
                  {j.status === "complete" && j.project_id ? (
                    <Link
                      href={`/v/${j.project_id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 rounded-lg border-2 border-ink bg-pink px-3 py-1 font-space text-[11px] font-bold text-white"
                    >
                      Watch
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Error Banner */}
      {error && (
        <div className="mt-6 rounded-2xl border-2 border-danger bg-danger/10 px-5 py-4 text-sm font-medium text-danger">
          {error}
        </div>
      )}

      {/* Live Generation Progress */}
      {steps.length > 0 && (
        <section className="mt-6 rounded-3xl border-2 border-ink bg-card p-6 shadow-hard">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2 font-space text-xs font-bold uppercase tracking-wider text-berry">
              <Activity className="h-4 w-4" />
              Live production pipeline
            </div>
            {isRunning && (
              <span className="inline-flex items-center gap-1.5 font-space text-xs font-bold text-soft">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-berry" />
                Running…
              </span>
            )}
          </div>

          <div className="space-y-2.5">
            {steps.map((s, idx) => (
              <div
                key={`${s.stage}-${idx}`}
                className="flex flex-wrap items-start justify-between gap-2 rounded-xl border-2 border-ink/15 bg-paper/60 px-4 py-3 text-xs"
              >
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-leaf" />
                  <div>
                    <div className="font-bold text-ink">{s.label}</div>
                    {s.detail && (
                      <div className="mt-0.5 font-space text-[11px] text-soft">
                        {s.detail}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3 font-space text-[11px] font-bold text-soft">
                  {s.tokPerSec ? (
                    <span className="text-berry">{s.tokPerSec} tok/s</span>
                  ) : null}
                  {s.elapsedMs ? (
                    <span>{(s.elapsedMs / 1000).toFixed(1)}s</span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          {completedProjectId && (
            <div className="mt-5 flex justify-end">
              <Link
                href={`/v/${completedProjectId}`}
                className="inline-flex items-center gap-2 rounded-xl border-2 border-ink bg-pink px-5 py-2.5 font-space text-sm font-bold text-white shadow-hard"
              >
                Open cinema player
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          )}
        </section>
      )}
    </main>
  );
}

export default function CreatePage() {
  return (
    <div className="min-h-screen text-ink">
      <Navbar />
      <Suspense fallback={null}>
        <CreateStudioContent />
      </Suspense>
    </div>
  );
}
