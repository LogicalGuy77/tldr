import fs from "node:fs/promises";
import path from "node:path";
import { computeArchitectureLayout } from "../src/lib/layout";
import { synthesizeManimClipsForPlan } from "../src/lib/manim";
import { saveProjectPlan } from "../src/lib/storage";
import type { VideoPlan } from "../src/lib/schema";

async function main() {
  const envText = await fs.readFile(path.join(process.cwd(), ".env"), "utf8");
  for (const line of envText.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
    }
  }

  const projectId = "vllm-project-vllm-6d410a";
  const planPath = path.join(process.cwd(), "data", "projects", projectId, "plan.json");
  const plan = JSON.parse(await fs.readFile(planPath, "utf8")) as VideoPlan;

  console.log("1. Recomputing spacious 2-row architecture layout...");
  const laidOut = computeArchitectureLayout(plan.architecture.nodes, plan.architecture.edges);
  plan.architecture.nodes = laidOut.nodes;
  plan.architecture.edges = laidOut.edges;
  for (const n of laidOut.nodes) {
    console.log(
      `   - ${n.label}: (${n.layout?.x}, ${n.layout?.y}) ${n.layout?.width}x${n.layout?.height}`
    );
  }
  await saveProjectPlan(plan);

  console.log("\n2. Rendering bespoke Manim CE animations in Docker for 4 chapters...");
  const t0 = Date.now();
  const upgraded = await synthesizeManimClipsForPlan(plan, (msg) => {
    console.log(`   [${((Date.now() - t0) / 1000).toFixed(1)}s] ${msg}`);
  });

  await saveProjectPlan(upgraded);
  console.log("\n=== UPGRADE COMPLETE ===");
  for (const a of upgraded.acts) {
    console.log(
      `  - [${a.type}] ${a.title} | manimVideoUrl=${a.manimVideoUrl ?? "none (React/Graph/Code)"}`
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
