import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { DateTime } from 'luxon';
import { z } from 'zod';
import { UserRequest } from '../account/account';
import { Database, ownedMedication, Tx } from '../common/database';
import { instant, parse, scheduleSchema, tablets } from '../common/validation';
import { PharmacyModule } from '../pharmacy/pharmacy';
import { StockService } from '../pharmacy/stock';
import { datesForSchedule } from './rules';
@Injectable()
export class SchedulesService {
  constructor(
    @Inject(Database) private db: Database,
    @Inject(StockService) private stock: StockService,
  ) {}
  list(userId: string) {
    return this.db.schedule.findMany({
      where: { userId },
      include: { medication: true },
      orderBy: { startDate: 'desc' },
    });
  }
  preview(body: unknown) {
    const rule = parse(scheduleSchema, body);
    return datesForSchedule(
      rule,
      DateTime.fromISO(rule.startDate, { zone: rule.timezone }).plus({ days: 30 }),
    ).slice(0, 8);
  }
  create(userId: string, body: unknown) {
    const { confirmed: _confirmed, ...data } = parse(scheduleSchema, body);
    return this.db.forUser(userId, async (tx) => {
      await ownedMedication(tx, userId, data.medicationId);
      const schedule = await tx.schedule.create({ data: { ...data, userId } });
      await this.generate(tx, schedule.id);
      return schedule;
    });
  }
  async generate(tx: Tx, id: string) {
    const schedule = await tx.schedule.findUniqueOrThrow({ where: { id } });
    if (!schedule.active) return;
    const horizon = DateTime.max(
      DateTime.now().setZone(schedule.timezone),
      DateTime.fromISO(schedule.startDate, { zone: schedule.timezone }),
    )
      .plus({ days: 90 })
      .endOf('day');
    const last = await tx.occurrence.findFirst({
      where: { scheduleId: id },
      orderBy: { localDate: 'desc' },
    });
    const dates = datesForSchedule(schedule, horizon, last?.localDate);
    await tx.occurrence.createMany({
      data: dates.map((d) => ({ ...d, scheduleId: id })),
      skipDuplicates: true,
    });
  }
  finish(userId: string, id: string) {
    return this.db.forUser(userId, async (tx) => {
      const s = await tx.schedule.findFirst({ where: { id, userId } });
      if (!s) throw new NotFoundException('Расписание не найдено');
      await tx.occurrence.updateMany({
        where: { scheduleId: id, status: 'planned' },
        data: { status: 'cancelled' },
      });
      return tx.schedule.update({ where: { id }, data: { active: false } });
    });
  }
  complete(userId: string, id: string, body: unknown) {
    const data = parse(
      z.object({
        action: z.enum(['take', 'skip', 'link']),
        takenAt: instant.optional(),
        quantity: tablets.optional(),
        intakeId: z.string().uuid().optional(),
      }),
      body,
    );
    return this.db.forUser(userId, async (tx) => {
      const occurrence = await tx.occurrence.findFirst({
        where: { id, schedule: { userId } },
        include: { schedule: true, intake: true },
      });
      if (!occurrence) throw new NotFoundException('Событие не найдено');
      if (occurrence.status === 'taken') return occurrence; // retries cannot deduct twice
      if (occurrence.status !== 'planned')
        throw new ConflictException('Событие уже пропущено или отменено');
      if (data.action === 'skip')
        return tx.occurrence.update({ where: { id }, data: { status: 'skipped' } });
      let intakeId = data.intakeId;
      if (data.action === 'link') {
        const intake = intakeId
          ? await tx.intake.findFirst({
              where: {
                id: intakeId,
                medicationId: occurrence.schedule.medicationId,
                medication: { userId },
              },
              include: { occurrence: true },
            })
          : null;
        if (!intake) throw new BadRequestException('Выберите существующий приём этого препарата');
        if (intake.occurrence) throw new ConflictException('Приём уже связан с расписанием');
      } else {
        if (!data.takenAt || !data.quantity)
          throw new BadRequestException('Укажите фактические время и количество');
        intakeId = (
          await this.stock.take(tx, userId, {
            medicationId: occurrence.schedule.medicationId,
            takenAt: data.takenAt,
            quantity: data.quantity,
          })
        ).id;
      }
      return tx.occurrence.update({
        where: { id },
        data: { status: 'taken', intakeId },
        include: { intake: true },
      });
    });
  }
}
@Controller('schedules')
class SchedulesController {
  constructor(@Inject(SchedulesService) private service: SchedulesService) {}
  @Get() list(@Req() r: UserRequest) {
    return this.service.list(r.user.id);
  }
  @Post('preview') preview(@Body() b: unknown) {
    return this.service.preview(b);
  }
  @Post() create(@Req() r: UserRequest, @Body() b: unknown) {
    return this.service.create(r.user.id, b);
  }
  @Post(':id/finish') finish(@Req() r: UserRequest, @Param('id') id: string) {
    return this.service.finish(r.user.id, id);
  }
  @Post('occurrences/:id') complete(
    @Req() r: UserRequest,
    @Param('id') id: string,
    @Body() b: unknown,
  ) {
    return this.service.complete(r.user.id, id, b);
  }
}
@Module({
  imports: [PharmacyModule],
  controllers: [SchedulesController],
  providers: [SchedulesService],
  exports: [SchedulesService],
})
export class SchedulesModule {}
