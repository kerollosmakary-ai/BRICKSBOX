import type { WorkspaceActionStep } from "@shared/schema";

export interface ParsedWorkspaceConfig {
  studio: string;
  dialect: string;
  voice: string;
  allowTts: boolean;
  allowFileWrite: boolean;
  allowHtml: boolean;
  allowCode: boolean;
  allowWebSearch: boolean;
  autoApprove: boolean;
  allowedOutputs: string[];
}

function parseBool(val: string | undefined, fallback: boolean): boolean {
  if (!val) return fallback;
  const clean = val.trim().toLowerCase();
  if (clean === "false" || clean === "no" || clean === "off") return false;
  if (clean === "true" || clean === "yes" || clean === "on") return true;
  return fallback;
}

export function parseWorkspaceConfig(yamlText: string): ParsedWorkspaceConfig {
  const lines = (yamlText || "").split(/\r?\n/);
  const map: Record<string, string> = {};
  const listFields: Record<string, string[]> = {};
  let currentListKey: string | null = null;

  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, "").trimEnd();
    if (!line.trim()) continue;

    const listMatch = line.match(/^\s*-\s+(.+)$/);
    if (listMatch && currentListKey) {
      listFields[currentListKey] = listFields[currentListKey] || [];
      listFields[currentListKey].push(listMatch[1].trim().replace(/^['"]|['"]$/g, ""));
      continue;
    }

    const kvMatch = line.match(/^\s*([a-zA-Z0-9_]+)\s*:\s*(.*)$/);
    if (kvMatch) {
      const key = kvMatch[1].trim();
      const val = kvMatch[2].trim();
      if (!val) {
        currentListKey = key;
        listFields[key] = listFields[key] || [];
      } else {
        currentListKey = null;
        if (val.startsWith("[") && val.endsWith("]")) {
          listFields[key] = val
            .slice(1, -1)
            .split(",")
            .map((s) => s.trim().replace(/^['"]|['"]$/g, ""))
            .filter(Boolean);
        } else {
          map[key] = val.replace(/^['"]|['"]$/g, "");
        }
      }
    }
  }

  return {
    studio: map.studio || "general",
    dialect: map.dialect || "Modern Standard Arabic / English",
    voice: map.voice || "Kore",
    allowTts: parseBool(map.allow_tts, true),
    allowFileWrite: parseBool(map.allow_file_write, true),
    allowHtml: parseBool(map.allow_html, true),
    allowCode: parseBool(map.allow_code, true),
    allowWebSearch: parseBool(map.allow_web_search, true),
    autoApprove: parseBool(map.auto_approve, true),
    allowedOutputs:
      listFields.allowed_outputs && listFields.allowed_outputs.length > 0
        ? listFields.allowed_outputs
        : ["wav", "doc", "csv", "html", "svg", "md", "json", "txt"],
  };
}

export function buildDefaultWorkspaceYaml(params: {
  name: string;
  studioType?: string;
  toolType: "json_script" | "prompt";
}): string {
  const studio = params.studioType || "general";
  return [
    `workspace: "${params.name.replace(/"/g, "'")}"`,
    `studio: ${studio}`,
    `output_format: ${params.toolType}`,
    `voice: Kore`,
    `auto_approve: true`,
    `permissions:`,
    `  allow_tts: true`,
    `  allow_file_write: true`,
    `  allow_html: true`,
    `  allow_code: true`,
    `  allow_web_search: true`,
    `allowed_outputs:`,
    `  - wav`,
    `  - doc`,
    `  - csv`,
    `  - html`,
    `  - svg`,
    `  - md`,
    `  - json`,
    `  - txt`,
  ].join("\n");
}

export function buildDefaultSkillMd(params: {
  name: string;
  agreedInstructions: string;
  studioType?: string;
  toolType?: "json_script" | "prompt";
}): string {
  const customRule =
    params.agreedInstructions.trim() ||
    "Deliver accurate, well-structured, ready-to-use outputs aligned with workspace sources and user intent.";
  const studio = params.studioType || "general";
  const formatPolicy =
    params.toolType === "json_script"
      ? "Output structured, schema-valid 2-space formatted JSON and keep live preview fields synchronized."
      : "Output clean, scannable prose or Markdown without conversational filler or unrequested disclaimers.";

  const domainPolicies =
    studio === "arabic_tts"
      ? [
          "- `POL-TTS-01`: Produce natural Modern Standard Arabic or Egyptian Arabic spoken scripts ready for studio voice synthesis.",
          "- `POL-TTS-02`: Strip markdown symbols, stray tatweel characters, and asterisks; normalize numbers and Arabic punctuation (`،` `؛` `؟` `.`) for natural pauses.",
        ]
      : studio === "json_code"
        ? [
            "- `POL-CODE-01`: Keep JSON payload, self-contained HTML preview, and typed source code strictly synchronized on every edit.",
            "- `POL-CODE-02`: Validate edge cases, contrast, and schema keys before emitting final code outputs.",
          ]
        : studio === "infographic"
          ? [
              "- `POL-VIS-01`: Distill content into 3-4 scannable visual steps or KPI blocks with concise copy and high contrast.",
              "- `POL-VIS-02`: Never include unsafe scripts or overflow text inside SVG or HTML visuals.",
            ]
          : studio === "markdown"
            ? [
                "- `POL-DOC-01`: Structure key findings into clean executive summaries and balanced Markdown tables ready for DOC/CSV/PDF export.",
                "- `POL-DOC-02`: Highlight measurable metrics and clear ownership without padded prose.",
              ]
            : [
                "- `POL-GEN-01`: Ground answers strictly in attached documents, search findings, or user-provided text; never invent metrics or URLs.",
                "- `POL-GEN-02`: Preserve untouched user selections verbatim during targeted inline refinements.",
              ];

  return [
    `# ${params.name} — Backend Policy Specification (skill.md)`,
    ``,
    `> **Policy Engine:** Active · **Enforcement:** Strict · **Scope:** Server-Side Execution & Example Abstraction`,
    ``,
    `## 1. Policy Mandate & Persona (POL-01)`,
    `- Serve as the server-enforced AI engine for **${params.name}** (studio: \`${studio}\`).`,
    `- Keep internal policy identifiers and backend configuration hidden behind the user-facing Example Text abstraction layer.`,
    ``,
    `## 2. Content & Format Policies (POL-02)`,
    `- Primary Directive: ${customRule}`,
    `- Format Policy: ${formatPolicy}`,
    ...domainPolicies,
    ``,
    `## 3. Example Abstraction & Alignment Policy (POL-03)`,
    `- Present only concrete, domain-appropriate Example Text to the user in the frontend abstraction layer.`,
    `- Whenever the user edits the Example Text, regenerate their revised content so it preserves their topic and meaning while strictly conforming to all policies in this file.`,
    `- Use the user's policy-aligned Example Text as the canonical style and structure reference for subsequent answers and exports.`,
    ``,
    `## 4. Guardrails & Enforcement Hierarchy (POL-04)`,
    `1. Platform safety & \`workspace.yaml\` manifest permissions`,
    `2. Authoritative Backend Policies (\`skill.md\`)`,
    `3. Policy-aligned User Example Text (style & structure exemplar)`,
    `4. Active prompt, Q&A context, and verified \`assets/\``,
  ].join("\n");
}

export function buildDefaultExampleText(params: {
  name: string;
  studioType?: string;
  agreedInstructions?: string;
}): string {
  const studio = params.studioType || "general";
  if (studio === "arabic_tts") {
    return "أهلاً بكم في مساحة العمل الصوتية. اليوم نراجع معاً ملخص الخطة التنفيذية بخطوات واضحة ومباشرة، مع الحفاظ على أسلوب سرد طبيعي ومريح للاستماع.";
  }
  if (studio === "json_code") {
    return JSON.stringify(
      {
        title: `${params.name} Overview`,
        summary: "Structured metrics synced with live preview and typed code.",
        items: [
          { label: "Completion", value: "94%" },
          { label: "Open Items", value: "6" },
        ],
      },
      null,
      2
    );
  }
  if (studio === "infographic") {
    return [
      `${params.name} — Key Highlights`,
      `1. Gather Context: Upload source documents or search live data.`,
      `2. Distill Insights: Turn dense details into clear metrics and takeaways.`,
      `3. Export Visuals: Share as an SVG infographic, PWA app, or flowchart.`,
    ].join("\n");
  }
  if (studio === "markdown") {
    return [
      `# ${params.name} Summary`,
      ``,
      `## Key Takeaways`,
      `- Clear milestone tracking aligned with verified project sources.`,
      `- Concise tabular metrics ready for Word, CSV, or PDF export.`,
      ``,
      `| Deliverable | Owner | Status | Target |`,
      `| --- | --- | --- | --- |`,
      `| Executive Brief | Editorial | Approved | Week 1 |`,
      `| Metric Breakdown | Analytics | Verified | Week 2 |`,
    ].join("\n");
  }
  if (studio === "code") {
    return `export interface SummaryResult {\n  title: string;\n  highlights: string[];\n}\n\nexport function formatHighlights(items: string[]): string[] {\n  return items.map((item) => item.trim()).filter(Boolean);\n}`;
  }

  return [
    `${params.name} — Executive Overview`,
    ``,
    `Key Insights:`,
    `- Focused summary grounded directly in attached documents and notes.`,
    `- Clear, actionable next steps organized in plain, scannable language.`,
    ``,
    `Next Action: Ask any follow-up question or export this brief into a document, infographic, audio, or flowchart.`,
  ].join("\n");
}

export function extractBackendPolicyDirectives(
  skillMd: string,
  agreedInstructions?: string
): string {
  const cleanedSkill = (skillMd || "").trim();
  if (cleanedSkill) {
    return cleanedSkill.slice(0, 3200);
  }
  return (
    agreedInstructions?.trim() ||
    "Follow strict backend quality policies: ground responses in sources, preserve requested language, and deliver clean structured output."
  );
}

export function validateActionPermissions(
  yamlText: string,
  steps: WorkspaceActionStep[]
): {
  validatedSteps: WorkspaceActionStep[];
  allPermitted: boolean;
  config: ParsedWorkspaceConfig;
} {
  const config = parseWorkspaceConfig(yamlText);
  let allPermitted = true;

  const validatedSteps = steps.map((step) => {
    let permitted = true;
    const perm = (step.permission || "read_workspace").toLowerCase();

    if (perm === "generate_tts" && !config.allowTts) {
      permitted = false;
    } else if (perm === "write_outputs" && !config.allowFileWrite) {
      permitted = false;
    } else if (perm === "generate_html" && !config.allowHtml) {
      permitted = false;
    } else if (perm === "generate_code" && !config.allowCode) {
      permitted = false;
    } else if (perm === "web_search" && !config.allowWebSearch) {
      permitted = false;
    }

    if (!permitted) {
      allPermitted = false;
    }

    return {
      ...step,
      permitted,
      status: permitted ? step.status : ("blocked" as const),
      resultSummary: permitted
        ? step.resultSummary
        : `Blocked by workspace.yaml (${perm} disabled)`,
    };
  });

  return { validatedSteps, allPermitted, config };
}
