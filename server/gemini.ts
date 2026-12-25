import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import type {
  BoxCapability,
  ExportFormat,
  InfographicAspectRatio,
  InfographicData,
  InfographicTheme,
  InfographicTypography,
  MessagePreview,
  PreviewKind,
  PreviewLink,
  ToolType,
  WorkspaceActionStep,
  WorkspaceAsset,
} from "@shared/schema";
import { buildInfographicSvg } from "@shared/infographicLayout";
import {
  buildDefaultExampleText,
  buildDefaultSkillMd,
  buildDefaultWorkspaceYaml,
  extractBackendPolicyDirectives,
  parseWorkspaceConfig,
  validateActionPermissions,
} from "./workspaceEngine";
import {
  convertWavBase64ToMp3Base64,
  COPILOT_NATIVE_TOOL_DECLARATIONS,
  dispatchCopilotToolCall,
  fallbackEdgeTtsBase64,
  promptWantsLiveSearch,
  runGoogleSearchGrounding,
  runNativeArabicNormalization,
  runNativeJsonValidation,
} from "./nativeTools";

import {
  CHAT_MCP_TOOLS,
  chunkWorkspaceSources,
  dispatchChatMcpTool,
  formatRagContextForPrompt,
  retrieveRelevantChunks,
} from "./ragMcp";

const TEXT_MODEL = "gemini-4-hydrogen";
const TEXT_LITE_MODEL = "gemini-3.5-flash-lite";
const TRANSCRIBE_MODEL = "gemini-3.5-transcribe";
const TTS_MODEL = "gemini-3.8-flash-lite-tts";
const PODCAST_DIALOGUE_TTS_MODEL = "gemini-3.8-flash-tts";

// Dedicated v1beta client required for Gemini 3.8 TTS speechMetadata / speechConfig
let cachedTextAi: GoogleGenAI | null = null;
let cachedTextApiKey = "";
let cachedTtsAi: GoogleGenAI | null = null;
let cachedTtsApiKey = "";

function ensureApiKey(): string {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    const err = new Error(
      "GEMINI_API_KEY is not configured. Add your Gemini API key in Settings > Secrets."
    ) as Error & { status?: number };
    err.status = 503;
    throw err;
  }
  return apiKey;
}

function getTextClient(): GoogleGenAI {
  const apiKey = ensureApiKey();
  if (!cachedTextAi || cachedTextApiKey !== apiKey) {
    cachedTextApiKey = apiKey;
    cachedTextAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedTextAi;
}

function getTtsClient(): GoogleGenAI {
  const apiKey = ensureApiKey();
  if (!cachedTtsAi || cachedTtsApiKey !== apiKey) {
    cachedTtsApiKey = apiKey;
    cachedTtsAi = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedTtsAi;
}

function parseJsonSafe<T extends Record<string, unknown>>(rawText: string | undefined): T | null {
  const text = (rawText ?? "").trim();
  if (!text) return null;

  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as T;
    }
  } catch {
    // Fall through
  }

  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch?.[1]) {
    try {
      const parsed = JSON.parse(fenceMatch[1].trim());
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as T;
      }
    } catch {
      // Fall through
    }
  }

  const firstBrace = text.indexOf("{");
  const lastBrace = text.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      const parsed = JSON.parse(text.slice(firstBrace, lastBrace + 1));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as T;
      }
    } catch {
      // Fall through
    }
  }

  return null;
}

function parseJsonAnySafe(raw: string | undefined): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw.trim());
  } catch {
    return null;
  }
}

function formatJsonOutputIfPossible(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return trimmed;
  try {
    return JSON.stringify(JSON.parse(trimmed), null, 2);
  } catch {
    const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (fence?.[1]) {
      try {
        return JSON.stringify(JSON.parse(fence[1].trim()), null, 2);
      } catch {
        return trimmed;
      }
    }
    return trimmed;
  }
}

export function sanitizeSvgMarkup(rawSvg: string | undefined): string | undefined {
  if (!rawSvg) return undefined;
  const match = rawSvg.match(/<svg[\s\S]*<\/svg>/i);
  if (!match) return undefined;
  return match[0]
    .replace(/<(?:script|foreignObject|iframe|embed|object|applet)\b[\s\S]*?(?:<\/(?:script|foreignObject|iframe|embed|object|applet)>|\/>)/gi, "")
    .replace(/<(?:set|animate)\b[^>]*\battributeName\s*=\s*["']?\s*(?:href|xlink:href|on[a-z]+)[^>]*(?:\/>|>[\s\S]*?<\/(?:set|animate)>)/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(?:href|xlink:href)\s*=\s*(?:"\s*(?:javascript:|vbscript:|data:)[^"]*"|'\s*(?:javascript:|vbscript:|data:)[^']*'|[^\s>]*?(?:javascript:|vbscript:|data:)[^\s>]*)/gi, 'href="#"')
    .replace(/javascript:|vbscript:|expression\s*\(/gi, "");
}

function cleanHttpUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    // ignore invalid url
  }
  return null;
}

function validPreviewKind(raw: unknown): PreviewKind | undefined {
  const allowed: PreviewKind[] = [
    "tts",
    "image",
    "html",
    "links",
    "table",
    "document",
    "code",
    "text",
  ];
  return typeof raw === "string" && allowed.includes(raw as PreviewKind)
    ? (raw as PreviewKind)
    : undefined;
}

function buildPreview(params: {
  capability: BoxCapability;
  toolOutput: string;
  previewKind?: string;
  ttsText?: string;
  ttsStyle?: string;
  ttsVoice?: string;
  svgMarkup?: string;
  htmlContent?: string;
  linksJson?: string;
  tableHeadersJson?: string;
  tableRowsJson?: string;
  documentTitle?: string;
  documentMarkdown?: string;
  codeLanguage?: string;
  codeContent?: string;
  codeFilename?: string;
}): MessagePreview {
  const preview: MessagePreview = {};

  // 1. SVG Picture
  const autoSvg = sanitizeSvgMarkup(params.svgMarkup || params.toolOutput);
  if (autoSvg) {
    preview.svgMarkup = autoSvg;
  }

  // 2. HTML Web Preview
  const htmlCandidate = params.htmlContent?.trim() || "";
  if (
    htmlCandidate &&
    (/<!doctype\s+html/i.test(htmlCandidate) ||
      /<html[\s>]/i.test(htmlCandidate) ||
      /<body[\s>]/i.test(htmlCandidate) ||
      /<div[\s>]/i.test(htmlCandidate))
  ) {
    preview.htmlContent = htmlCandidate;
  } else if (
    /^<!doctype\s+html/i.test(params.toolOutput.trim()) ||
    /^<html[\s>]/i.test(params.toolOutput.trim())
  ) {
    preview.htmlContent = params.toolOutput.trim();
  }

  // 3. Links (HTTPS previews — validated to http/https only)
  const parsedLinks = parseJsonAnySafe(params.linksJson);
  if (Array.isArray(parsedLinks) && parsedLinks.length > 0) {
    const cleanLinks = parsedLinks
      .filter((item) => item && typeof item === "object" && typeof (item as { url?: unknown }).url === "string")
      .map((item) => {
        const obj = item as { title?: unknown; url: string; description?: unknown };
        const safeUrl = cleanHttpUrl(obj.url);
        if (!safeUrl) return null;
        return {
          title: String(obj.title || safeUrl),
          url: safeUrl,
          description: obj.description ? String(obj.description) : undefined,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    if (cleanLinks.length > 0) preview.links = cleanLinks;
  }

  // 4. Table (Excel / CSV)
  const parsedHeaders = parseJsonAnySafe(params.tableHeadersJson);
  const parsedRows = parseJsonAnySafe(params.tableRowsJson);
  if (Array.isArray(parsedHeaders) && parsedHeaders.length > 0) {
    preview.tableHeaders = parsedHeaders.map(String);
  }
  if (Array.isArray(parsedRows) && parsedRows.length > 0) {
    preview.tableRows = parsedRows.map((row) =>
      Array.isArray(row) ? row.map(String) : [String(row)]
    );
  }

  // Fallback: inspect JSON toolOutput for table/links/script/code fields
  const parsedOutputObj = parseJsonSafe<Record<string, unknown>>(params.toolOutput);
  if (parsedOutputObj) {
    if (!preview.tableHeaders && Array.isArray(parsedOutputObj.headers)) {
      preview.tableHeaders = parsedOutputObj.headers.map(String);
    }
    if (!preview.tableRows && Array.isArray(parsedOutputObj.rows)) {
      preview.tableRows = parsedOutputObj.rows.map((row) =>
        Array.isArray(row) ? row.map(String) : [String(row)]
      );
    }
    if (!preview.links && Array.isArray(parsedOutputObj.links)) {
      const cleanLinks = parsedOutputObj.links
        .filter((l) => l && typeof l === "object" && typeof (l as { url?: unknown }).url === "string")
        .map((l) => {
          const obj = l as { title?: unknown; url: string; description?: unknown };
          const safeUrl = cleanHttpUrl(obj.url);
          if (!safeUrl) return null;
          return {
            title: String(obj.title || safeUrl),
            url: safeUrl,
            description: obj.description ? String(obj.description) : undefined,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
      if (cleanLinks.length > 0) preview.links = cleanLinks;
    }
    if (!preview.ttsText && (parsedOutputObj.normalized_script || parsedOutputObj.script || parsedOutputObj.spoken_text)) {
      preview.ttsText = String(
        parsedOutputObj.normalized_script ??
          parsedOutputObj.script ??
          parsedOutputObj.spoken_text
      );
    }
    if (!preview.ttsStyle && parsedOutputObj.style) {
      preview.ttsStyle = String(parsedOutputObj.style);
    }
    if (!preview.ttsVoice && parsedOutputObj.voice) {
      preview.ttsVoice = String(parsedOutputObj.voice);
    }
  }

  // 5. TTS Narration
  if (params.ttsText?.trim()) {
    preview.ttsText = params.ttsText.trim();
  } else if (params.capability === "tts" && !preview.ttsText && !autoSvg) {
    preview.ttsText = params.toolOutput;
  }
  if (params.ttsStyle?.trim()) preview.ttsStyle = params.ttsStyle.trim();
  if (params.ttsVoice?.trim()) {
    const v = params.ttsVoice.trim();
    preview.ttsVoice = ["Kore", "Puck", "Charon", "Fenrir", "Zephyr"].includes(v)
      ? v
      : "Kore";
  }

  // 6. Document (Word / PDF / Markdown)
  if (params.documentTitle?.trim()) preview.documentTitle = params.documentTitle.trim();
  if (params.documentMarkdown?.trim()) preview.documentMarkdown = params.documentMarkdown.trim();

  // 7. Code
  const fence = params.toolOutput.match(/```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/);
  if (params.capability === "code" || params.codeContent || fence) {
    let code = params.codeContent?.trim() || "";
    let lang = params.codeLanguage?.trim() || "";
    let filename = params.codeFilename?.trim() || "";
    if (!code) {
      if (fence) {
        lang = lang || fence[1] || "txt";
        code = fence[2].trim();
      } else if (parsedOutputObj && (parsedOutputObj.code || parsedOutputObj.source_code)) {
        code = String(parsedOutputObj.code ?? parsedOutputObj.source_code);
        lang = lang || String(parsedOutputObj.language ?? "txt");
        filename = filename || String(parsedOutputObj.filename ?? "");
      } else if (params.capability === "code") {
        code = params.toolOutput;
      }
    }
    if (code) {
      preview.codeContent = code;
      if (lang) preview.codeLanguage = lang;
      if (filename) preview.codeFilename = filename;
    }
  } else if (!autoSvg && parsedOutputObj && (parsedOutputObj.code || parsedOutputObj.source_code)) {
    preview.codeContent = String(parsedOutputObj.code ?? parsedOutputObj.source_code);
    if (parsedOutputObj.language) preview.codeLanguage = String(parsedOutputObj.language);
    if (parsedOutputObj.filename) preview.codeFilename = String(parsedOutputObj.filename);
  }

  // Determine authoritative previewKind
  const explicit = validPreviewKind(params.previewKind);
  if (explicit) {
    preview.previewKind = explicit;
  } else if (preview.svgMarkup) {
    preview.previewKind = "image";
  } else if (preview.htmlContent) {
    preview.previewKind = "html";
  } else if (preview.tableRows && preview.tableRows.length > 0) {
    preview.previewKind = "table";
  } else if (preview.links && preview.links.length > 0) {
    preview.previewKind = "links";
  } else if (preview.ttsText) {
    preview.previewKind = "tts";
  } else if (preview.documentMarkdown) {
    preview.previewKind = "document";
  } else if (preview.codeContent) {
    preview.previewKind = "code";
  } else {
    preview.previewKind = "text";
  }

  return preview;
}

function isAuthOrKeyError(err: unknown): boolean {
  const anyErr = err as { status?: number; message?: string };
  const msg = anyErr?.message || "";
  return (
    anyErr?.status === 403 ||
    msg.includes("PERMISSION_DENIED") ||
    /"code"\s*:\s*403\b/.test(msg) ||
    msg.includes("API_KEY_INVALID") ||
    msg.includes("GEMINI_API_KEY is not configured")
  );
}

function normalizeGeminiError(err: unknown): never {
  const anyErr = err as { status?: number; message?: string };
  const msg = anyErr?.message || "Gemini API request failed";
  const error = new Error(msg) as Error & { status?: number };

  if (anyErr?.status === 403 || msg.includes("PERMISSION_DENIED") || /"code"\s*:\s*403\b/.test(msg)) {
    console.warn("[gemini] Upstream 403 PERMISSION_DENIED:", msg.slice(0, 300));
    error.status = 403;
    error.message = "Gemini API permission denied. Check your API key in Settings > Secrets.";
  } else if (msg.includes("API_KEY_INVALID")) {
    console.warn("[gemini] Upstream 400 API_KEY_INVALID:", msg.slice(0, 300));
    error.status = 400;
    error.message = "Gemini API key is invalid. Check your API key in Settings > Secrets.";
  } else if (anyErr?.status === 400 || /"code"\s*:\s*400\b/.test(msg)) {
    error.status = 400;
  } else if (anyErr?.status === 404 || msg.includes("NOT_FOUND") || /"code"\s*:\s*404\b/.test(msg)) {
    error.status = 404;
  } else if (anyErr?.status === 429 || msg.includes("RESOURCE_EXHAUSTED") || /"code"\s*:\s*429\b/.test(msg)) {
    error.status = 429;
    error.message = "Gemini API rate limit exceeded. Please try again in a moment.";
  } else if (anyErr?.status === 503 || msg.includes("UNAVAILABLE") || /"code"\s*:\s*503\b/.test(msg)) {
    error.status = 503;
    error.message = "Gemini model is temporarily busy (503). Please try again in a few seconds.";
  } else {
    error.status = anyErr?.status || 500;
  }
  throw error;
}

function isTransientGeminiError(err: unknown): boolean {
  if (isAuthOrKeyError(err)) return false;
  const anyErr = err as { status?: number; message?: string };
  const msg = anyErr?.message || "";
  return (
    anyErr?.status === 503 ||
    anyErr?.status === 429 ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("UNAVAILABLE") ||
    /"code"\s*:\s*(?:429|503)\b/.test(msg) ||
    msg.includes("ECONNRESET") ||
    msg.includes("fetch failed")
  );
}

async function generateWithRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isTransientGeminiError(err) || attempt === maxAttempts) {
        break;
      }
      const delayMs = 900 * attempt;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  normalizeGeminiError(lastErr);
}

async function generateTextWithFallback<T>(params: {
  preferLite?: boolean;
  run: (model: string, useLowThinking: boolean) => Promise<T>;
}): Promise<T> {
  const primary = params.preferLite ? TEXT_LITE_MODEL : TEXT_MODEL;
  const secondary = params.preferLite ? TEXT_MODEL : TEXT_LITE_MODEL;

  try {
    return await generateWithRetry(
      () => params.run(primary, primary === TEXT_MODEL),
      2
    );
  } catch (primaryErr) {
    if (!isTransientGeminiError(primaryErr)) {
      throw primaryErr;
    }
    return await generateWithRetry(
      () => params.run(secondary, secondary === TEXT_MODEL),
      2
    );
  }
}

export async function generateStarterIdeas(params: {
  toolType: ToolType;
  studioType?: string;
  skillMd?: string;
  workspaceYaml?: string;
  currentOutput?: string;
  previousIdeas?: string[];
}): Promise<{ primaryIdea: string; ideas: string[] }> {
  const ai = getTextClient();
  const formatLabel = params.toolType === "json_script" ? "JSON Script" : "Prompt";
  const isJsonCode = params.studioType === "json_code";

  const systemInstruction = isJsonCode
    ? `You are the AI Copilot inside BRICKS' JSON_Code_Studio.\n` +
      `This workspace is a live code/JSON studio where changes to the JSON update the Output, Preview, and Code together.\n` +
      `Generate 3 distinct, immediately usable prompts focused specifically on EDITING, DEBUGGING, or REFINING the current JSON (and its synced HTML preview + code).\n` +
      `One should focus on Editing (adding/updating fields & visual items), one on Debugging (validating structure, edge cases, responsiveness), and one on Refining (polishing design, copy, and clean code).\n` +
      `Do NOT repeat any items listed in previousIdeas.\n` +
      `Return ONLY valid JSON matching the schema.`
    : `You are the AI Copilot inside BRICKS.\n` +
      `The user clicked the AI button on an empty workspace box to discover practical ways to use it.\n` +
      `Generate 3 distinct, concrete, immediately usable prompt examples tailored to the workspace rules and "${formatLabel}" output.\n` +
      `Cover inspiring real-world workflows (e.g., Arabic TTS voiceover narration, Word/PDF brief, Excel comparison table, SVG infographic, interactive HTML preview, or clean code helper).\n` +
      `Do NOT repeat any items listed in previousIdeas.\n` +
      `Return ONLY valid JSON matching the schema.`;

  const userContent =
    `Format: ${formatLabel}\n` +
    `Studio Type: ${params.studioType || "general"}\n` +
    (params.skillMd ? `skill.md:\n${params.skillMd.slice(0, 600)}\n` : "") +
    (params.workspaceYaml ? `workspace.yaml:\n${params.workspaceYaml.slice(0, 400)}\n` : "") +
    (params.currentOutput ? `Current JSON / Output:\n${params.currentOutput.slice(0, 800)}\n` : "") +
    (params.previousIdeas && params.previousIdeas.length > 0
      ? `Avoid repeating:\n- ${params.previousIdeas.slice(-5).join("\n- ")}`
      : "");

  const result = await generateTextWithFallback({
    preferLite: true,
    run: (model, useLowThinking) =>
      ai.models.generateContent({
        model,
        contents: userContent,
        config: {
          systemInstruction,
          ...(useLowThinking
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              primaryIdea: {
                type: Type.STRING,
                description: "Best single ready-to-run prompt to insert into the chat input.",
              },
              ideas: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "3 distinct starter prompt examples.",
              },
            },
            required: ["primaryIdea", "ideas"],
          },
        },
      }),
  });

  const parsed = parseJsonSafe<{ primaryIdea?: string; ideas?: string[] }>(result.text);
  const ideas = Array.isArray(parsed?.ideas) && parsed.ideas.length > 0
    ? parsed.ideas.map(String)
    : isJsonCode
      ? [
          "Edit the JSON items array to add a 3rd metric card and sync the HTML preview and component code.",
          "Debug the JSON schema, htmlContent contrast, and codeContent edge-case handling.",
          "Refine the JSON theme palette and responsive grid layout across output, preview, and code.",
        ]
      : [
          "Convert a short Arabic welcome script into Egyptian Arabic narration ready for TTS audio.",
          "Build a clean 4-column comparison table for launch costs ready to export to Excel.",
          "Design a 3-step SVG infographic showing how customer feedback turns into product updates.",
        ];
  const primaryIdea = parsed?.primaryIdea?.trim() || ideas[0];
  return { primaryIdea, ideas };
}

export async function tightenAndAutocompletePrompt(params: {
  draft: string;
  toolType: ToolType;
  capability: BoxCapability;
  studioType?: string;
  currentOutput?: string;
  contextHint?: string;
  skillMd?: string;
}): Promise<{ tightenedPrompt: string }> {
  const ai = getTextClient();
  const formatLabel = params.toolType === "json_script" ? "JSON Script" : "Prompt";
  const isJsonCode = params.studioType === "json_code";

  const systemInstruction = isJsonCode
    ? `You are the AI Copilot editor inside BRICKS' JSON_Code_Studio.\n` +
      `First, proofread and fix any spelling mistakes, typos, grammar issues, or broken phrasing in the user's text while keeping the user's language (Arabic, English, etc.).\n` +
      `Then rewrite it into a clear, precise JSON editing, debugging, or refinement instruction tailored to the current JSON structure so Output, Preview, and Code stay in sync.\n` +
      `Preserve the user's exact intent without adding unrelated requirements.\n` +
      `Return ONLY valid JSON with "tightenedPrompt".`
    : `You are the AI Copilot editor inside BRICKS.\n` +
      `First, proofread and fix all spelling mistakes, typos, grammar errors, and awkward phrasing in the user's draft while preserving their language (Arabic, English, etc.).\n` +
      `Rewrite the text cleanly and concisely so it is clear, well-structured, and ready to execute or refine the current editor content—keeping the user's exact intent and voice.\n` +
      `Return ONLY valid JSON with "tightenedPrompt".`;

  const userContent =
    `Tool Output Format: ${formatLabel}\n` +
    (params.studioType ? `Studio Type: ${params.studioType}\n` : "") +
    (params.skillMd ? `Workspace skill.md:\n${params.skillMd.slice(0, 500)}\n` : "") +
    (params.currentOutput ? `Current JSON / Output:\n${params.currentOutput.slice(0, 900)}\n` : "") +
    (params.contextHint ? `Editor Context: ${params.contextHint}\n` : "") +
    `User Draft to Fix & Rewrite:\n${params.draft}`;

  const result = await generateTextWithFallback({
    preferLite: true,
    run: (model, useLowThinking) =>
      ai.models.generateContent({
        model,
        contents: userContent,
        config: {
          systemInstruction,
          ...(useLowThinking
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              tightenedPrompt: {
                type: Type.STRING,
                description: "Proofread, fixed, and cleanly rewritten prompt preserving user intent.",
              },
            },
            required: ["tightenedPrompt"],
          },
        },
      }),
  });

  const parsed = parseJsonSafe<{ tightenedPrompt?: string }>(result.text);
  const tightened = parsed?.tightenedPrompt?.trim() || (result.text ?? params.draft).trim();
  return { tightenedPrompt: tightened };
}

function previewGuidance(): string {
  return (
    `Always classify previewKind accurately from: "tts", "image", "html", "links", "table", "document", "code", "text".\n` +
    `- If speech/TTS/narration (Arabic or English): set previewKind="tts", populate ttsText with clean natural spoken script (normalized, proper punctuation, zero markdown), ttsStyle, and ttsVoice (Kore/Puck/Charon/Fenrir/Zephyr).\n` +
    `- If diagram/chart/infographic/picture: set previewKind="image", populate svgMarkup with clean <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 300">...</svg> (no <script> tags).\n` +
    `- If web page/HTML UI: set previewKind="html", populate htmlContent with self-contained HTML+CSS.\n` +
    `- If curated websites/HTTPS references: set previewKind="links", populate linksJson as JSON array of [{title, url, description}].\n` +
    `- If spreadsheet/Excel/comparison/CSV data: set previewKind="table", populate tableHeadersJson as JSON string array and tableRowsJson as JSON 2D string array.\n` +
    `- If report/Word/PDF/Markdown brief: set previewKind="document", populate documentTitle and documentMarkdown.\n` +
    `- If programming source code: set previewKind="code", populate codeContent, codeLanguage, codeFilename.\n` +
    `Always populate these structured preview fields so the UI displays a rich final Preview instead of raw JSON.`
  );
}

function formatAssetsSnippet(assets?: WorkspaceAsset[]): string {
  if (!assets || assets.length === 0) return "";
  const totalBudget = 24000;
  const perAsset = Math.max(2500, Math.floor(totalBudget / Math.min(assets.length, 6)));
  return (
    `\n## Loaded Documents & Data Sources (assets/)\n` +
    assets
      .slice(0, 6)
      .map(
        (a) =>
          `### Source: ${a.name} (${a.mimeType})\n${a.content.slice(0, perAsset)}`
      )
      .join("\n\n") +
    "\n"
  );
}

export async function setupBrixxTool(params: {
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
  const ai = getTextClient();
  const formatLabel = params.toolType === "json_script" ? "JSON Script" : "Prompt";
  const policyText = extractBackendPolicyDirectives(
    params.skillMd || "",
    params.customInstructions
  );

  const systemInstruction =
    `You are the AI Copilot inside BRICKS.\n` +
    `The user is creating a new Workspace (BRICKS BOX) with output format "${formatLabel}".\n` +
    `Enforce all Backend Policies strictly:\n${policyText}\n\n` +
    `1. Give the workspace a concise 2-4 word name (boxName).\n` +
    `2. Infer detectedCapability ("general", "tts", "infographic", or "code").\n` +
    `3. Write clear "agreedInstructions" summarizing the backend operating contract.\n` +
    `4. Write a friendly 1-2 sentence conversational "reply".\n` +
    `5. Generate "toolOutput": ` +
    (params.toolType === "json_script"
      ? `MUST be valid formatted JSON string.`
      : `Clean deliverable text or output.`) +
    `\n6. Generate a concise, concrete "exampleText" (no technical policy tags or markdown explanations) showing an ideal example output matching the backend policy.\n` +
    `7. Generate 4-6 concise actionStepsJson representing the actions taken (Read, Analyze, Prepare, Preview, Generate, Save).\n` +
    `${previewGuidance()}\nReturn ONLY valid JSON matching the schema.`;

  const userContent =
    `Format: ${formatLabel}\n` +
    `Initial Request: ${params.initialRequest}\n` +
    (params.exampleText?.trim()
      ? `Policy-Aligned Example Reference:\n${params.exampleText.trim().slice(0, 1200)}\n`
      : "") +
    (params.workspaceYaml ? `Existing workspace.yaml:\n${params.workspaceYaml}\n` : "") +
    `Starter Instructions: ${params.customInstructions?.trim() || "(none — apply backend policies)"}` +
    formatAssetsSnippet(params.assets);

  const result = await generateTextWithFallback({
    preferLite: false,
    run: (model, useLowThinking) =>
      ai.models.generateContent({
        model,
        contents: userContent,
        config: {
          systemInstruction,
          ...(useLowThinking
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              boxName: { type: Type.STRING },
              detectedCapability: { type: Type.STRING },
              agreedInstructions: { type: Type.STRING },
              exampleText: { type: Type.STRING },
              reply: { type: Type.STRING },
              toolOutput: { type: Type.STRING },
              previewKind: { type: Type.STRING },
              ttsText: { type: Type.STRING },
              ttsStyle: { type: Type.STRING },
              ttsVoice: { type: Type.STRING },
              svgMarkup: { type: Type.STRING },
              htmlContent: { type: Type.STRING },
              linksJson: { type: Type.STRING },
              tableHeadersJson: { type: Type.STRING },
              tableRowsJson: { type: Type.STRING },
              documentTitle: { type: Type.STRING },
              documentMarkdown: { type: Type.STRING },
              codeLanguage: { type: Type.STRING },
              codeFilename: { type: Type.STRING },
              codeContent: { type: Type.STRING },
              actionStepsJson: { type: Type.STRING },
            },
            required: ["boxName", "detectedCapability", "agreedInstructions", "reply", "toolOutput", "previewKind"],
          },
        },
      }),
  });

  const parsed = parseJsonSafe<Record<string, unknown>>(result.text);
  const boxName = String(parsed?.boxName ?? (params.initialRequest.split(/\s+/).slice(0, 4).join(" ") || "BRICKS BOX")).slice(0, 60);
  const capRaw = String(parsed?.detectedCapability ?? params.capability);
  const detectedCapability: BoxCapability =
    capRaw === "tts" || capRaw === "infographic" || capRaw === "code" ? capRaw : "general";

  const agreedInstructions = String(
    parsed?.agreedInstructions ??
      (params.customInstructions?.trim() || `Follow consistently: ${params.initialRequest}`)
  );
  const rawOut = String(parsed?.toolOutput ?? (result.text ?? "").trim());
  const toolOutput =
    params.toolType === "json_script" ? formatJsonOutputIfPossible(rawOut) : rawOut;

  const skillMd =
    params.skillMd?.trim() ||
    buildDefaultSkillMd({
      name: boxName,
      agreedInstructions,
      studioType: detectedCapability === "tts" ? "arabic_tts" : detectedCapability,
      toolType: params.toolType,
    });
  const exampleText =
    params.exampleText?.trim() ||
    (parsed?.exampleText ? String(parsed.exampleText).trim() : "") ||
    buildDefaultExampleText({
      name: boxName,
      studioType: detectedCapability === "tts" ? "arabic_tts" : detectedCapability,
      agreedInstructions,
    });
  const workspaceYaml =
    params.workspaceYaml?.trim() ||
    buildDefaultWorkspaceYaml({ name: boxName, studioType: detectedCapability, toolType: params.toolType });

  const parsedStepsRaw = parseJsonAnySafe(parsed?.actionStepsJson ? String(parsed.actionStepsJson) : "");
  const defaultSteps: WorkspaceActionStep[] = [
    {
      id: `step-${Date.now()}-1`,
      action: "Read",
      description: "Read initial prompt & workspace assets",
      permission: "read_workspace",
      permitted: true,
      status: "completed",
    },
    {
      id: `step-${Date.now()}-2`,
      action: "Prepare",
      description: "Establish skill.md rules and structure output",
      permission: "prepare_text",
      permitted: true,
      status: "completed",
    },
    {
      id: `step-${Date.now()}-3`,
      action: "Save",
      description: "Save deliverable to outputs/ and log history/",
      permission: "write_outputs",
      permitted: true,
      status: "completed",
    },
  ];
  const rawSteps: WorkspaceActionStep[] = Array.isArray(parsedStepsRaw)
    ? parsedStepsRaw.map((s, idx) => {
        const obj = (s && typeof s === "object" ? s : {}) as Record<string, unknown>;
        return {
          id: `step-${Date.now()}-${idx + 1}`,
          action: String(obj.action || `Step ${idx + 1}`),
          description: String(obj.description || obj.result || "Workspace operation"),
          permission: String(obj.permission || "read_workspace"),
          permitted: true,
          status: "completed" as const,
        };
      })
    : defaultSteps;

  const { validatedSteps } = validateActionPermissions(workspaceYaml, rawSteps);

  return {
    boxName,
    detectedCapability,
    agreedInstructions,
    skillMd,
    exampleText,
    workspaceYaml,
    reply: String(parsed?.reply ?? "Your workspace is ready."),
    toolOutput,
    actionSteps: validatedSteps,
    preview: buildPreview({
      capability: detectedCapability,
      toolOutput,
      previewKind: parsed?.previewKind ? String(parsed.previewKind) : undefined,
      ttsText: parsed?.ttsText ? String(parsed.ttsText) : undefined,
      ttsStyle: parsed?.ttsStyle ? String(parsed.ttsStyle) : undefined,
      ttsVoice: parsed?.ttsVoice ? String(parsed.ttsVoice) : undefined,
      svgMarkup: parsed?.svgMarkup ? String(parsed.svgMarkup) : undefined,
      htmlContent: parsed?.htmlContent ? String(parsed.htmlContent) : undefined,
      linksJson: parsed?.linksJson ? String(parsed.linksJson) : undefined,
      tableHeadersJson: parsed?.tableHeadersJson ? String(parsed.tableHeadersJson) : undefined,
      tableRowsJson: parsed?.tableRowsJson ? String(parsed.tableRowsJson) : undefined,
      documentTitle: parsed?.documentTitle ? String(parsed.documentTitle) : undefined,
      documentMarkdown: parsed?.documentMarkdown ? String(parsed.documentMarkdown) : undefined,
      codeLanguage: parsed?.codeLanguage ? String(parsed.codeLanguage) : undefined,
      codeFilename: parsed?.codeFilename ? String(parsed.codeFilename) : undefined,
      codeContent: parsed?.codeContent ? String(parsed.codeContent) : undefined,
    }),
  };
}

export async function planWorkspaceActions(params: {
  toolType: ToolType;
  skillMd: string;
  workspaceYaml: string;
  userInput: string;
  previousOutput?: string;
  usePreviousOutput: boolean;
  assets?: WorkspaceAsset[];
}): Promise<{ steps: WorkspaceActionStep[]; allPermitted: boolean }> {
  const ai = getTextClient();
  const config = parseWorkspaceConfig(params.workspaceYaml);

  const systemInstruction =
    `You are the Action Generator inside BRICKS Workspace Engine.\n` +
    `Given the workspace skill.md, workspace.yaml, and the user's prompt, produce an ordered 5-7 step Action Plan.\n` +
    `Each step must have: action (1-2 word verb like Read, Analyze, Prepare, Preview, Generate, Validate, Save), description, and permission (one of: read_workspace, analyze_prompt, prepare_text, generate_preview, generate_tts, generate_html, generate_code, write_outputs).\n` +
    `Return ONLY valid JSON.`;

  const userContent =
    `Studio: ${config.studio}\n` +
    `skill.md:\n${params.skillMd.slice(0, 900)}\n\n` +
    `workspace.yaml:\n${params.workspaceYaml.slice(0, 600)}\n` +
    formatAssetsSnippet(params.assets) +
    `\nPrompt:\n${params.userInput}`;

  const result = await generateTextWithFallback({
    preferLite: false,
    run: (model, useLowThinking) =>
      ai.models.generateContent({
        model,
        contents: userContent,
        config: {
          systemInstruction,
          ...(useLowThinking
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              steps: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    action: { type: Type.STRING },
                    description: { type: Type.STRING },
                    permission: { type: Type.STRING },
                  },
                  required: ["action", "description", "permission"],
                },
              },
            },
            required: ["steps"],
          },
        },
      }),
  });

  const parsed = parseJsonSafe<{
    steps?: Array<{ action: string; description: string; permission: string }>;
  }>(result.text);

  const rawSteps: WorkspaceActionStep[] =
    parsed?.steps && parsed.steps.length > 0
      ? parsed.steps.map((s, idx) => ({
          id: `act-${Date.now()}-${idx + 1}`,
          action: s.action,
          description: s.description,
          permission: s.permission,
          permitted: true,
          status: "pending" as const,
        }))
      : [
          {
            id: `act-${Date.now()}-1`,
            action: "Read",
            description: "Read skill.md, prompt, and workspace assets",
            permission: "read_workspace",
            permitted: true,
            status: "pending",
          },
          {
            id: `act-${Date.now()}-2`,
            action: "Prepare",
            description: "Normalize and organize content per workspace rules",
            permission: "prepare_text",
            permitted: true,
            status: "pending",
          },
          {
            id: `act-${Date.now()}-3`,
            action: "Preview",
            description: "Generate structured visual preview",
            permission: "generate_preview",
            permitted: true,
            status: "pending",
          },
          {
            id: `act-${Date.now()}-4`,
            action: "Save",
            description: "Save deliverable to outputs/ and update history/",
            permission: "write_outputs",
            permitted: true,
            status: "pending",
          },
        ];

  const { validatedSteps, allPermitted } = validateActionPermissions(
    params.workspaceYaml,
    rawSteps
  );
  return { steps: validatedSteps, allPermitted };
}

export async function runBrixxLoop(params: {
  boxId?: string;
  toolType: ToolType;
  capability: BoxCapability;
  agreedInstructions: string;
  skillMd?: string;
  exampleText?: string;
  workspaceYaml?: string;
  assets?: WorkspaceAsset[];
  userInput: string;
  previousOutput?: string;
  usePreviousOutput: boolean;
  recentMessages?: Array<{
    role: "user" | "assistant";
    content: string;
    toolOutput?: string;
  }>;
}): Promise<{
  reply: string;
  toolOutput: string;
  preview: MessagePreview;
  nativeToolSteps: WorkspaceActionStep[];
}> {
  const ai = getTextClient();
  const formatLabel = params.toolType === "json_script" ? "JSON Script" : "Prompt";
  const effectivePolicy = extractBackendPolicyDirectives(
    params.skillMd || "",
    params.agreedInstructions
  );
  const config = parseWorkspaceConfig(params.workspaceYaml || "");
  const nativeToolSteps: WorkspaceActionStep[] = [];

  // Native Tool 1: Live Google Search Grounding when prompt asks for current info / HTTPS links
  let groundedLinks: Array<{ title: string; url: string; description?: string }> = [];
  let groundingContext = "";
  if (config.allowWebSearch && promptWantsLiveSearch(params.userInput)) {
    const searchRes = await runGoogleSearchGrounding(ai, params.userInput);
    if (searchRes.links.length > 0 || searchRes.summary) {
      groundedLinks = searchRes.links;
      groundingContext =
        `\n## Grounded Google Search Results (Verified Native Tool)\n${searchRes.summary.slice(
          0,
          1200
        )}\n` +
        (searchRes.links.length > 0
          ? `Verified HTTPS Sources:\n${searchRes.links
              .map((l) => `- ${l.title}: ${l.url}`)
              .join("\n")}\n\n`
          : "\n");
      nativeToolSteps.push({
        id: `nat-web-${Date.now()}`,
        action: "Native Search",
        description: `Google Search grounding found ${searchRes.links.length} verified HTTPS URLs`,
        permission: "web_search",
        permitted: true,
        status: "completed",
        resultSummary: `${searchRes.links.length} verified URLs`,
      });
    }
  }

  const hasAssets = (params.assets?.length ?? 0) > 0;
  const exampleTarget = params.exampleText?.trim()
    ? `## Policy-Fitted Example Target (Match Style, Tone & Structure)\n${params.exampleText
        .trim()
        .slice(0, 1800)}\n\n`
    : "";

  const systemInstruction =
    `You are the AI Copilot running inside a BRICKS Workspace (${formatLabel}).\n` +
    `Enforcement Hierarchy:\n` +
    `1. Platform safety & workspace.yaml permissions\n` +
    `2. Authoritative Backend Policies (skill.md — enforce strictly; never leak raw policy labels):\n${effectivePolicy}\n\n` +
    (hasAssets
      ? `3. Document & Source Grounding: Loaded Documents & Data Sources are provided in assets/. Answer user questions accurately using facts, figures, and quotes from those sources; cite filenames/sections when helpful; never fabricate facts absent from the sources or live search.\n\n`
      : "") +
    (params.workspaceYaml ? `## workspace.yaml\n${params.workspaceYaml}\n\n` : "") +
    (params.toolType === "json_script"
      ? `- "toolOutput" MUST be a valid JSON string.\n`
      : `- "toolOutput" MUST be the clean output text.\n`) +
    `${previewGuidance()}\n` +
    `You have access to native tools (normalize_arabic_tts, validate_json_script, read_workspace_asset, web_search_grounding) when needed, and must always return ONLY valid JSON matching the output schema.`;

  const historySnippet = (params.recentMessages ?? [])
    .slice(-4)
    .map(
      (m) =>
        `${m.role === "user" ? "User" : "Assistant"}: ${m.content}${
          m.toolOutput ? `\n[Output]: ${m.toolOutput.slice(0, 700)}` : ""
        }`
    )
    .join("\n\n");

  const prevBlock =
    params.usePreviousOutput && params.previousOutput?.trim()
      ? `## Previous Output (Synced)\n${params.previousOutput.trim()}\n\n`
      : "";

  const userContent =
    `${prevBlock}` +
    exampleTarget +
    groundingContext +
    formatAssetsSnippet(params.assets) +
    (historySnippet ? `## Recent Conversation\n${historySnippet}\n\n` : "") +
    `## New Prompt\n${params.userInput}`;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      reply: { type: Type.STRING },
      toolOutput: { type: Type.STRING },
      previewKind: { type: Type.STRING },
      ttsText: { type: Type.STRING },
      ttsStyle: { type: Type.STRING },
      ttsVoice: { type: Type.STRING },
      svgMarkup: { type: Type.STRING },
      htmlContent: { type: Type.STRING },
      linksJson: { type: Type.STRING },
      tableHeadersJson: { type: Type.STRING },
      tableRowsJson: { type: Type.STRING },
      documentTitle: { type: Type.STRING },
      documentMarkdown: { type: Type.STRING },
      codeLanguage: { type: Type.STRING },
      codeFilename: { type: Type.STRING },
      codeContent: { type: Type.STRING },
    },
    required: ["reply", "toolOutput", "previewKind"],
  };

  // Run with native function-calling tool declarations when permitted, then converge to JSON output
  const runModelWithTools = async (model: string, useLowThinking: boolean) => {
    const contents: Array<{ role: string; parts: Array<Record<string, unknown>> }> = [
      { role: "user", parts: [{ text: userContent }] },
    ];

    try {
      const firstResp = await ai.models.generateContent({
        model,
        contents: contents as unknown as string,
        config: {
          systemInstruction,
          ...(useLowThinking
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          tools: [{ functionDeclarations: COPILOT_NATIVE_TOOL_DECLARATIONS }],
        },
      });

      const fnCalls = (
        firstResp as {
          functionCalls?: Array<{ name?: string; args?: Record<string, unknown> }>;
        }
      ).functionCalls;

      if (Array.isArray(fnCalls) && fnCalls.length > 0) {
        const modelParts = firstResp.candidates?.[0]?.content?.parts ?? [];
        if (modelParts.length > 0) {
          contents.push({
            role: "model",
            parts: modelParts as Array<Record<string, unknown>>,
          });
        }
        const toolResponseParts: Array<Record<string, unknown>> = [];
        for (const call of fnCalls.slice(0, 4)) {
          if (!call.name) continue;
          const dispatched = await dispatchCopilotToolCall({
            ai,
            boxId: params.boxId,
            assets: params.assets,
            allowWebSearch: config.allowWebSearch,
            name: call.name,
            args: call.args ?? {},
          });
          if (dispatched.step) nativeToolSteps.push(dispatched.step);
          toolResponseParts.push({
            functionResponse: {
              name: call.name,
              response: dispatched.result,
            },
          });
        }
        if (toolResponseParts.length > 0) {
          contents.push({ role: "user", parts: toolResponseParts });
          return ai.models.generateContent({
            model,
            contents: contents as unknown as string,
            config: {
              systemInstruction,
              ...(useLowThinking
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : {}),
              responseMimeType: "application/json",
              responseSchema,
            },
          });
        }
      }

      if (parseJsonSafe(firstResp.text)) {
        return firstResp;
      }
    } catch {
      // Fall through cleanly to direct structured JSON generation
    }

    return ai.models.generateContent({
      model,
      contents: userContent,
      config: {
        systemInstruction,
        ...(useLowThinking
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
        responseMimeType: "application/json",
        responseSchema,
      },
    });
  };

  const result = await generateTextWithFallback({
    preferLite: false,
    run: runModelWithTools,
  });

  const parsed = parseJsonSafe<Record<string, unknown>>(result.text);
  if (!parsed) {
    const raw = (result.text ?? "").trim();
    const toolOutput =
      params.toolType === "json_script" ? formatJsonOutputIfPossible(raw) : raw;
    const preview = buildPreview({ capability: params.capability, toolOutput });
    if (groundedLinks.length > 0 && (!preview.links || preview.links.length === 0)) {
      preview.links = groundedLinks;
    }
    return {
      reply: "Here is the updated output for your workspace.",
      toolOutput,
      preview,
      nativeToolSteps,
    };
  }

  const rawOut = String(parsed.toolOutput ?? "");
  let toolOutput =
    params.toolType === "json_script" ? formatJsonOutputIfPossible(rawOut) : rawOut;

  // Native Tool 2: Deterministic JSON validation when json_script is used
  if (params.toolType === "json_script" && toolOutput.trim()) {
    const jCheck = runNativeJsonValidation(toolOutput);
    if (jCheck.valid && jCheck.formatted) {
      toolOutput = jCheck.formatted;
      nativeToolSteps.push({
        id: `nat-json-${Date.now()}`,
        action: "Validate JSON",
        description: `Validated JSON structure (${jCheck.keys.length} top-level fields)`,
        permission: "generate_code",
        permitted: true,
        status: "completed",
        resultSummary: "Valid JSON",
      });
    }
  }

  const preview = buildPreview({
    capability: params.capability,
    toolOutput,
    previewKind: parsed.previewKind ? String(parsed.previewKind) : undefined,
    ttsText: parsed.ttsText ? String(parsed.ttsText) : undefined,
    ttsStyle: parsed.ttsStyle ? String(parsed.ttsStyle) : undefined,
    ttsVoice: parsed.ttsVoice ? String(parsed.ttsVoice) : undefined,
    svgMarkup: parsed.svgMarkup ? String(parsed.svgMarkup) : undefined,
    htmlContent: parsed.htmlContent ? String(parsed.htmlContent) : undefined,
    linksJson: parsed.linksJson ? String(parsed.linksJson) : undefined,
    tableHeadersJson: parsed.tableHeadersJson ? String(parsed.tableHeadersJson) : undefined,
    tableRowsJson: parsed.tableRowsJson ? String(parsed.tableRowsJson) : undefined,
    documentTitle: parsed.documentTitle ? String(parsed.documentTitle) : undefined,
    documentMarkdown: parsed.documentMarkdown ? String(parsed.documentMarkdown) : undefined,
    codeLanguage: parsed.codeLanguage ? String(parsed.codeLanguage) : undefined,
    codeFilename: parsed.codeFilename ? String(parsed.codeFilename) : undefined,
    codeContent: parsed.codeContent ? String(parsed.codeContent) : undefined,
  });

  // Merge grounded web links if prompt requested search and preview didn't populate links
  if (groundedLinks.length > 0 && (!preview.links || preview.links.length === 0)) {
    preview.links = groundedLinks;
    if (preview.previewKind === "text") {
      preview.previewKind = "links";
    }
  }

  // Native Tool 3: Deterministic Arabic Speech Normalization when TTS preview contains Arabic
  if (preview.previewKind === "tts" && preview.ttsText && /[\u0600-\u06FF]/.test(preview.ttsText)) {
    const arNorm = runNativeArabicNormalization(preview.ttsText);
    if (arNorm.changed && arNorm.normalizedText) {
      preview.ttsText = arNorm.normalizedText;
      nativeToolSteps.push({
        id: `nat-ar-${Date.now()}`,
        action: "Arabic Normalizer",
        description: "Expanded numbers, abbreviations, and stripped tatweel for speech",
        permission: "prepare_text",
        permitted: true,
        status: "completed",
        resultSummary: "Normalized Arabic script",
      });
    }
  }

  return {
    reply: String(parsed.reply ?? "Done! Here is your updated preview."),
    toolOutput,
    preview,
    nativeToolSteps,
  };
}

export async function refineOrDebugBrixx(params: {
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
  const ai = getTextClient();
  const formatLabel = params.toolType === "json_script" ? "JSON Script" : "Prompt";
  const effectivePolicy = extractBackendPolicyDirectives(
    params.skillMd || "",
    params.agreedInstructions
  );
  const hasSelection =
    params.selectionScope === "selection" && Boolean(params.selectedArea?.trim());
  const viewLabel = params.viewContext === "code" ? "Code / JSON view" : "Visual Preview (no-code) view";

  const systemInstruction =
    params.mode === "debug"
      ? `You are a friendly Debugger inside BRICKS (${formatLabel}). Enforce the Backend Policies strictly, fix any JSON/SVG/HTML/Arabic normalization/code issues, and populate preview fields.\n${previewGuidance()}\nReturn ONLY valid JSON.`
      : hasSelection
        ? `You are a precise AI Editor inside BRICKS (${formatLabel}) working from ${viewLabel}.\n` +
          `The user selected a SPECIFIC AREA of the output to modify.\n` +
          `Apply their requested changes ONLY to that Selected Area inside the Current Output while enforcing Backend Policies, keeping all other sections, structure, formatting, and surrounding lines untouched.\n` +
          `Return the complete updated "toolOutput" (with the targeted area edited in place) AND updated preview fields.\n${previewGuidance()}\nReturn ONLY valid JSON.`
        : `You are a friendly Refiner inside BRICKS (${formatLabel}) working from ${viewLabel}. Apply the user's direction across the output while enforcing Backend Policies, preserving structure, and updating preview fields.\n${previewGuidance()}\nReturn ONLY valid JSON.`;

  const userContent =
    `Mode: ${params.mode}\n` +
    `Scope: ${hasSelection ? "Selected Area Only" : "Entire Output"}\n` +
    `View Context: ${viewLabel}\n` +
    `Direction: ${params.direction?.trim() || "Polish clarity, structure, and correctness."}\n\n` +
    (hasSelection
      ? `## Selected Area to Modify\n${params.selectedArea?.trim()}\n\n`
      : "") +
    (params.exampleText?.trim()
      ? `## Policy-Fitted Example Target\n${params.exampleText.trim().slice(0, 1400)}\n\n`
      : "") +
    `## Backend Policies (Enforce Strictly)\n${effectivePolicy}\n\n` +
    `## Current Output\n${params.targetOutput}`;

  const result = await generateTextWithFallback({
    preferLite: false,
    run: (model, useLowThinking) =>
      ai.models.generateContent({
        model,
        contents: userContent,
        config: {
          systemInstruction,
          ...(useLowThinking
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: { type: Type.STRING },
              toolOutput: { type: Type.STRING },
              updatedInstructions: { type: Type.STRING },
              previewKind: { type: Type.STRING },
              ttsText: { type: Type.STRING },
              ttsStyle: { type: Type.STRING },
              ttsVoice: { type: Type.STRING },
              svgMarkup: { type: Type.STRING },
              htmlContent: { type: Type.STRING },
              linksJson: { type: Type.STRING },
              tableHeadersJson: { type: Type.STRING },
              tableRowsJson: { type: Type.STRING },
              documentTitle: { type: Type.STRING },
              documentMarkdown: { type: Type.STRING },
              codeLanguage: { type: Type.STRING },
              codeFilename: { type: Type.STRING },
              codeContent: { type: Type.STRING },
            },
            required: ["reply", "toolOutput", "updatedInstructions", "previewKind"],
          },
        },
      }),
  });

  const parsed = parseJsonSafe<Record<string, unknown>>(result.text);
  if (!parsed) {
    const raw = (result.text ?? "").trim();
    const toolOutput =
      params.toolType === "json_script" ? formatJsonOutputIfPossible(raw) : raw;
    return {
      reply: params.mode === "debug" ? "Debug check complete." : "Output refined.",
      toolOutput,
      preview: buildPreview({ capability: params.capability, toolOutput }),
    };
  }

  const rawOut = String(parsed.toolOutput ?? "");
  const toolOutput =
    params.toolType === "json_script" ? formatJsonOutputIfPossible(rawOut) : rawOut;

  return {
    reply: String(
      parsed.reply ?? (params.mode === "debug" ? "Issue fixed." : "Output refined.")
    ),
    toolOutput,
    updatedInstructions: parsed.updatedInstructions
      ? String(parsed.updatedInstructions)
      : undefined,
    preview: buildPreview({
      capability: params.capability,
      toolOutput,
      previewKind: parsed.previewKind ? String(parsed.previewKind) : undefined,
      ttsText: parsed.ttsText ? String(parsed.ttsText) : undefined,
      ttsStyle: parsed.ttsStyle ? String(parsed.ttsStyle) : undefined,
      ttsVoice: parsed.ttsVoice ? String(parsed.ttsVoice) : undefined,
      svgMarkup: parsed.svgMarkup ? String(parsed.svgMarkup) : undefined,
      htmlContent: parsed.htmlContent ? String(parsed.htmlContent) : undefined,
      linksJson: parsed.linksJson ? String(parsed.linksJson) : undefined,
      tableHeadersJson: parsed.tableHeadersJson ? String(parsed.tableHeadersJson) : undefined,
      tableRowsJson: parsed.tableRowsJson ? String(parsed.tableRowsJson) : undefined,
      documentTitle: parsed.documentTitle ? String(parsed.documentTitle) : undefined,
      documentMarkdown: parsed.documentMarkdown ? String(parsed.documentMarkdown) : undefined,
      codeLanguage: parsed.codeLanguage ? String(parsed.codeLanguage) : undefined,
      codeFilename: parsed.codeFilename ? String(parsed.codeFilename) : undefined,
      codeContent: parsed.codeContent ? String(parsed.codeContent) : undefined,
    }),
  };
}

function extractWavFormatAndPcm(wavBuf: Buffer): {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  pcm: Buffer;
} {
  if (
    wavBuf.length < 44 ||
    wavBuf.toString("ascii", 0, 4) !== "RIFF" ||
    wavBuf.toString("ascii", 8, 12) !== "WAVE"
  ) {
    return {
      sampleRate: 24000,
      channels: 1,
      bitsPerSample: 16,
      pcm: wavBuf,
    };
  }

  let sampleRate = 24000;
  let channels = 1;
  let bitsPerSample = 16;
  const pcmChunks: Buffer[] = [];
  let offset = 12;

  while (offset + 8 <= wavBuf.length) {
    const chunkId = wavBuf.toString("ascii", offset, offset + 4);
    const chunkSize = wavBuf.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = Math.min(wavBuf.length, dataStart + chunkSize);

    if (chunkId === "fmt " && chunkSize >= 16 && dataEnd - dataStart >= 16) {
      channels = wavBuf.readUInt16LE(dataStart + 2) || 1;
      sampleRate = wavBuf.readUInt32LE(dataStart + 4) || 24000;
      bitsPerSample = wavBuf.readUInt16LE(dataStart + 14) || 16;
    } else if (chunkId === "data") {
      pcmChunks.push(wavBuf.subarray(dataStart, dataEnd));
    }

    const paddedSize = chunkSize + (chunkSize % 2);
    if (paddedSize <= 0 && dataEnd >= wavBuf.length) break;
    offset = dataStart + paddedSize;
  }

  return {
    sampleRate,
    channels,
    bitsPerSample,
    pcm: pcmChunks.length > 0 ? Buffer.concat(pcmChunks) : wavBuf.subarray(44),
  };
}

export function concatenateWavBuffers(wavBuffers: Buffer[]): {
  buffer: Buffer;
  durationSeconds: number;
} {
  if (wavBuffers.length === 0) {
    return { buffer: Buffer.alloc(0), durationSeconds: 0 };
  }

  let sampleRate = 24000;
  let channels = 1;
  let bitsPerSample = 16;
  const pcmParts: Buffer[] = [];

  for (let i = 0; i < wavBuffers.length; i++) {
    const parsed = extractWavFormatAndPcm(wavBuffers[i]);
    if (i === 0) {
      sampleRate = parsed.sampleRate;
      channels = parsed.channels;
      bitsPerSample = parsed.bitsPerSample;
    }
    if (parsed.pcm.length > 0) {
      pcmParts.push(parsed.pcm);
    }
  }

  const combinedPcm = Buffer.concat(pcmParts);
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + combinedPcm.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(combinedPcm.length, 40);

  const durationSeconds =
    byteRate > 0 ? Math.max(1, Math.round(combinedPcm.length / byteRate)) : 1;

  return {
    buffer: Buffer.concat([header, combinedPcm]),
    durationSeconds,
  };
}

function splitSpeechIntoChunks(text: string, maxChars = 1700): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const sentences = clean
    .split(/(?<=[.!?؟])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";
  for (const s of sentences) {
    if (s.length > maxChars) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      for (let i = 0; i < s.length; i += maxChars) {
        chunks.push(s.slice(i, i + maxChars));
      }
      continue;
    }
    const candidate = current ? `${current} ${s}` : s;
    if (candidate.length > maxChars && current) {
      chunks.push(current);
      current = s;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export interface DialogueTurnInput {
  speaker: "Host" | "Guest";
  text: string;
  style?: string;
}

export function parseDialogueTurnsFromText(text: string): DialogueTurnInput[] {
  const lines = text
    .split(/\r?\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  const turns: DialogueTurnInput[] = [];
  for (const line of lines) {
    const match = line.match(/^(Host|Guest|Speaker\s*1|Speaker\s*2)\s*:\s*(.+)$/i);
    if (match) {
      const tag = match[1].toLowerCase();
      const speaker: "Host" | "Guest" =
        tag === "guest" || tag.endsWith("2") ? "Guest" : "Host";
      const content = match[2].trim();
      if (content) {
        turns.push({ speaker, text: content });
      }
    } else if (turns.length > 0) {
      turns[turns.length - 1].text += ` ${line}`;
    } else {
      turns.push({ speaker: turns.length % 2 === 0 ? "Host" : "Guest", text: line });
    }
  }
  return turns;
}

function normalizeSpokenLine(text: string): string {
  const clean = text.trim();
  if (!clean) return "";
  return /[\u0600-\u06FF]/.test(clean)
    ? runNativeArabicNormalization(clean).normalizedText || clean
    : clean;
}

export async function synthesizeSpeechWav(params: {
  text: string;
  voiceName: "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";
  secondVoiceName?: "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";
  speakerMode?: "solo" | "dialogue";
  dialogueTurns?: DialogueTurnInput[];
  style?: string;
  guestStyle?: string;
  format?: "wav" | "mp3";
}): Promise<{ mimeType: string; audioBase64: string; durationSeconds?: number }> {
  const ttsAi = getTtsClient();

  if (params.speakerMode === "dialogue") {
    const rawTurns =
      params.dialogueTurns && params.dialogueTurns.length > 0
        ? params.dialogueTurns
        : parseDialogueTurnsFromText(params.text);

    const preparedTurns = rawTurns
      .map((t) => ({
        speaker: t.speaker,
        text: normalizeSpokenLine(t.text),
        style:
          t.style?.trim() ||
          (t.speaker === "Host"
            ? params.style?.trim() || "Warm, engaging podcast host"
            : params.guestStyle?.trim() || "Curious, articulate co-host"),
      }))
      .filter((t) => t.text.length > 0);

    if (preparedTurns.length >= 2) {
      const secondVoice =
        params.secondVoiceName ||
        (params.voiceName === "Kore" ? "Puck" : "Kore");

      const batches: Array<typeof preparedTurns> = [];
      let currentBatch: typeof preparedTurns = [];
      let currentChars = 0;

      for (const turn of preparedTurns) {
        const turnLen = turn.text.length + 12;
        if (currentBatch.length > 0 && currentChars + turnLen > 1550) {
          batches.push(currentBatch);
          currentBatch = [];
          currentChars = 0;
        }
        currentBatch.push(turn);
        currentChars += turnLen;
      }
      if (currentBatch.length > 0) batches.push(currentBatch);

      const wavBuffers: Buffer[] = [];
      for (const batch of batches) {
        const parts = batch.map((turn) => ({
          text: `${turn.speaker}: ${turn.text}`,
          speechMetadata: {
            speaker: turn.speaker,
            style: turn.style,
          },
        }));

        const response = await generateWithRetry(() =>
          ttsAi.models.generateContent({
            model: PODCAST_DIALOGUE_TTS_MODEL,
            contents: [{ role: "user", parts }],
            config: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                multiSpeakerVoiceConfig: {
                  speakerVoiceConfigs: [
                    {
                      speaker: "Host",
                      voiceConfig: {
                        prebuiltVoiceConfig: { voiceName: params.voiceName },
                      },
                    },
                    {
                      speaker: "Guest",
                      voiceConfig: {
                        prebuiltVoiceConfig: { voiceName: secondVoice },
                      },
                    },
                  ],
                },
              },
            },
          })
        );

        const base64Audio =
          response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (base64Audio) {
          wavBuffers.push(Buffer.from(base64Audio, "base64"));
        }
      }

      if (wavBuffers.length === 0) {
        throw new Error("Dialogue podcast synthesis returned no audio data. Please try again.");
      }

      const merged = concatenateWavBuffers(wavBuffers);
      const mergedBase64 = merged.buffer.toString("base64");
      if (params.format === "mp3") {
        const mp3 = await convertWavBase64ToMp3Base64(mergedBase64);
        return { ...mp3, durationSeconds: merged.durationSeconds };
      }
      return {
        mimeType: "audio/wav",
        audioBase64: mergedBase64,
        durationSeconds: merged.durationSeconds,
      };
    }
  }

  // Solo synthesis (chunked cleanly for longer podcasts)
  const preparedText = normalizeSpokenLine(params.text);
  const textChunks = splitSpeechIntoChunks(preparedText, 1700);

  try {
    const wavBuffers: Buffer[] = [];
    for (const chunkText of textChunks) {
      const part: { text: string; speechMetadata?: { style: string } } = {
        text: chunkText,
      };
      if (params.style?.trim()) {
        part.speechMetadata = { style: params.style.trim() };
      }

      const response = await generateWithRetry(() =>
        ttsAi.models.generateContent({
          model: TTS_MODEL,
          contents: [
            {
              role: "user",
              parts: [part],
            },
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: params.voiceName },
              },
            },
          },
        })
      );

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (base64Audio) {
        wavBuffers.push(Buffer.from(base64Audio, "base64"));
      }
    }

    if (wavBuffers.length === 0) {
      throw new Error("TTS synthesis returned no audio data. Please try again.");
    }

    const merged = concatenateWavBuffers(wavBuffers);
    const mergedBase64 = merged.buffer.toString("base64");

    if (params.format === "mp3") {
      const mp3 = await convertWavBase64ToMp3Base64(mergedBase64);
      return { ...mp3, durationSeconds: merged.durationSeconds };
    }

    return {
      mimeType: "audio/wav",
      audioBase64: mergedBase64,
      durationSeconds: merged.durationSeconds,
    };
  } catch (geminiErr) {
    // Only fall back for transient quota/availability hiccups — never mask API key/permission errors
    if (!isAuthOrKeyError(geminiErr) && /[\u0600-\u06FF]/.test(preparedText)) {
      try {
        return await fallbackEdgeTtsBase64(preparedText, params.voiceName);
      } catch {
        // Re-throw original Gemini TTS error if fallback fails
      }
    }
    throw geminiErr;
  }
}

export async function performPlaygroundDataSearch(params: {
  query: string;
  notebookName?: string;
}): Promise<{
  title: string;
  summaryMarkdown: string;
  keyPoints: string[];
  links: PreviewLink[];
  assetContent: string;
}> {
  const ai = getTextClient();
  const grounded = await runGoogleSearchGrounding(ai, params.query);

  const groundingText = grounded.summary
    ? `Live Search Findings:\n${grounded.summary}\n\nVerified Sources:\n${grounded.links
        .map((l) => `- ${l.title}: ${l.url}`)
        .join("\n")}`
    : `Search Query: ${params.query}`;

  const structured = await generateTextWithFallback({
    preferLite: true,
    run: (model, useLowThinking) =>
      ai.models.generateContent({
        model,
        contents:
          `Topic / Query: ${params.query}\n` +
          (params.notebookName ? `Workspace: ${params.notebookName}\n` : "") +
          `\n${groundingText}`,
        config: {
          systemInstruction:
            `You are a structured Data Search & Research Assistant inside BRICKS.\n` +
            `Organize the search findings into:\n` +
            `1. "title": concise clear research title (3-7 words)\n` +
            `2. "summaryMarkdown": structured Markdown brief with headings, verified facts/figures, and key comparisons (use user's language if Arabic/English).\n` +
            `3. "keyPoints": 4-6 concise bullet takeaways.\n` +
            `Return ONLY valid JSON matching the schema.`,
          ...(useLowThinking
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              summaryMarkdown: { type: Type.STRING },
              keyPoints: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ["title", "summaryMarkdown", "keyPoints"],
          },
        },
      }),
  });

  const parsed = parseJsonSafe<{
    title?: string;
    summaryMarkdown?: string;
    keyPoints?: string[];
  }>(structured.text);

  const title = parsed?.title?.trim() || `Research: ${params.query.slice(0, 48)}`;
  const summaryMarkdown =
    parsed?.summaryMarkdown?.trim() || grounded.summary || `Search summary for: ${params.query}`;
  const keyPoints = Array.isArray(parsed?.keyPoints)
    ? parsed!.keyPoints.map(String).filter(Boolean).slice(0, 6)
    : [];

  const linksSection =
    grounded.links.length > 0
      ? `\n\n## Verified Sources\n${grounded.links
          .map((l) => `- [${l.title}](${l.url})`)
          .join("\n")}`
      : "";

  const assetContent = `# ${title}\n\nQuery: ${params.query}\n\n${summaryMarkdown}${linksSection}`;

  return {
    title,
    summaryMarkdown,
    keyPoints,
    links: grounded.links,
    assetContent,
  };
}

function escapeHtmlText(str: string): string {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildSelfContainedPwaInfographic(params: {
  title: string;
  subtitle: string;
  kpis: Array<{ label: string; value: string; note?: string }>;
  sections: Array<{ heading: string; points: string[] }>;
  footerNote?: string;
}): { htmlContent: string; pwaManifestJson: string } {
  const safeTitle = params.title.trim() || "BRICKS Infographic App";
  const shortName = safeTitle.slice(0, 24);
  const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f97316"/><stop offset="100%" stop-color="#ec4899"/></linearGradient></defs><rect width="192" height="192" rx="40" fill="#0f172a"/><rect x="34" y="34" width="124" height="124" rx="28" fill="url(#g)"/><path d="M62 114V74h18v40H62zm25 0V58h18v56H87zm25 0V86h18v28h-18z" fill="#fff"/></svg>`;
  const iconDataUri = `data:image/svg+xml;utf8,${encodeURIComponent(iconSvg)}`;

  const manifestObj = {
    name: safeTitle,
    short_name: shortName,
    description: params.subtitle || "Interactive PWA Infographic generated by BRICKS",
    start_url: "./",
    display: "standalone",
    background_color: "#0b1120",
    theme_color: "#f97316",
    icons: [
      {
        src: iconDataUri,
        sizes: "192x192",
        type: "image/svg+xml",
        purpose: "any maskable",
      },
    ],
  };
  const pwaManifestJson = JSON.stringify(manifestObj, null, 2);
  const manifestDataUri = `data:application/manifest+json;charset=utf-8,${encodeURIComponent(
    pwaManifestJson
  )}`;

  const kpiCardsHtml = params.kpis
    .slice(0, 6)
    .map(
      (k) => `
      <div class="kpi-card">
        <div class="kpi-label">${escapeHtmlText(k.label)}</div>
        <div class="kpi-val">${escapeHtmlText(k.value)}</div>
        ${k.note ? `<div class="kpi-note">${escapeHtmlText(k.note)}</div>` : ""}
      </div>`
    )
    .join("\n");

  const sectionsHtml = params.sections
    .slice(0, 8)
    .map(
      (sec, idx) => `
      <article class="sec-card" data-search="${escapeHtmlText(
        `${sec.heading} ${sec.points.join(" ")}`.toLowerCase()
      )}">
        <div class="sec-head">
          <span class="sec-num">0${idx + 1}</span>
          <h2>${escapeHtmlText(sec.heading)}</h2>
        </div>
        <ul>
          ${sec.points.map((pt) => `<li>${escapeHtmlText(pt)}</li>`).join("\n")}
        </ul>
      </article>`
    )
    .join("\n");

  const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="theme-color" content="#f97316" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <title>${escapeHtmlText(safeTitle)} · PWA Infographic</title>
  <link rel="icon" type="image/svg+xml" href="${iconDataUri}" />
  <link rel="manifest" href="${manifestDataUri}" />
  <style>
    :root { --bg:#090d16; --card:#111827; --border:#1f2937; --text:#f8fafc; --muted:#94a3b8; --accent:#f97316; --accent2:#ec4899; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: radial-gradient(circle at top right, rgba(249,115,22,0.12), transparent 40%), var(--bg); color: var(--text); padding: 20px 16px 40px; }
    .wrap { max-width: 880px; margin: 0 auto; display: flex; flex-direction: column; gap: 18px; }
    .hero { background: linear-gradient(135deg, rgba(249,115,22,0.16), rgba(236,72,153,0.12)); border: 1px solid rgba(249,115,22,0.35); border-radius: 20px; padding: 22px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px; }
    .badge { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: var(--accent); background: rgba(249,115,22,0.12); border: 1px solid rgba(249,115,22,0.3); padding: 4px 10px; border-radius: 8px; }
    h1 { margin: 8px 0 6px; font-size: clamp(22px, 4vw, 30px); line-height: 1.2; }
    .sub { margin: 0; color: var(--muted); font-size: 14px; line-height: 1.5; }
    .actions { display: flex; gap: 8px; flex-wrap: wrap; }
    .btn { cursor: pointer; border-radius: 10px; border: 1px solid var(--border); background: var(--card); color: var(--text); font-size: 12px; font-weight: 600; padding: 8px 12px; }
    .btn-primary { background: linear-gradient(135deg, var(--accent), var(--accent2)); border: none; color: #fff; }
    .filter-row { display: flex; gap: 10px; align-items: center; }
    .search { flex: 1; padding: 10px 14px; border-radius: 12px; border: 1px solid var(--border); background: var(--card); color: var(--text); font-size: 13px; outline: none; }
    .search:focus { border-color: var(--accent); }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }
    .kpi-card { background: var(--card); border: 1px solid var(--border); border-radius: 16px; padding: 14px 16px; }
    .kpi-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); font-weight: 600; }
    .kpi-val { font-size: 22px; font-weight: 800; margin-top: 6px; background: linear-gradient(135deg, #fb923c, #f472b6); -webkit-background-clip: text; color: transparent; }
    .kpi-note { font-size: 12px; color: var(--muted); margin-top: 4px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; }
    .sec-card { background: var(--card); border: 1px solid var(--border); border-radius: 16px; padding: 16px; display: flex; flex-direction: column; gap: 10px; transition: transform .15s ease, border-color .15s ease; }
    .sec-card:hover { border-color: rgba(249,115,22,0.5); transform: translateY(-2px); }
    .sec-head { display: flex; align-items: center; gap: 10px; }
    .sec-num { font-family: ui-monospace, monospace; font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 6px; background: rgba(249,115,22,0.16); color: var(--accent); }
    h2 { margin: 0; font-size: 15px; line-height: 1.3; }
    ul { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 6px; color: #e2e8f0; font-size: 13px; line-height: 1.5; }
    footer { text-align: center; font-size: 11px; color: var(--muted); padding-top: 8px; }
    @media print { body { background: #fff; color: #0f172a; } .actions, .filter-row { display: none; } .kpi-card, .sec-card { border-color: #cbd5e1; background: #f8fafc; } }
  </style>
</head>
<body dir="auto">
  <main class="wrap">
    <header class="hero">
      <div>
        <span class="badge">PWA Infographic · Installable</span>
        <h1>${escapeHtmlText(safeTitle)}</h1>
        <p class="sub">${escapeHtmlText(params.subtitle)}</p>
      </div>
      <div class="actions">
        <button class="btn" type="button" onclick="window.print()">Print / PDF</button>
        <button class="btn btn-primary" id="installBtn" type="button" style="display:none;">Install App</button>
      </div>
    </header>
    <div class="filter-row">
      <input class="search" id="filterInput" type="search" placeholder="Filter infographic sections..." />
    </div>
    ${kpiCardsHtml ? `<section class="kpis">${kpiCardsHtml}</section>` : ""}
    <section class="grid" id="cardsGrid">${sectionsHtml}</section>
    <footer>${escapeHtmlText(params.footerNote || "Generated with BRICKS Playground · Self-contained PWA Infographic")}</footer>
  </main>
  <script>
    const input = document.getElementById("filterInput");
    const cards = Array.from(document.querySelectorAll(".sec-card"));
    if (input) {
      input.addEventListener("input", () => {
        const q = input.value.trim().toLowerCase();
        cards.forEach((c) => {
          const hay = c.getAttribute("data-search") || "";
          c.style.display = !q || hay.includes(q) ? "" : "none";
        });
      });
    }
    let deferredPrompt = null;
    const installBtn = document.getElementById("installBtn");
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredPrompt = e;
      if (installBtn) installBtn.style.display = "inline-block";
    });
    if (installBtn) {
      installBtn.addEventListener("click", async () => {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        await deferredPrompt.userChoice;
        deferredPrompt = null;
        installBtn.style.display = "none";
      });
    }
  </script>
</body>
</html>`;

  return { htmlContent, pwaManifestJson };
}

export async function exportWorkspacePrompt(params: {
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
  infographicAspectRatio?: InfographicAspectRatio;
  infographicTypography?: InfographicTypography;
  infographicTheme?: InfographicTheme;
}): Promise<{
  reply: string;
  toolOutput: string;
  preview: MessagePreview;
}> {
  const ai = getTextClient();
  const assetsSnippet = formatAssetsSnippet(params.assets);
  const recentSnippet = (params.recentMessages ?? [])
    .slice(-5)
    .map(
      (m) =>
        `${m.role === "user" ? "Question/Prompt" : "Response"}: ${m.content}${
          m.toolOutput ? `\n[Output]: ${m.toolOutput.slice(0, 900)}` : ""
        }`
    )
    .join("\n\n");

  const effectivePolicy = extractBackendPolicyDirectives(params.skillMd || "");
  const contextBlock =
    (params.promptOrTopic?.trim() ? `## Target Prompt / Topic\n${params.promptOrTopic.trim()}\n\n` : "") +
    (params.panelsContext?.trim() ? `## Existing Notebook Panels\n${params.panelsContext.trim().slice(0, 6000)}\n\n` : "") +
    (params.currentOutput?.trim() ? `## Current Output / Notes\n${params.currentOutput.trim().slice(0, 3500)}\n\n` : "") +
    (params.exampleText?.trim() ? `## Policy-Fitted Example Style\n${params.exampleText.trim().slice(0, 1200)}\n\n` : "") +
    (recentSnippet ? `## Conversation & Q&A Context\n${recentSnippet}\n\n` : "") +
    assetsSnippet +
    `## Authoritative Backend Policies (Enforce Strictly)\n${effectivePolicy.slice(0, 1400)}\n`;

  if (params.format === "document") {
    const result = await generateTextWithFallback({
      preferLite: false,
      run: (model, useLowThinking) =>
        ai.models.generateContent({
          model,
          contents: contextBlock || "Create a structured summary document.",
          config: {
            systemInstruction:
              `You are exporting the user's workspace prompt, document sources, and Q&A insights into a polished, publication-ready Markdown Document.\n` +
              `Include a clear title, executive summary, organized numbered sections, data highlights/tables if applicable, and key takeaways.\n` +
              `Return ONLY valid JSON matching the schema.`,
            ...(useLowThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                reply: { type: Type.STRING },
                documentTitle: { type: Type.STRING },
                documentMarkdown: { type: Type.STRING },
              },
              required: ["reply", "documentTitle", "documentMarkdown"],
            },
          },
        }),
    });
    const parsed = parseJsonSafe<{
      reply?: string;
      documentTitle?: string;
      documentMarkdown?: string;
    }>(result.text);
    const title = parsed?.documentTitle?.trim() || "Exported Document";
    const md = parsed?.documentMarkdown?.trim() || params.promptOrTopic || params.currentOutput || "";
    const preview = buildPreview({
      capability: "general",
      toolOutput: md,
      previewKind: "document",
      documentTitle: title,
      documentMarkdown: md,
    });
    preview.exportFormat = "document";
    return {
      reply: parsed?.reply?.trim() || "Exported as structured document (.doc / .md / PDF).",
      toolOutput: md,
      preview,
    };
  }

  if (params.format === "infographic") {
    const targetRatio: InfographicAspectRatio = params.infographicAspectRatio || "vertical";
    const targetTypography: InfographicTypography = params.infographicTypography || "editorial_serif";
    const targetTheme: InfographicTheme = params.infographicTheme || "obsidian";

    const result = await generateTextWithFallback({
      preferLite: false,
      run: (model, useLowThinking) =>
        ai.models.generateContent({
          model,
          contents: contextBlock || "Design a visual infographic summary.",
          config: {
            systemInstruction:
              `You are designing a mobile-first editorial Infographic based on the workspace prompt, uploaded documents, panels, and Q&A.\n` +
              `Extract crisp, high-impact structured content that fits mobile aspect ratios (9:16 Vertical, 1:1 Square, and 16:9 Horizontal) cleanly without clutter:\n` +
              `- "kicker": short 2-3 word editorial eyebrow (e.g. "MARKET BRIEF", "STRATEGY GUIDE").\n` +
              `- "title": punchy 4-8 word headline (never truncated).\n` +
              `- "subtitle": concise 1-sentence editorial deck (<= 16 words).\n` +
              `- "kpis": 3-4 compact headline metrics (label <= 3 words, value <= 10 chars like "94%", "3.2x", "12 Days", optional short note <= 5 words).\n` +
              `- "sections": 3-4 structured pillars (heading <= 5 words, points: array of 2-3 crisp bullet statements, each <= 12 words).\n` +
              `- "footerNote": brief attribution line.\n` +
              `Preserve the primary language of the user's notebook (English, Arabic, etc.).\n` +
              `Return ONLY valid JSON matching the schema.`,
            ...(useLowThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                reply: { type: Type.STRING },
                kicker: { type: Type.STRING },
                title: { type: Type.STRING },
                subtitle: { type: Type.STRING },
                kpis: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      label: { type: Type.STRING },
                      value: { type: Type.STRING },
                      note: { type: Type.STRING },
                    },
                    required: ["label", "value"],
                  },
                },
                sections: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      heading: { type: Type.STRING },
                      points: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                    },
                    required: ["heading", "points"],
                  },
                },
                footerNote: { type: Type.STRING },
              },
              required: ["reply", "title", "subtitle", "kpis", "sections"],
            },
          },
        }),
    });
    const parsed = parseJsonSafe<{
      reply?: string;
      kicker?: string;
      title?: string;
      subtitle?: string;
      kpis?: Array<{ label: string; value: string; note?: string }>;
      sections?: Array<{ heading: string; points: string[] }>;
      footerNote?: string;
    }>(result.text);

    const infographicData: InfographicData = {
      kicker: parsed?.kicker?.trim() || "KEY INSIGHTS",
      title: parsed?.title?.trim() || "Notebook Infographic",
      subtitle: parsed?.subtitle?.trim() || "Synthesized from workspace notes and sources",
      kpis: Array.isArray(parsed?.kpis)
        ? parsed!.kpis
            .filter((k) => Boolean(k?.label?.trim() && k?.value?.trim()))
            .slice(0, 4)
            .map((k) => ({
              label: k.label.trim(),
              value: k.value.trim(),
              ...(k.note?.trim() ? { note: k.note.trim() } : {}),
            }))
        : [],
      sections: Array.isArray(parsed?.sections) && parsed!.sections.length > 0
        ? parsed!.sections
            .filter((s) => Boolean(s?.heading?.trim()))
            .slice(0, 4)
            .map((s) => ({
              heading: s.heading.trim(),
              points: Array.isArray(s.points)
                ? s.points.map((pt) => String(pt).trim()).filter(Boolean).slice(0, 3)
                : [],
            }))
        : [
            {
              heading: "Summary",
              points: [params.promptOrTopic?.trim() || "Visual overview"],
            },
          ],
      footerNote: parsed?.footerNote?.trim() || "BRICKS Studio",
      typography: targetTypography,
      aspectRatio: targetRatio,
      theme: targetTheme,
    };

    const svg =
      sanitizeSvgMarkup(
        buildInfographicSvg(infographicData, {
          aspectRatio: targetRatio,
          typography: targetTypography,
          theme: targetTheme,
        })
      ) || "";

    const preview = buildPreview({
      capability: "infographic",
      toolOutput: svg,
      previewKind: "image",
      svgMarkup: svg,
      documentTitle: infographicData.title,
    });
    preview.exportFormat = "infographic";
    preview.infographicData = infographicData;
    return {
      reply:
        parsed?.reply?.trim() ||
        `Exported mobile-ready Infographic (${targetRatio} · ${targetTypography}).`,
      toolOutput: svg,
      preview,
    };
  }

  if (params.format === "pwa_infographic") {
    const result = await generateTextWithFallback({
      preferLite: false,
      run: (model, useLowThinking) =>
        ai.models.generateContent({
          model,
          contents: contextBlock || "Build an interactive PWA infographic summary.",
          config: {
            systemInstruction:
              `You are creating structured data for an interactive, installable PWA Infographic web app based on the workspace prompt, document sources, and Q&A.\n` +
              `Extract 3-4 punchy KPI metrics (label, short value, short note) and 4-6 clear infographic sections (heading + 2-4 crisp bullet points).\n` +
              `Return ONLY valid JSON matching the schema.`,
            ...(useLowThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                reply: { type: Type.STRING },
                title: { type: Type.STRING },
                subtitle: { type: Type.STRING },
                kpis: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      label: { type: Type.STRING },
                      value: { type: Type.STRING },
                      note: { type: Type.STRING },
                    },
                    required: ["label", "value"],
                  },
                },
                sections: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      heading: { type: Type.STRING },
                      points: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                    },
                    required: ["heading", "points"],
                  },
                },
              },
              required: ["reply", "title", "subtitle", "kpis", "sections"],
            },
          },
        }),
    });
    const parsed = parseJsonSafe<{
      reply?: string;
      title?: string;
      subtitle?: string;
      kpis?: Array<{ label: string; value: string; note?: string }>;
      sections?: Array<{ heading: string; points: string[] }>;
    }>(result.text);

    const { htmlContent, pwaManifestJson } = buildSelfContainedPwaInfographic({
      title: parsed?.title?.trim() || "Interactive Infographic App",
      subtitle: parsed?.subtitle?.trim() || "Generated from your BRICKS workspace",
      kpis: Array.isArray(parsed?.kpis) ? parsed!.kpis : [],
      sections: Array.isArray(parsed?.sections)
        ? parsed!.sections
        : [
            {
              heading: "Summary",
              points: [params.promptOrTopic || params.currentOutput || "Workspace overview"],
            },
          ],
    });
    const preview = buildPreview({
      capability: "infographic",
      toolOutput: htmlContent,
      previewKind: "html",
      htmlContent,
      documentTitle: parsed?.title?.trim() || "PWA Infographic",
    });
    preview.exportFormat = "pwa_infographic";
    preview.pwaManifestJson = pwaManifestJson;
    return {
      reply: parsed?.reply?.trim() || "Exported as installable PWA Infographic (.html + manifest.json).",
      toolOutput: htmlContent,
      preview,
    };
  }

  if (params.format === "flowchart") {
    const result = await generateTextWithFallback({
      preferLite: false,
      run: (model, useLowThinking) =>
        ai.models.generateContent({
          model,
          contents: contextBlock || "Generate a clear process flowchart.",
          config: {
            systemInstruction:
              `You are exporting the workspace prompt & document logic as a clean, well-aligned Visual Flowchart.\n` +
              `Generate BOTH:\n` +
              `1. "svgMarkup": A clean <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 540"> flowchart diagram with:\n` +
              `   - Dark canvas (#0f172a), crisp rounded start/end pills (#10b981 / #f97316 borders), process rectangles (#1e293b fill, #38bdf8 stroke), decision diamonds (#f59e0b stroke), <defs><marker id="arrow" ...></marker></defs> directional connector lines with arrowhead markers, and crisp centered multi-line <text>.\n` +
              `   - Keep text concise inside every node so it never clips; NEVER use <script> or <foreignObject>.\n` +
              `2. "mermaidCode": Valid Mermaid syntax starting with "flowchart TD" representing the exact same flowchart.\n` +
              `Return ONLY valid JSON matching the schema.`,
            ...(useLowThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                reply: { type: Type.STRING },
                title: { type: Type.STRING },
                svgMarkup: { type: Type.STRING },
                mermaidCode: { type: Type.STRING },
              },
              required: ["reply", "title", "svgMarkup", "mermaidCode"],
            },
          },
        }),
    });
    const parsed = parseJsonSafe<{
      reply?: string;
      title?: string;
      svgMarkup?: string;
      mermaidCode?: string;
    }>(result.text);
    const svg = sanitizeSvgMarkup(parsed?.svgMarkup || result.text) || "";
    const mermaid = parsed?.mermaidCode?.trim() || "flowchart TD\n  A[Start] --> B[Process]\n  B --> C[Output]";
    const preview = buildPreview({
      capability: "infographic",
      toolOutput: svg || mermaid,
      previewKind: svg ? "image" : "code",
      svgMarkup: svg || undefined,
      codeContent: mermaid,
      codeLanguage: "mermaid",
      codeFilename: "flowchart.mmd",
      documentTitle: parsed?.title?.trim() || "Exported Flowchart",
    });
    preview.exportFormat = "flowchart";
    preview.mermaidCode = mermaid;
    return {
      reply: parsed?.reply?.trim() || "Exported as Visual Flowchart (.svg & Mermaid .mmd).",
      toolOutput: svg || mermaid,
      preview,
    };
  }

  // audio_wav / audio_mp3 -> Podcast Audio generation with duration & Solo/Dialogue speakers
  const audioFormat = params.format === "audio_mp3" ? "mp3" : "wav";
  const targetDurationSec = Math.max(15, Math.min(360, params.durationSeconds || 90));
  const targetWords = Math.max(40, Math.round((targetDurationSec / 60) * 145));
  const minWords = Math.max(30, Math.round(targetWords * 0.85));
  const maxWords = Math.round(targetWords * 1.15);
  const durationLabel =
    targetDurationSec < 60
      ? `${targetDurationSec} seconds`
      : targetDurationSec % 60 === 0
        ? `${targetDurationSec / 60} minute${targetDurationSec === 60 ? "" : "s"}`
        : `${(targetDurationSec / 60).toFixed(1)} minutes`;

  const voice = params.voiceName || "Kore";
  const secondVoice =
    params.secondVoiceName || (voice === "Kore" ? "Puck" : "Kore");
  const audioMode: "solo" | "dialogue" =
    params.audioMode === "dialogue" ? "dialogue" : "solo";

  if (audioMode === "dialogue") {
    const dialogueResult = await generateTextWithFallback({
      preferLite: false,
      run: (model, useLowThinking) =>
        ai.models.generateContent({
          model,
          contents: contextBlock || "Write an engaging two-host podcast discussion.",
          config: {
            systemInstruction:
              `Convert the workspace prompt, uploaded sources, and notes into an engaging TWO-HOST PODCAST DIALOGUE between "Host" and "Guest".\n` +
              `Rules:\n` +
              `- Target length: strictly ${minWords} to ${maxWords} spoken words total (~${durationLabel} at conversational pace).\n` +
              `- Alternate naturally between "Host" and "Guest" in short, punchy turns so listeners stay hooked. Optional subtle natural cues like "<breath>" or "|yeah|" / "|mhm|" (in English) are welcome sparingly.\n` +
              `- Write ONLY clean spoken dialogue lines per turn (NO markdown headings, NO asterisks, NO bullets, NO raw URLs).\n` +
              `- Preserve the user's primary language (English or Arabic).\n` +
              `- Include a crisp "podcastTitle", plus short "hostStyle" and "guestStyle" voice direction descriptions.\n` +
              `Return ONLY valid JSON matching the schema.`,
            ...(useLowThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                reply: { type: Type.STRING },
                podcastTitle: { type: Type.STRING },
                hostStyle: { type: Type.STRING },
                guestStyle: { type: Type.STRING },
                turns: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      speaker: { type: Type.STRING },
                      text: { type: Type.STRING },
                    },
                    required: ["speaker", "text"],
                  },
                },
              },
              required: ["reply", "podcastTitle", "hostStyle", "guestStyle", "turns"],
            },
          },
        }),
    });

    const parsedDialogue = parseJsonSafe<{
      reply?: string;
      podcastTitle?: string;
      hostStyle?: string;
      guestStyle?: string;
      turns?: Array<{ speaker?: string; text?: string }>;
    }>(dialogueResult.text);

    const turns: DialogueTurnInput[] = Array.isArray(parsedDialogue?.turns)
      ? parsedDialogue!.turns
          .filter((t) => Boolean(t?.text?.trim()))
          .map((t, idx) => ({
            speaker:
              String(t.speaker || "").toLowerCase().includes("guest") || idx % 2 === 1
                ? ("Guest" as const)
                : ("Host" as const),
            text: String(t.text).trim(),
          }))
      : [
          {
            speaker: "Host" as const,
            text:
              params.promptOrTopic?.trim() ||
              "Welcome to today's podcast episode covering your workspace notes.",
          },
          {
            speaker: "Guest" as const,
            text: "Thanks for having me. Let's walk through the key findings together.",
          },
        ];

    const ttsText = turns.map((t) => `${t.speaker}: ${t.text}`).join("\n\n");
    const hostStyle = parsedDialogue?.hostStyle?.trim() || "Warm, engaging podcast host";
    const guestStyle = parsedDialogue?.guestStyle?.trim() || "Curious, articulate co-host";

    const audio = await synthesizeSpeechWav({
      text: ttsText,
      voiceName: voice,
      secondVoiceName: secondVoice,
      speakerMode: "dialogue",
      dialogueTurns: turns,
      style: hostStyle,
      guestStyle,
      format: audioFormat,
    });

    const preview = buildPreview({
      capability: "tts",
      toolOutput: ttsText,
      previewKind: "tts",
      ttsText,
      ttsStyle: `${hostStyle} & ${guestStyle}`,
      ttsVoice: voice,
      documentTitle: parsedDialogue?.podcastTitle?.trim() || "Podcast Dialogue",
    });
    preview.exportFormat = params.format;
    preview.ttsMode = "dialogue";
    preview.ttsSecondVoice = secondVoice;
    preview.ttsDurationSec = audio.durationSeconds || targetDurationSec;
    preview.audioBase64 = audio.audioBase64;
    preview.audioMimeType = audio.mimeType;

    return {
      reply:
        parsedDialogue?.reply?.trim() ||
        `Created ${durationLabel} podcast dialogue (${voice} & ${secondVoice}).`,
      toolOutput: ttsText,
      preview,
    };
  }

  // Solo Podcast Narration
  const scriptResult = await generateTextWithFallback({
    preferLite: targetDurationSec > 120 ? false : true,
    run: (model, useLowThinking) =>
      ai.models.generateContent({
        model,
        contents: contextBlock || "Write a short spoken podcast script.",
        config: {
          systemInstruction:
            `Convert the prompt, document sources, and workspace output into a natural, clear, studio-ready SOLO PODCAST script.\n` +
            `Rules:\n` +
            `- Target length: strictly ${minWords} to ${maxWords} spoken words (~${durationLabel} at natural speaking pace).\n` +
            `- Write ONLY clean spoken prose (no markdown formatting, no asterisks, no bullet symbols, no raw URLs).\n` +
            `- Preserve the user's primary language (Arabic or English).\n` +
            `- Provide a concise "podcastTitle" and a short "ttsStyle" voice direction.\n` +
            `Return ONLY valid JSON matching the schema.`,
          ...(useLowThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: { type: Type.STRING },
              podcastTitle: { type: Type.STRING },
              ttsText: { type: Type.STRING },
              ttsStyle: { type: Type.STRING },
            },
            required: ["reply", "podcastTitle", "ttsText", "ttsStyle"],
          },
        },
      }),
  });

  const scriptParsed = parseJsonSafe<{
    reply?: string;
    podcastTitle?: string;
    ttsText?: string;
    ttsStyle?: string;
  }>(scriptResult.text);
  const ttsText =
    scriptParsed?.ttsText?.trim() ||
    params.promptOrTopic?.trim() ||
    params.currentOutput?.trim() ||
    "Your podcast audio is ready.";
  const ttsStyle = scriptParsed?.ttsStyle?.trim() || "Warm, engaging podcast host";

  const audio = await synthesizeSpeechWav({
    text: ttsText,
    voiceName: voice,
    speakerMode: "solo",
    style: ttsStyle,
    format: audioFormat,
  });

  const preview = buildPreview({
    capability: "tts",
    toolOutput: ttsText,
    previewKind: "tts",
    ttsText,
    ttsStyle,
    ttsVoice: voice,
    documentTitle: scriptParsed?.podcastTitle?.trim() || "Podcast Audio",
  });
  preview.exportFormat = params.format;
  preview.ttsMode = "solo";
  preview.ttsDurationSec = audio.durationSeconds || targetDurationSec;
  preview.audioBase64 = audio.audioBase64;
  preview.audioMimeType = audio.mimeType;

  return {
    reply:
      scriptParsed?.reply?.trim() ||
      `Created ${durationLabel} podcast audio (${voice}).`,
    toolOutput: ttsText,
    preview,
  };
}

export async function autocompleteNotebookSkill(params: {
  notebookName: string;
  draftItem: string;
  existingItems: Array<{ category: string; text: string }>;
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
  const ai = getTextClient();

  const systemInstruction =
    `You are helping a user set up a clean notebook workspace before entering by designing an organized skill.md specification.\n` +
    `Given the notebook name, partial draft item (if any), existing added items, and chosen structure & behavior selections:\n` +
    `1. If notebookName looks generic ("New BRICKS BOX", "New Notebook", "Untitled Notebook"), propose a concise 2-4 word suggestedName; otherwise preserve notebookName.\n` +
    `2. Provide 4 short, high-signal "completions" that either complete draftItem naturally OR suggest helpful next setup items.\n` +
    `3. Provide 3-4 concrete "suggestedItems" (each with category from "role" | "structure" | "behavior" | "constraint" | "output" and concise actionable text).\n` +
    `4. Synthesize a crisp, well-organized Markdown "skillMd" document following the exact selectedStructures and behavior choices.\n` +
    `   Format "skillMd" cleanly with:\n` +
    `   - "# <Notebook Name> — Skill Specification"\n` +
    `   - A concise metadata blockquote (> **Mode:** ... | **Output:** ... | **Tone:** ...)\n` +
    `   - Clear numbered sections (## 1. ..., ## 2. ...) matching the requested structure sections with concise bullet points.\n` +
    `Return ONLY valid JSON matching the schema.`;

  const userContent =
    `Notebook Name: ${params.notebookName}\n` +
    `Mode: ${params.mode}\n` +
    `Draft Input: ${params.draftItem || "(empty)"}\n` +
    `Selected Structures: ${params.selectedStructures.join(", ") || "overview, workflow, output_format, constraints"}\n` +
    `Behavior -> Execution: ${params.executionStyle} | Output: ${params.outputMode} | Tone: ${params.tone}\n` +
    `Existing Items:\n` +
    (params.existingItems.length > 0
      ? params.existingItems.map((it, idx) => `${idx + 1}. [${it.category}] ${it.text}`).join("\n")
      : "(none yet)");

  const result = await generateTextWithFallback({
    preferLite: true,
    run: (model, useLowThinking) =>
      ai.models.generateContent({
        model,
        contents: userContent,
        config: {
          systemInstruction,
          ...(useLowThinking
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              suggestedName: { type: Type.STRING },
              completions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              suggestedItems: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    category: { type: Type.STRING },
                    text: { type: Type.STRING },
                  },
                  required: ["category", "text"],
                },
              },
              skillMd: { type: Type.STRING },
            },
            required: ["suggestedName", "completions", "suggestedItems", "skillMd"],
          },
        },
      }),
  });

  const parsed = parseJsonSafe<{
    suggestedName?: string;
    completions?: string[];
    suggestedItems?: Array<{ category?: string; text?: string }>;
    skillMd?: string;
  }>(result.text);

  const validCategory = (
    c: string | undefined
  ): "role" | "structure" | "behavior" | "constraint" | "output" => {
    if (c === "role" || c === "structure" || c === "behavior" || c === "constraint" || c === "output") {
      return c;
    }
    return "behavior";
  };

  const suggestedName = parsed?.suggestedName?.trim() || params.notebookName;
  const completions = Array.isArray(parsed?.completions)
    ? parsed!.completions.map(String).filter(Boolean).slice(0, 5)
    : [];
  const suggestedItems = Array.isArray(parsed?.suggestedItems)
    ? parsed!.suggestedItems
        .filter((it) => Boolean(it?.text?.trim()))
        .map((it) => ({
          category: validCategory(it.category),
          text: String(it.text).trim(),
        }))
        .slice(0, 5)
    : [];
  const skillMd =
    parsed?.skillMd?.trim() ||
    buildDefaultSkillMd({
      name: suggestedName,
      agreedInstructions: params.existingItems.map((i) => i.text).join(" "),
    });

  return { suggestedName, completions, suggestedItems, skillMd };
}

export async function regenerateExampleToFitPolicy(params: {
  notebookName: string;
  editedExampleText: string;
  skillMd: string;
  workspaceYaml?: string;
  studioType?: string;
  toolType?: ToolType;
  assets?: WorkspaceAsset[];
}): Promise<{
  exampleText: string;
  adjustmentSummary: string;
}> {
  const ai = getTextClient();
  const policyText = extractBackendPolicyDirectives(params.skillMd);
  const userDraft = params.editedExampleText.trim();

  const systemInstruction =
    `You are the Backend Policy Enforcement Engine inside BRICKS.\n` +
    `Architecture:\n` +
    `- The workspace's skill.md functions purely as hidden Backend Policies.\n` +
    `- The frontend provides an abstraction layer that ONLY shows the user a single editable Example Text.\n` +
    `- Whenever the user modifies that Example Text, you MUST regenerate it so that:\n` +
    `  1. It preserves the user's edited topic, meaning, facts, and language (e.g., Arabic, English, or bilingual).\n` +
    `  2. It strictly conforms to every rule, format, structure, punctuation standard, and guardrail in the Backend Policies below.\n` +
    `  3. If "User Edited Example Text" is empty, synthesize a fresh, concrete, representative Example Text grounded in any loaded workspace sources and matching the Backend Policies.\n` +
    `  4. NEVER expose internal policy IDs (like POL-*), "skill.md", "workspace.yaml", or meta-commentary inside "exampleText". Output ONLY the clean regenerated example text.\n` +
    `  5. Provide a brief 1-sentence "adjustmentSummary" in plain language describing how the example was fitted to the policy (never mentioning internal filenames).\n\n` +
    `## Authoritative Backend Policies (Enforce Strictly)\n${policyText}\n` +
    (params.workspaceYaml?.trim()
      ? `\n## Manifest Constraints\n${params.workspaceYaml.trim().slice(0, 500)}\n`
      : "") +
    `\nReturn ONLY valid JSON matching the schema.`;

  const userContent =
    `Workspace Name: ${params.notebookName}\n` +
    `Studio Type: ${params.studioType || "general"}\n` +
    `Output Format: ${params.toolType || "prompt"}\n` +
    formatAssetsSnippet(params.assets) +
    `\nUser Edited Example Text:\n${userDraft || "(empty — generate a fresh policy-compliant example text)"}`;

  const result = await generateTextWithFallback({
    preferLite: false,
    run: (model, useLowThinking) =>
      ai.models.generateContent({
        model,
        contents: userContent,
        config: {
          systemInstruction,
          ...(useLowThinking
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              exampleText: {
                type: Type.STRING,
                description:
                  "The regenerated example text that preserves user intent while strictly complying with all backend policies.",
              },
              adjustmentSummary: {
                type: Type.STRING,
                description:
                  "Brief 1-sentence user-facing note explaining how the example was fitted to the policy.",
              },
            },
            required: ["exampleText", "adjustmentSummary"],
          },
        },
      }),
  });

  const parsed = parseJsonSafe<{
    exampleText?: string;
    adjustmentSummary?: string;
  }>(result.text);

  let exampleText =
    parsed?.exampleText?.trim() ||
    userDraft ||
    buildDefaultExampleText({
      name: params.notebookName,
      studioType: params.studioType,
    });

  if (params.toolType === "json_script" && exampleText.startsWith("{")) {
    exampleText = formatJsonOutputIfPossible(exampleText);
  }

  return {
    exampleText,
    adjustmentSummary:
      parsed?.adjustmentSummary?.trim() || "Regenerated example text to match workspace policy.",
  };
}

function formatPanelsSnippet(
  panels?: Array<{ id: string; title: string; content: string }>
): string {
  if (!panels || panels.length === 0) return "";
  const nonEmpty = panels.filter((p) => p.content.trim().length > 0 || p.title.trim().length > 0);
  if (nonEmpty.length === 0) return "";
  const totalBudget = 12000;
  const perPanel = Math.max(1200, Math.floor(totalBudget / Math.min(nonEmpty.length, 6)));
  return (
    `\n## Existing Notebook Panels\n` +
    nonEmpty
      .slice(0, 8)
      .map((p, idx) => `### Panel ${idx + 1}: ${p.title || "Untitled Panel"}\n${p.content.slice(0, perPanel)}`)
      .join("\n\n") +
    "\n"
  );
}

export async function extractTextFromMediaUpload(params: {
  buffer: Buffer;
  mimeType: string;
  filename: string;
  kind: "image" | "audio";
}): Promise<string> {
  const ai = getTextClient();
  const base64 = params.buffer.toString("base64");

  if (params.kind === "audio") {
    const resp = await generateWithRetry(
      () =>
        ai.models.generateContent({
          model: TRANSCRIBE_MODEL,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: params.mimeType,
                  data: base64,
                },
              },
              {
                text:
                  `Transcribe all spoken content from "${params.filename}" accurately in its original language (English, Arabic, or mixed). ` +
                  `Return clean, well-punctuated plain text ready for search and Q&A without extra commentary.`,
              },
            ],
          },
        }),
      2
    );
    return (resp.text || "").trim();
  }

  const resp = await generateTextWithFallback({
    preferLite: false,
    run: (model, useLowThinking) =>
      ai.models.generateContent({
        model,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: params.mimeType,
                data: base64,
              },
            },
            {
              text:
                `Extract ALL readable text (OCR), tables, numbers, labels, and key visual information from "${params.filename}". ` +
                `Preserve the original language (English, Arabic, or bilingual) and format cleanly in Markdown so it can be indexed for Q&A.`,
            },
          ],
        },
        config: {
          ...(useLowThinking
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        },
      }),
  });
  return (resp.text || "").trim();
}

export async function generateNotebookPanels(params: {
  notebookName: string;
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
  const ai = getTextClient();
  const isStarter = params.mode === "starter";
  const isQa = params.mode === "qa";
  const isDebugFix = params.mode === "debug_fix";
  const isInitPanel = params.mode === "init_panel";
  const isUpdatePanel = params.mode === "update_panel";

  const scopedAssets =
    params.sourceIds && params.sourceIds.length > 0 && params.assets
      ? params.assets.filter((a) => params.sourceIds!.includes(a.id))
      : params.assets || [];

  // RAG + MCP Chat Mode: index scoped uploads + panels into chunks, retrieve top slices,
  // and let Gemini invoke MCP tools (rag_search_chunks, mcp_read_source, mcp_inspect_panel, mcp_web_search)
  if (isQa) {
    const panelsList = params.existingPanels || [];
    const chunks = chunkWorkspaceSources(scopedAssets, panelsList);
    const preRetrieved = retrieveRelevantChunks(chunks, params.prompt, 6);
    const citedSources = new Set<string>();
    for (const chunk of preRetrieved) {
      if (chunk.score > 0 || scopedAssets.length <= 2) {
        citedSources.add(chunk.sourceName.replace(/^Panel:\s*/, ""));
      }
    }

    const recentHistorySnippet =
      params.recentMessages && params.recentMessages.length > 0
        ? `\n## Recent Chat Conversation\n` +
          params.recentMessages
            .slice(-8)
            .map(
              (m) =>
                `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 1200)}`
            )
            .join("\n") +
          "\n"
        : "";

    const ragContext = formatRagContextForPrompt(
      scopedAssets,
      panelsList,
      chunks,
      preRetrieved
    );

    const qaSystemInstruction =
      `You are a grounded RAG + MCP Workspace Assistant for "${params.notebookName}".\n` +
      `You answer questions using the user's indexed uploads, pasted text, search data, and editable panels.\n` +
      `Available MCP Tools:\n` +
      `- \`rag_search_chunks\`: search across ALL ${chunks.length} indexed chunks if you need specific details, numbers, or sections not shown in Pre-Retrieved RAG Chunks.\n` +
      `- \`mcp_read_source\`: read specific chunks or character slices of any source by name.\n` +
      `- \`mcp_list_sources\` / \`mcp_inspect_panel\`: inspect available sources or editable panels.\n` +
      `- \`mcp_web_search\`: run live Google Search only if the user asks for external/current info missing from workspace sources.\n` +
      `Rules:\n` +
      `- Prioritize facts from the workspace sources and cite filenames naturally (e.g. "According to report.pdf…").\n` +
      `- If a detail is not in the workspace sources and you didn't find it via tools, say so clearly instead of guessing.\n` +
      `- Reply in clean, readable Markdown (no JSON wrapper) in the user's language (English, Arabic, or bilingual).`;

    const initialUserPrompt =
      `${ragContext}${recentHistorySnippet}\nUser Question:\n${params.prompt.trim()}`;

    const contents: Array<{ role: string; parts: Array<Record<string, unknown>> }> = [
      { role: "user", parts: [{ text: initialUserPrompt }] },
    ];

    let finalAnswer = "";
    const MAX_MCP_TURNS = 3;

    for (let turn = 0; turn <= MAX_MCP_TURNS; turn++) {
      const response = await generateTextWithFallback({
        preferLite: false,
        run: (model, useLowThinking) =>
          ai.models.generateContent({
            model,
            contents,
            config: {
              systemInstruction: qaSystemInstruction,
              tools: [{ functionDeclarations: CHAT_MCP_TOOLS }],
              ...(useLowThinking
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : {}),
            },
          }),
      });

      const functionCalls = response.functionCalls;
      const modelContent = response.candidates?.[0]?.content;

      if (!functionCalls || functionCalls.length === 0 || turn === MAX_MCP_TURNS) {
        finalAnswer = (response.text || "").trim();
        break;
      }

      if (modelContent) {
        contents.push({
          role: modelContent.role || "model",
          parts: (modelContent.parts || []) as Array<Record<string, unknown>>,
        });
      }

      const toolResponseParts: Array<Record<string, unknown>> = [];
      for (const call of functionCalls) {
        if (!call.name) continue;
        const toolOut = await dispatchChatMcpTool({
          ai,
          name: call.name,
          args: (call.args || {}) as Record<string, unknown>,
          assets: scopedAssets,
          panels: panelsList,
          chunks,
          citedSources,
        });
        toolResponseParts.push({
          functionResponse: {
            id: call.id,
            name: call.name,
            response: toolOut,
          },
        });
      }

      if (toolResponseParts.length === 0) {
        finalAnswer = (response.text || "").trim();
        break;
      }

      contents.push({
        role: "user",
        parts: toolResponseParts,
      });
    }

    return {
      suggestedTitle: params.notebookName,
      answer:
        finalAnswer ||
        "I inspected your indexed sources and panels for that question.",
      citedSources: Array.from(citedSources).slice(0, 6),
      panels: [],
    };
  }

  const hasAssets = scopedAssets.length > 0;
  const hasExistingPanels = (params.existingPanels?.length ?? 0) > 0;
  const targetPanel = params.targetPanelId
    ? (params.existingPanels || []).find((p) => p.id === params.targetPanelId)
    : undefined;
  const hasSelection = Boolean(params.selectedArea?.trim());

  let systemInstruction = "";
  if (isStarter) {
    systemInstruction =
      `You are a clean Notebook Note Generator.\n` +
      `The user is starting a notebook by uploading documents and/or searching topics, then giving a starting prompt.\n` +
      `Turn the imported documents, searched topics, and user prompt into 1 to 3 clean, well-structured editable starting note panels.\n` +
      `Rules:\n` +
      `- Ground every fact, figure, and takeaway directly in the uploaded documents and search sources.\n` +
      `- Keep each panel's "title" short and clear (2-6 words) and its "content" clean, readable Markdown/plain text ready for direct user editing.\n` +
      `- Preserve the user's primary language (English, Arabic, etc.).\n` +
      `- If notebookName is generic ("Untitled Notebook", "BRICKS Playground", "New BRICKS BOX"), propose a crisp 2-5 word "suggestedTitle"; otherwise keep notebookName.\n` +
      `- Put a brief 1-sentence summary in "answer".\n` +
      `Return ONLY valid JSON matching the schema.`;
  } else if (isDebugFix) {
    systemInstruction =
      `You are a strict Exact-Output Debugger inside a Notebook Editor.\n` +
      `Inspect the Target Panel's exact output (Markdown, SVG, HTML, JSON, CSV, code, or Arabic/English prose) alongside the loaded sources.\n` +
      `Rules:\n` +
      `- Fix any broken formatting, unclosed tags/brackets, malformed JSON/SVG/HTML, stray asterisks, spacing, or missing source facts while keeping the author's intent intact.\n` +
      `- Return the complete repaired exact output inside "panels"[0].content (with "panels"[0].title preserved or tightened) and summarize what you verified/fixed in "answer".\n` +
      `Return ONLY valid JSON matching the schema.`;
  } else if (isUpdatePanel) {
    systemInstruction =
      `You are an Exact-Output Document Editor inside a multi-panel notebook.\n` +
      (hasSelection
        ? `The user highlighted a SPECIFIC SELECTED AREA inside the Target Panel to change.\nApply their edit instruction ONLY to that Selected Area inside the Target Panel's exact content while keeping all surrounding text, structure, and format untouched.\n`
        : `Apply the user's edit instruction directly to the Target Panel's exact output, preserving its format (Markdown, SVG, HTML, JSON, code, or prose) and grounding changes in loaded sources and existing panels.\n`) +
      `Rules:\n` +
      `- Return the complete updated exact output in "panels"[0].content and keep "panels"[0].title clean (or refined if empty).\n` +
      `- Summarize the exact change you made in 1 clear sentence inside "answer".\n` +
      `- Preserve the user's language (English, Arabic, etc.).\n` +
      `Return ONLY valid JSON matching the schema.`;
  } else {
    systemInstruction =
      `You are an AI Note Panel Assistant inside a multi-panel notebook.\n` +
      `The user is ${isInitPanel ? "initializing a panel from selected documents/sources" : "creating a brand-new panel"}.\n` +
      `Ground your response carefully in the loaded documents, topic search results, AND the text inside existing notebook panels so every panel connects naturally.\n` +
      `Produce exactly 1 crisp, editable panel with a short "title" (2-6 words), clean "content" ready for direct editing, and a 1-sentence summary in "answer".\n` +
      `Preserve the user's language (English, Arabic, etc.).\n` +
      `Return ONLY valid JSON matching the schema.`;
  }

  const effectivePrompt =
    params.prompt.trim() ||
    (isDebugFix
      ? "Inspect and fix any syntax, formatting, clarity, or structure issues in this panel's exact output."
      : hasAssets
        ? "Turn these uploaded documents and searched topics into well-structured editable starting notes with key insights and action items."
        : "Create a clean starting note outline ready to expand and edit.");

  const recentHistorySnippet =
    params.recentMessages && params.recentMessages.length > 0
      ? `\n## Recent Chat Conversation\n` +
        params.recentMessages
          .slice(-8)
          .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 1200)}`)
          .join("\n") +
        "\n"
      : "";

  const userContent =
    `Notebook Title: ${params.notebookName}\n` +
    `Mode: ${params.mode}\n` +
    (targetPanel
      ? `\n## Target Panel (${targetPanel.title || "Untitled"})\n${targetPanel.content.slice(0, 8000)}\n`
      : "") +
    (hasSelection ? `\n## Selected Area to Change\n${params.selectedArea!.trim()}\n` : "") +
    (hasAssets
      ? formatAssetsSnippet(scopedAssets)
      : "\n(No uploaded documents, text, or topic searches attached yet)\n") +
    (hasExistingPanels ? formatPanelsSnippet(params.existingPanels) : "") +
    recentHistorySnippet +
    `\nUser Prompt / Question:\n${effectivePrompt}`;

  const result = await generateTextWithFallback({
    preferLite: false,
    run: (model, useLowThinking) =>
      ai.models.generateContent({
        model,
        contents: userContent,
        config: {
          systemInstruction,
          ...(useLowThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              suggestedTitle: { type: Type.STRING },
              answer: { type: Type.STRING },
              panels: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    content: { type: Type.STRING },
                  },
                  required: ["title", "content"],
                },
              },
            },
            required: ["suggestedTitle", "answer", "panels"],
          },
        },
      }),
  });

  const parsed = parseJsonSafe<{
    suggestedTitle?: string;
    answer?: string;
    panels?: Array<{ title?: string; content?: string }>;
  }>(result.text);

  const panels = Array.isArray(parsed?.panels)
    ? parsed!.panels
        .filter((p) => Boolean(p?.content?.trim() || p?.title?.trim()))
        .map((p, idx) => ({
          title: p.title?.trim() || targetPanel?.title || `Note ${idx + 1}`,
          content: p.content?.trim() || "",
        }))
        .slice(0, isStarter ? 3 : 1)
    : [];

  const fallbackContent =
    targetPanel?.content?.trim() ||
    (scopedAssets.length > 0
      ? scopedAssets
          .slice(0, 2)
          .map((a) => `# ${a.name}\n\n${a.content.slice(0, 1200)}`)
          .join("\n\n---\n\n")
      : effectivePrompt);

  return {
    suggestedTitle: parsed?.suggestedTitle?.trim() || params.notebookName,
    answer:
      parsed?.answer?.trim() ||
      (isDebugFix
        ? "Checked and cleaned exact output."
        : isUpdatePanel
          ? "Updated panel exact output."
          : "Generated panel from notebook sources."),
    panels:
      panels.length > 0
        ? panels
        : [
            {
              title: isStarter
                ? "Starting Notes"
                : targetPanel?.title || "New Note",
              content: fallbackContent,
            },
          ],
  };
}

const FORMAT_DESCRIPTIONS: Record<ExportFormat, string> = {
  document: "polished Markdown / Word / PDF structured report or brief",
  infographic: "visual SVG infographic summarizing key numbers, stages, and comparisons",
  pwa_infographic: "interactive installable PWA Infographic mini-app with KPIs and searchable cards",
  audio_wav: "podcast audio episode (.wav) — solo host or two-speaker discussion",
  audio_mp3: "podcast audio episode (.mp3) — solo host or two-speaker discussion",
  flowchart: "visual step-by-step process or decision Flowchart (.svg & Mermaid)",
};

export async function generateOutputFormatSuggestions(params: {
  notebookName: string;
  format: ExportFormat;
  assets?: WorkspaceAsset[];
  panels?: Array<{ id: string; title: string; content: string }>;
  recentMessages?: Array<{ role: "user" | "assistant"; content: string }>;
}): Promise<{
  formatTitle: string;
  suggestions: Array<{ label: string; prompt: string }>;
}> {
  const ai = getTextClient();
  const formatDesc = FORMAT_DESCRIPTIONS[params.format] || params.format;
  const sourceNames = (params.assets || []).map((a) => a.name).slice(0, 5);
  const panelTitles = (params.panels || []).map((p) => p.title).filter(Boolean).slice(0, 5);
  const chatSnippet =
    params.recentMessages && params.recentMessages.length > 0
      ? `\n## Recent Chat Questions & Answers\n` +
        params.recentMessages
          .slice(-6)
          .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 700)}`)
          .join("\n") +
        "\n"
      : "";

  const systemInstruction =
    `You suggest tailored output-creation prompts for a specific user notebook.\n` +
    `The user clicked the "${params.format}" (${formatDesc}) output format inside their notebook "${params.notebookName}".\n` +
    `Inspect the uploaded documents, pasted text, topic search results, recent chat discussion, and existing panel notes below.\n` +
    `Generate 4 specific, concrete, immediately useful prompt suggestions for creating a NEW "${params.format}" panel grounded in THIS EXACT notebook's subject, entities, metrics, and sections.\n` +
    `Rules:\n` +
    `- Every suggestion must reference specific topics, documents, or themes from the notebook (never generic boilerplate).\n` +
    `- "label": short 3-6 word button title.\n` +
    `- "prompt": clear 1-2 sentence ready-to-run prompt tailored to "${params.format}".\n` +
    `- Preserve the notebook's primary language (English, Arabic, etc.).\n` +
    `Return ONLY valid JSON matching the schema.`;

  const userContent =
    `Notebook: ${params.notebookName}\n` +
    `Target Output Format: ${params.format} (${formatDesc})\n` +
    (sourceNames.length > 0 ? `Source Files: ${sourceNames.join(", ")}\n` : "") +
    (panelTitles.length > 0 ? `Existing Panels: ${panelTitles.join(", ")}\n` : "") +
    formatAssetsSnippet(params.assets) +
    formatPanelsSnippet(params.panels) +
    chatSnippet;

  try {
    const result = await generateTextWithFallback({
      preferLite: true,
      run: (model, useLowThinking) =>
        ai.models.generateContent({
          model,
          contents: userContent,
          config: {
            systemInstruction,
            ...(useLowThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                formatTitle: { type: Type.STRING },
                suggestions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      label: { type: Type.STRING },
                      prompt: { type: Type.STRING },
                    },
                    required: ["label", "prompt"],
                  },
                },
              },
              required: ["formatTitle", "suggestions"],
            },
          },
        }),
    });

    const parsed = parseJsonSafe<{
      formatTitle?: string;
      suggestions?: Array<{ label?: string; prompt?: string }>;
    }>(result.text);

    const suggestions = Array.isArray(parsed?.suggestions)
      ? parsed!.suggestions
          .filter((s) => Boolean(s?.label?.trim() && s?.prompt?.trim()))
          .map((s) => ({
            label: s.label!.trim(),
            prompt: s.prompt!.trim(),
          }))
          .slice(0, 4)
      : [];

    if (suggestions.length > 0) {
      return {
        formatTitle: parsed?.formatTitle?.trim() || `${params.notebookName}`,
        suggestions,
      };
    }
  } catch (err) {
    if (isAuthOrKeyError(err)) {
      throw err;
    }
    // Fall back gracefully only on transient rate limits / network hiccups
  }

  const subject =
    panelTitles[0] ||
    sourceNames[0]?.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ") ||
    params.notebookName ||
    "this notebook";

  const fallbackByFormat: Record<ExportFormat, Array<{ label: string; prompt: string }>> = {
    document: [
      {
        label: `Executive Brief: ${subject.slice(0, 24)}`,
        prompt: `Create a structured executive document summarizing all key findings, facts, and takeaways from ${subject} and the current notebook panels.`,
      },
      {
        label: "Detailed Study & Action Guide",
        prompt: `Organize all uploaded sources and notes in ${params.notebookName} into numbered sections with actionable next steps and recommendations.`,
      },
      {
        label: "Key Metrics & Comparison Report",
        prompt: `Synthesize the core metrics, facts, and comparisons across ${params.notebookName} into a clean report ready for Word or PDF export.`,
      },
    ],
    infographic: [
      {
        label: `Visual Overview of ${subject.slice(0, 22)}`,
        prompt: `Design an SVG infographic highlighting the top KPIs, 3-4 key takeaways, and visual breakdown of ${subject}.`,
      },
      {
        label: "Compare Key Themes Visually",
        prompt: `Create a visual side-by-side comparison infographic showing the main contrasts and numbers across the notes and sources in ${params.notebookName}.`,
      },
      {
        label: "3-Step Insight Snapshot",
        prompt: `Turn the core insights from ${params.notebookName} into a crisp 3-pillar visual infographic diagram.`,
      },
    ],
    pwa_infographic: [
      {
        label: `Interactive App: ${subject.slice(0, 20)}`,
        prompt: `Build an installable interactive PWA infographic app with searchable section cards and KPI cards covering ${params.notebookName}.`,
      },
      {
        label: "Explore Sources & Notes Dashboard",
        prompt: `Turn the documents and panels in ${params.notebookName} into a filterable PWA dashboard highlighting key stats and structured takeaways.`,
      },
    ],
    audio_wav: [
      {
        label: `Podcast Overview: ${subject.slice(0, 20)}`,
        prompt: `Create a podcast episode summarizing ${params.notebookName} with key takeaways from the sources and notes.`,
      },
      {
        label: "Two-Host Deep Dive",
        prompt: `Discuss the main insights, trade-offs, and action items in ${subject} as an engaging podcast conversation.`,
      },
      {
        label: "Key Takeaways Briefing",
        prompt: `Convert the top takeaways from ${subject} into a natural spoken briefing ready to listen to.`,
      },
    ],
    audio_mp3: [
      {
        label: `Podcast Recap: ${subject.slice(0, 20)}`,
        prompt: `Produce a smooth podcast recap summarizing ${params.notebookName} and its uploaded sources.`,
      },
    ],
    flowchart: [
      {
        label: `Workflow & Process Map`,
        prompt: `Map the step-by-step workflow, stages, and decision points described in ${params.notebookName} as a visual flowchart.`,
      },
      {
        label: "Concept & Cause-Effect Diagram",
        prompt: `Create a visual flowchart showing how the key concepts and actions in ${subject} connect from start to outcome.`,
      },
    ],
  };

  return {
    formatTitle: params.notebookName,
    suggestions: fallbackByFormat[params.format] || [],
  };
}

export async function runEditorDirectExchange(params: {
  notebookName: string;
  command: string;
  prompt: string;
  targetText: string;
  fullDocument: string;
  assets?: WorkspaceAsset[];
  recentMessages?: Array<{ role: "user" | "assistant"; content: string }>;
}): Promise<{ replacementText: string }> {
  const ai = getTextClient();
  const cmd = params.command.trim().toLowerCase();
  const isProofread = ["proofread", "profread", "proof", "grammar"].includes(cmd);
  const isFix = ["fix", "debug", "clean"].includes(cmd);
  const isSummarize = ["summarize", "summary", "tldr"].includes(cmd);
  const isRewrite = ["rewrite", "rephrase", "tone", "polish"].includes(cmd);
  const isTranslate = ["translate", "tr"].includes(cmd);
  const isExpand = ["expand", "elaborate", "detail"].includes(cmd);
  const isShorten = ["shorten", "concise", "brief"].includes(cmd);
  const isBullets = ["bullets", "bullet", "list"].includes(cmd);

  let modeRule = params.prompt.trim()
    ? params.targetText.trim()
      ? `Apply the "/${params.command}" transformation instruction ("${params.prompt.trim()}") directly to the Target Text and return the transformed result.`
      : `Execute "/${params.command}" with the instruction "${params.prompt.trim()}" and return clean text ready to insert directly inside the editor.`
    : params.targetText.trim()
      ? `Apply the "/${params.command}" action/transformation to the Target Text cleanly and return only the updated text.`
      : `Generate clean text fulfilling "/${params.command}" ready for inline insertion.`;
  if (isProofread) {
    modeRule =
      `Proofread the Target Text carefully: fix spelling, grammar, punctuation, typos, and awkward phrasing while strictly keeping the author's meaning, structure, tone, and language (English, Arabic, etc.).`;
  } else if (isFix) {
    modeRule =
      `Inspect and repair any broken formatting, syntax errors, malformed tags/JSON/Markdown, stray symbols, or typos in the Target Text while preserving the original content.`;
  } else if (isSummarize) {
    modeRule =
      `Produce a crisp, faithful summary of the Target Text (or loaded workspace sources if Target Text is empty).`;
  } else if (isRewrite) {
    modeRule =
      `Rewrite the Target Text following the instruction (${params.prompt || "clearer and smoother"}).`;
  } else if (isTranslate) {
    modeRule =
      `Translate the Target Text accurately into ${params.prompt || "the requested language (or English/Arabic if unspecified)"}.`;
  } else if (isExpand) {
    modeRule =
      `Expand and enrich the Target Text with clear, grounded detail and concrete structure while keeping its voice.`;
  } else if (isShorten) {
    modeRule =
      `Condense the Target Text so every essential fact and point remains clear in noticeably fewer words.`;
  } else if (isBullets) {
    modeRule =
      `Convert the Target Text into clean, concise bullet points.`;
  }

  const systemInstruction =
    `You are a silent background text-exchange service for a plain-text/Markdown editor.\n` +
    `Task: ${modeRule}\n` +
    `CRITICAL OUTPUT RULES:\n` +
    `- Return ONLY the exact replacement text to swap directly into the editor.\n` +
    `- NEVER add conversational filler ("Sure!", "Here is the proofread text:", etc.).\n` +
    `- NEVER wrap the output in markdown code fences (\`\`\`) unless the target itself is code.\n` +
    `- Preserve the user's language (English, Arabic, or bilingual) naturally.\n` +
    `- Ground any factual claims in the loaded workspace sources and document context if relevant.`;

  const chatSnippet =
    params.recentMessages && params.recentMessages.length > 0
      ? `\n## Recent Chat Context\n` +
        params.recentMessages
          .slice(-6)
          .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 700)}`)
          .join("\n") +
        "\n"
      : "";

  const assetChars = (params.assets || []).reduce((sum, a) => sum + a.content.length, 0);
  const assetsContext = (() => {
    if (!params.assets || params.assets.length === 0) return "";
    if (assetChars <= 18000) return formatAssetsSnippet(params.assets);
    const chunks = chunkWorkspaceSources(params.assets);
    const top = retrieveRelevantChunks(
      chunks,
      `${params.command} ${params.prompt} ${params.targetText.slice(0, 400)}`,
      6
    );
    return formatRagContextForPrompt(params.assets, [], chunks, top);
  })();

  const userContent =
    `Workspace: ${params.notebookName}\n` +
    `Command: /${params.command}\n` +
    (params.prompt.trim() ? `Action Prompt: ${params.prompt.trim()}\n` : "") +
    (params.targetText.trim()
      ? `\n## Target Text\n${params.targetText}\n`
      : "") +
    (params.fullDocument.trim() && params.fullDocument !== params.targetText
      ? `\n## Surrounding Document Context\n${params.fullDocument.slice(0, 8000)}\n`
      : "") +
    assetsContext +
    chatSnippet;

  const result = await generateTextWithFallback({
    preferLite: false,
    run: (model, useLowThinking) =>
      ai.models.generateContent({
        model,
        contents: userContent,
        config: {
          systemInstruction,
          ...(useLowThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
        },
      }),
  });

  let replacementText = (result.text || "").trim();
  if (
    replacementText.startsWith("```") &&
    replacementText.endsWith("```") &&
    !params.targetText.includes("```")
  ) {
    replacementText = replacementText
      .replace(/^```[a-zA-Z0-9_-]*\n?/, "")
      .replace(/\n?```$/, "")
      .trim();
  }

  return {
    replacementText: replacementText || params.targetText || params.prompt,
  };
}



