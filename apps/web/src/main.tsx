import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { DateTime } from 'luxon';
import {
  Bell,
  BookOpen,
  ChartNoAxesCombined,
  CalendarClock,
  Pill,
  Leaf,
  LogOut,
  Settings,
  Plus,
} from 'lucide-react';
import { api, MonthData, User, Occurrence } from './api';
import { Field, Form, Modal, Empty } from './ui';
import { Diary, AttackForm, OccurrenceForm } from './pages/Diary';
import { Pharmacy } from './pages/Pharmacy';
import { Schedules } from './pages/Schedules';
import { Analytics } from './pages/Analytics';
import './style.css';
const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 15000 } } });
function Auth({ onDone }: { onDone: () => void }) {
  const [register, setRegister] = useState(false),
    [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [timezone, setTimezone] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone);
  return (
    <div className="auth">
      <section className="auth-intro">
        <div className="brand">
          <Leaf /> Тихий день
        </div>
        <h1>
          Больше ясности.
          <br />
          Больше спокойствия.
        </h1>
        <p>Личный дневник приступов, лекарств и назначений — всё в одном месте.</p>
        <div className="intro-card">
          <BookOpen size={32} />
          <p>
            Замечайте закономерности.
            <br />
            Сохраняйте важное для разговора с врачом.
          </p>
        </div>
        <small>Ваши записи доступны только в вашем аккаунте.</small>
      </section>
      <section className="auth-form">
        <div className="eyebrow">ВАШ ЛИЧНЫЙ ДНЕВНИК</div>
        <h2>{register ? 'Начнём с знакомства' : 'С возвращением'}</h2>
        <p className="muted">
          {register
            ? 'Создайте аккаунт, чтобы сохранить первую запись.'
            : 'Войдите, чтобы продолжить вести дневник.'}
        </p>
        <Form
          label={register ? 'Создать аккаунт' : 'Войти'}
          onSubmit={async () => {
            await api(`account/${register ? 'register' : 'login'}`, 'POST', {
              email,
              password,
              timezone,
            });
            onDone();
          }}
        >
          <Field label="Email">
            <input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Field label="Пароль">
            <input
              type="password"
              autoComplete={register ? 'new-password' : 'current-password'}
              required
              minLength={10}
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          {register && (
            <>
              <small>Не менее 10 символов</small>
              <Field label="Часовой пояс">
                <input
                  required
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  list="zones"
                />
              </Field>
              <Zones />
            </>
          )}
        </Form>
        <button className="text-button" onClick={() => setRegister(!register)}>
          {register ? 'Уже есть аккаунт? Войти' : 'Нет аккаунта? Зарегистрироваться'}
        </button>
      </section>
    </div>
  );
}
export function Zones() {
  return (
    <datalist id="zones">
      {[
        'Europe/Moscow',
        'Europe/Kaliningrad',
        'Asia/Yekaterinburg',
        'Asia/Novosibirsk',
        'Asia/Vladivostok',
        'Europe/Berlin',
        'America/New_York',
        'UTC',
      ].map((z) => (
        <option key={z}>{z}</option>
      ))}
    </datalist>
  );
}
function Application() {
  const qc = useQueryClient(),
    navigate = useNavigate();
  const userQuery = useQuery({ queryKey: ['me'], queryFn: () => api<User>('account/me') });
  const user = userQuery.data;
  const [month, setMonth] = useState(DateTime.now().toFormat('yyyy-MM'));
  useEffect(() => {
    if (user) setMonth(DateTime.now().setZone(user.timezone).toFormat('yyyy-MM'));
  }, [user?.id]);
  const [adding, setAdding] = useState(false),
    [settings, setSettings] = useState(false),
    [notifications, setNotifications] = useState(false),
    [occurrence, setOccurrence] = useState<Occurrence | null>(null);
  const [timezone, setTimezone] = useState('');
  const [error, setError] = useState('');
  const data = useQuery({
    queryKey: ['month', month, user?.timezone],
    queryFn: () => api<MonthData>(`analytics?month=${month}`),
    enabled: !!user,
  });
  const notices = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api<{ items: any[]; unread: number }>('notifications'),
    enabled: !!user,
    refetchInterval: 15000,
  });
  async function refresh() {
    await qc.invalidateQueries();
  }
  if (userQuery.isPending) return <Empty>Открываем дневник…</Empty>;
  if (!user)
    return (
      <Auth
        onDone={() => {
          void qc.invalidateQueries({ queryKey: ['me'] });
        }}
      />
    );
  return (
    <div className="shell">
      <aside className="sidebar">
        <NavLink className="brand" to="/">
          <Leaf /> Тихий день
        </NavLink>
        <div className="sidebar-caption">ДНЕВНИК МИГРЕНИ</div>
        <nav>
          {[
            ['/', 'Дневник', BookOpen],
            ['/analytics', 'Аналитика', ChartNoAxesCombined],
            ['/pharmacy', 'Аптечка', Pill],
            ['/schedules', 'Расписания', CalendarClock],
          ].map(([path, label, Icon]: any) => (
            <NavLink key={path} to={path} end>
              <Icon size={20} />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-note">
          <Leaf size={22} />
          <p>Маленькие записи помогают увидеть полную картину.</p>
        </div>
        <button
          className="profile"
          onClick={() => {
            setTimezone(user.timezone);
            setSettings(true);
          }}
        >
          <span className="avatar">{user.email[0].toUpperCase()}</span>
          <span>
            {user.email}
            <small>Мой профиль</small>
          </span>
          <Settings size={17} />
        </button>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <span>Пространство заботы о себе</span>
          <div>
            <span className="timezone">{user.timezone}</span>
            <button
              className="icon mobile-profile"
              aria-label="Мой профиль"
              onClick={() => {
                setTimezone(user.timezone);
                setSettings(true);
              }}
            >
              <Settings size={20} />
            </button>
            <button
              className="icon notification-button"
              aria-label={`Уведомления: ${notices.data?.unread ?? 0} непрочитанных`}
              onClick={() => setNotifications(true)}
            >
              <Bell size={21} />
              {!!notices.data?.unread && <b>{notices.data.unread}</b>}
            </button>
          </div>
        </header>
        <main>
          <Routes>
            <Route
              path="/"
              element={
                <>
                  <div className="page-heading">
                    <div>
                      <div className="eyebrow">ДЕНЬ ЗА ДНЁМ</div>
                      <h1>Мой дневник</h1>
                      <p>Как вы себя чувствуете? Сохраните то, что важно.</p>
                    </div>
                    <button className="primary" onClick={() => setAdding(true)}>
                      <Plus size={18} />
                      Записать приступ
                    </button>
                  </div>
                  <Diary
                    user={user}
                    month={month}
                    setMonth={setMonth}
                    data={data.data}
                    loading={data.isPending}
                    error={data.error?.message}
                    refresh={refresh}
                  />
                </>
              }
            />
            <Route
              path="/analytics"
              element={
                <Analytics
                  month={month}
                  setMonth={setMonth}
                  data={data.data}
                  loading={data.isPending}
                  error={data.error?.message}
                />
              }
            />
            <Route path="/pharmacy" element={<Pharmacy refresh={refresh} />} />
            <Route path="/schedules" element={<Schedules user={user} refresh={refresh} />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
          <div className="page-foot">Тихий день · Записи для вас и вашего лечащего врача</div>
        </main>
      </div>
      {adding && (
        <AttackForm
          user={user}
          day={DateTime.now().setZone(user.timezone).toISODate()!}
          close={() => setAdding(false)}
          saved={refresh}
        />
      )}
      {settings && (
        <Modal title="Мой профиль" onClose={() => setSettings(false)}>
          <p>{user.email}</p>
          <Form
            onSubmit={async () => {
              await api('account/me', 'PATCH', { timezone });
              await refresh();
              setSettings(false);
            }}
          >
            <Field label="Часовой пояс">
              <input
                required
                list="zones"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
              />
            </Field>
            <Zones />
            <p className="muted">
              Даты дневника и аналитики учитывают этот пояс. Уже созданные расписания сохраняют свой
              часовой пояс.
            </p>
          </Form>
          <button
            className="text-button"
            onClick={async () => {
              try {
                await api('account/logout', 'POST');
                await qc.cancelQueries();
                qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
                qc.setQueryData(['me'], null);
                setSettings(false);
                navigate('/');
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            <LogOut size={18} />
            Выйти из аккаунта
          </button>
          {error && <p role="alert">{error}</p>}
        </Modal>
      )}
      {notifications && (
        <Modal title="Уведомления" onClose={() => setNotifications(false)}>
          {notices.isPending ? (
            <Empty>Загрузка…</Empty>
          ) : notices.error ? (
            <p role="alert">{notices.error.message}</p>
          ) : !notices.data?.items.length ? (
            <Empty>Здесь появятся напоминания о приёмах и запасе таблеток.</Empty>
          ) : (
            notices.data.items.map((n) => (
              <article key={n.id} className="notice">
                <span className="tag">{n.read ? 'Прочитано' : 'Новое'}</span>
                <h3>{n.title}</h3>
                <p>{n.message}</p>
                <div className="actions">
                  <button
                    onClick={async () => {
                      try {
                        if (n.kind === 'stock') {
                          setNotifications(false);
                          navigate(`/pharmacy?buy=${n.targetId}`);
                        } else {
                          const o = await api<Occurrence | null>(
                            `notifications/occurrence/${n.targetId}`,
                          );
                          if (o) {
                            setOccurrence(o);
                            setNotifications(false);
                          }
                        }
                      } catch (e) {
                        setError((e as Error).message);
                      }
                    }}
                  >
                    {n.kind === 'stock' ? 'Добавить покупку' : 'Открыть приём'}
                  </button>
                  {!n.read && (
                    <button
                      className="text-button"
                      onClick={async () => {
                        await api(`notifications/${n.id}/read`, 'POST');
                        await refresh();
                      }}
                    >
                      Прочитано
                    </button>
                  )}
                </div>
              </article>
            ))
          )}
          {error && <p role="alert">{error}</p>}
        </Modal>
      )}
      {occurrence && (
        <OccurrenceForm
          occurrence={occurrence}
          user={user}
          close={() => setOccurrence(null)}
          saved={refresh}
        />
      )}
    </div>
  );
}
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <Application />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
