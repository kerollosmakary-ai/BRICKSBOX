import { useState } from "react";
import type { ToolType, WorkspaceAsset } from "@shared/schema";
import { regeneratePolicyExampleApi } from "@/lib/brixxApi";
import { FileText, Loader2, Sparkles } from "lucide-react";

interface PolicyExampleLayerProps {
  boxId?: string;
  notebookName: string;
  exampleText: string;
  skillMd?: string;
  workspaceYaml?: string;
  studioType?: string;
  toolType?: ToolType;
  assets?: WorkspaceAsset[];
  compact?: boolean;
  isBusy?: boolean;
  onChangeExampleText: (nextText: string) => void;
  onNotify?: (msg: string) => void;
}

export function PolicyExampleLayer({
  boxId,
  notebookName,
  exampleText,
  skillMd,
  workspaceYaml,
  studioType = "general",
  toolType = "prompt",
  assets = [],
  compact = false,
  isBusy = false,
  onChangeExampleText,
  onNotify,
}: PolicyExampleLayerProps) {
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [isEditedSinceFit, setIsEditedSinceFit] = useState(false);
  const [lastFitNote, setLastFitNote] = useState<string | null>(null);

  const handleRegenerateToFitPolicy = async () => {
    if (isRegenerating || isBusy) return;
    setIsRegenerating(true);
    try {
      const res = await regeneratePolicyExampleApi({
        boxId,
        notebookName,
        editedExampleText: exampleText,
        skillMd,
        workspaceYaml,
        studioType,
        toolType,
        assets,
      });
      onChangeExampleText(res.exampleText);
      setIsEditedSinceFit(false);
      setLastFitNote(res.adjustmentSummary || "Regenerated to fit policy.");
      onNotify?.(res.adjustmentSummary || "Regenerated example to fit policy");
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : "Failed to regenerate example text"
      );
    } finally {
      setIsRegenerating(false);
    }
  };

  return (
    <div className="rounded-2xl border border-border bg-card overflow-hidden shadow-sm">
      <div className="px-3.5 py-2.5 border-b border-border bg-secondary/40 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-6 h-6 rounded-md bricks-gradient-bg inline-flex items-center justify-center shrink-0">
            <FileText className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-display font-semibold text-foreground leading-tight">
              Example Text
            </div>
            <div className="text-[11px] text-muted-foreground truncate">
              Edit this text as needed — AI regenerates it to fit the policy
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={isRegenerating || isBusy}
          onClick={() => void handleRegenerateToFitPolicy()}
          className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors disabled:opacity-40 ${
            isEditedSinceFit
              ? "bricks-gradient-bg shadow-sm"
              : "border border-border bg-background/80 hover:bg-secondary text-foreground"
          }`}
        >
          {isRegenerating ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <Sparkles
              className={`w-3 h-3 ${
                isEditedSinceFit ? "text-current" : "text-[var(--bricks-accent)]"
              }`}
            />
          )}
          <span>
            {isRegenerating ? "Regenerating…" : "Regenerate to Fit Policy"}
          </span>
        </button>
      </div>

      <div className="p-3 space-y-2 bg-background/40">
        <textarea
          inputMode="text"
          enterKeyHint="enter"
          value={exampleText}
          dir="auto"
          rows={compact ? 5 : 7}
          onChange={(e) => {
            onChangeExampleText(e.target.value);
            setIsEditedSinceFit(true);
          }}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault();
              void handleRegenerateToFitPolicy();
            }
          }}
          aria-label="Editable example text"
          placeholder="Change or write your example text here, then tap Regenerate to Fit Policy..."
          className="w-full rounded-xl border border-border bg-background p-3 text-xs sm:text-sm text-foreground placeholder:text-muted-foreground/60 leading-relaxed focus:outline-none focus:border-[var(--bricks-accent)] resize-y"
        />

        {(lastFitNote || isEditedSinceFit) && (
          <div className="flex items-center justify-between gap-2 text-[11px] px-0.5">
            <span className="text-muted-foreground truncate">
              {isEditedSinceFit
                ? "Text edited — tap Regenerate to Fit Policy to align with rules"
                : lastFitNote}
            </span>
            <span className="text-[10px] text-muted-foreground/80 shrink-0 tabular-nums">
              {exampleText.length} chars
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
