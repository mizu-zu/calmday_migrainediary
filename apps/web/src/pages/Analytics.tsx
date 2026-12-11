import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { MonthData } from '../api';
import { Empty } from '../ui';
import { MonthPicker } from './Diary';
export function Analytics({
  month,
  setMonth,
  data,
  loading,
  error,
}: {
  month: string;
  setMonth: (v: string) => void;
  data?: MonthData;
  loading: boolean;
  error?: string;
}) {
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">ВАШИ НАБЛЮДЕНИЯ</div>
          <h1>Аналитика</h1>
          <p>История самочувствия и фактического приёма лекарств.</p>
        </div>
        <MonthPicker month={month} setMonth={setMonth} />
      </div>
      {loading ? (
        <Empty>Собираем данные…</Empty>
      ) : error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : (
        data && (
          <>
            <div className="stats">
              <div className="stat">
                <div>
                  <span>Приступов</span>
                  <strong>{data.attackCount}</strong>
                </div>
              </div>
              <div className="stat">
                <div>
                  <span>С аурой</span>
                  <strong>{data.auraCount}</strong>
                </div>
              </div>
              <div className="stat">
                <div>
                  <span>Дней приёма триптанов</span>
                  <strong>{data.triptanDays}</strong>
                </div>
              </div>
            </div>
            {data.triptanWarning && (
              <div className="warning" role="status">
                Учтено {data.triptanDays} дней приёма триптанов за {month}. Это выше порога
                уведомления. Обсудите частоту приёма с лечащим врачом.
              </div>
            )}
            <div className="analytics-grid">
              <section className="card">
                <h2>Расход лекарств</h2>
                <p className="muted">Фактически принято, таблеток за месяц</p>
                {!data.consumption.length ? (
                  <Empty>В этом месяце пока нет записанных приёмов.</Empty>
                ) : (
                  <>
                    <div className="chart">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={data.consumption}
                          margin={{ top: 10, right: 10, bottom: 15, left: 0 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                          <YAxis allowDecimals={false} />
                          <Tooltip formatter={(v: number) => [`${v} табл.`, 'Принято']} />
                          <Bar
                            isAnimationActive={false}
                            dataKey="quantity"
                            fill="#5b8578"
                            radius={[6, 6, 0, 0]}
                            maxBarSize={56}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <table>
                      <thead>
                        <tr>
                          <th>Препарат</th>
                          <th>Таблеток</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.consumption.map((x) => (
                          <tr key={x.name}>
                            <td>{x.name}</td>
                            <td>{x.quantity}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}
                <p className="muted">
                  Включены приёмы из дневника и расписаний, в том числе вне учтённого запаса. Планы
                  и пропуски не учитываются.
                </p>
              </section>
              <section className="card">
                <h2>Приступы за 12 месяцев</h2>
                <p className="muted">Количество отдельных приступов</p>
                <div className="chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={data.trend}
                      margin={{ top: 10, right: 20, left: 0, bottom: 15 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        dataKey="month"
                        tick={{ fontSize: 12 }}
                        tickFormatter={(v) => v.slice(5)}
                      />
                      <YAxis allowDecimals={false} />
                      <Tooltip formatter={(v: number) => [v, 'Приступов']} />
                      <Line
                        isAnimationActive={false}
                        dataKey="count"
                        type="monotone"
                        stroke="#8c7ba9"
                        strokeWidth={3}
                        dot={{ r: 4 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <details>
                  <summary>Точные значения по месяцам</summary>
                  <table>
                    <thead>
                      <tr>
                        <th>Месяц</th>
                        <th>Приступов</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.trend.map((x) => (
                        <tr key={x.month}>
                          <td>{x.month}</td>
                          <td>{x.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
                <div className="gentle-note">
                  Несколько приёмов триптанов в один календарный день считаются одним днём.
                  Используется фактическое время приёма в часовом поясе профиля.
                </div>
              </section>
            </div>
          </>
        )
      )}
    </>
  );
}
