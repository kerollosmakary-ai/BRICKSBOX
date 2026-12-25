import type {
  InfographicAspectRatio,
  InfographicData,
  InfographicTheme,
  InfographicTypography,
} from "@shared/schema";
import {
  buildInfographicSvg,
  containsRtlText,
  INFOGRAPHIC_ASPECT_RATIOS,
  INFOGRAPHIC_RATIO_LIST,
  INFOGRAPHIC_THEMES,
  INFOGRAPHIC_TYPOGRAPHY_PRESETS,
} from "@shared/infographicLayout";
import { triggerBlobDownload } from "./outputRenderers";

/**
 * Extracts structured InfographicData from any existing SVG markup (for legacy or custom SVGs)
 * so every infographic can be redesigned with alternative typography and exported into
 * horizontal (16:9), vertical (9:16), and square (1:1) mobile formats.
 */
export function extractInfographicDataFromSvg(
  svgMarkup: string,
  fallbackTitle = "Visual Infographic"
): InfographicData {
  const fallback: InfographicData = {
    kicker: "INFOGRAPHIC",
    title: fallbackTitle,
    subtitle: "Structured visual summary",
    kpis: [],
    sections: [
      {
        heading: "Key Summary",
        points: ["Switch typography or aspect ratio above to customize and export."],
      },
    ],
    footerNote: "BRICKS Studio",
  };

  if (!svgMarkup || typeof DOMParser === "undefined") {
    return fallback;
  }

  try {
    const doc = new DOMParser().parseFromString(svgMarkup, "image/svg+xml");
    const svgEl = doc.querySelector("svg");
    if (!svgEl) return fallback;

    const textNodes = Array.from(svgEl.querySelectorAll("text"));
    if (textNodes.length === 0) return fallback;

    interface ParsedText {
      text: string;
      x: number;
      y: number;
      fontSize: number;
      fontWeight: number;
    }

    const parsed: ParsedText[] = [];
    for (const node of textNodes) {
      const tspans = Array.from(node.querySelectorAll("tspan"));
      const rawText =
        tspans.length > 0
          ? tspans.map((t) => (t.textContent || "").trim()).filter(Boolean).join(" ")
          : (node.textContent || "").trim();
      if (!rawText) continue;
      const x = parseFloat(node.getAttribute("x") || "0") || 0;
      const y = parseFloat(node.getAttribute("y") || "0") || 0;
      const fontSize = parseFloat(node.getAttribute("font-size") || "12") || 12;
      const weightAttr = node.getAttribute("font-weight") || "400";
      const fontWeight = weightAttr === "bold" ? 700 : parseInt(weightAttr, 10) || 400;
      parsed.push({ text: rawText, x, y, fontSize, fontWeight });
    }

    if (parsed.length === 0) return fallback;

    // Sort top-to-bottom, left-to-right
    const sorted = [...parsed].sort((a, b) => a.y - b.y || a.x - b.x);
    // Pick largest top-region text as title
    const topBand = sorted.filter((t) => t.y <= sorted[0].y + 60);
    const titleCandidate =
      [...topBand].sort((a, b) => b.fontSize - a.fontSize || a.y - b.y)[0] || sorted[0];

    const title = titleCandidate.text;
    const remaining = parsed.filter((item) => item !== titleCandidate);

    // Check if there is a subtitle right below title
    const subtitleCandidate = remaining.find(
      (item) =>
        item.y > titleCandidate.y &&
        item.y <= titleCandidate.y + 38 &&
        item.fontSize < titleCandidate.fontSize &&
        item.fontWeight < 600
    );

    const bodyItems = remaining.filter((item) => item !== subtitleCandidate);

    // Group remaining items into horizontal/vertical clusters by proximity
    // First look for numbered headers like "01 · Request" or bold card titles
    const headerItems = bodyItems.filter(
      (t) =>
        /^0?\d+\s*[·.\-:/]/.test(t.text) ||
        (t.fontWeight >= 600 && t.fontSize >= 12 && t.y > titleCandidate.y + 24)
    );

    const sections: Array<{ heading: string; points: string[] }> = [];
    const kpis: Array<{ label: string; value: string; note?: string }> = [];

    if (headerItems.length >= 2) {
      // Cluster each body text to the nearest header by horizontal column (x) and below header (y)
      const sortedHeaders = [...headerItems].sort((a, b) => a.x - b.x || a.y - b.y);
      const assigned = new Set<ParsedText>(sortedHeaders);

      for (let i = 0; i < sortedHeaders.length; i++) {
        const hdr = sortedHeaders[i];
        const nextHdr = sortedHeaders[i + 1];
        const colItems = bodyItems
          .filter((item) => {
            if (assigned.has(item)) return false;
            const sameBandY = item.y >= hdr.y + 6 && item.y <= hdr.y + 180;
            const xDist = Math.abs(item.x - hdr.x);
            const closerToThis = !nextHdr || xDist <= Math.abs(item.x - nextHdr.x) + 12;
            return sameBandY && xDist < 180 && closerToThis;
          })
          .sort((a, b) => a.y - b.y);

        colItems.forEach((c) => assigned.add(c));

        // Join short wrapped lines cleanly
        const joinedText = colItems.map((c) => c.text).join(" ").trim();
        const cleanHeading = hdr.text.replace(/^0?\d+\s*[·.\-:/]\s*/, "").trim() || hdr.text;
        const points = joinedText
          ? joinedText
              .split(/(?<=[.!?])\s+/)
              .map((s) => s.trim())
              .filter(Boolean)
          : [];

        sections.push({
          heading: cleanHeading,
          points: points.length > 0 ? points : [joinedText || cleanHeading],
        });
      }
    } else {
      // Fallback: extract short numeric KPI-like items and group remaining lines
      const lines = bodyItems
        .sort((a, b) => a.y - b.y || a.x - b.x)
        .map((t) => t.text);
      const chunkSize = Math.max(2, Math.ceil(lines.length / 3));
      for (let i = 0; i < lines.length; i += chunkSize) {
        const slice = lines.slice(i, i + chunkSize);
        if (slice.length > 0) {
          sections.push({
            heading: slice[0].slice(0, 40),
            points: slice.slice(1).length > 0 ? slice.slice(1) : [slice[0]],
          });
        }
      }
    }

    return {
      kicker: "INFOGRAPHIC",
      title,
      subtitle: subtitleCandidate?.text || "Redesigned Mobile Infographic",
      kpis,
      sections: sections.length > 0 ? sections : fallback.sections,
      footerNote: "BRICKS Studio",
    };
  } catch {
    return fallback;
  }
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) {
        lines.push(current);
        if (lines.length >= maxLines) break;
      }
      current = word;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines) {
    const joined = lines.join(" ");
    if (joined.length < clean.length) {
      let last = lines[maxLines - 1];
      while (last.length > 3 && ctx.measureText(`${last}…`).width > maxWidth) {
        last = last.slice(0, -1).trimEnd();
      }
      lines[maxLines - 1] = `${last}…`;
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
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Renders the structured InfographicData onto a crisp high-DPI HTML5 Canvas
 * using the real loaded Google Fonts and exports it as a PNG tailored for mobile screens.
 */
export async function renderInfographicToPngBlob(
  data: InfographicData,
  options: {
    aspectRatio: InfographicAspectRatio;
    typography: InfographicTypography;
    theme: InfographicTheme;
  }
): Promise<Blob> {
  const ratio = INFOGRAPHIC_ASPECT_RATIOS[options.aspectRatio];
  const typo = INFOGRAPHIC_TYPOGRAPHY_PRESETS[options.typography];
  const theme = INFOGRAPHIC_THEMES[options.theme];

  if (typeof document !== "undefined" && document.fonts) {
    try {
      await Promise.all([
        document.fonts.load(`${typo.displayWeight} 48px "${typo.displayCanvasFont}"`),
        document.fonts.load(`400 24px "${typo.bodyCanvasFont}"`),
        document.fonts.load(`600 18px "${typo.monoCanvasFont}"`),
      ]);
      await document.fonts.ready;
    } catch {
      // Continue with fallback fonts if browser blocks load
    }
  }

  const W = ratio.width;
  const H = ratio.height;
  const scale = options.aspectRatio === "vertical" ? 1.5 : 2;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  ctx.scale(scale, scale);

  const isVertical = options.aspectRatio === "vertical";
  const isSquare = options.aspectRatio === "square";
  const padX = isVertical ? 64 : 56;
  const padTop = isVertical ? 72 : 44;
  const innerW = W - padX * 2;
  const isRtl = containsRtlText(
    `${data.title} ${data.subtitle || ""} ${data.sections.map((s) => s.heading).join(" ")}`
  );

  // Canvas background
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle radial glow at top right
  const rad = ctx.createRadialGradient(W * 0.85, 0, 20, W * 0.85, 0, W * 0.65);
  rad.addColorStop(0, theme.accentSoft);
  rad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, W, H);

  // Top accent gradient strip
  const topGrad = ctx.createLinearGradient(0, 0, W, 0);
  topGrad.addColorStop(0, theme.accent);
  topGrad.addColorStop(1, theme.accent2);
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, W, 8);

  const anchorX = isRtl ? W - padX : padX;
  const oppX = isRtl ? padX : W - padX;
  ctx.textBaseline = "alphabetic";

  let y = padTop;

  // Kicker row
  const kickerText = (data.kicker || "KEY INSIGHTS").toUpperCase();
  ctx.font = `600 ${isVertical ? 20 : 15}px "${typo.monoCanvasFont}", monospace`;
  ctx.fillStyle = theme.accent;
  ctx.textAlign = isRtl ? "right" : "left";
  ctx.fillText(kickerText, anchorX, y);

  ctx.font = `500 ${isVertical ? 18 : 14}px "${typo.monoCanvasFont}", monospace`;
  ctx.fillStyle = theme.muted;
  ctx.textAlign = isRtl ? "left" : "right";
  ctx.fillText(`${ratio.ratioLabel} · ${typo.label}`, oppX, y);

  y += isVertical ? 54 : 40;

  // Display Title
  const titleSize = isVertical ? 60 : isSquare ? 46 : 40;
  const titleLineH = Math.round(titleSize * 1.18);
  const displayTitle =
    typo.uppercaseDisplay && !isRtl ? data.title.toUpperCase() : data.title;
  ctx.font = `${typo.displayWeight} ${titleSize}px "${typo.displayCanvasFont}", sans-serif`;
  ctx.fillStyle = theme.text;
  ctx.textAlign = isRtl ? "right" : "left";
  const titleLines = wrapCanvasText(ctx, displayTitle, innerW, 2);
  for (const line of titleLines) {
    ctx.fillText(line, anchorX, y);
    y += titleLineH;
  }

  // Subtitle
  if (data.subtitle) {
    y += isVertical ? 8 : 4;
    const subSize = isVertical ? 25 : isSquare ? 20 : 18;
    const subLineH = Math.round(subSize * 1.38);
    const subStyle = typo.italicSubtitle && !isRtl ? "italic " : "";
    ctx.font = `${subStyle}400 ${subSize}px "${typo.bodyCanvasFont}", sans-serif`;
    ctx.fillStyle = theme.muted;
    const subLines = wrapCanvasText(ctx, data.subtitle, innerW, 2);
    for (const line of subLines) {
      ctx.fillText(line, anchorX, y);
      y += subLineH;
    }
  }

  y += isVertical ? 24 : 16;
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(W - padX, y);
  ctx.stroke();
  y += isVertical ? 32 : 22;

  // KPIs
  const kpis = data.kpis.slice(0, isVertical ? 4 : 3);
  if (kpis.length > 0) {
    const kpiCols = isVertical ? Math.min(2, kpis.length) : kpis.length;
    const kpiRows = Math.ceil(kpis.length / kpiCols);
    const kpiGap = isVertical ? 20 : 16;
    const kpiCardW = Math.floor((innerW - kpiGap * (kpiCols - 1)) / kpiCols);
    const kpiCardH = isVertical ? 148 : isSquare ? 112 : 104;

    kpis.forEach((kpi, idx) => {
      const col = idx % kpiCols;
      const row = Math.floor(idx / kpiCols);
      const kx = isRtl
        ? W - padX - kpiCardW - col * (kpiCardW + kpiGap)
        : padX + col * (kpiCardW + kpiGap);
      const ky = y + row * (kpiCardH + kpiGap);
      const kTextX = isRtl ? kx + kpiCardW - 24 : kx + 24;

      drawRoundedRect(ctx, kx, ky, kpiCardW, kpiCardH, 16);
      ctx.fillStyle = theme.card;
      ctx.fill();
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = isRtl ? "right" : "left";
      ctx.font = `600 ${isVertical ? 17 : 13}px "${typo.monoCanvasFont}", monospace`;
      ctx.fillStyle = theme.muted;
      const kLabel = wrapCanvasText(ctx, kpi.label, kpiCardW - 48, 1)[0] || kpi.label;
      ctx.fillText(kLabel, kTextX, ky + (isVertical ? 38 : 30));

      ctx.font = `${typo.displayWeight} ${isVertical ? 44 : 32}px "${typo.displayCanvasFont}", sans-serif`;
      ctx.fillStyle = theme.kpiValueColor;
      const kVal = wrapCanvasText(ctx, kpi.value, kpiCardW - 48, 1)[0] || kpi.value;
      ctx.fillText(kVal, kTextX, ky + (isVertical ? 94 : 72));

      if (kpi.note) {
        ctx.font = `400 ${isVertical ? 16 : 12}px "${typo.bodyCanvasFont}", sans-serif`;
        ctx.fillStyle = theme.muted;
        const kNote = wrapCanvasText(ctx, kpi.note, kpiCardW - 48, 1)[0] || kpi.note;
        ctx.fillText(kNote, kTextX, ky + (isVertical ? 128 : 94));
      }
    });

    y += kpiRows * kpiCardH + (kpiRows - 1) * kpiGap + (isVertical ? 32 : 22);
  }

  // Sections
  const footerH = isVertical ? 76 : 52;
  const availH = Math.max(220, H - y - footerH);
  const sections = data.sections.slice(0, isVertical ? 4 : isSquare ? 4 : 3);

  if (sections.length > 0) {
    const secCols = isVertical ? 1 : isSquare ? (sections.length <= 2 ? 1 : 2) : sections.length;
    const secRows = Math.ceil(sections.length / secCols);
    const secGap = isVertical ? 22 : 16;
    const secCardW = Math.floor((innerW - secGap * (secCols - 1)) / secCols);
    const secCardH = Math.floor((availH - secGap * (secRows - 1)) / secRows);

    sections.forEach((sec, idx) => {
      const col = idx % secCols;
      const row = Math.floor(idx / secCols);
      const sx = isRtl
        ? W - padX - secCardW - col * (secCardW + secGap)
        : padX + col * (secCardW + secGap);
      const sy = y + row * (secCardH + secGap);
      const padIn = isVertical ? 28 : 22;
      const sTextX = isRtl ? sx + secCardW - padIn : sx + padIn;
      const idxX = isRtl ? sx + padIn : sx + secCardW - padIn;

      drawRoundedRect(ctx, sx, sy, secCardW, secCardH, 18);
      ctx.fillStyle = theme.card;
      ctx.fill();
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Index number
      ctx.font = `600 ${isVertical ? 20 : 14}px "${typo.monoCanvasFont}", monospace`;
      ctx.fillStyle = theme.accent;
      ctx.textAlign = isRtl ? "left" : "right";
      ctx.fillText(`0${idx + 1}`, idxX, sy + padIn + (isVertical ? 18 : 14));

      // Section Heading
      const headSize = isVertical ? 30 : isSquare ? 22 : 20;
      const headLineH = Math.round(headSize * 1.25);
      const headingStr =
        typo.uppercaseDisplay && !isRtl ? sec.heading.toUpperCase() : sec.heading;
      ctx.font = `${typo.displayWeight} ${headSize}px "${typo.displayCanvasFont}", sans-serif`;
      ctx.fillStyle = theme.text;
      ctx.textAlign = isRtl ? "right" : "left";
      const headLines = wrapCanvasText(ctx, headingStr, secCardW - padIn * 2 - 36, 2);

      let cy = sy + padIn + (isVertical ? 22 : 16);
      for (const hl of headLines) {
        ctx.fillText(hl, sTextX, cy);
        cy += headLineH;
      }

      cy += isVertical ? 8 : 4;
      const bodySize = isVertical ? 22 : isSquare ? 15 : 14;
      const bodyLineH = Math.round(bodySize * 1.38);
      ctx.font = `400 ${bodySize}px "${typo.bodyCanvasFont}", sans-serif`;
      ctx.fillStyle = theme.muted;

      for (const pt of sec.points.slice(0, 3)) {
        const ptLines = wrapCanvasText(ctx, `• ${pt}`, secCardW - padIn * 2, 2);
        for (const pl of ptLines) {
          if (cy > sy + secCardH - 18) break;
          ctx.fillText(pl, sTextX, cy);
          cy += bodyLineH;
        }
        cy += isVertical ? 4 : 2;
      }
    });
  }

  // Footer
  const fy = H - (isVertical ? 36 : 24);
  const footerText = data.footerNote || `${ratio.ratioLabel} Mobile Format · ${typo.label}`;
  ctx.font = `500 ${isVertical ? 17 : 13}px "${typo.monoCanvasFont}", monospace`;
  ctx.fillStyle = theme.muted;
  ctx.textAlign = isRtl ? "right" : "left";
  ctx.fillText(footerText.slice(0, 72), anchorX, fy);

  ctx.font = `600 ${isVertical ? 17 : 13}px "${typo.monoCanvasFont}", monospace`;
  ctx.fillStyle = theme.accent;
  ctx.textAlign = isRtl ? "left" : "right";
  ctx.fillText(`${W}×${H}`, oppX, fy);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Could not encode PNG image"));
          return;
        }
        resolve(blob);
      },
      "image/png",
      1.0
    );
  });
}

export async function exportInfographicAsset(params: {
  data: InfographicData;
  baseSlug: string;
  aspectRatio: InfographicAspectRatio;
  typography: InfographicTypography;
  theme: InfographicTheme;
  format: "png" | "svg";
}): Promise<void> {
  const ratio = INFOGRAPHIC_ASPECT_RATIOS[params.aspectRatio];
  const suffix = `${params.aspectRatio}-${ratio.ratioLabel.replace(":", "x")}`;
  if (params.format === "svg") {
    const svg = buildInfographicSvg(params.data, {
      aspectRatio: params.aspectRatio,
      typography: params.typography,
      theme: params.theme,
    });
    triggerBlobDownload(
      svg,
      `${params.baseSlug}-${suffix}.svg`,
      "image/svg+xml;charset=utf-8"
    );
    return;
  }

  const blob = await renderInfographicToPngBlob(params.data, {
    aspectRatio: params.aspectRatio,
    typography: params.typography,
    theme: params.theme,
  });
  triggerBlobDownload(blob, `${params.baseSlug}-${suffix}.png`, "image/png");
}

export async function exportAllMobileInfographicRatios(params: {
  data: InfographicData;
  baseSlug: string;
  typography: InfographicTypography;
  theme: InfographicTheme;
  format: "png" | "svg";
}): Promise<void> {
  for (const ratio of INFOGRAPHIC_RATIO_LIST) {
    await exportInfographicAsset({
      data: params.data,
      baseSlug: params.baseSlug,
      aspectRatio: ratio.id,
      typography: params.typography,
      theme: params.theme,
      format: params.format,
    });
    // Small stagger so browsers do not drop consecutive blob downloads
    await new Promise((r) => setTimeout(r, 180));
  }
}
