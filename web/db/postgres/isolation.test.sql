-- Run only in a disposable database with 0001_structure.sql applied.
-- All fixture data, grants and the temporary role are rolled back.
BEGIN;
CREATE ROLE vega_isolation_test NOLOGIN NOSUPERUSER NOBYPASSRLS;
GRANT USAGE ON SCHEMA vega TO vega_isolation_test;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA vega TO vega_isolation_test;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA vega TO vega_isolation_test;
REVOKE INSERT, UPDATE, DELETE ON vega.account, vega.company_registry, vega.company_membership FROM vega_isolation_test;

INSERT INTO vega.company_registry(id,name) VALUES ('test-a','Empresa A'),('test-b','Empresa B');
INSERT INTO vega.account(id,email) VALUES ('account-a','a@example.invalid'),('account-b','b@example.invalid');
INSERT INTO vega.app_user(company_id,id,name,email,role) VALUES
 ('test-a','owner','A','same@example.invalid','Administrador'),
 ('test-b','owner','B','same@example.invalid','Administrador');
INSERT INTO vega.company_membership(account_id,company_id,user_id) VALUES
 ('account-a','test-a','owner'),('account-b','test-b','owner');
INSERT INTO vega.company_settings(company_id,id,name,warehouse) VALUES
 ('test-a','main','Empresa A','Principal'),('test-b','main','Empresa B','Principal');
INSERT INTO vega.client(company_id,id,doc,name) VALUES
 ('test-a','shared-id','12345678','Cliente A'),('test-b','shared-id','12345678','Cliente B'),
 ('test-b','only-b','87654321','Solo B');

SET LOCAL ROLE vega_isolation_test;
DO $$ BEGIN
 IF (SELECT count(*) FROM vega.client) <> 0 THEN RAISE EXCEPTION 'Missing context leaked data'; END IF;
END $$;
SELECT set_config('vega.account_id','account-a',true),set_config('vega.company_id','test-a',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM vega.client) <> 1 THEN RAISE EXCEPTION 'Tenant read isolation failed'; END IF;
 IF (SELECT name FROM vega.client WHERE id='shared-id') <> 'Cliente A' THEN RAISE EXCEPTION 'ID collision'; END IF;
 IF (SELECT count(*) FROM vega.company_registry) <> 1 THEN RAISE EXCEPTION 'Registry leaked companies'; END IF;
 UPDATE vega.client SET name='intrusion' WHERE company_id='test-b';
 IF FOUND THEN RAISE EXCEPTION 'Cross-tenant update allowed'; END IF;
 DELETE FROM vega.client WHERE company_id='test-b';
 IF FOUND THEN RAISE EXCEPTION 'Cross-tenant delete allowed'; END IF;
 BEGIN
  INSERT INTO vega.client(company_id,id,doc,name) VALUES ('test-b','intrusion','999','Intrusion');
  RAISE EXCEPTION 'Cross-tenant insert allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  INSERT INTO vega.client(id,doc,name) VALUES ('duplicate','12345678','Duplicate');
  RAISE EXCEPTION 'Duplicate within same company allowed';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
  INSERT INTO vega.quote(company_id,id,client_id,concept,total_cents,date) VALUES ('test-a','bad-quote','only-b','Cross-tenant',100,'2026-09-22');
  RAISE EXCEPTION 'Cross-tenant foreign key allowed';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 BEGIN
  INSERT INTO vega.company_membership(account_id,company_id,user_id) VALUES ('account-a','test-b','owner');
  RAISE EXCEPTION 'Runtime granted itself membership';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
-- Changing the company setting alone must not grant access.
SELECT set_config('vega.company_id','test-b',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM vega.client) <> 0 THEN RAISE EXCEPTION 'Forged company context allowed'; END IF;
END $$;
SELECT set_config('vega.account_id','account-b',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM vega.client) <> 2 THEN RAISE EXCEPTION 'Company B cannot read own data'; END IF;
 IF (SELECT name FROM vega.client WHERE id='shared-id') <> 'Cliente B' THEN RAISE EXCEPTION 'Company B was modified'; END IF;
END $$;
RESET ROLE;
UPDATE vega.company_membership SET active=false WHERE account_id='account-b';
SET LOCAL ROLE vega_isolation_test;
DO $$ BEGIN
 IF (SELECT count(*) FROM vega.client) <> 0 THEN RAISE EXCEPTION 'Revoked membership still has access'; END IF;
END $$;
ROLLBACK;
SELECT 'PASS: no context, read/write isolation, duplicate scopes, composite foreign keys, forged company, membership permissions and revocation' AS result;
