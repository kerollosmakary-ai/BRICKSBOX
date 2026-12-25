import type { CustomSlashPrompt } from "@/lib/bricksPrefs";

export type SlashActionScope = "span" | "document_or_selection" | "create";

export interface DetectedSlashAction {
  command: string;
  normalizedCommand: string;
  prompt: string;
  rawMatch: string;
  matchStart: number;
  matchEnd: number;
  scope: SlashActionScope;
  autoTrigger: boolean;
  label: string;
  createData?: {
    commandName: string;
    description: string;
  };
}

export interface SlashMenuSuggestion {
  command: string;
  insertText: string;
  label: string;
  hint: string;
  executeImmediately?: boolean;
  isCustom?: boolean;
}

export interface SelectionChangePromptOption {
  id: string;
  label: string;
  command: string;
  prompt: string;
  isCustom?: boolean;
}

export const SLASH_COMMAND_CATALOG: SlashMenuSuggestion[] = [
  {
    command: "ai",
    insertText: "/ai: ",
    label: "/ai: … :",
    hint: "Generate & replace inline",
  },
  {
    command: "proofread",
    insertText: "/proofread",
    label: "/proofread",
    hint: "Select all & proofread",
    executeImmediately: true,
  },
  {
    command: "summarize",
    insertText: "/summarize",
    label: "/summarize",
    hint: "Summarize text or sources",
    executeImmediately: true,
  },
  {
    command: "rewrite",
    insertText: "/rewrite: ",
    label: "/rewrite: … :",
    hint: "Rewrite all text cleanly",
  },
  {
    command: "fix",
    insertText: "/fix",
    label: "/fix",
    hint: "Repair syntax & formatting",
    executeImmediately: true,
  },
  {
    command: "shorten",
    insertText: "/shorten",
    label: "/shorten",
    hint: "Condense text",
    executeImmediately: true,
  },
  {
    command: "expand",
    insertText: "/expand",
    label: "/expand",
    hint: "Add detail",
    executeImmediately: true,
  },
  {
    command: "translate",
    insertText: "/translate: ",
    label: "/translate: … :",
    hint: "Translate text",
  },
  {
    command: "create",
    insertText: "/create: ",
    label: "/create: name and description …:",
    hint: "Save reusable /prompt",
  },
];

export const BUILTIN_SELECTION_CHANGE_PROMPTS: SelectionChangePromptOption[] = [
  {
    id: "sel-proofread",
    label: "Proofread",
    command: "proofread",
    prompt: "",
  },
  {
    id: "sel-clearer",
    label: "Clearer",
    command: "rewrite",
    prompt: "Rewrite this selection so it is clearer, smoother, and easier to read while keeping the exact meaning.",
  },
  {
    id: "sel-shorten",
    label: "Shorter",
    command: "shorten",
    prompt: "",
  },
  {
    id: "sel-expand",
    label: "Expand",
    command: "expand",
    prompt: "",
  },
  {
    id: "sel-bullets",
    label: "Bullets",
    command: "bullets",
    prompt: "",
  },
  {
    id: "sel-formal",
    label: "Formal Tone",
    command: "rewrite",
    prompt: "Rewrite this selection in a polished, formal professional tone.",
  },
  {
    id: "sel-fix",
    label: "Fix Formatting",
    command: "fix",
    prompt: "",
  },
];

const DOCUMENT_TRANSFORM_COMMANDS = new Set([
  "profread",
  "proofread",
  "proof",
  "grammar",
  "fix",
  "debug",
  "clean",
  "summarize",
  "summary",
  "tldr",
  "expand",
  "elaborate",
  "detail",
  "shorten",
  "concise",
  "brief",
  "bullets",
  "bullet",
  "list",
  "rewrite",
  "rephrase",
  "tone",
  "polish",
  "translate",
  "tr",
]);

const SPAN_ONLY_COMMANDS = new Set(["ai", "ask", "q"]);

function normalizeCommandName(raw: string): string {
  const c = raw.trim().toLowerCase().replace(/^\/+/, "");
  if (c === "profread" || c === "proof" || c === "grammar") return "proofread";
  if (c === "q") return "ask";
  if (c === "summary" || c === "tldr") return "summarize";
  if (c === "debug" || c === "clean") return "fix";
  if (c === "rephrase" || c === "tone" || c === "polish") return "rewrite";
  if (c === "tr") return "translate";
  if (c === "elaborate" || c === "detail") return "expand";
  if (c === "concise" || c === "brief") return "shorten";
  if (c === "bullet" || c === "list") return "bullets";
  return c;
}

export function sanitizeCustomCommandSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^\/+/, "")
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 28);
}

/**
 * Parses `/create: <prompt name> and description <nlp>` and friendly separator variants:
 * - "name and description turn text into concise KPIs"
 * - "name - turn text into concise KPIs"
 * - "name | turn text into concise KPIs"
 * - "name: turn text into concise KPIs"
 * - "name turn text into concise KPIs"
 */
export function parseCreatePromptPayload(rawPayload: string): {
  commandName: string;
  description: string;
} | null {
  const clean = rawPayload.trim().replace(/:+$/, "").trim();
  if (!clean) return null;

  // 1) "<name> and description <nlp>" or "<name> description: <nlp>"
  const andDescMatch = clean.match(
    /^\/?([a-zA-Z][a-zA-Z0-9_-]{0,30})\s+(?:and\s+description|description|desc)\s*:?\s+(.+)$/i
  );
  if (andDescMatch) {
    const commandName = sanitizeCustomCommandSlug(andDescMatch[1]);
    const description = andDescMatch[2].trim();
    if (commandName && description.length >= 2) {
      return { commandName, description };
    }
  }

  // 2) "<name> : <nlp>" or "<name> - <nlp>" or "<name> | <nlp>" or "<name> => <nlp>"
  const sepMatch = clean.match(
    /^\/?([a-zA-Z][a-zA-Z0-9_-]{0,30})\s*(?:[-|:=>]+)\s*(.+)$/
  );
  if (sepMatch) {
    const commandName = sanitizeCustomCommandSlug(sepMatch[1]);
    const description = sepMatch[2].trim();
    if (commandName && description.length >= 2) {
      return { commandName, description };
    }
  }

  // 3) "<name> <nlp description...>" (guard against incomplete "and description" placeholder)
  const spaceMatch = clean.match(/^\/?([a-zA-Z][a-zA-Z0-9_-]{1,28})\s+(.+)$/);
  if (spaceMatch) {
    const commandName = sanitizeCustomCommandSlug(spaceMatch[1]);
    const description = spaceMatch[2].trim();
    const isKeywordPlaceholder =
      /^(?:and|and\s+desc(?:ription)?|desc(?:ription)?)$/i.test(description);
    if (commandName && !isKeywordPlaceholder && description.length >= 2) {
      return { commandName, description };
    }
  }

  return null;
}

function isMidTokenColon(before: string): boolean {
  // Avoid auto-firing while typing a URL scheme (`https://...`) or time (`10:30`)
  // unless there is explicit whitespace right before the closing `:` (e.g. `10 :`).
  if (/(?:https?|ftp|mailto):$/i.test(before)) return true;
  if (/(?:^|[\s\n])([01]?\d|2[0-3]):$/.test(before)) return true;
  return false;
}

function getActionLabel(
  normalized: string,
  customPrompt?: CustomSlashPrompt
): string {
  if (customPrompt) {
    return `/${customPrompt.command} — ${customPrompt.description}`;
  }
  switch (normalized) {
    case "proofread":
      return "Select all & proofread";
    case "fix":
      return "Repair formatting & syntax";
    case "summarize":
      return "Summarize text";
    case "rewrite":
      return "Rewrite text";
    case "translate":
      return "Translate text";
    case "expand":
      return "Expand text";
    case "shorten":
      return "Shorten text";
    case "bullets":
      return "Convert to bullets";
    case "ask":
    case "ai":
      return "Run prompt & replace";
    default:
      return `Run /${normalized} exchange`;
  }
}

/**
 * Dynamically detects ANY `/<prompt>`, `/<prompt>: ... :`, or `/create: <name> and description <nlp>:`
 * command before the cursor. Resolves custom saved prompts, built-in actions, or ad-hoc prompts.
 */
export function detectSlashActionBeforeCursor(
  text: string,
  cursorPos: number,
  customPrompts: CustomSlashPrompt[] = []
): DetectedSlashAction | null {
  const safeCursor = Math.max(0, Math.min(cursorPos, text.length));
  const before = text.slice(0, safeCursor);

  const findCustom = (cmd: string) =>
    customPrompts.find(
      (c) => c.command.toLowerCase() === cmd.toLowerCase()
    );

  // 0) `/create: <prompt name> and description <nlp>:` (closed with ":")
  const createClosedMatch = before.match(
    /(?:^|[\s\n])(\/create:\s*([^\n]+?)\s*:)$/i
  );
  if (createClosedMatch && !isMidTokenColon(before)) {
    const rawMatch = createClosedMatch[1];
    const payload = createClosedMatch[2];
    const parsed = parseCreatePromptPayload(payload);
    if (parsed) {
      return {
        command: "create",
        normalizedCommand: "create",
        prompt: parsed.description,
        rawMatch,
        matchStart: before.length - rawMatch.length,
        matchEnd: safeCursor,
        scope: "create",
        autoTrigger: true,
        label: `Save /${parsed.commandName}: ${parsed.description}`,
        createData: parsed,
      };
    }
  }

  // 0b) Open `/create: ...` (for Run button or Enter key)
  const createOpenMatch = before.match(
    /(?:^|[\s\n])(\/create:\s*([^\n]+))$/i
  );
  if (createOpenMatch) {
    const rawMatch = createOpenMatch[1];
    const payload = createOpenMatch[2];
    const parsed = parseCreatePromptPayload(payload);
    if (parsed) {
      return {
        command: "create",
        normalizedCommand: "create",
        prompt: parsed.description,
        rawMatch,
        matchStart: before.length - rawMatch.length,
        matchEnd: safeCursor,
        scope: "create",
        autoTrigger: false,
        label: `Save /${parsed.commandName}`,
        createData: parsed,
      };
    }
  }

  // 1) Any `/<prompt>: <inline content> :` (closed with " :") or `/<prompt>:...:` (closed with ":")
  const closedPromptMatch = before.match(
    /(?:^|[\s\n])(\/([a-zA-Z][a-zA-Z0-9_-]{0,31}):\s*([^\n]+?)\s*:)$/
  );
  if (closedPromptMatch && !isMidTokenColon(before)) {
    const rawMatch = closedPromptMatch[1];
    const rawCmd = closedPromptMatch[2];
    const inlineBody = closedPromptMatch[3].trim();
    const matchStart = before.length - rawMatch.length;
    const normalized = normalizeCommandName(rawCmd);
    if (normalized !== "create" && inlineBody.length >= 2) {
      const custom = findCustom(normalized);
      const isDocTransform =
        DOCUMENT_TRANSFORM_COMMANDS.has(rawCmd.toLowerCase()) || Boolean(custom);
      const effectivePrompt = custom
        ? `${custom.description}\nAdditional detail: ${inlineBody}`
        : inlineBody;
      return {
        command: rawCmd,
        normalizedCommand: normalized,
        prompt: effectivePrompt,
        rawMatch,
        matchStart,
        matchEnd: safeCursor,
        scope: SPAN_ONLY_COMMANDS.has(rawCmd.toLowerCase())
          ? "span"
          : isDocTransform
            ? "document_or_selection"
            : "span",
        autoTrigger: true,
        label: getActionLabel(normalized, custom),
      };
    }
  }

  // 2) Bare `/<prompt>` (optionally ending with ":" e.g. `/Profread`, `/Profread:`, or `/myPrompt`)
  const bareMatch = before.match(
    /(?:^|[\s\n])(\/([a-zA-Z][a-zA-Z0-9_-]{1,31}))(:?)$/
  );
  if (bareMatch) {
    const rawMatch = bareMatch[1];
    const rawCmd = bareMatch[2];
    const hasTrailingColon = bareMatch[3] === ":";
    const matchStart = before.length - rawMatch.length;
    const normalized = normalizeCommandName(rawCmd);
    if (normalized !== "create") {
      const custom = findCustom(normalized);
      // Do not trigger bare "/ai" or "/rewrite" or "/translate" as closed yet when user just typed "/ai:" to start typing
      const needsColonArgs =
        !custom &&
        ["ai", "ask", "q", "rewrite", "translate"].includes(
          rawCmd.toLowerCase()
        ) &&
        hasTrailingColon;

      if (!needsColonArgs && !SPAN_ONLY_COMMANDS.has(rawCmd.toLowerCase())) {
        return {
          command: rawCmd,
          normalizedCommand: normalized,
          prompt: custom ? custom.description : "",
          rawMatch,
          matchStart,
          matchEnd: safeCursor,
          scope: "document_or_selection",
          autoTrigger: hasTrailingColon,
          label: getActionLabel(normalized, custom),
        };
      }
    }
  }

  // 3) Open `/<prompt>: <inline args>` or `/<prompt> <inline args>` (triggered on Enter or Run tap)
  const openPromptMatch = before.match(
    /(?:^|[\s\n])(\/([a-zA-Z][a-zA-Z0-9_-]{0,31})(?::\s*|\s+)([^\n]+?))$/
  );
  if (openPromptMatch) {
    const rawMatch = openPromptMatch[1];
    const rawCmd = openPromptMatch[2];
    const inlineBody = openPromptMatch[3].trim().replace(/:$/, "").trim();
    const matchStart = before.length - rawMatch.length;
    const normalized = normalizeCommandName(rawCmd);
    if (normalized !== "create" && inlineBody.length >= 2) {
      const custom = findCustom(normalized);
      const isDocTransform =
        DOCUMENT_TRANSFORM_COMMANDS.has(rawCmd.toLowerCase()) || Boolean(custom);
      const effectivePrompt = custom
        ? `${custom.description}\nAdditional detail: ${inlineBody}`
        : inlineBody;
      return {
        command: rawCmd,
        normalizedCommand: normalized,
        prompt: effectivePrompt,
        rawMatch,
        matchStart,
        matchEnd: safeCursor,
        scope: SPAN_ONLY_COMMANDS.has(rawCmd.toLowerCase())
          ? "span"
          : isDocTransform
            ? "document_or_selection"
            : "span",
        autoTrigger: false,
        label: getActionLabel(normalized, custom),
      };
    }
  }

  return null;
}

/**
 * Suggests matching built-in AND user-created slash commands while typing `/...`
 */
export function detectSlashSuggestionPrefix(
  text: string,
  cursorPos: number,
  customPrompts: CustomSlashPrompt[] = []
): { prefixStart: number; query: string; matches: SlashMenuSuggestion[] } | null {
  const safeCursor = Math.max(0, Math.min(cursorPos, text.length));
  const before = text.slice(0, safeCursor);
  const m = before.match(/(?:^|[\s\n])(\/([a-zA-Z0-9_-]*))$/);
  if (!m) return null;
  const rawToken = m[1];
  const query = (m[2] || "").toLowerCase();
  const prefixStart = before.length - rawToken.length;

  const customItems: SlashMenuSuggestion[] = customPrompts.map((cp) => ({
    command: cp.command,
    insertText: `/${cp.command}`,
    label: `/${cp.command}`,
    hint: cp.description,
    executeImmediately: true,
    isCustom: true,
  }));

  const combined = [...customItems, ...SLASH_COMMAND_CATALOG];
  const matches = combined.filter(
    (item) =>
      !query ||
      item.command.toLowerCase().includes(query) ||
      item.hint.toLowerCase().includes(query) ||
      (query.startsWith("prof") && item.command === "proofread")
  );
  if (matches.length === 0) return null;
  return { prefixStart, query, matches };
}

/**
 * Strips the slash directive span cleanly from `text`.
 */
export function stripSlashSpan(
  text: string,
  start: number,
  end: number
): { cleanedText: string; insertAt: number } {
  const before = text.slice(0, start);
  const after = text.slice(end);
  const cleanedBefore = before.replace(/[ \t]+$/, "");
  const cleanedAfter = after.replace(/^[ \t]+/, "");

  if (
    (cleanedBefore.endsWith("\n") || cleanedBefore === "") &&
    cleanedAfter.startsWith("\n")
  ) {
    const joined = cleanedBefore + cleanedAfter.slice(1);
    return { cleanedText: joined, insertAt: cleanedBefore.length };
  }

  const needsSpace =
    cleanedBefore.length > 0 &&
    cleanedAfter.length > 0 &&
    !/[\s\n]$/.test(cleanedBefore) &&
    !/^[\s\n.,!?;:]/.test(cleanedAfter);

  const joined = cleanedBefore + (needsSpace ? " " : "") + cleanedAfter;
  return { cleanedText: joined, insertAt: cleanedBefore.length };
}
