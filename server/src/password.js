import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const params = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const prefix = 'scrypt-v1';
export const validPassword = value => typeof value === 'string' && value.length >= 12 && value.length <= 128 && Buffer.byteLength(value) <= 512;

export async function hashPassword(password) {
  if (!validPassword(password)) throw Error('Contraseña inválida.');
  const salt = randomBytes(16);
  const key = await derive(password, salt, 64, params);
  return [prefix, salt.toString('hex'), key.toString('hex')].join('$');
}

// Se calcula incluso para un usuario inexistente para reducir diferencias de tiempo.
export const dummyHash = [prefix, '00'.repeat(16), '00'.repeat(64)].join('$');

export async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || password.length > 128 || Buffer.byteLength(password) > 512) return false;
  const [version, salt, key, extra] = String(stored).split('$');
  if (version !== prefix || extra !== undefined || !/^[0-9a-f]{32}$/.test(salt) || !/^[0-9a-f]{128}$/.test(key)) return false;
  const actual = await derive(password, Buffer.from(salt, 'hex'), 64, params);
  return timingSafeEqual(actual, Buffer.from(key, 'hex'));
}
