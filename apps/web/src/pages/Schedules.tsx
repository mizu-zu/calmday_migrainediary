import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DateTime } from 'luxon';
import { CalendarClock, Plus, Sparkles } from 'lucide-react';
import { api, Medication, Schedule, User } from '../api';
import { Empty, Field, Form, Modal } from '../ui';
import { MedicationForm, PackForm } from './Pharmacy';
const endLabels: Record<string, string> = {
  date: 'До даты включительно',
  duration: 'Календарных дней',
  count: 'Количество приёмов',
  unlimited: 'Без даты окончания',
};
export function Schedules({ user, refresh }: { user: User; refresh: () => Promise<unknown> }) {
  const schedules = useQuery({
    queryKey: ['schedules'],
    queryFn: () => api<Schedule[]>('schedules'),
  });
  const [create, setCreate] = useState(false),
    [error, setError] = useState('');
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">В СВОЁ ВРЕМЯ</div>
          <h1>Расписания</h1>
          <p>Перенесите назначение врача в календарь.</p>
        </div>
        <button className="primary" onClick={() => setCreate(true)}>
          <Plus size={18} />
          Создать расписание
        </button>
      </div>
      <section className="gentle-note">
        <Sparkles size={24} />
        <div>
          <b>Из текста — в понятное расписание</b>
          <p>
            ИИ поможет разобрать назначение. Проверьте каждое поле перед подтверждением. Можно
            заполнить всё вручную.
          </p>
        </div>
      </section>
      {schedules.isPending ? (
        <Empty>Загружаем расписания…</Empty>
      ) : schedules.error ? (
        <p role="alert" className="error">
          {schedules.error.message}
        </p>
      ) : !schedules.data.length ? (
        <section className="card">
          <Empty>
            <CalendarClock size={36} />
            <h2>Пока нет расписаний</h2>
            <p>Добавьте схему приёма, которую назначил врач.</p>
            <button onClick={() => setCreate(true)}>Создать первое расписание</button>
          </Empty>
        </section>
      ) : (
        <div className="med-grid">
          {schedules.data.map((s) => (
            <section className="card" key={s.id}>
              <span className="tag">{s.active ? 'Действует' : 'Завершено'}</span>
              <h2>{s.medication.name}</h2>
              <p>
                {s.quantity} табл. · {s.intervalDays === 1 ? 'Ежедневно' : 'Через день'} ·{' '}
                {s.localTime}
              </p>
              <p className="muted">
                {s.timezone} · С {s.startDate}
              </p>
              <p>
                {endLabels[s.endMode]}{' '}
                {s.endMode === 'date'
                  ? s.endDate
                  : s.endMode === 'duration'
                    ? s.durationDays
                    : s.endMode === 'count'
                      ? s.doseCount
                      : ''}
              </p>
              {s.active && (
                <button
                  onClick={async () => {
                    if (
                      !confirm(
                        'Завершить расписание? Необработанные приёмы будут отменены, фактические приёмы сохранятся.',
                      )
                    )
                      return;
                    try {
                      await api(`schedules/${s.id}/finish`, 'POST');
                      await refresh();
                    } catch (e) {
                      setError((e as Error).message);
                    }
                  }}
                >
                  Завершить расписание
                </button>
              )}
            </section>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {create && <ScheduleForm user={user} close={() => setCreate(false)} saved={refresh} />}
    </>
  );
}
function ScheduleForm({
  user,
  close,
  saved,
}: {
  user: User;
  close: () => void;
  saved: () => Promise<unknown>;
}) {
  const meds = useQuery({ queryKey: ['pharmacy'], queryFn: () => api<Medication[]>('pharmacy') });
  const [medicationId, setMedicationId] = useState(''),
    [text, setText] = useState(''),
    [quantity, setQuantity] = useState(''),
    [intervalDays, setIntervalDays] = useState(''),
    [localTime, setLocalTime] = useState(''),
    [startDate, setStartDate] = useState(''),
    [endMode, setEndMode] = useState(''),
    [endDate, setEndDate] = useState(''),
    [durationDays, setDurationDays] = useState(''),
    [doseCount, setDoseCount] = useState(''),
    [timezone, setTimezone] = useState(user.timezone),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [issues, setIssues] = useState<string[]>([]),
    [preview, setPreview] = useState<{ localDate: string; dueAt: string }[]>([]),
    [newMed, setNewMed] = useState(false),
    [purchase, setPurchase] = useState(false),
    [source, setSource] = useState('Ручной ввод');
  const selectedMed = meds.data?.find((m) => m.id === medicationId);
  const body = () => ({
    medicationId,
    quantity: Number(quantity),
    intervalDays: Number(intervalDays),
    localTime,
    startDate,
    timezone,
    endMode,
    endDate: endMode === 'date' ? endDate : null,
    durationDays: endMode === 'duration' ? Number(durationDays) : null,
    doseCount: endMode === 'count' ? Number(doseCount) : null,
    confirmed: true,
  });
  async function extract() {
    setBusy(true);
    setError('');
    try {
      const result = await api('prescriptions/parse', 'POST', { text });
      const d = result.draft;
      setQuantity(d.quantity == null ? '' : String(d.quantity));
      setIntervalDays(d.intervalDays == null ? '' : String(d.intervalDays));
      setLocalTime(d.localTime ?? '');
      setStartDate(d.startDate ?? '');
      setEndMode(d.endMode ?? '');
      setEndDate(d.endDate ?? '');
      setDurationDays(d.durationDays == null ? '' : String(d.durationDays));
      setDoseCount(d.doseCount == null ? '' : String(d.doseCount));
      setIssues([
        ...d.issues,
        ...(d.name ? [`Название из текста: ${d.name}. Проверьте выбранный препарат.`] : []),
      ]);
      setSource('Черновик ИИ — требует проверки');
      setPreview([]);
      setConfirmed(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Новое расписание" onClose={close}>
      <div className="form-grid">
        <Field label="Препарат из аптечки *">
          <select required value={medicationId} onChange={(e) => setMedicationId(e.target.value)}>
            <option value="">Выберите препарат</option>
            {meds.data?.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="actions">
          <button onClick={() => setNewMed(true)}>Новый препарат</button>
          <button disabled={!selectedMed} onClick={() => setPurchase(true)}>
            Добавить пачку
          </button>
        </div>
      </div>
      <Field label="Назначение врача (необязательно)">
        <textarea
          rows={4}
          maxLength={6000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Например: по одной таблетке через день в 09:00, начиная с 5 марта 2027 года, на 14 дней"
        />
      </Field>
      <p className="muted">
        При нажатии «Разобрать» текст назначения будет отправлен настроенному ИИ-провайдеру. Не
        включайте ФИО и другие личные данные.
      </p>
      <button disabled={busy || text.trim().length < 5} onClick={() => void extract()}>
        <Sparkles size={17} />
        {busy ? 'Разбираем…' : 'Разобрать назначение'}
      </button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <hr />
      <div className="eyebrow">{source}</div>
      {!!issues.length && (
        <div className="warning">
          {issues.map((s, i) => (
            <p key={i}>{s}</p>
          ))}
        </div>
      )}
      <Form
        label="Подтвердить и создать расписание"
        onSubmit={async () => {
          if (!confirmed) throw new Error('Подтвердите, что проверили все поля назначения');
          await api('schedules', 'POST', body());
          await saved();
          close();
        }}
      >
        <div
          onChange={() => {
            setPreview([]);
            setConfirmed(false);
          }}
        >
          <div className="form-grid">
            <Field label="Таблеток за приём *">
              <input
                type="number"
                required
                min="1"
                max="1000"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </Field>
            <Field label="Периодичность *">
              <select
                required
                value={intervalDays}
                onChange={(e) => setIntervalDays(e.target.value)}
              >
                <option value="">Укажите</option>
                <option value="1">Ежедневно</option>
                <option value="2">Через день</option>
              </select>
            </Field>
            <Field label="Местное время *">
              <input
                type="time"
                required
                value={localTime}
                onChange={(e) => setLocalTime(e.target.value)}
              />
            </Field>
            <Field label="Дата начала *">
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </Field>
            <Field label="Часовой пояс *">
              <input required value={timezone} onChange={(e) => setTimezone(e.target.value)} />
            </Field>
            <Field label="Завершение *">
              <select required value={endMode} onChange={(e) => setEndMode(e.target.value)}>
                <option value="">Укажите условие</option>
                {Object.entries(endLabels).map(([v, label]) => (
                  <option value={v} key={v}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {endMode === 'date' && (
            <Field label="Последний день курса *">
              <input
                type="date"
                min={startDate}
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </Field>
          )}
          {endMode === 'duration' && (
            <Field label="Длительность в календарных днях *">
              <input
                type="number"
                min="1"
                max="3660"
                required
                value={durationDays}
                onChange={(e) => setDurationDays(e.target.value)}
              />
            </Field>
          )}
          {endMode === 'count' && (
            <Field label="Число приёмов *">
              <input
                type="number"
                min="1"
                max="3660"
                required
                value={doseCount}
                onChange={(e) => setDoseCount(e.target.value)}
              />
            </Field>
          )}
          {endMode === 'unlimited' && (
            <p className="warning">
              Расписание будет действовать без даты окончания, пока вы его не завершите.
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={async () => {
            setError('');
            try {
              setPreview(await api('schedules/preview', 'POST', body()));
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          Показать ближайшие даты
        </button>
        {!!preview.length && (
          <div className="preview-dates">
            {preview.map((p) => (
              <span className="tag" key={p.localDate}>
                {DateTime.fromISO(p.dueAt).setZone(timezone).toFormat('dd.MM.yyyy HH:mm')}
              </span>
            ))}
          </div>
        )}
        <label className="check confirm">
          <input
            type="checkbox"
            required
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          Я проверил(а) препарат, дозировку, даты и условие окончания по назначению врача.
        </label>
      </Form>
      {newMed && <MedicationForm close={() => setNewMed(false)} saved={saved} />}{' '}
      {purchase && selectedMed && (
        <PackForm medication={selectedMed} close={() => setPurchase(false)} saved={saved} />
      )}
    </Modal>
  );
}
