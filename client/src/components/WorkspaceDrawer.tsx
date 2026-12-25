import { useEffect, useRef, useState, type ChangeEvent } from "react";
import type { BrixxBox, WorkspaceAsset, WorkspaceHistoryEntry } from "@shared/schema";
import { uploadDocumentApi } from "@/lib/brixxApi";
import { triggerBlobDownload } from "@/lib/outputRenderers";
import { formatRelativeTime } from "@/lib/bricksPrefs";
import { PolicyExampleLayer } from "@/components/PolicyExampleLayer";
import {
  Check,
  Download,
  FileText,
  FolderOpen,
  History,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from "lucide-react";

type DrawerTab = "example" | "yaml" | "assets" | "actions" | "outputs" | "history";

interface WorkspaceDrawerProps {
  open: boolean;
  box: BrixxBox;
  onClose: () => void;
  onUpdateBox: (updater: (prev: BrixxBox) => BrixxBox) => void;
  onToast: (msg: string) => void;
}

export function WorkspaceDrawer({
  open,
  box,
  onClose,
  onUpdateBox,
  onToast,
}: WorkspaceDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>("example");
  const [exampleDraft, setExampleDraft] = useState(box.exampleText);
  const [yamlDraft, setYamlDraft] = useState(box.workspaceYaml);
  const [assetTitle, setAssetTitle] = useState("");
  const [assetBody, setAssetBody] = useState("");
  const assetUploadRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setExampleDraft(box.exampleText);
    setYamlDraft(box.workspaceYaml);
  }, [open, box.id, box.exampleText, box.workspaceYaml]);

  if (!open) return null;

  const tabs: Array<{ id: DrawerTab; label: string }> = [
    { id: "example", label: "Example" },
    { id: "yaml", label: "workspace.yaml" },
    { id: "assets", label: `assets (${box.assets.length})` },
    { id: "actions", label: `actions (${box.actionRuns.length})` },
    { id: "outputs", label: `outputs (${box.outputs.length})` },
    { id: "history", label: `history (${box.history.length})` },
  ];

  const handleExampleChange = (nextText: string) => {
    setExampleDraft(nextText);
    onUpdateBox((prev) => ({
      ...prev,
      exampleText: nextText,
    }));
  };

  const handleSaveYaml = () => {
    onUpdateBox((prev) => ({
      ...prev,
      workspaceYaml: yamlDraft,
    }));
    onToast("workspace.yaml saved");
  };

  const handleAddTextAsset = () => {
    if (!assetBody.trim()) return;
    const asset: WorkspaceAsset = {
      id: `asset-${Date.now()}`,
      name: assetTitle.trim() || `note_${box.assets.length + 1}.txt`,
      mimeType: "text/plain",
      content: assetBody.trim(),
      addedAt: new Date().toISOString(),
    };
    onUpdateBox((prev) => ({
      ...prev,
      assets: [asset, ...prev.assets],
    }));
    setAssetTitle("");
    setAssetBody("");
    onToast(`Added ${asset.name} to assets/`);
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      onToast("File is larger than 12 MB limit");
      return;
    }
    try {
      const res = await uploadDocumentApi(file);
      onUpdateBox((prev) => ({
        ...prev,
        assets: [res.asset, ...prev.assets],
      }));
      onToast(`Uploaded ${res.asset.name} (${res.chars.toLocaleString()} chars)`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to parse uploaded file");
    }
  };

  const handleRestoreHistory = (entry: WorkspaceHistoryEntry) => {
    onUpdateBox((prev) => ({
      ...prev,
      skillMd: entry.skillSnapshot || prev.skillMd,
      promptMd: entry.promptSnapshot || prev.promptMd,
      lastOutput: entry.outputSnapshot || prev.lastOutput,
    }));
    onToast("Restored snapshot from history/");
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-3"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Workspace Files"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[540px] max-h-[85dvh] rounded-2xl border border-border bg-card flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-border flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <FolderOpen className="w-4 h-4 text-[var(--bricks-accent)] shrink-0" />
            <h3 className="font-display font-semibold text-sm text-foreground truncate">
              {box.name} · Workspace Engine
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close workspace files"
            className="h-8 w-8 rounded-full hover:bg-secondary inline-flex items-center justify-center text-muted-foreground"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* File Tabs */}
        <div className="px-3 py-2 border-b border-border bg-secondary/30 flex items-center gap-1 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                tab === t.id
                  ? "bricks-gradient-bg"
                  : "text-muted-foreground hover:text-foreground hover:bg-secondary"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab === "example" && (
            <PolicyExampleLayer
              boxId={box.id}
              notebookName={box.name}
              exampleText={exampleDraft}
              skillMd={box.skillMd}
              workspaceYaml={box.workspaceYaml}
              studioType={box.studioType}
              toolType={box.toolType}
              assets={box.assets}
              onChangeExampleText={handleExampleChange}
              onNotify={onToast}
            />
          )}

          {tab === "yaml" && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Tools, permissions & output formats (workspace.yaml)</span>
                <button
                  type="button"
                  onClick={handleSaveYaml}
                  className="px-2.5 py-1 rounded-md bricks-gradient-bg font-medium inline-flex items-center gap-1"
                >
                  <Check className="w-3 h-3" />
                  Save YAML
                </button>
              </div>
              <textarea
                value={yamlDraft}
                onChange={(e) => setYamlDraft(e.target.value)}
                rows={11}
                className="w-full rounded-xl border border-border bg-background p-3 text-xs font-mono text-foreground leading-relaxed focus:outline-none"
              />
            </div>
          )}

          {tab === "assets" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">
                  Input files & references available to the AI Copilot
                </span>
                <button
                  type="button"
                  onClick={() => assetUploadRef.current?.click()}
                  className="px-2.5 py-1 rounded-md border border-border bg-secondary hover:bg-secondary/80 text-xs font-medium text-foreground inline-flex items-center gap-1.5"
                >
                  <Upload className="w-3 h-3" />
                  Upload File
                </button>
              </div>

              <div className="rounded-xl border border-border bg-background/60 p-3 space-y-2">
                <input
                  type="text"
                  value={assetTitle}
                  onChange={(e) => setAssetTitle(e.target.value)}
                  placeholder="Asset filename (e.g. script_ar.txt)"
                  className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none"
                />
                <textarea
                  value={assetBody}
                  onChange={(e) => setAssetBody(e.target.value)}
                  rows={3}
                  dir="auto"
                  placeholder="Paste reference text or script..."
                  className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!assetBody.trim()}
                  onClick={handleAddTextAsset}
                  className="px-3 py-1.5 rounded-lg bricks-gradient-bg text-xs font-medium inline-flex items-center gap-1 disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add to assets/
                </button>
              </div>

              {box.assets.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-4">
                  No files in assets/ yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {box.assets.map((a) => (
                    <div
                      key={a.id}
                      className="rounded-xl border border-border bg-background/60 p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground inline-flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 text-[var(--bricks-accent)]" />
                          {a.name}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateBox((prev) => ({
                              ...prev,
                              assets: prev.assets.filter((x) => x.id !== a.id),
                            }))
                          }
                          aria-label="Remove asset"
                          className="text-muted-foreground hover:text-red-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-xs text-muted-foreground whitespace-pre-wrap line-clamp-3" dir="auto">
                        {a.content}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <input
                ref={assetUploadRef}
                type="file"
                accept=".pdf,.txt,.md,.csv,.json,.html,.htm,.yaml,.yml"
                onChange={handleFileUpload}
                className="hidden"
              />
            </div>
          )}

          {tab === "actions" && (
            <div className="space-y-2.5">
              {box.actionRuns.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-6">
                  No action plans executed yet. Run a prompt below to generate actions.
                </p>
              ) : (
                box.actionRuns.map((run) => (
                  <div
                    key={run.id}
                    className="rounded-xl border border-border bg-background/60 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-foreground truncate inline-flex items-center gap-1.5">
                        <Play className="w-3 h-3 text-[var(--bricks-accent)]" />
                        {run.prompt}
                      </span>
                      <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                        {formatRelativeTime(run.createdAt)}
                      </span>
                    </div>
                    <div className="space-y-1">
                      {run.steps.map((st) => (
                        <div
                          key={st.id}
                          className="text-[11px] flex items-center justify-between gap-2 px-2 py-1 rounded bg-secondary/40"
                        >
                          <span className="truncate text-foreground">
                            <strong>{st.action}</strong> · {st.description}
                          </span>
                          <span
                            className={`shrink-0 ${
                              st.status === "blocked"
                                ? "text-red-400"
                                : "text-emerald-400"
                            }`}
                          >
                            {st.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "outputs" && (
            <div className="space-y-2">
              {box.outputs.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-6">
                  No deliverables saved to outputs/ yet.
                </p>
              ) : (
                box.outputs.map((out) => (
                  <div
                    key={out.id}
                    className="rounded-xl border border-border bg-background/60 p-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-foreground truncate">
                        {out.filename}
                      </div>
                      <div className="text-[11px] text-muted-foreground tabular-nums">
                        {out.previewKind} · {formatRelativeTime(out.createdAt)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (out.audioBase64) {
                          const a = document.createElement("a");
                          a.href = `data:${out.mimeType || "audio/wav"};base64,${out.audioBase64}`;
                          a.download = out.filename;
                          a.click();
                        } else {
                          triggerBlobDownload(out.content, out.filename, out.mimeType);
                        }
                        onToast(`Downloaded ${out.filename}`);
                      }}
                      className="px-2.5 py-1 rounded-md border border-border bg-secondary hover:bg-secondary/80 text-xs font-medium text-foreground inline-flex items-center gap-1 shrink-0"
                    >
                      <Download className="w-3 h-3" />
                      Download
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "history" && (
            <div className="space-y-2">
              {box.history.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-6">
                  No execution snapshots recorded in history/ yet.
                </p>
              ) : (
                box.history.map((h) => (
                  <div
                    key={h.id}
                    className="rounded-xl border border-border bg-background/60 p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground inline-flex items-center gap-1.5">
                        <History className="w-3.5 h-3.5 text-[var(--bricks-accent)]" />
                        {h.summary}
                      </span>
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        {formatRelativeTime(h.timestamp)}
                      </span>
                    </div>
                    {h.promptSnapshot && (
                      <p className="text-[11px] text-muted-foreground line-clamp-2" dir="auto">
                        {h.promptSnapshot}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRestoreHistory(h)}
                      className="px-2 py-1 rounded-md border border-border bg-secondary/60 hover:bg-secondary text-[11px] font-medium text-foreground inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Restore Snapshot
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
