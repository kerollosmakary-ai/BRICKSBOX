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
  Type as TypeIcon,
  X,
} from "lucide-react";

type InputSourceTab = "files" | "text" | "search";

interface StartNewDataCardProps {
  isBusy?: boolean;
  onStartWorkspace: (params: { name: string; assets: WorkspaceAsset[] }) => void;
  onNotify: (msg: string) => void;
}

function getSourceKindLabel(asset: WorkspaceAsset): string {
  if (asset.name.startsWith("Search ·")) return "Search";
  if (asset.id.startsWith("text-") || asset.mimeType === "text/plain") {
    return asset.name.includes(".") ? "File" : "Text";
  }
  return "File";
}

function formatCharCount(len: number): string {
  if (len >= 1000) return `${Math.max(1, Math.round(len / 1000))}k chars`;
  return `${len} chars`;
}

export function StartNewDataCard({
  isBusy = false,
  onStartWorkspace,
  onNotify,
}: StartNewDataCardProps) {
  const [activeTab, setActiveTab] = useState<InputSourceTab>("files");
  const [notebookName, setNotebookName] = useState("");
  const [stagedAssets, setStagedAssets] = useState<WorkspaceAsset[]>([]);

  // Files tab
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Text tab
  const [textTitle, setTextTitle] = useState("");
  const [textBody, setTextBody] = useState("");

  // Search Data tab
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchingData, setIsSearchingData] = useState(false);
  const [latestLinks, setLatestLinks] = useState<PreviewLink[]>([]);

  const isDefaultName = (val: string) =>
    !val.trim() || val.trim() === "Untitled Notebook";

  const handleUploadFiles = async (files: File[]) => {
    if (files.length === 0 || isUploadingDoc || isBusy) return;
    setIsUploadingDoc(true);
    try {
      for (const file of files) {
        const res = await uploadDocumentApi(file);
        setStagedAssets((prev) => [res.asset, ...prev]);
        if (isDefaultName(notebookName)) {
          const clean = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
          if (clean) setNotebookName(clean);
        }
        const details = [
          res.pages ? `${res.pages}p` : "",
          res.chunksCount ? `${res.chunksCount} chunks` : "",
        ]
          .filter(Boolean)
          .join(" · ");
        onNotify(
          `Indexed ${res.asset.name}${details ? ` (${details})` : ""}`
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "File upload failed");
    } finally {
      setIsUploadingDoc(false);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length > 0) void handleUploadFiles(files);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingOver(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) void handleUploadFiles(files);
  };

  const buildTextAsset = (titleRaw: string, bodyRaw: string): WorkspaceAsset => {
    const cleanBody = bodyRaw.trim();
    const firstLine = cleanBody.split(/\r?\n/)[0]?.trim() || "";
    const derivedTitle =
      titleRaw.trim() ||
      (firstLine.length > 36 ? `${firstLine.slice(0, 36)}…` : firstLine) ||
      `Notes ${stagedAssets.length + 1}`;
    return {
      id: `text-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: derivedTitle,
      mimeType: "text/plain",
      content: cleanBody,
      addedAt: new Date().toISOString(),
    };
  };

  const handleAddText = () => {
    const cleanBody = textBody.trim();
    if (!cleanBody) return;
    const asset = buildTextAsset(textTitle, cleanBody);
    setStagedAssets((prev) => [asset, ...prev]);
    if (isDefaultName(notebookName) && textTitle.trim()) {
      setNotebookName(textTitle.trim());
    }
    setTextTitle("");
    setTextBody("");
    onNotify(`Added text: ${asset.name}`);
  };

  const handleSearchData = async () => {
    const q = searchQuery.trim();
    if (!q || isSearchingData || isBusy) return;
    setIsSearchingData(true);
    try {
      const res = await dataSearchApi({
        query: q,
        notebookName: notebookName.trim() || q,
      });
      const asset: WorkspaceAsset = {
        id: `search-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: `Search · ${res.title}`,
        mimeType: "text/markdown",
        content: res.assetContent,
        addedAt: new Date().toISOString(),
      };
      setStagedAssets((prev) => [asset, ...prev]);
      setLatestLinks(res.links);
      if (isDefaultName(notebookName)) {
        setNotebookName(res.title);
      }
      setSearchQuery("");
      onNotify(`Added search data (${res.links.length} sources)`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Data search failed");
    } finally {
      setIsSearchingData(false);
    }
  };

  const handleLaunch = (openEmpty = false) => {
    let finalAssets = stagedAssets;
    let resolvedName = notebookName.trim();

    if (!openEmpty && textBody.trim()) {
      const autoAsset = buildTextAsset(textTitle, textBody);
      finalAssets = [autoAsset, ...finalAssets];
      if (!resolvedName && textTitle.trim()) {
        resolvedName = textTitle.trim();
      }
    }

    if (!resolvedName) {
      resolvedName =
        finalAssets[0]?.name.replace(/^Search ·\s*/, "").replace(/\.[^.]+$/, "") ||
        "Untitled Notebook";
    }

    onStartWorkspace({
      name: resolvedName,
      assets: openEmpty ? [] : finalAssets,
    });

    setNotebookName("");
    setStagedAssets([]);
    setTextTitle("");
    setTextBody("");
    setSearchQuery("");
    setLatestLinks([]);
  };

  const canStartWithData = stagedAssets.length > 0 || textBody.trim().length > 0;

  return (
    <section
      aria-label="Start New Workspace"
      className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4"
    >
      {/* Top Row: Heading + Title Input + Input Method Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display font-semibold text-base sm:text-lg text-foreground">
            Start New
          </h1>
          <p className="text-xs text-muted-foreground">
            Add files, text, or search data — then chat with it and produce artifacts in Studio.
          </p>
        </div>

        <div className="inline-flex items-center rounded-xl border border-border bg-background p-1 shrink-0 self-start lg:self-auto">
          {(
            [
              { id: "files", label: "Files", icon: FileUp },
              { id: "text", label: "Text", icon: TypeIcon },
              { id: "search", label: "Search Data", icon: Globe },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  active
                    ? "bricks-gradient-bg"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Optional Workspace Name */}
      <input
        id="home-start-title"
        type="text"
        value={notebookName}
        onChange={(e) => setNotebookName(e.target.value)}
        dir="auto"
        placeholder="Workspace title (optional — auto-named from your first source)…"
        className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm font-medium text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-[var(--bricks-accent)]"
      />

      {/* Active Input Tab Body */}
      {activeTab === "files" && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingOver(true);
          }}
          onDragLeave={() => setIsDraggingOver(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`rounded-xl border-2 border-dashed p-5 cursor-pointer transition-colors flex flex-col sm:flex-row items-center justify-between gap-3 ${
            isDraggingOver
              ? "border-[var(--bricks-accent)] bg-[var(--bricks-accent)]/10"
              : "border-border bg-background/60 hover:border-[var(--bricks-accent)]/60"
          }`}
        >
          <div className="flex items-center gap-3 text-center sm:text-left">
            <div className="w-10 h-10 rounded-xl bg-secondary flex items-center justify-center shrink-0">
              {isUploadingDoc ? (
                <Loader2 className="w-5 h-5 animate-spin text-[var(--bricks-accent)]" />
              ) : (
                <FileUp className="w-5 h-5 text-[var(--bricks-accent)]" />
              )}
            </div>
            <div>
              <div className="text-sm font-semibold text-foreground">
                {isUploadingDoc ? "Indexing upload…" : "Drop files or click to upload"}
              </div>
              <div className="text-xs text-muted-foreground">
                PDF, Images, Audio, CSV, JSON, Markdown, or Text — any upload becomes searchable
              </div>
            </div>
          </div>

          <span className="h-8 px-3 rounded-lg border border-border bg-card text-xs font-medium text-foreground inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
            <Plus className="w-3.5 h-3.5 text-[var(--bricks-accent)]" />
            <span>Add Files</span>
          </span>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.txt,.md,.csv,.tsv,.json,.html,.htm,.xml,.yaml,.yml,.log,.ts,.tsx,.js,.jsx,.py,.png,.jpg,.jpeg,.webp,.gif,.mp3,.wav,.m4a,.ogg,.aac,.flac,.webm"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>
      )}

      {activeTab === "text" && (
        <div className="rounded-xl border border-border bg-background/60 p-3.5 space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={textTitle}
              onChange={(e) => setTextTitle(e.target.value)}
              dir="auto"
              placeholder="Text title (optional)…"
              className="flex-1 min-w-0 rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-[var(--bricks-accent)]"
            />
            <button
              type="button"
              disabled={!textBody.trim()}
              onClick={handleAddText}
              className="h-8 px-3 rounded-lg border border-border bg-card hover:bg-secondary text-xs font-medium text-foreground inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-40 shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-[var(--bricks-accent)]" />
              <span>Stage Text</span>
            </button>
          </div>
          <textarea
            value={textBody}
            onChange={(e) => setTextBody(e.target.value)}
            rows={4}
            dir="auto"
            placeholder="Paste notes, transcripts, specifications, article text, or any raw data here…"
            className="w-full rounded-lg border border-border bg-background p-3 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-[var(--bricks-accent)] resize-y leading-relaxed"
          />
        </div>
      )}

      {activeTab === "search" && (
        <div className="rounded-xl border border-border bg-background/60 p-3.5 space-y-2.5">
          <div className="flex items-center gap-2">
            <input
              type="search"
              value={searchQuery}
              dir="auto"
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleSearchData();
                }
              }}
              placeholder="Search live web data on any topic, company, dataset, or question…"
              className="flex-1 min-w-0 rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-[var(--bricks-accent)]"
            />
            <button
              type="button"
              disabled={!searchQuery.trim() || isSearchingData || isBusy}
              onClick={() => void handleSearchData()}
              className="h-8 px-3.5 rounded-lg bricks-gradient-bg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40 shrink-0"
            >
              {isSearchingData ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Search className="w-3.5 h-3.5" />
              )}
              <span>{isSearchingData ? "Searching…" : "Search Data"}</span>
            </button>
          </div>

          {latestLinks.length > 0 && (
            <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground">
              {latestLinks.slice(0, 3).map((lnk, idx) => {
                const safeUrl = safeHttpsUrl(lnk.url);
                if (!safeUrl) return null;
                return (
                  <a
                    key={idx}
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 hover:text-foreground underline-offset-2 hover:underline max-w-[220px] truncate"
                  >
                    <ExternalLink className="w-3 h-3 text-[var(--bricks-accent)] shrink-0" />
                    <span className="truncate">{lnk.title}</span>
                  </a>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Staged Data Strip */}
      {stagedAssets.length > 0 && (
        <div className="rounded-xl border border-border bg-background/50 divide-y divide-border/70 overflow-hidden">
          {stagedAssets.map((asset) => (
            <div
              key={asset.id}
              className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-3.5 h-3.5 text-[var(--bricks-accent)] shrink-0" />
                <span className="font-medium text-foreground truncate">
                  {asset.name}
                </span>
                <span className="text-[11px] text-muted-foreground tabular-nums whitespace-nowrap shrink-0">
                  · {getSourceKindLabel(asset)} · {formatCharCount(asset.content.length)}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setStagedAssets((prev) => prev.filter((x) => x.id !== asset.id))
                }
                aria-label={`Remove ${asset.name}`}
                className="w-6 h-6 rounded-md hover:bg-secondary inline-flex items-center justify-center text-muted-foreground hover:text-red-400 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Action Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <span className="text-xs text-muted-foreground tabular-nums">
          {stagedAssets.length > 0
            ? `${stagedAssets.length} ${stagedAssets.length === 1 ? "source" : "sources"} staged`
            : textBody.trim()
              ? "Text ready to start"
              : "Add 1+ files, text, or search data — or open empty"}
        </span>

        <div className="flex items-center gap-2 ml-auto shrink-0">
          {!canStartWithData && (
            <button
              type="button"
              disabled={isBusy || isUploadingDoc || isSearchingData}
              onClick={() => handleLaunch(true)}
              className="h-9 px-3 rounded-xl border border-border bg-background hover:bg-secondary text-xs font-medium text-foreground whitespace-nowrap disabled:opacity-40"
            >
              Open Empty
            </button>
          )}
          <button
            type="button"
            disabled={!canStartWithData || isBusy || isUploadingDoc || isSearchingData}
            onClick={() => handleLaunch(false)}
            className="h-9 px-4 rounded-xl bricks-gradient-bg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40"
          >
            <span>Start &amp; Chat</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </section>
  );
}
