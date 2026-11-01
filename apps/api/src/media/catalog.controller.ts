import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import {
  AuthMutationGuard,
  RequireRoles,
  type AuthRequest,
} from '../auth/auth.guards.js';
import { ForbiddenException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  catalogQuery,
  CatalogPageDto,
  CatalogQueryDto,
  HomepageInputDto,
  HomepageSettingsDto,
} from './catalog.dto.js';
import {
  companySelect,
  projectSelect,
  photoDto,
  PublicDeveloperDto,
} from './publications.controller.js';
import { logoDto } from './logo.dto.js';
const eligible = {
  publicationStatus: 'PUBLISHED' as const,
  projects: { some: { publicationStatus: 'PUBLISHED' as const } },
};
const projectWhere = {
  publicationStatus: 'PUBLISHED' as const,
  developer: { publicationStatus: 'PUBLISHED' as const },
};
const mapCompany = (c: {
  id: string;
  name: string;
  description: string;
  photos: Parameters<typeof photoDto>[0][];
  logo: Parameters<typeof logoDto>[0] | null;
}) => ({
  ...c,
  photos: c.photos.map(photoDto),
  logo: c.logo ? logoDto(c.logo) : null,
});
@Controller()
@ApiTags('Catalog')
export class CatalogController {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}
  @Get('catalog')
  @Header('Cache-Control', 'no-store')
  @ApiQuery({ type: CatalogQueryDto })
  @ApiOkResponse({ type: CatalogPageDto })
  async catalog(@Query() value: Record<string, unknown>) {
    const f = catalogQuery(value);
    const where = {
      ...projectWhere,
      ...(f.q
        ? {
            name: {
              contains: f.q.replace(/[\\%_]/g, '\\$&'),
              mode: 'insensitive' as const,
            },
          }
        : {}),
      ...(f.city ? { city: f.city } : {}),
      ...(f.developerId ? { developerId: f.developerId } : {}),
      ...(f.status
        ? { constructionStatus: f.status as 'UNDER_CONSTRUCTION' | 'COMPLETED' }
        : {}),
      ...(f.year ? { completionYear: f.year } : {}),
    };
    return this.db.$transaction(
      async (tx) => {
        const [items, total, companies, facets] = await Promise.all([
          tx.project.findMany({
            where,
            select: projectSelect,
            orderBy: [{ name: 'asc' }, { id: 'asc' }],
            skip: (f.page - 1) * 12,
            take: 12,
          }),
          tx.project.count({ where }),
          tx.developer.findMany({
            where: eligible,
            select: { id: true, name: true },
            orderBy: [{ name: 'asc' }, { id: 'asc' }],
          }),
          tx.project.findMany({
            where: projectWhere,
            select: { city: true, completionYear: true },
            distinct: ['city', 'completionYear'],
          }),
        ]);
        const page = Math.min(f.page, Math.max(1, Math.ceil(total / 12)));
        const normalizedItems =
          page === f.page
            ? items
            : await tx.project.findMany({
                where,
                select: projectSelect,
                orderBy: [{ name: 'asc' }, { id: 'asc' }],
                skip: (page - 1) * 12,
                take: 12,
              });
        return {
          items: normalizedItems.map((p) => ({
            ...p,
            developer: {
              ...p.developer,
              logo: p.developer.logo ? logoDto(p.developer.logo) : null,
            },
            photos: p.photos.map(photoDto),
          })),
          total,
          page,
          pageSize: 12,
          companies,
          cities: [...new Set(facets.map((p) => p.city).filter(Boolean))].sort(
            (a, b) => a.localeCompare(b),
          ),
          years: [
            ...new Set(
              facets
                .map((p) => p.completionYear)
                .filter((y): y is number => y !== null),
            ),
          ].sort((a, b) => a - b),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
  @Get('homepage/companies')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [PublicDeveloperDto] })
  async homepage() {
    const chosen = await this.db.developer.findMany({
      where: { homepagePosition: { not: null } },
      select: { id: true },
      orderBy: { homepagePosition: 'asc' },
    });
    let ids = chosen.map((c) => c.id);
    if (!ids.length) {
      const candidates = await this.db.developer.findMany({
        where: eligible,
        select: { id: true },
      });
      const date = new Date().toISOString().slice(0, 10);
      ids = candidates
        .sort((a, b) =>
          createHash('sha256')
            .update(date + a.id)
            .digest('hex')
            .localeCompare(
              createHash('sha256')
                .update(date + b.id)
                .digest('hex'),
            ),
        )
        .slice(0, 3)
        .map((c) => c.id);
    }
    const companies = await this.db.developer.findMany({
      where: { ...eligible, id: { in: ids } },
      select: companySelect,
    });
    return ids.flatMap((id) => {
      const c = companies.find((c) => c.id === id);
      return c ? [mapCompany(c)] : [];
    });
  }
  private async settings(tx: Prisma.TransactionClient) {
    return {
      companyIds: (
        await tx.developer.findMany({
          where: { homepagePosition: { not: null } },
          orderBy: { homepagePosition: 'asc' },
          select: { id: true },
        })
      ).map((c) => c.id),
      companies: await tx.developer.findMany({
        where: eligible,
        select: { id: true, name: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),
    };
  }
  @Get('owner/homepage')
  @RequireRoles('OWNER')
  @Header('Cache-Control', 'no-store')
  @ApiCookieAuth('session')
  @ApiOkResponse({ type: HomepageSettingsDto })
  settingsGet() {
    return this.db.$transaction((tx) => this.settings(tx));
  }
  @Put('owner/homepage')
  @UseGuards(AuthMutationGuard)
  @RequireRoles('OWNER')
  @Header('Cache-Control', 'no-store')
  @ApiCookieAuth('session')
  @ApiBody({ type: HomepageInputDto })
  @ApiOkResponse({ type: HomepageSettingsDto })
  save(@Req() req: AuthRequest, @Body() value: unknown) {
    const b = value as { companyIds?: unknown };
    if (
      !b ||
      Object.keys(b).length !== 1 ||
      !Array.isArray(b.companyIds) ||
      b.companyIds.length > 3 ||
      new Set(b.companyIds).size !== b.companyIds.length ||
      b.companyIds.some(
        (id) =>
          typeof id !== 'string' ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            id,
          ),
      )
    )
      throw new BadRequestException();
    const ids = b.companyIds as string[];
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(72460921)`;
      const actor = await tx.user.findUnique({
        where: { id: req.currentUser.id },
      });
      if (actor?.role !== 'OWNER' || !actor.isActive)
        throw new ForbiddenException();
      if (
        (await tx.developer.count({
          where: { ...eligible, id: { in: ids } },
        })) !== ids.length
      )
        throw new BadRequestException(
          'Выберите опубликованную компанию с опубликованным ЖК',
        );
      await tx.developer.updateMany({
        where: { homepagePosition: { not: null } },
        data: { homepagePosition: null },
      });
      for (const [i, id] of ids.entries())
        await tx.developer.update({
          where: { id },
          data: { homepagePosition: i + 1 },
        });
      return this.settings(tx);
    });
  }
}
