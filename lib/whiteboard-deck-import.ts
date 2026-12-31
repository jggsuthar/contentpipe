import { ScriptColumnSchema, ScriptRowData } from "@/types/database";
import {
  DEFAULT_NOTES_FONT_SIZE,
  NotesDocument,
  NotesPage,
  htmlToPlainText,
  serializeNotesDocument,
} from "@/lib/notes-utils";

export type WhiteboardSlideRole = "presentable" | "aroll-only";

export interface WhiteboardVisibleElement {
  id?: string;
  kind: string;
  text?: string;
  label?: string;
  title?: string;
  leftTitle?: string;
  rightTitle?: string;
  rows?: { left?: string; right?: string; [key: string]: unknown }[];
  items?: unknown[];
  steps?: unknown[];
  hints?: string[];
  isGhost?: boolean;
  [key: string]: unknown;
}

export interface WhiteboardAnimation {
  id?: string;
  targetIds?: string[];
  category?: string;
  effect?: string;
  trigger?: string;
  itemMode?: string;
  [key: string]: unknown;
}

export interface WhiteboardDeckPage {
  id: string;
  title: string;
  slideRole: WhiteboardSlideRole;
  layoutId?: string;
  transition?: string;
  visibleElements: WhiteboardVisibleElement[];
  animations: WhiteboardAnimation[];
  presenterNotes: string[];
  scriptText: string;
  ghostGuides: unknown[];
  [key: string]: unknown;
}

export interface WhiteboardDeckV3 {
  schemaVersion: number;
  id: string;
  contentId?: string;
  name: string;
  createdAt?: string;
  updatedAt?: string;
  pages: WhiteboardDeckPage[];
  [key: string]: unknown;
}

export interface WhiteboardSlideSummaryItem {
  index: number;
  id: string;
  title: string;
  slideRole: WhiteboardSlideRole;
  animationCount: number;
  ghostCount: number;
  wordCount: number;
  ghostLabels: string[];
}

export interface WhiteboardDeckSummary {
  deckName: string;
  schemaVersion: number;
  contentId: string | null;
  totalSlides: number;
  presentableCount: number;
  arollOnlyCount: number;
  animationCount: number;
  ghostCount: number;
  wordCount: number;
  estimatedMinutes: number;
  slides: WhiteboardSlideSummaryItem[];
}

const DEFAULT_FALLBACK_COLUMNS: ScriptColumnSchema[] = [
  { id: "col_dialogue", name: "Dialogue / Spoken Words", type: "text", width: "360px" },
  {
    id: "col_roll",
    name: "Roll Type",
    type: "dropdown",
    options: ["A-Roll", "B-Roll", "Screen Recording", "Voiceover", "Whiteboard"],
    width: "150px",
  },
  { id: "col_visual", name: "Visual / B-Roll Cue", type: "text", width: "240px" },
  { id: "col_audio", name: "Audio / SFX Cue", type: "text", width: "200px" },
];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function truncateText(value: unknown, maxLen = 80): string {
  if (typeof value !== "string") return "";
  const cleaned = value.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}

export function stripJsonCodeFences(raw: string): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";

  const fencedMatch = trimmed.match(/^```(?:json|jsdeck)?\s*\r?\n([\s\S]*?)\r?\n?```\s*$/i);
  if (fencedMatch && fencedMatch[1]) {
    return fencedMatch[1].trim();
  }

  return trimmed
    .replace(/^```(?:json|jsdeck)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

export function isGhostElement(el: WhiteboardVisibleElement): boolean {
  if (!el || typeof el !== "object") return false;
  return String(el.kind || "").toLowerCase() === "sketch" || el.isGhost === true;
}

export function countSpokenWords(scriptText: string): number {
  if (!scriptText) return 0;
  const cleaned = scriptText
    .replace(/\[\/?TAB-ANN[OI]TATION\]/gi, " ")
    .replace(/[{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(" ").filter(Boolean).length;
}

export function parseWhiteboardDeckJson(
  rawInput: string
):
  | { ok: true; deck: WhiteboardDeckV3; rawJson: string }
  | { ok: false; error: string } {
  const cleaned = stripJsonCodeFences(rawInput);
  if (!cleaned) {
    return { ok: false, error: "Paste or upload a .jsdeck.json file to preview." };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Invalid JSON syntax";
    return { ok: false, error: `Could not parse JSON: ${msg}` };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "Deck JSON must be a top-level object." };
  }

  const obj = parsed as Record<string, unknown>;

  if (obj.schemaVersion !== undefined) {
    const ver = Number(obj.schemaVersion);
    if (ver !== 2 && ver !== 3) {
      return {
        ok: false,
        error: `Unsupported schemaVersion "${String(obj.schemaVersion)}". Expected Whiteboard v2 or v3.`,
      };
    }
  }

  if (!Array.isArray(obj.pages) || obj.pages.length === 0) {
    return {
      ok: false,
      error: "Deck JSON must contain a non-empty \"pages\" array.",
    };
  }

  const normalizedPages: WhiteboardDeckPage[] = [];
  for (let i = 0; i < obj.pages.length; i++) {
    const rawPage = obj.pages[i];
    if (!rawPage || typeof rawPage !== "object" || Array.isArray(rawPage)) {
      return { ok: false, error: `Slide ${i + 1} is not a valid object.` };
    }
    const p = rawPage as Record<string, unknown>;
    const rawRole = typeof p.slideRole === "string" ? p.slideRole.trim().toLowerCase() : "";
    const slideRole: WhiteboardSlideRole = rawRole === "aroll-only" ? "aroll-only" : "presentable";

    const presenterNotes = Array.isArray(p.presenterNotes)
      ? p.presenterNotes
          .filter((n): n is string => typeof n === "string")
          .map((n) => n.trim())
          .filter(Boolean)
      : [];

    const visibleElements: WhiteboardVisibleElement[] = Array.isArray(p.visibleElements)
      ? p.visibleElements
          .filter(
            (el): el is Record<string, unknown> =>
              Boolean(el) && typeof el === "object" && !Array.isArray(el)
          )
          .map(
            (el) =>
              ({
                ...el,
                kind:
                  typeof el.kind === "string" && el.kind.trim()
                    ? el.kind.trim()
                    : "element",
              }) as WhiteboardVisibleElement
          )
      : [];

    const animations = Array.isArray(p.animations)
      ? p.animations.filter(
          (a): a is WhiteboardAnimation =>
            Boolean(a) && typeof a === "object" && !Array.isArray(a)
        )
      : [];

    const ghostGuides = Array.isArray(p.ghostGuides) ? p.ghostGuides : [];

    normalizedPages.push({
      ...p,
      id: typeof p.id === "string" && p.id.trim() ? p.id.trim() : `page-${i + 1}`,
      title:
        typeof p.title === "string" && p.title.trim()
          ? p.title.trim()
          : `Slide ${i + 1}`,
      slideRole,
      layoutId: typeof p.layoutId === "string" ? p.layoutId : undefined,
      transition: typeof p.transition === "string" ? p.transition : undefined,
      visibleElements,
      animations,
      presenterNotes,
      scriptText: typeof p.scriptText === "string" ? p.scriptText : "",
      ghostGuides,
    } as WhiteboardDeckPage);
  }

  const schemaVersion = obj.schemaVersion !== undefined ? Number(obj.schemaVersion) : 3;
  const contentId =
    typeof obj.contentId === "string" && obj.contentId.trim()
      ? obj.contentId.trim()
      : undefined;
  const name =
    typeof obj.name === "string" && obj.name.trim()
      ? obj.name.trim()
      : contentId
      ? `${contentId} — Whiteboard Deck`
      : "Whiteboard Deck";
  const id =
    typeof obj.id === "string" && obj.id.trim()
      ? obj.id.trim()
      : `deck-${Date.now()}`;

  const deck = {
    ...obj,
    schemaVersion,
    id,
    contentId,
    name,
    createdAt: typeof obj.createdAt === "string" ? obj.createdAt : undefined,
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : undefined,
    pages: normalizedPages,
  } as WhiteboardDeckV3;

  return {
    ok: true,
    deck,
    rawJson: JSON.stringify(deck),
  };
}

export function computeWhiteboardDeckSummary(
  deck: WhiteboardDeckV3
): WhiteboardDeckSummary {
  let presentableCount = 0;
  let arollOnlyCount = 0;
  let animationCount = 0;
  let ghostCount = 0;
  let wordCount = 0;

  const slides: WhiteboardSlideSummaryItem[] = deck.pages.map((page, index) => {
    if (page.slideRole === "aroll-only") {
      arollOnlyCount++;
    } else {
      presentableCount++;
    }

    const anims = Array.isArray(page.animations) ? page.animations.length : 0;
    const ghostEls = (page.visibleElements || []).filter(isGhostElement);
    const ghostLabels = ghostEls
      .map((el) => truncateText(el.label || el.title || el.text || el.kind, 60))
      .filter(Boolean);
    const guidesCount = Array.isArray(page.ghostGuides) ? page.ghostGuides.length : 0;
    const slideGhostCount = ghostEls.length + guidesCount;
    const slideWords = countSpokenWords(page.scriptText || "");

    animationCount += anims;
    ghostCount += slideGhostCount;
    wordCount += slideWords;

    return {
      index,
      id: page.id,
      title: page.title || `Slide ${index + 1}`,
      slideRole: page.slideRole,
      animationCount: anims,
      ghostCount: slideGhostCount,
      wordCount: slideWords,
      ghostLabels,
    };
  });

  const estimatedMinutes =
    wordCount === 0 ? 0 : Math.max(0.5, Number((wordCount / 150).toFixed(1)));

  return {
    deckName: deck.name || "Whiteboard Deck",
    schemaVersion: deck.schemaVersion || 3,
    contentId: deck.contentId || null,
    totalSlides: deck.pages.length,
    presentableCount,
    arollOnlyCount,
    animationCount,
    ghostCount,
    wordCount,
    estimatedMinutes,
    slides,
  };
}

function summarizeElementLine(el: WhiteboardVisibleElement): string | null {
  const kind = String(el.kind || "").toLowerCase();

  if (isGhostElement(el)) {
    const label = truncateText(el.label || el.title || el.text || kind || "Sketch", 60);
    const hints = Array.isArray(el.hints)
      ? el.hints
          .filter((h): h is string => typeof h === "string" && h.trim().length > 0)
          .map((h) => truncateText(h, 80))
          .join("; ")
      : "";
    return hints
      ? `Ghost Sketch / Nano Banana: ${label} — ${hints}`
      : `Ghost Sketch / Nano Banana: ${label}`;
  }

  if (kind === "comparison") {
    const left = truncateText(el.leftTitle || "Left", 30);
    const right = truncateText(el.rightTitle || "Right", 30);
    const rowsCount = Array.isArray(el.rows) ? el.rows.length : 0;
    return rowsCount > 0
      ? `Comparison: ${left} vs ${right} (${rowsCount} row${rowsCount === 1 ? "" : "s"})`
      : `Comparison: ${left} vs ${right}`;
  }

  if (kind === "stepper") {
    const count = Array.isArray(el.steps)
      ? el.steps.length
      : Array.isArray(el.items)
      ? el.items.length
      : 0;
    return count > 0
      ? `Stepper: ${count} step${count === 1 ? "" : "s"}`
      : "Stepper";
  }

  if (kind === "bullets") {
    const count = Array.isArray(el.items)
      ? el.items.length
      : Array.isArray(el.rows)
      ? el.rows.length
      : 0;
    return count > 0
      ? `Bullets: ${count} item${count === 1 ? "" : "s"}`
      : "Bullets";
  }

  if (
    kind === "heading" ||
    kind === "eyebrow" ||
    kind === "card" ||
    kind === "badge" ||
    kind === "textbox" ||
    kind === "image"
  ) {
    const content = truncateText(el.text || el.title || el.label, 80);
    const prettyKind = kind.charAt(0).toUpperCase() + kind.slice(1);
    return content ? `${prettyKind}: ${content}` : prettyKind;
  }

  if (kind === "arrow" || kind === "divider") {
    return null;
  }

  const fallbackText = truncateText(el.text || el.label || el.title, 70);
  return fallbackText ? `${kind}: ${fallbackText}` : null;
}

export function summarizeSlideVisuals(
  page: WhiteboardDeckPage,
  index: number
): string {
  const roleTag = page.slideRole === "aroll-only" ? "A-ROLL" : "VISUAL";
  const header = `Slide ${index + 1}: ${page.title || `Slide ${index + 1}`} [${roleTag}]`;
  const lines: string[] = [header];

  for (const el of page.visibleElements || []) {
    const summary = summarizeElementLine(el);
    if (summary) lines.push(summary);
  }

  const guidesCount = Array.isArray(page.ghostGuides) ? page.ghostGuides.length : 0;
  if (guidesCount > 0) {
    lines.push(`Ghost Guides: ${guidesCount}`);
  }

  const animCount = Array.isArray(page.animations) ? page.animations.length : 0;
  if (animCount > 0) {
    lines.push(`Animations: ${animCount} step${animCount === 1 ? "" : "s"}`);
  }

  if (lines.length === 1 && page.slideRole === "aroll-only") {
    lines.push("Full-screen A-Roll talking head");
  }

  return lines.join("\n");
}

function summarizeSlideVisualElementsCompact(page: WhiteboardDeckPage): string {
  const parts: string[] = [];
  for (const el of page.visibleElements || []) {
    const summary = summarizeElementLine(el);
    if (summary) parts.push(summary);
  }
  const guidesCount = Array.isArray(page.ghostGuides) ? page.ghostGuides.length : 0;
  if (guidesCount > 0) {
    parts.push(`Ghost Guides: ${guidesCount}`);
  }
  const animCount = Array.isArray(page.animations) ? page.animations.length : 0;
  if (animCount > 0) {
    parts.push(`Animations: ${animCount} step${animCount === 1 ? "" : "s"}`);
  }
  if (parts.length === 0) {
    return page.slideRole === "aroll-only"
      ? "Full-screen A-Roll talking head"
      : "Whiteboard slide";
  }
  return parts.join(" • ");
}

export function resolveDeckColumnIds(existingColumns: ScriptColumnSchema[]): {
  columns: ScriptColumnSchema[];
  dialogueColId: string;
  rollColId: string;
  visualColId: string;
  audioColId: string;
} {
  const baseCols: ScriptColumnSchema[] =
    Array.isArray(existingColumns) && existingColumns.length > 0
      ? existingColumns.map((c) => ({
          ...c,
          options: Array.isArray(c.options) ? [...c.options] : c.options,
        }))
      : DEFAULT_FALLBACK_COLUMNS.map((c) => ({
          ...c,
          options: Array.isArray(c.options) ? [...c.options] : c.options,
        }));

  const findId = (exactIds: string[], nameIncludes: string[], fallbackId: string) => {
    const exact = baseCols.find((c) => exactIds.includes(c.id));
    if (exact) return exact.id;
    const byName = baseCols.find((c) => {
      const n = (c.name || "").toLowerCase();
      return nameIncludes.some((kw) => n.includes(kw));
    });
    return byName?.id || fallbackId;
  };

  const dialogueColId = findId(
    ["col_dialogue", "dialogue"],
    ["dialogue", "spoken", "speech"],
    baseCols.find((c) => c.type === "text")?.id || "col_dialogue"
  );
  const rollColId = findId(["col_roll", "roll_type"], ["roll"], "col_roll");
  const visualColId = findId(
    ["col_visual", "description"],
    ["visual", "b-roll", "scene", "slide"],
    "col_visual"
  );
  const audioColId = findId(
    ["col_audio", "remarks"],
    ["audio", "sfx", "presenter", "spoken cue"],
    "col_audio"
  );

  // Ensure "Whiteboard" and "A-Roll" exist on the Roll Type dropdown if present
  const rollCol = baseCols.find((c) => c.id === rollColId);
  if (rollCol && rollCol.type === "dropdown") {
    const opts = Array.isArray(rollCol.options) ? [...rollCol.options] : [];
    const hasOption = (label: string) =>
      opts.some((o) => o.trim().toLowerCase() === label.toLowerCase());
    if (!hasOption("A-Roll")) opts.push("A-Roll");
    if (!hasOption("Whiteboard")) opts.push("Whiteboard");
    rollCol.options = opts;
  }

  return {
    columns: baseCols,
    dialogueColId,
    rollColId,
    visualColId,
    audioColId,
  };
}

export function convertDeckToTableData(
  deck: WhiteboardDeckV3,
  existingColumns: ScriptColumnSchema[]
): {
  columns: ScriptColumnSchema[];
  rows: ScriptRowData[];
  dialogueColId: string;
  rollColId: string;
  visualColId: string;
  audioColId: string;
} {
  const resolved = resolveDeckColumnIds(existingColumns);

  const rows: ScriptRowData[] = deck.pages.map((page, idx) => {
    const rollValue = page.slideRole === "aroll-only" ? "A-Roll" : "Whiteboard";
    const visualSummary = summarizeSlideVisuals(page, idx);
    const cueSummary = (page.presenterNotes || []).join(" • ");

    const row: ScriptRowData = {
      sr_no: idx + 1,
      deck_slide_id: page.id,
      deck_slide_title: page.title,
      deck_slide_role: page.slideRole,
      [resolved.dialogueColId]: page.scriptText || "",
      [resolved.rollColId]: rollValue,
      [resolved.visualColId]: visualSummary,
      [resolved.audioColId]: cueSummary,
    };

    // Keep canonical fallback keys synchronized when column IDs differ
    if (resolved.dialogueColId !== "col_dialogue") row.col_dialogue = page.scriptText || "";
    if (resolved.rollColId !== "col_roll") row.col_roll = rollValue;
    if (resolved.visualColId !== "col_visual") row.col_visual = visualSummary;
    if (resolved.audioColId !== "col_audio") row.col_audio = cueSummary;

    return row;
  });

  return {
    ...resolved,
    rows,
  };
}

/**
 * Generates a single continuous `NotesDocument` v2 using ONLY semantic HTML
 * (`<h2>`, `<blockquote>`, `<p>`, `<strong>`, `<br>`) while preserving raw
 * `{...}` and `{{...}}` markers so TeleprompterConfig updates remain live.
 */
export function convertDeckToNotesDocument(deck: WhiteboardDeckV3): NotesDocument {
  const sections: string[] = [];

  deck.pages.forEach((page, idx) => {
    const roleLabel = page.slideRole === "aroll-only" ? "A-ROLL ONLY" : "VISUAL";
    const heading = `<h2>Slide ${idx + 1} — ${escapeHtml(page.title || `Slide ${idx + 1}`)} [${roleLabel}]</h2>`;
    sections.push(heading);

    const cueParts: string[] = [];
    if (page.presenterNotes && page.presenterNotes.length > 0) {
      cueParts.push(`<strong>Cues:</strong> ${escapeHtml(page.presenterNotes.join(" • "))}`);
    }
    const visualLine = summarizeSlideVisualElementsCompact(page);
    if (visualLine) {
      cueParts.push(`<strong>Visuals:</strong> ${escapeHtml(visualLine)}`);
    }
    if (cueParts.length > 0) {
      sections.push(`<blockquote>${cueParts.join("<br>")}</blockquote>`);
    }

    const rawScript = (page.scriptText || "").replace(/\r\n|\r/g, "\n").trim();
    if (rawScript) {
      const paragraphs = rawScript
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean);
      for (const para of paragraphs) {
        sections.push(`<p>${escapeHtml(para).replace(/\n/g, "<br>")}</p>`);
      }
    }
  });

  const contentHtml = sections.join("\n");
  const page: NotesPage = {
    id: "page_1",
    title: deck.name || "Whiteboard Script",
    contentHtml,
    plainText: htmlToPlainText(contentHtml),
    fontSize: DEFAULT_NOTES_FONT_SIZE,
    pageWidth: "a4",
    strokes: [],
    extraHeight: 0,
  };

  return {
    version: 2,
    activePageId: page.id,
    pages: [page],
  };
}

export function convertDeckToSerializedNotes(deck: WhiteboardDeckV3): string {
  return serializeNotesDocument(convertDeckToNotesDocument(deck));
}

export function buildUpdatedDeckForExport(
  deck: WhiteboardDeckV3,
  rows: ScriptRowData[],
  dialogueColId = "col_dialogue"
): WhiteboardDeckV3 {
  const cloned: WhiteboardDeckV3 = JSON.parse(JSON.stringify(deck));
  cloned.updatedAt = new Date().toISOString();

  if (Array.isArray(cloned.pages) && Array.isArray(rows) && rows.length > 0) {
    cloned.pages = cloned.pages.map((page, idx) => {
      const matchedRow =
        rows.find((r) => r.deck_slide_id && r.deck_slide_id === page.id) ||
        rows.find((r) => r.sr_no === idx + 1);

      if (!matchedRow) return page;

      const candidate =
        matchedRow[dialogueColId] ?? matchedRow.col_dialogue ?? matchedRow.dialogue;
      if (typeof candidate === "string") {
        return {
          ...page,
          scriptText: candidate,
        };
      }
      return page;
    });
  }

  return cloned;
}
