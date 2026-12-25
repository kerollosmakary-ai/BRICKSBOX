import type { BrixxMessage, PreviewKind } from "@shared/schema";

export function sanitizeSvg(raw: string): string | null {
  const match = raw.match(/<svg[\s\S]*<\/svg>/i);
  if (!match) return null;
  return match[0]
    .replace(/<(?:script|foreignObject|iframe|embed|object|applet)\b[\s\S]*?(?:<\/(?:script|foreignObject|iframe|embed|object|applet)>|\/>)/gi, "")
    .replace(/<(?:set|animate)\b[^>]*\battributeName\s*=\s*["']?\s*(?:href|xlink:href|on[a-z]+)[^>]*(?:\/>|>[\s\S]*?<\/(?:set|animate)>)/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(?:href|xlink:href)\s*=\s*(?:"\s*(?:javascript:|vbscript:|data:)[^"]*"|'\s*(?:javascript:|vbscript:|data:)[^']*'|[^\s>]*?(?:javascript:|vbscript:|data:)[^\s>]*)/gi, 'href="#"')
    .replace(/javascript:|vbscript:|expression\s*\(/gi, "");
}

export function tryParseJsonObject(raw: string): Record<string, unknown> | unknown[] | null {
  try {
    const parsed = JSON.parse(raw.trim());
    if (parsed && typeof parsed === "object") return parsed;
  } catch {
    const fence = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (fence?.[1]) {
      try {
        const parsed = JSON.parse(fence[1].trim());
        if (parsed && typeof parsed === "object") return parsed;
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function safeHttpsUrl(url: string): string | null {
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    // Ignore invalid URL
  }
  return null;
}

export function resolvePreviewKind(msg: BrixxMessage): PreviewKind {
  if (msg.preview?.previewKind) return msg.preview.previewKind;
  if (sanitizeSvg(msg.preview?.svgMarkup || msg.toolOutput || "")) return "image";
  const raw = (msg.preview?.codeContent || msg.toolOutput || "").trim();
  if (
    msg.preview?.htmlContent ||
    /^<!doctype\s+html/i.test(raw) ||
    /^<html[\s>]/i.test(raw)
  ) {
    return "html";
  }
  if (msg.preview?.tableRows && msg.preview.tableRows.length > 0) return "table";
  if (msg.preview?.links && msg.preview.links.length > 0) return "links";
  if (msg.preview?.ttsText) return "tts";
  if (msg.preview?.documentMarkdown) return "document";
  if (msg.preview?.codeContent) return "code";

  // Fallback inspection on JSON toolOutput
  const parsed = tryParseJsonObject(raw);
  if (parsed && !Array.isArray(parsed)) {
    if (Array.isArray(parsed.headers) && Array.isArray(parsed.rows)) return "table";
    if (Array.isArray(parsed.links)) return "links";
    if (parsed.normalized_script || parsed.script || parsed.spoken_text) return "tts";
    if (parsed.code || parsed.source_code) return "code";
  }

  return "text";
}

/**
 * Strictly determines whether TTS Play/Stop is available for a reply card.
 * Pictures (SVG), spreadsheets, HTML apps, and pure code do NOT play TTS audio.
 */
export function canPlayMessage(msg?: BrixxMessage): boolean {
  if (!msg || msg.role !== "assistant") return false;
  const kind = resolvePreviewKind(msg);
  if (kind === "image" || kind === "table" || kind === "code" || kind === "html") {
    return false;
  }
  return Boolean(extractSpeakableText(msg));
}

export function stripFormattingMarkup(text: string): string {
  return text
    .replace(/<\/?(?:u|strong|b|em|i)>/gi, "")
    .replace(/[#*_`>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractSpeakableText(msg?: BrixxMessage): string {
  if (!msg) return "";
  if (msg.preview?.ttsText) return stripFormattingMarkup(msg.preview.ttsText);
  if (msg.preview?.documentMarkdown) {
    return stripFormattingMarkup(msg.preview.documentMarkdown);
  }
  const raw = msg.toolOutput || "";
  if (!raw) return "";
  const parsed = tryParseJsonObject(raw);
  if (parsed && !Array.isArray(parsed)) {
    const candidate =
      parsed.normalized_script ?? parsed.script ?? parsed.text ?? parsed.spoken_text;
    if (typeof candidate === "string" && candidate.trim()) {
      return stripFormattingMarkup(candidate);
    }
    // Extract readable string values rather than reading JSON punctuation
    const parts = Object.values(parsed)
      .filter((v) => typeof v === "string" && v.trim().length > 2)
      .map((v) => stripFormattingMarkup(String(v)));
    if (parts.length > 0) return parts.join(". ");
  }
  return stripFormattingMarkup(raw);
}

export function syncPreviewFromRawOutput(
  rawOutput: string,
  existing?: BrixxMessage["preview"]
): BrixxMessage["preview"] {
  const next: NonNullable<BrixxMessage["preview"]> = { ...(existing ?? {}) };
  const trimmed = rawOutput.trim();

  const svg = sanitizeSvg(trimmed);
  if (svg) {
    next.previewKind = "image";
    next.svgMarkup = svg;
    delete next.infographicData;
    return next;
  }

  const parsed = tryParseJsonObject(trimmed);
  if (parsed && !Array.isArray(parsed)) {
    if (typeof parsed.svgMarkup === "string" || typeof parsed.svg === "string") {
      const jsonSvg = sanitizeSvg(String(parsed.svgMarkup || parsed.svg));
      if (jsonSvg) {
        next.svgMarkup = jsonSvg;
        next.previewKind = "image";
      }
    }
    if (Array.isArray(parsed.headers) && Array.isArray(parsed.rows)) {
      next.tableHeaders = parsed.headers.map(String);
      next.tableRows = parsed.rows.map((r) =>
        Array.isArray(r) ? r.map(String) : [String(r)]
      );
      next.previewKind = "table";
    }
    if (Array.isArray(parsed.links)) {
      next.links = parsed.links
        .filter((l) => l && typeof l === "object" && typeof (l as { url?: unknown }).url === "string")
        .map((l) => {
          const obj = l as { title?: unknown; url: string; description?: unknown };
          return {
            title: String(obj.title || obj.url),
            url: obj.url,
            description: obj.description ? String(obj.description) : undefined,
          };
        });
      next.previewKind = "links";
    }
    const ttsCandidate =
      parsed.normalized_script ??
      parsed.script ??
      parsed.spoken_text ??
      parsed.ttsText ??
      parsed.text;
    if (typeof ttsCandidate === "string" && ttsCandidate.trim()) {
      next.ttsText = ttsCandidate.trim();
      if (!next.previewKind) next.previewKind = "tts";
    }
    if (typeof parsed.htmlContent === "string" || typeof parsed.html === "string") {
      next.htmlContent = String(parsed.htmlContent || parsed.html);
      next.previewKind = "html";
    }
    if (typeof parsed.documentMarkdown === "string") {
      next.documentMarkdown = parsed.documentMarkdown;
      next.previewKind = "document";
    }
    if (typeof parsed.documentTitle === "string") {
      next.documentTitle = parsed.documentTitle;
    }
    const codeCandidate = parsed.codeContent ?? parsed.code ?? parsed.source_code;
    if (typeof codeCandidate === "string") {
      next.codeContent = codeCandidate;
      if (!next.previewKind) next.previewKind = "code";
    }
    return next;
  }

  if (existing?.previewKind === "html") {
    next.htmlContent = rawOutput;
  } else if (existing?.previewKind === "code") {
    next.codeContent = rawOutput;
  } else if (existing?.previewKind === "document") {
    next.documentMarkdown = rawOutput;
  } else if (existing?.previewKind === "tts") {
    next.ttsText = rawOutput;
  }

  return next;
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatInlineSafeHtml(str: string): string {
  // Always HTML-escape first, then convert strictly allowlisted inline styles
  let safe = escapeHtml(str);
  safe = safe.replace(/&lt;u&gt;([\s\S]*?)&lt;\/u&gt;/gi, "<u>$1</u>");
  safe = safe.replace(/&lt;(?:strong|b)&gt;([\s\S]*?)&lt;\/(?:strong|b)&gt;/gi, "<strong>$1</strong>");
  safe = safe.replace(/&lt;(?:em|i)&gt;([\s\S]*?)&lt;\/(?:em|i)&gt;/gi, "<em>$1</em>");
  safe = safe.replace(/\*\*([^*\n]+?)\*\*/g, "<strong>$1</strong>");
  safe = safe.replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, "$1<em>$2</em>");
  return safe;
}

export function markdownToCleanHtml(md: string, title?: string): string {
  const lines = md.split(/\r?\n/);
  const blocks: string[] = [];
  let inList = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (inList) {
        blocks.push("</ul>");
        inList = false;
      }
      continue;
    }
    if (trimmed.startsWith("### ")) {
      if (inList) { blocks.push("</ul>"); inList = false; }
      blocks.push(`<h3>${formatInlineSafeHtml(trimmed.slice(4))}</h3>`);
    } else if (trimmed.startsWith("## ")) {
      if (inList) { blocks.push("</ul>"); inList = false; }
      blocks.push(`<h2>${formatInlineSafeHtml(trimmed.slice(3))}</h2>`);
    } else if (trimmed.startsWith("# ")) {
      if (inList) { blocks.push("</ul>"); inList = false; }
      blocks.push(`<h1>${formatInlineSafeHtml(trimmed.slice(2))}</h1>`);
    } else if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      if (!inList) {
        blocks.push("<ul>");
        inList = true;
      }
      blocks.push(`<li>${formatInlineSafeHtml(trimmed.slice(2))}</li>`);
    } else {
      if (inList) { blocks.push("</ul>"); inList = false; }
      blocks.push(`<p>${formatInlineSafeHtml(trimmed)}</p>`);
    }
  }
  if (inList) blocks.push("</ul>");

  const docTitle = title ? `<h1>${formatInlineSafeHtml(title)}</h1>` : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title || "BRICKS Document")}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #1e293b; max-width: 760px; margin: 32px auto; padding: 0 20px; line-height: 1.65; }
  h1, h2, h3 { color: #0f172a; margin-top: 1.3em; }
  ul { padding-left: 22px; }
  li { margin: 6px 0; }
</style>
</head>
<body dir="auto">
${docTitle}
${blocks.join("\n")}
</body>
</html>`;
}

export function tableToCsv(headers: string[], rows: string[][]): string {
  const escapeCell = (val: string) => {
    const s = String(val ?? "");
    if (/[",\n\r]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const lines = [headers.map(escapeCell).join(",")];
  for (const r of rows) {
    lines.push(r.map(escapeCell).join(","));
  }
  // UTF-8 BOM ensures Excel opens Arabic & Unicode cleanly
  return `\uFEFF${lines.join("\r\n")}`;
}

export function triggerBlobDownload(content: string | Blob, filename: string, mime = "text/plain;charset=utf-8") {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadSvgAsPng(svgMarkup: string, filename = "graphic.png"): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      const img = new Image();
      const svgBlob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(svgBlob);
      img.onload = () => {
        try {
          const width = Math.max(img.naturalWidth || 760, 760);
          const height = Math.max(img.naturalHeight || 520, 520);
          const canvas = document.createElement("canvas");
          canvas.width = width * 2;
          canvas.height = height * 2;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            URL.revokeObjectURL(url);
            reject(new Error("Canvas unavailable"));
            return;
          }
          ctx.scale(2, 2);
          ctx.fillStyle = "#0f172a";
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          URL.revokeObjectURL(url);
          canvas.toBlob((pngBlob) => {
            if (!pngBlob) {
              reject(new Error("PNG conversion failed"));
              return;
            }
            triggerBlobDownload(pngBlob, filename, "image/png");
            resolve();
          }, "image/png");
        } catch (err) {
          URL.revokeObjectURL(url);
          reject(err);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Could not render SVG for PNG export"));
      };
      img.src = url;
    } catch (err) {
      reject(err);
    }
  });
}

export function printHtmlAsPdf(html: string) {
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.srcdoc = html;
  document.body.appendChild(iframe);
  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => iframe.remove(), 1200);
    }
  };
}

export type InlineStyleKind = "bold" | "italic" | "underline";

function unwrapSingleEdgeStyle(
  text: string,
  style: InlineStyleKind
): { matched: boolean; inner: string } {
  const t = text.trim();
  if (style === "bold") {
    if (
      t.startsWith("**") &&
      t.endsWith("**") &&
      t.length > 4 &&
      !t.slice(2, -2).includes("**")
    ) {
      return { matched: true, inner: t.slice(2, -2) };
    }
    const htmlMatch = t.match(/^<(?:strong|b)>([\s\S]*)<\/(?:strong|b)>$/i);
    if (htmlMatch) return { matched: true, inner: htmlMatch[1] };
    return { matched: false, inner: t };
  }
  if (style === "italic") {
    if (
      t.startsWith("*") &&
      !t.startsWith("**") &&
      t.endsWith("*") &&
      !t.endsWith("**") &&
      t.length > 2
    ) {
      return { matched: true, inner: t.slice(1, -1) };
    }
    const htmlMatch = t.match(/^<(?:em|i)>([\s\S]*)<\/(?:em|i)>$/i);
    if (htmlMatch) return { matched: true, inner: htmlMatch[1] };
    return { matched: false, inner: t };
  }
  const uMatch = t.match(/^<u>([\s\S]*)<\/u>$/i);
  if (uMatch) return { matched: true, inner: uMatch[1] };
  return { matched: false, inner: t };
}

export function hasInlineStyle(text: string, style: InlineStyleKind): boolean {
  return unwrapSingleEdgeStyle(text, style).matched;
}

export function toggleInlineStyle(
  text: string,
  style: InlineStyleKind,
  preferHtmlTags: boolean
): string {
  if (!text) return text;
  const lead = text.match(/^\s*/)?.[0] ?? "";
  const trail = text.match(/\s*$/)?.[0] ?? "";
  const core = text.slice(lead.length, text.length - trail.length);
  if (!core) return text;

  const prefixMatch = core.match(/^(#{1,3}\s+|[-*]\s+)/);
  const blockPrefix = prefixMatch ? prefixMatch[1] : "";
  const body = blockPrefix ? core.slice(blockPrefix.length) : core;
  if (!body) return text;

  const unwrapped = unwrapSingleEdgeStyle(body, style);
  if (unwrapped.matched) {
    return `${lead}${blockPrefix}${unwrapped.inner}${trail}`;
  }

  let wrapped = body;
  if (style === "bold") {
    wrapped = preferHtmlTags ? `<strong>${body}</strong>` : `**${body}**`;
  } else if (style === "italic") {
    wrapped = preferHtmlTags ? `<em>${body}</em>` : `*${body}*`;
  } else {
    wrapped = `<u>${body}</u>`;
  }
  return `${lead}${blockPrefix}${wrapped}${trail}`;
}

export function expandMacroSnippet(template: string, workspaceTitle?: string): string {
  const now = new Date();
  const dateStr = now.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  const timeStr = now.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
  return template
    .replace(/\{\{date\}\}/gi, dateStr)
    .replace(/\{\{time\}\}/gi, timeStr)
    .replace(/\{\{title\}\}/gi, workspaceTitle?.trim() || "Untitled");
}

