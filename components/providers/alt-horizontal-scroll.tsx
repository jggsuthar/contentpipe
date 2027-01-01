"use client";

import { useEffect } from "react";

function isHorizontallyScrollable(el: HTMLElement): boolean {
  if (el.scrollWidth <= el.clientWidth + 1) {
    return false;
  }

  const style = window.getComputedStyle(el);
  const overflowX = style.overflowX;

  if (el === document.documentElement || el === document.body) {
    return overflowX !== "hidden" && overflowX !== "clip";
  }

  return overflowX === "auto" || overflowX === "scroll" || overflowX === "overlay";
}

function canScrollInDirection(el: HTMLElement, delta: number): boolean {
  if (delta > 0) {
    return el.scrollLeft < el.scrollWidth - el.clientWidth - 1;
  }
  if (delta < 0) {
    return el.scrollLeft > 0;
  }
  return false;
}

function normalizeWheelDelta(e: WheelEvent): number {
  const raw = e.deltaY !== 0 ? e.deltaY : e.deltaX;
  if (raw === 0) return 0;

  if (e.deltaMode === WheelEvent.DOM_DELTA_LINE) {
    return raw * 16;
  }
  if (e.deltaMode === WheelEvent.DOM_DELTA_PAGE) {
    return raw * window.innerHeight;
  }
  return raw;
}

export function AltHorizontalScroll() {
  useEffect(() => {
    let usedAltWheel = false;

    const handleWheel = (e: WheelEvent) => {
      // Only intercept Alt + Scroll (ignore Ctrl/Meta zoom and plain scrolling)
      if (!e.altKey || e.ctrlKey || e.metaKey) {
        return;
      }

      const delta = normalizeWheelDelta(e);
      if (delta === 0) {
        return;
      }

      // Walk up from hovered target to find the nearest horizontally scrollable container
      let node: Node | null = e.target as Node | null;
      let firstHorizontal: HTMLElement | null = null;
      let activeScrollTarget: HTMLElement | null = null;

      while (node && node !== document) {
        if (node instanceof HTMLElement && isHorizontallyScrollable(node)) {
          if (!firstHorizontal) {
            firstHorizontal = node;
          }
          if (canScrollInDirection(node, delta)) {
            activeScrollTarget = node;
            break;
          }
        }
        node = node.parentNode;
      }

      // Check document scrolling element as a final fallback if page itself overflows horizontally
      const docEl = document.scrollingElement;
      if (
        !activeScrollTarget &&
        docEl instanceof HTMLElement &&
        isHorizontallyScrollable(docEl)
      ) {
        if (!firstHorizontal) {
          firstHorizontal = docEl;
        }
        if (canScrollInDirection(docEl, delta)) {
          activeScrollTarget = docEl;
        }
      }

      // If no horizontal container exists under the cursor, fall back to normal scroll
      if (!firstHorizontal) {
        return;
      }

      // Lock to horizontal scrolling and prevent accidental vertical spill at edges
      e.preventDefault();
      usedAltWheel = true;

      if (activeScrollTarget) {
        activeScrollTarget.scrollBy({
          left: delta,
          behavior: "instant" as ScrollBehavior,
        });
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Alt" && usedAltWheel) {
        e.preventDefault();
        usedAltWheel = false;
      }
    };

    const handleBlur = () => {
      usedAltWheel = false;
    };

    window.addEventListener("wheel", handleWheel, { passive: false });
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);

    return () => {
      window.removeEventListener("wheel", handleWheel);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
    };
  }, []);

  return null;
}
