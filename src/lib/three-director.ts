import type { Act, VideoPlan } from "./schema";
import { validateAndInspectThreeScene } from "./three-scene-validator";

const THREE_DIRECTOR_MODEL =
  process.env.FIREWORKS_3D_MODEL?.trim() ||
  process.env.FIREWORKS_MANIM_MODEL?.trim() ||
  "kimi-k3p1-pro-ultrafast";

function getThreeConcurrency(): number {
  const raw = parseInt(process.env.THREE_SCENE_CONCURRENCY?.trim() || "3", 10);
  if (Number.isNaN(raw) || raw < 1) return 2;
  return Math.min(raw, 4);
}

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

async function callFireworksForThreeScene(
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
      model: THREE_DIRECTOR_MODEL,
      messages,
      temperature: 0.35,
      max_tokens: 10000,
      reasoning_effort: "low",
    }),
    signal: AbortSignal.timeout(95_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Fireworks 3D Director error (${res.status}): ${errText.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = json.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error("Fireworks 3D Director returned empty content.");
  }
  return extractJavaScriptCode(content);
}

function buildThreeDirectorSystemPrompt(): string {
  return `You are a Principal 3D Motion Director and Creative Technologist writing bespoke, museum-grade 3D Three.js animations for a software engineering explainer video ("tldr;").

You have FULL creative freedom to sculpt a custom 3D world, camera choreography, volumetric metaphors, and smooth beat-by-beat animation tailored to this exact chapter and codebase.

OUTPUT CONTRACT (STRICT):
Output ONLY plain JavaScript inside ONE \`\`\`javascript ... \`\`\` block defining exactly TWO pure deterministic functions (NO import/export, NO DOM/window/document, NO setTimeout/RAF, NO Math.random):

\`\`\`javascript
function setup(THREE, kit, scene, camera, ctx) {
  // Runs ONCE when the chapter mounts. Build all 3D meshes, lights, beams, cards, blocks.
  // Return a plain object holding references to animate in update().
  return { ... };
}

function update(state, THREE, kit, scene, camera, ctx) {
  // Runs deterministically on EVERY frame (supports scrubbing backwards & MP4 export).
  // Compute ALL positions, rotations, scales, opacities, and camera poses PURELY from ctx.timeSec and ctx.beats!
  // NEVER accumulate state like x += 0.01; always compute x = base + Math.sin(ctx.timeSec) * 0.2!
}
\`\`\`

AVAILABLE CONTEXT (\`ctx\`):
- \`ctx.timeSec\`: current chapter time in seconds (0 .. ctx.durationSec)
- \`ctx.durationSec\`: total duration of this chapter in seconds
- \`ctx.progress\`: 0..1 across chapter
- \`ctx.beatIndex\`: index of currently spoken beat (0 .. ctx.beats.length - 1)
- \`ctx.beatProgress\`: 0..1 within active beat
- \`ctx.beats\`: array of \`{ id, index, startSec, endSec, durationSec, narration }\`
- \`ctx.plan.repo\`: \`{ owner, name, architecturePattern, description }\`
- \`ctx.plan.architecture\`: \`{ layers, nodes: [{ id, label, layerId, filePath, role }], edges: [{ id, from, to, label }] }\`
- \`ctx.plan.requestHops\`: \`[{ id, stepNumber, fromNodeId, toNodeId, label, payloadBefore, payloadAfter, filePath }]\`
- \`ctx.plan.codeSpotlights\`: verified Shiki-tokenized code spotlights — pass \`ctx.plan.codeSpotlights[i]\` directly into \`kit.codePanel(spot)\`!
- \`ctx.plan.useCases\`, \`ctx.plan.firstPrinciples\`, \`ctx.plan.takeaways\`

PRE-BUILT \`kit\` 3D VISUAL TOOLKIT (HiDPI crisp typography + PBR metallic glass + raw THREE freedom):
- \`kit.colors\`: \`{ BG, SURFACE, SLATE, CYAN, BLUE, YELLOW, GOLD, GREEN, CORAL, PURPLE, TEAL, WHITE, MUTED }\`
- \`kit.setupStage(scene, { floorY: -3.2, fogNear: 12, fogFar: 36, gridColor: kit.colors.CYAN, gridOpacity: 0.16, starCount: 30 })\`
  -> returns \`{ floor, stars, updateAmbient(timeSec) }\` (call \`state.stage.updateAmbient(ctx.timeSec)\` in update!)
- \`kit.titleBanner(title, subtitle, { color, width })\` -> crisp floating 3D title plane (methods: \`.setOpacity(a)\`)
- \`kit.glassCard({ title, subtitle, badge, bodyLines, color, width, height, depth })\` -> real 3D beveled dark-glass slab with crisp HiDPI text (methods: \`.setGlow(0..1)\`, \`.setOpacity(0..1)\`)
- \`kit.nodeBlock({ label, subtitle, badge, color, shape: "box"|"cylinder"|"hex", width, height, depth })\` -> thick 3D metallic module chassis with glowing crown bar & crisp front plate (methods: \`.setActive(0..1)\`, \`.setOpacity(0..1)\`)
- \`kit.codePanel(spotlight, { width: 6.2, height: 3.6 })\` -> real verified syntax-highlighted 3D glass code monolith! Pass an item from \`ctx.plan.codeSpotlights\`! (methods: \`.setGlow(0..1)\`, \`.setOpacity(0..1)\`)
- \`kit.badge(text, { color, width, height })\` -> auto-sized glowing 3D pill badge (methods: \`.setOpacity(0..1)\`)
- \`kit.curvedBeam(startPos, endPos, { color, radius: 0.035, arcHeight: 0.85, arcOffsetZ: 0 })\` -> real 3D glowing TubeGeometry spline! Returns \`{ mesh, curve, setProgress(0..1), setHighlight(bool, activeColor), sample(0..1) }\` (add \`beam.mesh\` to \`scene\`!)
- \`kit.packet({ color, size: 0.14, trailCount: 4 })\` -> glowing 3D energy orb + trail (method: \`.moveAlong(beam, t)\`)
- \`kit.shockwave({ color, baseRadius: 0.45 })\` -> expanding horizontal 3D torus shockwave ring (method: \`.setProgress(0..1)\`)
- \`kit.memoryBlocks({ rows, cols, layers, cellSize: 0.44, gap: 0.14, color, emptyColor, label })\` -> volumetric 3D array of glowing glass cubes! (method: \`.setCell(idx, { filled, color, scaleY, liftY })\`, property: \`.cells\`)
- \`kit.barMeter({ label, valueText, ratio, width: 3.4, color })\` -> true 3D volumetric glowing bar with crisp label above (method: \`.setRatio(0..1)\`)
- \`kit.gyroSculpture({ radius: 1.2, color, accent })\` -> faceted dark-glass icosahedron + twin tilted gyro rings (method: \`.spin(timeSec, speed)\`)
- You may ALSO build custom raw Three.js objects (\`new THREE.Mesh(...)\`, \`IcosahedronGeometry\`, \`TorusGeometry\`, \`CylinderGeometry\`, \`SphereGeometry\`, \`BoxGeometry\`, \`Group\`, lights) freely!
- Helpers: \`kit.clamp01(v)\`, \`kit.lerp(a, b, t)\`, \`kit.easeOut(t)\`, \`kit.easeInOut(t)\`, \`kit.spring(t)\`, \`kit.beatWindow(timeSec, startSec, endSec)\`
- Camera choreography:
  - \`kit.setCamera(camera, [x, y, z], [lx, ly, lz])\`
  - \`kit.lerpCamera(camera, [{ t: 0, pos: [0, 2.0, 13], lookAt: [0, 0.3, 0] }, ...], ctx.timeSec)\`

CRITICAL 3D CLARITY & ZERO-OVERLAP RULES (OUR VERIFIER CHECKS EVERY BEAT MATHEMATICALLY!):
1. **CLARITY FIRST — SCULPTURAL, SIMPLE, UNMISTAKABLY READABLE 3D (NO CHAOS!)**:
   - This chapter was specifically chosen for **3D Showcase** because spatial/volumetric depth makes the CS concept click (e.g. 3D KV-cache memory cube blocks, 3D layered stack, 3D tree broadcast).
   - **MAX 3 TO 4 HERO FOCAL ELEMENTS** visible on screen at any moment! Never scatter 10 tiny boxes across a dark void or tangle spaghetti tubes across text!
   - **DO NOT draw \`kit.titleBanner(...)\` at the top** — a crisp 2D editorial HUD bar ALREADY displays the chapter/beat headline cleanly at the top of the frame! Use the full center stage (\`y ∈ [-1.1, +2.2]\`) for your large, clear 3D visual model!
   - Keep camera angles **clean, gentle, and mostly front-facing** (camera X within \`[-2.6, +2.6]\`, camera Y within \`[1.2, 2.8]\`, camera Z around \`[10.2, 12.8]\`, looking at \`[0, 0.1, 0]\`) so every label stays large, legible, and undistorted while gentle 3D parallax gives true sculptural depth!
   - Never route \`curvedBeam\` tubes directly across the front face of a \`glassCard\` or \`nodeBlock\`! Anchor beams cleanly to side/top edges (\`x ± width/2\`).
2. **EXACT 16:9 CAMERA FRUSTUM & CAPTION SAFE ZONE (CRITICAL!)**:
   - Default camera FOV is \`42°\`, aspect \`16:9\`.
   - At \`camera.position = [0, 1.8, 12.0]\` looking at \`[0, 0.1, 0]\`:
     - Safe horizontal span at \`z = 0\` is \`x ∈ [-5.8, +5.8]\`.
     - Safe vertical span at \`z = 0\` is \`y ∈ [-1.1, +2.2]\` (**KEEP ALL CARDS, NODES, GRIDS, AND METERS AT \`y >= -1.1\`** so nothing dips into bottom karaoke captions, and \`y <= 2.2\` so nothing collides with the top 2D HUD bar!).
   - Leave generous gaps between side-by-side cards/nodes: if two cards have \`width = 3.2\`, space their centers by AT LEAST \`4.2\` units in X!
   - **STAGGER BEATS CLEANLY**: When transitioning between stages across beats, fade out & set \`group.visible = false\` on previous beat elements before revealing new ones so they NEVER overlap on screen!
   - NEVER place a \`badge\` directly in front of or behind another visible card, ring, or node face!
3. **LIVING MOTION ON EVERY BEAT**:
   - Animate what the narrator is describing in real time: cubes filling/reorganizing, packets flying along 3D beams with shockwave arrivals, volumetric bars filling, 3D nodes pulsing & lifting, camera smoothly focusing on the exact node or code monolith being explained!
   - Keep total triangle count lean (< 8,000 tris — no high-subdivision spheres or hundreds of individual lights) so both 60fps browser playback and headless MP4 export render fast!`;
}

function buildThreeDirectorUserPrompt(plan: VideoPlan, act: Act, actIndex: number): string {
  const fps = Math.max(1, plan.fps || 30);
  const actDurSec = Number((act.durationInFrames / fps).toFixed(2));

  const beatsText = act.beats
    .map((b, idx) => {
      const s = (b.startFrame / fps).toFixed(1);
      const e = (b.endFrame / fps).toFixed(1);
      const d = ((b.endFrame - b.startFrame) / fps).toFixed(1);
      const dirHint =
        b.action.kind === "custom_3d"
          ? `\n   Visual beat direction: ${b.action.visualDirection}`
          : b.action.kind === "send_packet"
          ? `\n   Hop: ${b.action.payloadBefore} -> ${b.action.payloadAfter}`
          : b.action.kind === "spotlight_code"
          ? `\n   Code spotlight ID: ${b.action.spotlightId} (${b.action.callout})`
          : "";
      return `Beat ${idx + 1} [${s}s -> ${e}s | dur=${d}s]:\n   Narration: "${b.narration}"${dirHint}`;
    })
    .join("\n\n");

  const nodesSummary = plan.architecture.nodes
    .map((n, i) => `  [${i}] id="${n.id}" | "${n.label}" (${n.filePath}) — ${n.role}`)
    .join("\n");

  const edgesSummary = plan.architecture.edges
    .map((e) => `  ${e.from} -> ${e.to}: "${e.label}"`)
    .join("\n");

  const spotlightsSummary = plan.codeSpotlights
    .map(
      (s, i) =>
        `  ctx.plan.codeSpotlights[${i}]: id="${s.id}" | ${s.filePath} :: ${s.symbolName}() [L${s.highlightStart}-${s.highlightEnd}] — "${s.callout}"`
    )
    .join("\n");

  const hopsSummary = plan.requestHops
    .map(
      (h, i) =>
        `  [${i}] ${h.fromNodeId} -> ${h.toNodeId}: "${h.label}" (${h.payloadBefore} => ${h.payloadAfter})`
    )
    .join("\n");

  return `Repository: ${plan.repo.owner}/${plan.repo.name}
Architecture Pattern: ${plan.repo.architecturePattern}
Description: ${plan.repo.description || plan.hookQuestion}

Chapter ${actIndex + 1} of ${plan.acts.length}: "${act.title}" (type: ${act.type})
Total Chapter Duration: ${actDurSec}s
AI Director Visual Concept: ${act.visualConcept || `Design a rich, original 3D visual world teaching "${act.title}" from first principles.`}

GROUNDED REPOSITORY DATA (Available live in \`ctx.plan\`):
Modules:
${nodesSummary}

Edges:
${edgesSummary}

Request Flow Hops:
${hopsSummary}

Verified Code Spotlights (pass \`ctx.plan.codeSpotlights[i]\` directly into \`kit.codePanel(...)\` when showing code!):
${spotlightsSummary}

EXACT AUDIO-LOCKED BEAT TIMELINE (choreograph your 3D world & camera to these exact seconds!):
${beatsText}

Write a breathtaking, unmistakably 3D, zero-overlap Three.js scene script (\`setup\` + \`update\`) inside a single \`\`\`javascript block.`;
}

export async function generateThreeSceneForAct(
  plan: VideoPlan,
  act: Act,
  actIndex: number,
  onStatus?: (msg: string) => void
): Promise<string> {
  const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
    { role: "system", content: buildThreeDirectorSystemPrompt() },
    { role: "user", content: buildThreeDirectorUserPrompt(plan, act, actIndex) },
  ];

  onStatus?.(`Directing 3D scene for "${act.title}"...`);
  let code = await callFireworksForThreeScene(messages);

  const maxAttempts = 3;
  let bestValidCode: string | null = null;
  let bestScore = Infinity;
  let lastErrorSummary = "";

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const report = validateAndInspectThreeScene(code, plan, act);

    if (report.fatalErrors.length === 0 && report.overlapScore < bestScore) {
      bestValidCode = code;
      bestScore = report.overlapScore;
    }

    if (report.ok) {
      onStatus?.(
        `3D scene verified for "${act.title}" (0 overlaps, ${report.visibleBoxCount} 3D elements)`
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
        `Auto-polishing 3D layout for "${act.title}" (pass ${attempt + 1}/${maxAttempts})...`
      );
      messages.push({
        role: "assistant",
        content: `\`\`\`javascript\n${code}\n\`\`\``,
      });
      messages.push({
        role: "user",
        content: `Our 3D Node.js camera-projection verifier detected these issues in your scene:\n\n${diagnostics
          .map((d, i) => `${i + 1}. ${d}`)
          .join("\n")}\n\nFix ALL listed fatal errors, overlaps, edge clips, and caption-zone collisions (pull camera slightly further back, increase X/Y spacing between cards, keep all visible cards at y >= -1.1, and hide inactive beat cards with .setOpacity(0) / .visible = false). Return ONLY the complete corrected JavaScript inside a single \`\`\`javascript block.`,
      });
      code = await callFireworksForThreeScene(messages);
    }
  }

  // If we produced at least one runtime-clean 3D scene (only minor soft margin warning), use the cleanest attempt
  if (bestValidCode) {
    onStatus?.(`3D scene ready for "${act.title}" (score ${bestScore})`);
    return bestValidCode;
  }

  throw new Error(
    `3D scene generation failed validation for "${act.title}" after ${maxAttempts} attempts: ${lastErrorSummary.slice(0, 420)}`
  );
}

export async function synthesizeThreeScenesForPlan(
  plan: VideoPlan,
  onStatus?: (msg: string) => void
): Promise<VideoPlan> {
  const updatedActs = [...plan.acts];
  const concurrency = getThreeConcurrency();
  let cursor = 0;

  const worker = async () => {
    while (cursor < plan.acts.length) {
      const idx = cursor++;
      const act = plan.acts[idx];
      const sceneCode = await generateThreeSceneForAct(plan, act, idx, onStatus);
      updatedActs[idx] = {
        ...updatedActs[idx],
        threeSceneCode: sceneCode,
      };
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, plan.acts.length) }, worker)
  );

  return {
    ...plan,
    acts: updatedActs,
  };
}
