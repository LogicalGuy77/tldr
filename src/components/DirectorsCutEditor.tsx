"use client";

import React, { useEffect, useState } from "react";
import { Loader2, RefreshCw, Sparkles, Wand2, X } from "lucide-react";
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
    <div className="rounded-2xl border border-[#F0AC5F]/40 bg-[#0b1120]/95 p-5 shadow-2xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Wand2 className="h-4 w-4 text-[#F0AC5F]" />
          <h3 className="font-serif text-xl text-white">
            Director&apos;s Cut — Single-Act Script &amp; Voice Re-Sync
          </h3>
          <span className="rounded-md bg-[#F0AC5F]/15 px-2 py-0.5 font-mono text-[11px] text-[#F0AC5F]">
            ~1.5s turnaround
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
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
            className={`rounded-lg border px-3 py-1.5 font-mono text-xs transition ${
              act.id === activeAct.id
                ? "border-[#F0AC5F] bg-[#F0AC5F]/15 text-[#F0AC5F]"
                : "border-slate-800 bg-[#050811] text-slate-400 hover:border-slate-600 hover:text-slate-200"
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
              className="rounded-xl border border-slate-800 bg-[#050811] p-3.5"
            >
              <div className="mb-1.5 flex items-center justify-between font-mono text-[11px] text-slate-400">
                <span className="text-[#58C4DD]">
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
                className="w-full resize-y rounded-lg border border-slate-800 bg-[#0b1120] p-2.5 text-sm text-slate-100 focus:border-[#F0AC5F] focus:outline-none"
              />
            </div>
          );
        })}
      </div>

      {/* Footer Action Strip */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4">
        <div className="flex items-center gap-3">
          <select
            value={ttsProvider}
            onChange={(e) => setTtsProvider(e.target.value as TtsProviderChoice)}
            className="rounded-lg border border-slate-700 bg-[#050811] px-2.5 py-1.5 font-mono text-xs text-slate-200"
          >
            <option value="auto">Voice: Auto Cascade</option>
            <option value="edge_tts">Voice: Edge Neural ($0)</option>
            <option value="deepgram">Voice: Deepgram Aura-2</option>
            <option value="elevenlabs">Voice: ElevenLabs Studio</option>
          </select>
          {statusMsg && (
            <span className="inline-flex items-center gap-1.5 text-xs text-[#83C167]">
              <Sparkles className="h-3.5 w-3.5" />
              {statusMsg}
            </span>
          )}
          {error && <span className="text-xs text-[#FC6255]">{error}</span>}
        </div>

        <button
          type="button"
          disabled={isSaving}
          onClick={handleResyncAct}
          className="inline-flex items-center gap-2 rounded-xl bg-[#F0AC5F] px-4 py-2 text-xs font-semibold text-[#050811] transition hover:bg-[#f5be7c] disabled:opacity-50"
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
