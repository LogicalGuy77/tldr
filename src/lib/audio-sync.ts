import fs from "node:fs/promises";
import path from "node:path";
import {
  VIDEO_FPS,
  type Act,
  type Beat,
  type CaptionCue,
  type ResolvedTtsProvider,
  type TtsProviderChoice,
  type VideoPlan,
  type WordTiming,
} from "./schema";
import { getProjectDir, saveProjectPlan } from "./storage";
import { uploadObject } from "./supabase-storage";
import { synthesizeNarration, type SynthesisResult } from "./tts";

const ACT_BREATH_FRAMES = Math.round(0.9 * VIDEO_FPS); // 0.9s calm contemplative pause between acts
const ACT_TAIL_PADDING_FRAMES = Math.round(0.6 * VIDEO_FPS); // 0.6s breathing tail after speech ends

function countSpokenWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function spokenWeight(text: string): number {
  const cleaned = text.trim();
  const pauseWeight = (cleaned.match(/[.,!?;:]/g) ?? []).length * 4;
  return Math.max(cleaned.length + pauseWeight, 10);
}

function alignBeatsToAudio(
  beats: Beat[],
  durationSec: number,
  wordTimings: WordTiming[],
  fps: number
): {
  alignedBeats: Beat[];
  durationInFrames: number;
  usedWordTimestamps: boolean;
} {
  const totalSpeechFrames = Math.max(Math.ceil(durationSec * fps), fps * 2);
  const actDurationInFrames = totalSpeechFrames + ACT_TAIL_PADDING_FRAMES;

  if (beats.length === 1) {
    return {
      alignedBeats: [
        {
          ...beats[0],
          startFrame: 0,
          endFrame: actDurationInFrames,
        },
      ],
      durationInFrames: actDurationInFrames,
      usedWordTimestamps: wordTimings.length > 0,
    };
  }

  // Strategy A: Exact word-boundary alignment when TTS returns word timestamps
  const expectedWordsPerBeat = beats.map((b) => Math.max(countSpokenWords(b.narration), 1));
  const totalExpectedWords = expectedWordsPerBeat.reduce((a, b) => a + b, 0);

  if (wordTimings.length >= Math.max(beats.length, Math.floor(totalExpectedWords * 0.6))) {
    const scale = wordTimings.length / totalExpectedWords;
    const alignedBeats: Beat[] = [];
    let wordCursor = 0;

    for (let i = 0; i < beats.length; i++) {
      const isFirst = i === 0;
      const isLast = i === beats.length - 1;

      const startWordIdx = Math.min(Math.round(wordCursor), wordTimings.length - 1);
      wordCursor += expectedWordsPerBeat[i] * scale;
      const nextWordIdx = Math.min(Math.round(wordCursor), wordTimings.length - 1);

      const startFrame = isFirst
        ? 0
        : Math.max(
            alignedBeats[i - 1].startFrame + 24,
            Math.round(wordTimings[startWordIdx].startSec * fps)
          );

      const endFrame = isLast
        ? actDurationInFrames
        : Math.max(
            startFrame + 24,
            Math.min(
              actDurationInFrames - 24 * (beats.length - 1 - i),
              Math.round(wordTimings[nextWordIdx].startSec * fps)
            )
          );

      alignedBeats.push({
        ...beats[i],
        startFrame,
        endFrame,
      });
    }

    // Ensure contiguous zero-gap beat boundaries
    for (let i = 0; i < alignedBeats.length - 1; i++) {
      alignedBeats[i].endFrame = alignedBeats[i + 1].startFrame;
    }

    return {
      alignedBeats,
      durationInFrames: actDurationInFrames,
      usedWordTimestamps: true,
    };
  }

  // Strategy B: Deterministic spoken-character proportional alignment (zero drift without word timestamps)
  const weights = beats.map((b) => spokenWeight(b.narration));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  let frameCursor = 0;
  const alignedBeats: Beat[] = beats.map((beat, idx) => {
    const isLast = idx === beats.length - 1;
    const sliceFrames = isLast
      ? Math.max(actDurationInFrames - frameCursor, 30)
      : Math.max(30, Math.round((weights[idx] / totalWeight) * totalSpeechFrames));
    const startFrame = frameCursor;
    const endFrame = isLast ? actDurationInFrames : startFrame + sliceFrames;
    frameCursor = endFrame;
    return {
      ...beat,
      startFrame,
      endFrame,
    };
  });

  return {
    alignedBeats,
    durationInFrames: actDurationInFrames,
    usedWordTimestamps: false,
  };
}

function buildSyncedCaptionsForAct(act: Act, fps: number): CaptionCue[] {
  const cues: CaptionCue[] = [];
  const words = act.wordTimings ?? [];
  let cueNum = 1;

  // Build captions STRICTLY per-beat using original punctuated beat.narration!
  // This preserves periods, commas, and dashes AND guarantees two beats/sentences
  // are never glued together into the same caption box.
  for (const beat of act.beats) {
    const punctuatedWords = beat.narration.trim().split(/\s+/).filter(Boolean);
    if (punctuatedWords.length === 0) continue;

    // Collect real TTS word timings falling within this beat's time window
    const beatStartSec = beat.startFrame / fps;
    const beatEndSec = beat.endFrame / fps;
    const beatTimings = words.filter(
      (w) => w.startSec >= beatStartSec - 0.08 && w.startSec < beatEndSec + 0.04
    );

    // Split beat into crisp 7–9 word readable phrases, breaking cleanly on sentence punctuation
    const phrases: Array<{ startIdx: number; endIdx: number; text: string }> = [];
    let idx = 0;
    while (idx < punctuatedWords.length) {
      let endIdx = Math.min(idx + 9, punctuatedWords.length);
      // Avoid leaving a 1-2 word orphan on the next card
      if (punctuatedWords.length - endIdx > 0 && punctuatedWords.length - endIdx <= 2) {
        endIdx = punctuatedWords.length;
      } else {
        for (let j = idx + 3; j < endIdx; j++) {
          if (/[.?!]$/.test(punctuatedWords[j])) {
            endIdx = j + 1;
            break;
          }
        }
      }
      phrases.push({
        startIdx: idx,
        endIdx,
        text: punctuatedWords.slice(idx, endIdx).join(" "),
      });
      idx = endIdx;
    }

    const totalBeatFrames = Math.max(beat.endFrame - beat.startFrame, 1);
    const totalChars = phrases.reduce((a, p) => a + p.text.length, 0) || 1;
    let cursor = beat.startFrame;

    phrases.forEach((phrase, pIdx) => {
      const isLast = pIdx === phrases.length - 1;
      let localStart = cursor;
      let localEnd: number;

      if (beatTimings.length >= punctuatedWords.length * 0.75) {
        const scale = beatTimings.length / punctuatedWords.length;
        const tStartIdx = Math.min(
          Math.floor(phrase.startIdx * scale),
          beatTimings.length - 1
        );
        const tEndIdx = Math.min(
          Math.max(tStartIdx, Math.ceil(phrase.endIdx * scale) - 1),
          beatTimings.length - 1
        );
        localStart =
          pIdx === 0
            ? beat.startFrame
            : Math.max(cursor, Math.round(beatTimings[tStartIdx].startSec * fps));
        localEnd = isLast
          ? beat.endFrame
          : Math.min(
              beat.endFrame,
              Math.max(localStart + 20, Math.round(beatTimings[tEndIdx].endSec * fps) + 4)
            );
      } else {
        const share = phrase.text.length / totalChars;
        localEnd = isLast
          ? beat.endFrame
          : Math.min(
              beat.endFrame,
              Math.max(localStart + 20, Math.round(localStart + totalBeatFrames * share))
            );
      }

      cues.push({
        id: `${act.id}_cap_${cueNum++}`,
        text: phrase.text,
        startFrame: act.startFrame + localStart,
        endFrame: act.startFrame + Math.min(localEnd, act.durationInFrames),
        actId: act.id,
        beatId: beat.id,
      });

      cursor = localEnd;
    });
  }

  return cues;
}

export function rebuildGlobalTimeline(acts: Act[], fps: number): {
  acts: Act[];
  captions: CaptionCue[];
  totalDurationInFrames: number;
} {
  let cursor = 0;
  const timedActs: Act[] = [];
  const allCaptions: CaptionCue[] = [];

  for (const act of acts) {
    const updatedAct: Act = {
      ...act,
      startFrame: cursor,
    };
    timedActs.push(updatedAct);
    allCaptions.push(...buildSyncedCaptionsForAct(updatedAct, fps));
    cursor += updatedAct.durationInFrames + ACT_BREATH_FRAMES;
  }

  return {
    acts: timedActs,
    captions: allCaptions,
    totalDurationInFrames: Math.max(cursor, fps * 10),
  };
}

export interface SyncAudioResult {
  plan: VideoPlan;
  provider: ResolvedTtsProvider;
  voiceName: string;
  synthesisMs: number;
  totalAudioSec: number;
  alignmentMethod: "word_timestamps" | "proportional_duration" | "estimated";
}

export async function synthesizeAndSyncPlanAudio(
  plan: VideoPlan,
  ttsChoice: TtsProviderChoice = "auto"
): Promise<SyncAudioResult> {
  const startedAt = Date.now();
  const audioDir = path.join(getProjectDir(plan.id), "audio");
  await fs.mkdir(audioDir, { recursive: true });

  // Synthesize acts with bounded concurrency (2 at a time) so cloud IPs never hit Edge TTS WSS throttling
  const results: Array<{ act: Act; synth: SynthesisResult }> = new Array(plan.acts.length);
  const maxConcurrent = 2;
  let cursor = 0;

  const worker = async () => {
    while (cursor < plan.acts.length) {
      const idx = cursor++;
      const act = plan.acts[idx];
      const fullActText = act.beats.map((b) => b.narration.trim()).join(" ");
      const synth = await synthesizeNarration(fullActText, plan.tone, ttsChoice);
      const filename = `${act.id}.mp3`;
      await fs.writeFile(path.join(audioDir, filename), synth.audioBuffer);
      await uploadObject(
        `projects/${plan.id}/audio/${filename}`,
        synth.audioBuffer,
        "audio/mpeg"
      );
      results[idx] = { act, synth };
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(maxConcurrent, plan.acts.length) }, worker)
  );

  let usedWordTimestampsCount = 0;
  let totalAudioSec = 0;

  const syncedActs: Act[] = results.map(({ act, synth }) => {
    totalAudioSec += synth.durationSec;
    const aligned = alignBeatsToAudio(
      act.beats,
      synth.durationSec,
      synth.wordTimings,
      plan.fps
    );
    if (aligned.usedWordTimestamps) usedWordTimestampsCount += 1;

    return {
      ...act,
      audioUrl: `/api/media/${plan.id}/${act.id}.mp3`,
      audioDurationSec: Math.round(synth.durationSec * 100) / 100,
      wordTimings: synth.wordTimings,
      durationInFrames: aligned.durationInFrames,
      beats: aligned.alignedBeats,
    };
  });

  const rebuilt = rebuildGlobalTimeline(syncedActs, plan.fps);
  const synthesisMs = Date.now() - startedAt;
  const primaryResult = results[0]?.synth;
  const provider: ResolvedTtsProvider = primaryResult?.provider ?? "edge_tts";
  const voiceName = primaryResult?.voiceName ?? "en-US-AndrewNeural";
  const alignmentMethod =
    usedWordTimestampsCount >= Math.ceil(syncedActs.length / 2)
      ? "word_timestamps"
      : "proportional_duration";

  const updatedPlan: VideoPlan = {
    ...plan,
    acts: rebuilt.acts,
    captions: rebuilt.captions,
    totalDurationInFrames: rebuilt.totalDurationInFrames,
    audio: {
      provider,
      voiceName,
      synthesisMs,
      totalAudioSec: Math.round(totalAudioSec * 10) / 10,
      alignmentMethod,
      ambientBedUrl: "/audio/ambient-bed.wav",
    },
  };

  await saveProjectPlan(updatedPlan);

  return {
    plan: updatedPlan,
    provider,
    voiceName,
    synthesisMs,
    totalAudioSec: Math.round(totalAudioSec * 10) / 10,
    alignmentMethod,
  };
}

// Phase 4 Director's Cut helper: re-synthesize ONLY ONE edited act in ~1.5s!
export async function resyncSingleActAudio(
  plan: VideoPlan,
  actId: string,
  updatedNarrationByBeatId: Record<string, string>,
  ttsChoice: TtsProviderChoice = "auto"
): Promise<VideoPlan> {
  const audioDir = path.join(getProjectDir(plan.id), "audio");
  await fs.mkdir(audioDir, { recursive: true });

  const updatedActs = await Promise.all(
    plan.acts.map(async (act) => {
      if (act.id !== actId) return act;

      const patchedBeats = act.beats.map((b) => ({
        ...b,
        narration: (updatedNarrationByBeatId[b.id] ?? b.narration).trim(),
      }));
      const fullActText = patchedBeats.map((b) => b.narration).join(" ");
      const synth = await synthesizeNarration(fullActText, plan.tone, ttsChoice);
      const versionedFile = `${act.id}-${Date.now()}.mp3`;
      await fs.writeFile(path.join(audioDir, versionedFile), synth.audioBuffer);
      await uploadObject(
        `projects/${plan.id}/audio/${versionedFile}`,
        synth.audioBuffer,
        "audio/mpeg"
      );

      const aligned = alignBeatsToAudio(
        patchedBeats,
        synth.durationSec,
        synth.wordTimings,
        plan.fps
      );

      return {
        ...act,
        audioUrl: `/api/media/${plan.id}/${versionedFile}`,
        audioDurationSec: Math.round(synth.durationSec * 100) / 100,
        wordTimings: synth.wordTimings,
        durationInFrames: aligned.durationInFrames,
        beats: aligned.alignedBeats,
      };
    })
  );

  const rebuilt = rebuildGlobalTimeline(updatedActs, plan.fps);
  const totalAudioSec =
    Math.round(
      rebuilt.acts.reduce((acc, a) => acc + (a.audioDurationSec ?? 0), 0) * 10
    ) / 10;

  const updatedPlan: VideoPlan = {
    ...plan,
    acts: rebuilt.acts,
    captions: rebuilt.captions,
    totalDurationInFrames: rebuilt.totalDurationInFrames,
    audio: plan.audio
      ? {
          ...plan.audio,
          totalAudioSec,
        }
      : undefined,
  };

  await saveProjectPlan(updatedPlan);
  return updatedPlan;
}
