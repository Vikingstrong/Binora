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
