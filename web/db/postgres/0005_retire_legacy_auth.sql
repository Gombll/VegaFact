ALTER TABLE vega.auth_event ADD COLUMN legacy_id text;
ALTER TABLE vega.auth_event ADD COLUMN target_user_id text;
INSERT INTO vega.auth_event(account_id,company_id,action,created_at,legacy_id,target_user_id)
 SELECT m.account_id,a.company_id,a.action,to_timestamp(a.date/1000.0),a.id,a.target_id
 FROM vega.local_auth_audit a LEFT JOIN vega.company_membership m ON m.company_id=a.company_id AND m.user_id=a.actor_id;
DROP TABLE vega.local_session;
DROP TABLE vega.local_credential;
DROP TABLE vega.local_login_window;
DROP TABLE vega.local_auth_audit;
