-- Dispatch guides, step 2: electronic issue through ApiFact (guía de remisión remitente, type 09).
-- A draft becomes 'Emitida' once ApiFact registers it with its series and number; SUNAT's verdict
-- (sunat_status) is followed afterwards. The printed content of the guide never changes.

-- SUNAT asks for the driver's given names and surnames separately.
ALTER TABLE vega.driver ADD COLUMN first_name text NOT NULL DEFAULT '',
  ADD COLUMN family_name text NOT NULL DEFAULT '';

ALTER TABLE vega.transport_guide
  ADD COLUMN driver_first_name text NOT NULL DEFAULT '',
  ADD COLUMN driver_family_name text NOT NULL DEFAULT '',
  ADD COLUMN series text,
  ADD COLUMN number integer,
  -- Date of the electronic guide (the draft's issue_date is the day it was prepared).
  ADD COLUMN issued_on text,
  ADD COLUMN apifact_id text,
  ADD COLUMN sunat_status text,
  ADD COLUMN sunat_response jsonb,
  -- Link SUNAT returns with its CDR; it goes in the QR of the printed guide.
  ADD COLUMN qr_link text,
  ADD COLUMN issued_at text,
  ADD COLUMN issued_by text;

ALTER TABLE vega.transport_guide DROP CONSTRAINT guide_status;
ALTER TABLE vega.transport_guide
  ADD CONSTRAINT guide_status CHECK (status IN ('Borrador', 'Emitida', 'Anulada')),
  ADD CONSTRAINT guide_issued CHECK ((status = 'Emitida') = (apifact_id IS NOT NULL)),
  ADD CONSTRAINT guide_issued_fields CHECK (apifact_id IS NULL OR (series ~ '^T[A-Z0-9]{3}$' AND number > 0 AND issued_on IS NOT NULL AND sunat_status IS NOT NULL AND issued_by IS NOT NULL)),
  ADD CONSTRAINT guide_qr_link CHECK (qr_link IS NULL OR qr_link ~ '^https://'),
  ADD FOREIGN KEY (company_id, issued_by) REFERENCES vega.app_user(company_id, id);
CREATE UNIQUE INDEX transport_guide_number ON vega.transport_guide (company_id, series, number) WHERE series IS NOT NULL;
CREATE UNIQUE INDEX transport_guide_apifact ON vega.transport_guide (company_id, apifact_id) WHERE apifact_id IS NOT NULL;

-- Allowed changes: cancel a draft; issue a draft once; afterwards only SUNAT's state and its QR link.
CREATE OR REPLACE FUNCTION vega.transport_guide_guard_fn() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,vega AS $$
DECLARE
 fixed text[] := ARRAY['status','cancelled_at','cancel_reason','series','number','issued_on','apifact_id','sunat_status','sunat_response','qr_link','issued_at','issued_by'];
 issue text[] := ARRAY['series','number','issued_on','apifact_id','issued_at','issued_by'];
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'guide_history_immutable'; END IF;
 IF (to_jsonb(NEW) - fixed) <> (to_jsonb(OLD) - fixed) THEN RAISE EXCEPTION 'guide_history_immutable'; END IF;
 IF OLD.status = 'Borrador' AND NEW.status = 'Anulada' AND NEW.apifact_id IS NULL THEN RETURN NEW; END IF;
 IF OLD.status = 'Borrador' AND NEW.status = 'Emitida' THEN RETURN NEW; END IF;
 IF OLD.status = 'Emitida' AND NEW.status = 'Emitida'
    AND (SELECT jsonb_object_agg(k, to_jsonb(NEW) -> k) FROM unnest(issue) k) = (SELECT jsonb_object_agg(k, to_jsonb(OLD) -> k) FROM unnest(issue) k)
 THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'guide_history_immutable';
END $$;
