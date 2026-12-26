import { useEffect, useState } from 'react';
import {
  Search,
  Clock3,
  Wallet,
  ChevronDown,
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

function Dashboard({ stats, appointments, loading, onNavigate, onQuickAction, permissions, refreshKey }) {
  const [viewMode, setViewMode] = useState('graphical');
  const [showTrends, setShowTrends] = useState(false);
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);
  const todayLabel = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Karachi',
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(clock));
  const kpis = [
    [
      'appointments',
      'appointments',
      'Visits today',
      stats?.todayAppointments ?? 0,
      CalendarDays,
      'mint',
      `${stats?.todayCompletedAppointments ?? 0} completed`,
    ],
    ['patients', 'patients', 'Patients', stats?.patients ?? 0, Users, 'blue', 'Total registered'],
    [
      'earnings',
      'income',
      'Income today',
      cash(stats?.todayIncome),
      BadgeDollarSign,
      'green',
      `${cash(stats?.monthlyIncome)} this month`,
    ],
    ['expenses', 'expenses', 'Expenses today', cash(stats?.todayExpenses), Wallet, 'purple', 'View expenses'],
    [
      'inventory',
      'stock',
      'Stock alerts',
      stats?.stockAlerts ?? 0,
      Package,
      'orange',
      `${stats?.lowStockItems ?? 0} low · ${stats?.outOfStockItems ?? 0} out · ${stats?.nearExpiryItems ?? 0} expiring`,
    ],
  ].filter(([permission]) => hasPermission(permissions, permission));
  const quickActions = [
    ['patients', 'Register patient', 'Add a patient profile', Users, 'quick-blue'],

    ['doctors', 'Add doctor', 'Set fees and clinic hours', Stethoscope, 'quick-purple'],
    ['income', 'Record income', 'Operation, lab, or service', BadgeDollarSign, 'quick-green'],
    ['expenses', 'Record expense', 'Log a clinic expense', CreditCard, 'quick-orange'],
  ].filter(([page]) => hasPermission(permissions, page === 'income' ? 'earnings' : page));
  const canAppointments = hasPermission(permissions, 'appointments');
  const canEarnings = hasPermission(permissions, 'earnings');
  const canExpenses = hasPermission(permissions, 'expenses');
  const canPhc = hasPermission(permissions, 'phc_register');
  const canPatients = hasPermission(permissions, 'patients');
  const hygieneMissingToday =
    canPhc && stats?.phcHygieneLoggedToday === false && Number(pakistanDateAndTime(new Date(clock)).hour) >= 16;
  const hasPerformanceData = canAppointments || (canEarnings && canExpenses);
  return (
    <>
      <section className="shift-heading">
        <div>
          <span>{todayLabel}</span>
          <h1>Clinic overview</h1>
        </div>
        {canPatients && (
          <form
            role="search"
            className="patient-finder"
            onSubmit={(e) => {
              e.preventDefault();
              onNavigate('patients', {
                patientsTab: 'patients',
                search: e.currentTarget.elements.lookup.value.trim(),
              });
            }}
          >
            <Search size={19} />
            <input
              name="lookup"
              type="search"
              autoComplete="off"
              aria-label="Find patient"
              placeholder="Patient name or phone"
              maxLength={100}
            />
            <button aria-label="Search patients" type="submit">
              <ArrowRight size={18} />
            </button>
          </form>
        )}
        {canAppointments && (
          <button className="primary-button" onClick={() => onQuickAction('appointments')}>
            <Plus size={18} />
            Book appointment
          </button>
        )}
      </section>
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
      {kpis.length > 0 && (
        <section className="shift-metrics" aria-label="Clinic totals">
          {kpis.map(([, page, label, value, Icon, tone, detail]) => (
            <button
              type="button"
              key={page}
              className={'metric metric-' + tone}
              onClick={() => onNavigate(page, page === 'patients' ? { patientsTab: 'patients' } : {})}
            >
              <span>
                <i>
                  <Icon size={17} />
                </i>
                {label}
              </span>
              <strong>{loading ? <span className="mrz-blank" aria-hidden="true" /> : value}</strong>
              <small>{loading ? <span className="mrz-blank short" aria-hidden="true" /> : detail}</small>
            </button>
          ))}
        </section>
      )}
      <div className="dashboard-panels">
        {canAppointments && (
          <section className="panel appointments-panel">
            <div className="panel-heading">
              <div>
                <h2>Today’s queue</h2>
              </div>
              {canAppointments && (
                <button className="text-button" onClick={() => onNavigate('appointments')}>
                  View queue <ArrowRight size={15} />
                </button>
              )}
            </div>
            <div className="queue-summary">
              <span>
                <Clock3 size={15} /> Waiting <b>{loading ? '…' : (stats?.todayPendingAppointments ?? 0)}</b>
              </span>
              <span>
                In consultation <b>{loading ? '…' : (stats?.todayInConsultationAppointments ?? 0)}</b>
              </span>
              <span>
                Unpaid <b>{loading ? '…' : (stats?.todayUnpaidAppointments ?? 0)}</b>
              </span>
            </div>
            {appointments.length ? (
              <div className="appointment-list">
                {appointments.map((item) => (
                  <div className="appointment-row" key={item._id}>
                    <div className="token-chip">#{String(item.tokenNumber).padStart(2, '0')}</div>
                    <div className="appointment-time">
                      {new Date(item.startsAt).toLocaleTimeString('en-PK', {
                        timeZone: 'Asia/Karachi',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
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
              />
            )}
          </section>
        )}
        {(canPhc || quickActions.length > 0) && (
          <section className="panel quick-panel">
            <div className="panel-heading">
              <div>
                <h2>Quick actions</h2>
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
        <section className="panel shift-trends">
          <button type="button" aria-expanded={showTrends} onClick={() => setShowTrends((v) => !v)}>
            <span>Clinic trends</span>
            <small>{showTrends ? 'Hide' : 'Show trends'}</small>
            <ChevronDown size={18} />
          </button>
          {showTrends && (
            <div>
              <ViewToggle mode={viewMode} onChange={setViewMode} />
              <FinancialCharts
                refreshKey={refreshKey}
                viewMode={viewMode}
                permissions={permissions}
                location="dashboard"
              />
            </div>
          )}
        </section>
      )}
    </>
  );
}

export { Dashboard };
