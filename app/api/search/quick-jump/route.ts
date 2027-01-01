import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { isCreatorEmail } from "@/lib/constants/users";
import { getRoleConfigForContentType } from "@/lib/permissions";
import { getBrandUrlSegment, getSeriesUrlSegment } from "@/lib/slug-utils";
import { DriveFolders } from "@/types/database";

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || !session.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const email = session.user.email.toLowerCase().trim();
    const isCreator = isCreatorEmail(email) || session.user.role === "creator";

    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") || "").trim();

    let allowedContentTypeIds: string[] | null = null;
    if (!isCreator) {
      const dbRole = await prisma.role.findUnique({ where: { email } });
      if (!dbRole) {
        return NextResponse.json({ results: [] });
      }
      let permissions: any = {};
      try {
        permissions = JSON.parse(dbRole.permissions || "{}");
      } catch {
        permissions = {};
      }
      const allSeries = await prisma.contentType.findMany({
        select: { id: true },
      });
      allowedContentTypeIds = allSeries
        .filter((s) => {
          const cfg = getRoleConfigForContentType(permissions, s.id);
          const hasScriptAccess =
            Boolean(cfg.script_studio?.access) &&
            cfg.script_studio?.access !== "none";
          const hasIndexAccess =
            (Boolean(cfg.index?.content_name) &&
              cfg.index?.content_name !== "none") ||
            Object.values(cfg.index?.tasks || {}).some((lvl) => lvl !== "none");
          const hasContentAccess =
            Object.values(cfg.content?.folders || {}).some(
              (lvl) => lvl !== "none"
            ) ||
            Boolean(cfg.content?.can_submit) ||
            Boolean(
              cfg.content?.submission?.can_submit ||
                cfg.content?.submission?.can_view_own ||
                cfg.content?.submission?.can_view_others
            );
          const hasResponsibility = Boolean(
            cfg.responsibilities?.scripting?.enabled ||
              cfg.responsibilities?.content_submission?.enabled
          );
          return (
            hasScriptAccess ||
            hasIndexAccess ||
            hasContentAccess ||
            hasResponsibility
          );
        })
        .map((s) => s.id);

      if (allowedContentTypeIds.length === 0) {
        return NextResponse.json({ results: [] });
      }
    }

    const whereClause: any = {
      AND: [
        {
          OR: [{ title: { not: null } }, { unique_content_id: { not: null } }],
        },
        ...(!isCreator && allowedContentTypeIds
          ? [
              { is_in_idea_bank: false },
              { content_type_id: { in: allowedContentTypeIds } },
            ]
          : []),
        ...(q
          ? [
              {
                OR: [
                  { unique_content_id: { contains: q, mode: "insensitive" } },
                  { title: { contains: q, mode: "insensitive" } },
                ],
              },
            ]
          : []),
      ],
    };

    const items = await prisma.contentItem.findMany({
      where: whereClause,
      select: {
        id: true,
        unique_content_id: true,
        title: true,
        publish_date: true,
        is_archived: true,
        is_in_idea_bank: true,
        drive_folders: true,
        created_at: true,
        brand: { select: { id: true, name: true, slug: true, color: true } },
        content_type: {
          select: {
            id: true,
            name: true,
            brand: { select: { id: true, name: true, slug: true, color: true } },
          },
        },
      },
      orderBy: [{ created_at: "desc" }],
      take: q ? 60 : 12,
    });

    const qLower = q.toLowerCase();

    const ranked = items
      .map((item) => {
        const cid = item.unique_content_id || "";
        const cidLower = cid.toLowerCase();
        const title = item.title || "Untitled";
        const titleLower = title.toLowerCase();

        let score = 0;
        if (qLower) {
          if (cidLower === qLower) score = 100;
          else if (cidLower.startsWith(qLower)) score = 80;
          else if (cidLower.includes(qLower)) score = 60;
          else if (titleLower.startsWith(qLower)) score = 40;
          else if (titleLower.includes(qLower)) score = 20;
        }

        let driveUrl: string | null = null;
        try {
          const df: DriveFolders = JSON.parse(item.drive_folders || "{}");
          if (df?.main_folder_url && !df.main_folder_id?.startsWith("drive_mock")) {
            driveUrl = df.main_folder_url;
          }
        } catch {
          driveUrl = null;
        }

        const brandObj = item.content_type?.brand || item.brand || null;
        const brandSeg = brandObj ? getBrandUrlSegment(brandObj) : null;
        const seriesSeg = item.content_type
          ? getSeriesUrlSegment(item.content_type)
          : null;
        const slugId = encodeURIComponent(cid || item.id);

        const trackerUrl =
          !item.is_in_idea_bank && brandSeg && seriesSeg
            ? `/tracker/${brandSeg}/${seriesSeg}`
            : !item.is_in_idea_bank
            ? "/tracker"
            : null;

        return {
          score,
          createdAt: item.created_at.getTime(),
          payload: {
            id: item.id,
            unique_content_id: item.unique_content_id,
            title,
            publish_date: item.publish_date
              ? item.publish_date.toISOString()
              : null,
            is_archived: Boolean(item.is_archived),
            is_in_idea_bank: Boolean(item.is_in_idea_bank),
            brand_name: brandObj?.name || null,
            brand_color: brandObj?.color || null,
            series_name: item.content_type?.name || null,
            script_url: `/scripts/${slugId}`,
            content_url: `/content/${slugId}`,
            tracker_url: trackerUrl,
            drive_url: driveUrl,
          },
        };
      })
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return b.createdAt - a.createdAt;
      })
      .slice(0, 20)
      .map((x) => x.payload);

    return NextResponse.json({ results: ranked });
  } catch (error) {
    console.error("Quick-jump search error:", error);
    return NextResponse.json(
      { error: "Failed to search content items" },
      { status: 500 }
    );
  }
}
