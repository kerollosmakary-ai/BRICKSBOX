import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import type { PreviewLink, WorkspaceAsset } from "@shared/schema";
import { dataSearchApi, uploadDocumentApi } from "@/lib/brixxApi";
import { safeHttpsUrl } from "@/lib/outputRenderers";
import {
  ArrowRight,
  ExternalLink,
  FileText,
  FileUp,
  Globe,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";

interface NotebookSetupViewProps {
  initialName: string;
  initialPromptSeed?: string;
  initialAssets?: WorkspaceAsset[];
  isBusy: boolean;
  onRename: (nextName: string) => void;
  onGenerateStartingNotes: (params: {
    name: string;
    prompt: string;
    assets: WorkspaceAsset[];
  }) => void;
  onStartBlankPanel: (params: {
    name: string;
    assets: WorkspaceAsset[];
  }) => void;
  onNotify: (msg: string) => void;
}

export function NotebookSetupView({
  initialName,
  initialPromptSeed = "",
  initialAssets = [],
  isBusy,
  onRename,
  onGenerateStartingNotes,
  onStartBlankPanel,
  onNotify,
}: NotebookSetupViewProps) {
  const [notebookName, setNotebookName] = useState(
    initialName === "New BRICKS BOX" ? "Untitled Notebook" : initialName
  );
  const [attachedAssets, setAttachedAssets] = useState<WorkspaceAsset[]>(initialAssets);
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchingTopic, setIsSearchingTopic] = useState(false);
  const [latestSearchLinks, setLatestSearchLinks] = useState<PreviewLink[]>([]);

  const [pastedTitle, setPastedTitle] = useState("");
  const [pastedText, setPastedText] = useState("");

  const [startingPrompt, setStartingPrompt] = useState(initialPromptSeed);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isDefaultTitle = (val: string) =>
    !val.trim() ||
    val === "Untitled Notebook" ||
    val === "BRICKS Playground" ||
    val === "New BRICKS BOX";

  const handleUploadFiles = async (files: File[]) => {
    if (files.length === 0 || isUploadingDoc || isBusy) return;
    setIsUploadingDoc(true);
    try {
      for (const file of files) {
        const res = await uploadDocumentApi(file);
        setAttachedAssets((prev) => [res.asset, ...prev]);
        if (isDefaultTitle(notebookName)) {
          const cleanTitle = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
          if (cleanTitle) {
            setNotebookName(cleanTitle);
            onRename(cleanTitle);
          }
        }
        onNotify(
          `Uploaded ${res.asset.name}${res.pages ? ` (${res.pages} pages)` : ""}`
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Document upload failed");
    } finally {
      setIsUploadingDoc(false);
    }
  };

  const handleAddPastedText = () => {
    const clean = pastedText.trim();
    if (!clean || isBusy) return;
    const firstLine = clean.split(/\r?\n/)[0]?.trim() || "";
    const derivedName =
      pastedTitle.trim() ||
      (firstLine.length > 36 ? `${firstLine.slice(0, 36)}…` : firstLine) ||
      `Notes ${attachedAssets.length + 1}`;
    const textAsset: WorkspaceAsset = {
      id: `text-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: derivedName,
      mimeType: "text/plain",
      content: clean,
      addedAt: new Date().toISOString(),
    };
    setAttachedAssets((prev) => [textAsset, ...prev]);
    if (isDefaultTitle(notebookName) && pastedTitle.trim()) {
      setNotebookName(pastedTitle.trim());
      onRename(pastedTitle.trim());
    }
    setPastedTitle("");
    setPastedText("");
    onNotify(`Added text: ${textAsset.name}`);
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      void handleUploadFiles(files);
    }
    e.target.value = "";
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingOver(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) {
      void handleUploadFiles(files);
    }
  };

  const handleSearchTopic = async () => {
    const q = searchQuery.trim();
    if (!q || isSearchingTopic || isBusy) return;
    setIsSearchingTopic(true);
    try {
      const res = await dataSearchApi({ query: q, notebookName });
      const searchAsset: WorkspaceAsset = {
        id: `search-${Date.now()}`,
        name: `Search · ${res.title}`,
        mimeType: "text/markdown",
        content: res.assetContent,
        addedAt: new Date().toISOString(),
      };
      setAttachedAssets((prev) => [searchAsset, ...prev]);
      setLatestSearchLinks(res.links);
      if (isDefaultTitle(notebookName)) {
        setNotebookName(res.title);
        onRename(res.title);
      }
      setSearchQuery("");
      onNotify(`Topic attached (${res.links.length} sources)`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Topic search failed");
    } finally {
      setIsSearchingTopic(false);
    }
  };

  const quickPromptStarters =
    attachedAssets.length > 0
      ? [
          "Turn these sources into clear starting note panels with key insights and action items",
          "Extract the main facts, figures, and open questions into editable study panels",
          "Summarize each source into its own focused note panel",
        ]
      : [
          "Outline the key goals, structure, and next steps for this topic",
          "Create a clean research brief and action plan panel",
        ];

  const canGenerate =
    attachedAssets.length > 0 || startingPrompt.trim().length > 0;

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-background">
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-[780px] mx-auto space-y-5">
          {/* Notebook Title */}
          <div className="space-y-1.5">
            <label
              htmlFor="notebook-start-title"
              className="text-xs font-medium text-muted-foreground"
            >
              Notebook Title
            </label>
            <input
              id="notebook-start-title"
              type="text"
              value={notebookName}
              onChange={(e) => {
                setNotebookName(e.target.value);
                onRename(e.target.value);
              }}
              dir="auto"
              placeholder="Name your notebook..."
              className="w-full rounded-xl border border-border bg-card px-3.5 py-2.5 font-display font-semibold text-base text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:border-[var(--bricks-accent)]"
            />
          </div>

          {/* Step 1: Sources — Upload Files, Search Data, or Add Text */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* Upload Documents */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingOver(true);
              }}
              onDragLeave={() => setIsDraggingOver(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`rounded-2xl border-2 border-dashed p-5 cursor-pointer transition-colors flex flex-col items-center justify-center text-center gap-2 min-h-[156px] ${
                isDraggingOver
                  ? "border-[var(--bricks-accent)] bg-[var(--bricks-accent)]/10"
                  : "border-border bg-card hover:border-[var(--bricks-accent)]/60"
              }`}
            >
              <div className="w-10 h-10 rounded-xl bg-secondary flex items-center justify-center">
                {isUploadingDoc ? (
                  <Loader2 className="w-5 h-5 animate-spin text-[var(--bricks-accent)]" />
                ) : (
                  <FileUp className="w-5 h-5 text-[var(--bricks-accent)]" />
                )}
              </div>
              <div className="text-sm font-semibold text-foreground">
                {isUploadingDoc ? "Reading document…" : "Upload Files"}
              </div>
              <div className="text-xs text-muted-foreground leading-relaxed">
                Drop or pick PDF, TXT, Markdown, CSV, JSON, or HTML
              </div>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.txt,.md,.csv,.json,.html,.htm,.xml,.log"
                onChange={handleFileInputChange}
                className="hidden"
              />
            </div>

            {/* Search Data */}
            <div className="rounded-2xl border border-border bg-card p-5 flex flex-col justify-between gap-3 min-h-[156px]">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <Globe className="w-4 h-4 text-[var(--bricks-accent)]" />
                  <span>Search Data</span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Pull live web research and verified sources directly into this notebook.
                </p>
              </div>

              <div className="flex items-center gap-1.5 rounded-xl border border-border bg-background p-1.5 focus-within:border-[var(--bricks-accent)]">
                <input
                  type="text"
                  inputMode="search"
                  enterKeyHint="search"
                  value={searchQuery}
                  dir="auto"
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleSearchTopic();
                    }
                  }}
                  placeholder="Enter a topic to research…"
                  className="flex-1 min-w-0 bg-transparent px-2 py-1 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!searchQuery.trim() || isSearchingTopic || isBusy}
                  onClick={() => void handleSearchTopic()}
                  className="h-8 px-3 rounded-lg bricks-gradient-bg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  {isSearchingTopic ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  <span>Search</span>
                </button>
              </div>

              {latestSearchLinks.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {latestSearchLinks.slice(0, 3).map((lnk, idx) => {
                    const safeUrl = safeHttpsUrl(lnk.url);
                    if (!safeUrl) return null;
                    return (
                      <a
                        key={idx}
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-border bg-background text-[11px] text-muted-foreground hover:text-foreground max-w-[190px] truncate"
                      >
                        <ExternalLink className="w-2.5 h-2.5 text-[var(--bricks-accent)] shrink-0" />
                        <span className="truncate">{lnk.title}</span>
                      </a>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Add Raw Text */}
          <div className="rounded-2xl border border-border bg-card p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-semibold text-foreground inline-flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-[var(--bricks-accent)]" />
                <span>Add Text</span>
              </div>
              <button
                type="button"
                disabled={!pastedText.trim() || isBusy}
                onClick={handleAddPastedText}
                className="h-7 px-2.5 rounded-lg border border-border bg-background hover:bg-secondary text-xs font-medium text-foreground inline-flex items-center gap-1 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5 text-[var(--bricks-accent)]" />
                <span>Add Text Source</span>
              </button>
            </div>
            <input
              type="text"
              value={pastedTitle}
              onChange={(e) => setPastedTitle(e.target.value)}
              dir="auto"
              placeholder="Text title (optional)…"
              className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-[var(--bricks-accent)]"
            />
            <textarea
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              rows={3}
              dir="auto"
              placeholder="Paste text, notes, transcripts, or raw data to add as a source…"
              className="w-full rounded-xl border border-border bg-background p-3 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-[var(--bricks-accent)] resize-y leading-relaxed"
            />
          </div>

          {/* Attached Sources List */}
          {attachedAssets.length > 0 && (
            <div className="rounded-2xl border border-border bg-card p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                <span>Loaded Sources ({attachedAssets.length})</span>
                <span className="text-[11px] font-normal text-muted-foreground">
                  Used across all notebook panels
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {attachedAssets.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-3.5 h-3.5 text-[var(--bricks-accent)] shrink-0" />
                      <span className="font-medium text-foreground truncate">{a.name}</span>
                      <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                        {Math.max(1, Math.round(a.content.length / 1000))}k
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setAttachedAssets((prev) => prev.filter((x) => x.id !== a.id))
                      }
                      aria-label={`Remove ${a.name}`}
                      className="text-muted-foreground hover:text-red-400 p-0.5 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Step 2: Prompt to turn sources into editable starting note panels */}
          <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="starting-notes-prompt"
                className="text-sm font-semibold text-foreground inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-4 h-4 text-[var(--bricks-accent)]" />
                <span>Starting Prompt</span>
              </label>
              <span className="text-[11px] text-muted-foreground">
                Turns sources into editable note panels
              </span>
            </div>

            <textarea
              id="starting-notes-prompt"
              value={startingPrompt}
              onChange={(e) => setStartingPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && canGenerate && !isBusy) {
                  e.preventDefault();
                  onGenerateStartingNotes({
                    name: notebookName.trim() || "Untitled Notebook",
                    prompt: startingPrompt,
                    assets: attachedAssets,
                  });
                }
              }}
              rows={3}
              dir="auto"
              placeholder={
                attachedAssets.length > 0
                  ? "Describe the starting notes you want generated from your uploaded documents & search results..."
                  : "Describe what this notebook should start with (or upload a doc / search a topic above)..."
              }
              className="w-full rounded-xl border border-border bg-background p-3 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-[var(--bricks-accent)] resize-y leading-relaxed"
            />

            <div className="flex flex-wrap gap-1.5">
              {quickPromptStarters.map((q, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setStartingPrompt(q)}
                  className="px-2.5 py-1.5 rounded-lg border border-border bg-background hover:bg-secondary text-xs text-muted-foreground hover:text-foreground transition-colors text-left"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Launch Bar */}
      <div className="px-4 sm:px-6 py-3 border-t border-border bg-card flex flex-wrap items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          disabled={isBusy}
          onClick={() =>
            onStartBlankPanel({
              name: notebookName.trim() || "Untitled Notebook",
              assets: attachedAssets,
            })
          }
          className="h-9 px-3 rounded-xl border border-border bg-background hover:bg-secondary text-xs font-medium text-foreground inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Start Blank Panel</span>
        </button>

        <button
          type="button"
          disabled={!canGenerate || isBusy}
          onClick={() =>
            onGenerateStartingNotes({
              name: notebookName.trim() || "Untitled Notebook",
              prompt: startingPrompt,
              assets: attachedAssets,
            })
          }
          className="h-9 px-4 rounded-xl bricks-gradient-bg text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm disabled:opacity-40 whitespace-nowrap transition-transform active:scale-95 ml-auto"
        >
          {isBusy ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Sparkles className="w-3.5 h-3.5" />
          )}
          <span>{isBusy ? "Creating Starting Notes…" : "Create Starting Notes"}</span>
          {!isBusy && <ArrowRight className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
}
