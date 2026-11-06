-- Identity and fiscal-identity guards found in the 2026-10 security audit.
-- 1. A tenant Administrador cannot set the password of the platform owner account.
-- 2. A password one account sets for another is "assigned", not proof that the email's owner
--    controls the account: onboarding a new company still requires the one-time invitation,
--    and the new company's membership stays inactive until it is accepted.
-- 3. The company RUC binds the ApiFact issuer, so only the platform owner sets it, and never
--    once an issuer is linked or fiscal documents exist.

-- Who set the password when it was not the account holder; NULL means the holder set it.
ALTER TABLE vega.auth_credential ADD COLUMN assigned_by text REFERENCES vega.account(id);

CREATE OR REPLACE FUNCTION vega.auth_service(action text, data jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,vega AS $$
DECLARE result jsonb; session_row vega.auth_session; account_key text; company_key text; user_key text; current_role_name text; attempts_count integer;
BEGIN
 IF action='status' THEN RETURN jsonb_build_object('setupNeeded',NOT EXISTS(SELECT 1 FROM vega.auth_credential)); END IF;
 IF action='rate' THEN
  INSERT INTO vega.auth_attempt(bucket,started_at,attempts) VALUES('login',clock_timestamp(),1)
  ON CONFLICT(bucket) DO UPDATE SET attempts=CASE WHEN vega.auth_attempt.started_at<clock_timestamp()-interval '1 minute' THEN 1 ELSE vega.auth_attempt.attempts+1 END,
   started_at=CASE WHEN vega.auth_attempt.started_at<clock_timestamp()-interval '1 minute' THEN clock_timestamp() ELSE vega.auth_attempt.started_at END RETURNING attempts INTO attempts_count;
  RETURN jsonb_build_object('allowed',attempts_count<=10);
 END IF;
 IF action='lookup' THEN
  SELECT jsonb_build_object('account',a.id,'hash',c.password_hash) INTO result FROM vega.account a JOIN vega.auth_credential c ON c.account_id=a.id WHERE lower(a.email)=lower(data->>'email') AND a.active;
  RETURN coalesce(result,'{}'::jsonb);
 END IF;
 IF action='setup' THEN
  PERFORM pg_advisory_xact_lock(76432109);
  IF EXISTS(SELECT 1 FROM vega.auth_credential) THEN RAISE EXCEPTION 'setup_exists'; END IF;
  SELECT id INTO company_key FROM vega.company_registry ORDER BY created_at LIMIT 1;
  IF company_key IS NULL THEN
   company_key:=gen_random_uuid()::text;
   INSERT INTO vega.company_registry(id,name) VALUES(company_key,'Vega Gases');
   INSERT INTO vega.company_settings(company_id,id,name,warehouse) VALUES(company_key,'main','Vega Gases','Almacén principal');
   INSERT INTO vega.warehouse(company_id,id,name) VALUES(company_key,'main','Almacén principal');
  END IF;
  IF EXISTS(SELECT 1 FROM vega.app_user WHERE company_id=company_key AND id='owner') THEN
   SELECT account_id INTO account_key FROM vega.company_membership WHERE company_id=company_key AND user_id='owner';
   UPDATE vega.account SET email=lower(data->>'email') WHERE id=account_key;
   UPDATE vega.app_user SET name=data->>'name',email=lower(data->>'email'),role='Administrador',state='Activo' WHERE company_id=company_key AND id='owner';
  ELSE
   INSERT INTO vega.app_user(company_id,id,name,email,role) VALUES(company_key,'owner',data->>'name',lower(data->>'email'),'Administrador');
   SELECT account_id INTO account_key FROM vega.company_membership WHERE company_id=company_key AND user_id='owner';
  END IF;
  INSERT INTO vega.auth_credential(account_id,password_hash) VALUES(account_key,data->>'hash');
  INSERT INTO vega.auth_event(account_id,company_id,action) VALUES(account_key,company_key,'Configuración inicial');
  RETURN jsonb_build_object('account',account_key);
 END IF;
 IF action='login' THEN
  account_key:=data->>'account';
  SELECT m.company_id INTO company_key FROM vega.company_membership m JOIN vega.company_registry c ON c.id=m.company_id JOIN vega.app_user u ON u.company_id=m.company_id AND u.id=m.user_id JOIN vega.account a ON a.id=m.account_id
   WHERE m.account_id=account_key AND m.active AND c.active AND a.active AND u.state='Activo' ORDER BY c.created_at LIMIT 1;
  IF company_key IS NULL THEN RAISE EXCEPTION 'access_denied'; END IF;
  DELETE FROM vega.auth_session WHERE expires_at<now();
  INSERT INTO vega.auth_session VALUES(data->>'token',account_key,company_key,now()+interval '12 hours');
  INSERT INTO vega.auth_event(account_id,company_id,action) VALUES(account_key,company_key,'Inicio de sesión');
  RETURN jsonb_build_object('ok',true);
 END IF;
 SELECT * INTO session_row FROM vega.auth_session WHERE token_hash=data->>'token' AND expires_at>now();
 IF NOT FOUND THEN RETURN '{}'::jsonb; END IF;
 IF action='logout' THEN DELETE FROM vega.auth_session WHERE token_hash=data->>'token'; RETURN '{}'::jsonb; END IF;
 IF NOT EXISTS(SELECT 1 FROM vega.account WHERE id=session_row.account_id AND active) THEN RETURN '{}'::jsonb; END IF;
 IF action='switch' THEN
  IF NOT EXISTS(SELECT 1 FROM vega.company_membership m JOIN vega.company_registry c ON c.id=m.company_id JOIN vega.app_user u ON u.company_id=m.company_id AND u.id=m.user_id WHERE m.account_id=session_row.account_id AND m.company_id=data->>'company' AND m.active AND c.active AND u.state='Activo') THEN RAISE EXCEPTION 'access_denied'; END IF;
  UPDATE vega.auth_session SET company_id=data->>'company' WHERE token_hash=data->>'token'; RETURN jsonb_build_object('ok',true);
 END IF;
 SELECT m.user_id,u.role INTO user_key,current_role_name FROM vega.company_membership m JOIN vega.company_registry c ON c.id=m.company_id JOIN vega.app_user u ON u.company_id=m.company_id AND u.id=m.user_id
  WHERE m.account_id=session_row.account_id AND m.company_id=session_row.company_id AND m.active AND c.active AND u.state='Activo';
 IF NOT FOUND THEN RETURN '{}'::jsonb; END IF;
 IF action='session' THEN
  SELECT jsonb_agg(jsonb_build_object('id',c.id,'name',c.name)) INTO result FROM vega.company_membership m JOIN vega.company_registry c ON c.id=m.company_id JOIN vega.app_user u ON u.company_id=m.company_id AND u.id=m.user_id WHERE m.account_id=session_row.account_id AND m.active AND c.active AND u.state='Activo';
  RETURN jsonb_build_object('account',session_row.account_id,'company',session_row.company_id,'companies',result);
 END IF;
 IF action='password-hash' THEN SELECT password_hash INTO account_key FROM vega.auth_credential WHERE account_id=session_row.account_id; RETURN jsonb_build_object('hash',account_key); END IF;
 IF action='password' THEN
  IF data->>'target'<>user_key AND current_role_name<>'Administrador' THEN RAISE EXCEPTION 'access_denied'; END IF;
  SELECT account_id INTO account_key FROM vega.company_membership WHERE company_id=session_row.company_id AND user_id=data->>'target';
  IF account_key IS NULL THEN RAISE EXCEPTION 'access_denied'; END IF;
  -- The platform owner's authority reaches every company: only the owner changes that password.
  IF account_key<>session_row.account_id AND EXISTS(SELECT 1 FROM vega.platform_owner WHERE account_id=account_key) THEN RAISE EXCEPTION 'access_denied'; END IF;
  IF account_key<>session_row.account_id AND (SELECT count(*) FROM vega.company_membership WHERE account_id=account_key)>1 THEN RAISE EXCEPTION 'shared_account_password'; END IF;
  IF NOT EXISTS(SELECT 1 FROM vega.auth_credential WHERE account_id=session_row.account_id AND password_hash=data->>'previousHash') THEN RAISE EXCEPTION 'access_denied'; END IF;
  INSERT INTO vega.auth_credential(account_id,password_hash,assigned_by) VALUES(account_key,data->>'hash',nullif(session_row.account_id,account_key))
   ON CONFLICT(account_id) DO UPDATE SET password_hash=excluded.password_hash,assigned_by=excluded.assigned_by;
  DELETE FROM vega.auth_session WHERE account_id=account_key;
  -- A recovery link mailed before the change must not undo it.
  DELETE FROM vega.password_reset WHERE account_id=account_key AND used_at IS NULL;
  INSERT INTO vega.auth_event(account_id,company_id,action) VALUES(account_key,session_row.company_id,'Cambio de contraseña');
  RETURN jsonb_build_object('self',account_key=session_row.account_id);
 END IF;
 RAISE EXCEPTION 'unknown_auth_action';
END $$;

-- Completing a recovery link proves control of the mailbox: the password becomes the holder's.
CREATE OR REPLACE FUNCTION vega.password_reset_service(action text, data jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,vega AS $$
DECLARE account_key text; company_key text; person text; reset_row vega.password_reset;
BEGIN
 IF action='request' THEN
  -- Only active accounts with a password and an active membership can recover access.
  SELECT a.id,u.name,m.company_id INTO account_key,person,company_key
   FROM vega.account a JOIN vega.auth_credential c ON c.account_id=a.id
   JOIN vega.company_membership m ON m.account_id=a.id AND m.active
   JOIN vega.company_registry r ON r.id=m.company_id AND r.active
   JOIN vega.app_user u ON u.company_id=m.company_id AND u.id=m.user_id AND u.state='Activo'
   WHERE lower(a.email)=lower(data->>'email') AND a.active ORDER BY r.created_at LIMIT 1;
  IF account_key IS NULL THEN RETURN '{}'::jsonb; END IF;
  DELETE FROM vega.password_reset WHERE expires_at<now()-interval '1 day';
  -- At most three links per account and hour, so the mailbox cannot be flooded.
  IF (SELECT count(*) FROM vega.password_reset WHERE account_id=account_key AND created_at>now()-interval '1 hour')>=3 THEN
   RETURN jsonb_build_object('throttled',true);
  END IF;
  INSERT INTO vega.password_reset(token_hash,account_id,expires_at) VALUES(data->>'token',account_key,now()+interval '30 minutes');
  INSERT INTO vega.auth_event(account_id,company_id,action) VALUES(account_key,company_key,'Solicitud de recuperación de contraseña');
  RETURN jsonb_build_object('name',person);
 END IF;
 IF action='complete' THEN
  SELECT * INTO reset_row FROM vega.password_reset WHERE token_hash=data->>'token' FOR UPDATE;
  IF NOT FOUND OR reset_row.used_at IS NOT NULL OR reset_row.expires_at<=now()
     OR NOT EXISTS(SELECT 1 FROM vega.account WHERE id=reset_row.account_id AND active) THEN
   RAISE EXCEPTION 'reset_invalid';
  END IF;
  UPDATE vega.auth_credential SET password_hash=data->>'hash',assigned_by=NULL WHERE account_id=reset_row.account_id;
  UPDATE vega.password_reset SET used_at=now() WHERE token_hash=reset_row.token_hash;
  -- Any other pending link for the account stops working, and every session is closed.
  DELETE FROM vega.password_reset WHERE account_id=reset_row.account_id AND used_at IS NULL;
  DELETE FROM vega.auth_session WHERE account_id=reset_row.account_id;
  SELECT company_id INTO company_key FROM vega.company_membership WHERE account_id=reset_row.account_id AND active LIMIT 1;
  INSERT INTO vega.auth_event(account_id,company_id,action) VALUES(reset_row.account_id,company_key,'Recuperación de contraseña');
  RETURN jsonb_build_object('ok',true);
 END IF;
 RAISE EXCEPTION 'unknown_reset_action';
END $$;

CREATE OR REPLACE FUNCTION vega.platform_service(action text,data jsonb) RETURNS jsonb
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
   -- Configured only when the administrator set the password and the membership was accepted.
   'credentialConfigured',EXISTS(SELECT 1 FROM vega.auth_credential ac JOIN vega.company_membership m ON m.account_id=ac.account_id
     WHERE m.company_id=c.id AND m.user_id='owner' AND m.active AND ac.assigned_by IS NULL),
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
  -- An invitation is still needed while the admin membership waits for acceptance or the
  -- account has no password its holder chose.
  IF admin_id IS NULL OR (EXISTS(SELECT 1 FROM vega.auth_credential WHERE account_id=admin_id AND assigned_by IS NULL)
     AND EXISTS(SELECT 1 FROM vega.company_membership WHERE account_id=admin_id AND company_id=data->>'company' AND active))
  THEN RAISE EXCEPTION 'invitation_unavailable'; END IF;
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
 holder_credential boolean; any_credential boolean;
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
 -- Only a password the account holder chose proves they control the email. A password another
 -- company's administrator assigned does not: the invitation is still required, and until it is
 -- accepted the new membership stays inactive so that password cannot reach this company.
 SELECT EXISTS(SELECT 1 FROM vega.auth_credential WHERE account_id=admin_account AND assigned_by IS NULL),
        EXISTS(SELECT 1 FROM vega.auth_credential WHERE account_id=admin_account) INTO holder_credential,any_credential;
 IF NOT holder_credential THEN
  IF any_credential THEN UPDATE vega.company_membership SET active=false WHERE company_id=company_key AND user_id='owner'; END IF;
  INSERT INTO vega.platform_invite(token_hash,company_id,account_id,created_by,expires_at)
   VALUES(data->>'invitationHash',company_key,admin_account,owner_id,now()+interval '7 days');
 END IF;
 INSERT INTO vega.auth_event(account_id,company_id,action) VALUES(owner_id,company_key,'Empresa creada desde plataforma');
 RETURN jsonb_build_object('id',company_key,'name',display_name,'invitationRequired',NOT holder_credential);
END $$;

CREATE OR REPLACE FUNCTION vega.platform_invitation(action text,data jsonb) RETURNS jsonb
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
 -- A password the holder chose is kept; an assigned one is replaced by the holder's choice.
 IF EXISTS(SELECT 1 FROM vega.auth_credential WHERE account_id=invitation.account_id AND assigned_by IS NULL) THEN RAISE EXCEPTION 'invitation_invalid'; END IF;
 INSERT INTO vega.auth_credential(account_id,password_hash) VALUES(invitation.account_id,data->>'passwordHash')
  ON CONFLICT(account_id) DO UPDATE SET password_hash=excluded.password_hash,assigned_by=NULL;
 UPDATE vega.company_membership SET active=true WHERE account_id=invitation.account_id AND company_id=invitation.company_id AND user_id='owner';
 DELETE FROM vega.auth_session WHERE account_id=invitation.account_id;
 UPDATE vega.platform_invite SET used_at=now() WHERE token_hash=invitation.token_hash;
 INSERT INTO vega.auth_event(account_id,company_id,action) VALUES(invitation.account_id,invitation.company_id,'Invitación aceptada');
 RETURN jsonb_build_object('ok',true);
END $$;

CREATE OR REPLACE FUNCTION vega.sync_company_registry() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,vega AS $$
BEGIN
 IF NEW.ruc IS DISTINCT FROM OLD.ruc THEN
  IF NEW.ruc <> '' AND NOT vega.valid_ruc(NEW.ruc) THEN RAISE EXCEPTION 'invalid_company_ruc'; END IF;
  -- The issuer was provisioned for this RUC and issued documents carry it.
  IF EXISTS(SELECT 1 FROM vega.fiscal_profile WHERE company_id=NEW.company_id AND apifact_issuer_id IS NOT NULL)
     OR EXISTS(SELECT 1 FROM vega.fiscal_document WHERE company_id=NEW.company_id)
  THEN RAISE EXCEPTION 'company_ruc_locked'; END IF;
  IF NOT EXISTS(SELECT 1 FROM vega.platform_owner WHERE account_id=current_setting('vega.account_id',true))
  THEN RAISE EXCEPTION 'company_ruc_platform_managed'; END IF;
 END IF;
 UPDATE vega.company_registry SET name=NEW.name,ruc=NEW.ruc WHERE id=NEW.company_id;
 RETURN NEW;
END $$;
