import 'reflect-metadata';
import { config } from 'dotenv';
config();
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Database } from '../src/common/database';
import { StockService } from '../src/pharmacy/stock';
import { PharmacyService } from '../src/pharmacy/pharmacy';
import { DiaryService } from '../src/diary/diary';
import { SchedulesService } from '../src/schedules/schedules';
import { NotificationWorker } from '../src/notifications/notifications';
import { AnalyticsService } from '../src/analytics/analytics';

test(
  'PostgreSQL: учёт, конкурентные запросы, расписания, уведомления и изоляция',
  { skip: !process.env.DATABASE_URL },
  async (t) => {
    const db = new Database();
    await db.$connect();
    const stock = new StockService(),
      pharmacy = new PharmacyService(db),
      diary = new DiaryService(db, stock),
      schedules = new SchedulesService(db, stock),
      worker = new NotificationWorker(db, schedules),
      analytics = new AnalyticsService(db);
    const owner = await db.user.create({
      data: {
        email: `test-${randomUUID()}@example.test`,
        password: 'not-a-login',
        timezone: 'Europe/Moscow',
      },
    });
    const other = await db.user.create({
      data: {
        email: `test-${randomUUID()}@example.test`,
        password: 'not-a-login',
        timezone: 'Europe/Moscow',
      },
    });
    const u = owner.id;
    let medId = '',
      attackId = '',
      scheduleId = '',
      occurrenceId = '';
    try {
      await t.test('6 таблеток → 5; редактирование → 2; удаление → 6', async () => {
        const med = await pharmacy.save(u, { name: 'Синтетический препарат', category: 'triptan' });
        medId = med.id;
        const pack = await pharmacy.addPack(u, medId, { purchasedOn: '2027-01-01', quantity: 6 });
        const attack = await diary.save(u, {
          startedAt: '2027-01-30T06:00:00Z',
          intensity: 5,
          aura: true,
          auraTypes: ['Зрительная', 'Сенсорная'],
          auraMinutes: 20,
          intakes: [{ medicationId: medId, takenAt: '2027-01-30T07:00:00Z', quantity: 1 }],
        });
        attackId = attack!.id;
        assert.equal((await db.pack.findUniqueOrThrow({ where: { id: pack.id } })).remaining, 5);
        await diary.save(
          u,
          {
            startedAt: '2027-01-30T06:00:00Z',
            intensity: 6,
            aura: false,
            intakes: [{ medicationId: medId, takenAt: '2027-01-30T07:00:00Z', quantity: 4 }],
          },
          attackId,
        );
        assert.equal((await db.pack.findUniqueOrThrow({ where: { id: pack.id } })).remaining, 2);
        assert.equal(await db.notification.count({ where: { userId: u, kind: 'stock' } }), 1);
        await assert.rejects(() =>
          pharmacy.changePack(u, pack.id, { purchasedOn: '2027-01-01', quantity: 100 }),
        );
        await diary.remove(u, attackId);
        assert.equal((await db.pack.findUniqueOrThrow({ where: { id: pack.id } })).remaining, 6);
      });
      await t.test(
        'Нехватка, FIFO между пачками, переход сразу к нулю, конкурентное списание',
        async () => {
          await pharmacy.addPack(u, medId, { purchasedOn: '2027-01-02', quantity: 3 });
          const make = () =>
            diary.save(u, {
              startedAt: '2027-01-30T06:00:00Z',
              intensity: 5,
              intakes: [{ medicationId: medId, takenAt: '2027-01-30T07:00:00Z', quantity: 6 }],
            });
          const [a, b] = await Promise.all([make(), make()]);
          const packs = await db.pack.findMany({ where: { medicationId: medId } });
          assert.ok(packs.every((p) => p.remaining === 0));
          const intakes = await db.intake.findMany({ where: { medicationId: medId } });
          assert.equal(
            intakes.reduce((s, i) => s + i.untracked, 0),
            3,
          );
          assert.equal(await db.notification.count({ where: { userId: u, kind: 'stock' } }), 2);
          await diary.remove(u, a!.id);
          await diary.remove(u, b!.id);
          assert.equal(
            (await db.pack.aggregate({ where: { medicationId: medId }, _sum: { remaining: true } }))
              ._sum.remaining,
            9,
          );
        },
      );
      await t.test(
        'Запланированное не расходует запас; генерация идемпотентна; подтверждение один раз',
        async () => {
          const schedule = await schedules.create(u, {
            medicationId: medId,
            quantity: 1,
            intervalDays: 2,
            localTime: '09:00',
            timezone: 'Europe/Moscow',
            startDate: '2027-01-30',
            endMode: 'duration',
            durationDays: 5,
            confirmed: true,
          });
          scheduleId = schedule.id;
          await db.forUser(u, (tx) => schedules.generate(tx, schedule.id));
          const occurrences = await db.occurrence.findMany({
            where: { scheduleId },
            orderBy: { dueAt: 'asc' },
          });
          assert.equal(occurrences.length, 3);
          occurrenceId = occurrences[0].id;
          assert.equal((await analytics.month(owner, '2027-01')).consumption.length, 0);
          await Promise.all([
            schedules.complete(u, occurrenceId, {
              action: 'take',
              takenAt: '2027-01-30T07:00:00Z',
              quantity: 1,
            }),
            schedules.complete(u, occurrenceId, {
              action: 'take',
              takenAt: '2027-01-30T07:00:00Z',
              quantity: 1,
            }),
          ]);
          assert.equal(await db.intake.count({ where: { medicationId: medId } }), 1);
          assert.equal((await analytics.month(owner, '2027-01')).consumption[0].quantity, 1);
          await schedules.complete(u, occurrences[1].id, { action: 'skip' });
          assert.equal((await analytics.month(owner, '2027-02')).consumption.length, 0);
        },
      );
      await t.test(
        'Связь с дневником не списывает повторно, редактирование сохраняет связь',
        async () => {
          const attack = await diary.save(u, {
            startedAt: '2027-02-03T06:00:00Z',
            intensity: 3,
            intakes: [{ medicationId: medId, takenAt: '2027-02-03T06:00:00Z', quantity: 1 }],
          });
          attackId = attack!.id;
          const o = await db.occurrence.findFirstOrThrow({
            where: { scheduleId, localDate: '2027-02-03' },
          });
          await schedules.complete(u, o.id, { action: 'link', intakeId: attack!.intakes[0].id });
          assert.equal(await db.intake.count({ where: { medicationId: medId } }), 2);
          await diary.save(
            u,
            {
              startedAt: '2027-02-03T06:00:00Z',
              intensity: 4,
              intakes: [
                {
                  sourceId: attack!.intakes[0].id,
                  medicationId: medId,
                  takenAt: '2027-02-03T08:00:00Z',
                  quantity: 2,
                },
              ],
            },
            attackId,
          );
          const linked = await db.occurrence.findUniqueOrThrow({
            where: { id: o.id },
            include: { intake: true },
          });
          assert.equal(linked.status, 'taken');
          assert.equal(linked.intake!.quantity, 2);
          await diary.remove(u, attackId);
          assert.equal(
            (await db.occurrence.findUniqueOrThrow({ where: { id: o.id } })).status,
            'planned',
          );
          await schedules.finish(u, scheduleId);
          assert.equal(
            (await db.occurrence.findUniqueOrThrow({ where: { id: o.id } })).status,
            'cancelled',
          );
          assert.equal(await db.intake.count({ where: { medicationId: medId } }), 1);
        },
      );
      await t.test(
        'События в прошлом создают напоминание один раз даже после повторного задания',
        async () => {
          const s = await schedules.create(u, {
            medicationId: medId,
            quantity: 1,
            intervalDays: 1,
            localTime: '09:00',
            timezone: 'Europe/Moscow',
            startDate: '2020-01-01',
            endMode: 'count',
            doseCount: 1,
            confirmed: true,
          });
          await worker.tick();
          await worker.tick();
          const o = await db.occurrence.findFirstOrThrow({ where: { scheduleId: s.id } });
          assert.equal(await db.notification.count({ where: { key: `due:${o.id}` } }), 1);
        },
      );
      await t.test('Чужие ID недоступны на всех границах записи', async () => {
        await assert.rejects(() =>
          pharmacy.addPack(other.id, medId, { purchasedOn: '2027-01-01', quantity: 6 }),
        );
        await assert.rejects(() => schedules.complete(other.id, occurrenceId, { action: 'skip' }));
        await assert.rejects(() => schedules.finish(other.id, scheduleId));
        const row = await db.intake.findFirstOrThrow({ where: { medicationId: medId } });
        await assert.rejects(() => diary.editIntake(other.id, row.id));
        const invalidAttack = () =>
          diary.save(other.id, {
            startedAt: '2027-01-01T00:00:00Z',
            intensity: 1,
            intakes: [{ medicationId: medId, takenAt: '2027-01-01T00:00:00Z', quantity: 1 }],
          });
        await assert.rejects(invalidAttack);
        assert.equal(await db.attack.count({ where: { userId: other.id } }), 0);
        assert.equal((await analytics.month(other, '2027-01')).intakes.length, 0);
      });
      await t.test(
        'Удаление фактического приёма не возобновляет завершённое расписание',
        async () => {
          const event = await db.occurrence.findUniqueOrThrow({ where: { id: occurrenceId } });
          await diary.editIntake(u, event.intakeId!);
          assert.equal(
            (await db.occurrence.findUniqueOrThrow({ where: { id: occurrenceId } })).status,
            'cancelled',
          );
        },
      );
    } finally {
      await db.occurrence.deleteMany({ where: { schedule: { userId: u } } });
      await db.schedule.deleteMany({ where: { userId: u } });
      await db.notification.deleteMany({ where: { userId: u } });
      await db.allocation.deleteMany({ where: { intake: { medication: { userId: u } } } });
      await db.intake.deleteMany({ where: { medication: { userId: u } } });
      await db.attack.deleteMany({ where: { userId: u } });
      await db.pack.deleteMany({ where: { medication: { userId: u } } });
      await db.medication.deleteMany({ where: { userId: u } });
      await db.user.deleteMany({ where: { id: { in: [u, other.id] } } });
      await db.$disconnect();
    }
  },
);
