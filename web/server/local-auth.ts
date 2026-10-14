import { pbkdf2Sync, randomBytes, timingSafeEqual } from 'node:crypto';
import { AppError } from './core.ts';
import { cloudDeployment } from './deployment.ts';

const lifetime = 12 * 60 * 60 * 1000;
// Over HTTPS in the cloud the cookie is also Secure, so it never travels over plain HTTP.
export const sessionCookie = (token: string) => `vega_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${token ? lifetime / 1000 : 0}${cloudDeployment() ? '; Secure' : ''}`;
export function passwordHash(value: unknown) {
  if (typeof value !== 'string' || value.length < 12 || value.length > 128) throw new AppError('Usa una contraseña de 12 a 128 caracteres.');
  const salt = randomBytes(16).toString('hex');
  return 'v1$' + salt + '$' + pbkdf2Sync(value, salt, 600000, 32, 'sha256').toString('hex');
}
export function passwordMatches(value: unknown, stored: string | null) {
  if (typeof value !== 'string' || value.length > 128) return false;
  const parts = (stored || 'v1$00000000000000000000000000000000$' + '0'.repeat(64)).split('$');
  if (parts.length !== 3 || parts[0] !== 'v1' || !/^[a-f0-9]{32}$/.test(parts[1]) || !/^[a-f0-9]{64}$/.test(parts[2])) return false;
  const actual = pbkdf2Sync(value, parts[1], 600000, 32, 'sha256');
  return timingSafeEqual(actual, Buffer.from(parts[2], 'hex')) && !!stored;
}
