import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  log: [],
});
try {
  const now = new Date();
  const result = await db.$transaction([
    db.session.deleteMany({
      where: {
        OR: [
          { expiresAt: { lte: now } },
          { lastSeenAt: { lte: new Date(now.getTime() - 86400000) } },
        ],
      },
    }),
    db.authRateLimit.deleteMany({ where: { expiresAt: { lte: now } } }),
  ]);
  console.log(
    `Expired sessions removed: ${result[0].count}; expired rate limits: ${result[1].count}`,
  );
} catch {
  console.error('Auth cleanup failed.');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
