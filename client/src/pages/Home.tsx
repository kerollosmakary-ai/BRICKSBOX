import { lazy, Suspense, useEffect, useRef, useState, type ChangeEvent } from "react";
import type {
  BrixxBox,
  BrixxMessage,
  ExportFormat,
  NotebookPanel,
  WorkspaceAsset,
} from "@shared/schema";
import {
  cloneBrixxBoxApi,
  dataSearchApi,
  deleteBrixxBoxApi,
  exportPromptApi,
  fetchBrixxBoxes,
  generateNotebookPanelsApi,
  importBrixxBoxApi,
  runEditorActionApi,
  saveBrixxBox,
  synthesizeTtsApi,
  uploadDocumentApi,
} from "@/lib/brixxApi";
import {
  applyBricksPrefs,
  formatRelativeTime,
  loadBricksPrefs,
  type BricksPrefs,
} from "@/lib/bricksPrefs";
import { triggerBlobDownload } from "@/lib/outputRenderers";
import { NotebookSetupView } from "@/components/NotebookSetupView";
import { NotebookPanelCard } from "@/components/NotebookPanelCard";
import { StudioPanelCard } from "@/components/StudioPanelCard";
import { ChatPanelCard } from "@/components/ChatPanelCard";
import { StartNewDataCard } from "@/components/StartNewDataCard";
import {
  OutputSuggestionsModal,
  type AudioGenerationOptions,
  type InfographicGenerationOptions,
} from "@/components/OutputSuggestionsModal";
import {
  BookMarked,
  ChevronLeft,
  Copy,
  Download,
  Layers,
  Loader2,
  MessageSquare,
  MoreVertical,
  Plus,
  SlidersHorizontal,
  Trash2,
  Upload,
} from "lucide-react";

const SettingsModal = lazy(() =>
  import("@/components/SettingsModal").then((m) => ({ default: m.SettingsModal }))
);

const ARTIFACT_FORMAT_LABELS: Record<ExportFormat, string> = {
  document: "Document",
  infographic: "Infographic",
  pwa_infographic: "PWA App",
  audio_wav: "Podcast Audio",
  audio_mp3: "Podcast Audio",
  flowchart: "Flowchart",
};

export default function Home() {
  const [boxes, setBoxes] = useState<BrixxBox[]>([]);
  const [activeBoxId, setActiveBoxId] = useState<string | null>(null);

  const [prefs, setPrefs] = useState<BricksPrefs>(() => loadBricksPrefs());
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Menus & popups
  const [homeMenuOpen, setHomeMenuOpen] = useState(false);
  const [editorMenuOpen, setEditorMenuOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [outputModalFormat, setOutputModalFormat] = useState<ExportFormat | null>(null);

  // Active panel focus inside horizontal rail
  const [activePanelId, setActivePanelId] = useState<string | null>(null);

  // Loading states
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [isGeneratingOutput, setIsGeneratingOutput] = useState(false);
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);
  const [isLiveSearching, setIsLiveSearching] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Audio playback across panels
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playingPanelId, setPlayingPanelId] = useState<string | null>(null);
  const [audioLoadingPanelId, setAudioLoadingPanelId] = useState<string | null>(null);
  const [audioCache, setAudioCache] = useState<Record<string, string>>({});

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const importFileInputRef = useRef<HTMLInputElement | null>(null);
  const homeScrollRef = useRef<HTMLDivElement | null>(null);
  const horizontalRailRef = useRef<HTMLDivElement | null>(null);
  const chatPanelRef = useRef<HTMLDivElement | null>(null);
  const studioPanelRef = useRef<HTMLDivElement | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 2600);
  };

  useEffect(() => {
    applyBricksPrefs(prefs);
  }, [prefs]);

  useEffect(() => {
    let mounted = true;
    fetchBrixxBoxes()
      .then((list) => {
        if (mounted) setBoxes(list);
      })
      .catch((err) => {
        if (mounted) {
          showToast(err instanceof Error ? err.message : "Failed to load notebooks");
        }
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const closeMenus = () => {
      setHomeMenuOpen(false);
      setEditorMenuOpen(false);
      setConfirmDeleteId(null);
    };
    window.addEventListener("click", closeMenus);
    return () => window.removeEventListener("click", closeMenus);
  }, []);

  useEffect(() => {
    return () => {
      Object.values(saveTimersRef.current).forEach((t) => clearTimeout(t));
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const activeBox = boxes.find((b) => b.id === activeBoxId) ?? null;
  const resolvedActivePanel =
    activeBox?.panels.find((p) => p.id === activePanelId) ??
    activeBox?.panels[0] ??
    null;

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setIsPlaying(false);
    setPlayingPanelId(null);
  };

  useEffect(() => {
    if (!activeBox) return;
    setConfirmDeleteId(null);
    setActivePanelId(activeBox.panels[0]?.id ?? null);
    setOutputModalFormat(null);
    stopAudio();
  }, [activeBox?.id]);

  const updatePrefs = (patch: Partial<BricksPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      if (audioRef.current && patch.rate !== undefined) {
        audioRef.current.playbackRate = patch.rate;
      }
      return next;
    });
  };

  const updateBox = (boxId: string, updater: (prev: BrixxBox) => BrixxBox) => {
    setBoxes((prev) =>
      prev.map((b) => {
        if (b.id !== boxId) return b;
        const next = { ...updater(b), updatedAt: new Date().toISOString() };
        if (saveTimersRef.current[boxId]) {
          clearTimeout(saveTimersRef.current[boxId]);
        }
        saveTimersRef.current[boxId] = setTimeout(() => {
          delete saveTimersRef.current[boxId];
          saveBrixxBox(next).catch(() => {});
        }, 300);
        return next;
      })
    );
  };

  const handleStartNewFromHome = (params: {
    name: string;
    assets: WorkspaceAsset[];
  }) => {
    stopAudio();
    const now = new Date().toISOString();
    const fresh: BrixxBox = {
      id: `brixx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: params.name.trim() || "Untitled Notebook",
      pinned: false,
      studioType: "general",
      toolType: "prompt",
      capability: "general",
      initialRequest: "",
      agreedInstructions: "",
      skillMd: "",
      exampleText: "",
      promptMd: "",
      workspaceYaml: "",
      autoApproveActions: true,
      assets: params.assets,
      actionRuns: [],
      outputs: [],
      history: [],
      panels: [],
      isConfigured: true,
      lastOutput: "",
      messages: [],
      createdAt: now,
      updatedAt: now,
    };
    setBoxes((prev) => [fresh, ...prev]);
    saveBrixxBox(fresh).catch(() => {});
    setActiveBoxId(fresh.id);
    if (params.assets.length > 0) {
      showToast(
        `Ready — chat with ${params.assets.length} ${
          params.assets.length === 1 ? "source" : "sources"
        } or open Studio`
      );
    }
  };

  const handleFocusStartNew = () => {
    homeScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    setTimeout(() => {
      document.getElementById("home-start-title")?.focus();
    }, 150);
  };

  const handleOpenBox = (box: BrixxBox) => {
    stopAudio();
    setActiveBoxId(box.id);
  };

  const handleBackHome = () => {
    stopAudio();
    if (activeBox) {
      saveBrixxBox(activeBox).catch(() => {});
    }
    setActiveBoxId(null);
  };

  const handleCloneCurrent = async () => {
    if (!activeBox) return;
    try {
      const cloned = await cloneBrixxBoxApi(activeBox.id);
      setBoxes((prev) => [cloned, ...prev]);
      setActiveBoxId(cloned.id);
      showToast(`Cloned: ${cloned.name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Clone failed");
    }
  };

  const handleDeleteCurrent = async () => {
    if (!activeBox) return;
    if (confirmDeleteId !== activeBox.id) {
      setConfirmDeleteId(activeBox.id);
      showToast("Tap delete again to confirm");
      return;
    }
    stopAudio();
    try {
      const res = await deleteBrixxBoxApi(activeBox.id);
      setBoxes(res.boxes);
      setActiveBoxId(null);
      setConfirmDeleteId(null);
      showToast("Notebook deleted");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Delete failed");
    }
  };

  const handleExportJson = () => {
    if (!activeBox) return;
    const slug = activeBox.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "notebook";
    triggerBlobDownload(
      JSON.stringify(activeBox, null, 2),
      `${slug}.bricks.json`,
      "application/json;charset=utf-8"
    );
    showToast("Exported notebook (.json)");
  };

  const handleImportFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const raw = String(reader.result ?? "").trim();
      if (file.name.endsWith(".json")) {
        try {
          const parsed = JSON.parse(raw);
          const imported = await importBrixxBoxApi(parsed);
          setBoxes((prev) => [imported, ...prev]);
          setActiveBoxId(imported.id);
          showToast(`Imported ${imported.name}`);
          return;
        } catch {
          // Treat as text note below
        }
      }
      const now = new Date().toISOString();
      const title = file.name.replace(/\.[^.]+$/, "") || "Imported Note";
      const freshPanel: NotebookPanel = {
        id: `panel-${Date.now()}`,
        title,
        kind: "note",
        content: raw,
        qaHistory: [],
        createdAt: now,
        updatedAt: now,
      };
      const fresh: BrixxBox = {
        id: `brixx-${Date.now()}`,
        name: title,
        pinned: false,
        studioType: "general",
        toolType: "prompt",
        capability: "general",
        initialRequest: raw,
        agreedInstructions: "",
        skillMd: "",
        exampleText: "",
        promptMd: "",
        workspaceYaml: "",
        autoApproveActions: true,
        assets: [
          {
            id: `asset-${Date.now()}`,
            name: file.name,
            mimeType: "text/plain",
            content: raw,
            addedAt: now,
          },
        ],
        actionRuns: [],
        outputs: [],
        history: [],
        panels: [freshPanel],
        isConfigured: true,
        lastOutput: raw,
        messages: [],
        createdAt: now,
        updatedAt: now,
      };
      setBoxes((prev) => [fresh, ...prev]);
      saveBrixxBox(fresh).catch(() => {});
      setActiveBoxId(fresh.id);
      showToast("Imported into notebook");
    };
    reader.readAsText(file);
  };

  // Starting point -> generates initial editable note panels from docs, topic search & prompt
  const handleGenerateStartingNotes = async (params: {
    name: string;
    prompt: string;
    assets: WorkspaceAsset[];
  }) => {
    if (!activeBox || isBusy) return;
    setIsBusy(true);
    try {
      const res = await generateNotebookPanelsApi({
        boxId: activeBox.id,
        notebookName: params.name,
        prompt: params.prompt,
        mode: "starter",
        assets: params.assets,
        existingPanels: [],
      });
      const now = new Date().toISOString();
      const newPanels: NotebookPanel[] = res.panels.map((p, idx) => ({
        id: `panel-${Date.now()}-${idx}`,
        title: p.title,
        kind: "note",
        content: p.content,
        promptUsed: params.prompt || undefined,
        qaHistory: [],
        createdAt: now,
        updatedAt: now,
      }));
      updateBox(activeBox.id, (prev) => ({
        ...prev,
        name:
          params.name !== "Untitled Notebook"
            ? params.name
            : res.suggestedTitle || params.name,
        assets: params.assets,
        initialRequest: params.prompt,
        panels: newPanels,
        lastOutput: newPanels.map((p) => `# ${p.title}\n\n${p.content}`).join("\n\n"),
        isConfigured: true,
      }));
      showToast(`Created ${newPanels.length} starting ${newPanels.length === 1 ? "panel" : "panels"}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to create starting notes");
    } finally {
      setIsBusy(false);
    }
  };

  const handleStartBlankPanel = (params: {
    name: string;
    assets: WorkspaceAsset[];
  }) => {
    if (!activeBox) return;
    const now = new Date().toISOString();
    const blankPanel: NotebookPanel = {
      id: `panel-${Date.now()}`,
      title: "Note 1",
      kind: "note",
      content: "",
      qaHistory: [],
      createdAt: now,
      updatedAt: now,
    };
    updateBox(activeBox.id, (prev) => ({
      ...prev,
      name: params.name,
      assets: params.assets,
      panels: prev.panels.length > 0 ? prev.panels : [blankPanel],
      isConfigured: true,
    }));
  };

  // Add another blank editable panel anytime inside notebook
  const handleAddEmptyPanel = () => {
    if (!activeBox) return;
    const now = new Date().toISOString();
    const nextIdx = activeBox.panels.length + 1;
    const nextPanel: NotebookPanel = {
      id: `panel-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title: `Note ${nextIdx}`,
      kind: "note",
      content: "",
      qaHistory: [],
      createdAt: now,
      updatedAt: now,
    };
    updateBox(activeBox.id, (prev) => ({
      ...prev,
      panels: [...prev.panels, nextPanel],
      isConfigured: true,
    }));
    scrollToPanelId(nextPanel.id);
  };

  const handleCreatePanelFromText = (title: string, content: string) => {
    if (!activeBox) return;
    const now = new Date().toISOString();
    const created: NotebookPanel = {
      id: `panel-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title: title.trim() || `Note ${activeBox.panels.length + 1}`,
      kind: "note",
      content,
      qaHistory: [],
      createdAt: now,
      updatedAt: now,
    };
    updateBox(activeBox.id, (prev) => ({
      ...prev,
      panels: [...prev.panels, created],
      isConfigured: true,
    }));
    showToast(`Added panel: ${created.title}`);
    scrollToPanelId(created.id);
  };

  const handleUpdatePanel = (panelId: string, patch: Partial<NotebookPanel>) => {
    if (!activeBox) return;
    updateBox(activeBox.id, (prev) => {
      const panels = prev.panels.map((p) =>
        p.id === panelId ? { ...p, ...patch, updatedAt: new Date().toISOString() } : p
      );
      return {
        ...prev,
        panels,
        lastOutput: panels.map((p) => p.content).filter(Boolean).join("\n\n---\n\n"),
      };
    });
  };

  const handleDeletePanel = (panelId: string) => {
    if (!activeBox) return;
    updateBox(activeBox.id, (prev) => ({
      ...prev,
      panels: prev.panels.filter((p) => p.id !== panelId),
    }));
  };

  // Background slash-command & selection direct prompt-to-text exchange
  const handleRunDirectEditorAction = async (params: {
    panelId: string;
    command: string;
    prompt: string;
    targetText: string;
    fullDocument: string;
  }): Promise<string | null> => {
    if (!activeBox) return null;
    try {
      const res = await runEditorActionApi({
        boxId: activeBox.id,
        notebookName: activeBox.name,
        command: params.command,
        prompt: params.prompt,
        targetText: params.targetText,
        fullDocument: params.fullDocument,
        assets: activeBox.assets,
        recentMessages: activeBox.messages.slice(-6).map((m) => ({
          role: m.role,
          content: m.content,
        })),
      });
      return res.replacementText;
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Action failed");
      return null;
    }
  };

  const scrollToPanelId = (panelId: string) => {
    setActivePanelId(panelId);
    requestAnimationFrame(() => {
      const target = horizontalRailRef.current?.querySelector<HTMLElement>(
        `[data-panel-id="${panelId}"]`
      );
      target?.scrollIntoView({ behavior: "smooth", inline: "nearest" });
    });
  };

  // Upload documents directly into the Studio panel
  const handleStudioUploadFiles = async (files: File[]) => {
    if (files.length === 0 || !activeBox) return;
    setIsUploadingDoc(true);
    try {
      for (const file of files) {
        const res = await uploadDocumentApi(file);
        updateBox(activeBox.id, (prev) => ({
          ...prev,
          assets: [res.asset, ...prev.assets],
        }));
        const details = [
          res.pages ? `${res.pages}p` : "",
          res.chunksCount ? `${res.chunksCount} chunks` : "",
        ]
          .filter(Boolean)
          .join(" · ");
        showToast(`Indexed ${res.asset.name}${details ? ` (${details})` : ""}`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setIsUploadingDoc(false);
    }
  };

  // Send a multi-turn chat message grounded in added files, text, search data & panels
  const handleSendChatMessage = async (
    prompt: string,
    sourceIds: string[]
  ): Promise<boolean> => {
    if (!activeBox) return false;
    const now = new Date().toISOString();
    const userMsg: BrixxMessage = {
      id: `msg-u-${Date.now()}`,
      role: "user",
      kind: "loop",
      content: prompt,
      timestamp: now,
    };
    const priorHistory = activeBox.messages.slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    updateBox(activeBox.id, (prev) => ({
      ...prev,
      messages: [...prev.messages, userMsg],
    }));

    try {
      const res = await generateNotebookPanelsApi({
        boxId: activeBox.id,
        notebookName: activeBox.name,
        prompt,
        mode: "qa",
        sourceIds,
        assets: activeBox.assets,
        existingPanels: activeBox.panels.map((p) => ({
          id: p.id,
          title: p.title,
          content: p.content,
        })),
        recentMessages: priorHistory,
      });

      const assistantMsg: BrixxMessage = {
        id: `msg-a-${Date.now()}`,
        role: "assistant",
        kind: "loop",
        content: res.answer,
        citedSources: res.citedSources,
        timestamp: new Date().toISOString(),
      };

      updateBox(activeBox.id, (prev) => ({
        ...prev,
        messages: [...prev.messages, assistantMsg],
      }));
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Chat failed");
      return false;
    }
  };

  const handleClearChat = () => {
    if (!activeBox) return;
    updateBox(activeBox.id, (prev) => ({
      ...prev,
      messages: [],
    }));
    showToast("Cleared chat");
  };

  // Add pasted raw text directly inside the Studio panel
  const handleStudioAddText = (title: string, content: string) => {
    const clean = content.trim();
    if (!activeBox || !clean) return;
    const firstLine = clean.split(/\r?\n/)[0]?.trim() || "";
    const derivedTitle =
      title.trim() ||
      (firstLine.length > 36 ? `${firstLine.slice(0, 36)}…` : firstLine) ||
      `Notes ${activeBox.assets.length + 1}`;
    const textAsset: WorkspaceAsset = {
      id: `text-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: derivedTitle,
      mimeType: "text/plain",
      content: clean,
      addedAt: new Date().toISOString(),
    };
    updateBox(activeBox.id, (prev) => ({
      ...prev,
      assets: [textAsset, ...prev.assets],
    }));
    showToast(`Added text: ${textAsset.name}`);
  };

  // Topic search directly inside the Studio panel
  const handleStudioSearchTopic = async (query: string): Promise<boolean> => {
    const q = query.trim();
    if (!q || !activeBox || isLiveSearching) return false;
    setIsLiveSearching(true);
    try {
      const res = await dataSearchApi({ query: q, notebookName: activeBox.name });
      const searchAsset: WorkspaceAsset = {
        id: `search-${Date.now()}`,
        name: `Search · ${res.title}`,
        mimeType: "text/markdown",
        content: res.assetContent,
        addedAt: new Date().toISOString(),
      };
      updateBox(activeBox.id, (prev) => ({
        ...prev,
        assets: [searchAsset, ...prev.assets],
      }));
      showToast(`Added search topic (${res.links.length} sources)`);
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Search failed");
      return false;
    } finally {
      setIsLiveSearching(false);
    }
  };

  // Create a new Output Artifact Panel from Studio -> OutputSuggestionsModal
  const handleCreateOutputPanel = async (
    format: ExportFormat,
    prompt: string,
    audioOptions?: AudioGenerationOptions,
    infographicOptions?: InfographicGenerationOptions
  ) => {
    if (!activeBox || isGeneratingOutput) return;
    setIsGeneratingOutput(true);
    try {
      const panelsContext = activeBox.panels
        .map((p, idx) => `### Panel ${idx + 1}: ${p.title}\n${p.content}`)
        .join("\n\n");

      const recentMessages = activeBox.messages.slice(-12).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const res = await exportPromptApi({
        boxId: activeBox.id,
        format,
        promptOrTopic: prompt,
        panelsContext,
        currentOutput: panelsContext,
        assets: activeBox.assets,
        recentMessages,
        voiceName: audioOptions?.voiceName || prefs.voiceName,
        secondVoiceName: audioOptions?.secondVoiceName,
        audioMode: audioOptions?.audioMode,
        durationSeconds: audioOptions?.durationSeconds,
        infographicAspectRatio: infographicOptions?.aspectRatio,
        infographicTypography: infographicOptions?.typography,
        infographicTheme: infographicOptions?.theme,
      });

      const formatLabel = ARTIFACT_FORMAT_LABELS[format] || format;
      const now = new Date().toISOString();
      const newPanel: NotebookPanel = {
        id: `panel-out-${Date.now()}`,
        title: res.preview?.documentTitle || formatLabel,
        kind: "output",
        content:
          res.preview?.documentMarkdown ||
          res.preview?.ttsText ||
          res.toolOutput,
        promptUsed: prompt,
        exportFormat: format,
        preview: res.preview,
        qaHistory: [],
        createdAt: now,
        updatedAt: now,
      };

      updateBox(activeBox.id, (prev) => ({
        ...prev,
        panels: [...prev.panels, newPanel],
        lastOutput: res.toolOutput,
      }));
      setOutputModalFormat(null);
      showToast(`Created ${formatLabel} artifact`);
      scrollToPanelId(newPanel.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to generate artifact");
    } finally {
      setIsGeneratingOutput(false);
    }
  };

  // Play TTS audio for any panel
  const handlePlayPanelText = async (
    panelId: string,
    text: string,
    preAudioBase64?: string,
    preAudioMime?: string
  ) => {
    if (isPlaying && playingPanelId === panelId && audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
      return;
    }

    const preUrl = preAudioBase64
      ? `data:${preAudioMime || "audio/wav"};base64,${preAudioBase64}`
      : null;
    const cacheKey = `${panelId}::${prefs.voiceName}`;
    const existingUrl = audioCache[cacheKey] || preUrl;

    if (existingUrl) {
      try {
        if (audioRef.current) audioRef.current.pause();
        const audio = new Audio(existingUrl);
        audio.playbackRate = prefs.rate;
        audio.onended = () => {
          setIsPlaying(false);
          setPlayingPanelId(null);
        };
        audio.onerror = () => {
          setIsPlaying(false);
          setPlayingPanelId(null);
        };
        audioRef.current = audio;
        await audio.play();
        setPlayingPanelId(panelId);
        setIsPlaying(true);
      } catch (err) {
        setIsPlaying(false);
        setPlayingPanelId(null);
        showToast(err instanceof Error ? err.message : "Playback failed");
      }
      return;
    }

    const targetPanel = activeBox?.panels.find((p) => p.id === panelId);
    setAudioLoadingPanelId(panelId);
    try {
      const res = await synthesizeTtsApi({
        text: text.slice(0, 14500),
        voiceName:
          (targetPanel?.preview?.ttsVoice as AudioGenerationOptions["voiceName"]) ||
          prefs.voiceName,
        secondVoiceName:
          (targetPanel?.preview?.ttsSecondVoice as AudioGenerationOptions["secondVoiceName"]) ||
          prefs.secondVoiceName,
        speakerMode: targetPanel?.preview?.ttsMode || "solo",
      });
      const url = `data:${res.mimeType};base64,${res.audioBase64}`;
      setAudioCache((prev) => ({ ...prev, [cacheKey]: url }));
      if (audioRef.current) audioRef.current.pause();
      const audio = new Audio(url);
      audio.playbackRate = prefs.rate;
      audio.onended = () => {
        setIsPlaying(false);
        setPlayingPanelId(null);
      };
      audio.onerror = () => {
        setIsPlaying(false);
        setPlayingPanelId(null);
      };
      audioRef.current = audio;
      await audio.play();
      setPlayingPanelId(panelId);
      setIsPlaying(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Audio synthesis failed");
    } finally {
      setAudioLoadingPanelId(null);
    }
  };

  const handleShareText = async (txt: string) => {
    if (!activeBox) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: activeBox.name, text: txt });
        return;
      } catch {
        // fallback to copy
      }
    }
    try {
      await navigator.clipboard.writeText(txt);
      showToast("Copied to share");
    } catch {
      showToast("Copy blocked");
    }
  };

  const showSetupScreen =
    Boolean(activeBox) &&
    !activeBox!.isConfigured &&
    activeBox!.panels.length === 0;

  return (
    <div className="h-[100dvh] w-screen bg-background text-foreground flex justify-center overflow-hidden">
      <div className="w-full max-w-[1440px] h-[100dvh] flex flex-col bg-background xl:border-x border-border relative">
        {!activeBox ? (
          /* =====================================================
             SCREEN 1: HOME — START NEW (Files / Text / Search Data) + SAVED WORKSPACES
             ===================================================== */
          <>
            <header className="h-[60px] px-4 sm:px-6 flex items-center justify-between border-b border-border bg-card shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-display font-bold text-xl bricks-gradient-text whitespace-nowrap">
                  BRICKS
                </span>
                <span className="text-xs text-muted-foreground hidden sm:inline">
                  Data Chat &amp; Studio
                </span>
              </div>

              <div className="flex items-center gap-2 relative shrink-0">
                <button
                  type="button"
                  onClick={handleFocusStartNew}
                  className="h-8 px-3 rounded-lg bricks-gradient-bg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Start New</span>
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setHomeMenuOpen((v) => !v);
                  }}
                  aria-label="Home menu"
                  className="w-9 h-9 rounded-full inline-flex items-center justify-center text-foreground hover:bg-secondary transition-colors"
                >
                  <MoreVertical className="w-5 h-5" />
                </button>

                {homeMenuOpen && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute top-11 right-0 w-52 rounded-xl bg-card text-foreground shadow-2xl p-1.5 z-50 border border-border"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setHomeMenuOpen(false);
                        importFileInputRef.current?.click();
                      }}
                      className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium hover:bg-secondary flex items-center gap-2.5"
                    >
                      <Upload className="w-4 h-4" />
                      Import Note / JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setHomeMenuOpen(false);
                        setSettingsOpen(true);
                      }}
                      className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium hover:bg-secondary flex items-center gap-2.5"
                    >
                      <SlidersHorizontal className="w-4 h-4" />
                      Settings
                    </button>
                  </div>
                )}
              </div>
            </header>

            <div
              ref={homeScrollRef}
              className="flex-1 overflow-y-auto p-4 sm:p-6 pb-16 space-y-6"
            >
              <StartNewDataCard
                isBusy={isBusy}
                onStartWorkspace={handleStartNewFromHome}
                onNotify={showToast}
              />

              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Saved Workspaces
                  </h2>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {boxes.length} {boxes.length === 1 ? "workspace" : "workspaces"}
                  </span>
                </div>

                {isLoading ? (
                  <div className="py-12 flex items-center justify-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Loading workspaces…
                  </div>
                ) : boxes.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-border bg-card/50 p-6 text-center text-xs text-muted-foreground">
                    No saved workspaces yet. Add files, text, or search data above to start.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {boxes.map((box) => {
                      const previewPanel = box.panels[0];
                      const lastMsg = box.messages[box.messages.length - 1];
                      const previewText =
                        previewPanel?.content ||
                        lastMsg?.content ||
                        box.assets[0]?.content ||
                        box.initialRequest ||
                        "Add files, text, or search data to chat and build artifacts.";

                      return (
                        <article
                          key={box.id}
                          onClick={() => handleOpenBox(box)}
                          className="rounded-2xl border border-border bg-card hover:border-[var(--bricks-accent)]/60 transition-colors p-4 cursor-pointer flex flex-col justify-between gap-3"
                        >
                          <div className="space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="font-display font-semibold text-sm text-foreground leading-snug line-clamp-2">
                                {box.name}
                              </h3>
                              <span className="text-[11px] text-muted-foreground whitespace-nowrap tabular-nums shrink-0">
                                {formatRelativeTime(box.updatedAt)}
                              </span>
                            </div>
                            <p
                              dir="auto"
                              className="text-xs text-muted-foreground line-clamp-3 leading-relaxed"
                            >
                              {previewText}
                            </p>
                          </div>

                          <div className="text-[11px] text-muted-foreground tabular-nums pt-1 border-t border-border/60">
                            {box.assets.length} {box.assets.length === 1 ? "source" : "sources"} ·{" "}
                            {box.messages.length} {box.messages.length === 1 ? "msg" : "msgs"} ·{" "}
                            {box.panels.length} {box.panels.length === 1 ? "panel" : "panels"}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </>
        ) : showSetupScreen ? (
          /* =====================================================
             SCREEN 2A: EXACT STARTING POINT (Docs + Search + Prompt -> Starting Panels)
             ===================================================== */
          <>
            <header className="h-[60px] px-4 sm:px-6 flex items-center justify-between border-b border-border bg-card shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={handleBackHome}
                  aria-label="Back to notebooks"
                  className="w-9 h-9 rounded-full inline-flex items-center justify-center text-foreground hover:bg-secondary transition-colors shrink-0"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <span className="font-display font-semibold text-base text-foreground truncate">
                  New Notebook
                </span>
              </div>

              <button
                type="button"
                onClick={handleDeleteCurrent}
                className="h-8 px-2.5 rounded-lg border border-border hover:bg-secondary text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{confirmDeleteId === activeBox.id ? "Confirm" : "Discard"}</span>
              </button>
            </header>

            <NotebookSetupView
              initialName={activeBox.name}
              initialPromptSeed={activeBox.initialRequest}
              initialAssets={activeBox.assets}
              isBusy={isBusy}
              onRename={(nextName) =>
                updateBox(activeBox.id, (prev) => ({ ...prev, name: nextName }))
              }
              onGenerateStartingNotes={handleGenerateStartingNotes}
              onStartBlankPanel={handleStartBlankPanel}
              onNotify={showToast}
            />
          </>
        ) : (
          /* =====================================================
             SCREEN 2B: WORKSPACE — SINGLE HEADER + CHAT / EDITORS / STUDIO
             ===================================================== */
          <>
            {/* Single-Layer Header */}
            <header className="h-[52px] sm:h-[56px] px-2.5 sm:px-5 flex items-center justify-between gap-2 border-b border-border bg-card shrink-0">
              <div className="flex items-center gap-1.5 flex-1 min-w-0">
                <button
                  type="button"
                  onClick={handleBackHome}
                  aria-label="Back to notebooks"
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-foreground hover:bg-secondary transition-colors shrink-0"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <input
                  type="text"
                  value={activeBox.name}
                  onChange={(e) =>
                    updateBox(activeBox.id, (prev) => ({
                      ...prev,
                      name: e.target.value,
                    }))
                  }
                  aria-label="Notebook title"
                  className="w-full min-w-0 bg-transparent font-display font-semibold text-sm sm:text-base text-foreground focus:outline-none truncate"
                />
              </div>

              <div className="flex items-center gap-1 relative shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    chatPanelRef.current?.scrollIntoView({
                      behavior: "smooth",
                      inline: "nearest",
                    })
                  }
                  className="h-8 px-2 sm:px-2.5 rounded-lg border border-border bg-background hover:bg-secondary text-xs font-medium text-foreground inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-[var(--bricks-accent)]" />
                  <span>Chat</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    studioPanelRef.current?.scrollIntoView({
                      behavior: "smooth",
                      inline: "nearest",
                    })
                  }
                  className="h-8 px-2 sm:px-2.5 rounded-lg border border-border bg-background hover:bg-secondary text-xs font-medium text-foreground inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <Layers className="w-3.5 h-3.5 text-[var(--bricks-accent)]" />
                  <span>Studio</span>
                </button>
                <button
                  type="button"
                  onClick={handleAddEmptyPanel}
                  title="Add new editor panel"
                  aria-label="Add panel"
                  className="h-8 px-2.5 rounded-lg bricks-gradient-bg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Panel</span>
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditorMenuOpen((v) => !v);
                  }}
                  aria-label="Notebook menu"
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-foreground hover:bg-secondary transition-colors shrink-0"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>

                {editorMenuOpen && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute top-10 right-0 w-56 rounded-xl bg-card text-foreground shadow-2xl p-1.5 z-50 border border-border"
                  >
                    <div className="px-3 py-1.5 text-[11px] text-muted-foreground tabular-nums border-b border-border/70 mb-1">
                      {activeBox.assets.length} sources · {activeBox.messages.length} msgs ·{" "}
                      {activeBox.panels.length} panels
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditorMenuOpen(false);
                        updateBox(activeBox.id, (prev) => ({
                          ...prev,
                          isConfigured: false,
                          panels: [],
                        }));
                      }}
                      className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium hover:bg-secondary flex items-center gap-2.5"
                    >
                      <BookMarked className="w-3.5 h-3.5 text-[var(--bricks-accent)]" />
                      Restart from Setup
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditorMenuOpen(false);
                        void handleCloneCurrent();
                      }}
                      className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium hover:bg-secondary flex items-center gap-2.5"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Duplicate Notebook
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditorMenuOpen(false);
                        handleExportJson();
                      }}
                      className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium hover:bg-secondary flex items-center gap-2.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditorMenuOpen(false);
                        setSettingsOpen(true);
                      }}
                      className="w-full px-3 py-2 rounded-lg text-left text-xs font-medium hover:bg-secondary flex items-center gap-2.5"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      Settings
                    </button>
                    <div className="my-1 border-t border-border" />
                    <button
                      type="button"
                      onClick={() => {
                        if (confirmDeleteId === activeBox.id) {
                          setEditorMenuOpen(false);
                        }
                        void handleDeleteCurrent();
                      }}
                      className={`w-full px-3 py-2 rounded-lg text-left text-xs font-medium hover:bg-secondary flex items-center gap-2.5 ${
                        confirmDeleteId === activeBox.id ? "text-red-400" : "text-foreground"
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {confirmDeleteId === activeBox.id ? "Confirm Delete" : "Delete Notebook"}
                    </button>
                  </div>
                )}
              </div>
            </header>

            {/* Horizontal Fixed-Height Panels Rail (Chat + Editable Panels + Studio) */}
            <div
              ref={horizontalRailRef}
              className="flex-1 min-h-0 overflow-x-auto overflow-y-hidden px-3 sm:px-6 py-2.5 sm:py-4 flex flex-row items-stretch gap-3 sm:gap-4 snap-x snap-mandatory"
            >
              {/* Dedicated Horizontal Chat Panel */}
              <div ref={chatPanelRef} className="h-full shrink-0 flex">
                <ChatPanelCard
                  boxId={activeBox.id}
                  workspaceName={activeBox.name}
                  assets={activeBox.assets}
                  messages={activeBox.messages}
                  panelCount={activeBox.panels.length}
                  isBusy={isBusy || isGeneratingOutput}
                  onSendMessage={handleSendChatMessage}
                  onClearChat={handleClearChat}
                  onSaveReplyAsPanel={handleCreatePanelFromText}
                  onFocusStudio={() =>
                    studioPanelRef.current?.scrollIntoView({
                      behavior: "smooth",
                      inline: "nearest",
                    })
                  }
                  onNotify={showToast}
                />
              </div>

              {/* Editable Note & Artifact Panels */}
              {activeBox.panels.map((panel, idx) => (
                <div
                  key={panel.id}
                  data-panel-id={panel.id}
                  className="h-full shrink-0 flex"
                >
                  <NotebookPanelCard
                    panel={panel}
                    index={idx}
                    isActive={resolvedActivePanel?.id === panel.id}
                    workspaceName={activeBox.name}
                    assets={activeBox.assets}
                    prefs={prefs}
                    onSelectPanel={() => setActivePanelId(panel.id)}
                    onUpdatePrefs={updatePrefs}
                    isBusy={isBusy || isGeneratingOutput}
                    isPlayingThis={isPlaying && playingPanelId === panel.id}
                    isAudioLoading={audioLoadingPanelId === panel.id}
                    onPlayText={handlePlayPanelText}
                    onStopAudio={stopAudio}
                    onUpdatePanel={handleUpdatePanel}
                    onDeletePanel={handleDeletePanel}
                    onRunDirectAction={handleRunDirectEditorAction}
                    onShareText={handleShareText}
                    onNotify={showToast}
                  />
                </div>
              ))}

              {/* Dedicated Horizontal Studio Panel (Files + Text + Search + Artifacts) */}
              <div ref={studioPanelRef} className="h-full shrink-0 flex">
                <StudioPanelCard
                  workspaceName={activeBox.name}
                  assets={activeBox.assets}
                  artifactPanels={activeBox.panels.filter(
                    (p) => p.kind === "output" || Boolean(p.exportFormat)
                  )}
                  totalPanels={activeBox.panels.length}
                  isBusy={isBusy || isGeneratingOutput}
                  isUploadingDoc={isUploadingDoc}
                  isLiveSearching={isLiveSearching}
                  isPlaying={isPlaying}
                  playingPanelId={playingPanelId}
                  audioLoadingPanelId={audioLoadingPanelId}
                  onUploadFiles={(files) => void handleStudioUploadFiles(files)}
                  onAddTextAsset={handleStudioAddText}
                  onSearchTopic={handleStudioSearchTopic}
                  onOpenAssetAsPanel={handleCreatePanelFromText}
                  onRemoveAsset={(assetId) =>
                    updateBox(activeBox.id, (prev) => ({
                      ...prev,
                      assets: prev.assets.filter((x) => x.id !== assetId),
                    }))
                  }
                  onOpenArtifactModal={(fmt) => setOutputModalFormat(fmt)}
                  onFocusPanel={scrollToPanelId}
                  onDeletePanel={handleDeletePanel}
                  onPlayPanelText={handlePlayPanelText}
                  onStopAudio={stopAudio}
                  onNotify={showToast}
                />
              </div>

              <div className="shrink-0 w-1" />
            </div>
          </>
        )}

        {/* Contextual Output Format Suggestions Popup */}
        {activeBox && (
          <OutputSuggestionsModal
            open={Boolean(outputModalFormat)}
            format={outputModalFormat}
            boxId={activeBox.id}
            notebookName={activeBox.name}
            assets={activeBox.assets}
            panels={activeBox.panels}
            messages={activeBox.messages}
            defaultVoice={prefs.voiceName}
            defaultSecondVoice={prefs.secondVoiceName}
            isGenerating={isGeneratingOutput}
            onClose={() => setOutputModalFormat(null)}
            onCreateOutputPanel={handleCreateOutputPanel}
          />
        )}

        {/* Settings Modal */}
        {settingsOpen && (
          <Suspense fallback={null}>
            <SettingsModal
              open={settingsOpen}
              prefs={prefs}
              onChangePrefs={updatePrefs}
              onClose={() => setSettingsOpen(false)}
              onNotify={showToast}
            />
          </Suspense>
        )}

        <input
          ref={importFileInputRef}
          type="file"
          accept=".txt,.md,.csv,.json"
          onChange={handleImportFile}
          className="hidden"
        />

        {toastMsg && (
          <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[60] px-4 py-2 rounded-xl bg-card border border-[var(--bricks-accent)] text-xs font-medium text-foreground shadow-lg whitespace-nowrap max-w-[90vw] truncate">
            {toastMsg}
          </div>
        )}
      </div>
    </div>
  );
}
