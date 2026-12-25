import { GoogleGenAI, Type, type FunctionDeclaration } from "@google/genai";
import type { WorkspaceAsset } from "@shared/schema";
import { runGoogleSearchGrounding } from "./nativeTools";

export interface RagChunk {
  chunkId: string;
  sourceId: string;
  sourceName: string;
  sourceKind: "asset" | "panel";
  chunkIndex: number;
  totalChunks: number;
  heading: string;
  text: string;
}

export interface ScoredRagChunk extends RagChunk {
  score: number;
}

export interface PanelRef {
  id: string;
  title: string;
  content: string;
}

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
  "have", "has", "had", "what", "when", "where", "which", "who", "how", "why",
  "can", "could", "would", "should", "will", "about", "into", "your", "our",
  "their", "there", "here", "been", "being", "than", "then", "also", "more",
  "some", "such", "only", "over", "after", "before", "between", "all", "any",
  "not", "but", "you", "they", "them", "its", "it", "in", "on", "at", "to",
  "of", "by", "as", "is", "be", "or", "an", "a",
  "من", "في", "على", "إلى", "عن", "مع", "هذا", "هذه", "ذلك", "التي", "الذي",
  "كان", "كانت", "يكون", "ما", "ماذا", "كيف", "لماذا", "أين", "متى", "هل",
  "و", "أو", "ثم", "أن", "إن", "لا", "لم", "لن", "قد", "كل", "بعض",
]);

function normalizeToken(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي");
}

function tokenizeQuery(text: string): string[] {
  const normalized = normalizeToken(text);
  const matches = normalized.match(/[a-z0-9\u0600-\u06ff\u00c0-\u024f_-]{2,}/g) || [];
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const tok of matches) {
    if (STOP_WORDS.has(tok) || seen.has(tok)) continue;
    seen.add(tok);
    unique.push(tok);
    if (unique.length >= 28) break;
  }
  return unique;
}

function splitTextIntoChunks(
  rawText: string,
  chunkSize = 950,
  overlap = 140
): Array<{ heading: string; text: string }> {
  const text = (rawText || "").replace(/\r\n/g, "\n").trim();
  if (!text) return [];
  if (text.length <= chunkSize) {
    const firstHeading =
      text.match(/^#{1,4}\s+(.+)$/m)?.[1]?.trim() ||
      text.split("\n")[0]?.trim().slice(0, 72) ||
      "";
    return [{ heading: firstHeading, text }];
  }

  const blocks = text.split(/\n{2,}/);
  const results: Array<{ heading: string; text: string }> = [];
  let currentHeading = "";
  let buffer = "";

  const flushBuffer = () => {
    const trimmed = buffer.trim();
    if (trimmed) {
      results.push({ heading: currentHeading, text: trimmed });
    }
  };

  for (const block of blocks) {
    const trimmedBlock = block.trim();
    if (!trimmedBlock) continue;

    const headingMatch = trimmedBlock.match(/^#{1,4}\s+(.+)$/m);
    if (headingMatch?.[1]) {
      currentHeading = headingMatch[1].trim().slice(0, 80);
    }

    if (buffer.length + trimmedBlock.length + 2 <= chunkSize) {
      buffer = buffer ? `${buffer}\n\n${trimmedBlock}` : trimmedBlock;
      continue;
    }

    if (buffer) {
      flushBuffer();
      const tail = overlap > 0 ? buffer.slice(-overlap).trim() : "";
      buffer = tail ? `${tail}\n\n${trimmedBlock}` : trimmedBlock;
      if (buffer.length <= chunkSize) continue;
    }

    // Long single block -> slice cleanly with overlap on whitespace boundaries
    let cursor = 0;
    const sourceBlock = buffer || trimmedBlock;
    buffer = "";
    while (cursor < sourceBlock.length) {
      let end = Math.min(sourceBlock.length, cursor + chunkSize);
      if (end < sourceBlock.length) {
        const lastSpace = sourceBlock.lastIndexOf(" ", end);
        if (lastSpace > cursor + Math.floor(chunkSize * 0.55)) {
          end = lastSpace;
        }
      }
      const slice = sourceBlock.slice(cursor, end).trim();
      if (slice) {
        results.push({ heading: currentHeading, text: slice });
      }
      if (end >= sourceBlock.length) break;
      cursor = Math.max(cursor + 1, end - overlap);
    }
  }

  flushBuffer();
  return results;
}

export function chunkWorkspaceSources(
  assets: WorkspaceAsset[] = [],
  panels: PanelRef[] = []
): RagChunk[] {
  const chunks: RagChunk[] = [];

  for (const asset of assets) {
    const rawSlices = splitTextIntoChunks(asset.content);
    rawSlices.forEach((slice, idx) => {
      chunks.push({
        chunkId: `${asset.id}#${idx}`,
        sourceId: asset.id,
        sourceName: asset.name,
        sourceKind: "asset",
        chunkIndex: idx,
        totalChunks: rawSlices.length,
        heading: slice.heading,
        text: slice.text,
      });
    });
  }

  for (const panel of panels) {
    if (!panel.content.trim()) continue;
    const rawSlices = splitTextIntoChunks(panel.content);
    const name = panel.title.trim() || "Untitled Panel";
    rawSlices.forEach((slice, idx) => {
      chunks.push({
        chunkId: `${panel.id}#${idx}`,
        sourceId: panel.id,
        sourceName: `Panel: ${name}`,
        sourceKind: "panel",
        chunkIndex: idx,
        totalChunks: rawSlices.length,
        heading: slice.heading || name,
        text: slice.text,
      });
    });
  }

  return chunks;
}

export function retrieveRelevantChunks(
  chunks: RagChunk[],
  query: string,
  topK = 6,
  sourceNameFilter?: string
): ScoredRagChunk[] {
  const filtered = sourceNameFilter?.trim()
    ? chunks.filter((c) =>
        c.sourceName
          .toLowerCase()
          .includes(sourceNameFilter.trim().toLowerCase())
      )
    : chunks;

  if (filtered.length === 0) return [];

  const tokens = tokenizeQuery(query);
  const normQuery = normalizeToken(query.trim());

  const scored: ScoredRagChunk[] = filtered.map((chunk) => {
    const normText = normalizeToken(chunk.text);
    const normTitle = normalizeToken(`${chunk.sourceName} ${chunk.heading}`);

    let score = 0;
    if (normQuery.length >= 4 && normText.includes(normQuery)) {
      score += 12;
    }

    for (const tok of tokens) {
      if (normTitle.includes(tok)) {
        score += 3.5;
      }
      let idx = normText.indexOf(tok);
      let hits = 0;
      while (idx !== -1 && hits < 8) {
        hits++;
        idx = normText.indexOf(tok, idx + tok.length);
      }
      if (hits > 0) {
        // Diminishing term frequency saturation (BM25 spirit)
        score += (hits * 2.2) / (hits + 1.2);
      }
    }

    // Slight boost for opening chunks when query is broad/summary-like
    if (tokens.length === 0 || /^(summari|overview|what is|explain|لخص|ملخص)/i.test(query.trim())) {
      if (chunk.chunkIndex === 0) score += 2.5;
      else if (chunk.chunkIndex === 1) score += 1.0;
    }

    return { ...chunk, score };
  });

  scored.sort((a, b) => b.score - a.score || a.chunkIndex - b.chunkIndex);

  // If every score is 0 (very broad query), still return diverse leading chunks across sources
  if (scored[0] && scored[0].score === 0) {
    const diverse: ScoredRagChunk[] = [];
    const perSource = new Map<string, number>();
    for (const c of scored) {
      const count = perSource.get(c.sourceId) ?? 0;
      if (count >= 2) continue;
      perSource.set(c.sourceId, count + 1);
      diverse.push(c);
      if (diverse.length >= topK) break;
    }
    return diverse;
  }

  return scored.slice(0, topK);
}

export function formatRagContextForPrompt(
  assets: WorkspaceAsset[],
  panels: PanelRef[],
  chunks: RagChunk[],
  topChunks: ScoredRagChunk[]
): string {
  if (assets.length === 0 && panels.every((p) => !p.content.trim())) {
    return "\n(No uploaded files, text, search data, or note panels in this workspace yet.)\n";
  }

  const assetLines = assets.map((a) => {
    const count = chunks.filter((c) => c.sourceId === a.id).length;
    return `- ${a.name} (${a.mimeType}, ${a.content.length} chars, ${count} chunks)`;
  });

  const panelLines = panels
    .filter((p) => p.content.trim().length > 0)
    .map((p) => {
      const count = chunks.filter((c) => c.sourceId === p.id).length;
      return `- Panel "${p.title || "Untitled"}" (${p.content.length} chars, ${count} chunks)`;
    });

  const manifest =
    `\n## Workspace Knowledge Inventory (MCP Resources)\n` +
    [...assetLines, ...panelLines].join("\n") +
    `\n`;

  const retrievedSection =
    topChunks.length > 0
      ? `\n## Pre-Retrieved RAG Chunks (Top ${topChunks.length} of ${chunks.length} total chunks)\n` +
        topChunks
          .map(
            (c) =>
              `### [${c.sourceName} · chunk ${c.chunkIndex + 1}/${c.totalChunks}${
                c.heading ? ` · ${c.heading}` : ""
              }]\n${c.text}`
          )
          .join("\n\n") +
        "\n"
      : "";

  return manifest + retrievedSection;
}

export const CHAT_MCP_TOOLS: FunctionDeclaration[] = [
  {
    name: "rag_search_chunks",
    description:
      "Search indexed chunks across all uploaded documents, pasted notes, search sources, and editable panels. Call this whenever you need deeper facts or specific figures beyond the pre-retrieved chunks.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "Keywords, entity name, or question to retrieve matching chunks.",
        },
        source_name: {
          type: Type.STRING,
          description: "Optional partial filename or panel title to restrict search.",
        },
        top_k: {
          type: Type.NUMBER,
          description: "Number of chunks to return (default 6, max 10).",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "mcp_list_sources",
    description:
      "List all uploaded files, text sources, search results, and editable notebook panels available in this workspace with chunk counts.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "mcp_read_source",
    description:
      "Read a specific chunk index or character slice of an uploaded source or note by name.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        source_name: {
          type: Type.STRING,
          description: "Exact or partial name of the source file or note.",
        },
        chunk_index: {
          type: Type.NUMBER,
          description: "Zero-based chunk index to read cleanly (optional).",
        },
        offset: {
          type: Type.NUMBER,
          description: "Character offset if reading a specific range (optional).",
        },
      },
      required: ["source_name"],
    },
  },
  {
    name: "mcp_inspect_panel",
    description:
      "Inspect the full text of an editable note panel or generated artifact panel in the workspace.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        panel_title: {
          type: Type.STRING,
          description: "Exact or partial title of the panel.",
        },
      },
      required: ["panel_title"],
    },
  },
  {
    name: "mcp_web_search",
    description:
      "Run live Google Search grounding when external or current web facts are needed that are not present in uploaded sources.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "Web search query.",
        },
      },
      required: ["query"],
    },
  },
];

export async function dispatchChatMcpTool(params: {
  ai: GoogleGenAI;
  name: string;
  args: Record<string, unknown>;
  assets: WorkspaceAsset[];
  panels: PanelRef[];
  chunks: RagChunk[];
  citedSources: Set<string>;
}): Promise<Record<string, unknown>> {
  const { ai, name, args, assets, panels, chunks, citedSources } = params;

  if (name === "rag_search_chunks") {
    const query = String(args.query ?? "");
    const sourceFilter =
      typeof args.source_name === "string" ? args.source_name : undefined;
    const rawTopK = Number(args.top_k);
    const topK = Number.isFinite(rawTopK)
      ? Math.max(1, Math.min(10, Math.round(rawTopK)))
      : 6;

    const matches = retrieveRelevantChunks(chunks, query, topK, sourceFilter);
    for (const m of matches) {
      if (m.score > 0 || matches.length <= 3) {
        citedSources.add(m.sourceName.replace(/^Panel:\s*/, ""));
      }
    }
    return {
      totalIndexedChunks: chunks.length,
      matchCount: matches.length,
      matches: matches.map((m) => ({
        chunkId: m.chunkId,
        sourceName: m.sourceName,
        chunkIndex: m.chunkIndex,
        totalChunks: m.totalChunks,
        heading: m.heading,
        excerpt: m.text,
      })),
    };
  }

  if (name === "mcp_list_sources") {
    return {
      sources: assets.map((a) => ({
        name: a.name,
        mimeType: a.mimeType,
        chars: a.content.length,
        chunks: chunks.filter((c) => c.sourceId === a.id).length,
      })),
      panels: panels
        .filter((p) => p.content.trim().length > 0)
        .map((p) => ({
          title: p.title || "Untitled",
          chars: p.content.length,
        })),
    };
  }

  if (name === "mcp_read_source") {
    const target = String(args.source_name ?? "").trim().toLowerCase();
    const asset = assets.find((a) => a.name.toLowerCase().includes(target));
    if (!asset) {
      return {
        found: false,
        availableSources: assets.map((a) => a.name),
      };
    }
    citedSources.add(asset.name);
    const assetChunks = chunks.filter((c) => c.sourceId === asset.id);
    if (typeof args.chunk_index === "number" && Number.isFinite(args.chunk_index)) {
      const idx = Math.max(0, Math.min(assetChunks.length - 1, Math.floor(args.chunk_index)));
      const chunk = assetChunks[idx];
      return {
        found: true,
        sourceName: asset.name,
        chunkIndex: idx,
        totalChunks: assetChunks.length,
        content: chunk?.text || "",
      };
    }
    const offset =
      typeof args.offset === "number" && Number.isFinite(args.offset)
        ? Math.max(0, Math.floor(args.offset))
        : 0;
    const slice = asset.content.slice(offset, offset + 6000);
    return {
      found: true,
      sourceName: asset.name,
      totalChars: asset.content.length,
      totalChunks: assetChunks.length,
      offset,
      content: slice,
      hasMore: offset + slice.length < asset.content.length,
    };
  }

  if (name === "mcp_inspect_panel") {
    const titleQuery = String(args.panel_title ?? "").trim().toLowerCase();
    const panel = panels.find((p) =>
      (p.title || "").toLowerCase().includes(titleQuery)
    );
    if (!panel) {
      return {
        found: false,
        availablePanels: panels.map((p) => p.title),
      };
    }
    citedSources.add(panel.title || "Panel");
    return {
      found: true,
      title: panel.title,
      content: panel.content.slice(0, 12000),
    };
  }

  if (name === "mcp_web_search") {
    const query = String(args.query ?? "").trim();
    if (!query) return { error: "Search query is empty" };
    const webRes = await runGoogleSearchGrounding(ai, query);
    if (webRes.links.length > 0) {
      citedSources.add("Web Search");
    }
    return {
      summary: webRes.summary,
      links: webRes.links,
    };
  }

  return { error: `Unknown MCP tool: ${name}` };
}
