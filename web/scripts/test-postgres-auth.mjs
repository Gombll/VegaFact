import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import pg from 'pg';
const database=process.env.VEGA_PG_TEST_DATABASE;
if(!/^vegafact_test_[a-f0-9]{32}$/.test(database||''))throw new Error('Only a disposable test database is allowed.');
const admin=new pg.Client({database});await admin.connect();
const role='auth_test_'+randomUUID().replaceAll('-',''),password=randomUUID().replaceAll('-','');
let runtime;
try{
 await admin.query('TRUNCATE vega.company_registry,vega.account CASCADE');
 await admin.query(`CREATE ROLE ${role} LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${password}'; GRANT USAGE ON SCHEMA vega TO ${role}; GRANT EXECUTE ON FUNCTION vega.auth_service(text,jsonb),vega.auth_rate(text,integer),vega.password_reset_service(text,jsonb),vega.create_company(jsonb),vega.platform_service(text,jsonb),vega.platform_invitation(text,jsonb),vega.platform_apifact(text,jsonb) TO ${role}`);
 process.env.DATABASE_URL=`postgresql://${role}:${password}@${process.env.PGHOST}:${process.env.PGPORT}/${database}`;
 const {access}=await import('../server/postgres-auth.ts');
 const {createCompany}=await import('../server/companies.ts');
 const {platformService,invitation,renewInvitation}=await import('../server/platform.ts');
 const {provisionIssuer,apiFactConfigured}=await import('../server/apifact.ts');
 const {pool,authService,tokenHash}=await import('../server/db.ts');runtime=pool();
 assert.equal((await authService('status')).setupNeeded,true);
 const original='Prueba-segura-12345',updated='Nueva-prueba-54321';
 // In the cloud the public first-run setup also needs the operator's installation code.
 Object.assign(process.env,{VEGA_DEPLOYMENT:'cloud'});
 const claim={action:'setup',name:'Intruso',email:'intruder@example.invalid',password:'Intruso-seguro-123'};
 await assert.rejects(access(claim,new Headers()),/VEGA_SETUP_TOKEN/);
 process.env.VEGA_SETUP_TOKEN='c'.repeat(40);
 await assert.rejects(access({...claim,setupToken:'d'.repeat(40)},new Headers()),/Código de instalación incorrecto/);
 await assert.rejects(access({...claim,setupToken:'c'.repeat(39)},new Headers()),/Código de instalación incorrecto/);
 assert.equal((await authService('status')).setupNeeded,true);
 delete process.env.VEGA_DEPLOYMENT; delete process.env.VEGA_SETUP_TOKEN;
 const token=await access({action:'setup',name:'Owner',email:'owner@example.invalid',password:original},new Headers());
 assert.equal((await authService('status')).setupNeeded,false);
 const headers=new Headers({cookie:'vega_session='+token});
 const session=await authService('session',{token:tokenHash(headers)});assert.ok(session.account);assert.ok(session.company);
 const originalCompany=session.company;
 assert.deepEqual(await platformService('status',headers),{owner:true});
 const input={name:'Empresa de prueba B',ruc:'20100070970',legalName:'Emisor de prueba B',tradeName:'',address:'Dirección ficticia 123',ubigeo:'150101',department:'Lima',province:'Lima',district:'Lima',establishmentCode:'0000',adminName:'Cliente',adminEmail:'client@example.invalid'};
 await assert.rejects(createCompany({...input,adminEmail:'owner@example.invalid'},headers,'http://127.0.0.1:3000'),/correo del administrador del cliente/);
 const created=await createCompany(input,headers,'http://127.0.0.1:3000');assert.ok(created.id);assert.notEqual(created.id,originalCompany);
 assert.equal(created.invitationRequired,true);assert.ok(created.invitationUrl);
 const selected=await authService('session',{token:tokenHash(headers)});
 assert.equal(selected.company,originalCompany);assert.equal(selected.companies.length,1);
 assert.equal((await platformService('list',headers)).length,2);
 assert.equal((await admin.query('SELECT legal_name,ubigeo,apifact_issuer_id FROM vega.fiscal_profile WHERE company_id=$1',[created.id])).rows[0].legal_name,input.legalName);
 assert.equal((await admin.query('SELECT apifact_issuer_id FROM vega.fiscal_profile WHERE company_id=$1',[created.id])).rows[0].apifact_issuer_id,null);
 const issuerId=randomUUID(),issuerKey='test-issuer-key-'+randomUUID();
 const recoveredIssuerId=randomUUID(),recoveredIssuerKey='recovered-issuer-key-'+randomUUID();
 const recoveryCompany=await createCompany({...input,name:'Empresa para recuperar emisor',ruc:'20600000005',legalName:'Emisor de recuperación',adminEmail:'recovery@example.invalid'},headers,'http://127.0.0.1:3000');
 let apiCalls=0;
 const mock=createServer(async(req,res)=>{
  apiCalls++;
  assert.equal(req.headers['x-api-key'],'test-admin-key-with-at-least-32-chars');
  if(req.method==='POST'&&req.url==='/v1/admin/issuers'){
   let body='';for await(const chunk of req)body+=chunk;
   const issuer=JSON.parse(body);assert.equal(issuer.ruc,'20100070970');assert.equal(issuer.legalName,'Emisor de prueba B');
   res.writeHead(201,{'content-type':'application/json'});res.end(JSON.stringify({id:issuerId,ruc:issuer.ruc,apiKey:issuerKey}));return;
  }
  const match=req.url.match(/^\/v1\/admin\/issuers\/([a-f0-9-]{36})$/i);
  if(req.method==='GET'&&match){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({id:match[1],ruc:match[1]===recoveredIssuerId?'20600000005':'20100070970'}));return;}
  if(req.method==='POST'&&req.url===`/v1/admin/issuers/${recoveredIssuerId}/api-key`){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({issuerId:recoveredIssuerId,apiKey:recoveredIssuerKey}));return;}
  res.writeHead(404,{'content-type':'application/json'});res.end(JSON.stringify({error:'not found'}));
 });
 await new Promise(resolve=>mock.listen(0,'127.0.0.1',resolve));
 try {
  process.env.APIFACT_BASE_URL=`http://127.0.0.1:${mock.address().port}`;
  process.env.APIFACT_ADMIN_KEY='test-admin-key-with-at-least-32-chars';
  process.env.APIFACT_ENCRYPTION_KEY='a'.repeat(64);
  assert.equal(apiFactConfigured(),true);
  const linked=await provisionIssuer(headers,created.id,'create');
  assert.equal(linked.issuerId,issuerId);assert.equal(linked.productionEnabled,false);
  assert.equal(apiCalls,1);
  assert.equal((await admin.query('SELECT apifact_issuer_id FROM vega.fiscal_profile WHERE company_id=$1',[created.id])).rows[0].apifact_issuer_id,issuerId);
  const encrypted=(await admin.query('SELECT encrypted_key FROM vega.apifact_connection WHERE company_id=$1',[created.id])).rows[0].encrypted_key;
  assert.match(encrypted,/^v1:[a-f0-9]+:[a-f0-9]+:[a-f0-9]+$/);
  assert.ok(!encrypted.includes(issuerKey));
  const badRucIssuerId=randomUUID();
  await assert.rejects(provisionIssuer(headers,recoveryCompany.id,'recover',badRucIssuerId),/RUC del emisor no coincide/);
  assert.equal(apiCalls,2,'un RUC distinto debe detener el flujo antes de rotar su clave');
  const recovered=await provisionIssuer(headers,recoveryCompany.id,'recover',recoveredIssuerId);
  assert.equal(recovered.issuerId,recoveredIssuerId);assert.equal(recovered.productionEnabled,false);
  assert.equal(apiCalls,4);
  const recoveredEncrypted=(await admin.query('SELECT encrypted_key FROM vega.apifact_connection WHERE company_id=$1',[recoveryCompany.id])).rows[0].encrypted_key;
  assert.ok(!recoveredEncrypted.includes(recoveredIssuerKey));
  await assert.rejects(provisionIssuer(headers,created.id,'create'),/ya tiene un emisor vinculado/);
  process.env.APIFACT_ENCRYPTION_KEY='invalid';
  assert.equal(apiFactConfigured(),false);
  process.env.APIFACT_ENCRYPTION_KEY='a'.repeat(64);
  assert.equal(apiCalls,4);
 } finally {await new Promise(resolve=>mock.close(resolve));}
 const invitationToken=new URL(created.invitationUrl).searchParams.get('token');
 assert.deepEqual(await invitation('inspect',invitationToken),{company:input.name,email:input.adminEmail});
 const renewed=await renewInvitation(created.id,headers,'http://127.0.0.1:3000');
 await assert.rejects(invitation('inspect',invitationToken),/venció o ya fue utilizada/);
 const renewedToken=new URL(renewed.invitationUrl).searchParams.get('token');
 await invitation('accept',renewedToken,'Contraseña-cliente-123');
 await assert.rejects(invitation('accept',invitationToken,'Contraseña-cliente-123'),/venció o ya fue utilizada/);
 await assert.rejects(renewInvitation(created.id,headers,'http://127.0.0.1:3000'),/cuenta ya está activa/);
 const clientToken=await access({action:'login',email:input.adminEmail,password:'Contraseña-cliente-123'},new Headers());
 const clientHeaders=new Headers({cookie:'vega_session='+clientToken});
 assert.equal((await authService('session',{token:tokenHash(clientHeaders)})).company,created.id);
 assert.deepEqual(await platformService('status',clientHeaders),{owner:false});
 await assert.rejects(platformService('list',clientHeaders),/exclusiva del propietario/);
 await assert.rejects(provisionIssuer(clientHeaders,originalCompany,'create'),/exclusiva del propietario/);
 await assert.rejects(createCompany(input,clientHeaders,'http://127.0.0.1:3000'),/Solo el propietario/);
 await assert.rejects(access({action:'switch',company:created.id},headers),/access_denied|acceso/i);
 await assert.rejects(createCompany(input,headers,'http://127.0.0.1:3000'),/Ya existe una empresa con ese RUC/);
 await assert.rejects(createCompany({...input,ruc:'20100070971'},headers,'http://127.0.0.1:3000'),/RUC no es válido/);
 await admin.query("INSERT INTO vega.app_user(company_id,id,name,email,role) VALUES($1,'seller','Seller','seller@example.invalid','Administrador')",[originalCompany]);
 const seller=(await admin.query("SELECT id FROM vega.account WHERE email='seller@example.invalid'")).rows[0].id;
 const sellerToken='a'.repeat(64),sellerHash=(await import('node:crypto')).createHash('sha256').update(sellerToken).digest('hex');
 await admin.query('INSERT INTO vega.auth_session(token_hash,account_id,company_id,expires_at) VALUES($1,$2,$3,now()+interval \'1 hour\')',[sellerHash,seller,originalCompany]);
 const assigned=await access({action:'password',target:'seller',currentPassword:original,password:'Vendedor-prueba-123'},headers);
 assert.equal(assigned,null);
 assert.deepEqual(await authService('session',{token:sellerHash}),{});
 assert.ok((await authService('session',{token:tokenHash(headers)})).account);
 const sellerLogin=await access({action:'login',email:'seller@example.invalid',password:'Vendedor-prueba-123'},new Headers());
 assert.ok(sellerLogin);
 const sellerHeaders=new Headers({cookie:'vega_session='+sellerLogin});
 // Another Administrador of the owner's company cannot take over the platform owner account.
 await assert.rejects(access({action:'password',target:'owner',currentPassword:'Vendedor-prueba-123',password:'Toma-de-control-123'},sellerHeaders),/acceso/);
 // A password a tenant administrator assigns is not proof of owning the email: onboarding a
 // company for that email still needs the invitation, and the new membership waits for it.
 await admin.query("INSERT INTO vega.app_user(company_id,id,name,email,role) VALUES($1,'future','Futuro','future@example.invalid','Vendedor')",[originalCompany]);
 assert.equal(await access({action:'password',target:'future',currentPassword:'Vendedor-prueba-123',password:'Asignada-por-otro-123'},sellerHeaders),null);
 const pending=await createCompany({...input,name:'Empresa por invitar',ruc:'20100066603',adminEmail:'future@example.invalid'},headers,'http://127.0.0.1:3000');
 assert.equal(pending.invitationRequired,true);assert.ok(pending.invitationUrl);
 const presetToken=await access({action:'login',email:'future@example.invalid',password:'Asignada-por-otro-123'},new Headers());
 const presetHeaders=new Headers({cookie:'vega_session='+presetToken});
 assert.equal((await authService('session',{token:tokenHash(presetHeaders)})).companies.length,1);
 await assert.rejects(access({action:'switch',company:pending.id},presetHeaders),/acceso/i);
 assert.equal((await platformService('list',headers)).find(c=>c.id===pending.id).credentialConfigured,false);
 const renewedPending=await renewInvitation(pending.id,headers,'http://127.0.0.1:3000');
 await invitation('accept',new URL(renewedPending.invitationUrl).searchParams.get('token'),'Elegida-por-titular-123');
 assert.deepEqual(await authService('session',{token:tokenHash(presetHeaders)}),{});
 await assert.rejects(access({action:'login',email:'future@example.invalid',password:'Asignada-por-otro-123'},new Headers()),/incorrectos/);
 const holderHeaders=new Headers({cookie:'vega_session='+await access({action:'login',email:'future@example.invalid',password:'Elegida-por-titular-123'},new Headers())});
 await access({action:'switch',company:pending.id},holderHeaders);
 assert.equal((await authService('session',{token:tokenHash(holderHeaders)})).company,pending.id);
 assert.equal((await platformService('list',headers)).find(c=>c.id===pending.id).credentialConfigured,true);
 // The RUC binds the ApiFact issuer: tenants cannot change it, and nobody can once it is linked.
 const futureAccount=(await admin.query("SELECT id FROM vega.account WHERE email='future@example.invalid'")).rows[0].id;
 const ownerAccount=(await authService('session',{token:tokenHash(headers)})).account;
 const changeRuc=async(company,account,ruc)=>{
  await admin.query('BEGIN');
  try{await admin.query("SELECT set_config('vega.account_id',$1,true)",[account]);await admin.query("UPDATE vega.company_settings SET ruc=$2 WHERE company_id=$1 AND id='main'",[company,ruc]);await admin.query('COMMIT');}
  catch(error){await admin.query('ROLLBACK');throw error;}
 };
 await assert.rejects(changeRuc(pending.id,futureAccount,'20601030013'),/company_ruc_platform_managed/);
 await changeRuc(pending.id,ownerAccount,'20601030013');
 assert.equal((await admin.query('SELECT ruc FROM vega.company_registry WHERE id=$1',[pending.id])).rows[0].ruc,'20601030013');
 await assert.rejects(changeRuc(created.id,ownerAccount,'20601030021'),/company_ruc_locked/);
 await assert.rejects(createCompany({...input,ruc:'20100070971'},new Headers({cookie:'vega_session='+sellerToken}),'http://127.0.0.1:3000'),/RUC no es válido/);
 await assert.rejects(createCompany({...input,ruc:'20100070970'},new Headers({cookie:'vega_session='+sellerToken}),'http://127.0.0.1:3000'),/Solo el propietario/);
 await assert.rejects(access({action:'login',email:'owner@example.invalid',password:'incorrecta'},new Headers()),/incorrectos/);
 const login=await access({action:'login',email:'owner@example.invalid',password:original},new Headers());assert.ok(login);
 await assert.rejects(access({action:'switch',company:'not-authorized'},headers));
 const changed=await access({action:'password',target:'owner',currentPassword:original,password:updated},headers);assert.equal(changed,'');
 assert.deepEqual(await authService('session',{token:tokenHash(headers)}),{});
 const next=await access({action:'login',email:'owner@example.invalid',password:updated},new Headers());assert.ok(next);
 const nextHeaders=new Headers({cookie:'vega_session='+next});await access({action:'logout'},nextHeaders);
 assert.deepEqual(await authService('session',{token:tokenHash(nextHeaders)}),{});
 // Rate limits per address and per account: one client or one account cannot lock out the rest.
 Object.assign(process.env,{VEGA_DEPLOYMENT:'cloud',VEGA_TRUST_PROXY:'1'});
 const from=(ip)=>new Headers({'x-forwarded-for':'203.0.113.9, '+ip});
 for(let i=0;i<8;i++) await assert.rejects(access({action:'login',email:'victim@example.invalid',password:'x'},from('198.51.100.'+i)),/incorrectos/);
 await assert.rejects(access({action:'login',email:'victim@example.invalid',password:'x'},from('198.51.100.99')),/Demasiados intentos/);
 assert.ok(await access({action:'login',email:'owner@example.invalid',password:updated},from('198.51.100.50')));
 for(let i=0;i<20;i++) await access({action:'login',email:'other'+i+'@example.invalid',password:'x'},from('192.0.2.7')).catch(()=>{});
 await assert.rejects(access({action:'login',email:'owner@example.invalid',password:updated},from('192.0.2.7')),/Demasiados intentos/);
 assert.ok(await access({action:'login',email:'owner@example.invalid',password:updated},from('192.0.2.8')));
 // The client-supplied part of X-Forwarded-For is ignored: only the proxy's last entry counts.
 assert.ok(await access({action:'login',email:'owner@example.invalid',password:updated},new Headers({'x-forwarded-for':'192.0.2.7, 192.0.2.9'})));
 // Password recovery by email: same answer for unknown addresses, one-time links, sessions revoked.
 await admin.query('DELETE FROM vega.auth_attempt'); // a new minute for the rate limits above
 const {requestPasswordReset,completePasswordReset}=await import('../server/password-reset.ts');
 const {setMailSender}=await import('../server/mail.ts');
 await assert.rejects(requestPasswordReset({email:'owner@example.invalid'},from('198.18.0.1'),'https://vegafact.example'),/no está disponible/);
 const mails=[];setMailSender(async(m)=>{mails.push(m);});
 assert.deepEqual(await requestPasswordReset({email:'nobody@example.invalid'},from('198.18.0.1'),'https://vegafact.example'),{ok:true});
 const liveSession=await access({action:'login',email:'owner@example.invalid',password:updated},from('198.18.0.2'));
 assert.deepEqual(await requestPasswordReset({email:'OWNER@example.invalid'},from('198.18.0.1'),'https://vegafact.example'),{ok:true});
 await new Promise(r=>setTimeout(r,50));
 assert.equal(mails.length,1); assert.equal(mails[0].to,'owner@example.invalid');
 const link=mails[0].text.match(/https:\/\/vegafact\.example\/\?reset=([a-f0-9]{64})/); assert.ok(link,'reset link in the mail');
 await assert.rejects(completePasswordReset({token:'0'.repeat(64),password:'Recuperada-segura-123'},from('198.18.0.3')),/no es válido/);
 await assert.rejects(completePasswordReset({token:link[1],password:'corta'},from('198.18.0.3')),/12 a 128/);
 assert.deepEqual(await completePasswordReset({token:link[1],password:'Recuperada-segura-123'},from('198.18.0.3')),{ok:true});
 await assert.rejects(completePasswordReset({token:link[1],password:'Otra-clave-segura-123'},from('198.18.0.3')),/ya se usó/);
 assert.deepEqual(await authService('session',{token:tokenHash(new Headers({cookie:'vega_session='+liveSession}))}),{});
 await assert.rejects(access({action:'login',email:'owner@example.invalid',password:updated},from('198.18.0.4')),/incorrectos/);
 assert.ok(await access({action:'login',email:'owner@example.invalid',password:'Recuperada-segura-123'},from('198.18.0.5')));
 // Three links per account and hour; further requests answer the same but send nothing.
 await admin.query('DELETE FROM vega.auth_attempt');
 for(let i=0;i<3;i++) await requestPasswordReset({email:'owner@example.invalid'},from('198.18.1.'+i),'https://vegafact.example').catch(()=>{});
 await new Promise(r=>setTimeout(r,50)); assert.equal(mails.length,3); setMailSender(null);
 const {sessionCookie}=await import('../server/local-auth.ts');assert.match(sessionCookie('abc'),/; Secure$/);
 delete process.env.VEGA_DEPLOYMENT; delete process.env.VEGA_TRUST_PROXY; assert.doesNotMatch(sessionCookie('abc'),/Secure/);
 await assert.rejects(runtime.query('SELECT * FROM vega.auth_credential'),/permission denied/);
 await assert.rejects(runtime.query('SELECT * FROM vega.platform_owner'),/permission denied/);
 await assert.rejects(runtime.query('SELECT * FROM vega.apifact_connection'),/permission denied/);
 console.log('PASS: PostgreSQL platform owner, client onboarding, invitation, tenant isolation, session revocation and secret protection.');
}finally{if(runtime)await runtime.end();await admin.query(`DROP OWNED BY ${role}; DROP ROLE IF EXISTS ${role}`);await admin.end();}
