import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { verifyPermission } from "@/lib/api-guard";
import { generateFuturePublishDates, CadenceConfig } from "@/lib/cadence";

export interface UndoSnapshotItem {
  id: string;
  publish_date: string;
  is_manual_publish_date: boolean;
}

function toUtcDateKey(value: Date | string): string {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  }
  return new Date(value).toISOString().split("T")[0];
}

function toUtcNoon(dateKey: string): Date {
  return new Date(`${dateKey}T12:00:00.000Z`);
}

function isAssignedContentItem(item: {
  title: string | null;
  unique_content_id: string | null;
}): boolean {
  return item.title !== null || item.unique_content_id !== null;
}

function isItemPublished(
  item: {
    title: string | null;
    unique_content_id: string | null;
    publish_date: Date | null;
    task_instances: { task_name: string; status: string }[];
  },
  visibleWorkflowTasks: { task_name: string }[]
): boolean {
  const publishInst = item.task_instances.find(
    (ti) => ti.task_name.toLowerCase() === "publish"
  );
  if (publishInst?.status === "done") return true;
  if (!item.publish_date) return false;

  const priorTasks = visibleWorkflowTasks.filter(
    (wt) => wt.task_name.toLowerCase() !== "publish"
  );
  const allPriorDone =
    priorTasks.length > 0 &&
    priorTasks.every((wt) => {
      const key = wt.task_name.toLowerCase();
      if (key === "ideation") {
        return Boolean(item.title && item.unique_content_id);
      }
      const inst = item.task_instances.find(
        (ti) => ti.task_name.toLowerCase() === key
      );
      return inst?.status === "done";
    });

  const now = new Date();
  const todayKey = toUtcDateKey(
    new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0))
  );
  const pubKey = toUtcDateKey(item.publish_date);

  return allPriorDone && todayKey >= pubKey;
}

function isItemLocked(
  item: {
    title: string | null;
    unique_content_id: string | null;
    publish_date: Date | null;
    is_manual_publish_date: boolean;
    task_instances: { task_name: string; status: string }[];
  },
  visibleWorkflowTasks: { task_name: string }[]
): boolean {
  return Boolean(item.is_manual_publish_date) || isItemPublished(item, visibleWorkflowTasks);
}

export async function POST(req: NextRequest) {
  const guard = await verifyPermission("tracker:row:move_slot");
  if (!guard.authorized) return guard.response;

  try {
    const body = await req.json();
    const { action } = body;

    // -------------------------------------------------------------
    // Action: UNDO — Atomically restore prior publish dates snapshot
    // -------------------------------------------------------------
    if (action === "undo") {
      const snapshot: UndoSnapshotItem[] = Array.isArray(body.snapshot)
        ? body.snapshot
        : [];
      if (snapshot.length === 0) {
        return NextResponse.json(
          { error: "Undo snapshot is empty" },
          { status: 400 }
        );
      }

      const validSnapshot = snapshot.filter(
        (s) => s && typeof s.id === "string" && typeof s.publish_date === "string"
      );

      await prisma.$transaction(
        validSnapshot.map((s) =>
          prisma.contentItem.update({
            where: { id: s.id },
            data: {
              publish_date: new Date(s.publish_date),
              is_manual_publish_date: Boolean(s.is_manual_publish_date),
            },
          })
        )
      );

      return NextResponse.json({
        success: true,
        restored_count: validSnapshot.length,
        message: `Restored ${validSnapshot.length} slot${validSnapshot.length === 1 ? "" : "s"}.`,
      });
    }

    const { content_type_id } = body;
    if (!content_type_id) {
      return NextResponse.json(
        { error: "content_type_id is required" },
        { status: 400 }
      );
    }

    const contentType = await prisma.contentType.findUnique({
      where: { id: content_type_id },
      include: {
        workflow_tasks: {
          orderBy: { sequence_order: "asc" },
        },
      },
    });

    if (!contentType) {
      return NextResponse.json(
        { error: "Content Series not found" },
        { status: 404 }
      );
    }

    const visibleWorkflowTasks = contentType.workflow_tasks.filter(
      (wt) => !wt.is_hidden
    );

    const activeItems = await prisma.contentItem.findMany({
      where: {
        content_type_id,
        is_archived: false,
        is_in_idea_bank: false,
        publish_date: { not: null },
      },
      include: {
        task_instances: true,
      },
      orderBy: { publish_date: "asc" },
    });

    type ActiveItem = (typeof activeItems)[number];

    const assignedItems = activeItems.filter((i) => isAssignedContentItem(i));
    const emptyPlaceholders = activeItems.filter((i) => !isAssignedContentItem(i));

    const lockedItems: ActiveItem[] = [];
    const regularItems: ActiveItem[] = [];

    for (const item of assignedItems) {
      if (isItemLocked(item, visibleWorkflowTasks)) {
        lockedItems.push(item);
      } else {
        regularItems.push(item);
      }
    }

    const lockedDateKeys = new Set(
      lockedItems
        .filter((i) => i.publish_date)
        .map((i) => toUtcDateKey(i.publish_date!))
    );

    // Build ordered list of movable cadence/regular date slots
    let parsedUploadDays: string[] = ["Tuesday"];
    try {
      parsedUploadDays = JSON.parse(contentType.upload_days || '["Tuesday"]');
    } catch {
      parsedUploadDays = ["Tuesday"];
    }

    let skippedDates: string[] = [];
    try {
      skippedDates = JSON.parse(contentType.skipped_publish_dates || "[]");
    } catch {
      skippedDates = [];
    }
    const skippedSet = new Set(skippedDates);

    const now = new Date();
    const todayNoon = new Date(
      Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0)
    );
    const earliestRegular = regularItems[0]?.publish_date
      ? toUtcNoon(toUtcDateKey(regularItems[0].publish_date))
      : todayNoon;
    const startAnchor =
      earliestRegular.getTime() < todayNoon.getTime()
        ? earliestRegular
        : todayNoon;

    const cadenceConfig: CadenceConfig = {
      cadence_type: contentType.cadence_type as CadenceConfig["cadence_type"],
      cadence_start_date: contentType.cadence_start_date,
      upload_days: parsedUploadDays,
      default_months_open: 12,
    };

    const generatedCadenceKeys = generateFuturePublishDates(
      cadenceConfig,
      12,
      startAnchor
    )
      .map((d) => toUtcDateKey(d))
      .filter((k) => !skippedSet.has(k) && !lockedDateKeys.has(k));

    const movableSet = new Set<string>(generatedCadenceKeys);
    for (const item of regularItems) {
      if (!item.publish_date) continue;
      const k = toUtcDateKey(item.publish_date);
      if (!lockedDateKeys.has(k)) {
        movableSet.add(k);
      }
    }

    const movableDateKeys = Array.from(movableSet).sort();

    // Map regular items by date key (primary occupant per slot)
    const itemByDateKey = new Map<string, ActiveItem>();
    for (const item of regularItems) {
      if (!item.publish_date) continue;
      const k = toUtcDateKey(item.publish_date);
      if (!itemByDateKey.has(k)) {
        itemByDateKey.set(k, item);
      }
    }

    const commitChanges = async (
      changes: { item: ActiveItem; newDateKey: string }[],
      message: string
    ) => {
      const effectiveChanges = changes.filter(
        (c) => toUtcDateKey(c.item.publish_date!) !== c.newDateKey
      );
      if (effectiveChanges.length === 0) {
        return NextResponse.json({
          success: true,
          noop: true,
          affected_count: 0,
          undo_snapshot: [],
          message: "No date changes were needed.",
        });
      }

      const undo_snapshot: UndoSnapshotItem[] = effectiveChanges.map((c) => ({
        id: c.item.id,
        publish_date: c.item.publish_date!.toISOString(),
        is_manual_publish_date: Boolean(c.item.is_manual_publish_date),
      }));

      const destKeys = new Set(effectiveChanges.map((c) => c.newDateKey));
      const emptyIdsToDelete = emptyPlaceholders
        .filter((p) => p.publish_date && destKeys.has(toUtcDateKey(p.publish_date)))
        .map((p) => p.id);

      await prisma.$transaction([
        ...(emptyIdsToDelete.length > 0
          ? [
              prisma.contentItem.deleteMany({
                where: { id: { in: emptyIdsToDelete } },
              }),
            ]
          : []),
        ...effectiveChanges.map((c) =>
          prisma.contentItem.update({
            where: { id: c.item.id },
            data: {
              publish_date: toUtcNoon(c.newDateKey),
              is_manual_publish_date: false,
            },
          })
        ),
      ]);

      return NextResponse.json({
        success: true,
        affected_count: effectiveChanges.length,
        undo_snapshot,
        message,
      });
    };

    // -------------------------------------------------------------
    // Action: NUDGE (▲ / ▼ 1 movable slot)
    // -------------------------------------------------------------
    if (action === "nudge") {
      const { item_id, direction } = body;
      if (!item_id || (direction !== "up" && direction !== "down")) {
        return NextResponse.json(
          { error: "item_id and direction ('up' | 'down') are required" },
          { status: 400 }
        );
      }

      const sourceItem = assignedItems.find((i) => i.id === item_id);
      if (!sourceItem || !sourceItem.publish_date) {
        return NextResponse.json(
          { error: "Video item not found in active series slots" },
          { status: 404 }
        );
      }

      if (isItemLocked(sourceItem, visibleWorkflowTasks)) {
        return NextResponse.json(
          {
            error: sourceItem.is_manual_publish_date
              ? "Manually-pinned dates cannot be moved up/down. Change date or run Organize Dates to return to cadence."
              : "Published videos cannot be reordered.",
          },
          { status: 400 }
        );
      }

      const srcDateKey = toUtcDateKey(sourceItem.publish_date);
      const srcIdx = movableDateKeys.indexOf(srcDateKey);
      if (srcIdx === -1) {
        return NextResponse.json(
          { error: "Could not locate current slot in series timeline." },
          { status: 400 }
        );
      }

      const targetIdx = direction === "up" ? srcIdx - 1 : srcIdx + 1;
      if (targetIdx < 0 || targetIdx >= movableDateKeys.length) {
        return NextResponse.json(
          { error: "Already at the boundary slot for this series." },
          { status: 400 }
        );
      }

      const targetDateKey = movableDateKeys[targetIdx];
      const occupant = itemByDateKey.get(targetDateKey);

      const changes: { item: ActiveItem; newDateKey: string }[] = [
        { item: sourceItem, newDateKey: targetDateKey },
      ];
      if (occupant && occupant.id !== sourceItem.id) {
        changes.push({ item: occupant, newDateKey: srcDateKey });
      }

      return await commitChanges(
        changes,
        `Moved "${sourceItem.title || sourceItem.unique_content_id || "video"}" ${direction} 1 slot`
      );
    }

    // -------------------------------------------------------------
    // Action: MOVE_PUSH_DOWN (Insert video at target & ripple sequence)
    // -------------------------------------------------------------
    if (action === "move_push_down") {
      const { source_item_id, target_publish_date } = body;
      if (!source_item_id || !target_publish_date) {
        return NextResponse.json(
          { error: "source_item_id and target_publish_date are required" },
          { status: 400 }
        );
      }

      const sourceItem = assignedItems.find((i) => i.id === source_item_id);
      if (!sourceItem || !sourceItem.publish_date) {
        return NextResponse.json(
          { error: "Source video not found" },
          { status: 404 }
        );
      }

      if (isItemLocked(sourceItem, visibleWorkflowTasks)) {
        return NextResponse.json(
          {
            error: sourceItem.is_manual_publish_date
              ? "Manually-pinned videos cannot be moved. Change date or run Organize Dates first."
              : "Published videos cannot be reordered.",
          },
          { status: 400 }
        );
      }

      const srcDateKey = toUtcDateKey(sourceItem.publish_date);
      const targetDateKey = toUtcDateKey(target_publish_date);

      if (lockedDateKeys.has(targetDateKey)) {
        return NextResponse.json(
          { error: "Cannot move onto a Published or Manually-pinned date slot." },
          { status: 400 }
        );
      }

      if (!movableDateKeys.includes(targetDateKey)) {
        movableDateKeys.push(targetDateKey);
        movableDateKeys.sort();
      }

      const srcIdx = movableDateKeys.indexOf(srcDateKey);
      const tgtIdx = movableDateKeys.indexOf(targetDateKey);

      if (srcIdx === tgtIdx) {
        return NextResponse.json({
          success: true,
          noop: true,
          affected_count: 0,
          undo_snapshot: [],
          message: "Video is already on that date.",
        });
      }

      const changes: { item: ActiveItem; newDateKey: string }[] = [];

      if (tgtIdx < srcIdx) {
        // Moving upward: place source at tgtIdx and ripple intermediate items forward by +1 slot
        changes.push({ item: sourceItem, newDateKey: movableDateKeys[tgtIdx] });
        let carry: ActiveItem | undefined = itemByDateKey.get(movableDateKeys[tgtIdx]);
        let cursor = tgtIdx + 1;

        while (carry && carry.id !== sourceItem.id && cursor <= srcIdx) {
          const nextOccupant =
            cursor === srcIdx ? undefined : itemByDateKey.get(movableDateKeys[cursor]);
          changes.push({ item: carry, newDateKey: movableDateKeys[cursor] });
          carry = nextOccupant;
          cursor++;
        }
      } else {
        // Moving downward: place source at tgtIdx and shift intermediate items upward by -1 slot
        changes.push({ item: sourceItem, newDateKey: movableDateKeys[tgtIdx] });
        let cursor = srcIdx + 1;
        while (cursor <= tgtIdx) {
          const itemAtCursor = itemByDateKey.get(movableDateKeys[cursor]);
          if (itemAtCursor && itemAtCursor.id !== sourceItem.id) {
            changes.push({
              item: itemAtCursor,
              newDateKey: movableDateKeys[cursor - 1],
            });
          }
          cursor++;
        }
      }

      const shiftedCount = changes.length;
      return await commitChanges(
        changes,
        `Moved "${sourceItem.title || sourceItem.unique_content_id || "video"}" (${shiftedCount} slot${shiftedCount === 1 ? "" : "s"} adjusted)`
      );
    }

    // -------------------------------------------------------------
    // Action: INSERT_GAP (Push this slot & all following down 1 slot)
    // -------------------------------------------------------------
    if (action === "insert_gap") {
      const { target_publish_date } = body;
      if (!target_publish_date) {
        return NextResponse.json(
          { error: "target_publish_date is required" },
          { status: 400 }
        );
      }

      const targetDateKey = toUtcDateKey(target_publish_date);
      if (lockedDateKeys.has(targetDateKey)) {
        return NextResponse.json(
          { error: "Cannot insert a gap on a Published or Manually-pinned date slot." },
          { status: 400 }
        );
      }

      const startOccupant = itemByDateKey.get(targetDateKey);
      if (!startOccupant) {
        return NextResponse.json({
          success: true,
          noop: true,
          affected_count: 0,
          undo_snapshot: [],
          message: "This slot is already open.",
        });
      }

      let cursor = movableDateKeys.indexOf(targetDateKey);
      if (cursor === -1) {
        return NextResponse.json(
          { error: "Target slot not found in series cadence timeline." },
          { status: 400 }
        );
      }

      const changes: { item: ActiveItem; newDateKey: string }[] = [];
      let carry: ActiveItem | undefined = startOccupant;
      cursor += 1;

      while (carry) {
        let destKey: string;
        if (cursor < movableDateKeys.length) {
          destKey = movableDateKeys[cursor];
        } else {
          const lastBase = toUtcNoon(
            movableDateKeys[movableDateKeys.length - 1] || targetDateKey
          );
          lastBase.setUTCDate(lastBase.getUTCDate() + 7);
          destKey = toUtcDateKey(lastBase);
          movableDateKeys.push(destKey);
        }

        const nextOccupant = itemByDateKey.get(destKey);
        changes.push({ item: carry, newDateKey: destKey });
        carry = nextOccupant;
        cursor += 1;
      }

      return await commitChanges(
        changes,
        `Opened gap & shifted ${changes.length} video${changes.length === 1 ? "" : "s"} down 1 slot`
      );
    }

    // -------------------------------------------------------------
    // Action: CLOSE_GAP (Reverse ripple pull — shift following videos up 1 slot)
    // -------------------------------------------------------------
    if (action === "close_gap") {
      const { target_publish_date } = body;
      if (!target_publish_date) {
        return NextResponse.json(
          { error: "target_publish_date is required" },
          { status: 400 }
        );
      }

      const targetDateKey = toUtcDateKey(target_publish_date);
      if (lockedDateKeys.has(targetDateKey)) {
        return NextResponse.json(
          { error: "Cannot close gap on a Published or Manually-pinned date slot." },
          { status: 400 }
        );
      }

      if (itemByDateKey.has(targetDateKey)) {
        return NextResponse.json(
          { error: "This slot is already occupied. Only open slots can pull videos up." },
          { status: 400 }
        );
      }

      if (!movableDateKeys.includes(targetDateKey)) {
        movableDateKeys.push(targetDateKey);
        movableDateKeys.sort();
      }

      const tgtIdx = movableDateKeys.indexOf(targetDateKey);
      if (tgtIdx === -1) {
        return NextResponse.json(
          { error: "Target slot not found in series cadence timeline." },
          { status: 400 }
        );
      }

      const changes: { item: ActiveItem; newDateKey: string }[] = [];
      for (let cursor = tgtIdx + 1; cursor < movableDateKeys.length; cursor++) {
        const occupant = itemByDateKey.get(movableDateKeys[cursor]);
        if (occupant) {
          changes.push({
            item: occupant,
            newDateKey: movableDateKeys[cursor - 1],
          });
        }
      }

      if (changes.length === 0) {
        return NextResponse.json({
          success: true,
          noop: true,
          affected_count: 0,
          undo_snapshot: [],
          message: "No upcoming videos below this slot to pull up.",
        });
      }

      return await commitChanges(
        changes,
        `Closed gap & pulled ${changes.length} video${changes.length === 1 ? "" : "s"} up 1 slot`
      );
    }

    return NextResponse.json(
      { error: `Unsupported reorder action: ${action}` },
      { status: 400 }
    );
  } catch (error) {
    console.error("Error reordering tracker slots:", error);
    return NextResponse.json(
      { error: "Failed to reorder tracker slots" },
      { status: 500 }
    );
  }
}
