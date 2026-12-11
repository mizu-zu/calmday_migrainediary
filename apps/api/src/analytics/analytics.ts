import { Controller, Get, Inject, Injectable, Module, Query, Req } from '@nestjs/common';
import { DateTime } from 'luxon';
import { z } from 'zod';
import { UserRequest } from '../account/account';
import { Database } from '../common/database';
import { parse } from '../common/validation';
export function summarize(
  attacks: { aura: boolean }[],
  intakes: {
    takenAt: Date;
    quantity: number;
    medication: { id: string; name: string; category: string };
  }[],
  timezone: string,
) {
  const days = new Set<string>();
  const consumption = new Map<string, { name: string; quantity: number }>();
  for (const i of intakes) {
    if (i.medication.category === 'triptan')
      days.add(DateTime.fromJSDate(i.takenAt).setZone(timezone).toISODate()!);
    const item = consumption.get(i.medication.id) ?? { name: i.medication.name, quantity: 0 };
    item.quantity += i.quantity;
    consumption.set(i.medication.id, item);
  }
  return {
    attackCount: attacks.length,
    auraCount: attacks.filter((a) => a.aura).length,
    triptanDays: days.size,
    triptanWarning: days.size > 10,
    consumption: [...consumption.values()],
  };
}
@Injectable()
export class AnalyticsService {
  constructor(@Inject(Database) private db: Database) {}
  async month(user: { id: string; timezone: string }, value: unknown) {
    const month = parse(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), value);
    const start = DateTime.fromISO(`${month}-01`, { zone: user.timezone });
    const end = start.plus({ months: 1 });
    const range = { gte: start.toJSDate(), lt: end.toJSDate() };
    return this.db.$transaction(
      async (tx) => {
        const attacks = await tx.attack.findMany({
          where: { userId: user.id, startedAt: range },
          include: { intakes: { include: { medication: true, occurrence: true } } },
          orderBy: { startedAt: 'asc' },
        });
        const intakes = await tx.intake.findMany({
          where: { medication: { userId: user.id }, takenAt: range },
          include: { medication: true, occurrence: true },
          orderBy: { takenAt: 'asc' },
        });
        const occurrences = await tx.occurrence.findMany({
          where: { schedule: { userId: user.id }, dueAt: range },
          include: { schedule: { include: { medication: true } }, intake: true },
          orderBy: { dueAt: 'asc' },
        });
        const history = await tx.attack.findMany({
          where: {
            userId: user.id,
            startedAt: { gte: start.minus({ months: 11 }).toJSDate(), lt: end.toJSDate() },
          },
          select: { startedAt: true },
        });
        const counts = new Map<string, number>();
        for (const a of history) {
          const key = DateTime.fromJSDate(a.startedAt).setZone(user.timezone).toFormat('yyyy-MM');
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
        const trend = Array.from({ length: 12 }, (_, i) => {
          const key = start.minus({ months: 11 - i }).toFormat('yyyy-MM');
          return { month: key, count: counts.get(key) ?? 0 };
        });
        return {
          month,
          attacks,
          intakes,
          occurrences,
          trend,
          ...summarize(attacks, intakes, user.timezone),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
}
@Controller('analytics')
class AnalyticsController {
  constructor(@Inject(AnalyticsService) private service: AnalyticsService) {}
  @Get() month(@Req() r: UserRequest, @Query('month') m: string) {
    return this.service.month(r.user, m);
  }
}
@Module({
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}
