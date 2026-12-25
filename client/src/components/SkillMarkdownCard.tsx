import { useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { parseSkillMdDocument } from "@/lib/skillBuilder";
import { triggerBlobDownload } from "@/lib/outputRenderers";
import {
  BookOpen,
  Check,
  Code2,
  Copy,
  Download,
  Loader2,
  Pencil,
  Sparkles,
} from "lucide-react";

function renderSkillInline(text: string, keyPrefix = "sk"): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRegex = /(\*\*[^*\n]+?\*\*|\*[^*\n]+?\*|`[^`\n]+?`)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${tokenIdx++}`;
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={key} className="font-semibold text-foreground">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={key} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={key}
          className="px-1 py-0.5 rounded bg-secondary/75 font-mono text-[11px] text-[var(--bricks-accent)]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else {
      nodes.push(token);
    }
    lastIdx = match.index + token.length;
  }
  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }
  return nodes;
}

interface SkillMarkdownCardProps {
  skillMd: string;
  notebookName?: string;
  compact?: boolean;
  isAiBusy?: boolean;
  onChangeSkillMd?: (next: string) => void;
  onSaveSkillMd?: () => void;
  onAiPolish?: () => void;
  onNotify?: (msg: string) => void;
}

export function SkillMarkdownCard({
  skillMd,
  notebookName = "notebook",
  compact = false,
  isAiBusy = false,
  onChangeSkillMd,
  onSaveSkillMd,
  onAiPolish,
  onNotify,
}: SkillMarkdownCardProps) {
  const [viewMode, setViewMode] = useState<"organized" | "source">("organized");
  const [copied, setCopied] = useState(false);
  const sourceTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const parsed = parseSkillMdDocument(skillMd);

  const handleCopy = async () => {
    if (!skillMd.trim()) return;
    try {
      await navigator.clipboard.writeText(skillMd);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
      onNotify?.("Copied skill.md");
    } catch {
      onNotify?.("Copy blocked by browser");
    }
  };

  const handleDownload = () => {
    const slug =
      notebookName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "notebook";
    triggerBlobDownload(skillMd, `${slug}.skill.md`, "text/markdown;charset=utf-8");
    onNotify?.("Downloaded skill.md");
  };

  return (
    <div className="rounded-2xl border border-border bg-card overflow-hidden shadow-sm">
      {/* Notebook Document Header */}
      <div className="px-3.5 py-2.5 border-b border-border bg-secondary/40 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-6 h-6 rounded-md bricks-gradient-bg inline-flex items-center justify-center shrink-0">
            <BookOpen className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-xs font-semibold text-foreground">
                skill.md
              </span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-background/80 border border-border text-muted-foreground">
                Organized Design
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {onAiPolish && (
            <button
              type="button"
              disabled={isAiBusy}
              onClick={onAiPolish}
              title="Organize & enrich skill.md with AI"
              className="h-7 px-2.5 rounded-lg border border-border bg-background/75 hover:bg-secondary text-[11px] font-medium text-foreground inline-flex items-center gap-1 disabled:opacity-40 transition-colors"
            >
              {isAiBusy ? (
                <Loader2 className="w-3 h-3 animate-spin text-[var(--bricks-accent)]" />
              ) : (
                <Sparkles className="w-3 h-3 text-[var(--bricks-accent)]" />
              )}
              <span>AI Organize</span>
            </button>
          )}

          {/* View Switch: Organized Notebook vs Markdown Source */}
          <div className="inline-flex items-center rounded-lg border border-border bg-background/70 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setViewMode("organized")}
              className={`px-2 py-0.5 rounded-md font-medium inline-flex items-center gap-1 transition-colors ${
                viewMode === "organized"
                  ? "bricks-gradient-bg"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <BookOpen className="w-3 h-3" />
              <span>Organized</span>
            </button>
            <button
              type="button"
              onClick={() => {
                flushSync(() => setViewMode("source"));
                if (onChangeSkillMd) {
                  sourceTextareaRef.current?.focus();
                }
              }}
              className={`px-2 py-0.5 rounded-md font-medium inline-flex items-center gap-1 transition-colors ${
                viewMode === "source"
                  ? "bricks-gradient-bg"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {onChangeSkillMd ? (
                <Pencil className="w-3 h-3" />
              ) : (
                <Code2 className="w-3 h-3" />
              )}
              <span>Markdown</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            title="Copy skill.md"
            aria-label="Copy skill.md"
            className="h-7 w-7 rounded-lg border border-border bg-background/75 hover:bg-secondary inline-flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={handleDownload}
            title="Download skill.md"
            aria-label="Download skill.md"
            className="h-7 w-7 rounded-lg border border-border bg-background/75 hover:bg-secondary inline-flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          {onSaveSkillMd && (
            <button
              type="button"
              onClick={onSaveSkillMd}
              className="h-7 px-2.5 rounded-lg bricks-gradient-bg text-[11px] font-semibold inline-flex items-center gap-1"
            >
              <Check className="w-3 h-3" />
              <span>Save</span>
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      {viewMode === "source" ? (
        <div className="p-3 bg-background/40">
          {onChangeSkillMd ? (
            <textarea
              ref={sourceTextareaRef}
              inputMode="text"
              value={skillMd}
              onChange={(e) => onChangeSkillMd(e.target.value)}
              rows={compact ? 8 : 12}
              dir="auto"
              aria-label="Edit skill.md markdown source"
              className="w-full rounded-xl border border-border bg-background p-3 font-mono text-xs text-foreground leading-relaxed focus:outline-none focus:border-[var(--bricks-accent)] resize-y"
            />
          ) : (
            <pre
              dir="auto"
              className={`font-mono text-xs text-foreground/90 whitespace-pre-wrap leading-relaxed overflow-y-auto ${
                compact ? "max-h-52" : "max-h-80"
              }`}
            >
              {skillMd || "No skill.md defined yet."}
            </pre>
          )}
        </div>
      ) : (
        <div
          dir="auto"
          className={`p-3.5 space-y-3 overflow-y-auto ${
            compact ? "max-h-60" : ""
          }`}
        >
          {/* Notebook Title & Metadata Strip */}
          <div className="space-y-2 pb-2 border-b border-border/70">
            <h4 className="font-display font-bold text-sm text-foreground leading-snug">
              {parsed.title}
            </h4>
            {parsed.metadata.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {parsed.metadata.map((m, idx) => (
                  <div
                    key={`${m.label}-${idx}`}
                    className="rounded-lg border border-border/80 bg-secondary/35 px-2.5 py-1.5"
                  >
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
                      {m.label}
                    </div>
                    <div className="text-[11px] font-medium text-foreground truncate">
                      {m.value}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {parsed.introLines.length > 0 && (
              <p className="text-xs text-muted-foreground leading-relaxed">
                {parsed.introLines.join(" ")}
              </p>
            )}
          </div>

          {/* Numbered Sections */}
          {parsed.sections.length === 0 ? (
            <div className="text-xs text-muted-foreground py-4 text-center border border-dashed border-border rounded-xl">
              Add items or pick Structure & Behavior options above to populate your organized skill.md sections.
            </div>
          ) : (
            <div className="space-y-2">
              {parsed.sections.map((section, sIdx) => (
                <section
                  key={`${section.heading}-${sIdx}`}
                  className="rounded-xl border border-border/80 bg-background/55 p-3 space-y-1.5"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[var(--bricks-accent)]/15 text-[var(--bricks-accent)] tabular-nums shrink-0">
                      {section.numberBadge}
                    </span>
                    <h5 className="font-display font-semibold text-xs text-foreground">
                      {section.heading}
                    </h5>
                  </div>
                  <ul className="space-y-1 pl-1">
                    {section.bullets.map((b, bIdx) => (
                      <li
                        key={bIdx}
                        className="flex items-start gap-2 text-xs text-foreground/90 leading-relaxed"
                      >
                        <span className="text-[var(--bricks-accent)] font-mono text-[11px] mt-0.5 shrink-0">
                          {b.kind === "ordered" ? b.marker : "•"}
                        </span>
                        <span className="min-w-0 flex-1">
                          {renderSkillInline(b.text, `b-${sIdx}-${bIdx}`)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
