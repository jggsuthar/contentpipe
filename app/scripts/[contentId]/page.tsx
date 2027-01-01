"use client";

import React, { useState, useEffect, useRef, use, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Loader2, AlertCircle } from "lucide-react";
import { ScriptHeader } from "@/components/scripts/script-header";
import { ScriptTable } from "@/components/scripts/script-table";
import { ScriptNotes } from "@/components/scripts/script-notes";
import { ScriptWhiteboardJson } from "@/components/scripts/script-whiteboard-json";
import { ScriptCommentsDrawer } from "@/components/scripts/script-comments-drawer";
import { TeleprompterView } from "@/components/scripts/teleprompter-view";
import {
  ScriptColumnSchema,
  ScriptRowData,
  ScriptComment,
  ScriptLifecycleStatus,
  PrimaryScriptSource,
} from "@/types/database";
import { extractNotesPlainText, hasNotesContent } from "@/lib/notes-utils";
import {
  hasWhiteboardJsonScript,
  exportWhiteboardPlainText,
} from "@/lib/whiteboard-json-utils";
import {
  removeSessionCache,
  invalidateDashboardCache,
} from "@/lib/session-cache";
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
  const [whiteboardJson, setWhiteboardJson] = useState<string>("");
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

  // 3-Way Primary Script Source (synced in DB), Minimize & Stacking Layout States
  const [primaryScriptSource, setPrimaryScriptSource] =
    useState<PrimaryScriptSource>("table");
  const [isTableMinimized, setIsTableMinimized] = useState<boolean>(false);
  const [isNotesMinimized, setIsNotesMinimized] = useState<boolean>(false);
  const [isWhiteboardMinimized, setIsWhiteboardMinimized] = useState<boolean>(false);
  const [layoutOrientation, setLayoutOrientation] = useState<"vertical" | "horizontal">("vertical");
  const [mobileWorkspaceMode, setMobileWorkspaceMode] =
    useState<PrimaryScriptSource>("table");

  // Session Undo / Redo History Stack with Local Cache
  interface SessionSnapshot {
    rows: ScriptRowData[];
    columns: ScriptColumnSchema[];
    notes: string;
    whiteboardJson: string;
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
  const latestWhiteboardJsonRef = useRef<string>(whiteboardJson);
  const latestPrimarySourceRef = useRef<PrimaryScriptSource>(primaryScriptSource);

  latestColumnsRef.current = columns;
  latestRowsRef.current = rows;
  latestNotesRef.current = customNotes;
  latestWhiteboardJsonRef.current = whiteboardJson;
  latestPrimarySourceRef.current = primaryScriptSource;

  const persistScriptPayload = useCallback(
    async (payload?: {
      cols?: ScriptColumnSchema[];
      r?: ScriptRowData[];
      notes?: string;
      whiteboardJson?: string;
      primarySource?: PrimaryScriptSource;
    }) => {
      if (!userPermissions.canEdit) return;
      setSaveStatus("saving");
      try {
        const res = await fetch(`/api/scripts/${contentId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            columns_schema: payload?.cols ?? latestColumnsRef.current,
            rows_data: payload?.r ?? latestRowsRef.current,
            custom_notes:
              payload?.notes !== undefined ? payload.notes : latestNotesRef.current,
            whiteboard_json:
              payload?.whiteboardJson !== undefined
                ? payload.whiteboardJson
                : latestWhiteboardJsonRef.current,
            primary_script_source:
              payload?.primarySource ?? latestPrimarySourceRef.current,
          }),
        });

        if (res.ok) {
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
      whiteboardJson?: string;
      primarySource?: PrimaryScriptSource;
    }) => {
      if (isFirstLoad.current || !userPermissions.canEdit) return;

      if (payload.cols !== undefined) latestColumnsRef.current = payload.cols;
      if (payload.r !== undefined) latestRowsRef.current = payload.r;
      if (payload.notes !== undefined) latestNotesRef.current = payload.notes;
      if (payload.whiteboardJson !== undefined) {
        latestWhiteboardJsonRef.current = payload.whiteboardJson;
      }
      if (payload.primarySource !== undefined) {
        latestPrimarySourceRef.current = payload.primarySource;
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
      const loadedWb = data.script.whiteboard_json || "";
      const rawDbPrimary = data.script.primary_script_source;
      const dbPrimary: PrimaryScriptSource =
        rawDbPrimary === "notes" ||
        rawDbPrimary === "whiteboard_json" ||
        rawDbPrimary === "table"
          ? rawDbPrimary
          : "table";

      latestColumnsRef.current = loadedCols;
      latestRowsRef.current = loadedRows;
      latestNotesRef.current = loadedNotes;
      latestWhiteboardJsonRef.current = loadedWb;

      setColumns(loadedCols);
      setRows(loadedRows);
      setCustomNotes(loadedNotes);
      setWhiteboardJson(loadedWb);
      setComments(data.script.comments || []);
      setFeedbackCategories(data.feedbackCategories || []);
      if (data.teleprompterConfig) {
        setTeleprompterConfig(normalizeTeleprompterConfig(data.teleprompterConfig));
      }
      setUserPermissions(data.userPermissions || {});
      setSaveStatus("saved");

      if (options?.silent) {
        latestPrimarySourceRef.current = dbPrimary;
        setPrimaryScriptSource(dbPrimary);
      } else {
        // Resolve Primary Script (with backwards-compat fallback for legacy localStorage flag)
        let resolvedPrimary: PrimaryScriptSource = dbPrimary;
        try {
          if (
            dbPrimary === "table" &&
            localStorage.getItem(`contentpipe_notes_main_${contentId}`) === "true"
          ) {
            resolvedPrimary = "notes";
          }

          latestPrimarySourceRef.current = resolvedPrimary;
          setPrimaryScriptSource(resolvedPrimary);
          setMobileWorkspaceMode(resolvedPrimary);

          // Primary bucket is ALWAYS expanded; non-primary empty buckets auto-minimize
          // unless user saved an explicit preference in localStorage.
          const savedWbMin = localStorage.getItem(`contentpipe_wb_min_${contentId}`);
          const savedNotesMin = localStorage.getItem(`contentpipe_notes_min_${contentId}`);
          const savedTableMin = localStorage.getItem(`contentpipe_table_min_${contentId}`);

          setIsWhiteboardMinimized(
            resolvedPrimary === "whiteboard_json"
              ? false
              : savedWbMin !== null
              ? savedWbMin === "true"
              : !hasWhiteboardJsonScript(loadedWb)
          );
          setIsNotesMinimized(
            resolvedPrimary === "notes"
              ? false
              : savedNotesMin !== null
              ? savedNotesMin === "true"
              : !hasNotesContent(loadedNotes)
          );
          setIsTableMinimized(
            resolvedPrimary === "table"
              ? false
              : savedTableMin !== null
              ? savedTableMin === "true"
              : loadedRows.length === 0
          );

          const storedLayout = localStorage.getItem(`contentpipe_script_layout_${contentId}`);
          if (storedLayout === "horizontal" || storedLayout === "vertical") {
            setLayoutOrientation(storedLayout);
          }
        } catch {
          latestPrimarySourceRef.current = resolvedPrimary;
          setPrimaryScriptSource(resolvedPrimary);
          setMobileWorkspaceMode(resolvedPrimary);
          setIsWhiteboardMinimized(
            resolvedPrimary !== "whiteboard_json" && !hasWhiteboardJsonScript(loadedWb)
          );
          setIsNotesMinimized(
            resolvedPrimary !== "notes" && !hasNotesContent(loadedNotes)
          );
          setIsTableMinimized(
            resolvedPrimary !== "table" && loadedRows.length === 0
          );
        }

        // Initialize session history with initial snapshot
        historyRef.current = [
          {
            rows: JSON.parse(JSON.stringify(loadedRows)),
            columns: JSON.parse(JSON.stringify(loadedCols)),
            notes: loadedNotes,
            whiteboardJson: loadedWb,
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
  }, [contentId, updateUndoRedoFlags]);

  useEffect(() => {
    fetchScriptData();
  }, [contentId]);

  // Push new state snapshot to session history & local cache
  const pushSessionSnapshot = useCallback(
    (
      newRows: ScriptRowData[],
      newCols: ScriptColumnSchema[],
      newNotes: string,
      newWhiteboardJson: string
    ) => {
      const curIdx = historyIndexRef.current;
      const snapshot: SessionSnapshot = {
        rows: JSON.parse(JSON.stringify(newRows)),
        columns: JSON.parse(JSON.stringify(newCols)),
        notes: newNotes,
        whiteboardJson: newWhiteboardJson,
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
            whiteboardJson: newWhiteboardJson,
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
    const restoredWb = snapshot.whiteboardJson;

    setRows(restoredRows);
    setColumns(restoredCols);
    setCustomNotes(restoredNotes);
    setWhiteboardJson(restoredWb);

    triggerAutoSave({
      r: restoredRows,
      cols: restoredCols,
      notes: restoredNotes,
      whiteboardJson: restoredWb,
    });
  }, [triggerAutoSave, updateUndoRedoFlags]);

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
    const restoredWb = snapshot.whiteboardJson;

    setRows(restoredRows);
    setColumns(restoredCols);
    setCustomNotes(restoredNotes);
    setWhiteboardJson(restoredWb);

    triggerAutoSave({
      r: restoredRows,
      cols: restoredCols,
      notes: restoredNotes,
      whiteboardJson: restoredWb,
    });
  }, [triggerAutoSave, updateUndoRedoFlags]);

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

  const handleSelectPrimaryScript = (nextSource: PrimaryScriptSource) => {
    setPrimaryScriptSource(nextSource);
    latestPrimarySourceRef.current = nextSource;
    setMobileWorkspaceMode(nextSource);

    try {
      localStorage.setItem(
        `contentpipe_notes_main_${contentId}`,
        String(nextSource === "notes")
      );
      if (nextSource === "whiteboard_json") {
        setIsWhiteboardMinimized(false);
        localStorage.setItem(`contentpipe_wb_min_${contentId}`, "false");
      } else if (nextSource === "notes") {
        setIsNotesMinimized(false);
        localStorage.setItem(`contentpipe_notes_min_${contentId}`, "false");
      } else {
        setIsTableMinimized(false);
        localStorage.setItem(`contentpipe_table_min_${contentId}`, "false");
      }
    } catch {
      if (nextSource === "whiteboard_json") setIsWhiteboardMinimized(false);
      else if (nextSource === "notes") setIsNotesMinimized(false);
      else setIsTableMinimized(false);
    }

    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }
    void persistScriptPayload({ primarySource: nextSource });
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

  const handleToggleWhiteboardMinimized = () => {
    const nextVal = !isWhiteboardMinimized;
    setIsWhiteboardMinimized(nextVal);
    try {
      localStorage.setItem(`contentpipe_wb_min_${contentId}`, String(nextVal));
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
    pushSessionSnapshot(rows, newCols, customNotes, whiteboardJson);
    triggerAutoSave({ cols: newCols });
  };

  const handleUpdateRows = (newRows: ScriptRowData[]) => {
    setRows(newRows);
    pushSessionSnapshot(newRows, columns, customNotes, whiteboardJson);
    triggerAutoSave({ r: newRows });
  };

  const handleUpdateNotes = (notes: string) => {
    setCustomNotes(notes);
    pushSessionSnapshot(rows, columns, notes, whiteboardJson);
    triggerAutoSave({ notes });
  };

  const handleUpdateWhiteboardJson = (nextJson: string) => {
    setWhiteboardJson(nextJson);
    pushSessionSnapshot(rows, columns, customNotes, nextJson);
    triggerAutoSave({ whiteboardJson: nextJson });
  };

  // Export / Copy dialogue script
  const handleExportText = () => {
    if (
      primaryScriptSource === "whiteboard_json" &&
      hasWhiteboardJsonScript(whiteboardJson)
    ) {
      const wbExport = `${contentItem?.title || "Video Script"}\nUnique Content ID: ${
        contentItem?.unique_content_id || "N/A"
      }\n\n========================================\n\n${exportWhiteboardPlainText(
        whiteboardJson
      )}`;
      navigator.clipboard.writeText(wbExport);
      return;
    }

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
        whiteboardJson={whiteboardJson}
        primaryScriptSource={primaryScriptSource}
        teleprompterConfig={teleprompterConfig}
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
            onContentIdUpdated={(newId) => {
              setContentItem((prev: any) =>
                prev ? { ...prev, unique_content_id: newId } : prev
              );
              removeSessionCache("tracker", true);
              invalidateDashboardCache();
              router.replace(`/scripts/${encodeURIComponent(newId)}`);
            }}
          />

          {/* Main Studio Body - Full Edge-to-Edge Utilization */}
          {(() => {
            const expandedCount =
              (isWhiteboardMinimized ? 0 : 1) +
              (isNotesMinimized ? 0 : 1) +
              (isTableMinimized ? 0 : 1);
            const useHorizontalGrid =
              layoutOrientation === "horizontal" && expandedCount >= 2;

            const sectionMap: Record<PrimaryScriptSource, React.ReactNode> = {
              whiteboard_json: (
                <section
                  key="whiteboard_json"
                  className={`min-w-0 animate-in fade-in duration-150 ${
                    useHorizontalGrid && isWhiteboardMinimized
                      ? "lg:col-span-full"
                      : ""
                  } ${
                    mobileWorkspaceMode === "whiteboard_json"
                      ? "block"
                      : "hidden md:block"
                  }`}
                >
                  <ScriptWhiteboardJson
                    whiteboardJson={whiteboardJson}
                    contentItemUniqueId={contentItem?.unique_content_id}
                    canEdit={userPermissions.canEdit}
                    onUpdateWhiteboardJson={handleUpdateWhiteboardJson}
                    isMainScript={primaryScriptSource === "whiteboard_json"}
                    onMakeMainScript={() =>
                      handleSelectPrimaryScript("whiteboard_json")
                    }
                    isMinimized={isWhiteboardMinimized}
                    onToggleMinimize={handleToggleWhiteboardMinimized}
                  />
                </section>
              ),
              notes: (
                <section
                  key="notes"
                  className={`min-w-0 animate-in fade-in duration-150 ${
                    useHorizontalGrid && isNotesMinimized ? "lg:col-span-full" : ""
                  } ${
                    mobileWorkspaceMode === "notes" ? "block" : "hidden md:block"
                  }`}
                >
                  <ScriptNotes
                    notes={customNotes}
                    ideaExcerpt={contentItem?.excerpt || ""}
                    canEdit={userPermissions.canEdit}
                    onUpdateNotes={handleUpdateNotes}
                    teleprompterConfig={teleprompterConfig}
                    isMainScript={primaryScriptSource === "notes"}
                    onToggleMainScript={() => handleSelectPrimaryScript("notes")}
                    isMinimized={isNotesMinimized}
                    onToggleMinimize={handleToggleNotesMinimized}
                    isExpandedWorkspace={
                      isTableMinimized &&
                      isWhiteboardMinimized &&
                      !isNotesMinimized
                    }
                  />
                </section>
              ),
              table: (
                <section
                  key="table"
                  className={`min-w-0 ${
                    useHorizontalGrid && isTableMinimized ? "lg:col-span-full" : ""
                  } ${
                    mobileWorkspaceMode === "table" ? "block" : "hidden md:block"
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
                    openCommentsCount={
                      comments.filter((c) => !c.is_resolved).length
                    }
                    onOpenAllComments={() => {
                      setActiveCommentRow(null);
                      setCommentsDrawerOpen(true);
                    }}
                    isMainScript={primaryScriptSource === "table"}
                    onMakeMainScript={() => handleSelectPrimaryScript("table")}
                    isMinimized={isTableMinimized}
                    onToggleMinimize={handleToggleTableMinimized}
                    isExpandedWorkspace={
                      isNotesMinimized &&
                      isWhiteboardMinimized &&
                      !isTableMinimized
                    }
                  />
                </section>
              ),
            };

            const orderedKeys: PrimaryScriptSource[] = [
              primaryScriptSource,
              ...(
                ["whiteboard_json", "notes", "table"] as PrimaryScriptSource[]
              ).filter((k) => k !== primaryScriptSource),
            ];

            return (
              <main
                className={`w-full flex-1 px-2 py-2 sm:px-3 md:px-6 md:py-3 ${
                  useHorizontalGrid
                    ? "grid grid-cols-1 lg:grid-cols-2 gap-2.5 sm:gap-4 items-start"
                    : "flex flex-col gap-2.5 sm:gap-4"
                }`}
              >
                {/* Mobile Segmented Workspace Mode Switcher (< md) */}
                <div className="md:hidden col-span-full flex items-center p-1 rounded-xl glass-subtle border border-border/80 w-full">
                  {(
                    [
                      { id: "whiteboard_json", label: "WB JSON" },
                      { id: "notes", label: "Notes" },
                      { id: "table", label: "Table" },
                    ] as const
                  ).map((tab) => {
                    const isActive = mobileWorkspaceMode === tab.id;
                    const isPrimary = primaryScriptSource === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setMobileWorkspaceMode(tab.id)}
                        className={`flex-1 min-h-[36px] rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                          isActive
                            ? "bg-primary text-primary-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <span>{tab.label}</span>
                        {isPrimary && (
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isActive ? "bg-primary-foreground" : "bg-primary"
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                {orderedKeys.map((key) => sectionMap[key])}
              </main>
            );
          })()}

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

          {/* Studio Footer */}
          <footer className="hidden md:block w-full text-center text-xs text-muted-foreground py-3 font-mono border-t border-border px-4">
            ContentPipe • The Scripting Environment & Teleprompter
          </footer>
        </>
      )}
    </div>
  );
}
