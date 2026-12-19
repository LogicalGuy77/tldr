"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import {
  Check,
  Code2,
  Download,
  ExternalLink,
  Loader2,
  Music,
  Share2,
  Sparkles,
  Subtitles,
  Volume2,
  Wand2,
  X,
} from "lucide-react";
import type { ArchNode, VerifiedCodeSpotlight, VideoPlan } from "@/lib/schema";
import {
  CodePlaneComposition,
  type CodePlaneCompositionProps,
} from "@/remotion/CodePlaneComposition";
import { INTRO_STING_SEC } from "@/remotion/components/TldrIntroSting";
import { DirectorsCutEditor } from "./DirectorsCutEditor";

interface CinemaPlayerProps {
  plan: VideoPlan;
  onPlanChange?: (updated: VideoPlan) => void;
}

interface ExportState {
  status: "idle" | "queued" | "bundling" | "rendering" | "ready" | "error";
  progress: number;
  message: string;
  downloadUrl?: string;
  sizeBytes?: number;
  error?: string;
}

export const CinemaPlayer: React.FC<CinemaPlayerProps> = ({
  plan,
  onPlanChange,
}) => {
  const playerRef = useRef<PlayerRef>(null);

  const [showCaptions, setShowCaptions] = useState(true);
  const [enableAmbient, setEnableAmbient] = useState(true);
  const [enableSfx, setEnableSfx] = useState(true);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [showDirectorsCut, setShowDirectorsCut] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  const [exportState, setExportState] = useState<ExportState>({
    status: "idle",
    progress: 0,
    message: "Export MP4",
  });

  const [inspectedNode, setInspectedNode] = useState<ArchNode | null>(null);
  const [inspectedSpotlight, setInspectedSpotlight] =
    useState<VerifiedCodeSpotlight | null>(null);

  const inputProps = useMemo<CodePlaneCompositionProps>(
    () => ({
      plan,
      showCaptions,
      enableAmbient,
      enableSfx,
      mediaBaseUrl: "",
    }),
    [plan, showCaptions, enableAmbient, enableSfx]
  );

  // Check if MP4 is already rendered/cached for this project
  useEffect(() => {
    let cancelled = false;
    setExportState({ status: "idle", progress: 0, message: "Export MP4" });
    fetch(`/api/projects/${encodeURIComponent(plan.id)}/export`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: ExportState | null) => {
        if (!cancelled && data) setExportState(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [plan.id]);

  // Poll export status while active
  useEffect(() => {
    if (
      exportState.status !== "queued" &&
      exportState.status !== "bundling" &&
      exportState.status !== "rendering"
    ) {
      return;
    }
    const timer = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/projects/${encodeURIComponent(plan.id)}/export`
        );
        if (!res.ok) return;
        const data = (await res.json()) as ExportState;
        setExportState(data);
      } catch {
        // ignore transient network blip
      }
    }, 1400);
    return () => clearInterval(timer);
  }, [exportState.status, plan.id]);

  async function handleExportMp4() {
    if (exportState.status === "ready" && exportState.downloadUrl) {
      window.location.href = exportState.downloadUrl;
      return;
    }
    try {
      setExportState({
        status: "queued",
        progress: 2,
        message: "Queueing MP4 render...",
      });
      const res = await fetch(
        `/api/projects/${encodeURIComponent(plan.id)}/export`,
        { method: "POST" }
      );
      if (!res.ok) throw new Error("Failed to start MP4 export");
      const data = (await res.json()) as ExportState;
      setExportState(data);
    } catch (err) {
      setExportState({
        status: "error",
        progress: 0,
        message: "Export failed",
        error: err instanceof Error ? err.message : "Export error",
      });
    }
  }

  async function handleCopyShareLink() {
    const url = `${window.location.origin}/v/${encodeURIComponent(plan.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2200);
    } catch {
      window.open(url, "_blank");
    }
  }

  function seekToFrame(frame: number, autoPlay = true) {
    playerRef.current?.seekTo(frame);
    if (autoPlay) {
      playerRef.current?.play();
    }
  }

  function jumpToSpotlight(spot: VerifiedCodeSpotlight) {
    setInspectedSpotlight(spot);
    setInspectedNode(
      plan.architecture.nodes.find((n) => n.id === spot.nodeId) ?? null
    );
    const codeAct = plan.acts.find((a) => a.type === "code_lens");
    if (codeAct) {
      const beat = codeAct.beats.find(
        (b) =>
          b.action.kind === "spotlight_code" &&
          b.action.spotlightId === spot.id
      );
      seekToFrame(codeAct.startFrame + (beat?.startFrame ?? 0), true);
    }
  }

  function inspectNode(node: ArchNode) {
    setInspectedNode(node);
    const spot = plan.codeSpotlights.find((s) => s.nodeId === node.id) ?? null;
    setInspectedSpotlight(spot);

    const flowAct = plan.acts.find((a) => a.type === "request_flow");
    const matchingHop = plan.requestHops.find(
      (h) => h.toNodeId === node.id || h.fromNodeId === node.id
    );
    if (flowAct && matchingHop) {
      const beat = flowAct.beats.find(
        (b) =>
          b.action.kind === "send_packet" && b.action.hopId === matchingHop.id
      );
      if (beat) {
        seekToFrame(flowAct.startFrame + beat.startFrame, false);
        return;
      }
    }
    const archAct = plan.acts.find((a) => a.type === "architecture");
    if (archAct) {
      seekToFrame(archAct.startFrame, false);
    }
  }

  const githubFileUrl = (
    filePath: string,
    startLine?: number,
    endLine?: number
  ) => {
    const cleanPath = filePath.replace(/^\/+/, "");
    const anchor = startLine
      ? `#L${startLine}${endLine && endLine > startLine ? `-L${endLine}` : ""}`
      : "";
    return `${plan.repo.url}/blob/${encodeURIComponent(
      plan.repo.branch
    )}/${cleanPath}${anchor}`;
  };

  const isExportBusy =
    exportState.status === "queued" ||
    exportState.status === "bundling" ||
    exportState.status === "rendering";

  const exportSizeMb = exportState.sizeBytes
    ? `${(exportState.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
    : null;

  return (
    <section className="space-y-4">
      {/* Studio Cinema Header Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/90 bg-[#0b1120]/90 px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <a
            href={plan.repo.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold text-white hover:text-[#58C4DD]"
          >
            {plan.repo.owner}/{plan.repo.name}
            <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
          </a>
          <span className="rounded-md bg-[#F0AC5F]/15 px-2.5 py-0.5 font-serif text-sm text-[#F0AC5F]">
            {plan.repo.architecturePattern}
          </span>
          <span className="hidden font-mono text-xs text-slate-400 sm:inline">
            ⚡ {plan.telemetry.overallTokPerSec} tok/s ·{" "}
            {Math.round(plan.totalDurationInFrames / plan.fps)}s
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyShareLink}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#050811] px-3 py-1.5 font-mono text-xs text-slate-200 transition hover:border-[#58C4DD] hover:text-[#58C4DD]"
          >
            {copiedShare ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#83C167]" />
                Copied /v/{plan.id.slice(0, 12)}…
              </>
            ) : (
              <>
                <Share2 className="h-3.5 w-3.5" />
                Share Link
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowDirectorsCut((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-xs transition ${
              showDirectorsCut
                ? "border-[#F0AC5F] bg-[#F0AC5F]/15 text-[#F0AC5F]"
                : "border-slate-700 bg-[#050811] text-slate-200 hover:border-[#F0AC5F]/60 hover:text-[#F0AC5F]"
            }`}
          >
            <Wand2 className="h-3.5 w-3.5" />
            Director&apos;s Cut
          </button>

          <button
            type="button"
            disabled={isExportBusy}
            onClick={handleExportMp4}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-mono text-xs font-semibold transition ${
              exportState.status === "ready"
                ? "bg-[#83C167] text-[#050811] hover:bg-[#95d17b]"
                : "bg-[#58C4DD] text-[#050811] hover:bg-[#7ad2e6] disabled:opacity-75"
            }`}
          >
            {isExportBusy ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {exportState.status === "bundling"
                  ? "Bundling…"
                  : `Rendering ${exportState.progress}%`}
              </>
            ) : exportState.status === "ready" ? (
              <>
                <Download className="h-3.5 w-3.5" />
                Download MP4{exportSizeMb ? ` (${exportSizeMb})` : ""}
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" />
                Export MP4
              </>
            )}
          </button>
        </div>
      </div>

      {/* Live MP4 Export Progress Bar */}
      {(isExportBusy || exportState.status === "error") && (
        <div className="rounded-xl border border-slate-800 bg-[#0b1120] px-4 py-2.5 text-xs">
          <div className="flex items-center justify-between font-mono">
            <span
              className={
                exportState.status === "error"
                  ? "text-[#FC6255]"
                  : "text-[#58C4DD]"
              }
            >
              {exportState.status === "error"
                ? `MP4 Export Error: ${exportState.error || exportState.message}`
                : exportState.message}
            </span>
            {isExportBusy && (
              <span className="text-slate-400">{exportState.progress}%</span>
            )}
          </div>
          {isExportBusy && (
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-[#58C4DD] transition-all duration-300"
                style={{ width: `${Math.max(4, exportState.progress)}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* Main 16:9 Cinema Stage */}
      <div className="overflow-hidden rounded-2xl border border-[#58C4DD]/35 bg-[#050811] shadow-[0_0_80px_rgba(88,196,221,0.12)]">
        <div className="relative aspect-video w-full bg-[#050811]">
          <Player
            ref={playerRef}
            component={CodePlaneComposition}
            inputProps={inputProps}
            durationInFrames={
              plan.totalDurationInFrames + Math.round(plan.fps * INTRO_STING_SEC)
            }
            fps={plan.fps}
            compositionWidth={plan.width}
            compositionHeight={plan.height}
            playbackRate={playbackRate}
            style={{ width: "100%", height: "100%" }}
            controls
            showVolumeControls
            allowFullscreen
            clickToPlay
            spaceKeyToPlayOrPause
          />
        </div>

        {/* Studio Cinema Control Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/90 bg-[#0b1120] px-4 py-3 text-xs">
          {/* 6-Act Chapter Jump Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {plan.acts.map((act, idx) => (
              <button
                key={act.id}
                type="button"
                onClick={() =>
                  seekToFrame(
                    act.startFrame + Math.round(plan.fps * INTRO_STING_SEC),
                    true
                  )
                }
                className="rounded-lg border border-slate-700/80 bg-[#050811] px-2.5 py-1.5 font-mono text-[11px] text-slate-200 transition hover:border-[#58C4DD] hover:text-[#58C4DD]"
              >
                <span className="mr-1 text-[#58C4DD]">{idx + 1}.</span>
                {act.title}
                <span className="ml-1.5 text-slate-500">
                  {Math.round(act.durationInFrames / plan.fps)}s
                </span>
              </button>
            ))}
          </div>

          {/* Playback Toggles */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCaptions((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] transition ${
                showCaptions
                  ? "border-[#FFFF00]/50 bg-[#FFFF00]/10 text-[#FFFF00]"
                  : "border-slate-700 bg-[#050811] text-slate-400"
              }`}
            >
              <Subtitles className="h-3.5 w-3.5" />
              Captions
            </button>

            <button
              type="button"
              onClick={() => setEnableAmbient((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] transition ${
                enableAmbient
                  ? "border-[#58C4DD]/50 bg-[#58C4DD]/10 text-[#58C4DD]"
                  : "border-slate-700 bg-[#050811] text-slate-400"
              }`}
            >
              <Music className="h-3.5 w-3.5" />
              Ambient
            </button>

            <button
              type="button"
              onClick={() => setEnableSfx((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] transition ${
                enableSfx
                  ? "border-[#83C167]/50 bg-[#83C167]/10 text-[#83C167]"
                  : "border-slate-700 bg-[#050811] text-slate-400"
              }`}
            >
              <Volume2 className="h-3.5 w-3.5" />
              SFX
            </button>

            <div className="inline-flex overflow-hidden rounded-lg border border-slate-700 bg-[#050811] font-mono text-[11px]">
              {[1, 1.25, 1.5].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => setPlaybackRate(rate)}
                  className={`px-2 py-1.5 transition ${
                    playbackRate === rate
                      ? "bg-[#58C4DD] font-semibold text-[#050811]"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  {rate}x
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Director's Cut Single-Act Editor Drawer */}
      {showDirectorsCut && (
        <DirectorsCutEditor
          plan={plan}
          onClose={() => setShowDirectorsCut(false)}
          onPlanUpdated={(updated, jumpToActId) => {
            onPlanChange?.(updated);
            const targetAct = updated.acts.find((a) => a.id === jumpToActId);
            if (targetAct) {
              setTimeout(() => seekToFrame(targetAct.startFrame, true), 150);
            }
          }}
        />
      )}

      {/* Interactive Click-to-Inspect Modules & Code Spotlights Bar */}
      <div className="rounded-2xl border border-slate-800 bg-[#0b1120]/90 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#58C4DD]">
            <Code2 className="h-4 w-4" />
            Interactive Codebase Inspector — Click any module to jump &amp; inspect
          </div>
          <span className="font-mono text-[11px] text-slate-400">
            {plan.architecture.nodes.length} verified modules ·{" "}
            {plan.codeSpotlights.length} code lenses
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {plan.architecture.nodes.map((node) => {
            const isSelected = inspectedNode?.id === node.id;
            const hasSpotlight = plan.codeSpotlights.some(
              (s) => s.nodeId === node.id
            );
            return (
              <button
                key={node.id}
                type="button"
                onClick={() => inspectNode(node)}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                  isSelected
                    ? "border-[#FFFF00] bg-[#FFFF00]/10 text-white"
                    : "border-slate-800 bg-[#050811] text-slate-300 hover:border-[#58C4DD]/60"
                }`}
              >
                <span className="font-medium">{node.label}</span>
                <span className="font-mono text-[10px] text-slate-400">
                  {node.filePath.split("/").pop()}
                </span>
                {hasSpotlight && (
                  <Sparkles className="h-3 w-3 text-[#FFFF00]" />
                )}
              </button>
            );
          })}
        </div>

        {/* Slide-down Grounded Code Drawer */}
        {inspectedNode && (
          <div className="mt-4 rounded-xl border border-[#58C4DD]/30 bg-[#050811] p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-serif text-xl text-white">
                    {inspectedNode.label}
                  </h3>
                  <a
                    href={githubFileUrl(
                      inspectedSpotlight?.filePath ?? inspectedNode.filePath,
                      inspectedSpotlight?.highlightStart,
                      inspectedSpotlight?.highlightEnd
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-[#58C4DD]/40 bg-[#58C4DD]/10 px-2 py-0.5 font-mono text-[11px] text-[#58C4DD] hover:bg-[#58C4DD]/20"
                  >
                    {inspectedNode.filePath}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <p className="mt-1 text-xs text-slate-300">
                  {inspectedNode.role}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setInspectedNode(null);
                  setInspectedSpotlight(null);
                }}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                aria-label="Close inspector"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {inspectedSpotlight && (
              <div className="mt-3 overflow-hidden rounded-lg border border-slate-800 bg-[#080d19]">
                <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2 text-[11px]">
                  <span className="font-mono text-[#FFFF00]">
                    ƒ {inspectedSpotlight.symbolName} · L
                    {inspectedSpotlight.highlightStart}–L
                    {inspectedSpotlight.highlightEnd}
                  </span>
                  <button
                    type="button"
                    onClick={() => jumpToSpotlight(inspectedSpotlight)}
                    className="font-mono text-[#58C4DD] hover:underline"
                  >
                    Play Code Lens beat ▶
                  </button>
                </div>
                <div className="max-h-64 overflow-auto p-2.5 font-mono text-xs leading-5">
                  {inspectedSpotlight.lines.map((line) => {
                    const active =
                      line.lineNumber >= inspectedSpotlight.highlightStart &&
                      line.lineNumber <= inspectedSpotlight.highlightEnd;
                    return (
                      <div
                        key={line.lineNumber}
                        className={`flex px-2 ${
                          active
                            ? "border-l-2 border-[#FFFF00] bg-[#FFFF00]/10"
                            : "opacity-45"
                        }`}
                      >
                        <span className="mr-3 w-8 select-none text-right text-slate-500">
                          {line.lineNumber}
                        </span>
                        <span className="whitespace-pre">
                          {line.tokens.map((tok, i) => (
                            <span key={i} style={{ color: tok.color }}>
                              {tok.content}
                            </span>
                          ))}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
