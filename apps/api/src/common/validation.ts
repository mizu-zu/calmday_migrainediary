import { BadRequestException } from '@nestjs/common';
import { DateTime } from 'luxon';
import { z } from 'zod';

export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success)
    throw new BadRequestException(
      result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
    );
  return result.data;
}
export const zone = z
  .string()
  .refine((v) => DateTime.now().setZone(v).isValid, 'Неизвестный часовой пояс');
export const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Нужна дата ГГГГ-ММ-ДД')
  .refine((v) => DateTime.fromISO(v).isValid, 'Некорректная дата');
export const instant = z
  .string()
  .datetime({ offset: true, message: 'Укажите дату и время с часовым поясом' });
export const tablets = z.number().int('Количество должно быть целым').min(1).max(1000);
export const intakeSchema = z.object({
  medicationId: z.string().uuid(),
  takenAt: instant,
  quantity: tablets,
});
export const attackSchema = z
  .object({
    startedAt: instant,
    intensity: z.number().int().min(1).max(10),
    location: z.string().max(200).default(''),
    painType: z.string().max(200).default(''),
    aura: z.boolean().default(false),
    auraTypes: z.array(z.enum(['Зрительная', 'Сенсорная', 'Речевая'])).default([]),
    auraMinutes: z.number().int().min(1).max(1440).nullable().default(null),
    triggers: z.array(z.string().min(1).max(100)).max(30).default([]),
    menstruation: z.enum(['Да', 'Нет', 'Скоро начнётся']).nullable().default(null),
    notes: z.string().max(5000).default(''),
    intakes: z
      .array(intakeSchema.extend({ sourceId: z.string().uuid().optional() }))
      .max(30)
      .default([]),
  })
  .superRefine((v, c) => {
    if (v.aura && (!v.auraTypes.length || !v.auraMinutes))
      c.addIssue({
        code: 'custom',
        path: ['aura'],
        message: 'Укажите тип и продолжительность ауры',
      });
  })
  .transform((v) => ({
    ...v,
    auraTypes: v.aura ? v.auraTypes : [],
    auraMinutes: v.aura ? v.auraMinutes : null,
  }));
export const scheduleSchema = z
  .object({
    medicationId: z.string().uuid(),
    quantity: tablets,
    intervalDays: z.union([z.literal(1), z.literal(2)]),
    localTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Укажите время ЧЧ:ММ'),
    timezone: zone,
    startDate: date,
    endMode: z.enum(['date', 'duration', 'count', 'unlimited']),
    endDate: date.nullable().optional(),
    durationDays: z.number().int().min(1).max(3660).nullable().optional(),
    doseCount: z.number().int().min(1).max(3660).nullable().optional(),
    confirmed: z.literal(true),
  })
  .superRefine((v, c) => {
    if (v.endMode === 'date' && (!v.endDate || v.endDate < v.startDate))
      c.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'Дата окончания должна быть не раньше начала',
      });
    if (v.endMode === 'duration' && !v.durationDays)
      c.addIssue({
        code: 'custom',
        path: ['durationDays'],
        message: 'Укажите длительность в календарных днях',
      });
    if (v.endMode === 'count' && !v.doseCount)
      c.addIssue({ code: 'custom', path: ['doseCount'], message: 'Укажите число приёмов' });
  });
