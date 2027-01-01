"use client";

import React, { useState, useRef, useEffect } from "react";
import { Check, Copy } from "lucide-react";
import { EditContentIdModal } from "@/components/shared/edit-content-id-modal";

export interface ContentIdBadgeProps {
  contentId: string;
  itemId?: string;
  itemTitle?: string;
  hasDriveFolder?: boolean;
  canEdit?: boolean;
  size?: "xs" | "sm" | "md";
  variant?: "pill" | "inline";
  className?: string;
  onIdUpdated?: (newId: string, oldId: string) => void;
}

const HOLD_DURATION_MS = 800;
const HOLD_VISUAL_DELAY_MS = 120;
const MOVE_CANCEL_PX = 6;

async function copyTextToClipboard(text: string): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fallback below
    }
  }
  if (typeof document !== "undefined") {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
    } finally {
      ta.remove();
    }
  }
}

export function ContentIdBadge({
  contentId,
  itemId,
  itemTitle,
  hasDriveFolder = false,
  canEdit = false,
  size = "sm",
  variant = "pill",
  className = "",
  onIdUpdated,
}: ContentIdBadgeProps) {
  const [copied, setCopied] = useState(false);
  const [isHolding, setIsHolding] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const visualTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const holdTriggeredRef = useRef(false);

  const editable = Boolean(canEdit && itemId);

  const clearHoldTimers = () => {
    if (visualTimerRef.current) {
      clearTimeout(visualTimerRef.current);
      visualTimerRef.current = null;
    }
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setIsHolding(false);
    pointerStartRef.current = null;
  };

  useEffect(() => {
    return () => {
      clearHoldTimers();
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const triggerCopy = () => {
    void copyTextToClipboard(contentId);
    setCopied(true);
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = setTimeout(() => setCopied(false), 1400);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    holdTriggeredRef.current = false;
    pointerStartRef.current = { x: e.clientX, y: e.clientY };

    if (!editable) return;

    visualTimerRef.current = setTimeout(() => {
      setIsHolding(true);
    }, HOLD_VISUAL_DELAY_MS);

    holdTimerRef.current = setTimeout(() => {
      holdTriggeredRef.current = true;
      clearHoldTimers();
      try {
        navigator.vibrate?.(15);
      } catch {
        // Ignore vibrate errors on unsupported devices
      }
      setEditOpen(true);
    }, HOLD_DURATION_MS);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!pointerStartRef.current) return;
    const dx = Math.abs(e.clientX - pointerStartRef.current.x);
    const dy = Math.abs(e.clientY - pointerStartRef.current.y);
    if (dx > MOVE_CANCEL_PX || dy > MOVE_CANCEL_PX) {
      clearHoldTimers();
    }
  };

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (holdTriggeredRef.current) {
      holdTriggeredRef.current = false;
      return;
    }
    triggerCopy();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      triggerCopy();
    }
  };

  const sizeClasses =
    size === "xs"
      ? "text-[10px] px-1.5 py-0.5 gap-1"
      : size === "md"
      ? "text-xs px-2.5 py-1 gap-1.5"
      : "text-[11px] px-2 py-0.5 gap-1";

  const baseStyle =
    variant === "inline"
      ? "relative inline-flex items-center font-mono font-bold rounded text-primary hover:bg-primary/15 transition-colors cursor-pointer select-none overflow-hidden align-middle"
      : "relative inline-flex items-center font-mono font-bold rounded-md bg-primary/10 text-primary border border-primary/25 hover:bg-primary/20 hover:border-primary/45 transition-colors cursor-pointer select-none overflow-hidden align-middle";

  const inlinePadding =
    variant === "inline"
      ? size === "xs"
        ? "px-1 py-0 gap-1 text-[10px]"
        : "px-1.5 py-0.5 gap-1 text-[11px]"
      : sizeClasses;

  return (
    <>
      <span
        role="button"
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={clearHoldTimers}
        onPointerLeave={clearHoldTimers}
        onPointerCancel={clearHoldTimers}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        onContextMenu={(e) => {
          if (editable) e.preventDefault();
        }}
        title={
          copied
            ? "Copied!"
            : editable
            ? "Click to copy ID • Click & hold to edit"
            : "Click to copy ID"
        }
        className={`${baseStyle} ${inlinePadding} ${
          copied ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-500" : ""
        } ${className}`}
      >
        {/* Hold-to-edit progress fill overlay */}
        {editable && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 bg-amber-400/35 transition-[width] ease-linear"
            style={{
              width: isHolding ? "100%" : "0%",
              transitionDuration: isHolding
                ? `${HOLD_DURATION_MS - HOLD_VISUAL_DELAY_MS}ms`
                : "120ms",
            }}
          />
        )}

        <span className="relative z-10 whitespace-nowrap">
          {copied ? "Copied!" : contentId}
        </span>
        {copied ? (
          <Check className="relative z-10 w-2.5 h-2.5 shrink-0 text-emerald-500" />
        ) : (
          <Copy className="relative z-10 w-2.5 h-2.5 shrink-0 opacity-45" />
        )}
      </span>

      {editable && editOpen && itemId && (
        <EditContentIdModal
          isOpen={editOpen}
          itemId={itemId}
          currentId={contentId}
          itemTitle={itemTitle}
          hasDriveFolder={hasDriveFolder}
          onClose={() => setEditOpen(false)}
          onUpdated={(newId, oldId) => {
            onIdUpdated?.(newId, oldId);
          }}
        />
      )}
    </>
  );
}
