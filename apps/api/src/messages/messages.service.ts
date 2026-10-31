import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { isUuid, messageInput } from './messages.dto.js';
const select = {
  id: true,
  buyerId: true,
  buyer: { select: { email: true } },
  apartmentId: true,
  assignedAdminId: true,
  updatedAt: true,
  apartment: {
    select: {
      number: true,
      developerId: true,
      floor: {
        select: {
          number: true,
          building: {
            select: {
              name: true,
              project: {
                select: { name: true, developer: { select: { name: true } } },
              },
            },
          },
        },
      },
    },
  },
} as const;
type Row = Prisma.ConversationGetPayload<{ select: typeof select }>;
type Actor = { id: string; role: string; developerId: string | null };
@Injectable()
export class MessagesService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}
  private run<T>(
    id: string,
    work: (tx: Prisma.TransactionClient, a: Actor) => Promise<T>,
  ) {
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(72460921)`;
      const actor = await tx.user.findUnique({
        where: { id },
        select: { id: true, role: true, isActive: true, developerId: true },
      });
      if (!actor?.isActive) throw new UnauthorizedException();
      // A revoked/reassigned handler must not strand the conversation or keep access.
      await tx.$executeRaw`UPDATE "Conversation" c SET "assignedAdminId"=NULL FROM "Apartment" a WHERE c."apartmentId"=a.id AND c."assignedAdminId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "User" u WHERE u.id=c."assignedAdminId" AND u."isActive"=true AND u.role='ADMIN' AND u."developerId"=a."developerId")`;
      return work(tx, actor);
    });
  }
  private company(a: Actor, c: Row) {
    return (
      a.role === 'ADMIN' &&
      a.developerId === c.apartment.developerId &&
      a.id !== c.buyerId
    );
  }
  private dto(c: Row, a: Actor) {
    return {
      id: c.id,
      apartmentId: c.apartmentId,
      buyerLabel: Array.from(c.buyer.email.split("@")[0]).slice(0, 9).join(""),
      apartment: `№ ${c.apartment.number} · ${c.apartment.floor.building.name} · ${c.apartment.floor.number} этаж`,
      project: c.apartment.floor.building.project.name,
      company: c.apartment.floor.building.project.developer.name,
      view:
        c.buyerId === a.id
          ? 'buyer'
          : c.assignedAdminId === a.id
            ? 'assigned'
            : 'queue',
      assigned: c.assignedAdminId !== null,
      updatedAt: c.updatedAt.toISOString(),
    };
  }
  private async thread(
    tx: Prisma.TransactionClient,
    a: Actor,
    id: string,
    queue = false,
  ) {
    const c = await tx.conversation.findUnique({ where: { id }, select });
    if (
      !c ||
      !(
        c.buyerId === a.id ||
        (this.company(a, c) &&
          (c.assignedAdminId === a.id || (queue && c.assignedAdminId === null)))
      )
    )
      throw new NotFoundException();
    return c;
  }
  lookup(id: string, apartmentId: string) {
    return this.run(id, async (tx, a) => {
      const c = await tx.conversation.findUnique({
        where: { buyerId_apartmentId: { buyerId: id, apartmentId } },
        select,
      });
      return c ? this.dto(c, a) : null;
    });
  }
  list(id: string, offset = 0) {
    if (!Number.isSafeInteger(offset) || offset < 0)
      throw new BadRequestException();
    return this.run(id, async (tx, a) => {
      const rows = await tx.conversation.findMany({
        where: {
          OR: [
            { buyerId: a.id },
            ...(a.role === 'ADMIN' && a.developerId
              ? [
                  {
                    apartment: { developerId: a.developerId },
                    OR: [{ assignedAdminId: a.id }, { assignedAdminId: null }],
                  },
                ]
              : []),
          ],
        },
        select,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        skip: offset,
        take: 51,
      });
      return {
        items: rows.slice(0, 50).map((c) => this.dto(c, a)),
        hasMore: rows.length > 50,
      };
    });
  }
  get(id: string, cid: string, before?: string) {
    if (before && !isUuid(before)) throw new BadRequestException();
    return this.run(id, async (tx, a) => {
      const c = await this.thread(tx, a, cid);
      const cursor = before
        ? await tx.message.findFirst({
            where: { id: before, conversationId: cid },
            select: { createdAt: true, id: true },
          })
        : null;
      if (before && !cursor) throw new NotFoundException();
      const rows = await tx.message.findMany({
        where: {
          conversationId: cid,
          ...(cursor
            ? {
                OR: [
                  { createdAt: { lt: cursor.createdAt } },
                  { createdAt: cursor.createdAt, id: { lt: cursor.id } },
                ],
              }
            : {}),
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 51,
        select: { id: true, text: true, side: true, createdAt: true },
      });
      return {
        conversation: this.dto(c, a),
        messages: rows
          .slice(0, 50)
          .reverse()
          .map((m) => ({ ...m, createdAt: m.createdAt.toISOString() })),
        hasMore: rows.length > 50,
      };
    });
  }
  private async write(
    tx: Prisma.TransactionClient,
    a: Actor,
    c: Row,
    b: ReturnType<typeof messageInput>,
  ) {
    const side = c.buyerId === a.id ? 'BUYER' : 'ADMIN';
    const existing = await tx.message.findUnique({
      where: {
        conversationId_clientId: { conversationId: c.id, clientId: b.clientId },
      },
    });
    if (existing) {
      if (existing.senderId !== a.id || existing.text !== b.text)
        throw new ConflictException({ code: 'MESSAGE_KEY_CONFLICT' });
      return this.dto(c, a);
    }
    if (
      (await tx.message.count({
        where: {
          senderId: a.id,
          createdAt: { gte: new Date(Date.now() - 60000) },
        },
      })) >= 20
    )
      throw new HttpException({ code: 'MESSAGE_RATE_LIMIT' }, 429);
    const message = await tx.message.create({
      data: { ...b, conversationId: c.id, senderId: a.id, side },
    });
    const updated = await tx.conversation.update({
      where: { id: c.id },
      data: { updatedAt: message.createdAt },
      select,
    });
    return this.dto(updated, a);
  }
  send(id: string, cid: string, value: unknown) {
    const b = messageInput(value);
    return this.run(id, async (tx, a) =>
      this.write(tx, a, await this.thread(tx, a, cid), b),
    );
  }
  start(id: string, apartmentId: string, value: unknown) {
    const b = messageInput(value);
    return this.run(id, async (tx, a) => {
      let c = await tx.conversation.findUnique({
        where: { buyerId_apartmentId: { buyerId: a.id, apartmentId } },
        select,
      });
      if (!c) {
        const apt = await tx.apartment.findFirst({
          where: {
            id: apartmentId,
            publicationStatus: 'PUBLISHED',
            floor: {
              building: {
                project: {
                  publicationStatus: 'PUBLISHED',
                  developer: { publicationStatus: 'PUBLISHED' },
                },
              },
            },
          },
          select: { developerId: true },
        });
        if (!apt) throw new NotFoundException();
        if (a.role === 'ADMIN' && a.developerId === apt.developerId)
          throw new ForbiddenException();
        if (
          !(await tx.user.findFirst({
            where: {
              role: 'ADMIN',
              isActive: true,
              developerId: apt.developerId,
            },
            select: { id: true },
          }))
        )
          throw new ConflictException({ code: 'NO_MESSAGE_ADMIN' });
        if (
          (await tx.conversation.count({
            where: {
              buyerId: a.id,
              createdAt: { gte: new Date(Date.now() - 86400000) },
            },
          })) >= 10
        )
          throw new HttpException({ code: 'MESSAGE_RATE_LIMIT' }, 429);
        c = await tx.conversation.create({
          data: { buyerId: a.id, apartmentId },
          select,
        });
      }
      return this.write(tx, a, c, b);
    });
  }
  claim(id: string, cid: string) {
    return this.run(id, async (tx, a) => {
      const c = await this.thread(tx, a, cid, true);
      if (!this.company(a, c)) throw new ForbiddenException();
      if (c.assignedAdminId && c.assignedAdminId !== a.id)
        throw new ConflictException({ code: 'CHAT_ASSIGNED' });
      const row = await tx.conversation.update({
        where: { id: cid },
        data: { assignedAdminId: a.id },
        select,
      });
      return this.dto(row, a);
    });
  }
  recipients(id: string, cid: string) {
    return this.run(id, async (tx, a) => {
      const c = await this.thread(tx, a, cid);
      if (!this.company(a, c) || c.assignedAdminId !== a.id)
        throw new ForbiddenException();
      return tx.user.findMany({
        where: {
          role: 'ADMIN',
          isActive: true,
          developerId: a.developerId,
          id: { notIn: [a.id, c.buyerId] },
        },
        select: { id: true, email: true },
        orderBy: { email: 'asc' },
      });
    });
  }
  transfer(id: string, cid: string, value: unknown) {
    const v = value as { adminId?: unknown };
    if (!v || !isUuid(v.adminId) || Object.keys(v).length !== 1)
      throw new BadRequestException();
    const target = v.adminId;
    return this.run(id, async (tx, a) => {
      const c = await this.thread(tx, a, cid);
      if (!this.company(a, c) || c.assignedAdminId !== a.id)
        throw new ForbiddenException();
      if (
        target === a.id ||
        target === c.buyerId ||
        !(await tx.user.findFirst({
          where: {
            id: target,
            role: 'ADMIN',
            isActive: true,
            developerId: a.developerId,
          },
          select: { id: true },
        }))
      )
        throw new BadRequestException();
      await tx.conversation.update({
        where: { id: cid },
        data: { assignedAdminId: target },
      });
      return { transferred: true };
    });
  }
}
