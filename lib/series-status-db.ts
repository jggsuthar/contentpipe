import prisma from "@/lib/prisma";

let pausedColumnEnsured = false;

/**
 * Ensures the `content_types.is_paused` column exists in PostgreSQL even if
 * `prisma db push` has not been run yet after pulling schema updates.
 */
export async function ensureContentTypePausedColumn(): Promise<void> {
  if (pausedColumnEnsured) return;
  try {
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "content_types" ADD COLUMN IF NOT EXISTS "is_paused" BOOLEAN NOT NULL DEFAULT false;'
    );
    pausedColumnEnsured = true;
  } catch (err) {
    console.warn("Could not auto-ensure content_types.is_paused column:", err);
  }
}
