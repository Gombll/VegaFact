-- Sending documents to customers: the customer's mobile number for WhatsApp, the record a command
-- created (so the screen can open its document right away), each company's WhatsApp Business
-- connection (its token encrypted by the server) and a log of every document sent.

ALTER TABLE vega.client ADD COLUMN phone text NOT NULL DEFAULT '' CHECK (phone ~ '^(\+?[0-9]{8,15})?$');

ALTER TABLE vega.command_log ADD COLUMN result text CHECK (length(result) <= 120);

CREATE TABLE vega.messaging_settings (
  company_id text NOT NULL DEFAULT current_setting('vega.company_id', true) REFERENCES vega.company_registry(id),
  whatsapp_phone_id text NOT NULL CHECK (whatsapp_phone_id ~ '^[0-9]{5,30}$'),
  whatsapp_token text NOT NULL CHECK (whatsapp_token ~ '^v1:[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$'),
  whatsapp_template text NOT NULL DEFAULT '' CHECK (whatsapp_template ~ '^[a-z0-9_]*$' AND length(whatsapp_template) <= 512),
  whatsapp_language text NOT NULL DEFAULT 'es' CHECK (whatsapp_language ~ '^[a-z]{2,3}(_[A-Z]{2})?$'),
  updated_at text NOT NULL,
  actor_id text NOT NULL,
  PRIMARY KEY (company_id),
  FOREIGN KEY (company_id, actor_id) REFERENCES vega.app_user(company_id, id)
);

CREATE TABLE vega.document_delivery (
  company_id text NOT NULL DEFAULT current_setting('vega.company_id', true) REFERENCES vega.company_registry(id),
  id text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('email', 'whatsapp')),
  target_kind text NOT NULL CHECK (target_kind IN ('fiscal', 'document')),
  target_id text NOT NULL CHECK (length(target_id) <= 100),
  recipient text NOT NULL CHECK (length(recipient) <= 254),
  status text NOT NULL CHECK (status IN ('sent', 'failed')),
  error text CHECK (length(error) <= 300),
  created_at text NOT NULL,
  actor_id text NOT NULL,
  rowid bigint GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (company_id, id),
  FOREIGN KEY (company_id, actor_id) REFERENCES vega.app_user(company_id, id)
);
CREATE INDEX document_delivery_recent ON vega.document_delivery (company_id, created_at);
CREATE INDEX document_delivery_target ON vega.document_delivery (company_id, target_kind, target_id);

ALTER TABLE vega.messaging_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE vega.messaging_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY company_isolation ON vega.messaging_settings USING (
 company_id = current_setting('vega.company_id', true)
 AND EXISTS (SELECT 1 FROM vega.company_membership m
 JOIN vega.account a ON a.id=m.account_id
 JOIN vega.company_registry c ON c.id=m.company_id
 WHERE m.company_id=messaging_settings.company_id AND m.active AND a.active AND c.active)
) WITH CHECK (
 company_id = current_setting('vega.company_id', true)
 AND EXISTS (SELECT 1 FROM vega.company_membership m
 JOIN vega.account a ON a.id=m.account_id
 JOIN vega.company_registry c ON c.id=m.company_id
 WHERE m.company_id=messaging_settings.company_id AND m.active AND a.active AND c.active)
);

ALTER TABLE vega.document_delivery ENABLE ROW LEVEL SECURITY;
ALTER TABLE vega.document_delivery FORCE ROW LEVEL SECURITY;
CREATE POLICY company_isolation ON vega.document_delivery USING (
 company_id = current_setting('vega.company_id', true)
 AND EXISTS (SELECT 1 FROM vega.company_membership m
 JOIN vega.account a ON a.id=m.account_id
 JOIN vega.company_registry c ON c.id=m.company_id
 WHERE m.company_id=document_delivery.company_id AND m.active AND a.active AND c.active)
) WITH CHECK (
 company_id = current_setting('vega.company_id', true)
 AND EXISTS (SELECT 1 FROM vega.company_membership m
 JOIN vega.account a ON a.id=m.account_id
 JOIN vega.company_registry c ON c.id=m.company_id
 WHERE m.company_id=document_delivery.company_id AND m.active AND a.active AND c.active)
);

-- The delivery log is history: it is never edited or deleted.
CREATE FUNCTION vega.document_delivery_guard_fn() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,vega AS $$
BEGIN
 RAISE EXCEPTION 'delivery_history_immutable';
END $$;
CREATE TRIGGER document_delivery_guard BEFORE UPDATE OR DELETE ON vega.document_delivery
 FOR EACH ROW EXECUTE FUNCTION vega.document_delivery_guard_fn();
