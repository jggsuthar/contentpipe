import prisma from "@/lib/prisma";

let scriptDeckColumnEnsured = false;

/**
 * Ensures `scripts.whiteboard_deck_json` exists in PostgreSQL even if
 * `prisma db push` has not been run yet after pulling schema updates.
 */
export async function ensureScriptDeckColumn(): Promise<void> {
  if (scriptDeckColumnEnsured) return;
  try {
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "scripts" ADD COLUMN IF NOT EXISTS "whiteboard_deck_json" TEXT;'
    );
    scriptDeckColumnEnsured = true;
  } catch (err) {
    console.warn("Could not auto-ensure scripts.whiteboard_deck_json column:", err);
  }
}

export async function getScriptDeckJson(scriptId: string): Promise<string | null> {
  if (!scriptId) return null;
  try {
    await ensureScriptDeckColumn();
    const rows = await prisma.$queryRaw<{ whiteboard_deck_json: string | null }[]>`
      SELECT "whiteboard_deck_json" FROM "scripts" WHERE "id" = ${scriptId} LIMIT 1
    `;
    const raw = rows[0]?.whiteboard_deck_json;
    return typeof raw === "string" && raw.trim().length > 0 ? raw : null;
  } catch (err) {
    console.warn("Could not read scripts.whiteboard_deck_json:", err);
    return null;
  }
}

export async function saveScriptDeckJson(
  scriptId: string,
  deckJson: string | null
): Promise<void> {
  if (!scriptId) return;
  await ensureScriptDeckColumn();
  const normalized =
    typeof deckJson === "string" && deckJson.trim().length > 0 ? deckJson : null;
  await prisma.$executeRaw`
    UPDATE "scripts"
    SET "whiteboard_deck_json" = ${normalized}, "updated_at" = NOW()
    WHERE "id" = ${scriptId}
  `;
}
