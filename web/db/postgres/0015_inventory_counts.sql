-- Physical inventory counts per warehouse. Each line keeps the system quantity at the time of
-- the count, the counted quantity and the difference that was adjusted.
CREATE TABLE vega.inventory_count (
  company_id text NOT NULL DEFAULT current_setting('vega.company_id', true) REFERENCES vega.company_registry(id),
  id text NOT NULL,
  warehouse_id text NOT NULL,
  date text NOT NULL,
  note text NOT NULL DEFAULT '',
  created_at text NOT NULL,
  actor_id text NOT NULL,
  rowid bigint GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (company_id, id),
  FOREIGN KEY (company_id, warehouse_id) REFERENCES vega.warehouse(company_id, id),
  FOREIGN KEY (company_id, actor_id) REFERENCES vega.app_user(company_id, id)
);

CREATE TABLE vega.inventory_count_line (
  company_id text NOT NULL DEFAULT current_setting('vega.company_id', true) REFERENCES vega.company_registry(id),
  id text NOT NULL,
  count_id text NOT NULL,
  product_id text NOT NULL,
  expected numeric NOT NULL,
  counted numeric NOT NULL,
  difference numeric NOT NULL,
  rowid bigint GENERATED ALWAYS AS IDENTITY,
  CONSTRAINT inventory_count_line_values CHECK (expected >= 0 AND counted >= 0 AND difference = counted - expected),
  PRIMARY KEY (company_id, id),
  FOREIGN KEY (company_id, count_id) REFERENCES vega.inventory_count(company_id, id),
  FOREIGN KEY (company_id, product_id) REFERENCES vega.product(company_id, id)
);
CREATE UNIQUE INDEX inventory_count_product ON vega.inventory_count_line (company_id, count_id, product_id);

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['inventory_count', 'inventory_count_line'] LOOP
  EXECUTE format('ALTER TABLE vega.%I ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('ALTER TABLE vega.%I FORCE ROW LEVEL SECURITY', t);
  EXECUTE format($p$CREATE POLICY company_isolation ON vega.%1$I USING (
   company_id = current_setting('vega.company_id', true)
   AND EXISTS (SELECT 1 FROM vega.company_membership m
   JOIN vega.account a ON a.id=m.account_id
   JOIN vega.company_registry c ON c.id=m.company_id
   WHERE m.company_id=%1$I.company_id AND m.active AND a.active AND c.active)
  ) WITH CHECK (
   company_id = current_setting('vega.company_id', true)
   AND EXISTS (SELECT 1 FROM vega.company_membership m
   JOIN vega.account a ON a.id=m.account_id
   JOIN vega.company_registry c ON c.id=m.company_id
   WHERE m.company_id=%1$I.company_id AND m.active AND a.active AND c.active)
  )$p$, t);
 END LOOP;
END $$;

CREATE FUNCTION vega.inventory_history_immutable_fn() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,vega AS $$
BEGIN
 RAISE EXCEPTION 'inventory_history_immutable';
END $$;
CREATE TRIGGER inventory_count_immutable BEFORE UPDATE OR DELETE ON vega.inventory_count
 FOR EACH ROW EXECUTE FUNCTION vega.inventory_history_immutable_fn();
CREATE TRIGGER inventory_count_line_immutable BEFORE UPDATE OR DELETE ON vega.inventory_count_line
 FOR EACH ROW EXECUTE FUNCTION vega.inventory_history_immutable_fn();
