import { inArray, sql } from "drizzle-orm";
import { db, orderContactPreferences } from "@workspace/db";

let schemaReady: Promise<void> | null = null;

/** Additive table only; the server's auto-update does not run migrations. */
export function ensureOrderContactSchema(): Promise<void> {
  schemaReady ??= db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(74192067)`);
    await tx.execute(sql`CREATE TABLE IF NOT EXISTS order_contact_preferences (
      order_id uuid PRIMARY KEY REFERENCES inventory_orders(id) ON DELETE CASCADE,
      contact_method text NOT NULL,
      messenger text,
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
  }).catch((error: unknown) => {
    schemaReady = null;
    throw error;
  });
  return schemaReady;
}

export async function contactPreferencesByOrder(orderIds: string[]) {
  if (!orderIds.length) return new Map<string, typeof orderContactPreferences.$inferSelect>();
  await ensureOrderContactSchema();
  const rows = await db.select().from(orderContactPreferences)
    .where(inArray(orderContactPreferences.orderId, orderIds));
  return new Map(rows.map((row) => [row.orderId, row]));
}
