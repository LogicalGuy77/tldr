import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { Act, VideoPlan } from "./schema";
import { getProjectDir } from "./storage";
import { uploadFileFromDisk } from "./supabase-storage";

const execFileAsync = promisify(execFile);

const MANIM_DOCKER_IMAGE =
  process.env.MANIM_DOCKER_IMAGE?.trim() || "manimcommunity/manim:stable";
const MANIM_MODEL =
  process.env.FIREWORKS_MANIM_MODEL?.trim() || "kimi-k3p1-pro-ultrafast";

const MANIM_ELIGIBLE_ACT_TYPES = new Set(["hook", "use_cases", "insight", "recap"]);

type ManimBackend = "native" | "docker" | "none";

let cachedBackend: Exclude<ManimBackend, "none"> | null = null;
let resolvedManimBin = "manim";

export async function detectManimBackend(): Promise<ManimBackend> {
  if (cachedBackend) return cachedBackend;

  // 1. Fast direct check for manimcommunity/manim:stable venv binary (instant, immune to cold-start timeout)
  const venvManim = "/opt/venv/bin/manim";
  try {
    await fs.access(venvManim);
    resolvedManimBin = venvManim;
    cachedBackend = "native";
    return cachedBackend;
  } catch {
    // Not in /opt/venv/bin — check PATH
  }

  // 2. Check `manim` on PATH with generous cold-start timeout (do NOT cache "none")
  try {
    await execFileAsync("manim", ["--version"], { timeout: 20_000 });
    resolvedManimBin = "manim";
    cachedBackend = "native";
    return cachedBackend;
  } catch {
    // Fall through to Docker check
  }

  // 3. Local dev fallback: Docker `manimcommunity/manim:stable`
  try {
    await execFileAsync("docker", ["image", "inspect", MANIM_DOCKER_IMAGE], {
      timeout: 8000,
    });
    cachedBackend = "docker";
    return cachedBackend;
  } catch {
    return "none";
  }
}

function getManimQualityFlag(): string {
  const q = (process.env.MANIM_QUALITY?.trim() || "h").toLowerCase();
  if (q === "l" || q === "low") return "-ql";
  if (q === "m" || q === "medium") return "-qm";
  return "-qh";
}

function getManimConcurrency(): number {
  const raw = parseInt(process.env.MANIM_CONCURRENCY?.trim() || "2", 10);
  if (Number.isNaN(raw) || raw < 1) return 1;
  return Math.min(raw, 4);
}

function extractPythonCode(raw: string): string {
  const cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const fenced = cleaned.match(/```(?:python|py)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  return cleaned
    .replace(/^```(?:python|py)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();
}

async function callFireworksForManim(
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>
): Promise<string> {
  const apiKey = process.env.FIREWORKS_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("FIREWORKS_API_KEY is not set.");
  }

  const baseUrl =
    process.env.FIREWORKS_BASE_URL?.trim() || "https://api.fireworks.ai/inference/v1";
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: MANIM_MODEL,
      messages,
      temperature: 0.3,
      max_tokens: 12000,
      reasoning_effort: "low",
    }),
    signal: AbortSignal.timeout(95_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Fireworks Manim LLM error (${res.status}): ${errText.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = json.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error("Fireworks Manim LLM returned empty content.");
  }
  return extractPythonCode(content);
}

function buildManimSystemPrompt(): string {
  return `You are a master Manim Community Edition (v0.18+) motion director and computer science teacher.
Your job is to write a SINGLE self-contained Python file defining \`class ActScene(Scene):\` that visually animates EVERY SINGLE SPOKEN BEAT in real time — zero static screens, zero misaligned boxes, zero overlapping text, pure visual intuition.

PRE-INSTALLED DESIGN SYSTEM (\`tldr_kit.py\` IS ALREADY IN YOUR WORKING DIRECTORY — ALWAYS IMPORT IT!):
\`\`\`python
from manim import *
from tldr_kit import *
import numpy as np
\`\`\`
Available collision-proof helpers from \`tldr_kit\`:
- Colors: \`BG\`, \`CARD\`, \`CARD_ALT\`, \`CYAN\`, \`YELLOW\`, \`GREEN\`, \`CORAL\`, \`PURPLE\`, \`WHITE\`, \`MUTED\`, \`BORDER_DIM\`
- \`setup_canvas(self)\` — call as the first line of \`construct(self)\`.
- \`label(text, size=22, color=WHITE, bold=False)\` — crisp LaTeX-free text.
- \`make_header(title_text, subtitle_text=None, color=CYAN)\` — places top title + subtitle safely at top of frame.
- \`make_badge(text, color=CYAN, font_size=16)\` — auto-padded pill badge (text NEVER overflows!).
- \`make_progress_bar(width=3.6, height=0.28, ratio=0.5, fill_color=GREEN, label_text=None, value_text=None)\`
  * Fill is ALWAYS locked inside the track at the exact same Y!
  * Label sits cleanly ABOVE LEFT and value ABOVE RIGHT — NEVER buried behind the bar!
  * Access \`.track\`, \`.fill\`, \`.bar_group\` for animating \`GrowFromEdge(bar.fill, LEFT)\` or \`Indicate(bar.fill)\`.
- \`make_card(title_text, body_mobject, color=CYAN, min_width=3.2, footer_text=None, footer_color=None)\`
  * Auto-sizes rounded card border around \`title + body\` with uniform padding!
  * Places optional \`footer_text\` cleanly OUTSIDE BELOW the border (NEVER touching the border line!).
  * Access \`.box\`, \`.title\`, \`.body\`.
- \`make_clean_arrow(start, end, color=CYAN, curved=False, angle=0.35, stroke_width=2.6, buff=0.14)\`
  * Auto-scales arrowhead tip to distance so short arrows NEVER produce giant triangles covering text!
- \`make_memory_grid(rows=2, cols=6, cell_w=0.52, cell_h=0.42, filled_indices=[...], fill_color=CYAN, empty_color=CORAL, labels=[...])\`
  * Cleanly spaced grid of memory/KV blocks.
- \`fit_to_stage(group, max_w=11.6, max_h=4.3, center_y=-0.15)\`
  * Guarantees any group fits cleanly between the top header and the bottom karaoke captions!

STRICT ALIGNMENT & ZERO-COLLISION RULES (CRITICAL):
1. NEVER hardcode raw \`[x, y, 0]\` coordinates for elements inside a card or next to a bar!
   - ALWAYS compose layouts using \`VGroup(...).arrange(RIGHT/DOWN, buff=...)\`, \`.next_to(other, RIGHT/DOWN/UP, buff=...)\`, \`make_card(...)\`, \`make_progress_bar(...)\`, and \`fit_to_stage(...)\`.
2. NEVER draw raw \`CurvedArrow\` or \`Arrow\` directly — ALWAYS use \`make_clean_arrow(...)\` so arrowheads are properly proportioned and never cover text.
3. NEVER use \`fill.align_to(track, LEFT)\` without first calling \`fill.move_to(track)\` — even better, ALWAYS use \`make_progress_bar(...)\`!
4. NEVER place text on top of a card border or inside a filled progress bar. Keep all labels outside or cleanly spaced with \`buff >= 0.22\`.
5. SAFE FRAME ZONE & ARROW / BADGE PLACEMENT (CRITICAL):
   - Keep ALL visuals strictly above \`y = -2.15\` (bottom area is reserved for karaoke captions) and below \`y = 2.95\` (top area is reserved for chapter watermark).
   - Call \`fit_to_stage(main_group, max_w=11.6, max_h=4.2, center_y=-0.15)\` on every beat's main diagram!
   - NEVER start or end an arrow inside a card's title or cross an arrow through the middle of another card! Always anchor arrows to OUTER card edges (\`card.box.get_top()\`, \`card.box.get_right()\`, \`card.box.get_left()\`, \`card.box.get_bottom()\`).
   - NEVER place a wide badge (\`make_badge\`) above a short horizontal arrow between two side-by-side cards (it will collide with both cards!). Place callout badges cleanly ABOVE or BELOW the entire \`main_group\` (\`badge.next_to(main_group, UP/DOWN, buff=0.3)\`).
   - Always \`self.play(FadeOut(*self.mobjects), run_time=0.45)\` OR \`ReplacementTransform\` cleanly between beats so old elements NEVER collide with new elements.
6. NEVER use \`Tex\` or \`MathTex\`. Use \`label(...)\` / \`Text(..., font="DejaVu Sans")\`. Keep every text label short & punchy (2–5 words max).
7. CONTINUOUS LIVING MOTION (NEVER STATIC!):
   - Every beat must visibly animate what is being spoken: incoming request dots, memory grids filling & fragmenting, \`ReplacementTransform\` from fragmented slabs to compact numbered pages with \`make_clean_arrow\` pointers, animated progress bars growing, token squares sliding into GPU slots, and glowing \`Indicate\` / \`ShowPassingFlash\` / \`Circumscribe\` highlights.
   - NEVER call \`self.wait()\` for more than 1.4 seconds without a subtle motion cue!
8. EXACT TIMING BUDGET:
   - Match each beat's cumulative \`run_time\` + \`self.wait()\` closely to its assigned \`dur\` in seconds.
9. Output ONLY valid Python code inside a single \`\`\`python ... \`\`\` block. No prose.`;
}

function buildActUserPrompt(plan: VideoPlan, act: Act): string {
  const fps = plan.fps || 30;
  const actDurSec = Number((act.durationInFrames / fps).toFixed(2));
  const beatsList = act.beats
    .map((b, idx) => {
      const startS = (b.startFrame / fps).toFixed(1);
      const endS = (b.endFrame / fps).toFixed(1);
      const durS = ((b.endFrame - b.startFrame) / fps).toFixed(1);
      return `Beat ${idx + 1} [${startS}s -> ${endS}s | dur=${durS}s]:\n"${b.narration}"`;
    })
    .join("\n\n");

  let extraContext = "";
  if (act.type === "use_cases" && plan.useCases?.length) {
    extraContext =
      "\nStructured Use Cases to animate visually:\n" +
      plan.useCases
        .map((u, i) => `${i + 1}. ${u.title} (${u.audience}): ${u.scenario} -> ${u.impactMetric}`)
        .join("\n");
  } else if (act.type === "insight" && plan.firstPrinciples) {
    const fp = plan.firstPrinciples;
    extraContext = `\nCS First Principle to animate visually: ${fp.csFundamental}
Broken Naive Approach (${fp.problemTitle}): ${fp.problemAnalogy}
Breakthrough (${fp.solutionTitle}): ${fp.solutionAnalogy}`;
  } else if (act.type === "recap" && plan.takeaways?.length) {
    extraContext =
      "\nCore Mental Model Takeaways:\n" +
      plan.takeaways.map((t, i) => `${i + 1}. ${t}`).join("\n");
  }

  return `Repository: ${plan.repo.owner}/${plan.repo.name}
Architecture Pattern: ${plan.repo.architecturePattern}
One-line Summary: ${plan.repo.description || plan.hookQuestion}
Chapter: "${act.title}" (type: ${act.type})
Total Act Duration: ${actDurSec}s (at 30 fps)
${extraContext}

Exact Beat-by-Beat Narration Timeline (animate what is being spoken in EACH beat using tldr_kit helpers and relative layout!):
${beatsList}

Write a rich, breathtaking, collision-free, continuously animated Manim CE \`ActScene\` using \`from tldr_kit import *\`.`;
}

async function findRenderedMp4(
  manimDir: string,
  actStem: string,
  outputFileName: string
): Promise<string | null> {
  const candidates = [
    path.join(manimDir, "media", "videos", actStem, "1080p30", outputFileName),
    path.join(manimDir, "media", "videos", actStem, "1080p60", outputFileName),
    path.join(manimDir, "media", "videos", actStem, "720p30", outputFileName),
    path.join(manimDir, "media", "videos", actStem, "480p15", outputFileName),
    path.join(manimDir, "media", "videos", actStem, "480p30", outputFileName),
  ];
  for (const c of candidates) {
    try {
      await fs.access(c);
      return c;
    } catch {
      // continue
    }
  }
  return null;
}

async function runManimRender(
  backend: ManimBackend,
  manimDir: string,
  scriptFileName: string,
  outputFileName: string
): Promise<{ ok: boolean; stderr: string; mp4Path?: string }> {
  const absManimDir = path.resolve(manimDir);
  const actStem = scriptFileName.replace(/\.py$/i, "");
  const qualityFlag = getManimQualityFlag();

  try {
    const { stderr } =
      backend === "native"
        ? await execFileAsync(
            resolvedManimBin,
            [
              qualityFlag,
              "--fps",
              "30",
              "--disable_caching",
              "-o",
              outputFileName,
              path.join(absManimDir, scriptFileName),
              "ActScene",
            ],
            {
              cwd: absManimDir,
              env: {
                ...process.env,
                PYTHONPATH: absManimDir,
                PATH: `/opt/venv/bin:${process.env.PATH ?? ""}`,
              },
              timeout: 240_000,
              maxBuffer: 10 * 1024 * 1024,
            }
          )
        : await execFileAsync(
            "docker",
            [
              "run",
              "--rm",
              "-v",
              `${absManimDir}:/manim`,
              "-w",
              "/manim",
              MANIM_DOCKER_IMAGE,
              "manim",
              qualityFlag,
              "--fps",
              "30",
              "--disable_caching",
              "-o",
              outputFileName,
              `/manim/${scriptFileName}`,
              "ActScene",
            ],
            {
              timeout: 240_000,
              maxBuffer: 10 * 1024 * 1024,
            }
          );

    const foundPath = await findRenderedMp4(absManimDir, actStem, outputFileName);
    if (foundPath) {
      return { ok: true, stderr, mp4Path: foundPath };
    }
    return {
      ok: false,
      stderr: `Manim exited 0 but output MP4 not found for ${actStem}/${outputFileName}\n${stderr}`,
    };
  } catch (err) {
    const e = err as { stderr?: string; stdout?: string; message?: string };
    const detail = [e.stderr, e.stdout, e.message].filter(Boolean).join("\n");
    return { ok: false, stderr: detail.slice(-2200) };
  }
}

export async function generateManimClipForAct(
  plan: VideoPlan,
  act: Act,
  onStatus?: (msg: string) => void,
  backendOverride?: ManimBackend
): Promise<string | null> {
  const backend = backendOverride ?? (await detectManimBackend());
  if (backend === "none") return null;

  const projectDir = getProjectDir(plan.id);
  const manimDir = path.join(projectDir, "manim");
  const videoDir = path.join(projectDir, "video");
  await fs.mkdir(manimDir, { recursive: true });
  await fs.mkdir(videoDir, { recursive: true });

  // Mount the latest collision-proof tldr_kit.py into the render workdir
  const kitSrc = path.join(process.cwd(), "src", "lib", "tldr_kit.py");
  await fs.copyFile(kitSrc, path.join(manimDir, "tldr_kit.py"));

  const safeActId = act.id.replace(/[^a-zA-Z0-9_-]/g, "_");
  const scriptFile = `${safeActId}.py`;
  const scriptPath = path.join(manimDir, scriptFile);
  const outputMp4Name = `${safeActId}.mp4`;

  const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
    { role: "system", content: buildManimSystemPrompt() },
    { role: "user", content: buildActUserPrompt(plan, act) },
  ];

  onStatus?.(`Drafting Manim motion script for "${act.title}"...`);
  let code = await callFireworksForManim(messages);

  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    await fs.writeFile(scriptPath, code, "utf8");
    onStatus?.(
      `Rendering Manim animation (${backend}) for "${act.title}" (attempt ${attempt}/${maxAttempts})...`
    );

    const res = await runManimRender(backend, manimDir, scriptFile, outputMp4Name);
    if (res.ok && res.mp4Path) {
      const destPath = path.join(videoDir, outputMp4Name);
      await fs.copyFile(res.mp4Path, destPath);
      await uploadFileFromDisk(
        `projects/${plan.id}/video/${outputMp4Name}`,
        destPath,
        "video/mp4"
      );
      onStatus?.(`Manim clip ready for "${act.title}"!`);
      return `/api/media/${plan.id}/${outputMp4Name}`;
    }

    if (attempt < maxAttempts) {
      onStatus?.(`Auto-repairing Manim script for "${act.title}" after render error...`);
      messages.push({ role: "assistant", content: `\`\`\`python\n${code}\n\`\`\`` });
      messages.push({
        role: "user",
        content: `Your Manim script failed to render with this error:\n\n${res.stderr}\n\nFix the bug completely and return ONLY the corrected full Python script inside a \`\`\`python block. Keep using \`from tldr_kit import *\` and all alignment/safe-zone rules intact.`,
      });
      code = await callFireworksForManim(messages);
    } else {
      throw new Error(
        `Manim CE render failed for "${act.title}" after ${maxAttempts} attempts: ${res.stderr.slice(-400)}`
      );
    }
  }

  throw new Error(`Manim CE render did not produce a clip for "${act.title}".`);
}

export async function synthesizeManimClipsForPlan(
  plan: VideoPlan,
  onStatus?: (msg: string) => void
): Promise<VideoPlan> {
  const backend = await detectManimBackend();
  if (backend === "none") {
    throw new Error(
      "Manim CE runtime is required (native `manim` CLI or Docker `manimcommunity/manim:stable` not found). Silent fallback is disabled to preserve animation quality."
    );
  }

  const eligibleIndices = plan.acts
    .map((act, idx) => ({ act, idx }))
    .filter(({ act }) => MANIM_ELIGIBLE_ACT_TYPES.has(act.type));

  const updatedActs = [...plan.acts];
  const concurrency = getManimConcurrency();
  let cursor = 0;

  const worker = async () => {
    while (cursor < eligibleIndices.length) {
      const item = eligibleIndices[cursor++];
      const videoUrl = await generateManimClipForAct(plan, item.act, onStatus, backend);
      if (!videoUrl) {
        throw new Error(`Manim clip generation returned empty URL for "${item.act.title}".`);
      }
      updatedActs[item.idx] = {
        ...updatedActs[item.idx],
        manimVideoUrl: videoUrl,
      };
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, eligibleIndices.length) }, worker));

  // Production disk hygiene: remove bulky partial Manim scratch frames after final MP4s are copied to video/
  const scratchMediaDir = path.join(getProjectDir(plan.id), "manim", "media");
  await fs.rm(scratchMediaDir, { recursive: true, force: true }).catch(() => {});

  return {
    ...plan,
    acts: updatedActs,
  };
}
