-- Credit notes (07) that annul an issued invoice or receipt in full: reason 01 (annulment of the
-- operation) or 06 (total return). A note is one more electronic document, linked to the one it
-- corrects instead of to a sale, so it is sent, followed and summarized like the others.

ALTER TABLE vega.fiscal_document ALTER COLUMN sale_id DROP NOT NULL,
  ADD COLUMN reference_id text,
  ADD COLUMN reason_code text,
  ADD COLUMN note_description text;

ALTER TABLE vega.fiscal_document DROP CONSTRAINT fiscal_document_type;
ALTER TABLE vega.fiscal_document
  ADD CONSTRAINT fiscal_document_type CHECK (type IN ('01', '03', '07')),
  -- Invoices and receipts belong to a sale; a note belongs to the document it corrects.
  ADD CONSTRAINT fiscal_document_link CHECK (CASE WHEN type = '07'
    THEN sale_id IS NULL AND reference_id IS NOT NULL AND reason_code IN ('01', '06') AND length(btrim(note_description)) > 0
    ELSE sale_id IS NOT NULL AND reference_id IS NULL AND reason_code IS NULL AND note_description IS NULL END),
  ADD FOREIGN KEY (company_id, reference_id) REFERENCES vega.fiscal_document(company_id, id);
-- A document is annulled in full once.
CREATE UNIQUE INDEX fiscal_document_credit ON vega.fiscal_document (company_id, reference_id) WHERE type = '07';

-- Note series: F… for notes of invoices, B… for notes of receipts, numbered apart from them.
ALTER TABLE vega.fiscal_series DROP CONSTRAINT fiscal_series_type, DROP CONSTRAINT fiscal_series_format;
ALTER TABLE vega.fiscal_series
  ADD CONSTRAINT fiscal_series_type CHECK (type IN ('01', '03', '07', '09')),
  ADD CONSTRAINT fiscal_series_format CHECK ((type = '01' AND series ~ '^F[A-Z0-9]{3}$') OR (type = '03' AND series ~ '^B[A-Z0-9]{3}$')
    OR (type = '07' AND series ~ '^[FB][A-Z0-9]{3}$') OR (type = '09' AND series ~ '^T[A-Z0-9]{3}$'));

CREATE OR REPLACE FUNCTION vega.fiscal_document_guard_fn() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,vega AS $$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'fiscal_history_immutable'; END IF;
 IF NEW.id<>OLD.id OR NEW.sale_id IS DISTINCT FROM OLD.sale_id OR NEW.type<>OLD.type OR NEW.series<>OLD.series OR NEW.number<>OLD.number
    OR NEW.issue_date<>OLD.issue_date OR NEW.customer_doc<>OLD.customer_doc OR NEW.customer_name<>OLD.customer_name
    OR NEW.subtotal_cents<>OLD.subtotal_cents OR NEW.tax_cents<>OLD.tax_cents OR NEW.total_cents<>OLD.total_cents
    OR NEW.payload<>OLD.payload OR NEW.created_at<>OLD.created_at OR NEW.actor_id<>OLD.actor_id
    OR NEW.reference_id IS DISTINCT FROM OLD.reference_id OR NEW.reason_code IS DISTINCT FROM OLD.reason_code
    OR NEW.note_description IS DISTINCT FROM OLD.note_description
    OR (OLD.apifact_id IS NOT NULL AND NEW.apifact_id IS DISTINCT FROM OLD.apifact_id)
 THEN RAISE EXCEPTION 'fiscal_history_immutable'; END IF;
 RETURN NEW;
END $$;

-- A sale with an electronic document is cancelled internally only after a credit note annulled it.
CREATE OR REPLACE FUNCTION vega.sale_fiscal_guard_fn() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,vega AS $$
BEGIN
 IF NEW.state='Anulado' AND OLD.state<>'Anulado'
    AND EXISTS (SELECT 1 FROM vega.fiscal_document d WHERE d.company_id=NEW.company_id AND d.sale_id=NEW.id
      AND NOT EXISTS (SELECT 1 FROM vega.fiscal_document n WHERE n.company_id=d.company_id AND n.reference_id=d.id AND n.type='07'))
 THEN RAISE EXCEPTION 'sale_has_fiscal_document'; END IF;
 RETURN NEW;
END $$;
