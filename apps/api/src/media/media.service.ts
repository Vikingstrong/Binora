import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { LocalPhotoStorage } from './local-photo-storage.js';
import type { PhotoDto } from './media.dto.js';
import { AuthService } from '../auth/auth.service.js';
const photoSelect = {
  id: true,
  altText: true,
  width: true,
  height: true,
  position: true,
} as const;
const dto = (row: Omit<PhotoDto, 'url'>): PhotoDto => ({
  id: row.id,
  altText: row.altText,
  width: row.width,
  height: row.height,
  position: row.position,
  url: `/api/media/${row.id}`,
});
export type PhotoTarget = { kind: 'developer' | 'project'; id: string };
@Injectable()
export class MediaService {
  private processing = 0;
  private readonly logger = new Logger(MediaService.name);
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(LocalPhotoStorage) private readonly storage: LocalPhotoStorage,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}
  private scope(target: PhotoTarget) {
    return target.kind === 'developer'
      ? { developerId: target.id, projectId: null }
      : { projectId: target.id };
  }
  private async authorize(
    tx: Prisma.TransactionClient,
    actorId: string,
    target: PhotoTarget,
  ) {
    const actor = await tx.user.findUnique({
      where: { id: actorId },
      select: { role: true, isActive: true, developerId: true },
    });
    if (!actor?.isActive || !['OWNER', 'ADMIN'].includes(actor.role))
      throw new ForbiddenException();
    const record =
      target.kind === 'developer'
        ? await tx.developer.findUnique({
            where: { id: target.id },
            select: { id: true, publicationStatus: true },
          })
        : await tx.project.findUnique({
            where: { id: target.id },
            select: { developerId: true, publicationStatus: true },
          });
    if (!record) throw new NotFoundException();
    const company = 'developerId' in record ? record.developerId : target.id;
    if (actor.role !== 'OWNER' && actor.developerId !== company)
      throw new NotFoundException();
    return { company, publicationStatus: record.publicationStatus };
  }
  private transaction<T>(
    operation: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    return this.db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(72460921)`;
        return operation(tx);
      },
      { timeout: 10000 },
    );
  }
  list(actorId: string, target: PhotoTarget) {
    return this.transaction(async (tx) => {
      await this.authorize(tx, actorId, target);
      return (
        await tx.propertyPhoto.findMany({
          where: this.scope(target),
          select: photoSelect,
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        })
      ).map(dto);
    });
  }
  async upload(
    actorId: string,
    target: PhotoTarget,
    file: { buffer: Buffer; mimetype: string } | undefined,
    body: unknown,
  ) {
    // Check ownership before image decoding or disk writes, and again before attaching.
    await this.transaction((tx) => this.authorize(tx, actorId, target));
    if (
      !file?.buffer?.length ||
      file.buffer.length > 5 * 1024 * 1024 ||
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype) ||
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body)
    )
      throw new BadRequestException();
    const fields = body as Record<string, unknown>;
    if (
      Object.keys(fields).length !== 1 ||
      typeof fields.altText !== 'string' ||
      !fields.altText.trim() ||
      fields.altText.trim().length > 160
    )
      throw new BadRequestException();
    let image: Buffer;
    let width: number;
    let height: number;
    if (this.processing >= 2) throw new ServiceUnavailableException();
    this.processing++;
    try {
      const decoder = sharp(file.buffer, {
        limitInputPixels: 24000000,
        failOn: 'warning',
      });
      const metadata = await decoder.metadata();
      if (
        !metadata.format ||
        !['jpeg', 'png', 'webp'].includes(metadata.format) ||
        (metadata.pages ?? 1) > 1 ||
        !metadata.width ||
        !metadata.height ||
        metadata.width < 100 ||
        metadata.height < 100
      )
        throw new Error('Invalid image');
      const result = await decoder
        .rotate()
        .resize({
          width: 2400,
          height: 2400,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality: 82 })
        .toBuffer({ resolveWithObject: true });
      image = result.data;
      width = result.info.width;
      height = result.info.height;
    } catch {
      throw new BadRequestException();
    } finally {
      this.processing--;
    }
    const id = randomUUID();
    const key = `${id}.webp`;
    await this.storage.put(key, image);
    try {
      return await this.transaction(async (tx) => {
        const record = await this.authorize(tx, actorId, target);
        const current = await tx.propertyPhoto.findMany({
          where: this.scope(target),
          select: { position: true },
        });
        if (current.length >= (target.kind === 'developer' ? 10 : 20))
          throw new HttpException({ code: 'PHOTO_LIMIT' }, 409);
        return dto(
          await tx.propertyPhoto.create({
            data: {
              id,
              storageKey: key,
              developerId: record.company,
              projectId: target.kind === 'project' ? target.id : null,
              altText: (fields.altText as string).trim(),
              width,
              height,
              byteSize: image.length,
              position: current.length
                ? Math.max(...current.map((p) => p.position)) + 1
                : 0,
            },
            select: photoSelect,
          }),
        );
      });
    } catch (error) {
      try {
        await this.storage.remove(key);
      } catch {
        this.logger.error('Unattached photo cleanup failed');
      }
      throw error;
    }
  }
  private async find(tx: Prisma.TransactionClient, id: string) {
    const photo = await tx.propertyPhoto.findUnique({ where: { id } });
    if (!photo) throw new NotFoundException();
    return photo;
  }
  async cover(actorId: string, id: string) {
    return this.transaction(async (tx) => {
      const photo = await this.find(tx, id);
      const target: PhotoTarget = photo.projectId
        ? { kind: 'project', id: photo.projectId }
        : { kind: 'developer', id: photo.developerId };
      await this.authorize(tx, actorId, target);
      const photos = await tx.propertyPhoto.findMany({
        where: this.scope(target),
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      });
      const ordered = [photo, ...photos.filter((p) => p.id !== id)];
      for (let i = 0; i < ordered.length; i++)
        await tx.propertyPhoto.update({
          where: { id: ordered[i].id },
          data: { position: i },
        });
      return ordered.map((p, i) => dto({ ...p, position: i }));
    });
  }
  async remove(actorId: string, id: string) {
    const key = await this.transaction(async (tx) => {
      const photo = await this.find(tx, id);
      const target: PhotoTarget = photo.projectId
        ? { kind: 'project', id: photo.projectId }
        : { kind: 'developer', id: photo.developerId };
      const record = await this.authorize(tx, actorId, target);
      if (
        record.publicationStatus === 'PUBLISHED' &&
        (await tx.propertyPhoto.count({ where: this.scope(target) })) <= 1
      )
        throw new HttpException({ code: 'LAST_PUBLISHED_PHOTO' }, 409);
      await tx.propertyPhoto.delete({ where: { id } });
      return photo.storageKey;
    });
    // DB detachment makes the image inaccessible even when physical cleanup fails.
    try {
      await this.storage.remove(key);
    } catch {
      this.logger.error('Detached photo cleanup failed');
    }
  }
  async image(id: string, token?: string) {
    const photo = await this.db.propertyPhoto.findUnique({
      where: { id },
      select: {
        storageKey: true,
        developerId: true,
        projectId: true,
        developer: { select: { publicationStatus: true } },
        project: { select: { publicationStatus: true } },
      },
    });
    if (!photo) throw new NotFoundException();
    const published =
      photo.developer.publicationStatus === 'PUBLISHED' &&
      (!photo.projectId || photo.project?.publicationStatus === 'PUBLISHED');
    if (!published) {
      let user;
      try {
        user = await this.auth.authenticate(token);
      } catch {
        throw new NotFoundException();
      }
      if (
        user.role !== 'OWNER' &&
        (user.role !== 'ADMIN' || user.developerId !== photo.developerId)
      )
        throw new NotFoundException();
    }
    return this.storage.get(photo.storageKey);
  }
}
