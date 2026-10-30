-- Partial credit notes (07: return by item, decrease in value), debit notes (08) and the two ways SUNAT
-- annuls an accepted document: a comunicación de baja for invoices and their notes (series F), and a
-- later daily summary with condition 3 for receipts (series B). ApiFact builds, signs and sends them.

ALTER TABLE vega.fiscal_document DROP CONSTRAINT fiscal_document_type, DROP CONSTRAINT fiscal_document_link;
ALTER TABLE vega.fiscal_document
  ADD CONSTRAINT fiscal_document_type CHECK (type IN ('01', '03', '07', '08')),
  -- Invoices and receipts belong to a sale; a note belongs to the document it modifies.
  ADD CONSTRAINT fiscal_document_link CHECK (CASE
    WHEN type = '07' THEN sale_id IS NULL AND reference_id IS NOT NULL AND reason_code IN ('01', '06', '07', '09') AND length(btrim(note_description)) > 0
    WHEN type = '08' THEN sale_id IS NULL AND reference_id IS NOT NULL AND reason_code IN ('01', '02', '03') AND length(btrim(note_description)) > 0
    ELSE sale_id IS NOT NULL AND reference_id IS NULL AND reason_code IS NULL AND note_description IS NULL END);
-- A document may have several partial notes, but is annulled in full once.
DROP INDEX vega.fiscal_document_credit;
CREATE UNIQUE INDEX fiscal_document_credit ON vega.fiscal_document (company_id, reference_id) WHERE type = '07' AND reason_code IN ('01', '06');

ALTER TABLE vega.fiscal_series DROP CONSTRAINT fiscal_series_type, DROP CONSTRAINT fiscal_series_format;
ALTER TABLE vega.fiscal_series
  ADD CONSTRAINT fiscal_series_type CHECK (type IN ('01', '03', '07', '08', '09')),
  ADD CONSTRAINT fiscal_series_format CHECK ((type = '01' AND series ~ '^F[A-Z0-9]{3}$') OR (type = '03' AND series ~ '^B[A-Z0-9]{3}$')
    OR (type IN ('07', '08') AND series ~ '^[FB][A-Z0-9]{3}$') OR (type = '09' AND series ~ '^T[A-Z0-9]{3}$'));

-- Comunicación de baja (RA) of one invoice or note, sent within 7 days of its issue date.
CREATE TABLE vega.fiscal_void (
  company_id text NOT NULL DEFAULT current_setting('vega.company_id', true) REFERENCES vega.company_registry(id),
  id text NOT NULL,
  document_id text NOT NULL,
  apifact_id text NOT NULL,
  code text NOT NULL,
  reference_date text NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'CREATED',
  ticket text,
  response jsonb,
  created_at text NOT NULL,
  updated_at text NOT NULL,
  actor_id text NOT NULL,
  rowid bigint GENERATED ALWAYS AS IDENTITY,
  CONSTRAINT fiscal_void_reason CHECK (length(btrim(reason)) BETWEEN 3 AND 100),
  PRIMARY KEY (company_id, id),
  FOREIGN KEY (company_id, document_id) REFERENCES vega.fiscal_document(company_id, id),
  FOREIGN KEY (company_id, actor_id) REFERENCES vega.app_user(company_id, id)
);
CREATE UNIQUE INDEX fiscal_void_remote ON vega.fiscal_void (company_id, apifact_id);
-- A rejected communication frees the document for a new attempt; any other state holds it.
CREATE UNIQUE INDEX fiscal_void_open ON vega.fiscal_void (company_id, document_id) WHERE status NOT IN ('REJECTED', 'BETA_REJECTED');

ALTER TABLE vega.fiscal_void ENABLE ROW LEVEL SECURITY;
ALTER TABLE vega.fiscal_void FORCE ROW LEVEL SECURITY;
CREATE POLICY company_isolation ON vega.fiscal_void USING (
 company_id = current_setting('vega.company_id', true)
 AND EXISTS (SELECT 1 FROM vega.company_membership m
 JOIN vega.account a ON a.id=m.account_id
 JOIN vega.company_registry c ON c.id=m.company_id
 WHERE m.company_id=fiscal_void.company_id AND m.active AND a.active AND c.active)
) WITH CHECK (
 company_id = current_setting('vega.company_id', true)
 AND EXISTS (SELECT 1 FROM vega.company_membership m
 JOIN vega.account a ON a.id=m.account_id
 JOIN vega.company_registry c ON c.id=m.company_id
 WHERE m.company_id=fiscal_void.company_id AND m.active AND a.active AND c.active)
);

CREATE FUNCTION vega.fiscal_void_guard_fn() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,vega AS $$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'fiscal_history_immutable'; END IF;
 IF NEW.id<>OLD.id OR NEW.document_id<>OLD.document_id OR NEW.apifact_id<>OLD.apifact_id OR NEW.code<>OLD.code
    OR NEW.reference_date<>OLD.reference_date OR NEW.reason<>OLD.reason OR NEW.created_at<>OLD.created_at OR NEW.actor_id<>OLD.actor_id
 THEN RAISE EXCEPTION 'fiscal_history_immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER fiscal_void_guard BEFORE UPDATE OR DELETE ON vega.fiscal_void
 FOR EACH ROW EXECUTE FUNCTION vega.fiscal_void_guard_fn();

-- Receipts annulled by a summary (condition 3), apart from the ones it declares (condition 1). SUNAT
-- receives no reason for them; VegaFact keeps the one the user gave.
ALTER TABLE vega.fiscal_summary ADD COLUMN annulments text[] NOT NULL DEFAULT '{}', ADD COLUMN annul_reason text,
  DROP CONSTRAINT fiscal_summary_documents;
ALTER TABLE vega.fiscal_summary ADD CONSTRAINT fiscal_summary_documents CHECK (cardinality(documents) + cardinality(annulments) BETWEEN 1 AND 500),
  ADD CONSTRAINT fiscal_summary_annul_reason CHECK ((cardinality(annulments) = 0) = (annul_reason IS NULL));

CREATE OR REPLACE FUNCTION vega.fiscal_summary_guard_fn() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,vega AS $$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'fiscal_history_immutable'; END IF;
 IF NEW.id<>OLD.id OR NEW.apifact_id<>OLD.apifact_id OR NEW.code<>OLD.code OR NEW.reference_date<>OLD.reference_date
    OR NEW.documents<>OLD.documents OR NEW.annulments<>OLD.annulments OR NEW.annul_reason IS DISTINCT FROM OLD.annul_reason
    OR NEW.created_at<>OLD.created_at OR NEW.actor_id<>OLD.actor_id
 THEN RAISE EXCEPTION 'fiscal_history_immutable'; END IF;
 RETURN NEW;
END $$;

-- A document no longer stands for SUNAT once a total credit note covers it, or its baja or its
-- annulment in a summary was accepted.
CREATE FUNCTION vega.fiscal_annulled(p_company text, p_document text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,vega AS $$
 SELECT EXISTS (SELECT 1 FROM vega.fiscal_document n WHERE n.company_id=p_company AND n.reference_id=p_document
     AND n.type='07' AND n.reason_code IN ('01', '06') AND n.status NOT IN ('REJECTED', 'BETA_REJECTED'))
  OR EXISTS (SELECT 1 FROM vega.fiscal_void v WHERE v.company_id=p_company AND v.document_id=p_document
     AND v.status IN ('ACCEPTED', 'OBSERVED', 'BETA_ACCEPTED', 'BETA_OBSERVED'))
  OR EXISTS (SELECT 1 FROM vega.fiscal_summary s WHERE s.company_id=p_company AND p_document = ANY(s.annulments)
     AND s.status IN ('ACCEPTED', 'OBSERVED', 'BETA_ACCEPTED', 'BETA_OBSERVED'))
$$;

-- A sale with an electronic document is cancelled internally only after that document was annulled.
CREATE OR REPLACE FUNCTION vega.sale_fiscal_guard_fn() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,vega AS $$
BEGIN
 IF NEW.state='Anulado' AND OLD.state<>'Anulado'
    AND EXISTS (SELECT 1 FROM vega.fiscal_document d WHERE d.company_id=NEW.company_id AND d.sale_id=NEW.id
      AND NOT vega.fiscal_annulled(d.company_id, d.id))
 THEN RAISE EXCEPTION 'sale_has_fiscal_document'; END IF;
 RETURN NEW;
END $$;
