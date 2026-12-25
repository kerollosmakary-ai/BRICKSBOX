import { useState } from "react";
import {
  ALL_BUILTIN_TOOLS,
  DEFAULT_MACROS,
  type BuiltinToolId,
  type ToolbarMacro,
} from "@/lib/bricksPrefs";
import {
  ArrowDown,
  ArrowUp,
  Bold,
  Check,
  ClipboardPaste,
  Copy,
  CornerDownLeft,
  Italic,
  Keyboard,
  Pencil,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Underline,
  Undo2,
  X,
} from "lucide-react";

interface ScrollableEditorToolbarProps {
  macros: ToolbarMacro[];
  hiddenTools: BuiltinToolId[];
  fontSize: number;
  isBusy?: boolean;
  isCopied?: boolean;
  canUndo: boolean;
  canRedo: boolean;
  canFormat?: boolean;
  isBoldActive?: boolean;
  isItalicActive?: boolean;
  isUnderlineActive?: boolean;
  onCopy: () => void;
  onPaste: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onCycleFontSize: () => void;
  onToggleFormat: (style: "bold" | "italic" | "underline") => void;
  onSave: () => void;
  onShare: () => void;
  onOpenKeyboard?: () => void;
  onRunMacro: (macro: ToolbarMacro) => void;
  onUpdateMacros: (nextMacros: ToolbarMacro[]) => void;
  onUpdateHiddenTools: (nextHidden: BuiltinToolId[]) => void;
}

export function ScrollableEditorToolbar({
  macros,
  hiddenTools,
  fontSize,
  isBusy = false,
  isCopied = false,
  canUndo,
  canRedo,
  canFormat = true,
  isBoldActive = false,
  isItalicActive = false,
  isUnderlineActive = false,
  onCopy,
  onPaste,
  onUndo,
  onRedo,
  onCycleFontSize,
  onToggleFormat,
  onSave,
  onShare,
  onOpenKeyboard,
  onRunMacro,
  onUpdateMacros,
  onUpdateHiddenTools,
}: ScrollableEditorToolbarProps) {
  const [managerOpen, setManagerOpen] = useState(false);

  const isVisible = (id: BuiltinToolId) => !hiddenTools.includes(id);

  const hasBuiltinEditGroup =
    isVisible("copy") ||
    isVisible("paste") ||
    isVisible("undo") ||
    isVisible("redo") ||
    isVisible("size");
  const hasFormatGroup =
    isVisible("bold") || isVisible("italic") || isVisible("underline");
  const hasOutputGroup = isVisible("save") || isVisible("share");

  return (
    <>
      <div
        className="w-full bg-secondary/35 border-b border-border px-2 py-1.5 flex items-center gap-1 overflow-x-auto shrink-0"
        style={{ scrollbarWidth: "none" }}
        role="toolbar"
        aria-label="Scrollable note and macro toolbar"
      >
        {onOpenKeyboard && (
          <>
            <button
              type="button"
              disabled={isBusy}
              onClick={onOpenKeyboard}
              title="Open keyboard to type or edit"
              aria-label="Open keyboard"
              className="h-8 px-2 rounded-lg bg-[var(--bricks-accent)]/15 border border-[var(--bricks-accent)]/40 hover:bg-[var(--bricks-accent)]/25 text-[11px] font-semibold text-foreground inline-flex items-center gap-1 disabled:opacity-35 transition-colors shrink-0"
            >
              <Keyboard className="w-3.5 h-3.5 text-[var(--bricks-accent)]" />
              <span>Keyboard</span>
            </button>
            <span className="h-5 w-px bg-border mx-0.5 shrink-0" aria-hidden="true" />
          </>
        )}

        {isVisible("copy") && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onCopy}
            title="Copy"
            aria-label="Copy"
            className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-foreground/85 hover:bg-secondary hover:text-[var(--bricks-accent)] transition-colors shrink-0"
          >
            {isCopied ? (
              <Check className="w-4 h-4 text-emerald-400" />
            ) : (
              <Copy className="w-4 h-4" />
            )}
          </button>
        )}

        {isVisible("paste") && (
          <button
            type="button"
            disabled={isBusy}
            onMouseDown={(e) => e.preventDefault()}
            onClick={onPaste}
            title="Paste into note"
            aria-label="Paste"
            className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-foreground/85 hover:bg-secondary hover:text-[var(--bricks-accent)] disabled:opacity-35 transition-colors shrink-0"
          >
            <ClipboardPaste className="w-4 h-4" />
          </button>
        )}

        {isVisible("undo") && (
          <button
            type="button"
            disabled={!canUndo || isBusy}
            onMouseDown={(e) => e.preventDefault()}
            onClick={onUndo}
            title="Undo"
            aria-label="Undo"
            className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-foreground/85 hover:bg-secondary hover:text-[var(--bricks-accent)] disabled:opacity-35 transition-colors shrink-0"
          >
            <Undo2 className="w-4 h-4" />
          </button>
        )}

        {isVisible("redo") && (
          <button
            type="button"
            disabled={!canRedo || isBusy}
            onMouseDown={(e) => e.preventDefault()}
            onClick={onRedo}
            title="Redo"
            aria-label="Redo"
            className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-foreground/85 hover:bg-secondary hover:text-[var(--bricks-accent)] disabled:opacity-35 transition-colors shrink-0"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        )}

        {isVisible("size") && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onCycleFontSize}
            title={`Text size (${fontSize}px)`}
            aria-label="Cycle text size"
            className="h-8 px-2 rounded-lg inline-flex items-center justify-center text-xs font-extrabold tracking-tight text-foreground/85 hover:bg-secondary hover:text-[var(--bricks-accent)] transition-colors shrink-0"
          >
            TT
          </button>
        )}

        {hasBuiltinEditGroup && hasFormatGroup && (
          <span className="h-5 w-px bg-border mx-0.5 shrink-0" aria-hidden="true" />
        )}

        {isVisible("bold") && (
          <button
            type="button"
            disabled={!canFormat || isBusy}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onToggleFormat("bold")}
            title="Bold (Ctrl/Cmd+B)"
            aria-label="Bold"
            aria-pressed={isBoldActive}
            className={`h-8 w-8 rounded-lg inline-flex items-center justify-center transition-colors disabled:opacity-35 shrink-0 ${
              isBoldActive
                ? "bg-[var(--bricks-accent)]/20 text-foreground ring-1 ring-[var(--bricks-accent)]/60"
                : "text-foreground/85 hover:bg-secondary hover:text-[var(--bricks-accent)]"
            }`}
          >
            <Bold className="w-4 h-4" />
          </button>
        )}

        {isVisible("italic") && (
          <button
            type="button"
            disabled={!canFormat || isBusy}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onToggleFormat("italic")}
            title="Italic (Ctrl/Cmd+I)"
            aria-label="Italic"
            aria-pressed={isItalicActive}
            className={`h-8 w-8 rounded-lg inline-flex items-center justify-center transition-colors disabled:opacity-35 shrink-0 ${
              isItalicActive
                ? "bg-[var(--bricks-accent)]/20 text-foreground ring-1 ring-[var(--bricks-accent)]/60"
                : "text-foreground/85 hover:bg-secondary hover:text-[var(--bricks-accent)]"
            }`}
          >
            <Italic className="w-4 h-4" />
          </button>
        )}

        {isVisible("underline") && (
          <button
            type="button"
            disabled={!canFormat || isBusy}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onToggleFormat("underline")}
            title="Underline (Ctrl/Cmd+U)"
            aria-label="Underline"
            aria-pressed={isUnderlineActive}
            className={`h-8 w-8 rounded-lg inline-flex items-center justify-center transition-colors disabled:opacity-35 shrink-0 ${
              isUnderlineActive
                ? "bg-[var(--bricks-accent)]/20 text-foreground ring-1 ring-[var(--bricks-accent)]/60"
                : "text-foreground/85 hover:bg-secondary hover:text-[var(--bricks-accent)]"
            }`}
          >
            <Underline className="w-4 h-4" />
          </button>
        )}

        {(hasBuiltinEditGroup || hasFormatGroup) && hasOutputGroup && (
          <span className="h-5 w-px bg-border mx-0.5 shrink-0" aria-hidden="true" />
        )}

        {isVisible("save") && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onSave}
            title="Save"
            aria-label="Save"
            className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-foreground/85 hover:bg-secondary hover:text-[var(--bricks-accent)] transition-colors shrink-0"
          >
            <Save className="w-4 h-4" />
          </button>
        )}

        {isVisible("share") && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onShare}
            title="Share / Export"
            aria-label="Share"
            className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-foreground/85 hover:bg-secondary hover:text-[var(--bricks-accent)] transition-colors shrink-0"
          >
            <Share2 className="w-4 h-4" />
          </button>
        )}

        <span className="h-5 w-px bg-border mx-0.5 shrink-0" aria-hidden="true" />

        {/* Scrollable User Macros */}
        {macros.map((macro) => (
          <button
            key={macro.id}
            type="button"
            disabled={isBusy}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onRunMacro(macro)}
            title={`${macro.kind === "ai" ? "AI macro" : "Insert snippet"}: ${macro.content}`}
            className="h-7 px-2.5 rounded-lg border border-border bg-background/70 hover:bg-secondary hover:border-[var(--bricks-accent)]/60 text-[11px] font-medium text-foreground inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-40 transition-colors shrink-0"
          >
            {macro.kind === "ai" ? (
              <Sparkles className="w-3 h-3 text-[var(--bricks-accent)]" />
            ) : (
              <CornerDownLeft className="w-3 h-3 text-muted-foreground" />
            )}
            <span>{macro.label}</span>
          </button>
        ))}

        <button
          type="button"
          onClick={() => setManagerOpen(true)}
          title="Add or edit toolbar macros"
          aria-label="Edit toolbar and macros"
          className="h-7 px-2 rounded-lg border border-dashed border-border hover:border-[var(--bricks-accent)] text-[11px] font-medium text-muted-foreground hover:text-foreground inline-flex items-center gap-1 whitespace-nowrap transition-colors shrink-0"
        >
          <Plus className="w-3 h-3 text-[var(--bricks-accent)]" />
          <span>Macros</span>
        </button>
      </div>

      {managerOpen && (
        <MacroManagerModal
          macros={macros}
          hiddenTools={hiddenTools}
          onUpdateMacros={onUpdateMacros}
          onUpdateHiddenTools={onUpdateHiddenTools}
          onClose={() => setManagerOpen(false)}
        />
      )}
    </>
  );
}

interface MacroManagerModalProps {
  macros: ToolbarMacro[];
  hiddenTools: BuiltinToolId[];
  onUpdateMacros: (next: ToolbarMacro[]) => void;
  onUpdateHiddenTools: (next: BuiltinToolId[]) => void;
  onClose: () => void;
}

function MacroManagerModal({
  macros,
  hiddenTools,
  onUpdateMacros,
  onUpdateHiddenTools,
  onClose,
}: MacroManagerModalProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState<"insert" | "ai">("insert");
  const [content, setContent] = useState("");

  const resetForm = () => {
    setEditingId(null);
    setLabel("");
    setKind("insert");
    setContent("");
  };

  const handleSaveMacro = () => {
    const cleanLabel = label.trim();
    const cleanContent = content;
    if (!cleanLabel || !cleanContent.trim()) return;

    if (editingId) {
      onUpdateMacros(
        macros.map((m) =>
          m.id === editingId
            ? { ...m, label: cleanLabel, kind, content: cleanContent }
            : m
        )
      );
    } else {
      onUpdateMacros([
        ...macros,
        {
          id: `macro-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          label: cleanLabel,
          kind,
          content: cleanContent,
        },
      ]);
    }
    resetForm();
  };

  const startEdit = (macro: ToolbarMacro) => {
    setEditingId(macro.id);
    setLabel(macro.label);
    setKind(macro.kind);
    setContent(macro.content);
  };

  const moveMacro = (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= macros.length) return;
    const next = [...macros];
    const [item] = next.splice(idx, 1);
    next.splice(targetIdx, 0, item);
    onUpdateMacros(next);
  };

  const toggleBuiltinTool = (id: BuiltinToolId) => {
    if (hiddenTools.includes(id)) {
      onUpdateHiddenTools(hiddenTools.filter((t) => t !== id));
    } else {
      onUpdateHiddenTools([...hiddenTools, id]);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Edit Toolbar and Macros"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[460px] rounded-2xl border border-border bg-card p-5 space-y-4 max-h-[85dvh] overflow-y-auto shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[var(--bricks-accent)]" />
            <h3 className="font-display font-semibold text-base text-foreground">
              Edit Toolbar & Macros
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close macro editor"
            className="h-8 w-8 rounded-full inline-flex items-center justify-center hover:bg-secondary text-muted-foreground hover:text-foreground"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Add / Edit Macro Form */}
        <div className="rounded-xl border border-border bg-secondary/35 p-3 space-y-2.5">
          <div className="text-xs font-semibold text-foreground">
            {editingId ? "Edit Macro" : "Add New Macro"}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Button label (e.g. Date, Arabic Fix)"
              className="px-2.5 py-1.5 rounded-lg bg-background border border-border text-xs text-foreground focus:outline-none focus:border-[var(--bricks-accent)]"
            />
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as "insert" | "ai")}
              className="px-2.5 py-1.5 rounded-lg bg-background border border-border text-xs text-foreground focus:outline-none focus:border-[var(--bricks-accent)]"
            >
              <option value="insert">Insert Text Snippet</option>
              <option value="ai">Run AI Instruction</option>
            </select>
          </div>
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={2}
            dir="auto"
            placeholder={
              kind === "insert"
                ? "Snippet to insert (supports {{date}}, {{time}}, {{title}})..."
                : "AI instruction to run on note or selected text..."
            }
            className="w-full px-2.5 py-1.5 rounded-lg bg-background border border-border text-xs text-foreground focus:outline-none focus:border-[var(--bricks-accent)] resize-y"
          />
          <div className="flex items-center justify-end gap-2">
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="px-2.5 py-1 rounded-lg border border-border text-xs text-muted-foreground hover:text-foreground"
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              disabled={!label.trim() || !content.trim()}
              onClick={handleSaveMacro}
              className="px-3 py-1 rounded-lg bricks-gradient-bg text-xs font-semibold disabled:opacity-40 inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              {editingId ? "Update Macro" : "Add Macro"}
            </button>
          </div>
        </div>

        {/* Saved Macros List */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-foreground">
              Toolbar Macros ({macros.length})
            </span>
            <button
              type="button"
              onClick={() => onUpdateMacros(DEFAULT_MACROS)}
              className="text-[11px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              Reset defaults
            </button>
          </div>

          {macros.length === 0 ? (
            <div className="text-xs text-muted-foreground py-3 text-center border border-dashed border-border rounded-xl">
              No macros yet. Add one above to pin it to the scrollable toolbar.
            </div>
          ) : (
            <div className="space-y-1.5">
              {macros.map((m, idx) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border border-border bg-background/60 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 font-medium text-foreground">
                      {m.kind === "ai" ? (
                        <Sparkles className="w-3 h-3 text-[var(--bricks-accent)] shrink-0" />
                      ) : (
                        <CornerDownLeft className="w-3 h-3 text-muted-foreground shrink-0" />
                      )}
                      <span className="truncate">{m.label}</span>
                      <span className="text-[10px] text-muted-foreground shrink-0">
                        ({m.kind === "ai" ? "AI" : "Insert"})
                      </span>
                    </div>
                    <div className="text-[11px] text-muted-foreground truncate mt-0.5">
                      {m.content}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveMacro(idx, -1)}
                      title="Move left"
                      className="h-7 w-7 rounded hover:bg-secondary inline-flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-30"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === macros.length - 1}
                      onClick={() => moveMacro(idx, 1)}
                      title="Move right"
                      className="h-7 w-7 rounded hover:bg-secondary inline-flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-30"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(m)}
                      title="Edit macro"
                      className="h-7 w-7 rounded hover:bg-secondary inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (editingId === m.id) resetForm();
                        onUpdateMacros(macros.filter((x) => x.id !== m.id));
                      }}
                      title="Delete macro"
                      className="h-7 w-7 rounded hover:bg-secondary inline-flex items-center justify-center text-muted-foreground hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Built-in Toolbar Items Visibility */}
        <div className="space-y-2 pt-1 border-t border-border">
          <div className="text-xs font-semibold text-foreground">
            Visible Toolbar Tools
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-xs">
            {ALL_BUILTIN_TOOLS.map((tool) => {
              const checked = !hiddenTools.includes(tool.id);
              return (
                <label
                  key={tool.id}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-border/70 bg-background/40 cursor-pointer select-none text-foreground"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleBuiltinTool(tool.id)}
                    className="rounded border-border"
                  />
                  <span>{tool.label}</span>
                </label>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2 rounded-xl bricks-gradient-bg font-semibold text-xs"
        >
          Done
        </button>
      </div>
    </div>
  );
}
