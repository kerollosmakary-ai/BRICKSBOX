export interface ToolbarMacro {
  id: string;
  label: string;
  kind: "insert" | "ai";
  content: string;
}

export type BuiltinToolId =
  | "copy"
  | "paste"
  | "undo"
  | "redo"
  | "size"
  | "bold"
  | "italic"
  | "underline"
  | "save"
  | "share";

export const ALL_BUILTIN_TOOLS: Array<{ id: BuiltinToolId; label: string }> = [
  { id: "copy", label: "Copy" },
  { id: "paste", label: "Paste" },
  { id: "undo", label: "Undo" },
  { id: "redo", label: "Redo" },
  { id: "size", label: "Text Size (TT)" },
  { id: "bold", label: "Bold" },
  { id: "italic", label: "Italic" },
  { id: "underline", label: "Underline" },
  { id: "save", label: "Save" },
  { id: "share", label: "Share" },
];

export const DEFAULT_MACROS: ToolbarMacro[] = [
  {
    id: "macro-polish",
    label: "Polish",
    kind: "ai",
    content: "Fix spelling, grammar, and polish clarity while keeping my exact meaning.",
  },
  {
    id: "macro-bullets",
    label: "Bullets",
    kind: "ai",
    content: "Organize this into clear, concise bullet points.",
  },
  {
    id: "macro-divider",
    label: "---",
    kind: "insert",
    content: "\n\n---\n\n",
  },
];

export interface CustomSlashPrompt {
  id: string;
  command: string;
  description: string;
  createdAt: string;
}

export interface BricksPrefs {
  c1: string;
  c2: string;
  voiceName: "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";
  secondVoiceName: "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";
  rate: number;
  fontSize: number;
  macros: ToolbarMacro[];
  hiddenTools: BuiltinToolId[];
  customPrompts: CustomSlashPrompt[];
}

export const ACCENT_PRESETS: Array<{ name: string; c1: string; c2: string }> = [
  { name: "Coral Sunset", c1: "#ff5e7e", c2: "#ff9966" },
  { name: "Emerald Mint", c1: "#10b981", c2: "#06b6d4" },
  { name: "Orchid Berry", c1: "#c026d3", c2: "#fb7185" },
  { name: "Solar Amber", c1: "#f59e0b", c2: "#ef4444" },
  { name: "Prism Violet", c1: "#8b5cf6", c2: "#ec4899" },
  { name: "Tropical Lime", c1: "#84cc16", c2: "#14b8a6" },
];

export const TTS_VOICES = ["Kore", "Puck", "Charon", "Fenrir", "Zephyr"] as const;
export type TtsVoiceName = (typeof TTS_VOICES)[number];

export const TTS_VOICE_OPTIONS: Array<{
  id: TtsVoiceName;
  label: string;
  persona: string;
}> = [
  { id: "Kore", label: "Kore", persona: "Warm & Clear" },
  { id: "Puck", label: "Puck", persona: "Bright & Energetic" },
  { id: "Charon", label: "Charon", persona: "Deep & Calm" },
  { id: "Fenrir", label: "Fenrir", persona: "Bold & Expressive" },
  { id: "Zephyr", label: "Zephyr", persona: "Smooth & Narrative" },
];
export const EDITOR_FONT_SIZES = [14, 15, 17, 20, 23] as const;

export function cycleFontSize(current: number): number {
  const idx = EDITOR_FONT_SIZES.indexOf(current as (typeof EDITOR_FONT_SIZES)[number]);
  if (idx === -1) return EDITOR_FONT_SIZES[2];
  return EDITOR_FONT_SIZES[(idx + 1) % EDITOR_FONT_SIZES.length];
}

const PREFS_KEY = "bricks_v1_prefs";

export const DEFAULT_PREFS: BricksPrefs = {
  c1: "#ff5e7e",
  c2: "#ff9966",
  voiceName: "Kore",
  secondVoiceName: "Puck",
  rate: 1.0,
  fontSize: 15,
  macros: DEFAULT_MACROS,
  hiddenTools: [],
  customPrompts: [],
};

export function loadBricksPrefs(): BricksPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw);
    const validToolIds = new Set(ALL_BUILTIN_TOOLS.map((t) => t.id));
    const macros: ToolbarMacro[] = Array.isArray(parsed.macros)
      ? parsed.macros
          .filter(
            (m: unknown): m is ToolbarMacro =>
              Boolean(m) &&
              typeof m === "object" &&
              typeof (m as ToolbarMacro).id === "string" &&
              typeof (m as ToolbarMacro).label === "string" &&
              ((m as ToolbarMacro).kind === "insert" || (m as ToolbarMacro).kind === "ai") &&
              typeof (m as ToolbarMacro).content === "string"
          )
          .slice(0, 30)
      : DEFAULT_MACROS;
    const hiddenTools: BuiltinToolId[] = Array.isArray(parsed.hiddenTools)
      ? parsed.hiddenTools.filter((id: unknown): id is BuiltinToolId =>
          validToolIds.has(id as BuiltinToolId)
        )
      : [];
    const customPrompts: CustomSlashPrompt[] = Array.isArray(parsed.customPrompts)
      ? parsed.customPrompts
          .filter(
            (p: unknown): p is CustomSlashPrompt =>
              Boolean(p) &&
              typeof p === "object" &&
              typeof (p as CustomSlashPrompt).id === "string" &&
              typeof (p as CustomSlashPrompt).command === "string" &&
              typeof (p as CustomSlashPrompt).description === "string"
          )
          .slice(0, 50)
      : [];
    const primaryVoice: TtsVoiceName = TTS_VOICES.includes(parsed.voiceName)
      ? parsed.voiceName
      : "Kore";
    const fallbackSecond: TtsVoiceName = primaryVoice === "Puck" ? "Kore" : "Puck";
    const secondVoiceName: TtsVoiceName = TTS_VOICES.includes(parsed.secondVoiceName)
      ? parsed.secondVoiceName
      : fallbackSecond;
    return {
      c1: typeof parsed.c1 === "string" ? parsed.c1 : DEFAULT_PREFS.c1,
      c2: typeof parsed.c2 === "string" ? parsed.c2 : DEFAULT_PREFS.c2,
      voiceName: primaryVoice,
      secondVoiceName,
      rate: typeof parsed.rate === "number" ? parsed.rate : 1.0,
      fontSize: typeof parsed.fontSize === "number" ? parsed.fontSize : 15,
      macros,
      hiddenTools,
      customPrompts,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function applyBricksPrefs(prefs: BricksPrefs): void {
  const root = document.documentElement;
  root.style.setProperty("--bricks-accent", prefs.c1);
  root.style.setProperty("--bricks-accent-2", prefs.c2);
  root.style.setProperty("--editor-size", `${prefs.fontSize}px`);
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

export function formatRelativeTime(isoDate: string): string {
  const ts = new Date(isoDate).getTime();
  if (isNaN(ts)) return "";
  const mins = Math.floor((Date.now() - ts) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}
