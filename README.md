# CodePlane

**Paste any GitHub URL and get a 3Blue1Brown-style animated architectural explainer video in seconds.**

Built for the **Fireworks Ultra-Fast Buildathon** (Indie Track · Nexus Auto — Open Models Only).

## Architecture Overview

1. **Codebase Cartographer (`src/lib/github.ts`)** — Uses at most 2 GitHub REST calls (metadata + recursive tree), fetches core source files via `raw.githubusercontent.com` (zero extra REST quota), prioritizes primary-language & repo-package directories (e.g., `vllm/`, `fastapi/`, `src/`), builds an internal import graph, and ranks the most central modules.
2. **Fireworks Ultra-Fast Dual-Pass Director (`src/lib/fireworks.ts`)** — Routes through Fireworks Nexus (`auto` or `kimi-k3p1-pro-ultrafast` + `deepseek-v4p1-flash-1214-ultrafast`) with `reasoning_effort: "low"`, live `tok/s` telemetry over SSE, deterministic beat sanitization, and sub-second Zod self-healing JSON repair.
3. **Deterministic Grounding Verifier & Shiki Pre-Tokenizer (`src/lib/grounding.ts`)** — Verifies every highlighted code spotlight against real fetched GitHub lines and pre-tokenizes syntax colors on the server for zero-flicker 60fps Remotion playback.
4. **Dagre Hierarchical Layout (`src/lib/layout.ts`)** — Computes collision-free 1920x1080 coordinates and curved edge waypoints for every architecture graph.
5. **Audio-First Beat Sync Engine (`src/lib/tts.ts`, `src/lib/audio-sync.ts`)** — Pluggable 3-tier TTS cascade (`ElevenLabs` → `Deepgram Aura-2` → `$0 msedge-tts`) firing all 6 acts in parallel, locking beat start/end frames directly to spoken word-level timestamps, streaming MP3s via `/api/media/[projectId]/[file]` (`206 Partial Content` byte-range safe), and pairing with custom procedural ambient pad & harmonic SFX in `public/audio/`.
6. **3Blue1Brown Remotion Cinema Engine (`src/remotion/`, `src/components/CinemaPlayer.tsx`)** — Single continuous `NumberPlane` canvas with smooth `VirtualCamera` pan/zoom, self-drawing SVG `LivingArchitectureGraph`, glowing comet request packets + data-transform HUD, frosted Shiki `CodeLensOverlay` with yellow spotlight beam & curved SVG callout arrows, `InsightScene` split comparison, word-synced `KineticCaptions`, and an interactive click-to-inspect code drawer.

## Local Setup

```bash
cp .env.example .env
# Add your Fireworks Nexus API key to .env (FIREWORKS_API_KEY=fw_...)
npm install
npm run dev
```

Open `http://localhost:3000` and paste any public GitHub repository URL.
