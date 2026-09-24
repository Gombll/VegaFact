import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { resolve, dirname, sep } from 'node:path';
import type { Storage } from './documents.ts';
import { requestCompany } from './db.ts';
export function documentStorage(company=requestCompany()):Storage {
  if(!/^[a-zA-Z0-9-]+$/.test(company)) throw new Error('Empresa inválida.');
  const root=resolve(process.env.VEGA_DOCUMENTS_PATH||'data/documents',company);
  const path=(key:string)=>{ const target=resolve(root,key); if(!target.startsWith(root+sep)||key.includes('\\')) throw new Error('Ruta inválida.'); return target; };
  return {
    async put(key,value) { const target=path(key); await mkdir(dirname(target),{recursive:true}); await writeFile(target,value); },
    async get(key) { try { const bytes=await readFile(path(key)); return {async arrayBuffer(){return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;}}; } catch(e) {if((e as NodeJS.ErrnoException).code==='ENOENT') return null; throw e;} },
    async delete(key) { try {await unlink(path(key));} catch(e) {if((e as NodeJS.ErrnoException).code!=='ENOENT') throw e;} },
  };
}
