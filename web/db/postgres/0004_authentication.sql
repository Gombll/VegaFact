CREATE TABLE vega.auth_credential(account_id text PRIMARY KEY REFERENCES vega.account(id), password_hash text NOT NULL);
CREATE TABLE vega.auth_session(token_hash text PRIMARY KEY, account_id text NOT NULL REFERENCES vega.account(id), company_id text NOT NULL REFERENCES vega.company_registry(id), expires_at timestamptz NOT NULL);
CREATE INDEX auth_session_account ON vega.auth_session(account_id);
CREATE TABLE vega.auth_attempt(bucket text PRIMARY KEY, started_at timestamptz NOT NULL, attempts integer NOT NULL);
CREATE TABLE vega.auth_event(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, account_id text, company_id text, action text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE vega.auth_credential ENABLE ROW LEVEL SECURITY;
ALTER TABLE vega.auth_session ENABLE ROW LEVEL SECURITY;
ALTER TABLE vega.auth_attempt ENABLE ROW LEVEL SECURITY;
ALTER TABLE vega.auth_event ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON vega.auth_credential,vega.auth_session,vega.auth_attempt,vega.auth_event FROM PUBLIC;

CREATE FUNCTION vega.provision_member() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,vega AS $$
DECLARE account_key text;
BEGIN
 INSERT INTO vega.account(id,email) VALUES(gen_random_uuid()::text,lower(NEW.email)) ON CONFLICT(lower(email)) DO NOTHING;
 SELECT id INTO account_key FROM vega.account WHERE lower(email)=lower(NEW.email);
 INSERT INTO vega.company_membership(account_id,company_id,user_id) VALUES(account_key,NEW.company_id,NEW.id);
 RETURN NEW;
END $$;
CREATE TRIGGER provision_member AFTER INSERT ON vega.app_user FOR EACH ROW EXECUTE FUNCTION vega.provision_member();

-- Entry points are callable only by the trusted backend role, never the browser.
CREATE FUNCTION vega.auth_service(action text, data jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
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
  INSERT INTO vega.auth_credential VALUES(account_key,data->>'hash');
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
  IF account_key<>session_row.account_id AND (SELECT count(*) FROM vega.company_membership WHERE account_id=account_key)>1 THEN RAISE EXCEPTION 'shared_account_password'; END IF;
  IF NOT EXISTS(SELECT 1 FROM vega.auth_credential WHERE account_id=session_row.account_id AND password_hash=data->>'previousHash') THEN RAISE EXCEPTION 'access_denied'; END IF;
  INSERT INTO vega.auth_credential VALUES(account_key,data->>'hash') ON CONFLICT(account_id) DO UPDATE SET password_hash=excluded.password_hash;
  DELETE FROM vega.auth_session WHERE account_id=account_key;
  INSERT INTO vega.auth_event(account_id,company_id,action) VALUES(account_key,session_row.company_id,'Cambio de contraseña');
  RETURN jsonb_build_object('self',account_key=session_row.account_id);
 END IF;
 RAISE EXCEPTION 'unknown_auth_action';
END $$;
REVOKE EXECUTE ON FUNCTION vega.auth_service(text,jsonb),vega.provision_member() FROM PUBLIC;
