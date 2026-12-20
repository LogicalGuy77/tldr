"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Loader2, Mail, Sparkles, User } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { TldrLogo } from "@/components/TldrLogo";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextUrl = searchParams.get("next") || "/create";

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submitAuth(payload: { name?: string; email?: string; guest?: boolean }) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Sign in failed");
      }
      router.push(nextUrl);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void submitAuth({ name, email });
  }

  return (
    <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md flex-col justify-center px-6 py-12">
      <div className="rounded-3xl border-2 border-ink bg-card p-8 shadow-hard-lg">
        <div className="mb-6 text-center">
          <div className="mb-3 flex justify-center">
            <TldrLogo />
          </div>
          <h1 className="font-display text-2xl font-extrabold text-ink">
            Sign in to your studio
          </h1>
          <p className="mt-1.5 text-sm text-soft">
            Save generated videos and edit narration in Director’s Cut.
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border-2 border-danger bg-danger/10 px-3.5 py-2.5 text-xs font-medium text-danger">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block font-space text-xs font-bold uppercase tracking-wider text-ink">
              Name
            </span>
            <div className="relative">
              <User className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-soft" />
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="w-full rounded-xl border-2 border-ink/25 bg-paper/60 py-2.5 pl-10 pr-4 text-sm text-ink placeholder-soft/70 focus:border-ink focus:bg-white focus:outline-none"
              />
            </div>
          </label>

          <label className="block">
            <span className="mb-1.5 block font-space text-xs font-bold uppercase tracking-wider text-ink">
              Email address
            </span>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-soft" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.com"
                className="w-full rounded-xl border-2 border-ink/25 bg-paper/60 py-2.5 pl-10 pr-4 text-sm text-ink placeholder-soft/70 focus:border-ink focus:bg-white focus:outline-none"
              />
            </div>
          </label>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border-2 border-ink bg-sun px-4 py-3 font-space text-sm font-bold text-ink shadow-hard transition hover:-translate-x-0.5 hover:-translate-y-0.5 disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                Continue
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>

        <div className="my-5 flex items-center gap-3 font-space text-xs text-soft">
          <div className="h-0.5 flex-1 bg-ink/15" />
          <span>or</span>
          <div className="h-0.5 flex-1 bg-ink/15" />
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void submitAuth({ guest: true })}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border-2 border-ink bg-paper px-4 py-2.5 font-space text-xs font-bold text-ink transition hover:bg-[#ffb3db]/40 disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4 text-berry" />
          Continue as guest reviewer
        </button>

        <p className="mt-6 text-center text-xs text-soft">
          Just browsing?{" "}
          <Link href="/library" className="font-bold text-berry hover:underline">
            Explore the video library
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="min-h-screen text-ink">
      <Navbar />
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
