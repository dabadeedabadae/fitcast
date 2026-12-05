import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, UseGuards } from '@nestjs/common';
import { ProblemStatus } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { STATUSES, UpdateProblemStatusDto } from '../reports/dto';
import { ReportsService } from '../reports/reports.service';
import { AdminGuard } from './admin.guard';
import { recommendationStats } from './recommendation-stats';

@Controller('admin')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminController {
  constructor(private readonly prisma: PrismaService, private readonly reports: ReportsService) {}

  @Get('overview')
  async overview() {
    const [users, wardrobeItems, savedOutfits, openReports] = await this.prisma.$transaction([
      this.prisma.user.count(),
      this.prisma.wardrobeItem.count(),
      this.prisma.savedOutfit.count(),
      this.prisma.problemReport.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS'] } } }),
    ]);
    return { users, wardrobeItems, savedOutfits, openReports };
  }

  @Get('recommendations/stats')
  async recommendationStats() {
    const [rows, saved] = await Promise.all([
      this.prisma.outfitFeedback.findMany({
        take: 50_000, orderBy: { createdAt: 'desc' },
        select: { userId: true, verdict: true, eventType: true, temperatureC: true, precipitation: true, score: true, itemIds: true, createdAt: true },
      }),
      this.prisma.savedOutfit.findMany({ select: { explanation: true, items: { select: { item: { select: { type: true } } } } } }),
    ]);
    const ids = [...new Set(rows.flatMap((r) => r.itemIds))];
    const items = ids.length ? await this.prisma.wardrobeItem.findMany({ where: { id: { in: ids } }, select: { id: true, type: true } }) : [];
    return recommendationStats(rows, new Map(items.map((i) => [i.id, i.type])), saved.map((s) => ({ fromRecommendation: !!s.explanation, itemTypes: s.items.map((i) => i.item.type) })));
  }

  @Get('reports')
  problemReports(@Query('status') status?: string) {
    if (status !== undefined && !STATUSES.includes(status as ProblemStatus)) throw new BadRequestException('Unknown status.');
    return this.reports.list(status as ProblemStatus | undefined);
  }

  @Patch('reports/:id')
  setReportStatus(@CurrentUser() admin: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProblemStatusDto) {
    return this.reports.setStatus(id, dto.status, admin.id);
  }

  @Get('users')
  users() {
    return this.prisma.user.findMany({
      take: 100,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true, email: true, isAdmin: true, createdAt: true,
        _count: { select: { wardrobeItems: true, savedOutfits: true } },
      },
    });
  }

  @Get('wardrobe')
  wardrobe() {
    return this.prisma.wardrobeItem.findMany({
      take: 100, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true, type: true, dominantColor: true, colorHex: true, fitTag: true, imageUrl: true, createdAt: true,
        user: { select: { email: true } } },
    });
  }
}
