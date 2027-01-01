"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  X,
  ShieldAlert,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  HardDrive,
} from "lucide-react";

interface EditContentIdModalProps {
  isOpen: boolean;
  itemId: string;
  currentId: string;
  itemTitle?: string;
  hasDriveFolder?: boolean;
  onClose: () => void;
  onUpdated: (newId: string, oldId: string) => void;
}

type CheckState =
  | { status: "idle" }
  | { status: "unchanged" }
  | { status: "checking" }
  | { status: "available"; normalized: string }
  | { status: "invalid"; error: string }
  | {
      status: "conflict";
      conflictTitle: string;
      isIdea: boolean;
      isArchived: boolean;
    };

export function EditContentIdModal({
  isOpen,
  itemId,
  currentId,
  itemTitle,
  hasDriveFolder = false,
  onClose,
  onUpdated,
}: EditContentIdModalProps) {
  const [mounted, setMounted] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [draft, setDraft] = useState(currentId);
  const [checkState, setCheckState] = useState<CheckState>({ status: "unchanged" });
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setDraft(currentId);
      setCheckState({ status: "unchanged" });
      setConfirmed(false);
      setSubmitting(false);
      setSubmitError(null);
    }
  }, [isOpen, currentId]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, submitting, onClose]);

  useEffect(() => {
    if (!isOpen || step !== 1) return;
    const trimmed = draft.trim();
    if (!trimmed) {
      setCheckState({ status: "invalid", error: "Content ID cannot be empty." });
      return;
    }
    if (trimmed === currentId) {
      setCheckState({ status: "unchanged" });
      return;
    }
    if (trimmed.length > 40) {
      setCheckState({ status: "invalid", error: "Must be 40 characters or fewer." });
      return;
    }
    if (/[\/\\?#%\x00-\x1F\x7F]/.test(trimmed)) {
      setCheckState({
        status: "invalid",
        error: "Cannot contain / \\ ? # % or control characters.",
      });
      return;
    }

    let cancelled = false;
    setCheckState({ status: "checking" });

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/content-items/${encodeURIComponent(
            itemId
          )}/content-id?candidate=${encodeURIComponent(trimmed)}`
        );
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;

        if (!res.ok) {
          setCheckState({
            status: "invalid",
            error: data.error || "Could not verify ID availability.",
          });
          return;
        }

        if (data.error) {
          setCheckState({ status: "invalid", error: data.error });
          return;
        }

        if (data.available) {
          setCheckState({ status: "available", normalized: data.normalized || trimmed });
        } else {
          setCheckState({
            status: "conflict",
            conflictTitle: data.conflict?.title || "Another item",
            isIdea: Boolean(data.conflict?.is_in_idea_bank),
            isArchived: Boolean(data.conflict?.is_archived),
          });
        }
      } catch {
        if (!cancelled) {
          setCheckState({
            status: "invalid",
            error: "Network error checking ID availability.",
          });
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, step, draft, currentId, itemId]);

  if (!isOpen || !mounted || typeof document === "undefined") return null;

  const trimmedDraft = draft.trim();
  const canContinue = checkState.status === "available";

  const handleConfirm = async () => {
    if (!confirmed || !canContinue || submitting) return;
    setSubmitting(true);
    setSubmitError(null);

    try {
      const res = await fetch(
        `/api/content-items/${encodeURIComponent(itemId)}/content-id`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ unique_content_id: trimmedDraft }),
        }
      );
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (res.status === 409) {
          setStep(1);
          setConfirmed(false);
          setCheckState({
            status: "conflict",
            conflictTitle: "Existing record",
            isIdea: false,
            isArchived: false,
          });
        }
        setSubmitError(data.error || "Failed to update Content ID.");
        return;
      }

      const nextId = data.unique_content_id || trimmedDraft;
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("contentpipe:content-id-updated", {
            detail: { itemId, oldId: currentId, newId: nextId },
          })
        );
      }
      onUpdated(nextId, currentId);
      onClose();
    } catch {
      setSubmitError("Network error while updating Content ID.");
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100000] bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        className="w-full sm:max-w-md glass-floating mobile-bottom-sheet rounded-t-3xl sm:rounded-2xl border border-border shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden mobile-sheet-handle mt-2.5 mb-0.5" />

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-border bg-muted/40">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-1.5 rounded-lg bg-amber-500/15 text-amber-400 border border-amber-500/30 shrink-0">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-foreground">Edit Content ID</h3>
              <p className="text-[10px] font-mono text-muted-foreground">
                Protected action • Step {step} of 2
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs">
          {itemTitle && (
            <div className="px-3 py-2 rounded-xl bg-muted/40 border border-border/70 text-[11px] font-medium text-foreground truncate">
              {itemTitle}
            </div>
          )}

          {submitError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 flex items-start gap-2 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          {step === 1 ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-[11px] font-mono text-muted-foreground block">
                  Current ID:{" "}
                  <strong className="text-foreground">{currentId}</strong>
                </label>
                <input
                  type="text"
                  autoFocus
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    setSubmitError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && canContinue) {
                      setStep(2);
                    }
                  }}
                  placeholder="Enter new unique Content ID"
                  className="w-full h-10 px-3 rounded-xl glass-input font-mono text-sm font-bold"
                />
              </div>

              {/* Live uniqueness feedback */}
              <div className="min-h-[28px] flex items-center text-[11px] font-mono">
                {checkState.status === "unchanged" && (
                  <span className="text-muted-foreground">
                    Enter a different Content ID to check availability.
                  </span>
                )}
                {checkState.status === "checking" && (
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                    <span>Checking uniqueness...</span>
                  </span>
                )}
                {checkState.status === "available" && (
                  <span className="inline-flex items-center gap-1.5 text-emerald-400 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Available: {checkState.normalized}</span>
                  </span>
                )}
                {checkState.status === "invalid" && (
                  <span className="inline-flex items-center gap-1.5 text-rose-400">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{checkState.error}</span>
                  </span>
                )}
                {checkState.status === "conflict" && (
                  <div className="w-full p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 flex items-start gap-2">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span className="leading-snug">
                      This ID already exists ({checkState.conflictTitle}
                      {checkState.isIdea
                        ? " • Idea Bank"
                        : checkState.isArchived
                        ? " • Archived"
                        : ""}
                      ). Please enter a different ID.
                    </span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              {/* Old -> New summary */}
              <div className="p-3.5 rounded-xl bg-muted/40 border border-border flex items-center justify-center gap-3 font-mono text-sm">
                <span className="px-2.5 py-1 rounded-lg bg-muted text-muted-foreground line-through">
                  {currentId}
                </span>
                <ArrowRight className="w-4 h-4 text-primary shrink-0" />
                <span className="px-2.5 py-1 rounded-lg bg-primary/15 text-primary border border-primary/30 font-bold">
                  {trimmedDraft}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1.5 text-[11px] text-foreground/90">
                <div className="flex items-center gap-1.5 font-semibold text-amber-400">
                  <HardDrive className="w-3.5 h-3.5" />
                  <span>What will happen:</span>
                </div>
                <ul className="list-disc pl-5 space-y-0.5 text-muted-foreground">
                  <li>
                    The unique ID updates immediately across Tracker, Script
                    Studio, Content Studio, and Dashboards.
                  </li>
                  <li>
                    Old bookmarked links using <code>{currentId}</code> will
                    stop resolving.
                  </li>
                  {hasDriveFolder ? (
                    <li>
                      The linked Google Drive project folder will be renamed in
                      the background to start with <code>{trimmedDraft}</code>.
                    </li>
                  ) : (
                    <li>
                      If a Google Drive project folder is linked, it will be
                      renamed automatically in the background.
                    </li>
                  )}
                </ul>
              </div>

              <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-border/80 bg-background/50 cursor-pointer hover:border-primary/40 transition-colors">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="mt-0.5 accent-primary w-4 h-4 shrink-0 cursor-pointer"
                />
                <span className="text-[11px] font-medium text-foreground leading-snug">
                  I understand this permanently changes the Content ID and
                  renames any linked Google Drive folder.
                </span>
              </label>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-border bg-muted/30">
          {step === 2 && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setStep(1);
                setConfirmed(false);
                setSubmitError(null);
              }}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold text-muted-foreground hover:bg-muted cursor-pointer"
            >
              Back
            </button>
          )}
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-border bg-background/70 hover:bg-muted text-foreground cursor-pointer"
          >
            Cancel
          </button>
          {step === 1 ? (
            <button
              type="button"
              disabled={!canContinue}
              onClick={() => setStep(2)}
              className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 disabled:opacity-45 cursor-pointer transition-colors"
            >
              Continue (1/2)
            </button>
          ) : (
            <button
              type="button"
              disabled={!confirmed || submitting}
              onClick={handleConfirm}
              className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-45 flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Confirm ID Change</span>
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
