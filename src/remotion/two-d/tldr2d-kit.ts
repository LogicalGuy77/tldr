export const TLDR2D_COLORS = {
  BG: "#050811",
  SURFACE: "#0B1325",
  CARD: "#0F1A30",
  CARD_ALT: "#0B1426",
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
  BORDER: "#243554",
} as const;

export const TLDR2D_STAGE = {
  width: 1920,
  height: 1080,
  left: 110,
  right: 1810,
  top: 215,
  bottom: 865,
  centerX: 960,
  centerY: 540,
} as const;

export interface Recorded2DBox {
  label: string;
  kind: string;
  x: number;
  y: number;
  w: number;
  h: number;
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

function roundedRectPath(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + rad, y);
  c.arcTo(x + w, y, x + w, y + h, rad);
  c.arcTo(x + w, y + h, x, y + h, rad);
  c.arcTo(x, y + h, x, y, rad);
  c.arcTo(x, y, x + w, y, rad);
  c.closePath();
}

function wrapText(
  c: CanvasRenderingContext2D,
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
  let cur = "";
  for (const word of words) {
    const next = cur ? `${cur} ${word}` : word;
    if (c.measureText(next).width <= maxWidth) {
      cur = next;
    } else {
      if (cur) lines.push(cur);
      cur = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length === maxLines) {
    let last = lines[maxLines - 1];
    while (last.length > 3 && c.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    if (last !== lines[maxLines - 1]) lines[maxLines - 1] = `${last}…`;
  }
  return lines;
}

export function createTldr2DKit() {
  const boxes: Recorded2DBox[] = [];
  let headerDrawn = false;

  const recordBox = (
    label: string,
    kind: string,
    x: number,
    y: number,
    w: number,
    h: number,
    alpha = 1
  ) => {
    if (alpha <= 0.08 || w <= 2 || h <= 2) return;
    if (![x, y, w, h].every(Number.isFinite)) return;
    boxes.push({ label, kind, x, y, w, h });
  };

  const kit = {
    colors: TLDR2D_COLORS,
    stage: TLDR2D_STAGE,
    clamp01,
    lerp,
    easeOut,
    easeInOut,
    spring: springEase,

    beatWindow(timeSec: number, startSec: number, endSec: number): number {
      const dur = Math.max(endSec - startSec, 0.05);
      return clamp01((timeSec - startSec) / dur);
    },

    __getBoxes(): Recorded2DBox[] {
      return boxes;
    },
    __hasHeader(): boolean {
      return headerDrawn;
    },

    /**
     * Draw clean midnight-navy editorial canvas with ultra-subtle mathematical grid.
     */
    clear(c: CanvasRenderingContext2D) {
      c.save();
      c.fillStyle = TLDR2D_COLORS.BG;
      c.fillRect(0, 0, 1920, 1080);

      // Soft ambient spotlight glow
      const rad = c.createRadialGradient(960, 460, 60, 960, 460, 960);
      rad.addColorStop(0, "rgba(35, 107, 142, 0.22)");
      rad.addColorStop(0.55, "rgba(11, 17, 32, 0.30)");
      rad.addColorStop(1, "rgba(5, 8, 17, 0.96)");
      c.fillStyle = rad;
      c.fillRect(0, 0, 1920, 1080);

      // Crisp 64px subtle editorial grid
      c.strokeStyle = "rgba(88, 196, 221, 0.055)";
      c.lineWidth = 1;
      c.beginPath();
      for (let x = 0; x <= 1920; x += 64) {
        c.moveTo(x, 0);
        c.lineTo(x, 1080);
      }
      for (let y = 0; y <= 1080; y += 64) {
        c.moveTo(0, y);
        c.lineTo(1920, y);
      }
      c.stroke();
      c.restore();
    },

    /**
     * Top editorial chapter headline + subtitle strictly locked in y = 64..185 safe band.
     */
    header(
      c: CanvasRenderingContext2D,
      title: string,
      subtitle?: string,
      opts: { color?: string; alpha?: number } = {}
    ) {
      const alpha = clamp01(opts.alpha ?? 1);
      if (alpha <= 0.01) return;
      headerDrawn = true;
      const color = opts.color ?? TLDR2D_COLORS.CYAN;

      c.save();
      c.globalAlpha = alpha;
      c.textAlign = "center";
      c.textBaseline = "top";

      c.font = "700 44px Georgia, 'Times New Roman', serif";
      c.fillStyle = TLDR2D_COLORS.WHITE;
      const mainTitle = wrapText(c, title, 1520, 1)[0] ?? title;
      c.fillText(mainTitle, 960, 66);

      // Subtle glowing accent bar
      c.fillStyle = color;
      c.fillRect(830, 124, 260, 3);

      if (subtitle) {
        c.font = "500 22px Inter, system-ui, sans-serif";
        c.fillStyle = TLDR2D_COLORS.MUTED;
        const sub = wrapText(c, subtitle, 1480, 1)[0] ?? subtitle;
        c.fillText(sub, 960, 140);
      }
      c.restore();
    },

    /**
     * Crisp dark-glass rounded card with glowing accent stripe and auto-wrapped typography.
     */
    card(
      c: CanvasRenderingContext2D,
      x: number,
      y: number,
      w: number,
      h: number,
      opts: {
        title: string;
        subtitle?: string;
        badge?: string;
        body?: string[];
        footer?: string;
        color?: string;
        highlight?: number;
        alpha?: number;
      }
    ) {
      const alpha = clamp01(opts.alpha ?? 1);
      if (alpha <= 0.01) return;
      const color = opts.color ?? TLDR2D_COLORS.CYAN;
      const highlight = clamp01(opts.highlight ?? 0);

      recordBox(opts.title || "Card", "card", x, y, w, h, alpha);

      c.save();
      c.globalAlpha = alpha;

      // Soft drop shadow
      c.fillStyle = "rgba(0, 0, 0, 0.45)";
      roundedRectPath(c, x + 4, y + 10, w, h, 18);
      c.fill();

      // Highlight aura
      if (highlight > 0.05) {
        c.strokeStyle = color;
        c.lineWidth = 10 * highlight;
        c.globalAlpha = alpha * 0.25 * highlight;
        roundedRectPath(c, x - 4, y - 4, w + 8, h + 8, 22);
        c.stroke();
        c.globalAlpha = alpha;
      }

      // Glass gradient fill
      const grad = c.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, "#13203A");
      grad.addColorStop(1, "#0B1325");
      roundedRectPath(c, x, y, w, h, 18);
      c.fillStyle = grad;
      c.fill();

      // Border
      c.strokeStyle = color;
      c.lineWidth = highlight > 0.3 ? 3 : 2;
      c.stroke();

      // Top accent bar
      c.fillStyle = color;
      c.fillRect(x + 24, y + 2, w - 48, 3.5);

      // Content layout
      const padX = 28;
      const innerW = w - padX * 2;
      let curY = y + 26;
      c.textAlign = "left";
      c.textBaseline = "top";

      if (opts.badge) {
        c.font = "700 14px 'JetBrains Mono', monospace";
        c.fillStyle = color;
        c.fillText(opts.badge.toUpperCase().slice(0, 36), x + padX, curY);
        curY += 26;
      }

      c.font = "700 28px Inter, system-ui, sans-serif";
      c.fillStyle = TLDR2D_COLORS.WHITE;
      const titleLines = wrapText(c, opts.title, innerW, 2);
      for (const ln of titleLines) {
        c.fillText(ln, x + padX, curY);
        curY += 35;
      }

      if (opts.subtitle) {
        curY += 2;
        c.font = "500 19px Inter, system-ui, sans-serif";
        c.fillStyle = TLDR2D_COLORS.MUTED;
        const subLines = wrapText(c, opts.subtitle, innerW, 2);
        for (const ln of subLines) {
          if (curY + 24 > y + h - 18) break;
          c.fillText(ln, x + padX, curY);
          curY += 26;
        }
      }

      if (opts.body && opts.body.length > 0) {
        curY += 10;
        c.font = "500 19px Inter, system-ui, sans-serif";
        c.fillStyle = "#CBD5E1";
        for (const item of opts.body.slice(0, 5)) {
          const wrapped = wrapText(c, `• ${item}`, innerW, 2);
          for (const wl of wrapped) {
            if (curY + 24 > y + h - (opts.footer ? 42 : 16)) break;
            c.fillText(wl, x + padX, curY);
            curY += 27;
          }
        }
      }

      if (opts.footer) {
        c.font = "700 16px 'JetBrains Mono', monospace";
        c.fillStyle = color;
        const foot = wrapText(c, opts.footer, innerW, 1)[0] ?? opts.footer;
        c.fillText(foot, x + padX, y + h - 34);
      }

      c.restore();
    },

    /**
     * Segmented horizontal slot bar — crystal-clear for memory slabs, queues, batches, buffers, pools!
     */
    slotBar(
      c: CanvasRenderingContext2D,
      x: number,
      y: number,
      w: number,
      h: number,
      opts: {
        totalSlots: number;
        filledSlots: number;
        wastedSlots?: number;
        label?: string;
        valueText?: string;
        fillColor?: string;
        wastedColor?: string;
        slotLabels?: string[];
        alpha?: number;
      }
    ) {
      const alpha = clamp01(opts.alpha ?? 1);
      if (alpha <= 0.01) return;
      const total = Math.max(1, Math.min(24, Math.round(opts.totalSlots)));
      const filled = Math.max(0, Math.min(total, opts.filledSlots));
      const wasted = Math.max(0, Math.min(total - filled, opts.wastedSlots ?? 0));
      const fillColor = opts.fillColor ?? TLDR2D_COLORS.GREEN;
      const wastedColor = opts.wastedColor ?? TLDR2D_COLORS.CORAL;
      const topHeadroom = opts.label || opts.valueText ? 34 : 0;

      recordBox(
        opts.label || "SlotBar",
        "slotBar",
        x,
        y - topHeadroom,
        w,
        h + topHeadroom,
        alpha
      );

      c.save();
      c.globalAlpha = alpha;

      // Label top-left, value top-right (mathematically guaranteed zero overlap!)
      let reservedRightW = 0;
      if (opts.valueText) {
        c.textAlign = "right";
        c.textBaseline = "bottom";
        c.font = "700 18px 'JetBrains Mono', monospace";
        c.fillStyle = wasted > filled ? wastedColor : fillColor;
        const maxValW = Math.max(90, w * 0.44);
        const valStr = wrapText(c, opts.valueText, maxValW, 1)[0] ?? opts.valueText;
        reservedRightW = c.measureText(valStr).width + 20;
        c.fillText(valStr, x + w - 2, y - 10);
      }
      if (opts.label) {
        c.textAlign = "left";
        c.textBaseline = "bottom";
        c.font = "700 17px 'JetBrains Mono', monospace";
        c.fillStyle = "#CBD5E1";
        const maxLabelW = Math.max(80, w - reservedRightW - 6);
        const lblStr = wrapText(c, opts.label, maxLabelW, 1)[0] ?? opts.label;
        c.fillText(lblStr, x + 2, y - 10);
      }

      // Outer container track
      roundedRectPath(c, x, y, w, h, 14);
      c.fillStyle = "#0B1325";
      c.fill();
      c.strokeStyle = TLDR2D_COLORS.BORDER;
      c.lineWidth = 2;
      c.stroke();

      const pad = 8;
      const gap = total > 14 ? 4 : 6;
      const cellW = (w - pad * 2 - gap * (total - 1)) / total;
      const cellH = h - pad * 2;

      for (let i = 0; i < total; i++) {
        const cx = x + pad + i * (cellW + gap);
        const cy = y + pad;
        const fillFrac = clamp01(filled - i);
        const isWasted = i >= Math.ceil(filled) && i < Math.ceil(filled) + wasted;

        roundedRectPath(c, cx, cy, cellW, cellH, 7);
        if (fillFrac > 0.01) {
          c.fillStyle = fillColor;
          c.globalAlpha = alpha * (0.25 + 0.72 * fillFrac);
          c.fill();
          c.globalAlpha = alpha;
          c.strokeStyle = fillColor;
          c.lineWidth = 1.6;
          c.stroke();
        } else if (isWasted) {
          c.fillStyle = "rgba(255, 107, 107, 0.16)";
          c.fill();
          c.strokeStyle = "rgba(255, 107, 107, 0.65)";
          c.lineWidth = 1.4;
          c.stroke();
          // Crisp diagonal hatch lines indicating locked/wasted space
          c.save();
          c.clip();
          c.strokeStyle = "rgba(255, 107, 107, 0.35)";
          c.lineWidth = 2;
          c.beginPath();
          for (let d = -cellH; d < cellW + cellH; d += 12) {
            c.moveTo(cx + d, cy + cellH);
            c.lineTo(cx + d + cellH, cy);
          }
          c.stroke();
          c.restore();
        } else {
          c.fillStyle = "rgba(30, 41, 59, 0.45)";
          c.fill();
          c.strokeStyle = "rgba(71, 85, 105, 0.45)";
          c.lineWidth = 1.2;
          c.stroke();
        }

        const lbl = opts.slotLabels?.[i];
        if (lbl && cellW >= 34) {
          c.textAlign = "center";
          c.textBaseline = "middle";
          c.font = `700 ${Math.min(16, Math.floor(cellW * 0.28))}px 'JetBrains Mono', monospace`;
          c.fillStyle = fillFrac > 0.5 ? "#050811" : "#94A3B8";
          c.fillText(lbl, cx + cellW / 2, cy + cellH / 2);
        }
      }

      c.restore();
    },

    /**
     * Crisp metric progress bar with guaranteed non-overlapping top label & right value.
     */
    progressBar(
      c: CanvasRenderingContext2D,
      x: number,
      y: number,
      w: number,
      h: number,
      opts: {
        ratio: number;
        label?: string;
        valueText?: string;
        color?: string;
        alpha?: number;
      }
    ) {
      const alpha = clamp01(opts.alpha ?? 1);
      if (alpha <= 0.01) return;
      const ratio = clamp01(opts.ratio);
      const color = opts.color ?? TLDR2D_COLORS.GREEN;
      const topHeadroom = opts.label || opts.valueText ? 34 : 0;

      recordBox(
        opts.label || "ProgressBar",
        "progressBar",
        x,
        y - topHeadroom,
        w,
        h + topHeadroom,
        alpha
      );

      c.save();
      c.globalAlpha = alpha;

      let reservedRightW = 0;
      if (opts.valueText) {
        c.textAlign = "right";
        c.textBaseline = "bottom";
        c.font = "700 18px 'JetBrains Mono', monospace";
        c.fillStyle = color;
        const maxValW = Math.max(90, w * 0.44);
        const valStr = wrapText(c, opts.valueText, maxValW, 1)[0] ?? opts.valueText;
        reservedRightW = c.measureText(valStr).width + 20;
        c.fillText(valStr, x + w - 2, y - 10);
      }
      if (opts.label) {
        c.textAlign = "left";
        c.textBaseline = "bottom";
        c.font = "700 17px 'JetBrains Mono', monospace";
        c.fillStyle = "#CBD5E1";
        const maxLabelW = Math.max(80, w - reservedRightW - 6);
        const lblStr = wrapText(c, opts.label, maxLabelW, 1)[0] ?? opts.label;
        c.fillText(lblStr, x + 2, y - 10);
      }

      roundedRectPath(c, x, y, w, h, h * 0.35);
      c.fillStyle = "#0B1325";
      c.fill();
      c.strokeStyle = TLDR2D_COLORS.BORDER;
      c.lineWidth = 2;
      c.stroke();

      const fillW = Math.max(h * 0.6, (w - 8) * ratio);
      if (ratio > 0.01) {
        roundedRectPath(c, x + 4, y + 4, fillW, h - 8, (h - 8) * 0.35);
        c.fillStyle = color;
        c.fill();
      }
      c.restore();
    },

    /**
     * Smooth straight or curved vector arrow with optional animated draw progress,
     * traveling glowing packet dot, and cleanly offset pill label.
     */
    arrow(
      c: CanvasRenderingContext2D,
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      opts: {
        color?: string;
        label?: string;
        curved?: boolean;
        curveOffset?: number;
        progress?: number;
        dashed?: boolean;
        packetT?: number;
        lineWidth?: number;
        alpha?: number;
      } = {}
    ) {
      const alpha = clamp01(opts.alpha ?? 1);
      const progress = clamp01(opts.progress ?? 1);
      if (alpha <= 0.01 || progress <= 0.01) return;

      const color = opts.color ?? TLDR2D_COLORS.CYAN;
      const lw = opts.lineWidth ?? 3.2;

      const dx = x2 - x1;
      const dy = y2 - y1;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = -dy / dist;
      const ny = dx / dist;
      const offset = opts.curved ? opts.curveOffset ?? -60 : 0;
      const cx = (x1 + x2) / 2 + nx * offset;
      const cy = (y1 + y2) / 2 + ny * offset;

      const sample = (t: number) => {
        const u = clamp01(t);
        const mt = 1 - u;
        return {
          x: mt * mt * x1 + 2 * mt * u * cx + u * u * x2,
          y: mt * mt * y1 + 2 * mt * u * cy + u * u * y2,
        };
      };

      c.save();
      c.globalAlpha = alpha;
      c.strokeStyle = color;
      c.lineWidth = lw;
      c.lineCap = "round";
      if (opts.dashed) c.setLineDash([10, 8]);

      const steps = 28;
      const maxStep = Math.max(1, Math.round(steps * progress));
      c.beginPath();
      c.moveTo(x1, y1);
      for (let s = 1; s <= maxStep; s++) {
        const pt = sample((s / steps) * (progress / (maxStep / steps)));
        c.lineTo(pt.x, pt.y);
      }
      c.stroke();
      c.setLineDash([]);

      // Arrowhead at current tip
      if (progress > 0.2) {
        const tip = sample(progress);
        const prev = sample(Math.max(0, progress - 0.04));
        const angle = Math.atan2(tip.y - prev.y, tip.x - prev.x);
        const headLen = Math.min(18, Math.max(10, dist * 0.08));
        c.fillStyle = color;
        c.beginPath();
        c.moveTo(tip.x, tip.y);
        c.lineTo(
          tip.x - headLen * Math.cos(angle - 0.42),
          tip.y - headLen * Math.sin(angle - 0.42)
        );
        c.lineTo(
          tip.x - headLen * Math.cos(angle + 0.42),
          tip.y - headLen * Math.sin(angle + 0.42)
        );
        c.closePath();
        c.fill();
      }

      // Optional glowing energy packet traveling along arrow
      if (opts.packetT !== undefined && opts.packetT > 0.01 && opts.packetT < 0.99) {
        const p = sample(opts.packetT);
        c.fillStyle = color;
        c.globalAlpha = alpha * 0.28;
        c.beginPath();
        c.arc(p.x, p.y, 18, 0, Math.PI * 2);
        c.fill();

        c.globalAlpha = alpha;
        c.beginPath();
        c.arc(p.x, p.y, 9, 0, Math.PI * 2);
        c.fill();

        c.fillStyle = "#FFFFFF";
        c.beginPath();
        c.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
        c.fill();
      }

      // Optional crisp pill label at midpoint
      if (opts.label && progress > 0.55) {
        const mid = sample(0.5);
        kit.pill(c, mid.x, mid.y - 28, opts.label, {
          color,
          fontSize: 15,
          alpha: alpha * clamp01((progress - 0.55) / 0.35),
        });
      }

      c.restore();
    },

    /**
     * Auto-measured crisp pill badge centered at (cx, cy).
     */
    pill(
      c: CanvasRenderingContext2D,
      cx: number,
      cy: number,
      text: string,
      opts: { color?: string; filled?: boolean; fontSize?: number; alpha?: number } = {}
    ) {
      const alpha = clamp01(opts.alpha ?? 1);
      if (alpha <= 0.01) return;
      const color = opts.color ?? TLDR2D_COLORS.CYAN;
      const fs = opts.fontSize ?? 17;

      c.save();
      c.globalAlpha = alpha;
      c.font = `700 ${fs}px 'JetBrains Mono', monospace`;
      const tw = c.measureText(text).width;
      const w = Math.max(88, tw + 34);
      const h = fs + 20;
      const x = cx - w / 2;
      const y = cy - h / 2;

      recordBox(text, "pill", x, y, w, h, alpha);

      roundedRectPath(c, x, y, w, h, h / 2);
      c.fillStyle = opts.filled ? color : "rgba(7, 13, 27, 0.94)";
      c.fill();
      c.strokeStyle = color;
      c.lineWidth = 2;
      c.stroke();

      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = opts.filled ? "#050811" : color;
      c.fillText(text, cx, cy + 1);
      c.restore();
    },

    /**
     * Crisp horizontal row of labeled blocks (tokens, requests, pipeline stages, steps).
     */
    tokenRow(
      c: CanvasRenderingContext2D,
      x: number,
      y: number,
      items: Array<string | { text: string; color?: string; active?: boolean }>,
      opts: {
        color?: string;
        cellW?: number;
        cellH?: number;
        gap?: number;
        label?: string;
        alpha?: number;
      } = {}
    ) {
      const alpha = clamp01(opts.alpha ?? 1);
      if (alpha <= 0.01 || items.length === 0) return;
      const baseColor = opts.color ?? TLDR2D_COLORS.CYAN;
      const cellW = opts.cellW ?? 112;
      const cellH = opts.cellH ?? 62;
      const gap = opts.gap ?? 12;
      const totalW = items.length * cellW + (items.length - 1) * gap;
      const head = opts.label ? 32 : 0;

      recordBox(opts.label || "TokenRow", "tokenRow", x, y - head, totalW, cellH + head, alpha);

      c.save();
      c.globalAlpha = alpha;

      if (opts.label) {
        c.textAlign = "left";
        c.textBaseline = "bottom";
        c.font = "700 17px 'JetBrains Mono', monospace";
        c.fillStyle = TLDR2D_COLORS.MUTED;
        c.fillText(opts.label.toUpperCase(), x, y - 10);
      }

      items.forEach((raw, idx) => {
        const item = typeof raw === "string" ? { text: raw } : raw;
        const col = item.color ?? baseColor;
        const cx = x + idx * (cellW + gap);
        roundedRectPath(c, cx, y, cellW, cellH, 11);
        c.fillStyle = item.active ? col : "rgba(15, 26, 48, 0.94)";
        c.fill();
        c.strokeStyle = col;
        c.lineWidth = item.active ? 3 : 2;
        c.stroke();

        c.textAlign = "center";
        c.textBaseline = "middle";
        c.font = "700 18px 'JetBrains Mono', monospace";
        c.fillStyle = item.active ? "#050811" : TLDR2D_COLORS.WHITE;
        const txt = wrapText(c, item.text, cellW - 14, 1)[0] ?? item.text;
        c.fillText(txt, cx + cellW / 2, y + cellH / 2 + 1);
      });

      c.restore();
    },

    /**
     * Crisp 2D block grid (KV cache pages, memory frames, shards, thread pools).
     */
    grid(
      c: CanvasRenderingContext2D,
      x: number,
      y: number,
      rows: number,
      cols: number,
      opts: {
        cellW?: number;
        cellH?: number;
        gap?: number;
        label?: string;
        defaultColor?: string;
        cells?: Array<{
          filled?: boolean;
          color?: string;
          text?: string;
          highlight?: boolean;
        }>;
        alpha?: number;
      } = {}
    ) {
      const alpha = clamp01(opts.alpha ?? 1);
      if (alpha <= 0.01) return;
      const cellW = opts.cellW ?? 76;
      const cellH = opts.cellH ?? 58;
      const gap = opts.gap ?? 10;
      const totalW = cols * cellW + (cols - 1) * gap;
      const totalH = rows * cellH + (rows - 1) * gap;
      const head = opts.label ? 32 : 0;

      recordBox(opts.label || "Grid", "grid", x, y - head, totalW, totalH + head, alpha);

      c.save();
      c.globalAlpha = alpha;

      if (opts.label) {
        c.textAlign = "left";
        c.textBaseline = "bottom";
        c.font = "700 17px 'JetBrains Mono', monospace";
        c.fillStyle = TLDR2D_COLORS.MUTED;
        c.fillText(opts.label.toUpperCase(), x, y - 10);
      }

      const defCol = opts.defaultColor ?? TLDR2D_COLORS.CYAN;
      let idx = 0;
      for (let r = 0; r < rows; r++) {
        for (let colIdx = 0; colIdx < cols; colIdx++) {
          const cell = opts.cells?.[idx] ?? {};
          const col = cell.color ?? defCol;
          const cx = x + colIdx * (cellW + gap);
          const cy = y + r * (cellH + gap);

          roundedRectPath(c, cx, cy, cellW, cellH, 9);
          c.fillStyle = cell.filled ? col : "rgba(15, 26, 48, 0.72)";
          c.globalAlpha = alpha * (cell.filled ? 0.85 : 0.9);
          c.fill();
          c.globalAlpha = alpha;
          c.strokeStyle = cell.highlight ? TLDR2D_COLORS.YELLOW : col;
          c.lineWidth = cell.highlight ? 3.2 : 1.8;
          c.stroke();

          if (cell.text) {
            c.textAlign = "center";
            c.textBaseline = "middle";
            c.font = "700 16px 'JetBrains Mono', monospace";
            c.fillStyle = cell.filled ? "#050811" : "#94A3B8";
            c.fillText(cell.text.slice(0, 8), cx + cellW / 2, cy + cellH / 2 + 1);
          }
          idx++;
        }
      }

      c.restore();
    },

    /**
     * Dramatic hero stat / big number callout centered at (cx, cy).
     */
    metric(
      c: CanvasRenderingContext2D,
      cx: number,
      cy: number,
      bigValue: string,
      caption: string,
      opts: { color?: string; alpha?: number } = {}
    ) {
      const alpha = clamp01(opts.alpha ?? 1);
      if (alpha <= 0.01) return;
      const color = opts.color ?? TLDR2D_COLORS.YELLOW;
      recordBox(caption || bigValue, "metric", cx - 180, cy - 52, 360, 108, alpha);

      c.save();
      c.globalAlpha = alpha;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.font = "800 56px Inter, system-ui, sans-serif";
      c.fillStyle = color;
      c.fillText(bigValue, cx, cy - 14);

      c.font = "600 20px 'JetBrains Mono', monospace";
      c.fillStyle = TLDR2D_COLORS.MUTED;
      c.fillText(caption, cx, cy + 36);
      c.restore();
    },

    /**
     * Clean vertical comparison divider with optional centered circular badge ("VS" or "→").
     */
    divider(
      c: CanvasRenderingContext2D,
      x: number,
      y1: number,
      y2: number,
      opts: { label?: string; color?: string; alpha?: number } = {}
    ) {
      const alpha = clamp01(opts.alpha ?? 1);
      if (alpha <= 0.01) return;
      const color = opts.color ?? TLDR2D_COLORS.CYAN;
      c.save();
      c.globalAlpha = alpha;
      c.strokeStyle = "rgba(148, 163, 184, 0.25)";
      c.lineWidth = 2;
      c.setLineDash([8, 8]);
      c.beginPath();
      c.moveTo(x, y1);
      c.lineTo(x, y2);
      c.stroke();
      c.setLineDash([]);

      if (opts.label) {
        const midY = (y1 + y2) / 2;
        c.fillStyle = TLDR2D_COLORS.BG;
        c.beginPath();
        c.arc(x, midY, 26, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = color;
        c.lineWidth = 2.2;
        c.stroke();

        c.textAlign = "center";
        c.textBaseline = "middle";
        c.font = "700 18px 'JetBrains Mono', monospace";
        c.fillStyle = color;
        c.fillText(opts.label, x, midY + 1);
      }
      c.restore();
    },
  };

  return kit;
}

export type Tldr2DKit = ReturnType<typeof createTldr2DKit>;
