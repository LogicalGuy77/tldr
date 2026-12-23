"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Loader2, LogIn, LogOut, Plus } from "lucide-react";
import { TldrLogo } from "./TldrLogo";

interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: "member" | "guest";
}

interface ActiveJobBrief {
  id: string;
  status: "queued" | "running" | "complete" | "error";
  repo_url: string;
}

export const Navbar: React.FC = () => {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [activeJobs, setActiveJobs] = useState<ActiveJobBrief[]>([]);

  useEffect(() => {
    let active = true;
    fetch("/api/auth")
      .then((r) => (r.ok ? r.json() : { user: null }))
      .then((data: { user?: SessionUser | null }) => {
        if (active) {
          setUser(data.user ?? null);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [pathname]);

  // Lightweight live queue indicator across all pages
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const checkJobs = async () => {
      try {
        const res = await fetch("/api/jobs", { cache: "no-store" });
        if (res.ok && !cancelled) {
          const data = (await res.json()) as { jobs?: ActiveJobBrief[] };
          const live = (data.jobs ?? []).filter(
            (j) => j.status === "running" || j.status === "queued"
          );
          setActiveJobs(live);
          // Poll every 4s while jobs are active, every 15s when idle
          timer = setTimeout(checkJobs, live.length > 0 ? 4000 : 15000);
          return;
        }
      } catch {
        // ignore transient errors
      }
      if (!cancelled) {
        timer = setTimeout(checkJobs, 12000);
      }
    };

    void checkJobs();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [pathname]);

  async function handleSignOut() {
    await fetch("/api/auth", { method: "DELETE" });
    setUser(null);
    router.refresh();
  }

  const navItems = [
    { href: "/", label: "Overview" },
    { href: "/create", label: "Create" },
    { href: "/library", label: "Library" },
  ];

  return (
    <header className="sticky top-0 z-40 border-b-2 border-ink bg-paper/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        {/* Left: Saylee's TldrLogo wordmark */}
        <Link href="/" className="inline-flex items-center">
          <TldrLogo />
        </Link>

        {/* Center: Clean 3-link Navigation */}
        <nav className="hidden items-center gap-1.5 md:flex">
          {navItems.map((item) => {
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-lg px-3.5 py-1.5 font-space text-xs font-bold uppercase tracking-wider transition ${
                  isActive
                    ? "border-2 border-ink bg-sun text-ink shadow-[2px_2px_0_#2a1a2e]"
                    : "border-2 border-transparent text-soft hover:border-ink/25 hover:bg-card hover:text-ink"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Right: Live Queue Pill + Auth + Create CTA */}
        <div className="flex items-center gap-2.5">
          {activeJobs.length > 0 && (
            <Link
              href={`/create?job=${encodeURIComponent(activeJobs[0].id)}`}
              className="inline-flex items-center gap-1.5 rounded-full border-2 border-ink bg-pink/15 px-3 py-1 font-space text-[11px] font-bold text-berry transition hover:bg-sun hover:text-ink"
              title="View active background video generation queue"
            >
              <Loader2 className="h-3 w-3 animate-spin" />
              <span>
                {activeJobs.length === 1
                  ? "1 generating"
                  : `${activeJobs.length} in queue`}
              </span>
            </Link>
          )}

          {loaded && user ? (
            <div className="flex items-center gap-2">
              <div className="hidden items-center gap-2 rounded-full border-2 border-ink bg-card py-1 pl-1.5 pr-3 sm:flex">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-pink font-space text-[11px] font-bold text-white">
                  {user.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="max-w-[110px] truncate font-space text-xs font-bold text-ink">
                  {user.name}
                </span>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                title="Sign out"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border-2 border-ink bg-card text-ink transition hover:bg-sun"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <Link
              href={`/login?next=${encodeURIComponent(pathname || "/create")}`}
              className="inline-flex items-center gap-1.5 rounded-lg border-2 border-ink bg-card px-3.5 py-1.5 font-space text-xs font-bold text-ink transition hover:bg-paper"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign in
            </Link>
          )}

          <Link
            href="/create"
            className="inline-flex items-center gap-1.5 rounded-lg border-2 border-ink bg-sun px-3.5 py-1.5 font-space text-xs font-bold text-ink shadow-[3px_3px_0_#2a1a2e] transition hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-hard"
          >
            <Plus className="h-3.5 w-3.5" />
            New video
          </Link>
        </div>
      </div>
    </header>
  );
};
