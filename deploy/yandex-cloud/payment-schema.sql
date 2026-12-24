-- Adds missing order/payment tables to an existing server database. Never drops
-- or rewrites data. Apply in one transaction: psql -1 -v ON_ERROR_STOP=1 -f.
SET LOCAL search_path = public;

CREATE TABLE IF NOT EXISTS order_customer_details (
    order_id uuid NOT NULL,
    full_name text NOT NULL,
    phone text NOT NULL,
    email text NOT NULL,
    delivery_method text NOT NULL,
    delivery_city text NOT NULL,
    delivery_address text NOT NULL,
    delivery_cost_rub integer NOT NULL,
    items_subtotal_rub integer NOT NULL,
    total_amount_rub integer NOT NULL,
    payment_provider text DEFAULT 'robokassa' NOT NULL,
    payment_status text DEFAULT 'pending' NOT NULL,
    external_payment_id text,
    shipping_provider text,
    external_shipment_id text,
    consent_accepted_at timestamp with time zone NOT NULL,
    consent_policy_version text NOT NULL,
    offer_accepted_at timestamp with time zone DEFAULT now() NOT NULL,
    offer_version text DEFAULT 'draft' NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT order_customer_details_delivery_cost_nonnegative CHECK ((delivery_cost_rub >= 0)),
    CONSTRAINT order_customer_details_payment_status_valid CHECK ((payment_status = ANY (ARRAY['pending', 'waiting_for_capture', 'succeeded', 'canceled', 'refunded']))),
    CONSTRAINT order_customer_details_subtotal_positive CHECK ((items_subtotal_rub > 0)),
    CONSTRAINT order_customer_details_total_positive CHECK ((total_amount_rub > 0)),
    CONSTRAINT order_customer_details_pkey PRIMARY KEY (order_id),
    CONSTRAINT order_customer_details_order_id_inventory_orders_id_fk FOREIGN KEY (order_id) REFERENCES inventory_orders(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS order_email_notifications (
    id uuid NOT NULL,
    order_id uuid NOT NULL,
    notification_type text NOT NULL,
    status text DEFAULT 'prepared' NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT order_email_notifications_status_valid CHECK ((status = ANY (ARRAY['prepared', 'sent', 'failed']))),
    CONSTRAINT order_email_notifications_type_valid CHECK ((notification_type = ANY (ARRAY['paid_confirmation', 'shipped', 'pickup_ready']))),
    CONSTRAINT order_email_notifications_pkey PRIMARY KEY (id),
    CONSTRAINT order_email_notifications_order_id_inventory_orders_id_fk FOREIGN KEY (order_id) REFERENCES inventory_orders(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS robokassa_payments (
    id uuid NOT NULL,
    order_id uuid NOT NULL,
    invoice_id serial NOT NULL,
    idempotency_key text NOT NULL,
    amount_rub integer NOT NULL,
    receipt_json text NOT NULL,
    payment_status text DEFAULT 'pending' NOT NULL,
    operation_id text,
    fiscal_receipt_id text,
    refunded_amount_rub integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT robokassa_payments_amount_positive CHECK ((amount_rub > 0)),
    CONSTRAINT robokassa_payments_refund_range CHECK (((refunded_amount_rub >= 0) AND (refunded_amount_rub <= amount_rub))),
    CONSTRAINT robokassa_payments_status_valid CHECK ((payment_status = ANY (ARRAY['pending', 'succeeded', 'cancelled', 'partially_refunded', 'refunded']))),
    CONSTRAINT robokassa_payments_pkey PRIMARY KEY (id),
    CONSTRAINT robokassa_payments_order_id_inventory_orders_id_fk FOREIGN KEY (order_id) REFERENCES inventory_orders(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS robokassa_refunds (
    id uuid NOT NULL,
    payment_id uuid NOT NULL,
    idempotency_key text NOT NULL,
    request_fingerprint text NOT NULL,
    request_id text,
    amount_rub integer NOT NULL,
    status text DEFAULT 'pending' NOT NULL,
    fiscal_receipt_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT robokassa_refunds_amount_positive CHECK ((amount_rub > 0)),
    CONSTRAINT robokassa_refunds_status_valid CHECK ((status = ANY (ARRAY['pending', 'succeeded', 'failed']))),
    CONSTRAINT robokassa_refunds_pkey PRIMARY KEY (id),
    CONSTRAINT robokassa_refunds_payment_id_robokassa_payments_id_fk FOREIGN KEY (payment_id) REFERENCES robokassa_payments(id) ON DELETE CASCADE
);
ALTER TABLE order_customer_details ADD COLUMN IF NOT EXISTS offer_accepted_at timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE order_customer_details ADD COLUMN IF NOT EXISTS offer_version text DEFAULT 'draft' NOT NULL;

CREATE INDEX IF NOT EXISTS order_customer_details_created_at_idx ON order_customer_details USING btree (created_at);
CREATE UNIQUE INDEX IF NOT EXISTS order_email_notifications_order_type_uq ON order_email_notifications USING btree (order_id, notification_type);
CREATE UNIQUE INDEX IF NOT EXISTS robokassa_payments_idempotency_key_uq ON robokassa_payments USING btree (idempotency_key);
CREATE UNIQUE INDEX IF NOT EXISTS robokassa_payments_invoice_id_uq ON robokassa_payments USING btree (invoice_id);
CREATE INDEX IF NOT EXISTS robokassa_payments_order_id_idx ON robokassa_payments USING btree (order_id);
CREATE UNIQUE INDEX IF NOT EXISTS robokassa_payments_order_pending_uq ON robokassa_payments USING btree (order_id) WHERE (payment_status = 'pending');
CREATE UNIQUE INDEX IF NOT EXISTS robokassa_refunds_idempotency_key_uq ON robokassa_refunds USING btree (idempotency_key);
CREATE INDEX IF NOT EXISTS robokassa_refunds_payment_id_idx ON robokassa_refunds USING btree (payment_id);
CREATE UNIQUE INDEX IF NOT EXISTS robokassa_refunds_request_fingerprint_uq ON robokassa_refunds USING btree (request_fingerprint);
CREATE UNIQUE INDEX IF NOT EXISTS robokassa_refunds_request_id_uq ON robokassa_refunds USING btree (request_id);

DO $$
DECLARE missing text;
BEGIN
  SELECT string_agg(e.t || '.' || e.c, ', ') INTO missing
  FROM (VALUES
    ('inventory_orders', 'id'),
    ('inventory_orders', 'idempotency_key'),
    ('inventory_orders', 'status'),
    ('inventory_orders', 'order_status'),
    ('inventory_orders', 'tracking_number'),
    ('inventory_orders', 'additional_photos_requested'),
    ('inventory_orders', 'created_at'),
    ('inventory_orders', 'cancelled_at'),
    ('inventory_orders', 'completed_at'),
    ('inventory_order_items', 'order_id'),
    ('inventory_order_items', 'product_id'),
    ('inventory_order_items', 'quantity'),
    ('inventory_order_allocations', 'order_id'),
    ('inventory_order_allocations', 'product_id'),
    ('inventory_order_allocations', 'quantity'),
    ('order_customer_details', 'order_id'),
    ('order_customer_details', 'full_name'),
    ('order_customer_details', 'phone'),
    ('order_customer_details', 'email'),
    ('order_customer_details', 'delivery_method'),
    ('order_customer_details', 'delivery_city'),
    ('order_customer_details', 'delivery_address'),
    ('order_customer_details', 'delivery_cost_rub'),
    ('order_customer_details', 'items_subtotal_rub'),
    ('order_customer_details', 'total_amount_rub'),
    ('order_customer_details', 'payment_provider'),
    ('order_customer_details', 'payment_status'),
    ('order_customer_details', 'external_payment_id'),
    ('order_customer_details', 'shipping_provider'),
    ('order_customer_details', 'external_shipment_id'),
    ('order_customer_details', 'consent_accepted_at'),
    ('order_customer_details', 'consent_policy_version'),
    ('order_customer_details', 'offer_accepted_at'),
    ('order_customer_details', 'offer_version'),
    ('order_customer_details', 'created_at'),
    ('order_email_notifications', 'id'),
    ('order_email_notifications', 'order_id'),
    ('order_email_notifications', 'notification_type'),
    ('order_email_notifications', 'status'),
    ('order_email_notifications', 'created_at'),
    ('robokassa_payments', 'id'),
    ('robokassa_payments', 'order_id'),
    ('robokassa_payments', 'invoice_id'),
    ('robokassa_payments', 'idempotency_key'),
    ('robokassa_payments', 'amount_rub'),
    ('robokassa_payments', 'receipt_json'),
    ('robokassa_payments', 'payment_status'),
    ('robokassa_payments', 'operation_id'),
    ('robokassa_payments', 'fiscal_receipt_id'),
    ('robokassa_payments', 'refunded_amount_rub'),
    ('robokassa_payments', 'created_at'),
    ('robokassa_payments', 'updated_at'),
    ('robokassa_refunds', 'id'),
    ('robokassa_refunds', 'payment_id'),
    ('robokassa_refunds', 'idempotency_key'),
    ('robokassa_refunds', 'request_fingerprint'),
    ('robokassa_refunds', 'request_id'),
    ('robokassa_refunds', 'amount_rub'),
    ('robokassa_refunds', 'status'),
    ('robokassa_refunds', 'fiscal_receipt_id'),
    ('robokassa_refunds', 'created_at'),
    ('robokassa_refunds', 'updated_at')
  ) AS e(t, c)
  WHERE NOT EXISTS (
    SELECT 1 FROM information_schema.columns i
    WHERE i.table_schema = 'public' AND i.table_name = e.t AND i.column_name = e.c);
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'database schema is incomplete: %', missing;
  END IF;
END $$;
