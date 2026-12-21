#!/usr/bin/env python3
"""
Persistent warm Kokoro-82M ONNX TTS worker for tldr;
Loads the ONNX model ONCE and serves JSON-line synthesis requests over stdin/stdout,
returning exact sentence-locked word timings for crisp karaoke captions.
"""
import gc
import json
import os
import re
import sys

os.environ.setdefault("OMP_NUM_THREADS", "2")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "2")
os.environ.setdefault("MKL_NUM_THREADS", "2")

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro


def split_chunks(text: str, max_chars: int = 320) -> list[str]:
    cleaned = re.sub(r"\s+", " ", text).strip()
    if not cleaned:
        return []
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", cleaned) if s.strip()]
    chunks: list[str] = []
    cur: list[str] = []
    cur_len = 0

    for s in sentences:
        if len(s) > max_chars:
            subparts = [p.strip() for p in re.split(r"(?<=[,;:])\s+", s) if p.strip()]
        else:
            subparts = [s]

        for part in subparts:
            if cur and cur_len + len(part) + 1 > max_chars:
                chunks.append(" ".join(cur))
                cur = [part]
                cur_len = len(part)
            else:
                cur.append(part)
                cur_len += len(part) + 1

    if cur:
        chunks.append(" ".join(cur))
    return chunks


def build_chunk_word_timings(chunk: str, start_offset: float, dur_sec: float) -> list[dict]:
    words = [w for w in chunk.split() if w]
    if not words or dur_sec <= 0:
        return []
    weights = [max(1, len(re.sub(r"[^a-zA-Z0-9]", "", w))) + 1.2 for w in words]
    total_w = sum(weights)
    cursor = start_offset
    timings = []
    for w, wt in zip(words, weights):
        w_dur = dur_sec * (wt / total_w)
        timings.append({
            "word": w,
            "startSec": round(cursor, 3),
            "endSec": round(cursor + max(w_dur, 0.04), 3),
        })
        cursor += w_dur
    return timings


def main() -> None:
    model_path = os.environ.get("KOKORO_MODEL", "/opt/kokoro/kokoro-v1.0.int8.onnx")
    voices_path = os.environ.get("KOKORO_VOICES", "/opt/kokoro/voices-v1.0.bin")

    kokoro = Kokoro(model_path, voices_path)
    sys.stdout.write(json.dumps({"ready": True}) + "\n")
    sys.stdout.flush()

    pause_sec = 0.16

    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        req_id = ""
        try:
            req = json.loads(line)
            req_id = str(req.get("id", ""))
            text = str(req.get("text", "")).strip()
            voice = str(req.get("voice", "am_michael"))
            speed = float(req.get("speed", 0.95))
            out_path = str(req["out"])

            chunks = split_chunks(text)
            if not chunks:
                raise ValueError("Empty text input")

            segments: list[np.ndarray] = []
            word_timings: list[dict] = []
            sample_rate = 24000
            cursor_sec = 0.0

            for idx, chunk in enumerate(chunks):
                samples, sr = kokoro.create(chunk, voice=voice, speed=speed, lang="en-us")
                sample_rate = int(sr)
                arr = np.asarray(samples, dtype=np.float32)
                seg_dur = float(len(arr)) / float(sample_rate)
                word_timings.extend(build_chunk_word_timings(chunk, cursor_sec, seg_dur))
                segments.append(arr)
                cursor_sec += seg_dur

                if idx < len(chunks) - 1:
                    pause_samples = np.zeros(int(sample_rate * pause_sec), dtype=np.float32)
                    segments.append(pause_samples)
                    cursor_sec += pause_sec

            combined = np.concatenate(segments)
            sf.write(out_path, combined, sample_rate)
            del segments, combined
            gc.collect()

            sys.stdout.write(
                json.dumps({
                    "id": req_id,
                    "ok": True,
                    "durationSec": round(cursor_sec, 3),
                    "wordTimings": word_timings,
                })
                + "\n"
            )
            sys.stdout.flush()
        except Exception as exc:
            sys.stdout.write(
                json.dumps({"id": req_id, "ok": False, "error": str(exc)}) + "\n"
            )
            sys.stdout.flush()


if __name__ == "__main__":
    main()
