import { useEffect, useState } from "react";
import type {
  BrixxMessage,
  ExportFormat,
  InfographicAspectRatio,
  InfographicTheme,
  InfographicTypography,
  NotebookPanel,
  WorkspaceAsset,
} from "@shared/schema";
import {
  INFOGRAPHIC_RATIO_LIST,
  INFOGRAPHIC_THEME_LIST,
  INFOGRAPHIC_TYPOGRAPHY_LIST,
} from "@shared/infographicLayout";
import { fetchOutputSuggestionsApi } from "@/lib/brixxApi";
import { TTS_VOICE_OPTIONS, type TtsVoiceName } from "@/lib/bricksPrefs";
import {
  Clock,
  FileText,
  GitBranch,
  Image as ImageIcon,
  Loader2,
  Mic,
  Plus,
  RectangleHorizontal,
  RectangleVertical,
  Smartphone,
  Sparkles,
  Square as SquareIcon,
  Type as TypeIcon,
  Users,
  Volume2,
  X,
} from "lucide-react";

export interface AudioGenerationOptions {
  voiceName: TtsVoiceName;
  secondVoiceName: TtsVoiceName;
  audioMode: "solo" | "dialogue";
  durationSeconds: number;
}

export interface InfographicGenerationOptions {
  aspectRatio: InfographicAspectRatio;
  typography: InfographicTypography;
  theme: InfographicTheme;
}

const DURATION_PRESETS = [
  { seconds: 30, label: "30s" },
  { seconds: 60, label: "1m" },
  { seconds: 120, label: "2m" },
  { seconds: 180, label: "3m" },
  { seconds: 300, label: "5m" },
] as const;

function formatDurationClock(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (m === 0) return `${s}s`;
  if (s === 0) return `${m}m`;
  return `${m}m ${s}s`;
}

const FORMAT_META: Record<
  ExportFormat,
  { label: string; subtitle: string; icon: typeof FileText }
> = {
  document: {
    label: "Document",
    subtitle: "Structured Markdown, Word (.doc), or Print/PDF report",
    icon: FileText,
  },
  infographic: {
    label: "Infographic",
    subtitle: "Alternative typography · 9:16, 1:1 & 16:9 mobile export",
    icon: ImageIcon,
  },
  pwa_infographic: {
    label: "PWA App",
    subtitle: "Installable interactive mini-app (.html + manifest)",
    icon: Smartphone,
  },
  audio_wav: {
    label: "Podcast Audio",
    subtitle: "Spoken episode or two-host dialogue (.wav)",
    icon: Volume2,
  },
  audio_mp3: {
    label: "Podcast Audio",
    subtitle: "Spoken episode or two-host dialogue (.mp3)",
    icon: Volume2,
  },
  flowchart: {
    label: "Flowchart",
    subtitle: "Visual step-by-step diagram (.svg & Mermaid)",
    icon: GitBranch,
  },
};

interface OutputSuggestionsModalProps {
  open: boolean;
  format: ExportFormat | null;
  boxId: string;
  notebookName: string;
  assets: WorkspaceAsset[];
  panels: NotebookPanel[];
  messages?: BrixxMessage[];
  defaultVoice?: TtsVoiceName;
  defaultSecondVoice?: TtsVoiceName;
  isGenerating: boolean;
  onClose: () => void;
  onCreateOutputPanel: (
    format: ExportFormat,
    prompt: string,
    audioOptions?: AudioGenerationOptions,
    infographicOptions?: InfographicGenerationOptions
  ) => Promise<void>;
}

export function OutputSuggestionsModal({
  open,
  format,
  boxId,
  notebookName,
  assets,
  panels,
  messages = [],
  defaultVoice = "Kore",
  defaultSecondVoice,
  isGenerating,
  onClose,
  onCreateOutputPanel,
}: OutputSuggestionsModalProps) {
  const resolveSecondDefault = (primary: TtsVoiceName, preferred?: TtsVoiceName): TtsVoiceName => {
    if (preferred && preferred !== primary) return preferred;
    return primary === "Puck" ? "Kore" : "Puck";
  };

  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [suggestions, setSuggestions] = useState<Array<{ label: string; prompt: string }>>([]);
  const [suggestionError, setSuggestionError] = useState<string | null>(null);
  const [customPrompt, setCustomPrompt] = useState("");

  // Podcast Audio controls
  const [audioMode, setAudioMode] = useState<"solo" | "dialogue">("solo");
  const [durationSeconds, setDurationSeconds] = useState<number>(90);
  const [voiceName, setVoiceName] = useState<TtsVoiceName>(defaultVoice);
  const [secondVoiceName, setSecondVoiceName] = useState<TtsVoiceName>(
    resolveSecondDefault(defaultVoice, defaultSecondVoice)
  );

  // Infographic typography & mobile aspect ratio controls
  const [infographicRatio, setInfographicRatio] =
    useState<InfographicAspectRatio>("vertical");
  const [infographicTypography, setInfographicTypography] =
    useState<InfographicTypography>("editorial_serif");
  const [infographicTheme, setInfographicTheme] =
    useState<InfographicTheme>("obsidian");

  useEffect(() => {
    if (!open || !format) return;
    let active = true;
    setLoadingSuggestions(true);
    setSuggestions([]);
    setSuggestionError(null);
    setCustomPrompt("");
    setVoiceName(defaultVoice);
    setSecondVoiceName(resolveSecondDefault(defaultVoice, defaultSecondVoice));

    fetchOutputSuggestionsApi({
      boxId,
      notebookName,
      format,
      assets,
      panels: panels.map((p) => ({
        id: p.id,
        title: p.title,
        content: p.content,
      })),
      recentMessages: messages.slice(-8).map((m) => ({
        role: m.role,
        content: m.content,
      })),
    })
      .then((res) => {
        if (!active) return;
        setSuggestions(res.suggestions);
        if (res.suggestions[0]?.prompt) {
          setCustomPrompt(res.suggestions[0].prompt);
        }
      })
      .catch((err) => {
        if (!active) return;
        setSuggestionError(
          err instanceof Error ? err.message : "Could not load suggestions for this format."
        );
        setCustomPrompt(
          `Create a ${FORMAT_META[format].label} panel summarizing the key insights from ${notebookName}.`
        );
      })
      .finally(() => {
        if (active) setLoadingSuggestions(false);
      });

    return () => {
      active = false;
    };
  }, [open, format, boxId]);

  if (!open || !format) return null;

  const meta = FORMAT_META[format];
  const Icon = meta.icon;
  const isAudioFormat = format === "audio_wav" || format === "audio_mp3";
  const isInfographicFormat = format === "infographic";

  const handleVoiceChange = (nextVoice: TtsVoiceName) => {
    setVoiceName(nextVoice);
    if (nextVoice === secondVoiceName) {
      const alt = TTS_VOICE_OPTIONS.find((v) => v.id !== nextVoice)?.id || "Puck";
      setSecondVoiceName(alt);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      onClick={() => {
        if (!isGenerating) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Create ${meta.label} Panel`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[540px] rounded-2xl border border-border bg-card p-5 space-y-4 shadow-2xl max-h-[88dvh] overflow-y-auto"
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bricks-gradient-bg inline-flex items-center justify-center shrink-0">
              <Icon className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display font-semibold text-base text-foreground">
                New {meta.label} Panel
              </h3>
              <p className="text-xs text-muted-foreground">
                {meta.subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isGenerating}
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary shrink-0 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Notebook Context Note */}
        <div className="text-xs text-muted-foreground">
          Suggested prompts for <strong className="text-foreground">{notebookName}</strong>
          {assets.length > 0 ? ` · ${assets.length} sources` : ""}
          {panels.length > 0 ? ` · ${panels.length} panels` : ""}
        </div>

        {suggestionError && (
          <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {suggestionError}
          </div>
        )}

        {/* Contextual Suggestions List */}
        <div className="space-y-2">
          {loadingSuggestions ? (
            <div className="space-y-2">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-border bg-background/60 p-3 space-y-1.5 animate-pulse"
                >
                  <div className="h-3.5 w-40 rounded bg-secondary" />
                  <div className="h-3 w-full rounded bg-secondary/70" />
                </div>
              ))}
            </div>
          ) : (
            suggestions.map((sug, idx) => {
              const selected = customPrompt.trim() === sug.prompt.trim();
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={isGenerating}
                  onClick={() => setCustomPrompt(sug.prompt)}
                  className={`w-full text-left rounded-xl border p-3 transition-colors space-y-1 ${
                    selected
                      ? "border-[var(--bricks-accent)] bg-[var(--bricks-accent)]/10"
                      : "border-border bg-background hover:bg-secondary/50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground inline-flex items-center gap-1.5">
                      <Sparkles className="w-3 h-3 text-[var(--bricks-accent)] shrink-0" />
                      {sug.label}
                    </span>
                    <span className="text-[11px] text-[var(--bricks-accent)] font-medium shrink-0">
                      {selected ? "Selected" : "Use"}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed" dir="auto">
                    {sug.prompt}
                  </p>
                </button>
              );
            })
          )}
        </div>

        {/* Podcast Audio Controls: Mode (Solo / Dialogue), Duration & Voices */}
        {isAudioFormat && (
          <div className="rounded-xl border border-border bg-background/60 p-3 space-y-3">
            {/* Format Mode: Solo vs Two Hosts */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-foreground">Podcast Format</span>
              <div className="inline-flex items-center rounded-lg border border-border bg-card p-0.5">
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => setAudioMode("solo")}
                  className={`h-7 px-2.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors ${
                    audioMode === "solo"
                      ? "bricks-gradient-bg"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Mic className="w-3 h-3" />
                  <span>Solo Host</span>
                </button>
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => setAudioMode("dialogue")}
                  className={`h-7 px-2.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors ${
                    audioMode === "dialogue"
                      ? "bricks-gradient-bg"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Users className="w-3 h-3" />
                  <span>Two Hosts</span>
                </button>
              </div>
            </div>

            {/* Duration Presets & Fine Slider */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-foreground inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[var(--bricks-accent)]" />
                  <span>Duration</span>
                </span>
                <span className="font-semibold text-[var(--bricks-accent)] tabular-nums">
                  {formatDurationClock(durationSeconds)}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {DURATION_PRESETS.map((preset) => {
                  const active = durationSeconds === preset.seconds;
                  return (
                    <button
                      key={preset.seconds}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => setDurationSeconds(preset.seconds)}
                      className={`h-7 rounded-lg border text-[11px] font-medium tabular-nums transition-colors ${
                        active
                          ? "border-[var(--bricks-accent)] bg-[var(--bricks-accent)]/15 text-foreground"
                          : "border-border bg-card text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <input
                type="range"
                aria-label="Podcast duration in seconds"
                min={30}
                max={300}
                step={15}
                disabled={isGenerating}
                value={durationSeconds}
                onChange={(e) => setDurationSeconds(Number(e.target.value))}
                className="w-full accent-[var(--bricks-accent)]"
              />
            </div>

            {/* Voice Selection */}
            <div className={`grid gap-2 ${audioMode === "dialogue" ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
              <div className="space-y-1">
                <label
                  htmlFor="podcast-voice-1"
                  className="text-[11px] font-medium text-muted-foreground block"
                >
                  {audioMode === "dialogue" ? "Host Voice" : "Speaker Voice"}
                </label>
                <select
                  id="podcast-voice-1"
                  disabled={isGenerating}
                  value={voiceName}
                  onChange={(e) => handleVoiceChange(e.target.value as TtsVoiceName)}
                  className="w-full h-8 px-2.5 rounded-lg border border-border bg-card text-xs text-foreground focus:outline-none focus:border-[var(--bricks-accent)]"
                >
                  {TTS_VOICE_OPTIONS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} · {v.persona}
                    </option>
                  ))}
                </select>
              </div>

              {audioMode === "dialogue" && (
                <div className="space-y-1">
                  <label
                    htmlFor="podcast-voice-2"
                    className="text-[11px] font-medium text-muted-foreground block"
                  >
                    Guest Voice
                  </label>
                  <select
                    id="podcast-voice-2"
                    disabled={isGenerating}
                    value={secondVoiceName}
                    onChange={(e) => setSecondVoiceName(e.target.value as TtsVoiceName)}
                    className="w-full h-8 px-2.5 rounded-lg border border-border bg-card text-xs text-foreground focus:outline-none focus:border-[var(--bricks-accent)]"
                  >
                    {TTS_VOICE_OPTIONS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label} · {v.persona}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Infographic Controls: Mobile Aspect Ratio, Alternative Typography & Palette */}
        {isInfographicFormat && (
          <div className="rounded-xl border border-border bg-background/60 p-3 space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-foreground inline-flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-[var(--bricks-accent)]" />
                  <span>Default Mobile Aspect Ratio</span>
                </span>
                <span className="text-[11px] text-muted-foreground">
                  Export all 3 after creation
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {INFOGRAPHIC_RATIO_LIST.map((r) => {
                  const active = infographicRatio === r.id;
                  const RatioIcon =
                    r.id === "vertical"
                      ? RectangleVertical
                      : r.id === "square"
                        ? SquareIcon
                        : RectangleHorizontal;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => setInfographicRatio(r.id)}
                      className={`h-9 px-2 rounded-lg border text-[11px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                        active
                          ? "border-[var(--bricks-accent)] bg-[var(--bricks-accent)]/15 text-foreground"
                          : "border-border bg-card text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <RatioIcon className="w-3.5 h-3.5 text-[var(--bricks-accent)] shrink-0" />
                      <span>{r.label}</span>
                      <span className="font-mono text-[10px] opacity-75">
                        {r.ratioLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-foreground inline-flex items-center gap-1.5">
                <TypeIcon className="w-3.5 h-3.5 text-[var(--bricks-accent)]" />
                <span>Alternative Typography</span>
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {INFOGRAPHIC_TYPOGRAPHY_LIST.map((tp) => {
                  const active = infographicTypography === tp.id;
                  return (
                    <button
                      key={tp.id}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => setInfographicTypography(tp.id)}
                      className={`px-2.5 py-2 rounded-lg border text-left transition-colors flex items-center gap-2 ${
                        active
                          ? "border-[var(--bricks-accent)] bg-[var(--bricks-accent)]/15 text-foreground"
                          : "border-border bg-card text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <span
                        className="text-base font-bold leading-none text-[var(--bricks-accent)] shrink-0"
                        style={{ fontFamily: tp.displayFont }}
                      >
                        Aa
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[11px] font-semibold text-foreground truncate">
                          {tp.label}
                        </span>
                        <span className="block text-[10px] text-muted-foreground truncate">
                          {tp.pairingLabel}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-[11px] font-medium text-muted-foreground">
                Surface Theme
              </span>
              <div className="inline-flex items-center gap-1">
                {INFOGRAPHIC_THEME_LIST.map((th) => {
                  const active = infographicTheme === th.id;
                  return (
                    <button
                      key={th.id}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => setInfographicTheme(th.id)}
                      className={`h-7 px-2 rounded-md border text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors ${
                        active
                          ? "border-[var(--bricks-accent)] bg-card text-foreground"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-sm border border-white/20"
                        style={{ background: th.bg }}
                      />
                      <span>{th.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Editable Prompt Input */}
        <div className="space-y-1.5">
          <label
            htmlFor="output-suggestion-prompt"
            className="text-xs font-medium text-foreground"
          >
            Prompt for New {meta.label} Panel
          </label>
          <textarea
            id="output-suggestion-prompt"
            value={customPrompt}
            onChange={(e) => setCustomPrompt(e.target.value)}
            rows={3}
            dir="auto"
            placeholder={`Describe what this ${meta.label} panel should generate from your notebook…`}
            className="w-full rounded-xl border border-border bg-background p-3 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-[var(--bricks-accent)] resize-y leading-relaxed"
          />
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={isGenerating}
            onClick={onClose}
            className="h-9 px-3 rounded-xl border border-border bg-background hover:bg-secondary text-xs font-medium text-foreground disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!customPrompt.trim() || isGenerating}
            onClick={() =>
              void onCreateOutputPanel(
                format,
                customPrompt.trim(),
                isAudioFormat
                  ? {
                      voiceName,
                      secondVoiceName,
                      audioMode,
                      durationSeconds,
                    }
                  : undefined,
                isInfographicFormat
                  ? {
                      aspectRatio: infographicRatio,
                      typography: infographicTypography,
                      theme: infographicTheme,
                    }
                  : undefined
              )
            }
            className="h-9 px-4 rounded-xl bricks-gradient-bg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
          >
            {isGenerating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
            <span>
              {isGenerating
                ? `Creating ${meta.label}…`
                : `Create ${meta.label} Panel`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
