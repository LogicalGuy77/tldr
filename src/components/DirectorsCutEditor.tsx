"use client";

import React, { useEffect, useState } from "react";
import { Loader2, RefreshCw, Sparkles, Wand2, X } from "lucide-react";
import { Select } from "./Select";
import type { TtsProviderChoice, VideoPlan } from "@/lib/schema";

interface DirectorsCutEditorProps {
  plan: VideoPlan;
  onPlanUpdated: (updated: VideoPlan, jumpToActId: string) => void;
  onClose: () => void;
}

export const DirectorsCutEditor: React.FC<DirectorsCutEditorProps> = ({
  plan,
  onPlanUpdated,
  onClose,
}) => {
  const [selectedActId, setSelectedActId] = useState<string>(plan.acts[0]?.id ?? "");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [ttsProvider, setTtsProvider] = useState<TtsProviderChoice>("auto");
  const [isSaving, setIsSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeAct =
    plan.acts.find((a) => a.id === selectedActId) ?? plan.acts[0];

  useEffect(() => {
    if (!activeAct) return;
    const initial: Record<string, string> = {};
    for (const b of activeAct.beats) {
      initial[b.id] = b.narration;
    }
    setDrafts(initial);
    setStatusMsg(null);
    setError(null);
  }, [activeAct?.id, plan.id]);

  async function handleResyncAct() {
    if (!activeAct) return;
    setIsSaving(true);
    setError(null);
    setStatusMsg(null);

    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(plan.id)}/resync`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            actId: activeAct.id,
            narrationByBeatId: drafts,
            ttsProvider,
          }),
        }
      );

      const data = (await res.json()) as { plan?: VideoPlan; error?: string };
      if (!res.ok || !data.plan) {
        throw new Error(data.error || "Failed to re-sync act audio");
      }

      setStatusMsg(`Re-synced ${activeAct.title} audio & captions!`);
      onPlanUpdated(data.plan, activeAct.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Re-sync failed");
    } finally {
      setIsSaving(false);
    }
  }

  if (!activeAct) return null;

  return (
    <div className="border-2 border-ink bg-card p-5 shadow-hard">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Wand2 className="h-4 w-4 text-berry" />
          <h3 className="font-display font-extrabold tracking-tight text-xl text-ink">
            Director&apos;s Cut — Single-Act Script &amp; Voice Re-Sync
          </h3>
          <span className="bg-sun px-2 py-0.5 font-space text-[11px] font-bold text-ink">
            ~1.5s turnaround
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 text-soft hover:bg-sun hover:text-ink"
          aria-label="Close Director's Cut"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Act Selector Pills */}
      <div className="mb-4 flex flex-wrap gap-2">
        {plan.acts.map((act, idx) => (
          <button
            key={act.id}
            type="button"
            onClick={() => setSelectedActId(act.id)}
            className={` border px-3 py-1.5 font-space text-xs transition ${
              act.id === activeAct.id
                ? "border-ink bg-sun text-ink"
                : "border-ink bg-paper text-soft hover:bg-sun hover:text-ink"
            }`}
          >
            {idx + 1}. {act.title}
          </button>
        ))}
      </div>

      {/* Beat Narration Editors */}
      <div className="space-y-3">
        {activeAct.beats.map((beat, bIdx) => {
          const val = drafts[beat.id] ?? beat.narration;
          const wordCount = val.trim().split(/\s+/).filter(Boolean).length;
          return (
            <div
              key={beat.id}
              className="border border-ink bg-paper p-3.5"
            >
              <div className="mb-1.5 flex items-center justify-between font-space text-[11px] text-soft">
                <span className="text-berry">
                  Beat {bIdx + 1} · {beat.action.kind}
                </span>
                <span>{wordCount} words</span>
              </div>
              <textarea
                rows={2}
                value={val}
                onChange={(e) =>
                  setDrafts((prev) => ({ ...prev, [beat.id]: e.target.value }))
                }
                className="w-full resize-y border border-ink bg-card p-2.5 text-sm text-ink focus:border-berry focus:outline-none"
              />
            </div>
          );
        })}
      </div>

      {/* Footer Action Strip */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-ink pt-4">
        <div className="flex items-center gap-3">
          <Select
            label="Voice engine"
            hideLabel
            className="w-56"
            value={ttsProvider}
            onChange={setTtsProvider}
            options={[
              { value: "auto", label: "Voice: Auto (Deepgram Aura-2)" },
              { value: "deepgram", label: "Voice: Deepgram Aura-2" },
              { value: "elevenlabs", label: "Voice: ElevenLabs Studio" },
              { value: "edge_tts", label: "Voice: Edge Neural (Local)" },
            ]}
          />
          {statusMsg && (
            <span className="inline-flex items-center gap-1.5 text-xs text-leaf">
              <Sparkles className="h-3.5 w-3.5" />
              {statusMsg}
            </span>
          )}
          {error && <span className="text-xs text-danger">{error}</span>}
        </div>

        <button
          type="button"
          disabled={isSaving}
          onClick={handleResyncAct}
          className="inline-flex items-center gap-2 border-2 border-ink bg-sun px-4 py-2 text-xs font-bold text-ink transition hover:bg-pink disabled:opacity-50"
        >
          {isSaving ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Re-syncing audio...
            </>
          ) : (
            <>
              <RefreshCw className="h-3.5 w-3.5" />
              Re-Sync Act Audio &amp; Captions
            </>
          )}
        </button>
      </div>
    </div>
  );
};
