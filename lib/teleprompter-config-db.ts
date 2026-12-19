import prisma from "@/lib/prisma";
import {
  DEFAULT_TELEPROMPTER_CONFIG,
  TeleprompterConfig,
  normalizeTeleprompterConfig,
} from "@/lib/teleprompter-config";

let teleprompterColumnEnsured = false;

/**
 * Ensures `creator_settings.teleprompter_config` exists in PostgreSQL even if
 * `prisma db push` has not been run yet after pulling schema updates.
 */
export async function ensureTeleprompterConfigColumn(): Promise<void> {
  if (teleprompterColumnEnsured) return;
  try {
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "creator_settings" ADD COLUMN IF NOT EXISTS "teleprompter_config" TEXT;'
    );
    teleprompterColumnEnsured = true;
  } catch (err) {
    console.warn("Could not auto-ensure creator_settings.teleprompter_config column:", err);
  }
}

export async function getTeleprompterConfig(): Promise<TeleprompterConfig> {
  try {
    await ensureTeleprompterConfigColumn();
    const rows = await prisma.$queryRaw<{ teleprompter_config: string | null }[]>`
      SELECT "teleprompter_config" FROM "creator_settings" WHERE "id" = 'default' LIMIT 1
    `;
    const raw = rows[0]?.teleprompter_config;
    if (!raw) return DEFAULT_TELEPROMPTER_CONFIG;
    return normalizeTeleprompterConfig(raw);
  } catch (err) {
    console.warn("Could not read creator_settings.teleprompter_config:", err);
    return DEFAULT_TELEPROMPTER_CONFIG;
  }
}

export async function saveTeleprompterConfig(
  input: unknown
): Promise<TeleprompterConfig> {
  await ensureTeleprompterConfigColumn();
  const normalized = normalizeTeleprompterConfig(input);
  const serialized = JSON.stringify(normalized);

  // Ensure default CreatorSettings row exists before updating the column
  const existing = await prisma.creatorSettings.findUnique({
    where: { id: "default" },
    select: { id: true },
  });

  if (!existing) {
    await prisma.creatorSettings.create({
      data: {
        id: "default",
        default_months_open: 3,
        default_id_generation_type: "date_counter",
        default_theme: "theme-dark",
      },
    });
  }

  await prisma.$executeRaw`
    UPDATE "creator_settings"
    SET "teleprompter_config" = ${serialized}, "updated_at" = NOW()
    WHERE "id" = 'default'
  `;

  return normalized;
}
