import { BadRequestException } from '@nestjs/common';
import { parseFurniture } from '@binora/geometry';
export function furnitureInput(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new BadRequestException({ code: 'INVALID_FURNITURE' });
  const v = value as Record<string, unknown>;
  if (
    Object.keys(v).some(
      (k) =>
        !['revision', 'sourcePlanId', 'sourceRevision', 'furniture'].includes(
          k,
        ),
    ) ||
    !Number.isInteger(v.revision) ||
    (v.revision as number) < 0 ||
    (v.revision as number) > 2147483646 ||
    !Number.isInteger(v.sourceRevision) ||
    (v.sourceRevision as number) < 0 ||
    (v.sourceRevision as number) > 2147483647 ||
    typeof v.sourcePlanId !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      v.sourcePlanId,
    )
  )
    throw new BadRequestException({ code: 'INVALID_FURNITURE' });
  try {
    return {
      revision: v.revision as number,
      sourcePlanId: v.sourcePlanId,
      sourceRevision: v.sourceRevision as number,
      furniture: parseFurniture(v.furniture),
    };
  } catch {
    throw new BadRequestException({ code: 'INVALID_FURNITURE' });
  }
}
