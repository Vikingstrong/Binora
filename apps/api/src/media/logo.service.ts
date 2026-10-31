import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { AuthService } from '../auth/auth.service.js';
import { LocalPhotoStorage } from './local-photo-storage.js';
import { ImageProcessor, type ImageUpload } from './image-processor.js';
import { propertyInput } from '../owner/owner.dto.js';
import { logoDto, logoSelect } from './logo.dto.js';
@Injectable()
export class LogoService {
  private readonly logger = new Logger(LogoService.name);
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(LocalPhotoStorage) private readonly storage: LocalPhotoStorage,
    @Inject(ImageProcessor) private readonly images: ImageProcessor,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}
  private transaction<T>(action: (tx: Prisma.TransactionClient) => Promise<T>) {
    return this.db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(72460921)`;
        return action(tx);
      },
      { timeout: 10000 },
    );
  }
  private async authorize(
    tx: Prisma.TransactionClient,
    actorId: string,
    developerId: string,
  ) {
    const actor = await tx.user.findUnique({
      where: { id: actorId },
      select: { role: true, isActive: true, developerId: true },
    });
    if (!actor?.isActive || !['OWNER', 'ADMIN'].includes(actor.role))
      throw new ForbiddenException();
    if (actor.role !== 'OWNER' && actor.developerId !== developerId)
      throw new NotFoundException();
    const company = await tx.developer.findUnique({
      where: { id: developerId },
      select: { name: true },
    });
    if (!company) throw new NotFoundException();
    return company;
  }
  private async checked(
    tx: Prisma.TransactionClient,
    actorId: string,
    developerId: string,
    replace: boolean,
  ) {
    const company = await this.authorize(tx, actorId, developerId);
    const existing = await tx.developerLogo.findUnique({
      where: { developerId },
      select: { id: true, storageKey: true },
    });
    if (!replace && existing)
      throw new HttpException({ code: 'LOGO_EXISTS' }, 409);
    if (replace && !existing) throw new NotFoundException();
    return { company, existing };
  }
  metadata(actorId: string, developerId: string) {
    return this.transaction(async (tx) => {
      await this.authorize(tx, actorId, developerId);
      const row = await tx.developerLogo.findUnique({
        where: { developerId },
        select: logoSelect,
      });
      return row ? logoDto(row) : null;
    });
  }
  async save(
    actorId: string,
    developerId: string,
    file: ImageUpload | undefined,
    body: unknown,
    replace: boolean,
  ) {
    const { company } = await this.transaction((tx) =>
      this.checked(tx, actorId, developerId, replace),
    );
    if (!body || typeof body !== 'object' || Array.isArray(body))
      throw new BadRequestException();
    const fields = body as Record<string, unknown>;
    if (
      Object.keys(fields).some((key) => key !== 'altText') ||
      ('altText' in fields &&
        (typeof fields.altText !== 'string' ||
          !fields.altText.trim() ||
          fields.altText.trim().length > 160))
    )
      throw new BadRequestException();
    const altText =
      typeof fields.altText === 'string'
        ? fields.altText.trim()
        : `Логотип ${company.name}`.slice(0, 160);
    const image = await this.images.process(file, {
      maxBytes: 2 * 1024 * 1024,
      minDimension: 16,
      maxDimension: 1024,
    });
    const id = randomUUID();
    const storageKey = `${id}.webp`;
    await this.storage.put(storageKey, image.data);
    let result;
    try {
      result = await this.transaction(async (tx) => {
        const { existing } = await this.checked(
          tx,
          actorId,
          developerId,
          replace,
        );
        const data = {
          id,
          storageKey,
          altText,
          width: image.width,
          height: image.height,
          byteSize: image.data.length,
        };
        const row = replace
          ? await tx.developerLogo.update({
              where: { developerId },
              data,
              select: logoSelect,
            })
          : await tx.developerLogo.create({
              data: { ...data, developerId },
              select: logoSelect,
            });
        return { logo: logoDto(row), oldKey: existing?.storageKey };
      });
    } catch (error) {
      try {
        await this.storage.remove(storageKey);
      } catch {
        this.logger.error('Unattached logo cleanup failed');
      }
      throw error;
    }
    if (result.oldKey)
      try {
        await this.storage.remove(result.oldKey);
      } catch {
        this.logger.error('Replaced logo cleanup failed');
      }
    return result.logo;
  }
  async saveProfile(
    actorId: string,
    developerId: string,
    file: ImageUpload | undefined,
    body: unknown,
  ) {
    await this.transaction((tx) => this.authorize(tx, actorId, developerId));
    if (!body || typeof body !== 'object' || Array.isArray(body))
      throw new BadRequestException();
    const fields = body as Record<string, unknown>;
    if (
      Object.keys(fields).some(
        (k) => !['name', 'description', 'phone', 'whatsapp'].includes(k),
      ) ||
      typeof fields.description !== 'string'
    )
      throw new BadRequestException();
    const parsed = propertyInput(
      {
        name: fields.name,
        description: fields.description,
        publicationStatus: 'DRAFT',
      },
      false,
    );
    const contacts: { phone?: string | null; whatsapp?: string | null } = {};
    for (const key of ['phone', 'whatsapp'] as const) {
      if (!Object.hasOwn(fields, key)) continue;
      const value = fields[key];
      if (typeof value !== 'string' || value.length > 40)
        throw new BadRequestException();
      const normalized = value.replace(/[\s()-]/g, '');
      if (normalized && !/^\+[1-9][0-9]{7,14}$/.test(normalized))
        throw new BadRequestException('Укажите номер в международном формате');
      contacts[key] = normalized || null;
    }
    let prepared:
      | {
          id: string;
          storageKey: string;
          width: number;
          height: number;
          byteSize: number;
          altText: string;
        }
      | undefined;
    if (file) {
      const image = await this.images.process(file, {
        maxBytes: 2 * 1024 * 1024,
        minDimension: 16,
        maxDimension: 1024,
      });
      const id = randomUUID();
      prepared = {
        id,
        storageKey: `${id}.webp`,
        width: image.width,
        height: image.height,
        byteSize: image.data.length,
        altText: `Логотип ${parsed.name}`.slice(0, 160),
      };
      await this.storage.put(prepared.storageKey, image.data);
    }
    let result;
    try {
      result = await this.transaction(async (tx) => {
        await this.authorize(tx, actorId, developerId);
        const previous = await tx.developerLogo.findUnique({
          where: { developerId },
          select: { storageKey: true },
        });
        if (prepared)
          await tx.developerLogo.upsert({
            where: { developerId },
            create: { ...prepared, developerId },
            update: prepared,
          });
        const company = await tx.developer.update({
          where: { id: developerId },
          data: {
            name: parsed.name,
            description: parsed.description,
            ...contacts,
          },
          select: {
            id: true,
            name: true,
            description: true,
            phone: true,
            whatsapp: true,
            publicationStatus: true,
            logo: { select: logoSelect },
          },
        });
        return {
          company: {
            ...company,
            logo: company.logo ? logoDto(company.logo) : null,
          },
          oldKey: prepared ? previous?.storageKey : undefined,
        };
      });
    } catch (error) {
      if (prepared)
        try {
          await this.storage.remove(prepared.storageKey);
        } catch {
          this.logger.error('Unattached company logo cleanup failed');
        }
      throw error;
    }
    if (result.oldKey)
      try {
        await this.storage.remove(result.oldKey);
      } catch {
        this.logger.error('Replaced company logo cleanup failed');
      }
    return result.company;
  }
  async image(id: string, token?: string) {
    const row = await this.db.developerLogo.findUnique({
      where: { id },
      select: {
        storageKey: true,
        developerId: true,
        developer: { select: { publicationStatus: true } },
      },
    });
    if (!row) throw new NotFoundException();
    if (row.developer.publicationStatus !== 'PUBLISHED') {
      let user;
      try {
        user = await this.auth.authenticate(token);
      } catch {
        throw new NotFoundException();
      }
      if (
        user.role !== 'OWNER' &&
        (user.role !== 'ADMIN' || user.developerId !== row.developerId)
      )
        throw new NotFoundException();
    }
    return this.storage.get(row.storageKey);
  }
}
