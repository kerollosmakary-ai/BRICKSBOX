import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import type { ExportFormat, NotebookPanel, WorkspaceAsset } from "@shared/schema";
import {
  downloadSvgAsPng,
  markdownToCleanHtml,
  sanitizeSvg,
  tableToCsv,
  triggerBlobDownload,
} from "@/lib/outputRenderers";
import {
  exportAllMobileInfographicRatios,
  exportInfographicAsset,
  extractInfographicDataFromSvg,
} from "@/lib/infographicExport";
import {
  Download,
  ExternalLink,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FileUp,
  FolderOpen,
  GitBranch,
  Globe,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pause,
  Play,
  Plus,
  Search,
  Smartphone,
  Trash2,
  Type as TypeIcon,
  Volume2,
  X,
} from "lucide-react";

export const STUDIO_ARTIFACT_FORMATS: Array<{
  id: ExportFormat;
  label: string;
  extLabel: string;
  icon: typeof FileText;
}> = [
  { id: "document", label: "Document", extLabel: ".md / .doc", icon: FileText },
  { id: "infographic", label: "Infographic", extLabel: "9:16 · 1:1 · 16:9", icon: ImageIcon },
  { id: "pwa_infographic", label: "PWA App", extLabel: ".html + app", icon: Smartphone },
  { id: "audio_wav", label: "Podcast Audio", extLabel: ".wav · solo / 2 hosts", icon: Volume2 },
  { id: "flowchart", label: "Flowchart", extLabel: ".svg / .mmd", icon: GitBranch },
];

type StudioTab = "all" | "files" | "artifacts";

interface StudioPanelCardProps {
  workspaceName: string;
  assets: WorkspaceAsset[];
  artifactPanels: NotebookPanel[];
  totalPanels: number;
  isBusy: boolean;
  isUploadingDoc: boolean;
  isLiveSearching: boolean;
  isPlaying: boolean;
  playingPanelId: string | null;
  audioLoadingPanelId: string | null;
  onUploadFiles: (files: File[]) => void;
  onAddTextAsset: (title: string, content: string) => void;
  onSearchTopic: (query: string) => Promise<boolean>;
  onOpenAssetAsPanel: (title: string, content: string) => void;
  onRemoveAsset: (assetId: string) => void;
  onOpenArtifactModal: (format: ExportFormat) => void;
  onFocusPanel: (panelId: string) => void;
  onDeletePanel: (panelId: string) => void;
  onPlayPanelText: (
    panelId: string,
    text: string,
    preAudioBase64?: string,
    preAudioMime?: string
  ) => void;
  onStopAudio: () => void;
  onNotify: (msg: string) => void;
}

export function StudioPanelCard({
  workspaceName,
  assets,
  artifactPanels,
  totalPanels,
  isBusy,
  isUploadingDoc,
  isLiveSearching,
  isPlaying,
  playingPanelId,
  audioLoadingPanelId,
  onUploadFiles,
  onAddTextAsset,
  onSearchTopic,
  onOpenAssetAsPanel,
  onRemoveAsset,
  onOpenArtifactModal,
  onFocusPanel,
  onDeletePanel,
  onPlayPanelText,
  onStopAudio,
  onNotify,
}: StudioPanelCardProps) {
  const [tab, setTab] = useState<StudioTab>("all");
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [showTopicSearch, setShowTopicSearch] = useState(false);
  const [topicQuery, setTopicQuery] = useState("");
  const [showAddText, setShowAddText] = useState(false);
  const [textTitle, setTextTitle] = useState("");
  const [textBody, setTextBody] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length > 0) {
      onUploadFiles(files);
    }
  };

  const handleDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsDraggingOver(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) {
      onUploadFiles(files);
    }
  };

  const submitTopicSearch = async () => {
    const clean = topicQuery.trim();
    if (!clean || isLiveSearching) return;
    const ok = await onSearchTopic(clean);
    if (ok) {
      setTopicQuery("");
      setShowTopicSearch(false);
    }
  };

  const submitAddText = () => {
    const clean = textBody.trim();
    if (!clean) return;
    onAddTextAsset(textTitle, clean);
    setTextTitle("");
    setTextBody("");
    setShowAddText(false);
  };

  const downloadAsset = (asset: WorkspaceAsset) => {
    const safeName = asset.name.replace(/[^a-zA-Z0-9._-]+/g, "_") || "source.txt";
    const filename = safeName.includes(".") ? safeName : `${safeName}.md`;
    triggerBlobDownload(asset.content, filename, "text/plain;charset=utf-8");
    onNotify(`Downloaded ${filename}`);
  };

  const downloadArtifact = async (panel: NotebookPanel) => {
    const baseSlug =
      (panel.title || workspaceName).toLowerCase().replace(/[^a-z0-9]+/g, "-") ||
      "artifact";
    if (panel.preview?.audioBase64) {
      const mime = panel.preview.audioMimeType || "audio/wav";
      const ext = mime === "audio/mpeg" ? "mp3" : "wav";
      const binary = atob(panel.preview.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      triggerBlobDownload(
        new Blob([bytes], { type: mime }),
        `${baseSlug}.${ext}`,
        mime
      );
      onNotify(`Downloaded .${ext}`);
      return;
    }
    const svg = sanitizeSvg(panel.preview?.svgMarkup || panel.content);
    if (svg) {
      triggerBlobDownload(svg, `${baseSlug}.svg`, "image/svg+xml;charset=utf-8");
      onNotify("Downloaded .svg");
      return;
    }
    if (panel.preview?.htmlContent) {
      triggerBlobDownload(
        panel.preview.htmlContent,
        `${baseSlug}.html`,
        "text/html;charset=utf-8"
      );
      onNotify("Downloaded .html");
      return;
    }
    if (panel.preview?.tableRows && panel.preview.tableRows.length > 0) {
      triggerBlobDownload(
        tableToCsv(panel.preview.tableHeaders || [], panel.preview.tableRows),
        `${baseSlug}.csv`,
        "text/csv;charset=utf-8"
      );
      onNotify("Downloaded .csv");
      return;
    }
    if (panel.exportFormat === "document" || panel.preview?.previewKind === "document") {
      const htmlDoc = markdownToCleanHtml(
        panel.preview?.documentMarkdown || panel.content,
        panel.title
      );
      triggerBlobDownload(htmlDoc, `${baseSlug}.doc`, "application/msword;charset=utf-8");
      onNotify("Downloaded .doc");
      return;
    }
    triggerBlobDownload(panel.content, `${baseSlug}.md`, "text/markdown;charset=utf-8");
    onNotify("Downloaded .md");
  };

  return (
    <section
      aria-label="Studio"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingOver(true);
      }}
      onDragLeave={() => setIsDraggingOver(false)}
      onDrop={handleDrop}
      className={`w-[calc(100vw-2rem)] sm:w-[440px] lg:w-[460px] h-full shrink-0 snap-start rounded-2xl border bg-card overflow-hidden flex flex-col transition-colors ${
        isDraggingOver ? "border-[var(--bricks-accent)]" : "border-border"
      }`}
    >
      {/* Studio Header */}
      <div className="px-4 py-2.5 border-b border-border bg-secondary/25 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Layers className="w-4 h-4 text-[var(--bricks-accent)] shrink-0" />
          <h2 className="font-display font-semibold text-sm text-foreground truncate">
            Studio
          </h2>
          <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
            · {assets.length} {assets.length === 1 ? "file" : "files"} ·{" "}
            {artifactPanels.length}{" "}
            {artifactPanels.length === 1 ? "artifact" : "artifacts"}
          </span>
        </div>

        <div className="inline-flex items-center rounded-lg border border-border bg-background p-0.5 shrink-0">
          {(
            [
              { id: "all", label: "All" },
              { id: "files", label: "Files" },
              { id: "artifacts", label: "Artifacts" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors ${
                tab === item.id
                  ? "bricks-gradient-bg"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable Studio Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-5">
        {/* FILES SECTION */}
        {(tab === "all" || tab === "files") && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground whitespace-nowrap">
                <FolderOpen className="w-3.5 h-3.5 text-[var(--bricks-accent)] shrink-0" />
                <span>Data ({assets.length})</span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={isUploadingDoc}
                  onClick={() => fileInputRef.current?.click()}
                  className="h-7 px-2 rounded-lg border border-border bg-background hover:bg-secondary text-[11px] font-medium text-foreground inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-40"
                >
                  {isUploadingDoc ? (
                    <Loader2 className="w-3 h-3 animate-spin text-[var(--bricks-accent)]" />
                  ) : (
                    <FileUp className="w-3 h-3 text-[var(--bricks-accent)]" />
                  )}
                  <span>Files</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddText((v) => !v);
                    setShowTopicSearch(false);
                  }}
                  className={`h-7 px-2 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                    showAddText
                      ? "border-[var(--bricks-accent)] bg-[var(--bricks-accent)]/15 text-foreground"
                      : "border-border bg-background hover:bg-secondary text-foreground"
                  }`}
                >
                  <TypeIcon className="w-3 h-3 text-[var(--bricks-accent)]" />
                  <span>Text</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowTopicSearch((v) => !v);
                    setShowAddText(false);
                  }}
                  className={`h-7 px-2 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                    showTopicSearch
                      ? "border-[var(--bricks-accent)] bg-[var(--bricks-accent)]/15 text-foreground"
                      : "border-border bg-background hover:bg-secondary text-foreground"
                  }`}
                >
                  <Globe className="w-3 h-3 text-[var(--bricks-accent)]" />
                  <span>Search</span>
                </button>
              </div>
            </div>

            {showAddText && (
              <div className="rounded-xl border border-border bg-background/70 p-2.5 space-y-2">
                <input
                  type="text"
                  value={textTitle}
                  dir="auto"
                  onChange={(e) => setTextTitle(e.target.value)}
                  placeholder="Text title (optional)…"
                  className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-[var(--bricks-accent)]"
                />
                <textarea
                  value={textBody}
                  dir="auto"
                  rows={3}
                  onChange={(e) => setTextBody(e.target.value)}
                  placeholder="Paste text or notes to add to Studio & Chat…"
                  className="w-full rounded-lg border border-border bg-background p-2.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-[var(--bricks-accent)] resize-y leading-relaxed"
                />
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowAddText(false)}
                    className="h-7 px-2.5 rounded-lg border border-border text-[11px] text-muted-foreground hover:text-foreground"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!textBody.trim()}
                    onClick={submitAddText}
                    className="h-7 px-3 rounded-lg bricks-gradient-bg text-[11px] font-semibold disabled:opacity-40"
                  >
                    Add Text
                  </button>
                </div>
              </div>
            )}

            {showTopicSearch && (
              <div className="flex items-center gap-1.5">
                <input
                  type="search"
                  value={topicQuery}
                  dir="auto"
                  onChange={(e) => setTopicQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void submitTopicSearch();
                    }
                  }}
                  placeholder="Search a topic to add as data…"
                  className="flex-1 min-w-0 rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-[var(--bricks-accent)]"
                />
                <button
                  type="button"
                  disabled={isLiveSearching || !topicQuery.trim()}
                  onClick={() => void submitTopicSearch()}
                  className="h-8 px-3 rounded-lg bricks-gradient-bg text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  {isLiveSearching ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  <span>Add</span>
                </button>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.txt,.md,.csv,.tsv,.json,.html,.htm,.xml,.yaml,.yml,.log,.ts,.tsx,.js,.jsx,.py,.png,.jpg,.jpeg,.webp,.gif,.mp3,.wav,.m4a,.ogg,.aac,.flac,.webm"
              onChange={handleFileChange}
              className="hidden"
            />

            {assets.length === 0 ? (
              <div
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className="rounded-xl border border-dashed border-border bg-background/50 hover:border-[var(--bricks-accent)]/60 p-4 text-center space-y-1.5 cursor-pointer transition-colors"
              >
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Drop or tap to upload PDF, Images, Audio, CSV, JSON, or Text — or add Text / Web Search above.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border/70 rounded-xl border border-border bg-background/50 overflow-hidden">
                {assets.map((asset) => {
                  const charCount = asset.content.length;
                  const sizeLabel =
                    charCount >= 1000
                      ? `${Math.max(1, Math.round(charCount / 1000))}k chars`
                      : `${charCount} chars`;
                  return (
                    <div
                      key={asset.id}
                      className="px-3 py-2.5 flex items-center justify-between gap-2 hover:bg-secondary/35 transition-colors"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <FileText className="w-3.5 h-3.5 text-[var(--bricks-accent)] shrink-0" />
                          <span className="text-xs font-medium text-foreground truncate">
                            {asset.name}
                          </span>
                        </div>
                        <div className="text-[11px] text-muted-foreground tabular-nums pl-5 truncate">
                          {sizeLabel}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenAssetAsPanel(asset.name, asset.content)}
                          title="Open file in a new editable panel"
                          className="h-7 px-2 rounded-lg border border-border bg-card hover:bg-secondary text-[11px] font-medium text-foreground inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Plus className="w-3 h-3 text-[var(--bricks-accent)]" />
                          <span>Panel</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadAsset(asset)}
                          title="Download file"
                          aria-label={`Download ${asset.name}`}
                          className="h-7 w-7 rounded-lg hover:bg-secondary inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveAsset(asset.id)}
                          title="Remove file"
                          aria-label={`Remove ${asset.name}`}
                          className="h-7 w-7 rounded-lg hover:bg-secondary inline-flex items-center justify-center text-muted-foreground hover:text-red-400"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* DIVIDER IN ALL VIEW */}
        {tab === "all" && <div className="border-t border-border/70" />}

        {/* ARTIFACTS SECTION */}
        {(tab === "all" || tab === "artifacts") && (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-foreground inline-flex items-center gap-1.5">
                  <FileCode2 className="w-3.5 h-3.5 text-[var(--bricks-accent)] shrink-0" />
                  <span>Create Artifact</span>
                </span>
                <span className="text-[11px] text-muted-foreground">
                  Built from your data, chat &amp; panels
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {STUDIO_ARTIFACT_FORMATS.map((fmt) => {
                  const Icon = fmt.icon;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      disabled={isBusy}
                      onClick={() => onOpenArtifactModal(fmt.id)}
                      className="rounded-xl border border-border bg-background hover:bg-secondary/60 hover:border-[var(--bricks-accent)]/70 p-2.5 text-left transition-colors disabled:opacity-40 flex items-center gap-2.5"
                    >
                      <span className="w-8 h-8 rounded-lg bg-secondary flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4 text-[var(--bricks-accent)]" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-foreground truncate">
                          {fmt.label}
                        </span>
                        <span className="block text-[11px] text-muted-foreground truncate">
                          {fmt.extLabel}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-foreground">
                  Generated Artifacts ({artifactPanels.length})
                </span>
              </div>

              {artifactPanels.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-background/50 p-4 text-center">
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    No artifacts generated yet. Choose Document, Infographic, PWA App, Audio, or Flowchart above.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-border/70 rounded-xl border border-border bg-background/50 overflow-hidden">
                  {artifactPanels.map((panel) => {
                    const fmtMeta =
                      panel.exportFormat === "audio_mp3"
                        ? STUDIO_ARTIFACT_FORMATS.find((f) => f.id === "audio_wav")
                        : STUDIO_ARTIFACT_FORMATS.find((f) => f.id === panel.exportFormat);
                    const Icon = fmtMeta?.icon || FileText;
                    const isAudio =
                      panel.exportFormat === "audio_wav" ||
                      panel.exportFormat === "audio_mp3" ||
                      panel.preview?.previewKind === "tts";
                    const playingThis = isPlaying && playingPanelId === panel.id;
                    const loadingThis = audioLoadingPanelId === panel.id;
                    const svg = sanitizeSvg(panel.preview?.svgMarkup || panel.content);

                    return (
                      <div
                        key={panel.id}
                        className="px-3 py-2.5 flex items-center justify-between gap-2 hover:bg-secondary/35 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => onFocusPanel(panel.id)}
                          className="min-w-0 flex-1 text-left flex items-center gap-2"
                        >
                          <Icon className="w-3.5 h-3.5 text-[var(--bricks-accent)] shrink-0" />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-medium text-foreground truncate">
                              {panel.title}
                            </div>
                            <div className="text-[11px] text-muted-foreground tabular-nums truncate">
                              {fmtMeta?.label || "Artifact"} ·{" "}
                              {new Date(panel.updatedAt).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </div>
                          </div>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          {isAudio && (
                            <button
                              type="button"
                              disabled={loadingThis}
                              onClick={() => {
                                if (playingThis) {
                                  onStopAudio();
                                } else {
                                  onPlayPanelText(
                                    panel.id,
                                    panel.preview?.ttsText || panel.content,
                                    panel.preview?.audioBase64,
                                    panel.preview?.audioMimeType
                                  );
                                }
                              }}
                              title={playingThis ? "Pause audio" : "Play audio"}
                              aria-label={playingThis ? "Pause audio" : "Play audio"}
                              className="h-7 w-7 rounded-lg hover:bg-secondary inline-flex items-center justify-center text-foreground"
                            >
                              {loadingThis ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--bricks-accent)]" />
                              ) : playingThis ? (
                                <Pause className="w-3.5 h-3.5 text-[var(--bricks-accent)]" />
                              ) : (
                                <Play className="w-3.5 h-3.5 text-[var(--bricks-accent)]" />
                              )}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => onFocusPanel(panel.id)}
                            title="Open artifact panel"
                            aria-label={`View ${panel.title}`}
                            className="h-7 w-7 rounded-lg hover:bg-secondary inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>

                          {svg && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  const slug =
                                    (panel.title || workspaceName)
                                      .toLowerCase()
                                      .replace(/[^a-z0-9]+/g, "-") || "artifact";
                                  if (
                                    panel.preview?.infographicData ||
                                    (panel.exportFormat === "infographic" &&
                                      !panel.preview?.mermaidCode)
                                  ) {
                                    const data =
                                      panel.preview?.infographicData ||
                                      extractInfographicDataFromSvg(svg, panel.title);
                                    void exportInfographicAsset({
                                      data,
                                      baseSlug: slug,
                                      aspectRatio: data.aspectRatio || "vertical",
                                      typography: data.typography || "editorial_serif",
                                      theme: data.theme || "obsidian",
                                      format: "png",
                                    })
                                      .then(() => onNotify("Downloaded mobile PNG"))
                                      .catch((e) =>
                                        onNotify(
                                          e instanceof Error
                                            ? e.message
                                            : "PNG export failed"
                                        )
                                      );
                                  } else {
                                    void downloadSvgAsPng(svg, `${slug}.png`).catch(
                                      (e) =>
                                        onNotify(
                                          e instanceof Error
                                            ? e.message
                                            : "PNG export failed"
                                        )
                                    );
                                  }
                                }}
                                title="Download PNG"
                                aria-label={`Download ${panel.title} as PNG`}
                                className="h-7 px-1.5 rounded-lg hover:bg-secondary inline-flex items-center justify-center text-[11px] font-medium text-muted-foreground hover:text-foreground"
                              >
                                PNG
                              </button>
                              {(panel.preview?.infographicData ||
                                (panel.exportFormat === "infographic" &&
                                  !panel.preview?.mermaidCode)) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const slug =
                                      (panel.title || workspaceName)
                                        .toLowerCase()
                                        .replace(/[^a-z0-9]+/g, "-") || "infographic";
                                    const data =
                                      panel.preview?.infographicData ||
                                      extractInfographicDataFromSvg(svg, panel.title);
                                    void exportAllMobileInfographicRatios({
                                      data,
                                      baseSlug: slug,
                                      typography: data.typography || "editorial_serif",
                                      theme: data.theme || "obsidian",
                                      format: "png",
                                    })
                                      .then(() =>
                                        onNotify("Exported 9:16, 1:1 & 16:9 PNGs")
                                      )
                                      .catch((e) =>
                                        onNotify(
                                          e instanceof Error
                                            ? e.message
                                            : "Batch PNG export failed"
                                        )
                                      );
                                  }}
                                  title="Export Horizontal, Vertical & Square PNGs"
                                  aria-label={`Export ${panel.title} in all 3 mobile ratios`}
                                  className="h-7 px-1.5 rounded-lg hover:bg-secondary inline-flex items-center justify-center text-[11px] font-semibold text-[var(--bricks-accent)]"
                                >
                                  3×
                                </button>
                              )}
                            </>
                          )}

                          {panel.preview?.tableRows &&
                            panel.preview.tableRows.length > 0 && (
                              <button
                                type="button"
                                onClick={() => void downloadArtifact(panel)}
                                title="Download CSV"
                                aria-label="Download CSV"
                                className="h-7 w-7 rounded-lg hover:bg-secondary inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
                              >
                                <FileSpreadsheet className="w-3.5 h-3.5" />
                              </button>
                            )}

                          <button
                            type="button"
                            onClick={() => void downloadArtifact(panel)}
                            title="Download artifact"
                            aria-label={`Download ${panel.title}`}
                            className="h-7 w-7 rounded-lg hover:bg-secondary inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onDeletePanel(panel.id)}
                            title="Delete artifact panel"
                            aria-label={`Delete ${panel.title}`}
                            className="h-7 w-7 rounded-lg hover:bg-secondary inline-flex items-center justify-center text-muted-foreground hover:text-red-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
