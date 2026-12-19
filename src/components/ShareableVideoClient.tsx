"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Zap } from "lucide-react";
import type { VideoPlan } from "@/lib/schema";
import { CinemaPlayer } from "./CinemaPlayer";

export const ShareableVideoClient: React.FC<{ initialPlan: VideoPlan }> = ({
  initialPlan,
}) => {
  const [plan, setPlan] = useState<VideoPlan>(initialPlan);

  return (
    <main className="mx-auto max-w-6xl px-6 py-8">
      <nav className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-ink pb-4">
        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 border border-ink bg-card px-3 py-1.5 font-space text-xs text-ink transition hover:bg-sun"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>
              tldr<span className="text-berry">;</span> studio
            </span>
          </Link>
          <span className="font-display font-extrabold tracking-tight text-xl font-semibold text-ink">
            {plan.repo.owner}/{plan.repo.name}
          </span>
        </div>

        <Link
          href="/"
          className="inline-flex items-center gap-1.5 border-2 border-ink bg-sun px-3.5 py-1.5 font-space text-xs font-bold text-ink hover:bg-pink"
        >
          <Zap className="h-3.5 w-3.5" />
          Generate Your Own Repo Video
        </Link>
      </nav>

      <CinemaPlayer plan={plan} onPlanChange={setPlan} />
    </main>
  );
};
