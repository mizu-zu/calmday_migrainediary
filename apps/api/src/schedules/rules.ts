import { DateTime } from 'luxon';
export type ScheduleRule = {
  startDate: string;
  localTime: string;
  timezone: string;
  intervalDays: number;
  endMode: string;
  endDate?: string | null;
  durationDays?: number | null;
  doseCount?: number | null;
};
export function datesForSchedule(rule: ScheduleRule, horizon: DateTime, after?: string) {
  const start = DateTime.fromISO(`${rule.startDate}T${rule.localTime}`, { zone: rule.timezone });
  const result: { localDate: string; dueAt: Date }[] = [];
  const firstIndex = after
    ? Math.floor(
        DateTime.fromISO(after, { zone: rule.timezone })
          .startOf('day')
          .diff(start.startOf('day'), 'days').days / rule.intervalDays,
      ) + 1
    : 0;
  for (let index = firstIndex; index < firstIndex + 10000; index++) {
    // Calendar arithmetic keeps local time stable across DST transitions.
    const at = start.plus({ days: index * rule.intervalDays });
    if (at > horizon) break;
    if (rule.endMode === 'date' && at.toISODate()! > rule.endDate!) break;
    if (rule.endMode === 'duration' && index * rule.intervalDays >= rule.durationDays!) break;
    if (rule.endMode === 'count' && index >= rule.doseCount!) break;
    result.push({ localDate: at.toISODate()!, dueAt: at.toUTC().toJSDate() });
  }
  return result;
}
