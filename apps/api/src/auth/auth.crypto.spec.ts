import {
  hashPassword,
  verifyPassword,
  newSessionToken,
  digest,
} from './auth.crypto.js';
import { CredentialsPipe } from './auth.dto.js';

describe('Credential storage and validation', () => {
  it('uses independent salts, verifies passwords and rejects malformed hashes', async () => {
    const password = '  Synthetic phrase 1234  ';
    const first = await hashPassword(password);
    expect(first).not.toContain(password);
    expect(await hashPassword(password)).not.toBe(first);
    expect(await verifyPassword(password, first)).toBe(true);
    expect(await verifyPassword(password.trim(), first)).toBe(false);
    expect(await verifyPassword('incorrect phrase', first)).toBe(false);
    expect(await verifyPassword(password, 'malformed')).toBe(false);
    expect(await verifyPassword(password)).toBe(false);
    const token = newSessionToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(digest(token)).toHaveLength(64);
    expect(newSessionToken()).not.toBe(token);
  });
  it('normalizes only email', () => {
    const input = {
      email: '  User@Example.COM ',
      password: '  a long phrase  ',
    };
    expect(new CredentialsPipe().transform(input)).toEqual({
      email: 'user@example.com',
      password: input.password,
    });
  });
  it('accepts exactly nine characters and rejects eight', () => {
    expect(
      new CredentialsPipe().transform({
        email: 'nine@example.test',
        password: '123456789',
      }).password,
    ).toBe('123456789');
    expect(() =>
      new CredentialsPipe().transform({
        email: 'nine@example.test',
        password: '12345678',
      }),
    ).toThrow();
  });
  it.each([
    null,
    [],
    {},
    { email: 'bad', password: 'long password phrase' },
    { email: 'a@example.com', password: '12345678' },
    { email: 'a@example.com', password: 'x'.repeat(129) },
    { email: 'a@example.com', password: 'long password phrase', role: 'OWNER' },
    {
      email: 'a@example.com',
      password: 'long password phrase',
      viewBalance: 999,
    },
  ])('rejects invalid or additional credentials: %j', (body) => {
    expect(() => new CredentialsPipe().transform(body)).toThrow();
  });
});
