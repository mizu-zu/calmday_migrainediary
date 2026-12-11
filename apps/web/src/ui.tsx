import {
  Children,
  cloneElement,
  FormEvent,
  isValidElement,
  ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { X } from 'lucide-react';
import { DateTime } from 'luxon';
export function Field({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {Children.map(children, (child) =>
        isValidElement<{ id?: string }>(child) &&
        typeof child.type === 'string' &&
        ['input', 'select', 'textarea'].includes(child.type)
          ? cloneElement(child, { id })
          : child,
      )}
    </div>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={ref} onCancel={onClose}>
      <header>
        <h2>{title}</h2>
        <button className="icon" type="button" aria-label="Закрыть" onClick={onClose}>
          <X size={20} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function Form({
  children,
  onSubmit,
  label = 'Сохранить',
}: {
  children: ReactNode;
  onSubmit: () => Promise<unknown>;
  label?: string;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSubmit();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit}>
      {children}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <footer>
        <button className="primary" disabled={busy}>
          {busy ? 'Сохраняем…' : label}
        </button>
      </footer>
    </form>
  );
}
export const localInput = (iso: string, zone: string) =>
  DateTime.fromISO(iso).setZone(zone).toFormat("yyyy-MM-dd'T'HH:mm");
export function utc(value: string, zone: string) {
  const d = DateTime.fromISO(value, { zone });
  if (!d.isValid) throw new Error('Проверьте дату и время');
  return d.toUTC().toISO()!;
}
export const formatTime = (iso: string, zone: string) =>
  DateTime.fromISO(iso).setZone(zone).toFormat('HH:mm');
export const categoryName = (value: string) =>
  ({ triptan: 'Триптан', other: 'Другой', unknown: 'Не указано' })[value] ?? value;
export const statusName = (value: string) =>
  ({ planned: 'Запланирован', taken: 'Принят', skipped: 'Пропущен', cancelled: 'Отменён' })[
    value
  ] ?? value;
