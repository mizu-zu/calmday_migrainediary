export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-Diary-Request': '1' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({ message: 'Сервер вернул некорректный ответ' }));
  if (!response.ok)
    throw new Error(
      Array.isArray(data.message)
        ? data.message.join('; ')
        : (data.message ?? 'Не удалось выполнить запрос'),
    );
  return data;
}
export type User = { id: string; email: string; timezone: string };
export type Medication = {
  id: string;
  name: string;
  category: string;
  packs: {
    id: string;
    purchasedOn: string;
    quantity: number;
    remaining: number;
    _count: { allocations: number };
  }[];
};
export type Intake = {
  id: string;
  medicationId: string;
  takenAt: string;
  quantity: number;
  untracked: number;
  medication: Medication;
  occurrence?: { id: string } | null;
  attackId?: string | null;
};
export type Attack = {
  id: string;
  startedAt: string;
  intensity: number;
  location: string;
  painType: string;
  aura: boolean;
  auraTypes: string[];
  auraMinutes: number | null;
  triggers: string[];
  menstruation: string | null;
  notes: string;
  intakes: Intake[];
};
export type Schedule = {
  id: string;
  medicationId: string;
  medication: Medication;
  quantity: number;
  intervalDays: number;
  localTime: string;
  timezone: string;
  startDate: string;
  endMode: string;
  endDate?: string;
  durationDays?: number;
  doseCount?: number;
  active: boolean;
};
export type Occurrence = {
  id: string;
  dueAt: string;
  localDate: string;
  status: string;
  intakeId?: string;
  schedule: Schedule;
  intake?: Intake;
};
export type MonthData = {
  month: string;
  attacks: Attack[];
  intakes: Intake[];
  occurrences: Occurrence[];
  attackCount: number;
  auraCount: number;
  triptanDays: number;
  triptanWarning: boolean;
  consumption: { name: string; quantity: number }[];
  trend: { month: string; count: number }[];
};
