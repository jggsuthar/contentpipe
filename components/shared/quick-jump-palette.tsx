"use client";

import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  Search,
  X,
  FileText,
  Video,
  Table2,
  ExternalLink,
  Loader2,
  CornerDownLeft,
} from "lucide-react";
import { ContentIdBadge } from "@/components/shared/content-id-badge";

interface QuickJumpItem {
  id: string;
  unique_content_id: string | null;
  title: string;
  publish_date: string | null;
  is_archived: boolean;
  is_in_idea_bank: boolean;
  brand_name: string | null;
  brand_color: string | null;
  series_name: string | null;
  script_url: string;
  content_url: string;
  tracker_url: string | null;
  drive_url: string | null;
}

export function QuickJumpPalette() {
  const { status } = useSession();
  const pathname = usePathname();
  const router = useRouter();

  const [mounted, setMounted] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [isTeleprompterActive, setIsTeleprompterActive] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<QuickJumpItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const isHiddenRoute =
    pathname === "/" ||
    pathname === "/privacy" ||
    pathname === "/terms" ||
    pathname === "/unauthorized" ||
    pathname === "/offline" ||
    pathname === "/share-target";

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const handleTeleprompter = (e: Event) => {
      const detail = (e as CustomEvent<{ active?: boolean }>).detail;
      setIsTeleprompterActive(Boolean(detail?.active));
    };
    const handleOpenEvent = () => {
      setIsOpen(true);
    };

    window.addEventListener("contentpipe:teleprompter", handleTeleprompter);
    window.addEventListener("contentpipe:open-quick-jump", handleOpenEvent);
    return () => {
      window.removeEventListener("contentpipe:teleprompter", handleTeleprompter);
      window.removeEventListener("contentpipe:open-quick-jump", handleOpenEvent);
    };
  }, []);

  useEffect(() => {
    if (status !== "authenticated" || isHiddenRoute || isTeleprompterActive) {
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      } else if (e.key === "Escape" && isOpen) {
        e.preventDefault();
        setIsOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [status, isHiddenRoute, isTeleprompterActive, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    setActiveIdx(0);
    setTimeout(() => inputRef.current?.focus(), 20);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || status !== "authenticated") return;

    let cancelled = false;
    setLoading(true);

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/search/quick-jump?q=${encodeURIComponent(query.trim())}`
        );
        if (!res.ok) {
          if (!cancelled) setResults([]);
          return;
        }
        const data = await res.json();
        if (!cancelled) {
          setResults(Array.isArray(data.results) ? data.results : []);
          setActiveIdx(0);
        }
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, query, status]);

  if (
    !mounted ||
    !isOpen ||
    status !== "authenticated" ||
    isHiddenRoute ||
    isTeleprompterActive ||
    typeof document === "undefined"
  ) {
    return null;
  }

  const jumpToPrimary = (item: QuickJumpItem) => {
    setIsOpen(false);
    setQuery("");
    router.push(item.script_url);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && results[activeIdx]) {
      e.preventDefault();
      jumpToPrimary(results[activeIdx]);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100001] bg-black/55 backdrop-blur-xs flex items-start justify-center pt-[10vh] px-3 sm:px-4 animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) setIsOpen(false);
      }}
    >
      <div
        className="w-full max-w-2xl glass-floating rounded-2xl border border-border shadow-2xl overflow-hidden flex flex-col max-h-[76dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Bar */}
        <div className="px-4 py-3 border-b border-border flex items-center gap-2.5 bg-muted/30">
          <Search className="w-4 h-4 text-primary shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Paste a Content ID or type a video title..."
            className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          {loading && (
            <Loader2 className="w-4 h-4 animate-spin text-muted-foreground shrink-0" />
          )}
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="p-1 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
            aria-label="Close quick jump"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
          {results.length === 0 ? (
            <div className="py-12 text-center text-xs font-mono text-muted-foreground">
              {loading
                ? "Searching workspace..."
                : query.trim()
                ? `No videos found for "${query.trim()}".`
                : "No recent videos found."}
            </div>
          ) : (
            results.map((item, idx) => {
              const isActive = idx === activeIdx;
              const statusChip = item.is_in_idea_bank
                ? {
                    label: "Idea Bank",
                    cls: "bg-amber-500/15 text-amber-400 border-amber-500/30",
                  }
                : item.is_archived
                ? {
                    label: "Archived",
                    cls: "bg-muted text-muted-foreground border-border",
                  }
                : {
                    label: "Active",
                    cls: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
                  };

              return (
                <div
                  key={item.id}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => jumpToPrimary(item)}
                  className={`p-2.5 sm:p-3 rounded-xl border transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    isActive
                      ? "bg-primary/10 border-primary/40"
                      : "border-transparent hover:bg-muted/40"
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {item.unique_content_id && (
                        <ContentIdBadge
                          contentId={item.unique_content_id}
                          size="xs"
                        />
                      )}
                      <span
                        className={`px-1.5 py-0.2 rounded text-[9px] font-mono font-bold uppercase border ${statusChip.cls}`}
                      >
                        {statusChip.label}
                      </span>
                      {(item.brand_name || item.series_name) && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-muted-foreground truncate">
                          {item.brand_name && (
                            <>
                              <span
                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                style={{
                                  backgroundColor: item.brand_color || "#6366f1",
                                }}
                              />
                              <span>{item.brand_name}</span>
                              {item.series_name && <span>•</span>}
                            </>
                          )}
                          {item.series_name && (
                            <span className="truncate">{item.series_name}</span>
                          )}
                        </span>
                      )}
                    </div>
                    <div className="text-xs sm:text-sm font-semibold text-foreground truncate">
                      {item.title}
                    </div>
                  </div>

                  {/* Direct Quick-Jump Links */}
                  <div
                    className="flex items-center gap-1 shrink-0 flex-wrap"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Link
                      href={item.script_url}
                      onClick={() => setIsOpen(false)}
                      className="px-2 py-1 rounded-lg text-[10px] font-mono font-semibold glass-subtle border border-border hover:border-primary/45 hover:text-primary flex items-center gap-1 transition-colors"
                    >
                      <FileText className="w-3 h-3" />
                      <span>Script</span>
                    </Link>
                    <Link
                      href={item.content_url}
                      onClick={() => setIsOpen(false)}
                      className="px-2 py-1 rounded-lg text-[10px] font-mono font-semibold glass-subtle border border-border hover:border-primary/45 hover:text-primary flex items-center gap-1 transition-colors"
                    >
                      <Video className="w-3 h-3" />
                      <span>Content</span>
                    </Link>
                    {item.tracker_url && (
                      <Link
                        href={item.tracker_url}
                        onClick={() => setIsOpen(false)}
                        className="px-2 py-1 rounded-lg text-[10px] font-mono font-semibold glass-subtle border border-border hover:border-primary/45 hover:text-primary flex items-center gap-1 transition-colors"
                      >
                        <Table2 className="w-3 h-3" />
                        <span>Tracker</span>
                      </Link>
                    )}
                    {item.drive_url && (
                      <a
                        href={item.drive_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2 py-1 rounded-lg text-[10px] font-mono font-semibold glass-subtle border border-border hover:border-primary/45 hover:text-primary flex items-center gap-1 transition-colors"
                        title="Open Google Drive Folder"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Drive</span>
                      </a>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Hint Footer */}
        <div className="px-4 py-2 border-t border-border bg-muted/25 flex items-center justify-between text-[10px] font-mono text-muted-foreground">
          <div className="flex items-center gap-3">
            <span>↑↓ Navigate</span>
            <span className="inline-flex items-center gap-1">
              <CornerDownLeft className="w-2.5 h-2.5" />
              Enter opens Script
            </span>
            <span>Esc Close</span>
          </div>
          <span className="hidden sm:inline">Ctrl+K / Cmd+K</span>
        </div>
      </div>
    </div>,
    document.body
  );
}
