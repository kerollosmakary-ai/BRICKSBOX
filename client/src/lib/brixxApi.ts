import type {
  BoxCapability,
  BrixxBox,
  ExportFormat,
  MessagePreview,
  PreviewLink,
  ToolType,
  WorkspaceActionStep,
  WorkspaceAsset,
} from "@shared/schema";

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { message?: string }).message || `Request failed (${res.status})`);
  }
  return data as T;
}

export function fetchBrixxBoxes(): Promise<BrixxBox[]> {
  return apiJson<BrixxBox[]>("/api/brixx");
}

export function saveBrixxBox(box: BrixxBox): Promise<BrixxBox> {
  return apiJson<BrixxBox>(`/api/brixx/${encodeURIComponent(box.id)}`, {
    method: "PUT",
    body: JSON.stringify(box),
  });
}

export function cloneBrixxBoxApi(id: string): Promise<BrixxBox> {
  return apiJson<BrixxBox>(`/api/brixx/${encodeURIComponent(id)}/clone`, {
    method: "POST",
  });
}

export function importBrixxBoxApi(box: unknown): Promise<BrixxBox> {
  return apiJson<BrixxBox>("/api/brixx/import", {
    method: "POST",
    body: JSON.stringify(box),
  });
}

export function deleteBrixxBoxApi(id: string): Promise<{ ok: boolean; boxes: BrixxBox[] }> {
  return apiJson<{ ok: boolean; boxes: BrixxBox[] }>(
    `/api/brixx/${encodeURIComponent(id)}`,
    { method: "DELETE" }
  );
}

export function generateIdeasApi(payload: {
  toolType: ToolType;
  studioType?: string;
  skillMd?: string;
  workspaceYaml?: string;
  currentOutput?: string;
  previousIdeas?: string[];
}): Promise<{ primaryIdea: string; ideas: string[] }> {
  return apiJson("/api/brixx/ideas", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function tightenPromptApi(payload: {
  draft: string;
  toolType: ToolType;
  capability: BoxCapability;
  studioType?: string;
  currentOutput?: string;
  contextHint?: string;
  skillMd?: string;
}): Promise<{ tightenedPrompt: string }> {
  return apiJson("/api/brixx/tighten", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function setupBrixxApi(payload: {
  boxId: string;
  toolType: ToolType;
  capability: BoxCapability;
  initialRequest: string;
  customInstructions?: string;
  skillMd?: string;
  exampleText?: string;
  workspaceYaml?: string;
  assets?: WorkspaceAsset[];
}): Promise<{
  boxName: string;
  detectedCapability: BoxCapability;
  agreedInstructions: string;
  skillMd: string;
  exampleText: string;
  workspaceYaml: string;
  reply: string;
  toolOutput: string;
  preview: MessagePreview;
  actionSteps: WorkspaceActionStep[];
}> {
  return apiJson("/api/brixx/setup", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function planActionsApi(payload: {
  boxId: string;
  toolType: ToolType;
  skillMd: string;
  workspaceYaml: string;
  userInput: string;
  previousOutput: string;
  usePreviousOutput: boolean;
  assets: WorkspaceAsset[];
}): Promise<{ steps: WorkspaceActionStep[]; allPermitted: boolean }> {
  return apiJson("/api/brixx/plan", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function executeActionsApi(payload: {
  boxId: string;
  toolType: ToolType;
  skillMd: string;
  exampleText?: string;
  workspaceYaml: string;
  userInput: string;
  previousOutput: string;
  usePreviousOutput: boolean;
  assets: WorkspaceAsset[];
  steps: WorkspaceActionStep[];
  recentMessages: Array<{
    role: "user" | "assistant";
    content: string;
    toolOutput?: string;
  }>;
  voiceName: "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";
}): Promise<{
  reply: string;
  toolOutput: string;
  preview: MessagePreview;
  executedSteps: WorkspaceActionStep[];
  canWriteOutputs: boolean;
}> {
  return apiJson("/api/brixx/execute", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function refineBrixxApi(payload: {
  toolType: ToolType;
  capability: BoxCapability;
  agreedInstructions: string;
  skillMd?: string;
  exampleText?: string;
  workspaceYaml?: string;
  targetOutput: string;
  direction?: string;
  selectedArea?: string;
  selectionScope?: "all" | "selection";
  viewContext?: "preview" | "code";
  mode: "refine" | "debug";
}): Promise<{
  reply: string;
  toolOutput: string;
  updatedInstructions?: string;
  preview: MessagePreview;
}> {
  return apiJson("/api/brixx/refine", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function synthesizeTtsApi(payload: {
  text: string;
  voiceName: "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";
  secondVoiceName?: "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";
  speakerMode?: "solo" | "dialogue";
  style?: string;
  format?: "wav" | "mp3";
}): Promise<{
  mimeType: string;
  audioBase64: string;
  durationSeconds?: number;
}> {
  return apiJson("/api/brixx/tts", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function uploadDocumentApi(file: File): Promise<{
  asset: WorkspaceAsset;
  chars: number;
  pages?: number;
  chunksCount?: number;
  previewSnippet: string;
}> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch("/api/brixx/upload-doc", {
    method: "POST",
    body: formData,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { message?: string }).message || `Upload failed (${res.status})`);
  }
  return data;
}

export function dataSearchApi(payload: {
  query: string;
  notebookName?: string;
}): Promise<{
  title: string;
  summaryMarkdown: string;
  keyPoints: string[];
  links: PreviewLink[];
  assetContent: string;
}> {
  return apiJson("/api/brixx/search", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function exportPromptApi(payload: {
  boxId: string;
  format: ExportFormat;
  promptOrTopic?: string;
  currentOutput?: string;
  panelsContext?: string;
  skillMd?: string;
  exampleText?: string;
  workspaceYaml?: string;
  assets?: WorkspaceAsset[];
  recentMessages?: Array<{
    role: "user" | "assistant";
    content: string;
    toolOutput?: string;
  }>;
  voiceName?: "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";
  secondVoiceName?: "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";
  audioMode?: "solo" | "dialogue";
  durationSeconds?: number;
  infographicAspectRatio?: "horizontal" | "vertical" | "square";
  infographicTypography?: "editorial_serif" | "condensed_poster" | "modern_geometric" | "swiss_mono";
  infographicTheme?: "obsidian" | "archival" | "cobalt";
}): Promise<{
  reply: string;
  toolOutput: string;
  preview: MessagePreview;
}> {
  return apiJson("/api/brixx/export", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function generateNotebookPanelsApi(payload: {
  boxId?: string;
  notebookName?: string;
  prompt: string;
  mode: "starter" | "new_panel" | "update_panel" | "init_panel" | "qa" | "debug_fix";
  targetPanelId?: string;
  selectedArea?: string;
  sourceIds?: string[];
  assets?: WorkspaceAsset[];
  existingPanels?: Array<{ id: string; title: string; content: string }>;
  recentMessages?: Array<{ role: "user" | "assistant"; content: string }>;
}): Promise<{
  suggestedTitle: string;
  answer: string;
  citedSources?: string[];
  panels: Array<{ title: string; content: string }>;
}> {
  return apiJson("/api/brixx/panels/generate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchOutputSuggestionsApi(payload: {
  boxId?: string;
  notebookName?: string;
  format: ExportFormat;
  assets?: WorkspaceAsset[];
  panels?: Array<{ id: string; title: string; content: string }>;
  recentMessages?: Array<{ role: "user" | "assistant"; content: string }>;
}): Promise<{
  formatTitle: string;
  suggestions: Array<{ label: string; prompt: string }>;
}> {
  return apiJson("/api/brixx/output-suggestions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function runEditorActionApi(payload: {
  boxId?: string;
  notebookName?: string;
  command: string;
  prompt?: string;
  targetText?: string;
  fullDocument?: string;
  assets?: WorkspaceAsset[];
  recentMessages?: Array<{ role: "user" | "assistant"; content: string }>;
}): Promise<{
  replacementText: string;
}> {
  return apiJson("/api/brixx/editor-action", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function regeneratePolicyExampleApi(payload: {
  boxId?: string;
  notebookName?: string;
  editedExampleText: string;
  skillMd?: string;
  workspaceYaml?: string;
  studioType?: string;
  toolType?: ToolType;
  assets?: WorkspaceAsset[];
}): Promise<{
  exampleText: string;
  adjustmentSummary: string;
}> {
  return apiJson("/api/brixx/policy-example", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function skillAutocompleteApi(payload: {
  notebookName: string;
  draftItem: string;
  existingItems: Array<{
    category: "role" | "structure" | "behavior" | "constraint" | "output";
    text: string;
  }>;
  selectedStructures: string[];
  executionStyle: string;
  outputMode: string;
  tone: string;
  mode: "suggest_items" | "build_skill";
}): Promise<{
  suggestedName: string;
  completions: string[];
  suggestedItems: Array<{
    category: "role" | "structure" | "behavior" | "constraint" | "output";
    text: string;
  }>;
  skillMd: string;
}> {
  return apiJson("/api/brixx/skill-autocomplete", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

