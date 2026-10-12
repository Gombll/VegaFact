import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { withCompanyDatabase, postgresSql } from '../server/postgres-database.ts';
import { executeCommand } from '../server/commands.ts';
import { readState, today } from '../server/core.ts';
import { allowDocuments, documentSource } from '../server/documents.ts';
import { serviceOrderPdf } from '../server/service-documents.ts';
import { buildBottleLabels } from '../server/technical-pdf.ts';
import { buildPdf } from '../server/pdf.ts';
import { PDFDocument } from 'pdf-lib';
import { crc32, deflateSync } from 'node:zlib';
import { createEvidence } from '../server/evidence.ts';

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
    // provision_member links the new user to the existing account with the same email.
    await admin.query('INSERT INTO vega.account(id,email) VALUES($1,$2)',[company,company+'@example.invalid']);
    await admin.query("INSERT INTO vega.app_user(company_id,id,name,email,role) VALUES($1,'owner','Owner',$2,'Administrador')",[company,company+'@example.invalid']);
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
  // Rental lifecycle: reservation, renewal, guarantee, delivery, damaged return, penalty and guarantee settlement.
  const plus=(days)=>{ const d=new Date(today()+'T00:00:00Z'); d.setUTCDate(d.getUTCDate()+days); return d.toISOString().slice(0,10); };
  const bottleState=async(id)=>(await snapshot('backend-a')).bottles.find(b=>b.id===id).state;
  await run('backend-a','Botella',{code:'B-001',gas:'Oxígeno',date:plus(365),capacity:'10 m³',state:'Disponible'});
  await run('backend-a','Alquiler',{client:'12345678',bottles:['B-001'],start:today(),date:plus(30),rate:5,period:'día',address:'Lima'});
  const rental=(await snapshot('backend-a')).rentals[0].id;
  assert.equal(await bottleState('B-001'),'Reservada');
  await run('backend-a','Renovar',{target:rental,date:plus(40)});
  await run('backend-a','Garantía',{rental,amount:50,date:today(),method:'Transferencia'});
  await run('backend-a','Entrega',{rental,address:'Lima',responsible:'Chofer',date:today(),condition:'Buen estado'});
  const delivery=(await snapshot('backend-a')).ops.deliveries.find(d=>d.rental===rental&&d.state==='Programada').id;
  await run('backend-a','Confirmar entrega',{target:delivery});
  assert.equal(await bottleState('B-001'),'Alquilada');
  await run('backend-a','Devolución',{target:rental,date:today(),condition:'Con daños',responsible:'Almacén',residual:10,penalty:15,notes:'Válvula golpeada'});
  assert.equal(await bottleState('B-001'),'En mantenimiento');
  const returned=(await snapshot('backend-a')).ops.deliveries.find(d=>d.rental===rental&&d.state==='Devuelto').id;
  const penaltySale=String((await run('backend-a','Generar penalidad',{delivery:returned,amount:15,reason:'Daño en válvula'})).penaltyCharges[0].sale);
  assert.equal(Number(penaltySale.split('-')[1]),Number(sale.split('-')[1])+1,'internal numbering must stay consecutive');
  const guarantee=(await snapshot('backend-a')).ops.guarantees[0].id;
  await run('backend-a','Aplicar garantía',{target:guarantee,sale:penaltySale,amount:15});
  await run('backend-a','Devolver garantía',{target:guarantee,method:'Transferencia'});
  const settled=await snapshot('backend-a');
  assert.equal(settled.ops.guarantees[0].state,'Liquidada');
  assert.equal(settled.sales.find(s=>s.id===penaltySale).state,'Pagado');
  // Delivery evidence: drawn signature on the first PDF page, attached image on its own page.
  const files=new Map(), storage={put:async(k,v)=>{files.set(k,v);},get:async(k)=>files.has(k)?{arrayBuffer:async()=>files.get(k)}:null,delete:async(k)=>{files.delete(k);}};
  const png=(w,h)=>{ const chunk=(type,data)=>{ const b=Buffer.alloc(12+data.length); b.writeUInt32BE(data.length,0); b.write(type,4,'latin1'); data.copy(b,8); b.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type,'latin1'),data])),8+data.length); return b; };
    const ihdr=Buffer.alloc(13); ihdr.writeUInt32BE(w,0); ihdr.writeUInt32BE(h,4); ihdr[8]=8; ihdr[9]=0;
    const raw=Buffer.alloc((w+1)*h,255); for(let y=0;y<h;y++){ raw[y*(w+1)]=0; raw[y*(w+1)+1+(y%w)]=0; }
    return 'data:image/png;base64,'+Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]).toString('base64'); };
  const evidence=(input)=>context('backend-a',(db,actor)=>createEvidence(db,storage,actor,{id:randomUUID(),delivery,receiver:'Rosa Díaz',note:'Recibido',...input}));
  const pages=async(id)=>(await PDFDocument.load([...files].find(([k])=>k.startsWith('evidence/'+id+'/')&&k.endsWith('.pdf'))[1])).getPageCount();
  const drawnId=(await evidence({signature:png(120,40),signatureMethod:'Trazada en pantalla'})).id;
  const attachedId=(await evidence({signature:png(120,40),signatureMethod:'Imagen adjunta'})).id;
  const legacyId=(await evidence({signature:png(60,20)})).id;
  await assert.rejects(evidence({signature:'data:image/jpeg;base64,'+Buffer.from([255,216,255,192,0,17,8,0,10,0,10,3,1,34,0,2,17,1,3,17,1,255,217,0]).toString('base64'),signatureMethod:'Trazada en pantalla'}),/PNG/);
  assert.equal(await pages(drawnId),1);
  assert.equal(await pages(attachedId),2);
  const methods=Object.fromEntries((await snapshot('backend-a')).evidence.map(e=>[e.id,e.signatureMethod]));
  assert.deepEqual([methods[drawnId],methods[attachedId],methods[legacyId]],['Trazada en pantalla','Imagen adjunta','Imagen adjunta']);
  // Technical work: checklist, hydrostatic measurements, separate due dates, repair and withdrawal.
  const pendingOrder=async(bottle)=>(await snapshot('backend-a')).ops.orders.find(o=>o.bottle===bottle&&o.state==='Pendiente').id;
  const checks=(count,failed=-1)=>Object.fromEntries(Array.from({length:count},(_,i)=>['check-'+i,i===failed?'No conforme':'Conforme']));
  const bottleRow=async(id)=>(await snapshot('backend-a')).bottles.find(b=>b.id===id);
  await run('backend-a','Mantenimiento',{bottle:'B-001',type:'Prueba de fugas',technician:'Técnico',date:today()});
  let order=await pendingOrder('B-001');
  await assert.rejects(run('backend-a','Resultado técnico',{target:order,result:'Aprobado',date:today(),cost:0,notes:'Fuga',...checks(3,1)}),/no conformes/);
  await run('backend-a','Resultado técnico',{target:order,result:'Rechazado',disposition:'Reparar',date:today(),cost:0,notes:'Fuga en la unión',...checks(3,1)});
  assert.equal(await bottleState('B-001'),'Dañada');
  await assert.rejects(run('backend-a','Mantenimiento',{bottle:'B-001',type:'Recarga',technician:'Técnico',date:today()}),/Repara/);
  await run('backend-a','Mantenimiento',{bottle:'B-001',type:'Reparación',technician:'Técnico',date:today()});
  await run('backend-a','Resultado técnico',{target:await pendingOrder('B-001'),result:'Aprobado',date:today(),cost:35,notes:'Empaque cambiado',...checks(2)});
  assert.equal(await bottleState('B-001'),'Vacía');
  const hydroDue=(await bottleRow('B-001')).date;
  await run('backend-a','Mantenimiento',{bottle:'B-001',type:'Inspección visual',technician:'Técnico',date:today()});
  await run('backend-a','Resultado técnico',{target:await pendingOrder('B-001'),result:'Aprobado',date:today(),nextInspection:plus(180),cost:0,notes:'Sin observaciones',...checks(4)});
  let serviced=await bottleRow('B-001');
  assert.equal(serviced.date,hydroDue,'a visual inspection must not move the hydrostatic due date');
  assert.equal(serviced.nextInspection,plus(180));
  await run('backend-a','Mantenimiento',{bottle:'B-001',type:'Prueba hidrostática',technician:'Técnico',date:today()});
  order=await pendingOrder('B-001');
  await assert.rejects(run('backend-a','Resultado técnico',{target:order,result:'Aprobado',date:today(),nextDate:plus(1825),testPressure:250,permanentExpansion:12,cost:20,notes:'Prueba',...checks(4)}),/10 %/);
  await run('backend-a','Resultado técnico',{target:order,result:'Aprobado',date:today(),nextDate:plus(1825),testPressure:250,permanentExpansion:4.5,cost:20,notes:'Sin fugas',...checks(4)});
  serviced=await bottleRow('B-001');
  assert.equal(serviced.state,'Vacía');
  assert.equal(serviced.date,plus(1825));
  assert.equal(serviced.lastTest,today());
  const closed=(await snapshot('backend-a')).ops.orders.find(o=>o.id===order);
  assert.equal(closed.testPressure,250);
  assert.equal(closed.checks.length,4);
  await run('backend-a','Botella',{code:'B-002',gas:'Argón',date:plus(30),lastTest:plus(-1795),capacity:'6 m³',state:'Vacía'});
  await run('backend-a','Mantenimiento',{bottle:'B-002',type:'Prueba hidrostática',technician:'Técnico',date:today()});
  await run('backend-a','Resultado técnico',{target:await pendingOrder('B-002'),result:'Rechazado',disposition:'Retirar de servicio',date:today(),testPressure:250,permanentExpansion:15,cost:20,notes:'Expansión excesiva',...checks(4,2)});
  assert.equal(await bottleState('B-002'),'Retirada de servicio');
  // Technical report from the recorded order, and a two-page label sheet (24 labels per page).
  const report=await context('backend-a',db=>serviceOrderPdf(db,order));
  assert.ok((await PDFDocument.load(report.bytes)).getPageCount()>0);
  const labels=await buildBottleLabels(Array.from({length:25},(_,i)=>({id:'OX-'+i,gas:'Oxígeno',capacity:'10 m³'})),'Backend A');
  assert.equal((await PDFDocument.load(labels)).getPageCount(),2);
  assert.doesNotThrow(()=>allowDocuments({role:'Técnico'},'service-order'));
  assert.throws(()=>allowDocuments({role:'Técnico'},'sale'),/financieros/);
  assert.throws(()=>allowDocuments({role:'Vendedor'},'service-order'),/técnicos/);
  await assert.rejects(run('backend-a','Mantenimiento',{bottle:'B-002',type:'Reparación',technician:'Técnico',date:today()}),/no está disponible/);
  // Quote conversion, cancellation with stock return and refund.
  await run('backend-a','Cotización',{client:'12345678',items:[{product:'GAS',quantity:1,price:10,discount:0}],taxRate:18});
  const quote=(await snapshot('backend-a')).quotes[0].id;
  const quoteSale=String((await run('backend-a','Convertir cotización',{target:quote,condition:'Crédito'})).quotes[0].saleId);
  const stockBefore=(await snapshot('backend-a')).ops.products[0].stock;
  await run('backend-a','Pago',{sale:quoteSale,amount:5,date:today(),method:'Transferencia',reference:'Adelanto'});
  await run('backend-a','Anular venta',{sale:quoteSale,reason:'Error de precio',stock:'recibido'});
  await run('backend-a','Reembolso',{sale:quoteSale,amount:5,date:today(),method:'Transferencia',reference:'Devolución'});
  const cancelled=await snapshot('backend-a');
  assert.equal(cancelled.sales.find(s=>s.id===quoteSale).state,'Anulado');
  assert.equal(cancelled.ops.products[0].stock,stockBefore+1);
  assert.equal(cancelled.refunds.length,1);
  // Users, company settings and cash closing.
  await run('backend-a','Usuario',{name:'Ventas',email:'ventas@example.invalid',role:'Vendedor'});
  const seller=(await snapshot('backend-a')).ops.users.find(u=>u.email==='ventas@example.invalid').id;
  await run('backend-a','Estado usuario',{target:seller});
  assert.equal((await snapshot('backend-a')).ops.users.find(u=>u.id===seller).state,'Inactivo');
  const series=String(cancelled.ops.company.series);
  await assert.rejects(run('backend-a','Empresa',{name:'Backend A',ruc:'20123456789',address:'Lima',warehouse:'Principal',series,tax:18}),/dígito verificador/);
  await run('backend-a','Empresa',{name:'Backend A',ruc:'20100070970',address:'Lima',warehouse:'Principal',series,tax:18});
  const session=(await snapshot('backend-a')).cashSessions.find(c=>!c.closed).id;
  await run('backend-a','Movimiento de caja',{session,kind:'Ingreso manual',amount:20,note:'Fondo'});
  const balance=(await snapshot('backend-a')).cashSessions.find(c=>c.id===session).balance;
  await run('backend-a','Cerrar caja',{session,counted:balance,note:''});
  assert.ok((await snapshot('backend-a')).cashSessions.find(c=>c.id===session).closed);
  assert.equal((await snapshot('backend-b')).rentals.length,0);
  // Pool reuse must never retain the previous tenant context.
  const connection=await runtime.connect();
  try { assert.equal((await connection.query('SELECT count(*) AS n FROM vega.sale')).rows[0].n,'0'); }
  finally { connection.release(); }
  console.log('PASS: real backend commands on PostgreSQL: sales, quotes, cancellations, rentals, guarantees, penalties, maintenance, users, stock, cash, payments, purchases, documents, idempotency and tenant isolation.');
} finally {
  if(runtime) await runtime.end();
  await admin.query(`DROP OWNED BY ${role}; DROP ROLE IF EXISTS ${role}`);
  await admin.end();
}
