"use client";

import React, { useEffect, useRef } from "react";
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

  const ruleIndex = sortRules.findIndex((r) => r.key === sortKey);
  const activeRule = ruleIndex >= 0 ? sortRules[ruleIndex] : null;
  const sortOrderNumber = sortRules.length > 1 && ruleIndex >= 0 ? ruleIndex + 1 : null;

  useEffect(() => {
    if (!isFilterOpen || !onCloseFilter) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        onCloseFilter();
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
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

      {isFilterOpen && filterPopover && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-24 sm:top-full sm:mt-2 sm:w-64 glass-floating rounded-2xl border border-border p-3 shadow-2xl z-50 text-left font-sans normal-case tracking-normal text-foreground"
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
        </div>
      )}
    </div>
  );
}
