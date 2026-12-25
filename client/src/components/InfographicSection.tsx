import { useState } from "react";
import type {
  InfographicAspectRatio,
  InfographicData,
  InfographicTheme,
  InfographicTypography,
} from "@shared/schema";
import {
  INFOGRAPHIC_ASPECT_RATIOS,
  INFOGRAPHIC_RATIO_LIST,
  INFOGRAPHIC_THEMES,
  INFOGRAPHIC_THEME_LIST,
  INFOGRAPHIC_TYPOGRAPHY_LIST,
  INFOGRAPHIC_TYPOGRAPHY_PRESETS,
} from "@shared/infographicLayout";
import {
  exportAllMobileInfographicRatios,
  exportInfographicAsset,
} from "@/lib/infographicExport";
import {
  Check,
  Download,
  ImageDown,
  Layers,
  Loader2,
  Pencil,
  RectangleHorizontal,
  RectangleVertical,
  Square as SquareIcon,
  Type as TypeIcon,
} from "lucide-react";

interface InfographicSectionProps {
  data: InfographicData;
  baseSlug: string;
  onChangeStyle?: (patch: {
    aspectRatio?: InfographicAspectRatio;
    typography?: InfographicTypography;
    theme?: InfographicTheme;
  }) => void;
  onChangeData?: (nextData: InfographicData) => void;
  onNotify?: (msg: string) => void;
}

const RATIO_ICONS: Record<InfographicAspectRatio, typeof RectangleVertical> = {
  vertical: RectangleVertical,
  square: SquareIcon,
  horizontal: RectangleHorizontal,
};

export function InfographicSection({
  data,
  baseSlug,
  onChangeStyle,
  onChangeData,
  onNotify,
}: InfographicSectionProps) {
  const [localRatio, setLocalRatio] = useState<InfographicAspectRatio>(
    data.aspectRatio || "vertical"
  );
  const [localTypography, setLocalTypography] = useState<InfographicTypography>(
    data.typography || "editorial_serif"
  );
  const [localTheme, setLocalTheme] = useState<InfographicTheme>(
    data.theme || "obsidian"
  );
  const [exportingState, setExportingState] = useState<
    null | "png" | "svg" | "all-png" | "all-svg"
  >(null);
  const [editingField, setEditingField] = useState<null | "title" | "subtitle">(null);
  const [draftFieldVal, setDraftFieldVal] = useState("");

  const activeRatio = data.aspectRatio || localRatio;
  const activeTypography = data.typography || localTypography;
  const activeTheme = data.theme || localTheme;

  const ratioSpec = INFOGRAPHIC_ASPECT_RATIOS[activeRatio];
  const typoSpec = INFOGRAPHIC_TYPOGRAPHY_PRESETS[activeTypography];
  const themeSpec = INFOGRAPHIC_THEMES[activeTheme];

  const handleSelectRatio = (next: InfographicAspectRatio) => {
    setLocalRatio(next);
    onChangeStyle?.({ aspectRatio: next });
  };

  const handleSelectTypography = (next: InfographicTypography) => {
    setLocalTypography(next);
    onChangeStyle?.({ typography: next });
  };

  const handleSelectTheme = (next: InfographicTheme) => {
    setLocalTheme(next);
    onChangeStyle?.({ theme: next });
  };

  const runExport = async (mode: "png" | "svg" | "all-png" | "all-svg") => {
    if (exportingState) return;
    setExportingState(mode);
    try {
      if (mode === "png" || mode === "svg") {
        await exportInfographicAsset({
          data,
          baseSlug,
          aspectRatio: activeRatio,
          typography: activeTypography,
          theme: activeTheme,
          format: mode,
        });
        onNotify?.(
          `Exported ${ratioSpec.label} (${ratioSpec.ratioLabel}) ${mode.toUpperCase()}`
        );
      } else {
        const fmt = mode === "all-png" ? "png" : "svg";
        await exportAllMobileInfographicRatios({
          data,
          baseSlug,
          typography: activeTypography,
          theme: activeTheme,
          format: fmt,
        });
        onNotify?.(
          `Exported Horizontal, Vertical & Square ${fmt.toUpperCase()}s`
        );
      }
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExportingState(null);
    }
  };

  const commitInlineField = () => {
    if (!editingField || !onChangeData) {
      setEditingField(null);
      return;
    }
    const clean = draftFieldVal.trim();
    if (editingField === "title" && clean) {
      onChangeData({ ...data, title: clean });
    } else if (editingField === "subtitle") {
      onChangeData({ ...data, subtitle: clean });
    }
    setEditingField(null);
  };

  const isVertical = activeRatio === "vertical";
  const isSquare = activeRatio === "square";
  const isHorizontal = activeRatio === "horizontal";

  const kpis = data.kpis.slice(0, isVertical ? 4 : 3);
  const sections = data.sections.slice(0, isVertical ? 4 : isSquare ? 4 : 3);

  return (
    <div className="flex flex-col bg-background/40">
      {/* Redesigned Controls Header — Typography + Mobile Aspect Ratio + Surface */}
      <div className="px-3.5 py-3 border-b border-border/70 bg-secondary/20 space-y-2.5">
        {/* Row 1: Aspect Ratios tailored for mobile screens */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center rounded-lg border border-border bg-background p-0.5">
            {INFOGRAPHIC_RATIO_LIST.map((r) => {
              const Icon = RATIO_ICONS[r.id];
              const active = activeRatio === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => handleSelectRatio(r.id)}
                  className={`h-7 px-2.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    active
                      ? "bricks-gradient-bg"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{r.label}</span>
                  <span
                    className={`font-mono text-[10px] tabular-nums ${
                      active ? "opacity-90" : "opacity-65"
                    }`}
                  >
                    {r.ratioLabel}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Surface Theme Dots */}
          <div className="flex items-center gap-1.5" role="group" aria-label="Infographic palette">
            {INFOGRAPHIC_THEME_LIST.map((th) => {
              const active = activeTheme === th.id;
              return (
                <button
                  key={th.id}
                  type="button"
                  onClick={() => handleSelectTheme(th.id)}
                  title={`${th.label} surface`}
                  aria-label={`${th.label} surface`}
                  className={`h-6 px-2 rounded-md border text-[10px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    active
                      ? "border-[var(--bricks-accent)] bg-card text-foreground"
                      : "border-border bg-background/70 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-sm border border-white/20 shrink-0"
                    style={{ background: th.bg }}
                  />
                  <span>{th.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 2: Alternative Typography Switcher */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1 font-medium text-foreground/90">
              <TypeIcon className="w-3 h-3 text-[var(--bricks-accent)]" />
              Typography
            </span>
            <span className="tabular-nums truncate">
              {ratioSpec.width} × {ratioSpec.height} · {ratioSpec.mobileContext}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {INFOGRAPHIC_TYPOGRAPHY_LIST.map((tp) => {
              const active = activeTypography === tp.id;
              return (
                <button
                  key={tp.id}
                  type="button"
                  onClick={() => handleSelectTypography(tp.id)}
                  className={`px-2.5 py-1.5 rounded-lg border text-left transition-colors flex items-center gap-2 min-w-0 ${
                    active
                      ? "border-[var(--bricks-accent)] bg-[var(--bricks-accent)]/12 text-foreground"
                      : "border-border bg-background/70 text-muted-foreground hover:text-foreground hover:bg-secondary/50"
                  }`}
                >
                  <span
                    className="text-sm font-bold leading-none shrink-0 text-[var(--bricks-accent)]"
                    style={{ fontFamily: tp.displayFont }}
                  >
                    Aa
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[11px] font-medium text-foreground truncate">
                      {tp.label}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Live Mobile-Tailored Infographic Stage */}
      <div className="p-4 sm:p-5 bg-black/25 flex flex-col items-center justify-center">
        <div
          className={`w-full transition-all duration-200 overflow-hidden shadow-2xl relative flex flex-col justify-between ${
            isVertical
              ? "max-w-[295px] aspect-[9/16] rounded-[22px] p-4"
              : isSquare
                ? "max-w-[380px] aspect-square rounded-2xl p-4"
                : "max-w-[490px] aspect-video rounded-xl p-4"
          }`}
          style={{
            background: `radial-gradient(circle at 88% 4%, ${themeSpec.accentSoft}, transparent 52%), ${themeSpec.bg}`,
            border: `1px solid ${themeSpec.border}`,
            color: themeSpec.text,
          }}
        >
          {/* Top Accent Rule */}
          <div
            className="absolute top-0 left-0 right-0 h-1"
            style={{
              background: `linear-gradient(90deg, ${themeSpec.accent}, ${themeSpec.accent2})`,
            }}
          />

          {/* Top Content Area */}
          <div className="space-y-2.5 min-h-0 flex-1 flex flex-col">
            {/* Editorial Kicker + Ratio Metadata (Zero-Pill unboxed text) */}
            <div
              className="flex items-center justify-between gap-2 text-[9px] tracking-[0.14em] uppercase font-semibold"
              style={{ fontFamily: typoSpec.monoFont }}
            >
              <span style={{ color: themeSpec.accent }} className="truncate">
                {data.kicker || "KEY INSIGHTS"}
              </span>
              <span style={{ color: themeSpec.muted }} className="shrink-0 tabular-nums">
                {ratioSpec.ratioLabel} · {typoSpec.label}
              </span>
            </div>

            {/* Display Title & Subtitle */}
            <div className="space-y-1" dir="auto">
              {editingField === "title" ? (
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    autoFocus
                    value={draftFieldVal}
                    onChange={(e) => setDraftFieldVal(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitInlineField();
                      if (e.key === "Escape") setEditingField(null);
                    }}
                    className="w-full rounded px-2 py-0.5 text-sm bg-black/30 border border-[var(--bricks-accent)] focus:outline-none"
                    style={{
                      color: themeSpec.text,
                      fontFamily: typoSpec.displayFont,
                    }}
                  />
                  <button
                    type="button"
                    onClick={commitInlineField}
                    aria-label="Save title"
                    className="p-1 rounded bg-emerald-500/20 text-emerald-400"
                  >
                    <Check className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <div className="group flex items-start justify-between gap-1.5">
                  <h3
                    onClick={() => {
                      if (!onChangeData) return;
                      setEditingField("title");
                      setDraftFieldVal(data.title);
                    }}
                    className={`leading-[1.15] text-balance ${
                      onChangeData ? "cursor-pointer hover:opacity-85" : ""
                    } ${
                      isVertical
                        ? "text-[20px]"
                        : isSquare
                          ? "text-[17px]"
                          : "text-[15px]"
                    } ${typoSpec.uppercaseDisplay ? "uppercase" : ""}`}
                    style={{
                      fontFamily: typoSpec.displayFont,
                      fontWeight: typoSpec.displayWeight,
                      letterSpacing: typoSpec.titleTracking,
                      color: themeSpec.text,
                    }}
                  >
                    {data.title}
                  </h3>
                  {onChangeData && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingField("title");
                        setDraftFieldVal(data.title);
                      }}
                      title="Edit infographic headline"
                      className="opacity-0 group-hover:opacity-100 p-0.5 rounded transition-opacity shrink-0"
                      style={{ color: themeSpec.muted }}
                    >
                      <Pencil className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>
              )}

              {editingField === "subtitle" ? (
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    autoFocus
                    value={draftFieldVal}
                    onChange={(e) => setDraftFieldVal(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitInlineField();
                      if (e.key === "Escape") setEditingField(null);
                    }}
                    className="w-full rounded px-2 py-0.5 text-[11px] bg-black/30 border border-[var(--bricks-accent)] focus:outline-none"
                    style={{
                      color: themeSpec.text,
                      fontFamily: typoSpec.bodyFont,
                    }}
                  />
                  <button
                    type="button"
                    onClick={commitInlineField}
                    aria-label="Save subtitle"
                    className="p-1 rounded bg-emerald-500/20 text-emerald-400"
                  >
                    <Check className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                data.subtitle && (
                  <p
                    onClick={() => {
                      if (!onChangeData) return;
                      setEditingField("subtitle");
                      setDraftFieldVal(data.subtitle || "");
                    }}
                    className={`leading-snug line-clamp-2 ${
                      onChangeData ? "cursor-pointer hover:opacity-85" : ""
                    } ${isVertical ? "text-[11px]" : "text-[10px]"} ${
                      typoSpec.italicSubtitle ? "italic" : ""
                    }`}
                    style={{
                      fontFamily: typoSpec.bodyFont,
                      color: themeSpec.muted,
                    }}
                  >
                    {data.subtitle}
                  </p>
                )
              )}
            </div>

            <div
              className="w-full shrink-0"
              style={{ borderTop: `1px solid ${themeSpec.border}` }}
            />

            {/* KPI Strip — Reflows cleanly per mobile ratio */}
            {kpis.length > 0 && (
              <div
                className={`grid gap-1.5 shrink-0 ${
                  isVertical
                    ? kpis.length === 1
                      ? "grid-cols-1"
                      : "grid-cols-2"
                    : "grid-cols-3"
                }`}
              >
                {kpis.map((kpi, idx) => (
                  <div
                    key={idx}
                    dir="auto"
                    className="rounded-lg px-2.5 py-1.5 min-w-0"
                    style={{
                      background: themeSpec.card,
                      border: `1px solid ${themeSpec.border}`,
                    }}
                  >
                    <div
                      className="text-[8px] uppercase tracking-wider font-semibold truncate"
                      style={{
                        fontFamily: typoSpec.monoFont,
                        color: themeSpec.muted,
                      }}
                    >
                      {kpi.label}
                    </div>
                    <div
                      className={`font-bold tabular-nums leading-tight truncate mt-0.5 ${
                        isVertical ? "text-[15px]" : "text-[13px]"
                      }`}
                      style={{
                        fontFamily: typoSpec.displayFont,
                        color: themeSpec.kpiValueColor,
                      }}
                    >
                      {kpi.value}
                    </div>
                    {kpi.note && !isHorizontal && (
                      <div
                        className="text-[8.5px] truncate mt-0.5"
                        style={{
                          fontFamily: typoSpec.bodyFont,
                          color: themeSpec.muted,
                        }}
                      >
                        {kpi.note}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Structured Sections — Reflows 1-col on 9:16 Vertical, 2x2 on 1:1 Square, 3-col on 16:9 Horizontal */}
            <div
              className={`grid gap-1.5 flex-1 min-h-0 ${
                isVertical
                  ? "grid-cols-1"
                  : isSquare
                    ? sections.length <= 2
                      ? "grid-cols-1"
                      : "grid-cols-2"
                    : sections.length === 2
                      ? "grid-cols-2"
                      : "grid-cols-3"
              }`}
            >
              {sections.map((sec, idx) => (
                <div
                  key={idx}
                  dir="auto"
                  className="rounded-xl px-2.5 py-2 flex flex-col justify-start min-w-0 overflow-hidden"
                  style={{
                    background: themeSpec.card,
                    border: `1px solid ${themeSpec.border}`,
                  }}
                >
                  <div className="flex items-baseline justify-between gap-1.5 mb-1">
                    <h4
                      className={`leading-tight truncate ${
                        isVertical ? "text-[12px]" : "text-[10.5px]"
                      } ${typoSpec.uppercaseDisplay ? "uppercase" : ""}`}
                      style={{
                        fontFamily: typoSpec.displayFont,
                        fontWeight: typoSpec.displayWeight,
                        color: themeSpec.text,
                      }}
                    >
                      {sec.heading}
                    </h4>
                    <span
                      className="text-[9px] font-semibold tabular-nums shrink-0"
                      style={{
                        fontFamily: typoSpec.monoFont,
                        color: themeSpec.accent,
                      }}
                    >
                      0{idx + 1}
                    </span>
                  </div>
                  <ul className="space-y-0.5 min-w-0">
                    {sec.points.slice(0, isHorizontal ? 2 : 3).map((pt, pIdx) => (
                      <li
                        key={pIdx}
                        className={`leading-[1.35] line-clamp-2 flex items-start gap-1 ${
                          isVertical ? "text-[10px]" : "text-[8.5px]"
                        }`}
                        style={{
                          fontFamily: typoSpec.bodyFont,
                          color: themeSpec.muted,
                        }}
                      >
                        <span style={{ color: themeSpec.accent }} className="shrink-0">
                          ·
                        </span>
                        <span className="min-w-0 break-words">{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          {/* Footer */}
          <div
            className="pt-2 mt-1.5 flex items-center justify-between gap-2 text-[8.5px] shrink-0"
            style={{
              fontFamily: typoSpec.monoFont,
              color: themeSpec.muted,
            }}
          >
            <span className="truncate">
              {data.footerNote || `BRICKS · ${typoSpec.label}`}
            </span>
            <span
              className="font-semibold tabular-nums shrink-0"
              style={{ color: themeSpec.accent }}
            >
              {ratioSpec.width}×{ratioSpec.height}
            </span>
          </div>
        </div>
      </div>

      {/* Mobile Export Action Bar */}
      <div className="px-3.5 py-2.5 border-t border-border/70 bg-secondary/20 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={Boolean(exportingState)}
          onClick={() => void runExport("png")}
          className="h-8 px-2.5 rounded-lg border border-border bg-background hover:bg-secondary text-[11px] font-medium text-foreground inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
        >
          {exportingState === "png" ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--bricks-accent)]" />
          ) : (
            <ImageDown className="w-3.5 h-3.5 text-[var(--bricks-accent)]" />
          )}
          <span>PNG ({ratioSpec.ratioLabel})</span>
        </button>

        <button
          type="button"
          disabled={Boolean(exportingState)}
          onClick={() => void runExport("svg")}
          className="h-8 px-2.5 rounded-lg border border-border bg-background hover:bg-secondary text-[11px] font-medium text-foreground inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
        >
          {exportingState === "svg" ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--bricks-accent)]" />
          ) : (
            <Download className="w-3.5 h-3.5 text-[var(--bricks-accent)]" />
          )}
          <span>SVG ({ratioSpec.ratioLabel})</span>
        </button>

        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            disabled={Boolean(exportingState)}
            onClick={() => void runExport("all-svg")}
            title="Export Horizontal (16:9), Vertical (9:16), and Square (1:1) SVGs"
            className="h-8 px-2.5 rounded-lg border border-border bg-background hover:bg-secondary text-[11px] font-medium text-muted-foreground hover:text-foreground inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
          >
            {exportingState === "all-svg" ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Layers className="w-3 h-3" />
            )}
            <span>All 3 SVG</span>
          </button>

          <button
            type="button"
            disabled={Boolean(exportingState)}
            onClick={() => void runExport("all-png")}
            title="Export Horizontal (16:9), Vertical (9:16), and Square (1:1) mobile PNGs"
            className="h-8 px-3 rounded-lg bricks-gradient-bg text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
          >
            {exportingState === "all-png" ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ImageDown className="w-3.5 h-3.5" />
            )}
            <span>Export All 3 PNG</span>
          </button>
        </div>
      </div>
    </div>
  );
}
