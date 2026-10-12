-- Clients: additional delivery addresses. Company: general rental terms printed on contracts.
CREATE TABLE vega.client_address (
  company_id text NOT NULL DEFAULT current_setting('vega.company_id', true) REFERENCES vega.company_registry(id),
  id text NOT NULL,
  client_id text NOT NULL,
  label text NOT NULL,
  address text NOT NULL,
  contact text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  rowid bigint GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (company_id, id),
  FOREIGN KEY (company_id, client_id) REFERENCES vega.client(company_id, id)
);
CREATE UNIQUE INDEX client_address_label ON vega.client_address (company_id, client_id, lower(label)) WHERE active;

ALTER TABLE vega.client_address ENABLE ROW LEVEL SECURITY;
ALTER TABLE vega.client_address FORCE ROW LEVEL SECURITY;
CREATE POLICY company_isolation ON vega.client_address USING (
 company_id = current_setting('vega.company_id', true)
 AND EXISTS (SELECT 1 FROM vega.company_membership m
 JOIN vega.account a ON a.id=m.account_id
 JOIN vega.company_registry c ON c.id=m.company_id
 WHERE m.company_id=client_address.company_id AND m.active AND a.active AND c.active)
) WITH CHECK (
 company_id = current_setting('vega.company_id', true)
 AND EXISTS (SELECT 1 FROM vega.company_membership m
 JOIN vega.account a ON a.id=m.account_id
 JOIN vega.company_registry c ON c.id=m.company_id
 WHERE m.company_id=client_address.company_id AND m.active AND a.active AND c.active)
);

ALTER TABLE vega.company_settings ADD COLUMN contract_terms text NOT NULL DEFAULT '';
