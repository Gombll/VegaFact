import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { withCompanyDatabase, postgresSql } from '../server/postgres-database.ts';
import { executeCommand } from '../server/commands.ts';
import { readState, today } from '../server/core.ts';
import { documentSource } from '../server/documents.ts';
import { buildPdf } from '../server/pdf.ts';
import { PDFDocument } from 'pdf-lib';

const database=process.env.VEGA_PG_TEST_DATABASE;
if (!/^vegafact_test_[a-f0-9]{32}$/.test(database||'')) throw new Error('Only an isolated test database is allowed.');
const admin=new pg.Pool({database});
const role='vega_test_'+randomUUID().replaceAll('-','');
const rolePassword=randomUUID().replaceAll('-','');
let runtime;
try {
  await admin.query(`CREATE ROLE ${role} LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${rolePassword}'`);
  await admin.query(`GRANT USAGE ON SCHEMA vega TO ${role}; GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA vega TO ${role};
    GRANT USAGE ON ALL SEQUENCES IN SCHEMA vega TO ${role}; GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA vega TO ${role};
    REVOKE INSERT,UPDATE,DELETE ON vega.account,vega.company_registry,vega.company_membership FROM ${role}`);
  // Local test cluster uses trust authentication; this role is removed in finally.
  runtime=new pg.Pool({database,user:role,password:rolePassword,max:2});
  for (const company of ['backend-a','backend-b']) {
    await admin.query('INSERT INTO vega.company_registry(id,name) VALUES($1,$1)',[company]);
    await admin.query("INSERT INTO vega.company_settings(company_id,id,name,warehouse) VALUES($1,'main',$1,'Principal')",[company]);
    await admin.query("INSERT INTO vega.warehouse(company_id,id,name) VALUES($1,'main','Principal')",[company]);
    await admin.query("INSERT INTO vega.app_user(company_id,id,name,email,role) VALUES($1,'owner','Owner','owner@example.invalid','Administrador')",[company]);
    await admin.query('INSERT INTO vega.account(id,email) VALUES($1,$2)',[company,company+'@example.invalid']);
    await admin.query("INSERT INTO vega.company_membership(company_id,account_id,user_id) VALUES($1,$1,'owner')",[company]);
  }
  assert.equal(postgresSql("SELECT '?' AS label,id AS clientId FROM client WHERE id=?"),"SELECT '?' AS \"label\",id AS \"clientId\" FROM client WHERE id=$1");
  const context=(company,work)=>withCompanyDatabase(runtime,company,company,work);
  const snapshot=(company)=>context(company,readState);
  const run=(company,action,data,id=randomUUID())=>context(company,async(db,actor)=>executeCommand(db,actor,{id,action,data,revision:(await readState(db,actor)).revision}));
  for (const company of ['backend-a','backend-b']) {
    await run(company,'Cliente',{doc:'12345678',name:'Cliente '+company,credit:10000});
    await run(company,'Abrir caja',{opening:100});
    await run(company,'Producto',{code:'GAS',name:'Oxígeno',kind:'Gas',gas:'Oxígeno',unit:'m³',price:10,minimum:0});
    await run(company,'Movimiento',{product:'GAS',type:'Entrada',quantity:10,reference:'Inicial',date:today()});
  }
  const saleInput={client:'12345678',items:[{product:'GAS',description:'Oxígeno',quantity:2,price:10,discount:0}],taxRate:18,condition:'Crédito'};
  const saleState=await run('backend-a','Venta',saleInput);
  assert.equal(saleState.sales[0].total,23.6);
  assert.equal(saleState.ops.products[0].stock,8);
  const sale=String(saleState.sales[0].id), paymentId=randomUUID();
  const payment={sale,amount:10,date:today(),method:'Efectivo',reference:'Pago'};
  await run('backend-a','Pago',payment,paymentId);
  await run('backend-a','Pago',payment,paymentId);
  assert.equal((await snapshot('backend-a')).ops.payments.length,1);
  await assert.rejects(run('backend-a','Pago',{...payment,amount:20}),/saldo/);
  assert.equal((await snapshot('backend-a')).ops.payments.length,1);
  assert.equal((await snapshot('backend-b')).sales.length,0);
  assert.equal((await snapshot('backend-b')).ops.products[0].stock,10);
  await assert.rejects(withCompanyDatabase(runtime,'backend-a','backend-b',readState),/acceso/);
  const source=await context('backend-a',(db,actor)=>documentSource(db,actor,'sale',sale));
  assert.equal(source.source.rows[0].quantity,2);
  assert.ok((await PDFDocument.load(await buildPdf(source.source))).getPageCount()>0);
  await run('backend-a','Almacén',{name:'Norte',address:'Lima'});
  const destination=String((await snapshot('backend-a')).warehouses.find(w=>w.id!=='main').id);
  await run('backend-a','Transferencia de stock',{origin:'main',destination,product:'GAS',quantity:3.125,note:'Traslado'});
  const stock=(await snapshot('backend-a')).warehouseStock;
  assert.equal(stock.find(s=>s.warehouse==='main').quantity,4.875);
  assert.equal(stock.find(s=>s.warehouse===destination).quantity,3.125);
  await run('backend-a','Proveedor',{doc:'20123456789',name:'Proveedor'});
  const supplier=(await snapshot('backend-a')).suppliers[0].id;
  const purchases=await run('backend-a','Compra',{supplier,reference:'F001-1',date:today(),due:today(),tax:1.8,lines:[{product:'GAS',quantity:1,price:10}]});
  assert.equal(purchases.purchases[0].total,11.8);
  await run('backend-a','Pago a proveedor',{purchase:purchases.purchases[0].id,amount:5,date:today(),method:'Efectivo',reference:'Pago'});
  assert.equal((await snapshot('backend-a')).purchases[0].paid,5);
  assert.equal((await snapshot('backend-b')).purchases.length,0);
  // Pool reuse must never retain the previous tenant context.
  const connection=await runtime.connect();
  try { assert.equal((await connection.query('SELECT count(*) AS n FROM vega.sale')).rows[0].n,'0'); }
  finally { connection.release(); }
  console.log('PASS: real backend commands on PostgreSQL: sales, stock, cash, payments, purchases, documents, idempotency and tenant isolation.');
} finally {
  if(runtime) await runtime.end();
  await admin.query(`DROP OWNED BY ${role}; DROP ROLE IF EXISTS ${role}`);
  await admin.end();
}
