import {
  Controller,
  Get,
  Inject,
  Injectable,
  Module,
  OnModuleDestroy,
  OnModuleInit,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { UserRequest } from '../account/account';
import { Database } from '../common/database';
import { SchedulesModule, SchedulesService } from '../schedules/schedules';
@Injectable()
export class NotificationWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private busy = false;
  constructor(
    @Inject(Database) private db: Database,
    @Inject(SchedulesService) private schedules: SchedulesService,
  ) {}
  onModuleInit() {
    this.timer = setInterval(
      () => void this.tick().catch(() => console.error('Не удалось выполнить фоновое задание')),
      30000,
    );
    void this.tick().catch(() => console.error('Не удалось выполнить фоновое задание'));
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      const users = await this.db.user.findMany({ select: { id: true } });
      for (const u of users)
        await this.db.forUser(u.id, async (tx) => {
          const schedules = await tx.schedule.findMany({ where: { userId: u.id, active: true } });
          for (const s of schedules) await this.schedules.generate(tx, s.id);
          const due = await tx.occurrence.findMany({
            where: {
              schedule: { userId: u.id, active: true },
              status: 'planned',
              dueAt: { lte: new Date() },
            },
            include: { schedule: { include: { medication: true } } },
          });
          for (const d of due)
            await tx.notification.upsert({
              where: { key: `due:${d.id}` },
              update: {},
              create: {
                userId: u.id,
                key: `due:${d.id}`,
                kind: 'reminder',
                title: 'Пора принять препарат',
                message: `${d.schedule.medication.name} · ${d.schedule.quantity} табл. · ${d.localDate}, ${d.schedule.localTime} (${d.schedule.timezone})`,
                targetId: d.id,
              },
            });
        });
      await this.db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    } finally {
      this.busy = false;
    }
  }
}
@Controller('notifications')
class NotificationsController {
  constructor(@Inject(Database) private db: Database) {}
  @Get() async list(@Req() r: UserRequest) {
    const items = await this.db.notification.findMany({
      where: { userId: r.user.id },
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
    const unread = await this.db.notification.count({ where: { userId: r.user.id, read: false } });
    return { items, unread };
  }
  @Post(':id/read') read(@Req() r: UserRequest, @Param('id') id: string) {
    return this.db.notification.updateMany({
      where: { userId: r.user.id, id },
      data: { read: true },
    });
  }
  @Get('occurrence/:id') occurrence(@Req() r: UserRequest, @Param('id') id: string) {
    return this.db.occurrence.findFirst({
      where: { id, schedule: { userId: r.user.id } },
      include: { schedule: { include: { medication: true } } },
    });
  }
}
@Module({
  imports: [SchedulesModule],
  controllers: [NotificationsController],
  providers: [NotificationWorker],
})
export class NotificationsModule {}
