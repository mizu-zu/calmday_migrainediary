import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DateTime } from 'luxon';
import { ChevronLeft, ChevronRight, Plus, Pencil, Trash2, Activity, Sparkles } from 'lucide-react';
import { api, Attack, Intake, Medication, MonthData, Occurrence, User } from '../api';
import { Empty, Field, Form, Modal, formatTime, localInput, statusName, utc } from '../ui';
export function MonthPicker({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  return (
    <div className="month-picker">
      <button
        className="icon"
        aria-label="Предыдущий месяц"
        onClick={() =>
          setMonth(
            DateTime.fromISO(month + '-01')
              .minus({ months: 1 })
              .toFormat('yyyy-MM'),
          )
        }
      >
        <ChevronLeft size={20} />
      </button>
      <label>
        <span className="sr-only">Месяц</span>
        <input
          type="month"
          required
          value={month}
          onChange={(e) => e.target.value && setMonth(e.target.value)}
        />
      </label>
      <button
        className="icon"
        aria-label="Следующий месяц"
        onClick={() =>
          setMonth(
            DateTime.fromISO(month + '-01')
              .plus({ months: 1 })
              .toFormat('yyyy-MM'),
          )
        }
      >
        <ChevronRight size={20} />
      </button>
    </div>
  );
}
export function Diary({
  user,
  month,
  setMonth,
  data,
  loading,
  error,
  refresh,
}: {
  user: User;
  month: string;
  setMonth: (v: string) => void;
  data?: MonthData;
  loading: boolean;
  error?: string;
  refresh: () => Promise<unknown>;
}) {
  const today = DateTime.now().setZone(user.timezone).toISODate()!;
  const [selected, setSelected] = useState(today),
    [editing, setEditing] = useState<Attack | null | undefined>(),
    [active, setActive] = useState<Occurrence | null>(null),
    [intake, setIntake] = useState<Intake | null>(null),
    [actionError, setActionError] = useState('');
  const day = selected.startsWith(month) ? selected : month + '-01';
  const start = DateTime.fromISO(month + '-01');
  const cells = Array.from(
    { length: Math.ceil((start.weekday - 1 + start.daysInMonth!) / 7) * 7 },
    (_, i) => start.minus({ days: start.weekday - 1 }).plus({ days: i }),
  );
  const dayOf = (iso: string) => DateTime.fromISO(iso).setZone(user.timezone).toISODate();
  const attacks = data?.attacks.filter((a) => dayOf(a.startedAt) === day) ?? [],
    occurrences = data?.occurrences.filter((o) => dayOf(o.dueAt) === day) ?? [],
    standalone =
      data?.intakes.filter((i) => !i.attackId && !i.occurrence && dayOf(i.takenAt) === day) ?? [];
  async function remove(a: Attack) {
    if (
      !confirm(
        'Удалить приступ и связанные приёмы? Списанные таблетки вернутся в пачки. События действующих расписаний снова станут запланированными; завершённых — отменёнными.',
      )
    )
      return;
    try {
      await api(`diary/${a.id}`, 'DELETE');
      await refresh();
    } catch (e) {
      setActionError((e as Error).message);
    }
  }
  return (
    <>
      <div className="stats">
        <div className="stat">
          <span className="stat-icon">
            <Activity />
          </span>
          <div>
            <span>Приступов за месяц</span>
            <strong>{data?.attackCount ?? '—'}</strong>
          </div>
        </div>
        <div className="stat">
          <span className="stat-icon lavender">
            <Sparkles />
          </span>
          <div>
            <span>Из них с аурой</span>
            <strong>{data?.auraCount ?? '—'}</strong>
          </div>
        </div>
        <div className="stat stat-note">
          <LeafIllustration />
          <p>
            Каждая запись — шаг
            <br />к пониманию себя.
          </p>
        </div>
      </div>
      <div className="diary-grid">
        <section className="card calendar">
          <header>
            <h2>Календарь самочувствия</h2>
            <MonthPicker month={month} setMonth={setMonth} />
          </header>
          {loading ? (
            <Empty>Загружаем записи…</Empty>
          ) : error ? (
            <p role="alert" className="error">
              {error}
            </p>
          ) : (
            <>
              <div className="weekdays">
                {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </div>
              <div className="calendar-grid">
                {cells.map((c) => {
                  const key = c.toISODate()!,
                    aa = data?.attacks.filter((a) => dayOf(a.startedAt) === key) ?? [],
                    oo =
                      data?.occurrences.filter(
                        (o) => dayOf(o.dueAt) === key && o.status === 'planned',
                      ) ?? [];
                  return (
                    <button
                      key={key}
                      className={`day ${c.month !== start.month ? 'outside' : ''} ${day === key ? 'selected' : ''} ${today === key ? 'today' : ''}`}
                      aria-pressed={day === key}
                      aria-label={`${key}: приступов ${aa.length}, с аурой ${aa.filter((a) => a.aura).length}, запланировано ${oo.length}`}
                      onClick={() => {
                        setSelected(key);
                        if (!key.startsWith(month)) setMonth(key.slice(0, 7));
                      }}
                    >
                      <span>{c.day}</span>
                      <div>
                        {!!aa.length && (
                          <small className="attack-mark">
                            {aa.length} приступ{aa.length === 1 ? '' : 'а'}
                          </small>
                        )}
                        {aa.some((a) => a.aura) && <small className="aura-mark">Аура</small>}
                        {!!oo.length && <small className="schedule-mark">{oo.length} приём</small>}
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="legend">
                <span>● Приступ</span>
                <span>✦ Аура</span>
                <span>◷ Приём по расписанию</span>
              </div>
            </>
          )}
        </section>
        <section className="card day-detail">
          <header>
            <div className="eyebrow">ВЫБРАННЫЙ ДЕНЬ</div>
            <h2>{DateTime.fromISO(day).setLocale('ru').toFormat('d MMMM')}</h2>
            <span className="muted">{DateTime.fromISO(day).setLocale('ru').toFormat('cccc')}</span>
          </header>
          {!attacks.length && !occurrences.length && !standalone.length && (
            <Empty>
              <BookIllustration />
              <h3>Пока нет записей</h3>
              <p>Добавьте приступ, если хотите сохранить его детали.</p>
            </Empty>
          )}
          {attacks.map((a) => (
            <article className="entry" key={a.id}>
              <div className="entry-heading">
                <b>{formatTime(a.startedAt, user.timezone)} · Приступ</b>
                <span className="pain">{a.intensity}/10</span>
              </div>
              <p>
                {[a.location, a.painType].filter(Boolean).join(' · ') ||
                  'Без дополнительных деталей'}
              </p>
              {a.aura && (
                <p className="tag">
                  Аура: {a.auraTypes.join(', ')} · {a.auraMinutes} мин.
                </p>
              )}
              {!!a.triggers.length && <p>Триггеры: {a.triggers.join(', ')}</p>}
              {a.menstruation && <p>Менструация: {a.menstruation}</p>}
              {a.notes && <p className="notes">{a.notes}</p>}
              {a.intakes.map((i) => (
                <p key={i.id} className="intake-line">
                  {i.medication.name} · {i.quantity} табл. · {formatTime(i.takenAt, user.timezone)}
                  <small>
                    Списано: {i.quantity - i.untracked}; вне запаса: {i.untracked}
                  </small>
                </p>
              ))}
              <div className="actions">
                <button className="text-button" onClick={() => setEditing(a)}>
                  <Pencil size={15} />
                  Изменить
                </button>
                <button
                  className="icon danger"
                  aria-label="Удалить приступ"
                  onClick={() => void remove(a)}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </article>
          ))}
          {occurrences.map((o) => (
            <article key={o.id} className="entry">
              <div className="entry-heading">
                <b>
                  {formatTime(o.dueAt, user.timezone)} · {o.schedule.medication.name}
                </b>
              </div>
              <p>
                {o.schedule.quantity} табл. · {statusName(o.status)}
              </p>
              {o.intake && (
                <p>
                  Фактически: {o.intake.quantity} табл. ·{' '}
                  {formatTime(o.intake.takenAt, user.timezone)}
                  <small>
                    Списано: {o.intake.quantity - o.intake.untracked}; вне запаса:{' '}
                    {o.intake.untracked}
                  </small>
                </p>
              )}
              {o.status === 'planned' && (
                <button onClick={() => setActive(o)}>Отметить приём</button>
              )}
              {o.intake && (
                <button
                  className="text-button"
                  onClick={() => setIntake({ ...o.intake!, medication: o.schedule.medication })}
                >
                  Изменить фактический приём
                </button>
              )}
            </article>
          ))}
          {standalone.map((i) => (
            <article className="entry" key={i.id}>
              <b>{i.medication.name}</b>
              <p>
                {i.quantity} табл. · {formatTime(i.takenAt, user.timezone)}
              </p>
              <button onClick={() => setIntake(i)}>Изменить приём</button>
            </article>
          ))}
          <button className="wide secondary" onClick={() => setEditing(null)}>
            <Plus size={17} />
            Добавить запись
          </button>
          {actionError && <p role="alert">{actionError}</p>}
        </section>
      </div>
      <section className="gentle-note">
        <Sparkles size={20} />
        <div>
          <b>Дневник помогает подготовиться к приёму врача</b>
          <p>
            Записывайте время, ощущения и принятые лекарства. Аналитика соберёт ваши наблюдения
            вместе.
          </p>
        </div>
      </section>
      {editing !== undefined && (
        <AttackForm
          user={user}
          day={day}
          attack={editing ?? undefined}
          close={() => setEditing(undefined)}
          saved={refresh}
        />
      )}{' '}
      {active && (
        <OccurrenceForm
          occurrence={active}
          user={user}
          close={() => setActive(null)}
          saved={refresh}
        />
      )}{' '}
      {intake && (
        <IntakeForm intake={intake} user={user} close={() => setIntake(null)} saved={refresh} />
      )}
    </>
  );
}
function LeafIllustration() {
  return (
    <svg width="60" height="60" viewBox="0 0 60 60" fill="none" aria-hidden="true">
      <path d="M17 46C40 47 49 23 43 10 24 11 8 24 17 46Z" fill="#d5e5dd" />
      <path
        d="M13 51 39 18M23 39 22 24M29 32 41 29"
        stroke="#517a67"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
function BookIllustration() {
  return <div className="empty-illustration">☷</div>;
}
export function AttackForm({
  user,
  day,
  attack,
  close,
  saved,
}: {
  user: User;
  day: string;
  attack?: Attack;
  close: () => void;
  saved: () => Promise<unknown>;
}) {
  const meds = useQuery({ queryKey: ['pharmacy'], queryFn: () => api<Medication[]>('pharmacy') });
  const [startedAt, setStartedAt] = useState(
      attack
        ? localInput(attack.startedAt, user.timezone)
        : `${day}T${DateTime.now().setZone(user.timezone).toFormat('HH:mm')}`,
    ),
    [intensity, setIntensity] = useState(attack?.intensity ?? 5),
    [location, setLocation] = useState(attack?.location ?? ''),
    [painType, setPainType] = useState(attack?.painType ?? ''),
    [aura, setAura] = useState(attack?.aura ?? false),
    [auraTypes, setAuraTypes] = useState(attack?.auraTypes ?? []),
    [auraMinutes, setAuraMinutes] = useState(attack?.auraMinutes ?? 20),
    [triggers, setTriggers] = useState(attack?.triggers ?? []),
    [custom, setCustom] = useState(''),
    [menstruation, setMenstruation] = useState(attack?.menstruation ?? ''),
    [notes, setNotes] = useState(attack?.notes ?? '');
  const [intakes, setIntakes] = useState(
    (attack?.intakes ?? []).map((i) => ({
      sourceId: i.id as string | undefined,
      medicationId: i.medicationId,
      quantity: i.quantity,
      takenAt: localInput(i.takenAt, user.timezone),
    })),
  );
  const toggle = (list: string[], value: string) =>
    list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
  return (
    <Modal title={attack ? 'Редактировать приступ' : 'Записать приступ'} onClose={close}>
      <Form
        onSubmit={async () => {
          await api(`diary${attack ? '/' + attack.id : ''}`, attack ? 'PATCH' : 'POST', {
            startedAt: utc(startedAt, user.timezone),
            intensity,
            location,
            painType,
            aura,
            auraTypes: aura ? auraTypes : [],
            auraMinutes: aura ? auraMinutes : null,
            triggers: [...new Set([...triggers, ...(custom.trim() ? [custom.trim()] : [])])],
            menstruation: menstruation || null,
            notes,
            intakes: intakes.map((i) => ({ ...i, takenAt: utc(i.takenAt, user.timezone) })),
          });
          await saved();
          close();
        }}
      >
        <p className="muted">Время в часовом поясе {user.timezone}</p>
        <Field label="Начало приступа *">
          <input
            type="datetime-local"
            required
            value={startedAt}
            onChange={(e) => setStartedAt(e.target.value)}
          />
        </Field>
        <Field label={`Интенсивность боли * · ${intensity} из 10`}>
          <input
            type="range"
            min="1"
            max="10"
            value={intensity}
            onChange={(e) => setIntensity(+e.target.value)}
          />
          <div className="range-labels">
            <span>1 · слабая</span>
            <span>10 · очень сильная</span>
          </div>
        </Field>
        <div className="form-grid">
          <Field label="Локализация">
            <input
              list="locations"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Выберите или укажите свою"
            />
            <datalist id="locations">
              {['Слева', 'Справа', 'С обеих сторон', 'Лоб', 'Затылок'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </datalist>
          </Field>
          <Field label="Тип боли">
            <input
              list="pain-types"
              value={painType}
              onChange={(e) => setPainType(e.target.value)}
              placeholder="Выберите или укажите свой"
            />
            <datalist id="pain-types">
              {['Пульсирующая', 'Давящая', 'Колющая'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </datalist>
          </Field>
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={aura}
            onChange={(e) => {
              setAura(e.target.checked);
              if (!e.target.checked) setAuraTypes([]);
            }}
          />
          Была аура
        </label>
        {aura && (
          <fieldset>
            <legend>Детали ауры</legend>
            <div className="checks">
              {['Зрительная', 'Сенсорная', 'Речевая'].map((v) => (
                <label className="check" key={v}>
                  <input
                    type="checkbox"
                    checked={auraTypes.includes(v)}
                    onChange={() => setAuraTypes(toggle(auraTypes, v))}
                  />
                  {v}
                </label>
              ))}
            </div>
            <Field label="Продолжительность, минут *">
              <input
                type="number"
                min="1"
                max="1440"
                required
                value={auraMinutes}
                onChange={(e) => setAuraMinutes(+e.target.value)}
              />
            </Field>
          </fieldset>
        )}
        <fieldset>
          <legend>Возможные триггеры</legend>
          <div className="checks">
            {[
              ...new Set(['Недосып', 'Стресс', 'Погода', 'Пропуск еды', 'Яркий свет', ...triggers]),
            ].map((v) => (
              <label className="check" key={v}>
                <input
                  type="checkbox"
                  checked={triggers.includes(v)}
                  onChange={() => setTriggers(toggle(triggers, v))}
                />
                {v}
              </label>
            ))}
          </div>
          <Field label="Свой вариант">
            <input maxLength={100} value={custom} onChange={(e) => setCustom(e.target.value)} />
          </Field>
        </fieldset>
        <fieldset>
          <legend>Принятые лекарства</legend>
          {meds.error && <p role="alert">{meds.error.message}</p>}
          {intakes.map((i, index) => (
            <div className="intake-row" key={index}>
              <Field label="Препарат *">
                <select
                  required
                  value={i.medicationId}
                  onChange={(e) =>
                    setIntakes(
                      intakes.map((x, j) =>
                        j === index ? { ...x, medicationId: e.target.value } : x,
                      ),
                    )
                  }
                >
                  <option value="">Выберите препарат</option>
                  {meds.data?.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Фактическое время *">
                <input
                  type="datetime-local"
                  required
                  value={i.takenAt}
                  onChange={(e) =>
                    setIntakes(
                      intakes.map((x, j) => (j === index ? { ...x, takenAt: e.target.value } : x)),
                    )
                  }
                />
              </Field>
              <Field label="Таблеток *">
                <input
                  type="number"
                  min="1"
                  max="1000"
                  required
                  value={i.quantity}
                  onChange={(e) =>
                    setIntakes(
                      intakes.map((x, j) =>
                        j === index ? { ...x, quantity: +e.target.value } : x,
                      ),
                    )
                  }
                />
              </Field>
              <button
                type="button"
                className="text-button danger"
                onClick={() => setIntakes(intakes.filter((_, j) => j !== index))}
              >
                Убрать приём
              </button>
            </div>
          ))}
          <button
            type="button"
            disabled={!meds.data?.length}
            onClick={() =>
              setIntakes([
                ...intakes,
                { sourceId: undefined, medicationId: '', quantity: 1, takenAt: startedAt },
              ])
            }
          >
            <Plus size={16} />
            Добавить приём
          </button>
          {!meds.data?.length && <p className="muted">Сначала добавьте препарат в аптечку.</p>}
          <p className="muted">
            Таблетки спишутся при сохранении. Нехватка запаса не помешает записать фактический
            приём.
          </p>
        </fieldset>
        <Field label="Менструация во время приступа">
          <select value={menstruation} onChange={(e) => setMenstruation(e.target.value)}>
            <option value="">Не указано</option>
            {['Да', 'Нет', 'Скоро начнётся'].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </Field>
        <Field label="Заметки">
          <textarea
            rows={3}
            maxLength={5000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>
      </Form>
    </Modal>
  );
}
export function OccurrenceForm({
  occurrence: o,
  user,
  close,
  saved,
}: {
  occurrence: Occurrence;
  user: User;
  close: () => void;
  saved: () => Promise<unknown>;
}) {
  const [action, setAction] = useState('take'),
    [takenAt, setTakenAt] = useState(localInput(DateTime.now().toISO()!, user.timezone)),
    [quantity, setQuantity] = useState(o.schedule.quantity),
    [intakeId, setIntakeId] = useState(''),
    [lookupMonth, setLookupMonth] = useState(
      DateTime.fromISO(o.dueAt).setZone(user.timezone).toFormat('yyyy-MM'),
    );
  const existing = useQuery({
    queryKey: ['month', lookupMonth, user.timezone],
    queryFn: () => api<MonthData>(`analytics?month=${lookupMonth}`),
    enabled: action === 'link',
  });
  return (
    <Modal title={o.schedule.medication.name} onClose={close}>
      <p>
        {o.localDate} · {o.schedule.localTime} ({o.schedule.timezone}) · {statusName(o.status)}
      </p>
      {o.status !== 'planned' ? (
        <Empty>Это событие уже обработано.</Empty>
      ) : (
        <Form
          label="Подтвердить"
          onSubmit={async () => {
            await api(`schedules/occurrences/${o.id}`, 'POST', {
              action,
              ...(action === 'take'
                ? { takenAt: utc(takenAt, user.timezone), quantity }
                : action === 'link'
                  ? { intakeId }
                  : {}),
            });
            await saved();
            close();
          }}
        >
          <Field label="Действие">
            <select value={action} onChange={(e) => setAction(e.target.value)}>
              <option value="take">Записать фактический приём</option>
              <option value="link">Связать с уже записанным приёмом</option>
              <option value="skip">Пропустить</option>
            </select>
          </Field>
          {action === 'take' && (
            <>
              <Field label={`Фактическое время (${user.timezone})`}>
                <input
                  type="datetime-local"
                  required
                  value={takenAt}
                  onChange={(e) => setTakenAt(e.target.value)}
                />
              </Field>
              <Field label="Таблеток">
                <input
                  type="number"
                  required
                  min="1"
                  max="1000"
                  value={quantity}
                  onChange={(e) => setQuantity(+e.target.value)}
                />
              </Field>
            </>
          )}
          {action === 'link' && (
            <>
              <Field label="Месяц фактического приёма">
                <input
                  type="month"
                  value={lookupMonth}
                  onChange={(e) => setLookupMonth(e.target.value)}
                />
              </Field>
              <Field label="Уже записанный приём">
                <select required value={intakeId} onChange={(e) => setIntakeId(e.target.value)}>
                  <option value="">Выберите приём</option>
                  {existing.data?.intakes
                    .filter((i) => i.medicationId === o.schedule.medicationId && !i.occurrence)
                    .map((i) => (
                      <option key={i.id} value={i.id}>
                        {localInput(i.takenAt, user.timezone).replace('T', ' ')} · {i.quantity}{' '}
                        табл.
                      </option>
                    ))}
                </select>
              </Field>
              <p className="muted">Повторного списания не будет.</p>
            </>
          )}
        </Form>
      )}
    </Modal>
  );
}
function IntakeForm({
  intake: i,
  user,
  close,
  saved,
}: {
  intake: Intake;
  user: User;
  close: () => void;
  saved: () => Promise<unknown>;
}) {
  const [takenAt, setTakenAt] = useState(localInput(i.takenAt, user.timezone)),
    [quantity, setQuantity] = useState(i.quantity),
    [error, setError] = useState('');
  return (
    <Modal title={`Приём: ${i.medication.name}`} onClose={close}>
      <Form
        onSubmit={async () => {
          await api(`diary/intakes/${i.id}`, 'PATCH', {
            medicationId: i.medicationId,
            takenAt: utc(takenAt, user.timezone),
            quantity,
          });
          await saved();
          close();
        }}
      >
        <Field label="Фактическое время">
          <input
            type="datetime-local"
            required
            value={takenAt}
            onChange={(e) => setTakenAt(e.target.value)}
          />
        </Field>
        <Field label="Количество таблеток">
          <input
            type="number"
            min="1"
            max="1000"
            required
            value={quantity}
            onChange={(e) => setQuantity(+e.target.value)}
          />
        </Field>
        <p>
          Списано: {i.quantity - i.untracked}; вне учтённого запаса: {i.untracked}.
        </p>
      </Form>
      <button
        className="text-button danger"
        onClick={async () => {
          if (
            !confirm(
              'Удалить приём? Таблетки вернутся в пачки. Событие действующего расписания станет запланированным; завершённого — отменённым.',
            )
          )
            return;
          try {
            await api(`diary/intakes/${i.id}`, 'DELETE');
            await saved();
            close();
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        Удалить приём
      </button>
      {error && <p role="alert">{error}</p>}
    </Modal>
  );
}
