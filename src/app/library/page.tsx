"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Clock, Film, Play, Plus, Search, Trash2, Zap } from "lucide-react";
import { Navbar } from "@/components/Navbar";

interface LibraryProject {
  id: string;
  createdAt: string;
  mode: string;
  tone: string;
  repo: {
    owner: string;
    name: string;
    architecturePattern: string;
    language: string;
  };
  telemetry: { overallTokPerSec: number };
  totalDurationSec: number;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m > 0 ? `${m}m ${String(s).padStart(2, "0")}s` : `${s}s`;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    });
  } catch {
    return "";
  }
}

export default function LibraryPage() {
  const [projects, setProjects] = useState<LibraryProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [isMember, setIsMember] = useState(false);

  async function loadProjects() {
    try {
      const [projRes, authRes] = await Promise.all([
        fetch("/api/projects"),
        fetch("/api/auth"),
      ]);
      if (projRes.ok) {
        const data = (await projRes.json()) as { projects?: LibraryProject[] };
        setProjects(data.projects ?? []);
      }
      if (authRes.ok) {
        const authData = (await authRes.json()) as {
          user?: { role?: string } | null;
        };
        setIsMember(authData.user?.role === "member");
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadProjects();
  }, []);

  async function handleDelete(e: React.MouseEvent, id: string) {
    e.preventDefault();
    e.stopPropagation();
    setDeletingId(id);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setProjects((prev) => prev.filter((p) => p.id !== id));
      }
    } finally {
      setDeletingId(null);
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter((p) =>
      `${p.repo.owner}/${p.repo.name} ${p.repo.architecturePattern} ${p.repo.language}`
        .toLowerCase()
        .includes(q)
    );
  }, [projects, query]);

  return (
    <div className="min-h-screen text-ink">
      <Navbar />

      <main className="mx-auto max-w-6xl px-6 py-12">
        {/* Header + Search */}
        <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div className="mb-1.5 font-space text-xs font-bold uppercase tracking-widest text-berry">
              Library
            </div>
            <h1 className="font-display text-4xl font-extrabold tracking-tight text-ink">
              Generated explainers
            </h1>
            <p className="mt-1.5 text-sm text-soft">
              Instant playback for every cached repository video.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-soft" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search repos…"
                className="w-full rounded-xl border-2 border-ink/25 bg-card py-2 pl-9 pr-3 font-space text-xs text-ink placeholder-soft/70 focus:border-ink focus:bg-white focus:outline-none"
              />
            </div>

            <Link
              href="/create"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border-2 border-ink bg-sun px-4 py-2 font-space text-xs font-bold text-ink shadow-[3px_3px_0_#2a1a2e] transition hover:-translate-x-0.5 hover:-translate-y-0.5"
            >
              <Plus className="h-3.5 w-3.5" />
              New video
            </Link>
          </div>
        </div>

        {/* Grid */}
        {loading ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-48 animate-pulse rounded-2xl border-2 border-ink/15 bg-card/70"
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-3xl border-2 border-ink bg-card p-14 text-center shadow-hard">
            <Film className="mx-auto mb-3 h-8 w-8 text-soft" />
            <h2 className="font-display text-2xl font-extrabold text-ink">
              {projects.length === 0 ? "No videos yet" : "No matching videos"}
            </h2>
            <p className="mt-1.5 text-sm text-soft">
              {projects.length === 0
                ? "Paste any public GitHub URL to generate your first animated architectural explainer."
                : "Try a different search query or generate a new repository explainer."}
            </p>
            <Link
              href="/create"
              className="mt-6 inline-flex items-center gap-2 rounded-xl border-2 border-ink bg-sun px-5 py-2.5 font-space text-sm font-bold text-ink shadow-hard"
            >
              <Plus className="h-4 w-4" />
              Create explainer
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((p) => (
              <Link
                key={p.id}
                href={`/v/${p.id}`}
                className="group relative flex flex-col justify-between rounded-2xl border-2 border-ink bg-card p-5 shadow-hard transition hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-hard-pink"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="rounded-md border border-ink/30 bg-sun px-2.5 py-0.5 font-space text-[11px] font-bold text-ink">
                      {p.repo.language}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-space text-[11px] text-soft">
                        {formatDate(p.createdAt)}
                      </span>
                      {isMember && (
                        <button
                          type="button"
                          onClick={(e) => void handleDelete(e, p.id)}
                          disabled={deletingId === p.id}
                          title="Delete video"
                          className="rounded-lg p-1 text-soft opacity-0 transition hover:bg-danger/10 hover:text-danger group-hover:opacity-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <h2 className="mt-4 font-display text-2xl font-extrabold text-ink group-hover:text-berry">
                    {p.repo.owner}/{p.repo.name}
                  </h2>
                  <p className="mt-1 line-clamp-2 text-xs text-soft">
                    {p.repo.architecturePattern}
                  </p>
                </div>

                <div className="mt-6 flex items-center justify-between border-t-2 border-ink/10 pt-3.5 font-space text-[11px] font-bold text-soft">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1 text-ink">
                      <Clock className="h-3 w-3 text-berry" />
                      {formatDuration(p.totalDurationSec)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Zap className="h-3 w-3 text-berry" />
                      {p.telemetry.overallTokPerSec} tok/s
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-ink group-hover:text-berry">
                    <Play className="h-3 w-3 fill-current" />
                    Watch
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
