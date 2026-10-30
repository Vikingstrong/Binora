import {
  Injectable,
  Inject,
  UnauthorizedException,
  ConflictException,
  ServiceUnavailableException,
  ForbiddenException,
  NotFoundException,
  HttpException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { AuthSettings } from './auth.settings.js';
import {
  digest,
  hashPassword,
  newSessionToken,
  verifyPassword,
  withPasswordSlot,
} from './auth.crypto.js';
import type { CredentialsDto, CurrentUserDto } from './auth.dto.js';

export const userSelect = {
  id: true,
  email: true,
  role: true,
  developerId: true,
  viewBalance: true,
} as const;
const duplicate = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

@Injectable()
export class AuthService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(AuthSettings) private readonly settings: AuthSettings,
  ) {}
  private session(userId: string, token: string) {
    return {
      userId,
      tokenHash: digest(token),
      expiresAt: new Date(Date.now() + this.settings.ttlMs),
    };
  }
  private async passwordWork<T>(fn: () => Promise<T>) {
    try {
      return await withPasswordSlot(fn);
    } catch (error) {
      if (error instanceof Error && error.message === 'PASSWORD_CAPACITY')
        throw new ServiceUnavailableException();
      throw error;
    }
  }
  async register(credentials: CredentialsDto, oldToken?: string) {
    const passwordHash = await this.passwordWork(() =>
      hashPassword(credentials.password),
    );
    const token = newSessionToken();
    try {
      const user = await this.db.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: credentials.email,
            passwordHash,
            role: 'MEMBER',
            viewBalance: 3,
          },
          select: userSelect,
        });
        if (oldToken)
          await tx.session.deleteMany({
            where: { tokenHash: digest(oldToken) },
          });
        await tx.session.create({ data: this.session(user.id, token) });
        return user;
      });
      return { user, token };
    } catch (error) {
      if (duplicate(error)) throw new ConflictException();
      throw error;
    }
  }
  async login(credentials: CredentialsDto, oldToken?: string) {
    const user = await this.db.user.findUnique({
      where: { email: credentials.email },
      select: { ...userSelect, passwordHash: true, isActive: true },
    });
    const valid = await this.passwordWork(() =>
      verifyPassword(credentials.password, user?.passwordHash),
    );
    if (!valid || !user?.isActive) throw new UnauthorizedException();
    const token = newSessionToken();
    await this.db.$transaction(async (tx) => {
      if (oldToken)
        await tx.session.deleteMany({ where: { tokenHash: digest(oldToken) } });
      await tx.session.create({ data: this.session(user.id, token) });
    });
    // Explicit allowlist: never serialize the database record with passwordHash.
    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        developerId: user.developerId,
        viewBalance: user.viewBalance,
      },
    };
  }
  async authenticate(token?: string): Promise<CurrentUserDto> {
    if (!token) throw new UnauthorizedException();
    const now = new Date();
    const tokenHash = digest(token);
    const session = await this.db.session.findUnique({
      where: { tokenHash },
      select: {
        expiresAt: true,
        lastSeenAt: true,
        user: { select: { ...userSelect, isActive: true } },
      },
    });
    if (
      !session ||
      session.expiresAt <= now ||
      session.lastSeenAt.getTime() <= now.getTime() - this.settings.idleMs ||
      !session.user.isActive
    )
      throw new UnauthorizedException();
    const updated = await this.db.session.updateMany({
      where: {
        tokenHash,
        expiresAt: { gt: now },
        lastSeenAt: { gt: new Date(now.getTime() - this.settings.idleMs) },
      },
      data: { lastSeenAt: now },
    });
    if (!updated.count) throw new UnauthorizedException();
    const { id, email, role, developerId, viewBalance } = session.user;
    return { id, email, role, developerId, viewBalance };
  }
  async logout(token?: string) {
    if (token)
      await this.db.session.deleteMany({ where: { tokenHash: digest(token) } });
  }
  async assignAdmin(
    actorId: string,
    userId: string,
    developerId: string | null,
  ) {
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(72460921)`;
      const actor = await tx.user.findUnique({
        where: { id: actorId },
        select: { role: true, isActive: true },
      });
      if (actor?.role !== 'OWNER' || !actor.isActive)
        throw new ForbiddenException();
      if (
        developerId &&
        !(await tx.developer.findUnique({
          where: { id: developerId },
          select: { id: true },
        }))
      )
        throw new NotFoundException();
      const result = await tx.user.updateMany({
        where: { id: userId, role: { not: 'OWNER' } },
        data: { role: developerId ? 'ADMIN' : 'MEMBER', developerId },
      });
      if (!result.count) throw new ForbiddenException();
      // Role changes invalidate existing sessions rather than retaining an old privilege context.
      await tx.session.deleteMany({ where: { userId } });
      return tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: userSelect,
      });
    });
  }
  private async confirmPassword(userId: string, password: string) {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true, isActive: true },
    });
    const valid = await this.passwordWork(() =>
      verifyPassword(password, user?.passwordHash),
    );
    if (!valid || !user?.isActive) throw new UnauthorizedException();
    return user.passwordHash;
  }
  async deleteAccount(userId: string, password: string) {
    const passwordHash = await this.confirmPassword(userId, password);
    await this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(72460921)`;
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { role: true },
      });
      if (user?.role === 'OWNER')
        throw new HttpException({ code: 'OWNER_TRANSFER_REQUIRED' }, 409);
      const removed = await tx.user.deleteMany({
        where: {
          id: userId,
          passwordHash,
          isActive: true,
          role: { not: 'OWNER' },
        },
      });
      if (!removed.count) throw new UnauthorizedException();
      // Session FK cascades; no company or property rows are deleted.
    });
  }
  async transferOwner(actorId: string, userId: string, password: string) {
    if (actorId === userId) throw new ForbiddenException();
    const passwordHash = await this.confirmPassword(actorId, password);
    await this.db.$transaction(async (tx) => {
      // Same lock as first-owner bootstrap and account deletion.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(72460921)`;
      const target = await tx.user.findUnique({
        where: { id: userId },
        select: { id: true, isActive: true },
      });
      if (!target?.isActive) throw new NotFoundException();
      const actor = await tx.user.updateMany({
        where: { id: actorId, role: 'OWNER', passwordHash, isActive: true },
        data: { role: 'MEMBER' },
      });
      if (!actor.count) throw new ForbiddenException();
      // Demote first, then promote: respects the unique partial Owner index.
      await tx.user.update({
        where: { id: userId },
        data: { role: 'OWNER', developerId: null },
      });
      await tx.session.deleteMany({
        where: { userId: { in: [actorId, userId] } },
      });
    });
  }
  async company(developerId: string) {
    const company = await this.db.developer.findUnique({
      where: { id: developerId },
      select: { id: true, name: true },
    });
    if (!company) throw new NotFoundException();
    return company;
  }
}
