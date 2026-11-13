import {
  defaultPlacements,
  generateEnvironment,
  parseEnvironment,
  projectSeed,
} from '@binora/geometry';
import type { Prisma } from '../generated/prisma/client.js';
/** One persisted snapshot, serialized with settings updates and first viewer opens. */
export async function readProjectEnvironment(
  tx: Prisma.TransactionClient,
  id: string,
) {
  await tx.$queryRaw`SELECT "id" FROM "Project" WHERE "id" = ${id}::uuid FOR UPDATE`;
  const p = await tx.project.findUniqueOrThrow({
    where: { id },
    select: {
      environment: true,
      environmentRevision: true,
      buildings: {
        select: { id: true, name: true, floorsCount: true },
        orderBy: { id: 'asc' },
      },
    },
  });
  const existing = p.environment ? parseEnvironment(p.environment) : null;
  const ids = p.buildings.map((b) => b.id);
  const buildings = defaultPlacements(ids, existing?.buildings);
  let environment = existing;
  let revision = p.environmentRevision;
  // New/removed buildings extend the common snapshot without resetting existing poses.
  if (
    !existing ||
    JSON.stringify(existing.buildings) !== JSON.stringify(buildings)
  ) {
    environment = generateEnvironment(
      existing?.seed ?? projectSeed(id),
      buildings,
    );
    const saved = await tx.project.update({
      where: { id },
      data: {
        environment: environment as unknown as Prisma.InputJsonValue,
        environmentRevision: { increment: 1 },
      },
      select: { environmentRevision: true },
    });
    revision = saved.environmentRevision;
  }
  return { revision, environment: environment!, buildings: p.buildings };
}
