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
        ? prisma.contentItem.findUnique({ where: { id: source_item_id } })
        : Promise.resolve(null),
      isTargetRealDbId
        ? prisma.contentItem.findUnique({ where: { id: target_item_id } })
        : Promise.resolve(null),
    ]);

    if (sourceItem && targetItem) {
      if (sourceItem.content_type_id !== targetItem.content_type_id) {
        return NextResponse.json(
          { error: "Cannot swap slots across different Content Series" },
          { status: 400 }
        );
      }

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
        message: "Swapped video contents between slots successfully",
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

      const updated = await prisma.contentItem.update({
        where: { id: sourceItem.id },
        data: {
          publish_date: new Date(target_publish_date),
          is_manual_publish_date: false,
        },
      });

      return NextResponse.json({
        success: true,
        message: "Moved video item to empty slot successfully",
        item: updated,
      });
    }

    if (!sourceItem && targetItem) {
      if (!source_publish_date) {
        return NextResponse.json(
          { error: "source_publish_date is required when swapping an empty slot with a video" },
          { status: 400 }
        );
      }

      const updated = await prisma.contentItem.update({
        where: { id: targetItem.id },
        data: {
          publish_date: new Date(source_publish_date),
          is_manual_publish_date: false,
        },
      });

      return NextResponse.json({
        success: true,
        message: "Moved video item to empty slot successfully",
        item: updated,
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
