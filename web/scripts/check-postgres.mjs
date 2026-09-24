import pg from 'pg';
import {ensurePostgres} from './postgres-local.mjs';
const c=new pg.Client(await ensurePostgres());await c.connect();
try{
 const result=await c.query("SELECT current_database() AS database,version() AS version,(SELECT count(*) FROM vega.company_registry) AS companies,(SELECT count(*) FROM public.vega_migration) AS migrations");
 const invalid=await c.query("SELECT conname FROM pg_constraint WHERE connamespace='vega'::regnamespace AND NOT convalidated");
 if(invalid.rowCount)throw new Error('Hay restricciones sin validar.');
 console.log(result.rows[0]);
}finally{await c.end();}
