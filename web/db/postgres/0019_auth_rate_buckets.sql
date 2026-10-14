-- Sign-in rate limits per client address and per account, instead of one global counter that a
-- single client could exhaust for everybody. Buckets are opaque hashes computed by the backend.
CREATE FUNCTION vega.auth_rate(bucket text, maximum integer) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,vega AS $$
DECLARE attempts_count integer;
BEGIN
 IF bucket !~ '^[a-z]+:[a-f0-9]{1,64}$' OR maximum < 1 THEN RAISE EXCEPTION 'invalid_rate_bucket'; END IF;
 INSERT INTO vega.auth_attempt(bucket,started_at,attempts) VALUES(bucket,clock_timestamp(),1)
 ON CONFLICT ON CONSTRAINT auth_attempt_pkey DO UPDATE SET
  attempts=CASE WHEN vega.auth_attempt.started_at<clock_timestamp()-interval '1 minute' THEN 1 ELSE vega.auth_attempt.attempts+1 END,
  started_at=CASE WHEN vega.auth_attempt.started_at<clock_timestamp()-interval '1 minute' THEN clock_timestamp() ELSE vega.auth_attempt.started_at END
 RETURNING attempts INTO attempts_count;
 -- Old buckets are pruned now and then so the table stays small.
 IF random() < 0.02 THEN DELETE FROM vega.auth_attempt WHERE started_at < clock_timestamp()-interval '1 hour' AND auth_attempt.bucket<>'login'; END IF;
 RETURN attempts_count<=maximum;
END $$;
REVOKE ALL ON FUNCTION vega.auth_rate(text,integer) FROM PUBLIC;
