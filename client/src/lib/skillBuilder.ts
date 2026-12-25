import type { ToolType } from "@shared/schema";

export type SetupItemCategory =
  | "role"
  | "structure"
  | "behavior"
  | "constraint"
  | "output";

export interface NotebookSetupItem {
  id: string;
  category: SetupItemCategory;
  text: string;
}

export type SkillStructureId =
  | "overview"
  | "inputs"
  | "workflow"
  | "output_format"
  | "constraints"
  | "examples";

export type ExecutionStyle = "copilot" | "auto" | "approval";
export type OutputMode = "markdown" | "json" | "code" | "tts";
export type ToneMode = "auto" | "concise" | "bilingual" | "detailed";

export interface NotebookBehaviorConfig {
  executionStyle: ExecutionStyle;
  outputMode: OutputMode;
  tone: ToneMode;
}

export const ITEM_CATEGORY_META: Array<{
  id: SetupItemCategory;
  label: string;
  placeholder: string;
}> = [
  {
    id: "role",
    label: "Role",
    placeholder: "e.g. Act as an editorial & code notebook copilot...",
  },
  {
    id: "structure",
    label: "Structure",
    placeholder: "e.g. Organize answers into Summary, Steps, and Next Actions...",
  },
  {
    id: "behavior",
    label: "Behavior",
    placeholder: "e.g. Proofread spelling & preserve formatting automatically...",
  },
  {
    id: "output",
    label: "Output",
    placeholder: "e.g. Deliver clean Markdown or valid JSON ready to export...",
  },
  {
    id: "constraint",
    label: "Rule",
    placeholder: "e.g. Never invent missing data or alter unselected sections...",
  },
];

export const SKILL_STRUCTURE_OPTIONS: Array<{
  id: SkillStructureId;
  label: string;
  description: string;
}> = [
  {
    id: "overview",
    label: "Overview & Role",
    description: "Identity, mission & scope",
  },
  {
    id: "inputs",
    label: "Input Contract",
    description: "Notes, selections & assets",
  },
  {
    id: "workflow",
    label: "Workflow Steps",
    description: "Ordered reasoning & actions",
  },
  {
    id: "output_format",
    label: "Output Format",
    description: "Deliverable layout & schema",
  },
  {
    id: "constraints",
    label: "Constraints & Guardrails",
    description: "Accuracy & quality limits",
  },
  {
    id: "examples",
    label: "Reference & Edge Cases",
    description: "Fallback handling rules",
  },
];

export const EXECUTION_STYLE_OPTIONS: Array<{
  id: ExecutionStyle;
  label: string;
  note: string;
}> = [
  { id: "copilot", label: "Copilot Editor", note: "Edit & refine inline" },
  { id: "auto", label: "Auto-Execute", note: "Run steps automatically" },
  { id: "approval", label: "Approval Gate", note: "Confirm plan before run" },
];

export const OUTPUT_MODE_OPTIONS: Array<{
  id: OutputMode;
  label: string;
  toolType: ToolType;
}> = [
  { id: "markdown", label: "Clean Note / MD", toolType: "prompt" },
  { id: "json", label: "Structured JSON", toolType: "json_script" },
  { id: "code", label: "Code & Preview", toolType: "json_script" },
  { id: "tts", label: "Arabic / Voice TTS", toolType: "json_script" },
];

export const TONE_MODE_OPTIONS: Array<{
  id: ToneMode;
  label: string;
}> = [
  { id: "auto", label: "Adaptive (Auto)" },
  { id: "concise", label: "Concise & Direct" },
  { id: "bilingual", label: "Bilingual (AR / EN)" },
  { id: "detailed", label: "Structured Analyst" },
];

export interface AutocompleteSuggestion {
  id: string;
  category: SetupItemCategory;
  label: string;
  text: string;
  keywords: string[];
}

export const AUTOCOMPLETE_SUGGESTIONS: AutocompleteSuggestion[] = [
  {
    id: "ac-role-editor",
    category: "role",
    label: "Clear Note Copilot",
    text: "Operate as a distraction-free notebook copilot that organizes drafts without losing author voice.",
    keywords: ["note", "notebook", "editor", "writer", "role", "draft", "copilot"],
  },
  {
    id: "ac-role-json",
    category: "role",
    label: "Synced JSON & Preview Architect",
    text: "Maintain a structured JSON source of truth that keeps output, HTML preview, and code aligned.",
    keywords: ["json", "code", "preview", "schema", "sync", "role", "architect"],
  },
  {
    id: "ac-role-arabic-tts",
    category: "role",
    label: "Arabic Narration Specialist",
    text: "Prepare Egyptian & Modern Standard Arabic scripts with clean punctuation ready for natural speech.",
    keywords: ["arabic", "tts", "voice", "audio", "speech", "narration", "عربي"],
  },
  {
    id: "ac-struct-sections",
    category: "structure",
    label: "Numbered Executive Sections",
    text: "Break deliverables into numbered sections (Overview, Findings, Action Items) with crisp bullets.",
    keywords: ["structure", "sections", "numbered", "headings", "executive", "organize"],
  },
  {
    id: "ac-struct-table",
    category: "structure",
    label: "Comparison Table & CSV",
    text: "Organize structured comparisons into balanced columns ready for Markdown preview and CSV export.",
    keywords: ["table", "csv", "excel", "columns", "matrix", "structure"],
  },
  {
    id: "ac-beh-proofread",
    category: "behavior",
    label: "Auto-Fix Spelling & Clarity",
    text: "Fix spelling, punctuation, and phrasing issues automatically while preserving the user's language.",
    keywords: ["fix", "spelling", "grammar", "proofread", "rewrite", "clarity", "behavior"],
  },
  {
    id: "ac-beh-selection",
    category: "behavior",
    label: "Respect Highlighted Selection",
    text: "When text is highlighted, modify only the selected range and keep surrounding content untouched.",
    keywords: ["select", "selection", "highlight", "area", "partial", "inline", "behavior"],
  },
  {
    id: "ac-beh-arabic-norm",
    category: "behavior",
    label: "Normalize Arabic Punctuation",
    text: "Strip extra tatweel characters and apply clean Arabic punctuation (، ؛ ؟ .) for smooth reading.",
    keywords: ["arabic", "tatweel", "punctuation", "normalize", "speech", "tts"],
  },
  {
    id: "ac-out-md",
    category: "output",
    label: "Clean Scannable Markdown",
    text: "Return clean Markdown with clear H2 headings, short bullets, and zero conversational filler.",
    keywords: ["markdown", "output", "clean", "format", "document", "md"],
  },
  {
    id: "ac-out-json",
    category: "output",
    label: "Validated JSON Payload",
    text: "Emit strictly valid, indented 2-space JSON with consistent keys and no trailing commentary.",
    keywords: ["json", "valid", "output", "schema", "payload", "script"],
  },
  {
    id: "ac-con-truth",
    category: "constraint",
    label: "No Fabricated Facts",
    text: "Never invent metrics, URLs, or claims that are absent from user notes or workspace assets.",
    keywords: ["rule", "constraint", "truth", "facts", "verify", "guardrail", "hallucinate"],
  },
  {
    id: "ac-con-concise",
    category: "constraint",
    label: "Preserve Unchanged Context",
    text: "Keep existing structure, variables, and terminology intact unless explicitly asked to replace them.",
    keywords: ["preserve", "keep", "constraint", "context", "rule", "unchanged"],
  },
];

export function filterAutocompleteSuggestions(
  query: string,
  existingTexts: string[]
): AutocompleteSuggestion[] {
  const existingSet = new Set(existingTexts.map((t) => t.trim().toLowerCase()));
  const cleanQuery = query.trim().replace(/^[/#]/, "").toLowerCase();

  return AUTOCOMPLETE_SUGGESTIONS.filter((item) => {
    if (existingSet.has(item.text.trim().toLowerCase())) return false;
    if (!cleanQuery) return true;
    return (
      item.label.toLowerCase().includes(cleanQuery) ||
      item.text.toLowerCase().includes(cleanQuery) ||
      item.category.toLowerCase().includes(cleanQuery) ||
      item.keywords.some((k) => k.includes(cleanQuery))
    );
  }).slice(0, 6);
}

export function buildOrganizedSkillMd(params: {
  notebookName: string;
  items: NotebookSetupItem[];
  structures: SkillStructureId[];
  behavior: NotebookBehaviorConfig;
}): string {
  const title = params.notebookName.trim() || "Untitled Notebook";
  const structures: SkillStructureId[] =
    params.structures.length > 0
      ? params.structures
      : ["overview", "workflow", "output_format", "constraints"];

  const execLabel =
    EXECUTION_STYLE_OPTIONS.find((o) => o.id === params.behavior.executionStyle)?.label ||
    "Copilot Editor";
  const outputLabel =
    OUTPUT_MODE_OPTIONS.find((o) => o.id === params.behavior.outputMode)?.label ||
    "Clean Note / MD";
  const toneLabel =
    TONE_MODE_OPTIONS.find((o) => o.id === params.behavior.tone)?.label ||
    "Adaptive (Auto)";

  const byCat = (cat: SetupItemCategory) =>
    params.items.filter((i) => i.category === cat && i.text.trim().length > 0);

  const lines: string[] = [
    `# ${title} — Skill Specification`,
    ``,
    `> **Artifact:** \`skill.md\` · **Execution:** ${execLabel} · **Output:** ${outputLabel} · **Tone:** ${toneLabel}`,
    ``,
  ];

  let sectionNum = 1;

  if (structures.includes("overview")) {
    const roleItems = byCat("role");
    lines.push(`## ${sectionNum++}. Overview & Role`);
    if (roleItems.length > 0) {
      roleItems.forEach((it) => lines.push(`- ${it.text.trim()}`));
    } else {
      lines.push(
        `- Act as the dedicated notebook copilot for **${title}**, tuned for **${outputLabel}**.`,
        `- Operate in **${execLabel}** mode with a **${toneLabel}** voice.`
      );
    }
    lines.push("");
  }

  if (structures.includes("inputs")) {
    const structItems = byCat("structure");
    lines.push(`## ${sectionNum++}. Input Contract`);
    lines.push(
      `- Accept freeform notes, highlighted inline selections, and attached workspace \`assets/\`.`,
      `- Treat highlighted ranges as targeted edit scopes while preserving surrounding context.`
    );
    structItems.forEach((it) => lines.push(`- ${it.text.trim()}`));
    lines.push("");
  }

  if (structures.includes("workflow")) {
    const behaviorItems = byCat("behavior");
    const structItems = !structures.includes("inputs") ? byCat("structure") : [];
    lines.push(`## ${sectionNum++}. Workflow & Behavior`);
    if (params.behavior.executionStyle === "approval") {
      lines.push(`1. Propose an explicit step plan and await approval before modifying outputs.`);
    } else if (params.behavior.executionStyle === "auto") {
      lines.push(`1. Read active \`skill.md\` rules and execute requested steps end-to-end.`);
    } else {
      lines.push(`1. Analyze the active note or selected text inline before applying precise edits.`);
    }
    lines.push(`2. Keep formatting, terminology, and language consistent (**${toneLabel}**).`);
    behaviorItems.forEach((it) => lines.push(`- ${it.text.trim()}`));
    structItems.forEach((it) => lines.push(`- ${it.text.trim()}`));
    lines.push("");
  }

  if (structures.includes("output_format")) {
    const outItems = byCat("output");
    lines.push(`## ${sectionNum++}. Output Format (${outputLabel})`);
    if (outItems.length > 0) {
      outItems.forEach((it) => lines.push(`- ${it.text.trim()}`));
    } else if (params.behavior.outputMode === "json") {
      lines.push(
        `- Return strictly valid, 2-space formatted JSON matching the requested schema.`,
        `- Keep preview-ready fields aligned with raw JSON properties.`
      );
    } else if (params.behavior.outputMode === "code") {
      lines.push(
        `- Produce clean, typed source code paired with live preview markup and filename metadata.`,
        `- Avoid unused imports, placeholders, or unescaped markup.`
      );
    } else if (params.behavior.outputMode === "tts") {
      lines.push(
        `- Deliver natural spoken scripts with verified punctuation and stripped markdown symbols.`,
        `- Support seamless Arabic normalization and live WAV audio playback.`
      );
    } else {
      lines.push(
        `- Format notes with crisp headings, balanced bullet lists, and clean emphasis.`,
        `- Keep outputs ready to copy, download, or iterate on directly in the notebook canvas.`
      );
    }
    lines.push("");
  }

  if (structures.includes("constraints")) {
    const constraintItems = byCat("constraint");
    lines.push(`## ${sectionNum++}. Constraints & Hierarchy`);
    constraintItems.forEach((it) => lines.push(`- ${it.text.trim()}`));
    lines.push(
      `1. Safety boundaries & notebook operating rules`,
      `2. This \`skill.md\` specification`,
      `3. Current \`prompt.md\` task or inline edit selection`
    );
    lines.push("");
  }

  if (structures.includes("examples")) {
    lines.push(`## ${sectionNum++}. Edge Cases & Fallbacks`);
    lines.push(
      `- If a prompt is brief or ambiguous, expand it cleanly using workspace context before running.`,
      `- Preserve untouched sections verbatim whenever a partial selection is refined.`
    );
    lines.push("");
  }

  // Catch-all if user added custom items whose structure section was unchecked
  const orphans = params.items.filter((it) => {
    if (!it.text.trim()) return false;
    if (it.category === "role" && !structures.includes("overview")) return true;
    if (it.category === "structure" && !structures.includes("inputs") && !structures.includes("workflow")) return true;
    if (it.category === "behavior" && !structures.includes("workflow")) return true;
    if (it.category === "output" && !structures.includes("output_format")) return true;
    if (it.category === "constraint" && !structures.includes("constraints")) return true;
    return false;
  });
  if (orphans.length > 0) {
    lines.push(`## ${sectionNum++}. Custom Notebook Notes`);
    orphans.forEach((it) => lines.push(`- [${it.category}] ${it.text.trim()}`));
    lines.push("");
  }

  return lines.join("\n").trim();
}

export interface ParsedSkillSection {
  numberBadge: string;
  heading: string;
  bullets: Array<{
    kind: "bullet" | "ordered" | "text";
    marker?: string;
    text: string;
  }>;
}

export interface ParsedSkillDocument {
  title: string;
  metadata: Array<{ label: string; value: string }>;
  introLines: string[];
  sections: ParsedSkillSection[];
}

export function parseSkillMdDocument(rawSkillMd: string): ParsedSkillDocument {
  const lines = (rawSkillMd || "").split(/\r?\n/);
  let title = "skill.md";
  const metadata: Array<{ label: string; value: string }> = [];
  const introLines: string[] = [];
  const sections: ParsedSkillSection[] = [];
  let currentSection: ParsedSkillSection | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith("# ") && title === "skill.md") {
      title = line.slice(2).trim();
      continue;
    }

    if (line.startsWith(">")) {
      const cleanQuote = line.replace(/^>\s*/, "");
      const parts = cleanQuote.split("·").map((p) => p.trim()).filter(Boolean);
      let matchedMeta = false;
      for (const part of parts) {
        const kv = part.match(/^\*\*(.+?):\*\*\s*(.+)$/);
        if (kv) {
          matchedMeta = true;
          metadata.push({
            label: kv[1].trim(),
            value: kv[2].replace(/`/g, "").trim(),
          });
        }
      }
      if (!matchedMeta && cleanQuote) {
        introLines.push(cleanQuote);
      }
      continue;
    }

    const hMatch = line.match(/^#{2,3}\s+(.*)$/);
    if (hMatch) {
      const rawHeading = hMatch[1].trim();
      const numMatch = rawHeading.match(/^(\d+)[.)]\s*(.+)$/);
      currentSection = {
        numberBadge: numMatch
          ? numMatch[1].padStart(2, "0")
          : String(sections.length + 1).padStart(2, "0"),
        heading: numMatch ? numMatch[2].trim() : rawHeading,
        bullets: [],
      };
      sections.push(currentSection);
      continue;
    }

    const bulletMatch = line.match(/^[-*]\s+(.+)$/);
    const orderedMatch = line.match(/^(\d+[.)])\s+(.+)$/);

    const itemEntry: ParsedSkillSection["bullets"][number] = bulletMatch
      ? { kind: "bullet", text: bulletMatch[1].trim() }
      : orderedMatch
        ? { kind: "ordered", marker: orderedMatch[1], text: orderedMatch[2].trim() }
        : { kind: "text", text: line };

    if (currentSection) {
      currentSection.bullets.push(itemEntry);
    } else {
      introLines.push(line);
    }
  }

  return { title, metadata, introLines, sections };
}
