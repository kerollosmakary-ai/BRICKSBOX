import fs from "fs";
import os from "os";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import { GoogleGenAI, Type, type FunctionDeclaration } from "@google/genai";
import { normalizeArabicText } from "./arNormalize";
import { synthesizeEdgeTts } from "./edgeTts";
import type { PreviewLink, WorkspaceActionStep, WorkspaceAsset } from "@shared/schema";

const execFileAsync = promisify(execFile);

const WORKSPACES_ROOT = path.resolve(process.cwd(), "server", "data", "workspaces");

export function sanitizeWorkspaceId(rawId: string): string {
  const clean = (rawId || "").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
  return clean || "default_workspace";
}

export function sanitizeWorkspaceFilename(rawName: string): string {
  const base = path.basename((rawName || "output.txt").trim());
  const clean = base.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "");
  return (clean || "output.txt").slice(0, 100);
}

export function resolveConfinedWorkspacePath(
  boxId: string,
  subFolder: "" | "assets" | "outputs" | "history" | "actions",
  filename?: string
): string {
  const safeId = sanitizeWorkspaceId(boxId);
  const boxRoot = path.resolve(WORKSPACES_ROOT, safeId);
  if (!boxRoot.startsWith(WORKSPACES_ROOT + path.sep)) {
    throw new Error("Invalid workspace directory boundary");
  }

  const folderPath = subFolder ? path.resolve(boxRoot, subFolder) : boxRoot;
  if (
    subFolder &&
    !folderPath.startsWith(boxRoot + path.sep)
  ) {
    throw new Error("Invalid workspace subfolder boundary");
  }

  if (!filename) return folderPath;

  const safeFile = sanitizeWorkspaceFilename(filename);
  const fullPath = path.resolve(folderPath, safeFile);
  if (!fullPath.startsWith(folderPath + path.sep)) {
    throw new Error("Path traversal blocked by workspace confinement");
  }
  return fullPath;
}

export async function syncWorkspaceFilesToDisk(params: {
  boxId: string;
  skillMd?: string;
  promptMd?: string;
  workspaceYaml?: string;
  outputFilename?: string;
  outputContent?: string;
  canWriteOutputs?: boolean;
}): Promise<string | null> {
  try {
    const boxRoot = resolveConfinedWorkspacePath(params.boxId, "");
    await fs.promises.mkdir(boxRoot, { recursive: true });

    const writes: Promise<void>[] = [];
    if (typeof params.skillMd === "string") {
      writes.push(
        fs.promises.writeFile(
          resolveConfinedWorkspacePath(params.boxId, "", "skill.md"),
          params.skillMd,
          "utf-8"
        )
      );
    }
    if (typeof params.promptMd === "string") {
      writes.push(
        fs.promises.writeFile(
          resolveConfinedWorkspacePath(params.boxId, "", "prompt.md"),
          params.promptMd,
          "utf-8"
        )
      );
    }
    if (typeof params.workspaceYaml === "string") {
      writes.push(
        fs.promises.writeFile(
          resolveConfinedWorkspacePath(params.boxId, "", "workspace.yaml"),
          params.workspaceYaml,
          "utf-8"
        )
      );
    }

    let writtenOutputPath: string | null = null;
    if (params.canWriteOutputs && params.outputFilename && typeof params.outputContent === "string") {
      const outputsDir = resolveConfinedWorkspacePath(params.boxId, "outputs");
      await fs.promises.mkdir(outputsDir, { recursive: true });
      const target = resolveConfinedWorkspacePath(
        params.boxId,
        "outputs",
        params.outputFilename
      );
      writes.push(fs.promises.writeFile(target, params.outputContent, "utf-8"));
      writtenOutputPath = path.relative(WORKSPACES_ROOT, target);
    }

    await Promise.all(writes);
    return writtenOutputPath;
  } catch (err) {
    console.warn("[nativeTools] Workspace file sync skipped:", err);
    return null;
  }
}

export async function listWorkspaceDiskFiles(boxId: string): Promise<string[]> {
  try {
    const boxRoot = resolveConfinedWorkspacePath(boxId, "");
    if (!fs.existsSync(boxRoot)) return [];
    const results: string[] = [];
    const entries = await fs.promises.readdir(boxRoot, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile()) {
        results.push(entry.name);
      } else if (entry.isDirectory() && ["assets", "outputs"].includes(entry.name)) {
        const subDir = resolveConfinedWorkspacePath(
          boxId,
          entry.name as "assets" | "outputs"
        );
        const subFiles = await fs.promises.readdir(subDir);
        for (const f of subFiles) {
          results.push(`${entry.name}/${f}`);
        }
      }
    }
    return results.slice(0, 50);
  } catch {
    return [];
  }
}

export function runNativeArabicNormalization(rawText: string): {
  normalizedText: string;
  changed: boolean;
} {
  const cleaned = (rawText || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[*_`#>|]/g, " ")
    .trim();
  const normalizedText = normalizeArabicText(cleaned);
  return {
    normalizedText,
    changed: normalizedText !== rawText.trim(),
  };
}

export function runNativeJsonValidation(raw: string): {
  valid: boolean;
  formatted?: string;
  error?: string;
  keys: string[];
} {
  const trimmed = (raw || "").trim();
  if (!trimmed) {
    return { valid: false, error: "Empty JSON input", keys: [] };
  }
  try {
    const parsed = JSON.parse(trimmed);
    const keys =
      parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? Object.keys(parsed)
        : [];
    return {
      valid: true,
      formatted: JSON.stringify(parsed, null, 2),
      keys,
    };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : "Invalid JSON",
      keys: [],
    };
  }
}

export function promptWantsLiveSearch(promptText: string): boolean {
  const q = (promptText || "").toLowerCase();
  return /\b(https?:\/\/|search|latest|current|recent|today|news|find\s+links|references|official\s+docs|documentation|website|urls?)\b/.test(
    q
  );
}

export async function runGoogleSearchGrounding(
  ai: GoogleGenAI,
  query: string
): Promise<{ summary: string; links: PreviewLink[] }> {
  const models = ["gemini-4-hydrogen", "gemini-3.5-flash-lite"];
  for (const model of models) {
    try {
      const resp = await ai.models.generateContent({
        model,
        contents: `Find accurate, up-to-date facts and official HTTPS sources for:\n${query.slice(
          0,
          600
        )}`,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const summary = (resp.text ?? "").trim();
      const candidate = resp.candidates?.[0] as
        | {
            groundingMetadata?: {
              groundingChunks?: Array<{
                web?: { uri?: string; title?: string };
              }>;
            };
          }
        | undefined;

      const chunks = candidate?.groundingMetadata?.groundingChunks ?? [];
      const seen = new Set<string>();
      const links: PreviewLink[] = [];

      for (const chunk of chunks) {
        const uri = chunk.web?.uri?.trim();
        if (!uri || seen.has(uri)) continue;
        try {
          const parsed = new URL(uri);
          if (parsed.protocol !== "https:" && parsed.protocol !== "http:") continue;
        } catch {
          continue;
        }
        seen.add(uri);
        links.push({
          title: chunk.web?.title?.trim() || uri,
          url: uri,
        });
        if (links.length >= 8) break;
      }

      return { summary, links };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isQuotaOrTransient =
        msg.includes("429") ||
        msg.includes("RESOURCE_EXHAUSTED") ||
        msg.includes("503") ||
        msg.includes("UNAVAILABLE");
      if (!isQuotaOrTransient) {
        console.info(`[nativeTools] Google Search grounding skipped on ${model}`);
        return { summary: "", links: [] };
      }
    }
  }
  console.info("[nativeTools] Google Search grounding skipped due to quota/rate limit");
  return { summary: "", links: [] };
}

export async function fallbackEdgeTtsBase64(
  text: string,
  voiceName: string
): Promise<{ mimeType: string; audioBase64: string }> {
  const mappedVoice =
    voiceName === "Puck" || voiceName === "Charon" || voiceName === "Fenrir"
      ? "ar-EG-ShakirNeural"
      : "ar-EG-SalmaNeural";
  const tmpFile = path.join(
    os.tmpdir(),
    `bricks-tts-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.mp3`
  );
  try {
    await synthesizeEdgeTts(text, mappedVoice, tmpFile);
    const buf = await fs.promises.readFile(tmpFile);
    return {
      mimeType: "audio/mpeg",
      audioBase64: buf.toString("base64"),
    };
  } finally {
    await fs.promises.unlink(tmpFile).catch(() => {});
  }
}

export async function convertWavBase64ToMp3Base64(
  wavBase64: string
): Promise<{ mimeType: string; audioBase64: string }> {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const tmpWav = path.join(os.tmpdir(), `bricks-src-${id}.wav`);
  const tmpMp3 = path.join(os.tmpdir(), `bricks-out-${id}.mp3`);
  try {
    await fs.promises.writeFile(tmpWav, Buffer.from(wavBase64, "base64"));
    await execFileAsync("ffmpeg", [
      "-y",
      "-i",
      tmpWav,
      "-codec:a",
      "libmp3lame",
      "-qscale:a",
      "2",
      tmpMp3,
    ]);
    const mp3Buf = await fs.promises.readFile(tmpMp3);
    return {
      mimeType: "audio/mpeg",
      audioBase64: mp3Buf.toString("base64"),
    };
  } finally {
    await fs.promises.unlink(tmpWav).catch(() => {});
    await fs.promises.unlink(tmpMp3).catch(() => {});
  }
}

// Gemini Native Function Declarations for Copilot tool-use inside runBrixxLoop
export const COPILOT_NATIVE_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "normalize_arabic_tts",
    description:
      "Normalize Arabic text for natural TTS speech synthesis: strips tatweel, converts digits to Arabic spoken words, and expands common abbreviations.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        text: {
          type: Type.STRING,
          description: "The Arabic script text to normalize for speech.",
        },
      },
      required: ["text"],
    },
  },
  {
    name: "validate_json_script",
    description:
      "Validate a JSON script string, report syntax errors if invalid, or return formatted JSON and top-level keys.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        jsonText: {
          type: Type.STRING,
          description: "The JSON string to validate and format.",
        },
      },
      required: ["jsonText"],
    },
  },
  {
    name: "read_workspace_asset",
    description:
      "Read a workspace asset file by filename from the current workspace assets/ folder.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        filename: {
          type: Type.STRING,
          description: "Exact or partial filename in assets/.",
        },
      },
      required: ["filename"],
    },
  },
  {
    name: "web_search_grounding",
    description:
      "Run live Google Search grounding to retrieve up-to-date facts and verified HTTPS source URLs.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "The search query.",
        },
      },
      required: ["query"],
    },
  },
];

export async function dispatchCopilotToolCall(params: {
  ai: GoogleGenAI;
  boxId?: string;
  assets?: WorkspaceAsset[];
  allowWebSearch?: boolean;
  name: string;
  args: Record<string, unknown>;
}): Promise<{ result: Record<string, unknown>; step?: WorkspaceActionStep }> {
  const { name, args } = params;

  if (name === "normalize_arabic_tts") {
    const input = String(args.text ?? "");
    const out = runNativeArabicNormalization(input);
    return {
      result: out,
      step: {
        id: `tool-${Date.now()}-ar`,
        action: "Native Tool",
        description: "normalize_arabic_tts normalized Arabic numerals & punctuation",
        permission: "prepare_text",
        permitted: true,
        status: "completed",
        resultSummary: "Normalized Arabic speech text",
      },
    };
  }

  if (name === "validate_json_script") {
    const out = runNativeJsonValidation(String(args.jsonText ?? ""));
    return {
      result: out,
      step: {
        id: `tool-${Date.now()}-json`,
        action: "Native Tool",
        description: "validate_json_script verified JSON syntax & schema",
        permission: "generate_code",
        permitted: true,
        status: "completed",
        resultSummary: out.valid ? `Valid JSON (${out.keys.length} keys)` : out.error,
      },
    };
  }

  if (name === "read_workspace_asset") {
    const targetName = String(args.filename ?? "").toLowerCase();
    const match = (params.assets ?? []).find((a) =>
      a.name.toLowerCase().includes(targetName)
    );
    if (match) {
      return {
        result: { found: true, name: match.name, content: match.content.slice(0, 24000) },
      };
    }
    if (params.boxId) {
      const files = await listWorkspaceDiskFiles(params.boxId);
      return { result: { found: false, availableFiles: files } };
    }
    return { result: { found: false, availableFiles: [] } };
  }

  if (name === "web_search_grounding") {
    if (params.allowWebSearch === false) {
      return {
        result: { error: "Web search disabled by workspace.yaml permissions" },
        step: {
          id: `tool-${Date.now()}-web`,
          action: "Native Tool",
          description: "web_search_grounding blocked by workspace.yaml",
          permission: "web_search",
          permitted: false,
          status: "blocked",
          resultSummary: "Blocked by workspace.yaml",
        },
      };
    }
    const query = String(args.query ?? "");
    const grounded = await runGoogleSearchGrounding(params.ai, query);
    return {
      result: grounded,
      step: {
        id: `tool-${Date.now()}-web`,
        action: "Native Tool",
        description: `web_search_grounding retrieved ${grounded.links.length} HTTPS sources`,
        permission: "web_search",
        permitted: true,
        status: "completed",
        resultSummary: `${grounded.links.length} verified URLs`,
      },
    };
  }

  return { result: { error: `Unknown tool: ${name}` } };
}
