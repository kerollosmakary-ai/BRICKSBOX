import { useEffect, useRef, useState } from "react";
import type { BrixxMessage, WorkspaceAsset } from "@shared/schema";
import {
  Check,
  Copy,
  Database,
  Layers,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";

interface ChatPanelCardProps {
  boxId: string;
  workspaceName: string;
  assets: WorkspaceAsset[];
  messages: BrixxMessage[];
  panelCount: number;
  isBusy: boolean;
  onSendMessage: (prompt: string, sourceIds: string[]) => Promise<boolean>;
  onClearChat: () => void;
  onSaveReplyAsPanel: (title: string, content: string) => void;
  onFocusStudio: () => void;
  onNotify: (msg: string) => void;
}

export function ChatPanelCard({
  boxId,
  workspaceName,
  assets,
  messages,
  panelCount,
  isBusy,
  onSendMessage,
  onClearChat,
  onSaveReplyAsPanel,
  onFocusStudio,
  onNotify,
}: ChatPanelCardProps) {
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  // Reset local draft and scope filter when switching workspaces
  useEffect(() => {
    setDraft("");
    setSelectedSourceIds([]);
  }, [boxId]);

  // Drop stale selections if sources were removed
  useEffect(() => {
    setSelectedSourceIds((prev) =>
      prev.filter((id) => assets.some((a) => a.id === id))
    );
  }, [assets]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, isSending]);

  const toggleSourceId = (id: string) => {
    setSelectedSourceIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSend = async (overrideText?: string) => {
    const clean = (overrideText ?? draft).trim();
    if (!clean || isSending || isBusy) return;
    if (!overrideText) setDraft("");
    setIsSending(true);
    try {
      const ok = await onSendMessage(clean, selectedSourceIds);
      if (!ok && !overrideText) {
        setDraft(clean);
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleCopyReply = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1500);
      onNotify("Copied reply");
    } catch {
      onNotify("Copy failed");
    }
  };

  const derivePanelTitle = (content: string, idx: number): string => {
    const headingMatch = content.match(/^#{1,3}\s+(.+)$/m);
    if (headingMatch?.[1]) return headingMatch[1].trim().slice(0, 60);
    const firstLine = content.split(/\r?\n/)[0]?.replace(/^[-*•\d.)\s]+/, "").trim();
    if (firstLine && firstLine.length >= 4) {
      return firstLine.length > 48 ? `${firstLine.slice(0, 48)}…` : firstLine;
    }
    return `Chat Insight ${idx + 1}`;
  };

  const starterQuestions =
    assets.length > 0
      ? [
          "Summarize the key takeaways across my added data",
          "What are the most important numbers, facts, or decisions here?",
          "Extract action items or open questions from these sources",
        ]
      : [
          "Help me outline what data or questions to gather for this workspace",
          "Summarize what this workspace covers so far",
        ];

  return (
    <section
      aria-label="Chat with data"
      className="w-[calc(100vw-2rem)] sm:w-[440px] lg:w-[460px] h-full shrink-0 snap-start rounded-2xl border border-border bg-card overflow-hidden flex flex-col"
    >
      {/* Header */}
      <div className="px-4 py-2.5 border-b border-border bg-secondary/25 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare className="w-4 h-4 text-[var(--bricks-accent)] shrink-0" />
          <h2 className="font-display font-semibold text-sm text-foreground truncate">
            Chat
          </h2>
          <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
            · {assets.length} {assets.length === 1 ? "source" : "sources"}
            {messages.length > 0
              ? ` · ${messages.length} ${messages.length === 1 ? "msg" : "msgs"}`
              : ""}
          </span>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            disabled={isSending || isBusy}
            onClick={onClearChat}
            title="Clear chat history"
            className="h-7 px-2 rounded-lg border border-border bg-background hover:bg-secondary text-[11px] font-medium text-muted-foreground hover:text-foreground inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-40 shrink-0"
          >
            <Trash2 className="w-3 h-3" />
            <span>Clear</span>
          </button>
        )}
      </div>

      {/* Data Scope Bar */}
      <div className="px-3.5 py-2 border-b border-border/70 bg-background/50 flex items-center gap-1.5 overflow-x-auto shrink-0">
        {assets.length === 0 ? (
          <div className="w-full flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 truncate">
              <Database className="w-3 h-3 text-[var(--bricks-accent)] shrink-0" />
              No data loaded yet
            </span>
            <button
              type="button"
              onClick={onFocusStudio}
              className="text-[11px] font-medium text-[var(--bricks-accent)] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Layers className="w-3 h-3" />
              Add in Studio
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setSelectedSourceIds([])}
              className={`h-6 px-2 rounded-md border text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                selectedSourceIds.length === 0
                  ? "border-[var(--bricks-accent)] bg-[var(--bricks-accent)]/15 text-foreground"
                  : "border-border bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              All ({assets.length})
            </button>
            {assets.map((asset) => {
              const active = selectedSourceIds.includes(asset.id);
              return (
                <button
                  key={asset.id}
                  type="button"
                  onClick={() => toggleSourceId(asset.id)}
                  title={`Scope chat to ${asset.name}`}
                  className={`h-6 px-2 rounded-md border text-[11px] font-medium max-w-[150px] truncate shrink-0 transition-colors ${
                    active
                      ? "border-[var(--bricks-accent)] bg-[var(--bricks-accent)]/15 text-foreground"
                      : "border-border bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {asset.name}
                </button>
              );
            })}
          </>
        )}
      </div>

      {/* Scrollable Chat Thread */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col justify-center gap-4 py-4">
            <div className="space-y-1.5">
              <div className="text-sm font-semibold text-foreground">
                Chat with {workspaceName}
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {assets.length > 0
                  ? `Ask questions across your ${assets.length} loaded ${
                      assets.length === 1 ? "source" : "sources"
                    }${panelCount > 0 ? ` and ${panelCount} panels` : ""}. Save any reply as an editable panel or head to Studio to produce Document, Infographic, PWA, Audio, or Flowchart artifacts.`
                  : "Add files, text, or search data in Studio to chat directly with your data and generate artifacts."}
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-muted-foreground">
                Try asking:
              </div>
              {starterQuestions.map((q, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={isSending || isBusy}
                  onClick={() => void handleSend(q)}
                  className="w-full text-left rounded-xl border border-border bg-background hover:bg-secondary/60 px-3 py-2 text-xs text-foreground transition-colors flex items-start gap-2 disabled:opacity-40"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[var(--bricks-accent)] shrink-0 mt-0.5" />
                  <span className="leading-snug">{q}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {messages.map((msg, idx) => {
              const isUser = msg.role === "user";
              if (isUser) {
                return (
                  <div
                    key={msg.id}
                    className="ml-6 rounded-xl border border-border bg-secondary/50 px-3.5 py-2.5 text-xs text-foreground leading-relaxed whitespace-pre-wrap"
                    dir="auto"
                  >
                    {msg.content}
                  </div>
                );
              }

              return (
                <div
                  key={msg.id}
                  className="rounded-xl border border-border bg-background/70 p-3.5 space-y-2.5"
                >
                  <div
                    dir="auto"
                    className="text-xs text-foreground leading-relaxed whitespace-pre-wrap select-text"
                  >
                    {msg.content}
                  </div>
                  {msg.citedSources && msg.citedSources.length > 0 && (
                    <div className="text-[11px] text-muted-foreground truncate">
                      Sources: {msg.citedSources.join(" · ")}
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border/60">
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {new Date(msg.timestamp).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopyReply(msg.id, msg.content)}
                        className="h-6 px-2 rounded-md border border-border bg-card hover:bg-secondary text-[11px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedId === msg.id ? "Copied" : "Copy"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSaveReplyAsPanel(
                            derivePanelTitle(msg.content, idx),
                            msg.content
                          )
                        }
                        className="h-6 px-2 rounded-md border border-border bg-card hover:bg-secondary text-[11px] font-medium text-foreground inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <Plus className="w-3 h-3 text-[var(--bricks-accent)]" />
                        <span>Save Panel</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}

            {isSending && (
              <div className="rounded-xl border border-border bg-background/60 px-3.5 py-2.5 text-xs text-muted-foreground inline-flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--bricks-accent)]" />
                <span>Searching loaded data…</span>
              </div>
            )}
            <div ref={threadEndRef} />
          </>
        )}
      </div>

      {/* Bottom Chat Composer */}
      <div className="p-3 border-t border-border bg-background/60 shrink-0">
        <div className="flex items-end gap-2 rounded-xl border border-border bg-card p-2 focus-within:border-[var(--bricks-accent)]">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            rows={2}
            dir="auto"
            placeholder={
              assets.length > 0
                ? "Ask anything about your files, text, or search data…"
                : "Ask a question (add data in Studio for grounded answers)…"
            }
            className="flex-1 min-w-0 bg-transparent px-1.5 py-1 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none resize-none leading-relaxed"
          />
          <button
            type="button"
            disabled={!draft.trim() || isSending || isBusy}
            onClick={() => void handleSend()}
            aria-label="Send chat message"
            className="h-8 px-3 rounded-lg bricks-gradient-bg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            {isSending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>Send</span>
          </button>
        </div>
      </div>
    </section>
  );
}
