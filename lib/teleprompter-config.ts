export type TeleprompterBorderStyle = "none" | "solid" | "dashed" | "underline";

export interface TeleprompterTagStyle {
  fontColor: string; // "auto" or "#rrggbb"
  highlightColor: string; // "none" or "#rrggbb"
  highlightOpacity: number; // 0 to 100
  borderStyle: TeleprompterBorderStyle;
  borderColor: string; // "auto" or "#rrggbb"
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  uppercase: boolean;
  fontScale: number; // 0.85 to 1.3
  showBadge: boolean;
  badgeBgColor: string; // "#rrggbb"
  badgeTextColor: string; // "#rrggbb"
}

export interface TeleprompterTagAlias {
  startTag: string;
  endTag: string;
}

export interface TeleprompterTagDefinition {
  id: string;
  name: string;
  startTag: string;
  endTag: string;
  aliases?: TeleprompterTagAlias[];
  caseSensitive: boolean;
  enabled: boolean;
  darkStyle: TeleprompterTagStyle;
  useLightOverride: boolean;
  lightStyle?: TeleprompterTagStyle;
}

export interface TeleprompterConfig {
  version: 1;
  dimUnwrappedText: boolean;
  unwrappedOpacity: number; // 35 to 100
  tags: TeleprompterTagDefinition[];
}

export const TAG_COLOR_SWATCHES = [
  "#10b981", // Emerald
  "#38bdf8", // Sky
  "#f59e0b", // Amber
  "#a855f7", // Purple
  "#f43f5e", // Rose
  "#ec4899", // Pink
  "#6366f1", // Indigo
  "#84cc16", // Lime
  "#ffffff", // White
  "#0f172a", // Slate 900
] as const;

export const DEFAULT_TAG_STYLE_DARK: TeleprompterTagStyle = {
  fontColor: "#ffffff",
  highlightColor: "#10b981",
  highlightOpacity: 24,
  borderStyle: "underline",
  borderColor: "#34d399",
  bold: true,
  italic: false,
  underline: false,
  strikethrough: false,
  uppercase: false,
  fontScale: 1,
  showBadge: true,
  badgeBgColor: "#10b981",
  badgeTextColor: "#020617",
};

export const DEFAULT_SPOKEN_BEATS_TAG: TeleprompterTagDefinition = {
  id: "tag_spoken_beats",
  name: "Spoken Beats",
  startTag: "{{",
  endTag: "}}",
  caseSensitive: false,
  enabled: true,
  darkStyle: {
    fontColor: "#fef3c7",
    highlightColor: "#f59e0b",
    highlightOpacity: 24,
    borderStyle: "solid",
    borderColor: "#fbbf24",
    bold: true,
    italic: false,
    underline: false,
    strikethrough: false,
    uppercase: false,
    fontScale: 1,
    showBadge: true,
    badgeBgColor: "#f59e0b",
    badgeTextColor: "#020617",
  },
  useLightOverride: true,
  lightStyle: {
    fontColor: "#78350f",
    highlightColor: "#fde68a",
    highlightOpacity: 55,
    borderStyle: "solid",
    borderColor: "#d97706",
    bold: true,
    italic: false,
    underline: false,
    strikethrough: false,
    uppercase: false,
    fontScale: 1,
    showBadge: true,
    badgeBgColor: "#d97706",
    badgeTextColor: "#ffffff",
  },
};

export const DEFAULT_TELEPROMPTER_CONFIG: TeleprompterConfig = {
  version: 1,
  dimUnwrappedText: true,
  unwrappedOpacity: 58,
  tags: [
    DEFAULT_SPOKEN_BEATS_TAG,
    {
      id: "tag_spoken_dialogue",
      name: "Spoken Dialogue",
      startTag: "{",
      endTag: "}",
      caseSensitive: false,
      enabled: true,
      darkStyle: {
        fontColor: "#ffffff",
        highlightColor: "#10b981",
        highlightOpacity: 24,
        borderStyle: "underline",
        borderColor: "#34d399",
        bold: true,
        italic: false,
        underline: false,
        strikethrough: false,
        uppercase: false,
        fontScale: 1,
        showBadge: true,
        badgeBgColor: "#10b981",
        badgeTextColor: "#020617",
      },
      useLightOverride: true,
      lightStyle: {
        fontColor: "#064e3b",
        highlightColor: "#a7f3d0",
        highlightOpacity: 55,
        borderStyle: "underline",
        borderColor: "#059669",
        bold: true,
        italic: false,
        underline: false,
        strikethrough: false,
        uppercase: false,
        fontScale: 1,
        showBadge: true,
        badgeBgColor: "#059669",
        badgeTextColor: "#ffffff",
      },
    },
    {
      id: "tag_tab_annotation",
      name: "Tab Annotation",
      startTag: "[TAB-ANNOTATION]",
      endTag: "[/TAB-ANNOTATION]",
      aliases: [
        { startTag: "[TAB-ANNOTATION]", endTag: "[/TAB-ANNITATION]" },
        { startTag: "[TAB-ANNITATION]", endTag: "[/TAB-ANNITATION]" },
        { startTag: "[TAB-ANNITATION]", endTag: "[/TAB-ANNOTATION]" },
      ],
      caseSensitive: false,
      enabled: true,
      darkStyle: {
        fontColor: "#e0f2fe",
        highlightColor: "#0ea5e9",
        highlightOpacity: 22,
        borderStyle: "dashed",
        borderColor: "#38bdf8",
        bold: false,
        italic: true,
        underline: false,
        strikethrough: false,
        uppercase: false,
        fontScale: 0.96,
        showBadge: true,
        badgeBgColor: "#38bdf8",
        badgeTextColor: "#020617",
      },
      useLightOverride: true,
      lightStyle: {
        fontColor: "#0c4a6e",
        highlightColor: "#bae6fd",
        highlightOpacity: 65,
        borderStyle: "dashed",
        borderColor: "#0284c7",
        bold: false,
        italic: true,
        underline: false,
        strikethrough: false,
        uppercase: false,
        fontScale: 0.96,
        showBadge: true,
        badgeBgColor: "#0284c7",
        badgeTextColor: "#ffffff",
      },
    },
  ],
};

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

function cleanHex(val: unknown, fallback: string, allowKeyword?: string): string {
  if (typeof val !== "string") return fallback;
  const trimmed = val.trim();
  if (allowKeyword && trimmed.toLowerCase() === allowKeyword) return allowKeyword;
  if (HEX_RE.test(trimmed)) return trimmed.toLowerCase();
  return fallback;
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === "number" ? val : Number(val);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function withDefaultSpokenBeatsFallback(
  config: TeleprompterConfig
): TeleprompterConfig {
  const hasDoubleBraceTag = (config.tags || []).some(
    (t) =>
      (t.startTag === "{{" && t.endTag === "}}") ||
      (t.aliases || []).some((a) => a.startTag === "{{" && a.endTag === "}}")
  );
  if (hasDoubleBraceTag) {
    return config;
  }
  return {
    ...config,
    tags: [...(config.tags || []), DEFAULT_SPOKEN_BEATS_TAG],
  };
}

export function normalizeTagStyle(
  raw: unknown,
  fallback: TeleprompterTagStyle = DEFAULT_TAG_STYLE_DARK
): TeleprompterTagStyle {
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<TeleprompterTagStyle>;
  const borderStyle: TeleprompterBorderStyle =
    s.borderStyle === "none" ||
    s.borderStyle === "solid" ||
    s.borderStyle === "dashed" ||
    s.borderStyle === "underline"
      ? s.borderStyle
      : fallback.borderStyle;

  return {
    fontColor: cleanHex(s.fontColor, fallback.fontColor, "auto"),
    highlightColor: cleanHex(s.highlightColor, fallback.highlightColor, "none"),
    highlightOpacity: Math.round(clampNum(s.highlightOpacity, 0, 100, fallback.highlightOpacity)),
    borderStyle,
    borderColor: cleanHex(s.borderColor, fallback.borderColor, "auto"),
    bold: typeof s.bold === "boolean" ? s.bold : fallback.bold,
    italic: typeof s.italic === "boolean" ? s.italic : fallback.italic,
    underline: typeof s.underline === "boolean" ? s.underline : fallback.underline,
    strikethrough:
      typeof s.strikethrough === "boolean" ? s.strikethrough : fallback.strikethrough,
    uppercase: typeof s.uppercase === "boolean" ? s.uppercase : fallback.uppercase,
    fontScale: Number(clampNum(s.fontScale, 0.85, 1.3, fallback.fontScale).toFixed(2)),
    showBadge: typeof s.showBadge === "boolean" ? s.showBadge : fallback.showBadge,
    badgeBgColor: cleanHex(s.badgeBgColor, fallback.badgeBgColor),
    badgeTextColor: cleanHex(s.badgeTextColor, fallback.badgeTextColor),
  };
}

export function normalizeTeleprompterConfig(raw: unknown): TeleprompterConfig {
  if (!raw) return DEFAULT_TELEPROMPTER_CONFIG;
  let parsed: any = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return DEFAULT_TELEPROMPTER_CONFIG;
    }
  }
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.tags)) {
    return DEFAULT_TELEPROMPTER_CONFIG;
  }

  const seenIds = new Set<string>();
  const tags: TeleprompterTagDefinition[] = [];

  for (let i = 0; i < parsed.tags.length; i++) {
    const item = parsed.tags[i];
    if (!item || typeof item !== "object") continue;
    const name = typeof item.name === "string" ? item.name.trim() : "";
    const startTag = typeof item.startTag === "string" ? item.startTag.trim() : "";
    const endTag = typeof item.endTag === "string" ? item.endTag.trim() : "";
    if (!name || !startTag || !endTag) continue;

    let id =
      typeof item.id === "string" && /^[a-zA-Z0-9_-]+$/.test(item.id.trim())
        ? item.id.trim()
        : `tag_${i + 1}`;
    while (seenIds.has(id)) {
      id = `${id}_${i + 1}`;
    }
    seenIds.add(id);

    const darkStyle = normalizeTagStyle(item.darkStyle, DEFAULT_TAG_STYLE_DARK);
    const useLightOverride = Boolean(item.useLightOverride);
    let lightStyle = item.lightStyle
      ? normalizeTagStyle(item.lightStyle, deriveAutoLightStyle(darkStyle))
      : undefined;

    // Auto-heal legacy buggy default where Spoken Dialogue (green in Dark mode)
    // shipped with Amber/Yellow (#fcd34d / #f59e0b) in Daylight mode, colliding with Bullet/Beats.
    if (
      lightStyle &&
      (id === "tag_spoken_dialogue" || (startTag === "{" && endTag === "}")) &&
      (darkStyle.highlightColor === "#10b981" || darkStyle.badgeBgColor === "#10b981") &&
      lightStyle.highlightColor === "#fcd34d" &&
      lightStyle.borderColor === "#f59e0b" &&
      lightStyle.badgeBgColor === "#f59e0b"
    ) {
      lightStyle = {
        ...lightStyle,
        fontColor: "#064e3b",
        highlightColor: "#a7f3d0",
        highlightOpacity: 55,
        borderColor: "#059669",
        badgeBgColor: "#059669",
        badgeTextColor: "#ffffff",
      };
    }

    const aliases: TeleprompterTagAlias[] | undefined = Array.isArray(item.aliases)
      ? item.aliases
          .filter(
            (a: any) =>
              a &&
              typeof a.startTag === "string" &&
              a.startTag.trim() &&
              typeof a.endTag === "string" &&
              a.endTag.trim()
          )
          .map((a: any) => ({
            startTag: a.startTag.trim(),
            endTag: a.endTag.trim(),
          }))
      : undefined;

    tags.push({
      id,
      name,
      startTag,
      endTag,
      ...(aliases && aliases.length > 0 ? { aliases } : {}),
      caseSensitive: Boolean(item.caseSensitive),
      enabled: item.enabled !== false,
      darkStyle,
      useLightOverride,
      ...(lightStyle ? { lightStyle } : {}),
    });
  }

  return {
    version: 1,
    dimUnwrappedText:
      typeof parsed.dimUnwrappedText === "boolean"
        ? parsed.dimUnwrappedText
        : DEFAULT_TELEPROMPTER_CONFIG.dimUnwrappedText,
    unwrappedOpacity: Math.round(
      clampNum(parsed.unwrappedOpacity, 35, 100, DEFAULT_TELEPROMPTER_CONFIG.unwrappedOpacity)
    ),
    tags,
  };
}

export function hexToRgba(hex: string, opacityPercent: number): string {
  if (!HEX_RE.test(hex)) return "transparent";
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const alpha = Math.min(1, Math.max(0, opacityPercent / 100));
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`;
}

function getRelativeLuminance(hex: string): number {
  if (!HEX_RE.test(hex)) return 0.5;
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Automatically derives a readable Daylight / Light-mode style from a Dark-mode tag style
 * when the user hasn't configured an explicit light override.
 */
export function deriveAutoLightStyle(dark: TeleprompterTagStyle): TeleprompterTagStyle {
  const isVeryLightFont =
    dark.fontColor !== "auto" && getRelativeLuminance(dark.fontColor) > 0.65;

  return {
    ...dark,
    fontColor: isVeryLightFont ? "#0f172a" : dark.fontColor,
    highlightOpacity:
      dark.highlightColor !== "none"
        ? Math.min(60, Math.max(dark.highlightOpacity, 28))
        : 0,
  };
}

export function resolveTagStyleForSurface(
  tag: TeleprompterTagDefinition,
  surface: "dark" | "light"
): TeleprompterTagStyle {
  if (surface === "dark") return tag.darkStyle;
  if (tag.useLightOverride && tag.lightStyle) return tag.lightStyle;
  return deriveAutoLightStyle(tag.darkStyle);
}

/**
 * Generates scoped CSS rules for all configured tags so both Script Notes and Teleprompter
 * render the exact formatting configured in Settings without baking static inline styles into DB HTML.
 */
export function buildTeleprompterTagCss(
  config: TeleprompterConfig,
  surface: "dark" | "light",
  scopeSelector: string
): string {
  const rules: string[] = [];

  for (const tag of config.tags) {
    if (!tag.enabled) continue;
    const st = resolveTagStyleForSurface(tag, surface);
    const safeId = tag.id.replace(/[^a-zA-Z0-9_-]/g, "");
    if (!safeId) continue;

    const bodyDecls: string[] = [
      "-webkit-box-decoration-break: clone",
      "box-decoration-break: clone",
      "border-radius: 5px",
      "padding: 1px 4px",
    ];

    if (st.fontColor && st.fontColor !== "auto") {
      bodyDecls.push(`color: ${st.fontColor}`);
    } else {
      bodyDecls.push(`color: ${surface === "dark" ? "#f8fafc" : "#0f172a"}`);
    }

    if (st.highlightColor && st.highlightColor !== "none" && st.highlightOpacity > 0) {
      bodyDecls.push(`background-color: ${hexToRgba(st.highlightColor, st.highlightOpacity)}`);
    }

    const resolvedBorderColor =
      st.borderColor && st.borderColor !== "auto"
        ? st.borderColor
        : st.highlightColor !== "none"
        ? st.highlightColor
        : st.badgeBgColor;

    if (st.borderStyle === "solid") {
      bodyDecls.push(`border: 1.5px solid ${hexToRgba(resolvedBorderColor, 75)}`);
    } else if (st.borderStyle === "dashed") {
      bodyDecls.push(`border: 1.5px dashed ${hexToRgba(resolvedBorderColor, 75)}`);
    } else if (st.borderStyle === "underline") {
      bodyDecls.push(`border-bottom: 2px solid ${hexToRgba(resolvedBorderColor, 85)}`);
    }

    if (st.bold) bodyDecls.push("font-weight: 700");
    if (st.italic) bodyDecls.push("font-style: italic");

    const textDecos: string[] = [];
    if (st.underline) textDecos.push("underline");
    if (st.strikethrough) textDecos.push("line-through");
    if (textDecos.length > 0) {
      bodyDecls.push(`text-decoration: ${textDecos.join(" ")}`);
    }

    if (st.uppercase) bodyDecls.push("text-transform: uppercase");
    if (st.fontScale !== 1) bodyDecls.push(`font-size: ${st.fontScale}em`);

    rules.push(`${scopeSelector} [data-cp-tag="${safeId}"] { ${bodyDecls.join("; ")}; }`);

    // Inline *emphasis* bold inside dialogue ({}) tags:
    // When the tag itself has Bold (700) enabled, lighten surrounding non-emphasized text
    // inside spans that contain *bold* phrases to 500 so *bold* (900 + crisp stroke) pops unmistakably.
    if (st.bold) {
      rules.push(
        `${scopeSelector} [data-cp-tag="${safeId}"]:has([data-cp-tag-bold="${safeId}"]) { font-weight: 500; }`
      );
      rules.push(
        `${scopeSelector} [data-cp-tag-bold="${safeId}"] { font-weight: 900; -webkit-text-stroke: 0.028em currentColor; letter-spacing: -0.01em; }`
      );
    } else {
      rules.push(
        `${scopeSelector} [data-cp-tag-bold="${safeId}"] { font-weight: 800; -webkit-text-stroke: 0.02em currentColor; letter-spacing: -0.01em; }`
      );
    }

    // Teleprompter Tag Name Badge
    const badgeDecls: string[] = [
      "display: inline-block",
      "vertical-align: middle",
      "margin-right: 0.45em",
      "padding: 0.14em 0.5em",
      "border-radius: 6px",
      `background-color: ${st.badgeBgColor}`,
      `color: ${st.badgeTextColor}`,
      "font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
      "font-size: 0.46em",
      "font-weight: 700",
      "font-style: normal",
      "text-transform: uppercase",
      "letter-spacing: 0.06em",
      "line-height: 1.4",
      "user-select: none",
    ];
    rules.push(`${scopeSelector} [data-cp-tag-badge="${safeId}"] { ${badgeDecls.join("; ")}; }`);

    // Script Notes visible start/end tag delimiters
    const delimColor =
      st.badgeBgColor || (surface === "dark" ? "#94a3b8" : "#64748b");
    const delimDecls: string[] = [
      `color: ${delimColor}`,
      `background-color: ${hexToRgba(delimColor, surface === "dark" ? 16 : 14)}`,
      "font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
      "font-size: 0.82em",
      "font-weight: 600",
      "font-style: normal",
      "border-radius: 4px",
      "padding: 0px 3px",
      "opacity: 0.85",
    ];
    rules.push(
      `${scopeSelector} [data-cp-tag-delimiter="${safeId}"] { ${delimDecls.join("; ")}; }`
    );
  }

  return rules.join("\n");
}
