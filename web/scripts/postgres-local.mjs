import {existsSync,mkdirSync,readFileSync,writeFileSync,unlinkSync,openSync,closeSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import pg from 'pg';
export const bin=process.env.PG_BIN || 'C:/Program Files/PostgreSQL/18/bin';
export function localConfig(){return JSON.parse(readFileSync('data/postgres-local.json','utf8'));}
export async function ensurePostgres(){
 mkdirSync('data',{recursive:true});
 const file='data/postgres-local.json',cluster=resolve('data/postgres');
 if(!existsSync(file)) writeFileSync(file,JSON.stringify({host:'127.0.0.1',port:55440,user:'vegafact_admin',password:randomBytes(32).toString('hex'),database:'vegafact',runtimeUser:'vegafact_app',runtimePassword:randomBytes(32).toString('hex')}),{mode:0o600});
 const c=localConfig();
 if(!existsSync(join(cluster,'PG_VERSION'))){
  mkdirSync(cluster,{recursive:true});
  const passwordFile=resolve('data/init-password.tmp');writeFileSync(passwordFile,c.password,{mode:0o600});
  try {const r=spawnSync(join(bin,'initdb.exe'),['-D',cluster,'-U',c.user,'--auth=scram-sha-256','--encoding=UTF8','--locale=C','--pwfile',passwordFile],{windowsHide:true,stdio:'inherit'});if(r.error||r.status!==0)throw r.error||new Error('No se pudo inicializar PostgreSQL.');}
  finally{unlinkSync(passwordFile);}
 }
 async function connect(){const client=new pg.Client({...c,database:'postgres',connectionTimeoutMillis:1500});try{await client.connect();return client;}catch(e){await client.end();throw e;}}
 let client;
 try{client=await connect();}catch{
  const log=openSync('data/postgres.log','a');
  const child=spawn(join(bin,'postgres.exe'),['-D',cluster,'-p',String(c.port),'-h',c.host],{windowsHide:true,detached:true,stdio:['ignore',log,log]});
  child.on('error',()=>{});child.unref();closeSync(log);
  for(let i=0;i<30;i++){await new Promise(r=>setTimeout(r,500));try{client=await connect();break;}catch{/* Wait for startup. */}}
  if(!client)throw new Error('PostgreSQL no inició; revisa data/postgres.log.');
 }
 try{
  if(!(await client.query('SELECT 1 FROM pg_roles WHERE rolname=$1',[c.runtimeUser])).rowCount) await client.query(`CREATE ROLE ${c.runtimeUser} LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${c.runtimePassword}'`);
  if(!(await client.query('SELECT 1 FROM pg_database WHERE datname=$1',[c.database])).rowCount) await client.query(`CREATE DATABASE ${c.database}`);
 }finally{await client.end();}
 if(!existsSync('.env.local')||!readFileSync('.env.local','utf8').includes('DATABASE_URL=')){
  writeFileSync('.env.local',`DATABASE_URL=postgresql://${c.runtimeUser}:${c.runtimePassword}@${c.host}:${c.port}/${c.database}\nNEXT_PUBLIC_VEGA_LOCAL=1\n`,{flag:'a',mode:0o600});
 }
 return c;
}
