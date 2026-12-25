import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BadgeDollarSign,
  CalendarDays,
  ClipboardCheck,
  CreditCard,
  Package,
  Plus,
  Stethoscope,
  Users,
} from 'lucide-react';
import { cash, hasPermission } from './formatters.js';
import { FinancialCharts } from './views.jsx';
import { pakistanDateAndTime, doctorLabel } from './clinicUtils.js';
import { ViewToggle } from './ViewToggle.jsx';
import { Status } from './cells.jsx';
import { EmptyState } from './Feedback.jsx';

function Dashboard({
  stats,
  appointments,
  loading,
  onNavigate,
  onQuickAction,
  permissions,
  analytics,
  viewMode,
  setViewMode,
}) {
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);
  const todayLabel = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date());
  const kpis = [
    {
      permission: 'appointments',
      label: "Today's Appointments",
      value: stats?.todayAppointments ?? '—',
      icon: CalendarDays,
      tone: 'mint',
      detail: `Completed ${stats?.todayCompletedAppointments ?? 0} · Pending ${stats?.todayPendingAppointments ?? 0}`,
    },
    {
      permission: 'patients',
      label: 'Total Patients',
      value: stats?.patients ?? '—',
      icon: Users,
      tone: 'blue',
      detail: 'Registered records',
    },
    {
      permission: 'earnings',
      label: 'Earnings (Rs.)',
      value: cash(stats?.todayIncome),
      icon: BadgeDollarSign,
      tone: 'green',
      detail: `Today · This month ${cash(stats?.monthlyIncome)}`,
    },
    {
      permission: 'inventory',
      label: 'Stock Alerts',
      value: stats?.stockAlerts ?? '—',
      icon: Package,
      tone: 'orange',
      detail: `Low-stock + near-expiry · ${stats?.lowStockItems ?? 0} low, ${stats?.outOfStockItems ?? 0} out, ${stats?.nearExpiryItems ?? 0} near expiry`,
      warning: Number(stats?.stockAlerts) > 0,
    },
  ].filter((card) => hasPermission(permissions, card.permission));
  const quickActions = [
    ['patients', 'Register patient', 'Add a patient profile', Users, 'quick-blue'],
    ['appointments', 'Book appointment', 'Add a patient to today’s queue', CalendarDays, 'quick-mint'],
    ['doctors', 'Manage doctors', 'Add specialist and set consultation fee', Stethoscope, 'quick-purple'],
    ['income', 'Add procedure income', 'Operation, lab, or service', BadgeDollarSign, 'quick-green'],
    ['expenses', 'Record expense', 'Log a clinic expense', CreditCard, 'quick-orange'],
  ].filter(([page]) => hasPermission(permissions, page === 'income' ? 'earnings' : page));
  const canAppointments = hasPermission(permissions, 'appointments');
  const canEarnings = hasPermission(permissions, 'earnings');
  const canExpenses = hasPermission(permissions, 'expenses');
  const canPhc = hasPermission(permissions, 'phc_register');
  const canInventory = hasPermission(permissions, 'inventory');
  const hygieneMissingToday =
    canPhc && stats?.phcHygieneLoggedToday === false && Number(pakistanDateAndTime(new Date(clock)).hour) >= 16;
  const hasPerformanceData = canAppointments || (canEarnings && canExpenses);
  return (
    <>
      <div className="welcome-row">
        <div>
          <div className="eyebrow">{todayLabel.toUpperCase()}</div>
          <h1>Clinic overview</h1>
          <p>Today’s queue, payments and tasks.</p>
        </div>
        {canAppointments && (
          <button className="primary-button" onClick={() => onQuickAction('appointments')}>
            <Plus size={17} /> Book appointment
          </button>
        )}
      </div>
      {hygieneMissingToday && (
        <div className="hygiene-reminder-banner" role="status">
          <div className="hygiene-reminder-copy">
            <AlertTriangle size={18} />
            <div>
              <b>End-of-day reminder: today&apos;s hygiene log is still pending.</b>
              <span>Record today&apos;s consumables and daily cleaning status when your team is ready.</span>
            </div>
          </div>
          <button
            type="button"
            className="primary-button"
            onClick={() => onNavigate('phc-registers', { phcTab: 'consumables_hygiene' })}
          >
            <ClipboardCheck size={15} /> Log Today&apos;s Hygiene
          </button>
        </div>
      )}
      <section className="dashboard-alerts" aria-label="Today's clinic actions">
        <div className="dashboard-alerts-heading">
          <div>
            <h2>Today’s clinic actions</h2>
            <p>Items that may need attention during the shift</p>
          </div>
        </div>
        <div className="dashboard-alert-grid">
          {canAppointments && (
            <button type="button" className="dashboard-alert-card" onClick={() => onNavigate('appointments')}>
              <span>Waiting</span>
              <b>{loading ? '—' : (stats?.todayPendingAppointments ?? 0)}</b>
              <small>Patients in today’s queue</small>
            </button>
          )}
          {canAppointments && (
            <button type="button" className="dashboard-alert-card" onClick={() => onNavigate('appointments')}>
              <span>In consultation</span>
              <b>{loading ? '—' : (stats?.todayInConsultationAppointments ?? 0)}</b>
              <small>Visits currently underway</small>
            </button>
          )}
          {canAppointments && (
            <button
              type="button"
              className="dashboard-alert-card alert-attention"
              onClick={() => onNavigate('appointments')}
            >
              <span>Unpaid fees</span>
              <b>{loading ? '—' : (stats?.todayUnpaidAppointments ?? 0)}</b>
              <small>Today’s visits to reconcile</small>
            </button>
          )}
          {canInventory && (
            <button
              type="button"
              className="dashboard-alert-card alert-attention"
              onClick={() => onNavigate('stock')}
            >
              <span>Stock attention</span>
              <b>{loading ? '—' : (stats?.stockAlerts ?? 0)}</b>
              <small>
                {stats?.outOfStockItems ?? 0} out · {stats?.nearExpiryItems ?? 0} near expiry
              </small>
            </button>
          )}
          {canExpenses && (
            <button type="button" className="dashboard-alert-card" onClick={() => onNavigate('expenses')}>
              <span>Expenses today</span>
              <b>{loading ? '—' : cash(stats?.todayExpenses)}</b>
              <small>Open today’s expense records</small>
            </button>
          )}
        </div>
      </section>
      <div className="kpi-grid">
        {kpis.map(({ label, value, icon: Icon, tone, detail, warning }) => (
          <article className={`kpi-card ${warning ? 'kpi-warning' : ''}`} key={label}>
            <div className="kpi-top">
              <span>{label}</span>
              <div className={`kpi-icon ${tone}`}>
                {warning && (
                  <span className="warning-indicator" aria-label="Stock warning">
                    !
                  </span>
                )}
                <Icon size={18} />
              </div>
            </div>
            <strong>{loading ? <span className="skeleton skeleton-number" /> : value}</strong>
            <div className="kpi-foot">{detail}</div>
          </article>
        ))}
      </div>
      <div className="dashboard-panels">
        <section className="panel appointments-panel">
          <div className="panel-heading">
            <div>
              <h2>Daily token & appointments</h2>
              <p>Stay on top of your clinic queue</p>
            </div>
            {canAppointments && (
              <button className="text-button" onClick={() => onNavigate('appointments')}>
                View all <ArrowRight size={15} />
              </button>
            )}
          </div>
          {canAppointments ? (
            appointments.length ? (
              <div className="appointment-list">
                {appointments.map((item) => (
                  <div className="appointment-row" key={item._id}>
                    <div className="token-chip">#{String(item.tokenNumber).padStart(2, '0')}</div>
                    <div className="appointment-time">
                      {new Date(item.startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                    <div className="appointment-person">
                      <div className="person-avatar">{item.patientName?.[0]}</div>
                      <div>
                        <b>{item.patientName}</b>
                        <span>
                          {item.visitType || 'OPD'} · {doctorLabel(item.doctorName)}
                        </span>
                      </div>
                    </div>
                    <Status value={item.status} />
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                loading={loading}
                title="No appointments yet"
                body="Book the first visit to start today’s queue."
                actionLabel="Book appointment"
                onAction={() => onQuickAction('appointments')}
              />
            )
          ) : (
            <div className="empty-placeholder">
              Your dashboard modules are configured by your clinic administrator.
            </div>
          )}
        </section>
        {(canPhc || quickActions.length > 0) && (
          <section className="panel quick-panel">
            <div className="panel-heading">
              <div>
                <h2>Quick actions</h2>
                <p>Start a new task</p>
              </div>
              <div className="quick-spark">
                <Activity size={16} />
              </div>
            </div>
            <div className="quick-actions flex flex-col">
              {quickActions.map(([type, title, caption, Icon, tone]) => (
                <button
                  key={type}
                  className="quick-action group min-h-14 transition-colors hover:bg-teal-50"
                  onClick={() => onQuickAction(type)}
                >
                  <span className={`quick-icon ${tone}`}>
                    <Icon size={17} />
                  </span>
                  <span>
                    <b>{title}</b>
                    <small>{caption}</small>
                  </span>
                  <ArrowRight
                    size={15}
                    className="quick-arrow transition-transform motion-safe:group-hover:translate-x-1"
                  />
                </button>
              ))}
              {canPhc && (
                <button
                  className="quick-action group min-h-14 transition-colors hover:bg-teal-50"
                  onClick={() => onNavigate('phc-registers')}
                >
                  <span className="quick-icon quick-mint">
                    <ClipboardCheck size={17} />
                  </span>
                  <span>
                    <b>PHC Registers</b>
                    <small>Five registers &amp; hygiene log</small>
                  </span>
                  <ArrowRight
                    size={15}
                    className="quick-arrow transition-transform motion-safe:group-hover:translate-x-1"
                  />
                </button>
              )}
            </div>
          </section>
        )}
      </div>
      {hasPerformanceData && (
        <section className="panel dashboard-finance">
          <div className="finance-heading">
            <div>
              <h2>Clinic performance overview</h2>
              <p>Income, expenses, and appointment trends at a glance</p>
            </div>
            <ViewToggle mode={viewMode} onChange={setViewMode} />
          </div>
          <FinancialCharts
            analytics={analytics}
            viewMode={viewMode}
            permissions={permissions}
            location="dashboard"
          />
        </section>
      )}
    </>
  );
}

export { Dashboard };
