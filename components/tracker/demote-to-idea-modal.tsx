"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Lightbulb,
  Loader2,
  AlertTriangle,
  FileText,
  HardDrive,
} from "lucide-react";
import type { MatrixRowItem } from "@/components/tracker/matrix-table";

interface DemoteToIdeaModalProps {
  isOpen: boolean;
  row: MatrixRowItem | null;
  onClose: () => void;
  onDemoted: (itemId: string, newIdeaId: string) => void;
}

export function DemoteToIdeaModal({
  isOpen,
  row,
  onClose,
  onDemoted,
}: DemoteToIdeaModalProps) {
  const [mounted, setMounted] = useState(false);
  const [deleteScript, setDeleteScript] = useState(false);
  const [deleteDrive, setDeleteDrive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isOpen) {
      // STRICTLY unchecked by default — lossless demotion unless user opts in
      setDeleteScript(false);
      setDeleteDrive(false);
      setSubmitting(false);
      setError(null);
    }
  }, [isOpen, row?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, submitting, onClose]);

  if (!isOpen || !row || !mounted || typeof document === "undefined") return null;

  const formattedDate = row.publish_date
    ? new Date(row.publish_date).toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "";

  const handleConfirm = async () => {
    if (submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/tracker/demote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          item_id: row.id,
          delete_script: deleteScript,
          delete_drive: deleteDrive,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Failed to send video back to Idea Bank.");
        return;
      }

      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("contentpipe:ideas-updated"));
      }
      onDemoted(row.id, data.new_idea_id || "");
      onClose();
    } catch {
      setError("Network error while sending video back to Idea Bank.");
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

        <div className="flex items-center justify-between px-5 py-3.5 border-b border-border bg-muted/40">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-1.5 rounded-lg bg-amber-500/15 text-amber-400 border border-amber-500/30 shrink-0">
              <Lightbulb className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-foreground">
                Send Back to Idea Bank
              </h3>
              <p className="text-[10px] font-mono text-muted-foreground">
                Frees up {formattedDate || "this publish slot"}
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

        <div className="p-5 space-y-4 text-xs">
          <div className="p-3 rounded-xl bg-muted/40 border border-border/70 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              {row.unique_content_id && (
                <span className="px-1.5 py-0.5 rounded bg-primary/15 text-primary font-mono text-[10px] font-bold">
                  {row.unique_content_id}
                </span>
              )}
              <span className="font-semibold text-foreground truncate">
                {row.title || "Untitled Video"}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              This video returns to the Idea Bank under a fresh{" "}
              <code className="font-mono text-foreground">ID-YYMMnnn</code> ID,
              freeing up its old Tracker ID and date slot. Re-promoting it later
              will generate a fresh today-date ID.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs">
              {error}
            </div>
          )}

          <div className="space-y-2">
            <p className="text-[11px] font-mono text-muted-foreground uppercase tracking-wider">
              Optional cleanup (everything kept by default):
            </p>

            <label
              className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                deleteScript
                  ? "bg-rose-500/10 border-rose-500/40"
                  : "bg-background/50 border-border/80 hover:border-primary/40"
              }`}
            >
              <input
                type="checkbox"
                checked={deleteScript}
                onChange={(e) => setDeleteScript(e.target.checked)}
                className="mt-0.5 accent-rose-600 w-4 h-4 shrink-0 cursor-pointer"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 font-semibold text-foreground">
                  <FileText className="w-3.5 h-3.5 text-muted-foreground" />
                  <span>Also delete Script (Table, Notes &amp; Whiteboard JSON)</span>
                </div>
                <p className="text-[10px] text-muted-foreground mt-0.5">
                  {row.has_script
                    ? "This item currently has a saved script."
                    : "Leave unchecked to keep any script data intact."}
                </p>
              </div>
            </label>

            <label
              className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                deleteDrive
                  ? "bg-rose-500/10 border-rose-500/40"
                  : "bg-background/50 border-border/80 hover:border-primary/40"
              }`}
            >
              <input
                type="checkbox"
                checked={deleteDrive}
                onChange={(e) => setDeleteDrive(e.target.checked)}
                className="mt-0.5 accent-rose-600 w-4 h-4 shrink-0 cursor-pointer"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 font-semibold text-foreground">
                  <HardDrive className="w-3.5 h-3.5 text-muted-foreground" />
                  <span>Also delete Google Drive folder &amp; files</span>
                </div>
                <p className="text-[10px] text-muted-foreground mt-0.5">
                  Leave unchecked to preserve footage and rename the Drive folder
                  to the new Idea Bank ID.
                </p>
              </div>
            </label>

            {(deleteScript || deleteDrive) && (
              <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 flex items-center gap-2 text-[11px] font-medium">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Checked items will be permanently deleted and cannot be undone.
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-border bg-muted/30">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-border bg-background/70 hover:bg-muted text-foreground cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleConfirm}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
              deleteScript || deleteDrive
                ? "bg-rose-600 hover:bg-rose-500 text-white"
                : "bg-primary text-primary-foreground hover:bg-primary/90"
            }`}
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Send to Idea Bank</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
