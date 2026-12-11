import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { DateTime } from 'luxon';
import { Plus, Pill, Pencil } from 'lucide-react';
import { api, Medication } from '../api';
import { categoryName, Empty, Field, Form, Modal } from '../ui';
export function Pharmacy({ refresh }: { refresh: () => Promise<unknown> }) {
  const meds = useQuery({ queryKey: ['pharmacy'], queryFn: () => api<Medication[]>('pharmacy') });
  const [params, setParams] = useSearchParams();
  const [edit, setEdit] = useState<Medication | null | undefined>(),
    [buy, setBuy] = useState<string | null>(null),
    [pack, setPack] = useState<{ med: Medication; pack: Medication['packs'][number] } | null>(null),
    [error, setError] = useState('');
  const buyId = buy ?? params.get('buy');
  const buying = meds.data?.find((m) => m.id === buyId);
  const closeBuy = () => {
    setBuy(null);
    setParams({});
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">ВСЁ ПОД РУКОЙ</div>
          <h1>Моя аптечка</h1>
          <p>Покупки, остатки и история расхода таблеток.</p>
        </div>
        <button className="primary" onClick={() => setEdit(null)}>
          <Plus size={18} />
          Добавить препарат
        </button>
      </div>
      {meds.isPending ? (
        <Empty>Загружаем аптечку…</Empty>
      ) : meds.error ? (
        <p role="alert" className="error">
          {meds.error.message}
        </p>
      ) : !meds.data.length ? (
        <section className="card">
          <Empty>
            <Pill size={36} />
            <h2>Соберите свою аптечку</h2>
            <p>Добавьте препарат, а затем зарегистрируйте купленные пачки.</p>
            <button onClick={() => setEdit(null)}>Добавить первый препарат</button>
          </Empty>
        </section>
      ) : (
        <div className="med-grid">
          {meds.data.map((m) => (
            <section className="card medication" key={m.id}>
              <header>
                <span className="med-icon">
                  <Pill />
                </span>
                <div>
                  <h2>{m.name}</h2>
                  <span className="tag">{categoryName(m.category)}</span>
                </div>
                <button
                  className="icon"
                  aria-label={`Изменить ${m.name}`}
                  onClick={() => setEdit(m)}
                >
                  <Pencil size={17} />
                </button>
              </header>
              <div className="stock-total">
                <strong>{m.packs.reduce((s, p) => s + p.remaining, 0)}</strong>
                <span>таблеток в запасе</span>
              </div>
              {!m.packs.length ? (
                <p className="muted">Покупок пока нет</p>
              ) : (
                m.packs.map((p) => (
                  <article className="pack" key={p.id}>
                    <div>
                      <b>Покупка {DateTime.fromISO(p.purchasedOn).toFormat('dd.MM.yyyy')}</b>
                      <p>
                        {p.remaining} из {p.quantity} табл.
                      </p>
                      <progress
                        value={p.remaining}
                        max={p.quantity}
                        aria-label={`Осталось ${p.remaining} из ${p.quantity}`}
                      />
                      {p._count.allocations > 0 && (
                        <small>
                          Есть списания: изменение пачки заблокировано, чтобы сохранить учёт.
                        </small>
                      )}
                    </div>
                    <div className="actions">
                      <button
                        className="text-button"
                        disabled={p._count.allocations > 0}
                        onClick={() => setPack({ med: m, pack: p })}
                      >
                        Изменить
                      </button>
                      <button
                        className="text-button danger"
                        disabled={p._count.allocations > 0}
                        onClick={async () => {
                          if (!confirm('Удалить эту покупку из аптечки?')) return;
                          try {
                            await api(`pharmacy/packs/${p.id}`, 'DELETE');
                            await refresh();
                          } catch (e) {
                            setError((e as Error).message);
                          }
                        }}
                      >
                        Удалить
                      </button>
                    </div>
                  </article>
                ))
              )}
              <button className="wide secondary" onClick={() => setBuy(m.id)}>
                <Plus size={17} />
                Добавить покупку
              </button>
            </section>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {edit !== undefined && (
        <MedicationForm
          medication={edit ?? undefined}
          close={() => setEdit(undefined)}
          saved={refresh}
        />
      )}{' '}
      {buying && <PackForm medication={buying} close={closeBuy} saved={refresh} />}{' '}
      {pack && (
        <PackForm
          medication={pack.med}
          pack={pack.pack}
          close={() => setPack(null)}
          saved={refresh}
        />
      )}
    </>
  );
}
export function MedicationForm({
  medication,
  close,
  saved,
}: {
  medication?: Medication;
  close: () => void;
  saved: () => Promise<unknown>;
}) {
  const [name, setName] = useState(medication?.name ?? ''),
    [category, setCategory] = useState(medication?.category ?? 'unknown');
  return (
    <Modal title={medication ? 'Изменить препарат' : 'Новый препарат'} onClose={close}>
      <Form
        onSubmit={async () => {
          await api(
            `pharmacy${medication ? '/' + medication.id : ''}`,
            medication ? 'PATCH' : 'POST',
            { name, category },
          );
          await saved();
          close();
        }}
      >
        <Field label="Название препарата">
          <input required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Категория">
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="unknown">Не указано</option>
            <option value="triptan">Триптан</option>
            <option value="other">Другой</option>
          </select>
        </Field>
        <p className="muted">
          Категорию выбираете вы. Она используется для подсчёта дней приёма триптанов. Изменение
          категории пересчитает аналитику прошлых приёмов.
        </p>
      </Form>
    </Modal>
  );
}
export function PackForm({
  medication,
  pack,
  close,
  saved,
}: {
  medication: Medication;
  pack?: Medication['packs'][number];
  close: () => void;
  saved: () => Promise<unknown>;
}) {
  const [purchasedOn, setPurchasedOn] = useState(pack?.purchasedOn ?? DateTime.now().toISODate()!),
    [quantity, setQuantity] = useState(pack?.quantity ?? 6);
  return (
    <Modal title={pack ? 'Изменить покупку' : 'Добавить покупку'} onClose={close}>
      <p>
        <b>{medication.name}</b>
      </p>
      <Form
        onSubmit={async () => {
          await api(
            pack ? `pharmacy/packs/${pack.id}` : `pharmacy/${medication.id}/packs`,
            pack ? 'PATCH' : 'POST',
            { purchasedOn, quantity },
          );
          await saved();
          close();
        }}
      >
        <Field label="Дата покупки">
          <input
            type="date"
            required
            value={purchasedOn}
            onChange={(e) => setPurchasedOn(e.target.value)}
          />
        </Field>
        <Field label="Количество таблеток в пачке">
          <input
            type="number"
            required
            min="1"
            max="1000"
            value={quantity}
            onChange={(e) => setQuantity(+e.target.value)}
          />
        </Field>
        <p className="muted">
          Для каждой купленной пачки добавьте отдельную запись. Размер пачки не определяет
          длительность назначения.
        </p>
      </Form>
    </Modal>
  );
}
