-- Platform ownership is independent from a tenant's Administrador role.
CREATE TABLE vega.platform_owner (
 account_id text PRIMARY KEY REFERENCES vega.account(id),
 singleton boolean NOT NULL DEFAULT true CHECK (singleton),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(singleton)
);
CREATE TABLE vega.platform_customer (
 company_id text PRIMARY KEY REFERENCES vega.company_registry(id),
 plan_name text NOT NULL DEFAULT '',
 subscription_state text NOT NULL DEFAULT 'Configuración'
  CHECK(subscription_state IN ('Configuración','Activo','Suspendido')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE vega.platform_invite (
 token_hash text PRIMARY KEY,
 company_id text NOT NULL REFERENCES vega.company_registry(id),
 account_id text NOT NULL REFERENCES vega.account(id),
 created_by text NOT NULL REFERENCES vega.account(id),
 expires_at timestamptz NOT NULL,
 used_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX platform_invite_open ON vega.platform_invite(company_id,account_id) WHERE used_at IS NULL;
ALTER TABLE vega.platform_owner ENABLE ROW LEVEL SECURITY;
ALTER TABLE vega.platform_customer ENABLE ROW LEVEL SECURITY;
ALTER TABLE vega.platform_invite ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON vega.platform_owner,vega.platform_customer,vega.platform_invite FROM PUBLIC;

-- The existing local setup account becomes the sole platform owner. A fresh
-- installation gets the same assignment when its setup audit event is written.
INSERT INTO vega.platform_owner(account_id)
 SELECT e.account_id FROM vega.auth_event e JOIN vega.auth_credential a ON a.account_id=e.account_id
 WHERE e.action IN ('Configuración inicial','Configuración inicial local') AND e.account_id IS NOT NULL
 ORDER BY e.created_at,e.id LIMIT 1;
INSERT INTO vega.platform_customer(company_id)
 SELECT id FROM vega.company_registry;
CREATE FUNCTION vega.provision_platform_owner() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,vega AS $$
BEGIN
 IF NEW.action='Configuración inicial' THEN
  INSERT INTO vega.platform_owner(account_id) VALUES(NEW.account_id) ON CONFLICT DO NOTHING;
  INSERT INTO vega.platform_customer(company_id) VALUES(NEW.company_id) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER provision_platform_owner AFTER INSERT ON vega.auth_event
 FOR EACH ROW EXECUTE FUNCTION vega.provision_platform_owner();

CREATE FUNCTION vega.platform_service(action text,data jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,vega AS $$
DECLARE owner_id text; result jsonb; admin_id text;
BEGIN
 SELECT s.account_id INTO owner_id FROM vega.auth_session s
 JOIN vega.account a ON a.id=s.account_id AND a.active
 JOIN vega.platform_owner o ON o.account_id=s.account_id
 WHERE s.token_hash=data->>'token' AND s.expires_at>now();
 IF action='status' THEN RETURN jsonb_build_object('owner',owner_id IS NOT NULL); END IF;
 IF owner_id IS NULL THEN RAISE EXCEPTION 'platform_access_denied'; END IF;
 IF action='list' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_object(
   'id',c.id,'name',c.name,'ruc',c.ruc,'active',c.active,
   'plan',p.plan_name,'subscription',p.subscription_state,
   'adminName',u.name,'adminEmail',u.email,
   'issuerLinked',f.apifact_issuer_id IS NOT NULL,
   'credentialConfigured',EXISTS(SELECT 1 FROM vega.auth_credential ac JOIN vega.company_membership m ON m.account_id=ac.account_id WHERE m.company_id=c.id AND m.user_id='owner'),
   'invitationPending',EXISTS(SELECT 1 FROM vega.platform_invite i WHERE i.company_id=c.id AND i.used_at IS NULL AND i.expires_at>now())
  ) ORDER BY c.created_at DESC),'[]'::jsonb) INTO result
  FROM vega.company_registry c JOIN vega.platform_customer p ON p.company_id=c.id
  LEFT JOIN vega.app_user u ON u.company_id=c.id AND u.id='owner'
  LEFT JOIN vega.fiscal_profile f ON f.company_id=c.id;
  RETURN result;
 END IF;
 IF action='renew-invite' THEN
  IF coalesce(data->>'invitationHash','') !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'invalid_invitation'; END IF;
  SELECT m.account_id INTO admin_id FROM vega.company_membership m
  JOIN vega.company_registry c ON c.id=m.company_id AND c.active
  WHERE m.company_id=data->>'company' AND m.user_id='owner';
  IF admin_id IS NULL OR EXISTS(SELECT 1 FROM vega.auth_credential WHERE account_id=admin_id) THEN RAISE EXCEPTION 'invitation_unavailable'; END IF;
  UPDATE vega.platform_invite SET used_at=now() WHERE company_id=data->>'company' AND account_id=admin_id AND used_at IS NULL;
  INSERT INTO vega.platform_invite(token_hash,company_id,account_id,created_by,expires_at)
   VALUES(data->>'invitationHash',data->>'company',admin_id,owner_id,now()+interval '7 days');
  INSERT INTO vega.auth_event(account_id,company_id,action) VALUES(owner_id,data->>'company','Invitación renovada');
  RETURN jsonb_build_object('ok',true);
 END IF;
 RAISE EXCEPTION 'unknown_platform_action';
END $$;

CREATE OR REPLACE FUNCTION vega.create_company(data jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,vega AS $$
DECLARE owner_id text; company_key text := gen_random_uuid()::text; admin_account text;
 display_name text := btrim(data->>'name'); legal_name text := btrim(data->>'legalName');
 ruc_value text := btrim(data->>'ruc'); address_value text := btrim(data->>'address');
 ubigeo_value text := btrim(data->>'ubigeo'); department_value text := btrim(data->>'department');
 province_value text := btrim(data->>'province'); district_value text := btrim(data->>'district');
 trade_name_value text := coalesce(btrim(data->>'tradeName'),''); establishment_value text := coalesce(nullif(btrim(data->>'establishmentCode'),''),'0000');
 admin_name_value text := btrim(data->>'adminName'); admin_email_value text := lower(btrim(data->>'adminEmail'));
 credential_exists boolean;
BEGIN
 PERFORM pg_advisory_xact_lock_shared(76432111);
 SELECT s.account_id INTO owner_id FROM vega.auth_session s
 JOIN vega.account a ON a.id=s.account_id AND a.active
 JOIN vega.platform_owner o ON o.account_id=s.account_id
 WHERE s.token_hash=data->>'token' AND s.expires_at>now() FOR UPDATE OF s;
 IF owner_id IS NULL THEN RAISE EXCEPTION 'platform_access_denied'; END IF;
 IF coalesce(length(display_name),0) NOT BETWEEN 1 AND 100 OR coalesce(length(legal_name),0) NOT BETWEEN 1 AND 200
  OR coalesce(length(address_value),0) NOT BETWEEN 1 AND 200 OR length(trade_name_value)>200
  OR coalesce(length(department_value),0) NOT BETWEEN 1 AND 100 OR coalesce(length(province_value),0) NOT BETWEEN 1 AND 100
  OR coalesce(length(district_value),0) NOT BETWEEN 1 AND 100 OR coalesce(ubigeo_value !~ '^[0-9]{6}$',true)
  OR coalesce(establishment_value !~ '^[0-9]{4}$',true) OR coalesce(NOT vega.valid_ruc(ruc_value),true)
  OR coalesce(length(admin_name_value),0) NOT BETWEEN 1 AND 100 OR coalesce(length(admin_email_value),0) NOT BETWEEN 3 AND 254
  OR admin_email_value !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  OR data->>'invitationHash' !~ '^[a-f0-9]{64}$'
 THEN RAISE EXCEPTION 'invalid_company_profile'; END IF;
 INSERT INTO vega.company_registry(id,name,ruc) VALUES(company_key,display_name,ruc_value);
 INSERT INTO vega.company_settings(company_id,id,name,ruc,address,warehouse)
  VALUES(company_key,'main',display_name,ruc_value,address_value,'Almacén principal');
 INSERT INTO vega.warehouse(company_id,id,name) VALUES(company_key,'main','Almacén principal');
 INSERT INTO vega.fiscal_profile(company_id,legal_name,trade_name,address,ubigeo,department,province,district,establishment_code)
  VALUES(company_key,legal_name,trade_name_value,address_value,ubigeo_value,department_value,province_value,district_value,establishment_value);
 INSERT INTO vega.platform_customer(company_id) VALUES(company_key) ON CONFLICT DO NOTHING;
 INSERT INTO vega.app_user(company_id,id,name,email,role) VALUES(company_key,'owner',admin_name_value,admin_email_value,'Administrador');
 SELECT m.account_id INTO admin_account FROM vega.company_membership m WHERE m.company_id=company_key AND m.user_id='owner';
 SELECT EXISTS(SELECT 1 FROM vega.auth_credential WHERE account_id=admin_account) INTO credential_exists;
 IF NOT credential_exists THEN
  INSERT INTO vega.platform_invite(token_hash,company_id,account_id,created_by,expires_at)
   VALUES(data->>'invitationHash',company_key,admin_account,owner_id,now()+interval '7 days');
 END IF;
 INSERT INTO vega.auth_event(account_id,company_id,action) VALUES(owner_id,company_key,'Empresa creada desde plataforma');
 RETURN jsonb_build_object('id',company_key,'name',display_name,'invitationRequired',NOT credential_exists);
END $$;

CREATE FUNCTION vega.platform_invitation(action text,data jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,vega AS $$
DECLARE invitation vega.platform_invite; company_name text; invited_email text;
BEGIN
 SELECT * INTO invitation FROM vega.platform_invite
 WHERE token_hash=data->>'tokenHash' AND used_at IS NULL AND expires_at>now() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'invitation_invalid'; END IF;
 SELECT c.name,a.email INTO company_name,invited_email FROM vega.company_registry c
 JOIN vega.account a ON a.id=invitation.account_id WHERE c.id=invitation.company_id AND c.active AND a.active;
 IF NOT FOUND THEN RAISE EXCEPTION 'invitation_invalid'; END IF;
 IF action='inspect' THEN RETURN jsonb_build_object('company',company_name,'email',invited_email); END IF;
 IF action<>'accept' OR coalesce(data->>'passwordHash','') !~ '^v1\$[a-f0-9]{32}\$[a-f0-9]{64}$' THEN RAISE EXCEPTION 'invitation_invalid'; END IF;
 IF EXISTS(SELECT 1 FROM vega.auth_credential WHERE account_id=invitation.account_id) THEN RAISE EXCEPTION 'invitation_invalid'; END IF;
 INSERT INTO vega.auth_credential(account_id,password_hash) VALUES(invitation.account_id,data->>'passwordHash');
 UPDATE vega.platform_invite SET used_at=now() WHERE token_hash=invitation.token_hash;
 INSERT INTO vega.auth_event(account_id,company_id,action) VALUES(invitation.account_id,invitation.company_id,'Invitación aceptada');
 RETURN jsonb_build_object('ok',true);
END $$;
REVOKE EXECUTE ON FUNCTION vega.platform_service(text,jsonb),vega.platform_invitation(text,jsonb),vega.provision_platform_owner() FROM PUBLIC;
