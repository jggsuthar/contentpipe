import prisma from "@/lib/prisma";

interface ContentTypeInfo {
  id: string;
  name: string;
  prefix: string | null;
  suffix: string | null;
  id_generation_type: "sequential" | "date_counter" | string;
}

export async function isUniqueContentIdTaken(
  uniqueContentId: string,
  excludeItemId?: string
): Promise<boolean> {
  const clean = uniqueContentId.trim();
  if (!clean) return false;
  const existing = await prisma.contentItem.findFirst({
    where: {
      unique_content_id: { equals: clean, mode: "insensitive" },
      ...(excludeItemId ? { id: { not: excludeItemId } } : {}),
    },
    select: { id: true },
  });
  return Boolean(existing);
}

/**
 * Generates the next Unique Content ID according to SPEC.md Section 3.1 item 2.
 * Scoped strictly to Tracker + Archived items (`is_in_idea_bank: false`) so unpromoted
 * Idea Bank items never consume or fragment real per-series counters.
 */
export async function generateNextContentId(
  contentType: ContentTypeInfo,
  ideationDate: Date = new Date()
): Promise<string> {
  const prefix = contentType.prefix || "";
  const suffix = contentType.suffix || "";

  if (contentType.id_generation_type === "sequential") {
    // Type 1: Simple Sequential (1, 2, 3...)
    const existingItems = await prisma.contentItem.findMany({
      where: {
        content_type_id: contentType.id,
        is_in_idea_bank: false,
        unique_content_id: { not: null },
      },
      select: { unique_content_id: true },
    });

    let maxNum = 0;
    for (const item of existingItems) {
      if (!item.unique_content_id) continue;
      // Extract numeric portion
      const match = item.unique_content_id.match(/\d+/);
      if (match) {
        const num = parseInt(match[0], 10);
        if (num > maxNum) maxNum = num;
      }
    }

    let nextSeq = maxNum + 1;
    let candidate = `${prefix}${nextSeq}${suffix}`;
    while (await isUniqueContentIdTaken(candidate)) {
      nextSeq += 1;
      candidate = `${prefix}${nextSeq}${suffix}`;
    }
    return candidate;
  } else {
    // Type 2: Date & Monthly Counter (YYMMnnn)
    // Derived from today's / promotion date
    const fullYear = ideationDate.getFullYear();
    const yy = fullYear.toString().slice(-2);
    const mm = (ideationDate.getMonth() + 1).toString().padStart(2, "0");
    const ymPrefix = `${yy}${mm}`;

    // Find all Tracker + Archived items in this content type with this YYMM
    const existingItems = await prisma.contentItem.findMany({
      where: {
        content_type_id: contentType.id,
        is_in_idea_bank: false,
        unique_content_id: {
          contains: ymPrefix,
          mode: "insensitive",
        },
      },
      select: { unique_content_id: true },
    });

    let maxCounter = 0;
    const regex = new RegExp(`${ymPrefix}(\\d{3,})`);
    for (const item of existingItems) {
      if (!item.unique_content_id) continue;
      const match = item.unique_content_id.match(regex);
      if (match && match[1]) {
        const counter = parseInt(match[1], 10);
        if (counter > maxCounter) maxCounter = counter;
      }
    }

    let nextCounter = maxCounter + 1;
    let candidate = `${prefix}${ymPrefix}${nextCounter.toString().padStart(3, "0")}${suffix}`;
    while (await isUniqueContentIdTaken(candidate)) {
      nextCounter += 1;
      candidate = `${prefix}${ymPrefix}${nextCounter.toString().padStart(3, "0")}${suffix}`;
    }
    return candidate;
  }
}

/**
 * Generates an Idea Bank ID (`ID-YYMMnnn` or `ID-N` for sequential default).
 * Unpromoted Idea Bank items ALWAYS stay on `ID-*` so they never consume real
 * per-series Tracker counters prior to promotion.
 */
export async function generateIdeaContentId(
  _contentTypeId?: string | null,
  createdAt: Date = new Date()
): Promise<string> {
  const settings =
    (await prisma.creatorSettings.findUnique({
      where: { id: "default" },
      select: { default_id_generation_type: true },
    })) ??
    (await prisma.creatorSettings.findFirst({
      select: { default_id_generation_type: true },
    }));

  const idGenType = settings?.default_id_generation_type || "date_counter";

  if (idGenType === "sequential") {
    const existingItems = await prisma.contentItem.findMany({
      where: {
        unique_content_id: { startsWith: "ID-" },
      },
      select: { unique_content_id: true },
    });

    let maxNum = 0;
    for (const item of existingItems) {
      if (!item.unique_content_id) continue;
      // Match sequential IDs (ID-1, ID-2...) without colliding with YYMMnnn IDs
      const match = item.unique_content_id.match(/^ID-(\d{1,5})$/);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxNum) maxNum = num;
      }
    }

    let nextSeq = maxNum + 1;
    let candidate = `ID-${nextSeq}`;
    while (await isUniqueContentIdTaken(candidate)) {
      nextSeq += 1;
      candidate = `ID-${nextSeq}`;
    }
    return candidate;
  }

  const fullYear = createdAt.getFullYear();
  const yy = fullYear.toString().slice(-2);
  const mm = (createdAt.getMonth() + 1).toString().padStart(2, "0");
  const ymPrefix = `${yy}${mm}`;
  const idPrefix = `ID-${ymPrefix}`;

  const existingItems = await prisma.contentItem.findMany({
    where: {
      unique_content_id: { startsWith: idPrefix },
    },
    select: { unique_content_id: true },
  });

  let maxCounter = 0;
  const regex = new RegExp(`^ID-${ymPrefix}(\\d{3,})$`);
  for (const item of existingItems) {
    if (!item.unique_content_id) continue;
    const match = item.unique_content_id.match(regex);
    if (match && match[1]) {
      const counter = parseInt(match[1], 10);
      if (counter > maxCounter) maxCounter = counter;
    }
  }

  let nextCounter = maxCounter + 1;
  let candidate = `${idPrefix}${nextCounter.toString().padStart(3, "0")}`;
  while (await isUniqueContentIdTaken(candidate)) {
    nextCounter += 1;
    candidate = `${idPrefix}${nextCounter.toString().padStart(3, "0")}`;
  }
  return candidate;
}
