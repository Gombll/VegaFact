#!/bin/sh
# Restricted role for the running app: no superuser, no BYPASSRLS, so row-level security always applies.
# Migrations grant it table access. The password is passed as a psql variable, never interpolated.
set -eu
psql -v ON_ERROR_STOP=1 -v pw="$VEGA_RUNTIME_PASSWORD" --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
CREATE ROLE vegafact_app LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD :'pw';
SQL
