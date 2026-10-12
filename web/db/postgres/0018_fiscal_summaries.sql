-- Daily summaries: receipts (boletas) reach SUNAT grouped by issue date. ApiFact builds, signs and
-- sends the summary; VegaFact keeps which receipts it covers and its latest known state.

CREATE TABLE vega.fiscal_summary (
  company_id text NOT NULL DEFAULT current_setting('vega.company_id', true) REFERENCES vega.company_registry(id),
  id text NOT NULL,
  apifact_id text NOT NULL,
  code text NOT NULL,
  reference_date text NOT NULL,
  documents text[] NOT NULL,
  status text NOT NULL DEFAULT 'CREATED',
  ticket text,
  response jsonb,
  created_at text NOT NULL,
  updated_at text NOT NULL,
  actor_id text NOT NULL,
  rowid bigint GENERATED ALWAYS AS IDENTITY,
  CONSTRAINT fiscal_summary_documents CHECK (cardinality(documents) BETWEEN 1 AND 500),
  PRIMARY KEY (company_id, id),
  FOREIGN KEY (company_id, actor_id) REFERENCES vega.app_user(company_id, id)
);
CREATE UNIQUE INDEX fiscal_summary_remote ON vega.fiscal_summary (company_id, apifact_id);

ALTER TABLE vega.fiscal_summary ENABLE ROW LEVEL SECURITY;
ALTER TABLE vega.fiscal_summary FORCE ROW LEVEL SECURITY;
CREATE POLICY company_isolation ON vega.fiscal_summary USING (
 company_id = current_setting('vega.company_id', true)
 AND EXISTS (SELECT 1 FROM vega.company_membership m
 JOIN vega.account a ON a.id=m.account_id
 JOIN vega.company_registry c ON c.id=m.company_id
 WHERE m.company_id=fiscal_summary.company_id AND m.active AND a.active AND c.active)
) WITH CHECK (
 company_id = current_setting('vega.company_id', true)
 AND EXISTS (SELECT 1 FROM vega.company_membership m
 JOIN vega.account a ON a.id=m.account_id
 JOIN vega.company_registry c ON c.id=m.company_id
 WHERE m.company_id=fiscal_summary.company_id AND m.active AND a.active AND c.active)
);

-- What a summary covers never changes; only its state, ticket and response do.
CREATE FUNCTION vega.fiscal_summary_guard_fn() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,vega AS $$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'fiscal_history_immutable'; END IF;
 IF NEW.id<>OLD.id OR NEW.apifact_id<>OLD.apifact_id OR NEW.code<>OLD.code OR NEW.reference_date<>OLD.reference_date
    OR NEW.documents<>OLD.documents OR NEW.created_at<>OLD.created_at OR NEW.actor_id<>OLD.actor_id
 THEN RAISE EXCEPTION 'fiscal_history_immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER fiscal_summary_guard BEFORE UPDATE OR DELETE ON vega.fiscal_summary
 FOR EACH ROW EXECUTE FUNCTION vega.fiscal_summary_guard_fn();
