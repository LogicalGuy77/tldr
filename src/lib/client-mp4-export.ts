"use client";

import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import * as THREE from "three";
import type { ArchEdge, ArchNode, VideoPlan } from "./schema";
import {
  buildIntroThreeScene,
  drawArchitectureGraph2D,
  drawCodeLens2D,
  drawIntroOverlay2D,
  drawKineticCaptions2D,
  drawNumberPlane2D,
  drawThreeHud2D,
} from "./client-canvas-layers";
import { INTRO_STING_SEC } from "@/remotion/components/TldrIntroSting";
import {
  computeContinuousCamera,
  findActiveActAndBeat,
} from "@/remotion/theme";
import {
  buildThreeSceneContext,
  compileThreeScene,
  type CompiledThreeScene,
} from "@/remotion/three/sandbox";
import { createTldr3DKit, disposeThreeObject } from "@/remotion/three/tldr3d-kit";
import {
  buildTwoDSceneContext,
  compileTwoDScene,
  type CompiledTwoDScene,
} from "@/remotion/two-d/sandbox2d";
import { createTldr2DKit } from "@/remotion/two-d/tldr2d-kit";

export interface ClientExportProgress {
  phase: "preparing" | "audio" | "rendering" | "finalizing";
  progress: number; // 0..100
  message: string;
  fps?: number;
}

export interface ClientExportOptions {
  showCaptions?: boolean;
  enableAmbient?: boolean;
  enableSfx?: boolean;
  signal?: AbortSignal;
  onProgress?: (p: ClientExportProgress) => void;
}

const EXPORT_WIDTH = 1280;
const EXPORT_HEIGHT = 720;
const EXPORT_FPS = 30;
const AUDIO_SAMPLE_RATE = 48000;

function scalePlanTo30(plan: VideoPlan): VideoPlan {
  if (plan.fps === EXPORT_FPS) return plan;
  const ratio = EXPORT_FPS / Math.max(1, plan.fps);
  const s = (f: number) => Math.max(0, Math.round(f * ratio));

  const acts = plan.acts.map((act) => ({
    ...act,
    startFrame: s(act.startFrame),
    durationInFrames: Math.max(15, s(act.durationInFrames)),
    beats: act.beats.map((b) => ({
      ...b,
      startFrame: s(b.startFrame),
      endFrame: Math.max(s(b.startFrame) + 1, s(b.endFrame)),
    })),
  }));

  const maxEnd = acts.reduce(
    (acc, a) => Math.max(acc, a.startFrame + a.durationInFrames),
    30
  );

  return {
    ...plan,
    fps: EXPORT_FPS,
    totalDurationInFrames: Math.max(maxEnd, s(plan.totalDurationInFrames)),
    acts,
    captions: plan.captions.map((c) => ({
      ...c,
      startFrame: s(c.startFrame),
      endFrame: Math.max(s(c.startFrame) + 1, s(c.endFrame)),
    })),
  };
}

async function pickSupportedVideoCodec(): Promise<string | null> {
  if (
    typeof window === "undefined" ||
    typeof VideoEncoder === "undefined" ||
    typeof VideoFrame === "undefined"
  ) {
    return null;
  }
  const candidates = ["avc1.4d0028", "avc1.42001f", "avc1.640028"];
  for (const codec of candidates) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec,
        width: EXPORT_WIDTH,
        height: EXPORT_HEIGHT,
        bitrate: 3_600_000,
        framerate: EXPORT_FPS,
      });
      if (support.supported) return codec;
    } catch {
      // try next codec
    }
  }
  return null;
}

async function isAudioEncoderSupported(): Promise<boolean> {
  if (
    typeof window === "undefined" ||
    typeof AudioEncoder === "undefined" ||
    typeof AudioData === "undefined" ||
    typeof OfflineAudioContext === "undefined"
  ) {
    return false;
  }
  try {
    const support = await AudioEncoder.isConfigSupported({
      codec: "mp4a.40.2",
      sampleRate: AUDIO_SAMPLE_RATE,
      numberOfChannels: 2,
      bitrate: 128_000,
    });
    return Boolean(support.supported);
  } catch {
    return false;
  }
}

/**
 * Returns true if the current browser supports hardware WebCodecs H.264 + AAC
 * AND the plan doesn't depend on legacy server-rendered Manim MP4 clips.
 */
export async function canExportClientSide(plan: VideoPlan): Promise<boolean> {
  const hasLegacyManim = plan.acts.some((a) => Boolean(a.manimVideoUrl));
  if (hasLegacyManim) return false;
  const codec = await pickSupportedVideoCodec();
  return codec !== null;
}

async function fetchDecodeAudio(
  audioCtx: BaseAudioContext,
  url: string
): Promise<AudioBuffer | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const arr = await res.arrayBuffer();
    return await audioCtx.decodeAudioData(arr.slice(0));
  } catch {
    return null;
  }
}

async function mixAudioTimeline(
  plan30: VideoPlan,
  introFrames: number,
  totalFrames: number,
  enableAmbient: boolean,
  enableSfx: boolean
): Promise<AudioBuffer | null> {
  if (typeof OfflineAudioContext === "undefined") return null;
  const totalSec = totalFrames / EXPORT_FPS;
  const totalSamples = Math.max(1, Math.ceil(totalSec * AUDIO_SAMPLE_RATE));
  const offline = new OfflineAudioContext(2, totalSamples, AUDIO_SAMPLE_RATE);
  const introSec = introFrames / EXPORT_FPS;

  // Fetch & decode all audio tracks in parallel
  const urlsToFetch = new Set<string>();
  if (enableSfx) urlsToFetch.add("/audio/tldr-intro.wav");
  if (enableAmbient && plan30.audio?.ambientBedUrl) {
    urlsToFetch.add(plan30.audio.ambientBedUrl);
  }
  for (const act of plan30.acts) {
    if (act.audioUrl) urlsToFetch.add(act.audioUrl);
  }

  const decoded = new Map<string, AudioBuffer>();
  await Promise.all(
    Array.from(urlsToFetch).map(async (url) => {
      const buf = await fetchDecodeAudio(offline, url);
      if (buf) decoded.set(url, buf);
    })
  );

  // 1. Intro piano sting
  if (enableSfx) {
    const introBuf = decoded.get("/audio/tldr-intro.wav");
    if (introBuf) {
      const src = offline.createBufferSource();
      src.buffer = introBuf;
      const gain = offline.createGain();
      gain.gain.value = 0.68;
      src.connect(gain).connect(offline.destination);
      src.start(0);
    }
  }

  // 2. Ambient bed loop (ducked gently at 0.075)
  if (enableAmbient && plan30.audio?.ambientBedUrl) {
    const bedBuf = decoded.get(plan30.audio.ambientBedUrl);
    if (bedBuf && bedBuf.duration > 1) {
      const src = offline.createBufferSource();
      src.buffer = bedBuf;
      src.loop = true;
      const gain = offline.createGain();
      gain.gain.setValueAtTime(0.001, introSec);
      gain.gain.linearRampToValueAtTime(0.075, introSec + 1.5);
      gain.gain.setValueAtTime(0.075, Math.max(introSec + 1.5, totalSec - 2));
      gain.gain.linearRampToValueAtTime(0.001, totalSec);
      src.connect(gain).connect(offline.destination);
      src.start(introSec, 0, Math.max(0.5, totalSec - introSec));
    }
  }

  // 3. Synchronized chapter voiceovers
  for (const act of plan30.acts) {
    if (!act.audioUrl) continue;
    const actBuf = decoded.get(act.audioUrl);
    if (!actBuf) continue;
    const src = offline.createBufferSource();
    src.buffer = actBuf;
    const gain = offline.createGain();
    gain.gain.value = 1.0;
    src.connect(gain).connect(offline.destination);
    src.start(introSec + act.startFrame / EXPORT_FPS);
  }

  return await offline.startRendering();
}

export async function exportVideoClientSide(
  rawPlan: VideoPlan,
  options: ClientExportOptions = {}
): Promise<{ blob: Blob; filename: string }> {
  const {
    showCaptions = true,
    enableAmbient = true,
    enableSfx = true,
    signal,
    onProgress,
  } = options;

  const videoCodec = await pickSupportedVideoCodec();
  if (!videoCodec) {
    throw new Error("WebCodecs H.264 is not supported in this browser.");
  }

  const plan30 = scalePlanTo30(rawPlan);
  const introFrames = Math.round(EXPORT_FPS * INTRO_STING_SEC);
  const totalFrames = introFrames + plan30.totalDurationInFrames;

  onProgress?.({
    phase: "audio",
    progress: 3,
    message: "Mixing studio voiceover & soundtrack in browser…",
  });

  const canAudio = await isAudioEncoderSupported();
  const mixedAudio = canAudio
    ? await mixAudioTimeline(
        plan30,
        introFrames,
        totalFrames,
        enableAmbient,
        enableSfx
      )
    : null;

  if (signal?.aborted) throw new Error("Export cancelled");

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: "avc",
      width: EXPORT_WIDTH,
      height: EXPORT_HEIGHT,
    },
    audio: mixedAudio
      ? {
          codec: "aac",
          numberOfChannels: 2,
          sampleRate: AUDIO_SAMPLE_RATE,
        }
      : undefined,
    fastStart: "in-memory",
    firstTimestampBehavior: "offset",
  });

  let videoError: Error | null = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      videoError = err instanceof Error ? err : new Error(String(err));
    },
  });
  videoEncoder.configure({
    codec: videoCodec,
    width: EXPORT_WIDTH,
    height: EXPORT_HEIGHT,
    bitrate: 3_600_000,
    framerate: EXPORT_FPS,
    hardwareAcceleration: "prefer-hardware",
  });

  let audioEncoder: AudioEncoder | null = null;
  if (mixedAudio) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (err) => console.error("[ClientExport] AudioEncoder error:", err),
    });
    audioEncoder.configure({
      codec: "mp4a.40.2",
      sampleRate: AUDIO_SAMPLE_RATE,
      numberOfChannels: 2,
      bitrate: 128_000,
    });

    // Encode mixed stereo AudioBuffer in 1024-sample planar chunks
    const left = mixedAudio.getChannelData(0);
    const right =
      mixedAudio.numberOfChannels > 1 ? mixedAudio.getChannelData(1) : left;
    const chunkSamples = 1024;
    for (let offset = 0; offset < mixedAudio.length; offset += chunkSamples) {
      const count = Math.min(chunkSamples, mixedAudio.length - offset);
      const planar = new Float32Array(count * 2);
      planar.set(left.subarray(offset, offset + count), 0);
      planar.set(right.subarray(offset, offset + count), count);
      const audioData = new AudioData({
        format: "f32-planar",
        sampleRate: AUDIO_SAMPLE_RATE,
        numberOfFrames: count,
        numberOfChannels: 2,
        timestamp: Math.round((offset / AUDIO_SAMPLE_RATE) * 1_000_000),
        data: planar,
      });
      audioEncoder.encode(audioData);
      audioData.close();
    }
    await audioEncoder.flush();
    audioEncoder.close();
  }

  // Offscreen 2D Composite Canvas (1280x720) + Offscreen WebGL Canvas (1280x720)
  const compCanvas = document.createElement("canvas");
  compCanvas.width = EXPORT_WIDTH;
  compCanvas.height = EXPORT_HEIGHT;
  const c = compCanvas.getContext("2d");
  if (!c) throw new Error("Could not initialize 2D composite canvas");

  const glCanvas = document.createElement("canvas");
  glCanvas.width = EXPORT_WIDTH;
  glCanvas.height = EXPORT_HEIGHT;
  const glRenderer = new THREE.WebGLRenderer({
    canvas: glCanvas,
    alpha: false,
    antialias: true,
    powerPreference: "high-performance",
    preserveDrawingBuffer: true,
  });
  glRenderer.setSize(EXPORT_WIDTH, EXPORT_HEIGHT, false);
  glRenderer.setPixelRatio(1);

  const threeScene = new THREE.Scene();
  const threeCamera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 140);
  const threeKit = createTldr3DKit(THREE, { headless: false });

  // Pre-compile all 2D scenes cleanly
  const compiled2DMap = new Map<string, CompiledTwoDScene>();
  for (const act of plan30.acts) {
    if (act.twoDSceneCode) {
      try {
        compiled2DMap.set(act.id, compileTwoDScene(act.twoDSceneCode));
      } catch (err) {
        console.warn(`[ClientExport] 2D compile warning for ${act.id}:`, err);
      }
    }
  }

  const nodeMap = new Map<string, ArchNode>(
    plan30.architecture.nodes.map((n) => [n.id, n])
  );
  const edgeMap = new Map<string, ArchEdge>(
    plan30.architecture.edges.map((e) => [e.id, e])
  );

  // Track currently mounted Three.js scene ("__intro__" or act.id)
  let mountedKey = "";
  let introUpdater: ReturnType<typeof buildIntroThreeScene> | null = null;
  let activeThreeRuntime: {
    compiled: CompiledThreeScene;
    state: Record<string, unknown>;
  } | null = null;

  const clearThreeScene = () => {
    while (threeScene.children.length > 0) {
      const child = threeScene.children[0];
      threeScene.remove(child);
      disposeThreeObject(child);
    }
    threeScene.fog = null;
    threeScene.background = new THREE.Color("#050811");
  };

  const startedAt = performance.now();
  const frameDurationUs = Math.round(1_000_000 / EXPORT_FPS);

  try {
    for (let f = 0; f < totalFrames; f++) {
      if (signal?.aborted) {
        throw new Error("Export cancelled");
      }
      if (videoError) throw videoError;

      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.fillStyle = "#050811";
      c.fillRect(0, 0, EXPORT_WIDTH, EXPORT_HEIGHT);

      if (f < introFrames) {
        // 1. 3D Cinematic Intro Sting
        if (mountedKey !== "__intro__") {
          clearThreeScene();
          introUpdater = buildIntroThreeScene(threeScene);
          activeThreeRuntime = null;
          mountedKey = "__intro__";
        }
        introUpdater?.update(threeCamera, f, EXPORT_FPS, introFrames);
        glRenderer.render(threeScene, threeCamera);
        c.drawImage(glCanvas, 0, 0, EXPORT_WIDTH, EXPORT_HEIGHT);

        c.scale(EXPORT_WIDTH / 1920, EXPORT_HEIGHT / 1080);
        drawIntroOverlay2D(
          c,
          `${plan30.repo.owner} / ${plan30.repo.name}`,
          f,
          EXPORT_FPS,
          introFrames
        );
      } else {
        // 2. Main Timeline Chapters
        const mainFrame = f - introFrames;
        const { act, actIndex, beat, localFrame } = findActiveActAndBeat(
          plan30,
          mainFrame
        );
        const camera = computeContinuousCamera(plan30, mainFrame, nodeMap, edgeMap);

        if (act.twoDSceneCode && compiled2DMap.has(act.id)) {
          c.scale(EXPORT_WIDTH / 1920, EXPORT_HEIGHT / 1080);
          const kit2d = createTldr2DKit();
          kit2d.clear(c);
          try {
            compiled2DMap
              .get(act.id)!
              .draw(c, kit2d, buildTwoDSceneContext(plan30, act, localFrame));
          } catch {
            // keep frame clean
          }
        } else if (act.threeSceneCode) {
          const ctx3d = buildThreeSceneContext(plan30, act, localFrame);
          if (mountedKey !== act.id) {
            clearThreeScene();
            introUpdater = null;
            threeCamera.position.set(0, 1.5, 11);
            threeCamera.fov = 42;
            threeCamera.lookAt(0, 0, 0);
            threeCamera.updateProjectionMatrix();
            try {
              const compiled = compileThreeScene(act.threeSceneCode);
              const state =
                compiled.setup(THREE, threeKit, threeScene, threeCamera, ctx3d) ??
                {};
              activeThreeRuntime = { compiled, state };
            } catch {
              activeThreeRuntime = null;
            }
            mountedKey = act.id;
          }
          if (activeThreeRuntime) {
            try {
              activeThreeRuntime.compiled.update(
                activeThreeRuntime.state,
                THREE,
                threeKit,
                threeScene,
                threeCamera,
                ctx3d
              );
              threeCamera.updateProjectionMatrix();
            } catch {
              // ignore single frame warning
            }
          }
          glRenderer.render(threeScene, threeCamera);
          c.drawImage(glCanvas, 0, 0, EXPORT_WIDTH, EXPORT_HEIGHT);

          c.scale(EXPORT_WIDTH / 1920, EXPORT_HEIGHT / 1080);
          drawThreeHud2D(c, beat.headline?.trim() || act.title);
        } else {
          // Crisp 2D Architecture, Request Flow, or Verified Shiki Code Walkthrough
          c.scale(EXPORT_WIDTH / 1920, EXPORT_HEIGHT / 1080);
          drawNumberPlane2D(c, camera);
          const isCode = act.type === "code_lens";
          drawArchitectureGraph2D(
            c,
            plan30,
            camera,
            act,
            beat,
            localFrame,
            mainFrame,
            EXPORT_FPS,
            isCode ? 0.22 : 1
          );
          if (isCode) {
            drawCodeLens2D(c, plan30, beat, localFrame, EXPORT_FPS, 1);
          }
        }

        // Top hairline progress bar, chapter watermark & karaoke captions
        drawKineticCaptions2D(
          c,
          plan30,
          act,
          actIndex,
          localFrame,
          mainFrame,
          plan30.totalDurationInFrames,
          EXPORT_FPS,
          showCaptions
        );
      }

      c.restore();

      // Encode frame via hardware WebCodecs VideoEncoder
      const vFrame = new VideoFrame(compCanvas, {
        timestamp: f * frameDurationUs,
        duration: frameDurationUs,
      });
      videoEncoder.encode(vFrame, { keyFrame: f % 60 === 0 });
      vFrame.close();

      // Yield cleanly so UI stays silky responsive & avoid encoder backpressure spikes
      if (f % 6 === 0 || videoEncoder.encodeQueueSize > 8) {
        while (videoEncoder.encodeQueueSize > 12) {
          await new Promise((r) => setTimeout(r, 4));
          if (signal?.aborted) throw new Error("Export cancelled");
        }
        const elapsedSec = Math.max((performance.now() - startedAt) / 1000, 0.1);
        const encFps = Math.round((f + 1) / elapsedSec);
        const pct = Math.min(97, Math.max(8, Math.round(8 + (f / totalFrames) * 89)));
        onProgress?.({
          phase: "rendering",
          progress: pct,
          fps: encFps,
          message: `Exporting in browser (GPU) ${pct}% · ${encFps} fps`,
        });
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    onProgress?.({
      phase: "finalizing",
      progress: 98,
      message: "Finalizing MP4 container…",
    });

    await videoEncoder.flush();
    videoEncoder.close();
    muxer.finalize();

    const blob = new Blob([target.buffer], { type: "video/mp4" });
    const filename = `tldr-${plan30.repo.owner}-${plan30.repo.name}.mp4`.replace(
      /[^a-zA-Z0-9._-]/g,
      "-"
    );
    return { blob, filename };
  } finally {
    if (videoEncoder.state !== "closed") {
      try {
        videoEncoder.close();
      } catch {}
    }
    clearThreeScene();
    glRenderer.dispose();
  }
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
