import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

// Only promote an existing account; passwords never enter command-line arguments.
const email = process.argv[2]?.trim().toLowerCase();
if (
  process.env.ALLOW_OWNER_BOOTSTRAP !== 'true' ||
  !email ||
  !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
  !process.env.DATABASE_URL
) {
  console.error(
    'Requires ALLOW_OWNER_BOOTSTRAP=true, DATABASE_URL and an existing account email argument.',
  );
  process.exitCode = 1;
} else {
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
    log: [],
  });
  try {
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(72460921)`;
      if (
        await tx.user.findFirst({
          where: { role: 'OWNER' },
          select: { id: true },
        })
      )
        throw new Error('OWNER_EXISTS');
      const account = await tx.user.findUnique({
        where: { email },
        select: { id: true, isActive: true },
      });
      if (!account?.isActive) throw new Error('ACCOUNT_REQUIRED');
      await tx.user.update({
        where: { id: account.id },
        data: { role: 'OWNER', developerId: null },
      });
      await tx.session.deleteMany({ where: { userId: account.id } });
    });
    console.log('Owner assigned. Sign in again.');
  } catch {
    console.error(
      'Owner was not assigned. Check the account, current Owner and database configuration.',
    );
    process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}
