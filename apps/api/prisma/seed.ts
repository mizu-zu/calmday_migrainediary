import 'reflect-metadata';
import { config } from 'dotenv';
config();
import { DateTime } from 'luxon';
import { Database } from '../src/common/database';
import { hashPassword } from '../src/account/account';
import { StockService } from '../src/pharmacy/stock';
import { PharmacyService } from '../src/pharmacy/pharmacy';
import { DiaryService } from '../src/diary/diary';
import { SchedulesService } from '../src/schedules/schedules';
async function seed() {
  const db = new Database();
  await db.$connect();
  try {
    const email = 'demo@example.test';
    if (await db.user.findUnique({ where: { email } })) {
      console.log('Демоаккаунт уже существует. Его данные не изменены.');
      return;
    }
    const user = await db.user.create({
      data: { email, password: hashPassword('DemoDiary2027!'), timezone: 'Europe/Moscow' },
    });
    const pharmacy = new PharmacyService(db),
      diary = new DiaryService(db, new StockService()),
      schedules = new SchedulesService(db, new StockService());
    const triptan = await pharmacy.save(user.id, {
      name: 'Суматриптан (демо)',
      category: 'triptan',
    });
    const other = await pharmacy.save(user.id, { name: 'Нуртек (демо)', category: 'other' });
    const now = DateTime.now().setZone(user.timezone),
      base = now.startOf('month');
    await pharmacy.addPack(user.id, triptan.id, {
      purchasedOn: base.minus({ months: 3 }).toISODate(),
      quantity: 30,
    });
    await pharmacy.addPack(user.id, triptan.id, {
      purchasedOn: base.minus({ months: 1 }).toISODate(),
      quantity: 6,
    });
    await pharmacy.addPack(user.id, other.id, { purchasedOn: base.toISODate(), quantity: 8 });
    for (let m = 3; m >= 0; m--) {
      const month = base.minus({ months: m });
      const count = m === 1 ? 11 : m === 0 ? Math.min(now.day, 4) : 6;
      for (let d = 0; d < count; d++) {
        const time = month.plus({ days: d }).set({ hour: 9 });
        await diary.save(user.id, {
          startedAt: time.toUTC().toISO(),
          intensity: 3 + (d % 5),
          location: d % 2 ? 'Справа' : 'Слева',
          painType: 'Пульсирующая',
          aura: d % 3 === 0,
          auraTypes: d % 3 === 0 ? ['Зрительная', 'Сенсорная'] : [],
          auraMinutes: d % 3 === 0 ? 20 : null,
          triggers: d % 2 ? ['Стресс'] : ['Недосып'],
          notes: 'Синтетическая запись для демонстрации дипломного проекта.',
          intakes: [
            {
              medicationId: triptan.id,
              takenAt: time.plus({ minutes: 30 }).toUTC().toISO(),
              quantity: 1,
            },
          ],
        });
      }
    }
    await schedules.create(user.id, {
      medicationId: other.id,
      quantity: 1,
      intervalDays: 2,
      localTime: '09:00',
      timezone: user.timezone,
      startDate: now.toISODate(),
      endMode: 'duration',
      durationDays: 14,
      confirmed: true,
    });
    console.log('Демоданные загружены. Email: demo@example.test; пароль: DemoDiary2027!');
    console.log(`Предупреждение по триптанам: ${base.minus({ months: 1 }).toFormat('yyyy-MM')}`);
  } finally {
    await db.$disconnect();
  }
}
void seed();
