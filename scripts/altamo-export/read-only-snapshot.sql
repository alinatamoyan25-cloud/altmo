-- Run manually through the Database SELECT interface, with the environment
-- explicitly selected. This file never connects to a database or writes data.
-- One statement gives all tables the same MVCC snapshot.
SELECT jsonb_build_object(
  'format', 'altamo-readonly-export-v1',
  'snapshotAt', statement_timestamp(),
  'postgresVersion', current_setting('server_version'),
  'discoveredTables', (
    SELECT coalesce(jsonb_agg(jsonb_build_object('schema', table_schema, 'table', table_name)
      ORDER BY table_schema, table_name), '[]'::jsonb)
    FROM information_schema.tables
    WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
      AND table_type = 'BASE TABLE'
  ),
  'tables', jsonb_build_object(
    'product_inventory', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY product_id), '[]'::jsonb) FROM public.product_inventory t),
    'product_bundle_components', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY bundle_product_id, component_product_id), '[]'::jsonb) FROM public.product_bundle_components t),
    'inventory_orders', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id), '[]'::jsonb) FROM public.inventory_orders t),
    'inventory_order_items', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY order_id, product_id), '[]'::jsonb) FROM public.inventory_order_items t),
    'inventory_order_allocations', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY order_id, product_id), '[]'::jsonb) FROM public.inventory_order_allocations t),
    'order_email_notifications', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id), '[]'::jsonb) FROM public.order_email_notifications t)
  ),
  'rowCounts', jsonb_build_object(
    'product_inventory', (SELECT count(*) FROM public.product_inventory),
    'product_bundle_components', (SELECT count(*) FROM public.product_bundle_components),
    'inventory_orders', (SELECT count(*) FROM public.inventory_orders),
    'inventory_order_items', (SELECT count(*) FROM public.inventory_order_items),
    'inventory_order_allocations', (SELECT count(*) FROM public.inventory_order_allocations),
    'order_email_notifications', (SELECT count(*) FROM public.order_email_notifications)
  ),
  'columns', (
    SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.table_schema, c.table_name, c.ordinal_position), '[]'::jsonb)
    FROM (
      SELECT table_schema, table_name, column_name, ordinal_position, data_type,
        udt_name, is_nullable, column_default, character_maximum_length,
        numeric_precision, numeric_scale, datetime_precision, is_identity,
        identity_generation, is_generated, generation_expression
      FROM information_schema.columns
      WHERE table_schema = 'public'
    ) c
  ),
  'constraints', (
    SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.table_name, c.constraint_name), '[]'::jsonb)
    FROM (
      SELECT n.nspname AS schema_name, r.relname AS table_name,
        c.conname AS constraint_name, c.contype AS constraint_type,
        pg_get_constraintdef(c.oid, true) AS definition
      FROM pg_constraint c
      JOIN pg_class r ON r.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = r.relnamespace
      WHERE n.nspname = 'public'
    ) c
  ),
  'indexes', (
    SELECT coalesce(jsonb_agg(to_jsonb(i) ORDER BY i.tablename, i.indexname), '[]'::jsonb)
    FROM (
      SELECT schemaname, tablename, indexname, indexdef
      FROM pg_indexes WHERE schemaname = 'public'
    ) i
  ),
  'otherObjects', jsonb_build_object(
    'views', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', table_name, 'definition', view_definition) ORDER BY table_name), '[]'::jsonb) FROM information_schema.views WHERE table_schema = 'public'),
    'sequences', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', sequencename) ORDER BY sequencename), '[]'::jsonb) FROM pg_sequences WHERE schemaname = 'public'),
    'triggers', (SELECT coalesce(jsonb_agg(jsonb_build_object('table', event_object_table, 'name', trigger_name) ORDER BY event_object_table, trigger_name), '[]'::jsonb) FROM information_schema.triggers WHERE trigger_schema = 'public')
  )
) AS export_json;
