import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { getDynamicUserProfile } from "@/lib/constants/users";
import { ensureDefaultBrandAndBackfill } from "@/lib/brand-helpers";
import { matchesBrandParam, matchesSeriesParam } from "@/lib/slug-utils";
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

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || !session.user?.role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isCreator = session.user.role === "creator";

  try {
    const { searchParams } = new URL(req.url);
    const brandId = searchParams.get("brandId");
    const contentTypeId = searchParams.get("contentTypeId");
    const horizonParam = searchParams.get("horizonMonths");
    const viewParam = searchParams.get("view") || "active"; // "active" | "archive"

    await Promise.all([
      ensureContentTypeIconColumn(),
      ensureContentTypePausedColumn(),
    ]);

    // 1. Run startup backfill, settings, brands, content series & user profile in parallel
    const [, settings, allBrands, allContentTypes, userProfile] = await Promise.all([
      ensureDefaultBrandAndBackfill(),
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
        select: {
          id: true,
          name: true,
          prefix: true,
          brand_id: true,
          brand: {
            select: { id: true, name: true, color: true },
          },
        },
      }),
      getDynamicUserProfile(session.user.email),
    ]);

    const iconMap = await getSeriesIconsMap();
    const enrichedContentTypes = allContentTypes.map((t) => ({
      ...t,
      icon: iconMap.get(t.id) ?? null,
    }));

    const systemDefaultMonths = settings?.default_months_open || 6;
    const horizonMonths = horizonParam ? parseInt(horizonParam, 10) : systemDefaultMonths;

    // Filter Content Series according to assigned permissions for team members
    let allowedContentTypes = enrichedContentTypes;
    if (!isCreator) {
      const assigned = userProfile?.assignedContentTypes || [];
      if (!assigned.includes("ALL")) {
        allowedContentTypes = enrichedContentTypes.filter((t) =>
          assigned.includes(t.id) || assigned.includes(t.name)
        );
      }
    }

    // Only show Brands that contain at least one accessible non-paused Content Series
    const allowedBrandIds = new Set(
      allowedContentTypes.map((t) => t.brand_id).filter(Boolean) as string[]
    );
    const allowedBrands = allBrands.filter((b) => allowedBrandIds.has(b.id));

    if (allowedContentTypes.length === 0) {
      const fallbackBrand =
        (brandId && allowedBrands.find((b) => matchesBrandParam(b, brandId))) ||
        allowedBrands[0] ||
        null;
      return NextResponse.json({
        brands: allowedBrands,
        activeBrand: fallbackBrand,
        contentTypes: [],
        activeContentType: null,
        matrixRows: [],
        isCreator,
      });
    }

    // 2. Select active Brand and target Content Series from allowed sets (supports IDs or URL slugs)
    let selectedBrand =
      (brandId && allowedBrands.find((b) => matchesBrandParam(b, brandId))) || null;
    let targetTypeId: string | null = null;

    if (selectedBrand) {
      const brandSeries = allowedContentTypes.filter(
        (t) => t.brand_id === selectedBrand!.id
      );
      const matchedSeries = contentTypeId
        ? brandSeries.find((t) => matchesSeriesParam(t, contentTypeId))
        : null;
      if (matchedSeries) {
        targetTypeId = matchedSeries.id;
      } else {
        targetTypeId = brandSeries[0]?.id ?? null;
      }
    } else if (contentTypeId) {
      const matchedType = allowedContentTypes.find((t) =>
        matchesSeriesParam(t, contentTypeId)
      );
      if (matchedType) {
        targetTypeId = matchedType.id;
        selectedBrand =
          allowedBrands.find((b) => b.id === matchedType.brand_id) ||
          allowedBrands[0] ||
          null;
      }
    }

    if (!targetTypeId && !selectedBrand) {
      selectedBrand =
        allowedBrands.find((b) =>
          allowedContentTypes.some((t) => t.brand_id === b.id)
        ) ||
        allowedBrands[0] ||
        null;
      const brandSeries = selectedBrand
        ? allowedContentTypes.filter((t) => t.brand_id === selectedBrand!.id)
        : allowedContentTypes;
      targetTypeId = brandSeries[0]?.id ?? allowedContentTypes[0]?.id ?? null;
    }

    if (!targetTypeId) {
      return NextResponse.json({
        brands: allowedBrands,
        activeBrand: selectedBrand,
        contentTypes: allowedContentTypes,
        activeContentType: null,
        matrixRows: [],
        isCreator,
      });
    }

    const activeContentType = await prisma.contentType.findUnique({
      where: { id: targetTypeId },
      include: {
        brand: {
          select: { id: true, name: true, color: true },
        },
        workflow_tasks: {
          orderBy: { sequence_order: "asc" },
        },
        misc_tasks: true,
      },
    });

    if (!activeContentType) {
      return NextResponse.json({ error: "Content Series not found" }, { status: 404 });
    }

    const parsedUploadDays = parseUploadDays(activeContentType.upload_days);
    const {
      archiveAccess,
      indexPermissions,
      canInputIdeation,
      canChangePublish,
      submissionTasks: userTasks,
      effectivePermissions,
    } = buildSeriesIndexPermissions(isCreator, userProfile, activeContentType.id);

    // If viewing the Archive Vault:
    if (viewParam === "archive") {
      if (!isCreator && archiveAccess === "none") {
        return NextResponse.json(
          { error: "Forbidden: You do not have permission to access the Archive Vault." },
          { status: 403 }
        );
      }

      const archivedItems = await prisma.contentItem.findMany({
        where: {
          content_type_id: activeContentType.id,
          is_archived: true,
          is_in_idea_bank: false,
        },
        include: {
          task_instances: true,
          script: { select: { id: true } },
          submissions: { select: { id: true, version: true, status: true } },
        },
        orderBy: { publish_date: "desc" },
      });

      const matrixRows = buildArchiveMatrixRows(activeContentType, archivedItems);

      return NextResponse.json({
        brands: allowedBrands,
        activeBrand: selectedBrand,
        contentTypes: allowedContentTypes,
        activeContentType: {
          ...activeContentType,
          icon: (activeContentType as any).icon ?? iconMap.get(activeContentType.id) ?? null,
          upload_days: parsedUploadDays,
        },
        matrixRows,
        isCreator,
        canInputIdeation: false,
        canChangePublish: false,
        indexPermissions,
        currentView: "archive",
      });
    }

    // Active Pipeline View
    const [existingActiveItems, archivedPublishRows] = await Promise.all([
      prisma.contentItem.findMany({
        where: {
          content_type_id: activeContentType.id,
          is_archived: false,
          is_in_idea_bank: false,
        },
        include: {
          task_instances: true,
          script: { select: { id: true } },
          submissions: { select: { id: true, version: true, status: true } },
        },
        orderBy: { publish_date: "asc" },
      }),
      prisma.contentItem.findMany({
        where: {
          content_type_id: activeContentType.id,
          is_archived: true,
          is_in_idea_bank: false,
          publish_date: { not: null },
        },
        select: { publish_date: true },
      }),
    ]);

    const matrixRows = buildActiveMatrixRows(
      activeContentType,
      existingActiveItems,
      horizonMonths,
      archivedPublishRows
    );

    return NextResponse.json({
      brands: allowedBrands,
      activeBrand: selectedBrand,
      contentTypes: allowedContentTypes,
      activeContentType: {
        ...activeContentType,
        icon: (activeContentType as any).icon ?? iconMap.get(activeContentType.id) ?? null,
        upload_days: parsedUploadDays,
      },
      matrixRows,
      isCreator,
      canInputIdeation,
      canChangePublish,
      indexPermissions,
      submissionTasks: userTasks,
      effectivePermissions,
      defaultMonthsOpen: systemDefaultMonths,
      horizonMonths,
      currentView: "active",
    });
  } catch (error) {
    console.error("Error fetching tracker data:", error);
    return NextResponse.json({ error: "Failed to load tracker matrix" }, { status: 500 });
  }
}
