import { BadRequestException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, ProblemStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProblemReportDto, cleanContext } from './dto';

export const DAILY_REPORT_LIMIT = 20;

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, dto: CreateProblemReportDto) {
    const context = cleanContext(dto.context);
    const itemIds = [...new Set(dto.itemIds ?? [])];
    if (itemIds.length) {
      const own = await this.prisma.wardrobeItem.count({ where: { userId, id: { in: itemIds } } });
      if (own !== itemIds.length) throw new BadRequestException('itemIds: only your own wardrobe items');
    }
    const since = new Date(Date.now() - 24 * 3600_000);
    if (await this.prisma.problemReport.count({ where: { userId, createdAt: { gte: since } } }) >= DAILY_REPORT_LIMIT) {
      throw new HttpException('Too many reports today. Please try again tomorrow.', HttpStatus.TOO_MANY_REQUESTS);
    }
    return this.prisma.problemReport.create({
      data: { userId, kind: dto.kind, message: dto.message, page: dto.page, itemIds, context: context ?? Prisma.DbNull },
      select: { id: true, kind: true, status: true, createdAt: true },
    });
  }

  mine(userId: string) {
    return this.prisma.problemReport.findMany({
      where: { userId }, take: 50, orderBy: { createdAt: 'desc' },
      select: { id: true, kind: true, message: true, page: true, status: true, createdAt: true, statusChangedAt: true },
    });
  }

  async list(status?: ProblemStatus) {
    const reports = await this.prisma.problemReport.findMany({
      where: status ? { status } : {}, take: 200, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true, kind: true, message: true, page: true, itemIds: true, context: true, status: true,
        createdAt: true, statusChangedAt: true,
        user: { select: { id: true, email: true } }, statusChangedBy: { select: { email: true } },
      },
    });
    const ids = [...new Set(reports.flatMap((r) => r.itemIds))];
    const items = ids.length ? await this.prisma.wardrobeItem.findMany({
      where: { id: { in: ids } }, select: { id: true, type: true, dominantColor: true, colorHex: true, imageUrl: true },
    }) : [];
    const byId = new Map(items.map((i) => [i.id, i]));
    const counts = await this.prisma.problemReport.groupBy({ by: ['status'], _count: { _all: true } });
    return {
      counts: Object.fromEntries(Object.values(ProblemStatus).map((s) => [s, counts.find((c) => c.status === s)?._count._all ?? 0])),
      reports: reports.map(({ itemIds, ...r }) => ({
        ...r, items: itemIds.map((id) => byId.get(id)).filter(Boolean), missingItems: itemIds.filter((id) => !byId.has(id)).length,
      })),
    };
  }

  async setStatus(id: string, status: ProblemStatus, adminId: string) {
    const found = await this.prisma.problemReport.findUnique({ where: { id }, select: { status: true } });
    if (!found) throw new NotFoundException('Report not found.');
    if (found.status === status) return { id, status };
    await this.prisma.problemReport.update({
      where: { id }, data: { status, statusChangedAt: new Date(), statusChangedById: adminId },
    });
    return { id, status };
  }
}
