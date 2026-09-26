import { spawnSync, spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { ensurePostgres,bin } from './postgres-local.mjs';

// Connection credentials use libpq's PGHOST/PGPORT/PGUSER/PGPASSWORD variables.
// Creates a randomly named scratch database; never applies SQL to PGDATABASE.
if(!process.env.PGHOST){const config=await ensurePostgres();Object.assign(process.env,{PGHOST:config.host,PGPORT:String(config.port),PGUSER:config.user,PGPASSWORD:config.password});}
const psql = process.env.PSQL_PATH || resolve(bin,'psql.exe');
const database = 'vegafact_test_' + randomUUID().replaceAll('-','');
function run(db, args) {
  const result = spawnSync(psql, ['-X', '-w', '-v', 'ON_ERROR_STOP=1', '-d', db, ...args], { stdio:'inherit', windowsHide:true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`PostgreSQL test command failed (${result.status})`);
}
let created = false;
function concurrent(db, sql) {
  return new Promise((resolveResult, reject) => {
    const child = spawn(psql,['-X','-w','-v','ON_ERROR_STOP=1','-d',db,'-c',sql],{windowsHide:true});
    let output='';
    child.stdout.on('data',chunk=>{output+=chunk;});
    child.stderr.on('data',chunk=>{output+=chunk;});
    child.on('error',reject);
    child.on('close',code=>resolveResult({code,output}));
  });
}
try {
  run(process.env.PGDATABASE || 'postgres', ['-c', `CREATE DATABASE "${database}"`]); created = true;
  run(database, ['--single-transaction', '-q', '-f', resolve('db/postgres/0001_structure.sql')]);
  run(database, ['--single-transaction', '-q', '-f', resolve('db/postgres/0002_business_guards.sql')]);
  run(database, ['--single-transaction', '-q', '-f', resolve('db/postgres/0003_insertion_order.sql')]);
  run(database, ['-q', '-f', resolve('db/postgres/isolation.test.sql')]);
  run(database, ['-q', '-f', resolve('db/postgres/business.test.sql')]);
  run(database, ['-q', '-c', `
    INSERT INTO vega.company_registry(id,name) VALUES ('race','Concurrency');
    INSERT INTO vega.company_settings(company_id,id,name,warehouse) VALUES ('race','main','Concurrency','Principal');
    INSERT INTO vega.client(company_id,id,doc,name) VALUES ('race','client','123','Client');
    INSERT INTO vega.sale(company_id,id,client_id,concept,total_cents,subtotal_cents,tax_cents,date)
      VALUES ('race','sale','client','Race',1000,1000,0,'2026-09-22');`]);
  const results=await Promise.all([1,2].map(i=>concurrent(database,`
    BEGIN;
    INSERT INTO vega.payment(company_id,id,date,sale_id,client_id,amount_cents,method)
      VALUES ('race','pay-${i}','2026-09-22','sale','client',700,'Transferencia');
    SELECT pg_sleep(0.5);
    COMMIT;`)));
  assert.equal(results.filter(r=>r.code===0).length,1,JSON.stringify(results));
  assert.match(results.find(r=>r.code!==0).output,/payment_exceeds_balance/);
  run(database,['-q','-c',`DO $$ BEGIN
    IF (SELECT sum(amount_cents) FROM vega.payment WHERE company_id='race')<>700 THEN
      RAISE EXCEPTION 'Concurrent overpayment';
    END IF;
  END $$;`]);
  console.log('PASS: concurrent payments cannot exceed the outstanding balance.');
  const backend=spawnSync(process.execPath,['--experimental-strip-types','scripts/test-postgres-backend.mjs'],{
    stdio:'inherit',windowsHide:true,env:{...process.env,VEGA_PG_TEST_DATABASE:database},
  });
  if(backend.error) throw backend.error;
  if(backend.status!==0) throw new Error('PostgreSQL backend tests failed');
  run(database,['--single-transaction','-q','-f',resolve('db/postgres/0004_authentication.sql')]);
  run(database,['--single-transaction','-q','-f',resolve('db/postgres/0005_retire_legacy_auth.sql')]);
  run(database,['--single-transaction','-q','-f',resolve('db/postgres/0006_multi_company_apifact.sql')]);
  run(database,['--single-transaction','-q','-f',resolve('db/postgres/0007_platform_onboarding.sql')]);
  run(database,['--single-transaction','-q','-f',resolve('db/postgres/0008_protect_platform_owner.sql')]);
  run(database,['--single-transaction','-q','-f',resolve('db/postgres/0009_apifact_issuer_link.sql')]);
  const auth=spawnSync(process.execPath,['--experimental-strip-types','scripts/test-postgres-auth.mjs'],{stdio:'inherit',windowsHide:true,env:{...process.env,VEGA_PG_TEST_DATABASE:database}});
  if(auth.error)throw auth.error;
  if(auth.status!==0)throw new Error('PostgreSQL authentication tests failed');
} finally {
  if (created) run(process.env.PGDATABASE || 'postgres', ['-c', `DROP DATABASE "${database}"`]);
}
