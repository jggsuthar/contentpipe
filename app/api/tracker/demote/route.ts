import { NextRequest, NextResponse, after } from "next/server";
import prisma from "@/lib/prisma";
import { verifyPermission } from "@/lib/api-guard";
import { generateIdeaContentId } from "@/lib/id-generator";
import {
  deleteContentDriveFolder,
  renameContentDriveFolder,
} from "@/lib/google-drive";
import { DriveFolders } from "@/types/database";

function toUtcDateKey(value: Date | string): string {
  return new Date(value).toISOString().split("T")[0];
}

export async function POST(req: NextRequest) {
  const guard = await verifyPermission("idea:assign");
  if (!guard.authorized) return guard.response;

  try {
    const body = await req.json();
    const {
      item_id,
      delete_script = false,
      delete_drive = false,
    } = body as {
      item_id?: string;
      delete_script?: boolean;
      delete_drive?: boolean;
    };

    if (!item_id) {
      return NextResponse.json(
        { error: "item_id is required" },
        { status: 400 }
      );
    }

    const item = await prisma.contentItem.findUnique({
      where: { id: item_id },
      include: {
        script: { select: { id: true } },
        task_instances: true,
        content_type: {
          include: {
            workflow_tasks: { orderBy: { sequence_order: "asc" } },
          },
        },
      },
    });

    if (!item) {
      return NextResponse.json(
        { error: "Content item not found" },
        { status: 404 }
      );
    }

    if (item.is_in_idea_bank) {
      return NextResponse.json(
        { error: "Item is already in the Idea Bank." },
        { status: 400 }
      );
    }

    if (item.is_archived) {
      return NextResponse.json(
        { error: "Restore this archived video before sending it back to Idea Bank." },
        { status: 400 }
      );
    }

    // Prevent demoting already published videos
    const visibleTasks = (item.content_type?.workflow_tasks || []).filter(
      (wt) => !wt.is_hidden
    );
    const publishInst = item.task_instances.find(
      (ti) => ti.task_name.toLowerCase() === "publish"
    );
    if (publishInst?.status === "done") {
      return NextResponse.json(
        { error: "Already published videos cannot be sent back to Idea Bank." },
        { status: 400 }
      );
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
      const todayKey = toUtcDateKey(
        new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0))
      );
      if (allDone && todayKey >= toUtcDateKey(item.publish_date)) {
        return NextResponse.json(
          { error: "Already published videos cannot be sent back to Idea Bank." },
          { status: 400 }
        );
      }
    }

    // Always issue a fresh Idea Bank ID (ID-YYMMnnn) so the old Tracker ID is freed cleanly
    const newIdeaId = await generateIdeaContentId(null, new Date());

    // Optional Script deletion (unchecked by default)
    if (delete_script === true && item.script) {
      await prisma.script.delete({
        where: { id: item.script.id },
      });
    }

    // Optional Drive folder deletion vs lossless background rename (unchecked by default)
    let mainFolderId: string | null = null;
    try {
      const parsed: DriveFolders = JSON.parse(item.drive_folders || "{}");
      mainFolderId = parsed?.main_folder_id || null;
    } catch {
      mainFolderId = null;
    }

    if (delete_drive === true) {
      if (mainFolderId) {
        await deleteContentDriveFolder(mainFolderId);
      }
      await prisma.submission.deleteMany({
        where: { content_item_id: item.id },
      });
    } else if (mainFolderId) {
      const folderId = mainFolderId;
      const itemTitle = item.title || "Untitled";
      after(async () => {
        try {
          await renameContentDriveFolder(folderId, newIdeaId, itemTitle);
        } catch (err) {
          console.error("Background Drive rename on demote failed:", err);
        }
      });
    }

    // Reset workflow task instances so re-promoting later creates fresh tasks
    await prisma.taskInstance.deleteMany({
      where: { content_item_id: item.id },
    });

    await prisma.contentItem.update({
      where: { id: item.id },
      data: {
        is_in_idea_bank: true,
        publish_date: null,
        is_manual_publish_date: false,
        unique_content_id: newIdeaId,
        ...(delete_drive === true
          ? {
              drive_folders: "{}",
              raw_assets: "[]",
              raw_footage_uploaded: false,
            }
          : {}),
      },
    });

    return NextResponse.json({
      success: true,
      id: item.id,
      new_idea_id: newIdeaId,
      script_deleted: Boolean(delete_script && item.script),
      drive_deleted: Boolean(delete_drive),
    });
  } catch (error) {
    console.error("Error demoting video to Idea Bank:", error);
    return NextResponse.json(
      { error: "Failed to send video back to Idea Bank" },
      { status: 500 }
    );
  }
}
