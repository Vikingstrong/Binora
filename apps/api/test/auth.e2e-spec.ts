import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { AuthService } from '../src/auth/auth.service.js';
import { AuthRateLimitService } from '../src/auth/auth-rate-limit.service.js';
import { AuthSettings } from '../src/auth/auth.settings.js';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../src/database/prisma.service.js';
import { UnauthorizedException, HttpException } from '@nestjs/common';

const developerId = '11111111-1111-4111-8111-111111111111';
const otherCompany = '22222222-2222-4222-8222-222222222222';
const userId = '33333333-3333-4333-8333-333333333333';
const token = 't'.repeat(43);
const credentials = {
  email: 'member@example.test',
  password: 'Synthetic test password',
};
const member = {
  id: userId,
  email: credentials.email,
  role: 'MEMBER',
  developerId: null,
  viewBalance: 3,
};

describe('Authentication HTTP boundary', () => {
  let app: INestApplication;
  const auth = {
    register: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    authenticate: vi.fn(),
    assignAdmin: vi.fn(),
    company: vi.fn(),
    deleteAccount: vi.fn(),
    transferOwner: vi.fn(),
  };
  const consume = vi.fn();
  beforeEach(async () => {
    vi.resetAllMocks();
    auth.register.mockResolvedValue({ user: member, token });
    auth.login.mockResolvedValue({ user: member, token });
    auth.authenticate.mockImplementation(async (value) => {
      if (value !== token) throw new UnauthorizedException();
      return member;
    });
    auth.company.mockResolvedValue({
      id: developerId,
      name: 'Synthetic company',
    });
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AuthSettings)
      .useValue(
        new AuthSettings(
          new ConfigService({
            NODE_ENV: 'test',
            WEB_ORIGIN: 'http://localhost:3000',
          }),
        ),
      )
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(AuthService)
      .useValue(auth)
      .overrideProvider(AuthRateLimitService)
      .useValue({ consume })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterEach(async () => {
    await app.close();
  });
  const mutation = (path: string) =>
    request(app.getHttpServer())
      .post(`/auth/${path}`)
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1');
  const cookie = `binora_session=${token}`;
  it('registers with a private host-only cookie and an allowlisted response', async () => {
    const response = await mutation('register').send(credentials).expect(201);
    expect(response.body).toEqual(member);
    expect(response.headers['cache-control']).toBe('no-store');
    const value = response.headers['set-cookie'][0];
    expect(value).toContain('HttpOnly');
    expect(value).toContain('SameSite=Lax');
    expect(value).toContain('Path=/');
    expect(value).not.toContain('Domain=');
    expect(consume).toHaveBeenCalled();
    expect(response.body).not.toHaveProperty('token');
  });
  it('normalizes email on login and sends an existing session for rotation', async () => {
    await mutation('login')
      .set('Cookie', cookie)
      .send({ ...credentials, email: '  MEMBER@EXAMPLE.TEST ' })
      .expect(200);
    expect(auth.login).toHaveBeenCalledWith(credentials, token);
  });
  it.each(['register', 'login', 'logout'])(
    'rejects cross-origin or missing-origin %s before service calls',
    async (path) => {
      for (const origin of [
        undefined,
        'null',
        'https://attacker.example',
        'http://localhost:3000.attacker.example',
      ]) {
        const req = request(app.getHttpServer())
          .post(`/auth/${path}`)
          .set('X-Binora-Request', '1');
        if (origin) req.set('Origin', origin);
        await req.send(credentials).expect(403);
      }
      expect(auth.register).not.toHaveBeenCalled();
      expect(auth.login).not.toHaveBeenCalled();
      expect(auth.logout).not.toHaveBeenCalled();
    },
  );
  it('rejects simple form requests and missing custom headers', async () => {
    await request(app.getHttpServer())
      .post('/auth/login')
      .set('Origin', 'http://localhost:3000')
      .send(credentials)
      .expect(403);
    await mutation('login').type('form').send(credentials).expect(403);
  });
  it.each(['role', 'viewBalance', 'developerId'])(
    'rejects injected %s before registering',
    async (field) => {
      await mutation('register')
        .send({ ...credentials, [field]: 'OWNER' })
        .expect(400);
      expect(auth.register).not.toHaveBeenCalled();
    },
  );
  it('requires a session, ignores bearer tokens and rejects duplicate cookies', async () => {
    await request(app.getHttpServer()).get('/auth/me').expect(401);
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', `${cookie}; ${cookie}`)
      .expect(401);
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', cookie)
      .expect(200)
      .expect(member);
  });
  it('logs out idempotently and clears matching cookie attributes', async () => {
    const response = await mutation('logout')
      .set('Cookie', cookie)
      .send({})
      .expect(204);
    expect(auth.logout).toHaveBeenCalledWith(token);
    expect(response.headers['set-cookie'][0]).toContain('HttpOnly');
    await mutation('logout').send({}).expect(204);
  });
  it('denies Member and guest administrative actions', async () => {
    await request(app.getHttpServer())
      .get(`/auth/company/${developerId}`)
      .set('Cookie', cookie)
      .expect(403);
    await request(app.getHttpServer())
      .put(`/auth/admins/${userId}`)
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1')
      .set('Cookie', cookie)
      .send({ developerId })
      .expect(403);
    await request(app.getHttpServer())
      .get(`/auth/company/${developerId}`)
      .expect(401);
    expect(auth.assignAdmin).not.toHaveBeenCalled();
    expect(auth.company).not.toHaveBeenCalled();
  });
  it('allows Admin only its assigned company', async () => {
    auth.authenticate.mockResolvedValue({
      ...member,
      role: 'ADMIN',
      developerId,
    });
    await request(app.getHttpServer())
      .get(`/auth/company/${developerId}`)
      .set('Cookie', cookie)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/auth/company/${otherCompany}`)
      .set('Cookie', cookie)
      .expect(403);
    expect(auth.company).toHaveBeenCalledTimes(1);
  });
  it('allows only Owner to assign and revoke Admin', async () => {
    auth.authenticate.mockResolvedValue({ ...member, role: 'OWNER' });
    for (const assignment of [developerId, null]) {
      await request(app.getHttpServer())
        .put(`/auth/admins/${userId}`)
        .set('Origin', 'http://localhost:3000')
        .set('X-Binora-Request', '1')
        .set('Cookie', cookie)
        .send({ developerId: assignment })
        .expect(200);
      expect(auth.assignAdmin).toHaveBeenCalledWith(userId, userId, assignment);
    }
  });
  it('deletes only the signed-in account and clears its cookie', async () => {
    const response = await request(app.getHttpServer())
      .delete('/auth/account')
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1')
      .set('Cookie', cookie)
      .send({ password: '123456789' })
      .expect(204);
    expect(auth.deleteAccount).toHaveBeenCalledWith(userId, '123456789');
    expect(response.headers['set-cookie'][0]).toContain('HttpOnly');
  });
  it('rejects account deletion without a session, CSRF headers or with an injected target', async () => {
    await request(app.getHttpServer())
      .delete('/auth/account')
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1')
      .send({ password: '123456789' })
      .expect(401);
    await request(app.getHttpServer())
      .delete('/auth/account')
      .set('Cookie', cookie)
      .send({ password: '123456789' })
      .expect(403);
    await request(app.getHttpServer())
      .delete('/auth/account')
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1')
      .set('Cookie', cookie)
      .send({ password: '123456789', userId: otherCompany })
      .expect(400);
    expect(auth.deleteAccount).not.toHaveBeenCalled();
  });
  it('requires Owner for ownership transfer, with password and an explicit target', async () => {
    await mutation('owner/transfer')
      .set('Cookie', cookie)
      .send({ userId: otherCompany, password: '123456789' })
      .expect(403);
    auth.authenticate.mockResolvedValue({ ...member, role: 'OWNER' });
    const response = await mutation('owner/transfer')
      .set('Cookie', cookie)
      .send({ userId: otherCompany, password: '123456789' })
      .expect(204);
    expect(auth.transferOwner).toHaveBeenCalledWith(
      userId,
      otherCompany,
      '123456789',
    );
    expect(response.headers['set-cookie'][0]).toContain('HttpOnly');
  });
  it('returns safe errors and Retry-After when throttled', async () => {
    consume.mockRejectedValue(
      new HttpException('private infrastructure detail', 429),
    );
    const response = await mutation('login').send(credentials).expect(429);
    expect(response.headers['retry-after']).toBe('900');
    expect(response.body.error.code).toBe('TOO_MANY_ATTEMPTS');
    expect(response.text).not.toContain('private');
    expect(auth.login).not.toHaveBeenCalled();
  });
  it('uses generic login failures', async () => {
    auth.login.mockRejectedValue(
      new UnauthorizedException('private passwordHash'),
    );
    const response = await mutation('login').send(credentials).expect(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
    expect(response.text).not.toContain('passwordHash');
  });
});

describe('Production auth settings', () => {
  it('requires HTTPS and uses __Host- cookies', () => {
    const config = new ConfigService({
      NODE_ENV: 'production',
      WEB_ORIGIN: 'https://binora.example',
    });
    const settings = new AuthSettings(config);
    expect(settings.cookieName).toBe('__Host-binora_session');
    expect(settings.cookieOptions).toMatchObject({
      secure: true,
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
    });
    expect(
      () =>
        new AuthSettings(
          new ConfigService({ NODE_ENV: 'production', WEB_ORIGIN: '' }),
        ),
    ).toThrow();
    expect(
      () =>
        new AuthSettings(
          new ConfigService({
            NODE_ENV: 'production',
            WEB_ORIGIN: 'http://binora.example',
          }),
        ),
    ).toThrow();
  });
});
