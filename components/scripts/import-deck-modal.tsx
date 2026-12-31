"use client";

import React, { useState, useMemo, useRef, useEffect } from "react";
import {
  X,
  Upload,
  FileJson,
  AlertTriangle,
  AlertCircle,
  Loader2,
  Layers,
  Video,
  Sparkles,
  Clock,
  CheckCircle2,
  ClipboardPaste,
} from "lucide-react";
import {
  WhiteboardDeckV3,
  computeWhiteboardDeckSummary,
  parseWhiteboardDeckJson,
} from "@/lib/whiteboard-deck-import";

interface ImportDeckModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentContentId: string | null;
  hasExistingScript: boolean;
  onImport: (deck: WhiteboardDeckV3, rawJson: string) => Promise<void> | void;
}

export function ImportDeckModal({
  isOpen,
  onClose,
  currentContentId,
  hasExistingScript,
  onImport,
}: ImportDeckModalProps) {
  const [inputMode, setInputMode] = useState<"upload" | "paste">("upload");
  const [rawInput, setRawInput] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setInputMode("upload");
      setRawInput("");
      setFileName(null);
      setFileError(null);
      setIsDragging(false);
      setConfirmReplace(false);
      setImporting(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !importing) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, importing, onClose]);

  const parsedResult = useMemo(() => {
    if (!rawInput.trim()) return null;
    return parseWhiteboardDeckJson(rawInput);
  }, [rawInput]);

  const summary = useMemo(() => {
    if (!parsedResult || !parsedResult.ok) return null;
    return computeWhiteboardDeckSummary(parsedResult.deck);
  }, [parsedResult]);

  const hasContentIdMismatch = useMemo(() => {
    if (!summary?.contentId || !currentContentId) return false;
    return summary.contentId.trim().toLowerCase() !== currentContentId.trim().toLowerCase();
  }, [summary?.contentId, currentContentId]);

  if (!isOpen) return null;

  const loadFile = async (file: File | null | undefined) => {
    if (!file) return;
    setFileError(null);
    const lowerName = file.name.toLowerCase();
    if (
      !lowerName.endsWith(".json") &&
      !lowerName.endsWith(".jsdeck.json") &&
      file.type &&
      !file.type.includes("json") &&
      !file.type.startsWith("text/")
    ) {
      setFileError("Please select a .jsdeck.json or .json file.");
      return;
    }
    try {
      const text = await file.text();
      setFileName(file.name);
      setRawInput(text);
      setConfirmReplace(false);
    } catch {
      setFileError("Could not read the selected file.");
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const droppedFile = e.dataTransfer.files?.[0];
    await loadFile(droppedFile);
  };

  const handleConfirmImport = async () => {
    if (!parsedResult || !parsedResult.ok) return;
    if (hasExistingScript && !confirmReplace) return;
    setImporting(true);
    try {
      await onImport(parsedResult.deck, parsedResult.rawJson);
    } finally {
      setImporting(false);
    }
  };

  const canConfirm =
    Boolean(parsedResult?.ok) &&
    (!hasExistingScript || confirmReplace) &&
    !importing;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !importing) onClose();
      }}
    >
      <div className="glass-floating mobile-bottom-sheet rounded-t-3xl sm:rounded-2xl w-full sm:max-w-2xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-border">
        <div className="sm:hidden mobile-sheet-handle mt-2.5" />

        {/* Header */}
        <div className="px-5 py-3.5 border-b border-border flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
              <FileJson className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm leading-tight truncate">
                Import Whiteboard Deck (.jsdeck.json)
              </h3>
              <p className="text-[11px] text-muted-foreground truncate">
                Populates Script Table, Notes, Slide Breakdown & Teleprompter
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={importing}
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-40"
            aria-label="Close import modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 min-h-0">
          {/* Input Mode Tabs */}
          <div className="flex items-center p-1 rounded-xl bg-muted/60 border border-border w-full sm:w-fit">
            <button
              type="button"
              onClick={() => setInputMode("upload")}
              className={`flex-1 sm:flex-none px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                inputMode === "upload"
                  ? "bg-background text-foreground shadow-xs border border-border"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload File</span>
            </button>
            <button
              type="button"
              onClick={() => setInputMode("paste")}
              className={`flex-1 sm:flex-none px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                inputMode === "paste"
                  ? "bg-background text-foreground shadow-xs border border-border"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>Paste JSON</span>
            </button>
          </div>

          {inputMode === "upload" ? (
            <div className="space-y-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.jsdeck.json,application/json"
                className="hidden"
                onChange={(e) => {
                  void loadFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-6 text-center transition-all cursor-pointer ${
                  isDragging
                    ? "border-primary bg-primary/10"
                    : "border-border hover:border-primary/50 hover:bg-muted/40"
                }`}
              >
                <Upload className="w-7 h-7 mx-auto mb-2 text-primary/80" />
                {fileName ? (
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-foreground flex items-center justify-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                      <span className="truncate max-w-xs">{fileName}</span>
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Click or drop another .jsdeck.json file to replace
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-foreground">
                      Drop your .jsdeck.json file here, or click to browse
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Supports Whiteboard v2 & v3 exported decks (.jsdeck.json / .json)
                    </p>
                  </div>
                )}
              </div>
              {fileError && (
                <div className="flex items-center gap-2 text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{fileError}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Paste raw JSON (markdown ```json fences are stripped automatically)</span>
                {rawInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setRawInput("");
                      setFileName(null);
                      setConfirmReplace(false);
                    }}
                    className="text-rose-400 hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <textarea
                rows={7}
                value={rawInput}
                onChange={(e) => {
                  setRawInput(e.target.value);
                  setFileName(null);
                  setConfirmReplace(false);
                }}
                placeholder={`{\n  "schemaVersion": 3,\n  "name": "YT-042 — Video Title",\n  "pages": [ ... ]\n}`}
                className="w-full p-3 text-xs font-mono rounded-xl glass-input resize-y"
              />
            </div>
          )}

          {/* Validation Error */}
          {parsedResult && !parsedResult.ok && (
            <div className="flex items-start gap-2 text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl p-3">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-semibold">Invalid Whiteboard Deck</p>
                <p className="text-[11px] opacity-90">{parsedResult.error}</p>
              </div>
            </div>
          )}

          {/* Live Preview Summary */}
          {summary && (
            <div className="rounded-xl border border-border bg-muted/30 p-3.5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="font-bold text-sm truncate">{summary.deckName}</h4>
                    <span className="px-1.5 py-0.5 rounded bg-primary/15 text-primary text-[10px] font-mono font-bold">
                      v{summary.schemaVersion}
                    </span>
                    {summary.contentId && (
                      <span className="px-1.5 py-0.5 rounded bg-muted border border-border text-[10px] font-mono font-semibold">
                        {summary.contentId}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {hasContentIdMismatch && (
                <div className="flex items-start gap-2 text-xs text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Deck Content ID (<strong>{summary.contentId}</strong>) differs from this
                    video&apos;s ID (<strong>{currentContentId}</strong>). You can still import
                    it if intentional.
                  </span>
                </div>
              )}

              {/* Stats Grid */}
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/25 font-semibold">
                  <Layers className="w-3 h-3" />
                  {summary.presentableCount} Presentable
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500/15 text-amber-400 border border-amber-500/25 font-semibold">
                  <Video className="w-3 h-3" />
                  {summary.arollOnlyCount} A-Roll Only
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-muted border border-border text-foreground">
                  {summary.animationCount} Anim Steps
                </span>
                {summary.ghostCount > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-500/15 text-sky-400 border border-sky-500/25 font-semibold">
                    <Sparkles className="w-3 h-3" />
                    {summary.ghostCount} Ghost / Nano Banana
                  </span>
                )}
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-muted border border-border text-muted-foreground">
                  <Clock className="w-3 h-3" />
                  {summary.wordCount.toLocaleString()} words • ~{summary.estimatedMinutes}m
                </span>
              </div>

              {/* Slide List Preview */}
              <div className="max-h-48 overflow-y-auto divide-y divide-border/70 rounded-lg border border-border/80 bg-background/50">
                {summary.slides.map((slide) => (
                  <div
                    key={`${slide.id}-${slide.index}`}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[10px] text-muted-foreground w-6 shrink-0">
                        #{slide.index + 1}
                      </span>
                      <span className="truncate font-medium">{slide.title}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10px]">
                      {slide.animationCount > 0 && (
                        <span className="hidden sm:inline text-muted-foreground">
                          {slide.animationCount}a
                        </span>
                      )}
                      {slide.ghostCount > 0 && (
                        <span className="hidden sm:inline text-sky-400">
                          {slide.ghostCount}g
                        </span>
                      )}
                      <span className="hidden sm:inline text-muted-foreground">
                        {slide.wordCount}w
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded font-bold uppercase ${
                          slide.slideRole === "aroll-only"
                            ? "bg-amber-500/15 text-amber-400"
                            : "bg-emerald-500/15 text-emerald-400"
                        }`}
                      >
                        {slide.slideRole === "aroll-only" ? "A-Roll" : "Visual"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Replace Existing Script Confirmation */}
          {parsedResult?.ok && hasExistingScript && (
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={confirmReplace}
                onChange={(e) => setConfirmReplace(e.target.checked)}
                className="mt-0.5 accent-amber-500 cursor-pointer"
              />
              <span>
                <strong>Replace existing script table rows and notes.</strong> Your previous
                state will be kept in session undo history (<kbd className="px-1 py-0.5 rounded bg-muted text-[10px] font-mono">Ctrl+Z</kbd> to revert).
              </span>
            </label>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-border flex items-center justify-end gap-2 shrink-0 bg-muted/20">
          <button
            type="button"
            disabled={importing}
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-muted hover:bg-muted/80 text-foreground cursor-pointer disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={handleConfirmImport}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shadow-xs"
          >
            {importing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            <span>Import Deck</span>
          </button>
        </div>
      </div>
    </div>
  );
}
