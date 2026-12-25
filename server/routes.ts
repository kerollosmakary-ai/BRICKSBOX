import type { Express } from "express";
import type { Server } from "http";
import multer from "multer";
import { PDFParse } from "pdf-parse";
import { z } from "zod";
import {
  brixxBoxSchema,
  dataSearchRequestSchema,
  editorActionRequestSchema,
  executeActionsRequestSchema,
  exportPromptRequestSchema,
  generateIdeasRequestSchema,
  generatePanelsRequestSchema,
  outputSuggestionsRequestSchema,
  planActionsRequestSchema,
  refineBrixxRequestSchema,
  regeneratePolicyExampleRequestSchema,
  runBrixxLoopRequestSchema,
  setupBrixxRequestSchema,
  skillAutocompleteRequestSchema,
  synthesizeTtsRequestSchema,
  tightenPromptRequestSchema,
} from "@shared/schema";
import { brixxStore } from "./brixxStore";
import {
  autocompleteNotebookSkill,
  exportWorkspacePrompt,
  extractTextFromMediaUpload,
  generateNotebookPanels,
  generateOutputFormatSuggestions,
  generateStarterIdeas,
  performPlaygroundDataSearch,
  planWorkspaceActions,
  refineOrDebugBrixx,
  regenerateExampleToFitPolicy,
  runBrixxLoop,
  runEditorDirectExchange,
  setupBrixxTool,
  synthesizeSpeechWav,
  tightenAndAutocompletePrompt,
} from "./gemini";
import { chunkWorkspaceSources } from "./ragMcp";
import {
  buildDefaultSkillMd,
  parseWorkspaceConfig,
  validateActionPermissions,
} from "./workspaceEngine";
import {
  sanitizeWorkspaceFilename,
  sanitizeWorkspaceId,
  syncWorkspaceFilesToDisk,
} from "./nativeTools";
import type { NextFunction, Request, Response } from "express";

const docUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

const handleSingleDocUpload = (req: Request, res: Response, next: NextFunction) => {
  docUpload.single("file")(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      const message =
        err.code === "LIMIT_FILE_SIZE"
          ? "Uploaded file exceeds the 20 MB limit."
          : err.message || "Invalid file upload.";
      return res.status(status).json({ message });
    }
    if (err) {
      return next(err);
    }
    return next();
  });
};

function handleGeminiRouteError(
  res: Response,
  tag: string,
  err: unknown,
  fallbackMessage: string
) {
  if (err instanceof z.ZodError) {
    return res.status(400).json({ message: err.errors[0].message });
  }
  const anyErr = err as { status?: number; message?: string };
  const status = anyErr.status || 500;
  if (status === 429 || status === 503) {
    console.warn(`[${tag}] ${status}: ${anyErr.message}`);
  } else {
    console.error(`[${tag}] error:`, err);
  }
  const safeMessage =
    status >= 500 && process.env.NODE_ENV === "production"
      ? fallbackMessage
      : anyErr.message || fallbackMessage;
  return res.status(status).json({
    message: safeMessage,
  });
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  // List all BRICKS BOX workspaces
  app.get("/api/brixx", (_req, res) => {
    res.json(brixxStore.list());
  });

  // Save or update a BRICKS BOX workspace
  app.put("/api/brixx/:id", (req, res) => {
    try {
      const safeId = sanitizeWorkspaceId(req.params.id);
      const parsed = brixxBoxSchema.parse({
        ...req.body,
        id: safeId,
      });
      const saved = brixxStore.upsert(parsed);
      void syncWorkspaceFilesToDisk({
        boxId: saved.id,
        skillMd: saved.skillMd,
        promptMd: saved.promptMd,
        workspaceYaml: saved.workspaceYaml,
      });
      res.json(saved);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message });
      }
      console.error("[brixx/put] error:", err);
      res.status(500).json({ message: "Failed to save workspace" });
    }
  });

  // Clone a workspace
  app.post("/api/brixx/:id/clone", (req, res) => {
    const safeId = sanitizeWorkspaceId(req.params.id);
    const cloned = brixxStore.clone(safeId);
    if (!cloned) {
      return res.status(404).json({ message: "Workspace not found" });
    }
    res.json(cloned);
  });

  // Import a workspace JSON archive
  app.post("/api/brixx/import", (req, res) => {
    try {
      const parsed = brixxBoxSchema.parse({
        ...req.body,
        id: `brixx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      });
      const saved = brixxStore.upsert(parsed);
      res.json(saved);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message });
      }
      res.status(400).json({ message: "Invalid workspace JSON file" });
    }
  });

  // Delete a BRICKS BOX workspace
  app.delete("/api/brixx/:id", (req, res) => {
    const safeId = sanitizeWorkspaceId(req.params.id);
    const boxes = brixxStore.delete(safeId);
    res.json({ ok: true, boxes });
  });

  // Generate starter ideas when starting a new workspace with empty input
  app.post("/api/brixx/ideas", async (req, res) => {
    try {
      const input = generateIdeasRequestSchema.parse(req.body);
      const result = await generateStarterIdeas(input);
      res.json(result);
    } catch (err) {
      return handleGeminiRouteError(res, "brixx/ideas", err, "Failed to generate starter ideas");
    }
  });

  // Pre-entry notebook setup: autocomplete items & organize skill.md
  app.post("/api/brixx/skill-autocomplete", async (req, res) => {
    try {
      const input = skillAutocompleteRequestSchema.parse(req.body);
      const result = await autocompleteNotebookSkill(input);
      res.json(result);
    } catch (err) {
      return handleGeminiRouteError(
        res,
        "brixx/skill-autocomplete",
        err,
        "Failed to autocomplete skill setup"
      );
    }
  });

  // Abstraction layer: user changes only Example Text and AI regenerates it to fit backend skill.md policy
  app.post("/api/brixx/policy-example", async (req, res) => {
    try {
      const input = regeneratePolicyExampleRequestSchema.parse(req.body);
      const storedBox = input.boxId ? brixxStore.get(sanitizeWorkspaceId(input.boxId)) : undefined;
      const authoritativePolicy =
        storedBox?.skillMd?.trim() ||
        input.skillMd?.trim() ||
        buildDefaultSkillMd({
          name: input.notebookName || storedBox?.name || "BRICKS Playground",
          agreedInstructions: storedBox?.agreedInstructions || "",
          studioType: input.studioType || storedBox?.studioType,
          toolType: input.toolType || storedBox?.toolType,
        });
      const authoritativeYaml =
        storedBox?.workspaceYaml?.trim() || input.workspaceYaml || "";

      const result = await regenerateExampleToFitPolicy({
        notebookName: input.notebookName || storedBox?.name || "BRICKS Playground",
        editedExampleText: input.editedExampleText,
        skillMd: authoritativePolicy,
        workspaceYaml: authoritativeYaml,
        studioType: input.studioType || storedBox?.studioType,
        toolType: input.toolType || storedBox?.toolType,
        assets: input.assets?.length ? input.assets : storedBox?.assets,
      });

      if (storedBox) {
        brixxStore.upsert({
          ...storedBox,
          skillMd: authoritativePolicy,
          exampleText: result.exampleText,
        });
      }

      res.json(result);
    } catch (err) {
      return handleGeminiRouteError(
        res,
        "brixx/policy-example",
        err,
        "Failed to regenerate example for policy"
      );
    }
  });

  // AI input organizer / generator from user draft
  app.post("/api/brixx/tighten", async (req, res) => {
    try {
      const input = tightenPromptRequestSchema.parse(req.body);
      const result = await tightenAndAutocompletePrompt(input);
      res.json(result);
    } catch (err) {
      return handleGeminiRouteError(res, "brixx/tighten", err, "Failed to organize prompt");
    }
  });

  // Set up a new BRICKS BOX workspace
  app.post("/api/brixx/setup", async (req, res) => {
    try {
      const input = setupBrixxRequestSchema.parse(req.body);
      const storedBox = brixxStore.get(sanitizeWorkspaceId(input.boxId));
      const backendSkill = storedBox?.skillMd?.trim() || input.skillMd;
      const result = await setupBrixxTool({
        ...input,
        skillMd: backendSkill,
      });
      await syncWorkspaceFilesToDisk({
        boxId: input.boxId,
        skillMd: result.skillMd,
        promptMd: input.initialRequest,
        workspaceYaml: result.workspaceYaml,
        outputFilename: "output.txt",
        outputContent: result.toolOutput,
        canWriteOutputs: true,
      });
      res.json(result);
    } catch (err) {
      return handleGeminiRouteError(res, "brixx/setup", err, "Failed to create workspace");
    }
  });

  // Generate an executable, permission-checked Action Plan for a workspace prompt
  app.post("/api/brixx/plan", async (req, res) => {
    try {
      const input = planActionsRequestSchema.parse(req.body);
      const storedBox = brixxStore.get(sanitizeWorkspaceId(input.boxId));
      const plan = await planWorkspaceActions({
        ...input,
        skillMd: storedBox?.skillMd?.trim() || input.skillMd,
        workspaceYaml: storedBox?.workspaceYaml?.trim() || input.workspaceYaml,
      });
      res.json(plan);
    } catch (err) {
      return handleGeminiRouteError(res, "brixx/plan", err, "Failed to generate action plan");
    }
  });

  // Execute an approved Action Plan inside the workspace
  app.post("/api/brixx/execute", async (req, res) => {
    try {
      const input = executeActionsRequestSchema.parse(req.body);
      const storedBox = brixxStore.get(sanitizeWorkspaceId(input.boxId));
      const backendPolicy = storedBox?.skillMd?.trim() || input.skillMd;
      const backendYaml = storedBox?.workspaceYaml?.trim() || input.workspaceYaml;
      const { validatedSteps, config } = validateActionPermissions(
        backendYaml,
        input.steps
      );

      const loopResult = await runBrixxLoop({
        boxId: input.boxId,
        toolType: input.toolType,
        capability:
          config.studio === "arabic_tts"
            ? "tts"
            : config.studio === "infographic"
              ? "infographic"
              : config.studio === "code" || config.studio === "json_code"
                ? "code"
                : "general",
        agreedInstructions: backendPolicy || "Follow backend workspace policies consistently.",
        skillMd: backendPolicy,
        exampleText: input.exampleText || storedBox?.exampleText || "",
        workspaceYaml: backendYaml,
        assets: input.assets,
        userInput: input.userInput,
        previousOutput: input.previousOutput,
        usePreviousOutput: input.usePreviousOutput,
        recentMessages: input.recentMessages,
      });

      // If output is TTS and workspace allows TTS, pre-synthesize & validate WAV/MP3 audio cleanly
      let ttsAudioAttached = false;
      if (
        loopResult.preview.previewKind === "tts" &&
        loopResult.preview.ttsText &&
        config.allowTts
      ) {
        try {
          const audio = await synthesizeSpeechWav({
            text: loopResult.preview.ttsText.slice(0, 4500),
            voiceName: input.voiceName || "Kore",
            style: loopResult.preview.ttsStyle || "",
          });
          loopResult.preview.audioBase64 = audio.audioBase64;
          loopResult.preview.audioMimeType = audio.mimeType;
          ttsAudioAttached = true;
        } catch (ttsErr) {
          console.warn("[brixx/execute] Inline TTS pre-generation skipped:", ttsErr);
        }
      }

      // Sync deliverable safely to confined workspace directory on disk
      const outputExt =
        loopResult.preview.previewKind === "html"
          ? "html"
          : loopResult.preview.previewKind === "image"
            ? "svg"
            : loopResult.preview.previewKind === "code"
              ? loopResult.preview.codeLanguage || "txt"
              : input.toolType === "json_script"
                ? "json"
                : "txt";
      const savedDiskPath = await syncWorkspaceFilesToDisk({
        boxId: input.boxId,
        skillMd: backendPolicy,
        promptMd: input.userInput,
        workspaceYaml: backendYaml,
        outputFilename: loopResult.preview.codeFilename || `latest_output.${outputExt}`,
        outputContent: loopResult.preview.codeContent || loopResult.preview.htmlContent || loopResult.toolOutput,
        canWriteOutputs: config.allowFileWrite,
      });

      const completedSteps = [
        ...validatedSteps.map((s) => {
          if (!s.permitted) return s;
          if (
            s.permission === "generate_tts" &&
            !ttsAudioAttached &&
            loopResult.preview.previewKind === "tts"
          ) {
            return {
              ...s,
              status: "completed" as const,
              resultSummary: "Script ready for on-demand TTS playback",
            };
          }
          if (s.permission === "write_outputs" && savedDiskPath) {
            return {
              ...s,
              status: "completed" as const,
              resultSummary: `Synced ${savedDiskPath}`,
            };
          }
          return {
            ...s,
            status: "completed" as const,
            resultSummary: s.resultSummary || "Completed",
          };
        }),
        ...loopResult.nativeToolSteps,
      ];

      res.json({
        reply: loopResult.reply,
        toolOutput: loopResult.toolOutput,
        preview: loopResult.preview,
        executedSteps: completedSteps,
        canWriteOutputs: config.allowFileWrite,
      });
    } catch (err) {
      return handleGeminiRouteError(res, "brixx/execute", err, "Failed to execute action plan");
    }
  });

  // Direct loop run inside a BRICKS BOX
  app.post("/api/brixx/run", async (req, res) => {
    try {
      const input = runBrixxLoopRequestSchema.parse(req.body);
      const result = await runBrixxLoop(input);
      res.json(result);
    } catch (err) {
      return handleGeminiRouteError(res, "brixx/run", err, "Failed to run workspace");
    }
  });

  // Refine or debug an output inside a BRICKS BOX
  app.post("/api/brixx/refine", async (req, res) => {
    try {
      const input = refineBrixxRequestSchema.parse(req.body);
      const result = await refineOrDebugBrixx(input);
      res.json(result);
    } catch (err) {
      return handleGeminiRouteError(res, "brixx/refine", err, "Failed to refine output");
    }
  });

  // Upload any document, image, audio, or text/data file -> extract searchable RAG text asset
  app.post("/api/brixx/upload-doc", handleSingleDocUpload, async (req, res) => {
    try {
      const file = req.file;
      if (!file) {
        return res.status(400).json({ message: "Please select a file to upload." });
      }
      const cleanName = sanitizeWorkspaceFilename(file.originalname || "document.txt");
      const ext = cleanName.split(".").pop()?.toLowerCase() || "";
      const mime = (file.mimetype || "").toLowerCase();

      const isPdf = ext === "pdf" || mime === "application/pdf";
      const imageMimeMap: Record<string, string> = {
        png: "image/png",
        jpg: "image/jpeg",
        jpeg: "image/jpeg",
        webp: "image/webp",
        gif: "image/gif",
      };
      const audioMimeMap: Record<string, string> = {
        mp3: "audio/mpeg",
        wav: "audio/wav",
        m4a: "audio/mp4",
        ogg: "audio/ogg",
        aac: "audio/aac",
        flac: "audio/flac",
        webm: "audio/webm",
      };
      const isImage = mime.startsWith("image/") || Boolean(imageMimeMap[ext]);
      const isAudio = mime.startsWith("audio/") || Boolean(audioMimeMap[ext]);

      let extractedText = "";
      let pageCount: number | undefined;

      if (isPdf) {
        const parser = new PDFParse({ data: file.buffer });
        try {
          const parsedPdf = await parser.getText();
          extractedText = (parsedPdf?.text || "").replace(/\u0000/g, "").trim();
          pageCount = typeof parsedPdf?.total === "number" ? parsedPdf.total : undefined;
        } finally {
          await parser.destroy().catch(() => {});
        }
      } else if (isImage) {
        const resolvedMime =
          (mime.startsWith("image/") ? mime : imageMimeMap[ext]) || "image/png";
        extractedText = await extractTextFromMediaUpload({
          buffer: file.buffer,
          mimeType: resolvedMime,
          filename: cleanName,
          kind: "image",
        });
      } else if (isAudio) {
        const resolvedMime =
          (mime.startsWith("audio/") ? mime : audioMimeMap[ext]) || "audio/mpeg";
        extractedText = await extractTextFromMediaUpload({
          buffer: file.buffer,
          mimeType: resolvedMime,
          filename: cleanName,
          kind: "audio",
        });
      } else {
        const rawUtf8 = file.buffer.toString("utf-8").replace(/\u0000/g, "").trim();
        const invalidChars = (rawUtf8.match(/\uFFFD/g) || []).length;
        if (rawUtf8.length > 0 && invalidChars / rawUtf8.length > 0.05) {
          return res.status(400).json({
            message:
              "Unsupported binary file. Upload PDF, documents, spreadsheets, text/code, images, or audio.",
          });
        }
        extractedText = rawUtf8;
      }

      if (!extractedText) {
        return res.status(400).json({
          message: "Could not extract readable content from this upload.",
        });
      }

      const clippedContent = extractedText.slice(0, 150000);
      const asset = {
        id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        mimeType: file.mimetype || (isPdf ? "application/pdf" : "text/plain"),
        content: clippedContent,
        addedAt: new Date().toISOString(),
      };
      const chunksCount = chunkWorkspaceSources([asset]).length;

      res.json({
        asset,
        chars: clippedContent.length,
        pages: pageCount,
        chunksCount,
        previewSnippet: clippedContent.slice(0, 320),
      });
    } catch (err) {
      return handleGeminiRouteError(
        res,
        "brixx/upload-doc",
        err,
        "Failed to process uploaded file"
      );
    }
  });

  // Perform live Google Search grounded data search
  app.post("/api/brixx/search", async (req, res) => {
    try {
      const input = dataSearchRequestSchema.parse(req.body);
      const result = await performPlaygroundDataSearch(input);
      res.json(result);
    } catch (err) {
      return handleGeminiRouteError(res, "brixx/search", err, "Data search failed");
    }
  });

  // Export prompt / document / chat context into document, infographic, PWA infographic, WAV, MP3, or flowchart
  app.post("/api/brixx/export", async (req, res) => {
    try {
      const input = exportPromptRequestSchema.parse(req.body);
      const storedBox = brixxStore.get(sanitizeWorkspaceId(input.boxId));
      const backendPolicy = storedBox?.skillMd?.trim() || input.skillMd;
      const backendYaml = storedBox?.workspaceYaml?.trim() || input.workspaceYaml;
      const result = await exportWorkspacePrompt({
        ...input,
        skillMd: backendPolicy,
        exampleText: input.exampleText || storedBox?.exampleText || "",
        workspaceYaml: backendYaml,
      });

      const extMap: Record<string, string> = {
        document: "md",
        infographic: "svg",
        pwa_infographic: "html",
        audio_wav: "txt",
        audio_mp3: "txt",
        flowchart: "svg",
      };
      const exportConfig = parseWorkspaceConfig(backendYaml);
      await syncWorkspaceFilesToDisk({
        boxId: input.boxId,
        skillMd: backendPolicy,
        promptMd: input.promptOrTopic,
        workspaceYaml: backendYaml,
        outputFilename: `export_${input.format}.${extMap[input.format] || "txt"}`,
        outputContent: result.toolOutput,
        canWriteOutputs: exportConfig.allowFileWrite,
      });

      res.json(result);
    } catch (err) {
      return handleGeminiRouteError(res, "brixx/export", err, "Failed to export prompt");
    }
  });

  // Generate starting or follow-up editable note panels grounded in uploaded docs, searches & existing panels
  app.post("/api/brixx/panels/generate", async (req, res) => {
    try {
      const input = generatePanelsRequestSchema.parse(req.body);
      const storedBox = input.boxId ? brixxStore.get(sanitizeWorkspaceId(input.boxId)) : undefined;
      const assets = input.assets.length > 0 ? input.assets : storedBox?.assets || [];
      const existingPanels =
        input.existingPanels.length > 0
          ? input.existingPanels
          : (storedBox?.panels || []).map((p) => ({
              id: p.id,
              title: p.title,
              content: p.content,
            }));
      const recentMessages =
        input.recentMessages.length > 0
          ? input.recentMessages
          : (storedBox?.messages || []).slice(-10).map((m) => ({
              role: m.role,
              content: m.content,
            }));
      const result = await generateNotebookPanels({
        notebookName: input.notebookName || storedBox?.name || "Untitled Notebook",
        prompt: input.prompt,
        mode: input.mode,
        targetPanelId: input.targetPanelId,
        selectedArea: input.selectedArea,
        sourceIds: input.sourceIds,
        assets,
        existingPanels,
        recentMessages,
      });
      res.json(result);
    } catch (err) {
      return handleGeminiRouteError(res, "brixx/panels/generate", err, "Failed to generate notebook panels");
    }
  });

  // Suggest tailored prompts for creating a new Output Panel from this exact notebook
  app.post("/api/brixx/output-suggestions", async (req, res) => {
    try {
      const input = outputSuggestionsRequestSchema.parse(req.body);
      const storedBox = input.boxId ? brixxStore.get(sanitizeWorkspaceId(input.boxId)) : undefined;
      const assets = input.assets.length > 0 ? input.assets : storedBox?.assets || [];
      const panels =
        input.panels.length > 0
          ? input.panels
          : (storedBox?.panels || []).map((p) => ({
              id: p.id,
              title: p.title,
              content: p.content,
            }));
      const recentMessages =
        input.recentMessages.length > 0
          ? input.recentMessages
          : (storedBox?.messages || []).slice(-8).map((m) => ({
              role: m.role,
              content: m.content,
            }));
      const result = await generateOutputFormatSuggestions({
        notebookName: input.notebookName || storedBox?.name || "Untitled Notebook",
        format: input.format,
        assets,
        panels,
        recentMessages,
      });
      res.json(result);
    } catch (err) {
      return handleGeminiRouteError(res, "brixx/output-suggestions", err, "Failed to generate format suggestions");
    }
  });

  // Background slash-command editor action -> direct text exchange
  app.post("/api/brixx/editor-action", async (req, res) => {
    try {
      const input = editorActionRequestSchema.parse(req.body);
      const storedBox = input.boxId ? brixxStore.get(sanitizeWorkspaceId(input.boxId)) : undefined;
      const assets = input.assets.length > 0 ? input.assets : storedBox?.assets || [];
      const recentMessages =
        input.recentMessages.length > 0
          ? input.recentMessages
          : (storedBox?.messages || []).slice(-6).map((m) => ({
              role: m.role,
              content: m.content,
            }));
      const result = await runEditorDirectExchange({
        notebookName: input.notebookName || storedBox?.name || "Untitled Notebook",
        command: input.command,
        prompt: input.prompt,
        targetText: input.targetText,
        fullDocument: input.fullDocument,
        assets,
        recentMessages,
      });
      res.json(result);
    } catch (err) {
      return handleGeminiRouteError(res, "brixx/editor-action", err, "Failed to run editor action");
    }
  });

  // Live TTS audio synthesis (WAV or MP3)
  app.post("/api/brixx/tts", async (req, res) => {
    try {
      const input = synthesizeTtsRequestSchema.parse(req.body);
      const audio = await synthesizeSpeechWav(input);
      res.json(audio);
    } catch (err) {
      return handleGeminiRouteError(res, "brixx/tts", err, "Failed to synthesize TTS audio");
    }
  });

  return httpServer;
}
