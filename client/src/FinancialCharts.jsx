import { Skeleton } from './Feedback.jsx';

import { cash, hasPermission } from './formatters.js';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { useEffect, useState } from 'react';
import api from './api.js';
import { ErrorNotice } from './Feedback.jsx';

export default function FinancialCharts({ refreshKey, viewMode, permissions, location }) {
  const [analytics, setAnalytics] = useState(null);
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setAnalytics(null);
    setError('');
    api
      .get('/analytics/finance', { signal: controller.signal })
      .then(({ data }) => {
        if (!data || typeof data !== 'object') throw new Error();
        if (!controller.signal.aborted) setAnalytics(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Could not load clinic trends.');
      });
    return () => controller.abort();
  }, [refreshKey, attempt, permissions]);
  if (error) return <ErrorNotice message={error} retry={() => retry((n) => n + 1)} />;
  if (!analytics) return <Skeleton label="Loading financial analytics" />;
  const canEarnings = hasPermission(permissions, 'earnings');
  const canExpenses = hasPermission(permissions, 'expenses');
  const canAppointments = hasPermission(permissions, 'appointments');
  const colors = ['#197f78', '#6f91bd', '#e3a65c', '#9d84be', '#df7c76', '#5f9a78', '#81abb1'];
  const incomeTable = analytics.monthlyEarnings || [];
  const expenseTable = analytics.expensesByCategory || [];
  const comparison = analytics.monthlyComparison || [];
  const dailyComparison = analytics.dailyComparison || [];
  const money = (value) => cash(value);
  const monthLabel = (value) =>
    new Date(`${value}-01T00:00:00`).toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
  const dayLabel = (value) =>
    new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  if (viewMode === 'table')
    return (
      <div className="analytics-table-wrap">
        {canEarnings && (
          <div className="analytics-table-block">
            <h3>Earnings by month</h3>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Month</th>
                    <th>Total earnings</th>
                  </tr>
                </thead>
                <tbody>
                  {incomeTable
                    .filter((row) => row.amount > 0)
                    .slice(-7)
                    .map((row) => (
                      <tr key={row.month}>
                        <td>{monthLabel(row.month)}</td>
                        <td>{money(row.amount)}</td>
                      </tr>
                    ))}
                  {incomeTable.every((row) => row.amount === 0) && (
                    <tr>
                      <td colSpan="2">No earnings in this period.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {canExpenses && (
          <div className="analytics-table-block">
            <h3>Expenses by category</h3>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Category</th>
                    <th>Total expenses</th>
                  </tr>
                </thead>
                <tbody>
                  {expenseTable
                    .filter((row) => row.amount > 0)
                    .map((row) => (
                      <tr key={row.category}>
                        <td>{row.category}</td>
                        <td>{money(row.amount)}</td>
                      </tr>
                    ))}
                  {expenseTable.every((row) => row.amount === 0) && (
                    <tr>
                      <td colSpan="2">No expenses in this period.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {canEarnings && canExpenses && (
          <div className="analytics-table-block">
            <h3>Monthly income vs. expenses</h3>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Month</th>
                    <th>Earnings</th>
                    <th>Expenses</th>
                  </tr>
                </thead>
                <tbody>
                  {comparison
                    .filter((row) => row.earnings > 0 || row.expenses > 0)
                    .slice(-7)
                    .map((row) => (
                      <tr key={row.month}>
                        <td>{monthLabel(row.month)}</td>
                        <td>{money(row.earnings)}</td>
                        <td>{money(row.expenses)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {canEarnings && canExpenses && (
          <div className="analytics-table-block">
            <h3>Daily income vs. expenses</h3>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Earnings</th>
                    <th>Expenses</th>
                  </tr>
                </thead>
                <tbody>
                  {dailyComparison
                    .filter((row) => row.earnings > 0 || row.expenses > 0)
                    .slice(-7)
                    .map((row) => (
                      <tr key={row.date}>
                        <td>{dayLabel(row.date)}</td>
                        <td>{money(row.earnings)}</td>
                        <td>{money(row.expenses)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {canAppointments && (
          <div className="analytics-table-block">
            <h3>Monthly appointments</h3>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Month</th>
                    <th>Waiting</th>
                    <th>In consultation</th>
                    <th>Completed</th>
                    <th>Cancelled</th>
                  </tr>
                </thead>
                <tbody>
                  {(analytics.appointmentTrends || [])
                    .filter((row) => row.confirmed || row.inConsultation || row.completed || row.cancelled)
                    .slice(-7)
                    .map((row) => (
                      <tr key={row.month}>
                        <td>{monthLabel(row.month)}</td>
                        <td>{row.confirmed}</td>
                        <td>{row.inConsultation}</td>
                        <td>{row.completed}</td>
                        <td>{row.cancelled}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );

  const chartCard = (title, subtitle, chart) => (
    <article className="chart-card">
      <div className="chart-title">
        <h3>{title}</h3>
        <span>{subtitle}</span>
      </div>
      <div className="chart-area">{chart}</div>
    </article>
  );
  const compareChart = chartCard(
    'Income vs. expenses',
    'Monthly comparison · 6 months',
    !comparison?.length ? (
      <p className="chart-empty grid place-items-center text-sm text-slate-500">No records for this period.</p>
    ) : (
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={comparison} margin={{ top: 8, right: 12, left: -14, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf1f3" />
          <XAxis dataKey="month" tickFormatter={monthLabel} tickLine={false} axisLine={false} fontSize={10} />
          <YAxis tickFormatter={cash} tickLine={false} axisLine={false} fontSize={9} />
          <Tooltip formatter={(value) => money(value)} labelFormatter={monthLabel} />
          <Legend />
          <Bar dataKey="earnings" name="Earnings" fill="#197f78" radius={[4, 4, 0, 0]} />
          <Bar dataKey="expenses" name="Expenses" fill="#e1a15e" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    ),
  );
  const dailyCompareChart = chartCard(
    'Daily income vs. expenses',
    'Recent 14 days',
    !dailyComparison?.length ? (
      <p className="chart-empty grid place-items-center text-sm text-slate-500">No records for this period.</p>
    ) : (
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={dailyComparison} margin={{ top: 8, right: 12, left: -14, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf1f3" />
          <XAxis dataKey="date" tickFormatter={dayLabel} tickLine={false} axisLine={false} fontSize={9} />
          <YAxis tickFormatter={cash} tickLine={false} axisLine={false} fontSize={9} />
          <Tooltip formatter={(value) => money(value)} labelFormatter={dayLabel} />
          <Legend />
          <Area
            type="monotone"
            dataKey="earnings"
            name="Earnings"
            stroke="#197f78"
            fill="#197f7828"
            strokeWidth={2}
          />
          <Area
            type="monotone"
            dataKey="expenses"
            name="Expenses"
            stroke="#e1a15e"
            fill="#e1a15e28"
            strokeWidth={2}
          />
        </AreaChart>
      </ResponsiveContainer>
    ),
  );
  const expenseChart = chartCard(
    'Expense breakdown',
    'Category totals · 6 months',
    expenseTable.length ? (
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={expenseTable}
            dataKey="amount"
            nameKey="category"
            innerRadius={56}
            outerRadius={91}
            paddingAngle={3}
            stroke="none"
          >
            {expenseTable.map((row, index) => (
              <Cell key={row.category} fill={colors[index % colors.length]} />
            ))}
          </Pie>
          <Tooltip formatter={(value) => money(value)} />
          <Legend verticalAlign="bottom" height={35} wrapperStyle={{ fontSize: 9 }} />
        </PieChart>
      </ResponsiveContainer>
    ) : (
      <div className="chart-empty">No expenses recorded in the last six months.</div>
    ),
  );
  const dailyChart = chartCard(
    'Daily earnings',
    'Recent 14 days',
    !analytics.dailyEarnings?.length ? (
      <p className="chart-empty grid place-items-center text-sm text-slate-500">No records for this period.</p>
    ) : (
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={analytics.dailyEarnings} margin={{ top: 8, right: 12, left: -14, bottom: 0 }}>
          <defs>
            <linearGradient id="dailyEarningsFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#197f78" stopOpacity={0.24} />
              <stop offset="95%" stopColor="#197f78" stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf1f3" />
          <XAxis
            dataKey="date"
            tickFormatter={(value) =>
              new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
            }
            tickLine={false}
            axisLine={false}
            fontSize={9}
          />
          <YAxis tickFormatter={cash} tickLine={false} axisLine={false} fontSize={9} />
          <Tooltip formatter={(value) => money(value)} />
          <Area
            type="monotone"
            dataKey="amount"
            name="Earnings"
            stroke="#197f78"
            fill="url(#dailyEarningsFill)"
            strokeWidth={2}
          />
        </AreaChart>
      </ResponsiveContainer>
    ),
  );
  const monthlyChart = chartCard(
    'Monthly earnings trend',
    'Monthly totals · 6 months',
    !incomeTable?.length ? (
      <p className="chart-empty grid place-items-center text-sm text-slate-500">No records for this period.</p>
    ) : (
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={incomeTable} margin={{ top: 8, right: 12, left: -14, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf1f3" />
          <XAxis dataKey="month" tickFormatter={monthLabel} tickLine={false} axisLine={false} fontSize={10} />
          <YAxis tickFormatter={cash} tickLine={false} axisLine={false} fontSize={9} />
          <Tooltip formatter={(value) => money(value)} labelFormatter={monthLabel} />
          <Line
            type="monotone"
            dataKey="amount"
            name="Earnings"
            stroke="#6f91bd"
            strokeWidth={2.5}
            dot={{ r: 3 }}
            activeDot={{ r: 5 }}
          />
        </LineChart>
      </ResponsiveContainer>
    ),
  );
  const appointmentChart = chartCard(
    'Appointment trends',
    'Monthly status · 6 months',
    !analytics.appointmentTrends?.length ? (
      <p className="chart-empty grid place-items-center text-sm text-slate-500">No records for this period.</p>
    ) : (
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={analytics.appointmentTrends || []} margin={{ top: 8, right: 12, left: -14, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf1f3" />
          <XAxis dataKey="month" tickFormatter={monthLabel} tickLine={false} axisLine={false} fontSize={10} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={9} />
          <Tooltip labelFormatter={monthLabel} />
          <Legend />
          <Bar dataKey="confirmed" name="Waiting" stackId="appointments" fill="#197f78" />
          <Bar dataKey="inConsultation" name="In consultation" stackId="appointments" fill="#e1a15e" />
          <Bar dataKey="completed" name="Completed" stackId="appointments" fill="#6f91bd" />
          <Bar
            dataKey="cancelled"
            name="Cancelled"
            stackId="appointments"
            fill="#df7c76"
            radius={[4, 4, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    ),
  );

  if (location === 'dashboard')
    return (
      <div className="charts-grid dashboard-chart-grid">
        {canEarnings && canExpenses && compareChart}
        {canAppointments && appointmentChart}
      </div>
    );
  if (location === 'income')
    return (
      <div className="charts-grid">
        {canEarnings && dailyChart}
        {canEarnings && monthlyChart}
        {canEarnings && canExpenses && dailyCompareChart}
        {canEarnings && canExpenses && compareChart}
        {canAppointments && appointmentChart}
      </div>
    );
  return (
    <div className="charts-grid">
      {canExpenses && expenseChart}
      {canEarnings && canExpenses && dailyCompareChart}
      {canEarnings && canExpenses && compareChart}
      {canAppointments && appointmentChart}
    </div>
  );
}
