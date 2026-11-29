import { TaskStatus } from "@/types/database";

export interface UnifiedWorkflowTask {
  id: string;
  task_name: string;
  normalized_key: string;
  sequence_order: number;
  n_days_offset: number;
  team_buffer_days: number;
  team_final_buffer_days: number;
  is_hidden: boolean;
  color?: string | null;
  update_mode?: "manual" | "automatic";
  automation_trigger?: string | null;
  automation_role_id?: string | null;
  require_closure_link?: boolean;
  hasMixedOffsets?: boolean;
}

export type SortColumnKey =
  | "content_id"
  | "series"
  | "title"
  | "publish_date"
  | "misc_tasks"
  | "action_items"
  | "archive"
  | `stage:${string}`;

export interface SortRule {
  key: SortColumnKey;
  direction: "asc" | "desc";
}

export type OpenSlotsMode = "all" | "next_30d" | "none";

export type QuickPresetKey = "all" | "delayed" | "near" | "ready_archive";

export type GroupByKey = "none" | "series" | "brand" | "stage" | "month";

export interface SavedTrackerView {
  id: string;
  name: string;
  brandScope?: string | null;
  seriesScope?: string | null;
  viewMode?: "active" | "archive";
  groupBy: GroupByKey;
  sortRules: SortRule[];
  columnFilters: MatrixColumnFilters;
  searchQuery?: string;
}

export interface RowGroupBucket<T> {
  key: string;
  label: string;
  brandName?: string | null;
  color?: string | null;
  icon?: string | null;
  rows: T[];
}

const SAVED_VIEWS_STORAGE_KEY = "contentpipe:saved_tracker_views_v1";

export function loadSavedTrackerViews(): SavedTrackerView[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SAVED_VIEWS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveTrackerViews(views: SavedTrackerView[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SAVED_VIEWS_STORAGE_KEY, JSON.stringify(views));
  } catch {
    // ignore quota errors
  }
}

export function matchesSearchQuery(row: Record<string, any>, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;

  const dateStr = row.publish_date
    ? new Date(row.publish_date).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "";

  const fields: (string | null | undefined)[] = [
    row.title,
    row.unique_content_id,
    row.series_name,
    row.brand_name,
    row.remarks,
    row.published_url,
    dateStr,
  ];

  if (fields.some((f) => f && f.toLowerCase().includes(q))) {
    return true;
  }

  if (Array.isArray(row.custom_action_items)) {
    return row.custom_action_items.some(
      (ai: any) => typeof ai?.text === "string" && ai.text.toLowerCase().includes(q)
    );
  }

  return false;
}

export function groupUnifiedRows<T extends Record<string, any>>(
  rows: T[],
  groupBy: GroupByKey,
  getBottleneckStage: (row: T) => { key: string; label: string; color?: string | null }
): RowGroupBucket<T>[] {
  if (groupBy === "none") {
    return [{ key: "all", label: "All Rows", rows }];
  }

  const buckets = new Map<string, RowGroupBucket<T>>();

  for (const row of rows) {
    let key = "";
    let label = "";
    let brandName: string | null | undefined = null;
    let color: string | null | undefined = null;
    let icon: string | null | undefined = null;

    if (groupBy === "series") {
      key = row.series_id || "default";
      label = row.series_name || "Default Series";
      brandName = row.brand_name || null;
      color = row.brand_color || null;
      icon = row.series_icon ?? null;
    } else if (groupBy === "brand") {
      key = row.brand_id || "none";
      label = row.brand_name || "Unassigned Brand";
      color = row.brand_color || "#6366f1";
    } else if (groupBy === "month") {
      const d = new Date(row.publish_date);
      if (Number.isNaN(d.getTime())) {
        key = "unknown";
        label = "Unscheduled";
      } else {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        key = `${y}-${m}`;
        label = d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
      }
    } else if (groupBy === "stage") {
      const stage = getBottleneckStage(row);
      key = stage.key;
      label = stage.label;
      color = stage.color ?? null;
    }

    const existing = buckets.get(key);
    if (existing) {
      existing.rows.push(row);
    } else {
      buckets.set(key, { key, label, brandName, color, icon, rows: [row] });
    }
  }

  const result = Array.from(buckets.values());
  if (groupBy === "month") {
    result.sort((a, b) => a.key.localeCompare(b.key));
  }
  return result;
}

export interface MatrixColumnFilters {
  seriesIds: string[]; // empty = all
  slotType: "all" | "registered" | "placeholders";
  stageFilters: Record<
    string,
    {
      statuses: TaskStatus[]; // empty = all
      timings: ("delayed" | "near" | "on_track")[]; // empty = all
    }
  >;
  archiveFilter: "all" | "eligible" | "locked";
}

export const EMPTY_MATRIX_FILTERS: MatrixColumnFilters = {
  seriesIds: [],
  slotType: "all",
  stageFilters: {},
  archiveFilter: "all",
};

/**
 * Merges workflow stages across one or more series into a single unified list.
 * - Case-insensitive matching ("Script" and "script" -> single shared column).
 * - Anchors "ideation" first and "publish" last.
 * - Preserves relative topological ordering across series.
 */
export function buildUnifiedWorkflowColumns(
  seriesList: any[],
  isCreator: boolean,
  fallbackPermissions?: any
): UnifiedWorkflowTask[] {
  const byKey = new Map<
    string,
    {
      rep: any;
      orderSum: number;
      count: number;
      offsets: Set<number>;
    }
  >();

  // Track directed edges (a -> b) to preserve step sequence across series
  const edges = new Map<string, Set<string>>();

  for (const series of seriesList) {
    if (!series?.workflow_tasks) continue;
    const visible = [...series.workflow_tasks]
      .filter((t: any) => !t.is_hidden)
      .sort((a: any, b: any) => (a.sequence_order ?? 0) - (b.sequence_order ?? 0));

    let prevKey: string | null = null;
    for (let i = 0; i < visible.length; i++) {
      const t = visible[i];
      const key = String(t.task_name || "").trim().toLowerCase();
      if (!key) continue;

      if (!isCreator && fallbackPermissions?.tasks?.[key] === "none") {
        continue;
      }

      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, {
          rep: t,
          orderSum: t.sequence_order ?? i + 1,
          count: 1,
          offsets: new Set([Number(t.n_days_offset ?? 0)]),
        });
      } else {
        existing.orderSum += t.sequence_order ?? i + 1;
        existing.count += 1;
        existing.offsets.add(Number(t.n_days_offset ?? 0));
      }

      if (prevKey && prevKey !== key) {
        const set = edges.get(prevKey) || new Set<string>();
        set.add(key);
        edges.set(prevKey, set);
      }
      prevKey = key;
    }
  }

  const allKeys = Array.from(byKey.keys());
  const middleKeys = allKeys.filter((k) => k !== "ideation" && k !== "publish");

  // Topological sort on middleKeys using recorded relative order + avg sequence_order tiebreaker
  const inDegree = new Map<string, number>();
  for (const k of middleKeys) inDegree.set(k, 0);
  for (const k of middleKeys) {
    const nexts = edges.get(k);
    if (!nexts) continue;
    for (const nxt of nexts) {
      if (inDegree.has(nxt)) {
        inDegree.set(nxt, (inDegree.get(nxt) || 0) + 1);
      }
    }
  }

  const avgOrder = (k: string) => {
    const entry = byKey.get(k)!;
    return entry.orderSum / Math.max(1, entry.count);
  };

  const orderedMiddle: string[] = [];
  const queue = middleKeys
    .filter((k) => (inDegree.get(k) || 0) === 0)
    .sort((a, b) => avgOrder(a) - avgOrder(b));
  const visited = new Set<string>();

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (visited.has(curr)) continue;
    visited.add(curr);
    orderedMiddle.push(curr);

    const nexts = edges.get(curr);
    if (nexts) {
      for (const nxt of nexts) {
        if (!inDegree.has(nxt)) continue;
        const nextDeg = (inDegree.get(nxt) || 0) - 1;
        inDegree.set(nxt, nextDeg);
        if (nextDeg <= 0) {
          queue.push(nxt);
        }
      }
      queue.sort((a, b) => avgOrder(a) - avgOrder(b));
    }
  }

  // Fallback for any cycle keys
  const remaining = middleKeys
    .filter((k) => !visited.has(k))
    .sort((a, b) => avgOrder(a) - avgOrder(b));

  const finalKeys: string[] = [
    ...(byKey.has("ideation") ? ["ideation"] : []),
    ...orderedMiddle,
    ...remaining,
    ...(byKey.has("publish") ? ["publish"] : []),
  ];

  return finalKeys.map((key, idx) => {
    const entry = byKey.get(key)!;
    const t = entry.rep;
    return {
      id: t.id || `unified_${key}`,
      task_name: t.task_name,
      normalized_key: key,
      sequence_order: idx + 1,
      n_days_offset: t.n_days_offset ?? 1,
      team_buffer_days: t.team_buffer_days ?? 0,
      team_final_buffer_days: t.team_final_buffer_days ?? 0,
      is_hidden: false,
      color: t.color,
      update_mode: t.update_mode || "manual",
      automation_trigger: t.automation_trigger || null,
      automation_role_id: t.automation_role_id || null,
      require_closure_link: Boolean(t.require_closure_link),
      hasMixedOffsets: entry.offsets.size > 1,
    };
  });
}

export function getDeadlineDiffDays(targetIso?: string | null): number | null {
  if (!targetIso) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(targetIso);
  due.setHours(0, 0, 0, 0);
  return Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function getDeadlineTimingBucket(
  targetIso?: string | null,
  status?: TaskStatus
): "delayed" | "near" | "on_track" {
  if (!targetIso || status === "done") return "on_track";
  const diffDays = getDeadlineDiffDays(targetIso);
  if (diffDays === null) return "on_track";
  if (diffDays < 0) return "delayed";
  if (diffDays <= 7) return "near";
  return "on_track";
}

export function hasActiveMatrixFilters(
  filters: MatrixColumnFilters
): boolean {
  if (filters.seriesIds.length > 0) return true;
  if (filters.slotType !== "all") return true;
  if (filters.archiveFilter !== "all") return true;
  for (const f of Object.values(filters.stageFilters)) {
    if (f.statuses.length > 0 || f.timings.length > 0) return true;
  }
  return false;
}

/**
 * Multi-level comparator supporting 3-state Asc -> Desc -> Clear column sorting.
 */
export function sortUnifiedRows<T extends Record<string, any>>(
  rows: T[],
  sortRules: SortRule[],
  getStageInfo: (
    row: T,
    taskKey: string
  ) => {
    hasStage: boolean;
    status: TaskStatus;
    urgencyTargetIso?: string | null;
    isArchiveEligible: boolean;
  }
): T[] {
  if (sortRules.length === 0) {
    // Default chronological publish date order
    return [...rows].sort(
      (a, b) => new Date(a.publish_date).getTime() - new Date(b.publish_date).getTime()
    );
  }

  return [...rows].sort((a, b) => {
    for (const rule of sortRules) {
      const dir = rule.direction === "asc" ? 1 : -1;
      let cmp = 0;

      if (rule.key === "publish_date") {
        cmp = new Date(a.publish_date).getTime() - new Date(b.publish_date).getTime();
      } else if (rule.key === "content_id") {
        const aId = a.unique_content_id || "\uffff";
        const bId = b.unique_content_id || "\uffff";
        cmp = aId.localeCompare(bId, undefined, { numeric: true, sensitivity: "base" });
      } else if (rule.key === "series") {
        const aS = `${a.brand_name || ""} ${a.series_name || ""}`.trim();
        const bS = `${b.brand_name || ""} ${b.series_name || ""}`.trim();
        cmp = aS.localeCompare(bS, undefined, { sensitivity: "base" });
      } else if (rule.key === "title") {
        const aT = a.title?.trim() || "\uffff";
        const bT = b.title?.trim() || "\uffff";
        cmp = aT.localeCompare(bT, undefined, { sensitivity: "base" });
      } else if (rule.key === "misc_tasks") {
        const ratio = (r: any) => {
          const total = r.series_config?.misc_tasks?.length ?? r.misc_tasks_status?.length ?? 0;
          if (total === 0) return 1;
          const done = (r.misc_tasks_status || []).filter((m: any) => m.is_done).length;
          return done / total;
        };
        cmp = ratio(a) - ratio(b);
      } else if (rule.key === "action_items") {
        const openCount = (r: any) =>
          (r.custom_action_items || []).filter((ai: any) => !ai.is_closed).length;
        cmp = openCount(a) - openCount(b);
      } else if (rule.key === "archive") {
        const rank = (r: any) => (r.is_archived ? 3 : r.is_archive_eligible ? 0 : r.title ? 1 : 2);
        cmp = rank(a) - rank(b);
      } else if (rule.key.startsWith("stage:")) {
        const taskKey = rule.key.slice("stage:".length);
        const sa = getStageInfo(a, taskKey);
        const sb = getStageInfo(b, taskKey);

        // Priority rank: Delayed (0) -> Near (1) -> Revision (2) -> Pending (3) -> Under Review (4) -> Done (5) -> N/A (6)
        const getStageRank = (s: typeof sa) => {
          if (!s.hasStage) return 6;
          if (s.status === "done") return 5;
          const timing = getDeadlineTimingBucket(s.urgencyTargetIso, s.status);
          if (timing === "delayed") return 0;
          if (timing === "near") return 1;
          if (s.status === "revision_needed") return 2;
          if (s.status === "under_review") return 4;
          return 3;
        };

        cmp = getStageRank(sa) - getStageRank(sb);
        if (cmp === 0) {
          const da = sa.urgencyTargetIso ? new Date(sa.urgencyTargetIso).getTime() : Infinity;
          const db = sb.urgencyTargetIso ? new Date(sb.urgencyTargetIso).getTime() : Infinity;
          cmp = da - db;
        }
      }

      if (cmp !== 0) return cmp * dir;
    }

    // Stable secondary tiebreaker: publish date ascending
    return new Date(a.publish_date).getTime() - new Date(b.publish_date).getTime();
  });
}
