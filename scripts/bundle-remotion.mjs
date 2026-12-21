import path from "node:path";
import { bundle } from "@remotion/bundler";
import { ensureBrowser } from "@remotion/renderer";

const entryPoint = path.join(process.cwd(), "src", "remotion", "index.ts");
const outDir = path.join(process.cwd(), "remotion-bundle");

console.log("1. Pre-building Remotion bundle into", outDir);
await bundle({
  entryPoint,
  outDir,
  webpackOverride: (config) => ({
    ...config,
    resolve: {
      ...config.resolve,
      alias: {
        ...(config.resolve?.alias ?? {}),
        "@": path.join(process.cwd(), "src"),
      },
    },
  }),
});

console.log("2. Pre-installing Remotion headless browser...");
await ensureBrowser();
console.log("Remotion bundle & browser ready!");
