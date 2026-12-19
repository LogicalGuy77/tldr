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
      <nav className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0b1120] px-3 py-1.5 font-mono text-xs text-slate-300 transition hover:border-[#58C4DD] hover:text-[#58C4DD]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>
              tldr<span className="text-[#58C4DD]">;</span> studio
            </span>
          </Link>
          <span className="font-serif text-xl font-semibold text-white">
            {plan.repo.owner}/{plan.repo.name}
          </span>
        </div>

        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#58C4DD]/15 px-3.5 py-1.5 font-mono text-xs font-medium text-[#58C4DD] border border-[#58C4DD]/35 hover:bg-[#58C4DD]/25"
        >
          <Zap className="h-3.5 w-3.5" />
          Generate Your Own Repo Video
        </Link>
      </nav>

      <CinemaPlayer plan={plan} onPlanChange={setPlan} />
    </main>
  );
};
