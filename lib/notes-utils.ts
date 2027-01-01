import {
  DEFAULT_TELEPROMPTER_CONFIG,
  TeleprompterConfig,
  TeleprompterTagDefinition,
  resolveTagStyleForSurface,
} from "@/lib/teleprompter-config";

export type NoteInkTool = "pen" | "highlighter";
export type NotesPageWidth = "full" | "a4";

export interface NoteStroke {
  id: string;
  tool: NoteInkTool;
  color: string; // "auto" resolves dynamically for Dark/Bright themes, or hex color
  size: number;
  points: [number, number, number?][]; // [x, y, pressure?]
}

export interface NotesPage {
  id: string;
  title: string;
  contentHtml: string;
  plainText: string;
  fontSize?: number;
  pageWidth?: NotesPageWidth;
  strokes?: NoteStroke[];
  extraHeight?: number;
}

export interface NotesDocument {
  version: 2;
  activePageId: string;
  pages: NotesPage[];
}

export const NOTES_FONT_SIZES = [12, 14, 16, 18, 20, 24, 28, 32] as const;
export const DEFAULT_NOTES_FONT_SIZE = 14;

export const INK_COLOR_PRESETS = [
  { id: "auto", label: "Auto Ink (Theme Adaptive)" },
  { id: "#3b82f6", label: "Blue" },
  { id: "#ef4444", label: "Red" },
  { id: "#10b981", label: "Emerald" },
  { id: "#f59e0b", label: "Amber" },
  { id: "#8b5cf6", label: "Purple" },
] as const;

export function createNotesPage(
  title = "Page 1",
  id?: string,
  pageWidth: NotesPageWidth = "a4"
): NotesPage {
  return {
    id: id || `page_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title,
    contentHtml: "",
    plainText: "",
    fontSize: DEFAULT_NOTES_FONT_SIZE,
    pageWidth,
    strokes: [],
    extraHeight: 0,
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

/**
 * Converts plain text (e.g. legacy notes) into safe HTML paragraphs/line breaks.
 */
export function plainTextToHtml(text: string): string {
  if (!text || !text.trim()) return "";
  return escapeHtml(text).replace(/\r\n|\r|\n/g, "<br>");
}

/**
 * Converts stored rich HTML into clean readable plain text while preserving paragraphs & list breaks.
 */
export function htmlToPlainText(html: string): string {
  if (!html) return "";

  if (typeof window !== "undefined" && typeof DOMParser !== "undefined") {
    try {
      const normalized = html
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/(p|div|h1|h2|h3|h4|blockquote)>/gi, "\n")
        .replace(/<li[^>]*>/gi, "• ")
        .replace(/<\/li>/gi, "\n");
      const doc = new DOMParser().parseFromString(normalized, "text/html");
      const rawText = doc.body.textContent || "";
      return rawText
        .replace(/\u00a0/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
    } catch {
      // Fall through to regex extractor
    }
  }

  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|h1|h2|h3|h4|blockquote)>/gi, "\n")
      .replace(/<li[^>]*>/gi, "• ")
      .replace(/<\/li>/gi, "\n")
      .replace(/<[^>]+>/g, "")
  )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function sanitizeStrokes(rawStrokes: unknown): NoteStroke[] {
  if (!Array.isArray(rawStrokes)) return [];
  const valid: NoteStroke[] = [];
  for (const s of rawStrokes) {
    if (!s || typeof s !== "object") continue;
    const obj = s as any;
    if (!Array.isArray(obj.points) || obj.points.length === 0) continue;
    valid.push({
      id:
        typeof obj.id === "string" && obj.id
          ? obj.id
          : `st_${Math.random().toString(36).slice(2, 9)}`,
      tool: obj.tool === "highlighter" ? "highlighter" : "pen",
      color: typeof obj.color === "string" && obj.color ? obj.color : "auto",
      size:
        typeof obj.size === "number" && obj.size > 0 && obj.size <= 48
          ? obj.size
          : 2,
      points: obj.points.filter(
        (pt: any) =>
          Array.isArray(pt) &&
          typeof pt[0] === "number" &&
          typeof pt[1] === "number"
      ),
    });
  }
  return valid;
}

/**
 * Sanitizes pasted or stored rich HTML down to ONLY formats supported by Notes & Teleprompter:
 * h1/h2/h3, p/div/blockquote, ul/ol/li, b/strong, i/em, u, s/strike/del, br, and safe text-align.
 * Strips all foreign colors, background colors, fonts, scripts, classes, and Google Docs wrapper artifacts.
 */
export function sanitizeNotesHtml(rawHtml: string): string {
  if (!rawHtml || !rawHtml.trim()) return "";

  if (typeof window === "undefined" || typeof DOMParser === "undefined") {
    return rawHtml;
  }

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawHtml, "text/html");
    const stripTags = new Set([
      "script",
      "style",
      "meta",
      "link",
      "head",
      "title",
      "iframe",
      "object",
      "embed",
      "svg",
      "noscript",
    ]);

    const sanitizeNode = (node: Node, outDoc: Document, inListItem = false): Node | null => {
      if (node.nodeType === Node.TEXT_NODE) {
        return outDoc.createTextNode(node.textContent || "");
      }
      if (node.nodeType !== Node.ELEMENT_NODE) {
        return null;
      }

      const el = node as HTMLElement;
      const tag = el.tagName.toLowerCase();

      if (stripTags.has(tag)) return null;
      if (tag === "br") return outDoc.createElement("br");
      if (tag === "hr") return outDoc.createElement("br");

      const appendSanitizedChildren = (target: Node, insideLi = inListItem) => {
        el.childNodes.forEach((child) => {
          const clean = sanitizeNode(child, outDoc, insideLi);
          if (clean) target.appendChild(clean);
        });
      };

      // Convert tables cleanly to line-separated blocks so pasted tables remain readable
      if (tag === "tr") {
        const p = outDoc.createElement("p");
        const cells = Array.from(el.children);
        cells.forEach((cell, idx) => {
          if (idx > 0) p.appendChild(outDoc.createTextNode("  •  "));
          cell.childNodes.forEach((child) => {
            const clean = sanitizeNode(child, outDoc, true);
            if (clean) p.appendChild(clean);
          });
        });
        return p.textContent?.trim() ? p : null;
      }

      // Block-level tags
      const headingMap: Record<string, string> = {
        h1: "h1",
        h2: "h2",
        h3: "h3",
        h4: "h3",
        h5: "h3",
        h6: "h3",
      };

      if (
        tag in headingMap ||
        tag === "p" ||
        tag === "div" ||
        tag === "blockquote" ||
        tag === "pre" ||
        tag === "ul" ||
        tag === "ol" ||
        tag === "li"
      ) {
        // Google Docs / Notion wrap list item text in <p>; flatten inside <li> to avoid double spacing
        if (inListItem && (tag === "p" || tag === "div")) {
          const frag = outDoc.createDocumentFragment();
          appendSanitizedChildren(frag, true);
          return frag;
        }

        const targetTag = headingMap[tag] || (tag === "pre" ? "p" : tag);
        const outEl = outDoc.createElement(targetTag);

        const align = el.style?.textAlign;
        if (align === "left" || align === "center" || align === "right") {
          outEl.style.textAlign = align;
        }

        appendSanitizedChildren(outEl, tag === "li" ? true : inListItem);
        return outEl;
      }

      // Inline formatting detection (covers semantic tags + CSS-styled spans from Docs/Word/ChatGPT)
      const style = el.style;
      const weight = style?.fontWeight?.toLowerCase() || "";
      const weightNum = parseInt(weight, 10);
      const hasExplicitNormalWeight = weight === "normal" || (!Number.isNaN(weightNum) && weightNum < 600);
      const isBoldTag = (tag === "b" || tag === "strong") && !hasExplicitNormalWeight;
      const isBoldStyle =
        weight === "bold" || weight === "bolder" || (!Number.isNaN(weightNum) && weightNum >= 600);

      const fontStyle = style?.fontStyle?.toLowerCase() || "";
      const isItalic =
        ((tag === "i" || tag === "em") && fontStyle !== "normal") || fontStyle === "italic";

      const deco = `${style?.textDecorationLine || ""} ${style?.textDecoration || ""}`.toLowerCase();
      const isUnderline =
        ((tag === "u" || tag === "ins") && !deco.includes("none")) || deco.includes("underline");
      const isStrike =
        tag === "s" ||
        tag === "strike" ||
        tag === "del" ||
        deco.includes("line-through");

      const innerFrag = outDoc.createDocumentFragment();
      appendSanitizedChildren(innerFrag, inListItem);

      let wrapped: Node = innerFrag;
      const wrapWith = (wrapperTag: string) => {
        const wrapper = outDoc.createElement(wrapperTag);
        wrapper.appendChild(wrapped);
        wrapped = wrapper;
      };

      if (isStrike) wrapWith("s");
      if (isUnderline) wrapWith("u");
      if (isItalic) wrapWith("em");
      if (isBoldTag || isBoldStyle) wrapWith("strong");

      return wrapped;
    };

    const container = doc.createElement("div");
    doc.body.childNodes.forEach((child) => {
      const clean = sanitizeNode(child, doc, false);
      if (clean) container.appendChild(clean);
    });

    // Preserve explicit newlines inside raw text nodes that came from <pre>
    return container.innerHTML;
  } catch {
    return rawHtml;
  }
}

/**
 * Parses raw `Script.custom_notes` (either v2 multi-page JSON or legacy plain text)
 * into a guaranteed valid `NotesDocument`.
 */
export function parseNotesDocument(raw: string | null | undefined): NotesDocument {
  if (raw && typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed.startsWith("{")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (
          parsed &&
          parsed.version === 2 &&
          Array.isArray(parsed.pages) &&
          parsed.pages.length > 0
        ) {
          const pages: NotesPage[] = parsed.pages.map((p: any, idx: number) => {
            const contentHtml = typeof p.contentHtml === "string" ? p.contentHtml : "";
            const plainText =
              typeof p.plainText === "string"
                ? p.plainText
                : htmlToPlainText(contentHtml);
            const strokes = sanitizeStrokes(p.strokes);
            const resolvedPageWidth: NotesPageWidth =
              p.pageWidth === "full" || p.pageWidth === "a4"
                ? p.pageWidth
                : strokes.length > 0
                ? "full"
                : "a4";

            return {
              id: typeof p.id === "string" && p.id ? p.id : `page_${idx + 1}`,
              title: typeof p.title === "string" && p.title.trim() ? p.title : `Page ${idx + 1}`,
              contentHtml,
              plainText,
              fontSize:
                typeof p.fontSize === "number" && p.fontSize >= 10 && p.fontSize <= 48
                  ? p.fontSize
                  : DEFAULT_NOTES_FONT_SIZE,
              pageWidth: resolvedPageWidth,
              strokes,
              extraHeight:
                typeof p.extraHeight === "number" && p.extraHeight >= 0
                  ? Math.min(4000, p.extraHeight)
                  : 0,
            };
          });

          const activeExists = pages.some((p) => p.id === parsed.activePageId);
          return {
            version: 2,
            activePageId: activeExists ? parsed.activePageId : pages[0].id,
            pages,
          };
        }
      } catch {
        // Not JSON; fall back to legacy plain-text note
      }
    }

    if (trimmed.length > 0) {
      const legacyPage: NotesPage = {
        id: "page_1",
        title: "Page 1",
        contentHtml: plainTextToHtml(raw),
        plainText: raw.trim(),
        fontSize: DEFAULT_NOTES_FONT_SIZE,
        pageWidth: "a4",
        strokes: [],
        extraHeight: 0,
      };
      return {
        version: 2,
        activePageId: "page_1",
        pages: [legacyPage],
      };
    }
  }

  const initialPage = createNotesPage("Page 1", "page_1", "a4");
  return {
    version: 2,
    activePageId: initialPage.id,
    pages: [initialPage],
  };
}

/**
 * Serializes a `NotesDocument` for persistence in `Script.custom_notes`.
 * Returns `""` when there is only 1 blank default page with no ink so empty scripts don't trigger `has_script`.
 */
export function serializeNotesDocument(doc: NotesDocument): string {
  const isSingleBlankDefault =
    doc.pages.length === 1 &&
    doc.pages[0].title === "Page 1" &&
    htmlToPlainText(doc.pages[0].contentHtml).trim() === "" &&
    (!doc.pages[0].fontSize || doc.pages[0].fontSize === DEFAULT_NOTES_FONT_SIZE) &&
    (!doc.pages[0].pageWidth || doc.pages[0].pageWidth === "a4") &&
    (!doc.pages[0].strokes || doc.pages[0].strokes.length === 0) &&
    (!doc.pages[0].extraHeight || doc.pages[0].extraHeight === 0);

  if (isSingleBlankDefault) {
    return "";
  }

  return JSON.stringify(doc);
}

/**
 * Checks whether stored `custom_notes` actually contains non-empty text OR handwritten strokes on any page.
 */
export function hasNotesContent(raw: string | null | undefined): boolean {
  if (!raw || !raw.trim()) return false;
  const doc = parseNotesDocument(raw);
  return doc.pages.some(
    (p) =>
      (p.plainText || htmlToPlainText(p.contentHtml)).trim().length > 0 ||
      (p.strokes && p.strokes.length > 0)
  );
}

/**
 * Extracts clean plain text from stored `custom_notes` (all pages with headings, or active page only).
 */
export function extractNotesPlainText(
  raw: string | null | undefined,
  options?: { activeOnly?: boolean }
): string {
  const doc = parseNotesDocument(raw);
  const pagesToRead = options?.activeOnly
    ? doc.pages.filter((p) => p.id === doc.activePageId)
    : doc.pages;

  const nonEmpty = pagesToRead
    .map((p) => ({
      title: p.title,
      text: (p.plainText || htmlToPlainText(p.contentHtml)).trim(),
    }))
    .filter((p) => p.text.length > 0);

  if (nonEmpty.length === 0) return "";
  if (doc.pages.length === 1) return nonEmpty[0].text;

  return nonEmpty.map((p) => `--- ${p.title} ---\n${p.text}`).join("\n\n");
}

/**
 * Checks whether notes text/HTML contains any matched `{...}` dialogue segment.
 */
export function hasCurlyDialogueMarkers(raw: string | null | undefined): boolean {
  return /\{[\s\S]*?\}/.test(raw || "");
}

/**
 * Wraps spoken dialogue text enclosed in `{...}` across DOM text nodes with
 * `.cp-dialogue-highlight` / `.cp-dialogue-brace` spans for teleprompter contrast.
 * Safely preserves formatting tags (`<strong>`, `<em>`, lists, multi-paragraph spans)
 * and leaves unmatched `{` untouched.
 */
export function highlightDialogueBracesInHtml(rawHtml: string): {
  html: string;
  hasHighlights: boolean;
} {
  if (!rawHtml || !rawHtml.includes("{") || typeof DOMParser === "undefined") {
    return { html: rawHtml, hasHighlights: false };
  }

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${rawHtml}</div>`, "text/html");
    const root = doc.body.firstElementChild;
    if (!root) return { html: rawHtml, hasHighlights: false };

    const textNodes: Text[] = [];
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let current = walker.nextNode();
    while (current) {
      if (current.nodeValue && current.nodeValue.length > 0) {
        textNodes.push(current as Text);
      }
      current = walker.nextNode();
    }

    if (textNodes.length === 0) {
      return { html: rawHtml, hasHighlights: false };
    }

    interface TextPos {
      nodeIdx: number;
      offset: number;
    }
    const ranges: { start: TextPos; end: TextPos }[] = [];
    let depth = 0;
    let activeStart: TextPos | null = null;

    for (let ni = 0; ni < textNodes.length; ni++) {
      const val = textNodes[ni].nodeValue || "";
      for (let oi = 0; oi < val.length; oi++) {
        const ch = val[oi];
        if (ch === "{") {
          if (depth === 0) {
            activeStart = { nodeIdx: ni, offset: oi };
          }
          depth++;
        } else if (ch === "}") {
          if (depth > 0) {
            depth--;
            if (depth === 0 && activeStart) {
              ranges.push({
                start: activeStart,
                end: { nodeIdx: ni, offset: oi },
              });
              activeStart = null;
            }
          }
        }
      }
    }

    if (ranges.length === 0) {
      return { html: rawHtml, hasHighlights: false };
    }

    for (let ni = 0; ni < textNodes.length; ni++) {
      const node = textNodes[ni];
      const val = node.nodeValue || "";
      const flags = new Uint8Array(val.length); // 0 = meta/plain, 1 = dialogue text, 2 = '{' or '}'

      for (const r of ranges) {
        if (ni < r.start.nodeIdx || ni > r.end.nodeIdx) continue;
        const from = ni === r.start.nodeIdx ? r.start.offset : 0;
        const to = ni === r.end.nodeIdx ? r.end.offset : val.length - 1;
        for (let i = from; i <= to; i++) {
          const isOuterBrace =
            (ni === r.start.nodeIdx && i === r.start.offset) ||
            (ni === r.end.nodeIdx && i === r.end.offset);
          flags[i] = isOuterBrace ? 2 : 1;
        }
      }

      let hasAny = false;
      for (let i = 0; i < flags.length; i++) {
        if (flags[i] !== 0) {
          hasAny = true;
          break;
        }
      }
      if (!hasAny) continue;

      const frag = doc.createDocumentFragment();
      let cursor = 0;
      while (cursor < val.length) {
        const flag = flags[cursor];
        let end = cursor + 1;
        while (end < val.length && flags[end] === flag) end++;
        const slice = val.slice(cursor, end);

        if (flag === 0) {
          frag.appendChild(doc.createTextNode(slice));
        } else if (flag === 2) {
          const brace = doc.createElement("span");
          brace.className = "cp-dialogue-brace";
          brace.textContent = slice;
          frag.appendChild(brace);
        } else {
          const span = doc.createElement("span");
          span.className = "cp-dialogue-highlight";
          span.textContent = slice;
          frag.appendChild(span);
        }
        cursor = end;
      }

      node.parentNode?.replaceChild(frag, node);
    }

    return { html: root.innerHTML, hasHighlights: true };
  } catch {
    return { html: rawHtml, hasHighlights: false };
  }
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Strips transient dynamic tag decoration spans (`data-cp-tag`, `data-cp-tag-delimiter`,
 * `data-cp-tag-badge`) back to pure HTML + raw tag text so saved scripts stay clean
 * and automatically adopt future Settings style updates.
 */
export function stripTagDecorationsFromHtml(rawHtml: string): string {
  if (
    !rawHtml ||
    !rawHtml.includes("data-cp-tag") ||
    typeof DOMParser === "undefined"
  ) {
    return rawHtml;
  }

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${rawHtml}</div>`, "text/html");
    const root = doc.body.firstElementChild;
    if (!root) return rawHtml;

    root.querySelectorAll("[data-cp-tag-badge]").forEach((el) => el.remove());

    const wrappers = Array.from(
      root.querySelectorAll("[data-cp-tag], [data-cp-tag-delimiter], [data-cp-tag-bold]")
    );
    // Unwrap innermost-first (reverse DOM order)
    for (let i = wrappers.length - 1; i >= 0; i--) {
      const el = wrappers[i];
      const parent = el.parentNode;
      if (!parent) continue;
      while (el.firstChild) {
        parent.insertBefore(el.firstChild, el);
      }
      parent.removeChild(el);
    }

    root.normalize();
    return root.innerHTML;
  } catch {
    return rawHtml;
  }
}

interface DynamicTagMatch {
  tag: TeleprompterTagDefinition;
  openStart: number;
  openEnd: number;
  bodyStart: number;
  bodyEnd: number;
  closeStart: number;
  closeEnd: number;
}

function findTagMatchesInText(
  fullText: string,
  tags: TeleprompterTagDefinition[]
): DynamicTagMatch[] {
  const claimed: { start: number; end: number }[] = [];
  const matches: DynamicTagMatch[] = [];

  const overlapsClaimed = (start: number, end: number) =>
    claimed.some((c) => start < c.end && end > c.start);

  const isCharClaimed = (idx: number) =>
    claimed.some((c) => idx >= c.start && idx < c.end);

  // Match longer/more-specific delimiters before shorter prefix delimiters
  // (e.g. `{{...}}` before `{...}`, `[[...]]` before `[...]`), breaking ties by user list order.
  const candidates: {
    tag: TeleprompterTagDefinition;
    startTag: string;
    endTag: string;
    priority: number;
  }[] = [];

  tags.forEach((tag, priority) => {
    if (!tag.enabled || !tag.startTag || !tag.endTag) return;
    const pairs = [
      { startTag: tag.startTag, endTag: tag.endTag },
      ...(tag.aliases || []),
    ];
    for (const pair of pairs) {
      if (!pair.startTag || !pair.endTag) continue;
      candidates.push({
        tag,
        startTag: pair.startTag,
        endTag: pair.endTag,
        priority,
      });
    }
  });

  candidates.sort((a, b) => {
    const lenDiff =
      b.startTag.length + b.endTag.length - (a.startTag.length + a.endTag.length);
    if (lenDiff !== 0) return lenDiff;
    const startDiff = b.startTag.length - a.startTag.length;
    if (startDiff !== 0) return startDiff;
    return a.priority - b.priority;
  });

  for (const { tag, startTag: sTag, endTag: eTag } of candidates) {
    // Balanced single-character distinct delimiters (e.g. "{" and "}")
    if (sTag.length === 1 && eTag.length === 1 && sTag !== eTag) {
      const searchStr = tag.caseSensitive ? fullText : fullText.toLowerCase();
      const sCh = tag.caseSensitive ? sTag : sTag.toLowerCase();
      const eCh = tag.caseSensitive ? eTag : eTag.toLowerCase();

      let depth = 0;
      let openPos = -1;
      for (let i = 0; i < searchStr.length; i++) {
        if (isCharClaimed(i)) continue;
        const ch = searchStr[i];
        if (ch === sCh) {
          if (depth === 0) openPos = i;
          depth++;
        } else if (ch === eCh && depth > 0) {
          depth--;
          if (depth === 0 && openPos >= 0) {
            const closeEnd = i + 1;
            if (!overlapsClaimed(openPos, closeEnd)) {
              claimed.push({ start: openPos, end: closeEnd });
              matches.push({
                tag,
                openStart: openPos,
                openEnd: openPos + 1,
                bodyStart: openPos + 1,
                bodyEnd: i,
                closeStart: i,
                closeEnd,
              });
            }
            openPos = -1;
          }
        }
      }
      continue;
    }

    // General delimiter pair (multi-char tags like {{...}} or [TAB-ANNOTATION]...[/TAB-ANNOTATION])
    const flags = tag.caseSensitive ? "g" : "gi";
    const regex = new RegExp(
      `(${escapeRegExp(sTag)})([\\s\\S]*?)(${escapeRegExp(eTag)})`,
      flags
    );

    let m: RegExpExecArray | null;
    while ((m = regex.exec(fullText)) !== null) {
      const openStart = m.index;
      const openEnd = openStart + m[1].length;
      const bodyStart = openEnd;
      const bodyEnd = bodyStart + m[2].length;
      const closeStart = bodyEnd;
      const closeEnd = closeStart + m[3].length;

      if (!overlapsClaimed(openStart, closeEnd)) {
        claimed.push({ start: openStart, end: closeEnd });
        matches.push({
          tag,
          openStart,
          openEnd,
          bodyStart,
          bodyEnd,
          closeStart,
          closeEnd,
        });
      }
    }
  }

  return matches;
}

/**
 * Applies all enabled tags from `TeleprompterConfig` across DOM text nodes.
 * - `mode: "teleprompter"`: strips raw start/end tags, inserts a compact Tag Name badge (if enabled),
 *   and wraps inner content in `<span data-cp-tag="<id>">`.
 * - `mode: "editor"`: keeps raw start/end tags visible inside `<span data-cp-tag-delimiter="<id>">`
 *   and wraps inner content in `<span data-cp-tag="<id>">` (preserving exact character offsets).
 */
export function applyDynamicTagsToHtml(
  rawHtml: string,
  config: TeleprompterConfig = DEFAULT_TELEPROMPTER_CONFIG,
  mode: "teleprompter" | "editor" = "teleprompter",
  surface: "dark" | "light" = "dark"
): {
  html: string;
  matchedTagIds: string[];
} {
  if (!rawHtml || typeof DOMParser === "undefined") {
    return { html: rawHtml, matchedTagIds: [] };
  }

  const enabledTags = (config?.tags || []).filter((t) => t.enabled);
  if (enabledTags.length === 0) {
    return { html: stripTagDecorationsFromHtml(rawHtml), matchedTagIds: [] };
  }

  try {
    const cleanInput = stripTagDecorationsFromHtml(rawHtml);
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${cleanInput}</div>`, "text/html");
    const root = doc.body.firstElementChild;
    if (!root) return { html: cleanInput, matchedTagIds: [] };

    const textNodes: Text[] = [];
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let current = walker.nextNode();
    while (current) {
      if (current.nodeValue && current.nodeValue.length > 0) {
        textNodes.push(current as Text);
      }
      current = walker.nextNode();
    }

    if (textNodes.length === 0) {
      return { html: cleanInput, matchedTagIds: [] };
    }

    const nodeStarts: number[] = [];
    let fullText = "";
    for (const node of textNodes) {
      nodeStarts.push(fullText.length);
      fullText += node.nodeValue || "";
    }

    const matches = findTagMatchesInText(fullText, enabledTags);
    if (matches.length === 0) {
      return { html: cleanInput, matchedTagIds: [] };
    }

    const matchedIdSet = new Set<string>();
    // Precompute inline *text* bold ranges inside dialogue ({}) matches
    const dialogueBoldRangesByMatch: {
      starStart: number;
      innerStart: number;
      innerEnd: number;
      starEnd: number;
    }[][] = matches.map((m) => {
      matchedIdSet.add(m.tag.id);
      const isDialogueTag =
        (m.tag.startTag === "{" && m.tag.endTag === "}") ||
        m.tag.id === "tag_spoken_dialogue";
      if (!isDialogueTag) return [];

      const bodySlice = fullText.slice(m.bodyStart, m.bodyEnd);
      const ranges: {
        starStart: number;
        innerStart: number;
        innerEnd: number;
        starEnd: number;
      }[] = [];
      const boldRe = /(?<!\*)\*(?!\s|\*)([^*]+?)(?<!\s)\*(?!\*)/g;
      let bm: RegExpExecArray | null;
      while ((bm = boldRe.exec(bodySlice)) !== null) {
        const starStart = m.bodyStart + bm.index;
        const starEnd = starStart + bm[0].length;
        ranges.push({
          starStart,
          innerStart: starStart + 1,
          innerEnd: starEnd - 1,
          starEnd,
        });
      }
      return ranges;
    });

    // Roles: 0 = plain, 1 = body, 2 = openStartChar (teleprompter badge anchor), 3 = open/close delimiter, 4 = dialogue *bold* body
    for (let ni = 0; ni < textNodes.length; ni++) {
      const node = textNodes[ni];
      const val = node.nodeValue || "";
      const nodeStart = nodeStarts[ni];
      const nodeEnd = nodeStart + val.length;

      const roles = new Uint8Array(val.length);
      const matchIndexByChar = new Int32Array(val.length);
      matchIndexByChar.fill(-1);
      let hasAny = false;

      for (let mi = 0; mi < matches.length; mi++) {
        const r = matches[mi];
        if (nodeEnd <= r.openStart || nodeStart >= r.closeEnd) continue;

        const mark = (gStart: number, gEnd: number, role: number) => {
          const from = Math.max(0, gStart - nodeStart);
          const to = Math.min(val.length, gEnd - nodeStart);
          for (let i = from; i < to; i++) {
            roles[i] = role;
            matchIndexByChar[i] = mi;
            hasAny = true;
          }
        };

        mark(r.openStart, r.openEnd, 3);
        if (mode === "teleprompter" && r.openStart >= nodeStart && r.openStart < nodeEnd) {
          roles[r.openStart - nodeStart] = 2;
          matchIndexByChar[r.openStart - nodeStart] = mi;
          hasAny = true;
        }
        mark(r.bodyStart, r.bodyEnd, 1);

        // Apply inline *bold* emphasis inside dialogue ({}) body
        const boldRanges = dialogueBoldRangesByMatch[mi];
        for (let bi = 0; bi < boldRanges.length; bi++) {
          const br = boldRanges[bi];
          if (nodeEnd <= br.starStart || nodeStart >= br.starEnd) continue;
          mark(br.starStart, br.innerStart, 3);
          mark(br.innerStart, br.innerEnd, 4);
          mark(br.innerEnd, br.starEnd, 3);
        }

        mark(r.closeStart, r.closeEnd, 3);
      }

      if (!hasAny) continue;

      const frag = doc.createDocumentFragment();
      let openTagSpan: HTMLSpanElement | null = null;
      let openTagMi = -1;

      const closeTagSpan = () => {
        openTagSpan = null;
        openTagMi = -1;
      };

      const getOrOpenTagSpan = (matchIdx: number, safeId: string) => {
        if (openTagSpan && openTagMi === matchIdx) {
          return openTagSpan;
        }
        const span = doc.createElement("span");
        span.setAttribute("data-cp-tag", safeId);
        frag.appendChild(span);
        openTagSpan = span;
        openTagMi = matchIdx;
        return span;
      };

      let cursor = 0;
      while (cursor < val.length) {
        const role = roles[cursor];
        const mi = matchIndexByChar[cursor];
        let end = cursor + 1;
        while (end < val.length && roles[end] === role && matchIndexByChar[end] === mi) {
          end++;
        }
        const slice = val.slice(cursor, end);

        if (role === 0 || mi < 0) {
          closeTagSpan();
          frag.appendChild(doc.createTextNode(slice));
        } else {
          const tag = matches[mi].tag;
          const safeId = tag.id.replace(/[^a-zA-Z0-9_-]/g, "");
          if (role === 1) {
            getOrOpenTagSpan(mi, safeId).appendChild(doc.createTextNode(slice));
          } else if (role === 4) {
            const strong = doc.createElement("strong");
            strong.setAttribute("data-cp-tag-bold", safeId);
            strong.textContent = slice;
            getOrOpenTagSpan(mi, safeId).appendChild(strong);
          } else if (role === 2 && mode === "teleprompter") {
            closeTagSpan();
            const resolvedStyle = resolveTagStyleForSurface(tag, surface);
            if (resolvedStyle.showBadge) {
              const badge = doc.createElement("span");
              badge.setAttribute("data-cp-tag-badge", safeId);
              badge.textContent = tag.name;
              frag.appendChild(badge);
            }
          } else if (role === 3 && mode === "editor") {
            closeTagSpan();
            const delim = doc.createElement("span");
            delim.setAttribute("data-cp-tag-delimiter", safeId);
            delim.textContent = slice;
            frag.appendChild(delim);
          } else if (role === 3 && openTagMi !== mi) {
            closeTagSpan();
          }
          // In teleprompter mode, role === 3 (raw start/end tags & * delimiters) is intentionally omitted
        }

        cursor = end;
      }

      node.parentNode?.replaceChild(frag, node);
    }

    return { html: root.innerHTML, matchedTagIds: Array.from(matchedIdSet) };
  } catch {
    return { html: rawHtml, matchedTagIds: [] };
  }
}

/**
 * Extracts structured page paragraphs & sanitized rich HTML for the Teleprompter view
 * using the user's dynamic TeleprompterConfig Tag Register.
 */
export function extractNotesPagesForTeleprompter(
  raw: string | null | undefined,
  config: TeleprompterConfig = DEFAULT_TELEPROMPTER_CONFIG,
  surface: "dark" | "light" = "dark"
): {
  pageId: string;
  pageTitle: string;
  paragraphs: string[];
  contentHtml: string;
  matchedTagIds: string[];
}[] {
  const doc = parseNotesDocument(raw);
  return doc.pages
    .map((page) => {
      const text = (page.plainText || htmlToPlainText(page.contentHtml)).trim();
      const paragraphs = text
        ? text
            .split(/\n\s*\n/)
            .map((p) => p.trim())
            .filter(Boolean)
        : [];
      const sanitized = page.contentHtml
        ? sanitizeNotesHtml(stripTagDecorationsFromHtml(page.contentHtml))
        : plainTextToHtml(text);
      const tagged = applyDynamicTagsToHtml(sanitized, config, "teleprompter", surface);
      return {
        pageId: page.id,
        pageTitle: page.title,
        paragraphs,
        contentHtml: tagged.html,
        matchedTagIds: tagged.matchedTagIds,
      };
    })
    .filter((p) => p.paragraphs.length > 0);
}
