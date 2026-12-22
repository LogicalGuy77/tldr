import * as THREE from "three";
import type { VerifiedCodeSpotlight } from "@/lib/schema";

export const TLDR3D_COLORS = {
  BG: "#050811",
  SURFACE: "#0B1325",
  SLATE: "#0F1B33",
  CYAN: "#58C4DD",
  BLUE: "#38BDF8",
  YELLOW: "#FFFF00",
  GOLD: "#F0AC5F",
  GREEN: "#83C167",
  CORAL: "#FF6B6B",
  PURPLE: "#C084FC",
  TEAL: "#5CD0B3",
  WHITE: "#F8FAFC",
  MUTED: "#94A3B8",
} as const;

export interface Tldr3DKitsOptions {
  headless?: boolean;
}

export interface CameraKeyframe {
  t: number;
  pos: [number, number, number];
  lookAt: [number, number, number];
}

export interface Tldr3DBoxTag {
  label: string;
  kind: "card" | "node" | "code" | "title" | "badge" | "meter" | "grid";
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOut(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeInOut(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function springEase(t: number): number {
  const x = clamp01(t);
  if (x === 0 || x === 1) return x;
  return 1 - Math.pow(2, -9 * x) * Math.cos(x * Math.PI * 2.5);
}

function toVec3(input: THREE.Vector3 | [number, number, number]): THREE.Vector3 {
  if (input instanceof THREE.Vector3) return input.clone();
  return new THREE.Vector3(input[0] ?? 0, input[1] ?? 0, input[2] ?? 0);
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = String(text ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.length > 0) {
    const last = lines[maxLines - 1];
    if (ctx.measureText(last).width > maxWidth) {
      let trimmed = last;
      while (trimmed.length > 3 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
        trimmed = trimmed.slice(0, -1);
      }
      lines[maxLines - 1] = `${trimmed}…`;
    }
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function makeCanvasTexture(
  pxW: number,
  pxH: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  headless: boolean
): THREE.CanvasTexture | null {
  if (headless || typeof document === "undefined") {
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(64, Math.round(pxW));
  canvas.height = Math.max(64, Math.round(pxH));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  draw(ctx, canvas.width, canvas.height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function tagObject(obj: THREE.Object3D, tag: Tldr3DBoxTag) {
  obj.userData.__tldrBox = tag;
}

export function disposeThreeObject(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && typeof mesh.geometry.dispose === "function") {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      for (const m of mat) disposeMaterial(m);
    } else if (mat) {
      disposeMaterial(mat);
    }
  });
}

function disposeMaterial(mat: THREE.Material): void {
  const rec = mat as unknown as Record<string, unknown>;
  for (const key of ["map", "emissiveMap", "roughnessMap", "metalnessMap", "normalMap", "alphaMap"]) {
    const tex = rec[key];
    if (tex && typeof (tex as THREE.Texture).dispose === "function") {
      (tex as THREE.Texture).dispose();
    }
  }
  if (typeof mat.dispose === "function") {
    mat.dispose();
  }
}

export function createTldr3DKit(
  threeLib: typeof THREE = THREE,
  options: Tldr3DKitsOptions = {}
) {
  const headless = Boolean(options.headless);

  const kit = {
    colors: TLDR3D_COLORS,
    clamp01,
    lerp,
    easeOut,
    easeInOut,
    spring: springEase,

    beatWindow(timeSec: number, startSec: number, endSec: number): number {
      const dur = Math.max(endSec - startSec, 0.05);
      return clamp01((timeSec - startSec) / dur);
    },

    tagBox(obj: THREE.Object3D, label: string, kind: Tldr3DBoxTag["kind"] = "card") {
      tagObject(obj, { label, kind });
      return obj;
    },

    setCamera(
      camera: THREE.PerspectiveCamera,
      pos: THREE.Vector3 | [number, number, number],
      lookAt: THREE.Vector3 | [number, number, number]
    ) {
      const p = toVec3(pos);
      const l = toVec3(lookAt);
      camera.position.set(p.x, p.y, p.z);
      camera.lookAt(l.x, l.y, l.z);
      camera.updateProjectionMatrix();
    },

    lerpCamera(
      camera: THREE.PerspectiveCamera,
      keyframes: CameraKeyframe[],
      timeSec: number
    ) {
      if (!Array.isArray(keyframes) || keyframes.length === 0) return;
      const sorted = [...keyframes].sort((a, b) => a.t - b.t);
      if (timeSec <= sorted[0].t) {
        kit.setCamera(camera, sorted[0].pos, sorted[0].lookAt);
        return;
      }
      const last = sorted[sorted.length - 1];
      if (timeSec >= last.t) {
        kit.setCamera(camera, last.pos, last.lookAt);
        return;
      }
      for (let i = 0; i < sorted.length - 1; i++) {
        const a = sorted[i];
        const b = sorted[i + 1];
        if (timeSec >= a.t && timeSec <= b.t) {
          const u = easeInOut((timeSec - a.t) / Math.max(b.t - a.t, 0.001));
          camera.position.set(
            lerp(a.pos[0], b.pos[0], u),
            lerp(a.pos[1], b.pos[1], u),
            lerp(a.pos[2], b.pos[2], u)
          );
          camera.lookAt(
            lerp(a.lookAt[0], b.lookAt[0], u),
            lerp(a.lookAt[1], b.lookAt[1], u),
            lerp(a.lookAt[2], b.lookAt[2], u)
          );
          camera.updateProjectionMatrix();
          return;
        }
      }
    },

    setupStage(
      scene: THREE.Scene,
      cfg: {
        floorY?: number;
        fogNear?: number;
        fogFar?: number;
        gridColor?: string;
        gridOpacity?: number;
        starCount?: number;
      } = {}
    ) {
      const floorY = cfg.floorY ?? -3.2;
      const gridColor = cfg.gridColor ?? TLDR3D_COLORS.CYAN;
      const gridOpacity = cfg.gridOpacity ?? 0.16;
      const starCount = Math.min(48, Math.max(0, cfg.starCount ?? 30));

      scene.background = new threeLib.Color(TLDR3D_COLORS.BG);
      scene.fog = new threeLib.Fog(
        TLDR3D_COLORS.BG,
        cfg.fogNear ?? 11,
        cfg.fogFar ?? 34
      );

      const ambient = new threeLib.AmbientLight("#94A3B8", 0.65);
      const keyLight = new threeLib.DirectionalLight("#E0F2FE", 1.25);
      keyLight.position.set(4, 9, 8);
      const cyanLight = new threeLib.PointLight(TLDR3D_COLORS.CYAN, 36, 35);
      cyanLight.position.set(-7, 4, 6);
      const goldLight = new threeLib.PointLight(TLDR3D_COLORS.GOLD, 22, 35);
      goldLight.position.set(7, -1, 5);
      scene.add(ambient, keyLight, cyanLight, goldLight);

      // Perspective 3D Horizon Grid
      const floorGroup = new threeLib.Group();
      floorGroup.position.set(0, floorY, 0);

      const positions: number[] = [];
      const halfW = 24;
      const nearZ = 8;
      const farZ = -26;
      const step = 1.4;
      for (let x = -halfW; x <= halfW + 0.001; x += step) {
        positions.push(x, 0, nearZ, x, 0, farZ);
      }
      for (let z = farZ; z <= nearZ + 0.001; z += step) {
        positions.push(-halfW, 0, z, halfW, 0, z);
      }
      const gridGeo = new threeLib.BufferGeometry();
      gridGeo.setAttribute(
        "position",
        new threeLib.Float32BufferAttribute(positions, 3)
      );
      const gridMat = new threeLib.LineBasicMaterial({
        color: gridColor,
        transparent: true,
        opacity: gridOpacity,
      });
      const gridLines = new threeLib.LineSegments(gridGeo, gridMat);
      floorGroup.add(gridLines);

      // Center origin highlight axis
      const axisMat = new threeLib.MeshBasicMaterial({
        color: gridColor,
        transparent: true,
        opacity: Math.min(0.32, gridOpacity * 1.6),
      });
      const axisX = new threeLib.Mesh(new threeLib.PlaneGeometry(44, 0.03), axisMat);
      axisX.rotation.x = -Math.PI / 2;
      axisX.position.set(0, 0.006, -3);
      const axisZ = new threeLib.Mesh(
        new threeLib.PlaneGeometry(0.03, 32),
        axisMat.clone()
      );
      axisZ.rotation.x = -Math.PI / 2;
      axisZ.position.set(0, 0.006, -9);
      floorGroup.add(axisX, axisZ);
      scene.add(floorGroup);

      // Deterministic floating 3D starfield depth octahedra
      const starsGroup = new threeLib.Group();
      const starItems: Array<{
        mesh: THREE.Mesh;
        baseX: number;
        baseY: number;
        phase: number;
      }> = [];
      const starGeo = new threeLib.OctahedronGeometry(0.055, 0);
      const starPalette = [TLDR3D_COLORS.CYAN, TLDR3D_COLORS.GOLD, "#64748B"];

      for (let i = 0; i < starCount; i++) {
        const s1 = Math.sin(i * 19.31 + 1.7) * 43758.5453;
        const s2 = Math.sin(i * 73.17 + 4.3) * 24634.6345;
        const s3 = Math.sin(i * 41.89 + 9.1) * 19283.1234;
        const f1 = s1 - Math.floor(s1);
        const f2 = s2 - Math.floor(s2);
        const f3 = s3 - Math.floor(s3);
        const bx = (f1 - 0.5) * 22;
        const by = -1.6 + f2 * 7.2;
        const bz = -4.5 - f3 * 14;
        const m = new threeLib.Mesh(
          starGeo.clone(),
          new threeLib.MeshBasicMaterial({
            color: starPalette[i % starPalette.length],
            transparent: true,
            opacity: 0.42,
          })
        );
        const sc = 0.65 + (i % 3) * 0.42;
        m.scale.setScalar(sc);
        m.position.set(bx, by, bz);
        starsGroup.add(m);
        starItems.push({ mesh: m, baseX: bx, baseY: by, phase: i * 0.77 });
      }
      starGeo.dispose();
      scene.add(starsGroup);

      return {
        floor: floorGroup,
        stars: starsGroup,
        keyLight,
        cyanLight,
        goldLight,
        updateAmbient(timeSec: number) {
          for (const item of starItems) {
            item.mesh.position.y =
              item.baseY + Math.sin(timeSec * 0.8 + item.phase) * 0.16;
            item.mesh.position.x =
              item.baseX + Math.cos(timeSec * 0.55 + item.phase) * 0.1;
            item.mesh.rotation.x = timeSec * 0.45 + item.phase;
            item.mesh.rotation.y = timeSec * 0.6;
          }
        },
      };
    },

    glassCard(cfg: {
      title: string;
      subtitle?: string;
      badge?: string;
      bodyLines?: string[];
      color?: string;
      width?: number;
      height?: number;
      depth?: number;
    }) {
      const color = cfg.color ?? TLDR3D_COLORS.CYAN;
      const bodyLines = cfg.bodyLines ?? [];
      const w = Math.max(1.8, cfg.width ?? 3.4);
      const h = Math.max(1.1, cfg.height ?? (bodyLines.length > 0 ? 2.15 : 1.55));
      const d = Math.max(0.08, cfg.depth ?? 0.16);

      const group = new threeLib.Group();
      tagObject(group, { label: cfg.title || "Card", kind: "card" });

      // 3D Dark Metallic Glass Slab
      const bodyMat = new threeLib.MeshStandardMaterial({
        color: "#0C162A",
        emissive: color,
        emissiveIntensity: 0.12,
        metalness: 0.72,
        roughness: 0.25,
      });
      const slab = new threeLib.Mesh(new threeLib.BoxGeometry(w, h, d), bodyMat);
      group.add(slab);

      // Clean 12-edge outer border (EdgesGeometry — NEVER draws diagonal triangles across card face!)
      const rimBoxGeo = new threeLib.BoxGeometry(w + 0.03, h + 0.03, d + 0.02);
      const rimEdgesGeo = new threeLib.EdgesGeometry(rimBoxGeo);
      rimBoxGeo.dispose();
      const rimMat = new threeLib.LineBasicMaterial({
        color,
        transparent: true,
        opacity: 0.55,
      });
      const rim = new threeLib.LineSegments(rimEdgesGeo, rimMat);
      group.add(rim);

      // Crisp 2x HiDPI Front Texture Face (mipmapped for zero minification aliasing)
      const pxW = Math.round(w * 320);
      const pxH = Math.round(h * 320);
      const tex = makeCanvasTexture(
        pxW,
        pxH,
        (c, cw, ch) => {
          const grad = c.createLinearGradient(0, 0, 0, ch);
          grad.addColorStop(0, "#142442");
          grad.addColorStop(1, "#091224");
          drawRoundedRect(c, 6, 6, cw - 12, ch - 12, 28);
          c.fillStyle = grad;
          c.fill();

          c.lineWidth = 7;
          c.strokeStyle = color;
          c.stroke();

          // Top luminous hairline accent
          c.fillStyle = color;
          c.fillRect(36, 16, cw - 72, 7);

          let cursorY = 64;
          if (cfg.badge) {
            c.font = "700 28px 'JetBrains Mono', monospace";
            c.fillStyle = color;
            c.fillText(cfg.badge.toUpperCase().slice(0, 32), 44, cursorY);
            cursorY += 48;
          }

          c.font = "700 50px Inter, system-ui, sans-serif";
          c.fillStyle = "#F8FAFC";
          const titleLines = wrapCanvasText(c, cfg.title, cw - 88, 2);
          for (const tl of titleLines) {
            c.fillText(tl, 44, cursorY + 18);
            cursorY += 62;
          }

          if (cfg.subtitle) {
            c.font = "500 34px Inter, system-ui, sans-serif";
            c.fillStyle = "#CBD5E1";
            const subLines = wrapCanvasText(c, cfg.subtitle, cw - 88, 2);
            for (const sl of subLines) {
              c.fillText(sl, 44, cursorY + 14);
              cursorY += 46;
            }
          }

          if (bodyLines.length > 0) {
            cursorY += 10;
            c.font = "500 32px Inter, system-ui, sans-serif";
            c.fillStyle = "#E2E8F0";
            for (const line of bodyLines.slice(0, 4)) {
              const wrapped = wrapCanvasText(c, `• ${line}`, cw - 92, 2);
              for (const wl of wrapped) {
                if (cursorY > ch - 28) break;
                c.fillText(wl, 44, cursorY + 14);
                cursorY += 42;
              }
            }
          }
        },
        headless
      );

      const faceMat = new threeLib.MeshBasicMaterial({
        map: tex ?? undefined,
        color: tex ? "#FFFFFF" : "#10203A",
        transparent: true,
        opacity: 1,
      });
      const face = new threeLib.Mesh(
        new threeLib.PlaneGeometry(w - 0.04, h - 0.04),
        faceMat
      );
      face.position.z = d / 2 + 0.006;
      group.add(face);

      return Object.assign(group, {
        width: w,
        height: h,
        depth: d,
        setGlow(intensity: number) {
          const g = clamp01(intensity);
          bodyMat.emissiveIntensity = 0.1 + g * 0.65;
          rimMat.opacity = 0.25 + g * 0.65;
        },
        setOpacity(alpha: number) {
          const a = clamp01(alpha);
          group.visible = a > 0.01;
          faceMat.opacity = a;
          bodyMat.transparent = a < 0.99;
          bodyMat.opacity = a;
          rimMat.opacity = 0.34 * a;
        },
      });
    },

    nodeBlock(cfg: {
      label: string;
      subtitle?: string;
      badge?: string;
      color?: string;
      shape?: "box" | "cylinder" | "hex";
      width?: number;
      height?: number;
      depth?: number;
    }) {
      const color = cfg.color ?? TLDR3D_COLORS.CYAN;
      const w = Math.max(1.8, cfg.width ?? 2.65);
      const h = Math.max(0.95, cfg.height ?? 1.25);
      const d = Math.max(0.32, cfg.depth ?? 0.58);

      const group = new threeLib.Group();
      tagObject(group, { label: cfg.label || "Node", kind: "node" });

      const chassisMat = new threeLib.MeshStandardMaterial({
        color: "#0D1A30",
        emissive: color,
        emissiveIntensity: 0.16,
        metalness: 0.78,
        roughness: 0.24,
      });

      const cylRadius = Math.min(w * 0.34, d * 0.95);
      const chassisGeo =
        cfg.shape === "cylinder"
          ? new threeLib.CylinderGeometry(cylRadius, cylRadius * 1.06, h, 24)
          : cfg.shape === "hex"
          ? new threeLib.CylinderGeometry(cylRadius, cylRadius, h, 6)
          : new threeLib.BoxGeometry(w, h, d);

      const chassis = new threeLib.Mesh(chassisGeo, chassisMat);
      group.add(chassis);

      // Glowing top crown bar
      const topBarMat = new threeLib.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.75,
        roughness: 0.2,
      });
      const topBar = new threeLib.Mesh(
        cfg.shape === "box" || !cfg.shape
          ? new threeLib.BoxGeometry(w * 0.86, 0.065, d * 0.65)
          : new threeLib.CylinderGeometry(cylRadius * 0.82, cylRadius * 0.82, 0.065, cfg.shape === "hex" ? 6 : 24),
        topBarMat
      );
      topBar.position.y = h / 2 + 0.036;
      group.add(topBar);

      // Crisp Mipmapped HiDPI Front Face Plate (vertically balanced, zero pixelation!)
      const pxW = Math.round(w * 340);
      const pxH = Math.round(h * 340);
      const tex = makeCanvasTexture(
        pxW,
        pxH,
        (c, cw, ch) => {
          const grad = c.createLinearGradient(0, 0, 0, ch);
          grad.addColorStop(0, "#132240");
          grad.addColorStop(1, "#091326");
          drawRoundedRect(c, 6, 6, cw - 12, ch - 12, 24);
          c.fillStyle = grad;
          c.fill();
          c.lineWidth = 7;
          c.strokeStyle = color;
          c.stroke();

          // Top inner accent line
          c.fillStyle = color;
          c.fillRect(36, 16, cw - 72, 6);

          c.textAlign = "left";
          let y = cfg.badge ? Math.round(ch * 0.26) : Math.round(ch * 0.44);
          if (cfg.badge) {
            c.font = "700 28px 'JetBrains Mono', monospace";
            c.fillStyle = color;
            c.fillText(cfg.badge.toUpperCase().slice(0, 26), 42, y);
            y += 58;
          }

          c.font = "700 54px Inter, system-ui, sans-serif";
          c.fillStyle = "#FFFFFF";
          const lines = wrapCanvasText(c, cfg.label, cw - 84, 2);
          for (const ln of lines) {
            c.fillText(ln, 42, y);
            y += 60;
          }

          if (cfg.subtitle) {
            c.font = "600 32px 'JetBrains Mono', monospace";
            c.fillStyle = "#CBD5E1";
            const sub = wrapCanvasText(c, cfg.subtitle, cw - 84, 1)[0] ?? "";
            c.fillText(sub, 42, ch - 38);
          }
        },
        headless
      );

      const faceMat = new threeLib.MeshBasicMaterial({
        map: tex ?? undefined,
        color: tex ? "#FFFFFF" : "#122440",
        transparent: true,
        opacity: 1,
      });
      const faceZ =
        cfg.shape === "box" || !cfg.shape ? d / 2 + 0.01 : cylRadius * 1.07 + 0.02;
      const face = new threeLib.Mesh(
        new threeLib.PlaneGeometry(w * 0.94, h * 0.9),
        faceMat
      );
      face.position.z = faceZ;
      group.add(face);

      return Object.assign(group, {
        width: w,
        height: h,
        depth: d,
        setActive(level: number) {
          const lv = clamp01(level);
          chassisMat.emissiveIntensity = 0.14 + lv * 0.72;
          topBarMat.emissiveIntensity = 0.55 + lv * 1.1;
          const sc = 1 + lv * 0.07;
          group.scale.set(sc, sc, sc);
        },
        setOpacity(alpha: number) {
          const a = clamp01(alpha);
          group.visible = a > 0.01;
          faceMat.opacity = a;
          chassisMat.transparent = a < 0.99;
          chassisMat.opacity = a;
          topBarMat.transparent = a < 0.99;
          topBarMat.opacity = a;
        },
      });
    },

    codePanel(
      spotlight: VerifiedCodeSpotlight | undefined,
      cfg: { width?: number; height?: number; depth?: number } = {}
    ) {
      const w = Math.max(4.0, cfg.width ?? 6.2);
      const h = Math.max(2.6, cfg.height ?? 3.6);
      const d = Math.max(0.1, cfg.depth ?? 0.16);
      const group = new threeLib.Group();
      tagObject(group, {
        label: spotlight?.symbolName || "Code Panel",
        kind: "code",
      });

      const frameMat = new threeLib.MeshStandardMaterial({
        color: "#091122",
        emissive: TLDR3D_COLORS.CYAN,
        emissiveIntensity: 0.18,
        metalness: 0.78,
        roughness: 0.22,
      });
      const slab = new threeLib.Mesh(new threeLib.BoxGeometry(w, h, d), frameMat);
      group.add(slab);

      const pxW = 1600;
      const pxH = Math.round(1600 * (h / w));
      const tex = makeCanvasTexture(
        pxW,
        pxH,
        (c, cw, ch) => {
          drawRoundedRect(c, 6, 6, cw - 12, ch - 12, 26);
          c.fillStyle = "#081020";
          c.fill();
          c.lineWidth = 6;
          c.strokeStyle = "#38BDF8";
          c.stroke();

          // Header strip
          c.fillStyle = "#101E38";
          c.fillRect(10, 10, cw - 20, 84);
          c.fillStyle = TLDR3D_COLORS.CYAN;
          c.font = "700 30px 'JetBrains Mono', monospace";
          const filePath = spotlight?.filePath ?? "source.ts";
          c.fillText(filePath.slice(0, 52), 36, 62);

          c.fillStyle = TLDR3D_COLORS.YELLOW;
          const sym = spotlight?.symbolName ? `ƒ ${spotlight.symbolName}()` : "";
          c.textAlign = "right";
          c.fillText(sym.slice(0, 34), cw - 36, 62);
          c.textAlign = "left";

          const lines = spotlight?.lines ?? [];
          const hlStart = spotlight?.highlightStart ?? 1;
          const hlEnd = spotlight?.highlightEnd ?? 5;
          const maxRows = Math.min(lines.length, 13);
          const availH = ch - (spotlight?.callout ? 220 : 124);
          const rowH = Math.min(64, Math.max(36, Math.floor(availH / Math.max(maxRows, 1))));
          const fontSize = Math.min(34, Math.max(22, Math.floor(rowH * 0.58)));
          c.font = `600 ${fontSize}px 'JetBrains Mono', monospace`;

          let y = 136;
          for (let i = 0; i < maxRows; i++) {
            const ln = lines[i];
            const isHl = ln.lineNumber >= hlStart && ln.lineNumber <= hlEnd;
            if (isHl) {
              c.fillStyle = "rgba(255, 255, 0, 0.16)";
              c.fillRect(12, y - rowH * 0.72, cw - 24, rowH);
              c.fillStyle = TLDR3D_COLORS.YELLOW;
              c.fillRect(12, y - rowH * 0.72, 10, rowH);
            }
            c.fillStyle = isHl ? TLDR3D_COLORS.YELLOW : "#64748B";
            c.fillText(String(ln.lineNumber).padStart(3, " "), 30, y);

            let x = 118;
            c.globalAlpha = isHl ? 1.0 : 0.68;
            for (const tok of ln.tokens) {
              if (x > cw - 40) break;
              c.fillStyle = tok.color || "#E2E8F0";
              c.fillText(tok.content, x, y);
              x += c.measureText(tok.content).width;
            }
            c.globalAlpha = 1.0;
            y += rowH;
          }

          // Teacher callout footer strip
          if (spotlight?.callout) {
            c.fillStyle = "rgba(16, 28, 52, 0.98)";
            c.fillRect(12, ch - 110, cw - 24, 96);
            c.fillStyle = TLDR3D_COLORS.YELLOW;
            c.fillRect(12, ch - 110, 10, 96);
            c.font = "600 32px Inter, system-ui, sans-serif";
            c.fillStyle = "#F8FAFC";
            const callLines = wrapCanvasText(c, spotlight.callout, cw - 80, 2);
            callLines.forEach((cl, idx) => {
              c.fillText(cl, 40, ch - 66 + idx * 38);
            });
          }
        },
        headless
      );

      const faceMat = new threeLib.MeshBasicMaterial({
        map: tex ?? undefined,
        color: tex ? "#FFFFFF" : "#0A152B",
        transparent: true,
        opacity: 1,
      });
      const face = new threeLib.Mesh(
        new threeLib.PlaneGeometry(w - 0.04, h - 0.04),
        faceMat
      );
      face.position.z = d / 2 + 0.008;
      group.add(face);

      return Object.assign(group, {
        width: w,
        height: h,
        depth: d,
        setGlow(intensity: number) {
          frameMat.emissiveIntensity = 0.14 + clamp01(intensity) * 0.65;
        },
        setOpacity(alpha: number) {
          const a = clamp01(alpha);
          group.visible = a > 0.01;
          faceMat.opacity = a;
          frameMat.transparent = a < 0.99;
          frameMat.opacity = a;
        },
      });
    },

    titleBanner(
      title: string,
      subtitle?: string,
      cfg: { color?: string; width?: number } = {}
    ) {
      const color = cfg.color ?? TLDR3D_COLORS.CYAN;
      const w = Math.max(3.6, cfg.width ?? 7.4);
      const h = subtitle ? 1.15 : 0.78;
      const group = new threeLib.Group();
      tagObject(group, { label: title || "Title", kind: "title" });

      const pxW = Math.round(w * 200);
      const pxH = Math.round(h * 200);
      const tex = makeCanvasTexture(
        pxW,
        pxH,
        (c, cw, ch) => {
          c.clearRect(0, 0, cw, ch);
          c.textAlign = "center";
          c.font = "700 54px Georgia, serif";
          c.fillStyle = "#F8FAFC";
          const mainLine = wrapCanvasText(c, title, cw - 40, 1)[0] ?? title;
          c.fillText(mainLine, cw / 2, subtitle ? 74 : ch * 0.62);

          // Glowing underline accent
          c.fillStyle = color;
          c.fillRect(cw * 0.34, subtitle ? 94 : ch - 18, cw * 0.32, 4);

          if (subtitle) {
            c.font = "600 28px 'JetBrains Mono', monospace";
            c.fillStyle = color;
            const subLine = wrapCanvasText(c, subtitle, cw - 60, 1)[0] ?? subtitle;
            c.fillText(subLine, cw / 2, 146);
          }
        },
        headless
      );

      const mat = new threeLib.MeshBasicMaterial({
        map: tex ?? undefined,
        color: tex ? "#FFFFFF" : color,
        transparent: true,
        opacity: 1,
        depthWrite: false,
      });
      const mesh = new threeLib.Mesh(new threeLib.PlaneGeometry(w, h), mat);
      group.add(mesh);

      return Object.assign(group, {
        width: w,
        height: h,
        setOpacity(alpha: number) {
          const a = clamp01(alpha);
          group.visible = a > 0.01;
          mat.opacity = a;
        },
      });
    },

    badge(
      text: string,
      cfg: { color?: string; width?: number; height?: number } = {}
    ) {
      const color = cfg.color ?? TLDR3D_COLORS.CYAN;
      const w = cfg.width ?? Math.max(1.6, Math.min(4.2, text.length * 0.13 + 0.7));
      const h = cfg.height ?? 0.48;
      const group = new threeLib.Group();
      tagObject(group, { label: text || "Badge", kind: "badge" });

      const pxW = Math.round(w * 320);
      const pxH = Math.round(h * 320);
      const tex = makeCanvasTexture(
        pxW,
        pxH,
        (c, cw, ch) => {
          drawRoundedRect(c, 5, 5, cw - 10, ch - 10, ch * 0.42);
          c.fillStyle = "rgba(8, 15, 32, 0.95)";
          c.fill();
          c.lineWidth = 5;
          c.strokeStyle = color;
          c.stroke();

          c.textAlign = "center";
          c.textBaseline = "middle";
          c.font = "700 42px 'JetBrains Mono', monospace";
          c.fillStyle = color;
          const txt = wrapCanvasText(c, text, cw - 44, 1)[0] ?? text;
          c.fillText(txt, cw / 2, ch / 2 + 2);
        },
        headless
      );

      const mat = new threeLib.MeshBasicMaterial({
        map: tex ?? undefined,
        color: tex ? "#FFFFFF" : color,
        transparent: true,
        opacity: 1,
      });
      const mesh = new threeLib.Mesh(new threeLib.PlaneGeometry(w, h), mat);
      group.add(mesh);

      return Object.assign(group, {
        width: w,
        height: h,
        setOpacity(alpha: number) {
          const a = clamp01(alpha);
          group.visible = a > 0.01;
          mat.opacity = a;
        },
      });
    },

    curvedBeam(
      startInput: THREE.Vector3 | [number, number, number],
      endInput: THREE.Vector3 | [number, number, number],
      cfg: {
        color?: string;
        radius?: number;
        arcHeight?: number;
        arcOffsetZ?: number;
        segments?: number;
      } = {}
    ) {
      const start = toVec3(startInput);
      const end = toVec3(endInput);
      const mid = start.clone().add(end).multiplyScalar(0.5);
      mid.y += cfg.arcHeight ?? 0.65;
      mid.z += cfg.arcOffsetZ ?? 0;

      const curve = new threeLib.QuadraticBezierCurve3(start, mid, end);
      const tubularSegments = Math.max(12, Math.min(40, cfg.segments ?? 28));
      const radialSegments = 8;
      const geo = new threeLib.TubeGeometry(
        curve,
        tubularSegments,
        cfg.radius ?? 0.032,
        radialSegments,
        false
      );
      const totalIndexCount = geo.index ? geo.index.count : geo.attributes.position.count;
      const color = cfg.color ?? TLDR3D_COLORS.CYAN;
      const mat = new threeLib.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.65,
        transparent: true,
        opacity: 0.85,
      });
      const mesh = new threeLib.Mesh(geo, mat);

      return {
        mesh,
        curve,
        setProgress(progress: number) {
          const p = clamp01(progress);
          mesh.visible = p > 0.005;
          const count = Math.floor((totalIndexCount * p) / 3) * 3;
          geo.setDrawRange(0, count);
        },
        setHighlight(active: boolean, activeColor = TLDR3D_COLORS.YELLOW) {
          const targetCol = active ? activeColor : color;
          mat.color.set(targetCol);
          mat.emissive.set(targetCol);
          mat.emissiveIntensity = active ? 1.25 : 0.55;
          mat.opacity = active ? 0.98 : 0.6;
        },
        sample(t: number): THREE.Vector3 {
          return curve.getPoint(clamp01(t));
        },
      };
    },

    packet(cfg: { color?: string; size?: number; trailCount?: number } = {}) {
      const color = cfg.color ?? TLDR3D_COLORS.YELLOW;
      const size = cfg.size ?? 0.14;
      const trailCount = Math.min(6, Math.max(1, cfg.trailCount ?? 4));
      const group = new threeLib.Group();

      const core = new threeLib.Mesh(
        new threeLib.SphereGeometry(size, 14, 14),
        new threeLib.MeshBasicMaterial({ color: "#FFFFFF" })
      );
      const halo = new threeLib.Mesh(
        new threeLib.SphereGeometry(size * 1.9, 14, 14),
        new threeLib.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.38,
        })
      );
      const head = new threeLib.Group();
      head.add(core, halo);
      group.add(head);

      const trail: THREE.Mesh[] = [];
      for (let i = 0; i < trailCount; i++) {
        const tm = new threeLib.Mesh(
          new threeLib.SphereGeometry(size * (0.85 - i * 0.14), 10, 10),
          new threeLib.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: Math.max(0.12, 0.55 - i * 0.11),
          })
        );
        group.add(tm);
        trail.push(tm);
      }

      return Object.assign(group, {
        moveAlong(beam: { sample: (t: number) => THREE.Vector3 }, t: number) {
          const u = clamp01(t);
          group.visible = u > 0.005 && u < 0.995;
          head.position.copy(beam.sample(u));
          for (let i = 0; i < trail.length; i++) {
            const tu = clamp01(u - (i + 1) * 0.045);
            trail[i].position.copy(beam.sample(tu));
          }
        },
      });
    },

    shockwave(cfg: { color?: string; baseRadius?: number } = {}) {
      const color = cfg.color ?? TLDR3D_COLORS.YELLOW;
      const mat = new threeLib.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0,
      });
      const mesh = new threeLib.Mesh(
        new threeLib.TorusGeometry(cfg.baseRadius ?? 0.45, 0.025, 10, 48),
        mat
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;

      return Object.assign(mesh, {
        setProgress(progress: number) {
          const p = clamp01(progress);
          mesh.visible = p > 0.01 && p < 0.99;
          const sc = 1 + p * 2.4;
          mesh.scale.set(sc, sc, 1);
          mat.opacity = (1 - p) * 0.85;
        },
      });
    },

    memoryBlocks(cfg: {
      rows?: number;
      cols?: number;
      layers?: number;
      cellSize?: number;
      gap?: number;
      color?: string;
      emptyColor?: string;
      label?: string;
    } = {}) {
      const rows = Math.max(1, Math.min(6, cfg.rows ?? 2));
      const cols = Math.max(1, Math.min(10, cfg.cols ?? 6));
      const layers = Math.max(1, Math.min(4, cfg.layers ?? 1));
      const size = cfg.cellSize ?? 0.44;
      const gap = cfg.gap ?? 0.14;
      const fillColor = cfg.color ?? TLDR3D_COLORS.CYAN;
      const emptyColor = cfg.emptyColor ?? TLDR3D_COLORS.CORAL;

      const group = new threeLib.Group();
      if (cfg.label) {
        tagObject(group, { label: cfg.label, kind: "grid" });
      }

      const cells: Array<{
        mesh: THREE.Mesh;
        wire: THREE.LineSegments;
        mat: THREE.MeshStandardMaterial;
        wireMat: THREE.LineBasicMaterial;
        basePos: THREE.Vector3;
      }> = [];

      const step = size + gap;
      const offsetX = ((cols - 1) * step) / 2;
      const offsetY = ((rows - 1) * step) / 2;
      const offsetZ = ((layers - 1) * step) / 2;

      for (let l = 0; l < layers; l++) {
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const mat = new threeLib.MeshStandardMaterial({
              color: fillColor,
              emissive: fillColor,
              emissiveIntensity: 0.35,
              metalness: 0.45,
              roughness: 0.25,
              transparent: true,
              opacity: 0.85,
            });
            const boxGeo = new threeLib.BoxGeometry(size, size, size);
            const mesh = new threeLib.Mesh(boxGeo, mat);
            const wireMat = new threeLib.LineBasicMaterial({
              color: fillColor,
              transparent: true,
              opacity: 0.55,
            });
            const wireBox = new threeLib.BoxGeometry(size * 1.02, size * 1.02, size * 1.02);
            const wire = new threeLib.LineSegments(
              new threeLib.EdgesGeometry(wireBox),
              wireMat
            );
            wireBox.dispose();
            const px = c * step - offsetX;
            const py = offsetY - r * step;
            const pz = l * step - offsetZ;
            mesh.position.set(px, py, pz);
            wire.position.set(px, py, pz);
            group.add(mesh, wire);
            cells.push({
              mesh,
              wire,
              mat,
              wireMat,
              basePos: new threeLib.Vector3(px, py, pz),
            });
          }
        }
      }

      return Object.assign(group, {
        cells,
        setCell(
          idx: number,
          opts: {
            filled?: boolean;
            color?: string;
            scaleY?: number;
            liftY?: number;
          }
        ) {
          const cell = cells[idx];
          if (!cell) return;
          const isFilled = opts.filled ?? true;
          const col = opts.color ?? (isFilled ? fillColor : emptyColor);
          cell.mat.color.set(col);
          cell.mat.emissive.set(col);
          cell.mat.emissiveIntensity = isFilled ? 0.52 : 0.1;
          cell.mat.opacity = isFilled ? 0.88 : 0.18;
          cell.wireMat.color.set(col);
          cell.wireMat.opacity = isFilled ? 0.55 : 0.28;
          const sy = Math.max(0.1, opts.scaleY ?? 1);
          const ly = opts.liftY ?? 0;
          cell.mesh.scale.set(1, sy, 1);
          cell.wire.scale.set(1, sy, 1);
          cell.mesh.position.set(cell.basePos.x, cell.basePos.y + ly, cell.basePos.z);
          cell.wire.position.copy(cell.mesh.position);
        },
      });
    },

    barMeter(cfg: {
      label: string;
      valueText?: string;
      ratio?: number;
      width?: number;
      color?: string;
    }) {
      const w = Math.max(1.8, cfg.width ?? 3.4);
      const barH = 0.28;
      const barD = 0.24;
      const color = cfg.color ?? TLDR3D_COLORS.GREEN;

      const group = new threeLib.Group();
      tagObject(group, { label: cfg.label || "Meter", kind: "meter" });

      // Translucent outer track
      const track = new threeLib.Mesh(
        new threeLib.BoxGeometry(w, barH, barD),
        new threeLib.MeshStandardMaterial({
          color: "#0C1527",
          transparent: true,
          opacity: 0.72,
          roughness: 0.35,
        })
      );
      const trackWireBox = new threeLib.BoxGeometry(w + 0.02, barH + 0.02, barD + 0.02);
      const trackWire = new threeLib.LineSegments(
        new threeLib.EdgesGeometry(trackWireBox),
        new threeLib.LineBasicMaterial({
          color: "#475569",
          transparent: true,
          opacity: 0.65,
        })
      );
      trackWireBox.dispose();
      group.add(track, trackWire);

      // Volumetric glowing fill bar
      const fillMat = new threeLib.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.65,
        roughness: 0.2,
      });
      const fill = new threeLib.Mesh(
        new threeLib.BoxGeometry(w - 0.08, barH - 0.08, barD - 0.06),
        fillMat
      );
      group.add(fill);

      // Crisp label plane cleanly above the 3D bar (guaranteed zero left/right collision)
      const tex = makeCanvasTexture(
        Math.round(w * 280),
        120,
        (c, cw, ch) => {
          c.clearRect(0, 0, cw, ch);
          c.font = "700 30px 'JetBrains Mono', monospace";
          let rightReserved = 0;
          if (cfg.valueText) {
            c.fillStyle = color;
            c.textAlign = "right";
            const valStr = wrapCanvasText(c, cfg.valueText, cw * 0.44, 1)[0] ?? cfg.valueText;
            rightReserved = c.measureText(valStr).width + 24;
            c.fillText(valStr, cw - 8, ch - 26);
          }
          c.fillStyle = "#CBD5E1";
          c.textAlign = "left";
          const lblStr =
            wrapCanvasText(c, cfg.label, Math.max(120, cw - rightReserved - 16), 1)[0] ??
            cfg.label;
          c.fillText(lblStr, 8, ch - 26);
        },
        headless
      );
      const lblMesh = new threeLib.Mesh(
        new threeLib.PlaneGeometry(w, 0.42),
        new threeLib.MeshBasicMaterial({
          map: tex ?? undefined,
          color: tex ? "#FFFFFF" : color,
          transparent: true,
          depthWrite: false,
        })
      );
      lblMesh.position.set(0, barH / 2 + 0.28, barD / 2);
      group.add(lblMesh);

      const setRatio = (ratio: number) => {
        const r = Math.max(0.03, clamp01(ratio));
        fill.scale.set(r, 1, 1);
        fill.position.x = -((w - 0.08) * (1 - r)) / 2;
      };
      setRatio(cfg.ratio ?? 0.5);

      return Object.assign(group, { setRatio });
    },

    gyroSculpture(cfg: { radius?: number; color?: string; accent?: string } = {}) {
      const r = cfg.radius ?? 1.2;
      const color = cfg.color ?? TLDR3D_COLORS.CYAN;
      const accent = cfg.accent ?? TLDR3D_COLORS.GOLD;
      const group = new threeLib.Group();

      const core = new threeLib.Mesh(
        new threeLib.IcosahedronGeometry(r, 1),
        new threeLib.MeshStandardMaterial({
          color: "#0C1B33",
          emissive: color,
          emissiveIntensity: 0.35,
          metalness: 0.8,
          roughness: 0.22,
          flatShading: true,
          transparent: true,
          opacity: 0.82,
        })
      );
      const lattice = new threeLib.Mesh(
        new threeLib.IcosahedronGeometry(r * 1.06, 1),
        new threeLib.MeshBasicMaterial({
          color,
          wireframe: true,
          transparent: true,
          opacity: 0.48,
        })
      );
      const ring1 = new threeLib.Mesh(
        new threeLib.TorusGeometry(r * 1.48, 0.02, 10, 72),
        new threeLib.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.8,
          transparent: true,
          opacity: 0.7,
        })
      );
      ring1.rotation.set(0.65, 0.25, 0);

      const ring2 = new threeLib.Mesh(
        new threeLib.TorusGeometry(r * 1.78, 0.015, 10, 72),
        new threeLib.MeshStandardMaterial({
          color: accent,
          emissive: accent,
          emissiveIntensity: 0.75,
          transparent: true,
          opacity: 0.55,
        })
      );
      ring2.rotation.set(-0.6, -0.35, 0.2);

      group.add(core, lattice, ring1, ring2);

      return Object.assign(group, {
        spin(timeSec: number, speed = 1) {
          core.rotation.set(timeSec * 0.35 * speed, timeSec * 0.55 * speed, 0);
          lattice.rotation.copy(core.rotation);
          ring1.rotation.z = timeSec * 0.7 * speed;
          ring2.rotation.z = -timeSec * 0.55 * speed;
        },
      });
    },

    disposeObject: disposeThreeObject,
  };

  return kit;
}

export type Tldr3DKit = ReturnType<typeof createTldr3DKit>;
