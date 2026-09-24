import test from 'node:test';
import assert from 'node:assert/strict';
import { withCompanyTransaction } from './postgres-context.ts';

function fixture(authorized = true) {
  const calls: {sql:string; values?:unknown[]}[] = [];
  let released = false;
  const connection = {
    async query(sql:string, values?:unknown[]) {
      calls.push({sql, values});
      if (sql.includes('SELECT u.id')) return {rows: authorized ? [{id:'member',role:'Contador'}] : []};
      if (sql.includes('FOR UPDATE')) return {rows:[{id:'main'}]};
      return {rows:[]};
    },
    release() { released=true; },
  };
  return {pool:{async connect(){return connection;}},calls,wasReleased:()=>released};
}
void test('Postgres scopes the full operation to an authenticated membership and commits', async () => {
  const f=fixture();
  assert.equal(await withCompanyTransaction(f.pool,'account','company', async (db,member)=>{
    assert.deepEqual(member,{userId:'member',role:'Contador'});
    await db.query('SELECT 1'); return 42;
  }),42);
  assert.deepEqual(f.calls[1].values,['account','company']);
  assert.match(f.calls[1].sql,/true/);
  assert.equal(f.calls.at(-1)?.sql,'COMMIT');
  assert.ok(f.wasReleased());
});
void test('Postgres rejects non-members before executing business code', async () => {
  const f=fixture(false); let ran=false;
  await assert.rejects(withCompanyTransaction(f.pool,'account','other',async()=>{ran=true;}),/acceso/);
  assert.equal(ran,false);
  assert.equal(f.calls.at(-1)?.sql,'ROLLBACK');
  assert.ok(f.wasReleased());
});
void test('Postgres rolls back a failed operation and releases the pooled connection', async () => {
  const f=fixture();
  await assert.rejects(withCompanyTransaction(f.pool,'account','company',async()=>{throw new Error('failure');}),/failure/);
  assert.equal(f.calls.at(-1)?.sql,'ROLLBACK');
  assert.ok(f.wasReleased());
});
