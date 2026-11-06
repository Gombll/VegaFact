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
import { buildReport } from '../server/reports.ts';
import { suggestGuide } from '../server/transport-guides.ts';
import { guidePdf } from '../server/guide-pdf.ts';
import { issueGuide, followGuide, guideFile, setSunatApiCredentials } from '../server/guide-emission.ts';
import { previewFiscal, issueFiscal, followFiscal, fiscalFile, fiscalStatus, setFiscalCredentials, createSummary, followSummary, issueNote, previewNote, voidFiscal, followVoid } from '../server/fiscal.ts';
import { createServer } from 'node:http';
import { createCipheriv, generateKeyPairSync, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fiscalQr } from '../server/fiscal-pdf.ts';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';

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
    // The platform registers the RUC when it creates a company; tenants cannot change it later.
    const ruc=company==='backend-a'?'20100070970':'';
    await admin.query('INSERT INTO vega.company_registry(id,name,ruc) VALUES($1,$1,$2)',[company,ruc]);
    await admin.query("INSERT INTO vega.company_settings(company_id,id,name,ruc,warehouse) VALUES($1,'main',$1,$2,'Principal')",[company,ruc]);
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
  // A second IHDR would make the PDF decoder allocate dimensions the size check never saw.
  const twoHeaders=(()=>{ const b=Buffer.from(png(1,1).split(',')[1],'base64'), second=Buffer.from(b.subarray(8,33));
    second.writeUInt32BE(9000,8); second.writeUInt32BE(9000,12);
    return 'data:image/png;base64,'+Buffer.concat([b.subarray(0,33),second,b.subarray(33)]).toString('base64'); })();
  await assert.rejects(evidence({signature:twoHeaders,signatureMethod:'Imagen adjunta'}),/PNG inválido/);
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
  await assert.rejects(run('backend-a','Empresa',{name:'Backend A',ruc:'20601030013',address:'Lima',warehouse:'Principal',series,tax:18}),/administrador de la plataforma/);
  await run('backend-a','Empresa',{name:'Backend A',ruc:'20100070970',address:'Lima',warehouse:'Principal',series,tax:18});
  const session=(await snapshot('backend-a')).cashSessions.find(c=>!c.closed).id;
  await run('backend-a','Movimiento de caja',{session,kind:'Ingreso manual',amount:20,note:'Fondo'});
  const balance=(await snapshot('backend-a')).cashSessions.find(c=>c.id===session).balance;
  await run('backend-a','Cerrar caja',{session,counted:balance,note:''});
  assert.ok((await snapshot('backend-a')).cashSessions.find(c=>c.id===session).closed);
  assert.equal((await snapshot('backend-b')).rentals.length,0);
  // Dispatch: vehicle capacity, loading, incidents, rescheduling and return to the warehouse.
  await run('backend-a','Conductor',{name:'Jorge Ramos',doc:'45678912',license:'Q45678912'});
  await run('backend-a','Vehículo',{plate:'abc 123',description:'Furgón',capacity:1});
  let st=await snapshot('backend-a');
  const driverId=st.drivers[0].id, vehicleId=st.vehicles[0].id;
  assert.equal(st.vehicles[0].plate,'ABC123');
  for (const code of ['D-1','D-2']) await run('backend-a','Botella',{code,gas:'Oxígeno',date:plus(400),capacity:'10 m³',state:'Disponible'});
  await run('backend-a','Alquiler',{client:'12345678',bottles:['D-1','D-2'],start:today(),date:plus(10),rate:5,period:'día',address:'Lima'});
  st=await snapshot('backend-a');
  const rentalOf=(bottle)=>st.rentals.find(r=>r.bottle===bottle&&r.state==='Activo').id;
  for (const bottle of ['D-1','D-2']) await run('backend-a','Entrega',{rental:rentalOf(bottle),address:'Lima',responsible:'Almacén',date:today(),condition:'Buen estado'});
  st=await snapshot('backend-a');
  const deliveryOf=(bottle)=>st.ops.deliveries.find(d=>d.bottle===bottle&&d.state==='Programada').id;
  const [d1,d2]=[deliveryOf('D-1'),deliveryOf('D-2')];
  await assert.rejects(run('backend-a','Ruta de reparto',{driver:driverId,vehicle:vehicleId,date:today(),deliveries:[d1,d2]}),/lleva hasta 1/);
  await run('backend-a','Vehículo',{target:vehicleId,description:'Furgón',capacity:2});
  await run('backend-a','Ruta de reparto',{driver:driverId,vehicle:vehicleId,date:today(),deliveries:[d1,d2]});
  const routeId=(await snapshot('backend-a')).routes[0].id;
  await run('backend-a','Iniciar reparto',{route:routeId});
  st=await snapshot('backend-a');
  assert.deepEqual(['D-1','D-2'].map(b=>[st.bottles.find(x=>x.id===b).state,st.bottles.find(x=>x.id===b).location]),[['En transporte','Vehículo ABC123'],['En transporte','Vehículo ABC123']]);
  await assert.rejects(run('backend-a','Devolución',{target:rentalOf('D-1'),date:today(),condition:'Buen estado',responsible:'x',residual:0,penalty:0,notes:''}),/entrega pendiente/);
  await run('backend-a','Confirmar entrega',{target:d1});
  await assert.rejects(run('backend-a','Finalizar reparto',{route:routeId}),/incidencia/);
  await run('backend-a','Incidencia de entrega',{route:routeId,delivery:d2,reason:'Cliente ausente',note:'Nadie en el local',rescheduled:plus(2)});
  await assert.rejects(run('backend-a','Incidencia de entrega',{route:routeId,delivery:d2,reason:'Otro',note:'x'}),/ya tiene/);
  await run('backend-a','Finalizar reparto',{route:routeId});
  st=await snapshot('backend-a');
  assert.equal(st.bottles.find(b=>b.id==='D-1').state,'Alquilada');
  assert.deepEqual([st.bottles.find(b=>b.id==='D-2').state,st.bottles.find(b=>b.id==='D-2').location],['Reservada','Principal']);
  assert.equal(st.ops.deliveries.find(d=>d.id===d2).date,plus(2));
  assert.equal(st.incidents.length,1);
  await assert.rejects(admin.query("UPDATE vega.dispatch_incident SET note='editada'"),/dispatch_history_immutable/);
  await assert.rejects(admin.query('DELETE FROM vega.dispatch_incident'),/dispatch_history_immutable/);
  // The failed delivery can join a new route; while assigned it cannot be rescheduled.
  await run('backend-a','Ruta de reparto',{driver:driverId,vehicle:vehicleId,date:plus(2),deliveries:[d2]});
  await assert.rejects(run('backend-a','Reprogramar entrega',{delivery:d2,date:plus(3)}),/ruta vigente/);
  await run('backend-a','Cancelar ruta',{route:(await snapshot('backend-a')).routes.find(r=>r.state==='Planificada').id});
  await run('backend-a','Reprogramar entrega',{delivery:d2,date:plus(3),note:'Pedido del cliente'});
  assert.equal((await snapshot('backend-a')).ops.deliveries.find(d=>d.id===d2).date,plus(3));
  await run('backend-a','Vehículo',{target:vehicleId,description:'Furgón',capacity:2,active:false});
  await assert.rejects(run('backend-a','Ruta de reparto',{driver:driverId,vehicle:vehicleId,date:plus(3),deliveries:[d2]}),/vehículo activo/);
  assert.equal((await snapshot('backend-b')).vehicles.length,0);
  // Purchasing: order received in parts, cancelled reception, closing, returns with tax share and refunds.
  const stockOf=async()=>(await snapshot('backend-a')).ops.products.find(x=>x.id==='GAS').stock;
  await run('backend-a','Orden de compra',{supplier,date:today(),expected:plus(5),lines:[{product:'GAS',quantity:10,price:9}],note:'Reposición'});
  st=await snapshot('backend-a');
  const orderId=st.purchaseOrders[0].id, orderLine=st.purchaseOrderLines.find(l=>l.order===orderId).id;
  assert.equal(st.purchaseOrders[0].state,'Abierta');
  const receive=(reference,quantity,tax=0)=>run('backend-a','Compra',{supplier,order:orderId,reference,date:today(),due:plus(30),tax,lines:[{product:'GAS',orderLine,quantity,price:9}]});
  const stockBefore2=await stockOf();
  await receive('G001-1',4,6.48);
  assert.equal((await snapshot('backend-a')).purchaseOrders[0].state,'Parcial');
  await assert.rejects(receive('G001-2',7),/pendiente/);
  await run('backend-a','Compra',{supplier,order:orderId,reference:'G001-3',date:today(),due:plus(30),tax:0,lines:[{product:'GAS',orderLine,quantity:6,price:9.5}]});
  st=await snapshot('backend-a');
  assert.equal(st.purchaseOrders[0].state,'Recibida');
  assert.equal(await stockOf(),stockBefore2+10);
  await assert.rejects(run('backend-a','Anular orden',{order:orderId,reason:'x'}),/sin recepciones/);
  const second=st.purchases.find(x=>x.reference==='G001-3').id;
  await run('backend-a','Anular compra',{purchase:second,reason:'Error de digitación',returned:true});
  assert.equal((await snapshot('backend-a')).purchaseOrders[0].state,'Parcial');
  await run('backend-a','Cerrar orden',{order:orderId,reason:'El proveedor no tiene más stock'});
  assert.equal((await snapshot('backend-a')).purchaseOrders[0].state,'Cerrada');
  await assert.rejects(receive('G001-4',1),/no admite recepciones/);
  // Pay in full, return 1 of 4 units: the credit includes its tax share and can be refunded once.
  const first=(await snapshot('backend-a')).purchases.find(x=>x.reference==='G001-1');
  assert.equal(first.total,42.48);
  await run('backend-a','Pago a proveedor',{purchase:first.id,amount:42.48,date:today(),method:'Transferencia',reference:'OP-1'});
  const firstLine=(await snapshot('backend-a')).purchaseLines.find(l=>l.purchase===first.id).id;
  const stockBeforeReturn=await stockOf();
  await run('backend-a','Devolución a proveedor',{purchase:first.id,date:today(),reason:'Cilindro con válvula dañada',lines:[{line:firstLine,quantity:1}]});
  st=await snapshot('backend-a');
  assert.equal(st.purchases.find(x=>x.id===first.id).returned,10.62);
  assert.equal(await stockOf(),stockBeforeReturn-1);
  await assert.rejects(run('backend-a','Devolución a proveedor',{purchase:first.id,date:today(),reason:'x',lines:[{line:firstLine,quantity:4}]}),/supera lo recibido/);
  await assert.rejects(run('backend-a','Pago a proveedor',{purchase:first.id,amount:1,date:today(),method:'Transferencia',reference:'OP-2'}),/saldo/);
  await assert.rejects(run('backend-a','Reembolso de proveedor',{purchase:first.id,amount:10.63,date:today(),method:'Transferencia',reference:'NC-1'}),/saldo a favor/);
  await run('backend-a','Reembolso de proveedor',{purchase:first.id,amount:10.62,date:today(),method:'Transferencia',reference:'NC-1'});
  await assert.rejects(run('backend-a','Reembolso de proveedor',{purchase:first.id,amount:0.01,date:today(),method:'Transferencia',reference:'NC-2'}),/saldo a favor/);
  assert.equal((await snapshot('backend-a')).purchases.find(x=>x.id===first.id).refunded,10.62);
  await assert.rejects(run('backend-a','Anular compra',{purchase:first.id,reason:'x',returned:true}),/pagos/);
  await assert.rejects(admin.query('DELETE FROM vega.purchase_return'),/purchase_history_immutable/);
  assert.equal((await snapshot('backend-b')).purchaseOrders.length,0);
  // Inventory: counts adjust only the counted warehouse; sales and purchases can use another warehouse.
  const levels=async()=>{ const s=await snapshot('backend-a'); const q=(w)=>s.warehouseStock.find(x=>x.warehouse===w&&x.product==='GAS')?.quantity??0; return {total:s.ops.products.find(x=>x.id==='GAS').stock,main:q('main'),north:q(destination)}; };
  let lv=await levels();
  await run('backend-a','Conteo físico',{warehouse:'main',date:today(),note:'Cierre de mes',lines:[{product:'GAS',counted:lv.main-2}]});
  let now=await levels();
  assert.deepEqual([now.total,now.main,now.north],[lv.total-2,lv.main-2,lv.north]);
  lv=now;
  await run('backend-a','Conteo físico',{warehouse:destination,date:today(),lines:[{product:'GAS',counted:lv.north+1.5}]});
  now=await levels();
  assert.deepEqual([now.total,now.main,now.north],[lv.total+1.5,lv.main,lv.north+1.5]);
  st=await snapshot('backend-a');
  assert.equal(st.inventoryCountLines.find(l=>l.count===st.inventoryCounts[0].id).difference,1.5);
  lv=now;
  await run('backend-a','Venta',{client:'12345678',warehouse:destination,items:[{product:'GAS',description:'Oxígeno',quantity:1,price:10,discount:0}],taxRate:0,condition:'Crédito'});
  now=await levels();
  assert.deepEqual([now.total,now.main,now.north],[lv.total-1,lv.main,lv.north-1]);
  lv=now;
  await run('backend-a','Compra',{supplier,warehouse:destination,reference:'W001-1',date:today(),due:today(),tax:0,lines:[{product:'GAS',quantity:2,price:9}]});
  now=await levels();
  assert.deepEqual([now.total,now.main,now.north],[lv.total+2,lv.main,lv.north+2]);
  await assert.rejects(run('backend-a','Venta',{client:'12345678',warehouse:destination,items:[{product:'GAS',description:'Oxígeno',quantity:now.north+1,price:10,discount:0}],taxRate:0,condition:'Crédito'}),/almacén/);
  await assert.rejects(admin.query('DELETE FROM vega.inventory_count_line'),/inventory_history_immutable/);
  assert.equal((await snapshot('backend-b')).inventoryCounts.length,0);
  // Clients: delivery addresses, contract terms and an account statement that matches the sales balances.
  await run('backend-a','Dirección de cliente',{client:'12345678',label:'Planta Ate',address:'Av. Nicolás Ayllón 4500',contact:'Jefe de planta',phone:'999888777'});
  await assert.rejects(run('backend-a','Dirección de cliente',{client:'12345678',label:'planta ate',address:'Otra'}),/ya tiene una dirección/);
  st=await snapshot('backend-a');
  assert.equal(st.clientAddresses.length,1);
  await run('backend-a','Quitar dirección',{target:st.clientAddresses[0].id});
  assert.equal((await snapshot('backend-a')).clientAddresses.length,0);
  await run('backend-a','Empresa',{name:'Backend A',ruc:'20100070970',address:'Lima',warehouse:'Principal',series,tax:18,contractTerms:'El cliente responde por daños y pérdida del cilindro.'});
  await run('backend-a','Empresa',{name:'Backend A',ruc:'20100070970',address:'Lima',warehouse:'Principal',series,tax:18});
  assert.equal((await snapshot('backend-a')).ops.company.contract_terms,'El cliente responde por daños y pérdida del cilindro.');
  // Printed-document branding: validated settings, the logo and the brand on every document.
  const baseCompany={name:'Backend A',ruc:'20100070970',address:'Av. Argentina 2450, Callao',warehouse:'Principal',series,tax:18};
  await assert.rejects(run('backend-a','Empresa',{...baseCompany,brandColor:'red'}),/color de marca/);
  await assert.rejects(run('backend-a','Empresa',{...baseCompany,documentEmail:'ventas@'}),/correo de los documentos/);
  await assert.rejects(run('backend-a','Empresa',{...baseCompany,quoteValidityDays:'0'}),/fuera de rango/);
  await run('backend-a','Empresa',{...baseCompany,brandColor:'#F2C200',phone:'(01) 555-0101',documentEmail:'Ventas@Example.invalid',website:'vega.example',bankAccounts:'BCP Soles 191-1234567-0-12 · CCI 002-191-001234567012-55',quoteValidityDays:'30',quoteTerms:'Precios incluyen IGV. Entrega en 24 horas.',documentNote:'Gracias por su preferencia ✓ 😀 — Ω ₂'});
  let branded=(await snapshot('backend-a')).ops.company;
  assert.deepEqual([branded.brand_color,branded.email,branded.website,branded.quote_validity_days],['#f2c200','ventas@example.invalid','https://vega.example',30]);
  await run('backend-a','Empresa',baseCompany); // an older client keeps the stored branding
  assert.equal((await snapshot('backend-a')).ops.company.bank_accounts,branded.bank_accounts);
  const {setCompanyLogo,removeCompanyLogo,companyLogo,brandPreview}=await import('../server/branding.ts');
  await assert.rejects(context('backend-a',(db,actor)=>setCompanyLogo(db,storage,{...actor,role:'Vendedor'},{image:png(10,10)})),/administrador/);
  await assert.rejects(context('backend-a',(db,actor)=>setCompanyLogo(db,storage,actor,{image:'data:text/plain;base64,aGk='})),/PNG o JPEG/);
  await context('backend-a',(db,actor)=>setCompanyLogo(db,storage,actor,{image:png(300,100)}));
  const firstLogo=(await snapshot('backend-a')).ops.company.logo_key;
  assert.match(firstLogo,/^branding\/logo-[0-9a-f-]{36}\.png$/); assert.ok(files.has(firstLogo));
  await context('backend-a',(db,actor)=>setCompanyLogo(db,storage,actor,{image:png(240,80)}));
  branded=(await snapshot('backend-a')).ops.company;
  assert.notEqual(branded.logo_key,firstLogo); assert.ok(!files.has(firstLogo),'the replaced logo file is removed');
  assert.equal((await context('backend-a',(db)=>companyLogo(db,storage))).type,'image/png');
  const hasImage=(bytes)=>Buffer.from(bytes).includes('/Subtype /Image');
  const quotePdf=await context('backend-a',async(db,actor)=>buildPdf((await documentSource(db,actor,'quote',quote,storage)).source));
  assert.equal((await PDFDocument.load(quotePdf)).getTitle(),'Cotización '+quote); assert.ok(hasImage(quotePdf),'logo on the quotation');
  const quoteSource=(await context('backend-a',(db,actor)=>documentSource(db,actor,'quote',quote,storage))).source;
  assert.equal(quoteSource.company.quoteValidityDays,30); assert.equal(quoteSource.company.color,'#f2c200');
  const many={...quoteSource,rows:Array.from({length:45},(_,i)=>({description:'Línea '+(i+1)+' — cilindro de oxígeno medicinal con válvula y capuchón',quantity:1,price:10,discount:0,total:10}))};
  assert.ok((await PDFDocument.load(await buildPdf(many))).getPageCount()>=2,'long documents continue on more pages');
  const preview=await context('backend-a',(db,actor)=>brandPreview(db,storage,actor));
  assert.ok(hasImage(preview));
  await context('backend-a',(db,actor)=>removeCompanyLogo(db,storage,actor));
  assert.equal((await snapshot('backend-a')).ops.company.logo_key,null); assert.ok(!files.has(branded.logo_key));
  assert.ok(!hasImage(await context('backend-a',(db,actor)=>brandPreview(db,storage,actor))),'without a logo the documents print without it');
  await context('backend-a',(db,actor)=>setCompanyLogo(db,storage,actor,{image:png(240,80)}));
  const dump=(name,bytes)=>{ if(process.env.VF_DUMP_DIR) writeFileSync(join(process.env.VF_DUMP_DIR,name),bytes); };
  dump('cotizacion.pdf',quotePdf); dump('cotizacion-larga.pdf',await buildPdf(many)); dump('ejemplo.pdf',preview);
  const contract=await context('backend-a',(db,actor)=>documentSource(db,actor,'rental',rental));
  assert.ok(contract.source.notes.some(n=>n.startsWith('Condiciones generales: El cliente responde')));
  st=await snapshot('backend-a');
  const owed=st.sales.filter(x=>x.clientId==='12345678'&&x.state!=='Anulado').reduce((n,x)=>n+x.total-st.ops.payments.filter(y=>y.sale===x.id).reduce((m,y)=>m+y.amount,0),0);
  const statement=await context('backend-a',(db,actor)=>documentSource(db,actor,'client-statement','12345678'));
  assert.equal(statement.source.title,'Estado de cuenta');
  assert.equal(Math.round(statement.source.total*100),Math.round(owed*100));
  assert.equal(statement.source.summary.at(-1)[0],'SALDO');
  assert.ok((await PDFDocument.load(await buildPdf(statement.source))).getPageCount()>0);
  await assert.rejects(context('backend-a',(db,actor)=>documentSource(db,{...actor,role:'Técnico'},'client-statement','12345678')),/financieros/);
  // Reports: internally consistent totals; costs only for roles that may see purchase prices.
  const mgmt=await context('backend-a',(db,actor)=>buildReport(db,actor,{from:plus(-30),to:today()}));
  const sum=(rows,key)=>Math.round(rows.reduce((n,r)=>n+r[key],0)*100)/100;
  assert.ok(mgmt.summary.documents>0);
  assert.equal(sum(mgmt.daily,'total'),mgmt.summary.total);
  assert.equal(sum(mgmt.products,'revenue'),mgmt.summary.subtotal);
  assert.equal(sum(mgmt.clients,'revenue'),mgmt.summary.subtotal);
  assert.equal(sum(mgmt.aging,'total'),sum(mgmt.receivables,'balance'));
  const gasRow=mgmt.products.find(r=>r.key==='GAS');
  assert.ok(gasRow.cost>0 && gasRow.margin===Math.round((gasRow.revenue-gasRow.cost)*100)/100);
  assert.ok(mgmt.bottlesByState.some(b=>b.state==='Retirada de servicio'));
  assert.ok(mgmt.rotation.some(r=>r.bottle==='D-1'&&r.rentals>=1&&r.days>=1));
  const sellerReport=await context('backend-a',(db,actor)=>buildReport(db,{...actor,role:'Vendedor'},{}));
  assert.equal(sellerReport.costs,false);
  assert.ok(sellerReport.products.every(r=>!('cost' in r)));
  await assert.rejects(context('backend-a',(db,actor)=>buildReport(db,{...actor,role:'Técnico'},{})),/reportes financieros/);
  // Electronic documents through a simulated ApiFact that applies its rules: IGV per line, totals check,
  // unique source per sale, idempotency and files.
  // APIFACT_E2E_URL + APIFACT_E2E_ADMIN_KEY run these steps against a real ApiFact (SUNAT disabled) instead of the simulator.
  const e2e=process.env.APIFACT_E2E_URL;
  let apiKey='issuer-test-key-'+randomUUID();
  // A fresh valid RUC per run, so the real ApiFact can be reused between runs.
  const randomRuc=()=>{ const base='20'+String(Math.floor(Math.random()*1e8)).padStart(8,'0'); const sum=[5,4,3,2,7,6,5,4,3,2].reduce((n,w,i)=>n+w*Number(base[i]),0); return base+String((11-sum%11)%10); };
  const remoteDocs=new Map(), keys=new Map(); let dropNext=false, dropNote=false;
  const r2=(n)=>Math.round(n*100+Number.EPSILON*100)/100;
  const totalsOf=(body)=>{ let subtotal=0,tax=0; for(const l of body.lines){ const base=r2(r2(Number(l.quantity)*Number(l.unitValue))-Number(l.discount||0)); subtotal+=base; tax+=l.taxCategory==='10'?r2(base*0.18):0; } return {subtotal:subtotal.toFixed(2),tax:r2(tax).toFixed(2),total:r2(subtotal+tax).toFixed(2)}; };
  let certified=false, dropVoid=false; const summaries=new Map(), summaryKeys=new Map(), voids=new Map(), voidKeys=new Map();
  const notesOn=(id)=>[...remoteDocs.values()].filter(d=>d.note?.reference?.documentId===id);
  const liveVoid=(id)=>[...voids.values()].some(v=>v.status!=='REJECTED'&&v.items.some(i=>i.documentId===id));
  const liveAnnulment=(id)=>[...summaries.values()].some(s=>s.status!=='REJECTED'&&s.annulledDocumentIds?.includes(id));
  const annulledRemote=(id)=>[...voids.values()].some(v=>v.status==='ACCEPTED'&&v.items.some(i=>i.documentId===id));
  const mock=createServer(async(req,res)=>{
    const send=(status,body,type='application/json')=>{ res.writeHead(status,{'content-type':type}); res.end(type==='application/json'?JSON.stringify(body):body); };
    if(req.headers['x-api-key']!==apiKey) return send(401,{message:'Unauthorized'});
    let raw=''; for await(const chunk of req) raw+=chunk; const body=raw?JSON.parse(raw):null;
    const url=new URL(req.url,'http://x'), bySource=url.pathname.match(/^\/v1\/integration\/documents\/(sale|rental-charge)\/(.+)$/), doc=url.pathname.match(/^\/v1\/documents\/([^/]+)(\/submit|\/files\/(xml|cdr))?$/);
    if(req.method==='GET'&&bySource){ const found=[...remoteDocs.values()].find(d=>d.source.kind===bySource[1]&&d.source.reference===decodeURIComponent(bySource[2])); return found?send(200,found):send(404,{message:'Not found'}); }
    // Like ApiFact: the generic preview returns totals; the integration preview rejects mismatching expected totals.
    if(req.method==='POST'&&url.pathname==='/v1/documents/preview') return 'expectedTotals' in body?send(400,{message:'unexpected'}):send(200,{environment:'beta',reserved:false,sunatValidated:false,totals:totalsOf(body)});
    if(req.method==='POST'&&url.pathname==='/v1/integration/documents/preview') return JSON.stringify(totalsOf(body))===JSON.stringify(body.expectedTotals)?send(200,{environment:'beta',reserved:false,sunatValidated:false,totals:totalsOf(body)}):send(422,{code:'TOTALS_MISMATCH',message:'Los importes no coinciden'});
    if(req.method==='POST'&&url.pathname==='/v1/integration/documents'){
      const key=req.headers['idempotency-key'];
      if(keys.has(key)) return send(201,remoteDocs.get(keys.get(key)));
      const totals=totalsOf(body);
      if(JSON.stringify(totals)!==JSON.stringify(body.expectedTotals)) return send(422,{code:'TOTALS_MISMATCH',message:'Los totales esperados no coinciden'});
      if([...remoteDocs.values()].some(d=>d.source.reference===body.source.reference)) return send(409,{code:'SOURCE_ALREADY_LINKED',message:'Origen ya vinculado'});
      const created={id:randomUUID(),status:'CREATED',environment:'beta',...body,totals};
      remoteDocs.set(created.id,created); keys.set(key,created.id);
      if(dropNext){ dropNext=false; return req.socket.destroy(); }
      return send(201,created);
    }
    if(req.method==='GET'&&url.pathname==='/v1/issuer/capabilities') return send(200,{mode:'beta',productionEnabled:false,credentialsConfigured:certified,canSubmit:certified,environment:'beta',unsupported:['production']});
    if(req.method==='PUT'&&url.pathname==='/v1/issuer/credentials'){ if(body.solUser!=='MODDATOS'||!body.certificatePem.includes('BEGIN CERTIFICATE')) return send(400,{message:'Certificado o clave privada inválidos'}); certified=true; return send(200,{configured:true,environment:'beta',expiresAt:'2027-01-01T00:00:00.000Z'}); }
    const sum=url.pathname.match(/^\/v1\/summaries(?:\/([^/]+)(\/submit|\/refresh)?)?$/);
    if(sum&&req.method==='POST'&&!sum[1]){ const key=req.headers['idempotency-key']; if(summaryKeys.has(key)) return send(201,{...summaries.get(summaryKeys.get(key)),replayed:true});
      const members=body.documentIds.map(id=>remoteDocs.get(id)); if(members.some(d=>!d||!d.series.startsWith('B')||d.issueDate!==body.referenceDate)) return send(422,{message:'El resumen requiere boletas en PEN emitidas en la fecha de referencia'});
      // Annulment (condition 3): accepted receipts of that date, without live notes or another annulment.
      for(const id of body.annulDocumentIds??[]){ const d=remoteDocs.get(id);
        if(!d||d.type!=='03') return send(422,{code:'ANNUL_DOCUMENT_UNSUPPORTED',message:'Solo se anulan boletas'});
        if(d.status!=='ACCEPTED') return send(422,{code:'ANNUL_DOCUMENT_NOT_ACCEPTED',message:'La boleta debe estar aceptada'});
        if(liveAnnulment(id)) return send(409,{code:'ANNUL_ALREADY_REQUESTED',message:'La boleta ya figura en una anulación'}); }
      const s={id:randomUUID(),code:'RC-'+body.referenceDate.replaceAll('-','')+'-'+(summaries.size+1),referenceDate:body.referenceDate,status:'CREATED',ticket:null,documentIds:body.documentIds,annulledDocumentIds:body.annulDocumentIds??[]}; summaries.set(s.id,s); summaryKeys.set(key,s.id); return send(201,{...s,replayed:false}); }
    if(sum&&sum[1]){ const s=summaries.get(sum[1]); if(!s) return send(404,{message:'Resumen no encontrado'});
      if(sum[2]&&body?.confirmBeta!==true) return send(400,{code:'VALIDATION_ERROR',errors:[{field:'confirmBeta',message:'Invalid input: expected true'}]});
      if(sum[2]==='/submit'){ s.status='PENDING'; s.ticket='T-'+s.code; }
      if(sum[2]==='/refresh'){ s.status='ACCEPTED'; s.response={code:'0',description:'El Resumen diario ha sido aceptado'}; for(const id of s.documentIds) remoteDocs.get(id).status='ACCEPTED'; }
      return send(200,s); }
    // Comunicación de baja like ApiFact: one accepted F document per request here, ticket on submit, CDR on refresh.
    const vd=url.pathname.match(/^\/v1\/voids(?:\/([^/]+)(\/submit|\/refresh)?)?$/);
    if(vd&&req.method==='POST'&&!vd[1]){ const key=req.headers['idempotency-key']; if(voidKeys.has(key)) return send(201,{...voids.get(voidKeys.get(key)),replayed:true});
      for(const item of body.items){ const d=remoteDocs.get(item.documentId);
        if(!d||!d.series.startsWith('F')) return send(422,{code:'VOID_DOCUMENT_UNSUPPORTED',message:'Solo facturas y sus notas'});
        if(d.status!=='ACCEPTED') return send(422,{code:'VOID_DOCUMENT_NOT_ACCEPTED',message:'El comprobante debe estar aceptado'});
        if(d.issueDate!==body.referenceDate) return send(422,{code:'VOID_REFERENCE_DATE_MISMATCH',message:'Fecha de emisión distinta'});
        if(liveVoid(d.id)) return send(409,{code:'VOID_ALREADY_REQUESTED',message:'Ya figura en otra comunicación'});
        if(notesOn(d.id).some(n=>n.status!=='REJECTED'&&!annulledRemote(n.id))) return send(409,{code:'VOID_HAS_NOTES',message:'La factura tiene notas vigentes'}); }
      const v={id:randomUUID(),code:'RA-'+today().replaceAll('-','')+'-'+(voids.size+1),referenceDate:body.referenceDate,status:'CREATED',ticket:null,response:null,items:body.items}; voids.set(v.id,v); voidKeys.set(key,v.id);
      if(dropVoid){ dropVoid=false; return req.socket.destroy(); }
      return send(201,{...v,replayed:false}); }
    if(vd&&vd[1]){ const v=voids.get(vd[1]); if(!v) return send(404,{message:'Baja no encontrada'});
      if(vd[2]&&body?.confirmBeta!==true) return send(400,{code:'VALIDATION_ERROR',errors:[{field:'confirmBeta',message:'Invalid input: expected true'}]});
      if(vd[2]==='/submit'){ v.status='PENDING'; v.ticket='T-'+v.code; }
      if(vd[2]==='/refresh'){ v.status='ACCEPTED'; v.response={code:'0',description:'La Comunicación de baja ha sido aceptada'}; }
      return send(200,v); }
    // Notes like ApiFact: on an accepted document of the same letter. Totals annul it once; partial credit cannot exceed it.
    const notesOf=url.pathname.match(/^\/v1\/documents\/([^/]+)\/notes$/);
    if(req.method==='GET'&&notesOf) return send(200,{documentId:notesOf[1],notes:notesOn(notesOf[1]).map(d=>({id:d.id,type:d.type,series:d.series,number:d.number,status:d.status,reasonCode:d.note.reasonCode,voided:annulledRemote(d.id),total:d.totals.total}))});
    if(req.method==='POST'&&(url.pathname==='/v1/notes'||url.pathname==='/v1/notes/preview')){
      const preview=url.pathname.endsWith('/preview'), key=req.headers['idempotency-key']; if(!preview&&keys.has(key)) return send(201,remoteDocs.get(keys.get(key)));
      const ref=remoteDocs.get(body.referenceDocumentId); if(!ref) return send(404,{code:'NOTE_REFERENCE_NOT_FOUND',message:'Comprobante referenciado no encontrado'});
      if(ref.status!=='ACCEPTED') return send(422,{code:'NOTE_REFERENCE_NOT_ACCEPTED',message:'La factura debe tener CDR de aceptación u observación antes de emitir una nota'});
      if(body.series[0]!==(ref.type==='01'?'F':'B')) return send(422,{code:'NOTE_SERIES_MISMATCH',message:'Usa serie F para notas de facturas y serie B para notas de boletas'});
      if(liveVoid(ref.id)||liveAnnulment(ref.id)) return send(409,{code:'NOTE_REFERENCE_VOIDED',message:'La factura figura en una comunicación de baja'});
      const full=body.type==='07'&&['01','06'].includes(body.reasonCode);
      if(full===Boolean(body.lines)) return send(400,{code:'VALIDATION_ERROR',errors:[{field:'lines',message:full?'No envíes líneas':'Indica las líneas'}]});
      const credits=notesOn(ref.id).filter(d=>d.type==='07'&&d.status!=='REJECTED'&&!annulledRemote(d.id));
      if(full&&credits.length) return send(409,{code:'NOTE_REFERENCE_ALREADY_CREDITED',message:'La factura ya tiene notas de crédito'});
      const totals=full?ref.totals:totalsOf(body);
      if(body.type==='07'&&!full&&credits.reduce((n,d)=>n+Number(d.totals.total),0)+Number(totals.total)>Number(ref.totals.total)+1e-9) return send(422,{code:'NOTE_EXCEEDS_REFERENCE',message:'El crédito acumulado supera el comprobante'});
      if(body.expectedTotals&&JSON.stringify(body.expectedTotals)!==JSON.stringify(totals)) return send(422,{code:'TOTALS_MISMATCH',message:'Los importes no coinciden'});
      if(preview) return send(200,{environment:'beta',sunatValidated:false,reserved:false,totals});
      const n={id:randomUUID(),type:body.type,series:body.series,number:body.number,issueDate:body.issueDate,status:'CREATED',environment:'beta',customer:ref.customer,lines:full?ref.lines:body.lines,totals,source:{kind:'note',reference:'note-'+body.number},note:{reasonCode:body.reasonCode,description:body.description,reference:{documentId:ref.id,type:ref.type,series:ref.series,number:ref.number,issueDate:ref.issueDate}}};
      remoteDocs.set(n.id,n); keys.set(key,n.id);
      if(dropNote){ dropNote=false; return req.socket.destroy(); }
      return send(201,n);
    }
    if(doc){ const d=remoteDocs.get(doc[1]); if(!d) return send(404,{message:'Not found'});
      if(doc[2]==='/submit'&&body?.confirmBeta!==true) return send(400,{statusCode:400,code:'VALIDATION_ERROR',errors:[{field:'confirmBeta',message:'Invalid input: expected true'}]});
      if(doc[2]==='/submit'){ d.status='ACCEPTED'; d.response={code:'0',description:'La Factura ha sido aceptada'}; return send(200,d); }
      if(doc[3]==='xml') return send(200,'<Invoice/>','application/xml');
      if(doc[3]==='cdr') return d.status==='ACCEPTED'?send(200,'CDR','application/zip'):send(404,{message:'Sin CDR'});
      // The latest baja and annulment, as ApiFact shows them on the document.
      const v=[...voids.values()].filter(x=>x.items.some(i=>i.documentId===d.id)).at(-1), a=[...summaries.values()].filter(x=>x.annulledDocumentIds?.includes(d.id)).at(-1);
      return send(200,{...d,void:v?{id:v.id,code:v.code,status:v.status,reason:v.items[0].reason}:null,annulment:a?{summaryId:a.id,code:a.code,status:a.status}:null}); }
    send(404,{message:'Not found'});
  });
  if(!e2e) await new Promise(r=>mock.listen(0,'127.0.0.1',r));
  else { const res=await fetch(new URL('/v1/admin/issuers',e2e),{method:'POST',headers:{'X-Api-Key':process.env.APIFACT_E2E_ADMIN_KEY,'Content-Type':'application/json'},body:JSON.stringify({ruc:randomRuc(),legalName:'Empresa E2E SAC',address:'Av. Prueba 123',ubigeo:'150101',department:'Lima',province:'Lima',district:'Lima'})}); const issuer=await res.json(); assert.ok(res.ok,JSON.stringify(issuer)); apiKey=issuer.apiKey; }
  const encryptionKey=randomBytes(32).toString('hex');
  Object.assign(process.env,{APIFACT_BASE_URL:e2e||'http://127.0.0.1:'+mock.address().port+'/',APIFACT_ENCRYPTION_KEY:encryptionKey});
  const nonce=randomBytes(12), cipher=createCipheriv('aes-256-gcm',Buffer.from(encryptionKey,'hex'),nonce), ciphertext=Buffer.concat([cipher.update(apiKey,'utf8'),cipher.final()]);
  await admin.query('INSERT INTO vega.apifact_connection(company_id,issuer_id,encrypted_key) VALUES($1,$2,$3)',['backend-a',randomUUID(),`v1:${nonce.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${ciphertext.toString('hex')}`]);
  try {
    const fiscal=(fn,input)=>context('backend-a',(db,actor)=>fn(db,actor,input));
    await assert.rejects(fiscal(previewFiscal,{sale:'x'}),/inexistente/);
    await run('backend-a','Cliente',{doc:'20100070970',name:'Industrias Lima SAC',address:'Av. Colonial 1200'});
    const sell=async(items)=>{ const s=await run('backend-a','Venta',{client:'20100070970',items,taxRate:18,condition:'Contado',method:'Transferencia'}); return s.sales.filter(x=>x.clientId==='20100070970').map(x=>x.id).sort().at(-1); };
    const invoiceSale=await sell([{product:'GAS',description:'Oxígeno',quantity:2,price:10,discount:0}]);
    await assert.rejects(fiscal(previewFiscal,{sale:invoiceSale}),/serie de facturas/);
    await run('backend-a','Serie fiscal',{type:'01',series:'f001',next:100});
    await run('backend-a','Serie fiscal',{type:'03',series:'B001',next:1});
    await assert.rejects(run('backend-a','Serie fiscal',{type:'03',series:'F002',next:1}),/empieza con B/);
    const preview=await fiscal(previewFiscal,{sale:invoiceSale});
    assert.deepEqual([preview.type,preview.series,preview.number,preview.matches],['01','F001',100,true]);
    const issued=await fiscal(issueFiscal,{sale:invoiceSale});
    assert.deepEqual([issued.series,issued.number,issued.status],['F001',100,'CREATED']);
    st=await snapshot('backend-a');
    assert.equal(st.sales.find(x=>x.id===invoiceSale).electronic,'Emitido');
    assert.equal(st.fiscalSeries.find(x=>x.series==='F001').next,101);
    await assert.rejects(fiscal(issueFiscal,{sale:invoiceSale}),/ya tiene un comprobante/);
    await assert.rejects(run('backend-a','Anular venta',{sale:invoiceSale,reason:'x',stock:'sin-retorno'}),/nota de crédito/);
    await assert.rejects(run('backend-a','Serie fiscal',{target:st.fiscalSeries.find(x=>x.series==='F001').id,next:5}),/ya no puede cambiar/);
    // Beta certificate: validated by ApiFact, never stored by VegaFact.
    assert.equal((await context('backend-a',(db,actor)=>fiscalStatus(db,actor))).credentialsConfigured,false);
    await assert.rejects(fiscal(setFiscalCredentials,{certificate:'x',privateKey:'y'}),/formato PEM/);
    const certDir=mkdtempSync(join(tmpdir(),'vf-cert-'));
    try { execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','30','-subj','/CN=VegaFact Test','-keyout',join(certDir,'key.pem'),'-out',join(certDir,'cert.pem')],{stdio:'ignore'}); } catch { console.log('openssl unavailable: certificate upload not exercised'); }
    if(existsSync(join(certDir,'cert.pem'))){
      const saved=await fiscal(setFiscalCredentials,{certificate:readFileSync(join(certDir,'cert.pem'),'utf8'),privateKey:readFileSync(join(certDir,'key.pem'),'utf8')});
      assert.equal(saved.configured,true); assert.match(saved.expiresAt,/^\d{4}-\d{2}-\d{2}$/);
      assert.equal((await context('backend-a',(db,actor)=>fiscalStatus(db,actor))).credentialsConfigured,true);
      // A certificate that does not match its key is refused by ApiFact with a readable reason.
      if(e2e) await assert.rejects(fiscal(setFiscalCredentials,{certificate:readFileSync(join(certDir,'cert.pem'),'utf8'),privateKey:generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({type:'pkcs8',format:'pem'})}),/no coincidentes/);
    }
    rmSync(certDir,{recursive:true,force:true});
    if(!e2e){
    const sent=await context('backend-a',(db,actor)=>followFiscal(db,actor,{document:issued.id},'submit'));
    assert.equal(sent.status,'ACCEPTED');
    assert.equal((await context('backend-a',(db,actor)=>followFiscal(db,actor,{document:issued.id},'refresh'))).status,'ACCEPTED');
    const xml=await context('backend-a',(db,actor)=>fiscalFile(db,actor,issued.id,'xml'));
    assert.equal(new TextDecoder().decode(xml.bytes),'<Invoice/>');
    assert.equal(xml.filename,'F001-100-xml.xml');
    // Printed representation: built locally from the issued payload, with the SUNAT QR content.
    const printed=await context('backend-a',(db,actor)=>fiscalFile(db,actor,issued.id,'pdf',storage));
    assert.ok(hasImage(printed.bytes),'logo on the invoice'); dump('factura.pdf',printed.bytes);
    assert.deepEqual([printed.type,printed.filename],['application/pdf','F001-00000100.pdf']);
    {
      // The invoice itself can be sent to the customer by e-mail, with its PDF attached.
      const { sendDocument } = await import('../server/delivery.ts'), { setMailSender } = await import('../server/mail.ts'), got=[];
      setMailSender(async(m)=>{ got.push(m); });
      try { await context('backend-a',(db,actor)=>sendDocument(db,storage,actor,{channel:'email',to:'contabilidad@cliente.invalid',target:{kind:'fiscal',id:issued.id}})); }
      finally { setMailSender(null); }
      assert.equal(got[0].attachments[0].filename,'F001-00000100.pdf');
      assert.ok(got[0].subject.startsWith('Factura electrónica F001-00000100'));
    }
    const printedPdf=await PDFDocument.load(printed.bytes);
    assert.equal(printedPdf.getTitle(),'FACTURA ELECTRÓNICA F001-00000100');
    assert.equal(printedPdf.getPageCount(),1);
    if(process.env.VF_DUMP_PDF) writeFileSync(process.env.VF_DUMP_PDF,printed.bytes);
    const company=(await admin.query("SELECT ruc FROM vega.company_settings WHERE company_id='backend-a'")).rows[0];
    assert.equal(fiscalQr({company:{ruc:company.ruc},type:'01',series:'F001',number:100,issueDate:today(),customer:{documentType:'6',documentNumber:'20100070970'},taxCents:360,totalCents:2360}),`${company.ruc}|01|F001|100|3.60|23.60|${today()}|6|20100070970|`);
    } else {
      assert.equal((await context('backend-a',(db,actor)=>followFiscal(db,actor,{document:issued.id},'refresh'))).status,'CREATED');
      // SUNAT_MODE=disabled: ApiFact refuses to send and the reason reaches the user.
      await assert.rejects(context('backend-a',(db,actor)=>followFiscal(db,actor,{document:issued.id},'submit')),/Envíos deshabilitados/);
      const unsignedXml=await context('backend-a',(db,actor)=>fiscalFile(db,actor,issued.id,'xml'));
      assert.match(new TextDecoder().decode(unsignedXml.bytes),/<Invoice/);
      assert.equal(unsignedXml.filename,'F001-100-xml-sin-firma.xml');
      console.log('E2E: real ApiFact accepted invoice',issued.series+'-'+issued.number);
    }
    // Per-line IGV rounding differs from tax on the subtotal: issuing is blocked and no number is used.
    const mismatchSale=await sell([{product:'GAS',description:'Oxígeno',quantity:1,price:0.25,discount:0},{product:'GAS',description:'Oxígeno',quantity:1,price:0.25,discount:0}]);
    const mismatch=await fiscal(previewFiscal,{sale:mismatchSale});
    assert.equal(mismatch.matches,false);
    assert.deepEqual(mismatch.differences.map(d=>[d.field,d.sale,d.apifact]),[['tax','0.09','0.10'],['total','0.59','0.60']]);
    await assert.rejects(fiscal(issueFiscal,{sale:mismatchSale}),/no coinciden/);
    assert.equal((await snapshot('backend-a')).fiscalSeries.find(x=>x.series==='F001').next,101);
    // The response is lost after ApiFact created the document: the retry adopts it instead of issuing twice.
    if(!e2e){
    const lostSale=await sell([{product:'GAS',description:'Oxígeno',quantity:1,price:10,discount:0}]);
    dropNext=true;
    await assert.rejects(fiscal(issueFiscal,{sale:lostSale}),/No se pudo conectar/);
    assert.equal((await snapshot('backend-a')).fiscalDocuments.filter(d=>d.sale===lostSale).length,0);
    const adopted=await fiscal(issueFiscal,{sale:lostSale});
    assert.deepEqual([adopted.series,adopted.number],['F001',101]);
    assert.equal([...remoteDocs.values()].filter(d=>d.source.reference===lostSale).length,1);
    assert.equal((await snapshot('backend-a')).fiscalSeries.find(x=>x.series==='F001').next,102);
    }
    // A sale to a DNI customer becomes a receipt (boleta), reported through the daily summary.
    const receiptSale=(await run('backend-a','Venta',{client:'12345678',items:[{product:'GAS',description:'Oxígeno',quantity:1,price:10,discount:0}],taxRate:18,condition:'Contado',method:'Transferencia'})).sales.filter(x=>x.clientId==='12345678').map(x=>x.id).sort().at(-1);
    const receipt=await fiscal(issueFiscal,{sale:receiptSale});
    assert.deepEqual([receipt.series,receipt.number],['B001',1]);
    await assert.rejects(context('backend-a',(db,actor)=>followFiscal(db,actor,{document:receipt.id},'submit')),/resumen diario/);
    await assert.rejects(context('backend-a',(db,actor)=>issueFiscal(db,{...actor,role:'Vendedor'},{sale:receiptSale})),/no permite emitir/);
    // Daily summary: groups the day's receipts once, survives a retry and copies the final result to them.
    const day=(await admin.query("SELECT issue_date FROM vega.fiscal_document WHERE company_id='backend-a' AND id=$1",[receipt.id])).rows[0].issue_date;
    await assert.rejects(fiscal(createSummary,{date:'2099-01-01'}),/futura/);
    const summary=await fiscal(createSummary,{date:day});
    assert.deepEqual([summary.documents,summary.status],[1,'CREATED']);
    await assert.rejects(fiscal(createSummary,{date:day}),/No hay boletas/);
    st=await snapshot('backend-a');
    assert.equal(st.fiscalDocuments.find(x=>x.id===receipt.id).status,'SUMMARY_RESERVED');
    assert.deepEqual([st.fiscalSummaries[0].code.startsWith('RC-'),st.fiscalSummaries[0].documents],[true,1]);
    assert.equal((await fiscal((db,actor,i)=>followSummary(db,actor,i,'refresh'),{summary:summary.id})).status,'CREATED');
    assert.equal((await fiscal((db,actor,i)=>followSummary(db,actor,i,'submit'),{summary:summary.id})).status,'PENDING');
    assert.equal((await fiscal((db,actor,i)=>followSummary(db,actor,i,'refresh'),{summary:summary.id})).status,'ACCEPTED');
    st=await snapshot('backend-a');
    assert.equal(st.fiscalDocuments.find(x=>x.id===receipt.id).status,'ACCEPTED');
    assert.equal(st.fiscalSummaries[0].ticket,'T-'+st.fiscalSummaries[0].code);
    await assert.rejects(admin.query("DELETE FROM vega.fiscal_summary WHERE company_id='backend-a'"),/fiscal_history_immutable/);
    await assert.rejects(admin.query("UPDATE vega.fiscal_summary SET documents='{}' WHERE company_id='backend-a'"),/fiscal_history_immutable/);
    await assert.rejects(admin.query("UPDATE vega.fiscal_document SET total_cents=1"),/fiscal_history_immutable|fiscal_document_totals/);
    if(!e2e){
      // Credit notes annul an accepted invoice or receipt in full; then the sale is cancelled internally.
      await assert.rejects(run('backend-a','Anular venta',{sale:invoiceSale,reason:'Error',stock:'sin-retorno'}),/nota de crédito/);
      await assert.rejects(fiscal(issueNote,{document:issued.id,reason:'01',description:'Cliente desistió'}),/serie de notas de crédito que empiece con F/);
      await assert.rejects(run('backend-a','Serie fiscal',{type:'07',series:'TC01',next:1}),/empieza con F/);
      await run('backend-a','Serie fiscal',{type:'07',series:'FC01',next:1});
      await run('backend-a','Serie fiscal',{type:'07',series:'BC01',next:1});
      await assert.rejects(fiscal(issueNote,{document:issued.id,reason:'02',description:'Cliente desistió'}),/motivo/);
      await assert.rejects(context('backend-a',(db,actor)=>issueNote(db,{...actor,role:'Vendedor'},{document:issued.id,reason:'01',description:'Cliente desistió'})),/no permite/);
      const note=await fiscal(issueNote,{document:issued.id,reason:'01',description:'Cliente desistió de la compra'});
      assert.deepEqual([note.series,note.number,note.status,note.sale],['FC01',1,'CREATED',invoiceSale]);
      await assert.rejects(fiscal(issueNote,{document:issued.id,reason:'06',description:'Otra vez'}),/ya tiene una nota/);
      await run('backend-a','Anular venta',{sale:invoiceSale,reason:'Nota de crédito FC01-1',stock:'sin-retorno'});
      st=await snapshot('backend-a');
      const noteRow=st.fiscalDocuments.find(x=>x.id===note.id);
      assert.deepEqual([noteRow.type,noteRow.reference,noteRow.reason,Number(noteRow.total)],['07',issued.id,'01',Number(st.fiscalDocuments.find(x=>x.id===issued.id).total)]);
      assert.equal(st.sales.find(x=>x.id===invoiceSale).state,'Anulado');
      assert.equal(st.fiscalSeries.find(x=>x.series==='FC01').next,2);
      // A note of an invoice is sent on its own; its PDF names the document it annuls.
      assert.equal((await context('backend-a',(db,actor)=>followFiscal(db,actor,{document:note.id},'submit'))).status,'ACCEPTED');
      const notePdf=await context('backend-a',(db,actor)=>fiscalFile(db,actor,note.id,'pdf'));
      assert.equal((await PDFDocument.load(notePdf.bytes)).getTitle(),'NOTA DE CRÉDITO ELECTRÓNICA FC01-00000001');
      await assert.rejects(admin.query("UPDATE vega.fiscal_document SET reason_code='06' WHERE company_id='backend-a' AND id=$1",[note.id]),/fiscal_history_immutable/);
      // Note of a receipt: the answer is lost, the retry adopts the registered note; it goes in the daily summary.
      dropNote=true;
      await assert.rejects(fiscal(issueNote,{document:receipt.id,reason:'06',description:'Devolución del cilindro'}),/No se pudo conectar/);
      const receiptNote=await fiscal(issueNote,{document:receipt.id,reason:'06',description:'Devolución del cilindro'});
      assert.deepEqual([receiptNote.series,receiptNote.number],['BC01',1]);
      assert.equal([...remoteDocs.values()].filter(d=>d.type==='07').length,2);
      await assert.rejects(context('backend-a',(db,actor)=>followFiscal(db,actor,{document:receiptNote.id},'submit')),/resumen diario/);
      const noteSummary=await fiscal(createSummary,{date:today()});
      assert.equal(noteSummary.documents,1);
      st=await snapshot('backend-a');
      assert.equal(st.fiscalDocuments.find(x=>x.id===receiptNote.id).status,'SUMMARY_RESERVED');

      // Partial credit notes: return by item at the sold value, never more units than sold; decrease in value.
      await run('backend-a','Compra',{supplier:(await snapshot('backend-a')).suppliers[0].id,reference:'F001-90',date:today(),due:today(),tax:0,lines:[{product:'GAS',quantity:10,price:9}]});
      const partialSale=await sell([{product:'GAS',description:'Oxígeno',quantity:4,price:10,discount:0},{product:'GAS',description:'Oxígeno medicinal',quantity:1,price:20,discount:0}]);
      const partialDoc=await fiscal(issueFiscal,{sale:partialSale});
      await context('backend-a',(db,actor)=>followFiscal(db,actor,{document:partialDoc.id},'submit'));
      await assert.rejects(fiscal(previewNote,{document:partialDoc.id,reason:'07',description:'Devolución'}),/al menos una partida/);
      await assert.rejects(fiscal(previewNote,{document:partialDoc.id,reason:'07',description:'Devolución',lines:[{line:0,quantity:5}]}),/quedan 4 por devolver/);
      await assert.rejects(fiscal(previewNote,{document:partialDoc.id,reason:'07',description:'Devolución',lines:[{line:7,quantity:1}]}),/inexistente/);
      const returned=await fiscal(previewNote,{document:partialDoc.id,reason:'07',description:'Devolvió un cilindro',lines:[{line:0,quantity:1}]});
      assert.deepEqual([returned.series,returned.number,returned.full,returned.totals],['FC01',2,false,{subtotal:'10.00',tax:'1.80',total:'11.80'}]);
      await assert.rejects(fiscal(issueNote,{document:partialDoc.id,reason:'07',description:'Devolvió un cilindro',lines:[{line:0,quantity:1}]}),/Previsualiza/);
      await assert.rejects(fiscal(issueNote,{document:partialDoc.id,reason:'07',description:'Devolvió un cilindro',lines:[{line:0,quantity:1}],expectedTotals:{subtotal:'10.00',tax:'1.80',total:'11.00'}}),/no coinciden/);
      const partialNote=await fiscal(issueNote,{document:partialDoc.id,reason:'07',description:'Devolvió un cilindro',lines:[{line:0,quantity:1}],expectedTotals:returned.totals});
      assert.deepEqual([partialNote.series,partialNote.number,partialNote.full,partialNote.adopted],['FC01',2,false,false]);
      await assert.rejects(fiscal(previewNote,{document:partialDoc.id,reason:'07',description:'Otra',lines:[{line:0,quantity:4}]}),/quedan 3 por devolver/);
      await assert.rejects(fiscal(previewNote,{document:partialDoc.id,reason:'01',description:'Anular todo'}),/parciales/);
      await assert.rejects(fiscal(previewNote,{document:partialDoc.id,reason:'09',description:'Rebaja',lines:[{line:1,value:25}]}),/supera su valor unitario/);
      const lowered=await fiscal(previewNote,{document:partialDoc.id,reason:'09',description:'Rebaja por demora',lines:[{line:1,value:5}]});
      assert.deepEqual(lowered.totals,{subtotal:'5.00',tax:'0.90',total:'5.90'});
      const loweredNote=await fiscal(issueNote,{document:partialDoc.id,reason:'09',description:'Rebaja por demora',lines:[{line:1,value:5}],expectedTotals:lowered.totals});
      st=await snapshot('backend-a');
      const partialRow=st.fiscalDocuments.find(x=>x.id===partialNote.id);
      assert.deepEqual([partialRow.reason,Number(partialRow.total),partialRow.annulled,partialRow.lines.length],['07',11.8,false,1]);
      assert.equal(st.sales.find(x=>x.id===partialSale).state!=='Anulado',true);
      assert.equal(st.fiscalSeries.find(x=>x.series==='FC01').next,4);
      // Debit notes: new charges with their own F/B series, printed as such.
      await assert.rejects(fiscal(previewNote,{document:partialDoc.id,type:'08',reason:'01',description:'Intereses',lines:[{description:'Intereses por mora',value:'3.50'}]}),/serie de notas de débito que empiece con F/);
      await run('backend-a','Serie fiscal',{type:'08',series:'FD01',next:1});
      await assert.rejects(fiscal(previewNote,{document:partialDoc.id,type:'08',reason:'09',description:'Intereses'}),/motivo de la nota de débito/);
      const charge=await fiscal(previewNote,{document:partialDoc.id,type:'08',reason:'01',description:'Pago fuera de plazo',lines:[{description:'Intereses por mora',value:'3.50'}]});
      assert.deepEqual(charge.totals,{subtotal:'3.50',tax:'0.63',total:'4.13'});
      const debit=await fiscal(issueNote,{document:partialDoc.id,type:'08',reason:'01',description:'Pago fuera de plazo',lines:[{description:'Intereses por mora',value:'3.50'}],expectedTotals:charge.totals});
      assert.deepEqual([debit.type,debit.series,debit.number],['08','FD01',1]);
      const debitPdf=await context('backend-a',(db,actor)=>fiscalFile(db,actor,debit.id,'pdf'));
      assert.equal((await PDFDocument.load(debitPdf.bytes)).getTitle(),'NOTA DE DÉBITO ELECTRÓNICA FD01-00000001');
      await assert.rejects(run('backend-a','Anular venta',{sale:partialSale,reason:'Error',stock:'sin-retorno'}),/nota de crédito total o su baja/);

      // Comunicación de baja: notes first, then the invoice; never a total note; a lost answer is adopted.
      await assert.rejects(fiscal(voidFiscal,{document:partialDoc.id,reason:'Error en la emisión'}),/notas vigentes/);
      await assert.rejects(fiscal(voidFiscal,{document:debit.id,reason:'Error'}),/aceptó/);
      await assert.rejects(fiscal(voidFiscal,{document:note.id,reason:'Error en la nota'}),/no se da de baja/);
      for(const n of [debit,partialNote,loweredNote]) await context('backend-a',(db,actor)=>followFiscal(db,actor,{document:n.id},'submit'));
      await assert.rejects(fiscal(voidFiscal,{document:debit.id,reason:'xy'}),/3 caracteres/);
      const debitVoid=await fiscal(voidFiscal,{document:debit.id,reason:'Intereses mal calculados'});
      assert.deepEqual([debitVoid.kind,debitVoid.status,debitVoid.code.startsWith('RA-')],['void','CREATED',true]);
      await assert.rejects(fiscal(voidFiscal,{document:debit.id,reason:'Otra vez'}),/en curso/);
      assert.equal((await context('backend-a',(db,actor)=>followVoid(db,actor,{void:debitVoid.id},'refresh'))).status,'CREATED');
      assert.equal((await context('backend-a',(db,actor)=>followVoid(db,actor,{void:debitVoid.id},'submit'))).status,'PENDING');
      await assert.rejects(context('backend-a',(db,actor)=>followVoid(db,actor,{void:debitVoid.id},'submit')),/ya fue enviada/);
      assert.equal((await context('backend-a',(db,actor)=>followVoid(db,actor,{void:debitVoid.id},'refresh'))).status,'ACCEPTED');
      st=await snapshot('backend-a');
      assert.deepEqual([st.fiscalDocuments.find(x=>x.id===debit.id).annulled,st.fiscalDocuments.find(x=>x.id===debit.id).status,st.fiscalVoids[0].reason],[true,'ACCEPTED','Intereses mal calculados']);
      await assert.rejects(fiscal(voidFiscal,{document:debit.id,reason:'Otra vez'}),/ya está anulado/);
      dropVoid=true;
      await assert.rejects(fiscal(voidFiscal,{document:partialNote.id,reason:'Devolución no ocurrió'}),/No se pudo conectar/);
      const adoptedVoid=await fiscal(voidFiscal,{document:partialNote.id,reason:'Devolución no ocurrió'});
      const partialRemote=(await admin.query("SELECT apifact_id FROM vega.fiscal_document WHERE company_id='backend-a' AND id=$1",[partialNote.id])).rows[0].apifact_id;
      assert.equal([...voids.values()].filter(v=>v.items[0].documentId===partialRemote).length,1);
      await context('backend-a',(db,actor)=>followVoid(db,actor,{void:adoptedVoid.id},'submit'));
      await context('backend-a',(db,actor)=>followVoid(db,actor,{void:adoptedVoid.id},'refresh'));
      // The returned units of a voided note can be returned again.
      assert.equal((await fiscal(previewNote,{document:partialDoc.id,reason:'07',description:'Devolución',lines:[{line:0,quantity:4}]})).totals.total,'47.20');
      await assert.rejects(admin.query("UPDATE vega.fiscal_void SET reason='x' WHERE company_id='backend-a'"),/fiscal_history_immutable/);
      await assert.rejects(admin.query("DELETE FROM vega.fiscal_void WHERE company_id='backend-a'"),/fiscal_history_immutable/);

      // Receipt annulment: a summary with condition 3; once SUNAT accepts it the sale can be cancelled.
      const lateSale=(await run('backend-a','Venta',{client:'12345678',items:[{product:'GAS',description:'Oxígeno',quantity:1,price:15,discount:0}],taxRate:18,condition:'Contado',method:'Transferencia'})).sales.filter(x=>x.clientId==='12345678').map(x=>x.id).sort().at(-1);
      const lateReceipt=await fiscal(issueFiscal,{sale:lateSale});
      await assert.rejects(fiscal(voidFiscal,{document:lateReceipt.id,reason:'Cliente equivocado'}),/aceptó/);
      const lateSummary=await fiscal(createSummary,{date:today()});
      await fiscal((db,actor,i)=>followSummary(db,actor,i,'submit'),{summary:lateSummary.id});
      await fiscal((db,actor,i)=>followSummary(db,actor,i,'refresh'),{summary:lateSummary.id});
      await assert.rejects(fiscal(voidFiscal,{document:receiptNote.id,reason:'Nota errada'}),/notas de boletas no se dan de baja/);
      const annulment=await fiscal(voidFiscal,{document:lateReceipt.id,reason:'Cliente equivocado'});
      assert.deepEqual([annulment.kind,annulment.status],['summary','CREATED']);
      await assert.rejects(fiscal(voidFiscal,{document:lateReceipt.id,reason:'Otra vez'}),/anulación en curso/);
      await assert.rejects(fiscal(previewNote,{document:lateReceipt.id,reason:'01',description:'Anular'}),/anulación en curso/);
      st=await snapshot('backend-a');
      const annulRow=st.fiscalSummaries.find(s=>s.id===annulment.id);
      assert.deepEqual([annulRow.documents,annulRow.annulments,annulRow.annulReason],[0,[lateReceipt.id],'Cliente equivocado']);
      await assert.rejects(run('backend-a','Anular venta',{sale:lateSale,reason:'Error',stock:'sin-retorno'}),/vigente/);
      await fiscal((db,actor,i)=>followSummary(db,actor,i,'submit'),{summary:annulment.id});
      await fiscal((db,actor,i)=>followSummary(db,actor,i,'refresh'),{summary:annulment.id});
      st=await snapshot('backend-a');
      assert.deepEqual([st.fiscalDocuments.find(x=>x.id===lateReceipt.id).annulled,st.fiscalDocuments.find(x=>x.id===lateReceipt.id).status],[true,'ACCEPTED']);
      await assert.rejects(fiscal(previewNote,{document:lateReceipt.id,reason:'01',description:'Anular'}),/ya está anulado/);
      await run('backend-a','Anular venta',{sale:lateSale,reason:'Boleta anulada ante SUNAT',stock:'recibido'});
      assert.equal((await snapshot('backend-a')).sales.find(x=>x.id===lateSale).state,'Anulado');
      await assert.rejects(admin.query("UPDATE vega.fiscal_summary SET annulments='{}' WHERE company_id='backend-a' AND id=$1",[annulment.id]),/fiscal_history_immutable/);
    }
    assert.equal((await snapshot('backend-b')).fiscalDocuments.length,0);
  } finally { if(!e2e) await new Promise(r=>mock.close(r)); }

  // Dispatch guides (draft): warehouse district, carriers, both transport modalities, immutability.
  await assert.rejects(run('backend-a','Almacén',{target:'main',name:'Almacén principal',address:'Av. Argentina 1450',ubigeo:'999999'}),/no es un distrito/);
  await run('backend-a','Almacén',{target:'main',name:'Almacén principal',address:'Av. Argentina 1450',ubigeo:'150101'});
  await run('backend-a','Cliente',{target:'20100070970',doc:'20100070970',name:'Industrias Lima SAC',address:'Av. Colonial 1200',credit:0,ubigeo:'150131'});
  st=await snapshot('backend-a');
  assert.equal(st.warehouses.find(w=>w.id==='main').ubigeo,'150101');
  assert.equal(st.clients.find(c=>c.doc==='20100070970').ubigeo,'150131');
  await assert.rejects(run('backend-a','Transportista',{ruc:'20100070971',name:'Mal RUC'}),/RUC del transportista/);
  await run('backend-a','Transportista',{ruc:'20131312955',name:'Transportes del Sur SAC',mtc:'15m21028201e'});
  await assert.rejects(run('backend-a','Transportista',{ruc:'20131312955',name:'Duplicado'}),/ya está registrado/);
  st=await snapshot('backend-a');
  const carrierId=st.carriers[0].id; assert.equal(st.carriers[0].mtc,'15M21028201E');
  await run('backend-a','Vehículo',{plate:'GRE 001',description:'Camión de reparto',capacity:20});
  st=await snapshot('backend-a');
  const guideVehicle=st.vehicles.find(v=>v.plate==='GRE001').id;
  const guideBase={source:'manual',reason:'01',startDate:today(),recipientDoc:'20100070970',recipientName:'Industrias Lima SAC',originWarehouse:'main',destinationAddress:'Av. Colonial 1200',destinationUbigeo:'150131',grossWeight:'68.5',packages:1,lines:[{code:'OX-1001',description:'Cilindro de oxígeno 10 m³',quantity:1,unit:'NIU'}]};
  await assert.rejects(run('backend-a','Guía de remisión',{...guideBase,modality:'02',vehicle:guideVehicle,driver:driverId,destinationUbigeo:'000000'}),/elige el distrito/);
  await assert.rejects(run('backend-a','Guía de remisión',{...guideBase,modality:'01'}),/transportista activo/);
  await assert.rejects(run('backend-a','Guía de remisión',{...guideBase,modality:'02',vehicle:guideVehicle,driver:driverId,reason:'13'}),/Detalle del motivo/);
  await assert.rejects(run('backend-a','Guía de remisión',{...guideBase,modality:'02',vehicle:guideVehicle,driver:driverId,grossWeight:''}),/peso bruto/);
  await run('backend-a','Guía de remisión',{...guideBase,modality:'02',vehicle:guideVehicle,driver:driverId});
  await run('backend-a','Guía de remisión',{...guideBase,modality:'01',carrier:carrierId,reason:'13',reasonNote:'Préstamo de cilindros'});
  st=await snapshot('backend-a');
  const [publicGuide,privateGuide]=st.transportGuides;
  assert.deepEqual([privateGuide.modality,privateGuide.plate,privateGuide.driver,privateGuide.status,Number(privateGuide.weight)],['02','GRE001','Jorge Ramos','Borrador',68.5]);
  assert.deepEqual([publicGuide.modality,publicGuide.carrier,publicGuide.plate,publicGuide.originUbigeo],['01','Transportes del Sur SAC','','150101']);
  await assert.rejects(admin.query("UPDATE vega.transport_guide SET gross_weight_kg=1 WHERE company_id='backend-a'"),/guide_history_immutable/);
  await assert.rejects(admin.query("DELETE FROM vega.transport_guide WHERE company_id='backend-a'"),/guide_history_immutable/);
  await run('backend-a','Anular guía',{target:privateGuide.id,reason:'Peso mal registrado'});
  await assert.rejects(run('backend-a','Anular guía',{target:privateGuide.id,reason:'Otra vez'}),/en borrador/);
  st=await snapshot('backend-a');
  assert.equal(st.transportGuides.find(g=>g.id===privateGuide.id).status,'Anulada');
  // Without the warehouse address the guide cannot leave from it.
  await run('backend-a','Almacén',{name:'Depósito Norte'});
  st=await snapshot('backend-a');
  await assert.rejects(run('backend-a','Guía de remisión',{...guideBase,modality:'01',carrier:carrierId,originWarehouse:st.warehouses.find(w=>w.name==='Depósito Norte').id}),/dirección y el distrito/);
  // Suggested guides come from what VegaFact already knows; nothing is saved.
  const anyDelivery=st.ops.deliveries[0];
  if(anyDelivery){
    const fromDelivery=await context('backend-a',(db)=>suggestGuide(db,'delivery',anyDelivery.id));
    assert.equal(fromDelivery.lines.length,1); assert.equal(fromDelivery.lines[0].code,anyDelivery.bottle); assert.equal(fromDelivery.reason,'13');
  }
  if(st.transfers[0]){
    const fromTransfer=await context('backend-a',(db)=>suggestGuide(db,'transfer',st.transfers[0].id));
    assert.deepEqual([fromTransfer.reason,fromTransfer.originWarehouse],['04',st.transfers[0].origin]);
  }
  await assert.rejects(context('backend-a',(db)=>suggestGuide(db,'sale','no-existe')),/inexistente/);
  const guidePrint=await context('backend-a',(db)=>guidePdf(db,publicGuide.id,storage));
  assert.ok(hasImage(guidePrint.bytes),'logo on the guide'); dump('guia.pdf',guidePrint.bytes);
  const guideDoc=await PDFDocument.load(guidePrint.bytes);
  assert.match(guideDoc.getTitle(),/borrador/);
  if(process.env.VF_DUMP_GUIDE) writeFileSync(process.env.VF_DUMP_GUIDE,guidePrint.bytes);
  // Tenant isolation: another company sees none of it.
  st=await snapshot('backend-b');
  assert.deepEqual([st.carriers.length,st.transportGuides.length],[0,0]);
  await run('backend-a','Transportista',{target:carrierId});
  st=await snapshot('backend-a');
  assert.equal(st.carriers[0].active,false);
  await assert.rejects(run('backend-a','Guía de remisión',{...guideBase,modality:'01',carrier:carrierId}),/transportista activo/);

  // Electronic guides through a simulated ApiFact: numbering from the T series, adoption after a lost
  // answer, GRE disabled by the operator, ticket flow, driver names and immutability of issued guides.
  if(!e2e){
    const despatches=new Map(), despatchKeys=new Map(); let greEnabled=false, dropGuide=false, apiCredentials=null;
    const greMock=createServer(async(req,res)=>{
      const send=(status,body,type='application/json')=>{ res.writeHead(status,{'content-type':type}); res.end(type==='application/json'?JSON.stringify(body):body); };
      if(req.headers['x-api-key']!==apiKey) return send(401,{message:'Unauthorized'});
      let raw=''; for await(const chunk of req) raw+=chunk; const body=raw?JSON.parse(raw):null;
      const url=new URL(req.url,'http://x'), one=url.pathname.match(/^\/v1\/despatches\/([^/]+)(\/submit|\/refresh|\/files\/(xml|unsigned-xml|cdr))?$/);
      if(req.method==='GET'&&url.pathname==='/v1/issuer/capabilities') return send(200,{mode:'production',environment:'production',canSubmit:true,credentialsConfigured:true,productionEnabled:true,despatches:{enabled:greEnabled,apiCredentialsConfigured:!!apiCredentials,canSubmit:greEnabled&&!!apiCredentials},unsupported:[]});
      if(req.method==='PUT'&&url.pathname==='/v1/issuer/sunat-api-credentials'){ apiCredentials=body; return send(200,{configured:true,clientId:body.clientId}); }
      if(req.method==='GET'&&url.pathname==='/v1/despatches') return send(200,{data:[...despatches.values()].filter(d=>d.externalReference===url.searchParams.get('externalReference')),limit:1,offset:0});
      if(req.method==='POST'&&url.pathname==='/v1/despatches'){
        const key=req.headers['idempotency-key']; if(despatchKeys.has(key)) return send(201,{...despatches.get(despatchKeys.get(key)),replayed:true});
        if(body.reason.code==='03'||!/^T\d{3}$/.test(body.series)) return send(422,{statusCode:422,code:'VALIDATION_ERROR',errors:[{field:'reason.code',message:'Invalid option'}]});
        if([...despatches.values()].some(d=>d.series===body.series&&d.number===body.number)) return send(409,{code:'DESPATCH_NUMBER_USED',message:'Esa serie y número ya existen para este emisor'});
        const d={id:randomUUID(),type:'09',series:body.series,number:body.number,externalReference:body.externalReference,issueDate:body.issueDate,status:'CREATED',ticket:null,response:null,qrLink:null,data:body};
        despatches.set(d.id,d); despatchKeys.set(key,d.id);
        if(dropGuide){ dropGuide=false; return req.socket.destroy(); }
        return send(201,{...d,replayed:false});
      }
      if(one){ const d=despatches.get(one[1]); if(!d) return send(404,{message:'Guía de remisión no encontrada'});
        if((one[2]==='/submit'||one[2]==='/refresh')&&body?.confirmEnvironment!=='production') return send(409,{code:'ENVIRONMENT_MISMATCH',message:'Entorno distinto'});
        if(one[2]==='/submit'){ if(!greEnabled) return send(503,{statusCode:503,code:'GRE_TRANSPORT_DISABLED',message:'La emisión de guías no está habilitada'}); d.status='PENDING'; d.ticket='ticket-'+d.number; d.response={code:'TICKET',description:'SUNAT recibió la guía'}; return send(200,d); }
        if(one[2]==='/refresh'){ d.status='ACCEPTED'; d.response={code:'0',description:'La Guia numero '+d.series+'-'+d.number+', ha sido aceptada'}; d.qrLink='https://e-factura.sunat.gob.pe/v1/contribuyente/gre/comprobantes/descargaqr?hashqr='+d.number; return send(200,d); }
        if(one[3]==='unsigned-xml') return send(200,'<DespatchAdvice/>','application/xml');
        if(one[3]==='xml') return d.ticket?send(200,'<DespatchAdvice signed="1"/>','application/xml'):send(404,{message:'Archivo no disponible'});
        if(one[3]==='cdr') return d.status==='ACCEPTED'?send(200,'CDR','application/zip'):send(404,{message:'Archivo no disponible'});
        return send(200,d); }
      send(404,{message:'Not found'});
    });
    await new Promise(r=>greMock.listen(0,'127.0.0.1',r));
    process.env.APIFACT_BASE_URL='http://127.0.0.1:'+greMock.address().port+'/';
    try {
      const gre=(fn,input)=>context('backend-a',(db,actor)=>fn(db,actor,input));
      await assert.rejects(gre(issueGuide,{guide:publicGuide.id}),/serie de guías/);
      await run('backend-a','Serie fiscal',{type:'09',series:'T001',next:1});
      await assert.rejects(run('backend-a','Guía de remisión',{...guideBase,modality:'01',carrier:'x',reason:'03'}),/motivo/);
      // The answer is lost after ApiFact registered the guide: the next attempt adopts it, without a second number.
      dropGuide=true;
      await assert.rejects(gre(issueGuide,{guide:publicGuide.id}),/No se pudo conectar/);
      assert.equal((await snapshot('backend-a')).transportGuides.find(g=>g.id===publicGuide.id).status,'Borrador');
      const issuedGuide=await gre(issueGuide,{guide:publicGuide.id});
      assert.deepEqual([issuedGuide.series,issuedGuide.number,issuedGuide.status],['T001',1,'CREATED']);
      assert.equal(despatches.size,1);
      assert.deepEqual(await gre(issueGuide,{guide:publicGuide.id}),{id:publicGuide.id,series:'T001',number:1,status:'CREATED'});
      st=await snapshot('backend-a');
      const issuedRow=st.transportGuides.find(g=>g.id===publicGuide.id);
      assert.deepEqual([issuedRow.status,issuedRow.series,issuedRow.number,issuedRow.sunatStatus,issuedRow.issuedOn],['Emitida','T001',1,'CREATED',today()]);
      assert.equal(st.fiscalSeries.find(s=>s.series==='T001').next,2);
      await assert.rejects(run('backend-a','Serie fiscal',{target:st.fiscalSeries.find(s=>s.series==='T001').id,next:9}),/ya no puede cambiar/);
      const sentBody=[...despatches.values()][0].data;
      assert.deepEqual([sentBody.externalReference,sentBody.reason.code,sentBody.reason.description,sentBody.transport.mode,sentBody.transport.carrier.mtcRegistration,sentBody.grossWeight.value,sentBody.lines[0].unitCode],[publicGuide.id,'13','Préstamo de cilindros','01','15M21028201E','68.5','NIU']);
      // An issued guide keeps its number and content; it cannot go back to draft or be cancelled from VegaFact.
      await assert.rejects(admin.query("UPDATE vega.transport_guide SET number=5 WHERE company_id='backend-a' AND id=$1",[publicGuide.id]),/guide_history_immutable/);
      await assert.rejects(admin.query("UPDATE vega.transport_guide SET status='Borrador',apifact_id=NULL WHERE company_id='backend-a' AND id=$1",[publicGuide.id]),/guide_history_immutable/);
      await assert.rejects(run('backend-a','Anular guía',{target:publicGuide.id,reason:'Error'}),/en borrador/);
      assert.match(new TextDecoder().decode((await context('backend-a',(db,actor)=>guideFile(db,actor,publicGuide.id,'xml'))).bytes),/DespatchAdvice/);
      await assert.rejects(context('backend-a',(db,actor)=>guideFile(db,actor,publicGuide.id,'cdr')),/constancia/);
      // GRE disabled by ApiFact's operator: nothing is sent and the guide waits with its number.
      await assert.rejects(gre((db,actor,i)=>followGuide(db,actor,i,'submit'),{guide:publicGuide.id}),/no envía guías/);
      assert.equal((await snapshot('backend-a')).transportGuides.find(g=>g.id===publicGuide.id).sunatStatus,'CREATED');
      let status=await context('backend-a',(db,actor)=>fiscalStatus(db,actor));
      assert.deepEqual(status.guides,{enabled:false,apiCredentialsConfigured:false,canSubmit:false});
      await assert.rejects(gre(setSunatApiCredentials,{clientId:'x',clientSecret:'secreto-123'}),/client_id/);
      await gre(setSunatApiCredentials,{clientId:'client-0001-abcd',clientSecret:'secreto-123'});
      assert.equal(apiCredentials.clientSecret,'secreto-123');
      greEnabled=true;
      status=await context('backend-a',(db,actor)=>fiscalStatus(db,actor));
      assert.deepEqual([status.environment,status.guides.canSubmit],['production',true]);
      assert.equal((await gre((db,actor,i)=>followGuide(db,actor,i,'submit'),{guide:publicGuide.id})).status,'PENDING');
      await assert.rejects(gre((db,actor,i)=>followGuide(db,actor,i,'submit'),{guide:publicGuide.id}),/ya fue enviada/);
      assert.equal((await gre((db,actor,i)=>followGuide(db,actor,i,'refresh'),{guide:publicGuide.id})).status,'ACCEPTED');
      st=await snapshot('backend-a');
      const accepted=st.transportGuides.find(g=>g.id===publicGuide.id);
      assert.match(accepted.qrLink,/^https:\/\/e-factura\.sunat\.gob\.pe\//);
      assert.match(accepted.sunatMessage,/aceptada/);
      const acceptedPdf=await context('backend-a',(db)=>guidePdf(db,publicGuide.id));
      assert.equal((await PDFDocument.load(acceptedPdf.bytes)).getTitle(),'Guía de remisión electrónica T001-1');
      assert.equal(acceptedPdf.filename,'guia-T001-1.pdf');
      // Drivers registered with one name field: SUNAT needs names and surnames apart; no number is used meanwhile.
      await run('backend-a','Guía de remisión',{...guideBase,modality:'02',vehicle:guideVehicle,driver:driverId});
      const privateDraft=(await snapshot('backend-a')).transportGuides.find(g=>g.status==='Borrador'&&g.modality==='02');
      await assert.rejects(gre(issueGuide,{guide:privateDraft.id}),/nombres y los apellidos/);
      assert.equal((await snapshot('backend-a')).fiscalSeries.find(s=>s.series==='T001').next,2);
      await assert.rejects(run('backend-a','Conductor',{target:driverId,firstName:'',familyName:'Ramos',license:'Q45678912'}),/Nombres/);
      await run('backend-a','Conductor',{target:driverId,firstName:'Jorge',familyName:'Ramos Díaz',license:'Q45678912'});
      assert.deepEqual(await gre(issueGuide,{guide:privateDraft.id}),{id:privateDraft.id,series:'T001',number:2,status:'CREATED'});
      const privateBody=[...despatches.values()].find(d=>d.number===2).data;
      assert.deepEqual(privateBody.transport.drivers[0],{documentType:'1',documentNumber:'45678912',firstName:'Jorge',familyName:'Ramos Díaz',license:'Q45678912'});
      assert.deepEqual(privateBody.transport.vehicles,[{plate:'GRE001'}]);
      st=await snapshot('backend-a');
      assert.equal(st.drivers.find(d=>d.id===driverId).name,'Jorge Ramos Díaz');
      // New drivers are registered with names and surnames apart.
      await run('backend-a','Conductor',{firstName:'Ana',familyName:'Quispe Mamani',doc:'41234567',license:'A41234567'});
      assert.deepEqual((({name,firstName,familyName})=>[name,firstName,familyName])((await snapshot('backend-a')).drivers.find(d=>d.doc==='41234567')),['Ana Quispe Mamani','Ana','Quispe Mamani']);
      if(process.env.VF_DUMP_DESPATCH) writeFileSync(process.env.VF_DUMP_DESPATCH,JSON.stringify([...despatches.values()].map(d=>d.data)));
      // Other companies see none of it.
      assert.equal((await snapshot('backend-b')).transportGuides.length,0);
      await assert.rejects(context('backend-b',(db,actor)=>guideFile(db,actor,publicGuide.id,'xml')),/emitida|inexistente/);
    } finally { await new Promise(r=>greMock.close(r)); }
  }

  // Sending documents: a sale returns its own id, customers keep a mobile for WhatsApp, and a PDF
  // goes out by e-mail (attached) or WhatsApp (uploaded to Meta), logged and limited per hour.
  {
    const { createDocument } = await import('../server/documents.ts');
    const { sendDocument, setWhatsApp, messagingStatus, setWhatsAppTransport } = await import('../server/delivery.ts');
    const { setMailSender } = await import('../server/mail.ts');
    await run('backend-a','Cliente',{doc:'20601234561',name:'Ferretería Norte',contact:'Ana',email:'compras@cliente.invalid',phone:'987 654 321',credit:10000});
    const buyer=(await snapshot('backend-a')).clients.find(c=>c.doc==='20601234561');
    assert.equal(buyer.phone,'51987654321','a Peruvian mobile gets the country code');
    await assert.rejects(run('backend-a','Cliente',{target:buyer.id,doc:'20601234561',name:'Ferretería Norte',phone:'12ab',credit:10000}),/Celular inválido/);
    await run('backend-a','Cliente',{target:buyer.id,doc:'20601234561',name:'Ferretería Norte',email:'compras@cliente.invalid',credit:10000});
    assert.equal((await snapshot('backend-a')).clients.find(c=>c.doc==='20601234561').phone,'51987654321','an older form keeps the stored mobile');

    const request=randomUUID(), order={...saleInput,client:'20601234561'};
    const made=await run('backend-a','Venta',order,request);
    assert.equal(made.created.kind,'sale'); assert.ok(made.sales.some(s=>s.id===made.created.id),'the created sale is in the new state');
    assert.deepEqual((await run('backend-a','Venta',order,request)).created,made.created,'a retried request answers the same sale');
    const proposal=await run('backend-a','Cotización',{...order,condition:undefined});
    assert.equal(proposal.created.kind,'quote'); assert.ok(proposal.quotes.some(q=>q.id===proposal.created.id));
    assert.equal((await run('backend-a','Producto',{code:'GAS2',name:'Argón',kind:'Gas',gas:'Argón',unit:'m³',price:12,minimum:0})).created,null,'other commands create nothing to show');

    const saved=await context('backend-a',(db,actor)=>createDocument(db,storage,actor,{requestId:randomUUID(),kind:'sale',sourceId:made.created.id}));
    const mails=[]; setMailSender(async(m)=>{ mails.push(m); });
    try {
      const send=(input,company='backend-a',role)=>context(company,(db,actor)=>sendDocument(db,storage,role?{...actor,role}:actor,{action:'send',target:{kind:'document',id:saved.id},...input}));
      await assert.rejects(send({channel:'email',to:'no-es-correo'}),/Correo del destinatario/);
      await assert.rejects(send({channel:'email',to:'a@b.pe'},'backend-a','Técnico'),/rol/);
      await assert.rejects(send({channel:'email',to:'a@b.pe'},'backend-b'),/no encontrado/,'another company cannot send it');
      assert.deepEqual(await send({channel:'email',to:'Compras@Cliente.invalid',message:'Gracias por su compra.'}),{sent:true,channel:'email',recipient:'compras@cliente.invalid'});
      const mail=mails.at(-1);
      assert.equal(mail.to,'compras@cliente.invalid'); assert.equal(mail.replyTo,'ventas@example.invalid'); assert.equal(mail.fromName,'Backend A');
      assert.ok(mail.subject.includes(made.created.id)); assert.ok(mail.text.includes('Ferretería Norte') && mail.text.includes('Gracias por su compra.'));
      assert.equal(mail.attachments[0].contentType,'application/pdf'); assert.equal(Buffer.from(mail.attachments[0].content).subarray(0,5).toString(),'%PDF-');
      await assert.rejects(context('backend-a',(db)=>db.prepare('DELETE FROM document_delivery').run()),/delivery_history_immutable/);

      // WhatsApp: each company connects its own number; the token is verified, sealed and never returned.
      const previousKey=process.env.VEGA_SECRETS_KEY; process.env.VEGA_SECRETS_KEY=randomBytes(32).toString('hex');
      const calls=[], token='EAAG'+'x'.repeat(60);
      setWhatsAppTransport(async(path,init)=>{
        calls.push({path,init});
        if(init.token!==token) return {ok:false,status:401,body:{error:{message:'Invalid OAuth access token.'}}};
        if(path.endsWith('/media')) return {ok:true,status:200,body:{id:'media-1'}};
        if(path.endsWith('/messages')) return {ok:true,status:200,body:{messages:[{id:'wamid.1'}]}};
        return {ok:true,status:200,body:{display_phone_number:'+51 1 555 0101',verified_name:'Backend A'}};
      });
      try {
        await assert.rejects(send({channel:'whatsapp',to:'987654321'}),/Conecta el número/);
        await assert.rejects(context('backend-a',(db,actor)=>setWhatsApp(db,{...actor,role:'Vendedor'},{phoneId:'1234567890',token})),/administrador/);
        await assert.rejects(context('backend-a',(db,actor)=>setWhatsApp(db,actor,{phoneId:'1234567890',token:'EAAG'+'y'.repeat(60)})),/Invalid OAuth/);
        assert.deepEqual(await context('backend-a',(db,actor)=>setWhatsApp(db,actor,{phoneId:'1234567890',token,template:'envio_comprobante',language:'es'})),{connected:true,number:'+51 1 555 0101',name:'Backend A'});
        const stored=(await admin.query("SELECT whatsapp_token FROM vega.messaging_settings WHERE company_id='backend-a'")).rows[0].whatsapp_token;
        assert.ok(stored.startsWith('v1:') && !stored.includes(token),'the token is stored encrypted');
        const status=await context('backend-a',messagingStatus);
        assert.equal(JSON.stringify(status).includes(token),false); assert.equal(status.whatsapp.template,'envio_comprobante');
        assert.equal((await context('backend-a',(db,actor)=>messagingStatus(db,{...actor,role:'Vendedor'}))).whatsapp.phoneId,null);
        assert.equal((await snapshot('backend-a')).delivery.whatsapp,true); assert.equal((await snapshot('backend-b')).delivery.whatsapp,false);
        // Changing the template keeps the stored token.
        await context('backend-a',(db,actor)=>setWhatsApp(db,actor,{phoneId:'1234567890',template:'envio_comprobante',language:'es_PE'}));
        assert.deepEqual(await send({channel:'whatsapp',to:'987 654 321'}),{sent:true,channel:'whatsapp',recipient:'51987654321'});
        const upload=calls.find(c=>c.path==='1234567890/media'), message=calls.at(-1).init.json;
        assert.ok(upload.init.body instanceof FormData);
        assert.equal(message.to,'51987654321'); assert.equal(message.type,'template'); assert.equal(message.template.language.code,'es_PE');
        assert.equal(message.template.components[0].parameters[0].document.id,'media-1');
        assert.deepEqual(message.template.components[1].parameters.map(p=>p.text),['Ferretería Norte','Comprobante de venta '+made.created.id]);
        // The sealed token belongs to its company: copied to another one it does not open.
        await admin.query("INSERT INTO vega.messaging_settings(company_id,whatsapp_phone_id,whatsapp_token,updated_at,actor_id) VALUES ('backend-b','1234567890',$1,'now','owner')",[stored]);
        await assert.rejects(context('backend-b',(db,actor)=>setWhatsApp(db,actor,{phoneId:'1234567890'})),/token de WhatsApp guardado/);
        await admin.query("DELETE FROM vega.messaging_settings WHERE company_id='backend-b'");
        await context('backend-a',(db,actor)=>setWhatsApp(db,actor,{disconnect:true}));
        assert.equal((await context('backend-a',messagingStatus)).whatsapp,null);
        assert.equal((await admin.query("SELECT count(*)::int AS n FROM vega.document_delivery WHERE company_id='backend-a' AND target_kind='document'")).rows[0].n,2,'each successful send is logged');
      } finally { setWhatsAppTransport(null); if(previousKey===undefined) delete process.env.VEGA_SECRETS_KEY; else process.env.VEGA_SECRETS_KEY=previousKey; }
    } finally { setMailSender(null); }
  }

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
