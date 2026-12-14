-- Owner 6.47 (2026-12-14): Hub media uses the same public address as the blog, the R2 bucket's
-- r2.dev URL; media.nx.sa was never set up. Rewrite links stored on https://media.nx.sa/ in
-- content tables (pages, revisions, drafts, settings, media library). Logs and the financial
-- ledger are history and are left as written; served pages are rewritten at render time anyway
-- (core/media-url.js), so this is for consistency of what MCP and /admin read back.
DO $$
DECLARE r record; old text := 'https://media.nx.sa/'; new text := 'https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev/';
BEGIN
  FOR r IN
    SELECT c.table_name, c.column_name, c.data_type
    FROM information_schema.columns c JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
    WHERE c.table_schema = current_schema() AND t.table_type = 'BASE TABLE'
      AND c.data_type IN ('text', 'character varying', 'jsonb')
      AND c.table_name NOT IN ('audit_logs', 'domain_events', 'schema_migrations')
      AND c.table_name NOT LIKE '%ledger%' AND c.table_name NOT LIKE '%payment%' AND c.table_name NOT LIKE '%commission%'
  LOOP
    BEGIN
      IF r.data_type = 'jsonb' THEN
        EXECUTE format('UPDATE %I SET %I = replace(%I::text, %L, %L)::jsonb WHERE strpos(%I::text, %L) > 0', r.table_name, r.column_name, r.column_name, old, new, r.column_name, old);
      ELSE
        EXECUTE format('UPDATE %I SET %I = replace(%I, %L, %L) WHERE strpos(%I, %L) > 0', r.table_name, r.column_name, r.column_name, old, new, r.column_name, old);
      END IF;
    EXCEPTION WHEN others THEN
      RAISE NOTICE 'media url rewrite skipped %.%: %', r.table_name, r.column_name, SQLERRM;
    END;
  END LOOP;
END $$;
