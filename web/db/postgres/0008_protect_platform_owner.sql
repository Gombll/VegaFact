-- Keep the platform account out of customer companies created later.
CREATE FUNCTION vega.prevent_platform_owner_membership() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,vega AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM vega.platform_owner o JOIN vega.account a ON a.id=o.account_id
           WHERE lower(a.email)=lower(NEW.email))
  THEN RAISE EXCEPTION 'platform_owner_cannot_be_tenant_admin'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER prevent_platform_owner_membership BEFORE INSERT ON vega.app_user
 FOR EACH ROW EXECUTE FUNCTION vega.prevent_platform_owner_membership();
REVOKE EXECUTE ON FUNCTION vega.prevent_platform_owner_membership() FROM PUBLIC;
