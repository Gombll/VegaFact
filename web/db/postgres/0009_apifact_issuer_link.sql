-- Issuer API keys are encrypted by the VegaFact server, never returned to the browser.
CREATE TABLE vega.apifact_connection (
 company_id text PRIMARY KEY REFERENCES vega.company_registry(id),
 issuer_id text NOT NULL UNIQUE,
 encrypted_key text NOT NULL,
 linked_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE vega.apifact_connection ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON vega.apifact_connection FROM PUBLIC;

CREATE FUNCTION vega.platform_apifact(action text,data jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,vega AS $$
DECLARE owner_id text; profile jsonb; linked_id text;
BEGIN
 SELECT s.account_id INTO owner_id FROM vega.auth_session s
 JOIN vega.account a ON a.id=s.account_id AND a.active
 JOIN vega.platform_owner o ON o.account_id=s.account_id
 WHERE s.token_hash=data->>'token' AND s.expires_at>now();
 IF owner_id IS NULL THEN RAISE EXCEPTION 'platform_access_denied'; END IF;
 SELECT jsonb_build_object('ruc',c.ruc,'legalName',f.legal_name,
  'tradeName',f.trade_name,'address',f.address,'ubigeo',f.ubigeo,
  'department',f.department,'province',f.province,'district',f.district,
  'establishmentCode',f.establishment_code),f.apifact_issuer_id INTO profile,linked_id
 FROM vega.company_registry c JOIN vega.fiscal_profile f ON f.company_id=c.id
 WHERE c.id=data->>'company' AND c.active;
 IF profile IS NULL THEN RAISE EXCEPTION 'company_not_found'; END IF;
 IF action='profile' THEN RETURN jsonb_build_object('profile',profile,'issuerId',linked_id); END IF;
 IF action<>'link' OR linked_id IS NOT NULL OR
  coalesce(data->>'issuerId','') !~ '^[a-f0-9-]{36}$' OR
  coalesce(length(data->>'encryptedKey'),0) NOT BETWEEN 40 AND 2000
 THEN RAISE EXCEPTION 'issuer_link_unavailable'; END IF;
 INSERT INTO vega.apifact_connection(company_id,issuer_id,encrypted_key)
  VALUES(data->>'company',data->>'issuerId',data->>'encryptedKey');
 UPDATE vega.fiscal_profile SET apifact_issuer_id=data->>'issuerId' WHERE company_id=data->>'company';
 INSERT INTO vega.auth_event(account_id,company_id,action) VALUES(owner_id,data->>'company','Emisor ApiFact vinculado');
 RETURN jsonb_build_object('ok',true,'issuerId',data->>'issuerId');
END $$;
REVOKE EXECUTE ON FUNCTION vega.platform_apifact(text,jsonb) FROM PUBLIC;
