import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { isCreatorEmail } from "@/lib/constants/users";
import {
  getTeleprompterConfig,
  saveTeleprompterConfig,
} from "@/lib/teleprompter-config-db";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session || !session.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const config = await getTeleprompterConfig();
    return NextResponse.json(config, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("Error fetching teleprompter config:", error);
    return NextResponse.json(
      { error: "Failed to fetch teleprompter configuration" },
      { status: 500 }
    );
  }
}

async function handleSave(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || !session.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isCreator =
    isCreatorEmail(session.user.email) || session.user.role === "creator";
  if (!isCreator) {
    return NextResponse.json(
      { error: "Forbidden: Only the Creator can modify Teleprompter Configuration." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    if (!body || typeof body !== "object" || !Array.isArray(body.tags)) {
      return NextResponse.json(
        { error: "Invalid teleprompter configuration payload." },
        { status: 400 }
      );
    }

    for (const tag of body.tags) {
      if (
        !tag ||
        typeof tag.name !== "string" ||
        !tag.name.trim() ||
        typeof tag.startTag !== "string" ||
        !tag.startTag.trim() ||
        typeof tag.endTag !== "string" ||
        !tag.endTag.trim()
      ) {
        return NextResponse.json(
          { error: "Every tag must have a non-empty Name, Start Tag, and End Tag." },
          { status: 400 }
        );
      }
    }

    const saved = await saveTeleprompterConfig(body);
    return NextResponse.json(saved, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error: any) {
    console.error("Error saving teleprompter config:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to save teleprompter configuration" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  return handleSave(req);
}

export async function PUT(req: NextRequest) {
  return handleSave(req);
}
