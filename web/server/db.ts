import { AsyncLocalStorage } from 'node:async_hooks';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { AppError } from './core.ts';
import type { Actor, Database } from './core.ts';
import { withCompanyDatabase } from './postgres-database.ts';
if (existsSync('.env.local')) loadEnvFile('.env.local');
let connectionPool: pg.Pool | undefined;
export function pool() {
  if (!process.env.DATABASE_URL) throw new AppError('Falta configurar PostgreSQL (DATABASE_URL).',503);
  if(!connectionPool) {
    connectionPool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:8,connectionTimeoutMillis:5000,idleTimeoutMillis:30000});
    // PostgreSQL may drop idle connections (restart, crash recovery, network). The pool discards the
    // broken client and opens a new one on the next request; without this listener the error would
    // be unhandled and stop the whole server.
    connectionPool.on('error',(error)=>console.error('PostgreSQL cerró una conexión inactiva:',error.message));
  }
  return connectionPool;
}
export async function authService(action:string,data:Record<string,unknown>={}) {
  try {const result=await pool().query('SELECT vega.auth_service($1,$2::jsonb) AS result',[action,JSON.stringify(data)]);
  return result.rows[0].result as Record<string,unknown>;} catch(error) {
    const message=String(error);
    if(message.includes('setup_exists'))throw new AppError('El administrador ya está configurado.',409);
    if(message.includes('shared_account_password'))throw new AppError('Esta cuenta participa en varias empresas y debe cambiar su propia contraseña.',403);
    if(message.includes('access_denied'))throw new AppError('No tienes acceso activo a esta operación.',403);
    throw error;
  }
}
/** One sign-in attempt against a per-minute bucket; false once the bucket is over its maximum. */
export async function rateAllowed(kind:string,key:string,maximum:number) {
  const bucket=kind+':'+createHash('sha256').update(key).digest('hex');
  return (await pool().query('SELECT vega.auth_rate($1,$2) AS ok',[bucket,maximum])).rows[0].ok===true;
}
export function tokenHash(headers:Headers) {
  const token=headers.get('cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith('vega_session='))?.slice(13)||'';
  return /^[a-f0-9]{64}$/.test(token)?createHash('sha256').update(token).digest('hex'):'';
}
type CompanyOption={id:string;name:string};
const context=new AsyncLocalStorage<{db:Database;actor:Actor;company:string;companies:CompanyOption[]}>();
class ResponseFailure extends Error { response:Response; constructor(response:Response){super('Request failed');this.response=response;} }
/** Largest request body a tenant route accepts (evidence photos are the biggest, about 4.5 MB). */
const bodyLimit=5_000_000;
/**
 * Receives the whole body before the company transaction starts. The transaction holds the
 * company lock and one of the shared pool connections, so it must never wait on a slow client.
 */
export async function receivedRequest(request:Request,bodyDeadline=15_000):Promise<Request> {
  if(!request.body||request.method==='GET'||request.method==='HEAD') return request;
  if(Number(request.headers.get('content-length')||0)>bodyLimit) throw new AppError('Solicitud demasiado grande.',413);
  const reader=request.body.getReader(), chunks:Uint8Array[]=[]; let size=0, late=false;
  const timer=setTimeout(()=>{late=true;void reader.cancel().catch(()=>{});},bodyDeadline);
  try {
    for(;;) {
      const {done,value}=await reader.read();
      if(done) break;
      size+=value.length;
      if(size>bodyLimit) {void reader.cancel().catch(()=>{});throw new AppError('Solicitud demasiado grande.',413);}
      chunks.push(value);
    }
  } catch(error) {
    if(error instanceof AppError) throw error;
    throw new AppError(late?'La solicitud tardó demasiado en llegar.':'La solicitud se interrumpió.',408);
  } finally { clearTimeout(timer); }
  if(late) throw new AppError('La solicitud tardó demasiado en llegar.',408);
  return new Request(request.url,{method:request.method,headers:request.headers,body:Buffer.concat(chunks)});
}
/** PostgreSQL lock_not_available: another request of the company kept the lock past lock_timeout. */
const lockBusy=(error:unknown)=>typeof error==='object'&&error!==null&&'code' in error&&error.code==='55P03';
export function database() { const state=context.getStore(); if(!state) throw new Error('Operación fuera de una transacción empresarial.'); return state.db; }
export function requestActor() { const state=context.getStore(); if(!state) throw new AppError('Inicia sesión.',401); return state.actor; }
export function requestCompany() { const state=context.getStore(); if(!state) throw new AppError('Inicia sesión.',401); return state.company; }
export function requestCompanies() { const state=context.getStore(); if(!state) throw new AppError('Inicia sesión.',401); return state.companies; }
export function withRequest<T extends unknown[]>(handler:(request:Request,...args:T)=>Promise<Response>) {
  return async(request:Request,...args:T):Promise<Response>=>{
    try {
      if(existsSync('data/maintenance.lock')) throw new AppError('Hay un respaldo o restauración en curso. Reintenta en un momento.',503);
      const session=await authService('session',{token:tokenHash(request.headers)});
      if(typeof session.account!=='string'||typeof session.company!=='string') throw new AppError('La sesión terminó. Inicia sesión nuevamente.',401);
      const company=session.company;
      const companies=Array.isArray(session.companies)?session.companies.filter((item):item is CompanyOption=>typeof item==='object'&&item!==null&&typeof item.id==='string'&&typeof item.name==='string'):[];
      const received=await receivedRequest(request);
      return await withCompanyDatabase(pool(),session.account,company,(db,actor)=>context.run({db,actor,company,companies},async()=>{const response=await handler(received,...args);if(response.status>=400)throw new ResponseFailure(response);return response;}));
    } catch(error) {
      if(error instanceof ResponseFailure) return error.response;
      if(lockBusy(error)) return Response.json({error:'La empresa está terminando otra operación (por ejemplo, un envío a SUNAT). Reintenta en unos segundos.'},{status:409,headers:{'Cache-Control':'no-store'}});
      return Response.json({error:error instanceof AppError?error.message:'No se pudo completar la operación en PostgreSQL.'},{status:error instanceof AppError?error.status:503,headers:{'Cache-Control':'no-store'}});
    }
  };
}
