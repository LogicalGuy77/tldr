#!/usr/bin/env python3
"""
Self-hosted Kokoro-82M ONNX TTS synthesizer for tldr;
Splits long narrations cleanly at sentence boundaries to stay well under
Kokoro's 510-phoneme per-pass window and outputs a crisp 24kHz WAV file.
"""
import argparse
import gc
import os
import re
import sys

# Cap BLAS/OpenMP threads BEFORE importing numpy/onnxruntime to prevent RAM ballooning on multi-core hosts
os.environ.setdefault("OMP_NUM_THREADS", "2")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "2")
os.environ.setdefault("MKL_NUM_THREADS", "2")

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro


def split_chunks(text: str, max_chars: int = 340) -> list[str]:
    cleaned = re.sub(r"\s+", " ", text).strip()
    if not cleaned:
        return []
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", cleaned) if s.strip()]
    chunks: list[str] = []
    cur: list[str] = []
    cur_len = 0

    for s in sentences:
        # Hard-split any unusually long run-on sentence on commas/semicolons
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


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default=os.environ.get("KOKORO_MODEL", "/opt/kokoro/kokoro-v1.0.int8.onnx"))
    parser.add_argument("--voices", default=os.environ.get("KOKORO_VOICES", "/opt/kokoro/voices-v1.0.bin"))
    parser.add_argument("--voice", default="am_michael")
    parser.add_argument("--speed", type=float, default=0.95)
    parser.add_argument("--text-file", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()

    with open(args.text_file, "r", encoding="utf-8") as f:
        text = f.read().strip()

    chunks = split_chunks(text)
    if not chunks:
        sys.exit("Empty text input")

    kokoro = Kokoro(args.model, args.voices)
    segments: list[np.ndarray] = []
    sample_rate = 24000
    pause_samples = np.zeros(int(sample_rate * 0.16), dtype=np.float32)

    for idx, chunk in enumerate(chunks):
        samples, sr = kokoro.create(chunk, voice=args.voice, speed=args.speed, lang="en-us")
        sample_rate = int(sr)
        segments.append(np.asarray(samples, dtype=np.float32))
        if idx < len(chunks) - 1:
            segments.append(pause_samples)

    combined = np.concatenate(segments)
    sf.write(args.out, combined, sample_rate)


if __name__ == "__main__":
    main()
