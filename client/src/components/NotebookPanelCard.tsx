import { useEffect, useRef, useState } from "react";
import type {
  BrixxMessage,
  ExportFormat,
  InfographicData,
  NotebookPanel,
  WorkspaceAsset,
} from "@shared/schema";
import { buildInfographicSvg } from "@shared/infographicLayout";
import { type BricksPrefs, type CustomSlashPrompt } from "@/lib/bricksPrefs";
import { extractInfographicDataFromSvg } from "@/lib/infographicExport";
import { InfographicSection } from "./InfographicSection";
import {
  downloadSvgAsPng,
  extractSpeakableText,
  markdownToCleanHtml,
  printHtmlAsPdf,
  sanitizeSvg,
  syncPreviewFromRawOutput,
  tableToCsv,
  triggerBlobDownload,
} from "@/lib/outputRenderers";
import {
  BUILTIN_SELECTION_CHANGE_PROMPTS,
  detectSlashActionBeforeCursor,
  detectSlashSuggestionPrefix,
  stripSlashSpan,
  type DetectedSlashAction,
  type SlashMenuSuggestion,
} from "@/lib/editorSlashCommands";
import {
  Check,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileText,
  GitBranch,
  ImageDown,
  Loader2,
  MoreVertical,
  Pause,
  Pencil,
  Play,
  Printer,
  Redo2,
  Share2,
  Smartphone,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  Volume2,
  Wand2,
  X,
} from "lucide-react";

const FORMAT_LABELS: Record<ExportFormat, string> = {
  document: "Document",
  infographic: "Infographic",
  pwa_infographic: "PWA App",
  audio_wav: "Podcast Audio",
  audio_mp3: "Podcast Audio",
  flowchart: "Flowchart",
};

type PanelViewMode = "edit" | "preview";

interface NotebookPanelCardProps {
  panel: NotebookPanel;
  index: number;
  isActive: boolean;
  workspaceName: string;
  assets: WorkspaceAsset[];
  prefs: BricksPrefs;
  onSelectPanel: () => void;
  onUpdatePrefs: (patch: Partial<BricksPrefs>) => void;
  isBusy: boolean;
  isPlayingThis: boolean;
  isAudioLoading: boolean;
  onPlayText: (
    id: string,
    text: string,
    preAudioBase64?: string,
    preAudioMime?: string
  ) => void;
  onStopAudio: () => void;
  onUpdatePanel: (panelId: string, patch: Partial<NotebookPanel>) => void;
  onDeletePanel: (panelId: string) => void;
  onRunDirectAction: (params: {
    panelId: string;
    command: string;
    prompt: string;
    targetText: string;
    fullDocument: string;
  }) => Promise<string | null>;
  onShareText: (text: string) => void;
  onNotify: (msg: string) => void;
}

export function NotebookPanelCard({
  panel,
  index,
  isActive,
  workspaceName,
  assets,
  prefs,
  onSelectPanel,
  onUpdatePrefs,
  isBusy,
  isPlayingThis,
  isAudioLoading,
  onPlayText,
  onStopAudio,
  onUpdatePanel,
  onDeletePanel,
  onRunDirectAction,
  onShareText,
  onNotify,
}: NotebookPanelCardProps) {
  const hasVisualPreview = Boolean(
    panel.preview &&
      (panel.preview.svgMarkup ||
        panel.preview.htmlContent ||
        panel.preview.tableRows?.length ||
        panel.preview.audioBase64 ||
        panel.preview.previewKind === "tts")
  );

  const [viewMode, setViewMode] = useState<PanelViewMode>(() =>
    panel.kind === "output" && hasVisualPreview ? "preview" : "edit"
  );

  const [menuOpen, setMenuOpen] = useState(false);
  const [isRunningAction, setIsRunningAction] = useState(false);
  const [runningCommandLabel, setRunningCommandLabel] = useState<string | null>(
    null
  );

  const [showMermaidCode, setShowMermaidCode] = useState(false);
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState<string[]>([panel.content]);
  const [histPos, setHistPos] = useState(0);
  const [selRange, setSelRange] = useState<{ start: number; end: number } | null>(
    null
  );
  const [cursorPos, setCursorPos] = useState(0);
  const [selectionDismissed, setSelectionDismissed] = useState(false);
  const [selectionChangeInput, setSelectionChangeInput] = useState("");

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setHistory([panel.content]);
    setHistPos(0);
    setSelRange(null);
    setCursorPos(panel.content.length);
    setSelectionDismissed(false);
    setSelectionChangeInput("");
    setMenuOpen(false);
  }, [panel.id]);

  useEffect(() => {
    setHistory((prev) => {
      if (prev[histPos] === panel.content) return prev;
      const next = [...prev.slice(0, histPos + 1), panel.content].slice(-40);
      setHistPos(next.length - 1);
      return next;
    });
  }, [panel.content]);

  useEffect(() => {
    const close = () => setMenuOpen(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, []);

  const reportSelection = (start: number, end: number) => {
    setSelRange({ start, end });
    setCursorPos(end);
    if (end > start) {
      setSelectionDismissed(false);
    }
  };

  const commitContent = (nextText: string, recordStack = true) => {
    if (recordStack) {
      setHistory((prev) => {
        const sliced = prev.slice(0, histPos + 1);
        if (sliced[sliced.length - 1] === nextText) return sliced;
        const next = [...sliced, nextText].slice(-40);
        setHistPos(next.length - 1);
        return next;
      });
    }
    const syncedPreview = panel.preview
      ? syncPreviewFromRawOutput(nextText, panel.preview)
      : undefined;
    onUpdatePanel(panel.id, {
      content: nextText,
      ...(syncedPreview ? { preview: syncedPreview } : {}),
    });
  };

  const handleUndo = () => {
    if (histPos <= 0) return;
    const nextPos = histPos - 1;
    setHistPos(nextPos);
    commitContent(history[nextPos], false);
  };

  const handleRedo = () => {
    if (histPos >= history.length - 1) return;
    const nextPos = histPos + 1;
    setHistPos(nextPos);
    commitContent(history[nextPos], false);
  };

  const handleCopy = async () => {
    const payload =
      panel.preview?.documentMarkdown || panel.preview?.ttsText || panel.content;
    if (!payload.trim()) return;
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
      onNotify("Copied");
    } catch {
      onNotify("Copy blocked");
    }
  };

  const customPrompts = prefs.customPrompts || [];

  const saveCustomPrompt = (commandName: string, description: string) => {
    const cleanCmd = commandName.trim().toLowerCase().replace(/^\/+/, "");
    const cleanDesc = description.trim();
    if (!cleanCmd || !cleanDesc) return;
    const entry: CustomSlashPrompt = {
      id: `cp-${Date.now()}`,
      command: cleanCmd,
      description: cleanDesc,
      createdAt: new Date().toISOString(),
    };
    const next = [
      entry,
      ...customPrompts.filter((p) => p.command.toLowerCase() !== cleanCmd),
    ].slice(0, 50);
    onUpdatePrefs({ customPrompts: next });
    onNotify(`Saved /${cleanCmd} prompt`);
  };

  const removeCustomPrompt = (commandName: string) => {
    const next = customPrompts.filter(
      (p) => p.command.toLowerCase() !== commandName.toLowerCase()
    );
    onUpdatePrefs({ customPrompts: next });
    onNotify(`Removed /${commandName}`);
  };

  const focusTextareaRange = (start: number, end: number) => {
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        try {
          el.setSelectionRange(start, end);
        } catch {
          // ignore
        }
      }
    });
  };

  /**
   * Single unified direct prompt-to-text exchange for all editing triggers:
   * slash commands (`/prompt`, `/prompt: ... :`), selection change suggestions, and panel menu actions.
   */
  const applyDirectExchange = async (params: {
    command: string;
    prompt: string;
    baseText: string;
    replaceStart: number;
    replaceEnd: number;
    keepReplacedSelected?: boolean;
  }) => {
    if (isBusy || isRunningAction) return;
    const {
      command,
      prompt,
      baseText,
      replaceStart,
      replaceEnd,
      keepReplacedSelected = false,
    } = params;
    const targetText = baseText.slice(replaceStart, replaceEnd);

    // Commit stripped text cleanly first and highlight the target range while exchanging
    if (baseText !== panel.content) {
      commitContent(baseText, true);
    }
    focusTextareaRange(replaceStart, replaceEnd);

    setIsRunningAction(true);
    setRunningCommandLabel(`/${command}`);
    try {
      const replacement = await onRunDirectAction({
        panelId: panel.id,
        command,
        prompt,
        targetText,
        fullDocument: baseText,
      });

      if (replacement === null) return;

      const finalDoc =
        baseText.slice(0, replaceStart) +
        replacement +
        baseText.slice(replaceEnd);
      const nextEnd = replaceStart + replacement.length;
      const nextStart = keepReplacedSelected ? replaceStart : nextEnd;

      commitContent(finalDoc, true);
      if (keepReplacedSelected) {
        setSelectionChangeInput("");
      }
      setCursorPos(nextEnd);
      setSelRange({ start: nextStart, end: nextEnd });
      focusTextareaRange(nextStart, nextEnd);
    } finally {
      setIsRunningAction(false);
      setRunningCommandLabel(null);
    }
  };

  const executeSlashAction = async (
    action: DetectedSlashAction,
    currentText: string,
    explicitSelection?: { start: number; end: number } | null
  ) => {
    if (isBusy || isRunningAction) return;

    const { cleanedText, insertAt } = stripSlashSpan(
      currentText,
      action.matchStart,
      action.matchEnd
    );

    // `/create: <prompt name> and description <nlp>:` strips directive & saves reusable slash tool
    if (action.scope === "create" && action.createData) {
      saveCustomPrompt(action.createData.commandName, action.createData.description);
      commitContent(cleanedText, true);
      setCursorPos(insertAt);
      setSelRange({ start: insertAt, end: insertAt });
      focusTextareaRange(insertAt, insertAt);
      return;
    }

    const hasExplicitSelection =
      explicitSelection &&
      explicitSelection.end > explicitSelection.start &&
      explicitSelection.end <= cleanedText.length;

    let replaceStart = insertAt;
    let replaceEnd = insertAt;
    if (action.scope === "document_or_selection") {
      replaceStart = hasExplicitSelection ? explicitSelection!.start : 0;
      replaceEnd = hasExplicitSelection
        ? explicitSelection!.end
        : cleanedText.length;
    } else if (hasExplicitSelection) {
      replaceStart = explicitSelection!.start;
      replaceEnd = explicitSelection!.end;
    }

    await applyDirectExchange({
      command: action.normalizedCommand,
      prompt: action.prompt,
      baseText: cleanedText,
      replaceStart,
      replaceEnd,
    });
  };

  /** Unified trigger for quick actions & saved custom commands (edits active selection or full panel) */
  const runUnifiedPromptAction = async (
    command: string,
    promptInstruction = "",
    stripSpan?: { start: number; end: number }
  ) => {
    const baseText = panel.content;
    const savedCustom = customPrompts.find(
      (c) => c.command.toLowerCase() === command.toLowerCase()
    );
    const effectivePrompt =
      promptInstruction || savedCustom?.description || "";
    const activeSel =
      selRange && selRange.end > selRange.start ? selRange : null;

    if (stripSpan) {
      const synthetic: DetectedSlashAction = {
        command,
        normalizedCommand: command,
        prompt: effectivePrompt,
        rawMatch: baseText.slice(stripSpan.start, stripSpan.end),
        matchStart: stripSpan.start,
        matchEnd: stripSpan.end,
        scope: "document_or_selection",
        autoTrigger: true,
        label: command,
      };
      await executeSlashAction(synthetic, baseText, activeSel);
      return;
    }

    await applyDirectExchange({
      command,
      prompt: effectivePrompt,
      baseText,
      replaceStart: activeSel ? activeSel.start : 0,
      replaceEnd: activeSel ? activeSel.end : baseText.length,
      keepReplacedSelected: Boolean(activeSel),
    });
  };

  const handleEditorChange = (nextValue: string, nextCursor: number) => {
    commitContent(nextValue, true);
    setCursorPos(nextCursor);
    setSelRange({ start: nextCursor, end: nextCursor });

    const detected = detectSlashActionBeforeCursor(
      nextValue,
      nextCursor,
      customPrompts
    );
    if (detected?.autoTrigger && !isBusy && !isRunningAction) {
      void executeSlashAction(detected, nextValue, null);
    }
  };

  const applySlashSuggestionChip = (sug: SlashMenuSuggestion) => {
    const prefixInfo = detectSlashSuggestionPrefix(
      panel.content,
      cursorPos,
      customPrompts
    );
    if (sug.executeImmediately) {
      void runUnifiedPromptAction(
        sug.command,
        sug.isCustom ? sug.hint : "",
        prefixInfo
          ? { start: prefixInfo.prefixStart, end: cursorPos }
          : undefined
      );
      return;
    }

    if (!prefixInfo) return;
    const nextDoc =
      panel.content.slice(0, prefixInfo.prefixStart) +
      sug.insertText +
      panel.content.slice(cursorPos);
    const nextCursor = prefixInfo.prefixStart + sug.insertText.length;
    commitContent(nextDoc, true);
    setCursorPos(nextCursor);
    setSelRange({ start: nextCursor, end: nextCursor });
    focusTextareaRange(nextCursor, nextCursor);
  };

  const activeSlashCommand =
    viewMode === "edit" && !isRunningAction
      ? detectSlashActionBeforeCursor(panel.content, cursorPos, customPrompts)
      : null;

  const activeSlashPrefix =
    viewMode === "edit" && !isRunningAction && !activeSlashCommand
      ? detectSlashSuggestionPrefix(panel.content, cursorPos, customPrompts)
      : null;

  const selectedSlice =
    selRange && selRange.end > selRange.start
      ? panel.content.slice(selRange.start, selRange.end)
      : "";
  const hasActiveSelection =
    viewMode === "edit" &&
    !isRunningAction &&
    !activeSlashCommand &&
    !activeSlashPrefix &&
    !selectionDismissed &&
    selectedSlice.trim().length >= 2;

  const svgMarkup = sanitizeSvg(panel.preview?.svgMarkup || panel.content);
  const htmlCode = panel.preview?.htmlContent || "";
  const docMarkdown = panel.preview?.documentMarkdown || panel.content;
  const tableHeaders = panel.preview?.tableHeaders || [];
  const tableRows = panel.preview?.tableRows || [];
  const baseSlug =
    (panel.title || workspaceName).toLowerCase().replace(/[^a-z0-9]+/g, "-") ||
    "panel";

  const speakableText = extractSpeakableText({
    id: panel.id,
    role: "assistant",
    kind: "loop",
    content: "",
    toolOutput: panel.content,
    preview: panel.preview,
    timestamp: panel.updatedAt,
  } as BrixxMessage);

  const isAudioArtifact =
    panel.exportFormat === "audio_wav" ||
    panel.exportFormat === "audio_mp3" ||
    panel.preview?.previewKind === "tts";

  const handleDownloadOutput = async () => {
    if (panel.exportFormat === "audio_wav" || panel.exportFormat === "audio_mp3") {
      if (panel.preview?.audioBase64) {
        const mime = panel.preview.audioMimeType || "audio/wav";
        const ext = mime === "audio/mpeg" ? "mp3" : "wav";
        const a = document.createElement("a");
        a.href = `data:${mime};base64,${panel.preview.audioBase64}`;
        a.download = `${baseSlug}.${ext}`;
        a.click();
        onNotify(`Downloaded .${ext}`);
        return;
      }
    }
    if (svgMarkup) {
      triggerBlobDownload(
        svgMarkup,
        `${baseSlug}.svg`,
        "image/svg+xml;charset=utf-8"
      );
      onNotify("Downloaded .svg");
      return;
    }
    if (htmlCode) {
      triggerBlobDownload(
        htmlCode,
        `${baseSlug}.html`,
        "text/html;charset=utf-8"
      );
      onNotify("Downloaded .html");
      return;
    }
    if (tableRows.length > 0) {
      triggerBlobDownload(
        tableToCsv(tableHeaders, tableRows),
        `${baseSlug}.csv`,
        "text/csv;charset=utf-8"
      );
      onNotify("Downloaded .csv");
      return;
    }
    if (
      panel.exportFormat === "document" ||
      panel.preview?.previewKind === "document"
    ) {
      const htmlDoc = markdownToCleanHtml(
        docMarkdown || panel.content,
        panel.title
      );
      triggerBlobDownload(
        htmlDoc,
        `${baseSlug}.doc`,
        "application/msword;charset=utf-8"
      );
      onNotify("Downloaded .doc");
      return;
    }
    triggerBlobDownload(panel.content, `${baseSlug}.md`, "text/markdown;charset=utf-8");
    onNotify("Downloaded .md");
  };

  const canRunMenuPrompt =
    (Boolean(panel.content.trim()) || assets.length > 0) &&
    !isBusy &&
    !isRunningAction;

  return (
    <section
      onClick={onSelectPanel}
      aria-label={panel.title || `Panel ${index + 1}`}
      className={`w-[calc(100vw-1.5rem)] sm:w-[500px] lg:w-[540px] h-full shrink-0 snap-start rounded-2xl border bg-card overflow-hidden flex flex-col transition-colors ${
        isActive ? "border-[var(--bricks-accent)]" : "border-border"
      }`}
    >
      {/* Single Clean Card Header Layer */}
      <div className="px-3 py-2 border-b border-border bg-secondary/20 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <span
            className={`text-[11px] font-mono tabular-nums shrink-0 ${
              isActive
                ? "text-[var(--bricks-accent)] font-bold"
                : "text-muted-foreground"
            }`}
          >
            {String(index + 1).padStart(2, "0")}
          </span>
          <input
            type="text"
            value={panel.title}
            onFocus={onSelectPanel}
            onChange={(e) => onUpdatePanel(panel.id, { title: e.target.value })}
            dir="auto"
            placeholder={`Note ${index + 1}`}
            className="flex-1 min-w-0 bg-transparent font-display font-semibold text-sm text-foreground focus:outline-none truncate"
          />
          {panel.exportFormat && (
            <span className="text-[11px] text-[var(--bricks-accent)] font-medium whitespace-nowrap shrink-0">
              · {FORMAT_LABELS[panel.exportFormat]}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0 relative">
          {isRunningAction && runningCommandLabel && (
            <span className="text-[11px] text-[var(--bricks-accent)] font-medium inline-flex items-center gap-1 whitespace-nowrap px-1.5">
              <Loader2 className="w-3 h-3 animate-spin shrink-0" />
              <span>{runningCommandLabel}</span>
            </span>
          )}

          {isAudioArtifact && speakableText && (
            <button
              type="button"
              disabled={isAudioLoading}
              onClick={(e) => {
                e.stopPropagation();
                if (isPlayingThis) {
                  onStopAudio();
                } else {
                  onPlayText(
                    panel.id,
                    speakableText,
                    panel.preview?.audioBase64,
                    panel.preview?.audioMimeType
                  );
                }
              }}
              className="h-7 px-2 rounded-lg border border-border bg-background hover:bg-secondary text-[11px] font-medium text-foreground inline-flex items-center gap-1 whitespace-nowrap"
            >
              {isAudioLoading ? (
                <Loader2 className="w-3 h-3 animate-spin text-[var(--bricks-accent)]" />
              ) : isPlayingThis ? (
                <Pause className="w-3 h-3 text-[var(--bricks-accent)]" />
              ) : (
                <Play className="w-3 h-3 text-[var(--bricks-accent)]" />
              )}
              <span>{isPlayingThis ? "Pause" : "Listen"}</span>
            </button>
          )}

          {isPlayingThis && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onStopAudio();
              }}
              aria-label="Stop audio"
              className="h-7 w-7 rounded-lg border border-border bg-background hover:bg-secondary inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
            >
              <Square className="w-3 h-3" />
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setViewMode(viewMode === "edit" ? "preview" : "edit");
            }}
            className="h-7 px-2.5 rounded-lg border border-border bg-background hover:bg-secondary text-[11px] font-medium text-foreground inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            {viewMode === "edit" ? (
              <>
                <Eye className="w-3 h-3 text-[var(--bricks-accent)]" />
                <span>Preview</span>
              </>
            ) : (
              <>
                <Pencil className="w-3 h-3 text-[var(--bricks-accent)]" />
                <span>Editor</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((v) => !v);
            }}
            aria-label="Panel options"
            className="h-7 w-7 rounded-lg hover:bg-secondary inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {menuOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute top-9 right-0 w-56 rounded-xl bg-card text-foreground shadow-2xl p-1.5 z-50 border border-border"
            >
              <button
                type="button"
                disabled={!panel.content.trim() || isBusy || isRunningAction}
                onClick={() => {
                  setMenuOpen(false);
                  setViewMode("edit");
                  void runUnifiedPromptAction("proofread");
                }}
                className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium hover:bg-secondary flex items-center justify-between gap-2 disabled:opacity-40"
              >
                <span className="inline-flex items-center gap-2">
                  <Wand2 className="w-3.5 h-3.5 text-[var(--bricks-accent)]" />
                  Proofread
                </span>
                <span className="text-[10px] font-mono text-muted-foreground">
                  /proofread
                </span>
              </button>
              <button
                type="button"
                disabled={!canRunMenuPrompt}
                onClick={() => {
                  setMenuOpen(false);
                  setViewMode("edit");
                  void runUnifiedPromptAction("summarize");
                }}
                className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium hover:bg-secondary flex items-center justify-between gap-2 disabled:opacity-40"
              >
                <span className="inline-flex items-center gap-2">
                  <FileText className="w-3.5 h-3.5 text-[var(--bricks-accent)]" />
                  Summarize
                </span>
                <span className="text-[10px] font-mono text-muted-foreground">
                  /summarize
                </span>
              </button>
              <button
                type="button"
                disabled={!panel.content.trim() || isBusy || isRunningAction}
                onClick={() => {
                  setMenuOpen(false);
                  setViewMode("edit");
                  void runUnifiedPromptAction("fix");
                }}
                className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium hover:bg-secondary flex items-center justify-between gap-2 disabled:opacity-40"
              >
                <span className="inline-flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-[var(--bricks-accent)]" />
                  Repair &amp; Clean
                </span>
                <span className="text-[10px] font-mono text-muted-foreground">
                  /fix
                </span>
              </button>
              {customPrompts.length > 0 && (
                <>
                  <div className="my-1 border-t border-border" />
                  <div className="px-3 py-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    Saved Prompts
                  </div>
                  {customPrompts.slice(0, 6).map((cp) => (
                    <div
                      key={cp.id}
                      className="flex items-center justify-between gap-1 rounded-lg hover:bg-secondary pr-1"
                    >
                      <button
                        type="button"
                        disabled={!canRunMenuPrompt}
                        onClick={() => {
                          setMenuOpen(false);
                          setViewMode("edit");
                          void runUnifiedPromptAction(cp.command, cp.description);
                        }}
                        title={cp.description}
                        className="flex-1 min-w-0 px-3 py-1.5 text-left text-xs font-medium flex items-center gap-2 truncate disabled:opacity-40"
                      >
                        <span className="font-mono text-[var(--bricks-accent)] shrink-0">
                          /{cp.command}
                        </span>
                        <span className="text-[11px] text-muted-foreground truncate">
                          {cp.description}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => removeCustomPrompt(cp.command)}
                        aria-label={`Remove /${cp.command}`}
                        className="w-6 h-6 rounded-md hover:text-red-400 text-muted-foreground inline-flex items-center justify-center shrink-0"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </>
              )}
              <div className="my-1 border-t border-border" />
              <div className="flex items-center gap-1 px-1 py-0.5">
                <button
                  type="button"
                  disabled={histPos <= 0}
                  onClick={() => {
                    handleUndo();
                    setMenuOpen(false);
                  }}
                  className="flex-1 px-2 py-1.5 rounded-lg text-xs hover:bg-secondary inline-flex items-center justify-center gap-1 disabled:opacity-35"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Undo</span>
                </button>
                <button
                  type="button"
                  disabled={histPos >= history.length - 1}
                  onClick={() => {
                    handleRedo();
                    setMenuOpen(false);
                  }}
                  className="flex-1 px-2 py-1.5 rounded-lg text-xs hover:bg-secondary inline-flex items-center justify-center gap-1 disabled:opacity-35"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                  <span>Redo</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  void handleCopy();
                }}
                className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium hover:bg-secondary flex items-center gap-2"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                Copy Text
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  void handleDownloadOutput();
                }}
                className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium hover:bg-secondary flex items-center gap-2"
              >
                <Download className="w-3.5 h-3.5" />
                Download Output
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onShareText(panel.content);
                }}
                className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium hover:bg-secondary flex items-center gap-2"
              >
                <Share2 className="w-3.5 h-3.5" />
                Share
              </button>
              <div className="my-1 border-t border-border" />
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onDeletePanel(panel.id);
                }}
                className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium text-red-400 hover:bg-secondary flex items-center gap-2"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove Panel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Content Area — Pure Editor or Preview */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden relative">
        {viewMode === "edit" && (
          <>
            <textarea
              ref={textareaRef}
              value={panel.content}
              onFocus={onSelectPanel}
              onChange={(e) =>
                handleEditorChange(
                  e.target.value,
                  e.target.selectionStart ?? e.target.value.length
                )
              }
              onClick={() => {
                const el = textareaRef.current;
                if (el) {
                  reportSelection(el.selectionStart ?? 0, el.selectionEnd ?? 0);
                }
              }}
              onSelect={() => {
                const el = textareaRef.current;
                if (el) {
                  reportSelection(el.selectionStart ?? 0, el.selectionEnd ?? 0);
                }
              }}
              onMouseUp={() => {
                const el = textareaRef.current;
                if (el) {
                  reportSelection(el.selectionStart ?? 0, el.selectionEnd ?? 0);
                }
              }}
              onTouchEnd={() => {
                setTimeout(() => {
                  const el = textareaRef.current;
                  if (el) {
                    reportSelection(el.selectionStart ?? 0, el.selectionEnd ?? 0);
                  }
                }, 40);
              }}
              onKeyUp={() => {
                const el = textareaRef.current;
                if (el) {
                  reportSelection(el.selectionStart ?? 0, el.selectionEnd ?? 0);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  const el = textareaRef.current;
                  const cur = el?.selectionStart ?? panel.content.length;
                  const detected = detectSlashActionBeforeCursor(
                    panel.content,
                    cur,
                    customPrompts
                  );
                  if (detected && !isBusy && !isRunningAction) {
                    e.preventDefault();
                    void executeSlashAction(detected, panel.content, null);
                  }
                }
              }}
              dir="auto"
              placeholder="Write here… Type /<prompt>, /ai: prompt :, /proofread, or /create: name and description nlp:"
              className="flex-1 min-h-0 w-full p-3.5 sm:p-4 bg-transparent text-foreground placeholder:text-muted-foreground/50 focus:outline-none resize-none overflow-y-auto editor-sized-text leading-relaxed font-sans"
            />

            {/* Selection Change Prompts Bar — opens automatically when user highlights text */}
            {hasActiveSelection && (
              <div className="px-3 py-2 border-t border-border bg-secondary/40 space-y-2 shrink-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-medium text-[var(--bricks-accent)] whitespace-nowrap tabular-nums shrink-0">
                    {selectedSlice.length}c
                  </span>
                  <input
                    type="text"
                    value={selectionChangeInput}
                    dir="auto"
                    onChange={(e) => setSelectionChangeInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && selectionChangeInput.trim()) {
                        e.preventDefault();
                        void runUnifiedPromptAction(
                          "rewrite",
                          selectionChangeInput.trim()
                        );
                      }
                    }}
                    placeholder="Ask change for selected text…"
                    className="flex-1 min-w-0 rounded-lg border border-border bg-background px-2.5 py-1 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-[var(--bricks-accent)]"
                  />
                  <button
                    type="button"
                    disabled={!selectionChangeInput.trim() || isBusy || isRunningAction}
                    onClick={() =>
                      void runUnifiedPromptAction(
                        "rewrite",
                        selectionChangeInput.trim()
                      )
                    }
                    className="h-7 px-2.5 rounded-lg bricks-gradient-bg text-xs font-semibold disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    Apply
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectionDismissed(true)}
                    aria-label="Close selection suggestions"
                    className="h-7 w-7 rounded-lg hover:bg-secondary inline-flex items-center justify-center text-muted-foreground hover:text-foreground shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {customPrompts.map((cp) => (
                    <button
                      key={cp.id}
                      type="button"
                      disabled={isBusy || isRunningAction}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        void runUnifiedPromptAction(cp.command, cp.description);
                      }}
                      title={cp.description}
                      className="h-7 px-2.5 rounded-lg border border-[var(--bricks-accent)]/50 bg-card hover:border-[var(--bricks-accent)] text-xs font-mono text-[var(--bricks-accent)] whitespace-nowrap shrink-0 disabled:opacity-40"
                    >
                      /{cp.command}
                    </button>
                  ))}
                  {BUILTIN_SELECTION_CHANGE_PROMPTS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isBusy || isRunningAction}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        void runUnifiedPromptAction(opt.command, opt.prompt);
                      }}
                      className="h-7 px-2.5 rounded-lg border border-border bg-card hover:border-[var(--bricks-accent)] text-xs font-medium text-foreground whitespace-nowrap shrink-0 disabled:opacity-40"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Floating Background Action Strip — visible while typing a complete "/" command */}
            {activeSlashCommand && (
              <div className="px-3 py-2 border-t border-border bg-secondary/40 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0 text-xs">
                  <Sparkles className="w-3.5 h-3.5 text-[var(--bricks-accent)] shrink-0" />
                  <span className="font-mono text-[11px] font-semibold text-foreground shrink-0">
                    /{activeSlashCommand.normalizedCommand}
                  </span>
                  <span className="text-muted-foreground truncate">
                    {activeSlashCommand.label}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isBusy || isRunningAction}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    void executeSlashAction(
                      activeSlashCommand,
                      panel.content,
                      null
                    );
                  }}
                  className="h-7 px-3 rounded-lg bricks-gradient-bg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <span>
                    {activeSlashCommand.scope === "create" ? "Save" : "Run"}
                  </span>
                </button>
              </div>
            )}

            {activeSlashPrefix && (
              <div className="px-3 py-1.5 border-t border-border bg-secondary/35 flex items-center gap-1.5 overflow-x-auto shrink-0">
                {activeSlashPrefix.matches.map((sug) => (
                  <button
                    key={`${sug.isCustom ? "c-" : ""}${sug.command}`}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applySlashSuggestionChip(sug);
                    }}
                    title={sug.hint}
                    className="h-7 px-2.5 rounded-lg border border-border bg-card hover:border-[var(--bricks-accent)] text-xs font-mono text-foreground inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <span className="text-[var(--bricks-accent)] font-semibold">
                      {sug.label}
                    </span>
                    <span className="font-sans text-[11px] text-muted-foreground max-w-[160px] truncate">
                      {sug.hint}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}



        {viewMode === "preview" && (
          <div className="flex-1 min-h-0 overflow-y-auto bg-background/40">
            {(panel.preview?.infographicData ||
              (svgMarkup &&
                !panel.preview?.mermaidCode &&
                panel.exportFormat !== "flowchart")) && (
              <InfographicSection
                data={
                  panel.preview?.infographicData ||
                  extractInfographicDataFromSvg(svgMarkup || "", panel.title)
                }
                baseSlug={baseSlug}
                onChangeStyle={(patch) => {
                  const currentData: InfographicData =
                    panel.preview?.infographicData ||
                    extractInfographicDataFromSvg(svgMarkup || "", panel.title);
                  const nextData: InfographicData = {
                    ...currentData,
                    ...(patch.aspectRatio ? { aspectRatio: patch.aspectRatio } : {}),
                    ...(patch.typography ? { typography: patch.typography } : {}),
                    ...(patch.theme ? { theme: patch.theme } : {}),
                  };
                  const nextSvg = buildInfographicSvg(nextData, {
                    aspectRatio: nextData.aspectRatio,
                    typography: nextData.typography,
                    theme: nextData.theme,
                  });
                  onUpdatePanel(panel.id, {
                    content: nextSvg,
                    preview: {
                      ...(panel.preview ?? {}),
                      previewKind: "image",
                      exportFormat: "infographic",
                      svgMarkup: nextSvg,
                      infographicData: nextData,
                    },
                  });
                }}
                onChangeData={(nextData) => {
                  const nextSvg = buildInfographicSvg(nextData, {
                    aspectRatio: nextData.aspectRatio,
                    typography: nextData.typography,
                    theme: nextData.theme,
                  });
                  onUpdatePanel(panel.id, {
                    title: nextData.title || panel.title,
                    content: nextSvg,
                    preview: {
                      ...(panel.preview ?? {}),
                      previewKind: "image",
                      exportFormat: "infographic",
                      svgMarkup: nextSvg,
                      infographicData: nextData,
                    },
                  });
                }}
                onNotify={onNotify}
              />
            )}

            {svgMarkup &&
              (panel.preview?.mermaidCode || panel.exportFormat === "flowchart") && (
              <div className="space-y-0">
                <div className="p-4 bg-white flex items-center justify-center">
                  <img
                    src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`}
                    alt={panel.title || "Visual output"}
                    referrerPolicy="no-referrer"
                    className="w-full max-h-[380px] object-contain"
                  />
                </div>
                <div className="px-3.5 py-2 border-t border-border/70 bg-secondary/20 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      triggerBlobDownload(
                        svgMarkup,
                        `${baseSlug}.svg`,
                        "image/svg+xml;charset=utf-8"
                      );
                      onNotify("Downloaded .svg");
                    }}
                    className="px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-secondary text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3 h-3 text-[var(--bricks-accent)]" />
                    SVG
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void downloadSvgAsPng(svgMarkup, `${baseSlug}.png`).catch(
                        (e) =>
                          onNotify(
                            e instanceof Error ? e.message : "PNG export failed"
                          )
                      );
                    }}
                    className="px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-secondary text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <ImageDown className="w-3 h-3 text-[var(--bricks-accent)]" />
                    PNG
                  </button>
                  {panel.preview?.mermaidCode && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          triggerBlobDownload(
                            panel.preview?.mermaidCode || "",
                            `${baseSlug}.mmd`,
                            "text/plain;charset=utf-8"
                          );
                          onNotify("Downloaded .mmd");
                        }}
                        className="px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-secondary text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <GitBranch className="w-3 h-3 text-[var(--bricks-accent)]" />
                        Mermaid
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowMermaidCode((v) => !v)}
                        className="px-2 py-1 text-xs text-muted-foreground hover:text-foreground ml-auto"
                      >
                        {showMermaidCode ? "Hide Mermaid" : "View Mermaid"}
                      </button>
                    </>
                  )}
                </div>
                {showMermaidCode && panel.preview?.mermaidCode && (
                  <pre className="p-3 border-t border-border/60 bg-background text-xs font-mono whitespace-pre-wrap break-words">
                    {panel.preview.mermaidCode}
                  </pre>
                )}
              </div>
            )}

            {!svgMarkup && htmlCode && (
              <div className="space-y-0">
                <iframe
                  title={panel.title || "Interactive Preview"}
                  sandbox="allow-scripts"
                  srcDoc={htmlCode}
                  className="w-full h-[360px] bg-white border-0"
                />
                <div className="px-3.5 py-2 border-t border-border/70 bg-secondary/20 flex flex-wrap items-center gap-2">
                  {panel.preview?.pwaManifestJson && (
                    <span className="text-xs font-medium text-[var(--bricks-accent)] inline-flex items-center gap-1 mr-1">
                      <Smartphone className="w-3.5 h-3.5" />
                      PWA App
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      triggerBlobDownload(
                        htmlCode,
                        `${baseSlug}.html`,
                        "text/html;charset=utf-8"
                      );
                      onNotify("Downloaded .html");
                    }}
                    className="px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-secondary text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3 h-3 text-[var(--bricks-accent)]" />
                    HTML
                  </button>
                  {panel.preview?.pwaManifestJson && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerBlobDownload(
                          panel.preview?.pwaManifestJson || "",
                          "manifest.json",
                          "application/manifest+json;charset=utf-8"
                        );
                        onNotify("Downloaded manifest.json");
                      }}
                      className="px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-secondary text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <FileCode2 className="w-3 h-3 text-[var(--bricks-accent)]" />
                      manifest.json
                    </button>
                  )}
                </div>
              </div>
            )}

            {!svgMarkup && !htmlCode && tableRows.length > 0 && (
              <div className="p-4 space-y-3">
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full text-left text-xs border-collapse">
                    {tableHeaders.length > 0 && (
                      <thead>
                        <tr className="bg-secondary/60 border-b border-border">
                          {tableHeaders.map((h, i) => (
                            <th
                              key={i}
                              className="px-3 py-2 font-semibold text-foreground"
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                    )}
                    <tbody>
                      {tableRows.map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          className="border-b last:border-b-0 border-border/60"
                        >
                          {row.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className="px-3 py-2 text-foreground/90 tabular-nums"
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    triggerBlobDownload(
                      tableToCsv(tableHeaders, tableRows),
                      `${baseSlug}.csv`,
                      "text/csv;charset=utf-8"
                    )
                  }
                  className="px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-secondary text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <FileSpreadsheet className="w-3 h-3 text-[var(--bricks-accent)]" />
                  Export CSV
                </button>
              </div>
            )}

            {!svgMarkup &&
              !htmlCode &&
              tableRows.length === 0 &&
              isAudioArtifact && (
                <div className="p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Volume2 className="w-4 h-4 text-[var(--bricks-accent)] shrink-0" />
                    <span className="truncate">
                      {panel.exportFormat === "audio_mp3"
                        ? "MP3 Podcast"
                        : "WAV Podcast"}
                      {panel.preview?.ttsMode === "dialogue" &&
                      panel.preview?.ttsVoice &&
                      panel.preview?.ttsSecondVoice
                        ? ` · Two Hosts (${panel.preview.ttsVoice} & ${panel.preview.ttsSecondVoice})`
                        : panel.preview?.ttsVoice
                          ? ` · ${panel.preview.ttsVoice}`
                          : ""}
                      {panel.preview?.ttsDurationSec
                        ? ` · ${
                            panel.preview.ttsDurationSec >= 60
                              ? `${Math.floor(panel.preview.ttsDurationSec / 60)}m ${
                                  panel.preview.ttsDurationSec % 60
                                    ? `${panel.preview.ttsDurationSec % 60}s`
                                    : ""
                                }`.trim()
                              : `${panel.preview.ttsDurationSec}s`
                          }`
                        : ""}
                    </span>
                  </div>
                  {panel.preview?.audioBase64 && (
                    <audio
                      controls
                      src={`data:${
                        panel.preview.audioMimeType || "audio/wav"
                      };base64,${panel.preview.audioBase64}`}
                      className="w-full h-9"
                    />
                  )}
                  <p
                    dir="auto"
                    className="text-sm text-foreground leading-relaxed whitespace-pre-wrap"
                  >
                    {panel.preview?.ttsText || panel.content}
                  </p>
                </div>
              )}

            {!svgMarkup &&
              !htmlCode &&
              tableRows.length === 0 &&
              !isAudioArtifact && (
                <div className="p-4 space-y-3" dir="auto">
                  {panel.content.trim() ? (
                    <div className="text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                      {docMarkdown || panel.content}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Panel has no text yet. Switch to Editor to write or type{" "}
                      <span className="font-mono text-[var(--bricks-accent)]">
                        /ai: your prompt :
                      </span>
                    </p>
                  )}
                  {panel.content.trim() && (
                    <div className="pt-2 border-t border-border/60 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          triggerBlobDownload(
                            markdownToCleanHtml(
                              docMarkdown || panel.content,
                              panel.title
                            ),
                            `${baseSlug}.doc`,
                            "application/msword;charset=utf-8"
                          )
                        }
                        className="px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-secondary text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <FileText className="w-3 h-3 text-[var(--bricks-accent)]" />
                        Word (.doc)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          printHtmlAsPdf(
                            markdownToCleanHtml(
                              docMarkdown || panel.content,
                              panel.title
                            )
                          )
                        }
                        className="px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-secondary text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <Printer className="w-3 h-3 text-[var(--bricks-accent)]" />
                        Print / PDF
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          triggerBlobDownload(
                            docMarkdown || panel.content,
                            `${baseSlug}.md`,
                            "text/markdown;charset=utf-8"
                          )
                        }
                        className="px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-secondary text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3 h-3" />
                        Markdown
                      </button>
                    </div>
                  )}
                </div>
              )}
          </div>
        )}

      </div>
    </section>
  );
}
