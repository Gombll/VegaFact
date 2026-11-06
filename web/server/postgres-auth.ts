import { createHash,randomBytes,timingSafeEqual } from 'node:crypto';
import { AppError,text } from './core.ts';
import { authService,rateAllowed,tokenHash } from './db.ts';
import { clientAddress,cloudDeployment } from './deployment.ts';
import { passwordHash,passwordMatches } from './local-auth.ts';
/** In the cloud the first-run setup is reachable from the Internet until it completes, so it
 * also requires the VEGA_SETUP_TOKEN that only the operator holds in the server environment. */
export const setupTokenRequired = () => cloudDeployment();
function assertSetupToken(given:unknown) {
  if(!setupTokenRequired()) return;
  const expected=Buffer.from(process.env.VEGA_SETUP_TOKEN||'');
  if(expected.length<32) throw new AppError('Configura VEGA_SETUP_TOKEN (32 caracteres o más) en el servidor antes de la configuración inicial.',503);
  const provided=Buffer.from(typeof given==='string'?given:'');
  if(provided.length!==expected.length||!timingSafeEqual(provided,expected)) throw new AppError('Código de instalación incorrecto.',403);
}
export async function access(input:Record<string,unknown>,headers:Headers):Promise<string|null> {
  const token=tokenHash(headers);
  if(input.action==='logout') {await authService('logout',{token});return '';}
  if(input.action==='switch') {const result=await authService('switch',{token,company:text(input.company,'Empresa',100)});if(!result.ok) throw new AppError('Sin acceso a la empresa.',403);return null;}
  // Per-minute limits: per client address, per account (or session for password changes) and a
  // global ceiling, so one client cannot lock everybody else out.
  const target=input.action==='password'?token:typeof input.email==='string'?input.email.toLowerCase():'';
  const allowed=await rateAllowed('address',clientAddress(headers),20)
    && await rateAllowed(input.action==='password'?'session':'account',target||'none',8)
    && await rateAllowed('all','all',300);
  if(!allowed) throw new AppError('Demasiados intentos. Espera un minuto.',429);
  if(input.action==='password') {
    const current=await authService('password-hash',{token});
    if(!passwordMatches(input.currentPassword,typeof current.hash==='string'?current.hash:null)) throw new AppError('Tu contraseña actual no es correcta.',401);
    const result=await authService('password',{token,target:text(input.target,'Usuario',100),previousHash:current.hash,hash:passwordHash(input.password)});
    return result.self?'':null;
  }
  const email=text(input.email,'Correo',254).toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError('Correo inválido.');
  let account:unknown;
  if(input.action==='setup') {
    assertSetupToken(input.setupToken);
    account=(await authService('setup',{email,name:text(input.name,'Nombre',100),hash:passwordHash(input.password)})).account;
  }
  else if(input.action==='login') {
    const row=await authService('lookup',{email});
    if(!passwordMatches(input.password,typeof row.hash==='string'?row.hash:null)) throw new AppError('Correo o contraseña incorrectos.',401);
    account=row.account;
  } else throw new AppError('Operación de acceso inválida.');
  const raw=randomBytes(32).toString('hex');
  await authService('login',{account,token:createHash('sha256').update(raw).digest('hex')});
  return raw;
}
