-- Dispatch guides (guía de remisión remitente), step 1: the data a guide needs and internal drafts.
-- A draft is prepared from a delivery, route, transfer or sale and printed for control; it is not a
-- valid transport document until it is issued electronically (a later step through ApiFact).

-- Where goods leave from and arrive: INEI district code (ubigeo), checked by the backend against the catalog.
ALTER TABLE vega.warehouse ADD COLUMN ubigeo text NOT NULL DEFAULT '',
  ADD CONSTRAINT warehouse_ubigeo CHECK (ubigeo = '' OR ubigeo ~ '^[0-9]{6}$');
ALTER TABLE vega.client ADD COLUMN ubigeo text NOT NULL DEFAULT '',
  ADD CONSTRAINT client_ubigeo CHECK (ubigeo = '' OR ubigeo ~ '^[0-9]{6}$');
ALTER TABLE vega.client_address ADD COLUMN ubigeo text NOT NULL DEFAULT '',
  ADD CONSTRAINT client_address_ubigeo CHECK (ubigeo = '' OR ubigeo ~ '^[0-9]{6}$');

-- Gross weight of what travels: a full cylinder, and one unit of a product (both optional).
ALTER TABLE vega.bottle ADD COLUMN gross_weight_kg numeric,
  ADD CONSTRAINT bottle_gross_weight CHECK (gross_weight_kg IS NULL OR gross_weight_kg > 0);
ALTER TABLE vega.product ADD COLUMN unit_weight_kg numeric,
  ADD CONSTRAINT product_unit_weight CHECK (unit_weight_kg IS NULL OR unit_weight_kg > 0);

-- Guide series: T plus three characters, numbered like invoices and receipts.
ALTER TABLE vega.fiscal_series DROP CONSTRAINT fiscal_series_type, DROP CONSTRAINT fiscal_series_format;
ALTER TABLE vega.fiscal_series
  ADD CONSTRAINT fiscal_series_type CHECK (type IN ('01', '03', '09')),
  ADD CONSTRAINT fiscal_series_format CHECK ((type = '01' AND series ~ '^F[A-Z0-9]{3}$') OR (type = '03' AND series ~ '^B[A-Z0-9]{3}$') OR (type = '09' AND series ~ '^T[A-Z0-9]{3}$'));

-- Hired carriers for public transport: RUC and their MTC registration.
CREATE TABLE vega.carrier (
  company_id text NOT NULL DEFAULT current_setting('vega.company_id', true) REFERENCES vega.company_registry(id),
  id text NOT NULL,
  ruc text NOT NULL,
  name text NOT NULL,
  mtc text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  rowid bigint GENERATED ALWAYS AS IDENTITY,
  CONSTRAINT carrier_ruc CHECK (ruc ~ '^[0-9]{11}$'),
  PRIMARY KEY (company_id, id)
);
CREATE UNIQUE INDEX carrier_ruc_unique ON vega.carrier (company_id, ruc);

CREATE TABLE vega.transport_guide (
  company_id text NOT NULL DEFAULT current_setting('vega.company_id', true) REFERENCES vega.company_registry(id),
  id text NOT NULL,
  status text NOT NULL DEFAULT 'Borrador',
  source_kind text NOT NULL,
  source_id text,
  sale_id text,
  issue_date text NOT NULL,
  start_date text NOT NULL,
  reason text NOT NULL,
  reason_note text NOT NULL DEFAULT '',
  modality text NOT NULL,
  recipient_doc_type text NOT NULL,
  recipient_doc text NOT NULL,
  recipient_name text NOT NULL,
  origin_warehouse_id text,
  origin_address text NOT NULL,
  origin_ubigeo text NOT NULL,
  destination_address text NOT NULL,
  destination_ubigeo text NOT NULL,
  carrier_ruc text NOT NULL DEFAULT '',
  carrier_name text NOT NULL DEFAULT '',
  carrier_mtc text NOT NULL DEFAULT '',
  vehicle_plate text NOT NULL DEFAULT '',
  driver_doc text NOT NULL DEFAULT '',
  driver_name text NOT NULL DEFAULT '',
  driver_license text NOT NULL DEFAULT '',
  gross_weight_kg numeric NOT NULL,
  packages integer NOT NULL DEFAULT 0,
  lines jsonb NOT NULL,
  note text NOT NULL DEFAULT '',
  created_at text NOT NULL,
  actor_id text NOT NULL,
  cancelled_at text,
  cancel_reason text,
  rowid bigint GENERATED ALWAYS AS IDENTITY,
  CONSTRAINT guide_status CHECK (status IN ('Borrador', 'Anulada')),
  CONSTRAINT guide_source CHECK (source_kind IN ('delivery', 'route', 'transfer', 'sale', 'manual')),
  -- SUNAT catalog 20 (reason for transfer), the reasons a goods seller uses.
  CONSTRAINT guide_reason CHECK (reason IN ('01', '02', '03', '04', '05', '06', '13', '14', '17')),
  CONSTRAINT guide_reason_note CHECK (reason <> '13' OR length(btrim(reason_note)) > 0),
  -- SUNAT catalog 18: 01 public transport (hired carrier), 02 private (own vehicle and driver).
  CONSTRAINT guide_modality CHECK (modality IN ('01', '02')),
  CONSTRAINT guide_public CHECK (modality <> '01' OR (carrier_ruc ~ '^[0-9]{11}$' AND length(carrier_name) > 0)),
  CONSTRAINT guide_private CHECK (modality <> '02' OR (length(vehicle_plate) > 0 AND length(driver_doc) > 0 AND length(driver_name) > 0 AND length(driver_license) > 0)),
  CONSTRAINT guide_recipient CHECK (recipient_doc_type IN ('1', '4', '6', '7') AND length(recipient_doc) > 0),
  CONSTRAINT guide_ubigeos CHECK (origin_ubigeo ~ '^[0-9]{6}$' AND destination_ubigeo ~ '^[0-9]{6}$'),
  CONSTRAINT guide_weight CHECK (gross_weight_kg > 0),
  CONSTRAINT guide_packages CHECK (packages >= 0),
  CONSTRAINT guide_lines CHECK (jsonb_typeof(lines) = 'array' AND jsonb_array_length(lines) BETWEEN 1 AND 200),
  CONSTRAINT guide_cancel CHECK ((status = 'Anulada') = (cancelled_at IS NOT NULL)),
  PRIMARY KEY (company_id, id),
  FOREIGN KEY (company_id, actor_id) REFERENCES vega.app_user(company_id, id),
  FOREIGN KEY (company_id, origin_warehouse_id) REFERENCES vega.warehouse(company_id, id),
  FOREIGN KEY (company_id, sale_id) REFERENCES vega.sale(company_id, id)
);
CREATE INDEX transport_guide_source ON vega.transport_guide (company_id, source_kind, source_id);

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['carrier', 'transport_guide'] LOOP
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

-- A guide's content never changes: a mistake is corrected by cancelling it and preparing a new one.
CREATE FUNCTION vega.transport_guide_guard_fn() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,vega AS $$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'guide_history_immutable'; END IF;
 IF OLD.status = 'Anulada' OR NEW.status <> 'Anulada'
    OR (to_jsonb(NEW) - ARRAY['status','cancelled_at','cancel_reason']) <> (to_jsonb(OLD) - ARRAY['status','cancelled_at','cancel_reason'])
 THEN RAISE EXCEPTION 'guide_history_immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER transport_guide_guard BEFORE UPDATE OR DELETE ON vega.transport_guide
 FOR EACH ROW EXECUTE FUNCTION vega.transport_guide_guard_fn();
