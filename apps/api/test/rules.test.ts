import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DateTime } from 'luxon';
import { allocate } from '../src/pharmacy/stock';
import { datesForSchedule } from '../src/schedules/rules';
import { summarize } from '../src/analytics/analytics';
import { attackSchema, scheduleSchema } from '../src/common/validation';
import { extractedSchema } from '../src/prescriptions/prescriptions';
test('FIFO: 6 → 5; переход между пачками и нехватка', () => {
  assert.deepEqual(allocate(1, [{ id: 'a', remaining: 6 }]), {
    allocations: [{ packId: 'a', quantity: 1 }],
    untracked: 0,
  });
  assert.deepEqual(
    allocate(5, [
      { id: 'a', remaining: 2 },
      { id: 'b', remaining: 2 },
    ]),
    {
      allocations: [
        { packId: 'a', quantity: 2 },
        { packId: 'b', quantity: 2 },
      ],
      untracked: 1,
    },
  );
});
test('Два приступа за день; несколько типов ауры не удваивают счётчик', () => {
  const result = summarize([{ aura: true }, { aura: false }], [], 'Europe/Moscow');
  assert.equal(result.attackCount, 2);
  assert.equal(result.auraCount, 1);
  const a = attackSchema.parse({
    startedAt: '2027-03-05T09:00:00Z',
    intensity: 4,
    aura: false,
    auraTypes: ['Зрительная'],
    auraMinutes: 20,
  });
  assert.deepEqual(a.auraTypes, []);
  assert.equal(a.auraMinutes, null);
  assert.equal(
    attackSchema.safeParse({
      startedAt: '2027-03-05T09:00:00Z',
      intensity: 4,
      aura: true,
      auraTypes: [],
    }).success,
    false,
  );
});
test('Уникальные дни триптанов: граница 10/11, пояс и фактическое время', () => {
  const medication = { id: 'a', name: 'Тест', category: 'triptan' };
  const rows = Array.from({ length: 10 }, (_, i) => ({
    takenAt: new Date(`2027-03-${String(i + 1).padStart(2, '0')}T12:00:00Z`),
    quantity: 1,
    medication,
  }));
  rows.push({ ...rows[0], quantity: 2 });
  assert.equal(summarize([], rows, 'Europe/Moscow').triptanDays, 10);
  assert.equal(summarize([], rows, 'Europe/Moscow').triptanWarning, false);
  rows.push({ takenAt: new Date('2027-03-10T22:00:00Z'), quantity: 1, medication });
  const result = summarize([], rows, 'Europe/Moscow');
  assert.equal(result.triptanDays, 11);
  assert.equal(result.triptanWarning, true);
  assert.equal(result.consumption[0].quantity, 13);
});
test('Через день на границе месяца; первая дата входит в длительность', () => {
  const rule = {
    startDate: '2027-01-30',
    localTime: '09:00',
    timezone: 'Europe/Moscow',
    intervalDays: 2,
    endMode: 'duration',
    durationDays: 5,
  };
  assert.deepEqual(
    datesForSchedule(rule, DateTime.fromISO('2027-03-01')).map((d) => d.localDate),
    ['2027-01-30', '2027-02-01', '2027-02-03'],
  );
  assert.equal(
    datesForSchedule({ ...rule, endMode: 'count', doseCount: 2 }, DateTime.fromISO('2027-03-01'))
      .length,
    2,
  );
  assert.equal(
    datesForSchedule(
      { ...rule, endMode: 'date', endDate: '2027-02-01' },
      DateTime.fromISO('2027-03-01'),
    ).length,
    2,
  );
});
test('Смена DST сохраняет локальное время', () => {
  const rows = datesForSchedule(
    {
      startDate: '2027-03-13',
      localTime: '09:00',
      timezone: 'America/New_York',
      intervalDays: 1,
      endMode: 'count',
      doseCount: 3,
    },
    DateTime.fromISO('2027-03-20'),
  );
  assert.equal((rows[1].dueAt.getTime() - rows[0].dueAt.getTime()) / 3600000, 23);
  assert.ok(rows.every((r) => DateTime.fromJSDate(r.dueAt).setZone('America/New_York').hour === 9));
});
test('Неполный и невалидный вывод ИИ нельзя подтвердить как расписание', () => {
  assert.equal(extractedSchema.safeParse({ quantity: 1 }).success, false);
  const partial = {
    name: null,
    quantity: null,
    intervalDays: null,
    localTime: null,
    startDate: null,
    endMode: null,
    endDate: null,
    durationDays: null,
    doseCount: null,
    issues: ['Укажите поля вручную'],
  };
  assert.equal(extractedSchema.safeParse(partial).success, true);
  assert.equal(scheduleSchema.safeParse({ ...partial, confirmed: true }).success, false);
  const filled = {
    medicationId: 'e211a7db-6095-4861-a45d-b01b00e33b2a',
    quantity: 1,
    intervalDays: 2,
    localTime: '09:00',
    timezone: 'Europe/Moscow',
    startDate: '2027-03-05',
    endMode: 'duration',
    durationDays: 14,
    confirmed: true,
  };
  assert.equal(scheduleSchema.safeParse(filled).success, true);
  assert.equal(scheduleSchema.safeParse({ ...filled, confirmed: false }).success, false);
  assert.equal(
    scheduleSchema.safeParse({ ...filled, endMode: 'date', endDate: '2027-03-04' }).success,
    false,
  );
});
