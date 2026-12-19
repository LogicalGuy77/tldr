import fs from "node:fs";
import path from "node:path";

const SAMPLE_RATE = 44100;
const DURATION_SEC = 2.4;
const NUM_SAMPLES = Math.floor(SAMPLE_RATE * DURATION_SEC);

// Warm cinematic Cmaj9 rising arpeggio + sub pad + subtle glass shimmer
// Notes: C3 (sub), C4, G4, B4, D5, E5
const notes = [
  { freq: 130.81, start: 0.0, decay: 1.9, amp: 0.24, pan: 0.0, pad: true }, // C3 warm bass swell
  { freq: 261.63, start: 0.04, decay: 1.5, amp: 0.20, pan: -0.25 }, // C4
  { freq: 392.0, start: 0.22, decay: 1.45, amp: 0.19, pan: 0.2 }, // G4
  { freq: 493.88, start: 0.40, decay: 1.4, amp: 0.18, pan: -0.15 }, // B4
  { freq: 587.33, start: 0.58, decay: 1.45, amp: 0.17, pan: 0.25 }, // D5
  { freq: 659.25, start: 0.78, decay: 1.55, amp: 0.19, pan: 0.0 }, // E5 resolve
  { freq: 1318.51, start: 0.78, decay: 1.1, amp: 0.055, pan: 0.12 }, // E6 airy harmonic shimmer
];

const left = new Float32Array(NUM_SAMPLES);
const right = new Float32Array(NUM_SAMPLES);

for (let i = 0; i < NUM_SAMPLES; i++) {
  const t = i / SAMPLE_RATE;
  let l = 0;
  let r = 0;

  for (const n of notes) {
    if (t < n.start) continue;
    const dt = t - n.start;
    const attack = n.pad ? Math.min(1, dt / 0.35) : Math.min(1, dt / 0.018);
    const env = attack * Math.exp(-dt / n.decay);

    // Warm felt-piano timbre: fundamental + gentle 2nd & 3rd harmonics
    const wave =
      Math.sin(2 * Math.PI * n.freq * dt) * 0.76 +
      Math.sin(2 * Math.PI * n.freq * 2 * dt) * 0.18 * Math.exp(-dt * 2.4) +
      Math.sin(2 * Math.PI * n.freq * 3 * dt) * 0.06 * Math.exp(-dt * 4.2);

    const sample = wave * env * n.amp;
    const panL = Math.cos(((n.pan + 1) * Math.PI) / 4);
    const panR = Math.sin(((n.pan + 1) * Math.PI) / 4);
    l += sample * panL;
    r += sample * panR;
  }

  // Smooth master tail fade-out over the last 0.35s so zero click
  const tailStart = DURATION_SEC - 0.35;
  const masterFade = t > tailStart ? Math.max(0, (DURATION_SEC - t) / 0.35) : 1;

  // Soft tanh warmth limiter
  left[i] = Math.tanh(l * 1.15) * masterFade * 0.88;
  right[i] = Math.tanh(r * 1.15) * masterFade * 0.88;
}

// Write 16-bit PCM Stereo WAV
const numChannels = 2;
const bitsPerSample = 16;
const byteRate = (SAMPLE_RATE * numChannels * bitsPerSample) / 8;
const blockAlign = (numChannels * bitsPerSample) / 8;
const dataSize = NUM_SAMPLES * blockAlign;
const buffer = Buffer.alloc(44 + dataSize);

buffer.write("RIFF", 0);
buffer.writeUInt32LE(36 + dataSize, 4);
buffer.write("WAVE", 8);
buffer.write("fmt ", 12);
buffer.writeUInt32LE(16, 16);
buffer.writeUInt16LE(1, 20); // PCM
buffer.writeUInt16LE(numChannels, 22);
buffer.writeUInt32LE(SAMPLE_RATE, 24);
buffer.writeUInt32LE(byteRate, 28);
buffer.writeUInt16LE(blockAlign, 32);
buffer.writeUInt16LE(bitsPerSample, 34);
buffer.write("data", 36);
buffer.writeUInt32LE(dataSize, 40);

let offset = 44;
for (let i = 0; i < NUM_SAMPLES; i++) {
  const sL = Math.max(-1, Math.min(1, left[i]));
  const sR = Math.max(-1, Math.min(1, right[i]));
  buffer.writeInt16LE(Math.round(sL * 32767), offset);
  buffer.writeInt16LE(Math.round(sR * 32767), offset + 2);
  offset += 4;
}

const outPath = path.join(process.cwd(), "public", "audio", "tldr-intro.wav");
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, buffer);
console.log("Generated cinematic intro sting:", outPath, `(${(buffer.length / 1024).toFixed(1)} KB)`);
