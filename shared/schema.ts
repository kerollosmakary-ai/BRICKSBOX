import { pgTable, text, serial, timestamp, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Existing audio table preserved for DB compatibility
export const audioGenerations = pgTable("audio_generations", {
  id: serial("id").primaryKey(),
  text: text("text").notNull(),
  audioUrl: text("audio_url").notNull(),
  language: text("language").notNull().default("ar"),
  voiceCloned: boolean("voice_cloned").notNull().default(false),
  voiceName: text("voice_name"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertAudioGenerationSchema = createInsertSchema(audioGenerations).omit({
  id: true,
  createdAt: true,
});

export type InsertAudioGeneration = z.infer<typeof insertAudioGenerationSchema>;
export type AudioGeneration = typeof audioGenerations.$inferSelect;

export const generateAudioRequestSchema = z.object({
  text: z.string().min(1, "Text is required"),
  language: z.string().default("ar"),
  speakerWavId: z.string().optional(),
  voiceName: z.string().optional(),
});

export type GenerateAudioRequest = z.infer<typeof generateAudioRequestSchema>;
export type GenerateAudioResponse = AudioGeneration;

// ============================================================
// BRICKS — AI Copilot Editor & Prompt-Driven Workspace Engine
// ============================================================

export const toolTypeSchema = z.enum(["json_script", "prompt"]);
export type ToolType = z.infer<typeof toolTypeSchema>;

export const boxCapabilitySchema = z.enum(["general", "tts", "infographic", "code"]);
export type BoxCapability = z.infer<typeof boxCapabilitySchema>;

export const previewKindSchema = z.enum([
  "tts",
  "image",
  "html",
  "links",
  "table",
  "document",
  "code",
  "text",
]);
export type PreviewKind = z.infer<typeof previewKindSchema>;

export const previewLinkSchema = z.object({
  title: z.string(),
  url: z.string(),
  description: z.string().optional(),
});
export type PreviewLink = z.infer<typeof previewLinkSchema>;

export const exportFormatSchema = z.enum([
  "document",
  "infographic",
  "pwa_infographic",
  "audio_wav",
  "audio_mp3",
  "flowchart",
]);
export type ExportFormat = z.infer<typeof exportFormatSchema>;

export const infographicAspectRatioSchema = z.enum(["horizontal", "vertical", "square"]);
export type InfographicAspectRatio = z.infer<typeof infographicAspectRatioSchema>;

export const infographicTypographySchema = z.enum([
  "editorial_serif",
  "condensed_poster",
  "modern_geometric",
  "swiss_mono",
]);
export type InfographicTypography = z.infer<typeof infographicTypographySchema>;

export const infographicThemeSchema = z.enum(["obsidian", "archival", "cobalt"]);
export type InfographicTheme = z.infer<typeof infographicThemeSchema>;

export const infographicKpiSchema = z.object({
  label: z.string(),
  value: z.string(),
  note: z.string().optional(),
});

export const infographicSectionSchema = z.object({
  heading: z.string(),
  points: z.array(z.string()).default([]),
});

export const infographicDataSchema = z.object({
  kicker: z.string().optional(),
  title: z.string(),
  subtitle: z.string().optional(),
  kpis: z.array(infographicKpiSchema).default([]),
  sections: z.array(infographicSectionSchema).default([]),
  footerNote: z.string().optional(),
  typography: infographicTypographySchema.optional(),
  aspectRatio: infographicAspectRatioSchema.optional(),
  theme: infographicThemeSchema.optional(),
});
export type InfographicData = z.infer<typeof infographicDataSchema>;

export const messagePreviewSchema = z.object({
  previewKind: previewKindSchema.optional(),
  exportFormat: exportFormatSchema.optional(),
  ttsText: z.string().optional(),
  ttsStyle: z.string().optional(),
  ttsVoice: z.string().optional(),
  ttsSecondVoice: z.string().optional(),
  ttsMode: z.enum(["solo", "dialogue"]).optional(),
  ttsDurationSec: z.number().optional(),
  audioBase64: z.string().optional(),
  audioMimeType: z.string().optional(),
  svgMarkup: z.string().optional(),
  infographicData: infographicDataSchema.optional(),
  htmlContent: z.string().optional(),
  pwaManifestJson: z.string().optional(),
  mermaidCode: z.string().optional(),
  links: z.array(previewLinkSchema).optional(),
  tableHeaders: z.array(z.string()).optional(),
  tableRows: z.array(z.array(z.string())).optional(),
  documentTitle: z.string().optional(),
  documentMarkdown: z.string().optional(),
  codeLanguage: z.string().optional(),
  codeContent: z.string().optional(),
  codeFilename: z.string().optional(),
});

export type MessagePreview = z.infer<typeof messagePreviewSchema>;

export const workspaceAssetSchema = z.object({
  id: z.string(),
  name: z.string(),
  mimeType: z.string().default("text/plain"),
  content: z.string(),
  addedAt: z.string(),
});
export type WorkspaceAsset = z.infer<typeof workspaceAssetSchema>;

export const workspaceActionStepSchema = z.object({
  id: z.string(),
  action: z.string(),
  description: z.string(),
  permission: z.string().default("read_workspace"),
  permitted: z.boolean().default(true),
  status: z.enum(["pending", "running", "completed", "blocked", "skipped"]).default("pending"),
  resultSummary: z.string().optional(),
});
export type WorkspaceActionStep = z.infer<typeof workspaceActionStepSchema>;

export const workspaceActionRunSchema = z.object({
  id: z.string(),
  prompt: z.string(),
  status: z.enum(["pending_approval", "completed", "blocked", "cancelled"]).default("pending_approval"),
  steps: z.array(workspaceActionStepSchema).default([]),
  createdAt: z.string(),
  completedAt: z.string().optional(),
});
export type WorkspaceActionRun = z.infer<typeof workspaceActionRunSchema>;

export const workspaceOutputSchema = z.object({
  id: z.string(),
  filename: z.string(),
  previewKind: previewKindSchema.default("text"),
  mimeType: z.string().default("text/plain"),
  content: z.string(),
  audioBase64: z.string().optional(),
  createdAt: z.string(),
});
export type WorkspaceOutput = z.infer<typeof workspaceOutputSchema>;

export const workspaceHistoryEntrySchema = z.object({
  id: z.string(),
  summary: z.string(),
  promptSnapshot: z.string().default(""),
  outputSnapshot: z.string().default(""),
  skillSnapshot: z.string().default(""),
  timestamp: z.string(),
});
export type WorkspaceHistoryEntry = z.infer<typeof workspaceHistoryEntrySchema>;

export const brixxMessageSchema = z.object({
  id: z.string(),
  role: z.enum(["user", "assistant"]),
  kind: z.enum(["setup", "loop", "refine", "debug"]).default("loop"),
  content: z.string(),
  toolOutput: z.string().optional(),
  preview: messagePreviewSchema.optional(),
  actionSteps: z.array(workspaceActionStepSchema).optional(),
  citedSources: z.array(z.string()).optional(),
  timestamp: z.string(),
});

export type BrixxMessage = z.infer<typeof brixxMessageSchema>;

export const panelQaTurnSchema = z.object({
  id: z.string(),
  question: z.string(),
  answer: z.string(),
  action: z.enum(["qa", "edit", "init", "debug_fix"]).default("qa"),
  timestamp: z.string(),
});
export type PanelQaTurn = z.infer<typeof panelQaTurnSchema>;

export const notebookPanelSchema = z.object({
  id: z.string(),
  title: z.string(),
  kind: z.enum(["note", "output"]).default("note"),
  content: z.string().default(""),
  promptUsed: z.string().optional(),
  exportFormat: exportFormatSchema.optional(),
  preview: messagePreviewSchema.optional(),
  qaHistory: z.array(panelQaTurnSchema).default([]),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type NotebookPanel = z.infer<typeof notebookPanelSchema>;

export const brixxBoxSchema = z.object({
  id: z.string(),
  name: z.string(),
  pinned: z.boolean().default(false),
  studioType: z.string().default("general"),
  toolType: toolTypeSchema,
  capability: boxCapabilitySchema.default("general"),
  initialRequest: z.string().default(""),
  agreedInstructions: z.string().default(""),
  skillMd: z.string().default(""),
  exampleText: z.string().default(""),
  promptMd: z.string().default(""),
  workspaceYaml: z.string().default(""),
  autoApproveActions: z.boolean().default(true),
  assets: z.array(workspaceAssetSchema).default([]),
  actionRuns: z.array(workspaceActionRunSchema).default([]),
  outputs: z.array(workspaceOutputSchema).default([]),
  history: z.array(workspaceHistoryEntrySchema).default([]),
  panels: z.array(notebookPanelSchema).default([]),
  isConfigured: z.boolean().default(false),
  lastOutput: z.string().default(""),
  messages: z.array(brixxMessageSchema).default([]),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type BrixxBox = z.infer<typeof brixxBoxSchema>;

export const tightenPromptRequestSchema = z.object({
  draft: z.string().min(1, "Type a partial prompt or idea first"),
  toolType: toolTypeSchema.default("json_script"),
  capability: boxCapabilitySchema.default("general"),
  studioType: z.string().optional().default("general"),
  currentOutput: z.string().optional().default(""),
  contextHint: z.string().optional().default(""),
  skillMd: z.string().optional().default(""),
});

export const generateIdeasRequestSchema = z.object({
  toolType: toolTypeSchema.default("json_script"),
  studioType: z.string().optional().default("general"),
  skillMd: z.string().optional().default(""),
  workspaceYaml: z.string().optional().default(""),
  currentOutput: z.string().optional().default(""),
  previousIdeas: z.array(z.string()).optional().default([]),
});

export const setupBrixxRequestSchema = z.object({
  boxId: z.string(),
  toolType: toolTypeSchema,
  capability: boxCapabilitySchema.default("general"),
  initialRequest: z.string().min(1, "Please describe the AI tool you want to create"),
  customInstructions: z.string().optional().default(""),
  skillMd: z.string().optional().default(""),
  exampleText: z.string().optional().default(""),
  workspaceYaml: z.string().optional().default(""),
  assets: z.array(workspaceAssetSchema).optional().default([]),
});

export const runBrixxLoopRequestSchema = z.object({
  boxId: z.string(),
  toolType: toolTypeSchema,
  capability: boxCapabilitySchema.default("general"),
  agreedInstructions: z.string().min(1, "Agreed instructions are required"),
  skillMd: z.string().optional().default(""),
  exampleText: z.string().optional().default(""),
  workspaceYaml: z.string().optional().default(""),
  assets: z.array(workspaceAssetSchema).optional().default([]),
  userInput: z.string().min(1, "Please enter an input"),
  previousOutput: z.string().optional().default(""),
  usePreviousOutput: z.boolean().default(true),
  recentMessages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string(),
        toolOutput: z.string().optional(),
      })
    )
    .optional()
    .default([]),
});

export const planActionsRequestSchema = z.object({
  boxId: z.string(),
  toolType: toolTypeSchema,
  skillMd: z.string().default(""),
  workspaceYaml: z.string().default(""),
  userInput: z.string().min(1),
  previousOutput: z.string().optional().default(""),
  usePreviousOutput: z.boolean().default(true),
  assets: z.array(workspaceAssetSchema).optional().default([]),
});

export const executeActionsRequestSchema = z.object({
  boxId: z.string(),
  toolType: toolTypeSchema,
  skillMd: z.string().default(""),
  exampleText: z.string().optional().default(""),
  workspaceYaml: z.string().default(""),
  userInput: z.string().min(1),
  previousOutput: z.string().optional().default(""),
  usePreviousOutput: z.boolean().default(true),
  assets: z.array(workspaceAssetSchema).optional().default([]),
  steps: z.array(workspaceActionStepSchema).default([]),
  recentMessages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string(),
        toolOutput: z.string().optional(),
      })
    )
    .optional()
    .default([]),
  voiceName: z
    .enum(["Kore", "Puck", "Charon", "Fenrir", "Zephyr"])
    .optional()
    .default("Kore"),
});

export const refineBrixxRequestSchema = z.object({
  toolType: toolTypeSchema,
  capability: boxCapabilitySchema.default("general"),
  agreedInstructions: z.string(),
  skillMd: z.string().optional().default(""),
  exampleText: z.string().optional().default(""),
  workspaceYaml: z.string().optional().default(""),
  targetOutput: z.string(),
  direction: z.string().optional().default(""),
  selectedArea: z.string().optional().default(""),
  selectionScope: z.enum(["all", "selection"]).optional().default("all"),
  viewContext: z.enum(["preview", "code"]).optional().default("preview"),
  mode: z.enum(["refine", "debug"]).default("refine"),
});

export const synthesizeTtsRequestSchema = z.object({
  text: z.string().min(1, "Text for speech synthesis is required").max(15000),
  voiceName: z
    .enum(["Kore", "Puck", "Charon", "Fenrir", "Zephyr"])
    .default("Kore"),
  secondVoiceName: z
    .enum(["Kore", "Puck", "Charon", "Fenrir", "Zephyr"])
    .optional()
    .default("Puck"),
  speakerMode: z.enum(["solo", "dialogue"]).optional().default("solo"),
  style: z.string().max(300).optional().default(""),
  format: z.enum(["wav", "mp3"]).optional().default("wav"),
});

export const dataSearchRequestSchema = z.object({
  query: z.string().min(1, "Search query is required").max(800),
  notebookName: z.string().max(120).optional().default(""),
});

export const exportPromptRequestSchema = z.object({
  boxId: z.string(),
  format: exportFormatSchema,
  promptOrTopic: z.string().max(12000).optional().default(""),
  currentOutput: z.string().optional().default(""),
  panelsContext: z.string().optional().default(""),
  skillMd: z.string().optional().default(""),
  exampleText: z.string().optional().default(""),
  workspaceYaml: z.string().optional().default(""),
  assets: z.array(workspaceAssetSchema).optional().default([]),
  recentMessages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string(),
        toolOutput: z.string().optional(),
      })
    )
    .optional()
    .default([]),
  voiceName: z
    .enum(["Kore", "Puck", "Charon", "Fenrir", "Zephyr"])
    .optional()
    .default("Kore"),
  secondVoiceName: z
    .enum(["Kore", "Puck", "Charon", "Fenrir", "Zephyr"])
    .optional()
    .default("Puck"),
  audioMode: z.enum(["solo", "dialogue"]).optional().default("solo"),
  durationSeconds: z.number().int().min(15).max(360).optional().default(90),
  infographicAspectRatio: infographicAspectRatioSchema.optional().default("vertical"),
  infographicTypography: infographicTypographySchema.optional().default("editorial_serif"),
  infographicTheme: infographicThemeSchema.optional().default("obsidian"),
});

export const generatePanelsRequestSchema = z.object({
  boxId: z.string().optional().default(""),
  notebookName: z.string().max(120).optional().default("Untitled Notebook"),
  prompt: z.string().max(12000).optional().default(""),
  mode: z
    .enum(["starter", "new_panel", "update_panel", "init_panel", "qa", "debug_fix"])
    .default("starter"),
  targetPanelId: z.string().optional(),
  selectedArea: z.string().max(8000).optional().default(""),
  sourceIds: z.array(z.string()).optional().default([]),
  assets: z.array(workspaceAssetSchema).optional().default([]),
  existingPanels: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        content: z.string(),
      })
    )
    .optional()
    .default([]),
  recentMessages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string(),
      })
    )
    .optional()
    .default([]),
});

export const editorActionRequestSchema = z.object({
  boxId: z.string().optional().default(""),
  notebookName: z.string().max(120).optional().default("Untitled Notebook"),
  command: z.string().min(1).max(60),
  prompt: z.string().max(12000).optional().default(""),
  targetText: z.string().max(40000).optional().default(""),
  fullDocument: z.string().max(40000).optional().default(""),
  assets: z.array(workspaceAssetSchema).optional().default([]),
  recentMessages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string(),
      })
    )
    .optional()
    .default([]),
});

export const outputSuggestionsRequestSchema = z.object({
  boxId: z.string().optional().default(""),
  notebookName: z.string().max(120).optional().default("Untitled Notebook"),
  format: exportFormatSchema,
  assets: z.array(workspaceAssetSchema).optional().default([]),
  panels: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        content: z.string(),
      })
    )
    .optional()
    .default([]),
  recentMessages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string(),
      })
    )
    .optional()
    .default([]),
});

export const regeneratePolicyExampleRequestSchema = z.object({
  boxId: z.string().optional().default(""),
  notebookName: z.string().max(120).optional().default("BRICKS Playground"),
  editedExampleText: z.string().max(8000),
  skillMd: z.string().optional().default(""),
  workspaceYaml: z.string().optional().default(""),
  studioType: z.string().optional().default("general"),
  toolType: toolTypeSchema.optional().default("prompt"),
  assets: z.array(workspaceAssetSchema).optional().default([]),
});

export const skillSetupItemSchema = z.object({
  category: z.enum(["role", "structure", "behavior", "constraint", "output"]).default("behavior"),
  text: z.string().min(1).max(600),
});
export type SkillSetupItem = z.infer<typeof skillSetupItemSchema>;

export const skillAutocompleteRequestSchema = z.object({
  notebookName: z.string().max(120).optional().default("Untitled Notebook"),
  draftItem: z.string().max(600).optional().default(""),
  existingItems: z.array(skillSetupItemSchema).optional().default([]),
  selectedStructures: z.array(z.string()).optional().default([]),
  executionStyle: z.string().optional().default("copilot"),
  outputMode: z.string().optional().default("markdown"),
  tone: z.string().optional().default("auto"),
  mode: z.enum(["suggest_items", "build_skill"]).default("suggest_items"),
});

