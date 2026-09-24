-- Preserve stable insertion ordering used by legacy document lines/history.
-- Importer must copy rows in legacy rowid order; this is not a tenant identifier.
DO $$ DECLARE t record; BEGIN
 FOR t IN SELECT table_name FROM information_schema.columns
  WHERE table_schema='vega' AND column_name='company_id' AND table_name<>'company_membership'
 LOOP
  EXECUTE format('ALTER TABLE vega.%I ADD COLUMN rowid bigint GENERATED ALWAYS AS IDENTITY',t.table_name);
 END LOOP;
END $$;
