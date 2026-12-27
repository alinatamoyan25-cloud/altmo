import { inArray, sql } from "drizzle-orm";
import { db, orderDeliveryTerms } from "@workspace/db";

let schemaReady: Promise<void> | null = null;

/** The Russian auto-update does not run migrations; create this additive table safely. */
export function ensureOrderDeliveryTermsSchema(): Promise<void> {
  schemaReady ??= db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(74192068)`);
    await tx.execute(sql`CREATE TABLE IF NOT EXISTS order_delivery_terms (
      order_id uuid PRIMARY KEY REFERENCES inventory_orders(id) ON DELETE CASCADE,
      delivery_cost_status text NOT NULL CHECK (delivery_cost_status IN ('agreed', 'not_agreed')),
      delivery_payment_status text NOT NULL CHECK (delivery_payment_status IN ('included_in_order_total', 'not_required', 'unpaid_separately')),
      delivery_cost_rub integer,
      created_at timestamptz NOT NULL DEFAULT now(),
       CHECK (
         (delivery_cost_status = 'not_agreed' AND delivery_payment_status = 'unpaid_separately' AND delivery_cost_rub IS NULL)
         OR (
           delivery_cost_status = 'agreed'
           AND delivery_cost_rub IS NOT NULL
           AND delivery_cost_rub >= 0
           AND (
             (delivery_cost_rub = 0 AND delivery_payment_status = 'not_required')
             OR (delivery_cost_rub > 0 AND delivery_payment_status = 'included_in_order_total')
           )
         )
       )
    )`);
  }).catch((error: unknown) => {
    schemaReady = null;
    throw error;
  });
  return schemaReady;
}

export async function deliveryTermsByOrder(orderIds: string[]) {
  if (!orderIds.length) return new Map<string, typeof orderDeliveryTerms.$inferSelect>();
  await ensureOrderDeliveryTermsSchema();
  const rows = await db.select().from(orderDeliveryTerms)
    .where(inArray(orderDeliveryTerms.orderId, orderIds));
  return new Map(rows.map((row) => [row.orderId, row]));
}
