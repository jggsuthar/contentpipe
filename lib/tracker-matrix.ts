import { generateFuturePublishDates, checkDateCadenceMatch } from "@/lib/cadence";
import { getRoleConfigForContentType } from "@/lib/permissions";
import {
  calculateTaskTargetDates,
  checkArchiveEligibility,
  WorkflowTaskDefinition,
} from "@/lib/task-engine";

export function parseUploadDays(rawUploadDays: string | null | undefined): string[] {
  try {
    const parsed = JSON.parse(rawUploadDays || '["Tuesday"]');
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : ["Tuesday"];
  } catch {
    return ["Tuesday"];
  }
}

export function toWorkflowTaskDefs(workflowTasks: any[]): WorkflowTaskDefinition[] {
  return workflowTasks.map((t) => ({
    id: t.id,
    task_name: t.task_name,
    sequence_order: t.sequence_order,
    n_days_offset: t.n_days_offset,
    team_buffer_days: t.team_buffer_days,
    team_final_buffer_days: t.team_final_buffer_days,
    is_hidden: t.is_hidden,
    color: t.color,
    update_mode: (t.update_mode as any) || "manual",
    automation_trigger: (t.automation_trigger as any) || null,
    automation_role_id: t.automation_role_id || null,
    require_closure_link: Boolean(t.require_closure_link),
  }));
}

export function buildSeriesIndexPermissions(
  isCreator: boolean,
  userProfile: any,
  seriesId: string
) {
  const activeConfig = getRoleConfigForContentType(userProfile?.permissions, seriesId);
  const archiveAccess = isCreator ? "edit" : activeConfig.index?.archive || "none";
  const scriptStudioAccess = isCreator ? "edit" : activeConfig.script_studio?.access || "none";

  const indexPermissions = isCreator
    ? {
        content_name: "edit",
        task_target_date: "view",
        archive: "edit",
        script_studio_access: "edit",
        tasks: {},
      }
    : {
        content_name:
          activeConfig.index?.content_name ||
          (userProfile?.permissions?.can_edit ? "edit" : "view"),
        task_target_date: activeConfig.index?.task_target_date || "view",
        archive: archiveAccess,
        script_studio_access: scriptStudioAccess,
        tasks: activeConfig.index?.tasks || {},
      };

  const effectivePermissions: string[] = isCreator
    ? ["admin:super"]
    : userProfile?.permissions?.effective_permissions || [];

  const userTasks: string[] = isCreator
    ? ["ALL"]
    : userProfile?.permissions?.submission_tasks &&
      userProfile.permissions.submission_tasks.length > 0
    ? userProfile.permissions.submission_tasks
    : userProfile?.permissions?.submission_task
    ? [userProfile.permissions.submission_task]
    : [];

  const canInputIdeation =
    isCreator ||
    indexPermissions.content_name === "edit" ||
    effectivePermissions.includes("tracker:row:edit_title");

  const canChangePublish =
    isCreator ||
    (indexPermissions.tasks as Record<string, string> | undefined)?.["publish"] === "edit" ||
    effectivePermissions.includes("tracker:task:status_any") ||
    (effectivePermissions.includes("tracker:task:status_own") &&
      userTasks.some((t) => t.toLowerCase() === "publish"));

  return {
    archiveAccess,
    indexPermissions,
    canInputIdeation,
    canChangePublish,
    submissionTasks: userTasks,
    effectivePermissions,
  };
}

export function formatTrackerRowItem(
  item: any,
  series: any,
  workflowTaskDefs: WorkflowTaskDefinition[],
  parsedUploadDays: string[]
) {
  const pDate = new Date(item.publish_date);
  const targetDatesMap = calculateTaskTargetDates(pDate, workflowTaskDefs);

  const taskTargetDates: Record<
    string,
    {
      worst_case: string;
      team: string;
      team_1st: string;
      team_final: string;
    }
  > = {};

  targetDatesMap.forEach((dates, key) => {
    taskTargetDates[key] = {
      worst_case: dates.target_date_worst_case.toISOString(),
      team: dates.target_date_team.toISOString(),
      team_1st: dates.target_date_team_1st.toISOString(),
      team_final: dates.target_date_team_final.toISOString(),
    };
  });

  const taskInstances = (item.task_instances || []).map((ti: any) => {
    const key = ti.task_name.toLowerCase();
    const dates = taskTargetDates[key];
    return {
      id: ti.id,
      task_name: ti.task_name,
      status: ti.status,
      target_date_worst_case: dates ? dates.worst_case : null,
      target_date_team: dates ? dates.team : null,
      target_date_team_1st: dates ? dates.team_1st : null,
      target_date_team_final: dates ? dates.team_final : null,
    };
  });

  const visibleTasks = workflowTaskDefs.filter((t) => !t.is_hidden);
  const publishTaskDef = visibleTasks.find((t) => t.task_name.toLowerCase() === "publish");
  let isPublishDone = false;

  if (publishTaskDef) {
    const publishIdx = visibleTasks.findIndex((t) => t.id === publishTaskDef.id);
    const priorTasks = visibleTasks.slice(0, publishIdx);

    let allPriorDone = true;
    for (const prior of priorTasks) {
      const priorKey = prior.task_name.toLowerCase();
      if (priorKey === "ideation") {
        if (!item.title || !item.unique_content_id) {
          allPriorDone = false;
          break;
        }
      } else {
        const inst = taskInstances.find((ti: any) => ti.task_name.toLowerCase() === priorKey);
        if (inst?.status !== "done") {
          allPriorDone = false;
          break;
        }
      }
    }

    const today = new Date();
    const todayUtcDay = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
    const pubDateObj = new Date(item.publish_date);
    const pubUtcDay = Date.UTC(
      pubDateObj.getUTCFullYear(),
      pubDateObj.getUTCMonth(),
      pubDateObj.getUTCDate()
    );
    const pubDatePassed = todayUtcDay >= pubUtcDay;

    isPublishDone = allPriorDone && pubDatePassed;

    const pubInstanceIdx = taskInstances.findIndex(
      (ti: any) => ti.task_name.toLowerCase() === "publish"
    );
    if (pubInstanceIdx >= 0) {
      taskInstances[pubInstanceIdx].status = isPublishDone ? "done" : "not_done";
    } else {
      taskInstances.push({
        id: `pub_${item.id}`,
        task_name: publishTaskDef.task_name,
        status: isPublishDone ? "done" : "not_done",
        target_date_worst_case: taskTargetDates["publish"]?.worst_case || null,
        target_date_team: taskTargetDates["publish"]?.team || null,
        target_date_team_1st: taskTargetDates["publish"]?.team_1st || null,
        target_date_team_final: taskTargetDates["publish"]?.team_final || null,
      });
    }
  }

  let miscStatuses: { task_name: string; is_done: boolean }[] = [];
  try {
    miscStatuses = JSON.parse(item.misc_tasks_status || "[]");
  } catch {
    miscStatuses = [];
  }

  const currentStatuses = taskInstances.map((t: any) => ({
    task_name: t.task_name,
    status: t.status,
  }));
  if (item.title && !currentStatuses.some((t: any) => t.task_name.toLowerCase() === "ideation")) {
    currentStatuses.push({ task_name: "Ideation", status: "done" });
  }

  const eligibility = checkArchiveEligibility(
    item.publish_date,
    workflowTaskDefs,
    currentStatuses,
    miscStatuses,
    series.misc_tasks || []
  );

  const cadenceMatch = checkDateCadenceMatch(item.publish_date, {
    cadence_type: series.cadence_type as any,
    cadence_start_date: series.cadence_start_date,
    upload_days: parsedUploadDays,
  });

  return {
    id: item.id,
    is_placeholder: !item.title,
    is_manual_publish_date: Boolean(item.is_manual_publish_date),
    cadence_match: cadenceMatch,
    unique_content_id: item.unique_content_id,
    title: item.title || "",
    ideation_date: item.ideation_date,
    publish_date: item.publish_date,
    is_archived: item.is_archived,
    remarks: item.remarks || "",
    published_url: item.published_url || null,
    custom_action_items: JSON.parse(item.custom_action_items || "[]"),
    task_instances: taskInstances,
    task_target_dates: taskTargetDates,
    misc_tasks_status: miscStatuses,
    is_archive_eligible: eligibility.isEligible,
    archive_missing_requirements: eligibility.missingRequirements,
    has_script: !!item.script,
    has_content: Boolean(
      (item.drive_folders && item.drive_folders !== "{}") ||
        (item.raw_assets && item.raw_assets !== "[]")
    ),
    is_published: isPublishDone,
    submission_count: item.submissions ? item.submissions.length : 0,
  };
}

export function buildActiveMatrixRows(
  series: any,
  existingActiveItems: any[],
  horizonMonths: number,
  archivedItemsOrDates: any[] = []
) {
  const parsedUploadDays = parseUploadDays(series.upload_days);
  const workflowTaskDefs = toWorkflowTaskDefs(series.workflow_tasks || []);

  const futureDates = generateFuturePublishDates(
    {
      cadence_type: series.cadence_type as any,
      cadence_start_date: series.cadence_start_date,
      upload_days: parsedUploadDays,
    },
    horizonMonths
  );

  let skippedDates: string[] = [];
  try {
    skippedDates = JSON.parse(series.skipped_publish_dates || "[]");
  } catch {
    skippedDates = [];
  }

  const normalizedSkippedDates = new Set<string>();
  for (const raw of skippedDates) {
    if (typeof raw !== "string") continue;
    const match = raw.match(/(\d{4}-\d{2}-\d{2})$/);
    normalizedSkippedDates.add(match ? match[1] : raw);
  }

  const archivedDateKeys = new Set<string>();
  for (const entry of archivedItemsOrDates) {
    if (!entry) continue;
    const rawDate =
      typeof entry === "string" || entry instanceof Date ? entry : entry.publish_date;
    if (!rawDate) continue;
    const d = new Date(rawDate);
    if (Number.isNaN(d.getTime())) continue;
    archivedDateKeys.add(d.toISOString().split("T")[0]);
    // Also guard legacy timestamps saved as IST midnight (18:30Z of previous UTC day)
    if (d.getUTCHours() >= 18) {
      const shifted = new Date(d.getTime() + 6 * 60 * 60 * 1000);
      archivedDateKeys.add(shifted.toISOString().split("T")[0]);
    }
  }

  const filteredFutureDates = futureDates.filter((d) => {
    const dateKey = d.toISOString().split("T")[0];
    return !normalizedSkippedDates.has(dateKey) && !archivedDateKeys.has(dateKey);
  });

  const itemsByDateKey = new Map<string, any[]>();
  existingActiveItems.forEach((item) => {
    if (!item.publish_date) return;
    const dateKey = new Date(item.publish_date).toISOString().split("T")[0];
    const list = itemsByDateKey.get(dateKey) || [];
    list.push(item);
    itemsByDateKey.set(dateKey, list);
  });

  const matrixRows: any[] = [];

  for (const pDate of filteredFutureDates) {
    const dateKey = pDate.toISOString().split("T")[0];
    const existingList = itemsByDateKey.get(dateKey);

    if (existingList && existingList.length > 0) {
      for (const existing of existingList) {
        matrixRows.push(
          formatTrackerRowItem(existing, series, workflowTaskDefs, parsedUploadDays)
        );
      }
      itemsByDateKey.delete(dateKey);
    } else {
      const targetDatesMap = calculateTaskTargetDates(pDate, workflowTaskDefs);
      const taskTargetDates: Record<
        string,
        { worst_case: string; team: string; team_1st: string; team_final: string }
      > = {};
      targetDatesMap.forEach((dates, key) => {
        taskTargetDates[key] = {
          worst_case: dates.target_date_worst_case.toISOString(),
          team: dates.target_date_team.toISOString(),
          team_1st: dates.target_date_team_1st.toISOString(),
          team_final: dates.target_date_team_final.toISOString(),
        };
      });

      matrixRows.push({
        id: `placeholder_${series.id}_${dateKey}`,
        is_placeholder: true,
        is_manual_publish_date: false,
        cadence_match: {
          matches: true,
          reason: `Autogenerated from cadence timetable (${parsedUploadDays.join(", ")})`,
          expectedDaysStr: parsedUploadDays.join(", "),
        },
        unique_content_id: null,
        title: "",
        ideation_date: null,
        publish_date: pDate,
        is_archived: false,
        remarks: "",
        published_url: null,
        custom_action_items: [],
        task_instances: [],
        task_target_dates: taskTargetDates,
        misc_tasks_status: [],
        is_archive_eligible: false,
        archive_missing_requirements: ["Empty placeholder slot"],
        has_script: false,
        has_content: false,
        is_published: false,
        submission_count: 0,
      });
    }
  }

  for (const [, orphanList] of itemsByDateKey) {
    for (const orphanItem of orphanList) {
      matrixRows.push(
        formatTrackerRowItem(orphanItem, series, workflowTaskDefs, parsedUploadDays)
      );
    }
  }

  matrixRows.sort(
    (a, b) => new Date(a.publish_date).getTime() - new Date(b.publish_date).getTime()
  );

  return matrixRows;
}

export function buildArchiveMatrixRows(series: any, archivedItems: any[]) {
  const parsedUploadDays = parseUploadDays(series.upload_days);
  const workflowTaskDefs = toWorkflowTaskDefs(series.workflow_tasks || []);
  return archivedItems.map((item) =>
    formatTrackerRowItem(item, series, workflowTaskDefs, parsedUploadDays)
  );
}
