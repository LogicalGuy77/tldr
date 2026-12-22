import * as THREE from "three";
import type { Act, VideoPlan } from "./schema";
import {
  buildThreeSceneContext,
  checkThreeSceneSafety,
  compileThreeScene,
} from "@/remotion/three/sandbox";
import {
  createTldr3DKit,
  disposeThreeObject,
  type Tldr3DBoxTag,
} from "@/remotion/three/tldr3d-kit";

export interface SceneValidationReport {
  ok: boolean;
  fatalErrors: string[];
  layoutWarnings: string[];
  overlapScore: number; // 0 = mathematically clean, higher = worse overlaps/clipping
  visibleBoxCount: number;
}

interface ProjectedBox {
  label: string;
  kind: Tldr3DBoxTag["kind"];
  obj: THREE.Object3D;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  area: number;
}

function isObjectEffectivelyVisible(obj: THREE.Object3D): boolean {
  let curr: THREE.Object3D | null = obj;
  while (curr) {
    if (!curr.visible) return false;
    if (
      Math.abs(curr.scale.x) < 0.02 ||
      Math.abs(curr.scale.y) < 0.02 ||
      Math.abs(curr.scale.z) < 0.02
    ) {
      return false;
    }
    curr = curr.parent;
  }
  return true;
}

function isAncestorOrDescendant(a: THREE.Object3D, b: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = a;
  while (cur) {
    if (cur === b) return true;
    cur = cur.parent;
  }
  cur = b;
  while (cur) {
    if (cur === a) return true;
    cur = cur.parent;
  }
  return false;
}

function projectBoxToNdc(
  obj: THREE.Object3D,
  camera: THREE.PerspectiveCamera
): { minX: number; maxX: number; minY: number; maxY: number; inFront: boolean } | null {
  const box = new THREE.Box3().setFromObject(obj);
  if (box.isEmpty()) return null;

  const corners = [
    new THREE.Vector3(box.min.x, box.min.y, box.min.z),
    new THREE.Vector3(box.min.x, box.min.y, box.max.z),
    new THREE.Vector3(box.min.x, box.max.y, box.min.z),
    new THREE.Vector3(box.min.x, box.max.y, box.max.z),
    new THREE.Vector3(box.max.x, box.min.y, box.min.z),
    new THREE.Vector3(box.max.x, box.min.y, box.max.z),
    new THREE.Vector3(box.max.x, box.max.y, box.min.z),
    new THREE.Vector3(box.max.x, box.max.y, box.max.z),
  ];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let inFrontCount = 0;

  for (const c of corners) {
    c.project(camera);
    if (!Number.isFinite(c.x) || !Number.isFinite(c.y) || !Number.isFinite(c.z)) {
      return null;
    }
    if (c.z >= -1 && c.z <= 1) inFrontCount += 1;
    minX = Math.min(minX, c.x);
    maxX = Math.max(maxX, c.x);
    minY = Math.min(minY, c.y);
    maxY = Math.max(maxY, c.y);
  }

  return { minX, maxX, minY, maxY, inFront: inFrontCount > 0 };
}

/**
 * Dry-run an AI-generated Three.js scene in pure Node.js across every beat,
 * projecting all 3D labeled cards/nodes/panels through the real PerspectiveCamera
 * to catch syntax errors, runtime exceptions, off-screen clipping, caption collisions,
 * and pairwise 2D screen-space overlaps BEFORE saving.
 */
export function validateAndInspectThreeScene(
  code: string,
  plan: VideoPlan,
  act: Act
): SceneValidationReport {
  const fatalErrors: string[] = [];
  const layoutWarnings: string[] = [];
  let overlapScore = 0;
  let maxVisibleBoxes = 0;

  const safetyErrors = checkThreeSceneSafety(code);
  if (safetyErrors.length > 0) {
    return {
      ok: false,
      fatalErrors: safetyErrors,
      layoutWarnings: [],
      overlapScore: 999,
      visibleBoxCount: 0,
    };
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 140);
  camera.position.set(0, 1.5, 11);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();

  const kit = createTldr3DKit(THREE, { headless: true });

  try {
    const compiled = compileThreeScene(code);
    const fps = Math.max(1, plan.fps || 30);
    const initCtx = buildThreeSceneContext(plan, act, 0);
    const state = compiled.setup(THREE, kit, scene, camera, initCtx) ?? {};

    // Count total meshes created
    let meshCount = 0;
    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) meshCount += 1;
    });
    if (meshCount < 2) {
      fatalErrors.push(
        "Scene setup created fewer than 2 meshes — build a rich, complete 3D scene!"
      );
      return {
        ok: false,
        fatalErrors,
        layoutWarnings,
        overlapScore: 999,
        visibleBoxCount: 0,
      };
    }

    // Sample midpoint of every beat so every layout configuration is checked!
    const sampleFrames: Array<{ beatLabel: string; frame: number; sec: number }> =
      act.beats.map((b, idx) => {
        const midF = Math.min(
          act.durationInFrames - 1,
          Math.max(0, Math.round((b.startFrame + b.endFrame) / 2))
        );
        return {
          beatLabel: `Beat ${idx + 1}`,
          frame: midF,
          sec: Number((midF / fps).toFixed(1)),
        };
      });

    // Add a late-beat sample for long single-beat chapters
    if (sampleFrames.length === 1) {
      const f80 = Math.round(act.durationInFrames * 0.8);
      sampleFrames.push({
        beatLabel: "Beat 1 (late)",
        frame: f80,
        sec: Number((f80 / fps).toFixed(1)),
      });
    }

    const reportedKeys = new Set<string>();
    const cameraSnapshots: THREE.Vector3[] = [];

    for (const sample of sampleFrames) {
      const ctx = buildThreeSceneContext(plan, act, sample.frame);
      compiled.update(state, THREE, kit, scene, camera, ctx);

      if (
        !Number.isFinite(camera.position.x) ||
        !Number.isFinite(camera.position.y) ||
        !Number.isFinite(camera.position.z)
      ) {
        fatalErrors.push(
          `Camera position became NaN/Infinity at ${sample.beatLabel} (t=${sample.sec}s).`
        );
        break;
      }

      camera.aspect = 16 / 9;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      scene.updateMatrixWorld(true);
      cameraSnapshots.push(camera.position.clone());

      // Collect all visible tagged 3D visual cards/nodes/panels/titles
      const projected: ProjectedBox[] = [];
      scene.traverse((obj) => {
        const tag = obj.userData?.__tldrBox as Tldr3DBoxTag | undefined;
        if (!tag) return;
        if (!isObjectEffectivelyVisible(obj)) return;

        const proj = projectBoxToNdc(obj, camera);
        if (!proj) return;

        if (!proj.inFront) {
          const k = `behind:${tag.label}`;
          if (!reportedKeys.has(k)) {
            reportedKeys.add(k);
            layoutWarnings.push(
              `${sample.beatLabel} (t=${sample.sec}s): "${tag.label}" is behind the camera or outside clipping planes — pull camera back or move object in front of camera.`
            );
            overlapScore += 25;
          }
          return;
        }

        const w = Math.max(0, proj.maxX - proj.minX);
        const h = Math.max(0, proj.maxY - proj.minY);
        if (w < 0.01 || h < 0.01) return;

        // Check screen edge clipping & caption safe-zone collision
        if (proj.minX < -0.97 || proj.maxX > 0.97) {
          const k = `clipX:${tag.label}`;
          if (!reportedKeys.has(k)) {
            reportedKeys.add(k);
            layoutWarnings.push(
              `${sample.beatLabel} (t=${sample.sec}s): "${tag.label}" clips off the horizontal edge (ndcX=[${proj.minX.toFixed(2)}..${proj.maxX.toFixed(2)}]) — pull camera further back (higher Z) or tighten X spread.`
            );
            overlapScore += 18;
          }
        }
        if (proj.maxY > 0.91) {
          const k = `clipTop:${tag.label}`;
          if (!reportedKeys.has(k)) {
            reportedKeys.add(k);
            layoutWarnings.push(
              `${sample.beatLabel} (t=${sample.sec}s): "${tag.label}" collides with top margin (ndcY max=${proj.maxY.toFixed(2)} > 0.91) — lower its Y position.`
            );
            overlapScore += 15;
          }
        }
        if (proj.minY < -0.78) {
          const k = `clipBot:${tag.label}`;
          if (!reportedKeys.has(k)) {
            reportedKeys.add(k);
            layoutWarnings.push(
              `${sample.beatLabel} (t=${sample.sec}s): "${tag.label}" dips into the bottom karaoke caption bar (ndcY min=${proj.minY.toFixed(2)} < -0.78) — raise its Y position or raise camera lookAt Y.`
            );
            overlapScore += 20;
          }
        }

        projected.push({
          label: tag.label,
          kind: tag.kind,
          obj,
          minX: proj.minX,
          maxX: proj.maxX,
          minY: proj.minY,
          maxY: proj.maxY,
          area: w * h,
        });
      });

      maxVisibleBoxes = Math.max(maxVisibleBoxes, projected.length);

      // Pairwise 2D screen-space overlap check
      for (let i = 0; i < projected.length; i++) {
        for (let j = i + 1; j < projected.length; j++) {
          const a = projected[i];
          const b = projected[j];
          if (isAncestorOrDescendant(a.obj, b.obj)) continue;

          const interW = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
          const interH = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
          if (interW <= 0 || interH <= 0) continue;

          const interArea = interW * interH;
          const smallerArea = Math.max(Math.min(a.area, b.area), 0.0001);
          const overlapRatio = interArea / smallerArea;

          if (overlapRatio > 0.05) {
            const pct = Math.round(overlapRatio * 100);
            const pairKey = `ov:${[a.label, b.label].sort().join("|")}`;
            if (!reportedKeys.has(pairKey)) {
              reportedKeys.add(pairKey);
              layoutWarnings.push(
                `${sample.beatLabel} (t=${sample.sec}s): "${a.label}" overlaps "${b.label}" on screen by ${pct}% — increase spacing between them, hide inactive beat elements, or adjust camera angle.`
              );
            }
            overlapScore += Math.min(40, pct);
          }
        }
      }
    }

    // Check if the camera had zero movement across a multi-beat chapter (advisory only)
    if (cameraSnapshots.length >= 2) {
      let maxCamDelta = 0;
      for (let i = 1; i < cameraSnapshots.length; i++) {
        maxCamDelta = Math.max(
          maxCamDelta,
          cameraSnapshots[i].distanceTo(cameraSnapshots[0])
        );
      }
      if (maxCamDelta < 0.05) {
        layoutWarnings.push(
          "Camera stayed completely frozen across all beats — use kit.lerpCamera() for subtle cinematic 3D orbits and beat focus moves!"
        );
        overlapScore += 4;
      }
    }

    return {
      ok: fatalErrors.length === 0 && overlapScore <= 12,
      fatalErrors,
      layoutWarnings: layoutWarnings.slice(0, 10),
      overlapScore,
      visibleBoxCount: maxVisibleBoxes,
    };
  } catch (err) {
    fatalErrors.push(err instanceof Error ? err.message : String(err));
    return {
      ok: false,
      fatalErrors,
      layoutWarnings,
      overlapScore: 999,
      visibleBoxCount: maxVisibleBoxes,
    };
  } finally {
    disposeThreeObject(scene);
  }
}
