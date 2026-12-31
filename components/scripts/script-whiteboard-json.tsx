"use client";

import React, { useState, useRef, useEffect, useMemo } from "react";
import {
  FileJson2,
  Upload,
  Download,
  Trash2,
  Star,
  Minimize2,
  Maximize2,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Code2,
  FileText,
  ClipboardPaste,
  X,
} from "lucide-react";
import {
  countSlideWords,
  formatEstimatedRuntime,
  normalizeWhiteboardJsonInput,
  parseWhiteboardDeckJson,
  updateSlideScriptInRawJson,
} from "@/lib/whiteboard-json-utils";

interface ScriptWhiteboardJsonProps {
  whiteboardJson: string;
  contentItemUniqueId?: string | null;
  canEdit: boolean;
  onUpdateWhiteboardJson: (nextJson: string) => void;
  isMainScript?: boolean;
  onMakeMainScript?: () => void;
  isMinimized?: boolean;
  onToggleMinimize?: () => void;
}

function AutoResizeTextarea({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (nextVal: string) => void;
  placeholder?: string;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(76, el.scrollHeight)}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      rows={3}
      className="w-full min-h-[76px] p-3 text-sm leading-relaxed rounded-xl glass-input resize-y font-sans"
    />
  );
}

function hasDoubleBraceBeats(text: string): boolean {
  return /\{\{[\s\S]*?\}\}/.test(text);
}

function hasSingleBraceDialogue(text: string): boolean {
  // Strip {{...}} pairs first so we only detect standalone {...} markers
  const withoutDouble = text.replace(/\{\{[\s\S]*?\}\}/g, "");
  return /\{[\s\S]*?\}/.test(withoutDouble);
}

export function ScriptWhiteboardJson({
  whiteboardJson,
  contentItemUniqueId,
  canEdit,
  onUpdateWhiteboardJson,
  isMainScript = false,
  onMakeMainScript,
  isMinimized = false,
  onToggleMinimize,
}: ScriptWhiteboardJsonProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [viewMode, setViewMode] = useState<"script" | "raw">("script");
  const [isDragOver, setIsDragOver] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteDraft, setPasteDraft] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const [pendingImport, setPendingImport] = useState<{
    normalizedJson: string;
    deckContentId: string;
    expectedContentId: string;
  } | null>(null);

  // Local draft for Raw JSON view so broken intermediate typing never corrupts stored deck
  const [rawDraft, setRawDraft] = useState<string>(whiteboardJson);

  useEffect(() => {
    setRawDraft(whiteboardJson);
  }, [whiteboardJson]);

  const hasRawContent = whiteboardJson.trim().length > 0;
  const parsed = useMemo(
    () => (hasRawContent ? parseWhiteboardDeckJson(whiteboardJson) : null),
    [whiteboardJson, hasRawContent]
  );

  // If stored JSON fails to parse, auto-switch to Raw JSON so user can inspect/fix/clear
  useEffect(() => {
    if (hasRawContent && parsed && !parsed.ok) {
      setViewMode("raw");
    }
  }, [hasRawContent, parsed]);

  const rawDraftValidation = useMemo(() => {
    if (!rawDraft.trim()) {
      return { ok: false as const, error: "JSON is empty." };
    }
    return parseWhiteboardDeckJson(rawDraft);
  }, [rawDraft]);

  const attemptImportRawJson = (rawText: string) => {
    const res = normalizeWhiteboardJsonInput(rawText);
    if (!res.ok) {
      setImportError(res.error);
      return;
    }

    setImportError(null);
    const deckCid = res.parsed.contentId.trim();
    const expectedCid = (contentItemUniqueId || "").trim();

    if (
      deckCid &&
      expectedCid &&
      deckCid.toLowerCase() !== expectedCid.toLowerCase()
    ) {
      setPendingImport({
        normalizedJson: res.normalizedJson,
        deckContentId: deckCid,
        expectedContentId: expectedCid,
      });
      return;
    }

    setPendingImport(null);
    setShowPasteBox(false);
    setPasteDraft("");
    setConfirmClear(false);
    onUpdateWhiteboardJson(res.normalizedJson);
    setViewMode("script");
  };

  const handleConfirmPendingImport = () => {
    if (!pendingImport) return;
    const next = pendingImport.normalizedJson;
    setPendingImport(null);
    setShowPasteBox(false);
    setPasteDraft("");
    setConfirmClear(false);
    setImportError(null);
    onUpdateWhiteboardJson(next);
    setViewMode("script");
  };

  const handleCancelPendingImport = () => {
    setPendingImport(null);
  };

  const handleFileSelected = async (file: File | null | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      attemptImportRawJson(text);
    } catch {
      setImportError("Could not read the selected file.");
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleDownload = () => {
    if (!hasRawContent) return;
    const rawSlug =
      (parsed && parsed.ok && (parsed.contentId || parsed.deck.id)) ||
      contentItemUniqueId ||
      "whiteboard-script";
    const safeSlug = rawSlug
      .trim()
      .replace(/[^a-zA-Z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "whiteboard-script";

    const blob = new Blob([whiteboardJson], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = safeSlug.endsWith(".jsdeck.json")
      ? safeSlug
      : `${safeSlug}.jsdeck.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleClear = () => {
    onUpdateWhiteboardJson("");
    setRawDraft("");
    setImportError(null);
    setPendingImport(null);
    setConfirmClear(false);
    setShowPasteBox(false);
    setPasteDraft("");
    setViewMode("script");
  };

  const handleApplyRawDraft = () => {
    if (!rawDraftValidation.ok) return;
    attemptImportRawJson(rawDraft);
  };

  return (
    <div
      className={`card-theme rounded-xl sm:rounded-2xl overflow-hidden transition-all duration-250 ${
        isMainScript ? "border-primary/50 shadow-md ring-1 ring-primary/25" : ""
      }`}
    >
      {/* Hidden file input */}
      {canEdit && (
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.jsdeck.json,application/json"
          className="hidden"
          onChange={(e) => {
            void handleFileSelected(e.target.files?.[0]);
          }}
        />
      )}

      {/* Persistent Header Bar */}
      <div
        onClick={() => onToggleMinimize?.()}
        role={onToggleMinimize ? "button" : undefined}
        tabIndex={onToggleMinimize ? 0 : undefined}
        onKeyDown={(e) => {
          if (onToggleMinimize && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            onToggleMinimize();
          }
        }}
        title={
          onToggleMinimize
            ? isMinimized
              ? "Click bar to expand Whiteboard JSON"
              : "Click bar to minimize Whiteboard JSON"
            : undefined
        }
        className={`px-2.5 py-2 sm:px-4 sm:py-2.5 bg-muted/40 flex flex-wrap items-center justify-between gap-2 text-xs select-none transition-colors ${
          onToggleMinimize ? "cursor-pointer hover:bg-muted/60" : ""
        } ${isMinimized ? "" : "border-b border-border/60"}`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <div
            className={`p-1.5 rounded-md shrink-0 ${
              isMainScript
                ? "bg-primary text-primary-foreground"
                : "bg-primary/10 text-primary"
            }`}
          >
            <FileJson2 className="w-3.5 h-3.5" />
          </div>
          <span className="text-xs font-bold font-mono text-foreground">
            Whiteboard JSON
          </span>

          {parsed && parsed.ok && (
            <>
              {parsed.contentId && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-primary/10 text-primary border border-primary/25">
                  {parsed.contentId}
                </span>
              )}
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-muted/60 text-muted-foreground border border-border/60">
                <strong className="text-foreground">{parsed.presentableCount}</strong>{" "}
                Visual ·{" "}
                <strong className="text-foreground">{parsed.arollCount}</strong>{" "}
                A-Roll
              </span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-muted/60 text-muted-foreground border border-border/60">
                <strong className="text-foreground">{parsed.totalWords}</strong>w · ~
                {formatEstimatedRuntime(parsed.totalWords)}
              </span>
            </>
          )}

          {isMainScript && (
            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-primary/15 text-primary border border-primary/30 flex items-center gap-1">
              <Star className="w-2.5 h-2.5 fill-primary text-primary" />
              <span>Primary Script</span>
            </span>
          )}
        </div>

        <div
          className="flex items-center gap-1.5 sm:gap-2 shrink-0 flex-wrap"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Script View / Raw JSON Toggle */}
          {hasRawContent && !isMinimized && (
            <div className="flex items-center p-0.5 rounded-xl glass-subtle border border-border/70 text-[11px] font-mono">
              <button
                type="button"
                onClick={() => setViewMode("script")}
                className={`px-2 py-1 rounded-lg font-semibold flex items-center gap-1 cursor-pointer transition-all ${
                  viewMode === "script"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <FileText className="w-3 h-3" />
                <span>Script View</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setRawDraft(whiteboardJson);
                  setViewMode("raw");
                }}
                className={`px-2 py-1 rounded-lg font-semibold flex items-center gap-1 cursor-pointer transition-all ${
                  viewMode === "raw"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Code2 className="w-3 h-3" />
                <span>Raw JSON</span>
              </button>
            </div>
          )}

          {/* Upload JSON */}
          {canEdit && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-2.5 py-1 rounded-xl text-[11px] font-semibold glass-subtle hover:border-primary/40 text-foreground flex items-center gap-1.5 cursor-pointer transition-all"
              title="Upload a .jsdeck.json file"
            >
              <Upload className="w-3 h-3" />
              <span className="hidden sm:inline">Upload JSON</span>
            </button>
          )}

          {/* Download .jsdeck.json (available to both editors and view-only users) */}
          {hasRawContent && (
            <button
              type="button"
              onClick={handleDownload}
              className="px-2.5 py-1 rounded-xl text-[11px] font-semibold glass-subtle hover:border-primary/40 text-foreground flex items-center gap-1.5 cursor-pointer transition-all"
              title="Download lossless .jsdeck.json including all script edits"
            >
              <Download className="w-3 h-3" />
              <span className="hidden md:inline">Download .jsdeck.json</span>
              <span className="md:hidden">Download</span>
            </button>
          )}

          {/* Clear with 2-step confirmation */}
          {canEdit && hasRawContent && (
            confirmClear ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleClear}
                  className="px-2 py-1 rounded-xl text-[11px] font-semibold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer transition-all"
                >
                  Confirm Clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-2 py-1 rounded-xl text-[11px] font-semibold glass-subtle text-muted-foreground hover:text-foreground cursor-pointer transition-all"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="px-2 py-1 rounded-xl text-[11px] font-semibold glass-subtle hover:border-rose-500/40 hover:text-rose-400 text-muted-foreground flex items-center gap-1 cursor-pointer transition-all"
                title="Clear Whiteboard JSON from this content item"
              >
                <Trash2 className="w-3 h-3" />
                <span className="hidden lg:inline">Clear</span>
              </button>
            )
          )}

          {/* Primary Script Star */}
          {onMakeMainScript && canEdit && (
            <button
              type="button"
              onClick={onMakeMainScript}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-all duration-250 border shadow-xs ${
                isMainScript
                  ? "bg-primary/15 hover:bg-primary/25 text-primary border-primary/40 font-bold"
                  : "glass-subtle hover:border-primary/40 text-foreground"
              }`}
              title={
                isMainScript
                  ? "Whiteboard JSON is the active Primary Script"
                  : "Set Whiteboard JSON as Primary Script for Script Studio & Teleprompter"
              }
            >
              <Star
                className={`w-3 h-3 ${
                  isMainScript
                    ? "fill-primary text-primary"
                    : "text-muted-foreground"
                }`}
              />
              <span>
                {isMainScript ? "Primary Script (Active)" : "Set as Primary"}
              </span>
            </button>
          )}

          {/* Minimize / Expand */}
          {onToggleMinimize && (
            <button
              type="button"
              onClick={onToggleMinimize}
              className="px-2.5 py-1 rounded-xl text-[11px] font-semibold glass-subtle hover:border-primary/40 text-foreground flex items-center gap-1.5 cursor-pointer transition-all"
              title={
                isMinimized
                  ? "Expand Whiteboard JSON section"
                  : "Minimize Whiteboard JSON section"
              }
            >
              {isMinimized ? (
                <>
                  <Maximize2 className="w-3 h-3 text-primary" />
                  <span>Expand</span>
                </>
              ) : (
                <>
                  <Minimize2 className="w-3 h-3" />
                  <span className="hidden sm:inline">Minimize</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      {!isMinimized && (
        <div className="p-2.5 sm:p-4 md:p-5 space-y-3">
          {/* Non-blocking contentId Mismatch Warning */}
          {pendingImport && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
              <div className="flex items-start gap-2 text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <p className="leading-snug text-foreground">
                  Content ID mismatch: JSON has{" "}
                  <strong className="font-mono text-amber-400">
                    &quot;{pendingImport.deckContentId}&quot;
                  </strong>
                  , but this item is{" "}
                  <strong className="font-mono text-amber-400">
                    &quot;{pendingImport.expectedContentId}&quot;
                  </strong>
                  .
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleConfirmPendingImport}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer transition-colors"
                >
                  Import Anyway
                </button>
                <button
                  type="button"
                  onClick={handleCancelPendingImport}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold glass-subtle text-foreground hover:bg-muted cursor-pointer transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Inline Error Banner */}
          {importError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-rose-400">
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span className="break-words">{importError}</span>
              </div>
              <button
                type="button"
                onClick={() => setImportError(null)}
                className="p-1 rounded hover:bg-rose-500/20 cursor-pointer shrink-0"
                aria-label="Dismiss error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Empty / Import State */}
          {!hasRawContent ? (
            canEdit ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragOver(false);
                  const file = e.dataTransfer.files?.[0];
                  void handleFileSelected(file);
                }}
                className={`rounded-2xl border-2 border-dashed p-5 sm:p-7 text-center transition-all space-y-3 ${
                  isDragOver
                    ? "border-primary bg-primary/10"
                    : "border-border/80 bg-muted/20"
                }`}
              >
                <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
                  <FileJson2 className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-foreground">
                    Import Whiteboard{" "}
                    <span className="font-mono text-primary">.jsdeck.json</span>
                  </p>
                  <p className="text-xs text-muted-foreground max-w-md mx-auto">
                    Drag &amp; drop a deck file here, upload it, or paste raw
                    JSON. Only each slide&apos;s spoken script and role are
                    shown — all slide visuals and animations stay preserved
                    losslessly.
                  </p>
                </div>

                <div className="flex items-center justify-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 flex items-center gap-1.5 cursor-pointer transition-all shadow-xs"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload .jsdeck.json File</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowPasteBox((prev) => !prev);
                      setImportError(null);
                    }}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold glass-subtle hover:border-primary/40 text-foreground flex items-center gap-1.5 cursor-pointer transition-all"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    <span>Paste JSON</span>
                  </button>
                </div>

                {showPasteBox && (
                  <div className="pt-2 text-left space-y-2 max-w-3xl mx-auto">
                    <textarea
                      value={pasteDraft}
                      onChange={(e) => setPasteDraft(e.target.value)}
                      rows={7}
                      placeholder='Paste Whiteboard v3 .jsdeck.json here (```json fences from AI chats are supported too)...'
                      className="w-full p-3 text-xs font-mono rounded-xl glass-input resize-y"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowPasteBox(false);
                          setPasteDraft("");
                          setImportError(null);
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold glass-subtle text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={!pasteDraft.trim()}
                        onClick={() => attemptImportRawJson(pasteDraft)}
                        className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
                      >
                        Load JSON
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-border/60 bg-muted/20 p-6 text-center text-xs text-muted-foreground italic">
                No Whiteboard JSON deck attached to this content item.
              </div>
            )
          ) : viewMode === "script" && parsed && parsed.ok ? (
            /* Loaded State — Script View (clean slide-by-slide script cards) */
            <div className="space-y-2.5">
              {parsed.slides.map((slide) => {
                const words = countSlideWords(slide.scriptText);
                const hasBeats = hasDoubleBraceBeats(slide.scriptText);
                const hasDialogue = hasSingleBraceDialogue(slide.scriptText);
                const isAroll = slide.slideRole === "aroll-only";

                return (
                  <div
                    key={`${slide.id}-${slide.index}`}
                    className="rounded-xl border border-border/70 bg-muted/15 p-3 sm:p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0 flex-wrap">
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-muted text-muted-foreground border border-border/60 shrink-0">
                          Slide {slide.index + 1}
                        </span>
                        <span className="text-xs sm:text-sm font-bold text-foreground truncate">
                          {slide.title}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider border shrink-0 ${
                            isAroll
                              ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                              : "bg-indigo-500/15 text-indigo-400 border-indigo-500/30"
                          }`}
                        >
                          {isAroll ? "A-ROLL" : "VISUAL"}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                        {hasBeats && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-amber-500/15 text-amber-400 border border-amber-500/30">
                            Beats {"{{}}"}
                          </span>
                        )}
                        {hasDialogue && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                            Dialogue {"{}"}
                          </span>
                        )}
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono text-muted-foreground bg-muted/50 border border-border/50">
                          {words}w
                        </span>
                      </div>
                    </div>

                    {canEdit ? (
                      <AutoResizeTextarea
                        value={slide.scriptText}
                        onChange={(nextScriptText) =>
                          onUpdateWhiteboardJson(
                            updateSlideScriptInRawJson(
                              whiteboardJson,
                              slide.index,
                              nextScriptText
                            )
                          )
                        }
                        placeholder="Add spoken dialogue {like this} or spoken beats {{like this}}..."
                      />
                    ) : slide.scriptText.trim() ? (
                      <p className="text-sm leading-relaxed whitespace-pre-wrap text-foreground/95 px-1">
                        {slide.scriptText}
                      </p>
                    ) : (
                      <p className="text-xs italic text-muted-foreground px-1">
                        No spoken script on this slide.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            /* Loaded State — Raw JSON Draft Editor */
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                <div className="flex items-center gap-2">
                  {rawDraftValidation.ok ? (
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[11px] font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        Valid JSON ({rawDraftValidation.slides.length}{" "}
                        {rawDraftValidation.slides.length === 1
                          ? "slide"
                          : "slides"}
                        )
                      </span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-400 border border-rose-500/30 text-[11px] font-semibold">
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span>Invalid JSON: {rawDraftValidation.error}</span>
                    </span>
                  )}
                </div>

                {canEdit && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={rawDraft === whiteboardJson}
                      onClick={() => setRawDraft(whiteboardJson)}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold glass-subtle text-muted-foreground hover:text-foreground disabled:opacity-40 cursor-pointer"
                    >
                      Revert
                    </button>
                    <button
                      type="button"
                      disabled={
                        !rawDraftValidation.ok || rawDraft === whiteboardJson
                      }
                      onClick={handleApplyRawDraft}
                      className="px-3 py-1 rounded-lg text-[11px] font-semibold bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-40 cursor-pointer"
                    >
                      Apply JSON
                    </button>
                  </div>
                )}
              </div>

              <textarea
                value={rawDraft}
                readOnly={!canEdit}
                onChange={(e) => setRawDraft(e.target.value)}
                rows={16}
                spellCheck={false}
                className="w-full p-3 text-xs font-mono leading-relaxed rounded-xl glass-input resize-y"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
