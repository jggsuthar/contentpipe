"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowUp, ArrowDown, ArrowUpDown, Filter, X } from "lucide-react";
import { SortColumnKey, SortRule } from "@/lib/unified-tracker";

interface MatrixColumnHeaderProps {
  sortKey: SortColumnKey;
  sortRules: SortRule[];
  onToggleSort: (key: SortColumnKey) => void;
  align?: "left" | "center";
  isFiltered?: boolean;
  isFilterOpen?: boolean;
  onToggleFilterOpen?: () => void;
  onCloseFilter?: () => void;
  filterPopover?: React.ReactNode;
  children: React.ReactNode;
  darkTextHeader?: boolean;
}

export function MatrixColumnHeader({
  sortKey,
  sortRules,
  onToggleSort,
  align = "center",
  isFiltered = false,
  isFilterOpen = false,
  onToggleFilterOpen,
  onCloseFilter,
  filterPopover,
  children,
  darkTextHeader = false,
}: MatrixColumnHeaderProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const filterButtonRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [popoverCoords, setPopoverCoords] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  const ruleIndex = sortRules.findIndex((r) => r.key === sortKey);
  const activeRule = ruleIndex >= 0 ? sortRules[ruleIndex] : null;
  const sortOrderNumber = sortRules.length > 1 && ruleIndex >= 0 ? ruleIndex + 1 : null;

  const updatePopoverPosition = useCallback(() => {
    const anchor = filterButtonRef.current ?? wrapperRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const VIEWPORT_PADDING = 12;
    const POPOVER_WIDTH = 264;
    const width = Math.min(POPOVER_WIDTH, vw - VIEWPORT_PADDING * 2);

    // Open rightward when left-aligned or near the left edge of the viewport; clamp within screen bounds
    const preferredLeft =
      align === "left" || rect.left < POPOVER_WIDTH ? rect.left : rect.right - width;
    const left = Math.max(
      VIEWPORT_PADDING,
      Math.min(preferredLeft, vw - width - VIEWPORT_PADDING)
    );
    const top = Math.max(VIEWPORT_PADDING, Math.min(rect.bottom + 8, vh - 180));
    const maxHeight = Math.max(160, vh - top - VIEWPORT_PADDING);

    setPopoverCoords({ top, left, width, maxHeight });
  }, [align]);

  useLayoutEffect(() => {
    if (!isFilterOpen) {
      setPopoverCoords(null);
      return;
    }
    updatePopoverPosition();
    window.addEventListener("resize", updatePopoverPosition);
    window.addEventListener("scroll", updatePopoverPosition, true);
    return () => {
      window.removeEventListener("resize", updatePopoverPosition);
      window.removeEventListener("scroll", updatePopoverPosition, true);
    };
  }, [isFilterOpen, updatePopoverPosition]);

  useEffect(() => {
    if (!isFilterOpen || !onCloseFilter) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const inTrigger = Boolean(wrapperRef.current?.contains(target));
      const inPopover = Boolean(popoverRef.current?.contains(target));
      if (!inTrigger && !inPopover) {
        onCloseFilter();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCloseFilter();
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isFilterOpen, onCloseFilter]);

  return (
    <div
      ref={wrapperRef}
      className={`relative flex items-center gap-1 ${
        align === "center" ? "justify-center" : "justify-between"
      }`}
    >
      <button
        type="button"
        onClick={() => onToggleSort(sortKey)}
        className={`inline-flex items-center gap-1 group cursor-pointer rounded px-1 py-0.5 transition-colors ${
          darkTextHeader
            ? "hover:bg-black/20"
            : activeRule
            ? "text-primary font-bold"
            : "hover:bg-muted/70"
        }`}
        title={
          activeRule
            ? activeRule.direction === "asc"
              ? "Sorted Ascending (click for Descending)"
              : "Sorted Descending (click to clear sort)"
            : "Click to sort Ascending (multi-sort supported)"
        }
      >
        {children}
        <span className="inline-flex items-center gap-0.5 shrink-0">
          {sortOrderNumber && (
            <span
              className={`text-[9px] font-mono font-bold px-1 rounded ${
                darkTextHeader
                  ? "bg-white text-black"
                  : "bg-primary text-primary-foreground"
              }`}
            >
              {sortOrderNumber}
            </span>
          )}
          {activeRule ? (
            activeRule.direction === "asc" ? (
              <ArrowUp className="w-3 h-3 shrink-0" />
            ) : (
              <ArrowDown className="w-3 h-3 shrink-0" />
            )
          ) : (
            <ArrowUpDown
              className={`w-2.5 h-2.5 shrink-0 transition-opacity ${
                darkTextHeader
                  ? "text-white/70 opacity-60 group-hover:opacity-100"
                  : "opacity-30 group-hover:opacity-80"
              }`}
            />
          )}
        </span>
      </button>

      {onToggleFilterOpen && filterPopover && (
        <button
          ref={filterButtonRef}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFilterOpen();
          }}
          className={`p-1 rounded transition-colors cursor-pointer shrink-0 ${
            darkTextHeader
              ? isFiltered
                ? "bg-white text-black shadow-xs"
                : "bg-black/60 text-white/80 hover:bg-black hover:text-white"
              : isFiltered
              ? "bg-primary/20 text-primary border border-primary/35"
              : "text-muted-foreground/60 hover:text-foreground hover:bg-muted/70"
          }`}
          title="Filter column"
          aria-label="Filter column"
        >
          <Filter className="w-2.5 h-2.5" />
        </button>
      )}

      {typeof document !== "undefined" &&
        isFilterOpen &&
        filterPopover &&
        popoverCoords &&
        createPortal(
          <div
            ref={popoverRef}
            onClick={(e) => e.stopPropagation()}
            style={{
              top: popoverCoords.top,
              left: popoverCoords.left,
              width: popoverCoords.width,
              maxHeight: popoverCoords.maxHeight,
            }}
            className="fixed glass-floating rounded-2xl border border-border p-3 shadow-2xl z-[70] text-left font-sans normal-case tracking-normal text-foreground overflow-y-auto"
          >
            {onCloseFilter && (
              <button
                type="button"
                onClick={onCloseFilter}
                className="sm:hidden absolute top-2.5 right-2.5 p-1 rounded-lg hover:bg-muted text-muted-foreground"
                aria-label="Close filter"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            {filterPopover}
          </div>,
          document.body
        )}
    </div>
  );
}
