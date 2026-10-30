import { Inject, Injectable, HttpException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { digest } from './auth.crypto.js';

@Injectable()
export class AuthRateLimitService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}
  async consume(ip: string, email: string) {
    for (const [scope, value, limit] of [
      ['ip', ip, 100],
      ['email', email, 10],
    ] as const) {
      const key = digest(`${scope}:${value}`);
      const rows = await this.db.$queryRaw<{ hits: number }[]>`
        INSERT INTO "AuthRateLimit" ("key", "hits", "expiresAt")
        VALUES (${key}, 1, NOW() + INTERVAL '15 minutes')
        ON CONFLICT ("key") DO UPDATE SET
          "hits" = CASE WHEN "AuthRateLimit"."expiresAt" <= NOW() THEN 1 ELSE LEAST("AuthRateLimit"."hits" + 1, 1000) END,
          "expiresAt" = CASE WHEN "AuthRateLimit"."expiresAt" <= NOW() THEN NOW() + INTERVAL '15 minutes' ELSE "AuthRateLimit"."expiresAt" END
        RETURNING "hits"`;
      if (rows[0].hits > limit)
        throw new HttpException('Too many attempts', 429);
    }
  }
}
