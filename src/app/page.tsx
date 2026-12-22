"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Clock,
  Code2,
  Film,
  GitBranch,
  Layers,
  Play,
  Sparkles,
  Zap,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";

interface ProjectSummary {
  id: string;
  createdAt: string;
  mode: string;
  repo: {
    owner: string;
    name: string;
    architecturePattern: string;
    language: string;
  };
  telemetry: { overallTokPerSec: number };
  totalDurationSec: number;
}

const QUICK_REPOS = [
  "vllm-project/vllm",
  "fastapi/fastapi",
  "pmndrs/zustand",
];

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m > 0 ? `${m}m ${String(s).padStart(2, "0")}s` : `${s}s`;
}

export default function LandingPage() {
  const router = useRouter();
  const [repoUrl, setRepoUrl] = useState("");
  const [projects, setProjects] = useState<ProjectSummary[]>([]);

  useEffect(() => {
    fetch("/api/projects")
      .then((r) => (r.ok ? r.json() : { projects: [] }))
      .then((data: { projects?: ProjectSummary[] }) => {
        setProjects(data.projects ?? []);
      })
      .catch(() => {});
  }, []);

  function handleQuickStart(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = repoUrl.trim();
    if (!cleaned) {
      router.push("/create");
      return;
    }
    const normalized = cleaned.startsWith("http")
      ? cleaned
      : `https://github.com/${cleaned.replace(/^\/+/, "")}`;
    router.push(`/create?repo=${encodeURIComponent(normalized)}`);
  }

  const featured = projects[0] ?? null;

  return (
    <div className="min-h-screen text-ink">
      <Navbar />

      <main className="mx-auto max-w-6xl px-6">
        {/* Hero */}
        <section className="mx-auto max-w-3xl pb-16 pt-16 text-center sm:pt-20">
          <h1 className="font-display text-5xl font-extrabold leading-[1.06] tracking-[-0.03em] text-ink sm:text-6xl">
            Understand any GitHub repo in{" "}
            <span className="marker">one animated video.</span>
          </h1>

          <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-soft">
            Paste a public repository URL. We explain why it exists from first
            principles, animate its architecture and request flow, and walk
            through real verified code.
          </p>

          {/* Clean Quick-Start Input */}
          <form
            onSubmit={handleQuickStart}
            className="mx-auto mt-9 max-w-2xl rounded-2xl border-2 border-ink bg-card p-2.5 shadow-hard-lg"
          >
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <GitBranch className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-soft" />
                <input
                  type="text"
                  value={repoUrl}
                  onChange={(e) => setRepoUrl(e.target.value)}
                  placeholder="https://github.com/owner/repo"
                  className="w-full rounded-xl border-2 border-ink/20 bg-paper/60 py-3 pl-10 pr-4 font-space text-sm text-ink placeholder-soft/70 focus:border-ink focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 rounded-xl border-2 border-ink bg-sun px-6 py-3 font-space text-sm font-bold text-ink shadow-[3px_3px_0_#2a1a2e] transition hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-hard"
              >
                Create explainer
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </form>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs text-soft">
            <span className="font-space">Try:</span>
            {QUICK_REPOS.map((slug) => (
              <button
                key={slug}
                type="button"
                onClick={() =>
                  router.push(
                    `/create?repo=${encodeURIComponent(`https://github.com/${slug}`)}`
                  )
                }
                className="rounded-lg border-2 border-ink/20 bg-card px-2.5 py-1 font-space text-[11px] font-bold text-ink transition hover:border-ink hover:bg-sun"
              >
                {slug}
              </button>
            ))}
          </div>
        </section>

        {/* Featured Masterclass Card */}
        {featured && (
          <section className="pb-16">
            <div className="rounded-3xl border-2 border-ink bg-card p-7 shadow-hard-pink sm:p-10">
              <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-center">
                <div className="max-w-xl">
                  <div className="mb-2.5 inline-flex items-center gap-1.5 rounded-full border-2 border-ink bg-sun px-3 py-0.5 font-space text-[11px] font-bold uppercase tracking-wider text-ink">
                    <Sparkles className="h-3 w-3" />
                    Featured masterclass
                  </div>
                  <h2 className="font-display text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
                    {featured.repo.owner}/{featured.repo.name}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-soft">
                    {featured.repo.architecturePattern} — custom first-principles
                    lecture combining crisp 2D editorial diagrams, focused 3D
                    showcases, live request trace, and verified code walkthrough.
                  </p>
                  <div className="mt-5 flex flex-wrap items-center gap-2.5 font-space text-xs font-bold text-ink">
                    <span className="inline-flex items-center gap-1.5 rounded-lg border-2 border-ink/25 bg-paper px-3 py-1">
                      <Clock className="h-3.5 w-3.5 text-berry" />
                      {formatDuration(featured.totalDurationSec)}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-lg border-2 border-ink/25 bg-paper px-3 py-1">
                      <Zap className="h-3.5 w-3.5 text-berry" />
                      {featured.telemetry.overallTokPerSec} tok/s
                    </span>
                    <span className="rounded-lg border-2 border-ink/25 bg-paper px-3 py-1 text-soft">
                      {featured.repo.language}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    href={`/v/${featured.id}`}
                    className="inline-flex items-center gap-2.5 rounded-xl border-2 border-ink bg-pink px-6 py-3.5 font-space text-sm font-bold text-white shadow-hard transition hover:-translate-x-0.5 hover:-translate-y-0.5"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Watch masterclass
                  </Link>
                  <Link
                    href="/library"
                    className="inline-flex items-center gap-2 rounded-xl border-2 border-ink bg-paper px-5 py-3.5 font-space text-sm font-bold text-ink transition hover:bg-sun"
                  >
                    Browse library
                  </Link>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* How It Works — 3 Crisp Paper Cards */}
        <section className="border-t-2 border-ink/15 py-16">
          <div className="mb-10 flex items-end justify-between">
            <div>
              <div className="font-space text-xs font-bold uppercase tracking-widest text-berry">
                How it works
              </div>
              <h2 className="mt-1.5 font-display text-3xl font-extrabold tracking-tight text-ink">
                From raw codebase to visual clarity
              </h2>
            </div>
            <Link
              href="/create"
              className="hidden items-center gap-1.5 font-space text-xs font-bold text-berry hover:underline sm:inline-flex"
            >
              Start generating <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            <div className="rounded-2xl border-2 border-ink bg-card p-6 shadow-hard">
              <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl border-2 border-ink bg-sun text-ink">
                <Layers className="h-5 w-5" />
              </div>
              <h3 className="font-display text-xl font-bold text-ink">
                1. Grounded codebase map
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-soft">
                Scores core modules by import centrality and verifies every
                single file path and line range directly against GitHub source.
              </p>
            </div>

            <div className="rounded-2xl border-2 border-ink bg-card p-6 shadow-hard">
              <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl border-2 border-ink bg-[#ffb3db] text-ink">
                <Film className="h-5 w-5" />
              </div>
              <h3 className="font-display text-xl font-bold text-ink">
                2. Intelligent 2D + 3D cinema
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-soft">
                Switches cleanly between crystal-clear 2D diagrams, full-stage
                code walkthroughs, and purposeful 3D showcases with automated
                overlap checks.
              </p>
            </div>

            <div className="rounded-2xl border-2 border-ink bg-card p-6 shadow-hard">
              <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl border-2 border-ink bg-[#c9e0a5] text-ink">
                <Code2 className="h-5 w-5" />
              </div>
              <h3 className="font-display text-xl font-bold text-ink">
                3. Edit, share & export MP4
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-soft">
                Tweak any chapter’s narration in Director’s Cut, share a clean
                permalink, or export a standalone H.264 MP4 video.
              </p>
            </div>
          </div>
        </section>

        {/* Quick Library Strip */}
        {projects.length > 0 && (
          <section className="border-t-2 border-ink/15 py-16">
            <div className="mb-7 flex items-center justify-between">
              <h2 className="font-display text-2xl font-extrabold text-ink">
                Recent explainers
              </h2>
              <Link
                href="/library"
                className="inline-flex items-center gap-1.5 font-space text-xs font-bold text-berry hover:underline"
              >
                View all ({projects.length}) <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {projects.slice(0, 3).map((p) => (
                <Link
                  key={p.id}
                  href={`/v/${p.id}`}
                  className="group rounded-2xl border-2 border-ink bg-card p-5 shadow-hard transition hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-hard-pink"
                >
                  <div className="flex items-center justify-between font-space text-xs font-bold">
                    <span className="rounded-md border border-ink/30 bg-sun px-2 py-0.5 text-ink">
                      {p.repo.language}
                    </span>
                    <span className="text-soft">
                      {formatDuration(p.totalDurationSec)}
                    </span>
                  </div>
                  <div className="mt-3 font-display text-xl font-bold text-ink group-hover:text-berry">
                    {p.repo.owner}/{p.repo.name}
                  </div>
                  <div className="mt-1 truncate text-xs text-soft">
                    {p.repo.architecturePattern}
                  </div>
                  <div className="mt-4 inline-flex items-center gap-1.5 font-space text-xs font-bold text-ink group-hover:text-berry">
                    <Play className="h-3 w-3 fill-current" />
                    Watch video
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>

      <footer className="border-t-2 border-ink/15 py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 font-space text-xs text-soft sm:flex-row">
          <div className="flex items-center gap-3">
            <span className="font-display text-base font-extrabold text-ink">
              tldr<span className="text-pink">;</span>
            </span>
            <span className="text-ink/25">·</span>
            <span>
              Made by{" "}
              <a
                href="https://x.com/HarshitNay80531"
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-ink underline decoration-pink decoration-2 underline-offset-2 transition hover:text-berry"
              >
                Harshit
              </a>
            </span>
          </div>
          <div className="flex items-center gap-6 font-bold">
            <Link href="/create" className="hover:text-ink">
              Create
            </Link>
            <Link href="/library" className="hover:text-ink">
              Library
            </Link>
            <Link href="/login" className="hover:text-ink">
              Sign in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
