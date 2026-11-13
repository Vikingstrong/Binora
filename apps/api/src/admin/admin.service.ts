import { floorLayoutReady } from './floor-layout.service.js';
import { isDeepStrictEqual } from 'node:util';
import { readProjectEnvironment } from './project-environment.js';
import { generateEnvironment, parseEnvironment } from '@binora/geometry';
import { checkPublication } from '../media/publication.js';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { propertyInput, constructionInput } from '../owner/owner.dto.js';
import { buildingInput } from './admin.dto.js';
const companySelect = {
  id: true,
  name: true,
  description: true,
  publicationStatus: true,
} as const;
const projectSelect = {
  ...companySelect,
  developerId: true,
  city: true,
  address: true,
  description: true,
  constructionStatus: true,
  completionYear: true,
} as const;
const buildingSelect = {
  description: true,
  id: true,
  projectId: true,
  name: true,
  floorsCount: true,
} as const;
@Injectable()
export class AdminService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}
  // Share assignment's lock, and read the current company inside every operation.
  private inCompany<T>(
    actorId: string,
    operation: (tx: Prisma.TransactionClient, company: string) => Promise<T>,
    allowOwner = false,
  ) {
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(72460921)`;
      const actor = await tx.user.findUnique({
        where: { id: actorId },
        select: { role: true, isActive: true, developerId: true },
      });
      if (
        !actor?.isActive ||
        !(actor.role === 'ADMIN' || (allowOwner && actor.role === 'OWNER')) ||
        (actor.role === 'ADMIN' && !actor.developerId)
      )
        throw new ForbiddenException();
      return operation(tx, actor.role === 'OWNER' ? '' : actor.developerId!);
    });
  }
  company(actorId: string) {
    return this.inCompany(actorId, (tx, id) =>
      tx.developer.findUniqueOrThrow({
        where: { id },
        select: { ...companySelect, phone: true, whatsapp: true },
      }),
    );
  }
  saveCompany(actorId: string, value: unknown) {
    const data = propertyInput(value, false);
    return this.inCompany(actorId, async (tx, id) => {
      await checkPublication(tx, 'developer', id, data);
      return tx.developer.update({
        where: { id },
        data,
        select: { ...companySelect, phone: true, whatsapp: true },
      });
    });
  }
  projects(actorId: string) {
    return this.inCompany(actorId, (tx, developerId) =>
      tx.project.findMany({
        where: { developerId },
        select: projectSelect,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),
    );
  }
  saveConstruction(actorId: string, projectId: string, value: unknown) {
    const data = constructionInput(value);
    return this.inCompany(actorId, async (tx, developerId) => {
      await this.project(tx, developerId, projectId);
      const current = await tx.project.findUniqueOrThrow({
        where: { id: projectId },
        select: { publicationStatus: true },
      });
      if (current.publicationStatus === 'PUBLISHED' && !data.constructionStatus)
        throw new HttpException({ code: 'PUBLICATION_INCOMPLETE' }, 409);
      return tx.project.update({
        where: { id: projectId },
        data,
        select: projectSelect,
      });
    });
  }
  private async project(
    tx: Prisma.TransactionClient,
    developerId: string,
    id: string,
  ) {
    if (
      !(await tx.project.findFirst({
        where: { id, ...(developerId ? { developerId } : {}) },
        select: { id: true },
      }))
    )
      throw new NotFoundException();
  }
  buildings(actorId: string, projectId: string) {
    return this.inCompany(
      actorId,
      async (tx, company) => {
        await this.project(tx, company, projectId);
        return tx.building.findMany({
          where: { projectId, ...(company ? { developerId: company } : {}) },
          select: buildingSelect,
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
        });
      },
      true,
    );
  }
  environment(
    actorId: string,
    projectId: string,
    raw?: unknown,
    preview = false,
  ) {
    return this.inCompany(
      actorId,
      async (tx, company) => {
        await this.project(tx, company, projectId);
        const current = await readProjectEnvironment(tx, projectId);
        if (raw === undefined) return current;
        let next;
        let v: Record<string, unknown>;
        try {
          if (!raw || typeof raw !== 'object' || Array.isArray(raw))
            throw Error('Некорректный запрос');
          v = raw as Record<string, unknown>;
          const allowed = preview
            ? ['seed', 'buildings']
            : ['revision', 'environment'];
          if (Object.keys(v).some((k) => !allowed.includes(k)))
            throw Error('Неизвестные поля');
          next = preview
            ? generateEnvironment(v.seed as number, v.buildings)
            : parseEnvironment(v.environment);
          const ids = current.buildings.map((b) => b.id).sort();
          if (
            JSON.stringify(next.buildings.map((b) => b.id).sort()) !==
            JSON.stringify(ids)
          )
            throw Error(
              'Состав корпусов изменился. Загрузите настройки заново',
            );
        } catch (e) {
          throw new BadRequestException({
            code: 'INVALID_ENVIRONMENT',
            message: e instanceof Error ? e.message : 'Проверьте окружение',
          });
        }
        if (await floorLayoutReady(tx)) {
          const floors = await tx.floor.findMany({
            where: { building: { projectId }, layout: { isNot: null } },
            select: {
              buildingId: true,
              layout: { select: { document: true } },
            },
          });
          for (const f of floors) {
            const p = next.buildings.find((p) => p.id === f.buildingId);
            const doc = f.layout?.document as
              { outline?: { x: number; z: number }[] } | undefined;
            if (
              p &&
              Array.isArray(doc?.outline) &&
              doc.outline.some(
                (v) =>
                  Math.abs(v.x) > p.width / 2 || Math.abs(v.z) > p.length / 2,
              )
            )
              throw new BadRequestException({
                code: 'INVALID_ENVIRONMENT',
                message:
                  'Габариты корпуса меньше сохранённой схемы этажа. Сначала измените схему или увеличьте габариты.',
              });
          }
        }
        if (preview) return { ...current, environment: next };
        if (!Number.isInteger(v.revision) || v.revision !== current.revision)
          throw new ConflictException({ code: 'ENVIRONMENT_CONFLICT' });
        if (isDeepStrictEqual(current.environment, next)) return current;
        const saved = await tx.project.update({
          where: { id: projectId },
          data: {
            environment: next as unknown as Prisma.InputJsonValue,
            environmentRevision: { increment: 1 },
          },
          select: { environmentRevision: true },
        });
        return {
          ...current,
          revision: saved.environmentRevision,
          environment: next,
        };
      },
      true,
    );
  }
  async saveBuilding(
    actorId: string,
    projectId: string,
    value: unknown,
    id?: string,
  ) {
    const data = buildingInput(value);
    try {
      return await this.inCompany(
        actorId,
        async (tx, company) => {
          await this.project(tx, company, projectId);
          if (!company) {
            const project = await tx.project.findUniqueOrThrow({
              where: { id: projectId },
            });
            company = project.developerId;
          }
          if (id) {
            if (
              !(await tx.building.findFirst({
                where: {
                  id,
                  projectId,
                  ...(company ? { developerId: company } : {}),
                },
                select: { id: true },
              }))
            )
              throw new NotFoundException();
            // A reduction may not hide existing floors, including data prepared outside this UI.
            if (
              await tx.floor.findFirst({
                where: { buildingId: id, number: { gt: data.floorsCount } },
                select: { id: true },
              })
            )
              throw new BadRequestException();
            return tx.building.update({
              where: { id },
              data,
              select: buildingSelect,
            });
          }
          return tx.building.create({
            data: { ...data, projectId, developerId: company },
            select: buildingSelect,
          });
        },
        true,
      );
    } catch (error) {
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 'P2002'
      )
        throw new ConflictException({ code: 'BUILDING_NAME_EXISTS' });
      throw error;
    }
  }
}
