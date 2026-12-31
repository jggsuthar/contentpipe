import {
  ParsedWhiteboardDeck,
  WhiteboardParseResult,
  WhiteboardSlideRole,
  WhiteboardSlideScriptItem,
} from "@/types/database";
import { applyDynamicTagsToHtml, plainTextToHtml } from "@/lib/notes-utils";
import {
  DEFAULT_TELEPROMPTER_CONFIG,
  TeleprompterConfig,
  withDefaultSpokenBeatsFallback,
} from "@/lib/teleprompter-config";

export interface WhiteboardTeleprompterPage {
  pageId: string;
  slideNumber: number;
  title: string;
  slideRole: WhiteboardSlideRole;
  contentHtml: string;
  matchedTagIds: string[];
}

/**
 * Strips optional markdown code fences (```json ... ``` or ``` ... ```)
 * if the user pasted JSON directly from an AI chat response.
 */
export function stripMarkdownJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*\r?\n([\s\S]*?)\r?\n```\s*$/i);
  if (fenced) {
    return fenced[1].trim();
  }
  return trimmed;
}

/**
 * Counts whitespace-separated spoken words while ignoring `{` and `}` wrappers.
 */
export function countSlideWords(text: string): number {
  const cleaned = text.replace(/[{}]+/g, " ").trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

/**
 * Formats estimated spoken runtime at the given WPM (default 150 WPM).
 */
export function formatEstimatedRuntime(totalWords: number, wpm = 150): string {
  if (!totalWords || totalWords <= 0) return "0s";
  const totalSeconds = Math.max(1, Math.round((totalWords / wpm) * 60));
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

/**
 * Strictly extracts ONLY lightweight slide metadata (`index`, `id`, `title`, `slideRole`)
 * and `scriptText` from a Whiteboard v3 `.jsdeck.json` payload.
 * All visual/canvas/animation properties are intentionally ignored.
 */
export function parseWhiteboardDeckJson(
  raw: string | null | undefined
): WhiteboardParseResult {
  if (!raw || typeof raw !== "string" || !raw.trim()) {
    return { ok: false, error: "Whiteboard JSON is empty." };
  }

  const cleaned = stripMarkdownJsonFences(raw);
  let parsed: any;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err: any) {
    const detail = typeof err?.message === "string" ? ` (${err.message})` : "";
    return { ok: false, error: `Invalid JSON syntax${detail}.` };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      ok: false,
      error: "JSON must be an object containing a non-empty 'pages' array.",
    };
  }

  if (!Array.isArray(parsed.pages) || parsed.pages.length === 0) {
    return {
      ok: false,
      error: "JSON must contain a non-empty 'pages' array.",
    };
  }

  let presentableCount = 0;
  let arollCount = 0;
  let totalWords = 0;

  const slides: WhiteboardSlideScriptItem[] = parsed.pages.map(
    (p: any, index: number) => {
      const id =
        typeof p?.id === "string" && p.id.trim()
          ? p.id.trim()
          : `page-${index + 1}`;
      const title =
        typeof p?.title === "string" && p.title.trim()
          ? p.title.trim()
          : `Slide ${index + 1}`;
      const slideRole: WhiteboardSlideRole =
        p?.slideRole === "aroll-only" ? "aroll-only" : "presentable";
      const scriptText = typeof p?.scriptText === "string" ? p.scriptText : "";

      if (slideRole === "aroll-only") {
        arollCount++;
      } else {
        presentableCount++;
      }
      totalWords += countSlideWords(scriptText);

      return { index, id, title, slideRole, scriptText };
    }
  );

  const contentId =
    typeof parsed.contentId === "string" ? parsed.contentId.trim() : "";
  const name = typeof parsed.name === "string" ? parsed.name.trim() : "";
  const deckId = typeof parsed.id === "string" ? parsed.id.trim() : "";
  const schemaVersion =
    typeof parsed.schemaVersion === "number" ? parsed.schemaVersion : null;

  const deck: ParsedWhiteboardDeck = {
    id: deckId,
    contentId,
    name,
    schemaVersion,
    slides,
    presentableCount,
    arollCount,
    totalWords,
  };

  return {
    ok: true,
    deck,
    contentId,
    name,
    slides,
    presentableCount,
    arollCount,
    totalWords,
  };
}

/**
 * Strips markdown fences, validates the deck structure, and pretty-prints the
 * full original JSON object losslessly (preserving all visual/animation/unknown fields).
 */
export function normalizeWhiteboardJsonInput(
  raw: string
):
  | { ok: true; normalizedJson: string; parsed: Extract<WhiteboardParseResult, { ok: true }> }
  | { ok: false; error: string } {
  const parsedResult = parseWhiteboardDeckJson(raw);
  if (!parsedResult.ok) {
    return parsedResult;
  }

  const cleaned = stripMarkdownJsonFences(raw);
  const fullObject = JSON.parse(cleaned);
  return {
    ok: true,
    normalizedJson: JSON.stringify(fullObject, null, 2),
    parsed: parsedResult,
  };
}

/**
 * Returns true iff the stored JSON parses cleanly AND at least one slide has non-empty `scriptText`.
 */
export function hasWhiteboardJsonScript(
  raw: string | null | undefined
): boolean {
  const res = parseWhiteboardDeckJson(raw);
  if (!res.ok) return false;
  return res.slides.some((slide) => slide.scriptText.trim().length > 0);
}

/**
 * Losslessly updates ONLY `parsed.pages[pageIndex].scriptText` and `parsed.updatedAt`.
 * All other properties (`visibleElements`, `animations`, `presenterNotes`, `layoutId`,
 * `transition`, `assets`, `ghostGuides`, and unknown fields) remain 100% untouched.
 */
export function updateSlideScriptInRawJson(
  rawJson: string,
  pageIndex: number,
  nextScriptText: string
): string {
  try {
    const cleaned = stripMarkdownJsonFences(rawJson);
    const parsed = JSON.parse(cleaned);
    if (
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed) ||
      !Array.isArray(parsed.pages) ||
      pageIndex < 0 ||
      pageIndex >= parsed.pages.length ||
      !parsed.pages[pageIndex] ||
      typeof parsed.pages[pageIndex] !== "object"
    ) {
      return rawJson;
    }

    parsed.pages[pageIndex].scriptText = nextScriptText;
    parsed.updatedAt = new Date().toISOString();
    return JSON.stringify(parsed, null, 2);
  } catch {
    return rawJson;
  }
}

/**
 * Builds Teleprompter-ready HTML pages from non-empty slide scripts, applying
 * dynamic tag highlighting (`{{...}}` and `{...}` plus any user-defined tags).
 */
export function buildWhiteboardTeleprompterPages(
  rawJson: string,
  config: TeleprompterConfig = DEFAULT_TELEPROMPTER_CONFIG,
  surface: "dark" | "light" = "dark"
): WhiteboardTeleprompterPage[] {
  const res = parseWhiteboardDeckJson(rawJson);
  if (!res.ok) return [];

  const effectiveConfig = withDefaultSpokenBeatsFallback(config);
  const pages: WhiteboardTeleprompterPage[] = [];

  for (const slide of res.slides) {
    if (!slide.scriptText.trim()) continue;
    const baseHtml = plainTextToHtml(slide.scriptText);
    const decorated = applyDynamicTagsToHtml(
      baseHtml,
      effectiveConfig,
      "teleprompter",
      surface
    );

    pages.push({
      pageId: slide.id,
      slideNumber: slide.index + 1,
      title: slide.title,
      slideRole: slide.slideRole,
      contentHtml: decorated.html,
      matchedTagIds: decorated.matchedTagIds,
    });
  }

  return pages;
}

/**
 * Formats non-empty slides cleanly for clipboard copy (`Copy Script`).
 */
export function exportWhiteboardPlainText(rawJson: string): string {
  const res = parseWhiteboardDeckJson(rawJson);
  if (!res.ok) return "";

  return res.slides
    .filter((slide) => slide.scriptText.trim().length > 0)
    .map((slide) => {
      const roleLabel = slide.slideRole === "aroll-only" ? "A-ROLL" : "VISUAL";
      return `Slide ${slide.index + 1}: ${slide.title} [${roleLabel}]\n${slide.scriptText.trim()}`;
    })
    .join("\n\n");
}
