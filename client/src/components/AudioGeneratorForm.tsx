import { useState, useRef, useEffect } from "react";
import { useGenerateAudio, usePreviewVoice } from "@/hooks/use-audio";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import {
  Sparkles, Loader2, Play, Square, X, Volume2,
  Upload, Link, Trash2, RotateCcw, Globe2, Mic2, FileText,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { AudioPlayer } from "./AudioPlayer";
import { useToast } from "@/hooks/use-toast";

export interface DialectVoice {
  voiceName: string;
  label: string;
  gender: "female" | "male" | "child-female" | "child-male";
}

export interface Dialect {
  code: string;
  name: string;
  flag: string;
  language: string;
  female: { voiceName: string; label: string };
  male:   { voiceName: string; label: string };
  voices?: DialectVoice[];
}

export const DIALECTS: Dialect[] = [
  {
    code: "ar-EG", name: "Egyptian Arabic", flag: "🇪🇬", language: "ar-EG",
    female: { voiceName: "ar-EG-SalmaNeural",  label: "Salma"  },
    male:   { voiceName: "ar-EG-ShakirNeural", label: "Shakir" },
    voices: [
      { voiceName: "ar-EG-SalmaNeural",          label: "Salma · Female",    gender: "female"       },
      { voiceName: "ar-EG-SalmaNeural-Nour",     label: "Nour · Female 2",   gender: "female"       },
      { voiceName: "ar-EG-SalmaNeural-Hana",     label: "Hana · Female 3",   gender: "female"       },
      { voiceName: "ar-EG-ShakirNeural",         label: "Shakir · Male",     gender: "male"         },
      { voiceName: "ar-EG-ShakirNeural-Omar",    label: "Omar · Male 2",     gender: "male"         },
      { voiceName: "ar-EG-ShakirNeural-Youssef", label: "Youssef · Male 3",  gender: "male"         },
      { voiceName: "ar-EG-SalmaNeural-Layla",    label: "Layla · Child",     gender: "child-female" },
      { voiceName: "ar-EG-ShakirNeural-Adam",    label: "Adam · Child",      gender: "child-male"   },
    ],
  },
  { code: "ar-SA", name: "Saudi Arabic",       flag: "🇸🇦", language: "ar-SA", female: { voiceName: "ar-SA-ZariyahNeural",  label: "Zariyah"  }, male: { voiceName: "ar-SA-HamedNeural",    label: "Hamed"    } },
  { code: "ar-AE", name: "UAE Arabic",         flag: "🇦🇪", language: "ar-AE", female: { voiceName: "ar-AE-FatimaNeural",   label: "Fatima"   }, male: { voiceName: "ar-AE-HamdanNeural",   label: "Hamdan"   } },
  { code: "ar-KW", name: "Kuwaiti Arabic",     flag: "🇰🇼", language: "ar-KW", female: { voiceName: "ar-KW-NouraNeural",    label: "Noura"    }, male: { voiceName: "ar-KW-FahedNeural",    label: "Fahed"    } },
  { code: "ar-SY", name: "Levantine Arabic",   flag: "🇸🇾", language: "ar-SY", female: { voiceName: "ar-SY-AmanyNeural",   label: "Amany"    }, male: { voiceName: "ar-SY-LaithNeural",    label: "Laith"    } },
  { code: "ar-BH", name: "Bahraini Arabic",    flag: "🇧🇭", language: "ar-BH", female: { voiceName: "ar-BH-LailaNeural",   label: "Laila"    }, male: { voiceName: "ar-BH-AliNeural",      label: "Ali"      } },
  { code: "ar-IQ", name: "Iraqi Arabic",       flag: "🇮🇶", language: "ar-IQ", female: { voiceName: "ar-IQ-RanaNeural",    label: "Rana"     }, male: { voiceName: "ar-IQ-BasselNeural",   label: "Bassel"   } },
  { code: "ar-JO", name: "Jordanian Arabic",   flag: "🇯🇴", language: "ar-JO", female: { voiceName: "ar-JO-SanaNeural",    label: "Sana"     }, male: { voiceName: "ar-JO-TaimNeural",     label: "Taim"     } },
  { code: "ar-LB", name: "Lebanese Arabic",    flag: "🇱🇧", language: "ar-LB", female: { voiceName: "ar-LB-LaylaNeural",   label: "Layla"    }, male: { voiceName: "ar-LB-RamiNeural",     label: "Rami"     } },
  { code: "ar-LY", name: "Libyan Arabic",      flag: "🇱🇾", language: "ar-LY", female: { voiceName: "ar-LY-ImanNeural",    label: "Iman"     }, male: { voiceName: "ar-LY-OmarNeural",     label: "Omar"     } },
  { code: "ar-MA", name: "Moroccan Arabic",    flag: "🇲🇦", language: "ar-MA", female: { voiceName: "ar-MA-MounaNeural",   label: "Mouna"    }, male: { voiceName: "ar-MA-JamalNeural",    label: "Jamal"    } },
  { code: "ar-OM", name: "Omani Arabic",       flag: "🇴🇲", language: "ar-OM", female: { voiceName: "ar-OM-AyshaNeural",   label: "Aysha"    }, male: { voiceName: "ar-OM-AbdullahNeural", label: "Abdullah" } },
  { code: "ar-QA", name: "Qatari Arabic",      flag: "🇶🇦", language: "ar-QA", female: { voiceName: "ar-QA-AmalNeural",    label: "Amal"     }, male: { voiceName: "ar-QA-MoazNeural",     label: "Moaz"     } },
  { code: "ar-TN", name: "Tunisian Arabic",    flag: "🇹🇳", language: "ar-TN", female: { voiceName: "ar-TN-ReemNeural",    label: "Reem"     }, male: { voiceName: "ar-TN-HediNeural",     label: "Hedi"     } },
  { code: "ar-YE", name: "Yemeni Arabic",      flag: "🇾🇪", language: "ar-YE", female: { voiceName: "ar-YE-MaryamNeural",  label: "Maryam"   }, male: { voiceName: "ar-YE-SalehNeural",    label: "Saleh"    } },
  { code: "en",    name: "English (US)",        flag: "🇺🇸", language: "en",    female: { voiceName: "en-US-JennyNeural",   label: "Jenny"    }, male: { voiceName: "en-US-GuyNeural",      label: "Guy"      } },
];

/** All voices for a given dialect as a flat list */
function getVoices(dialect: Dialect): DialectVoice[] {
  if (dialect.voices && dialect.voices.length > 0) return dialect.voices;
  return [
    { voiceName: dialect.female.voiceName, label: `${dialect.female.label} · Female`, gender: "female" },
    { voiceName: dialect.male.voiceName,   label: `${dialect.male.label} · Male`,     gender: "male"   },
  ];
}

function isChildVoice(gender: DialectVoice["gender"]): boolean {
  return gender === "child-female" || gender === "child-male";
}

const STEPS = [
  { key: "starting",        label: "Starting"        },
  { key: "loading_model",   label: "Loading model"   },
  { key: "analyzing_voice", label: "Analyzing voice" },
  { key: "synthesizing",    label: "Synthesizing"    },
  { key: "finalizing",      label: "Finalizing"      },
  { key: "saving",          label: "Saving"          },
  { key: "done",            label: "Complete"        },
];

function estimateSeconds(text: string, isEdgeTts: boolean): number {
  if (isEdgeTts) return 3;
  const chars = text.trim().length;
  if (chars < 40)  return 20;
  if (chars < 100) return 40;
  if (chars < 200) return 70;
  return Math.round(20 + chars * 0.45);
}

function formatSeconds(s: number): string {
  if (s <= 0) return isFinite(s) ? "almost done…" : "—";
  if (s < 60) return `~${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `~${m}m ${rem}s` : `~${m}m`;
}

const LS_DIALECT_KEY = "tts_last_dialect";
const LS_VOICE_KEY   = "tts_last_voice";

function readStoredDialect(): string {
  try {
    const stored = localStorage.getItem(LS_DIALECT_KEY);
    if (stored && DIALECTS.some((d) => d.code === stored)) return stored;
  } catch {}
  return "ar-EG";
}

function readStoredVoice(dialectCode: string): string {
  const dialect = DIALECTS.find((d) => d.code === dialectCode) ?? DIALECTS[0];
  try {
    const stored = localStorage.getItem(LS_VOICE_KEY);
    const voices = getVoices(dialect);
    if (stored && voices.some((v) => v.voiceName === stored)) return stored;
  } catch {}
  return dialect.female.voiceName;
}

interface AudioGeneratorFormProps {
  onGenerated?: () => void;
}

export function AudioGeneratorForm({ onGenerated }: AudioGeneratorFormProps = {}) {
  const [text, setText] = useState("");
  const [dialectCode, setDialectCode] = useState<string>(readStoredDialect);
  const [selectedVoiceName, setSelectedVoiceName] = useState<string>(() =>
    readStoredVoice(readStoredDialect())
  );
  const [elapsed, setElapsed] = useState(0);
  const elapsedIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Source content state
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [isFetchingSource, setIsFetchingSource] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // AI refine state
  const [creativePrompt, setCreativePrompt] = useState("");
  const [isRefining, setIsRefining] = useState(false);
  const [originalText, setOriginalText] = useState<string | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { toast } = useToast();

  const dialect = DIALECTS.find((d) => d.code === dialectCode) ?? DIALECTS[0];
  const isArabic = dialectCode !== "en";
  const voices = getVoices(dialect);
  const selectedVoice = voices.find((v) => v.voiceName === selectedVoiceName) ?? voices[0];

  // Persist dialect; when it changes, reset voice to female of new dialect
  useEffect(() => {
    try { localStorage.setItem(LS_DIALECT_KEY, dialectCode); } catch {}
  }, [dialectCode]);

  useEffect(() => {
    try { localStorage.setItem(LS_VOICE_KEY, selectedVoiceName); } catch {}
  }, [selectedVoiceName]);

  function handleDialectChange(code: string) {
    setDialectCode(code);
    const newDialect = DIALECTS.find((d) => d.code === code) ?? DIALECTS[0];
    setSelectedVoiceName(getVoices(newDialect)[0].voiceName);
  }

  const { generate, isPending, progress, displayPct, lastGenerated, clearLastGenerated } = useGenerateAudio();
  const { preview, isPreviewing } = usePreviewVoice();
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (isPending) {
      setElapsed(0);
      elapsedIntervalRef.current = setInterval(() => setElapsed((p) => p + 1), 1000);
    } else {
      if (elapsedIntervalRef.current) { clearInterval(elapsedIntervalRef.current); elapsedIntervalRef.current = null; }
    }
    return () => { if (elapsedIntervalRef.current) clearInterval(elapsedIntervalRef.current); };
  }, [isPending]);

  useEffect(() => {
    if (lastGenerated) {
      if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = setTimeout(() => { clearLastGenerated(); dismissTimerRef.current = null; }, 10000);
      onGenerated?.();
    }
    return () => { if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current); };
  }, [lastGenerated, clearLastGenerated, onGenerated]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    clearLastGenerated();
    void generate(
      { text: text.trim(), language: dialect.language, voiceName: selectedVoice.voiceName },
      { onSuccess: () => setText("") }
    ).catch(() => {});
  };

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setIsFetchingSource(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/source/extract-file", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) { toast({ title: "Extract failed", description: data.message, variant: "destructive" }); return; }
      setText(data.text);
      toast({ title: "Text extracted", description: file.name });
    } catch {
      toast({ title: "Error", description: "Failed to read file", variant: "destructive" });
    } finally {
      setIsFetchingSource(false);
    }
  }

  async function handleFetchUrl() {
    if (!urlInput.trim()) return;
    setIsFetchingSource(true);
    try {
      const res = await fetch("/api/source/fetch-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: urlInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) { toast({ title: "Fetch failed", description: data.message, variant: "destructive" }); return; }
      setText(data.text);
      setShowUrlInput(false);
      setUrlInput("");
      toast({ title: "Content fetched" });
    } catch {
      toast({ title: "Error", description: "Could not reach the server", variant: "destructive" });
    } finally {
      setIsFetchingSource(false);
    }
  }

  async function handleRefine() {
    if (!text.trim()) return;
    setIsRefining(true);
    try {
      const body: { text: string; prompt?: string; language?: string } = { text: text.trim(), language: dialect.language };
      if (creativePrompt.trim()) body.prompt = creativePrompt.trim();
      const res = await fetch("/api/ai/refine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) { toast({ title: "Refine failed", description: data.message, variant: "destructive" }); return; }
      setOriginalText(text);
      setText(data.refined);
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
      undoTimerRef.current = setTimeout(() => { setOriginalText(null); undoTimerRef.current = null; }, 8000);
      toast({ title: "Text refined with AI" });
    } catch {
      toast({ title: "Error", description: "Could not reach the server", variant: "destructive" });
    } finally {
      setIsRefining(false);
    }
  }

  function handleUndo() {
    if (originalText !== null) {
      setText(originalText);
      setOriginalText(null);
      if (undoTimerRef.current) { clearTimeout(undoTimerRef.current); undoTimerRef.current = null; }
    }
  }

  function handleClear() {
    setText("");
    setOriginalText(null);
    if (undoTimerRef.current) { clearTimeout(undoTimerRef.current); undoTimerRef.current = null; }
    setShowUrlInput(false);
    setUrlInput("");
  }

  const estSeconds = estimateSeconds(text, true);
  const remaining = Math.max(0, estSeconds - elapsed);
  const stepLabel = progress ? (STEPS.find((s) => s.key === progress.step)?.label ?? progress.step) : "";

  return (
    <motion.div
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="glass-card rounded-2xl p-3.5 sm:p-4 md:p-5 flex flex-col h-full min-h-0 overflow-hidden shadow-sm"
    >
      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".txt,.pdf"
        data-testid="input-source-file"
        className="hidden"
        onChange={handleFileSelected}
      />

      <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col gap-3 justify-between overflow-hidden">
        {/* ── Top Bar: Dialect & Voice Pickers ── */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 shrink-0">
          {/* Dialect */}
          <div className="flex flex-col gap-1">
            <Label className="text-xs font-medium flex items-center gap-1.5 text-foreground/90">
              <Globe2 className="w-3.5 h-3.5 text-primary" />
              Dialect
            </Label>
            <Select value={dialectCode} onValueChange={handleDialectChange}>
              <SelectTrigger
                data-testid="select-dialect"
                className="h-9 rounded-xl bg-background/40 border-border/50 px-2.5 text-xs sm:text-sm"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DIALECTS.map((d) => (
                  <SelectItem key={d.code} value={d.code}>
                    <span className="flex items-center gap-2">
                      <span>{d.flag}</span>
                      <span>{d.name}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Voice */}
          <div className="flex flex-col gap-1">
            <Label className="text-xs font-medium flex items-center gap-1.5 text-foreground/90">
              <Mic2 className="w-3.5 h-3.5 text-primary" />
              Voice
            </Label>
            <div className="flex gap-1.5">
              <Select value={selectedVoiceName} onValueChange={setSelectedVoiceName}>
                <SelectTrigger
                  data-testid="select-voice"
                  className="h-9 flex-1 rounded-xl bg-background/40 border-border/50 px-2.5 text-xs sm:text-sm"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {voices.map((v) => (
                    <SelectItem key={v.voiceName} value={v.voiceName}>
                      <span className="flex items-center gap-2">
                        <span>{v.label}</span>
                        {isChildVoice(v.gender) && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 font-medium leading-none">
                            pitch-synth
                          </span>
                        )}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="outline"
                data-testid="button-preview-voice"
                onClick={() => preview(selectedVoice.voiceName)}
                disabled={isPending}
                className="h-9 px-3 rounded-xl shrink-0 border-primary/30 text-primary hover:bg-primary/8 hover:text-primary text-xs"
                title="Preview voice"
              >
                {isPreviewing
                  ? <><Square className="w-3 h-3 mr-1 fill-current" />Stop</>
                  : <><Play  className="w-3 h-3 mr-1 fill-current" />Play</>
                }
              </Button>
            </div>
          </div>
        </div>

        {/* Status Line */}
        <div className="shrink-0 flex items-center justify-between text-[11px] text-primary/80 bg-primary/8 border border-primary/15 rounded-lg px-2.5 py-1">
          <span>✅ {dialect.name} · {selectedVoice.label.split(" · ")[0]}</span>
          {text.trim().length > 0 && !isPending && (
            <span data-testid="text-time-estimate" className="text-muted-foreground">
              Est: {formatSeconds(estSeconds)}
            </span>
          )}
        </div>

        {/* ── Main Textarea Area (Flex-1) ── */}
        <div className="flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden">
          {/* Label row + source action buttons */}
          <div className="flex items-center justify-between gap-2 shrink-0">
            <Label className="text-xs font-medium flex items-center gap-1.5 text-foreground/90 shrink-0">
              <FileText className="w-3.5 h-3.5 text-primary" />
              Script & Text
            </Label>
            <div className="flex items-center gap-1">
              {/* Upload */}
              <button
                type="button"
                data-testid="button-source-upload"
                onClick={() => fileInputRef.current?.click()}
                disabled={isFetchingSource || isPending}
                title="Upload .txt or .pdf"
                className="h-7 px-2 inline-flex items-center gap-1 text-[11px] font-medium rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors disabled:opacity-40"
              >
                {isFetchingSource
                  ? <Loader2 className="w-3 h-3 animate-spin" />
                  : <Upload className="w-3 h-3" />
                }
                <span>Upload</span>
              </button>
              {/* URL */}
              <button
                type="button"
                data-testid="button-source-website"
                onClick={() => setShowUrlInput((v) => !v)}
                disabled={isFetchingSource || isPending}
                title="Fetch from URL"
                className={[
                  "h-7 px-2 inline-flex items-center gap-1 text-[11px] font-medium rounded-lg transition-colors disabled:opacity-40",
                  showUrlInput
                    ? "bg-primary/15 text-primary"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
                ].join(" ")}
              >
                <Globe2 className="w-3 h-3" />
                <span>URL</span>
              </button>
              {/* Clear */}
              <button
                type="button"
                data-testid="button-source-clear"
                onClick={handleClear}
                disabled={isPending || (!text && !urlInput)}
                title="Clear text"
                className="h-7 px-2 inline-flex items-center gap-1 text-[11px] font-medium rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-40"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear</span>
              </button>
            </div>
          </div>

          {/* URL input panel */}
          <AnimatePresence>
            {showUrlInput && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2, ease: "easeInOut" }}
                className="overflow-hidden shrink-0"
              >
                <div className="flex gap-1.5 bg-muted/40 border border-border/50 rounded-xl px-2.5 py-1.5">
                  <Link className="w-3.5 h-3.5 text-muted-foreground mt-1 shrink-0" />
                  <input
                    type="url"
                    data-testid="input-source-url"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://… paste a URL"
                    className="flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground/60 text-foreground"
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void handleFetchUrl(); }}}
                    dir="ltr"
                  />
                  <button
                    type="button"
                    data-testid="button-source-fetch"
                    onClick={() => void handleFetchUrl()}
                    disabled={!urlInput.trim() || isFetchingSource}
                    className="shrink-0 h-7 px-2.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium disabled:opacity-40 hover:opacity-90 transition-opacity flex items-center gap-1"
                  >
                    {isFetchingSource && <Loader2 className="w-2.5 h-2.5 animate-spin" />}
                    Fetch
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowUrlInput(false); setUrlInput(""); }}
                    className="shrink-0 h-7 w-7 inline-flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                    aria-label="Close"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Textarea */}
          <div className="relative flex-1 min-h-0 flex flex-col">
            <Textarea
              data-testid="input-text"
              value={text}
              onChange={(e) => { setText(e.target.value); if (originalText !== null) setOriginalText(null); }}
              placeholder="Type or paste text in Arabic or English, or import via file / URL…"
              dir={isArabic ? "rtl" : "ltr"}
              className="flex-1 min-h-[90px] w-full resize-none text-sm sm:text-base bg-background/30 border-border/50 rounded-xl p-3 leading-relaxed"
              disabled={isPending}
            />
            <div className="absolute bottom-2 right-2 text-[10px] text-muted-foreground/60 font-mono bg-background/70 px-1.5 py-0.5 rounded pointer-events-none">
              {text.length} chars
            </div>
          </div>
        </div>

        {/* ── Creative Prompt + AI Refine (Compact) ── */}
        <div className="shrink-0 flex flex-col gap-1.5 border border-border/40 rounded-xl p-2 sm:p-2.5 bg-background/20">
          <div className="flex items-center gap-1 text-xs font-medium text-foreground">
            <Sparkles className="w-3.5 h-3.5 text-primary" />
            <span>Creative prompt</span>
            <span className="text-[10px] text-muted-foreground ml-auto">optional</span>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              data-testid="input-creative-prompt"
              value={creativePrompt}
              onChange={(e) => setCreativePrompt(e.target.value)}
              placeholder="e.g. make it dramatic, excited, formal…"
              dir="ltr"
              className="flex-1 text-xs bg-background/40 border border-border/40 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-primary/40 placeholder:text-muted-foreground/50 text-foreground"
              disabled={isPending || isRefining}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void handleRefine(); }}}
            />
            <Button
              type="button"
              data-testid="button-refine-ai"
              onClick={() => void handleRefine()}
              disabled={!text.trim() || isRefining || isPending}
              size="sm"
              className="h-8 px-3 text-xs rounded-lg bg-primary text-primary-foreground hover:opacity-90 shrink-0"
            >
              {isRefining
                ? <><Loader2 className="w-3 h-3 mr-1 animate-spin" />Refining…</>
                : <><Sparkles className="w-3 h-3 mr-1" />Refine</>
              }
            </Button>
            {originalText !== null && (
              <Button
                type="button"
                data-testid="button-refine-undo"
                onClick={handleUndo}
                variant="ghost"
                size="sm"
                className="h-8 px-2 text-xs rounded-lg text-muted-foreground hover:text-foreground shrink-0"
              >
                <RotateCcw className="w-3 h-3 mr-1" />
                Undo
              </Button>
            )}
          </div>
        </div>

        {/* ── Progress ── */}
        <AnimatePresence>
          {isPending && progress && (
            <motion.div
              data-testid="generation-progress"
              key="progress-panel"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.25 }}
              className="overflow-hidden shrink-0"
            >
              <div className="flex flex-col gap-1.5 bg-primary/8 border border-primary/15 rounded-xl px-3 py-2">
                <div className="flex items-center justify-between text-xs font-medium">
                  <span className="flex items-center gap-1.5 text-primary" data-testid="progress-step-label">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    {stepLabel}
                  </span>
                  <span className="text-muted-foreground tabular-nums flex items-center gap-1.5 text-[11px]">
                    <span data-testid="progress-remaining">{formatSeconds(remaining)}</span>
                    <span>·</span>
                    <span data-testid="progress-pct">{Math.floor(displayPct)}%</span>
                  </span>
                </div>
                <div className="relative overflow-hidden rounded-full progress-shimmer">
                  <Progress value={displayPct} className="h-1.5 rounded-full" data-testid="progress-bar" />
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── Generate CTA ── */}
        <Button
          type="submit"
          data-testid="button-generate"
          disabled={isPending || !text.trim()}
          className={`shrink-0 w-full h-11 rounded-xl text-sm font-semibold btn-glow ${isPending ? "pulse-ring" : ""}`}
        >
          {isPending ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Generating… {progress ? `(${Math.floor(displayPct)}%)` : ""}
            </>
          ) : (
            <>
              <Sparkles className="mr-2 h-4 w-4" />
              Generate Audio
            </>
          )}
        </Button>

        {/* ── Inline audio preview ── */}
        <AnimatePresence>
          {lastGenerated && !isPending && (
            <motion.div
              key={lastGenerated.id}
              data-testid="inline-audio-preview"
              initial={{ opacity: 0, y: -6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.98 }}
              transition={{ duration: 0.3 }}
              className="shrink-0 flex flex-col gap-1.5 bg-primary/8 border border-primary/20 rounded-xl px-3 py-2"
            >
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-medium text-primary">
                  <Volume2 className="w-3.5 h-3.5" />
                  Ready — playback
                </span>
                <button
                  type="button"
                  data-testid="button-dismiss-preview"
                  onClick={() => { if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current); clearLastGenerated(); }}
                  className="h-6 w-6 inline-flex items-center justify-center text-primary/60 hover:text-primary transition-colors"
                  aria-label="Dismiss preview"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <AudioPlayer src={lastGenerated.audioUrl} testId="audio-player-inline" autoPlay variant="accent" />
            </motion.div>
          )}
        </AnimatePresence>
      </form>
    </motion.div>
  );
}
