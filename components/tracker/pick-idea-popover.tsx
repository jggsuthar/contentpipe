"use client";

import React, { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Search,
  Lightbulb,
  Loader2,
  Pin,
  FileText,
  FolderOpen,
  Calendar,
} from "lucide-react";
import type { MatrixRowItem } from "@/components/tracker/matrix-table";
import type { IdeaBankItem } from "@/components/ideas/idea-bank-modal";

interface PickIdeaPopoverProps {
  isOpen: boolean;
  slotRow: MatrixRowItem | null;
  contentTypeId: string;
  contentSeriesName?: string;
  onClose: () => void;
  onPicked: () => void;
}

export function PickIdeaPopover({
  isOpen,
  slotRow,
  contentTypeId,
  contentSeriesName,
  onClose,
  onPicked,
}: PickIdeaPopoverProps) {
  const [mounted, setMounted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [ideas, setIdeas] = useState<IdeaBankItem[]>([]);
  const [query, setQuery] = useState("");
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setQuery("");
    setError(null);
    setAssigningId(null);

    let cancelled = false;
    const loadIdeas = async () => {
      setLoading(true);
      try {
        const res = await fetch("/api/ideas?all=true");
        if (!res.ok) {
          throw new Error("Failed to load Idea Bank");
        }
        const data = await res.json();
        if (!cancelled) {
          setIdeas(Array.isArray(data) ? data : []);
        }
      } catch (err: any) {
        if (!cancelled) {
          setError(err?.message || "Failed to load Idea Bank");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadIdeas();
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !assigningId) onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, assigningId, onClose]);

  const { matchingSeries, otherIdeas } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? ideas.filter(
          (i) =>
            (i.unique_content_id || "").toLowerCase().includes(q) ||
            (i.title || "").toLowerCase().includes(q) ||
            (i.excerpt || "").toLowerCase().includes(q) ||
            (i.idea_status || "").toLowerCase().includes(q)
        )
      : ideas;

    const sorter = (a: IdeaBankItem, b: IdeaBankItem) => {
      if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    };

    const matching = filtered
      .filter((i) => i.content_type_id === contentTypeId)
      .sort(sorter);
    const others = filtered
      .filter((i) => i.content_type_id !== contentTypeId)
      .sort(sorter);

    return { matchingSeries: matching, otherIdeas: others };
  }, [ideas, query, contentTypeId]);

  if (!isOpen || !slotRow || !mounted || typeof document === "undefined") {
    return null;
  }

  const formattedDate = slotRow.publish_date
    ? new Date(slotRow.publish_date).toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "";

  const handleAssign = async (idea: IdeaBankItem) => {
    if (assigningId) return;
    setAssigningId(idea.id);
    setError(null);

    try {
      const res = await fetch("/api/ideas/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idea_id: idea.id,
          content_type_id: contentTypeId,
          assignment_mode: "placeholder",
          publish_date: slotRow.publish_date,
          target_item_id: slotRow.id,
          collision_strategy: "push_existing",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Failed to assign idea to this slot.");
        return;
      }

      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("contentpipe:ideas-updated"));
      }
      onPicked();
      onClose();
    } catch {
      setError("Network error while promoting idea.");
    } finally {
      setAssigningId(null);
    }
  };

  const renderIdeaRow = (idea: IdeaBankItem) => {
    const isAssigning = assigningId === idea.id;
    return (
      <button
        key={idea.id}
        type="button"
        disabled={Boolean(assigningId)}
        onClick={() => handleAssign(idea)}
        className="w-full text-left p-3 rounded-xl border border-border/70 bg-background/50 hover:border-primary/50 hover:bg-primary/5 transition-all flex items-start justify-between gap-3 cursor-pointer disabled:opacity-60"
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            {idea.is_pinned && (
              <Pin className="w-3 h-3 text-primary fill-primary shrink-0" />
            )}
            {idea.unique_content_id && (
              <span className="px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-mono text-[10px] font-bold">
                {idea.unique_content_id}
              </span>
            )}
            {idea.idea_status && (
              <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary text-[10px] font-medium">
                {idea.idea_status}
              </span>
            )}
            {idea.content_type?.name && idea.content_type_id !== contentTypeId && (
              <span className="text-[10px] font-mono text-muted-foreground">
                • {idea.content_type.name}
              </span>
            )}
          </div>
          <div className="text-xs font-bold text-foreground truncate">
            {idea.title}
          </div>
          {idea.excerpt && (
            <div className="text-[11px] text-muted-foreground line-clamp-1">
              {idea.excerpt}
            </div>
          )}
          <div className="flex items-center gap-2 text-[10px] font-mono text-muted-foreground">
            {idea.has_script && (
              <span className="inline-flex items-center gap-0.5 text-emerald-500">
                <FileText className="w-2.5 h-2.5" />
                Script
              </span>
            )}
            {idea.has_content && (
              <span className="inline-flex items-center gap-0.5 text-sky-400">
                <FolderOpen className="w-2.5 h-2.5" />
                Drive
              </span>
            )}
          </div>
        </div>

        <span className="shrink-0 px-2.5 py-1 rounded-lg bg-primary/15 text-primary text-[11px] font-semibold border border-primary/25 flex items-center gap-1 self-center">
          {isAssigning ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <span>Place Here</span>
          )}
        </span>
      </button>
    );
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100000] bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget && !assigningId) onClose();
      }}
    >
      <div
        className="w-full sm:max-w-lg glass-floating mobile-bottom-sheet rounded-t-3xl sm:rounded-2xl border border-border shadow-2xl overflow-hidden flex flex-col max-h-[82dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden mobile-sheet-handle mt-2.5 mb-0.5" />

        <div className="flex items-center justify-between px-5 py-3.5 border-b border-border bg-muted/40">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-1.5 rounded-lg bg-primary/15 text-primary shrink-0">
              <Lightbulb className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-foreground">
                Fill Slot from Idea Bank
              </h3>
              <p className="text-[10px] font-mono text-muted-foreground flex items-center gap-1">
                <Calendar className="w-2.5 h-2.5" />
                <span>
                  {formattedDate}
                  {contentSeriesName ? ` • ${contentSeriesName}` : ""}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={Boolean(assigningId)}
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
            aria-label="Close picker"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-3 border-b border-border bg-muted/15">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ideas by ID, title, excerpt, or status..."
              className="w-full h-9 pl-9 pr-3 rounded-xl glass-input text-xs"
            />
          </div>
          <p className="text-[10px] font-mono text-muted-foreground mt-1.5">
            Promoting an idea automatically generates a fresh today-date{" "}
            <strong className="text-foreground">YYMMnnn</strong> Content ID.
          </p>
        </div>

        {error && (
          <div className="px-4 py-2 bg-rose-500/10 border-b border-rose-500/30 text-rose-400 text-xs">
            {error}
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
              <span className="text-xs font-mono">Loading Idea Bank...</span>
            </div>
          ) : matchingSeries.length === 0 && otherIdeas.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground space-y-1">
              <Lightbulb className="w-6 h-6 mx-auto opacity-35" />
              <p className="font-semibold text-foreground/80">
                {ideas.length === 0
                  ? "Your Idea Bank is empty"
                  : "No matching ideas found"}
              </p>
            </div>
          ) : (
            <>
              {matchingSeries.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-primary font-bold px-1">
                    Matching Series ({matchingSeries.length})
                  </div>
                  <div className="space-y-1.5">
                    {matchingSeries.map(renderIdeaRow)}
                  </div>
                </div>
              )}

              {otherIdeas.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground font-bold px-1">
                    {matchingSeries.length > 0
                      ? `Unassigned & Other Series (${otherIdeas.length})`
                      : `All Ideas (${otherIdeas.length})`}
                  </div>
                  <div className="space-y-1.5">
                    {otherIdeas.map(renderIdeaRow)}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
