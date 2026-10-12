-- Electronic invoicing through ApiFact: fiscal series with atomic numbering, IGV treatment per
-- product, and one fiscal document per internal sale. ApiFact validates, signs and submits;
-- VegaFact owns the numbering and keeps the link and the latest known state.

ALTER TABLE vega.product ADD COLUMN tax_category text NOT NULL DEFAULT '10',
  ADD CONSTRAINT product_tax_category CHECK (tax_category IN ('10', '20', '30'));

CREATE TABLE vega.fiscal_series (
  company_id text NOT NULL DEFAULT current_setting('vega.company_id', true) REFERENCES vega.company_registry(id),
  id text NOT NULL,
  type text NOT NULL,
  series text NOT NULL,
  next_number bigint NOT NULL DEFAULT 1,
  active boolean NOT NULL DEFAULT true,
  rowid bigint GENERATED ALWAYS AS IDENTITY,
  CONSTRAINT fiscal_series_type CHECK (type IN ('01', '03')),
  CONSTRAINT fiscal_series_format CHECK ((type = '01' AND series ~ '^F[A-Z0-9]{3}$') OR (type = '03' AND series ~ '^B[A-Z0-9]{3}$')),
  CONSTRAINT fiscal_series_number CHECK (next_number BETWEEN 1 AND 100000000),
  PRIMARY KEY (company_id, id)
);
CREATE UNIQUE INDEX fiscal_series_unique ON vega.fiscal_series (company_id, type, series);

CREATE TABLE vega.fiscal_document (
  company_id text NOT NULL DEFAULT current_setting('vega.company_id', true) REFERENCES vega.company_registry(id),
  id text NOT NULL,
  sale_id text NOT NULL,
  type text NOT NULL,
  series text NOT NULL,
  number bigint NOT NULL,
  issue_date text NOT NULL,
  customer_doc text NOT NULL,
  customer_name text NOT NULL,
  subtotal_cents bigint NOT NULL,
  tax_cents bigint NOT NULL,
  total_cents bigint NOT NULL,
  payload jsonb NOT NULL,
  apifact_id text,
  status text NOT NULL DEFAULT 'CREATED',
  response jsonb,
  created_at text NOT NULL,
  updated_at text NOT NULL,
  actor_id text NOT NULL,
  rowid bigint GENERATED ALWAYS AS IDENTITY,
  CONSTRAINT fiscal_document_type CHECK (type IN ('01', '03')),
  CONSTRAINT fiscal_document_totals CHECK (subtotal_cents >= 0 AND tax_cents >= 0 AND total_cents = subtotal_cents + tax_cents AND total_cents > 0),
  PRIMARY KEY (company_id, id),
  FOREIGN KEY (company_id, sale_id) REFERENCES vega.sale(company_id, id),
  FOREIGN KEY (company_id, actor_id) REFERENCES vega.app_user(company_id, id)
);
-- One electronic document per internal sale, and a fiscal number is never used twice.
CREATE UNIQUE INDEX fiscal_document_sale ON vega.fiscal_document (company_id, sale_id);
CREATE UNIQUE INDEX fiscal_document_number ON vega.fiscal_document (company_id, type, series, number);

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['fiscal_series', 'fiscal_document'] LOOP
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

-- The issued content is frozen: only the remote link and its state may change, and nothing is deleted.
CREATE FUNCTION vega.fiscal_document_guard_fn() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,vega AS $$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'fiscal_history_immutable'; END IF;
 IF NEW.id<>OLD.id OR NEW.sale_id<>OLD.sale_id OR NEW.type<>OLD.type OR NEW.series<>OLD.series OR NEW.number<>OLD.number
    OR NEW.issue_date<>OLD.issue_date OR NEW.customer_doc<>OLD.customer_doc OR NEW.customer_name<>OLD.customer_name
    OR NEW.subtotal_cents<>OLD.subtotal_cents OR NEW.tax_cents<>OLD.tax_cents OR NEW.total_cents<>OLD.total_cents
    OR NEW.payload<>OLD.payload OR NEW.created_at<>OLD.created_at OR NEW.actor_id<>OLD.actor_id
    OR (OLD.apifact_id IS NOT NULL AND NEW.apifact_id IS DISTINCT FROM OLD.apifact_id)
 THEN RAISE EXCEPTION 'fiscal_history_immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER fiscal_document_guard BEFORE UPDATE OR DELETE ON vega.fiscal_document
 FOR EACH ROW EXECUTE FUNCTION vega.fiscal_document_guard_fn();

-- A sale with an electronic document cannot be cancelled as an internal document; that needs a credit note.
CREATE FUNCTION vega.sale_fiscal_guard_fn() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,vega AS $$
BEGIN
 IF NEW.state='Anulado' AND OLD.state<>'Anulado'
    AND EXISTS (SELECT 1 FROM vega.fiscal_document WHERE company_id=NEW.company_id AND sale_id=NEW.id)
 THEN RAISE EXCEPTION 'sale_has_fiscal_document'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER sale_fiscal_guard BEFORE UPDATE OF state ON vega.sale
 FOR EACH ROW EXECUTE FUNCTION vega.sale_fiscal_guard_fn();
