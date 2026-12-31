"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  Play,
  Pause,
  RotateCcw,
  FlipHorizontal,
  X,
  Sun,
  Moon,
  Eye,
  EyeOff,
  AlignLeft,
  AlignCenter,
  ScanLine,
  SlidersHorizontal,
  RefreshCw,
  List,
} from "lucide-react";
import { ScriptRowData, ScriptColumnSchema } from "@/types/database";
import {
  applyDynamicTagsToHtml,
  extractNotesPagesForTeleprompter,
  hasNotesContent,
  plainTextToHtml,
} from "@/lib/notes-utils";
import {
  DEFAULT_TELEPROMPTER_CONFIG,
  TeleprompterConfig,
  buildTeleprompterTagCss,
  resolveTagStyleForSurface,
} from "@/lib/teleprompter-config";
import { WhiteboardDeckV3 } from "@/lib/whiteboard-deck-import";
import { useTheme } from "@/components/providers/theme-provider";

interface TeleprompterViewProps {
  rows: ScriptRowData[];
  columns?: ScriptColumnSchema[];
  notesText?: string;
  isNotesMainScript?: boolean;
  teleprompterConfig?: TeleprompterConfig;
  whiteboardDeck?: WhiteboardDeckV3 | null;
  videoTitle: string;
  uniqueContentId: string | null;
  onRefreshScript?: () => Promise<void> | void;
  onExit: () => void;
}

type PrompterWidth = "narrow" | "medium" | "wide";

export function TeleprompterView({
  rows,
  columns = [],
  notesText = "",
  isNotesMainScript = false,
  teleprompterConfig = DEFAULT_TELEPROMPTER_CONFIG,
  whiteboardDeck = null,
  videoTitle,
  uniqueContentId,
  onRefreshScript,
  onExit,
}: TeleprompterViewProps) {
  const { theme } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const scrollAccumRef = useRef<number>(0);

  const notesHasText = useMemo(() => hasNotesContent(notesText), [notesText]);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Surface color mode: defaults automatically to active app theme ("theme-dark" | "theme-bright"),
  // with 1-click manual override for glass beamsplitter rigs needing dark background during daytime.
  const [surfaceOverride, setSurfaceOverride] = useState<"dark" | "bright" | null>(null);
  const isDarkSurface =
    surfaceOverride !== null ? surfaceOverride === "dark" : theme === "theme-dark";
  const activeSurface: "dark" | "light" = isDarkSurface ? "dark" : "light";

  const notesPages = useMemo(
    () => extractNotesPagesForTeleprompter(notesText, teleprompterConfig, activeSurface),
    [notesText, teleprompterConfig, activeSurface]
  );

  const teleprompterTagCss = useMemo(
    () => buildTeleprompterTagCss(teleprompterConfig, activeSurface, ".cp-teleprompter-content"),
    [teleprompterConfig, activeSurface]
  );

  // Identify dynamic dialogue, roll & spoken cue columns
  const dialogueColId = useMemo(() => {
    if (!columns || columns.length === 0) return "col_dialogue";
    const exact = columns.find((c) => c.id === "col_dialogue" || c.id === "dialogue");
    if (exact) return exact.id;
    const byName = columns.find((c) => {
      const n = (c.name || "").toLowerCase();
      return n.includes("dialogue") || n.includes("spoken") || n.includes("speech");
    });
    if (byName) return byName.id;
    const textCols = columns.filter((c) => c.type === "text");
    return textCols[0]?.id || "col_dialogue";
  }, [columns]);

  const rollColId = useMemo(() => {
    if (!columns || columns.length === 0) return "col_roll";
    const exact = columns.find((c) => c.id === "col_roll" || c.id === "roll_type");
    if (exact) return exact.id;
    const byName = columns.find((c) => (c.name || "").toLowerCase().includes("roll"));
    return byName?.id || "col_roll";
  }, [columns]);

  const audioColId = useMemo(() => {
    if (!columns || columns.length === 0) return "col_audio";
    const exact = columns.find((c) => c.id === "col_audio" || c.id === "remarks");
    if (exact) return exact.id;
    const byName = columns.find((c) => {
      const n = (c.name || "").toLowerCase();
      if (n.includes("visual") || n.includes("b-roll")) return false;
      return n.includes("audio") || n.includes("sfx") || n.includes("presenter") || n.includes("spoken cue");
    });
    return byName?.id || "col_audio";
  }, [columns]);

  const renderedDialogueRows = useMemo(() => {
    return rows
      .map((row, idx) => {
        let rawDialogue: unknown =
          row[dialogueColId] ?? row.col_dialogue ?? row.dialogue ?? "";

        if (!rawDialogue && columns && columns.length > 0) {
          for (const c of columns) {
            if (c.type === "text" && row[c.id]) {
              rawDialogue = row[c.id];
              break;
            }
          }
        }

        const dialogueText = String(rawDialogue || "").trim();
        if (!dialogueText) return null;

        const rawRoll = row[rollColId] ?? row.col_roll ?? row.roll_type ?? "";
        const rollText = String(rawRoll).trim();
        const rawCue = row.col_visual ?? row.description ?? "";
        const cueText = String(rawCue).trim();
        const rawSpokenCues = row[audioColId] ?? row.col_audio ?? row.remarks ?? "";
        const spokenCuesText = String(rawSpokenCues).trim();

        const deckPage = whiteboardDeck?.pages?.find(
          (p) => row.deck_slide_id && p.id === row.deck_slide_id
        );
        const slideTitle =
          typeof row.deck_slide_title === "string" && row.deck_slide_title.trim()
            ? row.deck_slide_title.trim()
            : deckPage?.title || "";

        let slideRole: "aroll-only" | "presentable" | null = null;
        if (row.deck_slide_role === "aroll-only" || row.deck_slide_role === "presentable") {
          slideRole = row.deck_slide_role;
        } else if (deckPage?.slideRole) {
          slideRole = deckPage.slideRole;
        } else if (rollText.toLowerCase() === "a-roll") {
          slideRole = "aroll-only";
        } else if (rollText.toLowerCase() === "whiteboard") {
          slideRole = "presentable";
        }

        const tagged = applyDynamicTagsToHtml(
          plainTextToHtml(dialogueText),
          teleprompterConfig,
          "teleprompter",
          activeSurface
        );

        return {
          srNo: row.sr_no,
          rowIndex: idx,
          dialogueText,
          taggedHtml: tagged.html,
          matchedTagIds: tagged.matchedTagIds,
          rollText,
          cueText,
          spokenCuesText,
          slideTitle,
          slideRole,
        };
      })
      .filter(Boolean) as {
      srNo: number;
      rowIndex: number;
      dialogueText: string;
      taggedHtml: string;
      matchedTagIds: string[];
      rollText: string;
      cueText: string;
      spokenCuesText: string;
      slideTitle: string;
      slideRole: "aroll-only" | "presentable" | null;
    }[];
  }, [
    rows,
    columns,
    dialogueColId,
    rollColId,
    audioColId,
    whiteboardDeck,
    teleprompterConfig,
    activeSurface,
  ]);

  const defaultToNotes =
    notesHasText && (isNotesMainScript || renderedDialogueRows.length === 0);

  // View Source: Table vs Notes
  const [viewSource, setViewSource] = useState<"table" | "notes">(
    defaultToNotes ? "notes" : "table"
  );

  const activeLegendTags = useMemo(() => {
    const matchedIds = new Set<string>();
    if (viewSource === "notes") {
      for (const p of notesPages) {
        for (const id of p.matchedTagIds) matchedIds.add(id);
      }
    } else {
      for (const r of renderedDialogueRows) {
        for (const id of r.matchedTagIds) matchedIds.add(id);
      }
    }
    return teleprompterConfig.tags.filter((t) => t.enabled && matchedIds.has(t.id));
  }, [viewSource, notesPages, renderedDialogueRows, teleprompterConfig.tags]);

  const jumpTargets = useMemo(() => {
    if (viewSource === "table") {
      return renderedDialogueRows.map((row, idx) => ({
        idx,
        label: row.slideTitle
          ? `Slide ${row.srNo} — ${row.slideTitle}`
          : `Line #${row.srNo}`,
        role: row.slideRole,
      }));
    }

    const targets: {
      idx: number;
      label: string;
      role: "aroll-only" | "presentable" | null;
    }[] = [];
    let headingIdx = 0;
    for (const page of notesPages) {
      const headingRegex = /<h2[^>]*>([\s\S]*?)<\/h2>/gi;
      let match: RegExpExecArray | null;
      while ((match = headingRegex.exec(page.contentHtml)) !== null) {
        const plain = match[1]
          .replace(/<[^>]+>/g, "")
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/\s+/g, " ")
          .trim();
        if (!plain) continue;
        const lower = plain.toLowerCase();
        const role: "aroll-only" | "presentable" | null = lower.includes("a-roll")
          ? "aroll-only"
          : lower.includes("visual") || lower.includes("whiteboard")
          ? "presentable"
          : whiteboardDeck?.pages?.[headingIdx]?.slideRole || null;
        targets.push({ idx: headingIdx, label: plain, role });
        headingIdx++;
      }
    }
    return targets;
  }, [viewSource, renderedDialogueRows, notesPages, whiteboardDeck]);

  // If the active source is empty after a live refresh while the other source has script text, switch cleanly
  useEffect(() => {
    if (viewSource === "table" && renderedDialogueRows.length === 0 && notesHasText) {
      setViewSource("notes");
      setTextAlign("left");
    } else if (viewSource === "notes" && !notesHasText && renderedDialogueRows.length > 0) {
      setViewSource("table");
    }
  }, [viewSource, renderedDialogueRows.length, notesHasText]);

  const handleManualRefresh = useCallback(async () => {
    if (!onRefreshScript || isRefreshing) return;
    setIsRefreshing(true);
    try {
      await onRefreshScript();
    } finally {
      setIsRefreshing(false);
    }
  }, [onRefreshScript, isRefreshing]);

  // Auto-sync latest script when returning focus to the teleprompter window/tab
  useEffect(() => {
    if (!onRefreshScript) return;
    const handleFocus = () => {
      void onRefreshScript();
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void onRefreshScript();
      }
    };
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [onRefreshScript]);

  // Teleprompter Controls
  const [isPlaying, setIsPlaying] = useState(false);
  const [scrollSpeed, setScrollSpeed] = useState(2); // 0.5x to 8x
  const [fontSize, setFontSize] = useState(34); // 20 to 64px
  const [lineHeight, setLineHeight] = useState(1.7);
  const [isMirrored, setIsMirrored] = useState(false);
  const [textAlign, setTextAlign] = useState<"left" | "center">(
    defaultToNotes ? "left" : "center"
  );
  const [readerWidth, setReaderWidth] = useState<PrompterWidth>("medium");
  const [showGuide, setShowGuide] = useState(true);
  const [hudHidden, setHudHidden] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [slideJumpOpen, setSlideJumpOpen] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);

  useEffect(() => {
    setSlideJumpOpen(false);
  }, [viewSource, hudHidden]);

  const syncProgress = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    setScrollProgress(Math.min(100, Math.max(0, Math.round((el.scrollTop / maxScroll) * 100))));
  }, []);

  const handleJumpToSlide = useCallback((idx: number) => {
    setSlideJumpOpen(false);
    const container = containerRef.current;
    if (!container) return;

    const targetEl =
      viewSource === "table"
        ? container.querySelector<HTMLElement>(`[data-tp-slide-idx="${idx}"]`)
        : container.querySelectorAll<HTMLElement>(".cp-teleprompter-content h2")[idx];

    if (!targetEl) return;

    const elRect = targetEl.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const targetTop = Math.max(
      0,
      Math.round(
        elRect.top - containerRect.top + container.scrollTop - container.clientHeight * 0.24
      )
    );

    scrollAccumRef.current = targetTop;
    container.scrollTo({ top: targetTop, behavior: "smooth" });
    setTimeout(syncProgress, 250);
  }, [viewSource, syncProgress]);

  // Notify global AppHeader when teleprompter overlay is active so mobile bottom nav hides
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("contentpipe:teleprompter", { detail: { active: true } }));
    return () => {
      window.dispatchEvent(new CustomEvent("contentpipe:teleprompter", { detail: { active: false } }));
    };
  }, []);

  // Delta-time smooth sub-pixel auto-scroll loop
  useEffect(() => {
    if (!isPlaying) return;

    const el = containerRef.current;
    if (el) {
      scrollAccumRef.current = el.scrollTop;
    }

    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const target = containerRef.current;
      if (!target) return;

      const dtSec = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      const maxScroll = Math.max(0, target.scrollHeight - target.clientHeight);
      if (target.scrollTop >= maxScroll - 1) {
        setIsPlaying(false);
        setScrollProgress(100);
        return;
      }

      // 32 px/sec baseline per 1.0x ensures even 0.5x scrolls smoothly on 60Hz-120Hz panels
      scrollAccumRef.current = Math.min(
        maxScroll,
        scrollAccumRef.current + scrollSpeed * 32 * dtSec
      );
      target.scrollTop = scrollAccumRef.current;
      syncProgress();

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, scrollSpeed, syncProgress]);

  const handleReset = useCallback(() => {
    setIsPlaying(false);
    scrollAccumRef.current = 0;
    if (containerRef.current) {
      containerRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
    setScrollProgress(0);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        if (e.repeat) return;
        e.preventDefault();
        setIsPlaying((prev) => !prev);
      } else if (e.code === "Escape") {
        onExit();
      } else if ((e.key === "r" || e.key === "R") && !e.repeat) {
        handleReset();
      } else if ((e.key === "m" || e.key === "M") && !e.repeat) {
        setIsMirrored((prev) => !prev);
      } else if ((e.key === "h" || e.key === "H") && !e.repeat) {
        setHudHidden((prev) => !prev);
      } else if (e.code === "ArrowUp") {
        e.preventDefault();
        setScrollSpeed((s) => Math.min(8, Number((s + 0.5).toFixed(1))));
      } else if (e.code === "ArrowDown") {
        e.preventDefault();
        setScrollSpeed((s) => Math.max(0.5, Number((s - 0.5).toFixed(1))));
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onExit, handleReset]);

  const widthClass =
    readerWidth === "narrow"
      ? "max-w-xl"
      : readerWidth === "wide"
      ? "max-w-5xl"
      : "max-w-3xl";

  // Explicit theme-safe palettes (never rely on mismatched glass classes + hardcoded white text)
  const palette = isDarkSurface
    ? {
        root: "bg-[#06080e] text-[#f8fafc]",
        hud: "bg-[#0f172a]/92 text-[#f1f5f9] border-white/15 shadow-2xl",
        btn: "bg-white/10 hover:bg-white/20 text-white border-white/10",
        btnActive: "bg-emerald-500 text-slate-950 border-emerald-400 font-bold",
        pillTrack: "bg-white/8 border-white/10",
        muted: "text-slate-400",
        accent: "text-emerald-400",
        divider: "border-white/10",
        cardHover: "hover:bg-white/[0.03]",
        cueText: "text-slate-400",
        guideLine: "bg-emerald-400",
        guideBand: "bg-emerald-500/[0.05] border-y border-emerald-400/20",
        progressTrack: "bg-white/10",
        progressBar: "bg-emerald-400",
      }
    : {
        root: "bg-[#f8fafc] text-[#0f172a]",
        hud: "bg-white/95 text-[#0f172a] border-slate-200 shadow-lg",
        btn: "bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200/80",
        btnActive: "bg-indigo-600 text-white border-indigo-600 font-bold",
        pillTrack: "bg-slate-100 border-slate-200",
        muted: "text-slate-500",
        accent: "text-indigo-600",
        divider: "border-slate-200",
        cardHover: "hover:bg-slate-900/[0.03]",
        cueText: "text-slate-500",
        guideLine: "bg-indigo-600",
        guideBand: "bg-indigo-600/[0.05] border-y border-indigo-600/20",
        progressTrack: "bg-slate-200",
        progressBar: "bg-indigo-600",
      };

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col overflow-hidden select-none font-sans transition-colors duration-200 ${palette.root}`}
    >
      {/* Top Reading Progress Bar */}
      <div className={`w-full h-1 shrink-0 ${palette.progressTrack}`}>
        <div
          className={`h-full transition-[width] duration-100 ${palette.progressBar}`}
          style={{ width: `${scrollProgress}%` }}
        />
      </div>

      {/* Compact Reveal Pill when HUD is Hidden */}
      {hudHidden && (
        <div className="fixed top-3 right-3 z-30 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className={`px-3 py-1.5 rounded-full text-xs font-mono font-bold shadow-lg border cursor-pointer flex items-center gap-1.5 ${
              isPlaying
                ? "bg-amber-500 hover:bg-amber-400 text-slate-950 border-amber-400"
                : "bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-400"
            }`}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlaying ? "Pause" : "Scroll"}</span>
          </button>
          <button
            type="button"
            onClick={() => setHudHidden(false)}
            className={`px-2.5 py-1.5 rounded-full text-xs font-mono border shadow-lg cursor-pointer flex items-center gap-1 backdrop-blur-md ${palette.hud}`}
            title="Show controls (H)"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>HUD</span>
          </button>
        </div>
      )}

      {/* Mobile Portrait Slim Top Bar (< md) */}
      {!hudHidden && (
        <div className="md:hidden w-full px-2.5 pt-2.5 pb-1 z-20 shrink-0">
          <div
            className={`border backdrop-blur-xl rounded-2xl px-2.5 py-2 flex items-center justify-between gap-2 text-xs font-mono ${palette.hud}`}
          >
            <button
              type="button"
              onClick={onExit}
              className={`min-h-[36px] px-2.5 py-1 rounded-xl border font-semibold flex items-center gap-1 transition-colors cursor-pointer shrink-0 ${palette.btn}`}
              title="Exit Teleprompter (Esc)"
            >
              <X className="w-3.5 h-3.5" />
              <span>Exit</span>
            </button>

            <span className="font-bold text-xs truncate flex-1 min-w-0 text-center">
              {videoTitle}
            </span>

            <div className="flex items-center gap-1.5 shrink-0">
              {jumpTargets.length > 1 && (
                <button
                  type="button"
                  onClick={() => setSlideJumpOpen((o) => !o)}
                  className={`min-h-[36px] min-w-[36px] p-1.5 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                    slideJumpOpen ? palette.btnActive : palette.btn
                  }`}
                  title="Jump to slide"
                  aria-label="Jump to slide"
                >
                  <List className="w-3.5 h-3.5" />
                </button>
              )}
              {onRefreshScript && (
                <button
                  type="button"
                  onClick={handleManualRefresh}
                  disabled={isRefreshing}
                  className={`min-h-[36px] min-w-[36px] p-1.5 rounded-xl border flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 ${palette.btn}`}
                  title="Sync latest saved script"
                  aria-label="Sync latest saved script"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
                </button>
              )}
              {notesHasText && (
                <div className={`flex items-center p-0.5 rounded-xl border ${palette.pillTrack}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setViewSource("notes");
                      setTextAlign("left");
                    }}
                    className={`px-2 py-1 rounded-lg text-[10px] font-semibold transition-all cursor-pointer ${
                      viewSource === "notes" ? palette.btnActive : palette.muted
                    }`}
                  >
                    Notes
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewSource("table")}
                    className={`px-2 py-1 rounded-lg text-[10px] font-semibold transition-all cursor-pointer ${
                      viewSource === "table" ? palette.btnActive : palette.muted
                    }`}
                  >
                    Table
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  setHudHidden(true);
                }}
                className={`min-h-[36px] min-w-[36px] p-1.5 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${palette.btn}`}
                title="Hide controls (H)"
                aria-label="Hide HUD"
              >
                <EyeOff className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {slideJumpOpen && jumpTargets.length > 1 && (
            <div
              className={`mt-1.5 rounded-2xl border p-2 max-h-60 overflow-y-auto backdrop-blur-xl shadow-2xl space-y-1 ${palette.hud}`}
            >
              {jumpTargets.map((target) => (
                <button
                  key={`${target.idx}-${target.label}`}
                  type="button"
                  onClick={() => handleJumpToSlide(target.idx)}
                  className={`w-full px-2.5 py-2 rounded-xl text-left text-[11px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${palette.btn}`}
                >
                  <span className="truncate font-semibold">{target.label}</span>
                  {target.role && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 ${
                        target.role === "aroll-only"
                          ? "bg-amber-500/20 text-amber-400"
                          : "bg-emerald-500/20 text-emerald-400"
                      }`}
                    >
                      {target.role === "aroll-only" ? "A-Roll" : "Visual"}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Desktop Top Floating HUD Control Bar (md+) */}
      {!hudHidden && (
        <div className="hidden md:block w-full max-w-6xl mx-auto px-3 pt-3 pb-1 z-20 shrink-0">
          <div
            className={`border backdrop-blur-xl rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs font-mono ${palette.hud}`}
          >
            {/* Left: Exit & Meta */}
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={onExit}
                className={`px-2.5 py-1.5 rounded-xl border font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${palette.btn}`}
                title="Exit Teleprompter (Esc)"
              >
                <X className="w-3.5 h-3.5" />
                <span>Exit</span>
              </button>

              <div className="hidden lg:block min-w-0">
                <span className="font-bold truncate max-w-[210px] block leading-tight">
                  {videoTitle}
                </span>
                <span className={`text-[10px] block ${palette.muted}`}>
                  {uniqueContentId ? `${uniqueContentId} • ` : ""}
                  Space: Play • ↑↓: Speed • H: Hide HUD
                </span>
              </div>
            </div>

            {/* Center: Playback & Speed */}
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleReset}
                className={`p-2 rounded-xl border transition-colors cursor-pointer ${palette.btn}`}
                title="Reset to top (R)"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              {onRefreshScript && (
                <button
                  type="button"
                  onClick={handleManualRefresh}
                  disabled={isRefreshing}
                  className={`p-2 rounded-xl border transition-colors cursor-pointer disabled:opacity-50 ${palette.btn}`}
                  title="Sync latest saved script"
                  aria-label="Sync latest saved script"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
                </button>
              )}

              {jumpTargets.length > 1 && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setSlideJumpOpen((o) => !o)}
                    className={`px-2.5 py-1.5 rounded-xl border font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      slideJumpOpen ? palette.btnActive : palette.btn
                    }`}
                    title="Jump directly to a slide"
                  >
                    <List className="w-3.5 h-3.5" />
                    <span>Slides ({jumpTargets.length})</span>
                  </button>

                  {slideJumpOpen && (
                    <div
                      className={`absolute left-0 mt-2 w-72 max-h-80 overflow-y-auto rounded-2xl border p-2 backdrop-blur-xl shadow-2xl z-40 space-y-1 ${palette.hud}`}
                    >
                      {jumpTargets.map((target) => (
                        <button
                          key={`${target.idx}-${target.label}`}
                          type="button"
                          onClick={() => handleJumpToSlide(target.idx)}
                          className={`w-full px-2.5 py-1.5 rounded-xl text-left text-[11px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${palette.btn}`}
                        >
                          <span className="truncate font-semibold">{target.label}</span>
                          {target.role && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 ${
                                target.role === "aroll-only"
                                  ? "bg-amber-500/20 text-amber-400"
                                  : "bg-emerald-500/20 text-emerald-400"
                              }`}
                            >
                              {target.role === "aroll-only" ? "A-Roll" : "Visual"}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                className={`px-3.5 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm ${
                  isPlaying
                    ? "bg-amber-500 hover:bg-amber-400 text-slate-950"
                    : "bg-emerald-500 hover:bg-emerald-400 text-slate-950"
                }`}
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isPlaying ? "Pause" : "Scroll"}</span>
              </button>

              <div className={`flex items-center gap-2 px-2.5 py-1 rounded-xl border ${palette.pillTrack}`}>
                <span className={`text-[10px] ${palette.muted}`}>Speed</span>
                <input
                  type="range"
                  min="0.5"
                  max="8"
                  step="0.5"
                  value={scrollSpeed}
                  onChange={(e) => setScrollSpeed(parseFloat(e.target.value))}
                  className="w-16 sm:w-20 accent-emerald-500 cursor-pointer"
                />
                <span className={`font-bold text-xs w-8 ${palette.accent}`}>
                  {scrollSpeed}x
                </span>
              </div>
            </div>

            {/* Right: Size, Alignment, Width, Mirror, Surface Theme, Source */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {/* Font Size */}
              <div className={`flex items-center gap-1 px-2 py-1 rounded-xl border ${palette.pillTrack}`}>
                <button
                  type="button"
                  onClick={() => setFontSize((s) => Math.max(20, s - 4))}
                  className="px-1.5 py-0.5 rounded hover:opacity-75 cursor-pointer font-bold"
                  title="Decrease font size"
                >
                  A-
                </button>
                <span className="font-bold text-[11px] w-9 text-center">{fontSize}px</span>
                <button
                  type="button"
                  onClick={() => setFontSize((s) => Math.min(64, s + 4))}
                  className="px-1.5 py-0.5 rounded hover:opacity-75 cursor-pointer font-bold"
                  title="Increase font size"
                >
                  A+
                </button>
              </div>

              {/* Line Width Selector */}
              <div className={`hidden sm:flex items-center p-0.5 rounded-xl border ${palette.pillTrack}`}>
                {(["narrow", "medium", "wide"] as PrompterWidth[]).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setReaderWidth(w)}
                    className={`px-2 py-0.5 rounded-lg text-[10px] capitalize transition-all cursor-pointer ${
                      readerWidth === w ? palette.btnActive : palette.muted
                    }`}
                    title={`Column width: ${w}`}
                  >
                    {w === "narrow" ? "S" : w === "medium" ? "M" : "L"}
                  </button>
                ))}
              </div>

              {/* Text Alignment Toggle */}
              <button
                type="button"
                onClick={() => setTextAlign((a) => (a === "center" ? "left" : "center"))}
                className={`p-1.5 rounded-xl border transition-colors cursor-pointer ${palette.btn}`}
                title={`Switch text alignment (currently ${textAlign})`}
              >
                {textAlign === "center" ? (
                  <AlignCenter className="w-3.5 h-3.5" />
                ) : (
                  <AlignLeft className="w-3.5 h-3.5" />
                )}
              </button>

              {/* Reading Eye-Line Guide Toggle */}
              <button
                type="button"
                onClick={() => setShowGuide((g) => !g)}
                className={`p-1.5 rounded-xl border transition-colors cursor-pointer ${
                  showGuide ? palette.btnActive : palette.btn
                }`}
                title="Toggle camera eye-line guide"
              >
                <ScanLine className="w-3.5 h-3.5" />
              </button>

              {/* Mirror / Beamsplitter Flip */}
              <button
                type="button"
                onClick={() => setIsMirrored((m) => !m)}
                className={`p-1.5 rounded-xl border transition-colors cursor-pointer ${
                  isMirrored ? palette.btnActive : palette.btn
                }`}
                title="Mirror horizontally for beamsplitter glass rigs (M)"
              >
                <FlipHorizontal className="w-3.5 h-3.5" />
              </button>

              {/* Dark Rig vs Daylight Surface Switcher */}
              <button
                type="button"
                onClick={() => setSurfaceOverride(isDarkSurface ? "bright" : "dark")}
                className={`p-1.5 rounded-xl border transition-colors cursor-pointer ${palette.btn}`}
                title={
                  isDarkSurface
                    ? "Switch Teleprompter to Daylight Contrast"
                    : "Switch Teleprompter to Dark Studio Contrast"
                }
              >
                {isDarkSurface ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              </button>

              {/* Hide HUD */}
              <button
                type="button"
                onClick={() => setHudHidden(true)}
                className={`p-1.5 rounded-xl border transition-colors cursor-pointer ${palette.btn}`}
                title="Hide controls (H)"
              >
                <EyeOff className="w-3.5 h-3.5" />
              </button>

              {/* Source Switcher: Notes vs Table */}
              {notesHasText && (
                <div className={`flex items-center gap-0.5 p-0.5 rounded-xl border ${palette.pillTrack}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setViewSource("notes");
                      setTextAlign("left");
                    }}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold transition-all cursor-pointer ${
                      viewSource === "notes" ? palette.btnActive : palette.muted
                    }`}
                  >
                    Notes
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewSource("table")}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold transition-all cursor-pointer ${
                      viewSource === "table" ? palette.btnActive : palette.muted
                    }`}
                  >
                    Table
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Viewport Wrapper with Camera Eye-Line Guide */}
      <div className="relative flex-1 min-h-0">
        {showGuide && (
          <div
            className={`pointer-events-none absolute inset-x-0 top-[30%] -translate-y-1/2 h-24 z-10 flex items-center justify-between px-3 sm:px-6 ${palette.guideBand}`}
          >
            <div className={`w-6 sm:w-10 h-[2px] rounded-full opacity-80 ${palette.guideLine}`} />
            <div className={`w-6 sm:w-10 h-[2px] rounded-full opacity-80 ${palette.guideLine}`} />
          </div>
        )}

        {/* Scrollable Script Canvas (note: NO smooth-scroll class here so rAF stays silky) */}
        <div
          ref={containerRef}
          onScroll={() => {
            if (!isPlaying && containerRef.current) {
              scrollAccumRef.current = containerRef.current.scrollTop;
            }
            syncProgress();
          }}
          onClick={() => setIsPlaying((p) => !p)}
          className="h-full overflow-y-auto px-5 sm:px-10 md:px-16 pt-[24vh] pb-[60vh] cursor-pointer"
        >
          <div
            className={`${widthClass} mx-auto transition-transform duration-200 ${
              isMirrored ? "-scale-x-100" : ""
            } ${textAlign === "center" ? "text-center" : "text-left"}`}
            style={{
              fontSize: `${fontSize}px`,
              lineHeight,
            }}
          >
            {teleprompterTagCss && <style>{teleprompterTagCss}</style>}
            {activeLegendTags.length > 0 && (
              <div
                className={`mb-4 px-4 flex flex-wrap items-center gap-2.5 text-[11px] font-mono select-none ${palette.muted}`}
              >
                {activeLegendTags.map((tag) => {
                  const st = resolveTagStyleForSurface(tag, activeSurface);
                  return (
                    <span
                      key={tag.id}
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md font-semibold"
                      style={{
                        backgroundColor: st.badgeBgColor,
                        color: st.badgeTextColor,
                      }}
                    >
                      <span>{tag.name}</span>
                    </span>
                  );
                })}
                {teleprompterConfig.dimUnwrappedText && (
                  <span>vs. Script Meta / Cues</span>
                )}
              </div>
            )}

            {viewSource === "notes" ? (
              notesPages.length === 0 ? (
                <div className={`italic py-16 text-xl text-center ${palette.muted}`}>
                  No script text found in Notes.
                </div>
              ) : (
                notesPages.map((page) => {
                  const shouldDimUnwrapped =
                    teleprompterConfig.dimUnwrappedText && page.matchedTagIds.length > 0;
                  const unwrappedStyle: React.CSSProperties | undefined = shouldDimUnwrapped
                    ? {
                        color: isDarkSurface
                          ? `rgba(248, 250, 252, ${teleprompterConfig.unwrappedOpacity / 100})`
                          : `rgba(15, 23, 42, ${teleprompterConfig.unwrappedOpacity / 100})`,
                      }
                    : undefined;

                  return (
                    <div
                      key={page.pageId}
                      className={`py-6 border-b rounded-2xl px-4 transition-colors ${palette.divider} ${palette.cardHover}`}
                    >
                      {notesPages.length > 1 && (
                        <div
                          className={`text-[11px] font-mono uppercase tracking-widest mb-3 select-none ${palette.accent}`}
                        >
                          {page.pageTitle}
                        </div>
                      )}
                      <div
                        style={unwrappedStyle}
                        className={`cp-teleprompter-content tracking-wide antialiased break-words space-y-4 ${
                          shouldDimUnwrapped ? "font-normal" : "font-medium"
                        } [&_h1]:text-[1.4em] [&_h1]:font-extrabold [&_h1]:leading-tight [&_h2]:mt-8 [&_h2:first-child]:mt-0 [&_h2]:mb-2 [&_h2]:px-3.5 [&_h2]:py-2 [&_h2]:rounded-xl [&_h2]:border-l-4 [&_h2]:text-[1.08em] [&_h2]:font-extrabold [&_h2]:tracking-normal [&_h2]:leading-snug ${
                          isDarkSurface
                            ? "[&_h2]:bg-white/[0.06] [&_h2]:border-emerald-400 [&_h2]:text-emerald-300 [&_blockquote]:bg-white/[0.04] [&_blockquote]:border-sky-400/60"
                            : "[&_h2]:bg-indigo-50 [&_h2]:border-indigo-600 [&_h2]:text-indigo-900 [&_blockquote]:bg-slate-100 [&_blockquote]:border-indigo-400/70"
                        } [&_h3]:text-[1.05em] [&_h3]:font-semibold [&_ul]:list-disc [&_ul]:pl-8 [&_ol]:list-decimal [&_ol]:pl-8 [&_li]:my-1.5 [&_blockquote]:border-l-4 [&_blockquote]:rounded-r-xl [&_blockquote]:pl-4 [&_blockquote]:pr-3 [&_blockquote]:py-2 [&_blockquote]:text-[0.68em] [&_blockquote]:leading-relaxed [&_blockquote]:font-mono [&_blockquote]:italic [&_blockquote]:opacity-90 ${
                          textAlign === "center"
                            ? "[&_ul]:inline-block [&_ul]:text-left [&_ol]:inline-block [&_ol]:text-left"
                            : ""
                        }`}
                        dangerouslySetInnerHTML={{ __html: page.contentHtml }}
                      />
                    </div>
                  );
                })
              )
            ) : renderedDialogueRows.length === 0 ? (
              <div className={`italic py-16 text-xl text-center ${palette.muted}`}>
                No dialogue lines found in Script Table.
              </div>
            ) : (
              <div className="cp-teleprompter-content">
                {renderedDialogueRows.map((row, idx) => {
                  const shouldDimUnwrapped =
                    teleprompterConfig.dimUnwrappedText && row.matchedTagIds.length > 0;
                  const unwrappedStyle: React.CSSProperties | undefined = shouldDimUnwrapped
                    ? {
                        color: isDarkSurface
                          ? `rgba(248, 250, 252, ${teleprompterConfig.unwrappedOpacity / 100})`
                          : `rgba(15, 23, 42, ${teleprompterConfig.unwrappedOpacity / 100})`,
                      }
                    : undefined;

                  return (
                    <div
                      key={`${row.srNo}-${idx}`}
                      data-tp-slide-idx={idx}
                      className={`py-6 border-b rounded-2xl px-4 transition-colors ${palette.divider} ${palette.cardHover}`}
                    >
                      <div className="flex flex-wrap items-center gap-2 mb-3 select-none font-mono">
                        <span className={`text-[11px] uppercase tracking-widest ${palette.accent}`}>
                          {row.slideTitle ? `Slide ${row.srNo}` : `Line #${row.srNo}`}
                        </span>

                        {row.slideRole === "aroll-only" ? (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-amber-500/20 text-amber-400 border border-amber-500/30">
                            A-Roll
                          </span>
                        ) : row.slideRole === "presentable" ? (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                            Whiteboard / Visual
                          </span>
                        ) : row.rollText ? (
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border ${palette.pillTrack} ${palette.muted}`}
                          >
                            {row.rollText}
                          </span>
                        ) : null}

                        {row.slideTitle && (
                          <span className="text-xs font-semibold opacity-90 truncate max-w-full">
                            {row.slideTitle}
                          </span>
                        )}
                      </div>

                      <div
                        style={unwrappedStyle}
                        className={`tracking-wide antialiased break-words ${
                          shouldDimUnwrapped ? "font-normal" : "font-medium"
                        }`}
                        dangerouslySetInnerHTML={{ __html: row.taggedHtml }}
                      />

                      {row.spokenCuesText && (
                        <p
                          className={`text-xs font-mono mt-3 px-3 py-1.5 rounded-lg border-l-2 ${
                            isDarkSurface
                              ? "bg-white/[0.04] border-sky-400/60 text-sky-300/90"
                              : "bg-sky-50 border-sky-500/70 text-sky-900"
                          }`}
                        >
                          <strong className="uppercase tracking-wider mr-1.5">Cues:</strong>
                          {row.spokenCuesText}
                        </p>
                      )}

                      {row.cueText && (
                        <p className={`text-xs font-mono italic mt-2 whitespace-pre-line ${palette.cueText}`}>
                          Action / Cue: {row.cueText}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div
              className={`py-36 text-center text-xs font-mono uppercase tracking-widest ${palette.muted}`}
            >
              — End of Script —
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Floating Bottom Thumb Dock (< md) */}
      {!hudHidden && (
        <div className="md:hidden fixed bottom-4 inset-x-3 z-30 pb-[env(safe-area-inset-bottom)] font-mono text-xs">
          {/* Expandable Settings Popover */}
          {mobileMoreOpen && (
            <div
              className={`mb-2 rounded-2xl border p-3 backdrop-blur-xl shadow-2xl space-y-2.5 animate-in fade-in slide-in-from-bottom-2 duration-150 ${palette.hud}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-[11px] ${palette.muted}`}>Width</span>
                <div className={`flex items-center p-0.5 rounded-xl border ${palette.pillTrack}`}>
                  {(["narrow", "medium", "wide"] as PrompterWidth[]).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setReaderWidth(w)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                        readerWidth === w ? palette.btnActive : palette.muted
                      }`}
                    >
                      {w === "narrow" ? "S" : w === "medium" ? "M" : "L"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => setTextAlign((a) => (a === "center" ? "left" : "center"))}
                  className={`min-h-[38px] px-2 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[10px] cursor-pointer ${palette.btn}`}
                >
                  {textAlign === "center" ? (
                    <AlignCenter className="w-3.5 h-3.5" />
                  ) : (
                    <AlignLeft className="w-3.5 h-3.5" />
                  )}
                  <span>{textAlign === "center" ? "Center" : "Left"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowGuide((g) => !g)}
                  className={`min-h-[38px] px-2 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[10px] cursor-pointer ${
                    showGuide ? palette.btnActive : palette.btn
                  }`}
                >
                  <ScanLine className="w-3.5 h-3.5" />
                  <span>Guide</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsMirrored((m) => !m)}
                  className={`min-h-[38px] px-2 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[10px] cursor-pointer ${
                    isMirrored ? palette.btnActive : palette.btn
                  }`}
                >
                  <FlipHorizontal className="w-3.5 h-3.5" />
                  <span>Mirror</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSurfaceOverride(isDarkSurface ? "bright" : "dark")}
                  className={`min-h-[38px] px-2 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[10px] cursor-pointer ${palette.btn}`}
                >
                  {isDarkSurface ? (
                    <Sun className="w-3.5 h-3.5" />
                  ) : (
                    <Moon className="w-3.5 h-3.5" />
                  )}
                  <span>{isDarkSurface ? "Day" : "Dark"}</span>
                </button>
              </div>
            </div>
          )}

          {/* Main Thumb Dock Bar */}
          <div
            className={`border backdrop-blur-xl rounded-2xl px-2 py-2 shadow-2xl flex items-center justify-between gap-1.5 ${palette.hud}`}
          >
            <button
              type="button"
              onClick={handleReset}
              className={`min-w-[38px] min-h-[38px] rounded-xl border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${palette.btn}`}
              title="Reset to top"
              aria-label="Reset scroll"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className={`min-h-[38px] px-3 rounded-xl font-bold flex items-center gap-1 transition-all cursor-pointer shadow-sm shrink-0 ${
                isPlaying
                  ? "bg-amber-500 hover:bg-amber-400 text-slate-950"
                  : "bg-emerald-500 hover:bg-emerald-400 text-slate-950"
              }`}
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlaying ? "Pause" : "Play"}</span>
            </button>

            {/* Speed Slider */}
            <div className={`flex items-center gap-1.5 px-2 py-1 rounded-xl border flex-1 min-w-0 ${palette.pillTrack}`}>
              <input
                type="range"
                min="0.5"
                max="8"
                step="0.5"
                value={scrollSpeed}
                onChange={(e) => setScrollSpeed(parseFloat(e.target.value))}
                aria-label="Scroll speed"
                className="w-full min-w-[44px] accent-emerald-500 cursor-pointer"
              />
              <span className={`font-bold text-[11px] shrink-0 ${palette.accent}`}>
                {scrollSpeed}x
              </span>
            </div>

            {/* Font Size A- / A+ */}
            <div className={`flex items-center gap-0.5 px-1 py-0.5 rounded-xl border shrink-0 ${palette.pillTrack}`}>
              <button
                type="button"
                onClick={() => setFontSize((s) => Math.max(20, s - 4))}
                className="min-w-[28px] min-h-[34px] rounded-lg hover:opacity-75 cursor-pointer font-bold text-[11px]"
                title="Decrease font size"
              >
                A-
              </button>
              <button
                type="button"
                onClick={() => setFontSize((s) => Math.min(64, s + 4))}
                className="min-w-[28px] min-h-[34px] rounded-lg hover:opacity-75 cursor-pointer font-bold text-[11px]"
                title="Increase font size"
              >
                A+
              </button>
            </div>

            {/* Settings Popover Toggle */}
            <button
              type="button"
              onClick={() => setMobileMoreOpen((o) => !o)}
              className={`min-w-[38px] min-h-[38px] rounded-xl border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                mobileMoreOpen ? palette.btnActive : palette.btn
              }`}
              title="Teleprompter display settings"
              aria-label="More teleprompter settings"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
