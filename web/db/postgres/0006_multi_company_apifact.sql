-- ApiFact keeps its issuers and secrets in a separate database. VegaFact stores
-- only the issuer identity and the public fiscal fields needed to provision it.
CREATE FUNCTION vega.valid_ruc(value text) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE weights integer[] := ARRAY[5,4,3,2,7,6,5,4,3,2]; total integer := 0; i integer;
BEGIN
 IF value !~ '^(10|15|16|17|20)[0-9]{9}$' THEN RETURN false; END IF;
 FOR i IN 1..10 LOOP total := total + substring(value,i,1)::integer * weights[i]; END LOOP;
 RETURN ((11 - total % 11) % 10) = substring(value,11,1)::integer;
END $$;

CREATE TABLE vega.fiscal_profile (
 company_id text PRIMARY KEY REFERENCES vega.company_registry(id),
 legal_name text NOT NULL,
 trade_name text NOT NULL DEFAULT '',
 address text NOT NULL DEFAULT '',
 ubigeo text NOT NULL DEFAULT '',
 department text NOT NULL DEFAULT '',
 province text NOT NULL DEFAULT '',
 district text NOT NULL DEFAULT '',
 establishment_code text NOT NULL DEFAULT '0000',
 apifact_issuer_id text UNIQUE,
 CONSTRAINT fiscal_ubigeo CHECK (ubigeo = '' OR ubigeo ~ '^[0-9]{6}$'),
 CONSTRAINT fiscal_establishment CHECK (establishment_code ~ '^[0-9]{4}$')
);
INSERT INTO vega.fiscal_profile(company_id,legal_name,address)
 SELECT c.id,s.name,s.address FROM vega.company_registry c
 JOIN vega.company_settings s ON s.company_id=c.id AND s.id='main';
ALTER TABLE vega.fiscal_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE vega.fiscal_profile FORCE ROW LEVEL SECURITY;
CREATE POLICY fiscal_profile_member ON vega.fiscal_profile FOR SELECT USING (
 company_id=current_setting('vega.company_id',true) AND EXISTS (
  SELECT 1 FROM vega.company_membership m WHERE m.company_id=fiscal_profile.company_id
   AND m.account_id=current_setting('vega.account_id',true) AND m.active));

-- Keep the operational name and RUC used by the company picker in sync.
CREATE FUNCTION vega.sync_company_registry() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,vega AS $$
BEGIN
 IF NEW.ruc IS DISTINCT FROM OLD.ruc AND NEW.ruc <> '' AND NOT vega.valid_ruc(NEW.ruc) THEN RAISE EXCEPTION 'invalid_company_ruc'; END IF;
 UPDATE vega.company_registry SET name=NEW.name,ruc=NEW.ruc WHERE id=NEW.company_id;
 RETURN NEW;
END $$;
CREATE TRIGGER sync_company_registry AFTER UPDATE OF name,ruc ON vega.company_settings
 FOR EACH ROW EXECUTE FUNCTION vega.sync_company_registry();

CREATE FUNCTION vega.create_company(data jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,vega AS $$
DECLARE session_row vega.auth_session; company_key text := gen_random_uuid()::text;
 display_name text := btrim(data->>'name'); legal_name text := btrim(data->>'legalName');
 ruc_value text := btrim(data->>'ruc'); address_value text := btrim(data->>'address');
 ubigeo_value text := btrim(data->>'ubigeo'); department_value text := btrim(data->>'department');
 province_value text := btrim(data->>'province'); district_value text := btrim(data->>'district');
 trade_name_value text := coalesce(btrim(data->>'tradeName'),''); establishment_value text := coalesce(nullif(btrim(data->>'establishmentCode'),''),'0000');
 owner_name text; owner_email text;
BEGIN
 PERFORM pg_advisory_xact_lock_shared(76432111);
 SELECT * INTO session_row FROM vega.auth_session WHERE token_hash=data->>'token' AND expires_at>now() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'access_denied'; END IF;
 SELECT u.name,a.email INTO owner_name,owner_email FROM vega.company_membership m
 JOIN vega.app_user u ON u.company_id=m.company_id AND u.id=m.user_id
 JOIN vega.account a ON a.id=m.account_id
 JOIN vega.company_registry c ON c.id=m.company_id
 WHERE m.account_id=session_row.account_id AND m.company_id=session_row.company_id
  AND m.active AND a.active AND c.active AND u.state='Activo' AND u.role='Administrador';
 IF NOT FOUND THEN RAISE EXCEPTION 'access_denied'; END IF;
 IF coalesce(length(display_name),0) NOT BETWEEN 1 AND 100 OR coalesce(length(legal_name),0) NOT BETWEEN 1 AND 200
  OR coalesce(length(address_value),0) NOT BETWEEN 1 AND 200 OR length(trade_name_value)>200
  OR coalesce(length(department_value),0) NOT BETWEEN 1 AND 100 OR coalesce(length(province_value),0) NOT BETWEEN 1 AND 100
  OR coalesce(length(district_value),0) NOT BETWEEN 1 AND 100 OR coalesce(ubigeo_value !~ '^[0-9]{6}$',true)
  OR coalesce(establishment_value !~ '^[0-9]{4}$',true) OR coalesce(NOT vega.valid_ruc(ruc_value),true)
 THEN RAISE EXCEPTION 'invalid_company_profile'; END IF;
 INSERT INTO vega.company_registry(id,name,ruc) VALUES(company_key,display_name,ruc_value);
 INSERT INTO vega.company_settings(company_id,id,name,ruc,address,warehouse)
  VALUES(company_key,'main',display_name,ruc_value,address_value,'Almacén principal');
 INSERT INTO vega.warehouse(company_id,id,name) VALUES(company_key,'main','Almacén principal');
 INSERT INTO vega.fiscal_profile(company_id,legal_name,trade_name,address,ubigeo,department,province,district,establishment_code)
  VALUES(company_key,legal_name,trade_name_value,address_value,ubigeo_value,department_value,province_value,district_value,establishment_value);
 INSERT INTO vega.app_user(company_id,id,name,email,role) VALUES(company_key,'owner',owner_name,owner_email,'Administrador');
 UPDATE vega.auth_session SET company_id=company_key WHERE token_hash=data->>'token';
 INSERT INTO vega.auth_event(account_id,company_id,action) VALUES(session_row.account_id,company_key,'Empresa creada');
 RETURN jsonb_build_object('id',company_key,'name',display_name);
END $$;
REVOKE EXECUTE ON FUNCTION vega.valid_ruc(text),vega.sync_company_registry(),vega.create_company(jsonb) FROM PUBLIC;
