import { checkPublication } from '../media/publication.js';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { propertyInput } from './owner.dto.js';
const developerSelect = {
  id: true,
  name: true,
  description: true,
  publicationStatus: true,
} as const;
const projectSelect = {
  ...developerSelect,
  developerId: true,
  city: true,
  address: true,
  description: true,
  constructionStatus: true,
  completionYear: true,
} as const;
@Injectable()
export class OwnerService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}
  developers() {
    return this.db.developer.findMany({
      select: { ...developerSelect, phone: true, whatsapp: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
  }
  users() {
    return this.db.user.findMany({
      select: {
        id: true,
        email: true,
        role: true,
        developerId: true,
        isActive: true,
        viewBalance: true,
      },
      orderBy: [{ email: 'asc' }, { id: 'asc' }],
    });
  }
  async saveDeveloper(value: unknown, id?: string) {
    const data = propertyInput(value, false);
    if (!id) {
      await checkPublication(this.db, 'developer', id, data);
      return this.db.developer.create({
        data,
        select: { ...developerSelect, phone: true, whatsapp: true },
      });
    }
    if (
      !(await this.db.developer.findUnique({
        where: { id },
        select: { id: true },
      }))
    )
      throw new NotFoundException();
    if (data.publicationStatus === 'PUBLISHED')
      return this.db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(72460921)`;
        await checkPublication(tx, 'developer', id, data);
        return tx.developer.update({
          where: { id },
          data,
          select: { ...developerSelect, phone: true, whatsapp: true },
        });
      });
    return this.db.developer.update({
      where: { id },
      data,
      select: { ...developerSelect, phone: true, whatsapp: true },
    });
  }
  async projects(developerId: string) {
    await this.company(developerId);
    return this.db.project.findMany({
      where: { developerId },
      select: projectSelect,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
  }
  private async company(id: string) {
    if (
      !(await this.db.developer.findUnique({
        where: { id },
        select: { id: true },
      }))
    )
      throw new NotFoundException();
  }
  async saveProject(developerId: string, value: unknown, id?: string) {
    const parsed = propertyInput(value, true);
    const data = {
      name: parsed.name,
      publicationStatus: parsed.publicationStatus,
      city: parsed.city,
      address: parsed.address,
      description: parsed.description,
      constructionStatus: parsed.constructionStatus,
      completionYear: parsed.completionYear,
    };
    await this.company(developerId);
    if (!id) {
      await checkPublication(this.db, 'project', id, data);
      return this.db.project.create({
        data: { ...data, developerId },
        select: projectSelect,
      });
    }
    if (
      !(await this.db.project.findFirst({
        where: { id, developerId },
        select: { id: true },
      }))
    )
      throw new NotFoundException();
    if (data.publicationStatus === 'PUBLISHED')
      return this.db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(72460921)`;
        await checkPublication(tx, 'project', id, data);
        return tx.project.update({
          where: { id },
          data,
          select: projectSelect,
        });
      });
    return this.db.project.update({
      where: { id },
      data,
      select: projectSelect,
    });
  }
}
