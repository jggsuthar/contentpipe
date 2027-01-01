import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { isCreatorEmail } from "@/lib/constants/users";
import { renameContentDriveFolder } from "@/lib/google-drive";
import { DriveFolders } from "@/types/database";

function validateCandidateId(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== "string") {
    return { ok: false, error: "Content ID must be a string." };
  }
  const clean = raw.trim();
  if (!clean) {
    return { ok: false, error: "Content ID cannot be empty." };
  }
  if (clean.length > 40) {
    return { ok: false, error: "Content ID must be 40 characters or fewer." };
  }
  if (/[\/\\?#%\x00-\x1F\x7F]/.test(clean)) {
    return {
      ok: false,
      error: "Content ID cannot contain slashes (/ \\), ?, #, %, or control characters.",
    };
  }
  return { ok: true, value: clean };
}

async function requireCreator() {
  const session = await getServerSession(authOptions);
  if (!session || !session.user?.email) {
    return {
      authorized: false as const,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  const email = session.user.email.toLowerCase().trim();
  const isCreator = isCreatorEmail(email) || session.user.role === "creator";
  if (!isCreator) {
    return {
      authorized: false as const,
      response: NextResponse.json(
        { error: "Forbidden: Only the Creator can edit Content IDs." },
        { status: 403 }
      ),
    };
  }
  return { authorized: true as const };
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireCreator();
  if (!guard.authorized) return guard.response;

  try {
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const candidateRaw = searchParams.get("candidate") ?? "";
    const validation = validateCandidateId(candidateRaw);

    if (!validation.ok) {
      return NextResponse.json({
        available: false,
        normalized: candidateRaw.trim(),
        error: validation.error,
        conflict: null,
      });
    }

    const clean = validation.value;
    const conflict = await prisma.contentItem.findFirst({
      where: {
        unique_content_id: { equals: clean, mode: "insensitive" },
        id: { not: id },
      },
      select: {
        id: true,
        title: true,
        is_in_idea_bank: true,
        is_archived: true,
      },
    });

    return NextResponse.json({
      available: !conflict,
      normalized: clean,
      conflict: conflict
        ? {
            title: conflict.title || "Untitled",
            is_in_idea_bank: Boolean(conflict.is_in_idea_bank),
            is_archived: Boolean(conflict.is_archived),
          }
        : null,
    });
  } catch (error) {
    console.error("Error checking Content ID availability:", error);
    return NextResponse.json(
      { error: "Failed to check Content ID availability" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireCreator();
  if (!guard.authorized) return guard.response;

  try {
    const { id } = await params;
    const body = await req.json();
    const validation = validateCandidateId(body?.unique_content_id);

    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const clean = validation.value;

    const existingItem = await prisma.contentItem.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        unique_content_id: true,
        drive_folders: true,
      },
    });

    if (!existingItem) {
      return NextResponse.json({ error: "Content item not found" }, { status: 404 });
    }

    // Re-check case-insensitive uniqueness excluding this item
    const conflict = await prisma.contentItem.findFirst({
      where: {
        unique_content_id: { equals: clean, mode: "insensitive" },
        id: { not: id },
      },
      select: { id: true, title: true },
    });

    if (conflict) {
      return NextResponse.json(
        {
          error: `This Content ID already exists (${conflict.title || "Untitled"}). Please choose a different ID.`,
        },
        { status: 409 }
      );
    }

    const oldId = existingItem.unique_content_id;

    await prisma.contentItem.update({
      where: { id },
      data: { unique_content_id: clean },
    });

    // Queue Google Drive project folder rename in background if linked
    let mainFolderId: string | null = null;
    try {
      const parsed: DriveFolders = JSON.parse(existingItem.drive_folders || "{}");
      mainFolderId = parsed?.main_folder_id || null;
    } catch {
      mainFolderId = null;
    }

    if (mainFolderId) {
      const folderId = mainFolderId;
      const itemTitle = existingItem.title || "Untitled";
      after(async () => {
        try {
          await renameContentDriveFolder(folderId, clean, itemTitle);
        } catch (err) {
          console.error("Background Drive folder rename failed:", err);
        }
      });
    }

    return NextResponse.json({
      success: true,
      id: existingItem.id,
      old_unique_content_id: oldId,
      unique_content_id: clean,
      drive_rename_queued: Boolean(mainFolderId),
    });
  } catch (error) {
    console.error("Error updating Content ID:", error);
    return NextResponse.json({ error: "Failed to update Content ID" }, { status: 500 });
  }
}
