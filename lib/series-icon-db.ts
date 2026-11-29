import prisma from "@/lib/prisma";

let iconColumnEnsured = false;

/**
 * Ensures the `content_types.icon` column exists in PostgreSQL even if
 * `prisma db push` has not been run yet after pulling schema updates.
 */
export async function ensureContentTypeIconColumn(): Promise<void> {
  if (iconColumnEnsured) return;
  try {
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "content_types" ADD COLUMN IF NOT EXISTS "icon" TEXT;'
    );
    iconColumnEnsured = true;
  } catch (err) {
    console.warn("Could not auto-ensure content_types.icon column:", err);
  }
}

export function normalizeIconValue(icon: unknown): string | null {
  return typeof icon === "string" && icon.trim() ? icon.trim() : null;
}

export async function saveSeriesIcon(
  seriesId: string,
  icon: string | null
): Promise<void> {
  await ensureContentTypeIconColumn();
  await prisma.$executeRaw`UPDATE "content_types" SET "icon" = ${icon} WHERE "id" = ${seriesId}`;
}

export async function getSeriesIconsMap(): Promise<Map<string, string | null>> {
  const map = new Map<string, string | null>();
  try {
    await ensureContentTypeIconColumn();
    const rows = await prisma.$queryRaw<{ id: string; icon: string | null }[]>`
      SELECT "id", "icon" FROM "content_types"
    `;
    for (const r of rows) {
      map.set(r.id, r.icon ?? null);
    }
  } catch (err) {
    console.warn("Could not read content_types.icon column:", err);
  }
  return map;
}
