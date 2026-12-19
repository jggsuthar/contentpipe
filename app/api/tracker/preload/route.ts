import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { getDynamicUserProfile } from "@/lib/constants/users";
import {
  parseUploadDays,
  buildSeriesIndexPermissions,
  buildActiveMatrixRows,
  buildArchiveMatrixRows,
} from "@/lib/tracker-matrix";
import {
  ensureContentTypeIconColumn,
  getSeriesIconsMap,
} from "@/lib/series-icon-db";
import { ensureContentTypePausedColumn } from "@/lib/series-status-db";

/**
 * Single-request background preload endpoint that fetches ALL allowed Brands,
 * Series, and both Active & Archive tracker snapshots for instant 0ms switching.
 */
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || !session.user?.email || !session.user?.role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isCreator = session.user.role === "creator";

  try {
    const { searchParams } = new URL(req.url);
    const horizonParam = searchParams.get("horizonMonths");
    const excludeActiveSeriesId = searchParams.get("excludeActiveSeriesId");

    await Promise.all([
      ensureContentTypeIconColumn(),
      ensureContentTypePausedColumn(),
    ]);

    const [settings, allBrands, allContentTypes, userProfile] = await Promise.all([
      prisma.creatorSettings.findUnique({ where: { id: "default" } }),
      prisma.brand.findMany({
        orderBy: [{ is_default: "desc" }, { created_at: "asc" }],
        select: {
          id: true,
          name: true,
          slug: true,
          description: true,
          color: true,
          is_default: true,
        },
      }),
      prisma.contentType.findMany({
        where: { is_paused: false },
        orderBy: { created_at: "asc" },
        include: {
          brand: { select: { id: true, name: true, color: true, slug: true } },
          workflow_tasks: { orderBy: { sequence_order: "asc" } },
          misc_tasks: true,
        },
      }),
      getDynamicUserProfile(session.user.email),
    ]);

    const horizonMonths = horizonParam
      ? parseInt(horizonParam, 10)
      : settings?.default_months_open || 6;

    let allowedSeries = allContentTypes;
    if (!isCreator) {
      const assigned = userProfile?.assignedContentTypes || [];
      if (!assigned.includes("ALL")) {
        allowedSeries = allContentTypes.filter(
          (t) => assigned.includes(t.id) || assigned.includes(t.name)
        );
      }
    }

    const allowedBrandIds = new Set(
      allowedSeries.map((t) => t.brand_id).filter(Boolean) as string[]
    );
    const allowedBrands = allBrands.filter((b) => allowedBrandIds.has(b.id));

    const iconMap = await getSeriesIconsMap();

    const contentTypesSummary = allowedSeries.map((t) => ({
      id: t.id,
      name: t.name,
      icon: (t as any).icon ?? iconMap.get(t.id) ?? null,
      prefix: t.prefix,
      brand_id: t.brand_id,
      brand: t.brand ? { id: t.brand.id, name: t.brand.name, color: t.brand.color } : null,
    }));

    if (allowedSeries.length === 0) {
      return NextResponse.json({
        brands: allowedBrands,
        contentTypes: [],
        horizonMonths,
        seriesSnapshots: {},
      });
    }

    // Fetch ALL non-idea-bank content items across allowed series in ONE single query
    const allowedSeriesIds = allowedSeries.map((s) => s.id);
    const allItems = await prisma.contentItem.findMany({
      where: {
        content_type_id: { in: allowedSeriesIds },
        is_in_idea_bank: false,
      },
      include: {
        task_instances: true,
        script: { select: { id: true } },
        submissions: { select: { id: true, version: true, status: true } },
      },
      orderBy: { publish_date: "asc" },
    });

    const activeBySeries = new Map<string, any[]>();
    const archiveBySeries = new Map<string, any[]>();

    for (const item of allItems) {
      if (!item.content_type_id) continue;
      if (item.is_archived) {
        const list = archiveBySeries.get(item.content_type_id) || [];
        list.push(item);
        archiveBySeries.set(item.content_type_id, list);
      } else {
        const list = activeBySeries.get(item.content_type_id) || [];
        list.push(item);
        activeBySeries.set(item.content_type_id, list);
      }
    }

    const seriesSnapshots: Record<string, { active?: any; archive?: any }> = {};

    for (const series of allowedSeries) {
      const perms = buildSeriesIndexPermissions(isCreator, userProfile, series.id);
      const activeBrand =
        allowedBrands.find((b) => b.id === series.brand_id) || allowedBrands[0] || null;

      const activeSeriesPayload = {
        ...series,
        icon: (series as any).icon ?? iconMap.get(series.id) ?? null,
        upload_days: parseUploadDays(series.upload_days),
      };

      const entry: { active?: any; archive?: any } = {};

      if (series.id !== excludeActiveSeriesId) {
        const activeRows = buildActiveMatrixRows(
          series,
          activeBySeries.get(series.id) || [],
          horizonMonths,
          archiveBySeries.get(series.id) || []
        );
        entry.active = {
          brands: allowedBrands,
          activeBrand,
          contentTypes: contentTypesSummary,
          activeContentType: activeSeriesPayload,
          matrixRows: activeRows,
          isCreator,
          canInputIdeation: perms.canInputIdeation,
          canChangePublish: perms.canChangePublish,
          indexPermissions: perms.indexPermissions,
          horizonMonths,
        };
      }

      if (isCreator || perms.archiveAccess !== "none") {
        const archivedDesc = [...(archiveBySeries.get(series.id) || [])].sort(
          (a, b) =>
            new Date(b.publish_date || 0).getTime() - new Date(a.publish_date || 0).getTime()
        );
        const archiveRows = buildArchiveMatrixRows(series, archivedDesc);
        entry.archive = {
          brands: allowedBrands,
          activeBrand,
          contentTypes: contentTypesSummary,
          activeContentType: activeSeriesPayload,
          matrixRows: archiveRows,
          isCreator,
          canInputIdeation: false,
          canChangePublish: false,
          indexPermissions: perms.indexPermissions,
          horizonMonths,
        };
      }

      seriesSnapshots[series.id] = entry;
    }

    return NextResponse.json({
      brands: allowedBrands,
      contentTypes: contentTypesSummary,
      horizonMonths,
      seriesSnapshots,
    });
  } catch (error) {
    console.error("Error preloading tracker matrices:", error);
    return NextResponse.json({ error: "Failed to preload tracker matrices" }, { status: 500 });
  }
}
