-- Returns an issuer API key only to the trusted server, scoped to the
-- authenticated account's active company transaction.
CREATE FUNCTION vega.apifact_lookup_access() RETURNS TABLE(issuer_id text, encrypted_key text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,vega AS $$
DECLARE account_key text:=current_setting('vega.account_id',true);
        company_key text:=current_setting('vega.company_id',true);
BEGIN
 IF account_key IS NULL OR company_key IS NULL OR NOT EXISTS (
   SELECT 1 FROM vega.company_membership m
   JOIN vega.company_registry c ON c.id=m.company_id AND c.active
   JOIN vega.account a ON a.id=m.account_id AND a.active
   JOIN vega.app_user u ON u.company_id=m.company_id AND u.id=m.user_id AND u.state='Activo'
   WHERE m.account_id=account_key AND m.company_id=company_key AND m.active
 ) THEN RAISE EXCEPTION 'access_denied'; END IF;
 RETURN QUERY SELECT ac.issuer_id,ac.encrypted_key
   FROM vega.apifact_connection ac
   JOIN vega.company_registry c ON c.id=ac.company_id AND c.active
   WHERE ac.company_id=company_key;
END $$;
REVOKE EXECUTE ON FUNCTION vega.apifact_lookup_access() FROM PUBLIC;
