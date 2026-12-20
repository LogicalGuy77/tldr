---
title: tldr;
emoji: 🎬
colorFrom: pink
colorTo: yellow
sdk: docker
app_port: 7860
pinned: false
---

# tldr;

**Paste any public GitHub URL and generate an animated, narrated architectural explainer video from first principles.**

Powered by **Fireworks Ultra-Fast Nexus** (open-weight models), **Manim CE**, and **Remotion**.

## What It Generates (7-Chapter Masterclass Arc)

1. **Why This Repo Exists** — Live Manim animation of the real-world engineering problem and pain point.
2. **Real-World Use Cases** — Animated breakdown of 3 concrete production scenarios.
3. **The Core CS Principle** — First-principles computer science intuition before any filenames appear.
4. **Mapping Theory to Real Modules** — Spacious 2-row layered architecture canvas with verified repository paths.
5. **Watching One Real Request** — Animated packet trace showing exact payload transformations across modules.
6. **Guided Code Walkthrough** — Frameless Shiki syntax-highlighted code with progressive typing, a docked architecture minimap, and hand-drawn chalk annotations.
7. **The Timeless Mental Model** — Animated closing synthesis of the core architectural takeaways.

## Key Capabilities

- **Dual-Pass Fireworks Nexus Director** (`kimi-k3p1-pro-ultrafast` + `deepseek-v4p1-flash-1214-ultrafast` or `auto`) with deterministic anchor-based code grounding so every shown file and line number is verified against real GitHub source.
- **Audio-First Beat Synchronization** — Parallel 7-chapter narration synthesis with word-level timestamp alignment and synchronized karaoke captions.
- **Bespoke Manim CE Motion Engine** — Generates beat-locked Python Manim animations using the collision-proof `tldr_kit.py` design system with automatic self-healing retries (runs natively via `manim` CLI in production Docker containers or via `manimcommunity/manim:stable` locally).
- **Director's Cut & MP4 Export** — Edit narration, re-sync a single chapter's audio in seconds, share `/v/[id]` links, or export a full H.264 MP4.

## Local Development

```bash
cp .env.example .env
# Add FIREWORKS_API_KEY in .env
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Optional Environment Variables

- `FIREWORKS_API_KEY` *(required)* — Fireworks Nexus API key
- `GITHUB_TOKEN` *(optional)* — Increases GitHub REST API rate limit from 60 to 5,000 req/hr
- `ELEVENLABS_API_KEY` / `DEEPGRAM_API_KEY` *(optional)* — Studio TTS upgrades (falls back cleanly to free Edge Neural TTS)
- `MANIM_QUALITY` *(optional, default `h`)* — `h` (1080p), `m` (720p), or `l` (480p)
- `MANIM_CONCURRENCY` *(optional, default `2`)* — Max parallel Manim renders

## Production Docker Build

```bash
docker build -t tldr .
docker run -p 3000:3000 --env-file .env tldr
```
