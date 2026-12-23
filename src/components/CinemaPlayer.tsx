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
  canExportClientSide,
  exportVideoClientSide,
  triggerBlobDownload,
} from "@/lib/client-mp4-export";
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
  const clientExportAbortRef = useRef<AbortController | null>(null);
  const [isClientExporting, setIsClientExporting] = useState(false);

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

  // Poll server export status ONLY while a server export is active
  useEffect(() => {
    if (isClientExporting) return;
    if (
      exportState.status !== "queued" &&
      exportState.status !== "bundling" &&
      exportState.status !== "rendering"
    ) {
      return;
    }
    let consecutiveErrors = 0;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/projects/${encodeURIComponent(plan.id)}/export`,
          { cache: "no-store" }
        );
        if (!res.ok) {
          consecutiveErrors += 1;
          if (consecutiveErrors >= 4) {
            setExportState({
              status: "error",
              progress: 0,
              message: "Export interrupted",
              error: `Server returned HTTP ${res.status} while rendering — please try exporting again.`,
            });
          }
          return;
        }
        consecutiveErrors = 0;
        const data = (await res.json()) as ExportState;
        setExportState(data);
      } catch {
        consecutiveErrors += 1;
        if (consecutiveErrors >= 5) {
          setExportState({
            status: "error",
            progress: 0,
            message: "Export interrupted",
            error: "Lost connection to render server — please try again.",
          });
        }
      }
    }, 1800);
    return () => clearInterval(timer);
  }, [exportState.status, isClientExporting, plan.id]);

  function handleCancelClientExport() {
    clientExportAbortRef.current?.abort();
    clientExportAbortRef.current = null;
    setIsClientExporting(false);
    setExportState({
      status: "idle",
      progress: 0,
      message: "Export cancelled",
    });
  }

  async function handleExportMp4() {
    if (exportState.status === "ready" && exportState.downloadUrl) {
      if (exportState.downloadUrl.startsWith("blob:")) {
        const a = document.createElement("a");
        a.href = exportState.downloadUrl;
        a.download = `tldr-${plan.repo.owner}-${plan.repo.name}.mp4`.replace(
          /[^a-zA-Z0-9._-]/g,
          "-"
        );
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else {
        window.location.href = exportState.downloadUrl;
      }
      return;
    }

    // 1. Prefer instant hardware-accelerated Client-Side WebCodecs MP4 Export (0% Railway CPU/RAM!)
    const clientSupported = await canExportClientSide(plan);
    if (clientSupported) {
      const controller = new AbortController();
      clientExportAbortRef.current = controller;
      setIsClientExporting(true);
      setExportState({
        status: "rendering",
        progress: 2,
        message: "Starting hardware GPU export in your browser…",
      });

      try {
        const { blob, filename } = await exportVideoClientSide(plan, {
          showCaptions,
          enableAmbient,
          enableSfx,
          signal: controller.signal,
          onProgress: (p) => {
            setExportState({
              status: "rendering",
              progress: p.progress,
              message: p.message,
            });
          },
        });
        triggerBlobDownload(blob, filename);
        const objectUrl = URL.createObjectURL(blob);
        setExportState({
          status: "ready",
          progress: 100,
          message: "MP4 downloaded!",
          downloadUrl: objectUrl,
          sizeBytes: blob.size,
        });
      } catch (err) {
        if (controller.signal.aborted) return;
        setExportState({
          status: "error",
          progress: 0,
          message: "Browser export failed",
          error: err instanceof Error ? err.message : "Client export error",
        });
      } finally {
        setIsClientExporting(false);
        clientExportAbortRef.current = null;
      }
      return;
    }

    // 2. Fallback: Server-side Railway export (for Safari/Firefox without WebCodecs or legacy Manim videos)
    try {
      setExportState({
        status: "queued",
        progress: 2,
        message: "Queueing server MP4 render...",
      });
      const res = await fetch(
        `/api/projects/${encodeURIComponent(plan.id)}/export`,
        { method: "POST" }
      );
      const data = (await res.json().catch(() => ({}))) as ExportState & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Failed to start MP4 export");
      }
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

  const introFrames = Math.round(plan.fps * INTRO_STING_SEC);

  function jumpToSpotlight(spot: VerifiedCodeSpotlight) {
    setInspectedSpotlight(spot);
    setInspectedNode(
      plan.architecture.nodes.find((n) => n.id === spot.nodeId) ?? null
    );
    // Search all acts for either legacy spotlight_code or AI-directed custom_3d beat referencing this spotlight
    for (const act of plan.acts) {
      const beat = act.beats.find(
        (b) =>
          (b.action.kind === "spotlight_code" &&
            b.action.spotlightId === spot.id) ||
          (b.action.kind === "custom_3d" && b.action.spotlightId === spot.id)
      );
      if (beat) {
        seekToFrame(introFrames + act.startFrame + beat.startFrame, true);
        return;
      }
    }
    const codeAct = plan.acts.find((a) => a.type === "code_lens");
    if (codeAct) {
      seekToFrame(introFrames + codeAct.startFrame, true);
    }
  }

  function inspectNode(node: ArchNode) {
    setInspectedNode(node);
    const spot = plan.codeSpotlights.find((s) => s.nodeId === node.id) ?? null;
    setInspectedSpotlight(spot);

    // Prefer custom_3d beat explicitly focusing this node
    for (const act of plan.acts) {
      const beat = act.beats.find(
        (b) =>
          b.action.kind === "custom_3d" &&
          (b.action.focusNodeIds?.includes(node.id) ?? false)
      );
      if (beat) {
        seekToFrame(introFrames + act.startFrame + beat.startFrame, false);
        return;
      }
    }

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
        seekToFrame(introFrames + flowAct.startFrame + beat.startFrame, false);
        return;
      }
    }
    const archAct = plan.acts.find((a) => a.type === "architecture");
    if (archAct) {
      seekToFrame(introFrames + archAct.startFrame, false);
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
      <div className="flex flex-wrap items-center justify-between gap-3 border border-ink bg-card px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <a
            href={plan.repo.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 font-space text-sm font-semibold text-ink hover:text-berry"
          >
            {plan.repo.owner}/{plan.repo.name}
            <ExternalLink className="h-3.5 w-3.5 text-soft" />
          </a>
          <span className="bg-sun px-2.5 py-0.5 font-space text-xs font-bold text-ink">
            {plan.repo.architecturePattern}
          </span>
          <span className="hidden font-space text-xs text-soft sm:inline">
            ⚡ {plan.telemetry.overallTokPerSec} tok/s ·{" "}
            {Math.round(plan.totalDurationInFrames / plan.fps + INTRO_STING_SEC)}s
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyShareLink}
            className="inline-flex items-center gap-1.5 border border-ink bg-paper px-3 py-1.5 font-space text-xs text-ink transition hover:bg-sun"
          >
            {copiedShare ? (
              <>
                <Check className="h-3.5 w-3.5 text-leaf" />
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
            className={`inline-flex items-center gap-1.5 border px-3 py-1.5 font-space text-xs transition ${
              showDirectorsCut
                ? "border-ink bg-sun text-ink"
                : "border-ink bg-paper text-ink hover:bg-sun"
            }`}
          >
            <Wand2 className="h-3.5 w-3.5" />
            Director&apos;s Cut
          </button>

          <button
            type="button"
            disabled={isExportBusy}
            onClick={handleExportMp4}
            className={`inline-flex items-center gap-1.5 border-2 border-ink px-3.5 py-1.5 font-space text-xs font-bold text-ink transition ${
              exportState.status === "ready"
                ? "bg-pink hover:bg-sun"
                : "bg-sun hover:bg-pink disabled:opacity-75"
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
        <div className="border border-ink bg-card px-4 py-2.5 text-xs">
          <div className="flex items-center justify-between font-space">
            <span
              className={
                exportState.status === "error"
                  ? "text-danger"
                  : "text-berry"
              }
            >
              {exportState.status === "error"
                ? `MP4 Export Error: ${exportState.error || exportState.message}`
                : exportState.message}
            </span>
            {isExportBusy && (
              <div className="flex items-center gap-3">
                <span className="text-soft">{exportState.progress}%</span>
                {isClientExporting && (
                  <button
                    type="button"
                    onClick={handleCancelClientExport}
                    className="border border-ink bg-paper px-2 py-0.5 text-[10px] font-bold text-ink hover:bg-sun"
                  >
                    Cancel
                  </button>
                )}
              </div>
            )}
          </div>
          {isExportBusy && (
            <div className="mt-2 h-1.5 w-full overflow-hidden border border-ink bg-paper">
              <div
                className="h-full bg-pink transition-all duration-300"
                style={{ width: `${Math.max(4, exportState.progress)}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* Main 16:9 Cinema Stage */}
      <div className="border-2 border-ink bg-card shadow-hard-lg">
        <div className="relative aspect-video w-full bg-[#050811] font-sans text-slate-100">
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
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink bg-card px-4 py-3 text-xs">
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
                className="border border-ink bg-paper px-2.5 py-1.5 font-space text-[11px] text-ink transition hover:bg-sun"
              >
                <span className="mr-1 text-berry">{idx + 1}.</span>
                {act.title}
                <span className="ml-1.5 text-soft">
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
              className={`inline-flex items-center gap-1.5 border px-2.5 py-1.5 font-space text-[11px] transition ${
                showCaptions
                  ? "border-ink bg-sun text-ink"
                  : "border-ink/40 bg-paper text-soft"
              }`}
            >
              <Subtitles className="h-3.5 w-3.5" />
              Captions
            </button>

            <button
              type="button"
              onClick={() => setEnableAmbient((v) => !v)}
              className={`inline-flex items-center gap-1.5 border px-2.5 py-1.5 font-space text-[11px] transition ${
                enableAmbient
                  ? "border-ink bg-sun text-ink"
                  : "border-ink/40 bg-paper text-soft"
              }`}
            >
              <Music className="h-3.5 w-3.5" />
              Ambient
            </button>

            <button
              type="button"
              onClick={() => setEnableSfx((v) => !v)}
              className={`inline-flex items-center gap-1.5 border px-2.5 py-1.5 font-space text-[11px] transition ${
                enableSfx
                  ? "border-ink bg-sun text-ink"
                  : "border-ink/40 bg-paper text-soft"
              }`}
            >
              <Volume2 className="h-3.5 w-3.5" />
              SFX
            </button>

            <div className="inline-flex overflow-hidden border border-ink bg-paper font-space text-[11px]">
              {[1, 1.25, 1.5].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => setPlaybackRate(rate)}
                  className={`px-2 py-1.5 transition ${
                    playbackRate === rate
                      ? "bg-ink font-bold text-paper"
                      : "text-ink hover:bg-sun"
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
              setTimeout(
                () => seekToFrame(introFrames + targetAct.startFrame, true),
                150
              );
            }
          }}
        />
      )}

      {/* Interactive Click-to-Inspect Modules & Code Spotlights Bar */}
      <div className="border border-ink bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-berry">
            <Code2 className="h-4 w-4" />
            Interactive Codebase Inspector — Click any module to jump &amp; inspect
          </div>
          <span className="font-space text-[11px] text-soft">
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
                className={`flex items-center gap-2 border px-3 py-2 text-left text-xs transition ${
                  isSelected
                    ? "border-ink bg-sun text-ink"
                    : "border-ink bg-paper text-ink hover:bg-sun"
                }`}
              >
                <span className="font-medium">{node.label}</span>
                <span className="font-space text-[10px] text-soft">
                  {node.filePath.split("/").pop()}
                </span>
                {hasSpotlight && (
                  <Sparkles className="h-3 w-3 text-berry" />
                )}
              </button>
            );
          })}
        </div>

        {/* Slide-down Grounded Code Drawer */}
        {inspectedNode && (
          <div className="mt-4 border border-ink bg-paper p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-display font-extrabold tracking-tight text-xl text-ink">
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
                    className="inline-flex items-center gap-1 break-all border border-ink bg-paper px-2 py-0.5 font-space text-[11px] text-ink hover:bg-sun"
                  >
                    {inspectedNode.filePath}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <p className="mt-1 text-xs text-ink">
                  {inspectedNode.role}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setInspectedNode(null);
                  setInspectedSpotlight(null);
                }}
                className="p-1 text-soft hover:bg-sun hover:text-ink"
                aria-label="Close inspector"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {inspectedSpotlight && (
              <div className="mt-3 overflow-hidden border-2 border-ink bg-card">
                <div className="flex items-center justify-between border-b border-ink px-3 py-2 text-[11px]">
                  <span className="font-space text-berry">
                    ƒ {inspectedSpotlight.symbolName} · L
                    {inspectedSpotlight.highlightStart}–L
                    {inspectedSpotlight.highlightEnd}
                  </span>
                  <button
                    type="button"
                    onClick={() => jumpToSpotlight(inspectedSpotlight)}
                    className="font-space text-berry hover:underline"
                  >
                    Play Code Lens beat ▶
                  </button>
                </div>
                <div className="max-h-64 overflow-auto bg-ink p-2.5 font-space text-xs leading-5">
                  {inspectedSpotlight.lines.map((line) => {
                    const active =
                      line.lineNumber >= inspectedSpotlight.highlightStart &&
                      line.lineNumber <= inspectedSpotlight.highlightEnd;
                    return (
                      <div
                        key={line.lineNumber}
                        className={`flex px-2 ${
                          active
                            ? "border-l-2 border-sun bg-sun/15"
                            : "opacity-45"
                        }`}
                      >
                        <span className="mr-3 w-8 select-none text-right text-paper/60">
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
