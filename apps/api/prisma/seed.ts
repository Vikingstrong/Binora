import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

if (
  process.env.NODE_ENV === 'production' ||
  process.env.ALLOW_DEMO_SEED !== 'true'
) {
  throw new Error(
    'Demo seed requires ALLOW_DEMO_SEED=true and a non-production environment',
  );
}
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
export const demoIds = {
  developer: '11111111-1111-4111-8111-111111111111',
  project: '22222222-2222-4222-8222-222222222222',
  building: '33333333-3333-4333-8333-333333333333',
  floor: '44444444-4444-4444-8444-444444444444',
  floorPlan: '55555555-5555-4555-8555-555555555555',
  apartment: '66666666-6666-4666-8666-666666666666',
};
try {
  await db.$transaction(async (tx) => {
    await tx.developer.upsert({
      where: { id: demoIds.developer },
      update: {},
      create: {
        id: demoIds.developer,
        name: 'Демо-застройщик Binora',
        publicationStatus: 'PUBLISHED',
      },
    });
    await tx.project.upsert({
      where: { id: demoIds.project },
      update: {},
      create: {
        id: demoIds.project,
        developerId: demoIds.developer,
        name: 'Демонстрационный ЖК',
        city: 'Душанбе',
        address: 'Демонстрационные данные, не реальный адрес',
        publicationStatus: 'PUBLISHED',
      },
    });
    await tx.building.upsert({
      where: { id: demoIds.building },
      update: {},
      create: {
        id: demoIds.building,
        developerId: demoIds.developer,
        projectId: demoIds.project,
        name: 'Корпус 1',
        floorsCount: 12,
      },
    });
    await tx.floor.upsert({
      where: { id: demoIds.floor },
      update: {},
      create: {
        id: demoIds.floor,
        developerId: demoIds.developer,
        buildingId: demoIds.building,
        number: 5,
      },
    });
    await tx.floorPlan.upsert({
      where: { id: demoIds.floorPlan },
      update: {},
      create: {
        id: demoIds.floorPlan,
        developerId: demoIds.developer,
        name: 'Демонстрационная планировка',
        drawingUrl: '/demo/floor-plan.svg',
      },
    });
    await tx.apartment.upsert({
      where: { id: demoIds.apartment },
      update: {},
      create: {
        id: demoIds.apartment,
        developerId: demoIds.developer,
        floorId: demoIds.floor,
        floorPlanId: demoIds.floorPlan,
        number: '24',
        rooms: 2,
        area: '64.00',
        price: null,
        currency: null,
        publicationStatus: 'PUBLISHED',
      },
    });
  });
  console.info(
    'Synthetic demo records are ready. No existing records were overwritten.',
  );
} catch {
  console.error('Demo seed failed. Check local database configuration.');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
