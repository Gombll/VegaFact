-- Password recovery by email. Only the SHA-256 of each one-time token is stored; tokens last
-- 30 minutes, are single use, and completing one ends every open session of the account.
CREATE TABLE vega.password_reset(
  token_hash text PRIMARY KEY,
  account_id text NOT NULL REFERENCES vega.account(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  CONSTRAINT password_reset_token CHECK (token_hash ~ '^[a-f0-9]{64}$')
);
CREATE INDEX password_reset_account ON vega.password_reset(account_id);
ALTER TABLE vega.password_reset ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON vega.password_reset FROM PUBLIC;

CREATE FUNCTION vega.password_reset_service(action text, data jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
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
  UPDATE vega.auth_credential SET password_hash=data->>'hash' WHERE account_id=reset_row.account_id;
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
REVOKE EXECUTE ON FUNCTION vega.password_reset_service(text,jsonb) FROM PUBLIC;
