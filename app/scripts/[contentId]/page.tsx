"use client";

import React, { useState, useEffect, useRef, use, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  Loader2,
  AlertCircle,
  Layers,
  Video,
  Sparkles,
  Clock,
  Download,
  ChevronDown,
  ChevronUp,
  FileJson,
} from "lucide-react";
import { ScriptHeader } from "@/components/scripts/script-header";
import { ScriptTable } from "@/components/scripts/script-table";
import { ScriptNotes } from "@/components/scripts/script-notes";
import { ScriptCommentsDrawer } from "@/components/scripts/script-comments-drawer";
import { TeleprompterView } from "@/components/scripts/teleprompter-view";
import { ImportDeckModal } from "@/components/scripts/import-deck-modal";
import {
  ScriptColumnSchema,
  ScriptRowData,
  ScriptComment,
  ScriptLifecycleStatus,
} from "@/types/database";
import { extractNotesPlainText, hasNotesContent } from "@/lib/notes-utils";
import {
  WhiteboardDeckV3,
  buildUpdatedDeckForExport,
  computeWhiteboardDeckSummary,
  convertDeckToSerializedNotes,
  convertDeckToTableData,
  parseWhiteboardDeckJson,
  resolveDeckColumnIds,
} from "@/lib/whiteboard-deck-import";
import {
  DEFAULT_TELEPROMPTER_CONFIG,
  TeleprompterConfig,
  normalizeTeleprompterConfig,
} from "@/lib/teleprompter-config";

export default function ScriptStudioPage({
  params,
}: {
  params: Promise<{ contentId: string }>;
}) {
  const { contentId } = use(params);
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Core Script & Content States
  const [contentItem, setContentItem] = useState<any>(null);
  const [scriptStatus, setScriptStatus] = useState<ScriptLifecycleStatus>("pending");
  const [isResponsibilityAssigned, setIsResponsibilityAssigned] = useState(false);
  const [assignedWriterRole, setAssignedWriterRole] = useState<any>(null);
  const [columns, setColumns] = useState<ScriptColumnSchema[]>([]);
  const [rows, setRows] = useState<ScriptRowData[]>([]);
  const [customNotes, setCustomNotes] = useState<string>("");
  const [whiteboardDeck, setWhiteboardDeck] = useState<WhiteboardDeckV3 | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [deckBannerExpanded, setDeckBannerExpanded] = useState(false);
  const [comments, setComments] = useState<ScriptComment[]>([]);
  const [feedbackCategories, setFeedbackCategories] = useState<string[]>([]);
  const [teleprompterConfig, setTeleprompterConfig] = useState<TeleprompterConfig>(
    DEFAULT_TELEPROMPTER_CONFIG
  );
  const [userPermissions, setUserPermissions] = useState<any>({
    canEdit: false,
    canSubmit: false,
    canApprove: false,
    isCreator: false,
    isAssignedWriter: false,
    userEmail: "",
  });

  // Notes as Main Script State (Hero View Mode), Minimize & Stacking Layout States
  const [isNotesMainScript, setIsNotesMainScript] = useState<boolean>(false);
  const [isTableMinimized, setIsTableMinimized] = useState<boolean>(false);
  const [isNotesMinimized, setIsNotesMinimized] = useState<boolean>(false);
  const [layoutOrientation, setLayoutOrientation] = useState<"vertical" | "horizontal">("vertical");
  const [mobileWorkspaceMode, setMobileWorkspaceMode] = useState<"notes" | "table" | "both">("table");

  // Session Undo / Redo History Stack with Local Cache
  interface SessionSnapshot {
    rows: ScriptRowData[];
    columns: ScriptColumnSchema[];
    notes: string;
    deckJson: string | null;
  }
  const historyRef = useRef<SessionSnapshot[]>([]);
  const historyIndexRef = useRef<number>(-1);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const updateUndoRedoFlags = useCallback(() => {
    setCanUndo(historyIndexRef.current > 0);
    setCanRedo(
      historyIndexRef.current < historyRef.current.length - 1 &&
        historyIndexRef.current >= 0
    );
  }, []);

  // UI View States
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "unsaved">("saved");
  const [isTeleprompter, setIsTeleprompter] = useState(false);
  const [commentsDrawerOpen, setCommentsDrawerOpen] = useState(false);
  const [activeCommentRow, setActiveCommentRow] = useState<number | null>(null);

  // Auto-save timer & live state refs (prevents stale closures across rapid table/notes edits)
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isFirstLoad = useRef(true);
  const latestColumnsRef = useRef<ScriptColumnSchema[]>(columns);
  const latestRowsRef = useRef<ScriptRowData[]>(rows);
  const latestNotesRef = useRef<string>(customNotes);
  const latestDeckJsonRef = useRef<string | null>(null);
  const deckDirtyRef = useRef<boolean>(false);

  latestColumnsRef.current = columns;
  latestRowsRef.current = rows;
  latestNotesRef.current = customNotes;

  const syncDeckStateFromJson = useCallback((rawDeckJson: string | null) => {
    latestDeckJsonRef.current = rawDeckJson;
    if (!rawDeckJson) {
      setWhiteboardDeck(null);
      return;
    }
    const parsed = parseWhiteboardDeckJson(rawDeckJson);
    setWhiteboardDeck(parsed.ok ? parsed.deck : null);
  }, []);

  const persistScriptPayload = useCallback(
    async (payload?: {
      cols?: ScriptColumnSchema[];
      r?: ScriptRowData[];
      notes?: string;
      deckJson?: string | null;
    }) => {
      if (!userPermissions.canEdit) return;
      setSaveStatus("saving");
      try {
        const bodyPayload: Record<string, unknown> = {
          columns_schema: payload?.cols ?? latestColumnsRef.current,
          rows_data: payload?.r ?? latestRowsRef.current,
          custom_notes:
            payload?.notes !== undefined ? payload.notes : latestNotesRef.current,
        };
        const shouldIncludeDeck =
          payload?.deckJson !== undefined ||
          deckDirtyRef.current ||
          latestDeckJsonRef.current !== null;
        if (shouldIncludeDeck) {
          bodyPayload.whiteboard_deck_json =
            payload?.deckJson !== undefined
              ? payload.deckJson
              : latestDeckJsonRef.current;
        }

        const res = await fetch(`/api/scripts/${contentId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(bodyPayload),
        });

        if (res.ok) {
          if (shouldIncludeDeck) deckDirtyRef.current = false;
          setSaveStatus("saved");
        } else {
          setSaveStatus("unsaved");
        }
      } catch (err) {
        console.error("Script save failed:", err);
        setSaveStatus("unsaved");
      }
    },
    [contentId, userPermissions.canEdit]
  );

  // 2. Debounced Auto-save Engine
  const triggerAutoSave = useCallback(
    (payload: {
      cols?: ScriptColumnSchema[];
      r?: ScriptRowData[];
      notes?: string;
      deckJson?: string | null;
    }) => {
      if (isFirstLoad.current || !userPermissions.canEdit) return;

      if (payload.cols !== undefined) latestColumnsRef.current = payload.cols;
      if (payload.r !== undefined) latestRowsRef.current = payload.r;
      if (payload.notes !== undefined) latestNotesRef.current = payload.notes;
      if (payload.deckJson !== undefined) {
        latestDeckJsonRef.current = payload.deckJson;
        deckDirtyRef.current = true;
      }

      setSaveStatus("unsaved");

      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }

      saveTimeoutRef.current = setTimeout(() => {
        saveTimeoutRef.current = null;
        void persistScriptPayload();
      }, 1200);
    },
    [userPermissions.canEdit, persistScriptPayload]
  );

  const flushPendingSave = useCallback(async () => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
      await persistScriptPayload();
    }
  }, [persistScriptPayload]);

  // 1. Fetch script studio data (always bypassing HTTP cache so Teleprompter shows latest updates)
  const fetchScriptData = useCallback(async (options?: { silent?: boolean }) => {
    try {
      if (!options?.silent) {
        setLoading(true);
        setError(null);
      }
      const res = await fetch(`/api/scripts/${contentId}`, { cache: "no-store" });
      if (!res.ok) {
        if (options?.silent) return;
        const data = await res.json().catch(() => ({}));
        if (res.status === 403) {
          setError(data.error || "You do not have permission to access Script Studio.");
          setLoading(false);
          return;
        }
        setError(data.error || "Failed to load script workspace");
        setLoading(false);
        return;
      }

      // Avoid clobbering unsaved local edits during a background silent refresh
      if (options?.silent && saveTimeoutRef.current) {
        return;
      }

      const data = await res.json();
      setContentItem(data.contentItem);
      setScriptStatus(data.scriptStatus || "pending");
      setIsResponsibilityAssigned(Boolean(data.isResponsibilityAssigned));
      setAssignedWriterRole(data.assignedWriterRole || null);

      const loadedCols = data.script.columns_schema || [];
      const loadedRows = data.script.rows_data || [];
      const loadedNotes = data.script.custom_notes || "";
      const loadedDeckJson: string | null =
        typeof data.script.whiteboard_deck_json === "string" &&
        data.script.whiteboard_deck_json.trim()
          ? data.script.whiteboard_deck_json
          : null;

      latestColumnsRef.current = loadedCols;
      latestRowsRef.current = loadedRows;
      latestNotesRef.current = loadedNotes;

      setColumns(loadedCols);
      setRows(loadedRows);
      setCustomNotes(loadedNotes);
      syncDeckStateFromJson(loadedDeckJson);
      setComments(data.script.comments || []);
      setFeedbackCategories(data.feedbackCategories || []);
      if (data.teleprompterConfig) {
        setTeleprompterConfig(normalizeTeleprompterConfig(data.teleprompterConfig));
      }
      setUserPermissions(data.userPermissions || {});
      setSaveStatus("saved");

      if (!options?.silent) {
        // Load Notes Main Script & section minimize preferences from localStorage
        try {
          const storedMain = localStorage.getItem(`contentpipe_notes_main_${contentId}`);
          if (storedMain === "true") {
            setIsNotesMainScript(true);
            setMobileWorkspaceMode("notes");
          } else {
            setMobileWorkspaceMode("table");
          }
          const storedTableMin = localStorage.getItem(`contentpipe_table_min_${contentId}`);
          if (storedTableMin === "true") {
            setIsTableMinimized(true);
          }
          const storedNotesMin = localStorage.getItem(`contentpipe_notes_min_${contentId}`);
          if (storedNotesMin === "true") {
            setIsNotesMinimized(true);
          }
          const storedLayout = localStorage.getItem(`contentpipe_script_layout_${contentId}`);
          if (storedLayout === "horizontal" || storedLayout === "vertical") {
            setLayoutOrientation(storedLayout);
          }
        } catch {}

        // Initialize session history with initial snapshot
        historyRef.current = [
          {
            rows: JSON.parse(JSON.stringify(loadedRows)),
            columns: JSON.parse(JSON.stringify(loadedCols)),
            notes: loadedNotes,
            deckJson: loadedDeckJson,
          },
        ];
        historyIndexRef.current = 0;
        updateUndoRedoFlags();
      }
    } catch (err: any) {
      if (!options?.silent) {
        setError(err?.message || "Failed to load script workspace");
      }
    } finally {
      if (!options?.silent) {
        setLoading(false);
        isFirstLoad.current = false;
      }
    }
  }, [contentId, updateUndoRedoFlags, syncDeckStateFromJson]);

  useEffect(() => {
    fetchScriptData();
  }, [contentId]);

  // Push new state snapshot to session history & local cache
  const pushSessionSnapshot = useCallback(
    (
      newRows: ScriptRowData[],
      newCols: ScriptColumnSchema[],
      newNotes: string,
      newDeckJson?: string | null
    ) => {
      const curIdx = historyIndexRef.current;
      const resolvedDeckJson =
        newDeckJson !== undefined ? newDeckJson : latestDeckJsonRef.current;
      const snapshot: SessionSnapshot = {
        rows: JSON.parse(JSON.stringify(newRows)),
        columns: JSON.parse(JSON.stringify(newCols)),
        notes: newNotes,
        deckJson: resolvedDeckJson,
      };

      const nextHistory = historyRef.current.slice(0, curIdx + 1);
      nextHistory.push(snapshot);
      historyRef.current = nextHistory;
      historyIndexRef.current = nextHistory.length - 1;
      updateUndoRedoFlags();

      try {
        localStorage.setItem(
          `contentpipe_script_cache_${contentId}`,
          JSON.stringify({
            rows: newRows,
            columns: newCols,
            notes: newNotes,
            deckJson: resolvedDeckJson,
            timestamp: Date.now(),
          })
        );
      } catch {}
    },
    [contentId, updateUndoRedoFlags]
  );

  // Global Session Undo
  const handleGlobalUndo = useCallback(() => {
    if (historyIndexRef.current <= 0) return;
    const targetIdx = historyIndexRef.current - 1;
    const snapshot = historyRef.current[targetIdx];
    if (!snapshot) return;

    historyIndexRef.current = targetIdx;
    updateUndoRedoFlags();

    const restoredRows = JSON.parse(JSON.stringify(snapshot.rows));
    const restoredCols = JSON.parse(JSON.stringify(snapshot.columns));
    const restoredNotes = snapshot.notes;
    const restoredDeckJson = snapshot.deckJson ?? null;

    setRows(restoredRows);
    setColumns(restoredCols);
    setCustomNotes(restoredNotes);
    syncDeckStateFromJson(restoredDeckJson);

    triggerAutoSave({
      r: restoredRows,
      cols: restoredCols,
      notes: restoredNotes,
      deckJson: restoredDeckJson,
    });
  }, [triggerAutoSave, updateUndoRedoFlags, syncDeckStateFromJson]);

  // Global Session Redo
  const handleGlobalRedo = useCallback(() => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return;
    const targetIdx = historyIndexRef.current + 1;
    const snapshot = historyRef.current[targetIdx];
    if (!snapshot) return;

    historyIndexRef.current = targetIdx;
    updateUndoRedoFlags();

    const restoredRows = JSON.parse(JSON.stringify(snapshot.rows));
    const restoredCols = JSON.parse(JSON.stringify(snapshot.columns));
    const restoredNotes = snapshot.notes;
    const restoredDeckJson = snapshot.deckJson ?? null;

    setRows(restoredRows);
    setColumns(restoredCols);
    setCustomNotes(restoredNotes);
    syncDeckStateFromJson(restoredDeckJson);

    triggerAutoSave({
      r: restoredRows,
      cols: restoredCols,
      notes: restoredNotes,
      deckJson: restoredDeckJson,
    });
  }, [triggerAutoSave, updateUndoRedoFlags, syncDeckStateFromJson]);

  // Global keyboard shortcuts: Ctrl+Z (Undo) and Ctrl+Y (Redo)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        handleGlobalUndo();
      } else if (
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "z")
      ) {
        e.preventDefault();
        handleGlobalRedo();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleGlobalUndo, handleGlobalRedo]);

  const handleToggleNotesMainScript = () => {
    const nextVal = !isNotesMainScript;
    setIsNotesMainScript(nextVal);
    try {
      localStorage.setItem(`contentpipe_notes_main_${contentId}`, String(nextVal));
    } catch {}
  };

  const handleToggleTableMinimized = () => {
    const nextVal = !isTableMinimized;
    setIsTableMinimized(nextVal);
    try {
      localStorage.setItem(`contentpipe_table_min_${contentId}`, String(nextVal));
    } catch {}
  };

  const handleToggleNotesMinimized = () => {
    const nextVal = !isNotesMinimized;
    setIsNotesMinimized(nextVal);
    try {
      localStorage.setItem(`contentpipe_notes_min_${contentId}`, String(nextVal));
    } catch {}
  };

  const handleToggleLayout = () => {
    const nextVal = layoutOrientation === "vertical" ? "horizontal" : "vertical";
    setLayoutOrientation(nextVal);
    try {
      localStorage.setItem(`contentpipe_script_layout_${contentId}`, nextVal);
    } catch {}
  };

  // Manual save trigger for "Save as Draft"
  const handleManualSave = async () => {
    if (!userPermissions.canEdit) return;
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }
    await persistScriptPayload();
  };

  // Open Teleprompter: flush any pending local edits, or sync latest saved script from server
  const handleOpenTeleprompter = () => {
    if (saveTimeoutRef.current) {
      void flushPendingSave();
    } else {
      void fetchScriptData({ silent: true });
    }
    setIsTeleprompter(true);
  };

  // Handlers for state updates
  const handleUpdateColumns = (newCols: ScriptColumnSchema[]) => {
    setColumns(newCols);
    pushSessionSnapshot(rows, newCols, customNotes);
    triggerAutoSave({ cols: newCols });
  };

  const handleUpdateRows = (newRows: ScriptRowData[]) => {
    setRows(newRows);
    pushSessionSnapshot(newRows, columns, customNotes);
    triggerAutoSave({ r: newRows });
  };

  const handleUpdateNotes = (notes: string) => {
    setCustomNotes(notes);
    pushSessionSnapshot(rows, columns, notes);
    triggerAutoSave({ notes });
  };

  // Import Whiteboard v2/v3 .jsdeck.json into both Script Table & Notes
  const handleImportWhiteboardDeck = async (
    deck: WhiteboardDeckV3,
    rawJson: string
  ) => {
    const { columns: nextCols, rows: nextRows } = convertDeckToTableData(
      deck,
      latestColumnsRef.current
    );
    const nextNotes = convertDeckToSerializedNotes(deck);

    latestColumnsRef.current = nextCols;
    latestRowsRef.current = nextRows;
    latestNotesRef.current = nextNotes;
    latestDeckJsonRef.current = rawJson;

    setColumns(nextCols);
    setRows(nextRows);
    setCustomNotes(nextNotes);
    setWhiteboardDeck(deck);

    pushSessionSnapshot(nextRows, nextCols, nextNotes, rawJson);

    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }

    await persistScriptPayload({
      cols: nextCols,
      r: nextRows,
      notes: nextNotes,
      deckJson: rawJson,
    });

    setImportModalOpen(false);
  };

  // Export updated .jsdeck.json incorporating any dialogue edits made in Script Table
  const handleExportDeckJson = () => {
    if (!whiteboardDeck) return;
    const { dialogueColId } = resolveDeckColumnIds(latestColumnsRef.current);
    const updatedDeck = buildUpdatedDeckForExport(
      whiteboardDeck,
      latestRowsRef.current,
      dialogueColId
    );
    const baseName =
      contentItem?.unique_content_id ||
      whiteboardDeck.contentId ||
      whiteboardDeck.id ||
      "whiteboard-deck";
    const safeFilename = String(baseName).replace(/[^a-zA-Z0-9._-]+/g, "_");
    const blob = new Blob([JSON.stringify(updatedDeck, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${safeFilename}.jsdeck.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const deckSummary = useMemo(
    () => (whiteboardDeck ? computeWhiteboardDeckSummary(whiteboardDeck) : null),
    [whiteboardDeck]
  );

  const hasExistingScript = rows.length > 0 || hasNotesContent(customNotes);

  // Export / Copy dialogue script
  const handleExportText = () => {
    const transcript = rows
      .map((r) => {
        const roll = r.col_roll || r.roll_type ? `[${r.col_roll || r.roll_type}] ` : "";
        const desc = r.col_visual || r.description ? ` (${r.col_visual || r.description})` : "";
        const dialogue = r.col_dialogue || r.dialogue || "";
        return `${r.sr_no}. ${roll}${dialogue}${desc}`;
      })
      .join("\n\n");

    const plainNotes = extractNotesPlainText(customNotes);

    const fullExport = `${contentItem?.title || "Video Script"}\nUnique Content ID: ${
      contentItem?.unique_content_id || "N/A"
    }\n\n========================================\n\n${transcript}\n\n========================================\n\nPRODUCTION NOTES:\n${plainNotes}`;

    navigator.clipboard.writeText(fullExport);
  };

  // Status transitions
  const handleDeclareDone = async () => {
    const res = await fetch(`/api/scripts/${contentId}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "declare_done" }),
    });
    if (res.ok) {
      const data = await res.json();
      setScriptStatus(data.scriptStatus || "done");
    }
  };

  const handleUndeclare = async () => {
    const res = await fetch(`/api/scripts/${contentId}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "undeclare" }),
    });
    if (res.ok) {
      const data = await res.json();
      setScriptStatus(data.scriptStatus || "pending");
    }
  };

  const handleSubmitForReview = async () => {
    const res = await fetch(`/api/scripts/${contentId}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "submit_for_review" }),
    });
    if (res.ok) {
      const data = await res.json();
      setScriptStatus(data.scriptStatus || "submitted");
    }
  };

  const handleApprove = async () => {
    const res = await fetch(`/api/scripts/${contentId}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "approve" }),
    });
    if (res.ok) {
      const data = await res.json();
      setScriptStatus(data.scriptStatus || "done");
    }
  };

  const handleRequestRevisions = async (note: string) => {
    const res = await fetch(`/api/scripts/${contentId}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "request_revisions", feedback_note: note }),
    });
    if (res.ok) {
      const data = await res.json();
      setScriptStatus(data.scriptStatus || "revision_requested");
      if (data.comments) setComments(data.comments);
      await fetchScriptData();
    }
  };

  // Comments operations
  const handleAddComment = async (data: {
    sr_no: number | null;
    text: string;
    category?: string;
    severity?: "minor" | "critical";
  }) => {
    const res = await fetch(`/api/scripts/${contentId}/comment`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add", ...data }),
    });
    if (res.ok) {
      const resp = await res.json();
      setComments(resp.comments);
    }
  };

  const handleToggleResolveComment = async (commentId: string) => {
    const res = await fetch(`/api/scripts/${contentId}/comment`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_resolve", comment_id: commentId }),
    });
    if (res.ok) {
      const resp = await res.json();
      setComments(resp.comments);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    const res = await fetch(`/api/scripts/${contentId}/comment`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete", comment_id: commentId }),
    });
    if (res.ok) {
      const resp = await res.json();
      setComments(resp.comments);
    }
  };

  const handleOpenRowComments = (srNo: number) => {
    setActiveCommentRow(srNo);
    setCommentsDrawerOpen(true);
  };

  // Teleprompter / Reader Fullscreen View
  if (isTeleprompter) {
    return (
      <TeleprompterView
        rows={rows}
        columns={columns}
        notesText={customNotes}
        isNotesMainScript={isNotesMainScript}
        teleprompterConfig={teleprompterConfig}
        whiteboardDeck={whiteboardDeck}
        videoTitle={contentItem?.title || "Video Script"}
        uniqueContentId={contentItem?.unique_content_id}
        onRefreshScript={() => fetchScriptData({ silent: true })}
        onExit={() => setIsTeleprompter(false)}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col justify-between w-full pb-20 md:pb-0">
      {/* Loading & Error States */}
      {loading ? (
        <div className="card-theme p-16 text-center my-auto flex flex-col items-center justify-center gap-3 max-w-md mx-auto">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
          <span className="font-mono text-xs text-muted-foreground">
            Loading script workspace...
          </span>
        </div>
      ) : error ? (
        <div className="card-theme p-8 text-center my-auto max-w-md mx-auto space-y-3">
          <AlertCircle className="w-8 h-8 text-destructive mx-auto" />
          <h2 className="font-bold text-sm">Access Restricted</h2>
          <p className="text-xs text-muted-foreground">{error}</p>
          <button
            onClick={() => router.push("/tracker")}
            className="px-3 py-1.5 rounded text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer"
            style={{ borderRadius: "var(--radius)" }}
          >
            Return to Index
          </button>
        </div>
      ) : (
        <>
          {/* Edge-to-Edge Script Header */}
          <ScriptHeader
            contentItem={contentItem}
            scriptStatus={scriptStatus}
            saveStatus={saveStatus}
            isTeleprompter={isTeleprompter}
            onToggleTeleprompter={handleOpenTeleprompter}
            onExportText={handleExportText}
            onManualSave={handleManualSave}
            isResponsibilityAssigned={isResponsibilityAssigned}
            assignedWriterRole={assignedWriterRole}
            canEdit={userPermissions.canEdit}
            canSubmit={userPermissions.canSubmit}
            canApprove={userPermissions.canApprove}
            isCreator={userPermissions.isCreator}
            isAssignedWriter={userPermissions.isAssignedWriter}
            onDeclareDone={handleDeclareDone}
            onUndeclare={handleUndeclare}
            onSubmitForReview={handleSubmitForReview}
            onApprove={handleApprove}
            onRequestRevisions={handleRequestRevisions}
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={handleGlobalUndo}
            onRedo={handleGlobalRedo}
            layoutOrientation={layoutOrientation}
            onToggleLayout={handleToggleLayout}
            onOpenImportDeck={() => setImportModalOpen(true)}
            hasWhiteboardDeck={Boolean(whiteboardDeck)}
            onExportDeckJson={handleExportDeckJson}
          />

          {/* Main Studio Body - Full Edge-to-Edge Utilization */}
          <main
            className={`w-full flex-1 px-2 py-2 sm:px-3 md:px-6 md:py-3 ${
              layoutOrientation === "horizontal" && !isTableMinimized && !isNotesMinimized
                ? "grid grid-cols-1 lg:grid-cols-2 gap-2.5 sm:gap-4 items-start"
                : "flex flex-col gap-2.5 sm:gap-4"
            }`}
          >
            {/* Mobile Segmented Workspace Mode Switcher (< md) */}
            <div className="md:hidden col-span-full flex items-center p-1 rounded-xl glass-subtle border border-border/80 w-full">
              {(
                [
                  { id: "notes", label: "Notes" },
                  { id: "table", label: "Table" },
                  { id: "both", label: "Both" },
                ] as const
              ).map((tab) => {
                const isActive = mobileWorkspaceMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setMobileWorkspaceMode(tab.id)}
                    className={`flex-1 min-h-[36px] rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      isActive
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Compact Collapsible Whiteboard Deck Summary Banner */}
            {deckSummary && (
              <div className="col-span-full card-theme px-3 py-2.5 sm:px-4 rounded-xl border border-primary/25 bg-primary/[0.04] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground min-w-0">
                      <FileJson className="w-3.5 h-3.5 text-primary shrink-0" />
                      <span className="truncate max-w-[240px] sm:max-w-sm">
                        {deckSummary.deckName}
                      </span>
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-primary/15 text-primary font-mono text-[10px] font-bold">
                      v{deckSummary.schemaVersion}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 font-mono text-[10px] font-semibold">
                      <Layers className="w-3 h-3" />
                      {deckSummary.presentableCount} Visual
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-400 font-mono text-[10px] font-semibold">
                      <Video className="w-3 h-3" />
                      {deckSummary.arollOnlyCount} A-Roll
                    </span>
                    <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md bg-muted border border-border font-mono text-[10px] text-muted-foreground">
                      {deckSummary.animationCount} Anim
                    </span>
                    {deckSummary.ghostCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-400 font-mono text-[10px] font-semibold">
                        <Sparkles className="w-3 h-3" />
                        {deckSummary.ghostCount} Ghost
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono text-muted-foreground">
                      <Clock className="w-3 h-3" />
                      {deckSummary.wordCount.toLocaleString()}w • ~{deckSummary.estimatedMinutes}m
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleExportDeckJson}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-muted/80 hover:bg-muted text-foreground border border-border flex items-center gap-1 cursor-pointer"
                      title="Download updated .jsdeck.json"
                    >
                      <Download className="w-3 h-3" />
                      <span className="hidden sm:inline">Export</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeckBannerExpanded((prev) => !prev)}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-primary/10 hover:bg-primary/20 text-primary border border-primary/25 flex items-center gap-1 cursor-pointer"
                    >
                      <span>Slides ({deckSummary.totalSlides})</span>
                      {deckBannerExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {deckBannerExpanded && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2 border-t border-border/70">
                    {deckSummary.slides.map((slide) => (
                      <div
                        key={`${slide.id}-${slide.index}`}
                        className="rounded-lg border border-border/80 bg-background/60 px-2.5 py-2 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold truncate">
                            <span className="font-mono text-[10px] text-muted-foreground mr-1.5">
                              #{slide.index + 1}
                            </span>
                            {slide.title}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded font-mono text-[9px] font-bold uppercase shrink-0 ${
                              slide.slideRole === "aroll-only"
                                ? "bg-amber-500/15 text-amber-400"
                                : "bg-emerald-500/15 text-emerald-400"
                            }`}
                          >
                            {slide.slideRole === "aroll-only" ? "A-Roll" : "Visual"}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-muted-foreground">
                          <span>{slide.wordCount} words</span>
                          {slide.animationCount > 0 && <span>• {slide.animationCount} anim</span>}
                          {slide.ghostCount > 0 && (
                            <span className="text-sky-400">
                              • {slide.ghostCount} ghost/sketch
                            </span>
                          )}
                        </div>
                        {slide.ghostLabels.length > 0 && (
                          <p className="text-[10px] text-sky-400/90 truncate font-mono">
                            Nano Banana: {slide.ghostLabels.join(", ")}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {(() => {
              const notesSection = (
                <section
                  key="notes"
                  className={`min-w-0 animate-in fade-in duration-150 ${
                    mobileWorkspaceMode === "table" ? "hidden md:block" : "block"
                  }`}
                >
                  <ScriptNotes
                    notes={customNotes}
                    canEdit={userPermissions.canEdit}
                    onUpdateNotes={handleUpdateNotes}
                    teleprompterConfig={teleprompterConfig}
                    isMainScript={isNotesMainScript}
                    onToggleMainScript={handleToggleNotesMainScript}
                    isMinimized={isNotesMinimized}
                    onToggleMinimize={handleToggleNotesMinimized}
                    isExpandedWorkspace={isTableMinimized && !isNotesMinimized}
                  />
                </section>
              );

              const tableSection = (
                <section
                  key="table"
                  className={`min-w-0 ${
                    mobileWorkspaceMode === "notes" ? "hidden md:block" : "block"
                  }`}
                >
                  <ScriptTable
                    columns={columns}
                    rows={rows}
                    comments={comments}
                    scriptStatus={scriptStatus}
                    canEdit={userPermissions.canEdit}
                    onUpdateColumns={handleUpdateColumns}
                    onUpdateRows={handleUpdateRows}
                    onOpenRowComments={handleOpenRowComments}
                    openCommentsCount={comments.filter((c) => !c.is_resolved).length}
                    onOpenAllComments={() => {
                      setActiveCommentRow(null);
                      setCommentsDrawerOpen(true);
                    }}
                    isMinimized={isTableMinimized}
                    onToggleMinimize={handleToggleTableMinimized}
                    isExpandedWorkspace={isNotesMinimized && !isTableMinimized}
                  />
                </section>
              );

              return isNotesMainScript
                ? [notesSection, tableSection]
                : [tableSection, notesSection];
            })()}
          </main>

          {/* Slide-out Review Feedback Drawer */}
          <ScriptCommentsDrawer
            isOpen={commentsDrawerOpen}
            onClose={() => setCommentsDrawerOpen(false)}
            comments={comments}
            activeRowSrNo={activeCommentRow}
            feedbackCategories={feedbackCategories}
            userEmail={userPermissions.userEmail}
            isCreator={userPermissions.isCreator}
            onAddComment={handleAddComment}
            onToggleResolve={handleToggleResolveComment}
            onDeleteComment={handleDeleteComment}
          />

          {/* Whiteboard Deck Import Modal */}
          <ImportDeckModal
            isOpen={importModalOpen}
            onClose={() => setImportModalOpen(false)}
            currentContentId={contentItem?.unique_content_id || null}
            hasExistingScript={hasExistingScript}
            onImport={handleImportWhiteboardDeck}
          />

          {/* Studio Footer */}
          <footer className="hidden md:block w-full text-center text-xs text-muted-foreground py-3 font-mono border-t border-border px-4">
            ContentPipe • The Scripting Environment & Teleprompter
          </footer>
        </>
      )}
    </div>
  );
}
