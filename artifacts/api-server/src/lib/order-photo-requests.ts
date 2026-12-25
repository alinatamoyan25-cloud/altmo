import { inArray, sql } from "drizzle-orm";
import { db, orderPhotoRequests } from "@workspace/db";

let schemaReady: Promise<void> | null = null;

/** Additive table only; the server's auto-update does not run migrations. */
export function ensureOrderPhotoRequestSchema(): Promise<void> {
  schemaReady ??= db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(74192066)`);
    await tx.execute(sql`CREATE TABLE IF NOT EXISTS order_photo_requests (
      order_id uuid PRIMARY KEY REFERENCES inventory_orders(id) ON DELETE CASCADE,
      contact_method text NOT NULL,
      contact_value text NOT NULL,
      messenger text,
      message text,
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
  }).catch((error: unknown) => {
    schemaReady = null;
    throw error;
  });
  return schemaReady;
}

export async function photoRequestsByOrder(orderIds: string[]) {
  if (!orderIds.length) return new Map<string, typeof orderPhotoRequests.$inferSelect>();
  await ensureOrderPhotoRequestSchema();
  const rows = await db.select().from(orderPhotoRequests).where(inArray(orderPhotoRequests.orderId, orderIds));
  return new Map(rows.map((row) => [row.orderId, row]));
}
