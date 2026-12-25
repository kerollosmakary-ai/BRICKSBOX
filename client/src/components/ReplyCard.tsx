import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { BrixxMessage, ToolType } from "@shared/schema";
import {
  cycleFontSize,
  type BricksPrefs,
  type ToolbarMacro,
} from "@/lib/bricksPrefs";
import {
  canPlayMessage,
  downloadSvgAsPng,
  expandMacroSnippet,
  extractSpeakableText,
  hasInlineStyle,
  markdownToCleanHtml,
  printHtmlAsPdf,
  resolvePreviewKind,
  safeHttpsUrl,
  sanitizeSvg,
  tableToCsv,
  toggleInlineStyle,
  triggerBlobDownload,
  tryParseJsonObject,
  type InlineStyleKind,
} from "@/lib/outputRenderers";
import { extractInfographicDataFromSvg } from "@/lib/infographicExport";
import { InfographicSection } from "./InfographicSection";
import { ScrollableEditorToolbar } from "./ScrollableEditorToolbar";
import {
  Bug,
  Check,
  ChevronDown,
  ChevronRight,
  Clipboard,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileText,
  GitBranch,
  ImageDown,
  Loader2,
  MousePointerClick,
  Pause,
  Play,
  Printer,
  SlidersHorizontal,
  Smartphone,
  Square,
  StickyNote,
  X,
} from "lucide-react";

export interface RefineRequestPayload {
  msgId?: string;
  targetOutput: string;
  direction: string;
  selectedArea?: string;
  selectionScope: "all" | "selection";
  viewContext: "preview" | "code";
}

export interface ActiveRefineTarget {
  msgId: string;
  targetOutput: string;
  selectionScope: "all" | "selection";
  selectedArea?: string;
  selectionLabel?: string;
  viewContext: "preview" | "code";
}

interface ReplyCardProps {
  msg: BrixxMessage;
  toolType: ToolType;
  workspaceName: string;
  prefs: BricksPrefs;
  onUpdatePrefs: (patch: Partial<BricksPrefs>) => void;
  isBusy: boolean;
  isFixed?: boolean;
  isActiveRefine: boolean;
  isAudioLoading: boolean;
  isPlayingThis: boolean;
  isCopied: boolean;
  canPrevVersion?: boolean;
  canNextVersion?: boolean;
  versionLabel?: string;
  onPrevVersion?: () => void;
  onNextVersion?: () => void;
  onPlay: (msg: BrixxMessage) => void;
  onStop: () => void;
  onDownload: (msg: BrixxMessage) => void;
  onDownloadAudioFormat?: (msg: BrixxMessage, format: "wav" | "mp3") => void;
  onCopy: (text: string, msgId: string) => void;
  onPasteToInput: (text: string) => void;
  onSave: () => void;
  onShare: (text: string) => void;
  onRefineClick: (target: ActiveRefineTarget) => void;
  onSyncRefineTarget: (target: ActiveRefineTarget | null, focusInput?: boolean) => void;
  onDebug: (targetOutput: string) => void;
  onRunAiMacro: (macroPrompt: string, payload: RefineRequestPayload) => void;
  onUpdateOutput: (msgId: string, nextOutput: string) => void;
  onNotify?: (msg: string) => void;
}

interface AreaSelection {
  id: string;
  label: string;
  text: string;
  range?: { start: number; end: number };
}

type InlineEditTarget =
  | { kind: "doc-line"; id: string; lineIndex: number }
  | { kind: "text-para"; id: string; paraIndex: number }
  | { kind: "code-line"; id: string; lineIndex: number }
  | { kind: "table-header"; id: string; colIndex: number }
  | { kind: "table-cell"; id: string; rowIndex: number; colIndex: number }
  | { kind: "link-title"; id: string; linkIndex: number }
  | { kind: "part-text"; id: string; originalText: string; label: string; mode: "svg" | "html" };

function extractSvgSelectableParts(svg: string | null): AreaSelection[] {
  if (!svg || typeof DOMParser === "undefined") return [];
  try {
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    const items: AreaSelection[] = [];
    const seen = new Set<string>();
    const textNodes = Array.from(doc.querySelectorAll("text, tspan"));
    for (const node of textNodes) {
      const txt = (node.textContent || "").trim();
      if (txt && txt.length >= 2 && !seen.has(txt)) {
        seen.add(txt);
        items.push({
          id: `svg-text-${items.length}`,
          label: txt.length > 26 ? `${txt.slice(0, 26)}…` : txt,
          text: txt,
        });
      }
      if (items.length >= 10) break;
    }
    const groups = Array.from(doc.querySelectorAll("g[id]"));
    for (const g of groups) {
      const gid = g.getAttribute("id")?.trim();
      if (gid && !seen.has(gid)) {
        seen.add(gid);
        items.push({
          id: `svg-group-${items.length}`,
          label: `Section: ${gid}`,
          text: `SVG group <g id="${gid}">`,
        });
      }
      if (items.length >= 14) break;
    }
    return items;
  } catch {
    return [];
  }
}

function extractNoteTextFromRaw(rawOutput: string, fallbackPreview?: BrixxMessage["preview"]): string {
  const parsed = tryParseJsonObject(rawOutput);
  if (parsed && !Array.isArray(parsed)) {
    const candidate =
      parsed.normalized_script ??
      parsed.script ??
      parsed.ttsText ??
      parsed.documentMarkdown ??
      parsed.codeContent ??
      parsed.code ??
      parsed.text ??
      parsed.spoken_text;
    if (typeof candidate === "string") return candidate;
  }
  if (fallbackPreview?.documentMarkdown) return fallbackPreview.documentMarkdown;
  if (fallbackPreview?.ttsText) return fallbackPreview.ttsText;
  return rawOutput;
}

function applyNoteTextToRaw(nextNote: string, currentRaw: string): string {
  const parsed = tryParseJsonObject(currentRaw);
  if (parsed && !Array.isArray(parsed)) {
    const keys = [
      "normalized_script",
      "script",
      "ttsText",
      "documentMarkdown",
      "codeContent",
      "code",
      "text",
      "spoken_text",
    ];
    for (const k of keys) {
      if (typeof parsed[k] === "string") {
        return JSON.stringify({ ...parsed, [k]: nextNote }, null, 2);
      }
    }
  }
  return nextNote;
}

function renderFormattedInline(text: string, keyPrefix = "fmt"): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRegex =
    /(<u>[\s\S]*?<\/u>|<(?:strong|b)>[\s\S]*?<\/(?:strong|b)>|<(?:em|i)>[\s\S]*?<\/(?:em|i)>|\*\*[^*\n]+?\*\*|\*[^*\n]+?\*)/gi;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    const currentKey = `${keyPrefix}-${tokenIdx++}`;
    if (/^<u>/i.test(token)) {
      nodes.push(
        <u key={currentKey} className="underline underline-offset-2">
          {renderFormattedInline(token.slice(3, -4), currentKey)}
        </u>
      );
    } else if (/^<strong>/i.test(token)) {
      nodes.push(
        <strong key={currentKey} className="font-bold">
          {renderFormattedInline(token.slice(8, -9), currentKey)}
        </strong>
      );
    } else if (/^<b>/i.test(token)) {
      nodes.push(
        <strong key={currentKey} className="font-bold">
          {renderFormattedInline(token.slice(3, -4), currentKey)}
        </strong>
      );
    } else if (/^<em>/i.test(token)) {
      nodes.push(
        <em key={currentKey} className="italic">
          {renderFormattedInline(token.slice(4, -5), currentKey)}
        </em>
      );
    } else if (/^<i>/i.test(token)) {
      nodes.push(
        <em key={currentKey} className="italic">
          {renderFormattedInline(token.slice(3, -4), currentKey)}
        </em>
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={currentKey} className="font-bold">
          {renderFormattedInline(token.slice(2, -2), currentKey)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={currentKey} className="italic">
          {renderFormattedInline(token.slice(1, -1), currentKey)}
        </em>
      );
    } else {
      nodes.push(<Fragment key={currentKey}>{token}</Fragment>);
    }
    lastIdx = match.index + token.length;
  }

  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }
  return nodes.length > 0 ? nodes : [text];
}

function extractHtmlSelectableParts(html: string | null): AreaSelection[] {
  if (!html || typeof DOMParser === "undefined") return [];
  try {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const items: AreaSelection[] = [];
    const seen = new Set<string>();
    const elements = Array.from(
      doc.querySelectorAll("header, nav, h1, h2, h3, section, form, table, footer, button")
    );
    for (const el of elements) {
      const tag = el.tagName.toLowerCase();
      const text = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (!text) continue;
      const snippet = el.outerHTML.slice(0, 500);
      const key = `${tag}:${text.slice(0, 32)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        id: `html-part-${items.length}`,
        label: `<${tag}> ${text.slice(0, 24)}${text.length > 24 ? "…" : ""}`,
        text: snippet,
      });
      if (items.length >= 10) break;
    }
    return items;
  } catch {
    return [];
  }
}

export function ReplyCard({
  msg,
  toolType,
  workspaceName,
  prefs,
  onUpdatePrefs,
  isBusy,
  isFixed = true,
  isActiveRefine,
  isAudioLoading,
  isPlayingThis,
  isCopied,
  canPrevVersion = false,
  canNextVersion = false,
  versionLabel,
  onPrevVersion,
  onNextVersion,
  onPlay,
  onStop,
  onDownload,
  onDownloadAudioFormat,
  onCopy,
  onPasteToInput,
  onSave,
  onShare,
  onRefineClick,
  onSyncRefineTarget,
  onDebug,
  onRunAiMacro,
  onUpdateOutput,
  onNotify,
}: ReplyCardProps) {
  const kind = resolvePreviewKind(msg);
  // Default to clear Note Canvas for plain text/tts/document notes, Preview for visual/table/html outputs
  const [viewMode, setViewMode] = useState<"note" | "preview" | "raw">(() =>
    kind === "text" || kind === "tts" || kind === "document" ? "note" : "preview"
  );
  const [showActionsTrace, setShowActionsTrace] = useState(false);
  const [showSyncedCode, setShowSyncedCode] = useState(false);
  const [showMermaidCode, setShowMermaidCode] = useState(false);

  // Editable raw output buffer + card-level Undo/Redo history
  const [draftRaw, setDraftRaw] = useState(msg.toolOutput || "");
  const [editStack, setEditStack] = useState<string[]>([msg.toolOutput || ""]);
  const [editPos, setEditPos] = useState(0);
  const lastCommittedRawRef = useRef(msg.toolOutput || "");
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    const incoming = msg.toolOutput || "";
    lastCommittedRawRef.current = incoming;
    setDraftRaw(incoming);
    setEditStack([incoming]);
    setEditPos(0);
    setSelectedArea(null);
    setExactSelectedInput("");
    setInlineTarget(null);
    setInlineDraft("");
    setLiveCodeRange(null);
    setLiveNoteRange(null);
  }, [msg.id]);

  useEffect(() => {
    const incoming = msg.toolOutput || "";
    if (incoming !== lastCommittedRawRef.current) {
      lastCommittedRawRef.current = incoming;
      setDraftRaw(incoming);
      setEditStack((prev) => {
        const sliced = prev.slice(0, editPos + 1);
        if (sliced[sliced.length - 1] === incoming) return sliced;
        const next = [...sliced, incoming].slice(-40);
        setEditPos(next.length - 1);
        return next;
      });
    }
  }, [msg.toolOutput]);

  useEffect(() => {
    return () => {
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    };
  }, []);

  const recordAndSyncOutput = (val: string) => {
    if (val !== lastCommittedRawRef.current) {
      lastCommittedRawRef.current = val;
      setEditStack((prev) => {
        const sliced = prev.slice(0, editPos + 1);
        if (sliced[sliced.length - 1] === val) return sliced;
        const next = [...sliced, val].slice(-40);
        setEditPos(next.length - 1);
        return next;
      });
      onUpdateOutput(msg.id, val);
    }
  };

  const flushRawSync = (val: string) => {
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    recordAndSyncOutput(val);
  };

  // Inline selection state (always ready; connects exact selection directly with bottom prompt input)
  const [selectedArea, setSelectedArea] = useState<AreaSelection | null>(null);
  const [exactSelectedInput, setExactSelectedInput] = useState("");
  const [inlineTarget, setInlineTarget] = useState<InlineEditTarget | null>(null);
  const [inlineDraft, setInlineDraft] = useState("");
  const [liveCodeRange, setLiveCodeRange] = useState<{ start: number; end: number } | null>(null);
  const [liveNoteRange, setLiveNoteRange] = useState<{ start: number; end: number } | null>(null);

  const codeTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const noteTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const inlineInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const showPlayControls = canPlayMessage(msg);
  const rawOutput = draftRaw;
  const noteText = useMemo(
    () => extractNoteTextFromRaw(draftRaw, msg.preview),
    [draftRaw, msg.preview]
  );
  const rawJsonLabel = toolType === "json_script" ? "JSON" : "Code";

  const svgMarkup = sanitizeSvg(msg.preview?.svgMarkup || rawOutput);
  const htmlCode =
    msg.preview?.htmlContent ||
    (kind === "html" ? msg.preview?.codeContent || rawOutput : null);

  const parsedObj = tryParseJsonObject(rawOutput);
  const tableHeaders: string[] =
    msg.preview?.tableHeaders ||
    (parsedObj && !Array.isArray(parsedObj) && Array.isArray(parsedObj.headers)
      ? parsedObj.headers.map(String)
      : []);
  const tableRows: string[][] =
    msg.preview?.tableRows ||
    (parsedObj && !Array.isArray(parsedObj) && Array.isArray(parsedObj.rows)
      ? parsedObj.rows.map((r) => (Array.isArray(r) ? r.map(String) : [String(r)]))
      : []);

  const links =
    msg.preview?.links ||
    (parsedObj && !Array.isArray(parsedObj) && Array.isArray(parsedObj.links)
      ? parsedObj.links
          .filter(
            (l) =>
              l &&
              typeof l === "object" &&
              typeof (l as { url?: unknown }).url === "string"
          )
          .map((l) => {
            const obj = l as { title?: unknown; url: string; description?: unknown };
            return {
              title: String(obj.title || obj.url),
              url: obj.url,
              description: obj.description ? String(obj.description) : undefined,
            };
          })
      : []);

  const docMarkdown =
    (parsedObj &&
    !Array.isArray(parsedObj) &&
    typeof parsedObj.documentMarkdown === "string"
      ? parsedObj.documentMarkdown
      : msg.preview?.documentMarkdown) || "";
  const docTitle = msg.preview?.documentTitle || workspaceName;
  const baseSlug =
    workspaceName.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "bricks-output";

  // Card blocks & text highlights are always directly selectable without toggling extra mode buttons
  const isSelectingArea = true;
  const hasSelectedPart = Boolean(selectedArea && exactSelectedInput.trim());
  const selectionScope: "all" | "selection" = hasSelectedPart ? "selection" : "all";

  const svgParts = useMemo(
    () => (kind === "image" ? extractSvgSelectableParts(svgMarkup) : []),
    [kind, svgMarkup]
  );
  const htmlParts = useMemo(
    () => (kind === "html" ? extractHtmlSelectableParts(htmlCode) : []),
    [kind, htmlCode]
  );

  const jsonKeyParts = useMemo<AreaSelection[]>(() => {
    if (!parsedObj || Array.isArray(parsedObj)) return [];
    return Object.entries(parsedObj)
      .slice(0, 10)
      .map(([k, v]) => ({
        id: `json-key-${k}`,
        label: k,
        text: JSON.stringify({ [k]: v }, null, 2),
      }));
  }, [parsedObj]);

  const buildTarget = (
    override?: Partial<ActiveRefineTarget>
  ): ActiveRefineTarget => {
    const resolvedScope = override?.selectionScope ?? selectionScope;
    return {
      msgId: msg.id,
      targetOutput: draftRaw,
      selectionScope: resolvedScope,
      selectedArea:
        resolvedScope === "selection"
          ? (override?.selectedArea ?? exactSelectedInput)
          : undefined,
      selectionLabel:
        resolvedScope === "selection"
          ? (override?.selectionLabel ?? selectedArea?.label)
          : undefined,
      viewContext: viewMode === "raw" ? "code" : "preview",
      ...override,
    };
  };

  const applySelection = (
    candidate: AreaSelection | null,
    syncTarget = true,
    focusUsualInput = false
  ) => {
    setSelectedArea(candidate);
    const nextExact = candidate?.text ?? "";
    setExactSelectedInput(nextExact);
    if (!candidate) {
      setLiveCodeRange(null);
    } else if (candidate.range) {
      setLiveCodeRange(candidate.range);
    }

    if (candidate) {
      if (syncTarget || isActiveRefine) {
        onSyncRefineTarget(
          buildTarget({
            selectionScope: "selection",
            selectedArea: nextExact,
            selectionLabel: candidate.label,
          }),
          focusUsualInput
        );
      }
    } else if (syncTarget || isActiveRefine) {
      onSyncRefineTarget(
        isActiveRefine
          ? buildTarget({
              selectionScope: "all",
              selectedArea: undefined,
              selectionLabel: undefined,
            })
          : null,
        false
      );
    }
  };

  const toggleBlockSelection = (candidate: AreaSelection) => {
    // Allow highlighting/copying inside a block without overwriting a text selection
    const browserSel = window.getSelection()?.toString();
    if (browserSel && browserSel.trim().length >= 2) {
      return;
    }
    if (selectedArea?.id === candidate.id) {
      applySelection(null, true, false);
    } else {
      applySelection(candidate, true, false);
    }
  };

  const captureBrowserTextSelection = () => {
    const sel = window.getSelection()?.toString();
    if (sel && sel.trim().length >= 1) {
      applySelection(
        {
          id: `highlight-${sel.slice(0, 24)}`,
          label: `Highlighted (${sel.length} chars)`,
          text: sel,
        },
        true,
        false
      );
    }
  };

  // Automatically captures exact highlighted text & range in the JSON / Code text editor
  const handleCodeTextareaSelect = () => {
    const el = codeTextareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    if (end <= start) return;
    setLiveCodeRange({ start, end });
    const exactSlice = el.value.slice(start, end);
    if (!exactSlice.trim()) return;
    const startLine = el.value.slice(0, start).split("\n").length;
    const endLine = el.value.slice(0, end).split("\n").length;
    const lineLabel =
      startLine === endLine ? `Line ${startLine}` : `Lines ${startLine}–${endLine}`;
    applySelection(
      {
        id: `code-range-${start}-${end}`,
        label: `${lineLabel} (${start}:${end})`,
        text: exactSlice,
        range: { start, end },
      },
      true,
      false
    );
  };

  const handleDirectJsonChange = (nextVal: string) => {
    setDraftRaw(nextVal);
    if (isActiveRefine) {
      onSyncRefineTarget(buildTarget({ targetOutput: nextVal }), false);
    }
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => {
      recordAndSyncOutput(nextVal);
    }, 350);
  };

  // Capture exact selection inside clear Note Canvas textarea
  const handleNoteTextareaSelect = () => {
    const el = noteTextareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    setLiveNoteRange({ start, end });
    if (end <= start) return;
    const exactSlice = el.value.slice(start, end);
    if (!exactSlice.trim()) return;
    const startLine = el.value.slice(0, start).split("\n").length;
    const endLine = el.value.slice(0, end).split("\n").length;
    const lineLabel =
      startLine === endLine ? `Note line ${startLine}` : `Note lines ${startLine}–${endLine}`;
    applySelection(
      {
        id: `note-range-${start}-${end}`,
        label: lineLabel,
        text: exactSlice,
      },
      true,
      false
    );
  };

  const handleNoteTextChange = (nextNote: string) => {
    const nextRaw = applyNoteTextToRaw(nextNote, draftRaw);
    handleDirectJsonChange(nextRaw);
  };

  const focusElementWithKeyboard = (
    el: HTMLInputElement | HTMLTextAreaElement | null
  ) => {
    if (!el) return;
    el.focus();
    const len = el.value.length;
    try {
      el.setSelectionRange(len, len);
    } catch {
      // Ignore if input type does not support selection range
    }
  };

  const openInlineEditor = (
    target: InlineEditTarget,
    initialValue: string,
    selectionLabel: string
  ) => {
    flushSync(() => {
      setInlineTarget(target);
      setInlineDraft(initialValue);
      applySelection(
        {
          id: target.id,
          label: selectionLabel,
          text: initialValue,
        },
        true,
        false
      );
    });
    focusElementWithKeyboard(inlineInputRef.current);
  };

  const cancelInlineEditor = () => {
    setInlineTarget(null);
    setInlineDraft("");
  };

  const commitInlineEditor = (valueOverride?: string) => {
    if (!inlineTarget) return;
    const nextVal = valueOverride ?? inlineDraft;
    let nextOutput = draftRaw;

    if (inlineTarget.kind === "doc-line") {
      const mdSource = docMarkdown || rawOutput;
      const lines = mdSource.split(/\r?\n/);
      lines[inlineTarget.lineIndex] = nextVal;
      const updatedMd = lines.join("\n");
      if (parsedObj && !Array.isArray(parsedObj) && typeof parsedObj.documentMarkdown === "string") {
        nextOutput = JSON.stringify({ ...parsedObj, documentMarkdown: updatedMd }, null, 2);
      } else {
        nextOutput = updatedMd;
      }
    } else if (inlineTarget.kind === "text-para") {
      const currentFull = (() => {
        if (parsedObj && !Array.isArray(parsedObj)) {
          const c =
            parsedObj.normalized_script ??
            parsedObj.script ??
            parsedObj.ttsText ??
            parsedObj.text ??
            parsedObj.spoken_text;
          if (typeof c === "string" && c.trim()) return c.trim();
        }
        if (rawOutput.trim() && !rawOutput.trim().startsWith("{")) {
          return rawOutput;
        }
        return msg.preview?.ttsText || extractSpeakableText(msg) || rawOutput;
      })();
      const paras = currentFull.split(/\r?\n+/).filter((p) => p.trim().length > 0);
      paras[inlineTarget.paraIndex] = nextVal;
      const updatedText = paras.join("\n\n");
      nextOutput = applyNoteTextToRaw(updatedText, draftRaw);
    } else if (inlineTarget.kind === "code-line") {
      const codeSource = msg.preview?.codeContent || rawOutput;
      const lines = codeSource.split(/\r?\n/);
      lines[inlineTarget.lineIndex] = nextVal;
      const updatedCode = lines.join("\n");
      if (parsedObj && !Array.isArray(parsedObj)) {
        const key =
          typeof parsedObj.codeContent === "string"
            ? "codeContent"
            : typeof parsedObj.code === "string"
              ? "code"
              : typeof parsedObj.source_code === "string"
                ? "source_code"
                : null;
        nextOutput = key
          ? JSON.stringify({ ...parsedObj, [key]: updatedCode }, null, 2)
          : updatedCode;
      } else {
        nextOutput = updatedCode;
      }
    } else if (inlineTarget.kind === "table-header") {
      const nextHeaders = [...tableHeaders];
      nextHeaders[inlineTarget.colIndex] = nextVal;
      if (parsedObj && !Array.isArray(parsedObj)) {
        nextOutput = JSON.stringify(
          { ...parsedObj, headers: nextHeaders, rows: tableRows },
          null,
          2
        );
      } else {
        nextOutput = JSON.stringify({ headers: nextHeaders, rows: tableRows }, null, 2);
      }
    } else if (inlineTarget.kind === "table-cell") {
      const nextRows = tableRows.map((r, rIdx) =>
        rIdx === inlineTarget.rowIndex
          ? r.map((cell, cIdx) => (cIdx === inlineTarget.colIndex ? nextVal : cell))
          : r
      );
      if (parsedObj && !Array.isArray(parsedObj)) {
        nextOutput = JSON.stringify(
          { ...parsedObj, headers: tableHeaders, rows: nextRows },
          null,
          2
        );
      } else {
        nextOutput = JSON.stringify({ headers: tableHeaders, rows: nextRows }, null, 2);
      }
    } else if (inlineTarget.kind === "link-title") {
      const nextLinks = links.map((lnk, idx) =>
        idx === inlineTarget.linkIndex ? { ...lnk, title: nextVal } : lnk
      );
      if (parsedObj && !Array.isArray(parsedObj)) {
        nextOutput = JSON.stringify({ ...parsedObj, links: nextLinks }, null, 2);
      } else {
        nextOutput = JSON.stringify({ links: nextLinks }, null, 2);
      }
    } else if (inlineTarget.kind === "part-text") {
      if (inlineTarget.originalText && draftRaw.includes(inlineTarget.originalText)) {
        nextOutput = draftRaw.replace(inlineTarget.originalText, nextVal);
      } else if (
        inlineTarget.mode === "html" &&
        parsedObj &&
        !Array.isArray(parsedObj) &&
        typeof parsedObj.htmlContent === "string" &&
        parsedObj.htmlContent.includes(inlineTarget.originalText)
      ) {
        nextOutput = JSON.stringify(
          {
            ...parsedObj,
            htmlContent: parsedObj.htmlContent.replace(inlineTarget.originalText, nextVal),
          },
          null,
          2
        );
      } else if (
        inlineTarget.mode === "svg" &&
        parsedObj &&
        !Array.isArray(parsedObj) &&
        typeof parsedObj.svgMarkup === "string" &&
        parsedObj.svgMarkup.includes(inlineTarget.originalText)
      ) {
        nextOutput = JSON.stringify(
          {
            ...parsedObj,
            svgMarkup: parsedObj.svgMarkup.replace(inlineTarget.originalText, nextVal),
          },
          null,
          2
        );
      }
    }

    setDraftRaw(nextOutput);
    flushRawSync(nextOutput);
    setExactSelectedInput(nextVal);
    if (selectedArea) {
      setSelectedArea({ ...selectedArea, text: nextVal });
    }
    setInlineTarget(null);
    setInlineDraft("");
  };

  // Active formatting text & Bold/Italic/Underline toggle support across Note, Preview, and JSON/Code editor
  const preferHtmlFormatting = kind === "html";
  const activeFormatSample = (() => {
    if (viewMode === "raw" && liveCodeRange && liveCodeRange.end > liveCodeRange.start) {
      return draftRaw.slice(liveCodeRange.start, liveCodeRange.end);
    }
    if (viewMode === "note" && liveNoteRange && liveNoteRange.end > liveNoteRange.start) {
      return noteText.slice(liveNoteRange.start, liveNoteRange.end);
    }
    if (exactSelectedInput) return exactSelectedInput;
    if (selectedArea?.text) return selectedArea.text;
    return "";
  })();

  const isBoldActive = Boolean(activeFormatSample && hasInlineStyle(activeFormatSample, "bold"));
  const isItalicActive = Boolean(activeFormatSample && hasInlineStyle(activeFormatSample, "italic"));
  const isUnderlineActive = Boolean(
    activeFormatSample && hasInlineStyle(activeFormatSample, "underline")
  );
  const canApplyFormatting = Boolean(
    !isBusy &&
      ((viewMode === "raw" &&
        liveCodeRange &&
        liveCodeRange.end > liveCodeRange.start &&
        draftRaw.slice(liveCodeRange.start, liveCodeRange.end).trim().length > 0) ||
        (viewMode === "note" &&
          liveNoteRange &&
          liveNoteRange.end > liveNoteRange.start &&
          noteText.slice(liveNoteRange.start, liveNoteRange.end).trim().length > 0) ||
        (selectedArea?.text && selectedArea.text.trim().length > 0) ||
        exactSelectedInput.trim().length > 0)
  );

  const insertTextIntoActiveCanvas = (snippet: string) => {
    if (!snippet) return;
    if (viewMode === "raw") {
      const el = codeTextareaRef.current;
      const start = el ? (el.selectionStart ?? draftRaw.length) : (liveCodeRange?.start ?? draftRaw.length);
      const end = el ? (el.selectionEnd ?? start) : (liveCodeRange?.end ?? start);
      const nextRaw = draftRaw.slice(0, start) + snippet + draftRaw.slice(end);
      const cursor = start + snippet.length;
      setDraftRaw(nextRaw);
      setLiveCodeRange({ start: cursor, end: cursor });
      flushRawSync(nextRaw);
      requestAnimationFrame(() => {
        if (codeTextareaRef.current) {
          codeTextareaRef.current.focus();
          codeTextareaRef.current.setSelectionRange(cursor, cursor);
        }
      });
      return;
    }

    // In Note or Preview view, insert directly into the clean Note text and sync back
    if (viewMode === "preview") {
      setViewMode("note");
    }
    const el = noteTextareaRef.current;
    const start = el ? (el.selectionStart ?? noteText.length) : (liveNoteRange?.start ?? noteText.length);
    const end = el ? (el.selectionEnd ?? start) : (liveNoteRange?.end ?? start);
    const nextNote = noteText.slice(0, start) + snippet + noteText.slice(end);
    const nextRaw = applyNoteTextToRaw(nextNote, draftRaw);
    const cursor = start + snippet.length;
    setDraftRaw(nextRaw);
    setLiveNoteRange({ start: cursor, end: cursor });
    flushRawSync(nextRaw);
    requestAnimationFrame(() => {
      if (noteTextareaRef.current) {
        noteTextareaRef.current.focus();
        noteTextareaRef.current.setSelectionRange(cursor, cursor);
      }
    });
  };

  const handleToolbarPaste = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip) {
        onNotify?.("Clipboard is empty");
        return;
      }
      insertTextIntoActiveCanvas(clip);
      onNotify?.("Pasted!");
    } catch {
      onNotify?.("Use Ctrl+V / Cmd+V to paste in this browser");
    }
  };

  const handleRunMacro = (macro: ToolbarMacro) => {
    if (macro.kind === "insert") {
      const expanded = expandMacroSnippet(macro.content, workspaceName);
      insertTextIntoActiveCanvas(expanded);
      onNotify?.(`Inserted: ${macro.label}`);
    } else {
      flushRawSync(draftRaw);
      onRunAiMacro(macro.content, {
        msgId: msg.id,
        targetOutput: draftRaw,
        direction: macro.content,
        selectedArea: hasSelectedPart ? exactSelectedInput : undefined,
        selectionScope,
        viewContext: viewMode === "raw" ? "code" : "preview",
      });
    }
  };

  const handleToggleFormatting = (style: InlineStyleKind) => {
    if (isBusy) return;

    // 1. Direct range selection inside clear Note Canvas textarea
    if (viewMode === "note") {
      const el = noteTextareaRef.current;
      const start =
        el && el.selectionEnd > el.selectionStart
          ? el.selectionStart
          : (liveNoteRange?.start ?? 0);
      const end =
        el && el.selectionEnd > el.selectionStart
          ? el.selectionEnd
          : (liveNoteRange?.end ?? 0);
      if (end > start && end <= noteText.length) {
        const slice = noteText.slice(start, end);
        const formatted = toggleInlineStyle(slice, style, preferHtmlFormatting);
        const nextNote = noteText.slice(0, start) + formatted + noteText.slice(end);
        const nextRaw = applyNoteTextToRaw(nextNote, draftRaw);
        const newEnd = start + formatted.length;
        setDraftRaw(nextRaw);
        setLiveNoteRange({ start, end: newEnd });
        setExactSelectedInput(formatted);
        flushRawSync(nextRaw);
        requestAnimationFrame(() => {
          if (noteTextareaRef.current) {
            noteTextareaRef.current.focus();
            noteTextareaRef.current.setSelectionRange(start, newEnd);
          }
        });
        return;
      }
    }

    // 2. Direct range selection inside JSON / Code textarea
    if (viewMode === "raw") {
      const el = codeTextareaRef.current;
      const start =
        el && el.selectionEnd > el.selectionStart
          ? el.selectionStart
          : (liveCodeRange?.start ?? selectedArea?.range?.start ?? 0);
      const end =
        el && el.selectionEnd > el.selectionStart
          ? el.selectionEnd
          : (liveCodeRange?.end ?? selectedArea?.range?.end ?? 0);

      if (end > start && end <= draftRaw.length) {
        const slice = draftRaw.slice(start, end);
        const formatted = toggleInlineStyle(slice, style, preferHtmlFormatting);
        const nextOutput =
          draftRaw.slice(0, start) + formatted + draftRaw.slice(end);
        const newEnd = start + formatted.length;
        const startLine = nextOutput.slice(0, start).split("\n").length;
        const endLine = nextOutput.slice(0, newEnd).split("\n").length;
        const lineLabel =
          startLine === endLine ? `Line ${startLine}` : `Lines ${startLine}–${endLine}`;
        const updatedSel: AreaSelection = {
          id: `code-range-${start}-${newEnd}`,
          label: `${lineLabel} (${start}:${newEnd})`,
          text: formatted,
          range: { start, end: newEnd },
        };
        setDraftRaw(nextOutput);
        setLiveCodeRange({ start, end: newEnd });
        setSelectedArea(updatedSel);
        setExactSelectedInput(formatted);
        flushRawSync(nextOutput);
        if (isActiveRefine) {
          onSyncRefineTarget(
            buildTarget({
              targetOutput: nextOutput,
              selectionScope: "selection",
              selectedArea: formatted,
              selectionLabel: updatedSel.label,
            }),
            false
          );
        }
        requestAnimationFrame(() => {
          if (codeTextareaRef.current) {
            codeTextareaRef.current.focus();
            codeTextareaRef.current.setSelectionRange(start, newEnd);
          }
        });
        return;
      }
    }

    // 3. Preview / selected snippet or JSON string replacement
    const targetText = exactSelectedInput || selectedArea?.text || "";
    if (!targetText.trim()) return;
    const formatted = toggleInlineStyle(targetText, style, preferHtmlFormatting);

    let nextOutput = draftRaw;
    let replacedInOutput = false;

    if (selectedArea?.range) {
      const { start, end } = selectedArea.range;
      nextOutput = draftRaw.slice(0, start) + formatted + draftRaw.slice(end);
      replacedInOutput = true;
    } else if (draftRaw.includes(targetText)) {
      const idx = draftRaw.indexOf(targetText);
      nextOutput =
        draftRaw.slice(0, idx) + formatted + draftRaw.slice(idx + targetText.length);
      replacedInOutput = true;
    } else {
      const jsonEscaped = JSON.stringify(targetText).slice(1, -1);
      const formattedEscaped = JSON.stringify(formatted).slice(1, -1);
      if (jsonEscaped && draftRaw.includes(jsonEscaped)) {
        const idx = draftRaw.indexOf(jsonEscaped);
        nextOutput =
          draftRaw.slice(0, idx) +
          formattedEscaped +
          draftRaw.slice(idx + jsonEscaped.length);
        replacedInOutput = true;
      }
    }

    const updatedSel: AreaSelection = {
      ...(selectedArea || { id: "formatted-sel", label: "Selected text", text: targetText }),
      text: formatted,
      ...(selectedArea?.range
        ? {
            range: {
              start: selectedArea.range.start,
              end: selectedArea.range.start + formatted.length,
            },
          }
        : {}),
    };

    setSelectedArea(updatedSel);
    setExactSelectedInput(formatted);
    if (replacedInOutput) {
      setDraftRaw(nextOutput);
      flushRawSync(nextOutput);
    }
    if (isActiveRefine) {
      onSyncRefineTarget(
        buildTarget({
          targetOutput: replacedInOutput ? nextOutput : draftRaw,
          selectionScope: "selection",
          selectedArea: formatted,
          selectionLabel: updatedSel.label,
        }),
        false
      );
    }
  };

  const canUndoCard = editPos > 0 || canPrevVersion;
  const canRedoCard = editPos < editStack.length - 1 || canNextVersion;

  const handleCardUndo = () => {
    if (editPos > 0) {
      const nextPos = editPos - 1;
      const val = editStack[nextPos];
      setEditPos(nextPos);
      setDraftRaw(val);
      lastCommittedRawRef.current = val;
      onUpdateOutput(msg.id, val);
    } else if (canPrevVersion && onPrevVersion) {
      onPrevVersion();
    }
  };

  const handleCardRedo = () => {
    if (editPos < editStack.length - 1) {
      const nextPos = editPos + 1;
      const val = editStack[nextPos];
      setEditPos(nextPos);
      setDraftRaw(val);
      lastCommittedRawRef.current = val;
      onUpdateOutput(msg.id, val);
    } else if (canNextVersion && onNextVersion) {
      onNextVersion();
    }
  };

  const handleViewSwitch = (nextView: "note" | "preview" | "raw") => {
    flushRawSync(draftRaw);
    flushSync(() => {
      setViewMode(nextView);
    });
    if (nextView === "note") {
      focusElementWithKeyboard(noteTextareaRef.current);
    } else if (nextView === "raw") {
      focusElementWithKeyboard(codeTextareaRef.current);
    }
    if (isActiveRefine) {
      onSyncRefineTarget(
        buildTarget({
          viewContext: nextView === "raw" ? "code" : "preview",
        }),
        false
      );
    }
  };

  const handleOpenKeyboard = () => {
    if (viewMode === "note") {
      focusElementWithKeyboard(noteTextareaRef.current);
      return;
    }
    if (viewMode === "raw") {
      focusElementWithKeyboard(codeTextareaRef.current);
      return;
    }
    if (inlineTarget && inlineInputRef.current) {
      focusElementWithKeyboard(inlineInputRef.current);
      return;
    }

    // Preview mode: open inline editor synchronously on the first editable item so mobile keyboard pops open
    if (kind === "document") {
      const mdSource = docMarkdown || rawOutput;
      const lines = mdSource.split(/\r?\n/);
      const firstIdx = Math.max(0, lines.findIndex((l) => l.trim().length > 0));
      openInlineEditor(
        { kind: "doc-line", id: `doc-line-${firstIdx}`, lineIndex: firstIdx },
        lines[firstIdx] ?? "",
        `Line ${firstIdx + 1}`
      );
      return;
    }
    if (kind === "code") {
      const lines = (msg.preview?.codeContent || rawOutput).split(/\r?\n/);
      openInlineEditor(
        { kind: "code-line", id: "code-ln-0", lineIndex: 0 },
        lines[0] ?? "",
        "Line 1"
      );
      return;
    }
    if (kind === "table" && tableRows.length > 0) {
      openInlineEditor(
        { kind: "table-cell", id: "table-cell-0-0", rowIndex: 0, colIndex: 0 },
        tableRows[0]?.[0] ?? "",
        `${tableHeaders[0] || "Col 1"} · Row 1`
      );
      return;
    }
    if (kind === "links" && links.length > 0) {
      openInlineEditor(
        { kind: "link-title", id: "link-item-0", linkIndex: 0 },
        links[0].title,
        links[0].title
      );
      return;
    }
    if (kind === "image" && svgParts.length > 0) {
      openInlineEditor(
        {
          kind: "part-text",
          id: svgParts[0].id,
          originalText: svgParts[0].text,
          label: svgParts[0].label,
          mode: "svg",
        },
        svgParts[0].text,
        svgParts[0].label
      );
      return;
    }
    if (kind === "html" && htmlParts.length > 0) {
      openInlineEditor(
        {
          kind: "part-text",
          id: htmlParts[0].id,
          originalText: htmlParts[0].text,
          label: htmlParts[0].label,
          mode: "html",
        },
        htmlParts[0].text,
        htmlParts[0].label
      );
      return;
    }

    const fallbackText = (() => {
      const p = tryParseJsonObject(rawOutput);
      if (p && !Array.isArray(p)) {
        const c = p.normalized_script ?? p.script ?? p.ttsText ?? p.text ?? p.spoken_text;
        if (typeof c === "string" && c.trim()) return c.trim();
      } else if (rawOutput.trim()) {
        return rawOutput;
      }
      return msg.preview?.ttsText || extractSpeakableText(msg) || rawOutput;
    })();
    const firstPara =
      fallbackText
        .split(/\r?\n+/)
        .map((s) => s.trim())
        .filter(Boolean)[0] ?? fallbackText;
    openInlineEditor(
      { kind: "text-para", id: "text-block-0", paraIndex: 0 },
      firstPara,
      "Paragraph 1"
    );
  };

  const selectableBoxClass = (isSelected: boolean) =>
    isSelectingArea
      ? `cursor-pointer rounded-md transition-all px-1.5 py-0.5 -mx-1.5 ${
          isSelected
            ? "bg-[var(--bricks-accent)]/15 ring-1 ring-[var(--bricks-accent)]"
            : "hover:bg-secondary/60"
        }`
      : "";

  const renderInlineControls = () => (
    <span className="inline-flex items-center gap-1 shrink-0">
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.stopPropagation();
          commitInlineEditor();
        }}
        title="Apply inline edit"
        aria-label="Apply inline edit"
        className="h-6 px-1.5 rounded border border-border bg-secondary hover:bg-secondary/80 text-emerald-400 inline-flex items-center justify-center"
      >
        <Check className="w-3 h-3" />
      </button>
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.stopPropagation();
          cancelInlineEditor();
        }}
        title="Cancel inline edit"
        aria-label="Cancel inline edit"
        className="h-6 px-1.5 rounded border border-border bg-background hover:bg-secondary text-muted-foreground inline-flex items-center justify-center"
      >
        <X className="w-3 h-3" />
      </button>
    </span>
  );

  const renderMarkdownLines = (md: string) => {
    return md.split(/\r?\n/).map((line, i) => {
      const trimmed = line.trim();
      if (!trimmed) return <div key={i} className="h-2" />;
      const blockId = `doc-line-${i}`;
      const isEditingThis =
        inlineTarget?.kind === "doc-line" && inlineTarget.id === blockId;
      const isSelected = selectedArea?.id === blockId;

      if (isEditingThis) {
        return (
          <div key={i} className="flex items-center gap-1.5 py-0.5">
            <input
              ref={(el) => {
                inlineInputRef.current = el;
              }}
              type="text"
              inputMode="text"
              enterKeyHint="done"
              autoFocus
              value={inlineDraft}
              dir="auto"
              onChange={(e) => setInlineDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitInlineEditor();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  cancelInlineEditor();
                }
              }}
              className="flex-1 min-w-0 rounded-md border border-[var(--bricks-accent)] bg-background px-2 py-1 text-xs text-foreground focus:outline-none"
            />
            {renderInlineControls()}
          </div>
        );
      }

      const selectProps = isSelectingArea
        ? {
            onClick: () => {
              const browserSel = window.getSelection()?.toString();
              if (browserSel && browserSel.trim().length >= 2) return;
              openInlineEditor(
                { kind: "doc-line", id: blockId, lineIndex: i },
                line,
                `Line ${i + 1}`
              );
            },
          }
        : {};

      if (trimmed.startsWith("### ")) {
        return (
          <h4
            key={i}
            {...selectProps}
            className={`font-display font-semibold text-xs text-foreground pt-1 ${selectableBoxClass(
              isSelected
            )}`}
          >
            {renderFormattedInline(trimmed.slice(4), `h4-${i}`)}
          </h4>
        );
      }
      if (trimmed.startsWith("## ")) {
        return (
          <h3
            key={i}
            {...selectProps}
            className={`font-display font-semibold text-sm text-foreground pt-1.5 ${selectableBoxClass(
              isSelected
            )}`}
          >
            {renderFormattedInline(trimmed.slice(3), `h3-${i}`)}
          </h3>
        );
      }
      if (trimmed.startsWith("# ")) {
        return (
          <h2
            key={i}
            {...selectProps}
            className={`font-display font-bold text-base text-foreground pb-1 border-b border-border/60 ${selectableBoxClass(
              isSelected
            )}`}
          >
            {renderFormattedInline(trimmed.slice(2), `h2-${i}`)}
          </h2>
        );
      }
      if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
        return (
          <div
            key={i}
            {...selectProps}
            className={`flex items-start gap-2 text-xs text-foreground/90 leading-relaxed ${selectableBoxClass(
              isSelected
            )}`}
          >
            <span className="text-[var(--bricks-accent)] mt-0.5">•</span>
            <span>{renderFormattedInline(trimmed.slice(2), `li-${i}`)}</span>
          </div>
        );
      }
      return (
        <p
          key={i}
          {...selectProps}
          className={`text-xs text-foreground/90 leading-relaxed ${selectableBoxClass(
            isSelected
          )}`}
        >
          {renderFormattedInline(trimmed, `p-${i}`)}
        </p>
      );
    });
  };

  const renderPreviewBody = () => {
    if (
      kind === "image" &&
      (msg.preview?.infographicData || (svgMarkup && !msg.preview?.mermaidCode))
    ) {
      return (
        <InfographicSection
          data={
            msg.preview?.infographicData ||
            extractInfographicDataFromSvg(svgMarkup || "", docTitle)
          }
          baseSlug={baseSlug}
          onNotify={onNotify}
        />
      );
    }

    if (kind === "image" && svgMarkup) {
      return (
        <div className="bg-background/60 h-full flex flex-col">
          <div className="p-3 bg-white flex-1 flex items-center justify-center min-h-[200px]">
            <img
              src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(
                svgMarkup
              )}`}
              alt="Generated visual output"
              referrerPolicy="no-referrer"
              className="w-full h-auto max-h-full object-contain"
            />
          </div>
          {isSelectingArea && svgParts.length > 0 && (
            <div className="px-3 py-2 border-t border-border/70 bg-secondary/25 space-y-1.5 shrink-0">
              <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                <MousePointerClick className="w-3 h-3 text-[var(--bricks-accent)]" />
                Select element to edit inline:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {svgParts.map((part) => {
                  const active = selectedArea?.id === part.id;
                  return (
                    <button
                      key={part.id}
                      type="button"
                      onClick={() =>
                        openInlineEditor(
                          {
                            kind: "part-text",
                            id: part.id,
                            originalText: part.text,
                            label: part.label,
                            mode: "svg",
                          },
                          part.text,
                          part.label
                        )
                      }
                      className={`px-2 py-0.5 rounded-md border text-[11px] transition-colors ${
                        active
                          ? "border-[var(--bricks-accent)] bg-[var(--bricks-accent)]/15 text-foreground font-medium"
                          : "border-border bg-background/70 text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {part.label}
                    </button>
                  );
                })}
              </div>
              {inlineTarget?.kind === "part-text" && inlineTarget.mode === "svg" && (
                <div className="flex items-center gap-1.5 pt-1">
                  <input
                    ref={(el) => {
                      inlineInputRef.current = el;
                    }}
                    type="text"
                    inputMode="text"
                    enterKeyHint="done"
                    autoFocus
                    value={inlineDraft}
                    dir="auto"
                    onChange={(e) => setInlineDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        commitInlineEditor();
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        cancelInlineEditor();
                      }
                    }}
                    className="flex-1 min-w-0 rounded-md border border-[var(--bricks-accent)] bg-background px-2 py-1 text-xs text-foreground focus:outline-none"
                  />
                  {renderInlineControls()}
                </div>
              )}
            </div>
          )}
          <div className="px-3 py-2 border-t border-border/70 bg-secondary/20 flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerBlobDownload(svgMarkup, `${baseSlug}.svg`, "image/svg+xml;charset=utf-8");
                onNotify?.("Downloaded SVG (.svg)");
              }}
              className="px-2.5 py-1 rounded-md border border-border bg-background/70 hover:bg-secondary text-[11px] font-medium text-foreground inline-flex items-center gap-1.5"
            >
              <Download className="w-3 h-3 text-[var(--bricks-accent)]" />
              SVG (.svg)
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  await downloadSvgAsPng(svgMarkup, `${baseSlug}.png`);
                  onNotify?.("Downloaded PNG (.png)");
                } catch (err) {
                  onNotify?.(err instanceof Error ? err.message : "PNG export failed");
                }
              }}
              className="px-2.5 py-1 rounded-md border border-border bg-background/70 hover:bg-secondary text-[11px] font-medium text-foreground inline-flex items-center gap-1.5"
            >
              <ImageDown className="w-3 h-3 text-[var(--bricks-accent)]" />
              PNG (.png)
            </button>
            {msg.preview?.mermaidCode && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    triggerBlobDownload(
                      msg.preview?.mermaidCode || "",
                      `${baseSlug}.mmd`,
                      "text/plain;charset=utf-8"
                    );
                    onNotify?.("Downloaded Mermaid flowchart (.mmd)");
                  }}
                  className="px-2.5 py-1 rounded-md border border-border bg-background/70 hover:bg-secondary text-[11px] font-medium text-foreground inline-flex items-center gap-1.5"
                >
                  <GitBranch className="w-3 h-3 text-[var(--bricks-accent)]" />
                  Mermaid (.mmd)
                </button>
                <button
                  type="button"
                  onClick={() => setShowMermaidCode((v) => !v)}
                  className="px-2 py-1 rounded-md text-[11px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1 ml-auto"
                >
                  {showMermaidCode ? "Hide Mermaid" : "View Mermaid"}
                </button>
              </>
            )}
          </div>
          {showMermaidCode && msg.preview?.mermaidCode && (
            <pre className="px-3 py-2 border-t border-border/60 bg-background/80 text-[11px] font-mono whitespace-pre-wrap break-words text-foreground max-h-40 overflow-y-auto">
              {msg.preview.mermaidCode}
            </pre>
          )}
        </div>
      );
    }

    if (kind === "html" && htmlCode) {
      const isPwaInfographic =
        msg.preview?.exportFormat === "pwa_infographic" ||
        Boolean(msg.preview?.pwaManifestJson);
      return (
        <div className="bg-background/60 h-full flex flex-col">
          <div className="bg-white flex-1 min-h-[220px]">
            <iframe
              title="Live HTML Preview"
              sandbox="allow-scripts"
              srcDoc={htmlCode}
              className="w-full h-full min-h-[220px] border-0"
            />
          </div>
          <div className="px-3 py-2 border-t border-border/70 bg-secondary/25 flex flex-wrap items-center gap-2 shrink-0">
            {isPwaInfographic && (
              <span className="text-[11px] font-medium text-[var(--bricks-accent)] inline-flex items-center gap-1">
                <Smartphone className="w-3.5 h-3.5" />
                Installable PWA Infographic
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                triggerBlobDownload(
                  htmlCode,
                  isPwaInfographic ? `${baseSlug}-pwa.html` : `${baseSlug}.html`,
                  "text/html;charset=utf-8"
                );
                onNotify?.(isPwaInfographic ? "Downloaded PWA Infographic (.html)" : "Downloaded HTML");
              }}
              className="px-2.5 py-1 rounded-md border border-border bg-background/70 hover:bg-secondary text-[11px] font-medium text-foreground inline-flex items-center gap-1.5"
            >
              <Download className="w-3 h-3 text-[var(--bricks-accent)]" />
              {isPwaInfographic ? "Download PWA (.html)" : "Download HTML (.html)"}
            </button>
            {msg.preview?.pwaManifestJson && (
              <button
                type="button"
                onClick={() => {
                  triggerBlobDownload(
                    msg.preview?.pwaManifestJson || "",
                    "manifest.json",
                    "application/manifest+json;charset=utf-8"
                  );
                  onNotify?.("Downloaded manifest.json");
                }}
                className="px-2.5 py-1 rounded-md border border-border bg-background/70 hover:bg-secondary text-[11px] font-medium text-foreground inline-flex items-center gap-1.5"
              >
                <FileCode2 className="w-3 h-3 text-[var(--bricks-accent)]" />
                manifest.json
              </button>
            )}
          </div>
          {msg.preview?.codeContent && (
            <div className="border-t border-border/70 bg-secondary/20 shrink-0">
              <button
                type="button"
                onClick={() => setShowSyncedCode((v) => !v)}
                className="w-full px-3 py-1.5 flex items-center justify-between text-[11px] text-muted-foreground hover:text-foreground"
              >
                <span className="inline-flex items-center gap-1.5 font-mono">
                  {showSyncedCode ? (
                    <ChevronDown className="w-3 h-3" />
                  ) : (
                    <ChevronRight className="w-3 h-3" />
                  )}
                  Code · {msg.preview.codeFilename || msg.preview.codeLanguage || "source"}
                </span>
                <span className="text-[10px]">
                  {showSyncedCode ? "Hide" : "View"}
                </span>
              </button>
              {showSyncedCode && (
                <pre className="px-3 pb-3 max-h-40 overflow-y-auto text-xs font-mono whitespace-pre-wrap break-words leading-relaxed text-foreground">
                  {msg.preview.codeContent}
                </pre>
              )}
            </div>
          )}
          {isSelectingArea && (
            <div className="px-3 py-2 border-t border-border/70 bg-secondary/25 space-y-1.5 shrink-0">
              <div className="text-[11px] text-muted-foreground flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1">
                  <MousePointerClick className="w-3 h-3 text-[var(--bricks-accent)]" />
                  Select page section to edit inline (or switch to {rawJsonLabel}):
                </span>
              </div>
              {htmlParts.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {htmlParts.map((part) => {
                    const active = selectedArea?.id === part.id;
                    return (
                      <button
                        key={part.id}
                        type="button"
                        onClick={() =>
                          openInlineEditor(
                            {
                              kind: "part-text",
                              id: part.id,
                              originalText: part.text,
                              label: part.label,
                              mode: "html",
                            },
                            part.text,
                            part.label
                          )
                        }
                        className={`px-2 py-0.5 rounded-md border text-[11px] transition-colors ${
                          active
                            ? "border-[var(--bricks-accent)] bg-[var(--bricks-accent)]/15 text-foreground font-medium"
                            : "border-border bg-background/70 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {part.label}
                      </button>
                    );
                  })}
                </div>
              )}
              {inlineTarget?.kind === "part-text" && inlineTarget.mode === "html" && (
                <div className="flex items-center gap-1.5 pt-1">
                  <input
                    ref={(el) => {
                      inlineInputRef.current = el;
                    }}
                    type="text"
                    inputMode="text"
                    enterKeyHint="done"
                    autoFocus
                    value={inlineDraft}
                    dir="auto"
                    onChange={(e) => setInlineDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        commitInlineEditor();
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        cancelInlineEditor();
                      }
                    }}
                    className="flex-1 min-w-0 rounded-md border border-[var(--bricks-accent)] bg-background px-2 py-1 text-xs font-mono text-foreground focus:outline-none"
                  />
                  {renderInlineControls()}
                </div>
              )}
            </div>
          )}
        </div>
      );
    }

    if (kind === "table" && tableRows.length > 0) {
      return (
        <div className="p-3 space-y-2.5">
          {docTitle && (
            <div className="font-display font-semibold text-xs text-foreground">
              {docTitle}
            </div>
          )}
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs border-collapse">
              {tableHeaders.length > 0 && (
                <thead>
                  <tr className="bg-secondary/70 border-b border-border">
                    {tableHeaders.map((h, i) => {
                      const colId = `table-col-${i}`;
                      const isEditingCol =
                        inlineTarget?.kind === "table-header" && inlineTarget.id === colId;
                      return (
                        <th
                          key={i}
                          onClick={
                            !isEditingCol
                              ? () =>
                                  openInlineEditor(
                                    { kind: "table-header", id: colId, colIndex: i },
                                    h,
                                    `Header: ${h}`
                                  )
                              : undefined
                          }
                          className="px-2.5 py-2 font-semibold text-foreground whitespace-nowrap cursor-pointer hover:bg-secondary"
                        >
                          {isEditingCol ? (
                            <input
                              ref={(el) => {
                                inlineInputRef.current = el;
                              }}
                              type="text"
                              inputMode="text"
                              enterKeyHint="done"
                              autoFocus
                              value={inlineDraft}
                              dir="auto"
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => setInlineDraft(e.target.value)}
                              onBlur={() => commitInlineEditor()}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  commitInlineEditor();
                                } else if (e.key === "Escape") {
                                  e.preventDefault();
                                  cancelInlineEditor();
                                }
                              }}
                              className="w-full min-w-[70px] rounded border border-[var(--bricks-accent)] bg-background px-1.5 py-0.5 text-xs text-foreground focus:outline-none"
                            />
                          ) : (
                            h
                          )}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
              )}
              <tbody>
                {tableRows.map((row, rIdx) => {
                  return (
                    <tr
                      key={rIdx}
                      className="border-b last:border-b-0 border-border/60 hover:bg-secondary/30 transition-colors"
                    >
                      {row.map((cell, cIdx) => {
                        const cellId = `table-cell-${rIdx}-${cIdx}`;
                        const isEditingCell =
                          inlineTarget?.kind === "table-cell" && inlineTarget.id === cellId;
                        return (
                          <td
                            key={cIdx}
                            onClick={
                              !isEditingCell
                                ? () =>
                                    openInlineEditor(
                                      {
                                        kind: "table-cell",
                                        id: cellId,
                                        rowIndex: rIdx,
                                        colIndex: cIdx,
                                      },
                                      cell,
                                      `${tableHeaders[cIdx] || `Col ${cIdx + 1}`} · Row ${rIdx + 1}`
                                    )
                                : undefined
                            }
                            className="px-2.5 py-1.5 text-foreground/90 tabular-nums cursor-pointer hover:bg-secondary/50"
                          >
                            {isEditingCell ? (
                              <input
                                ref={(el) => {
                                  inlineInputRef.current = el;
                                }}
                                type="text"
                                inputMode="text"
                                enterKeyHint="done"
                                autoFocus
                                value={inlineDraft}
                                dir="auto"
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => setInlineDraft(e.target.value)}
                                onBlur={() => commitInlineEditor()}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    commitInlineEditor();
                                  } else if (e.key === "Escape") {
                                    e.preventDefault();
                                    cancelInlineEditor();
                                  }
                                }}
                                className="w-full min-w-[70px] rounded border border-[var(--bricks-accent)] bg-background px-1.5 py-0.5 text-xs text-foreground focus:outline-none"
                              />
                            ) : (
                              cell
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={() =>
                triggerBlobDownload(
                  tableToCsv(tableHeaders, tableRows),
                  `${baseSlug}.csv`,
                  "text/csv;charset=utf-8"
                )
              }
              className="px-2.5 py-1 rounded-md border border-border bg-secondary/60 hover:bg-secondary text-[11px] font-medium text-foreground inline-flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-3 h-3 text-[var(--bricks-accent)]" />
              Export Excel (.csv)
            </button>
          </div>
        </div>
      );
    }

    if (kind === "links" && links.length > 0) {
      return (
        <div className="p-3 space-y-2">
          {links.map((item, idx) => {
            const safeUrl = safeHttpsUrl(item.url);
            const linkId = `link-item-${idx}`;
            const isEditingLink =
              inlineTarget?.kind === "link-title" && inlineTarget.id === linkId;
            const isSelected = selectedArea?.id === linkId;
            return (
              <div
                key={idx}
                onClick={
                  !isEditingLink
                    ? () =>
                        openInlineEditor(
                          { kind: "link-title", id: linkId, linkIndex: idx },
                          item.title,
                          item.title
                        )
                    : undefined
                }
                className={`rounded-lg border p-2.5 flex items-start justify-between gap-2 transition-colors cursor-pointer ${
                  isSelected
                    ? "border-[var(--bricks-accent)] bg-[var(--bricks-accent)]/10"
                    : "border-border bg-secondary/35 hover:bg-secondary/50"
                }`}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  {isEditingLink ? (
                    <div
                      className="flex items-center gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        ref={(el) => {
                          inlineInputRef.current = el;
                        }}
                        type="text"
                        inputMode="text"
                        enterKeyHint="done"
                        autoFocus
                        value={inlineDraft}
                        dir="auto"
                        onChange={(e) => setInlineDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            commitInlineEditor();
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            cancelInlineEditor();
                          }
                        }}
                        className="flex-1 min-w-0 rounded border border-[var(--bricks-accent)] bg-background px-2 py-0.5 text-xs font-semibold text-foreground focus:outline-none"
                      />
                      {renderInlineControls()}
                    </div>
                  ) : (
                    <div className="text-xs font-semibold text-foreground truncate">
                      {item.title}
                    </div>
                  )}
                  {item.description && (
                    <p className="text-[11px] text-muted-foreground leading-snug">
                      {item.description}
                    </p>
                  )}
                  <div className="text-[11px] text-[var(--bricks-accent)] truncate">
                    {item.url}
                  </div>
                </div>
                {safeUrl && (
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    title="Open link"
                    className="h-7 w-7 rounded-md border border-border bg-background/60 hover:bg-secondary inline-flex items-center justify-center text-foreground shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            );
          })}
        </div>
      );
    }

    if (kind === "document" && (docMarkdown || rawOutput)) {
      const mdSource = docMarkdown || rawOutput;
      const htmlDoc = markdownToCleanHtml(mdSource, docTitle);
      return (
        <div
          className="p-3.5 space-y-2.5"
          dir="auto"
          onMouseUp={captureBrowserTextSelection}
        >
          {docTitle && !mdSource.trim().startsWith("# ") && (
            <h3 className="font-display font-semibold text-sm text-foreground pb-1 border-b border-border/60">
              {docTitle}
            </h3>
          )}
          <div className="space-y-1.5">{renderMarkdownLines(mdSource)}</div>
          <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-border/60">
            <button
              type="button"
              onClick={() =>
                triggerBlobDownload(
                  htmlDoc,
                  `${baseSlug}.doc`,
                  "application/msword;charset=utf-8"
                )
              }
              className="px-2.5 py-1 rounded-md border border-border bg-secondary/60 hover:bg-secondary text-[11px] font-medium text-foreground inline-flex items-center gap-1.5"
            >
              <FileText className="w-3 h-3 text-[var(--bricks-accent)]" />
              Word (.doc)
            </button>
            <button
              type="button"
              onClick={() => printHtmlAsPdf(htmlDoc)}
              className="px-2.5 py-1 rounded-md border border-border bg-secondary/60 hover:bg-secondary text-[11px] font-medium text-foreground inline-flex items-center gap-1.5"
            >
              <Printer className="w-3 h-3 text-[var(--bricks-accent)]" />
              Print / PDF
            </button>
            <button
              type="button"
              onClick={() =>
                triggerBlobDownload(
                  mdSource,
                  `${baseSlug}.md`,
                  "text/markdown;charset=utf-8"
                )
              }
              className="px-2.5 py-1 rounded-md border border-border bg-secondary/60 hover:bg-secondary text-[11px] font-medium text-foreground inline-flex items-center gap-1.5"
            >
              <Download className="w-3 h-3" />
              Markdown (.md)
            </button>
          </div>
        </div>
      );
    }

    if (kind === "code" && (msg.preview?.codeContent || rawOutput)) {
      const codeText = msg.preview?.codeContent || rawOutput;
      const lines = codeText.split(/\r?\n/);
      return (
        <div className="bg-background/90 h-full flex flex-col">
          {(msg.preview?.codeFilename || msg.preview?.codeLanguage) && (
            <div className="px-3 py-1 border-b border-border/70 bg-secondary/30 text-[11px] font-mono text-muted-foreground flex items-center justify-between shrink-0">
              <span>{msg.preview.codeFilename || "source"}</span>
              <span>{msg.preview.codeLanguage || "code"}</span>
            </div>
          )}
          {isSelectingArea ? (
            <div className="p-2 flex-1 overflow-y-auto font-mono text-xs space-y-0.5">
              {lines.map((ln, idx) => {
                const lnId = `code-ln-${idx}`;
                const isEditingLine =
                  inlineTarget?.kind === "code-line" && inlineTarget.id === lnId;
                const isSelected = selectedArea?.id === lnId;
                return (
                  <div
                    key={idx}
                    onClick={
                      !isEditingLine
                        ? () =>
                            openInlineEditor(
                              { kind: "code-line", id: lnId, lineIndex: idx },
                              ln,
                              `Line ${idx + 1}`
                            )
                        : undefined
                    }
                    className={`flex items-center gap-2 px-1.5 py-0.5 rounded cursor-pointer transition-colors ${
                      isSelected && !isEditingLine
                        ? "bg-[var(--bricks-accent)]/20 ring-1 ring-[var(--bricks-accent)]"
                        : "hover:bg-secondary/50"
                    }`}
                  >
                    <span className="text-[10px] text-muted-foreground select-none w-6 text-right shrink-0 tabular-nums">
                      {idx + 1}
                    </span>
                    {isEditingLine ? (
                      <div
                        className="flex-1 flex items-center gap-1 min-w-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          ref={(el) => {
                            inlineInputRef.current = el;
                          }}
                          type="text"
                          inputMode="text"
                          enterKeyHint="done"
                          autoFocus
                          value={inlineDraft}
                          onChange={(e) => setInlineDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              commitInlineEditor();
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              cancelInlineEditor();
                            }
                          }}
                          className="flex-1 min-w-0 rounded border border-[var(--bricks-accent)] bg-background px-1.5 py-0.5 text-xs font-mono text-foreground focus:outline-none"
                        />
                        {renderInlineControls()}
                      </div>
                    ) : (
                      <span className="whitespace-pre-wrap break-all text-foreground">
                        {ln || " "}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <pre
              onMouseUp={captureBrowserTextSelection}
              className="p-3 text-xs font-mono overflow-x-auto whitespace-pre-wrap break-words leading-relaxed text-foreground"
            >
              {codeText}
            </pre>
          )}
        </div>
      );
    }

    // TTS or clean readable text preview (never raw JSON)
    const rawPreviewText = (() => {
      const p = tryParseJsonObject(rawOutput);
      if (p && !Array.isArray(p)) {
        const c = p.normalized_script ?? p.script ?? p.ttsText ?? p.text ?? p.spoken_text;
        if (typeof c === "string" && c.trim()) return c.trim();
      } else if (rawOutput.trim()) {
        return rawOutput;
      }
      return msg.preview?.ttsText || extractSpeakableText(msg) || rawOutput;
    })();
    const paragraphs = rawPreviewText
      .split(/\r?\n+/)
      .map((p) => p.trim())
      .filter(Boolean);

    return (
      <div
        className="p-3.5 space-y-2"
        dir="auto"
        onMouseUp={captureBrowserTextSelection}
      >
        {(msg.preview?.ttsVoice || msg.preview?.ttsStyle) && (
          <div className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-2">
            {msg.preview.ttsVoice && <span>Voice: {msg.preview.ttsVoice}</span>}
            {msg.preview.ttsStyle && (
              <>
                <span aria-hidden="true">·</span>
                <span>{msg.preview.ttsStyle}</span>
              </>
            )}
          </div>
        )}
        <div className="space-y-1.5">
          {paragraphs.length > 0 ? (
            paragraphs.map((para, idx) => {
              const pId = `text-block-${idx}`;
              const isEditingPara =
                inlineTarget?.kind === "text-para" && inlineTarget.id === pId;
              const isSelected = selectedArea?.id === pId;

              if (isEditingPara) {
                return (
                  <div key={idx} className="flex items-start gap-1.5">
                    <textarea
                      ref={(el) => {
                        inlineInputRef.current = el;
                      }}
                      inputMode="text"
                      enterKeyHint="enter"
                      autoFocus
                      value={inlineDraft}
                      rows={Math.min(6, Math.max(2, Math.ceil(inlineDraft.length / 55)))}
                      dir="auto"
                      onChange={(e) => setInlineDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          commitInlineEditor();
                        } else if (e.key === "Escape") {
                          e.preventDefault();
                          cancelInlineEditor();
                        }
                      }}
                      className="flex-1 min-w-0 rounded-lg border border-[var(--bricks-accent)] bg-background px-2.5 py-1.5 text-sm text-foreground leading-relaxed focus:outline-none resize-y"
                    />
                    {renderInlineControls()}
                  </div>
                );
              }

              return (
                <p
                  key={idx}
                  onClick={() => {
                    const browserSel = window.getSelection()?.toString();
                    if (browserSel && browserSel.trim().length >= 2) return;
                    openInlineEditor(
                      { kind: "text-para", id: pId, paraIndex: idx },
                      para,
                      `Paragraph ${idx + 1}`
                    );
                  }}
                  className={`text-sm text-foreground leading-relaxed whitespace-pre-wrap break-words ${selectableBoxClass(
                    isSelected
                  )}`}
                >
                  {renderFormattedInline(para, `tts-${idx}`)}
                </p>
              );
            })
          ) : inlineTarget?.kind === "text-para" && inlineTarget.id === "text-block-0" ? (
            <div className="flex items-start gap-1.5">
              <textarea
                ref={(el) => {
                  inlineInputRef.current = el;
                }}
                inputMode="text"
                enterKeyHint="enter"
                autoFocus
                value={inlineDraft}
                rows={3}
                dir="auto"
                onChange={(e) => setInlineDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    commitInlineEditor();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    cancelInlineEditor();
                  }
                }}
                className="flex-1 min-w-0 rounded-lg border border-[var(--bricks-accent)] bg-background px-2.5 py-1.5 text-sm text-foreground leading-relaxed focus:outline-none resize-y"
              />
              {renderInlineControls()}
            </div>
          ) : (
            <div
              onClick={() =>
                openInlineEditor(
                  { kind: "text-para", id: "text-block-0", paraIndex: 0 },
                  rawPreviewText,
                  "Text"
                )
              }
              className={`text-sm text-foreground leading-relaxed whitespace-pre-wrap break-words ${selectableBoxClass(
                false
              )}`}
            >
              {rawPreviewText.trim()
                ? renderFormattedInline(rawPreviewText, "tts-single")
                : "Tap here to start typing..."}
            </div>
          )}
        </div>
      </div>
    );
  };

  // Editable JSON / Code text editor: users can select ANY text and edit it directly,
  // and highlighting text automatically feeds the exact selected text input selector + usual prompt box.
  const renderRawCodeBody = () => {
    return (
      <div className="bg-background/90 h-full flex flex-col">
        {jsonKeyParts.length > 0 && (
          <div className="px-3 py-2 border-b border-border/70 bg-secondary/20 flex flex-wrap items-center gap-1.5 shrink-0">
            <span className="text-[11px] text-muted-foreground mr-1">
              JSON fields:
            </span>
            {jsonKeyParts.map((part) => {
              const active = selectedArea?.id === part.id;
              return (
                <button
                  key={part.id}
                  type="button"
                  onClick={() => toggleBlockSelection(part)}
                  className={`px-2 py-0.5 rounded border text-[11px] font-mono transition-colors ${
                    active
                      ? "border-[var(--bricks-accent)] bg-[var(--bricks-accent)]/15 text-foreground"
                      : "border-border bg-background/60 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {part.label}
                </button>
              );
            })}
          </div>
        )}
        <textarea
          ref={codeTextareaRef}
          inputMode="text"
          enterKeyHint="enter"
          value={draftRaw}
          onChange={(e) => handleDirectJsonChange(e.target.value)}
          onBlur={() => flushRawSync(draftRaw)}
          onMouseUp={handleCodeTextareaSelect}
          onKeyUp={handleCodeTextareaSelect}
          onKeyDown={(e) => {
            if (e.ctrlKey || e.metaKey) {
              const k = e.key.toLowerCase();
              if (k === "b") {
                e.preventDefault();
                handleToggleFormatting("bold");
              } else if (k === "i") {
                e.preventDefault();
                handleToggleFormatting("italic");
              } else if (k === "u") {
                e.preventDefault();
                handleToggleFormatting("underline");
              }
            }
          }}
          spellCheck={false}
          dir="auto"
          aria-label="Editable JSON or code output"
          className={`w-full p-3 text-xs font-mono leading-relaxed text-foreground bg-transparent focus:outline-none focus:ring-1 focus:ring-inset focus:ring-[var(--bricks-accent)]/50 ${
            isFixed ? "flex-1 min-h-[220px] resize-none" : "min-h-[160px] resize-y"
          }`}
        />
      </div>
    );
  };

  // Clear, distraction-free editable Note Canvas
  const renderNoteCanvasBody = () => {
    return (
      <div className="bg-background/30 h-full flex flex-col">
        <textarea
          ref={noteTextareaRef}
          inputMode="text"
          enterKeyHint="enter"
          value={noteText}
          onChange={(e) => handleNoteTextChange(e.target.value)}
          onBlur={() => flushRawSync(draftRaw)}
          onMouseUp={handleNoteTextareaSelect}
          onKeyUp={handleNoteTextareaSelect}
          onKeyDown={(e) => {
            if (e.ctrlKey || e.metaKey) {
              const k = e.key.toLowerCase();
              if (k === "b") {
                e.preventDefault();
                handleToggleFormatting("bold");
              } else if (k === "i") {
                e.preventDefault();
                handleToggleFormatting("italic");
              } else if (k === "u") {
                e.preventDefault();
                handleToggleFormatting("underline");
              }
            }
          }}
          dir="auto"
          aria-label="Clear editable note canvas"
          placeholder="Write, edit, format, or insert macros directly in this note..."
          className={`w-full p-3.5 text-foreground bg-transparent focus:outline-none editor-sized-text ${
            isFixed ? "flex-1 min-h-[220px] resize-none" : "min-h-[180px] resize-y"
          }`}
        />
      </div>
    );
  };

  const copyPayload =
    kind === "code"
      ? msg.preview?.codeContent || rawOutput
      : kind === "document"
        ? docMarkdown || rawOutput
        : kind === "tts"
          ? extractSpeakableText(msg)
          : noteText || rawOutput;

  return (
    <div
      className={`w-full bg-background/60 overflow-hidden flex flex-col ${
        isFixed
          ? "flex-1 min-h-0"
          : "rounded-xl border border-border"
      }`}
    >
      {/* Card Header: Note | Preview | JSON/Code + Refine + Debug */}
      <div className="px-2.5 py-1.5 border-b border-border bg-secondary/40 flex items-center justify-between gap-2 text-[11px] shrink-0">
        <div className="inline-flex items-center rounded-md bg-background/60 border border-border p-0.5">
          <button
            type="button"
            onClick={() => handleViewSwitch("note")}
            className={`px-2 py-0.5 rounded text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
              viewMode === "note"
                ? "bricks-gradient-bg"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <StickyNote className="w-3 h-3" />
            Note
          </button>
          <button
            type="button"
            onClick={() => handleViewSwitch("preview")}
            className={`px-2 py-0.5 rounded text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
              viewMode === "preview"
                ? "bricks-gradient-bg"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Eye className="w-3 h-3" />
            Preview
          </button>
          <button
            type="button"
            onClick={() => handleViewSwitch("raw")}
            className={`px-2 py-0.5 rounded text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
              viewMode === "raw"
                ? "bricks-gradient-bg"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <FileCode2 className="w-3 h-3" />
            {rawJsonLabel}
          </button>
        </div>

        <div className="flex items-center gap-2 text-muted-foreground">
          {versionLabel && (
            <span className="text-[10px] tabular-nums text-muted-foreground/80">
              {versionLabel}
            </span>
          )}
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              flushRawSync(draftRaw);
              onRefineClick(buildTarget());
            }}
            className={`px-2 py-0.5 rounded-md inline-flex items-center gap-1 transition-colors disabled:opacity-40 whitespace-nowrap ${
              isActiveRefine
                ? "bg-[var(--bricks-accent)]/15 text-foreground border border-[var(--bricks-accent)]/60 font-medium"
                : "hover:text-foreground"
            }`}
          >
            <SlidersHorizontal className="w-3 h-3 text-[var(--bricks-accent)]" />
            Refine
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              flushRawSync(draftRaw);
              onDebug(draftRaw);
            }}
            className="inline-flex items-center gap-1 hover:text-foreground disabled:opacity-40 whitespace-nowrap"
          >
            <Bug className="w-3 h-3" />
            Debug
          </button>
        </div>
      </div>

      {/* Scrollable & Editable Toolbar + User Macros */}
      <ScrollableEditorToolbar
        macros={prefs.macros}
        hiddenTools={prefs.hiddenTools}
        fontSize={prefs.fontSize}
        isBusy={isBusy}
        isCopied={isCopied}
        canUndo={canUndoCard}
        canRedo={canRedoCard}
        canFormat={canApplyFormatting}
        isBoldActive={isBoldActive}
        isItalicActive={isItalicActive}
        isUnderlineActive={isUnderlineActive}
        onCopy={() => onCopy(copyPayload, msg.id)}
        onPaste={handleToolbarPaste}
        onUndo={handleCardUndo}
        onRedo={handleCardRedo}
        onCycleFontSize={() => {
          const next = cycleFontSize(prefs.fontSize);
          onUpdatePrefs({ fontSize: next });
          onNotify?.(`Text size: ${next}px`);
        }}
        onToggleFormat={handleToggleFormatting}
        onSave={onSave}
        onShare={() => onShare(copyPayload)}
        onOpenKeyboard={handleOpenKeyboard}
        onRunMacro={handleRunMacro}
        onUpdateMacros={(macros) => onUpdatePrefs({ macros })}
        onUpdateHiddenTools={(hiddenTools) => onUpdatePrefs({ hiddenTools })}
      />

      {/* Collapsible Execution Trace (only when actions ran) */}
      {msg.actionSteps && msg.actionSteps.length > 0 && (
        <div className="px-3 py-1 border-b border-border/60 bg-secondary/20 text-[11px] shrink-0">
          <div className="flex items-center justify-between gap-2">
            <span dir="auto" className="text-muted-foreground truncate">
              {msg.content}
            </span>
            <button
              type="button"
              onClick={() => setShowActionsTrace((v) => !v)}
              className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground shrink-0 tabular-nums"
            >
              {showActionsTrace ? (
                <ChevronDown className="w-3 h-3" />
              ) : (
                <ChevronRight className="w-3 h-3" />
              )}
              {msg.actionSteps.filter((s) => s.status === "completed").length}/
              {msg.actionSteps.length} steps
            </button>
          </div>
          {showActionsTrace && (
            <div className="mt-1.5 pb-1 space-y-1 border-t border-border/40 pt-1">
              {msg.actionSteps.map((st) => (
                <div
                  key={st.id}
                  className="flex items-center justify-between gap-2 text-[11px]"
                >
                  <span className="text-foreground font-medium truncate">
                    {st.action}:{" "}
                    <span className="font-normal text-muted-foreground">
                      {st.description}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 ${
                      st.status === "blocked" ? "text-red-400" : "text-emerald-400"
                    }`}
                  >
                    {st.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Clear Note Canvas / Preview / Editable JSON or Code Body */}
      <div className={isFixed ? "flex-1 min-h-0 overflow-y-auto" : ""}>
        {viewMode === "note"
          ? renderNoteCanvasBody()
          : viewMode === "preview"
            ? renderPreviewBody()
            : renderRawCodeBody()}
      </div>

      {/* Minimal Bottom Player & Export Strip (Play/Stop ONLY for speakable TTS/text) */}
      {(showPlayControls || !isFixed) && (
        <div className="px-2.5 py-1.5 border-t border-border bg-secondary/25 flex items-center justify-between gap-2 text-muted-foreground shrink-0">
          <div className="flex items-center gap-1">
            {showPlayControls && (
              <>
                <button
                  type="button"
                  disabled={isAudioLoading}
                  onClick={() => onPlay(msg)}
                  title="Play / Pause TTS"
                  aria-label="Play or Pause TTS"
                  className={`h-7 px-2.5 rounded-md inline-flex items-center gap-1.5 text-[11px] font-medium transition-colors ${
                    isPlayingThis
                      ? "bricks-gradient-bg"
                      : "bg-secondary/70 hover:bg-secondary text-foreground"
                  }`}
                >
                  {isAudioLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : isPlayingThis ? (
                    <Pause className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  <span>{isPlayingThis ? "Pause" : "Play"}</span>
                </button>
                <button
                  type="button"
                  onClick={onStop}
                  title="Stop TTS"
                  aria-label="Stop TTS"
                  className="h-7 w-7 rounded-md inline-flex items-center justify-center hover:bg-secondary hover:text-foreground transition-colors"
                >
                  <Square className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>

          <div className="flex items-center gap-1">
            {showPlayControls ? (
              <>
                <button
                  type="button"
                  disabled={isAudioLoading}
                  onClick={() =>
                    onDownloadAudioFormat
                      ? onDownloadAudioFormat(msg, "wav")
                      : onDownload(msg)
                  }
                  title="Download WAV audio"
                  className="h-7 px-2 rounded-md border border-border/70 bg-background/60 hover:bg-secondary text-[11px] font-medium text-foreground inline-flex items-center gap-1 transition-colors disabled:opacity-40"
                >
                  <Download className="w-3 h-3 text-[var(--bricks-accent)]" />
                  <span>WAV</span>
                </button>
                <button
                  type="button"
                  disabled={isAudioLoading}
                  onClick={() =>
                    onDownloadAudioFormat
                      ? onDownloadAudioFormat(msg, "mp3")
                      : onDownload(msg)
                  }
                  title="Download MP3 audio"
                  className="h-7 px-2 rounded-md border border-border/70 bg-background/60 hover:bg-secondary text-[11px] font-medium text-foreground inline-flex items-center gap-1 transition-colors disabled:opacity-40"
                >
                  <Download className="w-3 h-3 text-[var(--bricks-accent)]" />
                  <span>MP3</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={isAudioLoading}
                onClick={() => onDownload(msg)}
                title="Download output"
                aria-label="Download output"
                className="h-7 px-2 rounded-md inline-flex items-center gap-1 text-[11px] hover:bg-secondary hover:text-foreground transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onPasteToInput(copyPayload)}
              title="Use in prompt input"
              aria-label="Use in prompt input"
              className="h-7 w-7 rounded-md inline-flex items-center justify-center hover:bg-secondary hover:text-foreground transition-colors"
            >
              <Clipboard className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
      {!showPlayControls && isFixed && (
        <div className="px-2.5 py-1 border-t border-border bg-secondary/20 flex items-center justify-end gap-1 text-muted-foreground shrink-0">
          <button
            type="button"
            disabled={isAudioLoading}
            onClick={() => onDownload(msg)}
            title="Download output"
            aria-label="Download output"
            className="h-6 px-2 rounded-md inline-flex items-center gap-1 text-[11px] hover:bg-secondary hover:text-foreground transition-colors"
          >
            <Download className="w-3 h-3" />
            <span>Download</span>
          </button>
          <button
            type="button"
            onClick={() => onPasteToInput(copyPayload)}
            title="Use in prompt input"
            aria-label="Use in prompt input"
            className="h-6 w-6 rounded-md inline-flex items-center justify-center hover:bg-secondary hover:text-foreground transition-colors"
          >
            <Clipboard className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
}
