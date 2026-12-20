"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronDown, ChevronUp, Code2, Layers } from "lucide-react";
import type { VideoPlan } from "@/lib/schema";
import { CinemaPlayer } from "./CinemaPlayer";
import { Navbar } from "./Navbar";

export const ShareableVideoClient: React.FC<{ initialPlan: VideoPlan }> = ({
  initialPlan,
}) => {
  const [plan, setPlan] = useState<VideoPlan>(initialPlan);
  const [showDetails, setShowDetails] = useState(false);

  return (
    <div className="min-h-screen text-ink">
      <Navbar />

      <main className="mx-auto max-w-6xl px-6 py-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/library"
            className="inline-flex items-center gap-1.5 font-space text-xs font-bold text-soft transition hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to library
          </Link>
          <span className="font-space text-xs font-bold text-soft">
            {plan.acts.length} chapters · {plan.architecture.nodes.length}{" "}
            verified modules
          </span>
        </div>

        <CinemaPlayer plan={plan} onPlanChange={setPlan} />

        {/* Clean Collapsible Under-the-Hood Drawer (Matches Paper Theme) */}
        <section className="mt-8 rounded-2xl border-2 border-ink bg-card shadow-hard">
          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            className="flex w-full items-center justify-between px-6 py-4 text-left font-space text-xs font-bold uppercase tracking-wider text-ink transition hover:bg-paper/60"
          >
            <span className="inline-flex items-center gap-2">
              <Layers className="h-4 w-4 text-berry" />
              Verified modules & code spotlights (
              {plan.architecture.nodes.length} modules ·{" "}
              {plan.codeSpotlights.length} spotlights)
            </span>
            {showDetails ? (
              <ChevronUp className="h-4 w-4 text-ink" />
            ) : (
              <ChevronDown className="h-4 w-4 text-ink" />
            )}
          </button>

          {showDetails && (
            <div className="grid grid-cols-1 gap-6 border-t-2 border-ink/15 p-6 lg:grid-cols-2">
              <div>
                <h3 className="mb-3 font-space text-xs font-bold uppercase tracking-wider text-berry">
                  Architecture modules
                </h3>
                <div className="space-y-2.5">
                  {plan.architecture.nodes.map((node) => (
                    <div
                      key={node.id}
                      className="rounded-xl border-2 border-ink/15 bg-paper/70 px-4 py-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-ink">
                          {node.label}
                        </span>
                        <span className="font-space text-[11px] font-bold text-berry">
                          {node.filePath}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-soft">{node.role}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="mb-3 font-space text-xs font-bold uppercase tracking-wider text-leaf">
                  Verified source spotlights
                </h3>
                <div className="space-y-2.5">
                  {plan.codeSpotlights.map((sp) => (
                    <div
                      key={sp.id}
                      className="rounded-xl border-2 border-ink/15 bg-paper/70 px-4 py-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-space text-xs font-bold text-ink">
                          <Code2 className="h-3.5 w-3.5 text-leaf" />
                          {sp.symbolName}
                        </span>
                        <span className="font-space text-[11px] text-soft">
                          {sp.filePath}:{sp.highlightStart}-{sp.highlightEnd}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-soft">{sp.callout}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
