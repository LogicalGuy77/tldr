import type { Act, VideoPlan } from "./schema";
import { validateAndInspectTwoDScene } from "./two-d-scene-validator";

const TWO_D_DIRECTOR_MODEL =
  process.env.FIREWORKS_2D_MODEL?.trim() ||
  process.env.FIREWORKS_3D_MODEL?.trim() ||
  "kimi-k3p1-pro-ultrafast";

function extractJavaScriptCode(raw: string): string {
  const cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const fenced = cleaned.match(/```(?:javascript|js|ts|typescript)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  return cleaned
    .replace(/^```(?:javascript|js)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();
}

async function callFireworksForTwoDScene(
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
      model: TWO_D_DIRECTOR_MODEL,
      messages,
      temperature: 0.3,
      max_tokens: 9000,
      reasoning_effort: "low",
    }),
    signal: AbortSignal.timeout(95_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Fireworks 2D Director error (${res.status}): ${errText.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = json.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error("Fireworks 2D Director returned empty content.");
  }
  return extractJavaScriptCode(content);
}

function buildTwoDSystemPrompt(): string {
  return `You are a Master Editorial Motion Designer and Computer Science Teacher creating crystal-clear, instantly understandable 1920x1080 2D vector explainer animations for "tldr;".

Your #1 goal is **INSTANT VISUAL CLARITY** — a first-time viewer should understand what is being explained in under 1 second just by glancing at the screen!

OUTPUT CONTRACT (STRICT):
Output ONLY plain JavaScript inside ONE \`\`\`javascript ... \`\`\` block defining ONE pure deterministic function (NO import/export, NO DOM/window/document, NO setTimeout/RAF, NO Math.random):

\`\`\`javascript
function draw(c, kit, ctx) {
  // \`c\` is a 1920x1080 CanvasRenderingContext2D (already cleared with subtle editorial grid by caller!).
  // \`kit\` is our crisp editorial 2D motion toolkit.
  // \`ctx\` has: timeSec, durationSec, progress (0..1), beatIndex, beatProgress (0..1), beats, act, plan.
}
\`\`\`

EXACT SAFE STAGE COORDINATES (1920 x 1080 — VERIFIED MATHEMATICALLY!):
- Top Header Zone: \`kit.header(c, title, subtitle, { color })\` occupies \`y = 64..185\`.
- Main Visual Stage: \`x ∈ [110, 1810]\`, \`y ∈ [215, 865]\` (HUGE 1700x650px clean stage!).
- Bottom Karaoke Captions occupy \`y = 910..1040\` — NEVER draw any card, bar, grid, pill, or text below \`y = 870\`!
- Keep all elements inside \`x ∈ [90, 1830]\` and \`y ∈ [210, 865]\`!

AVAILABLE \`kit\` EDITORIAL PRIMITIVES (use these for clean typography, alignment & automatic overlap verification!):
- \`kit.colors\`: \`{ BG, SURFACE, CARD, CYAN, BLUE, YELLOW, GOLD, GREEN, CORAL, PURPLE, TEAL, WHITE, MUTED, BORDER }\`
- \`kit.stage\`: \`{ width: 1920, height: 1080, left: 110, right: 1810, top: 215, bottom: 865, centerX: 960, centerY: 540 }\`
- \`kit.header(c, title, subtitle, { color, alpha })\` — crisp centered chapter/beat headline at top (\`y = 66..170\`).
- \`kit.card(c, x, y, w, h, { title, subtitle, badge, body: ["point 1", "point 2"], footer, color, highlight: 0..1, alpha: 0..1 })\`
  -> Crisp dark-glass rounded card with bold title, auto-wrapped body text, top accent bar, and highlight glow!
- \`kit.slotBar(c, x, y, w, h, { totalSlots, filledSlots, wastedSlots, label, valueText, fillColor, wastedColor, slotLabels, alpha })\`
  -> BEST primitive for memory allocation, KV-cache fragmentation, batch slots, queues, pools! Draws crisp segmented slots + hatched coral wasted space + top-left label + top-right readout! (Note: leaves 34px headroom ABOVE \`y\` for label!)
- \`kit.progressBar(c, x, y, w, h, { ratio: 0..1, label, valueText, color, alpha })\`
  -> Crisp metric bar (leaves 34px headroom ABOVE \`y\` for label!).
- \`kit.arrow(c, x1, y1, x2, y2, { color, label, curved, curveOffset, progress: 0..1, dashed, packetT: 0..1, lineWidth, alpha })\`
  -> Smooth straight or curved arrow with scaled tip, optional glowing traveling packet dot at \`packetT\`, and optional pill label!
- \`kit.pill(c, cx, cy, text, { color, filled, fontSize, alpha })\` — auto-measured pill badge centered at \`(cx, cy)\`!
- \`kit.tokenRow(c, x, y, items, { color, cellW, cellH, gap, label, alpha })\`
  -> Horizontal sequence of labeled blocks (\`items = [{ text, color, active }]\`, leaves 32px headroom ABOVE \`y\` for label!).
- \`kit.grid(c, x, y, rows, cols, { cellW, cellH, gap, label, defaultColor, cells: [{ filled, color, text, highlight }], alpha })\`
  -> Clean 2D block grid (memory frames, page tables, matrices, shards — leaves 32px headroom ABOVE \`y\` for label!).
- \`kit.metric(c, cx, cy, bigValue, caption, { color, alpha })\` — dramatic hero stat callout (\`96%\`, \`24×\`, \`1 KB\`) centered at \`(cx, cy)\`!
- \`kit.divider(c, x, y1, y2, { label: "VS" | "→", color, alpha })\` — clean vertical comparison divider!
- Helpers: \`kit.clamp01(v)\`, \`kit.lerp(a, b, t)\`, \`kit.easeOut(t)\`, \`kit.easeInOut(t)\`, \`kit.spring(t)\`, \`kit.beatWindow(timeSec, startSec, endSec)\`.

DESIGN PRINCIPLES FOR MAXIMUM CLARITY (CRITICAL!):
1. **ONE CRYSTAL-CLEAR VISUAL STORY PER BEAT (ZERO CLUTTER!):**
   - Never cram 10 tiny widgets onto the screen! Use 2–4 BIG, bold, generously spaced elements filling the \`1700x650\` stage cleanly.
   - Change the header subtitle dynamically per beat to match the exact spoken point!
   - When switching to a new beat's diagram, fade out the old diagram cleanly (\`alpha = 0\`) before drawing the new diagram so ZERO boxes ever overlap!
2. **ANIMATE DIRECTLY WHAT THE NARRATOR IS SAYING:**
   - If the narrator talks about reserving 2,000 tokens and only using 20, literally animate a HUGE \`kit.slotBar\` filling 1 green slot and flashing 19 hatched coral wasted slots while a big \`kit.metric\` counts up to \`95% WASTED\`!
   - If the narrator compares Naive vs Breakthrough, use \`kit.divider(c, 960, 230, 820, { label: "VS" })\` with a clean coral BEFORE side on the left (\`x = 120..880\`) and a glowing green/cyan AFTER side on the right (\`x = 1040..1800\`), revealing left on earlier beats and right on breakthrough beats!
   - If the narrator explains 3 real-world use cases, reveal 3 spacious cards side-by-side (\`w = 500\`, spaced at \`x = 120, 710, 1300\`) and highlight whichever card matches the active beat (\`highlight = 1\`) while animating a live mini metric bar or token flow below it!
3. **ZERO OVERLAPS (VERIFIED AUTOMATICALLY!):**
   - Always check your pixel math: \`cardA.x + cardA.w + 40 <= cardB.x\` (or \`cardA.y + cardA.h + 40 <= cardB.y\`).
   - Remember \`slotBar\`, \`progressBar\`, \`grid\`, and \`tokenRow\` place their top label 34px ABOVE \`y\` — leave at least 50px gap above them!
   - NEVER draw a \`kit.pill\` on top of a \`kit.card\` (cards already have a \`badge\` option!).`;
}

function buildTwoDUserPrompt(plan: VideoPlan, act: Act, actIndex: number): string {
  const fps = Math.max(1, plan.fps || 30);
  const actDurSec = Number((act.durationInFrames / fps).toFixed(2));

  const beatsText = act.beats
    .map((b, idx) => {
      const s = (b.startFrame / fps).toFixed(1);
      const e = (b.endFrame / fps).toFixed(1);
      const d = ((b.endFrame - b.startFrame) / fps).toFixed(1);
      const headline = b.headline ? `\n   Beat Headline: "${b.headline}"` : "";
      const dir =
        b.action.kind === "custom_3d"
          ? `\n   Visual Cue: ${b.action.visualDirection}`
          : "";
      return `Beat ${idx + 1} [${s}s -> ${e}s | dur=${d}s]:${headline}\n   Narration: "${b.narration}"${dir}`;
    })
    .join("\n\n");

  let extra = "";
  if (plan.firstPrinciples) {
    extra += `\nCore CS Principle: ${plan.firstPrinciples.csFundamental}\nNaive Bottleneck: ${plan.firstPrinciples.problemTitle} — ${plan.firstPrinciples.problemAnalogy} (${plan.firstPrinciples.beforeMetric})\nBreakthrough: ${plan.firstPrinciples.solutionTitle} — ${plan.firstPrinciples.solutionAnalogy} (${plan.firstPrinciples.afterMetric})`;
  }
  if (plan.useCases?.length) {
    extra +=
      "\nReal-World Use Cases:\n" +
      plan.useCases
        .map((u, i) => `  ${i + 1}. ${u.title} (${u.audience}): ${u.scenario} [${u.impactMetric}]`)
        .join("\n");
  }
  if (plan.takeaways?.length) {
    extra +=
      "\nKey Takeaways:\n" +
      plan.takeaways.map((t, i) => `  ${i + 1}. ${t}`).join("\n");
  }

  return `Repository: ${plan.repo.owner}/${plan.repo.name} (${plan.repo.architecturePattern})
Description: ${plan.repo.description || plan.hookQuestion}

Chapter ${actIndex + 1} of ${plan.acts.length}: "${act.title}" (type: ${act.type})
Total Chapter Duration: ${actDurSec}s
Visual Direction: ${act.visualConcept || `Design a crystal-clear, progressive 2D editorial visual explaining "${act.title}" beat by beat.`}
${extra}

EXACT AUDIO-LOCKED BEAT TIMELINE (animate directly what is spoken in EACH beat with huge, clear, non-overlapping 2D graphics!):
${beatsText}

Write \`function draw(c, kit, ctx)\` inside a single \`\`\`javascript block.`;
}

export async function generateTwoDSceneForAct(
  plan: VideoPlan,
  act: Act,
  actIndex: number,
  onStatus?: (msg: string) => void
): Promise<string> {
  const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
    { role: "system", content: buildTwoDSystemPrompt() },
    { role: "user", content: buildTwoDUserPrompt(plan, act, actIndex) },
  ];

  onStatus?.(`Directing crisp 2D motion diagram for "${act.title}"...`);
  let code = await callFireworksForTwoDScene(messages);

  const maxAttempts = 3;
  let bestValidCode: string | null = null;
  let bestScore = Infinity;
  let lastErrorSummary = "";

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const report = validateAndInspectTwoDScene(code, plan, act);

    if (report.fatalErrors.length === 0 && report.overlapScore < bestScore) {
      bestValidCode = code;
      bestScore = report.overlapScore;
    }

    if (report.ok) {
      onStatus?.(
        `2D motion chapter verified for "${act.title}" (0 overlaps, ${report.elementCount} crisp elements)`
      );
      return code;
    }

    const diagnostics = [
      ...report.fatalErrors.map((e) => `FATAL: ${e}`),
      ...report.layoutWarnings.map((w) => `LAYOUT: ${w}`),
    ];
    lastErrorSummary = diagnostics.join(" | ");

    if (attempt < maxAttempts) {
      onStatus?.(
        `Auto-polishing 2D layout for "${act.title}" (pass ${attempt + 1}/${maxAttempts})...`
      );
      messages.push({
        role: "assistant",
        content: `\`\`\`javascript\n${code}\n\`\`\``,
      });
      messages.push({
        role: "user",
        content: `Our 1920x1080 2D layout verifier found these issues:\n\n${diagnostics
          .map((d, i) => `${i + 1}. ${d}`)
          .join("\n")}\n\nFix ALL errors, overlaps, header collisions (keep y >= 210), and caption-zone collisions (keep bottom <= 865). Return ONLY the complete corrected JavaScript inside a single \`\`\`javascript block.`,
      });
      code = await callFireworksForTwoDScene(messages);
    }
  }

  if (bestValidCode) {
    onStatus?.(`2D motion chapter ready for "${act.title}" (score ${bestScore})`);
    return bestValidCode;
  }

  throw new Error(
    `2D motion generation failed for "${act.title}" after ${maxAttempts} attempts: ${lastErrorSummary.slice(0, 420)}`
  );
}
