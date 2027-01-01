"use client";

import React, { useState, useEffect, useRef, Suspense } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { MatrixTable, MatrixRowItem } from "@/components/tracker/matrix-table";
import { PublishCalendar } from "@/components/tracker/publish-calendar";
import { AddPlaceholderModal } from "@/components/tracker/add-placeholder-modal";
import { DeletePlaceholderModal } from "@/components/tracker/delete-placeholder-modal";
import { ChangePublishDateModal } from "@/components/tracker/change-publish-date-modal";
import { PublishDatesOrganizerModal } from "@/components/tracker/publish-dates-organizer-modal";
import { DemoteToIdeaModal } from "@/components/tracker/demote-to-idea-modal";
import { PickIdeaPopover } from "@/components/tracker/pick-idea-popover";
import {
  Calendar,
  CalendarDays,
  Layers,
  CheckCircle2,
  FolderArchive,
  Loader2,
  PlusCircle,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  X,
  LayoutGrid,
  Table as TableIcon,
  Search,
  Bookmark,
  BookmarkPlus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { TaskStatus } from "@/types/database";
import {
  GroupByKey,
  SortRule,
  MatrixColumnFilters,
  EMPTY_MATRIX_FILTERS,
  SavedTrackerView,
  hasActiveMatrixFilters,
  matchesSearchQuery,
  loadSavedTrackerViews,
  saveTrackerViews,
} from "@/lib/unified-tracker";
import {
  getSessionCache,
  hydrateSessionCacheFromStorage,
  setSessionCache,
  removeSessionCache,
  invalidateDashboardCache,
} from "@/lib/session-cache";
import {
  getBrandUrlSegment,
  getSeriesUrlSegment,
} from "@/lib/slug-utils";
import {
  validateSequentialDependency,
  checkArchiveEligibility,
  WorkflowTaskDefinition,
} from "@/lib/task-engine";

interface BrandOption {
  id: string;
  name: string;
  slug?: string | null;
  description?: string | null;
  color?: string | null;
  is_default?: boolean;
}

interface ContentSeriesOption {
  id: string;
  name: string;
  icon?: string | null;
  prefix: string | null;
  brand_id?: string | null;
  brand?: { id: string; name: string; color?: string | null } | null;
}

interface TrackerCacheSnapshot {
  brands: BrandOption[];
  activeBrand: BrandOption | null;
  contentTypes: ContentSeriesOption[];
  activeContentType: any;
  matrixRows: MatrixRowItem[];
  isCreator: boolean;
  canInputIdeation: boolean;
  canChangePublish: boolean;
  indexPermissions: any;
  horizonMonths: number;
}

type SeriesSnapshotsMap = Record<
  string,
  { active?: TrackerCacheSnapshot; archive?: TrackerCacheSnapshot }
>;

interface PreloadBundleCache {
  brands: BrandOption[];
  contentTypes: ContentSeriesOption[];
  horizonMonths: number;
  seriesSnapshots: SeriesSnapshotsMap;
}

function getTrackerCacheKey(
  brandId: string | null,
  typeId: string | null,
  view: "active" | "archive"
) {
  return `tracker:${brandId || "default"}:${typeId || "default"}:${view}`;
}

interface IndexBoardProps {
  brandParam?: string | null;
  seriesParam?: string | null;
}

const LAST_TRACKER_STORAGE_KEY = "contentpipe:last_tracker_route";

function readStoredTrackerRoute(): { brand: string | null; series: string | null } {
  if (typeof window === "undefined") return { brand: null, series: null };
  try {
    const raw = window.localStorage.getItem(LAST_TRACKER_STORAGE_KEY);
    if (!raw) return { brand: null, series: null };
    const parsed = JSON.parse(raw);
    return {
      brand: typeof parsed?.brand === "string" && parsed.brand ? parsed.brand : null,
      series: typeof parsed?.series === "string" && parsed.series ? parsed.series : null,
    };
  } catch {
    return { brand: null, series: null };
  }
}

function saveLastTrackerRoute(brandSeg: string | null, seriesSeg: string | null) {
  if (typeof window === "undefined" || !brandSeg) return;
  const href =
    brandSeg === "all" && (!seriesSeg || seriesSeg === "all")
      ? "/tracker"
      : seriesSeg && seriesSeg !== "all"
      ? `/tracker/${brandSeg}/${seriesSeg}`
      : `/tracker/${brandSeg}`;
  try {
    window.localStorage.setItem(
      LAST_TRACKER_STORAGE_KEY,
      JSON.stringify({ brand: brandSeg, series: seriesSeg, href })
    );
    window.dispatchEvent(new CustomEvent("contentpipe:tracker-route-changed", { detail: { href } }));
  } catch {
    // Ignore storage errors
  }
}

function IndexContent({ brandParam = null, seriesParam = null }: IndexBoardProps) {
  const { data: session } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();

  const initialQueryBrand = searchParams?.get("brand") ?? null;
  const initialQueryType = searchParams?.get("type") ?? null;
  const isBareEntry =
    brandParam === null && seriesParam === null && !initialQueryBrand && !initialQueryType;
  const storedRoute = isBareEntry
    ? readStoredTrackerRoute()
    : { brand: null, series: null };

  const [routeBrand, setRouteBrand] = useState<string | null>(
    brandParam ?? initialQueryBrand ?? (isBareEntry ? storedRoute.brand || "all" : null)
  );
  const [routeSeries, setRouteSeries] = useState<string | null>(
    seriesParam ??
      initialQueryType ??
      (brandParam && !seriesParam ? "all" : isBareEntry ? storedRoute.series || "all" : null)
  );

  useEffect(() => {
    if (brandParam !== null || seriesParam !== null) {
      setRouteBrand(brandParam);
      setRouteSeries(seriesParam ?? "all");
    }
  }, [brandParam, seriesParam]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    // Only apply ?brand=&type= query params when explicitly present on bare /tracker URLs;
    // ignore pushState/replaceState reference updates on /tracker/[brand]/[series]
    const path = window.location.pathname;
    const qBrand = searchParams?.get("brand") ?? null;
    const qType = searchParams?.get("type") ?? null;
    if ((path === "/tracker" || path === "/tracker/") && (qBrand || qType)) {
      setRouteBrand(qBrand || "all");
      setRouteSeries(qType || "all");
    }
  }, [searchParams]);

  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname;
      if (path.startsWith("/tracker")) {
        const sp = new URLSearchParams(window.location.search);
        const qBrand = sp.get("brand");
        const qType = sp.get("type");
        if (qBrand || qType) {
          setRouteBrand(qBrand || "all");
          setRouteSeries(qType || "all");
        } else {
          const parts = path.split("/").filter(Boolean); // ["tracker", brand?, series?]
          const nextB = parts[1] ? decodeURIComponent(parts[1]) : "all";
          const nextS = parts[2] ? decodeURIComponent(parts[2]) : "all";
          setRouteBrand(nextB);
          setRouteSeries(nextS);
        }
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const selectedBrandId = routeBrand;
  const selectedTypeId = routeSeries;
  const selectedBrandIdRef = useRef(selectedBrandId);
  selectedBrandIdRef.current = selectedBrandId;
  const isUnifiedView =
    !selectedBrandId ||
    selectedBrandId === "all" ||
    !selectedTypeId ||
    selectedTypeId === "all";
  const isUnifiedViewRef = useRef(isUnifiedView);
  isUnifiedViewRef.current = isUnifiedView;

  const initialPreloadCache = getSessionCache<PreloadBundleCache>("tracker:preload:bundle");
  const initialCache =
    !isUnifiedView
      ? getSessionCache<TrackerCacheSnapshot>(
          getTrackerCacheKey(selectedBrandId, selectedTypeId, "active")
        )
      : null;

  const [loading, setLoading] = useState(
    isUnifiedView ? !initialPreloadCache : !initialCache
  );
  const [isSwitchingSeries, setIsSwitchingSeries] = useState(false);
  const fetchSequenceRef = useRef(0);
  const activeAbortRef = useRef<AbortController | null>(null);
  const preloadedHorizonRef = useRef<number | null>(null);
  const [brands, setBrands] = useState<BrandOption[]>(
    initialCache?.brands || initialPreloadCache?.brands || []
  );
  const [activeBrand, setActiveBrand] = useState<BrandOption | null>(
    initialCache?.activeBrand || null
  );
  const [contentTypes, setContentTypes] = useState<ContentSeriesOption[]>(
    initialCache?.contentTypes || initialPreloadCache?.contentTypes || []
  );
  const [activeContentType, setActiveContentType] = useState<any>(
    initialCache?.activeContentType || null
  );
  const [matrixRows, setMatrixRows] = useState<MatrixRowItem[]>(
    initialCache?.matrixRows || []
  );
  const [allSeriesSnapshots, setAllSeriesSnapshots] = useState<SeriesSnapshotsMap>(
    initialPreloadCache?.seriesSnapshots || {}
  );
  const allSeriesSnapshotsRef = useRef<SeriesSnapshotsMap>(
    initialPreloadCache?.seriesSnapshots || {}
  );
  const [horizonMonths, setHorizonMonths] = useState<number | null>(
    initialCache?.horizonMonths ?? initialPreloadCache?.horizonMonths ?? 6
  );
  const [currentView, setCurrentView] = useState<"active" | "archive">("active");
  const currentViewRef = useRef<"active" | "archive">(currentView);
  currentViewRef.current = currentView;
  const [isCreator, setIsCreator] = useState<boolean>(initialCache?.isCreator ?? true);
  const [canInputIdeation, setCanInputIdeation] = useState<boolean>(
    initialCache?.canInputIdeation ?? true
  );
  const [canChangePublish, setCanChangePublish] = useState<boolean>(
    initialCache?.canChangePublish ?? true
  );
  const [indexPermissions, setIndexPermissions] = useState<any>(
    initialCache?.indexPermissions || null
  );

  // Command Bar View Ergonomics: Instant Search, Group By, Column Sorting/Filtering & Saved Views
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [includeArchiveInSearch, setIncludeArchiveInSearch] = useState(false);
  const [groupBy, setGroupBy] = useState<GroupByKey>("none");
  const [sortRules, setSortRules] = useState<SortRule[]>([]);
  const [columnFilters, setColumnFilters] =
    useState<MatrixColumnFilters>(EMPTY_MATRIX_FILTERS);
  const [savedViews, setSavedViews] = useState<SavedTrackerView[]>([]);
  const [activeSavedViewId, setActiveSavedViewId] = useState<string | null>(null);
  const [isSaveViewOpen, setIsSaveViewOpen] = useState(false);
  const [newViewName, setNewViewName] = useState("");
  const [pendingDeleteSavedView, setPendingDeleteSavedView] =
    useState<SavedTrackerView | null>(null);
  const [deleteSavedViewStep, setDeleteSavedViewStep] = useState<1 | 2>(1);

  useEffect(() => {
    setSavedViews(loadSavedTrackerViews());
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        !["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName || "") &&
        !(e.target as HTMLElement)?.isContentEditable
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // 6-Month Publish Calendar State
  const [calendarMode, setCalendarMode] = useState<"closed" | "docked" | "floating" | "minimized">("closed");

  // Mobile Register View Mode (defaults to "cards" on < md)
  const [mobileViewMode, setMobileViewMode] = useState<"cards" | "grid">("cards");

  // Modals for Custom Placeholder & Publish Dates Organizer
  const [isAddPlaceholderOpen, setIsAddPlaceholderOpen] = useState(false);
  const [addPlaceholderDate, setAddPlaceholderDate] = useState<string | undefined>(undefined);
  const [isOrganizerOpen, setIsOrganizerOpen] = useState(false);
  const [modalSeriesId, setModalSeriesId] = useState<string | null>(null);
  const [deletingRow, setDeletingRow] = useState<MatrixRowItem | null>(null);
  const [changingPublishDateRow, setChangingPublishDateRow] = useState<MatrixRowItem | null>(null);
  const [demotingRow, setDemotingRow] = useState<MatrixRowItem | null>(null);
  const [pickIdeaRow, setPickIdeaRow] = useState<MatrixRowItem | null>(null);

  // Floating 7s Undo Toast for Reorder / Move & Push Down / Swap / Insert Gap
  const [undoToast, setUndoToast] = useState<{
    message: string;
    snapshot: { id: string; publish_date: string; is_manual_publish_date: boolean }[];
  } | null>(null);
  const [isUndoing, setIsUndoing] = useState(false);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pushUndoToast = (
    message: string,
    snapshot: { id: string; publish_date: string; is_manual_publish_date: boolean }[]
  ) => {
    if (!snapshot || snapshot.length === 0) return;
    setUndoToast({ message, snapshot });
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    undoTimerRef.current = setTimeout(() => {
      setUndoToast(null);
    }, 7000);
  };

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    };
  }, []);

  const handleUndoReorder = async () => {
    if (!undoToast || isUndoing) return;
    const snap = undoToast.snapshot;
    setIsUndoing(true);
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    try {
      const res = await fetch("/api/tracker/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "undo", snapshot: snap }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setSyncError(d.error || "Failed to undo slot reorder");
      } else {
        setUndoToast(null);
        removeSessionCache("tracker", true);
        invalidateDashboardCache();
        await fetchTrackerData(undefined, undefined, currentView, undefined, { silent: true });
      }
    } catch {
      setSyncError("Network error while undoing slot reorder");
    } finally {
      setIsUndoing(false);
    }
  };

  const handleNudgeSlot = async (row: MatrixRowItem, direction: "up" | "down") => {
    const { seriesId } = resolveRowSeriesContext(row);
    if (!seriesId || row.id.startsWith("placeholder_")) return;
    setSyncError(null);
    try {
      const res = await fetch("/api/tracker/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "nudge",
          content_type_id: seriesId,
          item_id: resolveItemId(row.id),
          direction,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSyncError(data.error || "Failed to move video slot");
        return;
      }
      if (!data.noop && Array.isArray(data.undo_snapshot) && data.undo_snapshot.length > 0) {
        pushUndoToast(data.message || `Moved video ${direction} 1 slot`, data.undo_snapshot);
      }
      removeSessionCache("tracker", true);
      invalidateDashboardCache();
      await fetchTrackerData(undefined, undefined, currentView, undefined, { silent: true });
    } catch {
      setSyncError("Network error while moving video slot");
    }
  };

  const handleMovePushDown = async (sourceRow: MatrixRowItem, targetRow: MatrixRowItem) => {
    const { seriesId } = resolveRowSeriesContext(sourceRow);
    if (!seriesId || sourceRow.id.startsWith("placeholder_")) return;
    setSyncError(null);
    try {
      const res = await fetch("/api/tracker/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "move_push_down",
          content_type_id: seriesId,
          source_item_id: resolveItemId(sourceRow.id),
          target_publish_date: targetRow.publish_date,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSyncError(data.error || "Failed to move and push schedule down");
        return;
      }
      if (!data.noop && Array.isArray(data.undo_snapshot) && data.undo_snapshot.length > 0) {
        pushUndoToast(data.message || "Reordered schedule", data.undo_snapshot);
      }
      removeSessionCache("tracker", true);
      invalidateDashboardCache();
      await fetchTrackerData(undefined, undefined, currentView, undefined, { silent: true });
    } catch {
      setSyncError("Network error while reordering schedule");
    }
  };

  const handleInsertOpenGap = async (row: MatrixRowItem) => {
    const { seriesId } = resolveRowSeriesContext(row);
    if (!seriesId) return;
    setSyncError(null);
    try {
      const res = await fetch("/api/tracker/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "insert_gap",
          content_type_id: seriesId,
          target_publish_date: row.publish_date,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSyncError(data.error || "Failed to insert open gap");
        return;
      }
      if (!data.noop && Array.isArray(data.undo_snapshot) && data.undo_snapshot.length > 0) {
        pushUndoToast(data.message || "Inserted open slot", data.undo_snapshot);
      }
      removeSessionCache("tracker", true);
      invalidateDashboardCache();
      await fetchTrackerData(undefined, undefined, currentView, undefined, { silent: true });
    } catch {
      setSyncError("Network error while inserting open gap");
    }
  };

  const handleCloseOpenGap = async (row: MatrixRowItem) => {
    const { seriesId } = resolveRowSeriesContext(row);
    if (!seriesId) return;
    setSyncError(null);
    try {
      const res = await fetch("/api/tracker/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "close_gap",
          content_type_id: seriesId,
          target_publish_date: row.publish_date,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSyncError(data.error || "Failed to pull videos up");
        return;
      }
      if (!data.noop && Array.isArray(data.undo_snapshot) && data.undo_snapshot.length > 0) {
        pushUndoToast(data.message || "Pulled videos up 1 slot", data.undo_snapshot);
      }
      removeSessionCache("tracker", true);
      invalidateDashboardCache();
      await fetchTrackerData(undefined, undefined, currentView, undefined, { silent: true });
    } catch {
      setSyncError("Network error while pulling videos up");
    }
  };

  const handleUpdateContentId = (itemId: string, newId: string) => {
    const resolvedId = resolveItemId(itemId);
    applyRowsUpdate((prev) =>
      prev.map((r) =>
        r.id === itemId || r.id === resolvedId
          ? { ...r, unique_content_id: newId }
          : r
      )
    );
    removeSessionCache("tracker", true);
    invalidateDashboardCache();
  };

  // Single-scroller & Floating Horizontal Scroller state
  const mainRef = useRef<HTMLDivElement>(null);
  const [hScroll, setHScroll] = useState({ hasOverflow: false, left: 0, max: 0 });

  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;

    const updateScrollMetrics = () => {
      const max = Math.max(0, el.scrollWidth - el.clientWidth);
      setHScroll({
        hasOverflow: max > 4,
        left: el.scrollLeft,
        max,
      });
    };

    updateScrollMetrics();
    el.addEventListener("scroll", updateScrollMetrics, { passive: true });
    const ro = new ResizeObserver(updateScrollMetrics);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);

    return () => {
      el.removeEventListener("scroll", updateScrollMetrics);
      ro.disconnect();
    };
  }, [loading, matrixRows, activeContentType, mobileViewMode]);

  // ---------------------------------------------------------------------------
  // Optimistic Queue + Temp-ID Resolution + Sync Status State (Ideas 1, 3, 4)
  // ---------------------------------------------------------------------------
  const matrixRowsRef = useRef<MatrixRowItem[]>(initialCache?.matrixRows || []);
  const rowQueuesRef = useRef<Map<string, Promise<boolean>>>(new Map());
  const resolvedIdMapRef = useRef<Map<string, string>>(new Map());
  const queueKeyAliasRef = useRef<Map<string, string>>(new Map());
  const pendingMutationsRef = useRef<number>(0);
  const mutationEpochRef = useRef<number>(0);

  const [pendingMutationsCount, setPendingMutationsCount] = useState(0);
  const [showSavedBadge, setShowSavedBadge] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const savedBadgeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const enrichSnapshotRows = (
    rawRows: MatrixRowItem[],
    snap: Pick<
      TrackerCacheSnapshot,
      "activeContentType" | "activeBrand" | "brands" | "isCreator" | "canInputIdeation" | "canChangePublish" | "indexPermissions"
    >
  ): MatrixRowItem[] => {
    const s = snap.activeContentType;
    if (!s) return rawRows || [];
    const brandObj =
      s.brand ||
      snap.activeBrand ||
      (snap.brands || []).find((b) => b.id === s.brand_id) ||
      null;
    const perms = {
      isCreator: snap.isCreator ?? true,
      canInputIdeation: snap.canInputIdeation ?? true,
      canChangePublish: snap.canChangePublish ?? true,
      indexPermissions: snap.indexPermissions || null,
    };
    return (rawRows || []).map((r) => ({
      ...r,
      series_id: r.series_id || s.id,
      series_name: r.series_name || s.name,
      series_icon: r.series_icon !== undefined ? r.series_icon : (s.icon ?? null),
      brand_id: r.brand_id !== undefined ? r.brand_id : (s.brand_id || brandObj?.id || null),
      brand_name: r.brand_name !== undefined ? r.brand_name : (brandObj?.name || null),
      brand_color: r.brand_color !== undefined ? r.brand_color : (brandObj?.color || null),
      series_config: r.series_config || s,
      series_permissions: r.series_permissions || perms,
    }));
  };

  const mergeSnapshotsIntoStore = (
    incoming: SeriesSnapshotsMap,
    metaBrands?: BrandOption[],
    metaTypes?: ContentSeriesOption[],
    metaHorizon?: number
  ): SeriesSnapshotsMap => {
    const nextMap: SeriesSnapshotsMap = { ...allSeriesSnapshotsRef.current };
    for (const [sid, bundle] of Object.entries(incoming)) {
      const prevEntry = nextMap[sid] || {};
      const nextEntry = {
        active: bundle.active
          ? {
              ...bundle.active,
              matrixRows: enrichSnapshotRows(bundle.active.matrixRows, bundle.active),
            }
          : prevEntry.active,
        archive: bundle.archive
          ? {
              ...bundle.archive,
              matrixRows: enrichSnapshotRows(bundle.archive.matrixRows, bundle.archive),
            }
          : prevEntry.archive,
      };
      nextMap[sid] = nextEntry;

      if (nextEntry.active && nextEntry.active.activeContentType) {
        const snap = nextEntry.active;
        if (snap.activeBrand?.id) {
          setSessionCache(getTrackerCacheKey(snap.activeBrand.id, sid, "active"), snap);
          setSessionCache(
            getTrackerCacheKey(
              getBrandUrlSegment(snap.activeBrand),
              getSeriesUrlSegment(snap.activeContentType),
              "active"
            ),
            snap
          );
        }
      }
      if (nextEntry.archive && nextEntry.archive.activeContentType) {
        const snap = nextEntry.archive;
        if (snap.activeBrand?.id) {
          setSessionCache(getTrackerCacheKey(snap.activeBrand.id, sid, "archive"), snap, {
            memoryOnly: true,
          });
          setSessionCache(
            getTrackerCacheKey(
              getBrandUrlSegment(snap.activeBrand),
              getSeriesUrlSegment(snap.activeContentType),
              "archive"
            ),
            snap,
            { memoryOnly: true }
          );
        }
      }
    }

    allSeriesSnapshotsRef.current = nextMap;
    setAllSeriesSnapshots(nextMap);

    setSessionCache<PreloadBundleCache>(
      "tracker:preload:bundle",
      {
        brands: metaBrands || brands,
        contentTypes: metaTypes || contentTypes,
        horizonMonths: metaHorizon ?? horizonMonths ?? 6,
        seriesSnapshots: nextMap,
      },
      { memoryOnly: true }
    );
    return nextMap;
  };

  const applyUnifiedRowsFromMap = (
    brandSel: string | null,
    view: "active" | "archive",
    snapshotsMap: SeriesSnapshotsMap,
    brandList: BrandOption[],
    seriesList: ContentSeriesOption[]
  ) => {
    const matchedBrand =
      brandSel && brandSel !== "all"
        ? brandList.find((b) => b.id === brandSel || getBrandUrlSegment(b) === brandSel) || null
        : null;
    const scopedSeries = matchedBrand
      ? seriesList.filter((t) => t.brand_id === matchedBrand.id)
      : seriesList;

    const combinedRows: MatrixRowItem[] = [];
    let firstSnap: TrackerCacheSnapshot | null = null;
    for (const ct of scopedSeries) {
      const snap = snapshotsMap[ct.id]?.[view] || snapshotsMap[ct.id]?.active;
      const viewSnap = snapshotsMap[ct.id]?.[view];
      if (!firstSnap && (snap || viewSnap)) {
        firstSnap = viewSnap || snap || null;
      }
      if (viewSnap) {
        combinedRows.push(...enrichSnapshotRows(viewSnap.matrixRows || [], viewSnap));
      }
    }
    combinedRows.sort(
      (a, b) => new Date(a.publish_date).getTime() - new Date(b.publish_date).getTime()
    );

    setActiveBrand(matchedBrand);
    if (firstSnap?.activeContentType) {
      setActiveContentType(firstSnap.activeContentType);
      setIsCreator(firstSnap.isCreator ?? true);
      setCanInputIdeation(firstSnap.canInputIdeation ?? true);
      setCanChangePublish(firstSnap.canChangePublish ?? true);
      setIndexPermissions(firstSnap.indexPermissions || null);
    } else if (scopedSeries.length === 0) {
      setActiveContentType(null);
    }
    matrixRowsRef.current = combinedRows;
    setMatrixRows(combinedRows);
  };

  // Sync ref + SWR session cache + multi-series snapshot store wrapper
  const applyRowsUpdate = (updater: (prev: MatrixRowItem[]) => MatrixRowItem[]) => {
    const next = updater(matrixRowsRef.current);
    matrixRowsRef.current = next;
    setMatrixRows(next);

    // Sync updates back into allSeriesSnapshotsRef so Unified <-> Single switches keep edits in 0ms
    const updatedMap: SeriesSnapshotsMap = { ...allSeriesSnapshotsRef.current };
    const rowsBySeries = new Map<string, MatrixRowItem[]>();
    for (const r of next) {
      const sid = r.series_id || activeContentType?.id;
      if (!sid) continue;
      const list = rowsBySeries.get(sid) || [];
      list.push(r);
      rowsBySeries.set(sid, list);
    }

    if (isUnifiedView) {
      const scopedBrand =
        selectedBrandId && selectedBrandId !== "all"
          ? brands.find(
              (b) => b.id === selectedBrandId || getBrandUrlSegment(b) === selectedBrandId
            ) || null
          : null;
      const scopedSeries = scopedBrand
        ? contentTypes.filter((t) => t.brand_id === scopedBrand.id)
        : contentTypes;

      for (const ct of scopedSeries) {
        const prevEntry = updatedMap[ct.id];
        const viewSnap = prevEntry?.[currentView];
        if (!viewSnap) continue;
        const seriesRows = rowsBySeries.get(ct.id) || [];
        const refreshedSnap: TrackerCacheSnapshot = { ...viewSnap, matrixRows: seriesRows };
        updatedMap[ct.id] = { ...prevEntry, [currentView]: refreshedSnap };
        if (viewSnap.activeBrand?.id) {
          setSessionCache(getTrackerCacheKey(viewSnap.activeBrand.id, ct.id, currentView), refreshedSnap, {
            memoryOnly: currentView === "archive",
          });
          setSessionCache(
            getTrackerCacheKey(
              getBrandUrlSegment(viewSnap.activeBrand),
              getSeriesUrlSegment(viewSnap.activeContentType),
              currentView
            ),
            refreshedSnap,
            { memoryOnly: currentView === "archive" }
          );
        }
      }
      allSeriesSnapshotsRef.current = updatedMap;
      setAllSeriesSnapshots(updatedMap);
    } else if (activeContentType) {
      const snapshot: TrackerCacheSnapshot = {
        brands,
        activeBrand,
        contentTypes,
        activeContentType,
        matrixRows: next,
        isCreator,
        canInputIdeation,
        canChangePublish,
        indexPermissions,
        horizonMonths: horizonMonths ?? 6,
      };
      const prevEntry = updatedMap[activeContentType.id] || {};
      updatedMap[activeContentType.id] = { ...prevEntry, [currentView]: snapshot };
      allSeriesSnapshotsRef.current = updatedMap;
      setAllSeriesSnapshots(updatedMap);

      setSessionCache(
        getTrackerCacheKey(selectedBrandId, selectedTypeId, currentView),
        snapshot
      );
      if (activeBrand?.id || activeContentType?.id) {
        setSessionCache(
          getTrackerCacheKey(activeBrand?.id || null, activeContentType?.id || null, currentView),
          snapshot
        );
      }
    }
  };

  // Resolve placeholder/temp ID to its real database ID if created earlier in queue
  const resolveItemId = (id: string): string => {
    let current = id;
    const seen = new Set<string>();
    while (resolvedIdMapRef.current.has(current) && !seen.has(current)) {
      seen.add(current);
      current = resolvedIdMapRef.current.get(current)!;
    }
    return current;
  };

  // Resolve canonical queue key so newly resolved real IDs chain onto the same FIFO queue
  const resolveQueueKey = (id: string): string => {
    let current = id;
    const seen = new Set<string>();
    while (queueKeyAliasRef.current.has(current) && !seen.has(current)) {
      seen.add(current);
      current = queueKeyAliasRef.current.get(current)!;
    }
    return current;
  };

  // Protect against accidental tab close / reload while background writes are in flight
  useEffect(() => {
    if (pendingMutationsCount <= 0) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [pendingMutationsCount]);

  // Synchronously recompute derived Publish state & Archive eligibility from optimistic row
  const recomputeRowDerivedState = (row: MatrixRowItem, seriesConfig: any): MatrixRowItem => {
    if (!seriesConfig || !row.publish_date) return row;

    const workflowDefs: WorkflowTaskDefinition[] = (seriesConfig.workflow_tasks || []).map(
      (t: any) => ({
        id: t.id,
        task_name: t.task_name,
        sequence_order: t.sequence_order,
        n_days_offset: t.n_days_offset,
        team_buffer_days: t.team_buffer_days,
        team_final_buffer_days: t.team_final_buffer_days,
        is_hidden: t.is_hidden,
        color: t.color,
        update_mode: t.update_mode || "manual",
        automation_trigger: t.automation_trigger || null,
        automation_role_id: t.automation_role_id || null,
        require_closure_link: Boolean(t.require_closure_link),
      })
    );

    const visibleTasks = [...workflowDefs]
      .filter((t) => !t.is_hidden)
      .sort((a, b) => a.sequence_order - b.sequence_order);

    const taskInstances = [...(row.task_instances || [])];
    for (const wt of workflowDefs) {
      if (!taskInstances.some((ti) => ti.task_name.toLowerCase() === wt.task_name.toLowerCase())) {
        const dates = row.task_target_dates?.[wt.task_name.toLowerCase()];
        taskInstances.push({
          id: `opt_${row.id}_${wt.task_name.toLowerCase()}`,
          task_name: wt.task_name,
          status:
            wt.task_name.toLowerCase() === "ideation" && row.title.trim().length > 0
              ? "done"
              : "not_done",
          target_date_worst_case: dates?.worst_case || null,
          target_date_team: dates?.team || null,
          target_date_team_1st: dates?.team_1st || null,
          target_date_team_final: dates?.team_final || null,
        });
      }
    }

    // Re-evaluate automatic 'Publish' status
    const publishTaskDef = visibleTasks.find((t) => t.task_name.toLowerCase() === "publish");
    if (publishTaskDef) {
      const publishIdx = visibleTasks.findIndex((t) => t.id === publishTaskDef.id);
      const priorTasks = visibleTasks.slice(0, publishIdx);
      let allPriorDone = true;
      for (const prior of priorTasks) {
        const priorKey = prior.task_name.toLowerCase();
        if (priorKey === "ideation") {
          if (!row.title || !row.title.trim()) {
            allPriorDone = false;
            break;
          }
        } else {
          const inst = taskInstances.find((ti) => ti.task_name.toLowerCase() === priorKey);
          if (inst?.status !== "done") {
            allPriorDone = false;
            break;
          }
        }
      }

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const itemPubDate = new Date(row.publish_date);
      itemPubDate.setHours(0, 0, 0, 0);
      const isPublishDone = allPriorDone && today.getTime() >= itemPubDate.getTime();

      const pubIdx = taskInstances.findIndex((ti) => ti.task_name.toLowerCase() === "publish");
      if (pubIdx >= 0) {
        taskInstances[pubIdx] = {
          ...taskInstances[pubIdx],
          status: isPublishDone ? "done" : "not_done",
        };
      }
    }

    const currentStatuses = taskInstances.map((ti) => ({
      task_name: ti.task_name,
      status:
        ti.task_name.toLowerCase() === "ideation" && row.title.trim().length > 0
          ? "done"
          : ti.status,
    }));

    const eligibility = checkArchiveEligibility(
      row.publish_date,
      workflowDefs,
      currentStatuses,
      row.misc_tasks_status || [],
      seriesConfig.misc_tasks || []
    );

    return {
      ...row,
      task_instances: taskInstances,
      is_archive_eligible: eligibility.isEligible,
      archive_missing_requirements: eligibility.missingRequirements,
    };
  };

  const resolveRowSeriesContext = (rowOrId?: MatrixRowItem | string | null) => {
    let row: MatrixRowItem | undefined;
    if (typeof rowOrId === "string") {
      const resolved = resolveItemId(rowOrId);
      row = matrixRowsRef.current.find((r) => r.id === rowOrId || r.id === resolved);
    } else if (rowOrId) {
      row = rowOrId;
    }
    const seriesId = row?.series_id || activeContentType?.id;
    const snap = seriesId ? allSeriesSnapshotsRef.current[seriesId]?.[currentView] : undefined;
    const seriesConfig = row?.series_config || snap?.activeContentType || activeContentType;
    const brandId = row?.brand_id || seriesConfig?.brand_id || activeBrand?.id;
    return { row, seriesId, seriesConfig, brandId };
  };

  const fetchPreloadBundle = async (
    horizon?: number | null,
    view: "active" | "archive" = currentView,
    brandId?: string | null,
    options?: { silent?: boolean; expectedEpoch?: number }
  ) => {
    const seq = ++fetchSequenceRef.current;
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
    }
    const controller = new AbortController();
    activeAbortRef.current = controller;

    try {
      const existingCount = Object.keys(allSeriesSnapshotsRef.current).length;
      if (!options?.silent) {
        if (existingCount === 0 && matrixRowsRef.current.length === 0) {
          setLoading(true);
        } else {
          setIsSwitchingSeries(true);
        }
      }

      const h = horizon ?? horizonMonths;
      const preloadUrl = `/api/tracker/preload${h ? `?horizonMonths=${encodeURIComponent(String(h))}` : ""}`;
      const res = await fetch(preloadUrl, { cache: "no-store", signal: controller.signal });
      if (seq !== fetchSequenceRef.current) return;

      if (res.ok) {
        const data = await res.json();
        if (seq !== fetchSequenceRef.current) return;
        if (
          options?.silent &&
          (pendingMutationsRef.current > 0 ||
            (options.expectedEpoch !== undefined &&
              options.expectedEpoch !== mutationEpochRef.current))
        ) {
          return;
        }

        const nextBrands: BrandOption[] = data.brands || [];
        const nextTypes: ContentSeriesOption[] = data.contentTypes || [];
        const resolvedHorizon = data.horizonMonths || h || 6;

        setBrands(nextBrands);
        setContentTypes(nextTypes);
        if (horizon === null || horizon === undefined) {
          setHorizonMonths(resolvedHorizon);
        }
        preloadedHorizonRef.current = resolvedHorizon;

        const merged = mergeSnapshotsIntoStore(
          data.seriesSnapshots || {},
          nextBrands,
          nextTypes,
          resolvedHorizon
        );
        if (!isUnifiedViewRef.current) return;
        const liveView = currentViewRef.current;
        const liveBrand = brandId !== undefined ? brandId : selectedBrandIdRef.current;
        applyUnifiedRowsFromMap(liveBrand, liveView, merged, nextBrands, nextTypes);

        const matchedBrand =
          liveBrand && liveBrand !== "all"
            ? nextBrands.find((b) => b.id === liveBrand || getBrandUrlSegment(b) === liveBrand)
            : null;
        saveLastTrackerRoute(
          matchedBrand ? getBrandUrlSegment(matchedBrand) : "all",
          "all"
        );
      }
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      console.error("Error loading unified tracker:", err);
    } finally {
      if (seq === fetchSequenceRef.current) {
        setLoading(false);
        setIsSwitchingSeries(false);
      }
    }
  };

  const fetchTrackerData = async (
    typeId?: string | null,
    horizon?: number | null,
    view: "active" | "archive" = currentView,
    brandId?: string | null,
    options?: { silent?: boolean; expectedEpoch?: number }
  ) => {
    const queryBrand = brandId !== undefined ? brandId : selectedBrandId || "";
    const queryType = typeId !== undefined ? typeId : selectedTypeId || "";

    // Unified All-Brands or All-Series mode uses single preload bundle
    if (!queryBrand || queryBrand === "all" || !queryType || queryType === "all") {
      await fetchPreloadBundle(horizon, view, queryBrand || "all", options);
      return;
    }

    const seq = ++fetchSequenceRef.current;
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
    }
    const controller = new AbortController();
    activeAbortRef.current = controller;

    try {
      if (!options?.silent) {
        if (!activeContentType && matrixRowsRef.current.length === 0) {
          setLoading(true);
        } else {
          setIsSwitchingSeries(true);
        }
      }
      const params = new URLSearchParams();
      if (queryBrand) params.set("brandId", queryBrand);
      if (queryType) params.set("contentTypeId", queryType);
      if (horizon !== null && horizon !== undefined) {
        params.set("horizonMonths", String(horizon));
      }
      params.set("view", view);

      const url = `/api/tracker?${params.toString()}`;

      const res = await fetch(url, { cache: "no-store", signal: controller.signal });
      if (seq !== fetchSequenceRef.current) {
        return;
      }

      if (res.ok) {
        const data = await res.json();
        if (seq !== fetchSequenceRef.current) {
          return;
        }
        // If new optimistic mutations started during this silent GET, discard stale snapshot
        if (
          options?.silent &&
          (pendingMutationsRef.current > 0 ||
            (options.expectedEpoch !== undefined &&
              options.expectedEpoch !== mutationEpochRef.current))
        ) {
          return;
        }
        // If the user switched view (Active <-> Archive) while this request was in flight,
        // do NOT overwrite the visible rows with stale view data.
        if (seq !== fetchSequenceRef.current || view !== currentViewRef.current) {
          return;
        }
        setBrands(data.brands || []);
        setActiveBrand(data.activeBrand || null);
        setContentTypes(data.contentTypes || []);
        setActiveContentType(data.activeContentType);

        const rawRows = data.matrixRows || [];
        const resolvedHorizon =
          horizon === null || horizon === undefined
            ? data.horizonMonths || data.defaultMonthsOpen || 6
            : horizon;
        if (horizon === null || horizon === undefined) {
          setHorizonMonths(resolvedHorizon);
        }

        const snapshot: TrackerCacheSnapshot = {
          brands: data.brands || [],
          activeBrand: data.activeBrand || null,
          contentTypes: data.contentTypes || [],
          activeContentType: data.activeContentType,
          matrixRows: rawRows,
          isCreator: data.isCreator ?? true,
          canInputIdeation: data.canInputIdeation ?? (data.isCreator ?? true),
          canChangePublish: data.canChangePublish ?? (data.isCreator ?? true),
          indexPermissions: data.indexPermissions || null,
          horizonMonths: resolvedHorizon,
        };
        const enrichedRows = enrichSnapshotRows(rawRows, snapshot);
        snapshot.matrixRows = enrichedRows;

        matrixRowsRef.current = enrichedRows;
        setMatrixRows(enrichedRows);
        setIsCreator(data.isCreator ?? true);
        setCanInputIdeation(data.canInputIdeation ?? (data.isCreator ?? true));
        setCanChangePublish(data.canChangePublish ?? (data.isCreator ?? true));
        setIndexPermissions(data.indexPermissions || null);

        if (data.activeContentType?.id) {
          mergeSnapshotsIntoStore(
            {
              [data.activeContentType.id]: {
                [view]: snapshot,
              },
            },
            data.brands || [],
            data.contentTypes || [],
            resolvedHorizon
          );
        }

        // Persist fresh snapshot to SWR cache (under exact requested key, resolved IDs, and slug URL keys)
        setSessionCache(
          getTrackerCacheKey(queryBrand || null, queryType || null, view),
          snapshot
        );
        if (data.activeBrand?.id || data.activeContentType?.id) {
          setSessionCache(
            getTrackerCacheKey(
              data.activeBrand?.id || null,
              data.activeContentType?.id || null,
              view
            ),
            snapshot
          );
        }
        if (data.activeBrand && data.activeContentType) {
          const bSeg = getBrandUrlSegment(data.activeBrand);
          const sSeg = getSeriesUrlSegment(data.activeContentType);
          setSessionCache(getTrackerCacheKey(bSeg, sSeg, view), snapshot);
          saveLastTrackerRoute(bSeg, sSeg);

          // Normalize bare /tracker or /tracker/[brand] URL cleanly to /tracker/brand/series
          if (typeof window !== "undefined") {
            const p = window.location.pathname;
            if (p === "/tracker" || p === "/tracker/" || p === `/tracker/${bSeg}`) {
              window.history.replaceState(null, "", `/tracker/${bSeg}/${sSeg}`);
            }
          }
        }
        if (
          !getSessionCache(getTrackerCacheKey(null, null, view)) ||
          (!queryBrand && !queryType)
        ) {
          setSessionCache(getTrackerCacheKey(null, null, view), snapshot);
        }

        // Single-request background preload of all remaining Brands, Series & Archive views
        const targetHorizon = resolvedHorizon || 6;
        if (view === "active" && preloadedHorizonRef.current !== targetHorizon) {
          preloadedHorizonRef.current = targetHorizon;
          const excludeId = data.activeContentType?.id || "";
          setTimeout(() => {
            void (async () => {
              try {
                const preloadUrl = `/api/tracker/preload?horizonMonths=${encodeURIComponent(
                  String(targetHorizon)
                )}${excludeId ? `&excludeActiveSeriesId=${encodeURIComponent(excludeId)}` : ""}`;
                const preRes = await fetch(preloadUrl);
                if (!preRes.ok) return;
                const preData = await preRes.json();
                const snapshotsBySeries = preData?.seriesSnapshots || {};
                mergeSnapshotsIntoStore(
                  snapshotsBySeries,
                  preData?.brands || data.brands || [],
                  preData?.contentTypes || data.contentTypes || [],
                  targetHorizon
                );
              } catch {
                // Non-critical background warmup; allow retry next mount/horizon change
                preloadedHorizonRef.current = null;
              }
            })();
          }, 250);
        }
      } else if (res.status === 403 && view === "archive") {
        setCurrentView("active");
      }
    } catch (err: any) {
      if (err?.name === "AbortError") {
        return;
      }
      console.error("Error fetching tracker data:", err);
    } finally {
      if (seq === fetchSequenceRef.current) {
        setLoading(false);
        setIsSwitchingSeries(false);
      }
    }
  };

  // Per-row strict FIFO mutation queue runner
  const enqueueRowMutation = (
    rowKeyId: string,
    seriesIdSnapshot: string | undefined,
    horizonSnapshot: number | null,
    viewSnapshot: "active" | "archive",
    brandIdSnapshot: string | undefined,
    taskFn: () => Promise<{ ok: boolean; error?: string }>
  ) => {
    const queueKey = resolveQueueKey(rowKeyId);
    const epoch = ++mutationEpochRef.current;

    pendingMutationsRef.current += 1;
    setPendingMutationsCount(pendingMutationsRef.current);
    setShowSavedBadge(false);
    setSyncError(null);
    invalidateDashboardCache();
    if (savedBadgeTimeoutRef.current) {
      clearTimeout(savedBadgeTimeoutRef.current);
      savedBadgeTimeoutRef.current = null;
    }

    const prevPromise = rowQueuesRef.current.get(queueKey) ?? Promise.resolve(true);

    const nextPromise = prevPromise
      .then(async (prevSucceeded) => {
        // Cancel downstream queued steps for this row if an upstream step failed
        if (!prevSucceeded) {
          return false;
        }
        const result = await taskFn();
        if (!result.ok) {
          setSyncError(result.error || "Failed to sync changes. Refreshing board...");
          return false;
        }
        return true;
      })
      .catch((err: any) => {
        console.error("Row mutation queue error:", err);
        setSyncError(err?.message || "Network error while syncing changes.");
        return false;
      })
      .finally(() => {
        pendingMutationsRef.current = Math.max(0, pendingMutationsRef.current - 1);
        setPendingMutationsCount(pendingMutationsRef.current);

        // Coalesced background sync only once all pending queues across the board drain
        if (pendingMutationsRef.current === 0) {
          if (rowQueuesRef.current.get(queueKey) === nextPromise) {
            rowQueuesRef.current.delete(queueKey);
          }
          setShowSavedBadge(true);
          invalidateDashboardCache();
          savedBadgeTimeoutRef.current = setTimeout(() => {
            setShowSavedBadge(false);
          }, 2200);

          if (isUnifiedViewRef.current) {
            void fetchPreloadBundle(horizonSnapshot, currentViewRef.current, selectedBrandIdRef.current, {
              silent: true,
              expectedEpoch: epoch,
            });
          } else {
            void fetchTrackerData(seriesIdSnapshot, horizonSnapshot, currentViewRef.current, brandIdSnapshot, {
              silent: true,
              expectedEpoch: epoch,
            });
          }
        }
      });

    rowQueuesRef.current.set(queueKey, nextPromise);
  };

  useEffect(() => {
    resolvedIdMapRef.current.clear();
    queueKeyAliasRef.current.clear();

    // Cancel any older in-flight fetch so switching Archive <-> Active fast cannot overwrite current view
    fetchSequenceRef.current += 1;
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
    }

    const hasPreloadForAll =
      Object.keys(allSeriesSnapshotsRef.current).length > 0 &&
      preloadedHorizonRef.current === horizonMonths;

    if (isUnifiedView) {
      if (Object.keys(allSeriesSnapshotsRef.current).length > 0) {
        applyUnifiedRowsFromMap(
          selectedBrandId,
          currentView,
          allSeriesSnapshotsRef.current,
          brands,
          contentTypes
        );
        setLoading(false);
        if (!hasPreloadForAll || currentView === "archive") {
          fetchPreloadBundle(horizonMonths, currentView, selectedBrandId, { silent: true });
        }
      } else {
        fetchPreloadBundle(horizonMonths, currentView, selectedBrandId);
      }
      return;
    }

    const cacheKey = getTrackerCacheKey(selectedBrandId, selectedTypeId, currentView);
    const cached =
      getSessionCache<TrackerCacheSnapshot>(cacheKey) ||
      hydrateSessionCacheFromStorage<TrackerCacheSnapshot>(cacheKey);

    if (cached && cached.activeContentType) {
      const enriched = enrichSnapshotRows(cached.matrixRows || [], cached);
      setBrands(cached.brands || []);
      setActiveBrand(cached.activeBrand || null);
      setContentTypes(cached.contentTypes || []);
      setActiveContentType(cached.activeContentType);
      matrixRowsRef.current = enriched;
      setMatrixRows(enriched);
      setIsCreator(cached.isCreator ?? true);
      setCanInputIdeation(cached.canInputIdeation ?? true);
      setCanChangePublish(cached.canChangePublish ?? true);
      setIndexPermissions(cached.indexPermissions || null);
      setLoading(false);

      // Revalidate silently in background so screen renders in 0ms
      fetchTrackerData(selectedTypeId, horizonMonths, currentView, selectedBrandId, {
        silent: true,
      });
    } else {
      fetchTrackerData(selectedTypeId, horizonMonths, currentView, selectedBrandId);
    }
  }, [selectedBrandId, selectedTypeId, horizonMonths, currentView]);

  // Refresh matrix silently when an Idea Bank item is promoted from the global Idea Bank modal
  useEffect(() => {
    const handleIdeasUpdated = () => {
      fetchTrackerData(
        activeContentType?.id || selectedTypeId,
        horizonMonths,
        currentView,
        activeBrand?.id || selectedBrandId,
        { silent: true }
      );
    };
    window.addEventListener("contentpipe:ideas-updated", handleIdeasUpdated);
    return () =>
      window.removeEventListener("contentpipe:ideas-updated", handleIdeasUpdated);
  }, [activeContentType?.id, selectedTypeId, horizonMonths, currentView, activeBrand?.id, selectedBrandId]);

  // Handler: Update Title (Optimistic 0ms + Queue + Temp-ID Resolution Map)
  const handleUpdateTitle = async (row: MatrixRowItem, newTitle: string) => {
    const { seriesConfig, brandId } = resolveRowSeriesContext(row);
    if (!seriesConfig) return;

    const clean = newTitle.trim();
    const seriesSnapshot = seriesConfig;
    const queueKey = resolveQueueKey(row.id);

    // Immediate optimistic UI update + recompute Ideation / Archive eligibility
    applyRowsUpdate((prev) =>
      prev.map((r) => {
        if (r.id !== row.id && r.id !== resolveItemId(row.id)) return r;
        const updatedRow: MatrixRowItem = !clean
          ? {
              ...r,
              title: "",
              unique_content_id: null,
              is_placeholder: true,
            }
          : {
              ...r,
              title: clean,
              is_placeholder: false,
            };
        return recomputeRowDerivedState(updatedRow, seriesSnapshot);
      })
    );

    enqueueRowMutation(
      queueKey,
      seriesSnapshot.id,
      horizonMonths,
      currentView,
      brandId,
      async () => {
        const targetId = resolveItemId(row.id);
        const res = await fetch("/api/tracker/item", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content_type_id: seriesSnapshot.id,
            item_id: targetId,
            publish_date: row.publish_date,
            title: newTitle,
          }),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, error: data.error || "Failed to update video title" };
        }

        // Map placeholder ID -> real DB ID so subsequent queued steps use the real ID
        if (data && data.id) {
          if (targetId !== data.id) {
            resolvedIdMapRef.current.set(targetId, data.id);
            queueKeyAliasRef.current.set(data.id, queueKey);
          }

          applyRowsUpdate((prev) =>
            prev.map((r) => {
              if (r.id !== targetId && r.id !== row.id) return r;
              const merged: MatrixRowItem = {
                ...r,
                id: data.id,
                title: data.title ?? clean,
                unique_content_id: data.unique_content_id ?? r.unique_content_id,
                is_placeholder: Boolean(data.is_placeholder),
              };
              return recomputeRowDerivedState(merged, seriesSnapshot);
            })
          );
        }

        return { ok: true };
      }
    );
  };

  // Handler: Swap Slots (Optimistic 0ms + Queue + Full Dual Timeline Recompute)
  const handleSwapSlots = async (sourceRow: MatrixRowItem, targetRow: MatrixRowItem) => {
    if (sourceRow.id === targetRow.id) return;
    const { seriesId, seriesConfig, brandId } = resolveRowSeriesContext(sourceRow);
    const targetCtx = resolveRowSeriesContext(targetRow);
    if (!seriesId || (targetCtx.seriesId && seriesId !== targetCtx.seriesId)) return;

    const srcResolved = resolveItemId(sourceRow.id);
    const tgtResolved = resolveItemId(targetRow.id);
    const isSrcPlaceholder = srcResolved.startsWith("placeholder_");
    const isTgtPlaceholder = tgtResolved.startsWith("placeholder_");

    // If both are non-DB empty cadence placeholders, nothing changes
    if (isSrcPlaceholder && isTgtPlaceholder) return;

    const srcDateKey = new Date(sourceRow.publish_date).toISOString().split("T")[0];
    const tgtDateKey = new Date(targetRow.publish_date).toISOString().split("T")[0];

    // 1. Instant 0ms Optimistic Swap: exchange publish slot metadata (publish_date,
    //    cadence_match, is_manual_publish_date, task_target_dates) cleanly between rows
    applyRowsUpdate((prev) =>
      prev.map((r) => {
        const rid = resolveItemId(r.id);
        if (r.id === sourceRow.id || rid === srcResolved) {
          const updated: MatrixRowItem = {
            ...r,
            id: isSrcPlaceholder ? `placeholder_${seriesId}_${tgtDateKey}` : r.id,
            publish_date: targetRow.publish_date,
            is_manual_publish_date: targetRow.is_manual_publish_date,
            cadence_match: targetRow.cadence_match,
            task_target_dates: targetRow.task_target_dates,
            task_instances: (r.task_instances || []).map((ti) => {
              const dates = targetRow.task_target_dates?.[ti.task_name.toLowerCase()];
              return {
                ...ti,
                target_date_worst_case: dates ? dates.worst_case : ti.target_date_worst_case,
                target_date_team: dates ? dates.team : ti.target_date_team,
                target_date_team_1st: dates ? dates.team_1st : ti.target_date_team_1st,
                target_date_team_final: dates ? dates.team_final : ti.target_date_team_final,
              };
            }),
          };
          return seriesConfig ? recomputeRowDerivedState(updated, seriesConfig) : updated;
        }
        if (r.id === targetRow.id || rid === tgtResolved) {
          const updated: MatrixRowItem = {
            ...r,
            id: isTgtPlaceholder ? `placeholder_${seriesId}_${srcDateKey}` : r.id,
            publish_date: sourceRow.publish_date,
            is_manual_publish_date: sourceRow.is_manual_publish_date,
            cadence_match: sourceRow.cadence_match,
            task_target_dates: sourceRow.task_target_dates,
            task_instances: (r.task_instances || []).map((ti) => {
              const dates = sourceRow.task_target_dates?.[ti.task_name.toLowerCase()];
              return {
                ...ti,
                target_date_worst_case: dates ? dates.worst_case : ti.target_date_worst_case,
                target_date_team: dates ? dates.team : ti.target_date_team,
                target_date_team_1st: dates ? dates.team_1st : ti.target_date_team_1st,
                target_date_team_final: dates ? dates.team_final : ti.target_date_team_final,
              };
            }),
          };
          return seriesConfig ? recomputeRowDerivedState(updated, seriesConfig) : updated;
        }
        return r;
      })
    );

    // 2. Persist asynchronously via FIFO queue (reconciles once mutations drain)
    const primaryQueueKey = !isSrcPlaceholder ? sourceRow.id : targetRow.id;
    enqueueRowMutation(
      primaryQueueKey,
      seriesId,
      horizonMonths,
      currentView,
      brandId,
      async () => {
        const res = await fetch("/api/tracker/swap", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            source_item_id: resolveItemId(sourceRow.id),
            source_publish_date: sourceRow.publish_date,
            target_item_id: resolveItemId(targetRow.id),
            target_publish_date: targetRow.publish_date,
            content_type_id: seriesId,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, error: data.error || "Failed to swap slots" };
        }
        if (Array.isArray(data.undo_snapshot) && data.undo_snapshot.length > 0) {
          pushUndoToast(data.message || "Swapped video slots", data.undo_snapshot);
        }
        return { ok: true };
      }
    );
  };

  // Handler: Toggle Action Item (Optimistic 0ms + Queue)
  const handleToggleActionItem = async (itemId: string, actionItemId: string) => {
    const targetRowId = resolveItemId(itemId);
    const { seriesId, brandId } = resolveRowSeriesContext(itemId);

    applyRowsUpdate((prev) =>
      prev.map((r) =>
        r.id === itemId || r.id === targetRowId
          ? {
              ...r,
              custom_action_items: r.custom_action_items.map((a) =>
                a.id === actionItemId ? { ...a, is_closed: !a.is_closed } : a
              ),
            }
          : r
      )
    );

    enqueueRowMutation(
      itemId,
      seriesId,
      horizonMonths,
      currentView,
      brandId,
      async () => {
        const realId = resolveItemId(itemId);
        const res = await fetch("/api/tracker/action-items", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            item_id: realId,
            toggle_id: actionItemId,
          }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          return { ok: false, error: data.error || "Failed to toggle action item" };
        }
        return { ok: true };
      }
    );
  };

  // Handler: Add Action Item (Optimistic 0ms + Queue)
  const handleAddActionItem = async (itemId: string, text: string) => {
    const targetRowId = resolveItemId(itemId);
    const { seriesId, brandId } = resolveRowSeriesContext(itemId);
    const tempActionId = `temp_${Date.now()}`;

    applyRowsUpdate((prev) =>
      prev.map((r) =>
        r.id === itemId || r.id === targetRowId
          ? {
              ...r,
              custom_action_items: [
                ...r.custom_action_items,
                { id: tempActionId, text, is_closed: false },
              ],
            }
          : r
      )
    );

    enqueueRowMutation(
      itemId,
      seriesId,
      horizonMonths,
      currentView,
      brandId,
      async () => {
        const realId = resolveItemId(itemId);
        const res = await fetch("/api/tracker/action-items", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            item_id: realId,
            text,
          }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          return { ok: false, error: data.error || "Failed to add action item" };
        }
        return { ok: true };
      }
    );
  };

  // Handler: Update Task Status with Synchronous Local Sequential Check + Per-Row FIFO Queue
  const handleUpdateTaskStatus = async (
    itemId: string,
    taskName: string,
    newStatus: TaskStatus,
    publishedUrl?: string
  ): Promise<{ success: boolean; error?: string }> => {
    const { row: currentRow, seriesConfig, brandId } = resolveRowSeriesContext(itemId);
    if (!seriesConfig) return { success: false, error: "Active pipeline not found" };

    const seriesSnapshot = seriesConfig;
    const resolvedId = resolveItemId(itemId);

    if (!currentRow || currentRow.is_placeholder) {
      return {
        success: false,
        error: "Please register a video title first before updating task statuses.",
      };
    }

    // Synchronous 0ms sequential dependency check against current optimistic state
    if (newStatus === "done") {
      const workflowDefs: WorkflowTaskDefinition[] = (seriesSnapshot.workflow_tasks || []).map(
        (t: any) => ({
          id: t.id,
          task_name: t.task_name,
          sequence_order: t.sequence_order,
          n_days_offset: t.n_days_offset,
          team_buffer_days: t.team_buffer_days,
          team_final_buffer_days: t.team_final_buffer_days,
          is_hidden: t.is_hidden,
          color: t.color,
          update_mode: t.update_mode || "manual",
          automation_trigger: t.automation_trigger || null,
          automation_role_id: t.automation_role_id || null,
          require_closure_link: Boolean(t.require_closure_link),
        })
      );

      const currentStatuses = (currentRow.task_instances || []).map((ti) => ({
        task_name: ti.task_name,
        status: ti.status,
      }));
      if (
        currentRow.title.trim().length > 0 &&
        !currentStatuses.some((s) => s.task_name.toLowerCase() === "ideation")
      ) {
        currentStatuses.push({ task_name: "Ideation", status: "done" });
      } else {
        const idx = currentStatuses.findIndex((s) => s.task_name.toLowerCase() === "ideation");
        if (idx >= 0 && currentRow.title.trim().length > 0) {
          currentStatuses[idx].status = "done";
        }
      }

      const depCheck = validateSequentialDependency(taskName, workflowDefs, currentStatuses);
      if (!depCheck.allowed) {
        return { success: false, error: depCheck.reason };
      }
    }

    // Apply optimistic task status + recompute Publish / Archive eligibility in 0ms
    applyRowsUpdate((prev) =>
      prev.map((r) => {
        if (r.id !== itemId && r.id !== resolvedId) return r;
        const hasTask = r.task_instances.some(
          (ti) => ti.task_name.toLowerCase() === taskName.toLowerCase()
        );
        const updatedInstances = hasTask
          ? r.task_instances.map((ti) =>
              ti.task_name.toLowerCase() === taskName.toLowerCase()
                ? { ...ti, status: newStatus }
                : ti
            )
          : [
              ...r.task_instances,
              {
                id: `opt_${r.id}_${taskName.toLowerCase()}`,
                task_name: taskName,
                status: newStatus,
                target_date_worst_case:
                  r.task_target_dates?.[taskName.toLowerCase()]?.worst_case || null,
                target_date_team: r.task_target_dates?.[taskName.toLowerCase()]?.team || null,
                target_date_team_1st:
                  r.task_target_dates?.[taskName.toLowerCase()]?.team_1st || null,
                target_date_team_final:
                  r.task_target_dates?.[taskName.toLowerCase()]?.team_final || null,
              },
            ];

        return recomputeRowDerivedState(
          {
            ...r,
            published_url: publishedUrl !== undefined ? publishedUrl : r.published_url,
            task_instances: updatedInstances,
          },
          seriesSnapshot
        );
      })
    );

    // Enqueue background network write strictly in FIFO order for this row
    enqueueRowMutation(
      itemId,
      seriesSnapshot.id,
      horizonMonths,
      currentView,
      brandId,
      async () => {
        const realId = resolveItemId(itemId);
        const res = await fetch("/api/tracker/task-status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content_item_id: realId,
            item_id: realId,
            task_name: taskName,
            status: newStatus,
            published_url: publishedUrl,
            content_type_id: seriesSnapshot.id,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, error: data.error || "Failed to update task status" };
        }
        return { ok: true };
      }
    );

    return { success: true };
  };

  // Handler: Update Published Content Link (Optimistic 0ms + Queue)
  const handleUpdatePublishedUrl = async (itemId: string, publishedUrl: string | null) => {
    const resolvedId = resolveItemId(itemId);
    const { seriesId, brandId } = resolveRowSeriesContext(itemId);

    applyRowsUpdate((prev) =>
      prev.map((r) =>
        r.id === itemId || r.id === resolvedId ? { ...r, published_url: publishedUrl } : r
      )
    );

    enqueueRowMutation(
      itemId,
      seriesId,
      horizonMonths,
      currentView,
      brandId,
      async () => {
        const realId = resolveItemId(itemId);
        const res = await fetch("/api/tracker/item", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            item_id: realId,
            published_url: publishedUrl,
          }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          return { ok: false, error: data.error || "Failed to update content URL" };
        }
        return { ok: true };
      }
    );
  };

  // Handler: Toggle Misc Task Checkbox (Optimistic 0ms + Archive Recompute + Queue)
  const handleToggleMiscTask = async (itemId: string, taskName: string, isDone: boolean) => {
    const resolvedId = resolveItemId(itemId);
    const { seriesConfig, brandId } = resolveRowSeriesContext(itemId);
    const seriesSnapshot = seriesConfig;

    applyRowsUpdate((prev) =>
      prev.map((r) => {
        if (r.id !== itemId && r.id !== resolvedId) return r;
        const exists = r.misc_tasks_status.some(
          (m) => m.task_name.toLowerCase() === taskName.toLowerCase()
        );
        const updatedMisc = exists
          ? r.misc_tasks_status.map((m) =>
              m.task_name.toLowerCase() === taskName.toLowerCase()
                ? { ...m, is_done: isDone }
                : m
            )
          : [...r.misc_tasks_status, { task_name: taskName, is_done: isDone }];
        return recomputeRowDerivedState({ ...r, misc_tasks_status: updatedMisc }, seriesSnapshot);
      })
    );

    enqueueRowMutation(
      itemId,
      seriesSnapshot?.id,
      horizonMonths,
      currentView,
      brandId,
      async () => {
        const realId = resolveItemId(itemId);
        const res = await fetch("/api/tracker/misc-status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content_item_id: realId,
            item_id: realId,
            task_name: taskName,
            is_done: isDone,
          }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          return { ok: false, error: data.error || "Failed to update misc task" };
        }
        return { ok: true };
      }
    );
  };

  // Handler: Archive or Unarchive Content Item (Optimistic 0ms + Queue)
  const handleArchiveItem = async (
    itemId: string,
    action: "archive" | "unarchive"
  ): Promise<{ success: boolean; error?: string }> => {
    const resolvedId = resolveItemId(itemId);
    const { row: currentRow, seriesConfig, brandId } = resolveRowSeriesContext(itemId);

    if (action === "archive" && currentRow && !currentRow.is_archive_eligible) {
      return {
        success: false,
        error:
          currentRow.archive_missing_requirements && currentRow.archive_missing_requirements.length > 0
            ? `Missing: ${currentRow.archive_missing_requirements.join(", ")}`
            : "Cannot archive until all workflow tasks, misc tasks, and publish date pass.",
      };
    }

    applyRowsUpdate((prev) =>
      prev.filter((r) => r.id !== itemId && r.id !== resolvedId)
    );

    // Clear stale tracker snapshots across active/archive so archived rows never resurrect on reload
    removeSessionCache("tracker", true);
    const oppositeView = action === "archive" ? "archive" : "active";
    if (brandId && seriesConfig?.id) {
      removeSessionCache(getTrackerCacheKey(brandId, seriesConfig.id, oppositeView));
      const brandObj = brands.find((b) => b.id === brandId);
      if (brandObj) {
        removeSessionCache(
          getTrackerCacheKey(
            getBrandUrlSegment(brandObj),
            getSeriesUrlSegment(seriesConfig),
            oppositeView
          )
        );
      }
    }

    enqueueRowMutation(
      itemId,
      seriesConfig?.id,
      horizonMonths,
      currentView,
      brandId,
      async () => {
        const realId = resolveItemId(itemId);
        const res = await fetch("/api/tracker/archive", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content_item_id: realId,
            action,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return {
            ok: false,
            error:
              data.error ||
              (data.missing_requirements
                ? `Missing: ${data.missing_requirements.join(", ")}`
                : "Cannot archive item"),
          };
        }
        return { ok: true };
      }
    );

    return { success: true };
  };

  // Chained Brand -> Content Series selectors (supporting "All Brands" & "All Series")
  const resolvedActiveBrand =
    selectedBrandId && selectedBrandId !== "all"
      ? brands.find((b) => b.id === selectedBrandId || getBrandUrlSegment(b) === selectedBrandId) ||
        activeBrand
      : null;

  const seriesForActiveBrand = resolvedActiveBrand
    ? contentTypes.filter((t) => t.brand_id === resolvedActiveBrand.id)
    : contentTypes;

  const scopedSeriesConfigs = seriesForActiveBrand
    .map(
      (ct) =>
        allSeriesSnapshots[ct.id]?.[currentView]?.activeContentType ||
        allSeriesSnapshots[ct.id]?.active?.activeContentType ||
        (activeContentType?.id === ct.id ? activeContentType : null)
    )
    .filter(Boolean);

  const effectiveModalSeries =
    (modalSeriesId &&
      (allSeriesSnapshots[modalSeriesId]?.active?.activeContentType ||
        allSeriesSnapshots[modalSeriesId]?.[currentView]?.activeContentType)) ||
    (isUnifiedView ? scopedSeriesConfigs[0] : activeContentType) ||
    activeContentType;

  const effectiveCanInputIdeation = isUnifiedView
    ? canInputIdeation ||
      scopedSeriesConfigs.some(
        (s: any) => allSeriesSnapshots[s.id]?.[currentView]?.canInputIdeation
      )
    : canInputIdeation;

  const effectiveArchivePermVisible = isUnifiedView
    ? isCreator ||
      indexPermissions?.archive !== "none" ||
      scopedSeriesConfigs.some(
        (s: any) =>
          allSeriesSnapshots[s.id]?.active?.indexPermissions?.archive !== "none"
      )
    : isCreator || indexPermissions?.archive !== "none";

  const hasBoardContent = isUnifiedView
    ? scopedSeriesConfigs.length > 0 || matrixRows.length > 0
    : Boolean(activeContentType);

  const allSearchRows: MatrixRowItem[] = React.useMemo(() => {
    const out: MatrixRowItem[] = [];
    const seen = new Set<string>();
    const poolSeries = isUnifiedView
      ? seriesForActiveBrand
      : activeContentType
      ? [activeContentType]
      : [];
    for (const ct of poolSeries) {
      const entry = allSeriesSnapshots[ct.id];
      if (!entry) continue;
      for (const snap of [entry.active, entry.archive]) {
        if (!snap?.matrixRows) continue;
        for (const r of enrichSnapshotRows(snap.matrixRows, snap)) {
          if (!seen.has(r.id)) {
            seen.add(r.id);
            out.push(r);
          }
        }
      }
    }
    return out;
  }, [isUnifiedView, seriesForActiveBrand, activeContentType, allSeriesSnapshots]);

  const handleApplySavedViewScope = (
    brandScope?: string | null,
    seriesScope?: string | null,
    viewMode?: "active" | "archive"
  ) => {
    if (viewMode && viewMode !== currentView) {
      setCurrentView(viewMode);
    }
    if (brandScope === undefined && seriesScope === undefined) return;
    const targetB = brandScope || "all";
    const targetS = seriesScope || "all";

    if (targetB === selectedBrandId && targetS === selectedTypeId) return;

    const matchedB =
      targetB !== "all"
        ? brands.find((b) => b.id === targetB || getBrandUrlSegment(b) === targetB) || null
        : null;
    const bSeg = matchedB ? getBrandUrlSegment(matchedB) : "all";
    const matchedS =
      targetS !== "all"
        ? contentTypes.find((s) => s.id === targetS || getSeriesUrlSegment(s) === targetS) || null
        : null;
    const sSeg = matchedS ? getSeriesUrlSegment(matchedS) : "all";

    const nextUrl =
      bSeg === "all"
        ? "/tracker"
        : sSeg === "all"
        ? `/tracker/${bSeg}`
        : `/tracker/${bSeg}/${sSeg}`;
    if (typeof window !== "undefined") {
      window.history.pushState(null, "", nextUrl);
    }
    saveLastTrackerRoute(bSeg, sSeg);
    setRouteBrand(bSeg);
    setRouteSeries(sSeg);
  };

  const extraArchiveMatchesCount = React.useMemo(() => {
    const q = searchQuery.trim();
    if (!q || allSearchRows.length === 0) return 0;
    const currentIds = new Set(matrixRows.map((r) => r.id));
    return allSearchRows.filter(
      (r) => !currentIds.has(r.id) && matchesSearchQuery(r, q)
    ).length;
  }, [searchQuery, allSearchRows, matrixRows]);

  const filtersActive =
    hasActiveMatrixFilters(columnFilters) ||
    searchQuery.trim().length > 0 ||
    groupBy !== "none";

  const handleSaveCurrentView = () => {
    const clean = newViewName.trim();
    if (!clean) return;
    const newView: SavedTrackerView = {
      id: `view_${Date.now()}`,
      name: clean,
      brandScope: resolvedActiveBrand ? getBrandUrlSegment(resolvedActiveBrand) : "all",
      seriesScope: isUnifiedView
        ? "all"
        : activeContentType
        ? getSeriesUrlSegment(activeContentType)
        : "all",
      viewMode: currentView,
      groupBy,
      sortRules,
      columnFilters,
      searchQuery: searchQuery.trim() || undefined,
    };
    const next = [...savedViews, newView];
    setSavedViews(next);
    saveTrackerViews(next);
    setActiveSavedViewId(newView.id);
    setNewViewName("");
    setIsSaveViewOpen(false);
  };

  const handleApplySavedView = (view: SavedTrackerView) => {
    setActiveSavedViewId(view.id);
    setGroupBy(view.groupBy || "none");
    setSortRules(view.sortRules || []);
    setColumnFilters(view.columnFilters || EMPTY_MATRIX_FILTERS);
    setSearchQuery(view.searchQuery || "");
    handleApplySavedViewScope(view.brandScope, view.seriesScope, view.viewMode);
  };

  const requestDeleteSavedView = (e: React.MouseEvent, view: SavedTrackerView) => {
    e.stopPropagation();
    setPendingDeleteSavedView(view);
    setDeleteSavedViewStep(1);
  };

  const closeDeleteSavedViewModal = () => {
    setPendingDeleteSavedView(null);
    setDeleteSavedViewStep(1);
  };

  useEffect(() => {
    if (!pendingDeleteSavedView) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeDeleteSavedViewModal();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [pendingDeleteSavedView]);

  const confirmDeleteSavedView = () => {
    if (!pendingDeleteSavedView) return;
    const id = pendingDeleteSavedView.id;
    const next = savedViews.filter((v) => v.id !== id);
    setSavedViews(next);
    saveTrackerViews(next);
    if (activeSavedViewId === id) {
      setActiveSavedViewId(null);
    }
    closeDeleteSavedViewModal();
  };

  const resetAllViewsAndFilters = () => {
    setActiveSavedViewId(null);
    setColumnFilters(EMPTY_MATRIX_FILTERS);
    setGroupBy("none");
    setSortRules([]);
    setSearchQuery("");
    setIncludeArchiveInSearch(false);
    if (selectedBrandId !== "all" || selectedTypeId !== "all") {
      handleApplySavedViewScope("all", "all", currentView);
    }
  };

  return (
    <div className="min-h-[calc(100dvh-52px)] md:h-[calc(100dvh-65px)] flex flex-col w-full md:overflow-hidden pb-20 md:pb-0">
      {/* Consolidated Frosted Command Bar */}
      <div className="shrink-0 mx-2 sm:mx-4 mt-2 sm:mt-3 mb-1.5 sm:mb-2 px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-2xl glass-nav border border-border shadow-sm flex flex-col md:flex-row md:flex-wrap md:items-center md:justify-between gap-2 sm:gap-3 relative z-30">
        {/* Left on Desktop / Row 1 on Mobile: Tracker Title + All Videos + Saved Views + Save View + Group By */}
        <div className="flex items-center justify-between md:justify-start gap-2 sm:gap-2.5 min-w-0 w-full md:w-auto flex-wrap">
          <div className="flex items-center gap-2 shrink-0">
            <h1 className="font-bold text-base tracking-tight text-foreground">Tracker</h1>
            {isSwitchingSeries && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-muted text-muted-foreground">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>Syncing...</span>
              </span>
            )}
          </div>

          <div className="h-4 w-px bg-border hidden md:block shrink-0" />

          {/* Saved Views Strip & Group By Selector (in Header where Brand/Series dropdowns were) */}
          <div className="flex items-center gap-1.5 flex-wrap min-w-0 flex-1 md:flex-initial">
            <button
              type="button"
              onClick={resetAllViewsAndFilters}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold border transition-colors cursor-pointer ${
                activeSavedViewId === null && !filtersActive && sortRules.length === 0
                  ? "bg-primary text-primary-foreground border-primary shadow-2xs"
                  : "bg-background/60 text-muted-foreground border-border/70 hover:text-foreground"
              }`}
            >
              <Bookmark className="w-3 h-3" />
              <span>All Videos</span>
            </button>

            {savedViews.map((sv) => {
              const isActive = activeSavedViewId === sv.id;
              return (
                <div
                  key={sv.id}
                  onClick={() => handleApplySavedView(sv)}
                  className={`group inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold border transition-colors cursor-pointer ${
                    isActive
                      ? "bg-primary text-primary-foreground border-primary shadow-2xs"
                      : "bg-background/60 text-foreground border-border/70 hover:border-primary/40"
                  }`}
                >
                  <span className="max-w-[120px] truncate">{sv.name}</span>
                  <button
                    type="button"
                    onClick={(e) => requestDeleteSavedView(e, sv)}
                    className={`p-0.5 rounded-full transition-opacity cursor-pointer ${
                      isActive
                        ? "hover:bg-black/20 text-primary-foreground/85"
                        : "opacity-50 group-hover:opacity-100 hover:bg-muted text-muted-foreground"
                    }`}
                    title={`Delete saved view "${sv.name}"`}
                    aria-label={`Delete ${sv.name}`}
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              );
            })}

            <div className="relative">
              <button
                type="button"
                onClick={() => setIsSaveViewOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold glass-subtle border border-dashed border-border hover:border-primary/50 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                title="Save current filters, sorting, and grouping as a reusable view"
              >
                <BookmarkPlus className="w-3 h-3 text-primary" />
                <span>Save View</span>
              </button>

              {isSaveViewOpen && (
                <div className="absolute left-0 md:left-auto md:right-0 top-full mt-1.5 w-60 glass-floating rounded-2xl border border-border p-3 shadow-2xl z-50 space-y-2">
                  <div className="text-[11px] font-bold text-foreground">Save Current View</div>
                  <input
                    type="text"
                    autoFocus
                    value={newViewName}
                    onChange={(e) => setNewViewName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleSaveCurrentView();
                      } else if (e.key === "Escape") {
                        setIsSaveViewOpen(false);
                      }
                    }}
                    placeholder="e.g. Urgent Edits, YouTube Queue"
                    className="w-full h-8 px-2.5 text-xs rounded-xl glass-input"
                  />
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsSaveViewOpen(false)}
                      className="px-2 py-1 rounded-lg text-[10px] font-semibold text-muted-foreground hover:bg-muted cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!newViewName.trim()}
                      onClick={handleSaveCurrentView}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-semibold bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-40 cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Group By Selector */}
            <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-background/70 border border-border text-[11px] font-mono">
              <Layers className="w-3 h-3 text-primary shrink-0" />
              <span className="text-muted-foreground hidden sm:inline">Group:</span>
              <select
                value={groupBy}
                onChange={(e) => setGroupBy(e.target.value as GroupByKey)}
                aria-label="Group rows by"
                className="bg-transparent font-semibold text-foreground focus:outline-none cursor-pointer"
              >
                <option value="none" className="bg-popover text-popover-foreground">
                  Flat
                </option>
                <option value="series" className="bg-popover text-popover-foreground">
                  Series
                </option>
                <option value="brand" className="bg-popover text-popover-foreground">
                  Brand
                </option>
                <option value="stage" className="bg-popover text-popover-foreground">
                  Stage
                </option>
                <option value="month" className="bg-popover text-popover-foreground">
                  Month
                </option>
              </select>
            </div>

            {sortRules.length > 0 && (
              <button
                type="button"
                onClick={() => setSortRules([])}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-primary/15 text-primary border border-primary/30 text-[10px] font-mono font-semibold hover:bg-primary/25 transition-colors cursor-pointer"
                title="Reset all column sorts"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Sort ({sortRules.length})</span>
              </button>
            )}

            {filtersActive && (
              <button
                type="button"
                onClick={resetAllViewsAndFilters}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-muted hover:bg-muted/80 border border-border text-[10px] font-mono font-semibold text-foreground transition-colors cursor-pointer"
              >
                <X className="w-3 h-3" />
                <span>Clear</span>
              </button>
            )}
          </div>

          {/* Mobile-only Compact Active / Archive Toggle in Row 1 */}
          {effectiveArchivePermVisible && (
            <div className="flex md:hidden items-center p-0.5 rounded-xl glass-subtle text-[11px] font-mono gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setCurrentView("active")}
                className={`px-2 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                  currentView === "active"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground"
                }`}
              >
                Active
              </button>
              <button
                type="button"
                onClick={() => setCurrentView("archive")}
                className={`px-2 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                  currentView === "archive"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground"
                }`}
              >
                Archive
              </button>
            </div>
          )}
        </div>

        {/* Right Tools on Desktop / Row 2 on Mobile */}
        <div className="flex items-center gap-1.5 sm:gap-2 flex-nowrap overflow-x-auto no-scrollbar md:flex-wrap md:overflow-visible w-full md:w-auto">
          {/* Mobile-only Cards | Grid View Switcher */}
          <div className="flex md:hidden items-center p-0.5 rounded-xl glass-subtle text-[11px] font-mono gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setMobileViewMode("cards")}
              className={`px-2 py-1 rounded-lg font-semibold transition-all flex items-center gap-1 cursor-pointer ${
                mobileViewMode === "cards"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground"
              }`}
              aria-label="Mobile Cards View"
            >
              <LayoutGrid className="w-3 h-3" />
              <span>Cards</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileViewMode("grid")}
              className={`px-2 py-1 rounded-lg font-semibold transition-all flex items-center gap-1 cursor-pointer ${
                mobileViewMode === "grid"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground"
              }`}
              aria-label="Mobile Grid View"
            >
              <TableIcon className="w-3 h-3" />
              <span>Grid</span>
            </button>
          </div>

          {/* Compact Expand-on-Focus Search Bar (Placed directly Left of Calendar icon) */}
          <div className="flex items-center gap-1 shrink-0">
            <div
              className={`relative transition-all duration-200 ease-out ${
                isSearchFocused || searchQuery.trim().length > 0
                  ? "w-48 sm:w-64"
                  : "w-28 sm:w-36"
              }`}
            >
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onFocus={() => setIsSearchFocused(true)}
                onBlur={() => setIsSearchFocused(false)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search..."
                title="Search title, ID, series, remarks, action item (Ctrl+K or /)"
                className="w-full h-8 pl-7 pr-6 rounded-xl text-xs glass-input placeholder:text-muted-foreground/70"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setIncludeArchiveInSearch(false);
                  }}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-muted text-muted-foreground cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {searchQuery.trim().length > 0 && allSearchRows.length > 0 && (
              <button
                type="button"
                onClick={() => setIncludeArchiveInSearch((v) => !v)}
                className={`h-8 px-2 rounded-xl text-[10px] font-mono font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  includeArchiveInSearch
                    ? "bg-primary/20 text-primary border-primary/40"
                    : extraArchiveMatchesCount > 0
                    ? "bg-amber-500/15 text-amber-400 border-amber-500/35 hover:bg-amber-500/25"
                    : "glass-subtle text-muted-foreground border-border hover:text-foreground"
                }`}
                title="Toggle including Archive/Active matches in search results"
              >
                {includeArchiveInSearch
                  ? "+Archive On"
                  : extraArchiveMatchesCount > 0
                  ? `+${extraArchiveMatchesCount} ${currentView === "active" ? "Arch" : "Act"}`
                  : `+${currentView === "active" ? "Arch" : "Act"}`}
              </button>
            )}
          </div>

          {/* 6-Month Publish Calendar Icon Button */}
          <button
            type="button"
            onClick={() => {
              if (calendarMode === "closed") {
                setCalendarMode("docked");
              } else if (calendarMode === "minimized") {
                setCalendarMode("floating");
              } else {
                setCalendarMode("closed");
              }
            }}
            className={`p-2 rounded-xl transition-all duration-250 cursor-pointer flex items-center justify-center border shrink-0 ${
              calendarMode !== "closed"
                ? "bg-primary text-primary-foreground border-primary shadow-xs"
                : "glass-subtle text-muted-foreground hover:text-foreground"
            }`}
            title="Next 6 Months Publish Calendar"
            aria-label="Next 6 Months Publish Calendar"
          >
            <CalendarDays className="w-4 h-4" />
          </button>

          {/* Desktop View Mode Toggle: Active vs Archive */}
          {effectiveArchivePermVisible && (
            <div className="hidden md:flex items-center p-1 rounded-xl glass-subtle text-xs font-mono gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setCurrentView("active")}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all duration-250 flex items-center gap-1.5 cursor-pointer ${
                  currentView === "active"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <CheckCircle2 className="w-3 h-3" />
                <span>Active</span>
              </button>
              <button
                type="button"
                onClick={() => setCurrentView("archive")}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all duration-250 flex items-center gap-1.5 cursor-pointer ${
                  currentView === "archive"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <FolderArchive className="w-3 h-3" />
                <span>Archive</span>
              </button>
            </div>
          )}

          {/* Horizon Switcher (1M - 6M) */}
          <div className="flex items-center gap-0.5 p-1 rounded-xl glass-subtle text-xs font-mono shrink-0">
            <Calendar className="w-3 h-3 text-muted-foreground ml-1.5 mr-1" />
            {[1, 2, 3, 4, 5, 6].map((m) => (
              <button
                key={m}
                onClick={() => setHorizonMonths(m)}
                className={`px-2 py-0.5 rounded-lg text-[11px] transition-all duration-250 cursor-pointer ${
                  horizonMonths === m
                    ? "bg-primary text-primary-foreground font-bold shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {m}M
              </button>
            ))}
          </div>

          {/* Add Custom Placeholder Button */}
          {(isCreator || effectiveCanInputIdeation) && currentView === "active" && effectiveModalSeries && (
            <button
              type="button"
              onClick={() => {
                setAddPlaceholderDate(undefined);
                setModalSeriesId(effectiveModalSeries.id);
                setIsAddPlaceholderOpen(true);
              }}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold glass-subtle text-foreground hover:border-primary/40 flex items-center gap-1.5 transition-all duration-250 cursor-pointer shadow-xs shrink-0 whitespace-nowrap"
              title="Add a custom placeholder on a custom publish date"
            >
              <PlusCircle className="w-3.5 h-3.5 text-primary" />
              <span>+ Placeholder</span>
            </button>
          )}

          {/* Publish Dates Organizer Button */}
          {isCreator && currentView === "active" && effectiveModalSeries && (
            <button
              type="button"
              onClick={() => {
                setModalSeriesId(effectiveModalSeries.id);
                setIsOrganizerOpen(true);
              }}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold bg-primary/15 text-primary hover:bg-primary/25 border border-primary/25 flex items-center gap-1.5 transition-all duration-250 cursor-pointer shadow-xs shrink-0 whitespace-nowrap"
              title="Reorganize upcoming placeholders according to current cadence schedule"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Organize Dates</span>
            </button>
          )}

          {/* Live Syncing / Saved Pill */}
          {pendingMutationsCount > 0 ? (
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-mono font-semibold bg-amber-500/15 text-amber-500 border border-amber-500/30 shrink-0 whitespace-nowrap"
              title="Saving changes in order to cloud database"
            >
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>Syncing ({pendingMutationsCount})</span>
            </span>
          ) : showSavedBadge ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-mono font-semibold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 animate-in fade-in duration-150 shrink-0 whitespace-nowrap">
              <CheckCircle2 className="w-3 h-3" />
              <span>Saved</span>
            </span>
          ) : null}
        </div>

        {/* 6-Month Publish Calendar: Docked or Floating View */}
        {calendarMode !== "closed" && effectiveModalSeries && (
          <PublishCalendar
            contentTypeId={effectiveModalSeries.id}
            contentTypeName={effectiveModalSeries.name}
            mode={calendarMode}
            onModeChange={setCalendarMode}
            onSelectDate={(dateStr, item) => {
              if (!item) {
                setAddPlaceholderDate(dateStr);
                setModalSeriesId(effectiveModalSeries.id);
                setIsAddPlaceholderOpen(true);
              }
            }}
          />
        )}
      </div>

      {/* Background Sync Error Banner */}
      {syncError && (
        <div className="shrink-0 mx-2 sm:mx-4 mb-2 px-3 py-2 rounded-xl bg-destructive/15 border border-destructive/30 text-destructive text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{syncError}</span>
          </div>
          <button
            type="button"
            onClick={() => setSyncError(null)}
            className="p-1 rounded-lg hover:bg-destructive/15 cursor-pointer"
            title="Dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Board Body (Single Scroller) */}
      <main ref={mainRef} className="flex-1 min-h-0 overflow-x-auto md:overflow-auto w-full px-2 sm:px-4 pb-4 relative">
        {isSwitchingSeries && (
          <div className="sticky top-2 z-30 mx-auto w-fit mb-2 px-3.5 py-1.5 rounded-full glass-floating border border-primary/35 shadow-md flex items-center gap-2 text-xs font-mono text-foreground">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
            <span>Loading {isUnifiedView ? "all series" : activeContentType?.name || "series"}...</span>
          </div>
        )}
        {loading ? (
          <div className="h-full flex flex-col items-center justify-center gap-3 py-16 md:py-0">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
            <span className="font-mono text-xs text-muted-foreground">
              Calculating dual target dates and loading matrix...
            </span>
          </div>
        ) : hasBoardContent ? (
          <div className={`transition-opacity duration-150 ${isSwitchingSeries ? "opacity-45 pointer-events-none" : ""}`}>
            <MatrixTable
              rows={matrixRows}
              allSearchRows={allSearchRows}
              workflowTasks={activeContentType?.workflow_tasks || []}
              miscTasks={activeContentType?.misc_tasks || []}
              contentTypeId={activeContentType?.id || scopedSeriesConfigs[0]?.id || ""}
              seriesList={isUnifiedView ? scopedSeriesConfigs : activeContentType ? [activeContentType] : []}
              brandsList={brands}
              currentViewMode={currentView}
              searchQuery={searchQuery}
              includeArchiveInSearch={includeArchiveInSearch}
              groupBy={groupBy}
              sortRules={sortRules}
              onChangeSortRules={setSortRules}
              columnFilters={columnFilters}
              onChangeColumnFilters={setColumnFilters}
              mobileViewMode={mobileViewMode}
              isCreator={isCreator}
              canInputIdeation={canInputIdeation}
              canChangePublish={canChangePublish}
              indexPermissions={indexPermissions}
              onUpdateTitle={handleUpdateTitle}
              onSwapSlots={handleSwapSlots}
              onNudgeSlot={handleNudgeSlot}
              onMovePushDown={handleMovePushDown}
              onInsertOpenGap={handleInsertOpenGap}
              onCloseOpenGap={handleCloseOpenGap}
              onDemoteToIdeaBank={(row) => setDemotingRow(row)}
              onPickIdeaForSlot={(row) => setPickIdeaRow(row)}
              onUpdateContentId={handleUpdateContentId}
              onToggleActionItem={handleToggleActionItem}
              onAddActionItem={handleAddActionItem}
              onUpdateTaskStatus={handleUpdateTaskStatus}
              onUpdatePublishedUrl={handleUpdatePublishedUrl}
              onToggleMiscTask={handleToggleMiscTask}
              onArchiveItem={handleArchiveItem}
              onDeletePlaceholder={(row) => setDeletingRow(row)}
              onChangePublishDate={(row) => setChangingPublishDateRow(row)}
            />
          </div>
        ) : (
          <div className="h-full flex items-center justify-center text-xs text-muted-foreground px-4 text-center py-16 md:py-0">
            No active Content Series found{resolvedActiveBrand ? ` for ${resolvedActiveBrand.name}` : ""}. Please visit Settings to create a Content Series.
          </div>
        )}
      </main>

      {/* Floating Horizontal Scroller for Narrow Desktop/Tablet Screens */}
      {hScroll.hasOverflow && (
        <div className="hidden md:flex fixed bottom-3 left-1/2 -translate-x-1/2 z-40 items-center gap-2 px-3 py-1.5 rounded-full glass-floating border border-border shadow-xl w-[min(92vw,340px)]">
          <button
            type="button"
            onClick={() => mainRef.current?.scrollBy({ left: -200, behavior: "smooth" })}
            className="p-1 rounded-full hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0"
            aria-label="Scroll table left"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <input
            type="range"
            min={0}
            max={hScroll.max}
            value={Math.min(hScroll.left, hScroll.max)}
            onChange={(e) => {
              if (mainRef.current) {
                mainRef.current.scrollLeft = Number(e.target.value);
              }
            }}
            aria-label="Horizontal table scroller"
            className="flex-1 h-1.5 accent-primary cursor-pointer"
          />
          <button
            type="button"
            onClick={() => mainRef.current?.scrollBy({ left: 200, behavior: "smooth" })}
            className="p-1 rounded-full hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0"
            aria-label="Scroll table right"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Add Custom Placeholder Modal (with quick target Series switcher in Unified mode) */}
      {isAddPlaceholderOpen && effectiveModalSeries && (
        <>
          {isUnifiedView && scopedSeriesConfigs.length > 1 && (
            <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] glass-floating border border-border rounded-full px-3 py-1.5 flex items-center gap-2 shadow-xl text-xs font-mono">
              <span className="text-muted-foreground">Target Series:</span>
              <select
                value={effectiveModalSeries.id}
                onChange={(e) => setModalSeriesId(e.target.value)}
                className="bg-transparent font-semibold text-foreground focus:outline-none cursor-pointer"
              >
                {scopedSeriesConfigs.map((s: any) => (
                  <option key={s.id} value={s.id} className="bg-popover text-popover-foreground">
                    {s.name}
                    {s.brand?.name ? ` • ${s.brand.name}` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}
          <AddPlaceholderModal
            isOpen={isAddPlaceholderOpen}
            onClose={() => setIsAddPlaceholderOpen(false)}
            contentType={effectiveModalSeries}
            initialDate={addPlaceholderDate}
            existingRows={matrixRows.filter(
              (r) => (r.series_id || effectiveModalSeries.id) === effectiveModalSeries.id
            )}
            onPlaceholderAdded={() => {
              invalidateDashboardCache();
              fetchTrackerData(undefined, undefined, currentView, undefined, { silent: true });
            }}
          />
        </>
      )}

      {/* Delete Placeholder / Content Tiered Confirmation Modal */}
      {deletingRow && (
        <DeletePlaceholderModal
          isOpen={!!deletingRow}
          onClose={() => setDeletingRow(null)}
          row={deletingRow}
          contentTypeId={deletingRow.series_id || activeContentType?.id || ""}
          contentSeriesName={deletingRow.series_name || activeContentType?.name}
          brandName={deletingRow.brand_name || activeContentType?.brand?.name || resolvedActiveBrand?.name}
          brandColor={deletingRow.brand_color || activeContentType?.brand?.color || resolvedActiveBrand?.color}
          onDeleted={() => {
            const deletedId = deletingRow.id;
            const resolvedDeletedId = resolveItemId(deletedId);
            setDeletingRow(null);
            applyRowsUpdate((prev) =>
              prev.filter((r) => r.id !== deletedId && r.id !== resolvedDeletedId)
            );
            removeSessionCache("tracker", true);
            invalidateDashboardCache();
            fetchTrackerData(undefined, undefined, currentView, undefined, { silent: true });
          }}
        />
      )}

      {/* Change Publish Date Double Confirmation Modal */}
      {changingPublishDateRow && (
        <ChangePublishDateModal
          isOpen={!!changingPublishDateRow}
          onClose={() => setChangingPublishDateRow(null)}
          row={changingPublishDateRow}
          contentTypeId={changingPublishDateRow.series_id || activeContentType?.id || ""}
          contentSeriesName={changingPublishDateRow.series_name || activeContentType?.name}
          brandName={changingPublishDateRow.brand_name || activeContentType?.brand?.name || resolvedActiveBrand?.name}
          brandColor={changingPublishDateRow.brand_color || activeContentType?.brand?.color || resolvedActiveBrand?.color}
          onUpdated={() => {
            invalidateDashboardCache();
            setChangingPublishDateRow(null);
            fetchTrackerData(undefined, undefined, currentView, undefined, { silent: true });
          }}
        />
      )}

      {/* Publish Dates Organizer Modal (with quick target Series switcher in Unified mode) */}
      {isOrganizerOpen && effectiveModalSeries && (
        <>
          {isUnifiedView && scopedSeriesConfigs.length > 1 && (
            <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] glass-floating border border-border rounded-full px-3 py-1.5 flex items-center gap-2 shadow-xl text-xs font-mono">
              <span className="text-muted-foreground">Organizing Series:</span>
              <select
                value={effectiveModalSeries.id}
                onChange={(e) => setModalSeriesId(e.target.value)}
                className="bg-transparent font-semibold text-foreground focus:outline-none cursor-pointer"
              >
                {scopedSeriesConfigs.map((s: any) => (
                  <option key={s.id} value={s.id} className="bg-popover text-popover-foreground">
                    {s.name}
                    {s.brand?.name ? ` • ${s.brand.name}` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}
          <PublishDatesOrganizerModal
            isOpen={isOrganizerOpen}
            onClose={() => setIsOrganizerOpen(false)}
            contentType={effectiveModalSeries}
            onOrganized={() => {
              invalidateDashboardCache();
              fetchTrackerData(undefined, undefined, currentView, undefined, { silent: true });
            }}
          />
        </>
      )}

      {/* Send Back to Idea Bank Modal (Lossless default + optional Script/Drive delete) */}
      <DemoteToIdeaModal
        isOpen={Boolean(demotingRow)}
        row={demotingRow}
        onClose={() => setDemotingRow(null)}
        onDemoted={() => {
          setDemotingRow(null);
          removeSessionCache("tracker", true);
          invalidateDashboardCache();
          void fetchTrackerData(undefined, undefined, currentView, undefined, { silent: true });
        }}
      />

      {/* Inline Pick from Idea Bank for Open Slots */}
      <PickIdeaPopover
        isOpen={Boolean(pickIdeaRow)}
        slotRow={pickIdeaRow}
        contentTypeId={pickIdeaRow?.series_id || activeContentType?.id || ""}
        contentSeriesName={pickIdeaRow?.series_name || activeContentType?.name}
        onClose={() => setPickIdeaRow(null)}
        onPicked={() => {
          setPickIdeaRow(null);
          removeSessionCache("tracker", true);
          invalidateDashboardCache();
          void fetchTrackerData(undefined, undefined, currentView, undefined, { silent: true });
        }}
      />

      {/* Floating 7s Undo Toast after Reorder / Move & Push Down / Swap / Insert Open Gap */}
      {undoToast && (
        <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[90] px-4 py-2.5 rounded-2xl glass-floating border border-primary/45 shadow-2xl flex items-center gap-3 text-xs font-mono max-w-[92vw] animate-in fade-in slide-in-from-bottom-2 duration-150">
          <span className="text-foreground font-medium truncate">
            {undoToast.message}
          </span>
          <button
            type="button"
            disabled={isUndoing}
            onClick={() => void handleUndoReorder()}
            className="px-2.5 py-1 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 font-bold flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
          >
            {isUndoing ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <RotateCcw className="w-3 h-3" />
            )}
            <span>Undo</span>
          </button>
          <button
            type="button"
            onClick={() => setUndoToast(null)}
            className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
            aria-label="Dismiss toast"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Double Confirmation Modal before deleting a Preset Saved View */}
      {pendingDeleteSavedView && (
        <div
          className="fixed inset-0 z-[80] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={closeDeleteSavedViewModal}
        >
          <div
            className="w-full max-w-md glass-floating rounded-2xl border border-border shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-destructive/15 text-destructive border border-destructive/30">
                  {deleteSavedViewStep === 1 ? (
                    <AlertTriangle className="w-4 h-4" />
                  ) : (
                    <Trash2 className="w-4 h-4" />
                  )}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-foreground">
                    {deleteSavedViewStep === 1
                      ? "Delete Saved View?"
                      : "Final Confirmation Required"}
                  </h3>
                  <p className="text-[11px] font-mono text-muted-foreground">
                    Confirmation Step {deleteSavedViewStep} of 2
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeDeleteSavedViewModal}
                className="p-1 rounded-lg hover:bg-muted text-muted-foreground cursor-pointer"
                aria-label="Close confirmation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {deleteSavedViewStep === 1 ? (
              <div className="space-y-2.5 text-xs text-muted-foreground">
                <p>
                  You are about to remove the preset view{" "}
                  <strong className="text-foreground">
                    &ldquo;{pendingDeleteSavedView.name}&rdquo;
                  </strong>
                  .
                </p>
                <div className="p-3 rounded-xl bg-muted/50 border border-border/70 font-mono text-[11px] space-y-1">
                  <div>
                    <span className="text-muted-foreground">Tab: </span>
                    <span className="text-foreground capitalize">
                      {pendingDeleteSavedView.viewMode}
                    </span>
                    {pendingDeleteSavedView.groupBy && pendingDeleteSavedView.groupBy !== "none" && (
                      <>
                        <span className="text-muted-foreground"> • Group: </span>
                        <span className="text-foreground capitalize">
                          {pendingDeleteSavedView.groupBy}
                        </span>
                      </>
                    )}
                  </div>
                  {pendingDeleteSavedView.searchQuery && (
                    <div className="truncate">
                      <span className="text-muted-foreground">Search: </span>
                      <span className="text-foreground">
                        &ldquo;{pendingDeleteSavedView.searchQuery}&rdquo;
                      </span>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/30 text-xs space-y-1.5">
                <p className="font-semibold text-destructive">
                  Confirm permanent deletion of &ldquo;{pendingDeleteSavedView.name}&rdquo;
                </p>
                <p className="text-muted-foreground">
                  This removes the preset shortcut from your Saved Views bar. You will need to
                  reconfigure and save it again if you want it back.
                </p>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              {deleteSavedViewStep === 2 && (
                <button
                  type="button"
                  onClick={() => setDeleteSavedViewStep(1)}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold text-muted-foreground hover:bg-muted cursor-pointer"
                >
                  Back
                </button>
              )}
              <button
                type="button"
                onClick={closeDeleteSavedViewModal}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-border bg-background/70 hover:bg-muted text-foreground cursor-pointer"
              >
                Cancel
              </button>
              {deleteSavedViewStep === 1 ? (
                <button
                  type="button"
                  onClick={() => setDeleteSavedViewStep(2)}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-amber-500 text-black hover:bg-amber-400 cursor-pointer"
                >
                  Continue (1/2)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={confirmDeleteSavedView}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-destructive text-destructive-foreground hover:bg-destructive/90 cursor-pointer"
                >
                  Delete Preset (2/2)
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function IndexBoard({ brandParam = null, seriesParam = null }: IndexBoardProps) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center font-mono text-xs">
          Loading matrix board...
        </div>
      }
    >
      <IndexContent brandParam={brandParam} seriesParam={seriesParam} />
    </Suspense>
  );
}
