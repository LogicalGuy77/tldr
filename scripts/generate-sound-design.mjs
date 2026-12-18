import fs from "node:fs";
import path from "node:path";

const OUT_DIR = path.join(process.cwd(), "public", "audio");
fs.mkdirSync(OUT_DIR, { recursive: true });

function writeMonoWav(filename, sampleRate, samples) {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16); // PCM chunk size
  buffer.writeUInt16LE(1, 20); // PCM format
  buffer.writeUInt16LE(1, 22); // Mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buffer.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }

  const outPath = path.join(OUT_DIR, filename);
  fs.writeFileSync(outPath, buffer);
  console.log(`Generated ${filename} (${(buffer.length / 1024).toFixed(1)} KB)`);
}

// 1. Warm contemplative ambient pad loop (24s seamless, Cmaj9 -> Am9 -> Fmaj7 -> Em7)
function generateAmbientBed() {
  const sr = 24000;
  const durationSec = 24;
  const total = sr * durationSec;
  const out = new Float32Array(total);

  // 4 chords, 6s each, exact integer-cycle friendly frequencies
  const chords = [
    [130.81, 196.0, 246.94, 293.66, 329.63], // Cmaj9
    [110.0, 164.81, 220.0, 246.94, 261.63], // Am9
    [87.31, 174.61, 220.0, 261.63, 329.63], // Fmaj7
    [82.41, 164.81, 196.0, 246.94, 293.66], // Em7
  ];

  for (let i = 0; i < total; i++) {
    const t = i / sr;
    const chordFloat = (t / 6) % chords.length;
    const idxA = Math.floor(chordFloat);
    const idxB = (idxA + 1) % chords.length;
    const frac = chordFloat - idxA;
    // Smooth cosine crossfade across last 1.8s of each 6s bar
    const blend = frac > 0.7 ? 0.5 - 0.5 * Math.cos(((frac - 0.7) / 0.3) * Math.PI) : 0;

    const synthChord = (freqs) => {
      let sum = 0;
      for (let k = 0; k < freqs.length; k++) {
        const f = freqs[k];
        const weight = k === 0 ? 0.32 : 0.18;
        // Subtle lush detuned pair
        sum +=
          weight *
          (0.65 * Math.sin(2 * Math.PI * f * t) +
            0.25 * Math.sin(2 * Math.PI * (f * 1.0025) * t + k * 0.7) +
            0.1 * Math.sin(2 * Math.PI * (f * 2) * t));
      }
      return sum;
    };

    const raw = synthChord(chords[idxA]) * (1 - blend) + synthChord(chords[idxB]) * blend;
    // Slow breathing amplitude envelope (period = 6s, seamless at t=0 and t=24)
    const breath = 0.78 + 0.22 * Math.sin((2 * Math.PI * t) / 6 - Math.PI / 2);
    // Gentle 0.4s loop boundary fade to guarantee click-free looping
    const edgeFade =
      t < 0.4 ? t / 0.4 : t > durationSec - 0.4 ? (durationSec - t) / 0.4 : 1;
    out[i] = raw * breath * edgeFade * 0.38;
  }

  writeMonoWav("ambient-bed.wav", sr, out);
}

// 2. Soft crystalline harmonic chime (packet arrival at node)
function generateChime() {
  const sr = 24000;
  const durationSec = 0.65;
  const total = Math.floor(sr * durationSec);
  const out = new Float32Array(total);

  for (let i = 0; i < total; i++) {
    const t = i / sr;
    const attack = Math.min(1, t / 0.012);
    const decay = Math.exp(-t * 6.2);
    const tone =
      0.55 * Math.sin(2 * Math.PI * 587.33 * t) + // D5
      0.3 * Math.sin(2 * Math.PI * 880.0 * t) + // A5
      0.15 * Math.sin(2 * Math.PI * 1174.66 * t); // D6
    out[i] = tone * attack * decay * 0.55;
  }

  writeMonoWav("sfx-chime.wav", sr, out);
}

// 3. Soft silky air whoosh (virtual camera zoom into Code Lens)
function generateWhoosh() {
  const sr = 24000;
  const durationSec = 0.55;
  const total = Math.floor(sr * durationSec);
  const out = new Float32Array(total);

  // Deterministic PRNG for clean reproducible noise
  let seed = 1337;
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  };

  let lp = 0;
  for (let i = 0; i < total; i++) {
    const t = i / sr;
    const u = t / durationSec;
    const env = Math.sin(Math.PI * u) ** 1.8;
    // Sweep low-pass cutoff gently up then down
    const alpha = 0.03 + 0.14 * Math.sin(Math.PI * u);
    const white = nextRand();
    lp += alpha * (white - lp);
    const subtleSub = 0.18 * Math.sin(2 * Math.PI * (120 + 90 * u) * t);
    out[i] = (lp * 1.4 + subtleSub) * env * 0.42;
  }

  writeMonoWav("sfx-whoosh.wav", sr, out);
}

// 4. Crisp subtle marimba tick (architecture node/edge stroke reveal)
function generateTick() {
  const sr = 24000;
  const durationSec = 0.14;
  const total = Math.floor(sr * durationSec);
  const out = new Float32Array(total);

  for (let i = 0; i < total; i++) {
    const t = i / sr;
    const attack = Math.min(1, t / 0.004);
    const decay = Math.exp(-t * 34);
    const freq = 740 - 160 * (t / durationSec);
    out[i] = Math.sin(2 * Math.PI * freq * t) * attack * decay * 0.45;
  }

  writeMonoWav("sfx-tick.wav", sr, out);
}

generateAmbientBed();
generateChime();
generateWhoosh();
generateTick();
