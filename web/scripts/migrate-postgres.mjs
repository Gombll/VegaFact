import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import pg from 'pg';
import {ensurePostgres} from './postgres-local.mjs';
// In the cloud the database is managed: MIGRATION_DATABASE_URL is the owner connection and
// VEGA_RUNTIME_ROLE the restricted role the app uses (no superuser, no BYPASSRLS), created beforehand.
const cloudUrl=process.env.MIGRATION_DATABASE_URL;
if(cloudUrl&&!/^[a-z_][a-z0-9_]{0,62}$/.test(process.env.VEGA_RUNTIME_ROLE||''))throw new Error('Define VEGA_RUNTIME_ROLE con el rol de la aplicación.');
const config=cloudUrl?{connectionString:cloudUrl,runtimeUser:process.env.VEGA_RUNTIME_ROLE}:await ensurePostgres();
const client=new pg.Client(cloudUrl?{connectionString:cloudUrl}:config);await client.connect();
try{
 await client.query('CREATE TABLE IF NOT EXISTS public.vega_migration(name text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())');
 await client.query('SELECT pg_advisory_lock(76432110)');
 for(const name of readdirSync('db/postgres').filter(n=>/^\d{4}_.*\.sql$/.test(n)).sort()){
  const sql=readFileSync('db/postgres/'+name,'utf8'),checksum=createHash('sha256').update(sql).digest('hex');
  const prior=(await client.query('SELECT checksum FROM public.vega_migration WHERE name=$1',[name])).rows[0];
  if(prior){if(prior.checksum!==checksum)throw new Error('Migración aplicada modificada: '+name);continue;}
  await client.query('BEGIN');
  try{await client.query(sql);await client.query('INSERT INTO public.vega_migration(name,checksum) VALUES($1,$2)',[name,checksum]);await client.query('COMMIT');console.log('Aplicada: '+name);}
  catch(e){await client.query('ROLLBACK');throw e;}
 }
 const role=config.runtimeUser;
 await client.query(`GRANT USAGE ON SCHEMA vega TO ${role}; GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA vega TO ${role}; GRANT USAGE ON ALL SEQUENCES IN SCHEMA vega TO ${role}; GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA vega TO ${role};
 REVOKE INSERT,UPDATE,DELETE ON vega.account,vega.company_registry,vega.company_membership,vega.fiscal_profile FROM ${role};
 REVOKE ALL ON vega.auth_credential,vega.auth_session,vega.auth_attempt,vega.auth_event,vega.platform_owner,vega.platform_customer,vega.platform_invite,vega.apifact_connection,vega.password_reset FROM ${role};`);
}finally{await client.end();}
