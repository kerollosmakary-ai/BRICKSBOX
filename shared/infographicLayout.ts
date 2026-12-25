import type {
  InfographicAspectRatio,
  InfographicData,
  InfographicTheme,
  InfographicTypography,
} from "./schema";

export interface AspectRatioSpec {
  id: InfographicAspectRatio;
  label: string;
  shortLabel: string;
  ratioLabel: string;
  mobileContext: string;
  width: number;
  height: number;
}

export const INFOGRAPHIC_ASPECT_RATIOS: Record<
  InfographicAspectRatio,
  AspectRatioSpec
> = {
  vertical: {
    id: "vertical",
    label: "Vertical",
    shortLabel: "Vertical",
    ratioLabel: "9:16",
    mobileContext: "Mobile Screen · Story",
    width: 1080,
    height: 1920,
  },
  square: {
    id: "square",
    label: "Square",
    shortLabel: "Square",
    ratioLabel: "1:1",
    mobileContext: "Mobile Feed · Post",
    width: 1080,
    height: 1080,
  },
  horizontal: {
    id: "horizontal",
    label: "Horizontal",
    shortLabel: "Horizontal",
    ratioLabel: "16:9",
    mobileContext: "Mobile Landscape · Deck",
    width: 1280,
    height: 720,
  },
};

export const INFOGRAPHIC_RATIO_LIST: AspectRatioSpec[] = [
  INFOGRAPHIC_ASPECT_RATIOS.vertical,
  INFOGRAPHIC_ASPECT_RATIOS.square,
  INFOGRAPHIC_ASPECT_RATIOS.horizontal,
];

export interface TypographySpec {
  id: InfographicTypography;
  label: string;
  pairingLabel: string;
  displayFont: string;
  displayCanvasFont: string;
  bodyFont: string;
  bodyCanvasFont: string;
  monoFont: string;
  monoCanvasFont: string;
  displayWeight: number;
  titleTracking: string;
  uppercaseDisplay?: boolean;
  italicSubtitle?: boolean;
}

export const INFOGRAPHIC_TYPOGRAPHY_PRESETS: Record<
  InfographicTypography,
  TypographySpec
> = {
  editorial_serif: {
    id: "editorial_serif",
    label: "Editorial Serif",
    pairingLabel: "Playfair Display · Source Serif 4",
    displayFont: "'Playfair Display', Georgia, serif",
    displayCanvasFont: "Playfair Display",
    bodyFont: "'Source Serif 4', Georgia, serif",
    bodyCanvasFont: "Source Serif 4",
    monoFont: "'JetBrains Mono', ui-monospace, monospace",
    monoCanvasFont: "JetBrains Mono",
    displayWeight: 700,
    titleTracking: "-0.02em",
    italicSubtitle: true,
  },
  condensed_poster: {
    id: "condensed_poster",
    label: "Condensed Poster",
    pairingLabel: "Oswald · DM Sans",
    displayFont: "'Oswald', 'Arial Narrow', sans-serif",
    displayCanvasFont: "Oswald",
    bodyFont: "'DM Sans', sans-serif",
    bodyCanvasFont: "DM Sans",
    monoFont: "'JetBrains Mono', ui-monospace, monospace",
    monoCanvasFont: "JetBrains Mono",
    displayWeight: 700,
    titleTracking: "0.01em",
    uppercaseDisplay: true,
  },
  modern_geometric: {
    id: "modern_geometric",
    label: "Modern Geometric",
    pairingLabel: "Bricolage Grotesque · Manrope",
    displayFont: "'Bricolage Grotesque', sans-serif",
    displayCanvasFont: "Bricolage Grotesque",
    bodyFont: "'Manrope', sans-serif",
    bodyCanvasFont: "Manrope",
    monoFont: "'JetBrains Mono', ui-monospace, monospace",
    monoCanvasFont: "JetBrains Mono",
    displayWeight: 700,
    titleTracking: "-0.025em",
  },
  swiss_mono: {
    id: "swiss_mono",
    label: "Swiss Technical",
    pairingLabel: "Plus Jakarta Sans · IBM Plex Mono",
    displayFont: "'Plus Jakarta Sans', sans-serif",
    displayCanvasFont: "Plus Jakarta Sans",
    bodyFont: "'IBM Plex Mono', monospace",
    bodyCanvasFont: "IBM Plex Mono",
    monoFont: "'IBM Plex Mono', monospace",
    monoCanvasFont: "IBM Plex Mono",
    displayWeight: 700,
    titleTracking: "-0.03em",
  },
};

export const INFOGRAPHIC_TYPOGRAPHY_LIST: TypographySpec[] = [
  INFOGRAPHIC_TYPOGRAPHY_PRESETS.editorial_serif,
  INFOGRAPHIC_TYPOGRAPHY_PRESETS.condensed_poster,
  INFOGRAPHIC_TYPOGRAPHY_PRESETS.modern_geometric,
  INFOGRAPHIC_TYPOGRAPHY_PRESETS.swiss_mono,
];

export interface InfographicThemeSpec {
  id: InfographicTheme;
  label: string;
  bg: string;
  bgSubtle: string;
  card: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accent2: string;
  accentSoft: string;
  kpiValueColor: string;
}

export const INFOGRAPHIC_THEMES: Record<InfographicTheme, InfographicThemeSpec> = {
  obsidian: {
    id: "obsidian",
    label: "Obsidian",
    bg: "#0B0D13",
    bgSubtle: "#111520",
    card: "#151925",
    border: "#252B3D",
    text: "#F8FAFC",
    muted: "#9AA3B8",
    accent: "#FF5E7E",
    accent2: "#FF9966",
    accentSoft: "rgba(255, 94, 126, 0.14)",
    kpiValueColor: "#FF8572",
  },
  archival: {
    id: "archival",
    label: "Archival",
    bg: "#F7F4EE",
    bgSubtle: "#EFEAE0",
    card: "#FFFFFF",
    border: "#DFD8CC",
    text: "#1C1917",
    muted: "#57534E",
    accent: "#9A3412",
    accent2: "#B45309",
    accentSoft: "rgba(154, 52, 18, 0.10)",
    kpiValueColor: "#9A3412",
  },
  cobalt: {
    id: "cobalt",
    label: "Cobalt",
    bg: "#091120",
    bgSubtle: "#0E182D",
    card: "#121E36",
    border: "#1F3154",
    text: "#F1F5F9",
    muted: "#94A3B8",
    accent: "#38BDF8",
    accent2: "#F59E0B",
    accentSoft: "rgba(56, 189, 248, 0.14)",
    kpiValueColor: "#38BDF8",
  },
};

export const INFOGRAPHIC_THEME_LIST: InfographicThemeSpec[] = [
  INFOGRAPHIC_THEMES.obsidian,
  INFOGRAPHIC_THEMES.archival,
  INFOGRAPHIC_THEMES.cobalt,
];

export function containsRtlText(text: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\u0590-\u05FF]/.test(text);
}

export function escapeSvgText(str: string): string {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function wrapTextByChars(text: string, maxChars: number, maxLines: number): string[] {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (!current) {
      current = word;
      continue;
    }
    if ((current + " " + word).length <= maxChars) {
      current += " " + word;
    } else {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    const last = lines[maxLines - 1];
    if (last.length > 3) {
      lines[maxLines - 1] = last.slice(0, Math.max(1, maxChars - 1)).trimEnd() + "…";
    }
  }
  return lines;
}

export function buildInfographicSvg(
  data: InfographicData,
  options?: {
    aspectRatio?: InfographicAspectRatio;
    typography?: InfographicTypography;
    theme?: InfographicTheme;
  }
): string {
  const ratioKey = options?.aspectRatio || data.aspectRatio || "vertical";
  const typoKey = options?.typography || data.typography || "editorial_serif";
  const themeKey = options?.theme || data.theme || "obsidian";

  const ratio = INFOGRAPHIC_ASPECT_RATIOS[ratioKey];
  const typo = INFOGRAPHIC_TYPOGRAPHY_PRESETS[typoKey];
  const theme = INFOGRAPHIC_THEMES[themeKey];

  const W = ratio.width;
  const H = ratio.height;
  const isVertical = ratioKey === "vertical";
  const isSquare = ratioKey === "square";

  const padX = isVertical ? 64 : isSquare ? 56 : 56;
  const padTop = isVertical ? 72 : 44;
  const innerW = W - padX * 2;
  const isRtl = containsRtlText(
    `${data.title} ${data.subtitle || ""} ${data.sections.map((s) => s.heading).join(" ")}`
  );
  const textAnchor = isRtl ? "end" : "start";
  const dirAttr = isRtl ? ` direction="rtl"` : "";

  const displayTitle = typo.uppercaseDisplay && !isRtl
    ? data.title.toUpperCase()
    : data.title;

  const titleLines = wrapTextByChars(
    displayTitle,
    isVertical ? 26 : isSquare ? 34 : 44,
    2
  );
  const subtitleLines = data.subtitle
    ? wrapTextByChars(data.subtitle, isVertical ? 44 : isSquare ? 62 : 82, 2)
    : [];

  const titleSize = isVertical ? 60 : isSquare ? 46 : 40;
  const titleLineH = Math.round(titleSize * 1.18);
  const subSize = isVertical ? 25 : isSquare ? 20 : 18;
  const subLineH = Math.round(subSize * 1.38);

  const elements: string[] = [];

  // Background & top accent hairline
  elements.push(
    `<defs>`,
    `  <linearGradient id="accentGrad" x1="0" y1="0" x2="1" y2="1">`,
    `    <stop offset="0%" stop-color="${theme.accent}"/>`,
    `    <stop offset="100%" stop-color="${theme.accent2}"/>`,
    `  </linearGradient>`,
    `</defs>`
  );
  elements.push(`<rect width="${W}" height="${H}" fill="${theme.bg}"/>`);
  elements.push(`<rect x="0" y="0" width="${W}" height="8" fill="url(#accentGrad)"/>`);

  let y = padTop;

  // Kicker + Ratio Marker
  const kickerText = (data.kicker || "KEY INSIGHTS").toUpperCase();
  const anchorX = isRtl ? W - padX : padX;
  const oppX = isRtl ? padX : W - padX;
  const oppAnchor = isRtl ? "start" : "end";

  elements.push(
    `<text x="${anchorX}" y="${y}" text-anchor="${textAnchor}" font-family="${escapeSvgText(typo.monoFont)}" font-size="${isVertical ? 20 : 15}" font-weight="600" letter-spacing="2" fill="${theme.accent}">${escapeSvgText(kickerText)}</text>`
  );
  elements.push(
    `<text x="${oppX}" y="${y}" text-anchor="${oppAnchor}" font-family="${escapeSvgText(typo.monoFont)}" font-size="${isVertical ? 18 : 14}" font-weight="500" fill="${theme.muted}">${escapeSvgText(`${ratio.ratioLabel} · ${typo.label}`)}</text>`
  );

  y += isVertical ? 54 : 38;

  // Display Title
  for (const line of titleLines) {
    elements.push(
      `<text x="${anchorX}" y="${y}" text-anchor="${textAnchor}"${dirAttr} font-family="${escapeSvgText(typo.displayFont)}" font-size="${titleSize}" font-weight="${typo.displayWeight}" fill="${theme.text}">${escapeSvgText(line)}</text>`
    );
    y += titleLineH;
  }

  // Subtitle
  if (subtitleLines.length > 0) {
    y += isVertical ? 8 : 4;
    const subStyle = typo.italicSubtitle && !isRtl ? ` font-style="italic"` : "";
    for (const line of subtitleLines) {
      elements.push(
        `<text x="${anchorX}" y="${y}" text-anchor="${textAnchor}"${dirAttr} font-family="${escapeSvgText(typo.bodyFont)}" font-size="${subSize}"${subStyle} fill="${theme.muted}">${escapeSvgText(line)}</text>`
      );
      y += subLineH;
    }
  }

  y += isVertical ? 24 : 16;
  elements.push(
    `<line x1="${padX}" y1="${y}" x2="${W - padX}" y2="${y}" stroke="${theme.border}" stroke-width="1.5"/>`
  );
  y += isVertical ? 32 : 22;

  // KPIs Strip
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

      elements.push(
        `<rect x="${kx}" y="${ky}" width="${kpiCardW}" height="${kpiCardH}" rx="16" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.5"/>`
      );
      elements.push(
        `<text x="${kTextX}" y="${ky + (isVertical ? 38 : 30)}" text-anchor="${textAnchor}"${dirAttr} font-family="${escapeSvgText(typo.monoFont)}" font-size="${isVertical ? 17 : 13}" font-weight="600" fill="${theme.muted}">${escapeSvgText(kpi.label.slice(0, 26))}</text>`
      );
      elements.push(
        `<text x="${kTextX}" y="${ky + (isVertical ? 94 : 72)}" text-anchor="${textAnchor}"${dirAttr} font-family="${escapeSvgText(typo.displayFont)}" font-size="${isVertical ? 44 : 32}" font-weight="${typo.displayWeight}" fill="${theme.kpiValueColor}">${escapeSvgText(kpi.value.slice(0, 18))}</text>`
      );
      if (kpi.note) {
        elements.push(
          `<text x="${kTextX}" y="${ky + (isVertical ? 128 : 94)}" text-anchor="${textAnchor}"${dirAttr} font-family="${escapeSvgText(typo.bodyFont)}" font-size="${isVertical ? 16 : 12}" fill="${theme.muted}">${escapeSvgText(kpi.note.slice(0, 34))}</text>`
        );
      }
    });

    y += kpiRows * kpiCardH + (kpiRows - 1) * kpiGap + (isVertical ? 32 : 22);
  }

  // Sections Area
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
      const idxAnchor = isRtl ? "start" : "end";

      elements.push(
        `<rect x="${sx}" y="${sy}" width="${secCardW}" height="${secCardH}" rx="18" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.5"/>`
      );
      elements.push(
        `<text x="${idxX}" y="${sy + padIn + (isVertical ? 18 : 14)}" text-anchor="${idxAnchor}" font-family="${escapeSvgText(typo.monoFont)}" font-size="${isVertical ? 20 : 14}" font-weight="600" fill="${theme.accent}">0${idx + 1}</text>`
      );

      const headMaxChars = isVertical ? 36 : isSquare ? 24 : 22;
      const headLines = wrapTextByChars(
        typo.uppercaseDisplay && !isRtl ? sec.heading.toUpperCase() : sec.heading,
        headMaxChars,
        2
      );
      const headSize = isVertical ? 30 : isSquare ? 22 : 20;
      let cy = sy + padIn + (isVertical ? 22 : 16);

      for (const hl of headLines) {
        elements.push(
          `<text x="${sTextX}" y="${cy}" text-anchor="${textAnchor}"${dirAttr} font-family="${escapeSvgText(typo.displayFont)}" font-size="${headSize}" font-weight="${typo.displayWeight}" fill="${theme.text}">${escapeSvgText(hl)}</text>`
        );
        cy += Math.round(headSize * 1.25);
      }

      cy += isVertical ? 8 : 4;
      const bodySize = isVertical ? 22 : isSquare ? 15 : 14;
      const bodyLineH = Math.round(bodySize * 1.38);
      const ptMaxChars = isVertical ? 54 : isSquare ? 32 : 30;
      const maxPts = isVertical ? 3 : isSquare ? 3 : 3;

      for (const pt of sec.points.slice(0, maxPts)) {
        const wrappedPt = wrapTextByChars(`• ${pt}`, ptMaxChars, 2);
        for (const pl of wrappedPt) {
          if (cy > sy + secCardH - 18) break;
          elements.push(
            `<text x="${sTextX}" y="${cy}" text-anchor="${textAnchor}"${dirAttr} font-family="${escapeSvgText(typo.bodyFont)}" font-size="${bodySize}" fill="${theme.muted}">${escapeSvgText(pl)}</text>`
          );
          cy += bodyLineH;
        }
        cy += isVertical ? 4 : 2;
      }
    });
  }

  // Footer
  const fy = H - (isVertical ? 36 : 24);
  const footerText = data.footerNote || `${ratio.ratioLabel} Mobile Format · ${typo.label}`;
  elements.push(
    `<text x="${anchorX}" y="${fy}" text-anchor="${textAnchor}"${dirAttr} font-family="${escapeSvgText(typo.monoFont)}" font-size="${isVertical ? 17 : 13}" fill="${theme.muted}">${escapeSvgText(footerText.slice(0, 72))}</text>`
  );
  elements.push(
    `<text x="${oppX}" y="${fy}" text-anchor="${oppAnchor}" font-family="${escapeSvgText(typo.monoFont)}" font-size="${isVertical ? 17 : 13}" font-weight="600" fill="${theme.accent}">${W}×${H}</text>`
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">\n${elements.join("\n")}\n</svg>`;
}
