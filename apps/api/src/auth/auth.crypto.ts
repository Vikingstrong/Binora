import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const parameters = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const prefix = 'scrypt$32768$8$3';
const dummy = `${prefix}$${'00'.repeat(16)}$${'00'.repeat(64)}`;
let pending = 0;

async function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, parameters, (error, result) => {
      if (error) reject(error);
      else resolve(result);
    });
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${prefix}$${salt.toString('hex')}$${(await derive(password, salt)).toString('hex')}`;
}

export async function verifyPassword(password: string, hash?: string) {
  const valid =
    typeof hash === 'string' &&
    /^scrypt\$32768\$8\$3\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(hash);
  const parts = (valid ? hash! : dummy).split('$');
  const actual = await derive(password, Buffer.from(parts[4], 'hex'));
  return timingSafeEqual(actual, Buffer.from(parts[5], 'hex')) && valid;
}

// Bound queued KDF work as well as the database-backed request limits.
export async function withPasswordSlot<T>(work: () => Promise<T>): Promise<T> {
  if (pending >= 16) throw new Error('PASSWORD_CAPACITY');
  pending++;
  try {
    return await work();
  } finally {
    pending--;
  }
}
export const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex');
export const newSessionToken = () => randomBytes(32).toString('base64url');
