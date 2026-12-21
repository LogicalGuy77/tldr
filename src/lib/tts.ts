import { execFile, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { parseBuffer } from "music-metadata";
import type {
  NarratorTone,
  ResolvedTtsProvider,
  TtsProviderChoice,
  WordTiming,
} from "./schema";

const execFileAsync = promisify(execFile);
const KOKORO_PYTHON =
  process.env.KOKORO_PYTHON?.trim() || "/opt/kokoro-venv/bin/python";
const KOKORO_MODEL =
  process.env.KOKORO_MODEL?.trim() || "/opt/kokoro/kokoro-v1.0.int8.onnx";
const KOKORO_VOICES =
  process.env.KOKORO_VOICES?.trim() || "/opt/kokoro/voices-v1.0.bin";
const PIPER_BIN = process.env.PIPER_BIN?.trim() || "/opt/piper/piper";
const PIPER_MODEL =
  process.env.PIPER_MODEL?.trim() || "/opt/piper/voices/en_US-ryan-high.onnx";

function pickKokoroVoice(tone: NarratorTone): string {
  switch (tone) {
    case "staff_engineer":
      return "am_fenrir";
    case "executive_pitch":
      return "af_heart";
    case "3b1b_intuitive":
    default:
      return "am_michael";
  }
}

export async function isKokoroAvailable(): Promise<boolean> {
  try {
    await fs.access(KOKORO_PYTHON);
    await fs.access(KOKORO_MODEL);
    await fs.access(KOKORO_VOICES);
    return true;
  } catch {
    return false;
  }
}

export async function diagnoseKokoro(): Promise<{
  available: boolean;
  detail: string;
}> {
  const ready = await isKokoroAvailable();
  if (!ready) {
    return {
      available: false,
      detail: `Missing ${KOKORO_PYTHON} or ${KOKORO_MODEL}`,
    };
  }
  return {
    available: true,
    detail: "Kokoro-82M INT8 ONNX ready (am_michael / am_fenrir / af_heart)",
  };
}

interface KokoroWorkerResponse {
  id?: string;
  ready?: boolean;
  ok?: boolean;
  durationSec?: number;
  wordTimings?: WordTiming[];
  error?: string;
}

class WarmKokoroWorker {
  private proc: ReturnType<typeof spawn> | null = null;
  private readyPromise: Promise<void> | null = null;
  private lineBuffer = "";
  private pending = new Map<
    string,
    { resolve: (r: KokoroWorkerResponse) => void; reject: (e: Error) => void }
  >();
  private queue: Promise<void> = Promise.resolve();

  private ensureStarted(): Promise<void> {
    if (this.proc && !this.proc.killed && this.readyPromise) {
      return this.readyPromise;
    }

    const scriptPath = path.join(process.cwd(), "src", "lib", "kokoro_worker.py");
    this.lineBuffer = "";
    const child = spawn(KOKORO_PYTHON, [scriptPath], {
      env: {
        ...process.env,
        KOKORO_MODEL,
        KOKORO_VOICES,
        OMP_NUM_THREADS: "2",
        OPENBLAS_NUM_THREADS: "2",
        MKL_NUM_THREADS: "2",
        ONNXRUNTIME_DISABLE_CPU_ARENA: "1",
      },
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.proc = child;

    let stderrTail = "";
    child.stderr?.on("data", (d: Buffer) => {
      stderrTail = (stderrTail + d.toString("utf8")).slice(-1200);
    });

    this.readyPromise = new Promise<void>((resolveReady, rejectReady) => {
      let isReady = false;
      const timer = setTimeout(() => {
        if (!isReady) {
          child.kill();
          rejectReady(new Error(`Kokoro worker startup timeout: ${stderrTail}`));
        }
      }, 45_000);

      child.stdout?.on("data", (chunk: Buffer) => {
        this.lineBuffer += chunk.toString("utf8");
        const lines = this.lineBuffer.split("\n");
        this.lineBuffer = lines.pop() ?? "";
        for (const raw of lines) {
          const trimmed = raw.trim();
          if (!trimmed) continue;
          try {
            const msg = JSON.parse(trimmed) as KokoroWorkerResponse;
            if (msg.ready && !isReady) {
              isReady = true;
              clearTimeout(timer);
              resolveReady();
              continue;
            }
            if (msg.id && this.pending.has(msg.id)) {
              const entry = this.pending.get(msg.id)!;
              this.pending.delete(msg.id);
              if (msg.ok) entry.resolve(msg);
              else entry.reject(new Error(msg.error || "Kokoro synthesis failed"));
            }
          } catch {
            // ignore non-JSON log lines
          }
        }
      });

      child.once("exit", (code) => {
        clearTimeout(timer);
        this.proc = null;
        this.readyPromise = null;
        const err = new Error(`Kokoro worker exited (${code}): ${stderrTail}`);
        if (!isReady) rejectReady(err);
        for (const [, p] of this.pending) p.reject(err);
        this.pending.clear();
      });
    });

    return this.readyPromise;
  }

  public synthesize(
    text: string,
    voice: string,
    outWavPath: string
  ): Promise<KokoroWorkerResponse> {
    const run = async () => {
      await this.ensureStarted();
      if (!this.proc?.stdin) {
        throw new Error("Kokoro worker stdin unavailable");
      }
      const id = crypto.randomBytes(6).toString("hex");
      return await new Promise<KokoroWorkerResponse>((resolve, reject) => {
        const timeout = setTimeout(() => {
          this.pending.delete(id);
          reject(new Error("Kokoro synthesis request timed out"));
        }, 180_000);

        this.pending.set(id, {
          resolve: (res) => {
            clearTimeout(timeout);
            resolve(res);
          },
          reject: (err) => {
            clearTimeout(timeout);
            reject(err);
          },
        });

        this.proc!.stdin!.write(
          JSON.stringify({ id, text, voice, speed: 0.95, out: outWavPath }) + "\n"
        );
      });
    };

    // Serialize requests through the single warm worker (zero RAM spikes!)
    const next = this.queue.then(run, run);
    this.queue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }
}

const kokoroGlobal = globalThis as unknown as {
  __tldrKokoroWorker?: WarmKokoroWorker;
};

function getWarmKokoroWorker(): WarmKokoroWorker {
  return (kokoroGlobal.__tldrKokoroWorker ??= new WarmKokoroWorker());
}

async function synthesizeKokoroLocal(
  text: string,
  tone: NarratorTone
): Promise<SynthesisResult> {
  const id = crypto.randomBytes(6).toString("hex");
  const wavPath = path.join(os.tmpdir(), `tldr-kokoro-${id}.wav`);
  const mp3Path = path.join(os.tmpdir(), `tldr-kokoro-${id}.mp3`);
  const voice = pickKokoroVoice(tone);

  try {
    const workerRes = await getWarmKokoroWorker().synthesize(text, voice, wavPath);

    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-loglevel",
        "error",
        "-i",
        wavPath,
        "-ac",
        "1",
        "-ar",
        "24000",
        "-b:a",
        "96k",
        mp3Path,
      ],
      { timeout: 60_000 }
    );

    const audioBuffer = await fs.readFile(mp3Path);
    if (audioBuffer.length < 512) {
      throw new Error("Kokoro TTS produced empty MP3 output");
    }

    const durationSec =
      workerRes.durationSec && workerRes.durationSec > 0.2
        ? workerRes.durationSec
        : await measureMp3DurationSec(audioBuffer, text);

    return {
      audioBuffer,
      durationSec,
      provider: "kokoro_local",
      voiceName: `${voice} (Kokoro-82M)`,
      wordTimings: workerRes.wordTimings ?? [],
    };
  } finally {
    await fs.rm(wavPath, { force: true }).catch(() => {});
    await fs.rm(mp3Path, { force: true }).catch(() => {});
  }
}

export async function isPiperAvailable(): Promise<boolean> {
  try {
    await fs.access(PIPER_BIN);
    await fs.access(PIPER_MODEL);
    return true;
  } catch {
    return false;
  }
}

export async function diagnosePiper(): Promise<{
  available: boolean;
  versionOrError: string;
}> {
  const available = await isPiperAvailable();
  if (!available) {
    return { available: false, versionOrError: `Missing ${PIPER_BIN} or ${PIPER_MODEL}` };
  }
  try {
    const piperDir = path.dirname(PIPER_BIN);
    const { stdout, stderr } = await execFileAsync(PIPER_BIN, ["--version"], {
      cwd: piperDir,
      env: {
        ...process.env,
        LD_LIBRARY_PATH: `${piperDir}${process.env.LD_LIBRARY_PATH ? `:${process.env.LD_LIBRARY_PATH}` : ""}`,
      },
      timeout: 8000,
    });
    return {
      available: true,
      versionOrError: (stdout || stderr || "ok").trim().slice(0, 120),
    };
  } catch (err) {
    const e = err as { stderr?: string; message?: string };
    return {
      available: false,
      versionOrError: (e.stderr || e.message || "piper failed").trim().slice(0, 220),
    };
  }
}

async function synthesizePiperLocal(text: string): Promise<SynthesisResult> {
  const id = crypto.randomBytes(6).toString("hex");
  const wavPath = path.join(os.tmpdir(), `tldr-tts-${id}.wav`);
  const mp3Path = path.join(os.tmpdir(), `tldr-tts-${id}.mp3`);
  const piperDir = path.dirname(PIPER_BIN);

  try {
    // Run standalone Piper neural TTS with LD_LIBRARY_PATH pointing to bundled ONNX/espeak libs
    await new Promise<void>((resolve, reject) => {
      const child = spawn(
        PIPER_BIN,
        ["--model", PIPER_MODEL, "--length_scale", "1.06", "--output_file", wavPath],
        {
          cwd: piperDir,
          env: {
            ...process.env,
            LD_LIBRARY_PATH: `${piperDir}${process.env.LD_LIBRARY_PATH ? `:${process.env.LD_LIBRARY_PATH}` : ""}`,
          },
          stdio: ["pipe", "ignore", "pipe"],
        }
      );
      let errBuf = "";
      child.stderr.on("data", (d: Buffer) => {
        errBuf += d.toString("utf8");
      });
      child.on("error", reject);
      child.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`Piper exited ${code}: ${errBuf.slice(-300)}`));
      });
      child.stdin.write(text);
      child.stdin.end();
    });

    // Encode WAV -> compact 64kbps mono MP3 via ffmpeg
    await execFileAsync(
      "ffmpeg",
      ["-y", "-loglevel", "error", "-i", wavPath, "-ac", "1", "-ar", "24000", "-b:a", "64k", mp3Path],
      { timeout: 60_000 }
    );

    const audioBuffer = await fs.readFile(mp3Path);
    if (audioBuffer.length < 512) {
      throw new Error("Piper TTS produced empty MP3 output");
    }

    const durationSec = await measureMp3DurationSec(audioBuffer, text);
    return {
      audioBuffer,
      durationSec,
      provider: "piper_local",
      voiceName: "en_US-ryan-high (Piper Neural)",
      wordTimings: [],
    };
  } finally {
    await fs.rm(wavPath, { force: true }).catch(() => {});
    await fs.rm(mp3Path, { force: true }).catch(() => {});
  }
}

export interface SynthesisResult {
  audioBuffer: Buffer;
  durationSec: number;
  provider: ResolvedTtsProvider;
  voiceName: string;
  wordTimings: WordTiming[];
}

function escapeXmlForSsml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function cleanSpokenText(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/->/g, " to ")
    .trim();
}

async function measureMp3DurationSec(buffer: Buffer, fallbackText: string): Promise<number> {
  try {
    const metadata = await parseBuffer(buffer, { mimeType: "audio/mpeg" });
    if (metadata.format.duration && metadata.format.duration > 0.2) {
      return metadata.format.duration;
    }
  } catch {
    // Fallback to byte-rate / word-rate heuristic
  }
  const words = fallbackText.split(/\s+/).filter(Boolean).length;
  return Math.max(1.8, words / 2.6);
}

function buildWordsFromCharAlignment(
  characters: string[],
  starts: number[],
  ends: number[]
): WordTiming[] {
  const words: WordTiming[] = [];
  let current = "";
  let wordStart = -1;
  let wordEnd = 0;

  for (let i = 0; i < characters.length; i++) {
    const ch = characters[i];
    const s = starts[i] ?? wordEnd;
    const e = ends[i] ?? s;

    if (/\s/.test(ch)) {
      if (current.length > 0) {
        words.push({ word: current, startSec: wordStart, endSec: wordEnd });
        current = "";
        wordStart = -1;
      }
    } else {
      if (wordStart < 0) wordStart = s;
      current += ch;
      wordEnd = Math.max(e, wordStart + 0.04);
    }
  }

  if (current.length > 0 && wordStart >= 0) {
    words.push({ word: current, startSec: wordStart, endSec: wordEnd });
  }

  return words;
}

async function synthesizeElevenLabs(
  text: string,
  tone: NarratorTone
): Promise<SynthesisResult> {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("ELEVENLABS_API_KEY not configured");
  }

  // Default warm documentary voices (overridable via ELEVENLABS_VOICE_ID)
  const voiceId =
    process.env.ELEVENLABS_VOICE_ID?.trim() ||
    (tone === "staff_engineer" ? "TxGEqnHWrfWFTfGW9XjX" : "pNInz6obpgDQGcFmaJgB");

  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps`,
    {
      method: "POST",
      headers: {
        "xi-api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        text,
        model_id: "eleven_flash_v2_5",
        output_format: "mp3_44100_128",
        voice_settings: {
          stability: 0.55,
          similarity_boost: 0.78,
          style: 0.15,
        },
      }),
      signal: AbortSignal.timeout(20_000),
    }
  );

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`ElevenLabs HTTP ${res.status}: ${detail.slice(0, 160)}`);
  }

  const data = (await res.json()) as {
    audio_base64: string;
    alignment?: {
      characters: string[];
      character_start_times_seconds: number[];
      character_end_times_seconds: number[];
    };
  };

  const audioBuffer = Buffer.from(data.audio_base64, "base64");
  const wordTimings = data.alignment
    ? buildWordsFromCharAlignment(
        data.alignment.characters,
        data.alignment.character_start_times_seconds,
        data.alignment.character_end_times_seconds
      )
    : [];

  const durationSec = await measureMp3DurationSec(audioBuffer, text);

  return {
    audioBuffer,
    durationSec,
    provider: "elevenlabs",
    voiceName: `ElevenLabs (${voiceId.slice(0, 8)})`,
    wordTimings,
  };
}

function splitTextByCharLimit(text: string, maxChars = 1350): string[] {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length <= 1) return [text.slice(0, maxChars)];

  const chunks: string[] = [];
  let cur: string[] = [];
  let curLen = 0;

  for (const s of sentences) {
    if (cur.length > 0 && curLen + s.length + 1 > maxChars) {
      chunks.push(cur.join(" "));
      cur = [s];
      curLen = s.length;
    } else {
      cur.push(s);
      curLen += s.length + 1;
    }
  }
  if (cur.length > 0) chunks.push(cur.join(" "));
  return chunks;
}

function buildCalibratedWordTimings(
  chunk: string,
  offsetSec: number,
  durSec: number
): WordTiming[] {
  const words = chunk.split(/\s+/).filter(Boolean);
  if (words.length === 0 || durSec <= 0) return [];
  const weights = words.map(
    (w) => Math.max(1, w.replace(/[^a-zA-Z0-9]/g, "").length) + 1.2
  );
  const totalW = weights.reduce((a, b) => a + b, 0);
  let cursor = offsetSec;
  return words.map((word, idx) => {
    const wDur = durSec * (weights[idx] / totalW);
    const startSec = Math.round(cursor * 1000) / 1000;
    const endSec = Math.round((cursor + Math.max(wDur, 0.04)) * 1000) / 1000;
    cursor += wDur;
    return { word, startSec, endSec };
  });
}

async function synthesizeDeepgramChunk(
  chunkText: string,
  model: string,
  apiKey: string
): Promise<Buffer> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(
        `https://api.deepgram.com/v1/speak?model=${encodeURIComponent(model)}&encoding=mp3`,
        {
          method: "POST",
          headers: {
            Authorization: `Token ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ text: chunkText }),
          signal: AbortSignal.timeout(60_000),
        }
      );

      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new Error(`Deepgram HTTP ${res.status}: ${detail.slice(0, 160)}`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 256) {
        throw new Error("Deepgram returned empty MP3 chunk");
      }
      return buf;
    } catch (err) {
      lastErr = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 400));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Deepgram chunk failed");
}

async function synthesizeDeepgram(
  text: string,
  tone: NarratorTone
): Promise<SynthesisResult> {
  const apiKey = process.env.DEEPGRAM_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("DEEPGRAM_API_KEY not configured");
  }

  const model =
    process.env.DEEPGRAM_TTS_MODEL?.trim() ||
    (tone === "staff_engineer"
      ? "aura-2-orion-en"
      : tone === "executive_pitch"
      ? "aura-2-thalia-en"
      : "aura-2-apollo-en");

  // Short <=450-char sentence chunks (~4-6s each on Deepgram) synthesized 3 at a time -> ~7s per chapter!
  const chunks = splitTextByCharLimit(text, 450);
  const chunkBuffers: Buffer[] = new Array(chunks.length);
  const maxParallel = 3;
  let cursor = 0;

  const worker = async () => {
    while (cursor < chunks.length) {
      const idx = cursor++;
      chunkBuffers[idx] = await synthesizeDeepgramChunk(chunks[idx], model, apiKey);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(maxParallel, chunks.length) }, worker)
  );

  const wordTimings: WordTiming[] = [];
  let offsetSec = 0;
  for (let i = 0; i < chunks.length; i++) {
    const chunkDur = await measureMp3DurationSec(chunkBuffers[i], chunks[i]);
    wordTimings.push(...buildCalibratedWordTimings(chunks[i], offsetSec, chunkDur));
    offsetSec += chunkDur;
  }

  const audioBuffer = Buffer.concat(chunkBuffers);
  const durationSec = Math.max(
    await measureMp3DurationSec(audioBuffer, text),
    offsetSec * 0.95
  );

  return {
    audioBuffer,
    durationSec,
    provider: "deepgram",
    voiceName: `${model} (Deepgram Aura-2)`,
    wordTimings,
  };
}

function pickEdgeVoice(tone: NarratorTone): string {
  switch (tone) {
    case "staff_engineer":
      return "en-US-BrianNeural";
    case "executive_pitch":
      return "en-US-ChristopherNeural";
    case "3b1b_intuitive":
    default:
      return "en-US-AndrewNeural";
  }
}

async function synthesizeEdgeOnce(
  text: string,
  voiceName: string
): Promise<SynthesisResult> {
  const tts = new MsEdgeTTS({
    connectionTimeoutMs: 10000,
    synthesisTimeoutMs: 50000,
  });

  try {
    await tts.setMetadata(voiceName, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3, {
      wordBoundaryEnabled: true,
    });

    const escaped = escapeXmlForSsml(text);
    // Unhurried, calm teacher cadence (-6% rate)
    const { audioStream, metadataStream } = tts.toStream(escaped, { rate: "-6%" });

    const audioChunks: Buffer[] = [];
    const wordTimings: WordTiming[] = [];

    metadataStream?.on("data", (chunk: Buffer) => {
      try {
        const parsed = JSON.parse(chunk.toString("utf8")) as {
          Metadata?: Array<{
            Type?: string;
            Data?: {
              Offset?: number;
              Duration?: number;
              text?: { Text?: string };
            };
          }>;
        };
        for (const item of parsed.Metadata ?? []) {
          if (item.Type === "WordBoundary" && item.Data?.text?.Text) {
            const startSec = (item.Data.Offset ?? 0) / 10_000_000;
            const durSec = Math.max((item.Data.Duration ?? 0) / 10_000_000, 0.04);
            wordTimings.push({
              word: item.Data.text.Text,
              startSec,
              endSec: startSec + durSec,
            });
          }
        }
      } catch {
        // Ignore partial non-JSON chunks
      }
    });

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      const fail = (err: Error) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      };
      audioStream.on("data", (c: Buffer) => audioChunks.push(c));
      audioStream.once("end", done);
      audioStream.once("close", done);
      audioStream.once("error", fail);
    });

    const audioBuffer = Buffer.concat(audioChunks);
    if (audioBuffer.length < 512) {
      throw new Error("Edge TTS returned empty audio stream");
    }

    const durationSec = await measureMp3DurationSec(audioBuffer, text);

    return {
      audioBuffer,
      durationSec,
      provider: "edge_tts",
      voiceName,
      wordTimings,
    };
  } finally {
    tts.close();
  }
}

function splitIntoTtsChunks(text: string, maxWords = 68): string[] {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length <= 1) return [text];

  const chunks: string[] = [];
  let current: string[] = [];
  let currentWords = 0;

  for (const s of sentences) {
    const w = s.split(/\s+/).filter(Boolean).length;
    if (current.length > 0 && currentWords + w > maxWords) {
      chunks.push(current.join(" "));
      current = [s];
      currentWords = w;
    } else {
      current.push(s);
      currentWords += w;
    }
  }
  if (current.length > 0) {
    chunks.push(current.join(" "));
  }
  return chunks;
}

async function synthesizeEdgeChunkWithRetry(
  chunkText: string,
  primaryVoice: string
): Promise<SynthesisResult> {
  const voices = [primaryVoice, primaryVoice, "en-US-AndrewNeural"];
  let lastErr: unknown;
  for (let attempt = 0; attempt < voices.length; attempt++) {
    try {
      return await synthesizeEdgeOnce(chunkText, voices[attempt]);
    } catch (err) {
      lastErr = err;
      if (attempt < voices.length - 1) {
        await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
      }
    }
  }
  throw lastErr instanceof Error
    ? lastErr
    : new Error("Edge TTS chunk synthesis failed after retries");
}

async function synthesizeEdgeWithRetry(
  text: string,
  tone: NarratorTone
): Promise<SynthesisResult> {
  const voice = pickEdgeVoice(tone);
  const chunks = splitIntoTtsChunks(text, 68);

  if (chunks.length === 1) {
    return synthesizeEdgeChunkWithRetry(chunks[0], voice);
  }

  const buffers: Buffer[] = [];
  const combinedWords: WordTiming[] = [];
  let offsetSec = 0;
  let resolvedVoice = voice;

  for (const chunk of chunks) {
    const part = await synthesizeEdgeChunkWithRetry(chunk, voice);
    resolvedVoice = part.voiceName;
    buffers.push(part.audioBuffer);
    for (const wt of part.wordTimings) {
      combinedWords.push({
        word: wt.word,
        startSec: wt.startSec + offsetSec,
        endSec: wt.endSec + offsetSec,
      });
    }
    offsetSec += part.durationSec;
  }

  const audioBuffer = Buffer.concat(buffers);
  const durationSec = await measureMp3DurationSec(audioBuffer, text);

  return {
    audioBuffer,
    durationSec: Math.max(durationSec, offsetSec * 0.95),
    provider: "edge_tts",
    voiceName: resolvedVoice,
    wordTimings: combinedWords,
  };
}

export async function synthesizeNarration(
  rawText: string,
  tone: NarratorTone,
  choice: TtsProviderChoice = "auto"
): Promise<SynthesisResult> {
  const text = cleanSpokenText(rawText);
  if (!text) {
    throw new Error("Cannot synthesize empty narration text.");
  }

  const attempts: Array<{ name: string; run: () => Promise<SynthesisResult> }> = [];

  const [kokoroReady, piperReady] = await Promise.all([
    isKokoroAvailable(),
    isPiperAvailable(),
  ]);

  if (choice === "elevenlabs") {
    attempts.push(
      { name: "elevenlabs", run: () => synthesizeElevenLabs(text, tone) },
      { name: "deepgram", run: () => synthesizeDeepgram(text, tone) },
      ...(kokoroReady ? [{ name: "kokoro_local", run: () => synthesizeKokoroLocal(text, tone) }] : []),
      ...(piperReady ? [{ name: "piper_local", run: () => synthesizePiperLocal(text) }] : []),
      { name: "edge_tts", run: () => synthesizeEdgeWithRetry(text, tone) }
    );
  } else if (choice === "deepgram") {
    attempts.push(
      { name: "deepgram", run: () => synthesizeDeepgram(text, tone) },
      ...(kokoroReady ? [{ name: "kokoro_local", run: () => synthesizeKokoroLocal(text, tone) }] : []),
      ...(piperReady ? [{ name: "piper_local", run: () => synthesizePiperLocal(text) }] : []),
      { name: "edge_tts", run: () => synthesizeEdgeWithRetry(text, tone) }
    );
  } else if (choice === "edge_tts") {
    attempts.push(
      { name: "edge_tts", run: () => synthesizeEdgeWithRetry(text, tone) },
      ...(kokoroReady ? [{ name: "kokoro_local", run: () => synthesizeKokoroLocal(text, tone) }] : []),
      ...(piperReady ? [{ name: "piper_local", run: () => synthesizePiperLocal(text) }] : [])
    );
  } else {
    // "auto": ElevenLabs -> Deepgram (0 MB RAM, studio quality!) -> Piper (low-RAM 85MB) -> Kokoro (only if no cloud key) -> Edge
    const hasCloudKey = Boolean(
      process.env.ELEVENLABS_API_KEY?.trim() || process.env.DEEPGRAM_API_KEY?.trim()
    );
    if (process.env.ELEVENLABS_API_KEY?.trim()) {
      attempts.push({ name: "elevenlabs", run: () => synthesizeElevenLabs(text, tone) });
    }
    if (process.env.DEEPGRAM_API_KEY?.trim()) {
      attempts.push({ name: "deepgram", run: () => synthesizeDeepgram(text, tone) });
    }
    if (!hasCloudKey && kokoroReady) {
      attempts.push({ name: "kokoro_local", run: () => synthesizeKokoroLocal(text, tone) });
    }
    if (piperReady) {
      attempts.push({ name: "piper_local", run: () => synthesizePiperLocal(text) });
    }
    attempts.push({ name: "edge_tts", run: () => synthesizeEdgeWithRetry(text, tone) });
  }

  const errors: string[] = [];
  for (const attempt of attempts) {
    try {
      return await attempt.run();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[TTS:${attempt.name}] failed:`, msg);
      errors.push(`${attempt.name}: ${msg}`);
    }
  }

  throw new Error(
    `All TTS providers failed (kokoroReady=${kokoroReady}, piperReady=${piperReady}) -> ${errors.join(" | ")}`
  );
}
