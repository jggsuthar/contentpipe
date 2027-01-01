import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { verifyPermission } from "@/lib/api-guard";

export async function POST(req: NextRequest) {
  const guard = await verifyPermission("tracker:row:move_slot");
  if (!guard.authorized) return guard.response;

  try {
    const body = await req.json();
    const {
      source_item_id,
      source_publish_date,
      target_item_id,
      target_publish_date,
    } = body;

    if (!source_item_id && !target_item_id) {
      return NextResponse.json(
        { error: "source_item_id or target_item_id is required" },
        { status: 400 }
      );
    }

    const isSourceRealDbId =
      Boolean(source_item_id) && !String(source_item_id).startsWith("placeholder_");
    const isTargetRealDbId =
      Boolean(target_item_id) && !String(target_item_id).startsWith("placeholder_");

    const [sourceItem, targetItem] = await Promise.all([
      isSourceRealDbId
        ? prisma.contentItem.findUnique({
            where: { id: source_item_id },
            include: {
              task_instances: true,
              content_type: { include: { workflow_tasks: true } },
            },
          })
        : Promise.resolve(null),
      isTargetRealDbId
        ? prisma.contentItem.findUnique({
            where: { id: target_item_id },
            include: {
              task_instances: true,
              content_type: { include: { workflow_tasks: true } },
            },
          })
        : Promise.resolve(null),
    ]);

    const checkLocked = (item: typeof sourceItem): string | null => {
      if (!item) return null;
      if (item.is_manual_publish_date) {
        return `"${item.title || item.unique_content_id || "Video"}" is pinned to a manual date and cannot be swapped.`;
      }
      const visibleTasks = (item.content_type?.workflow_tasks || []).filter(
        (wt) => !wt.is_hidden
      );
      const publishInst = item.task_instances.find(
        (ti) => ti.task_name.toLowerCase() === "publish"
      );
      if (publishInst?.status === "done") {
        return `"${item.title || item.unique_content_id || "Video"}" is already published and cannot be swapped.`;
      }
      if (item.publish_date && visibleTasks.length > 0) {
        const prior = visibleTasks.filter(
          (wt) => wt.task_name.toLowerCase() !== "publish"
        );
        const allDone =
          prior.length > 0 &&
          prior.every((wt) => {
            const k = wt.task_name.toLowerCase();
            if (k === "ideation") return Boolean(item.title && item.unique_content_id);
            return (
              item.task_instances.find((ti) => ti.task_name.toLowerCase() === k)
                ?.status === "done"
            );
          });
        const now = new Date();
        const todayKey = new Date(
          Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0)
        )
          .toISOString()
          .split("T")[0];
        const pubKey = new Date(item.publish_date).toISOString().split("T")[0];
        if (allDone && todayKey >= pubKey) {
          return `"${item.title || item.unique_content_id || "Video"}" is already published and cannot be swapped.`;
        }
      }
      return null;
    };

    const srcLockErr = checkLocked(sourceItem);
    if (srcLockErr) {
      return NextResponse.json({ error: srcLockErr }, { status: 400 });
    }
    const tgtLockErr = checkLocked(targetItem);
    if (tgtLockErr) {
      return NextResponse.json({ error: tgtLockErr }, { status: 400 });
    }

    if (sourceItem && targetItem) {
      if (sourceItem.content_type_id !== targetItem.content_type_id) {
        return NextResponse.json(
          { error: "Cannot swap slots across different Content Series" },
          { status: 400 }
        );
      }

      const undo_snapshot = [
        ...(sourceItem.publish_date
          ? [
              {
                id: sourceItem.id,
                publish_date: sourceItem.publish_date.toISOString(),
                is_manual_publish_date: Boolean(sourceItem.is_manual_publish_date),
              },
            ]
          : []),
        ...(targetItem.publish_date
          ? [
              {
                id: targetItem.id,
                publish_date: targetItem.publish_date.toISOString(),
                is_manual_publish_date: Boolean(targetItem.is_manual_publish_date),
              },
            ]
          : []),
      ];

      // Swap publish dates and preserve each slot's manual-date flag on the date slot
      const sourceDate = sourceItem.publish_date;
      const destDate = targetItem.publish_date;
      const sourceManual = sourceItem.is_manual_publish_date;
      const destManual = targetItem.is_manual_publish_date;

      await prisma.$transaction([
        prisma.contentItem.update({
          where: { id: sourceItem.id },
          data: { publish_date: destDate, is_manual_publish_date: destManual },
        }),
        prisma.contentItem.update({
          where: { id: targetItem.id },
          data: { publish_date: sourceDate, is_manual_publish_date: sourceManual },
        }),
      ]);

      return NextResponse.json({
        success: true,
        message: "Swapped video contents between slots",
        undo_snapshot,
      });
    }

    // Symmetrical move: either real source -> empty target OR empty source -> real target
    if (sourceItem && !targetItem) {
      if (!target_publish_date) {
        return NextResponse.json(
          { error: "target_publish_date is required when moving to an empty slot" },
          { status: 400 }
        );
      }

      const undo_snapshot = sourceItem.publish_date
        ? [
            {
              id: sourceItem.id,
              publish_date: sourceItem.publish_date.toISOString(),
              is_manual_publish_date: Boolean(sourceItem.is_manual_publish_date),
            },
          ]
        : [];

      const updated = await prisma.contentItem.update({
        where: { id: sourceItem.id },
        data: {
          publish_date: new Date(target_publish_date),
          is_manual_publish_date: false,
        },
      });

      return NextResponse.json({
        success: true,
        message: "Moved video to open slot",
        item: updated,
        undo_snapshot,
      });
    }

    if (!sourceItem && targetItem) {
      if (!source_publish_date) {
        return NextResponse.json(
          { error: "source_publish_date is required when swapping an empty slot with a video" },
          { status: 400 }
        );
      }

      const undo_snapshot = targetItem.publish_date
        ? [
            {
              id: targetItem.id,
              publish_date: targetItem.publish_date.toISOString(),
              is_manual_publish_date: Boolean(targetItem.is_manual_publish_date),
            },
          ]
        : [];

      const updated = await prisma.contentItem.update({
        where: { id: targetItem.id },
        data: {
          publish_date: new Date(source_publish_date),
          is_manual_publish_date: false,
        },
      });

      return NextResponse.json({
        success: true,
        message: "Moved video to open slot",
        item: updated,
        undo_snapshot,
      });
    }

    // Both slots are empty cadence placeholders
    return NextResponse.json({
      success: true,
      noop: true,
      message: "Both slots are open cadence slots",
    });
  } catch (error) {
    console.error("Error swapping tracker slots:", error);
    return NextResponse.json({ error: "Failed to swap tracker slots" }, { status: 500 });
  }
}
