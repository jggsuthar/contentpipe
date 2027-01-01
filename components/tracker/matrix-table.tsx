"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  Circle,
  FileText,
  Video,
  ArrowLeftRight,
  ChevronUp,
  MoreHorizontal,
  ArrowUpDown,
  Lightbulb,
  ListTodo,
  Plus,
  Check,
  X,
  Loader2,
  Calendar,
  Lock,
  Archive,
  ArchiveRestore,
  ChevronDown,
  ChevronRight,
  CheckSquare,
  Square,
  AlertTriangle,
  Info,
  Trash2,
  ExternalLink,
  Edit3,
  Link2,
  Zap,
  Settings2,
} from "lucide-react";
import { CustomActionItem, TaskStatus } from "@/types/database";
import { resolveTaskColorHex } from "@/lib/task-colors";
import { SeriesIcon } from "@/components/series-icon";
import { ContentIdBadge } from "@/components/shared/content-id-badge";
import { MatrixColumnHeader } from "@/components/tracker/matrix-column-header";
import {
  UnifiedWorkflowTask,
  SortColumnKey,
  SortRule,
  GroupByKey,
  MatrixColumnFilters,
  EMPTY_MATRIX_FILTERS,
  buildUnifiedWorkflowColumns,
  getDeadlineTimingBucket,
  sortUnifiedRows,
  matchesSearchQuery,
  groupUnifiedRows,
} from "@/lib/unified-tracker";

export interface MatrixRowItem {
  id: string;
  is_placeholder: boolean;
  unique_content_id: string | null;
  title: string;
  ideation_date: string | null;
  publish_date: string;
  is_manual_publish_date?: boolean;
  cadence_match?: {
    matches: boolean;
    reason: string;
    expectedDaysStr?: string;
  };
  is_archived: boolean;
  remarks: string;
  published_url?: string | null;
  custom_action_items: CustomActionItem[];
  task_instances: {
    id: string;
    task_name: string;
    status: TaskStatus;
    target_date_worst_case?: string | null;
    target_date_team?: string | null;
    target_date_team_1st?: string | null;
    target_date_team_final?: string | null;
  }[];
  task_target_dates?: Record<
    string,
    {
      worst_case: string;
      team: string;
      team_1st: string;
      team_final: string;
    }
  >;
  misc_tasks_status: {
    task_name: string;
    is_done: boolean;
  }[];
  is_archive_eligible?: boolean;
  archive_missing_requirements?: string[];
  has_script: boolean;
  submission_count: number;
  series_id?: string;
  series_name?: string;
  series_icon?: string | null;
  brand_id?: string | null;
  brand_name?: string | null;
  brand_color?: string | null;
  series_config?: any;
  series_permissions?: {
    isCreator: boolean;
    canInputIdeation: boolean;
    canChangePublish: boolean;
    indexPermissions: any;
  };
}

export interface WorkflowTaskColumn {
  id: string;
  task_name: string;
  normalized_key?: string;
  sequence_order: number;
  n_days_offset: number;
  team_buffer_days: number;
  team_final_buffer_days: number;
  is_hidden: boolean;
  color?: string | null;
  update_mode?: "manual" | "automatic";
  automation_trigger?: "script_studio" | "drive_raw_footage" | "content_submission" | string | null;
  automation_role_id?: string | null;
  require_closure_link?: boolean;
  hasMixedOffsets?: boolean;
}

export interface MiscTaskColumn {
  id: string;
  task_name: string;
}

interface MatrixTableProps {
  rows: MatrixRowItem[];
  allSearchRows?: MatrixRowItem[];
  workflowTasks: WorkflowTaskColumn[];
  miscTasks?: MiscTaskColumn[];
  contentTypeId: string;
  seriesList?: any[];
  brandsList?: { id: string; name: string; color?: string | null }[];
  currentViewMode?: "active" | "archive";
  searchQuery?: string;
  includeArchiveInSearch?: boolean;
  groupBy?: GroupByKey;
  sortRules?: SortRule[];
  onChangeSortRules?: React.Dispatch<React.SetStateAction<SortRule[]>>;
  columnFilters?: MatrixColumnFilters;
  onChangeColumnFilters?: React.Dispatch<React.SetStateAction<MatrixColumnFilters>>;
  mobileViewMode?: "cards" | "grid";
  isCreator?: boolean;
  canInputIdeation?: boolean;
  canChangePublish?: boolean;
  indexPermissions?: any;
  onUpdateTitle: (row: MatrixRowItem, newTitle: string) => Promise<void>;
  onSwapSlots: (sourceRow: MatrixRowItem, targetRow: MatrixRowItem) => Promise<void>;
  onNudgeSlot?: (row: MatrixRowItem, direction: "up" | "down") => Promise<void>;
  onMovePushDown?: (sourceRow: MatrixRowItem, targetRow: MatrixRowItem) => Promise<void>;
  onInsertOpenGap?: (row: MatrixRowItem) => Promise<void>;
  onCloseOpenGap?: (row: MatrixRowItem) => Promise<void>;
  onDemoteToIdeaBank?: (row: MatrixRowItem) => void;
  onPickIdeaForSlot?: (row: MatrixRowItem) => void;
  onUpdateContentId?: (itemId: string, newId: string) => void;
  onToggleActionItem: (itemId: string, actionItemId: string) => Promise<void>;
  onAddActionItem: (itemId: string, text: string) => Promise<void>;
  onUpdateTaskStatus?: (
    itemId: string,
    taskName: string,
    status: TaskStatus,
    publishedUrl?: string
  ) => Promise<{ success: boolean; error?: string }>;
  onUpdatePublishedUrl?: (itemId: string, publishedUrl: string | null) => Promise<void>;
  onToggleMiscTask?: (itemId: string, taskName: string, isDone: boolean) => Promise<void>;
  onArchiveItem?: (itemId: string, action: "archive" | "unarchive") => Promise<{ success: boolean; error?: string }>;
  onDeletePlaceholder?: (row: MatrixRowItem) => void;
  onChangePublishDate?: (row: MatrixRowItem) => void;
}

export function MatrixTable({
  rows,
  allSearchRows,
  workflowTasks,
  miscTasks = [],
  contentTypeId,
  seriesList,
  brandsList = [],
  currentViewMode = "active",
  searchQuery = "",
  includeArchiveInSearch = false,
  groupBy = "none",
  sortRules: controlledSortRules,
  onChangeSortRules,
  columnFilters: controlledColumnFilters,
  onChangeColumnFilters,
  mobileViewMode = "cards",
  isCreator = true,
  canInputIdeation = true,
  canChangePublish = true,
  indexPermissions,
  onUpdateTitle,
  onSwapSlots,
  onNudgeSlot,
  onMovePushDown,
  onInsertOpenGap,
  onCloseOpenGap,
  onDemoteToIdeaBank,
  onPickIdeaForSlot,
  onUpdateContentId,
  onToggleActionItem,
  onAddActionItem,
  onUpdateTaskStatus,
  onUpdatePublishedUrl,
  onToggleMiscTask,
  onArchiveItem,
  onDeletePlaceholder,
  onChangePublishDate,
}: MatrixTableProps) {
  // Local edit states
  const [editingTitleRowId, setEditingTitleRowId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState("");
  const [savingRowId, setSavingRowId] = useState<string | null>(null);

  // Slot Reorder / Target-Picking & Portal Menu States
  const [slotPickMode, setSlotPickMode] = useState<{
    mode: "move_push_down" | "swap";
    sourceRow: MatrixRowItem;
  } | null>(null);
  const selectedForSwap = slotPickMode?.sourceRow ?? null;
  const [recentlySwappedIds, setRecentlySwappedIds] = useState<string[]>([]);
  const swapFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [slotMenu, setSlotMenu] = useState<{
    row: MatrixRowItem;
    top: number;
    left: number;
    openUpward: boolean;
  } | null>(null);

  useEffect(() => {
    if (!slotPickMode && !slotMenu) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSlotPickMode(null);
        setSlotMenu(null);
      }
    };
    const handleOutside = () => setSlotMenu(null);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("click", handleOutside);
    window.addEventListener("scroll", handleOutside, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("click", handleOutside);
      window.removeEventListener("scroll", handleOutside, true);
    };
  }, [slotPickMode, slotMenu]);

  useEffect(() => {
    return () => {
      if (swapFlashTimerRef.current) clearTimeout(swapFlashTimerRef.current);
    };
  }, []);

  // Action Items popover state
  const [activeActionItemRow, setActiveActionItemRow] = useState<MatrixRowItem | null>(null);
  const [newActionItemText, setNewActionItemText] = useState("");

  // Misc tasks popover state
  const [activeMiscRow, setActiveMiscRow] = useState<MatrixRowItem | null>(null);

  // Task status menu dropdown state: `${row.id}_${task_name}`
  const [activeStatusMenuKey, setActiveStatusMenuKey] = useState<string | null>(null);
  const [statusUpdatingKey, setStatusUpdatingKey] = useState<string | null>(null);

  // Mobile 1-Tap Stage Status Bottom Sheet state
  const [mobileStageSheet, setMobileStageSheet] = useState<{
    rowId: string;
    task: WorkflowTaskColumn;
  } | null>(null);

  // Validation / Error banner
  const [validationError, setValidationError] = useState<string | null>(null);

  // Confirm delete placeholder & Drive content state
  const [confirmDeleteRow, setConfirmDeleteRow] = useState<MatrixRowItem | null>(null);
  const [isDeletingDrive, setIsDeletingDrive] = useState(false);

  // Automation: Manual Override Double-Confirmation Modal state
  const [overrideConfirmModal, setOverrideConfirmModal] = useState<{
    row: MatrixRowItem;
    task: WorkflowTaskColumn;
    newStatus: TaskStatus;
    triggerName: string;
  } | null>(null);

  // Automation: Closure Link Required Modal state
  const [closureLinkModal, setClosureLinkModal] = useState<{
    row: MatrixRowItem;
    task: WorkflowTaskColumn;
    newStatus: TaskStatus;
  } | null>(null);
  const [closureUrlInput, setClosureUrlInput] = useState("");
  const [closureUrlError, setClosureUrlError] = useState<string | null>(null);

  // Content Link Editing Modal state
  const [editLinkModal, setEditLinkModal] = useState<{
    row: MatrixRowItem;
    url: string;
  } | null>(null);
  const [editUrlInput, setEditUrlInput] = useState("");
  const [isSavingUrl, setIsSavingUrl] = useState(false);

  // Sorting, column filtering & group collapse states (controlled by IndexBoard when provided)
  const [internalSortRules, setInternalSortRules] = useState<SortRule[]>([]);
  const [internalColumnFilters, setInternalColumnFilters] =
    useState<MatrixColumnFilters>(EMPTY_MATRIX_FILTERS);
  const [openFilterKey, setOpenFilterKey] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const sortRules = controlledSortRules ?? internalSortRules;
  const setSortRules = onChangeSortRules ?? setInternalSortRules;
  const columnFilters = controlledColumnFilters ?? internalColumnFilters;
  const setColumnFilters = onChangeColumnFilters ?? setInternalColumnFilters;

  const handleToggleSort = (key: SortColumnKey) => {
    setSortRules((prev) => {
      const idx = prev.findIndex((r) => r.key === key);
      if (idx === -1) {
        return [...prev, { key, direction: "asc" }];
      }
      if (prev[idx].direction === "asc") {
        return prev.map((r, i) => (i === idx ? { ...r, direction: "desc" } : r));
      }
      return prev.filter((_, i) => i !== idx);
    });
  };

  const titleAccess: "none" | "view" | "edit" = isCreator
    ? "edit"
    : (indexPermissions?.content_name || (canInputIdeation ? "edit" : "view"));

  const getRowTitleAccess = (row?: MatrixRowItem): "none" | "view" | "edit" => {
    const rp = row?.series_permissions;
    if (!rp) return titleAccess;
    if (rp.isCreator) return "edit";
    return rp.indexPermissions?.content_name || (rp.canInputIdeation ? "edit" : "view");
  };

  const getRowMiscTasks = (row?: MatrixRowItem): MiscTaskColumn[] => {
    return row?.series_config?.misc_tasks || miscTasks;
  };

  const getRowIsCreator = (row?: MatrixRowItem): boolean => {
    return row?.series_permissions ? row.series_permissions.isCreator : isCreator;
  };

  const getRowPermissions = (row?: MatrixRowItem): any => {
    return row?.series_permissions ? row.series_permissions.indexPermissions : indexPermissions;
  };

  const getRowCanChangePublish = (row?: MatrixRowItem): boolean => {
    return row?.series_permissions ? row.series_permissions.canChangePublish : canChangePublish;
  };

  const getRowShowWorstCaseDate = (row?: MatrixRowItem): boolean => {
    return getRowIsCreator(row) || getRowPermissions(row)?.task_target_date !== "none";
  };

  const showWorstCaseDate =
    isCreator || (indexPermissions?.task_target_date !== "none");

  const visibleWorkflowTasks: UnifiedWorkflowTask[] = useMemo(() => {
    if (seriesList && seriesList.length > 0) {
      return buildUnifiedWorkflowColumns(seriesList, isCreator, indexPermissions);
    }
    return workflowTasks
      .filter((t) => {
        if (t.is_hidden) return false;
        if (isCreator) return true;
        const perm = indexPermissions?.tasks?.[t.task_name.toLowerCase()];
        if (perm === "none") return false;
        return true;
      })
      .map((t) => ({
        ...t,
        normalized_key: t.task_name.trim().toLowerCase(),
        hasMixedOffsets: false,
      }));
  }, [seriesList, workflowTasks, isCreator, indexPermissions]);

  const getRowHasStage = (row: MatrixRowItem, taskKey: string): boolean => {
    const key = taskKey.trim().toLowerCase();
    const seriesTasks: any[] | undefined = row.series_config?.workflow_tasks;
    if (!seriesTasks || seriesTasks.length === 0) return true;
    const match = seriesTasks.find(
      (t: any) => !t.is_hidden && String(t.task_name || "").trim().toLowerCase() === key
    );
    if (!match) return false;
    const rowCreator = getRowIsCreator(row);
    if (rowCreator) return true;
    const perm = getRowPermissions(row)?.tasks?.[key];
    return perm !== "none";
  };

  const canEditTask = (taskName: string, row?: MatrixRowItem) => {
    const rowCreator = getRowIsCreator(row);
    if (rowCreator) return true;
    const rowPerms = getRowPermissions(row);
    const perm = rowPerms?.tasks?.[taskName.toLowerCase()];
    if (perm === "edit") return true;
    if (perm === "view" || perm === "none") return false;
    return taskName.toLowerCase() === "publish" ? getRowCanChangePublish(row) : true;
  };

  const startEditing = (row: MatrixRowItem) => {
    if (getRowTitleAccess(row) !== "edit") return;
    setEditingTitleRowId(row.id);
    setTitleDraft(row.title || "");
  };

  const commitTitle = async (row: MatrixRowItem) => {
    if (editingTitleRowId !== row.id) return;
    if (savingRowId === row.id) return;
    setEditingTitleRowId(null);
    const trimmed = titleDraft.trim();
    if (trimmed === (row.title || "").trim()) {
      return;
    }

    // If clearing an existing title, prompt user with confirmation to delete Drive content
    if (!trimmed && row.title) {
      setConfirmDeleteRow(row);
      return;
    }

    try {
      setSavingRowId(row.id);
      await onUpdateTitle(row, trimmed);
    } finally {
      setSavingRowId(null);
    }
  };

  const handleCancelDelete = () => {
    setConfirmDeleteRow(null);
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteRow) return;
    try {
      setIsDeletingDrive(true);
      await onUpdateTitle(confirmDeleteRow, "");
    } catch (err) {
      console.error("Error clearing placeholder and deleting Drive content:", err);
    } finally {
      setIsDeletingDrive(false);
      setConfirmDeleteRow(null);
    }
  };

  const isRowReorderLocked = (row: MatrixRowItem): { locked: boolean; reason: string; isPublished: boolean } => {
    if (row.is_archived) {
      return { locked: true, reason: "Archived items cannot be reordered", isPublished: false };
    }
    const pubIdx = visibleWorkflowTasks.findIndex(
      (t) => t.task_name.toLowerCase() === "publish"
    );
    let isPublished = false;
    if (pubIdx >= 0 && getRowHasStage(row, "publish")) {
      const { lastDoneIndex, lastDoneColorHex } = computeRowLastDone(row);
      const st = evaluateStageState(
        row,
        visibleWorkflowTasks[pubIdx],
        pubIdx,
        lastDoneIndex,
        lastDoneColorHex
      );
      isPublished = Boolean(st.isPublishDone);
    }
    if (isPublished) {
      return { locked: true, reason: "Published videos cannot be reordered", isPublished: true };
    }
    if (row.is_manual_publish_date) {
      return {
        locked: true,
        reason: "Manually-pinned date — change date or run Organize Dates to return to cadence",
        isPublished: false,
      };
    }
    return { locked: false, reason: "", isPublished: false };
  };

  const getSwapRowState = (row: MatrixRowItem) => {
    const isSelectedSwap = selectedForSwap?.id === row.id;
    const isSameSeries =
      !selectedForSwap?.series_id ||
      !row.series_id ||
      selectedForSwap.series_id === row.series_id;
    const isSameArchiveBucket =
      !selectedForSwap || Boolean(selectedForSwap.is_archived) === Boolean(row.is_archived);
    const lockInfo = isRowReorderLocked(row);
    const isBothEmptySlots =
      Boolean(selectedForSwap) &&
      !isSelectedSwap &&
      !selectedForSwap!.title &&
      !row.title &&
      selectedForSwap!.id.startsWith("placeholder_") &&
      row.id.startsWith("placeholder_");
    const isSwapIncompatible =
      Boolean(selectedForSwap) &&
      !isSelectedSwap &&
      (!isSameSeries || !isSameArchiveBucket || isBothEmptySlots || lockInfo.locked);
    const isSwapTargetCandidate =
      Boolean(selectedForSwap) && !isSelectedSwap && !isSwapIncompatible;
    const isRecentlySwapped = recentlySwappedIds.includes(row.id);

    return {
      isSelectedSwap,
      isSwapIncompatible,
      isSwapTargetCandidate,
      isRecentlySwapped,
      isLocked: lockInfo.locked,
      lockReason: lockInfo.reason,
      isPublished: lockInfo.isPublished,
    };
  };

  const handleOpenSlotMenu = (e: React.MouseEvent<HTMLButtonElement>, row: MatrixRowItem) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const menuHeight = 200;
    const openUpward = window.innerHeight - rect.bottom < menuHeight && rect.top > menuHeight;
    setSlotMenu((prev) =>
      prev?.row.id === row.id
        ? null
        : {
            row,
            top: openUpward ? rect.top - 6 : rect.bottom + 6,
            left: Math.max(8, Math.min(rect.left, window.innerWidth - 228)),
            openUpward,
          }
    );
  };

  const handleSlotPickTarget = (row: MatrixRowItem) => {
    if (!slotPickMode) return;
    const { mode, sourceRow } = slotPickMode;

    if (sourceRow.id === row.id) {
      setSlotPickMode(null);
      return;
    }

    if (
      sourceRow.series_id &&
      row.series_id &&
      sourceRow.series_id !== row.series_id
    ) {
      setValidationError(
        `Action is restricted to slots within the same Content Series (${sourceRow.series_name || "Selected"} vs ${row.series_name || "Target"}).`
      );
      setSlotPickMode(null);
      return;
    }

    if (Boolean(sourceRow.is_archived) !== Boolean(row.is_archived)) {
      setValidationError("Cannot reorder an active slot with an archived item.");
      setSlotPickMode(null);
      return;
    }

    const lockInfo = isRowReorderLocked(row);
    if (lockInfo.locked) {
      setValidationError(lockInfo.reason);
      setSlotPickMode(null);
      return;
    }

    setSlotPickMode(null);

    const srcDateKey = new Date(sourceRow.publish_date).toISOString().split("T")[0];
    const tgtDateKey = new Date(row.publish_date).toISOString().split("T")[0];
    const flashIds = [sourceRow.id, row.id];
    if (sourceRow.series_id) flashIds.push(`placeholder_${sourceRow.series_id}_${tgtDateKey}`);
    if (row.series_id) flashIds.push(`placeholder_${row.series_id}_${srcDateKey}`);

    setRecentlySwappedIds(flashIds);
    if (swapFlashTimerRef.current) clearTimeout(swapFlashTimerRef.current);
    swapFlashTimerRef.current = setTimeout(() => {
      setRecentlySwappedIds([]);
    }, 900);

    if (mode === "move_push_down" && onMovePushDown) {
      void onMovePushDown(sourceRow, row);
    } else {
      void onSwapSlots(sourceRow, row);
    }
  };

  const handleSwapClick = (row: MatrixRowItem) => {
    if (!slotPickMode) {
      const lockInfo = isRowReorderLocked(row);
      if (lockInfo.locked) {
        setValidationError(lockInfo.reason);
        return;
      }
      setValidationError(null);
      setSlotPickMode({ mode: "swap", sourceRow: row });
      return;
    }
    handleSlotPickTarget(row);
  };

  const handleCreateActionItem = async (row: MatrixRowItem) => {
    if (!newActionItemText.trim() || row.is_placeholder) return;
    await onAddActionItem(row.id, newActionItemText.trim());
    setNewActionItemText("");
  };

  const getTriggerLabel = (trigger?: string | null) => {
    if (trigger === "script_studio") return "Scripting Studio update";
    if (trigger === "drive_raw_footage") return "Content Upload in drive (Raw Footage)";
    if (trigger === "content_submission") return "Content Submission (Deliverable cuts)";
    return "Background Automation";
  };

  const isValidUrl = (urlStr: string) => {
    try {
      const u = new URL(urlStr.trim());
      return u.protocol === "http:" || u.protocol === "https:";
    } catch {
      return false;
    }
  };

  const handleTaskStatusChange = async (
    row: MatrixRowItem,
    taskName: string,
    newStatus: TaskStatus,
    publishedUrl?: string
  ) => {
    if (!onUpdateTaskStatus || row.is_placeholder) return;
    const key = `${row.id}_${taskName}`;
    setStatusUpdatingKey(key);
    setActiveStatusMenuKey(null);
    setValidationError(null);

    try {
      const res = await onUpdateTaskStatus(row.id, taskName, newStatus, publishedUrl);
      if (!res.success && res.error) {
        setValidationError(res.error);
      }
    } catch (err: any) {
      setValidationError(err.message || "Failed to update task status");
    } finally {
      setStatusUpdatingKey(null);
    }
  };

  const onInitiateTaskStatusChange = (
    row: MatrixRowItem,
    task: WorkflowTaskColumn,
    newStatus: TaskStatus
  ) => {
    setActiveStatusMenuKey(null);
    setValidationError(null);

    const isAutomated = task.update_mode === "automatic";

    // 1. Manual Override Double Confirmation (Automated tasks)
    if (isAutomated) {
      if (!isCreator) {
        setValidationError("This task is automated and its status can only be manually overridden by the Creator.");
        return;
      }

      setOverrideConfirmModal({
        row,
        task,
        newStatus,
        triggerName: getTriggerLabel(task.automation_trigger),
      });
      return;
    }

    // 2. Closure Link requirement for manual tasks marked as 'done'
    if (task.require_closure_link && newStatus === "done") {
      setClosureUrlInput(row.published_url || "");
      setClosureUrlError(null);
      setClosureLinkModal({
        row,
        task,
        newStatus,
      });
      return;
    }

    // 3. Normal Manual Status Change
    handleTaskStatusChange(row, task.task_name, newStatus);
  };

  const handleConfirmOverride = () => {
    if (!overrideConfirmModal) return;
    const { row, task, newStatus } = overrideConfirmModal;
    setOverrideConfirmModal(null);

    if (task.require_closure_link && newStatus === "done") {
      setClosureUrlInput(row.published_url || "");
      setClosureUrlError(null);
      setClosureLinkModal({ row, task, newStatus });
      return;
    }

    handleTaskStatusChange(row, task.task_name, newStatus);
  };

  const handleConfirmClosureLink = () => {
    if (!closureLinkModal) return;
    const trimmed = closureUrlInput.trim();
    if (!trimmed) {
      setClosureUrlError("A valid published content URL is required (e.g. YouTube video link).");
      return;
    }
    if (!isValidUrl(trimmed)) {
      setClosureUrlError("Please enter a valid URL beginning with http:// or https://");
      return;
    }

    const { row, task, newStatus } = closureLinkModal;
    setClosureLinkModal(null);
    handleTaskStatusChange(row, task.task_name, newStatus, trimmed);
  };

  const handleSaveEditedUrl = async () => {
    if (!editLinkModal) return;
    const trimmed = editUrlInput.trim();
    if (trimmed && !isValidUrl(trimmed)) {
      setValidationError("Please enter a valid URL beginning with http:// or https://");
      return;
    }
    try {
      setIsSavingUrl(true);
      if (onUpdatePublishedUrl) {
        await onUpdatePublishedUrl(editLinkModal.row.id, trimmed || null);
      } else {
        await fetch("/api/tracker/item", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ item_id: editLinkModal.row.id, published_url: trimmed || null }),
        });
      }
      setEditLinkModal(null);
    } catch (err: any) {
      setValidationError(err.message || "Failed to update content URL");
    } finally {
      setIsSavingUrl(false);
    }
  };

  const handleArchiveClick = async (row: MatrixRowItem, action: "archive" | "unarchive") => {
    if (!onArchiveItem || row.is_placeholder) return;
    setValidationError(null);
    try {
      const res = await onArchiveItem(row.id, action);
      if (!res.success && res.error) {
        setValidationError(res.error);
      }
    } catch (err: any) {
      setValidationError(err.message || "Failed to archive item");
    }
  };

  // Format date helper: "DDD D/M" (e.g. "Tue 1/12")
  const formatDateDisplay = (dateStr?: string | null) => {
    if (!dateStr) return "";
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return "";
    const weekday = d.toLocaleDateString("en-US", { weekday: "short" });
    return `${weekday} ${d.getDate()}/${d.getMonth() + 1}`;
  };

  // Urgency badge for unfinished tasks: Delay: {n}d (overdue) | Near (+7d -> 0d orange-to-red)
  const renderDeadlineUrgencyBadge = (targetIso?: string | null, status?: TaskStatus) => {
    if (!targetIso || status === "done") return null;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = new Date(targetIso);
    due.setHours(0, 0, 0, 0);
    const diffDays = Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

    if (diffDays < 0) {
      const delayDays = Math.abs(diffDays);
      return (
        <span
          className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[9px] font-mono font-bold bg-red-600 text-white border border-red-400/50 shadow-xs mt-0.5 whitespace-nowrap"
          title={`Overdue by ${delayDays} day${delayDays === 1 ? "" : "s"}`}
        >
          Delay: {delayDays}d
        </span>
      );
    }

    if (diffDays <= 7) {
      // Gradient interpolation: +7 days (orange) -> 0 days (red)
      const t = (7 - diffDays) / 7;
      const r = Math.round(249 + (239 - 249) * t);
      const g = Math.round(138 + (68 - 138) * t);
      const b = Math.round(22 + (68 - 22) * t);
      const endR = Math.round(234 + (210 - 234) * t);
      const endG = Math.round(88 + (38 - 88) * t);
      const endB = Math.round(12 + (38 - 12) * t);

      return (
        <span
          className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[9px] font-mono font-bold text-white border border-white/20 shadow-xs mt-0.5 whitespace-nowrap"
          style={{
            backgroundImage: `linear-gradient(135deg, rgb(${r}, ${g}, ${b}), rgb(${endR}, ${endG}, ${endB}))`,
          }}
          title={
            diffDays === 0
              ? "Due today"
              : `Due in ${diffDays} day${diffDays === 1 ? "" : "s"}`
          }
        >
          Near
        </span>
      );
    }

    return null;
  };

  // Shared workflow progress & stage evaluator (used by both Mobile Cards & Desktop Table)
  const computeRowLastDone = (row: MatrixRowItem) => {
    let lastDoneIndex = -1;
    let lastDoneColorHex: string | null = null;
    for (let i = visibleWorkflowTasks.length - 1; i >= 0; i--) {
      const t = visibleWorkflowTasks[i];
      const tKey = t.task_name.trim().toLowerCase();
      if (!getRowHasStage(row, tKey)) continue;

      let isDone = false;
      if (tKey === "ideation") {
        isDone = Boolean(row.title && row.unique_content_id);
      } else if (tKey === "publish") {
        const prev = visibleWorkflowTasks
          .slice(0, i)
          .filter((prior) => getRowHasStage(row, prior.task_name.trim().toLowerCase()));
        const allPriorDone = prev.every((prior) => {
          const pk = prior.task_name.trim().toLowerCase();
          if (pk === "ideation") return Boolean(row.title && row.unique_content_id);
          return (
            row.task_instances.find((inst) => inst.task_name.toLowerCase() === pk)?.status ===
            "done"
          );
        });
        const pDate = new Date(row.publish_date);
        pDate.setHours(0, 0, 0, 0);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const pubPassed = today.getTime() >= pDate.getTime();
        isDone = allPriorDone && pubPassed;
      } else {
        isDone =
          row.task_instances.find((inst) => inst.task_name.toLowerCase() === tKey)?.status ===
          "done";
      }
      if (isDone) {
        lastDoneIndex = i;
        lastDoneColorHex = resolveTaskColorHex(t.task_name, t.color);
        break;
      }
    }
    return { lastDoneIndex, lastDoneColorHex };
  };

  const evaluateStageState = (
    row: MatrixRowItem,
    task: WorkflowTaskColumn,
    colIndex: number,
    lastDoneIndex: number,
    lastDoneColorHex: string | null
  ) => {
    const taskKey = task.task_name.trim().toLowerCase();
    const hasStage = getRowHasStage(row, taskKey);
    const isIdeation = taskKey === "ideation";
    const isPublish = taskKey === "publish";
    const isCellColored = hasStage && lastDoneIndex !== -1 && colIndex <= lastDoneIndex;
    const cellBg = isCellColored ? (lastDoneColorHex || undefined) : undefined;

    const targetDates = row.task_target_dates?.[taskKey];
    const worstCaseStr = formatDateDisplay(targetDates?.worst_case);
    const teamStr = formatDateDisplay(targetDates?.team);

    const existingInstance = row.task_instances.find(
      (t) => t.task_name.toLowerCase() === taskKey
    );
    const isIdeationDone = Boolean(row.title && row.unique_content_id);

    let isPublishDone = false;
    let publishBlockedReason = "";
    if (isPublish && hasStage) {
      const previousTasks = visibleWorkflowTasks
        .slice(0, colIndex)
        .filter((prior) => getRowHasStage(row, prior.task_name.trim().toLowerCase()));
      let allPriorDone = true;
      const missingTasks: string[] = [];
      for (const prior of previousTasks) {
        const pk = prior.task_name.trim().toLowerCase();
        if (pk === "ideation") {
          if (!row.title || !row.unique_content_id) {
            allPriorDone = false;
            missingTasks.push("Ideation");
          }
        } else {
          const inst = row.task_instances.find((ti) => ti.task_name.toLowerCase() === pk);
          if (inst?.status !== "done") {
            allPriorDone = false;
            missingTasks.push(prior.task_name);
          }
        }
      }

      const pDate = new Date(row.publish_date);
      pDate.setHours(0, 0, 0, 0);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const publishDatePassed = today.getTime() >= pDate.getTime();

      isPublishDone = allPriorDone && publishDatePassed;

      if (!isPublishDone) {
        if (!allPriorDone && !publishDatePassed) {
          publishBlockedReason = `Waiting on: ${missingTasks.join(", ")} & Publish Date (${formatDateDisplay(row.publish_date)})`;
        } else if (!allPriorDone) {
          publishBlockedReason = `Waiting on: ${missingTasks.join(", ")}`;
        } else {
          publishBlockedReason = `All tasks complete! Awaiting Publish Date (${formatDateDisplay(row.publish_date)})`;
        }
      }
    }

    const taskStatus: TaskStatus = !hasStage
      ? "not_done"
      : isIdeation
      ? isIdeationDone
        ? "done"
        : "not_done"
      : isPublish
      ? isPublishDone
        ? "done"
        : "not_done"
      : existingInstance?.status || "not_done";

    const rowCreator = getRowIsCreator(row);
    const urgencyTargetIso = !hasStage
      ? undefined
      : isPublish
      ? targetDates?.worst_case || row.publish_date
      : rowCreator
      ? targetDates?.worst_case
      : targetDates?.team || targetDates?.worst_case;

    return {
      taskKey,
      hasStage,
      isIdeation,
      isPublish,
      isCellColored,
      cellBg,
      worstCaseStr,
      teamStr,
      isIdeationDone,
      isPublishDone,
      publishBlockedReason,
      taskStatus,
      urgencyTargetIso,
    };
  };

  const canRowArchive = (row: MatrixRowItem) => {
    if (!row.title || !row.is_archive_eligible) return false;
    const rowMisc = getRowMiscTasks(row);
    const allReqMiscDone = rowMisc.every((mt) =>
      (row.misc_tasks_status || []).some(
        (m) => m.task_name.toLowerCase() === mt.task_name.toLowerCase() && m.is_done
      )
    );
    if (!allReqMiscDone) return false;

    const { lastDoneIndex } = computeRowLastDone(row);
    let lastApplicableIndex = -1;
    for (let i = visibleWorkflowTasks.length - 1; i >= 0; i--) {
      if (getRowHasStage(row, visibleWorkflowTasks[i].task_name.trim().toLowerCase())) {
        lastApplicableIndex = i;
        break;
      }
    }
    return lastApplicableIndex === -1 || lastDoneIndex === lastApplicableIndex;
  };

  const getRowStageSortInfo = (row: MatrixRowItem, taskKey: string) => {
    const colIndex = visibleWorkflowTasks.findIndex(
      (t) => t.task_name.trim().toLowerCase() === taskKey
    );
    if (colIndex === -1 || !getRowHasStage(row, taskKey)) {
      return {
        hasStage: false,
        status: "not_done" as TaskStatus,
        urgencyTargetIso: null,
        isArchiveEligible: canRowArchive(row),
      };
    }
    const { lastDoneIndex, lastDoneColorHex } = computeRowLastDone(row);
    const st = evaluateStageState(
      row,
      visibleWorkflowTasks[colIndex],
      colIndex,
      lastDoneIndex,
      lastDoneColorHex
    );
    return {
      hasStage: st.hasStage,
      status: st.taskStatus,
      urgencyTargetIso: st.urgencyTargetIso || null,
      isArchiveEligible: canRowArchive(row),
    };
  };

  const availableSeriesOptions = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; icon?: string | null; brandName?: string | null; brandColor?: string | null }
    >();
    if (seriesList && seriesList.length > 0) {
      for (const s of seriesList) {
        const brandMatch = brandsList.find((b) => b.id === s.brand_id);
        map.set(s.id, {
          id: s.id,
          name: s.name,
          icon: s.icon ?? null,
          brandName: s.brand?.name || brandMatch?.name || null,
          brandColor: s.brand?.color || brandMatch?.color || null,
        });
      }
    }
    for (const r of rows) {
      const sid = r.series_id || contentTypeId;
      if (sid && !map.has(sid)) {
        map.set(sid, {
          id: sid,
          name: r.series_name || "Series",
          icon: r.series_icon ?? null,
          brandName: r.brand_name ?? null,
          brandColor: r.brand_color ?? null,
        });
      }
    }
    return Array.from(map.values());
  }, [seriesList, brandsList, rows, contentTypeId]);

  const getRowTimingSummary = (row: MatrixRowItem): { hasDelayed: boolean; hasNear: boolean } => {
    if (!row.title || row.is_archived) return { hasDelayed: false, hasNear: false };
    let hasDelayed = false;
    let hasNear = false;
    for (let i = 0; i < visibleWorkflowTasks.length; i++) {
      const tKey = visibleWorkflowTasks[i].task_name.trim().toLowerCase();
      if (!getRowHasStage(row, tKey)) continue;
      const info = getRowStageSortInfo(row, tKey);
      const bucket = getDeadlineTimingBucket(info.urgencyTargetIso, info.status);
      if (bucket === "delayed") {
        hasDelayed = true;
        break;
      }
      if (bucket === "near") {
        hasNear = true;
      }
    }
    return { hasDelayed, hasNear };
  };

  const getRowBottleneckStage = (row: MatrixRowItem): { key: string; label: string; color?: string | null } => {
    if (row.is_archived) {
      return { key: "__archived", label: "Archived", color: "#64748b" };
    }
    if (!row.title) {
      return { key: "__open_slot", label: "Open Slot", color: "#f59e0b" };
    }
    const { lastDoneIndex, lastDoneColorHex } = computeRowLastDone(row);
    for (let i = 0; i < visibleWorkflowTasks.length; i++) {
      const task = visibleWorkflowTasks[i];
      const taskKey = task.task_name.trim().toLowerCase();
      if (!getRowHasStage(row, taskKey)) continue;
      const st = evaluateStageState(row, task, i, lastDoneIndex, lastDoneColorHex);
      if (st.taskStatus !== "done") {
        return {
          key: taskKey,
          label: task.task_name,
          color: resolveTaskColorHex(task.task_name, task.color),
        };
      }
    }
    return { key: "__completed", label: "All Stages Done", color: "#10b981" };
  };

  const hasSearchText = searchQuery.trim().length > 0;

  const searchPoolRows = useMemo(() => {
    if (!allSearchRows || allSearchRows.length === 0 || !hasSearchText || !includeArchiveInSearch) {
      return rows;
    }
    const currentIds = new Set(rows.map((r) => r.id));
    const extras = allSearchRows.filter((r) => !currentIds.has(r.id));
    return [...rows, ...extras];
  }, [rows, allSearchRows, hasSearchText, includeArchiveInSearch]);

  const filteredRows = useMemo(() => {
    return searchPoolRows.filter((row) => {
      const isEmptySlot = !row.title;

      // 0. Instant Search query
      if (hasSearchText && !matchesSearchQuery(row, searchQuery)) {
        return false;
      }

      // 1. Series column filter
      if (columnFilters.seriesIds.length > 0) {
        const sid = row.series_id || contentTypeId;
        if (!columnFilters.seriesIds.includes(sid)) return false;
      }

      // 2. Slot type filter (Title column popover)
      if (columnFilters.slotType === "registered" && isEmptySlot) return false;
      if (columnFilters.slotType === "placeholders" && !isEmptySlot) return false;

      // 3. Per-stage status & timing filters
      for (const [stageKey, sf] of Object.entries(columnFilters.stageFilters)) {
        if (sf.statuses.length === 0 && sf.timings.length === 0) continue;
        const info = getRowStageSortInfo(row, stageKey);
        if (!info.hasStage) return false;
        if (sf.statuses.length > 0 && !sf.statuses.includes(info.status)) return false;
        if (sf.timings.length > 0) {
          const bucket = getDeadlineTimingBucket(info.urgencyTargetIso, info.status);
          if (!sf.timings.includes(bucket)) return false;
        }
      }

      // 4. Archive eligibility filter
      if (columnFilters.archiveFilter === "eligible" && !canRowArchive(row)) return false;
      if (
        columnFilters.archiveFilter === "locked" &&
        (isEmptySlot || canRowArchive(row) || row.is_archived)
      ) {
        return false;
      }

      return true;
    });
  }, [
    searchPoolRows,
    hasSearchText,
    searchQuery,
    columnFilters,
    contentTypeId,
    visibleWorkflowTasks,
  ]);

  const displayedRows = useMemo(() => {
    return sortUnifiedRows(filteredRows, sortRules, getRowStageSortInfo);
  }, [filteredRows, sortRules, visibleWorkflowTasks]);

  const groupedBuckets = useMemo(() => {
    return groupUnifiedRows(displayedRows, groupBy, getRowBottleneckStage);
  }, [displayedRows, groupBy, visibleWorkflowTasks]);

  // Per-series movable slot boundaries (sorted chronologically) for ▲ / ▼ arrows
  const movableBoundsById = useMemo(() => {
    const bySeries = new Map<string, MatrixRowItem[]>();
    for (const r of rows) {
      if (r.is_archived) continue;
      const lock = isRowReorderLocked(r);
      if (lock.locked) continue;
      const sid = r.series_id || contentTypeId;
      const list = bySeries.get(sid) || [];
      list.push(r);
      bySeries.set(sid, list);
    }
    const map = new Map<
      string,
      { canUp: boolean; canDown: boolean; hasAssignedBelow: boolean }
    >();
    for (const list of bySeries.values()) {
      list.sort(
        (a, b) =>
          new Date(a.publish_date).getTime() - new Date(b.publish_date).getTime()
      );
      let seenAssignedBelow = false;
      for (let idx = list.length - 1; idx >= 0; idx--) {
        const item = list[idx];
        const isAssigned = Boolean(item.title || item.unique_content_id);
        map.set(item.id, {
          canUp: idx > 0,
          canDown: idx < list.length - 1,
          hasAssignedBelow: seenAssignedBelow,
        });
        if (isAssigned) {
          seenAssignedBelow = true;
        }
      }
    }
    return map;
  }, [rows, contentTypeId, visibleWorkflowTasks]);

  const toggleSeriesFilter = (seriesId: string) => {
    setColumnFilters((prev) => {
      const exists = prev.seriesIds.includes(seriesId);
      return {
        ...prev,
        seriesIds: exists
          ? prev.seriesIds.filter((id) => id !== seriesId)
          : [...prev.seriesIds, seriesId],
      };
    });
  };

  const toggleStageFilterOption = (
    stageKey: string,
    kind: "statuses" | "timings",
    value: TaskStatus | "delayed" | "near" | "on_track"
  ) => {
    setColumnFilters((prev) => {
      const curr = prev.stageFilters[stageKey] || { statuses: [], timings: [] };
      if (kind === "statuses") {
        const v = value as TaskStatus;
        const nextStatuses = curr.statuses.includes(v)
          ? curr.statuses.filter((s) => s !== v)
          : [...curr.statuses, v];
        return {
          ...prev,
          stageFilters: {
            ...prev.stageFilters,
            [stageKey]: { ...curr, statuses: nextStatuses },
          },
        };
      }
      const tv = value as "delayed" | "near" | "on_track";
      const nextTimings = curr.timings.includes(tv)
        ? curr.timings.filter((s) => s !== tv)
        : [...curr.timings, tv];
      return {
        ...prev,
        stageFilters: {
          ...prev.stageFilters,
          [stageKey]: { ...curr, timings: nextTimings },
        },
      };
    });
  };

  const renderSeriesFilterPopover = () => (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          Filter Series
        </span>
        {columnFilters.seriesIds.length > 0 && (
          <button
            type="button"
            onClick={() => setColumnFilters((p) => ({ ...p, seriesIds: [] }))}
            className="text-[10px] font-semibold text-primary hover:underline cursor-pointer"
          >
            Reset
          </button>
        )}
      </div>
      <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
        {availableSeriesOptions.map((s) => {
          const checked = columnFilters.seriesIds.includes(s.id);
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => toggleSeriesFilter(s.id)}
              className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs text-left transition-colors cursor-pointer ${
                checked ? "bg-primary/15 text-foreground font-semibold" : "hover:bg-muted/60"
              }`}
            >
              {checked ? (
                <CheckSquare className="w-3.5 h-3.5 text-primary shrink-0" />
              ) : (
                <Square className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              )}
              <SeriesIcon icon={s.icon} brandColor={s.brandColor} className="w-3.5 h-3.5 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="truncate leading-tight">{s.name}</div>
                {s.brandName && (
                  <div className="text-[10px] text-muted-foreground truncate">{s.brandName}</div>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderTitleFilterPopover = () => (
    <div className="space-y-2">
      <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
        Slot Type
      </span>
      <div className="space-y-1">
        {(
          [
            { key: "all", label: "All Rows" },
            { key: "registered", label: "Registered Videos Only" },
            { key: "placeholders", label: "Open Slots Only" },
          ] as const
        ).map((opt) => (
          <button
            key={opt.key}
            type="button"
            onClick={() => {
              setColumnFilters((p) => ({ ...p, slotType: opt.key }));
              setOpenFilterKey(null);
            }}
            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
              columnFilters.slotType === opt.key
                ? "bg-primary/15 text-primary font-semibold"
                : "hover:bg-muted/60 text-foreground"
            }`}
          >
            <span>{opt.label}</span>
            {columnFilters.slotType === opt.key && <Check className="w-3.5 h-3.5" />}
          </button>
        ))}
      </div>
    </div>
  );

  const renderStageFilterPopover = (taskKey: string, taskName: string) => {
    const sf = columnFilters.stageFilters[taskKey] || { statuses: [], timings: [] };
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground truncate">
            {taskName} Filter
          </span>
          {(sf.statuses.length > 0 || sf.timings.length > 0) && (
            <button
              type="button"
              onClick={() =>
                setColumnFilters((p) => {
                  const next = { ...p.stageFilters };
                  delete next[taskKey];
                  return { ...p, stageFilters: next };
                })
              }
              className="text-[10px] font-semibold text-primary hover:underline cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>

        <div className="space-y-1">
          <span className="text-[10px] font-mono uppercase text-muted-foreground">Status</span>
          <div className="grid grid-cols-2 gap-1">
            {(
              [
                { value: "not_done", label: "Pending" },
                { value: "under_review", label: "Review" },
                { value: "revision_needed", label: "Revision" },
                { value: "done", label: "Done" },
              ] as const
            ).map((opt) => {
              const active = sf.statuses.includes(opt.value);
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => toggleStageFilterOption(taskKey, "statuses", opt.value)}
                  className={`px-2 py-1 rounded-lg text-[11px] border text-left flex items-center gap-1.5 cursor-pointer transition-colors ${
                    active
                      ? "bg-primary/15 border-primary/40 text-primary font-semibold"
                      : "border-border/60 hover:bg-muted/60"
                  }`}
                >
                  {active ? <CheckSquare className="w-3 h-3 shrink-0" /> : <Square className="w-3 h-3 shrink-0 opacity-60" />}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1">
          <span className="text-[10px] font-mono uppercase text-muted-foreground">Deadline</span>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { value: "delayed", label: "Delayed" },
                { value: "near", label: "Near" },
                { value: "on_track", label: "On Track" },
              ] as const
            ).map((opt) => {
              const active = sf.timings.includes(opt.value);
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => toggleStageFilterOption(taskKey, "timings", opt.value)}
                  className={`px-1.5 py-1 rounded-lg text-[10px] border text-center cursor-pointer transition-colors ${
                    active
                      ? "bg-primary/15 border-primary/40 text-primary font-semibold"
                      : "border-border/60 hover:bg-muted/60"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  const renderArchiveFilterPopover = () => (
    <div className="space-y-2">
      <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
        Archive Status
      </span>
      <div className="space-y-1">
        {(
          [
            { key: "all", label: "All" },
            { key: "eligible", label: "Ready to Archive" },
            { key: "locked", label: "Locked / In Progress" },
          ] as const
        ).map((opt) => (
          <button
            key={opt.key}
            type="button"
            onClick={() => {
              setColumnFilters((p) => ({ ...p, archiveFilter: opt.key }));
              setOpenFilterKey(null);
            }}
            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
              columnFilters.archiveFilter === opt.key
                ? "bg-primary/15 text-primary font-semibold"
                : "hover:bg-muted/60 text-foreground"
            }`}
          >
            <span>{opt.label}</span>
            {columnFilters.archiveFilter === opt.key && <Check className="w-3.5 h-3.5" />}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="w-full card-theme rounded-2xl">
      {/* Desktop Target-Picking Banner (Swap or Move & Push Down) */}
      {slotPickMode && (
        <div className="hidden md:flex sticky top-0 z-30 bg-primary/15 border-b border-primary/35 px-4 py-2 items-center justify-between text-xs font-mono backdrop-blur-xs">
          <div className="flex items-center gap-2">
            {slotPickMode.mode === "move_push_down" ? (
              <ArrowUpDown className="w-3.5 h-3.5 text-primary animate-pulse" />
            ) : (
              <ArrowLeftRight className="w-3.5 h-3.5 text-primary animate-pulse" />
            )}
            <span>
              {slotPickMode.mode === "move_push_down"
                ? "Move & Push Down: "
                : "Swapping "}
              <strong className="text-primary">
                {slotPickMode.sourceRow.title ||
                  slotPickMode.sourceRow.unique_content_id ||
                  "Open Slot"}
              </strong>
              {slotPickMode.sourceRow.series_name
                ? ` (${slotPickMode.sourceRow.series_name})`
                : ""}{" "}
              — click a highlighted target slot{" "}
              {slotPickMode.mode === "move_push_down"
                ? "to insert & ripple others down"
                : "to swap"}
              , or press Esc
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSlotPickMode(null)}
            className="px-2.5 py-0.5 rounded-lg bg-background/80 border border-border text-[11px] font-semibold hover:bg-muted cursor-pointer"
          >
            Cancel (Esc)
          </button>
        </div>
      )}

      {/* Sequential Dependency or Action Error Banner */}
      {validationError && (
        <div className="sticky top-0 z-30 bg-destructive/15 border-b border-destructive/30 px-4 py-2.5 flex items-center justify-between text-xs text-destructive backdrop-blur-xs">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span className="font-semibold">{validationError}</span>
          </div>
          <button
            onClick={() => setValidationError(null)}
            className="p-1 hover:bg-destructive/20 rounded cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Mobile Card Register View (default on < md when mobileViewMode === "cards") */}
      {mobileViewMode === "cards" && (
        <div className="md:hidden p-2 space-y-2.5">
          {slotPickMode && (
            <div className="sticky top-2 z-20 px-3 py-2 rounded-xl bg-primary/15 border border-primary/40 backdrop-blur-md flex items-center justify-between gap-2 text-xs">
              <span className="font-mono font-semibold text-foreground truncate">
                {slotPickMode.mode === "move_push_down" ? "Moving" : "Swapping"}{" "}
                <strong className="text-primary">
                  {slotPickMode.sourceRow.unique_content_id || "Open Slot"}
                </strong>{" "}
                — tap target slot
              </span>
              <button
                type="button"
                onClick={() => setSlotPickMode(null)}
                className="px-2 py-1 rounded-lg bg-background/80 border border-border text-[11px] font-semibold shrink-0 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}

          {(() => {
            const renderMobileCard = (row: MatrixRowItem) => {
            const isEmptyPlaceholder = !row.title;
            const {
              isSelectedSwap,
              isSwapIncompatible,
              isSwapTargetCandidate,
              isRecentlySwapped,
            } = getSwapRowState(row);
            const isEditing = editingTitleRowId === row.id;
            const isSaving = savingRowId === row.id;
            const rowTitleAccess = getRowTitleAccess(row);
            const rowCreator = getRowIsCreator(row);
            const rowPerms = getRowPermissions(row);
            const rowCanChangePublish = getRowCanChangePublish(row);
            const rowShowWorstCase = getRowShowWorstCaseDate(row);
            const rowMisc = getRowMiscTasks(row);
            const openActionsCount = row.custom_action_items.filter((ai) => !ai.is_closed).length;
            const miscCompletedCount = (row.misc_tasks_status || []).filter((m) => m.is_done).length;
            const miscTotalCount = rowMisc.length;
            const allMiscDone = miscTotalCount > 0 && miscCompletedCount === miscTotalCount;
            const { lastDoneIndex, lastDoneColorHex } = computeRowLastDone(row);

            const publishColIdx = visibleWorkflowTasks.findIndex(
              (t) => t.task_name.toLowerCase() === "publish"
            );
            const publishState =
              publishColIdx >= 0 && getRowHasStage(row, "publish")
                ? evaluateStageState(
                    row,
                    visibleWorkflowTasks[publishColIdx],
                    publishColIdx,
                    lastDoneIndex,
                    lastDoneColorHex
                  )
                : null;
            const isPublishDone = Boolean(publishState?.isPublishDone);
            const canShowArchive = canRowArchive(row);
            const canEditPublishDate =
              (rowCreator || rowCanChangePublish) && !isPublishDone && Boolean(onChangePublishDate);

            const isManual = Boolean(row.is_manual_publish_date);
            const isCadenceMatch = row.cadence_match?.matches ?? true;

            return (
              <div
                key={row.id}
                className={`p-3.5 rounded-2xl glass-subtle border space-y-2.5 transition-all duration-300 ${
                  isSelectedSwap
                    ? "border-primary ring-2 ring-primary/35 bg-primary/5"
                    : isRecentlySwapped
                    ? "border-emerald-400/70 ring-2 ring-emerald-400/35 bg-emerald-500/10"
                    : isSwapIncompatible
                    ? "border-border/50 opacity-45"
                    : isEmptyPlaceholder
                    ? "border-dashed border-border/80 opacity-90"
                    : "border-border/80"
                }`}
              >
                {/* Card Header: Series Icon + Content ID + Publish Date Pill + Quick Actions */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                    {row.series_icon && (
                      <span
                        className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-muted/60 border border-border/60 shrink-0"
                        title={
                          row.series_name
                            ? `${row.brand_name ? `${row.brand_name} • ` : ""}${row.series_name}`
                            : undefined
                        }
                      >
                        <SeriesIcon
                          icon={row.series_icon}
                          brandColor={row.brand_color}
                          className="w-3.5 h-3.5"
                        />
                      </span>
                    )}
                    {row.unique_content_id ? (
                      <ContentIdBadge
                        contentId={row.unique_content_id}
                        itemId={row.id}
                        itemTitle={row.title}
                        canEdit={rowCreator && !isEmptyPlaceholder}
                        size="xs"
                        className="shrink-0 rounded-full"
                        onIdUpdated={(newId) => onUpdateContentId?.(row.id, newId)}
                      />
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border border-dashed border-amber-500/50 text-amber-400 bg-amber-500/10 shrink-0">
                        Open Slot
                      </span>
                    )}
                    {row.is_archived && currentViewMode === "active" && (
                      <span className="px-1.5 py-0.5 rounded-full text-[9px] font-mono font-semibold bg-muted text-muted-foreground border border-border shrink-0">
                        Archived
                      </span>
                    )}

                    {/* Publish Date Pill */}
                    {canEditPublishDate ? (
                      <button
                        type="button"
                        onClick={() => onChangePublishDate && onChangePublishDate(row)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-muted/70 hover:bg-muted text-foreground border border-border cursor-pointer shrink-0"
                        title="Tap to change publish date"
                      >
                        <Calendar className="w-2.5 h-2.5 text-primary" />
                        <span>{formatDateDisplay(row.publish_date)}</span>
                        {isManual ? (
                          <Settings2 className="w-2.5 h-2.5 text-sky-400" />
                        ) : isCadenceMatch ? (
                          <CheckCircle2 className="w-2.5 h-2.5 text-emerald-400" />
                        ) : (
                          <AlertTriangle className="w-2.5 h-2.5 text-amber-400" />
                        )}
                        <Edit3 className="w-2.5 h-2.5 opacity-60" />
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold glass-subtle text-muted-foreground border border-border/60 shrink-0">
                        <Calendar className="w-2.5 h-2.5" />
                        <span>{formatDateDisplay(row.publish_date)}</span>
                        {isManual ? (
                          <Settings2 className="w-2.5 h-2.5 text-sky-400" />
                        ) : isCadenceMatch ? (
                          <CheckCircle2 className="w-2.5 h-2.5 text-emerald-400" />
                        ) : (
                          <AlertTriangle className="w-2.5 h-2.5 text-amber-400" />
                        )}
                      </span>
                    )}
                  </div>

                  {/* Right Quick Icons: ▲/▼ Nudge, ⋯ Slot Menu, Archive/Restore, Delete */}
                  <div className="flex items-center gap-0.5 shrink-0">
                    {slotPickMode ? (
                      <button
                        type="button"
                        disabled={isSwapIncompatible}
                        onClick={() => handleSlotPickTarget(row)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold transition-all ${
                          isSwapIncompatible
                            ? "opacity-25 cursor-not-allowed text-muted-foreground"
                            : isSelectedSwap
                            ? "bg-primary text-primary-foreground cursor-pointer"
                            : "bg-primary/15 text-primary border border-primary/40 hover:bg-primary hover:text-primary-foreground cursor-pointer"
                        }`}
                      >
                        {isSelectedSwap
                          ? "Cancel"
                          : slotPickMode.mode === "move_push_down"
                          ? "Insert Here"
                          : "Swap Here"}
                      </button>
                    ) : (
                      <>
                        {(() => {
                          const lock = isRowReorderLocked(row);
                          const bounds = movableBoundsById.get(row.id) || {
                            canUp: false,
                            canDown: false,
                          };
                          const disabledBase = lock.locked || isEmptyPlaceholder;
                          return (
                            <>
                              {onNudgeSlot && !row.is_archived && (
                                <>
                                  <button
                                    type="button"
                                    disabled={disabledBase || !bounds.canUp}
                                    onClick={() => void onNudgeSlot(row, "up")}
                                    className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/70 disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
                                    title={disabledBase ? lock.reason || "Empty slot" : "Move up 1 cadence slot"}
                                    aria-label="Move up 1 slot"
                                  >
                                    <ChevronUp className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={disabledBase || !bounds.canDown}
                                    onClick={() => void onNudgeSlot(row, "down")}
                                    className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/70 disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
                                    title={disabledBase ? lock.reason || "Empty slot" : "Move down 1 cadence slot"}
                                    aria-label="Move down 1 slot"
                                  >
                                    <ChevronDown className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={(e) => handleOpenSlotMenu(e, row)}
                                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/70 cursor-pointer"
                                aria-label="Slot actions menu"
                                title="More slot actions"
                              >
                                <MoreHorizontal className="w-3.5 h-3.5" />
                              </button>
                            </>
                          );
                        })()}
                      </>
                    )}

                    {row.is_archived ? (
                      (rowCreator || rowPerms?.archive === "edit") && (
                        <button
                          type="button"
                          onClick={() => handleArchiveClick(row, "unarchive")}
                          className="p-1.5 rounded-lg text-primary hover:bg-primary/15 transition-colors cursor-pointer"
                          aria-label="Restore from archive"
                          title="Restore to active tracker"
                        >
                          <ArchiveRestore className="w-3.5 h-3.5" />
                        </button>
                      )
                    ) : (
                      canShowArchive &&
                      (rowCreator || rowPerms?.archive === "edit") && (
                        <button
                          type="button"
                          onClick={() => handleArchiveClick(row, "archive")}
                          className="px-2 py-1 rounded-lg bg-primary text-primary-foreground text-[10px] font-mono font-bold flex items-center gap-1 cursor-pointer shadow-xs"
                          title="Move to Archive"
                        >
                          <Archive className="w-3 h-3" />
                          <span>Archive</span>
                        </button>
                      )
                    )}

                    {(rowCreator || rowTitleAccess === "edit") && onDeletePlaceholder && (
                      <button
                        type="button"
                        onClick={() => onDeletePlaceholder(row)}
                        className="p-1.5 rounded-lg text-muted-foreground/70 hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                        aria-label="Delete slot"
                        title="Delete placeholder / content"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Title Row */}
                <div>
                  {rowTitleAccess === "none" ? (
                    <div className="py-1 text-muted-foreground/40 font-mono italic text-xs select-none">
                      ••••••••
                    </div>
                  ) : isEditing ? (
                    <input
                      type="text"
                      autoFocus
                      value={titleDraft}
                      onChange={(e) => setTitleDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") commitTitle(row);
                        if (e.key === "Escape") setEditingTitleRowId(null);
                      }}
                      onBlur={() => commitTitle(row)}
                      placeholder="Type title to claim ID & mark Ideation Done..."
                      className="w-full h-10 px-3 text-base sm:text-xs rounded-xl glass-input"
                    />
                  ) : (
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        disabled={rowTitleAccess !== "edit"}
                        onClick={() => rowTitleAccess === "edit" && startEditing(row)}
                        className={`w-full text-left flex items-center justify-between gap-2 rounded-xl transition-colors ${
                          rowTitleAccess !== "edit"
                            ? "cursor-default text-sm font-semibold text-foreground"
                            : isEmptyPlaceholder
                            ? "px-2.5 py-2 border border-dashed border-border/80 text-xs text-muted-foreground hover:border-primary/50 cursor-text"
                            : "text-sm font-semibold text-foreground hover:text-primary cursor-text"
                        }`}
                      >
                        <span className="line-clamp-2 leading-snug">
                          {row.title || (rowTitleAccess === "edit" ? "Tap to register video title..." : "Open placeholder slot")}
                        </span>
                        {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin text-primary shrink-0" />}
                      </button>

                      {/* Content Link Badge / Trigger */}
                      {row.published_url ? (
                        <div className="flex items-center gap-1.5">
                          <a
                            href={row.published_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                          >
                            <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                            <span>Content Link</span>
                          </a>
                          {rowCreator && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditUrlInput(row.published_url || "");
                                setEditLinkModal({ row, url: row.published_url || "" });
                              }}
                              className="p-1 rounded text-muted-foreground hover:text-foreground cursor-pointer"
                              aria-label="Edit content link"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ) : (
                        row.title &&
                        rowCreator && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditUrlInput("");
                              setEditLinkModal({ row, url: "" });
                            }}
                            className="inline-flex items-center gap-1 text-[10px] text-muted-foreground/75 hover:text-foreground cursor-pointer"
                          >
                            <Link2 className="w-2.5 h-2.5" />
                            <span>+ Content Link</span>
                          </button>
                        )
                      )}
                    </div>
                  )}
                </div>

                {/* Interactive Stage Pipeline Strip */}
                <div className="flex items-stretch gap-1.5 overflow-x-auto no-scrollbar py-1">
                  {visibleWorkflowTasks.map((task, colIndex) => {
                    const st = evaluateStageState(
                      row,
                      task,
                      colIndex,
                      lastDoneIndex,
                      lastDoneColorHex
                    );
                    if (!st.hasStage) {
                      return null;
                    }
                    const stageColorHex = resolveTaskColorHex(task.task_name, task.color);
                    const menuKey = `${row.id}_${task.task_name}`;
                    const isUpdating = statusUpdatingKey === menuKey;
                    const isEditableIntermediate =
                      !st.isIdeation &&
                      !st.isPublish &&
                      !isEmptyPlaceholder &&
                      canEditTask(task.task_name, row);
                    const canTapIdeation = st.isIdeation && rowTitleAccess === "edit";

                    const dateLabel = rowCreator
                      ? st.worstCaseStr
                      : st.teamStr || (rowShowWorstCase ? st.worstCaseStr : "");

                    const statusShortLabel =
                      st.taskStatus === "done"
                        ? "Done"
                        : st.taskStatus === "under_review"
                        ? "Review"
                        : st.taskStatus === "revision_needed"
                        ? "Rev"
                        : "Pending";

                    return (
                      <button
                        key={task.id}
                        type="button"
                        disabled={!isEditableIntermediate && !canTapIdeation && !st.isPublish}
                        onClick={() => {
                          if (isEditableIntermediate) {
                            setMobileStageSheet({ rowId: row.id, task });
                          } else if (canTapIdeation) {
                            startEditing(row);
                          } else if (st.isPublish && !st.isPublishDone && st.publishBlockedReason) {
                            setValidationError(st.publishBlockedReason);
                          }
                        }}
                        style={
                          st.isCellColored && st.cellBg
                            ? { backgroundColor: st.cellBg, borderColor: "rgba(0,0,0,0.2)" }
                            : undefined
                        }
                        className={`shrink-0 min-w-[102px] p-2 rounded-xl border text-left flex flex-col justify-between gap-1 transition-all ${
                          st.isCellColored
                            ? "text-black shadow-2xs"
                            : st.taskStatus === "under_review"
                            ? "bg-status-review/15 border-status-review/35 text-foreground"
                            : st.taskStatus === "revision_needed"
                            ? "bg-status-revision/15 border-status-revision/35 text-foreground"
                            : "bg-background/50 border-border text-foreground"
                        } ${
                          isEditableIntermediate || canTapIdeation
                            ? "cursor-pointer active:scale-[0.98]"
                            : "cursor-default"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 w-full">
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold truncate">
                            <span
                              className="w-2 h-2 rounded-full shrink-0 border border-black/20"
                              style={{ backgroundColor: stageColorHex }}
                            />
                            <span className="truncate">{task.task_name}</span>
                          </span>
                          {task.update_mode === "automatic" && (
                            <Zap
                              className={`w-2.5 h-2.5 shrink-0 ${
                                st.isCellColored ? "text-black fill-black" : "text-amber-500 fill-amber-500"
                              }`}
                            />
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-1 w-full text-[10px] font-mono">
                          <span
                            className={`px-1.5 py-0.2 rounded font-bold ${
                              st.isCellColored
                                ? "bg-black text-white"
                                : st.taskStatus === "under_review"
                                ? "text-status-review"
                                : st.taskStatus === "revision_needed"
                                ? "text-status-revision"
                                : "text-muted-foreground"
                            }`}
                          >
                            {isUpdating ? "..." : statusShortLabel}
                          </span>
                          {dateLabel && (
                            <span className={st.isCellColored ? "font-semibold text-black/85" : "text-muted-foreground"}>
                              {dateLabel}
                            </span>
                          )}
                        </div>

                        {renderDeadlineUrgencyBadge(st.urgencyTargetIso, st.taskStatus)}
                      </button>
                    );
                  })}
                </div>

                {/* Card Footer Action Bar */}
                <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-border/50 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isEmptyPlaceholder}
                      onClick={() => setActiveMiscRow(row)}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-mono flex items-center gap-1 cursor-pointer transition-colors ${
                        isEmptyPlaceholder
                          ? "opacity-35 cursor-not-allowed text-muted-foreground"
                          : allMiscDone
                          ? "bg-status-done/15 text-status-done border border-status-done/30 font-bold"
                          : miscCompletedCount > 0
                          ? "bg-primary/10 text-primary border border-primary/20 font-bold"
                          : "glass-subtle text-muted-foreground"
                      }`}
                    >
                      <CheckSquare className="w-3 h-3" />
                      <span>Misc {miscTotalCount > 0 ? `(${miscCompletedCount}/${miscTotalCount})` : ""}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isEmptyPlaceholder}
                      onClick={() => setActiveActionItemRow(row)}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-mono flex items-center gap-1 cursor-pointer transition-colors ${
                        isEmptyPlaceholder
                          ? "opacity-35 cursor-not-allowed text-muted-foreground"
                          : openActionsCount > 0
                          ? "bg-primary/10 text-primary border border-primary/20 font-bold"
                          : "glass-subtle text-muted-foreground"
                      }`}
                    >
                      <ListTodo className="w-3 h-3" />
                      <span>Actions{openActionsCount > 0 ? ` (${openActionsCount})` : ""}</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {rowCreator || rowPerms?.script_studio_access !== "none" ? (
                      <Link
                        href={row.unique_content_id ? `/scripts/${row.unique_content_id}` : "#"}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold flex items-center gap-1 border border-border ${
                          row.unique_content_id
                            ? "bg-muted/80 text-foreground"
                            : "opacity-30 pointer-events-none text-muted-foreground"
                        }`}
                      >
                        <FileText className="w-3 h-3" />
                        <span>Script</span>
                      </Link>
                    ) : null}

                    <Link
                      href={row.unique_content_id ? `/content/${row.unique_content_id}` : "#"}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold flex items-center gap-1 border border-border ${
                        row.unique_content_id
                          ? "bg-muted/80 text-foreground"
                          : "opacity-30 pointer-events-none text-muted-foreground"
                      }`}
                    >
                      <Video className="w-3 h-3" />
                      <span>Content</span>
                    </Link>
                  </div>
                </div>
              </div>
            );
          };

          return groupedBuckets.map((bucket) => {
            const isCollapsed = Boolean(collapsedGroups[bucket.key]);
            return (
              <React.Fragment key={bucket.key}>
                {groupBy !== "none" && (
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedGroups((p) => ({ ...p, [bucket.key]: !p[bucket.key] }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-muted/60 border border-border/80 flex items-center justify-between text-xs font-mono font-semibold text-foreground cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {isCollapsed ? (
                        <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      )}
                      {bucket.icon ? (
                        <SeriesIcon icon={bucket.icon} brandColor={bucket.color} className="w-3.5 h-3.5 shrink-0" />
                      ) : bucket.color ? (
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: bucket.color }}
                        />
                      ) : null}
                      <span className="truncate">{bucket.label}</span>
                      {bucket.brandName && (
                        <span className="text-[10px] text-muted-foreground truncate">
                          • {bucket.brandName}
                        </span>
                      )}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] bg-background/70 border border-border shrink-0">
                      {bucket.rows.length}
                    </span>
                  </button>
                )}
                {!isCollapsed && bucket.rows.map(renderMobileCard)}
              </React.Fragment>
            );
          });
          })()}
          {displayedRows.length === 0 && (
            <div className="py-12 text-center text-xs font-mono text-muted-foreground">
              No rows match your current filters.
            </div>
          )}
        </div>
      )}

      {/* Desktop & Mobile-Grid Matrix Table */}
      <div className={mobileViewMode === "grid" ? "block overflow-x-auto" : "hidden md:block"}>
        <table className="w-full min-w-max text-left border-separate border-spacing-0 text-xs">
          <thead>
            <tr className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              <th className="sticky top-0 z-20 py-3 px-2 w-20 text-center bg-popover/95 backdrop-blur-md border-b border-border shadow-xs">
                Order
              </th>
              <th className="sticky top-0 z-20 py-3 px-2 md:px-3 w-20 md:w-28 bg-popover/95 backdrop-blur-md border-b border-border shadow-xs">
                <MatrixColumnHeader
                  sortKey="content_id"
                  sortRules={sortRules}
                  onToggleSort={handleToggleSort}
                  align="left"
                >
                  <span>Content ID</span>
                </MatrixColumnHeader>
              </th>
              <th
                className="sticky top-0 z-20 py-3 px-1.5 w-10 text-center bg-popover/95 backdrop-blur-md border-b border-border shadow-xs"
                title="Content Series Identifier"
              >
                <MatrixColumnHeader
                  sortKey="series"
                  sortRules={sortRules}
                  onToggleSort={handleToggleSort}
                  align="center"
                  isFiltered={columnFilters.seriesIds.length > 0}
                  isFilterOpen={openFilterKey === "series"}
                  onToggleFilterOpen={() =>
                    setOpenFilterKey((prev) => (prev === "series" ? null : "series"))
                  }
                  onCloseFilter={() => setOpenFilterKey(null)}
                  filterPopover={
                    availableSeriesOptions.length > 0 ? renderSeriesFilterPopover() : undefined
                  }
                >
                  <span className="sr-only">Series</span>
                </MatrixColumnHeader>
              </th>
              <th className="sticky top-0 z-20 py-3 px-3 md:px-4 min-w-[140px] md:min-w-[240px] bg-popover/95 backdrop-blur-md border-b border-border shadow-xs">
                <MatrixColumnHeader
                  sortKey="title"
                  sortRules={sortRules}
                  onToggleSort={handleToggleSort}
                  align="left"
                  isFiltered={columnFilters.slotType !== "all"}
                  isFilterOpen={openFilterKey === "title"}
                  onToggleFilterOpen={() =>
                    setOpenFilterKey((prev) => (prev === "title" ? null : "title"))
                  }
                  onCloseFilter={() => setOpenFilterKey(null)}
                  filterPopover={renderTitleFilterPopover()}
                >
                  <span>Video Title (Type to Register)</span>
                </MatrixColumnHeader>
              </th>

              {/* Dynamic Workflow Columns with exact raw task colors and uniform solid black text boxes */}
              {visibleWorkflowTasks.map((task) => {
                const taskKey = task.task_name.trim().toLowerCase();
                const colorHex = resolveTaskColorHex(task.task_name, task.color);
                const sf = columnFilters.stageFilters[taskKey];
                const isStageFiltered = Boolean(
                  sf && (sf.statuses.length > 0 || sf.timings.length > 0)
                );

                return (
                  <th
                    key={task.normalized_key || task.id}
                    className="sticky top-0 z-20 py-2.5 px-3 min-w-[130px] text-center border-b border-border shadow-xs transition-colors"
                    style={{
                      backgroundColor: colorHex,
                    }}
                  >
                    <div className="flex flex-col items-center justify-center gap-1">
                      <MatrixColumnHeader
                        sortKey={`stage:${taskKey}` as SortColumnKey}
                        sortRules={sortRules}
                        onToggleSort={handleToggleSort}
                        align="center"
                        darkTextHeader
                        isFiltered={isStageFiltered}
                        isFilterOpen={openFilterKey === `stage:${taskKey}`}
                        onToggleFilterOpen={() =>
                          setOpenFilterKey((prev) =>
                            prev === `stage:${taskKey}` ? null : `stage:${taskKey}`
                          )
                        }
                        onCloseFilter={() => setOpenFilterKey(null)}
                        filterPopover={renderStageFilterPopover(taskKey, task.task_name)}
                      >
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] uppercase tracking-wider font-bold bg-black text-white shadow-xs">
                          {task.task_name}
                          {task.update_mode === "automatic" && (
                            <Zap className="w-2.5 h-2.5 text-amber-400 fill-amber-400" />
                          )}
                        </span>
                      </MatrixColumnHeader>
                      {showWorstCaseDate && (
                        <span className="inline-block px-2 py-0.2 rounded text-[9px] lowercase font-mono bg-black text-white shadow-xs">
                          {task.hasMixedOffsets
                            ? "per-series offset"
                            : task.n_days_offset > 0
                            ? `-${task.n_days_offset}d worst-case`
                            : "drop-dead"}
                        </span>
                      )}
                    </div>
                  </th>
                );
              })}

              <th className="sticky top-0 z-20 py-3 px-3 w-28 text-center bg-popover/95 backdrop-blur-md border-b border-border shadow-xs">
                <MatrixColumnHeader
                  sortKey="misc_tasks"
                  sortRules={sortRules}
                  onToggleSort={handleToggleSort}
                  align="center"
                >
                  <span>Misc Tasks</span>
                </MatrixColumnHeader>
              </th>
              <th className="sticky top-0 z-20 py-3 px-3 w-28 text-center bg-popover/95 backdrop-blur-md border-b border-border shadow-xs">
                <MatrixColumnHeader
                  sortKey="action_items"
                  sortRules={sortRules}
                  onToggleSort={handleToggleSort}
                  align="center"
                >
                  <span>Action Items</span>
                </MatrixColumnHeader>
              </th>
              <th className="sticky top-0 z-20 py-3 px-3 w-32 text-center bg-popover/95 backdrop-blur-md border-b border-border shadow-xs">
                Workspace
              </th>
              <th className="sticky top-0 z-20 py-3 px-3 w-28 text-center bg-popover/95 backdrop-blur-md border-b border-border shadow-xs">
                <MatrixColumnHeader
                  sortKey="archive"
                  sortRules={sortRules}
                  onToggleSort={handleToggleSort}
                  align="center"
                  isFiltered={columnFilters.archiveFilter !== "all"}
                  isFilterOpen={openFilterKey === "archive"}
                  onToggleFilterOpen={() =>
                    setOpenFilterKey((prev) => (prev === "archive" ? null : "archive"))
                  }
                  onCloseFilter={() => setOpenFilterKey(null)}
                  filterPopover={renderArchiveFilterPopover()}
                >
                  <span>Archive</span>
                </MatrixColumnHeader>
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-border [&_td]:border-b [&_td]:border-border">
            {(() => {
              const renderDesktopRow = (row: MatrixRowItem) => {
              const isEmptyPlaceholder = !row.title;
              const {
                isSelectedSwap,
                isSwapIncompatible,
                isSwapTargetCandidate,
                isRecentlySwapped,
              } = getSwapRowState(row);

              const isEditing = editingTitleRowId === row.id;
              const isSaving = savingRowId === row.id;
              const rowTitleAccess = getRowTitleAccess(row);
              const rowCreator = getRowIsCreator(row);
              const rowPerms = getRowPermissions(row);
              const rowCanChangePublish = getRowCanChangePublish(row);
              const rowShowWorstCase = getRowShowWorstCaseDate(row);
              const rowMisc = getRowMiscTasks(row);

              const openActionsCount = row.custom_action_items.filter((ai) => !ai.is_closed).length;

              // Misc tasks metrics (using row's own series config)
              const miscCompletedCount = (row.misc_tasks_status || []).filter((m) => m.is_done).length;
              const miscTotalCount = rowMisc.length;
              const allMiscDone = miscTotalCount > 0 && miscCompletedCount === miscTotalCount;
              const canShowArchive = canRowArchive(row);

              return (
                <tr
                  key={row.id}
                  className={`transition-colors duration-300 border-b border-border/60 ${
                    isSelectedSwap
                      ? "bg-primary/10 border-2 border-primary"
                      : isRecentlySwapped
                      ? "bg-emerald-500/12"
                      : isSwapIncompatible
                      ? "opacity-40"
                      : isSwapTargetCandidate
                      ? "hover:bg-primary/5"
                      : isEmptyPlaceholder
                      ? "opacity-85 hover:bg-muted/30"
                      : "hover:bg-muted/20"
                  }`}
                >
                  {/* Column 1: Frozen-Date Order Controls (▲ / ▼ + ⋯ Slot Menu) */}
                  <td className="py-2 px-1.5 text-center whitespace-nowrap">
                    {slotPickMode ? (
                      <button
                        type="button"
                        disabled={isSwapIncompatible}
                        onClick={() => handleSlotPickTarget(row)}
                        className={`px-2 py-1 rounded text-[10px] font-mono font-bold transition-all ${
                          isSwapIncompatible
                            ? "opacity-25 cursor-not-allowed text-muted-foreground"
                            : isSelectedSwap
                            ? "bg-primary text-primary-foreground cursor-pointer"
                            : "bg-primary/15 text-primary ring-1 ring-primary/45 hover:bg-primary hover:text-primary-foreground cursor-pointer"
                        }`}
                        title={
                          isSwapIncompatible
                            ? "Locked or incompatible target slot"
                            : isSelectedSwap
                            ? "Cancel (Esc)"
                            : slotPickMode.mode === "move_push_down"
                            ? "Insert here & push others down"
                            : "Swap with selected slot"
                        }
                      >
                        {isSelectedSwap
                          ? "Cancel"
                          : slotPickMode.mode === "move_push_down"
                          ? "Insert"
                          : "Swap"}
                      </button>
                    ) : (() => {
                      const lock = isRowReorderLocked(row);
                      const bounds = movableBoundsById.get(row.id) || {
                        canUp: false,
                        canDown: false,
                      };
                      const nudgeDisabled =
                        lock.locked || isEmptyPlaceholder || !onNudgeSlot;
                      return (
                        <div className="inline-flex items-center gap-0.5">
                          <div className="flex flex-col leading-none">
                            <button
                              type="button"
                              disabled={nudgeDisabled || !bounds.canUp}
                              onClick={() => onNudgeSlot && void onNudgeSlot(row, "up")}
                              className="p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer transition-colors"
                              title={
                                lock.locked
                                  ? lock.reason
                                  : isEmptyPlaceholder
                                  ? "Open slot"
                                  : !bounds.canUp
                                  ? "Already at top slot in series"
                                  : "Move video up 1 cadence slot"
                              }
                              aria-label="Move up 1 slot"
                            >
                              <ChevronUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={nudgeDisabled || !bounds.canDown}
                              onClick={() => onNudgeSlot && void onNudgeSlot(row, "down")}
                              className="p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer transition-colors"
                              title={
                                lock.locked
                                  ? lock.reason
                                  : isEmptyPlaceholder
                                  ? "Open slot"
                                  : !bounds.canDown
                                  ? "Already at bottom slot in series"
                                  : "Move video down 1 cadence slot"
                              }
                              aria-label="Move down 1 slot"
                            >
                              <ChevronDown className="w-3 h-3" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => handleOpenSlotMenu(e, row)}
                            className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer transition-colors"
                            title={
                              lock.locked
                                ? `${lock.reason} (click for options)`
                                : "Slot actions (Move & Push Down, Swap, Gap, Idea Bank)"
                            }
                            aria-label="Slot actions"
                          >
                            <MoreHorizontal className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })()}
                  </td>

                  {/* Column 2: Unique Content ID (1-click copy + Creator hold-to-edit) */}
                  <td className="py-2.5 px-3 font-mono font-bold text-xs">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {row.unique_content_id ? (
                        <ContentIdBadge
                          contentId={row.unique_content_id}
                          itemId={row.id}
                          itemTitle={row.title}
                          canEdit={rowCreator && !isEmptyPlaceholder}
                          size="sm"
                          onIdUpdated={(newId) => onUpdateContentId?.(row.id, newId)}
                        />
                      ) : (
                        <span className="text-muted-foreground opacity-40 font-mono text-[11px]">
                          [Open Slot]
                        </span>
                      )}
                      {row.is_archived && currentViewMode === "active" && (
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold bg-muted text-muted-foreground border border-border">
                          Archived
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Column 2.5: Narrow Series Identifier Icon (Brand-Tinted, empty if unset) */}
                  <td
                    className="py-2.5 px-1.5 w-10 text-center"
                    title={
                      row.series_name
                        ? `${row.brand_name ? `${row.brand_name} • ` : ""}${row.series_name}`
                        : undefined
                    }
                  >
                    <SeriesIcon
                      icon={row.series_icon}
                      brandColor={row.brand_color}
                      className="w-4 h-4 mx-auto"
                    />
                  </td>

                  {/* Column 3: Video Title (Editable / Permissions Guarded) */}
                  <td className="py-2.5 px-3 md:px-4 max-w-[165px] md:max-w-none">
                    {rowTitleAccess === "none" ? (
                      <div className="py-1.5 px-2 text-muted-foreground/40 font-mono italic select-none">
                        ••••••••
                      </div>
                    ) : isEditing ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          autoFocus
                          value={titleDraft}
                          onChange={(e) => setTitleDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") commitTitle(row);
                            if (e.key === "Escape") setEditingTitleRowId(null);
                          }}
                          onBlur={() => commitTitle(row)}
                          placeholder="Type title to claim ID & mark Ideation Done..."
                          className="w-full h-8 px-2.5 text-xs rounded-xl glass-input"
                        />
                      </div>
                    ) : (
                      <div className="flex flex-col gap-1">
                        <div
                          onClick={() => {
                            if (rowTitleAccess === "edit") startEditing(row);
                          }}
                          className={`py-1.5 px-2 rounded transition-colors flex items-center justify-between group ${
                            rowTitleAccess !== "edit"
                              ? "cursor-default text-foreground font-medium"
                              : "cursor-text " +
                                (isEmptyPlaceholder
                                  ? "border border-dashed border-border/80 text-muted-foreground hover:border-primary/50"
                                  : "hover:bg-muted/50 font-medium")
                          }`}
                          title={
                            rowTitleAccess !== "edit"
                              ? "Title is view-only"
                              : "Click to edit title (Clearing title resets slot and frees ID)"
                          }
                        >
                          <span className="truncate">
                            {row.title || (rowTitleAccess === "edit" ? "Click to enter idea title..." : "Open placeholder slot")}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            {isEmptyPlaceholder &&
                              !row.is_archived &&
                              !isRowReorderLocked(row).locked &&
                              movableBoundsById.get(row.id)?.hasAssignedBelow &&
                              onCloseOpenGap && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void onCloseOpenGap(row);
                                  }}
                                  className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-500/10 text-emerald-500 border border-emerald-500/25 hover:bg-emerald-500 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                                  title="Reverse ripple pull: shift all following videos up 1 slot to close this gap"
                                >
                                  ↑ Pull Up
                                </button>
                              )}
                            {isEmptyPlaceholder && !row.is_archived && rowCreator && onPickIdeaForSlot && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onPickIdeaForSlot(row);
                                }}
                                className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-primary/10 text-primary border border-primary/25 hover:bg-primary hover:text-primary-foreground transition-colors cursor-pointer whitespace-nowrap"
                                title="Pick an existing idea from Idea Bank for this date"
                              >
                                + Idea
                              </button>
                            )}
                            {isSaving && <Loader2 className="w-3 h-3 animate-spin text-primary ml-1" />}
                          </div>
                        </div>

                        {/* Saved Content Link Badge & Edit Button (Active & Archive views) */}
                        {row.published_url ? (
                          <div className="flex items-center gap-1.5 px-2">
                            <a
                              href={row.published_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 border border-emerald-500/30 transition-colors shadow-2xs"
                              title={`Open Published Content: ${row.published_url}`}
                            >
                              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate max-w-[150px]">Content Link</span>
                            </a>
                            {rowCreator && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditUrlInput(row.published_url || "");
                                  setEditLinkModal({ row, url: row.published_url || "" });
                                }}
                                className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                                title="Edit or remove Content Link"
                              >
                                <Edit3 className="w-2.5 h-2.5" />
                              </button>
                            )}
                          </div>
                        ) : (
                          row.title && rowCreator && (
                            <div className="px-2">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditUrlInput("");
                                  setEditLinkModal({ row, url: "" });
                                }}
                                className="inline-flex items-center gap-1 text-[10px] text-muted-foreground/60 hover:text-muted-foreground transition-colors cursor-pointer"
                                title="Attach published content URL"
                              >
                                <Link2 className="w-2.5 h-2.5" />
                                <span>+ Content Link</span>
                              </button>
                            </div>
                          )
                        )}
                      </div>
                    )}
                  </td>

                  {/* Compute last done activity in the workflow sequence for this row */}
                  {(() => {
                    const { lastDoneIndex, lastDoneColorHex } = computeRowLastDone(row);

                    return visibleWorkflowTasks.map((task, colIndex) => {
                      const {
                        taskKey,
                        hasStage,
                        isIdeation,
                        isPublish,
                        isCellColored,
                        cellBg,
                        worstCaseStr,
                        teamStr,
                        isPublishDone,
                        publishBlockedReason,
                        taskStatus,
                        urgencyTargetIso,
                      } = evaluateStageState(
                        row,
                        task,
                        colIndex,
                        lastDoneIndex,
                        lastDoneColorHex
                      );

                      if (!hasStage) {
                        return (
                          <td
                            key={task.normalized_key || task.id}
                            className="py-2.5 px-3 text-center"
                            title="Not part of this series' workflow"
                          >
                            <span className="text-[11px] font-mono text-muted-foreground/35 select-none">
                              —
                            </span>
                          </td>
                        );
                      }

                      const menuKey = `${row.id}_${task.task_name}`;
                      const isMenuOpen = activeStatusMenuKey === menuKey;
                      const isUpdating = statusUpdatingKey === menuKey;

                      return (
                        <td
                          key={task.normalized_key || task.id}
                          className="py-2.5 px-3 text-center relative transition-colors"
                          style={{
                            backgroundColor: cellBg,
                          }}
                        >
                          {isIdeation ? (
                            <div className="flex flex-col items-center justify-center gap-0.5">
                              {isCellColored ? (
                                <div
                                  className="inline-flex items-center justify-center px-2 py-0.5 rounded shadow-xs bg-black text-white font-mono text-[10px] font-bold"
                                  title="Ideation completed from title registration"
                                >
                                  <span>Done</span>
                                </div>
                              ) : (
                                <div
                                  className="inline-flex items-center justify-center px-2 py-0.5 rounded border border-border bg-muted/60 text-muted-foreground font-mono text-[10px] font-medium"
                                  title="Empty placeholder: Enter title to complete ideation"
                                >
                                  <span>Pending</span>
                                </div>
                              )}
                              {/* Target date indicator */}
                              {isCellColored ? (
                                <span className="inline-block px-1.5 py-0.2 rounded text-[10px] font-mono font-semibold bg-black text-white shadow-xs mt-0.5">
                                  {rowCreator ? (
                                    <span>
                                      {worstCaseStr}
                                      {teamStr && teamStr !== worstCaseStr && (
                                        <span className="opacity-80 text-[9px]"> [{teamStr}]</span>
                                      )}
                                    </span>
                                  ) : (
                                    <span>{teamStr || (rowShowWorstCase ? worstCaseStr : "")}</span>
                                  )}
                                </span>
                              ) : (
                                <span className="text-[10px] font-mono text-muted-foreground whitespace-nowrap mt-0.5">
                                  {rowCreator ? (
                                    <span>
                                      {worstCaseStr}
                                      {teamStr && teamStr !== worstCaseStr && (
                                        <span className="opacity-70 text-[9px]"> [{teamStr}]</span>
                                      )}
                                    </span>
                                  ) : (
                                    <span>{teamStr || (rowShowWorstCase ? worstCaseStr : "")}</span>
                                  )}
                                </span>
                              )}
                              {renderDeadlineUrgencyBadge(urgencyTargetIso, taskStatus)}
                            </div>
                          ) : isPublish ? (
                            <div className="flex flex-col items-center justify-center gap-0.5">
                              {isPublishDone ? (
                                <div
                                  className="inline-flex items-center justify-center px-2 py-0.5 rounded shadow-xs bg-black text-white font-mono text-[10px] font-bold"
                                  title="Publish completed: All previous tasks completed and publish target date reached."
                                >
                                  <span>Done</span>
                                </div>
                              ) : (
                                <div
                                  className="inline-flex items-center justify-center px-2 py-0.5 rounded border border-border bg-muted/60 text-muted-foreground font-mono text-[10px] font-medium cursor-help"
                                  title={publishBlockedReason}
                                >
                                  <span>Pending</span>
                                </div>
                              )}
                              {/* Target date indicator with cadence / manual badge */}
                              {(() => {
                                const isManual = Boolean(row.is_manual_publish_date);
                                const isCadenceMatch = row.cadence_match?.matches ?? true;
                                const matchReason = row.cadence_match?.reason || "";

                                let iconBadge = null;
                                if (isManual) {
                                  iconBadge = (
                                    <span
                                      title="Manually added publish date: Custom scheduled slot (manual override)"
                                      className="inline-flex items-center text-sky-400 hover:text-sky-300 cursor-help ml-1"
                                    >
                                      <Settings2 className="w-2.5 h-2.5" />
                                    </span>
                                  );
                                } else if (isCadenceMatch) {
                                  iconBadge = (
                                    <span
                                      title={`Cadence Matched: ${matchReason || "Adheres to current cadence schedule"}`}
                                      className="inline-flex items-center text-emerald-400 hover:text-emerald-300 cursor-help ml-1"
                                    >
                                      <CheckCircle2 className="w-2.5 h-2.5" />
                                    </span>
                                  );
                                } else {
                                  iconBadge = (
                                    <span
                                      title={`Cadence Mismatch: ${matchReason || "Does not match current cadence schedule"}`}
                                      className="inline-flex items-center text-amber-400 hover:text-amber-300 cursor-help ml-1"
                                    >
                                      <AlertTriangle className="w-2.5 h-2.5" />
                                    </span>
                                  );
                                }

                                const canEditPublishDate =
                                  (rowCreator || rowCanChangePublish) &&
                                  !isPublishDone &&
                                  Boolean(onChangePublishDate);

                                if (canEditPublishDate) {
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => onChangePublishDate && onChangePublishDate(row)}
                                      title="Click to change publish date (Double confirmation)"
                                      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold transition-all cursor-pointer group hover:scale-105 mt-0.5 ${
                                        isCellColored
                                          ? "bg-black text-white shadow-xs hover:bg-black/80"
                                          : "bg-muted/70 text-foreground hover:bg-muted border border-border"
                                      }`}
                                    >
                                      <span>{worstCaseStr}</span>
                                      {iconBadge}
                                      <Edit3 className="w-2.5 h-2.5 ml-0.5 opacity-40 group-hover:opacity-100 transition-opacity" />
                                    </button>
                                  );
                                }

                                return isCellColored ? (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] font-mono font-semibold bg-black text-white shadow-xs mt-0.5">
                                    <span>{worstCaseStr}</span>
                                    {iconBadge}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] font-mono text-muted-foreground whitespace-nowrap mt-0.5">
                                    <span>{worstCaseStr}</span>
                                    {iconBadge}
                                  </span>
                                );
                              })()}
                              {renderDeadlineUrgencyBadge(urgencyTargetIso, taskStatus)}
                            </div>
                          ) : (
                            /* Intermediate workflow tasks */
                            <div className="flex flex-col items-center justify-center gap-1">
                              {/* Status Button / Pill */}
                              <div className="relative">
                                <button
                                  type="button"
                                  disabled={
                                    isEmptyPlaceholder ||
                                    isUpdating ||
                                    (taskKey === "publish" && !rowCanChangePublish) ||
                                    !canEditTask(task.task_name, row)
                                  }
                                  onClick={() => {
                                    if (!canEditTask(task.task_name, row)) return;
                                    setActiveStatusMenuKey(isMenuOpen ? null : menuKey);
                                  }}
                                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold flex items-center gap-1 transition-all ${
                                    isCellColored
                                      ? "bg-black text-white shadow-xs hover:bg-black/80"
                                      : taskStatus === "under_review"
                                      ? "bg-status-review/15 text-status-review border border-status-review/30 hover:bg-status-review/25"
                                      : taskStatus === "revision_needed"
                                      ? "bg-status-revision/15 text-status-revision border border-status-revision/30 hover:bg-status-revision/25"
                                      : "bg-muted/60 text-muted-foreground hover:text-foreground border border-border hover:bg-muted"
                                  } ${
                                    isEmptyPlaceholder ||
                                    (taskKey === "publish" && !rowCanChangePublish) ||
                                    !canEditTask(task.task_name, row)
                                      ? "opacity-50 cursor-default"
                                      : "cursor-pointer"
                                  }`}
                                  style={{
                                    borderRadius: "var(--radius)",
                                  }}
                                  title={
                                    !canEditTask(task.task_name, row)
                                      ? "View-only access for this task"
                                      : taskKey === "publish" && !rowCanChangePublish
                                      ? "Requires Publish submission responsibility to update"
                                      : "Click to change task status"
                                  }
                                >
                                  {isUpdating ? (
                                    <Loader2 className={`w-3 h-3 animate-spin ${isCellColored ? "text-white" : "text-foreground"}`} />
                                  ) : (
                                    <>
                                      {task.update_mode === "automatic" && (
                                        <span
                                          title={`Automated task: ${getTriggerLabel(task.automation_trigger)}`}
                                          className="inline-flex items-center"
                                        >
                                          <Zap
                                            className={`w-2.5 h-2.5 shrink-0 ${
                                              isCellColored ? "text-amber-300 fill-amber-300" : "text-amber-500 fill-amber-500"
                                            }`}
                                          />
                                        </span>
                                      )}
                                      <span>
                                        {taskStatus === "done" && "Done"}
                                        {taskStatus === "under_review" && "Review"}
                                        {taskStatus === "revision_needed" && "Revision"}
                                        {taskStatus === "not_done" && "Pending"}
                                      </span>
                                      {canEditTask(task.task_name, row) && (
                                        <ChevronDown
                                          className={`w-2.5 h-2.5 ${isCellColored ? "text-white" : "opacity-70"}`}
                                        />
                                      )}
                                    </>
                                  )}
                                </button>

                                {/* 4-State Status Popover Menu */}
                              {isMenuOpen && canEditTask(task.task_name, row) && (
                                <div
                                  className="absolute left-1/2 -translate-x-1/2 top-full mt-1.5 w-36 glass-floating rounded-xl z-30 p-1.5 space-y-0.5 text-left text-[11px] font-sans"
                                >
                                  <button
                                    onClick={() => onInitiateTaskStatusChange(row, task, "done")}
                                    className="w-full text-left px-2 py-1 rounded hover:bg-muted flex items-center gap-1.5 cursor-pointer font-medium"
                                  >
                                    <span
                                      className="w-2 h-2 rounded-full"
                                      style={{ backgroundColor: "var(--status-done)" }}
                                    />
                                    <span>Done</span>
                                  </button>
                                  <button
                                    onClick={() => onInitiateTaskStatusChange(row, task, "under_review")}
                                    className="w-full text-left px-2 py-1 rounded hover:bg-muted flex items-center gap-1.5 cursor-pointer font-medium"
                                  >
                                    <span
                                      className="w-2 h-2 rounded-full"
                                      style={{ backgroundColor: "var(--status-review)" }}
                                    />
                                    <span>Under Review</span>
                                  </button>
                                  <button
                                    onClick={() => onInitiateTaskStatusChange(row, task, "revision_needed")}
                                    className="w-full text-left px-2 py-1 rounded hover:bg-muted flex items-center gap-1.5 cursor-pointer font-medium"
                                  >
                                    <span
                                      className="w-2 h-2 rounded-full"
                                      style={{ backgroundColor: "var(--status-revision)" }}
                                    />
                                    <span>Revision Needed</span>
                                  </button>
                                  <button
                                    onClick={() => onInitiateTaskStatusChange(row, task, "not_done")}
                                    className="w-full text-left px-2 py-1 rounded hover:bg-muted flex items-center gap-1.5 cursor-pointer font-medium text-muted-foreground"
                                  >
                                    <span className="w-2 h-2 rounded-full bg-border" />
                                    <span>Not Done</span>
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* Dual Timelines Date Display (Exact match to Ideation) */}
                            {isCellColored ? (
                              <span
                                className="inline-block px-1.5 py-0.2 rounded text-[10px] font-mono font-semibold bg-black text-white shadow-xs mt-0.5 whitespace-nowrap"
                                title={
                                  rowCreator
                                    ? `Creator Worst-Case: ${worstCaseStr} | Team Buffer: ${teamStr}`
                                    : rowShowWorstCase
                                    ? `Worst-Case: ${worstCaseStr} | Team: ${teamStr}`
                                    : `Team Deadline: ${teamStr}`
                                }
                              >
                                {rowCreator ? (
                                  <span>
                                    {worstCaseStr}
                                    {teamStr && teamStr !== worstCaseStr && (
                                      <span className="opacity-80 text-[9px]"> [{teamStr}]</span>
                                    )}
                                  </span>
                                ) : (
                                  <span>{teamStr || (rowShowWorstCase ? worstCaseStr : "")}</span>
                                )}
                              </span>
                            ) : (
                              <span
                                className="text-[10px] font-mono text-muted-foreground whitespace-nowrap mt-0.5"
                                title={
                                  rowCreator
                                    ? `Creator Worst-Case: ${worstCaseStr} | Team Buffer: ${teamStr}`
                                    : rowShowWorstCase
                                    ? `Worst-Case: ${worstCaseStr} | Team: ${teamStr}`
                                    : `Team Deadline: ${teamStr}`
                                }
                              >
                                {rowCreator ? (
                                  <span>
                                    {worstCaseStr}
                                    {teamStr && teamStr !== worstCaseStr && (
                                      <span className="opacity-70 text-[9px]"> [{teamStr}]</span>
                                    )}
                                  </span>
                                ) : (
                                  <span>{teamStr || (rowShowWorstCase ? worstCaseStr : "")}</span>
                                )}
                              </span>
                            )}
                            {renderDeadlineUrgencyBadge(urgencyTargetIso, taskStatus)}
                          </div>
                        )}
                      </td>
                    );
                    });
                  })()}

                  {/* Column: Misc Tasks Popover Trigger */}
                  <td className="py-2.5 px-3 text-center">
                    <button
                      type="button"
                      disabled={isEmptyPlaceholder}
                      onClick={() => setActiveMiscRow(row)}
                      className={`px-2 py-1 rounded text-[11px] font-mono transition-all flex items-center gap-1 mx-auto cursor-pointer ${
                        isEmptyPlaceholder
                          ? "opacity-30 cursor-not-allowed"
                          : allMiscDone
                          ? "bg-status-done/15 text-status-done border border-status-done/30 font-bold"
                          : miscCompletedCount > 0
                          ? "bg-primary/10 text-primary border border-primary/20 font-bold"
                          : "hover:bg-muted text-muted-foreground border border-transparent"
                      }`}
                      style={{ borderRadius: "var(--radius)" }}
                      title="Manage row-level Misc Tasks"
                    >
                      <CheckSquare className="w-3 h-3" />
                      <span>
                        {miscTotalCount > 0 ? `${miscCompletedCount}/${miscTotalCount}` : "Misc"}
                      </span>
                    </button>
                  </td>

                  {/* Column: Custom Action Items Badge */}
                  <td className="py-2.5 px-3 text-center">
                    <button
                      type="button"
                      disabled={isEmptyPlaceholder}
                      onClick={() => setActiveActionItemRow(row)}
                      className={`px-2 py-1 rounded text-[11px] font-mono transition-all flex items-center gap-1 mx-auto cursor-pointer ${
                        isEmptyPlaceholder
                          ? "opacity-30 cursor-not-allowed"
                          : openActionsCount > 0
                          ? "bg-primary/10 text-primary border border-primary/20 font-bold"
                          : "hover:bg-muted text-muted-foreground border border-transparent"
                      }`}
                      style={{ borderRadius: "var(--radius)" }}
                    >
                      <ListTodo className="w-3 h-3" />
                      <span>{openActionsCount > 0 ? `${openActionsCount} to-do` : "Add"}</span>
                    </button>
                  </td>

                  {/* Column: Quick Link Buttons to Script & Content */}
                  <td className="py-2.5 px-3 text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      {rowCreator || rowPerms?.script_studio_access !== "none" ? (
                        <Link
                          href={row.unique_content_id ? `/scripts/${row.unique_content_id}` : "#"}
                          className={`p-1.5 rounded transition-all text-[11px] font-semibold flex items-center gap-1 ${
                            row.unique_content_id
                              ? "bg-muted hover:bg-muted/80 text-foreground border border-border"
                              : "opacity-25 pointer-events-none text-muted-foreground"
                          }`}
                          style={{ borderRadius: "var(--radius)" }}
                          title={row.unique_content_id ? "Open Script Editor" : "Claim title first to enable script"}
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Script</span>
                        </Link>
                      ) : (
                        <span
                          className="p-1.5 rounded text-[11px] font-semibold flex items-center gap-1 opacity-25 cursor-not-allowed text-muted-foreground border border-transparent"
                          title="No permission to access Script Studio"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Script</span>
                        </span>
                      )}

                      <Link
                        href={row.unique_content_id ? `/content/${row.unique_content_id}` : "#"}
                        className={`p-1.5 rounded transition-all text-[11px] font-semibold flex items-center gap-1 ${
                          row.unique_content_id
                            ? "bg-muted hover:bg-muted/80 text-foreground border border-border"
                            : "opacity-25 pointer-events-none text-muted-foreground"
                        }`}
                        style={{ borderRadius: "var(--radius)" }}
                        title={row.unique_content_id ? "Open Content & Review Hub" : "Claim title first to enable content"}
                      >
                        <Video className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Content</span>
                      </Link>

                      {row.published_url && (
                        <a
                          href={row.published_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded transition-all text-[11px] font-semibold flex items-center gap-1 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30"
                          style={{ borderRadius: "var(--radius)" }}
                          title={`View published content: ${row.published_url}`}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Link</span>
                        </a>
                      )}
                    </div>
                  </td>

                  {/* Column: Archive Action */}
                  <td className="py-2.5 px-3 text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      {row.is_archived ? (
                        rowCreator || rowPerms?.archive === "edit" ? (
                          <button
                            type="button"
                            onClick={() => handleArchiveClick(row, "unarchive")}
                            className="px-2 py-1 rounded text-[11px] font-mono transition-all flex items-center gap-1 cursor-pointer bg-muted hover:bg-muted/80 text-foreground border border-border"
                            style={{ borderRadius: "var(--radius)" }}
                            title="Restore item to active tracker"
                          >
                            <ArchiveRestore className="w-3 h-3 text-primary" />
                            <span>Restore</span>
                          </button>
                        ) : (
                          <span className="text-[10px] font-mono text-muted-foreground opacity-60">
                            Archived
                          </span>
                        )
                      ) : isEmptyPlaceholder ? (
                        <span className="text-[10px] font-mono text-muted-foreground opacity-30">
                          —
                        </span>
                      ) : canShowArchive ? (
                        rowCreator || rowPerms?.archive === "edit" ? (
                          <button
                            type="button"
                            onClick={() => handleArchiveClick(row, "archive")}
                            className="px-2.5 py-1 rounded text-[11px] font-mono font-bold transition-all flex items-center gap-1 cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90 shadow-xs"
                            style={{ borderRadius: "var(--radius)" }}
                            title="All tasks and publish date fulfilled! Click to move to Archive."
                          >
                            <Archive className="w-3 h-3" />
                            <span>Archive</span>
                          </button>
                        ) : (
                          <span className="text-[10px] font-mono text-emerald-400 font-bold">
                            Fulfilled
                          </span>
                        )
                      ) : (
                        <div
                          className="inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-mono text-muted-foreground border border-border/50 cursor-help"
                          title={`Cannot archive yet: ${row.archive_missing_requirements?.join(" • ")}`}
                        >
                          <Lock className="w-2.5 h-2.5 opacity-60" />
                          <span>Locked</span>
                        </div>
                      )}

                      {/* Delete Placeholder Button */}
                      {(rowCreator || rowTitleAccess === "edit") && (
                        <button
                          type="button"
                          onClick={() => onDeletePlaceholder && onDeletePlaceholder(row)}
                          className="p-1 rounded text-muted-foreground/60 hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                          title="Delete placeholder / content"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            };

            return groupedBuckets.map((bucket) => {
              const isCollapsed = Boolean(collapsedGroups[bucket.key]);
              return (
                <React.Fragment key={bucket.key}>
                  {groupBy !== "none" && (
                    <tr className="bg-muted/40 hover:bg-muted/55 transition-colors">
                      <td
                        colSpan={visibleWorkflowTasks.length + 7}
                        className="py-2 px-3 border-b border-border"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedGroups((p) => ({
                              ...p,
                              [bucket.key]: !p[bucket.key],
                            }))
                          }
                          className="flex items-center gap-2 text-xs font-mono font-bold text-foreground cursor-pointer w-full text-left"
                        >
                          {isCollapsed ? (
                            <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                          )}
                          {bucket.icon ? (
                            <SeriesIcon
                              icon={bucket.icon}
                              brandColor={bucket.color}
                              className="w-3.5 h-3.5 shrink-0"
                            />
                          ) : bucket.color ? (
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: bucket.color }}
                            />
                          ) : null}
                          <span>{bucket.label}</span>
                          {bucket.brandName && (
                            <span className="text-[11px] font-normal text-muted-foreground">
                              • {bucket.brandName}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-full text-[10px] bg-background/80 border border-border text-muted-foreground">
                            {bucket.rows.length}
                          </span>
                        </button>
                      </td>
                    </tr>
                  )}
                  {!isCollapsed && bucket.rows.map(renderDesktopRow)}
                </React.Fragment>
              );
            });
            })()}
            {displayedRows.length === 0 && (
              <tr>
                <td
                  colSpan={visibleWorkflowTasks.length + 7}
                  className="py-12 text-center text-xs font-mono text-muted-foreground"
                >
                  No rows match your current filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* Mobile 1-Tap Stage Status Bottom Sheet (< md)                 */}
      {/* ------------------------------------------------------------- */}
      {mobileStageSheet && (() => {
        const sheetRow = searchPoolRows.find((r) => r.id === mobileStageSheet.rowId);
        if (!sheetRow) return null;
        const { task } = mobileStageSheet;
        const taskKey = task.task_name.toLowerCase();
        const targetDates = sheetRow.task_target_dates?.[taskKey];
        const worstCaseStr = formatDateDisplay(targetDates?.worst_case);
        const teamStr = formatDateDisplay(targetDates?.team);
        const existingInstance = sheetRow.task_instances.find(
          (t) => t.task_name.toLowerCase() === taskKey
        );
        const currentStatus: TaskStatus = existingInstance?.status || "not_done";
        const stageColorHex = resolveTaskColorHex(task.task_name, task.color);
        const isScriptStage =
          taskKey.includes("script") || task.automation_trigger === "script_studio";
        const canAccessScript =
          getRowIsCreator(sheetRow) ||
          getRowPermissions(sheetRow)?.script_studio_access !== "none";

        const statusOptions: {
          status: TaskStatus;
          label: string;
          dotClass: string;
          dotStyle?: React.CSSProperties;
        }[] = [
          {
            status: "not_done",
            label: "Pending / Not Done",
            dotClass: "bg-border",
          },
          {
            status: "under_review",
            label: "Under Review",
            dotClass: "",
            dotStyle: { backgroundColor: "var(--status-review)" },
          },
          {
            status: "revision_needed",
            label: "Revision Needed",
            dotClass: "",
            dotStyle: { backgroundColor: "var(--status-revision)" },
          },
          {
            status: "done",
            label: "Done",
            dotClass: "",
            dotStyle: { backgroundColor: "var(--status-done)" },
          },
        ];

        return (
          <div
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setMobileStageSheet(null);
            }}
          >
            <div className="glass-floating mobile-bottom-sheet rounded-t-3xl sm:rounded-2xl w-full sm:max-w-md p-4 sm:p-5 space-y-4 border border-border shadow-2xl max-h-[90dvh] overflow-y-auto">
              <div className="sm:hidden mobile-sheet-handle -mt-1" />

              {/* Header */}
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-border">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-primary/15 text-primary border border-primary/25">
                      {sheetRow.unique_content_id || "Slot"}
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-muted/70 border border-border text-foreground">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: stageColorHex }}
                      />
                      <span>{task.task_name}</span>
                      {task.update_mode === "automatic" && (
                        <Zap className="w-2.5 h-2.5 text-amber-500 fill-amber-500" />
                      )}
                    </span>
                  </div>
                  <h4 className="font-bold text-sm text-foreground line-clamp-2 leading-snug">
                    {sheetRow.title || "Untitled Slot"}
                  </h4>
                  <div className="flex items-center gap-3 text-[11px] font-mono text-muted-foreground flex-wrap">
                    {getRowShowWorstCaseDate(sheetRow) && worstCaseStr && (
                      <span>
                        Worst-case: <strong className="text-foreground">{worstCaseStr}</strong>
                      </span>
                    )}
                    {teamStr && (
                      <span>
                        Team: <strong className="text-foreground">{teamStr}</strong>
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setMobileStageSheet(null)}
                  className="p-1.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60 cursor-pointer shrink-0"
                  aria-label="Close stage picker"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 48px-class Status Touch Buttons */}
              <div className="space-y-2">
                {statusOptions.map((opt) => {
                  const isCurrent = currentStatus === opt.status;
                  return (
                    <button
                      key={opt.status}
                      type="button"
                      onClick={() => {
                        setMobileStageSheet(null);
                        onInitiateTaskStatusChange(sheetRow, task, opt.status);
                      }}
                      className={`w-full min-h-[46px] px-3.5 rounded-xl border flex items-center justify-between text-xs font-semibold transition-all cursor-pointer ${
                        isCurrent
                          ? "bg-primary/15 border-primary text-foreground shadow-xs"
                          : "glass-subtle border-border hover:bg-muted/60 text-foreground"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${opt.dotClass}`}
                          style={opt.dotStyle}
                        />
                        <span>{opt.label}</span>
                      </span>
                      {isCurrent && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-primary">
                          <Check className="w-3.5 h-3.5" />
                          <span>Current</span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Quick 1-Tap Workspace Shortcut */}
              {sheetRow.unique_content_id && (
                <div className="pt-2 border-t border-border/60 flex items-center gap-2">
                  {isScriptStage && canAccessScript ? (
                    <Link
                      href={`/scripts/${sheetRow.unique_content_id}`}
                      onClick={() => setMobileStageSheet(null)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-muted hover:bg-muted/80 border border-border text-xs font-semibold text-foreground flex items-center justify-center gap-2"
                    >
                      <FileText className="w-4 h-4 text-primary" />
                      <span>Open Script Studio</span>
                    </Link>
                  ) : (
                    <Link
                      href={`/content/${sheetRow.unique_content_id}`}
                      onClick={() => setMobileStageSheet(null)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-muted hover:bg-muted/80 border border-border text-xs font-semibold text-foreground flex items-center justify-center gap-2"
                    >
                      <Video className="w-4 h-4 text-primary" />
                      <span>Open Content Hub</span>
                    </Link>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* ------------------------------------------------------------- */}
      {/* Misc Tasks Popover Modal                                      */}
      {/* ------------------------------------------------------------- */}
      {activeMiscRow && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveMiscRow(null);
          }}
        >
          <div className="card-theme mobile-bottom-sheet rounded-t-3xl sm:rounded-2xl w-full sm:max-w-sm p-5 shadow-2xl space-y-4 max-h-[90dvh] overflow-y-auto">
            <div className="sm:hidden mobile-sheet-handle -mt-1" />
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <div className="flex items-center gap-2">
                <CheckSquare className="w-4 h-4 text-primary" />
                <div>
                  <h4 className="font-bold text-xs">
                    Misc Tasks: {activeMiscRow.unique_content_id || "Video"}
                  </h4>
                  <p className="text-[10px] text-muted-foreground truncate max-w-xs">
                    {activeMiscRow.title}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setActiveMiscRow(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {getRowMiscTasks(activeMiscRow).length === 0 ? (
                <div className="text-center py-4 text-muted-foreground text-xs font-mono">
                  No misc tasks configured in Settings for this Content Series.
                </div>
              ) : (
                getRowMiscTasks(activeMiscRow).map((task) => {
                  const isDone = Boolean(
                    activeMiscRow.misc_tasks_status?.find(
                      (m) => m.task_name.toLowerCase() === task.task_name.toLowerCase()
                    )?.is_done
                  );

                  return (
                    <div
                      key={task.id}
                      onClick={() => {
                        if (onToggleMiscTask) {
                          const updatedMisc = [...(activeMiscRow.misc_tasks_status || [])];
                          const idx = updatedMisc.findIndex(
                            (m) => m.task_name.toLowerCase() === task.task_name.toLowerCase()
                          );
                          if (idx >= 0) {
                            updatedMisc[idx] = { ...updatedMisc[idx], is_done: !isDone };
                          } else {
                            updatedMisc.push({ task_name: task.task_name, is_done: !isDone });
                          }
                          setActiveMiscRow({
                            ...activeMiscRow,
                            misc_tasks_status: updatedMisc,
                          });
                          void onToggleMiscTask(activeMiscRow.id, task.task_name, !isDone);
                        }
                      }}
                      className="p-2.5 rounded flex items-center justify-between hover:bg-muted/40 cursor-pointer border border-border/50 text-xs transition-colors"
                      style={{ borderRadius: "var(--radius)" }}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={isDone}
                          readOnly
                          className="accent-primary w-4 h-4 rounded"
                        />
                        <span className={isDone ? "line-through text-muted-foreground" : "font-medium"}>
                          {task.task_name}
                        </span>
                      </div>
                      <span className="text-[10px] font-mono text-muted-foreground">
                        {isDone ? "Completed" : "Pending"}
                      </span>
                    </div>
                  );
                })
              )}
            </div>

            <div className="pt-2 border-t border-border flex justify-end">
              <button
                type="button"
                onClick={() => setActiveMiscRow(null)}
                className="px-3 py-1.5 rounded text-xs font-semibold bg-muted hover:bg-muted/80 text-foreground"
                style={{ borderRadius: "var(--radius)" }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* Custom Action Items Modal / Flyout                            */}
      {/* ------------------------------------------------------------- */}
      {activeActionItemRow && (() => {
        const liveActionRow =
          searchPoolRows.find((r) => r.id === activeActionItemRow.id) || activeActionItemRow;
        return (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveActionItemRow(null);
          }}
        >
          <div className="card-theme mobile-bottom-sheet rounded-t-3xl sm:rounded-2xl w-full sm:max-w-md p-5 shadow-2xl space-y-4 max-h-[90dvh] overflow-y-auto">
            <div className="sm:hidden mobile-sheet-handle -mt-1" />
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <div className="flex items-center gap-2">
                <ListTodo className="w-4 h-4 text-primary" />
                <div>
                  <h4 className="font-bold text-xs">
                    Action Items: {liveActionRow.unique_content_id || "Video"}
                  </h4>
                  <p className="text-[10px] text-muted-foreground truncate max-w-xs">
                    {liveActionRow.title}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setActiveActionItemRow(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Existing Checklist */}
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {liveActionRow.custom_action_items.length === 0 ? (
                <div className="text-center py-4 text-muted-foreground text-xs font-mono">
                  No action items registered yet.
                </div>
              ) : (
                liveActionRow.custom_action_items.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => onToggleActionItem(liveActionRow.id, item.id)}
                    className="p-2.5 sm:p-2 rounded-xl flex items-center gap-2.5 hover:bg-muted/40 cursor-pointer border border-border/50 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={item.is_closed}
                      readOnly
                      className="accent-primary w-4 h-4"
                    />
                    <span className={item.is_closed ? "line-through text-muted-foreground" : "font-medium"}>
                      {item.text}
                    </span>
                  </div>
                ))
              )}
            </div>

            {/* Quick Add Action Item */}
            <div className="pt-2 border-t border-border flex items-center gap-2">
              <input
                type="text"
                value={newActionItemText}
                onChange={(e) => setNewActionItemText(e.target.value)}
                onKeyDown={(e) =>
                  e.key === "Enter" && (e.preventDefault(), handleCreateActionItem(liveActionRow))
                }
                placeholder="e.g. End Screen ID: 260201..."
                className="flex-1 h-9 sm:h-8 px-2.5 text-base sm:text-xs rounded-xl bg-background border border-border focus:outline-none focus:border-primary"
              />
              <button
                type="button"
                onClick={() => handleCreateActionItem(liveActionRow)}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
          </div>
        </div>
        );
      })()}

      {/* ------------------------------------------------------------- */}
      {/* Remove Placeholder & Drive Content Confirmation Modal          */}
      {/* ------------------------------------------------------------- */}
      {confirmDeleteRow && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="card-theme mobile-bottom-sheet rounded-t-3xl sm:rounded-2xl w-full sm:max-w-md p-5 sm:p-6 shadow-2xl space-y-4 border border-destructive/40 max-h-[90dvh] overflow-y-auto">
            <div className="sm:hidden mobile-sheet-handle -mt-1" />
            <div className="flex items-center gap-3 pb-3 border-b border-border">
              <div className="w-9 h-9 rounded-full bg-destructive/15 text-destructive flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="font-bold text-sm text-foreground">
                  Remove Placeholder & Drive Content
                </h4>
                <p className="text-xs text-muted-foreground truncate">
                  {confirmDeleteRow.unique_content_id ? `${confirmDeleteRow.unique_content_id} • ` : ""}
                  {confirmDeleteRow.title}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCancelDelete}
                disabled={isDeletingDrive}
                className="text-muted-foreground hover:text-foreground p-1 rounded transition-colors disabled:opacity-50 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-muted-foreground space-y-2 py-1 leading-relaxed">
              <p className="font-medium text-foreground">
                In order to remove this placeholder you will have to remove all the content from drive.
              </p>
              <p>
                Clicking <span className="font-semibold text-destructive">OK</span> will trigger Google Drive sync, permanently delete all folders and files for this Content ID from Google Drive, and reset this row back to an empty placeholder.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border">
              <button
                type="button"
                onClick={handleCancelDelete}
                disabled={isDeletingDrive}
                className="px-3.5 py-1.5 rounded text-xs font-medium border border-border bg-muted/50 hover:bg-muted text-foreground transition-colors disabled:opacity-50 cursor-pointer"
                style={{ borderRadius: "var(--radius)" }}
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeletingDrive}
                className="px-4 py-1.5 rounded text-xs font-semibold bg-destructive hover:bg-destructive/90 text-destructive-foreground transition-all flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer"
                style={{ borderRadius: "var(--radius)" }}
              >
                {isDeletingDrive ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Deleting from Drive...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>OK, Delete from Drive</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* Automation: Manual Override Double Confirmation Modal          */}
      {/* ------------------------------------------------------------- */}
      {overrideConfirmModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="card-theme mobile-bottom-sheet rounded-t-3xl sm:rounded-2xl w-full sm:max-w-md p-5 sm:p-6 shadow-2xl space-y-4 border border-amber-500/40 max-h-[90dvh] overflow-y-auto">
            <div className="sm:hidden mobile-sheet-handle -mt-1" />
            <div className="flex items-center gap-3 pb-3 border-b border-border">
              <div className="w-9 h-9 rounded-full bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="font-bold text-sm text-foreground">
                  Manual Override Confirmation
                </h4>
                <p className="text-xs text-muted-foreground truncate">
                  {overrideConfirmModal.row.unique_content_id ? `${overrideConfirmModal.row.unique_content_id} • ` : ""}
                  {overrideConfirmModal.task.task_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOverrideConfirmModal(null)}
                className="text-muted-foreground hover:text-foreground p-1 rounded transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-muted-foreground space-y-2 py-1 leading-relaxed">
              <p className="font-medium text-foreground">
                This task status is configured to update automatically based on:
              </p>
              <div className="p-2.5 rounded bg-muted/60 border border-border/80 font-mono text-[11px] text-foreground flex items-center gap-2">
                <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>{overrideConfirmModal.triggerName}</span>
              </div>
              <p>
                Manually changing this status to <span className="font-bold text-foreground uppercase">{overrideConfirmModal.newStatus.replace("_", " ")}</span> will override the automated sync state.
              </p>
              <p className="text-[11px] opacity-80">
                Are you sure you want to proceed with this manual override?
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border">
              <button
                type="button"
                onClick={() => setOverrideConfirmModal(null)}
                className="px-3.5 py-1.5 rounded text-xs font-medium border border-border bg-muted/50 hover:bg-muted text-foreground transition-colors cursor-pointer"
                style={{ borderRadius: "var(--radius)" }}
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleConfirmOverride}
                className="px-4 py-1.5 rounded text-xs font-semibold bg-amber-500 hover:bg-amber-600 text-black transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
                style={{ borderRadius: "var(--radius)" }}
              >
                <Check className="w-3.5 h-3.5" />
                <span>Confirm Override</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* Closure Link Required Modal (Marking Done)                    */}
      {/* ------------------------------------------------------------- */}
      {closureLinkModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="card-theme mobile-bottom-sheet rounded-t-3xl sm:rounded-2xl w-full sm:max-w-md p-5 sm:p-6 shadow-2xl space-y-4 border border-primary/40 max-h-[90dvh] overflow-y-auto">
            <div className="sm:hidden mobile-sheet-handle -mt-1" />
            <div className="flex items-center gap-3 pb-3 border-b border-border">
              <div className="w-9 h-9 rounded-full bg-primary/15 text-primary flex items-center justify-center shrink-0">
                <Link2 className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="font-bold text-sm text-foreground">
                  Publish Content URL Required
                </h4>
                <p className="text-xs text-muted-foreground truncate">
                  {closureLinkModal.row.unique_content_id ? `${closureLinkModal.row.unique_content_id} • ` : ""}
                  Marking &ldquo;{closureLinkModal.task.task_name}&rdquo; as Done
                </p>
              </div>
              <button
                type="button"
                onClick={() => setClosureLinkModal(null)}
                className="text-muted-foreground hover:text-foreground p-1 rounded transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 py-1">
              <p className="text-xs text-muted-foreground leading-relaxed">
                This task requires the final published content URL before it can be closed out.
              </p>

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-foreground flex items-center justify-between">
                  <span>Published Content URL</span>
                  <span className="text-[10px] text-muted-foreground font-normal">e.g. YouTube, Instagram, etc.</span>
                </label>
                <input
                  type="url"
                  autoFocus
                  value={closureUrlInput}
                  onChange={(e) => {
                    setClosureUrlInput(e.target.value);
                    setClosureUrlError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleConfirmClosureLink();
                    if (e.key === "Escape") setClosureLinkModal(null);
                  }}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full h-10 sm:h-9 px-3 text-base sm:text-xs rounded-xl bg-background border border-border focus:border-primary focus:outline-none transition-colors"
                />
                {closureUrlError && (
                  <p className="text-[11px] text-destructive flex items-center gap-1 mt-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{closureUrlError}</span>
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border">
              <button
                type="button"
                onClick={() => setClosureLinkModal(null)}
                className="px-3.5 py-1.5 rounded text-xs font-medium border border-border bg-muted/50 hover:bg-muted text-foreground transition-colors cursor-pointer"
                style={{ borderRadius: "var(--radius)" }}
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleConfirmClosureLink}
                className="px-4 py-1.5 rounded text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
                style={{ borderRadius: "var(--radius)" }}
              >
                <Check className="w-3.5 h-3.5" />
                <span>Save & Mark Done</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* Edit Content Link Modal (From Badge or Workspace Link)         */}
      {/* ------------------------------------------------------------- */}
      {editLinkModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="card-theme mobile-bottom-sheet rounded-t-3xl sm:rounded-2xl w-full sm:max-w-md p-5 sm:p-6 shadow-2xl space-y-4 border border-border max-h-[90dvh] overflow-y-auto">
            <div className="sm:hidden mobile-sheet-handle -mt-1" />
            <div className="flex items-center gap-3 pb-3 border-b border-border">
              <div className="w-9 h-9 rounded-full bg-muted flex items-center justify-center shrink-0 text-foreground">
                <Edit3 className="w-4 h-4" />
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="font-bold text-sm text-foreground">
                  Edit Content Link
                </h4>
                <p className="text-xs text-muted-foreground truncate">
                  {editLinkModal.row.unique_content_id ? `${editLinkModal.row.unique_content_id} • ` : ""}
                  {editLinkModal.row.title || "Untitled Slot"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditLinkModal(null)}
                disabled={isSavingUrl}
                className="text-muted-foreground hover:text-foreground p-1 rounded transition-colors disabled:opacity-50 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 py-1">
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-foreground flex items-center justify-between">
                  <span>Published URL</span>
                  <span className="text-[10px] text-muted-foreground font-normal">Leave empty to remove link</span>
                </label>
                <input
                  type="url"
                  autoFocus
                  value={editUrlInput}
                  onChange={(e) => setEditUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSaveEditedUrl();
                    if (e.key === "Escape") setEditLinkModal(null);
                  }}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full h-10 sm:h-9 px-3 text-base sm:text-xs rounded-xl bg-background border border-border focus:border-primary focus:outline-none transition-colors"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border">
              <button
                type="button"
                onClick={() => setEditLinkModal(null)}
                disabled={isSavingUrl}
                className="px-3.5 py-1.5 rounded text-xs font-medium border border-border bg-muted/50 hover:bg-muted text-foreground transition-colors disabled:opacity-50 cursor-pointer"
                style={{ borderRadius: "var(--radius)" }}
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleSaveEditedUrl}
                disabled={isSavingUrl}
                className="px-4 py-1.5 rounded text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 transition-all flex items-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer"
                style={{ borderRadius: "var(--radius)" }}
              >
                {isSavingUrl ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Save Link</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Portal-rendered Slot Actions Menu (⋯) — never clips inside table scroll containers */}
      {slotMenu && typeof document !== "undefined" && createPortal(
        (() => {
          const mRow = slotMenu.row;
          const mEmpty = !mRow.title;
          const mLock = isRowReorderLocked(mRow);
          const mBounds = movableBoundsById.get(mRow.id);
          const mCreator = getRowIsCreator(mRow);
          return (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                position: "fixed",
                top: `${slotMenu.top}px`,
                left: `${slotMenu.left}px`,
                transform: slotMenu.openUpward ? "translateY(-100%)" : "none",
              }}
              className="z-[99999] w-56 glass-floating backdrop-blur-2xl rounded-xl border border-border shadow-2xl p-1.5 text-xs font-sans space-y-0.5 animate-in fade-in duration-100"
            >
              {mEmpty && !mRow.is_archived && mCreator && onPickIdeaForSlot && (
                <button
                  type="button"
                  onClick={() => {
                    setSlotMenu(null);
                    onPickIdeaForSlot(mRow);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2 hover:bg-primary/15 text-primary font-semibold cursor-pointer transition-colors"
                >
                  <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                  <span>Fill from Idea Bank...</span>
                </button>
              )}

              {!mEmpty && (
                <button
                  type="button"
                  disabled={mLock.locked}
                  onClick={() => {
                    setSlotMenu(null);
                    setValidationError(null);
                    setSlotPickMode({ mode: "move_push_down", sourceRow: mRow });
                  }}
                  title={mLock.locked ? mLock.reason : undefined}
                  className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2 hover:bg-muted text-foreground disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <ArrowUpDown className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span>Move &amp; Push Down to slot...</span>
                </button>
              )}

              <button
                type="button"
                disabled={mLock.locked}
                onClick={() => {
                  setSlotMenu(null);
                  setValidationError(null);
                  setSlotPickMode({ mode: "swap", sourceRow: mRow });
                }}
                title={mLock.locked ? mLock.reason : undefined}
                className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2 hover:bg-muted text-foreground disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <span>Swap with slot...</span>
              </button>

              {!mEmpty && onInsertOpenGap && (
                <button
                  type="button"
                  disabled={mLock.locked}
                  onClick={() => {
                    setSlotMenu(null);
                    void onInsertOpenGap(mRow);
                  }}
                  title={mLock.locked ? mLock.reason : undefined}
                  className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2 hover:bg-muted text-foreground disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Insert Open Gap here</span>
                </button>
              )}

              {mEmpty && !mRow.is_archived && onCloseOpenGap && (
                <button
                  type="button"
                  disabled={mLock.locked || !mBounds?.hasAssignedBelow}
                  onClick={() => {
                    setSlotMenu(null);
                    void onCloseOpenGap(mRow);
                  }}
                  title={
                    mLock.locked
                      ? mLock.reason
                      : !mBounds?.hasAssignedBelow
                      ? "No upcoming videos below this slot to pull up"
                      : "Reverse ripple pull: shift all following videos up 1 slot"
                  }
                  className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2 hover:bg-emerald-500/15 text-emerald-500 font-medium disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                  <span>Pull Up &amp; Close Gap</span>
                </button>
              )}

              {!mEmpty && !mRow.is_archived && !mLock.isPublished && mCreator && onDemoteToIdeaBank && (
                <>
                  <div className="my-1 border-t border-border/60" />
                  <button
                    type="button"
                    onClick={() => {
                      setSlotMenu(null);
                      onDemoteToIdeaBank(mRow);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2 hover:bg-amber-500/15 text-amber-500 font-medium cursor-pointer transition-colors"
                  >
                    <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                    <span>Send Back to Idea Bank...</span>
                  </button>
                </>
              )}

              {mLock.locked && (
                <div className="px-2.5 py-1.5 text-[10px] font-mono text-muted-foreground border-t border-border/60 mt-1">
                  {mLock.reason}
                </div>
              )}
            </div>
          );
        })(),
        document.body
      )}
    </div>
  );
}
