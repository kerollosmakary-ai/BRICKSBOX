import fs from "fs";
import path from "path";
import type { BrixxBox, InfographicData, NotebookPanel } from "@shared/schema";
import { buildInfographicSvg } from "@shared/infographicLayout";
import { sanitizeSvgMarkup } from "./gemini";
import { sanitizeWorkspaceId } from "./nativeTools";
import {
  buildDefaultExampleText,
  buildDefaultSkillMd,
  buildDefaultWorkspaceYaml,
} from "./workspaceEngine";

const DATA_DIR = path.resolve(process.cwd(), "server", "data");
const STORE_FILE = path.join(DATA_DIR, "brixx_boxes.json");

function sanitizeHttpUrl(url: string): string | null {
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    // ignore
  }
  return null;
}

export function createStarterBricksBoxes(): BrixxBox[] {
  const now = new Date().toISOString();

  // 1. Flagship Template: Arabic_TTS_Studio
  const arabicTtsScript =
    "أهلاً بكم في استوديو بريكس الصوتي. كل مساحة عمل هنا بتشتغل بقواعدها الخاصة عشان تحول النص العربي لنطق طبيعي وواضح بجودة احترافية.";
  const arabicTtsOutput = JSON.stringify(
    {
      workspace: "Arabic_TTS_Studio",
      dialect: "Egyptian Arabic",
      voice: "Kore",
      style: "Warm, clear Egyptian Arabic studio narration with natural pauses",
      normalized_script: arabicTtsScript,
      checks: {
        punctuation_verified: true,
        tatweel_removed: true,
        ready_for_tts: true,
      },
    },
    null,
    2
  );
  const arabicSkillMd = `# Arabic_TTS_Studio — Backend Policy Specification (skill.md)

> **Policy Engine:** Active · **Enforcement:** Strict · **Scope:** Server-Side Speech & Dialect Rules

## 1. Policy Mandate & Persona (POL-01)
- Serve as the backend Arabic narration policy engine for Modern Standard Arabic (الفصحى) and Egyptian Arabic (اللهجة المصرية).
- Auto-detect dialect from user prompts or follow the dialect demonstrated in the Example Text.

## 2. Text Preparation & Normalization Policies (POL-02)
- \`POL-TTS-01\`: Strip extra tatweel (ـ), markdown symbols, stray asterisks, and raw URLs before audio synthesis.
- \`POL-TTS-02\`: Enforce clean Arabic punctuation (، ؛ ؟ .) so speech pacing sounds natural and human.
- \`POL-TTS-03\`: Spell out ambiguous numbers and abbreviations in natural spoken Arabic.

## 3. Example Abstraction & Guardrails (POL-03)
- Present only clean Arabic narration Example Text to the user; keep backend policy directives server-side.
- Regenerate user edits to the Example Text so spoken flow, punctuation, and dialect strictly satisfy these policies.`;

  const arabicYaml = `workspace: "Arabic_TTS_Studio"
studio: arabic_tts
dialect: "Egyptian Arabic / MSA"
voice: Kore
auto_approve: true
permissions:
  allow_tts: true
  allow_file_write: true
  allow_html: true
  allow_code: false
allowed_outputs:
  - wav
  - txt
  - json`;

  // 2. Universal Markdown / Document & Spreadsheet Studio
  const reportTableMarkdown = `# Q4 Launch Summary

| Deliverable | Owner | Status | Target |
| --- | --- | --- | --- |
| Arabic Voiceover Pack | Voice Studio | Ready | Day 1 |
| Product Brief (DOC / PDF) | Markdown Studio | Approved | Day 2 |
| Budget Breakdown (CSV) | Table Engine | Verified | Day 3 |`;

  const reportOutput = JSON.stringify(
    {
      title: "Q4 Launch Summary",
      headers: ["Deliverable", "Owner", "Status", "Target"],
      rows: [
        ["Arabic Voiceover Pack", "Voice Studio", "Ready", "Day 1"],
        ["Product Brief (DOC / PDF)", "Markdown Studio", "Approved", "Day 2"],
        ["Budget Breakdown (CSV)", "Table Engine", "Verified", "Day 3"],
      ],
    },
    null,
    2
  );

  // 3. Infographic Studio
  const starterInfographicData: InfographicData = {
    kicker: "WORKSPACE ENGINE",
    title: "Prompt to Structured Output",
    subtitle: "How BRICKS transforms rules, assets, and prompts into mobile-ready deliverables.",
    kpis: [
      { label: "Pipeline", value: "3 Stages", note: "Skill, Plan, Output" },
      { label: "Formats", value: "3 Ratios", note: "9:16 · 1:1 · 16:9" },
      { label: "Typography", value: "4 Pairings", note: "Serif to Swiss Mono" },
    ],
    sections: [
      {
        heading: "Skill & Prompt",
        points: [
          "Reads workspace rules from skill.md",
          "Applies prompt.md task directives & assets",
        ],
      },
      {
        heading: "Action Plan",
        points: [
          "Generates deterministic execution steps",
          "Verifies workspace.yaml permissions",
        ],
      },
      {
        heading: "Saved Output",
        points: [
          "Renders interactive visual previews",
          "Exports crisp mobile PNG & vector SVG",
        ],
      },
    ],
    footerNote: "BRICKS Infographic Studio",
    typography: "editorial_serif",
    aspectRatio: "vertical",
    theme: "obsidian",
  };
  const svgMarkup = buildInfographicSvg(starterInfographicData, {
    aspectRatio: "vertical",
    typography: "editorial_serif",
    theme: "obsidian",
  });

  // 4. Interactive HTML / Code Studio
  const codeContent = `export function normalizeScore(values: number[]): number[] {
  if (values.length === 0) return [];
  const max = Math.max(...values);
  if (max === 0) return values.map(() => 0);
  return values.map((v) => Number((v / max).toFixed(3)));
}`;

  // 5. Newly Initiated Flagship: JSON_Code_Studio (Code / Output / Preview synced via JSON)
  const jsonCodeHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  body { margin: 0; padding: 16px; background: #14151c; color: #f3f4f8; font-family: system-ui, -apple-system, sans-serif; }
  .card { background: #1e202b; border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; padding: 16px; }
  .eyebrow { font-size: 11px; color: #ff5e7e; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; }
  h2 { margin: 4px 0 12px; font-size: 16px; }
  .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .kpi { background: #272a38; border: 1px solid rgba(255,255,255,0.06); border-radius: 10px; padding: 10px 12px; }
  .label { font-size: 11px; color: #9aa0b4; }
  .val { font-size: 18px; font-weight: 700; margin-top: 2px; }
</style>
</head>
<body>
  <div class="card">
    <div class="eyebrow">MetricSummaryCard · v1.0</div>
    <h2>Workspace Metrics</h2>
    <div class="grid">
      <div class="kpi"><div class="label">Active Runs</div><div class="val">24</div></div>
      <div class="kpi"><div class="label">Pass Rate</div><div class="val">98%</div></div>
    </div>
  </div>
</body>
</html>`;

  const jsonCodeSource = `export interface MetricItem {
  label: string;
  value: string;
}

export function renderMetricSummary(title: string, items: MetricItem[]): string {
  return items.map((item) => \`\${item.label}: \${item.value}\`).join(" | ");
}`;

  const jsonCodeOutput = JSON.stringify(
    {
      workspace: "JSON_Code_Studio",
      component: "MetricSummaryCard",
      version: "1.0.0",
      title: "Workspace Metrics",
      theme: {
        accent: "#ff5e7e",
        surface: "#1e202b",
      },
      items: [
        { label: "Active Runs", value: "24" },
        { label: "Pass Rate", value: "98%" },
      ],
      htmlContent: jsonCodeHtml,
      codeLanguage: "typescript",
      codeFilename: "MetricSummaryCard.ts",
      codeContent: jsonCodeSource,
    },
    null,
    2
  );

  const jsonCodeSkillMd = `# JSON_Code_Studio — Backend Policy Specification (skill.md)

> **Policy Engine:** Active · **Enforcement:** Strict · **Scope:** Server-Side JSON & Preview Synchronization

## 1. Policy Mandate & Persona (POL-01)
- Enforce strict synchronization between structured JSON output, self-contained HTML preview, and typed source code.

## 2. Synchronized Payload Policies (POL-02)
- \`POL-CODE-01\`: Output schema-valid, 2-space formatted JSON containing the component schema, \`htmlContent\`, and \`codeContent\`.
- \`POL-CODE-02\`: Ensure visual contrast, responsive spacing, and clean TypeScript types across all edits.

## 3. Example Abstraction & Guardrails (POL-03)
- Expose only concrete JSON/component Example Text to the user; keep internal policy specs backend-only.
- Regenerate any user edits to the Example Text to guarantee valid schema keys and consistent structure.`;

  const jsonCodeYaml = `workspace: "JSON_Code_Studio"
studio: json_code
output_format: json_script
auto_approve: true
permissions:
  allow_tts: false
  allow_file_write: true
  allow_html: true
  allow_code: true
allowed_outputs:
  - json
  - html
  - ts
  - md`;

  return [
    {
      id: "json-code-studio",
      name: "JSON_Code_Studio",
      pinned: true,
      studioType: "json_code",
      toolType: "json_script",
      capability: "code",
      initialRequest:
        "Maintain a live JSON script whose changes update Output, Preview, and Code together. Edit, debug, or refine the JSON using the input or AI button.",
      agreedInstructions:
        "Edit, debug, and refine the workspace JSON so toolOutput (JSON), htmlContent (live Preview), and codeContent (source Code) always stay synchronized.",
      skillMd: jsonCodeSkillMd,
      exampleText: JSON.stringify(
        {
          title: "Q4 Team Velocity",
          theme: { accent: "#ff5e7e", surface: "#1e202b" },
          items: [
            { label: "Active Runs", value: "24" },
            { label: "Pass Rate", value: "98%" },
          ],
        },
        null,
        2
      ),
      promptMd:
        "Edit, debug, or refine the MetricSummaryCard JSON to update its output, live preview, and source code together.",
      workspaceYaml: jsonCodeYaml,
      autoApproveActions: true,
      assets: [
        {
          id: "asset-json-code-1",
          name: "component.json",
          mimeType: "application/json",
          content: jsonCodeOutput,
          addedAt: now,
        },
      ],
      actionRuns: [
        {
          id: "run-jc-1",
          prompt: "Initialize JSON_Code_Studio synchronized component",
          status: "completed",
          createdAt: now,
          completedAt: now,
          steps: [
            {
              id: "st-jc-1",
              action: "Read",
              description: "Load JSON schema and skill.md sync rules",
              permission: "read_workspace",
              permitted: true,
              status: "completed",
              resultSummary: "Loaded MetricSummaryCard schema",
            },
            {
              id: "st-jc-2",
              action: "Generate",
              description: "Compile synced JSON output, live HTML preview, and TypeScript code",
              permission: "generate_code",
              permitted: true,
              status: "completed",
              resultSummary: "Output, Preview & Code synced",
            },
            {
              id: "st-jc-3",
              action: "Save",
              description: "Write MetricSummaryCard.ts to outputs/",
              permission: "write_outputs",
              permitted: true,
              status: "completed",
              resultSummary: "Saved to workspace outputs/",
            },
          ],
        },
      ],
      outputs: [
        {
          id: "out-jc-1",
          filename: "MetricSummaryCard.ts",
          previewKind: "html",
          mimeType: "text/plain",
          content: jsonCodeOutput,
          createdAt: now,
        },
      ],
      history: [
        {
          id: "hist-jc-1",
          summary: "Initialized JSON_Code_Studio (Output, Preview & Code synced)",
          promptSnapshot: "Initialize JSON_Code_Studio workspace.",
          outputSnapshot: jsonCodeOutput,
          skillSnapshot: jsonCodeSkillMd,
          timestamp: now,
        },
      ],
      isConfigured: true,
      lastOutput: jsonCodeOutput,
      panels: [
        {
          id: "panel-json-code-1",
          title: "MetricSummaryCard",
          kind: "output",
          content: jsonCodeOutput,
          promptUsed: "Initialize a code notebook where structured notes stay synced with preview and code.",
          preview: {
            previewKind: "html",
            htmlContent: jsonCodeHtml,
            codeLanguage: "typescript",
            codeFilename: "MetricSummaryCard.ts",
            codeContent: jsonCodeSource,
          },
          createdAt: now,
          updatedAt: now,
          qaHistory: [],
        },
      ],
      messages: [
        {
          id: "m-jc-1",
          role: "user",
          kind: "setup",
          content:
            "Initialize a code workspace where JSON changes update the output, live preview, and source code together.",
          timestamp: now,
        },
        {
          id: "m-jc-2",
          role: "assistant",
          kind: "setup",
          content:
            "JSON_Code_Studio is ready. Edit the JSON tab directly, select any text to refine in place, or use the input and AI button below to edit, debug, and refine the JSON.",
          toolOutput: jsonCodeOutput,
          preview: {
            previewKind: "html",
            htmlContent: jsonCodeHtml,
            codeLanguage: "typescript",
            codeFilename: "MetricSummaryCard.ts",
            codeContent: jsonCodeSource,
          },
          timestamp: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "arabic-tts-studio",
      name: "Arabic_TTS_Studio",
      pinned: true,
      studioType: "arabic_tts",
      toolType: "json_script",
      capability: "tts",
      initialRequest:
        "Convert the supplied Arabic script into professional Arabic narration. Preserve meaning, fix punctuation, prepare text for natural speech, generate audio, and save output.",
      agreedInstructions:
        "Normalize Arabic text (MSA or Egyptian Arabic), fix punctuation for natural breathing pauses, preview the clean spoken narration script, synthesize WAV speech via TTS, and save script + audio to outputs/.",
      skillMd: arabicSkillMd,
      exampleText: arabicTtsScript,
      promptMd:
        "Convert the supplied Arabic script into professional Arabic narration. Preserve its meaning, correct punctuation, prepare the text for natural speech, generate audio, and save the final output.",
      workspaceYaml: arabicYaml,
      autoApproveActions: true,
      assets: [
        {
          id: "asset-ar-1",
          name: "intro_script_ar.txt",
          mimeType: "text/plain",
          content: arabicTtsScript,
          addedAt: now,
        },
      ],
      actionRuns: [
        {
          id: "run-ar-1",
          prompt: "Prepare Egyptian Arabic studio intro narration",
          status: "completed",
          createdAt: now,
          completedAt: now,
          steps: [
            {
              id: "st-1",
              action: "Read",
              description: "Read supplied Arabic script and skill.md dialect rules",
              permission: "read_workspace",
              permitted: true,
              status: "completed",
              resultSummary: "Loaded Arabic script (147 chars)",
            },
            {
              id: "st-2",
              action: "Analyze",
              description: "Identify language and dialect (Egyptian Arabic)",
              permission: "analyze_prompt",
              permitted: true,
              status: "completed",
              resultSummary: "Detected Egyptian Arabic conversational tone",
            },
            {
              id: "st-3",
              action: "Prepare",
              description: "Normalize Arabic text and punctuation for natural speech",
              permission: "prepare_text",
              permitted: true,
              status: "completed",
              resultSummary: "Normalized spacing & sentence pauses",
            },
            {
              id: "st-4",
              action: "Preview",
              description: "Render final narration script preview",
              permission: "generate_preview",
              permitted: true,
              status: "completed",
              resultSummary: "Preview ready for TTS playback",
            },
            {
              id: "st-5",
              action: "Generate",
              description: "Prepare TTS voice configuration (Kore)",
              permission: "generate_tts",
              permitted: true,
              status: "completed",
              resultSummary: "Ready for Gemini WAV speech synthesis",
            },
            {
              id: "st-6",
              action: "Save",
              description: "Store normalized script in outputs/ and update history/",
              permission: "write_outputs",
              permitted: true,
              status: "completed",
              resultSummary: "Saved arabic_narration.txt",
            },
          ],
        },
      ],
      outputs: [
        {
          id: "out-ar-1",
          filename: "arabic_narration.txt",
          previewKind: "tts",
          mimeType: "text/plain",
          content: arabicTtsScript,
          createdAt: now,
        },
      ],
      history: [
        {
          id: "hist-ar-1",
          summary: "Prepared Egyptian Arabic narration script",
          promptSnapshot: "Convert the supplied Arabic script into professional Arabic narration.",
          outputSnapshot: arabicTtsScript,
          skillSnapshot: arabicSkillMd,
          timestamp: now,
        },
      ],
      isConfigured: true,
      lastOutput: arabicTtsOutput,
      panels: [
        {
          id: "panel-arabic-tts-1",
          title: "Arabic Studio Narration",
          kind: "note",
          content: arabicTtsScript,
          promptUsed: "Convert the supplied Arabic script into natural studio narration.",
          preview: {
            previewKind: "tts",
            ttsText: arabicTtsScript,
            ttsStyle: "Warm, clear Egyptian Arabic studio narration with natural pauses",
            ttsVoice: "Kore",
          },
          createdAt: now,
          updatedAt: now,
          qaHistory: [],
        },
      ],
      messages: [
        {
          id: "m-ar-1",
          role: "user",
          kind: "setup",
          content:
            "Convert the supplied Arabic script into professional Arabic narration. Preserve meaning, fix punctuation, and prepare it for speech.",
          timestamp: now,
        },
        {
          id: "m-ar-2",
          role: "assistant",
          kind: "setup",
          content:
            "Arabic_TTS_Studio prepared your Egyptian Arabic narration script. Press Play in this card to listen to the live TTS audio or paste a new Arabic script below.",
          toolOutput: arabicTtsOutput,
          preview: {
            previewKind: "tts",
            ttsText: arabicTtsScript,
            ttsStyle: "Warm, clear Egyptian Arabic studio narration with natural pauses",
            ttsVoice: "Kore",
          },
          timestamp: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "starter-markdown-table-box",
      name: "Universal_Report_Studio",
      pinned: false,
      studioType: "markdown",
      toolType: "json_script",
      capability: "general",
      initialRequest: "Turn project updates into a clean table & Word/PDF/Excel ready summary.",
      agreedInstructions:
        "Structure project updates into clean tabular rows and readable brief formatting ready to preview and export as Excel CSV, Word DOC, or PDF.",
      skillMd: buildDefaultSkillMd({
        name: "Universal_Report_Studio",
        studioType: "markdown",
        toolType: "json_script",
        agreedInstructions:
          "Structure project updates into clean tabular rows and readable brief formatting ready to export as Excel CSV, Word DOC, or Print/PDF.",
      }),
      exampleText: reportTableMarkdown,
      promptMd: "Turn project updates into a clean table & Word/PDF/Excel ready summary.",
      workspaceYaml: buildDefaultWorkspaceYaml({
        name: "Universal_Report_Studio",
        studioType: "markdown",
        toolType: "json_script",
      }),
      autoApproveActions: true,
      assets: [],
      actionRuns: [],
      outputs: [
        {
          id: "out-rep-1",
          filename: "q4_launch_summary.csv",
          previewKind: "table",
          mimeType: "text/csv",
          content:
            "Deliverable,Owner,Status,Target\nArabic Voiceover Pack,Voice Studio,Ready,Day 1\nProduct Brief,Markdown Studio,Approved,Day 2\nBudget Breakdown,Table Engine,Verified,Day 3",
          createdAt: now,
        },
      ],
      history: [],
      isConfigured: true,
      lastOutput: reportOutput,
      panels: [
        {
          id: "panel-report-1",
          title: "Q4 Launch Summary",
          kind: "note",
          content: reportTableMarkdown,
          promptUsed: "Build a Q4 launch tracker summary ready for tables and team sharing.",
          preview: {
            previewKind: "table",
            documentTitle: "Q4 Launch Summary",
            documentMarkdown: reportTableMarkdown,
            tableHeaders: ["Deliverable", "Owner", "Status", "Target"],
            tableRows: [
              ["Arabic Voiceover Pack", "Voice Studio", "Ready", "Day 1"],
              ["Product Brief (DOC / PDF)", "Markdown Studio", "Approved", "Day 2"],
              ["Budget Breakdown (CSV)", "Table Engine", "Verified", "Day 3"],
            ],
          },
          createdAt: now,
          updatedAt: now,
          qaHistory: [],
        },
      ],
      messages: [
        {
          id: "m-rep-1",
          role: "user",
          kind: "setup",
          content: "Build a Q4 launch tracker table ready for Excel and team sharing.",
          timestamp: now,
        },
        {
          id: "m-rep-2",
          role: "assistant",
          kind: "setup",
          content: "Here is your formatted table preview. Use Download for Excel CSV or toggle JSON anytime.",
          toolOutput: reportOutput,
          preview: {
            previewKind: "table",
            documentTitle: "Q4 Launch Summary",
            documentMarkdown: reportTableMarkdown,
            tableHeaders: ["Deliverable", "Owner", "Status", "Target"],
            tableRows: [
              ["Arabic Voiceover Pack", "Voice Studio", "Ready", "Day 1"],
              ["Product Brief (DOC / PDF)", "Markdown Studio", "Approved", "Day 2"],
              ["Budget Breakdown (CSV)", "Table Engine", "Verified", "Day 3"],
            ],
          },
          timestamp: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "starter-infographic-box",
      name: "Infographic_Studio",
      pinned: false,
      studioType: "infographic",
      toolType: "prompt",
      capability: "infographic",
      initialRequest: "Turn any process or summary into a crisp 3-step SVG infographic.",
      agreedInstructions:
        "Summarize any user topic into 3 clear visual steps and generate a high-contrast responsive SVG infographic diagram (viewBox 0 0 640 260).",
      skillMd: buildDefaultSkillMd({
        name: "Infographic_Studio",
        studioType: "infographic",
        toolType: "prompt",
        agreedInstructions:
          "Summarize any topic into 3 clear visual steps and generate a clean SVG infographic diagram (viewBox 0 0 640 260) with no scripts.",
      }),
      exampleText: buildDefaultExampleText({
        name: "Infographic_Studio",
        studioType: "infographic",
      }),
      promptMd: "Turn any process or summary into a crisp 3-step SVG infographic.",
      workspaceYaml: buildDefaultWorkspaceYaml({
        name: "Infographic_Studio",
        studioType: "infographic",
        toolType: "prompt",
      }),
      autoApproveActions: true,
      assets: [],
      actionRuns: [],
      outputs: [
        {
          id: "out-svg-1",
          filename: "workspace_engine.svg",
          previewKind: "image",
          mimeType: "image/svg+xml",
          content: svgMarkup,
          createdAt: now,
        },
      ],
      history: [],
      isConfigured: true,
      lastOutput: svgMarkup,
      panels: [
        {
          id: "panel-infographic-1",
          title: "Workspace Engine Visual",
          kind: "output",
          content: svgMarkup,
          exportFormat: "infographic",
          promptUsed: "Create a 3-step visual diagram explaining how the notebook engine works.",
          preview: {
            previewKind: "image",
            svgMarkup,
            infographicData: starterInfographicData,
            exportFormat: "infographic",
          },
          createdAt: now,
          updatedAt: now,
          qaHistory: [],
        },
      ],
      messages: [
        {
          id: "m-svg-1",
          role: "user",
          kind: "setup",
          content: "Create a 3-step visual diagram explaining how the Workspace Engine works.",
          timestamp: now,
        },
        {
          id: "m-svg-2",
          role: "assistant",
          kind: "setup",
          content: "Created your SVG infographic. Send any topic below to generate a fresh visual.",
          toolOutput: svgMarkup,
          preview: {
            previewKind: "image",
            svgMarkup,
            infographicData: starterInfographicData,
          },
          timestamp: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "starter-code-box",
      name: "Code_Studio",
      pinned: false,
      studioType: "code",
      toolType: "prompt",
      capability: "code",
      initialRequest: "Generate clean, typed TypeScript or web code from plain descriptions.",
      agreedInstructions:
        "Take the user's description or previous code output and produce clean, self-contained, edge-case-safe source code.",
      skillMd: buildDefaultSkillMd({
        name: "Code_Studio",
        studioType: "code",
        toolType: "prompt",
        agreedInstructions:
          "Generate clean, self-contained, well-typed source code with clear naming and edge-case protection.",
      }),
      exampleText: codeContent,
      promptMd: "Generate clean, typed TypeScript or web code from plain descriptions.",
      workspaceYaml: buildDefaultWorkspaceYaml({
        name: "Code_Studio",
        studioType: "code",
        toolType: "prompt",
      }),
      autoApproveActions: true,
      assets: [],
      actionRuns: [],
      outputs: [
        {
          id: "out-code-1",
          filename: "normalizeScore.ts",
          previewKind: "code",
          mimeType: "text/plain",
          content: codeContent,
          createdAt: now,
        },
      ],
      history: [],
      isConfigured: true,
      lastOutput: codeContent,
      panels: [
        {
          id: "panel-code-1",
          title: "normalizeScore.ts",
          kind: "output",
          content: codeContent,
          promptUsed: "Write a TypeScript helper that normalizes an array of numbers between 0 and 1.",
          preview: {
            previewKind: "code",
            codeLanguage: "typescript",
            codeFilename: "normalizeScore.ts",
            codeContent,
          },
          createdAt: now,
          updatedAt: now,
          qaHistory: [],
        },
      ],
      messages: [
        {
          id: "m-code-1",
          role: "user",
          kind: "setup",
          content: "Write a TypeScript helper that normalizes an array of numbers between 0 and 1.",
          timestamp: now,
        },
        {
          id: "m-code-2",
          role: "assistant",
          kind: "setup",
          content: "Here is your typed helper. Send follow-up requirements below to iterate on it.",
          toolOutput: codeContent,
          preview: {
            previewKind: "code",
            codeLanguage: "typescript",
            codeFilename: "normalizeScore.ts",
            codeContent,
          },
          timestamp: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function normalizeBox(raw: Partial<BrixxBox>): BrixxBox {
  const now = new Date().toISOString();
  const name = raw.name || "BRICKS BOX";
  const toolType = raw.toolType === "prompt" ? "prompt" : "json_script";
  const agreedInstructions = raw.agreedInstructions ?? "";

  const rawOutputs = Array.isArray(raw.outputs) ? raw.outputs : [];
  const boundedOutputs = rawOutputs.slice(0, 30).map((out, idx) =>
    idx < 2 ? out : { ...out, audioBase64: undefined }
  );

  const rawMessages = Array.isArray(raw.messages) ? raw.messages : [];
  const msgAudioCutoff = Math.max(0, rawMessages.length - 3);
  const cleanMessages = rawMessages.map((m, idx) => {
    if (!m.preview) return m;
    const cleanLinks = Array.isArray(m.preview.links)
      ? m.preview.links
          .map((l) => {
            const safeUrl = sanitizeHttpUrl(l.url);
            return safeUrl ? { ...l, url: safeUrl } : null;
          })
          .filter((x): x is NonNullable<typeof x> => x !== null)
      : undefined;
    const cleanSvg = m.preview.svgMarkup
      ? sanitizeSvgMarkup(m.preview.svgMarkup)
      : undefined;
    return {
      ...m,
      preview: {
        ...m.preview,
        svgMarkup: cleanSvg,
        links: cleanLinks,
        audioBase64: idx >= msgAudioCutoff ? m.preview.audioBase64 : undefined,
      },
    };
  });

  const rawPanels = Array.isArray(raw.panels) ? raw.panels : [];
  let panels: NotebookPanel[] = rawPanels.map((p, idx) => ({
    id: p.id || `panel-${Date.now()}-${idx}`,
    title: p.title || `Panel ${idx + 1}`,
    kind: p.kind === "output" ? "output" : "note",
    content: typeof p.content === "string" ? p.content : "",
    promptUsed: p.promptUsed,
    exportFormat: p.exportFormat,
    preview: p.preview
      ? {
          ...p.preview,
          svgMarkup: p.preview.svgMarkup
            ? sanitizeSvgMarkup(p.preview.svgMarkup)
            : undefined,
          links: Array.isArray(p.preview.links)
            ? p.preview.links
                .map((l) => {
                  const safeUrl = sanitizeHttpUrl(l.url);
                  return safeUrl ? { ...l, url: safeUrl } : null;
                })
                .filter((x): x is NonNullable<typeof x> => x !== null)
            : undefined,
          audioBase64: idx >= Math.max(0, rawPanels.length - 3) ? p.preview.audioBase64 : undefined,
        }
      : undefined,
    qaHistory: Array.isArray(p.qaHistory)
      ? p.qaHistory.slice(-20).map((turn, tIdx) => ({
          id: turn.id || `qa-${Date.now()}-${tIdx}`,
          question: String(turn.question || ""),
          answer: String(turn.answer || ""),
          action:
            turn.action === "edit" || turn.action === "init" || turn.action === "debug_fix"
              ? turn.action
              : "qa",
          timestamp: turn.timestamp || now,
        }))
      : [],
    createdAt: p.createdAt || now,
    updatedAt: p.updatedAt || now,
  }));

  if (panels.length === 0 && raw.isConfigured) {
    const lastAssistant = [...cleanMessages]
      .reverse()
      .find((m) => m.role === "assistant" && (m.toolOutput || m.content));
    const seedContent =
      lastAssistant?.toolOutput ||
      raw.lastOutput ||
      raw.initialRequest ||
      "";
    if (seedContent.trim() || lastAssistant?.preview) {
      panels = [
        {
          id: `panel-${sanitizeWorkspaceId(raw.id || "box")}-1`,
          title: lastAssistant?.preview?.documentTitle || name || "Starting Note",
          kind:
            lastAssistant?.preview?.previewKind &&
            lastAssistant.preview.previewKind !== "text"
              ? "output"
              : "note",
          content: seedContent,
          promptUsed: raw.promptMd || raw.initialRequest || undefined,
          exportFormat: lastAssistant?.preview?.exportFormat,
          preview: lastAssistant?.preview,
          qaHistory: [],
          createdAt: raw.createdAt || now,
          updatedAt: raw.updatedAt || now,
        },
      ];
    }
  }

  return {
    id: sanitizeWorkspaceId(raw.id || `brixx-${Date.now()}`),
    name,
    pinned: Boolean(raw.pinned),
    studioType: raw.studioType || "general",
    toolType,
    capability:
      raw.capability === "tts" ||
      raw.capability === "infographic" ||
      raw.capability === "code"
        ? raw.capability
        : "general",
    initialRequest: raw.initialRequest ?? "",
    agreedInstructions,
    skillMd:
      raw.skillMd !== undefined &&
      raw.skillMd !== "" &&
      (raw.skillMd.includes("Backend Policy Specification") ||
        ![
          "json-code-studio",
          "arabic-tts-studio",
          "starter-markdown-table-box",
          "starter-infographic-box",
          "starter-code-box",
        ].includes(String(raw.id || "")))
        ? raw.skillMd
        : buildDefaultSkillMd({
            name,
            agreedInstructions: agreedInstructions || raw.skillMd || "",
            studioType: raw.studioType,
            toolType,
          }),
    exampleText:
      raw.exampleText !== undefined && raw.exampleText !== ""
        ? raw.exampleText
        : buildDefaultExampleText({
            name,
            studioType: raw.studioType,
            agreedInstructions,
          }),
    promptMd: raw.promptMd ?? raw.initialRequest ?? "",
    workspaceYaml:
      raw.workspaceYaml !== undefined && raw.workspaceYaml !== ""
        ? raw.workspaceYaml
        : buildDefaultWorkspaceYaml({ name, studioType: raw.studioType, toolType }),
    autoApproveActions: raw.autoApproveActions ?? true,
    assets: Array.isArray(raw.assets) ? raw.assets : [],
    actionRuns: Array.isArray(raw.actionRuns) ? raw.actionRuns : [],
    outputs: boundedOutputs,
    history: Array.isArray(raw.history) ? raw.history.slice(0, 30) : [],
    panels,
    isConfigured: Boolean(raw.isConfigured),
    lastOutput: raw.lastOutput ?? "",
    messages: cleanMessages,
    createdAt: raw.createdAt || now,
    updatedAt: raw.updatedAt || now,
  };
}

class BrixxStore {
  private boxes: BrixxBox[] = [];
  private writeQueue: Promise<void> = Promise.resolve();

  constructor() {
    this.load();
  }

  private load() {
    try {
      if (fs.existsSync(STORE_FILE)) {
        const raw = fs.readFileSync(STORE_FILE, "utf-8");
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const normalized = parsed.map(normalizeBox);
          const starters = createStarterBricksBoxes();
          const hasArabicStudio = normalized.some((b) => b.id === "arabic-tts-studio");
          const hasJsonCodeStudio = normalized.some((b) => b.id === "json-code-studio");

          if (!hasArabicStudio || !hasJsonCodeStudio) {
            const toPrepend: BrixxBox[] = [];
            if (!hasJsonCodeStudio) {
              const jsonStarter = starters.find((b) => b.id === "json-code-studio");
              if (jsonStarter) toPrepend.push(jsonStarter);
            }
            if (!hasArabicStudio) {
              const arabicStarter = starters.find((b) => b.id === "arabic-tts-studio");
              const reportStarter = starters.find((b) => b.id === "starter-markdown-table-box");
              if (arabicStarter) toPrepend.push(arabicStarter);
              if (reportStarter && !normalized.some((b) => b.id === "starter-markdown-table-box")) {
                toPrepend.push(reportStarter);
              }
            }
            this.boxes = [...toPrepend, ...normalized.filter((b) => b.isConfigured)];
            this.persist();
            return;
          }
          const hasConfigured = normalized.some((b) => b.isConfigured);
          if (hasConfigured) {
            this.boxes = normalized;
            return;
          }
        }
      }
    } catch (err) {
      console.warn("[brixxStore] Failed to load persisted boxes, starting with starter set:", err);
    }
    this.boxes = createStarterBricksBoxes();
    this.persist();
  }

  private persist() {
    const snapshot = JSON.stringify(this.boxes);
    this.writeQueue = this.writeQueue
      .then(async () => {
        await fs.promises.mkdir(DATA_DIR, { recursive: true });
        const tmpFile = `${STORE_FILE}.tmp`;
        await fs.promises.writeFile(tmpFile, snapshot, "utf-8");
        await fs.promises.rename(tmpFile, STORE_FILE);
      })
      .catch((err) => {
        console.warn("[brixxStore] Failed to persist boxes:", err);
      });
  }

  list(): BrixxBox[] {
    return this.boxes;
  }

  get(id: string): BrixxBox | undefined {
    return this.boxes.find((b) => b.id === id);
  }

  upsert(box: BrixxBox): BrixxBox {
    const updated = normalizeBox({
      ...box,
      updatedAt: new Date().toISOString(),
    });
    const idx = this.boxes.findIndex((b) => b.id === updated.id);
    if (idx >= 0) {
      this.boxes[idx] = updated;
    } else {
      this.boxes.unshift(updated);
    }
    this.persist();
    return updated;
  }

  clone(id: string): BrixxBox | null {
    const source = this.get(id);
    if (!source) return null;
    const now = new Date().toISOString();
    const cloned = normalizeBox({
      ...structuredClone(source),
      id: `brixx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${source.name}_Copy`,
      pinned: false,
      createdAt: now,
      updatedAt: now,
    });
    this.boxes.unshift(cloned);
    this.persist();
    return cloned;
  }

  delete(id: string): BrixxBox[] {
    this.boxes = this.boxes.filter((b) => b.id !== id);
    if (this.boxes.length === 0) {
      this.boxes = createStarterBricksBoxes();
    }
    this.persist();
    return this.boxes;
  }
}

export const brixxStore = new BrixxStore();
