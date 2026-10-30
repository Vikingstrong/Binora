import { HttpException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
export async function checkPublication(
  tx: Prisma.TransactionClient,
  kind: 'developer' | 'project',
  id: string | undefined,
  data: { publicationStatus: string; description?: string },
) {
  if (data.publicationStatus !== 'PUBLISHED') return;
  if (
    !id ||
    (kind === 'project' && !data.description?.trim()) ||
    !(await tx.propertyPhoto.count({
      where:
        kind === 'developer'
          ? { developerId: id, projectId: null }
          : { projectId: id },
    }))
  )
    throw new HttpException({ code: 'PUBLICATION_INCOMPLETE' }, 409);
}
