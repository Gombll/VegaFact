import {existsSync,mkdirSync,readFileSync,writeFileSync,copyFileSync,readdirSync,openSync,closeSync,unlinkSync,renameSync,lstatSync} from 'node:fs';
import {resolve,relative,join,dirname,sep} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createInterface} from 'node:readline/promises';
import {stdin,stdout} from 'node:process';
import pg from 'pg';
import {ensurePostgres,bin} from './postgres-local.mjs';
const config=await ensurePostgres();
const root=resolve('backups'),data=resolve('data/documents');mkdirSync(root,{recursive:true});
const env={...process.env,PGHOST:config.host,PGPORT:String(config.port),PGUSER:config.user,PGPASSWORD:config.password};
const digest=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
function files(dir){if(!existsSync(dir))return [];return readdirSync(dir,{withFileTypes:true}).flatMap(e=>{const p=join(dir,e.name);if(e.isSymbolicLink())throw new Error('No se respaldan enlaces simbólicos.');return e.isDirectory()?files(p):[p];});}
function command(tool,args){const r=spawnSync(join(bin,tool+'.exe'),args,{env,windowsHide:true,stdio:'inherit'});if(r.error||r.status!==0)throw r.error||new Error(tool+' falló.');}
async function snapshot(label='postgres'){
 const destination=join(root,label+'-'+new Date().toISOString().replaceAll(':','-'));mkdirSync(destination);
 command('pg_dump',['--format=custom','--no-owner','--file',join(destination,'database.dump'),config.database]);
 const manifest={version:1,engine:'postgresql',created:new Date().toISOString(),files:[]};
 for(const source of files(data)){const name='documents/'+relative(data,source).replaceAll('\\','/'),target=join(destination,name);mkdirSync(dirname(target),{recursive:true});copyFileSync(source,target);manifest.files.push({name,sha256:digest(target)});}
 manifest.files.push({name:'database.dump',sha256:digest(join(destination,'database.dump'))});
 writeFileSync(join(destination,'manifest.json'),JSON.stringify(manifest,null,2));console.log('Respaldo verificado: '+destination);return destination;
}
function verified(path){
 const folder=resolve(path);if(!folder.startsWith(root+sep))throw new Error('Elige un respaldo dentro de backups.');
 const manifest=JSON.parse(readFileSync(join(folder,'manifest.json'),'utf8'));
 if(manifest.engine!=='postgresql'||manifest.version!==1||!Array.isArray(manifest.files)||!manifest.files.some(f=>f.name==='database.dump'))throw new Error('Formato de respaldo inválido.');
 for(const file of manifest.files){const p=resolve(folder,file.name);if(!p.startsWith(folder+sep)||lstatSync(p).isSymbolicLink()||digest(p)!==file.sha256)throw new Error('Respaldo incompleto o alterado.');}
 return {folder,manifest};
}
let restore;
if(process.argv[2]==='restore'){
 const ui=createInterface({input:stdin,output:stdout});
 try{const available=readdirSync(root).filter(n=>existsSync(join(root,n,'manifest.json')));console.log(available.join('\n'));const answer=await ui.question('Nombre del respaldo PostgreSQL a restaurar: ');restore=verified(join(root,answer.trim()));if((await ui.question('Se conservará un respaldo previo. Escribe RESTAURAR para reemplazar los datos actuales: ')).trim()!=='RESTAURAR')process.exit(0);}finally{ui.close();}
}else if(process.argv[2]!=='create')throw new Error('Usa create o restore.');
const lock=resolve('data/maintenance.lock');let handle;
try{handle=openSync(lock,'wx');writeFileSync(handle,JSON.stringify({pid:process.pid,operation:restore?'restore':'backup'}));}catch{throw new Error('Otra operación de mantenimiento está activa.');}
const client=new pg.Client(config);let restoredDatabase=false,completed=false;
try{
 await client.connect();
 await client.query('SELECT pg_advisory_lock(76432111)');
 if(!restore)await snapshot();
 else{
  await snapshot('before-restore');
  const staged=resolve('data/restore-documents-'+Date.now());mkdirSync(staged);
  for(const file of restore.manifest.files.filter(f=>f.name.startsWith('documents/'))){const target=resolve(staged,file.name.slice(10));if(!target.startsWith(staged+sep))throw new Error('Ruta inválida.');mkdirSync(dirname(target),{recursive:true});copyFileSync(join(restore.folder,file.name),target);}
  command('pg_restore',['--clean','--if-exists','--no-owner','--single-transaction','--exit-on-error','--dbname',config.database,join(restore.folder,'database.dump')]);
  restoredDatabase=true;
  if(existsSync(data)){const previous=resolve('backups/documents-before-restore-'+Date.now());if(!previous.startsWith(root+sep)||!data.startsWith(resolve('data')+sep))throw new Error('Destino fuera del proyecto.');renameSync(data,previous);}
  renameSync(staged,data);
  await client.query('DELETE FROM vega.auth_session');
  console.log('Restauración PostgreSQL terminada. Inicia sesión nuevamente.');
 }
 completed=true;
}finally{await client.end();closeSync(handle);if(!restoredDatabase||completed)unlinkSync(lock);else console.error('La base se restauró pero falló la reposición de documentos. Se mantiene el bloqueo de mantenimiento; conserva el respaldo before-restore.');}
