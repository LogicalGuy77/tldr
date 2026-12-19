import fs from "node:fs/promises";
import path from "node:path";
import { generateManimClipForAct } from "../src/lib/manim";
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
  const planPath = path.join(process.cwd(), "data", "projects", "vllm-project-vllm-6d410a", "plan.json");
  const plan = JSON.parse(await fs.readFile(planPath, "utf8")) as VideoPlan;
  const idx = plan.acts.findIndex((a) => a.type === "insight");
  const t0 = Date.now();
  const url = await generateManimClipForAct(plan, plan.acts[idx], (msg) => {
    console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${msg}`);
  });
  if (url) {
    plan.acts[idx].manimVideoUrl = url;
    await saveProjectPlan(plan);
    console.log("SUCCESS:", url);
  } else {
    console.log("FAILED to render act_3");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
