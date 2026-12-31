import prisma from "@/lib/prisma";

let scriptWhiteboardColumnsEnsured = false;

/**
 * Ensures `scripts.whiteboard_json` and `scripts.primary_script_source` exist
 * in PostgreSQL even if `prisma db push` has not been run yet after pulling schema updates.
 */
export async function ensureScriptWhiteboardColumns(): Promise<void> {
  if (scriptWhiteboardColumnsEnsured) return;
  try {
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "scripts" ADD COLUMN IF NOT EXISTS "whiteboard_json" TEXT;'
    );
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "scripts" ADD COLUMN IF NOT EXISTS "primary_script_source" TEXT NOT NULL DEFAULT \'table\';'
    );
    scriptWhiteboardColumnsEnsured = true;
  } catch (err) {
    console.warn("Could not auto-ensure scripts whiteboard columns:", err);
  }
}
