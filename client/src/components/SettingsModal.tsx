import { useEffect, useRef, useState } from "react";
import {
  ACCENT_PRESETS,
  DEFAULT_PREFS,
  EDITOR_FONT_SIZES,
  TTS_VOICE_OPTIONS,
  type BricksPrefs,
  type CustomSlashPrompt,
  type TtsVoiceName,
} from "@/lib/bricksPrefs";
import { synthesizeTtsApi } from "@/lib/brixxApi";
import { useTheme } from "./ThemeProvider";
import {
  ArrowLeftRight,
  Check,
  Loader2,
  Moon,
  Palette,
  Play,
  Plus,
  RotateCcw,
  Square,
  Sun,
  Trash2,
  Type,
  Volume2,
  X,
} from "lucide-react";

type SettingsTab = "appearance" | "editor" | "voice";

interface SettingsModalProps {
  open: boolean;
  prefs: BricksPrefs;
  onChangePrefs: (patch: Partial<BricksPrefs>) => void;
  onClose: () => void;
  onNotify?: (message: string) => void;
}

const SPEED_PRESETS = [0.8, 1.0, 1.2, 1.5] as const;

function normalizeSlashCommandName(raw: string): string {
  return raw
    .trim()
    .replace(/^\/+/, "")
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9_-]/g, "");
}

export function SettingsModal({
  open,
  prefs,
  onChangePrefs,
  onClose,
  onNotify,
}: SettingsModalProps) {
  const { theme, setTheme } = useTheme();
  const [activeTab, setActiveTab] = useState<SettingsTab>("appearance");

  // Custom slash prompt draft inputs
  const [newCmdName, setNewCmdName] = useState("");
  const [newCmdDesc, setNewCmdDesc] = useState("");

  // Voice preview playback state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [testingRole, setTestingRole] = useState<"host" | "guest" | null>(null);
  const [playingRole, setPlayingRole] = useState<"host" | "guest" | null>(null);
  const [voiceTestError, setVoiceTestError] = useState<string | null>(null);

  const stopPreviewAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setPlayingRole(null);
  };

  useEffect(() => {
    if (!open) {
      stopPreviewAudio();
      setVoiceTestError(null);
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        stopPreviewAudio();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      stopPreviewAudio();
    };
  }, [open, onClose]);

  // Keep live audio preview playback rate synced when speed slider changes
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = prefs.rate;
    }
  }, [prefs.rate]);

  if (!open) return null;

  const handleTestVoice = async (role: "host" | "guest", voice: TtsVoiceName) => {
    if (playingRole === role) {
      stopPreviewAudio();
      return;
    }

    stopPreviewAudio();
    setVoiceTestError(null);
    setTestingRole(role);

    try {
      const sampleText =
        role === "host"
          ? `Hi, I am ${voice}, your primary host voice for notebook summaries and podcasts.`
          : `And I am ${voice}, ready to join as your second host for two-speaker discussions.`;
      const res = await synthesizeTtsApi({
        text: sampleText,
        voiceName: voice,
        speakerMode: "solo",
      });
      const url = `data:${res.mimeType};base64,${res.audioBase64}`;
      const audio = new Audio(url);
      audio.playbackRate = prefs.rate;
      audio.onended = () => {
        setPlayingRole(null);
        audioRef.current = null;
      };
      audio.onerror = () => {
        setPlayingRole(null);
        audioRef.current = null;
        setVoiceTestError("Could not play voice preview.");
      };
      audioRef.current = audio;
      await audio.play();
      setPlayingRole(role);
    } catch (err) {
      setVoiceTestError(err instanceof Error ? err.message : "Voice preview failed.");
    } finally {
      setTestingRole(null);
    }
  };

  const handleAddCustomPrompt = () => {
    const cleanCmd = normalizeSlashCommandName(newCmdName);
    const cleanDesc = newCmdDesc.trim();
    if (!cleanCmd || !cleanDesc) return;

    const existingIdx = prefs.customPrompts.findIndex(
      (p) => p.command.toLowerCase() === cleanCmd
    );
    const nextEntry: CustomSlashPrompt = {
      id:
        existingIdx >= 0
          ? prefs.customPrompts[existingIdx].id
          : `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      command: cleanCmd,
      description: cleanDesc,
      createdAt: new Date().toISOString(),
    };

    const nextList =
      existingIdx >= 0
        ? prefs.customPrompts.map((p, idx) => (idx === existingIdx ? nextEntry : p))
        : [nextEntry, ...prefs.customPrompts];

    onChangePrefs({ customPrompts: nextList.slice(0, 50) });
    setNewCmdName("");
    setNewCmdDesc("");
    onNotify?.(`Saved /${cleanCmd}`);
  };

  const handleDeleteCustomPrompt = (id: string) => {
    onChangePrefs({
      customPrompts: prefs.customPrompts.filter((p) => p.id !== id),
    });
  };

  const handleResetDefaults = () => {
    stopPreviewAudio();
    setVoiceTestError(null);
    setTheme("dark");
    onChangePrefs({
      c1: DEFAULT_PREFS.c1,
      c2: DEFAULT_PREFS.c2,
      voiceName: DEFAULT_PREFS.voiceName,
      secondVoiceName: DEFAULT_PREFS.secondVoiceName,
      rate: DEFAULT_PREFS.rate,
      fontSize: DEFAULT_PREFS.fontSize,
    });
    onNotify?.("Appearance, editor, and voice reset to defaults");
  };

  const normalizedDraftCmd = normalizeSlashCommandName(newCmdName);
  const canAddCmd = Boolean(normalizedDraftCmd && newCmdDesc.trim());

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      onClick={() => {
        stopPreviewAudio();
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Workspace Settings"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] rounded-2xl border border-border bg-card shadow-2xl max-h-[88dvh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 pt-4 pb-3 border-b border-border flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="font-display font-semibold text-base text-foreground">
              Settings
            </h3>
            <p className="text-xs text-muted-foreground">
              Theme, editor typography, slash commands, and podcast voices
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopPreviewAudio();
              onClose();
            }}
            aria-label="Close settings"
            className="h-8 w-8 inline-flex items-center justify-center rounded-full hover:bg-secondary text-muted-foreground hover:text-foreground shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Segmented Navigation Tabs */}
        <div className="px-5 pt-3 pb-2 shrink-0">
          <div
            role="tablist"
            aria-label="Settings sections"
            className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-background/70 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "appearance"}
              onClick={() => setActiveTab("appearance")}
              className={`h-8 px-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                activeTab === "appearance"
                  ? "bricks-gradient-bg shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Palette className="w-3.5 h-3.5 shrink-0" />
              <span>Appearance</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "editor"}
              onClick={() => setActiveTab("editor")}
              className={`h-8 px-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                activeTab === "editor"
                  ? "bricks-gradient-bg shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Type className="w-3.5 h-3.5 shrink-0" />
              <span>Editor</span>
              {prefs.customPrompts.length > 0 && (
                <span
                  className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded-full leading-none ${
                    activeTab === "editor"
                      ? "bg-white/20 text-white"
                      : "bg-secondary text-muted-foreground"
                  }`}
                >
                  {prefs.customPrompts.length}
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "voice"}
              onClick={() => setActiveTab("voice")}
              className={`h-8 px-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                activeTab === "voice"
                  ? "bricks-gradient-bg shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Volume2 className="w-3.5 h-3.5 shrink-0" />
              <span>Voice</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-3 space-y-5">
          {activeTab === "appearance" && (
            <>
              {/* Surface Mode */}
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-foreground">Surface Mode</div>
                  <div className="text-[11px] text-muted-foreground">
                    Switch workspace between dark and daylight surfaces
                  </div>
                </div>
                <div className="inline-flex items-center rounded-xl border border-border bg-background/70 p-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setTheme("dark")}
                    className={`h-7 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                      theme === "dark"
                        ? "bg-card text-foreground shadow-sm border border-border/80"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Moon className="w-3 h-3" />
                    <span>Dark</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTheme("light")}
                    className={`h-7 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                      theme === "light"
                        ? "bg-card text-foreground shadow-sm border border-border/80"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Sun className="w-3 h-3" />
                    <span>Light</span>
                  </button>
                </div>
              </div>

              <div className="border-t border-border/70 pt-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-foreground">Accent Palette</span>
                  <span className="text-[11px] text-muted-foreground font-mono uppercase tabular-nums">
                    {prefs.c1} → {prefs.c2}
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-2">
                  {ACCENT_PRESETS.map((preset) => {
                    const active =
                      prefs.c1.toLowerCase() === preset.c1.toLowerCase() &&
                      prefs.c2.toLowerCase() === preset.c2.toLowerCase();
                    return (
                      <button
                        key={preset.name}
                        type="button"
                        title={preset.name}
                        aria-label={preset.name}
                        onClick={() => onChangePrefs({ c1: preset.c1, c2: preset.c2 })}
                        style={{
                          background: `linear-gradient(135deg, ${preset.c1}, ${preset.c2})`,
                        }}
                        className={`h-9 rounded-xl inline-flex items-center justify-center transition-all ${
                          active
                            ? "ring-2 ring-foreground ring-offset-2 ring-offset-card scale-[1.03]"
                            : "opacity-85 hover:opacity-100"
                        }`}
                      >
                        {active && <Check className="w-4 h-4 text-white drop-shadow" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom 2-Stop Gradient */}
              <div className="border-t border-border/70 pt-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-foreground">
                    Custom Gradient Stops
                  </span>
                  <button
                    type="button"
                    onClick={() => onChangePrefs({ c1: prefs.c2, c2: prefs.c1 })}
                    className="h-7 px-2 rounded-lg border border-border bg-background hover:bg-secondary text-[11px] font-medium text-foreground inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <ArrowLeftRight className="w-3 h-3" />
                    <span>Swap</span>
                  </button>
                </div>

                {/* Live Gradient Preview Bar */}
                <div
                  className="h-10 rounded-xl px-3.5 flex items-center justify-between text-xs font-semibold text-white shadow-sm"
                  style={{
                    background: `linear-gradient(135deg, ${prefs.c1}, ${prefs.c2})`,
                  }}
                >
                  <span>Active Accent Preview</span>
                  <span className="font-mono text-[11px] opacity-90">BRICKS</span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background/60 px-3 py-2 cursor-pointer hover:border-foreground/30 transition-colors">
                    <div className="min-w-0">
                      <span className="text-[11px] text-muted-foreground block">Start</span>
                      <span className="text-xs font-mono uppercase text-foreground tabular-nums">
                        {prefs.c1}
                      </span>
                    </div>
                    <input
                      type="color"
                      aria-label="Gradient start color"
                      value={prefs.c1}
                      onChange={(e) => onChangePrefs({ c1: e.target.value })}
                      className="w-8 h-8 rounded-lg bg-transparent border-0 cursor-pointer p-0 shrink-0"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background/60 px-3 py-2 cursor-pointer hover:border-foreground/30 transition-colors">
                    <div className="min-w-0">
                      <span className="text-[11px] text-muted-foreground block">End</span>
                      <span className="text-xs font-mono uppercase text-foreground tabular-nums">
                        {prefs.c2}
                      </span>
                    </div>
                    <input
                      type="color"
                      aria-label="Gradient end color"
                      value={prefs.c2}
                      onChange={(e) => onChangePrefs({ c2: e.target.value })}
                      className="w-8 h-8 rounded-lg bg-transparent border-0 cursor-pointer p-0 shrink-0"
                    />
                  </label>
                </div>
              </div>
            </>
          )}

          {activeTab === "editor" && (
            <>
              {/* Editor Font Size */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-medium text-foreground">Editor Text Size</div>
                    <div className="text-[11px] text-muted-foreground">
                      Applies immediately to all panel note editors
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[var(--bricks-accent)] font-mono tabular-nums">
                    {prefs.fontSize}px
                  </span>
                </div>

                <div className="grid grid-cols-5 gap-1.5">
                  {EDITOR_FONT_SIZES.map((sz) => {
                    const active = prefs.fontSize === sz;
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => onChangePrefs({ fontSize: sz })}
                        className={`h-8 rounded-lg border text-xs font-medium tabular-nums transition-colors ${
                          active
                            ? "border-[var(--bricks-accent)] bg-[var(--bricks-accent)]/15 text-foreground font-semibold"
                            : "border-border bg-background text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {sz}px
                      </button>
                    );
                  })}
                </div>

                <div className="rounded-xl border border-border bg-background/60 px-3.5 py-2.5">
                  <div className="editor-sized-text text-foreground" dir="auto">
                    Sample note line — type /proofread or highlight text to edit cleanly.
                  </div>
                </div>
              </div>

              {/* Saved Custom Slash Prompts */}
              <div className="border-t border-border/70 pt-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-medium text-foreground">
                      Saved Slash Prompts
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Trigger with <span className="font-mono text-foreground">/command</span>{" "}
                      or save directly via <span className="font-mono text-foreground">/create:</span>
                    </div>
                  </div>
                  {prefs.customPrompts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onChangePrefs({ customPrompts: [] });
                        onNotify?.("Cleared custom slash prompts");
                      }}
                      className="text-[11px] text-muted-foreground hover:text-destructive whitespace-nowrap"
                    >
                      Clear all
                    </button>
                  )}
                </div>

                {/* Add Slash Command Inline */}
                <div className="rounded-xl border border-border bg-background/60 p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-mono text-muted-foreground">
                        /
                      </span>
                      <input
                        type="text"
                        value={newCmdName}
                        onChange={(e) => setNewCmdName(e.target.value)}
                        placeholder="command-name"
                        aria-label="Slash command name"
                        className="w-full h-8 pl-5 pr-2.5 rounded-lg border border-border bg-card text-xs font-mono text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-[var(--bricks-accent)]"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={!canAddCmd}
                      onClick={handleAddCustomPrompt}
                      className="h-8 px-3 rounded-lg bricks-gradient-bg text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Save</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    value={newCmdDesc}
                    dir="auto"
                    onChange={(e) => setNewCmdDesc(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && canAddCmd) {
                        e.preventDefault();
                        handleAddCustomPrompt();
                      }
                    }}
                    placeholder="Instruction, e.g. Rewrite as 3 concise executive bullet points"
                    aria-label="Slash command instruction"
                    className="w-full h-8 px-2.5 rounded-lg border border-border bg-card text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-[var(--bricks-accent)]"
                  />
                </div>

                {/* Existing Prompts List */}
                {prefs.customPrompts.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border px-3 py-3 text-center text-xs text-muted-foreground">
                    No saved slash prompts yet. Add one above or type{" "}
                    <span className="font-mono text-foreground">/create:</span> in any editor.
                  </div>
                ) : (
                  <div className="divide-y divide-border rounded-xl border border-border bg-background/50 overflow-hidden">
                    {prefs.customPrompts.map((cp) => (
                      <div
                        key={cp.id}
                        className="px-3 py-2 flex items-start justify-between gap-2.5 hover:bg-secondary/35 transition-colors"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-xs font-mono font-semibold text-[var(--bricks-accent)]">
                            /{cp.command}
                          </div>
                          <p className="text-xs text-muted-foreground leading-snug" dir="auto">
                            {cp.description}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomPrompt(cp.id)}
                          aria-label={`Delete /${cp.command}`}
                          className="h-7 w-7 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {activeTab === "voice" && (
            <>
              {voiceTestError && (
                <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {voiceTestError}
                </div>
              )}

              {/* Primary Host Voice */}
              <div className="space-y-1.5">
                <label
                  htmlFor="settings-host-voice"
                  className="text-xs font-medium text-foreground block"
                >
                  Default Host Voice
                </label>
                <div className="flex items-center gap-2">
                  <select
                    id="settings-host-voice"
                    value={prefs.voiceName}
                    onChange={(e) =>
                      onChangePrefs({
                        voiceName: e.target.value as TtsVoiceName,
                      })
                    }
                    className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-background text-foreground border border-border text-xs focus:outline-none focus:border-[var(--bricks-accent)]"
                  >
                    {TTS_VOICE_OPTIONS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label} · {v.persona}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={testingRole !== null}
                    onClick={() => void handleTestVoice("host", prefs.voiceName)}
                    className="h-9 px-3 rounded-xl border border-border bg-background hover:bg-secondary text-xs font-medium text-foreground inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    {testingRole === "host" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--bricks-accent)]" />
                    ) : playingRole === "host" ? (
                      <Square className="w-3.5 h-3.5 fill-current text-[var(--bricks-accent)]" />
                    ) : (
                      <Play className="w-3.5 h-3.5 text-[var(--bricks-accent)]" />
                    )}
                    <span>{playingRole === "host" ? "Stop" : "Test"}</span>
                  </button>
                </div>
              </div>

              {/* Guest Voice (Two-Host Podcast Default) */}
              <div className="space-y-1.5">
                <label
                  htmlFor="settings-guest-voice"
                  className="text-xs font-medium text-foreground block"
                >
                  Default Guest Voice (Two-Host Podcast)
                </label>
                <div className="flex items-center gap-2">
                  <select
                    id="settings-guest-voice"
                    value={prefs.secondVoiceName}
                    onChange={(e) =>
                      onChangePrefs({
                        secondVoiceName: e.target.value as TtsVoiceName,
                      })
                    }
                    className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-background text-foreground border border-border text-xs focus:outline-none focus:border-[var(--bricks-accent)]"
                  >
                    {TTS_VOICE_OPTIONS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label} · {v.persona}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={testingRole !== null}
                    onClick={() => void handleTestVoice("guest", prefs.secondVoiceName)}
                    className="h-9 px-3 rounded-xl border border-border bg-background hover:bg-secondary text-xs font-medium text-foreground inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    {testingRole === "guest" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--bricks-accent)]" />
                    ) : playingRole === "guest" ? (
                      <Square className="w-3.5 h-3.5 fill-current text-[var(--bricks-accent)]" />
                    ) : (
                      <Play className="w-3.5 h-3.5 text-[var(--bricks-accent)]" />
                    )}
                    <span>{playingRole === "guest" ? "Stop" : "Test"}</span>
                  </button>
                </div>
                {prefs.voiceName === prefs.secondVoiceName && (
                  <p className="text-[11px] text-amber-500">
                    Tip: Choose a different guest voice so two-host podcasts sound distinct.
                  </p>
                )}
              </div>

              {/* Playback Speed */}
              <div className="border-t border-border/70 pt-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-foreground">Playback Speed</span>
                  <strong className="text-[var(--bricks-accent)] font-mono tabular-nums">
                    {prefs.rate.toFixed(1)}x
                  </strong>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {SPEED_PRESETS.map((spd) => {
                    const active = Math.abs(prefs.rate - spd) < 0.05;
                    return (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => onChangePrefs({ rate: spd })}
                        className={`h-8 rounded-lg border text-xs font-medium tabular-nums transition-colors ${
                          active
                            ? "border-[var(--bricks-accent)] bg-[var(--bricks-accent)]/15 text-foreground font-semibold"
                            : "border-border bg-background text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {spd.toFixed(1)}x
                      </button>
                    );
                  })}
                </div>
                <input
                  type="range"
                  aria-label="Audio playback speed"
                  min="0.5"
                  max="2.0"
                  step="0.1"
                  value={prefs.rate}
                  onChange={(e) => onChangePrefs({ rate: parseFloat(e.target.value) })}
                  className="w-full accent-[var(--bricks-accent)]"
                />
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-border bg-card flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="h-9 px-3 rounded-xl border border-border bg-background hover:bg-secondary text-xs font-medium text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>
          <button
            type="button"
            onClick={() => {
              stopPreviewAudio();
              onClose();
            }}
            className="h-9 px-5 rounded-xl bricks-gradient-bg font-semibold text-xs hover:opacity-95 transition-opacity whitespace-nowrap"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
