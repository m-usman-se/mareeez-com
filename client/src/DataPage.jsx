import { Pagination, usePage } from './Pagination.jsx';
import { useState } from 'react';
import {
  Activity,
  ArrowDownToLine,
  Camera,
  Check,
  Copy,
  CreditCard,
  Eye,
  KeyRound,
  MessageCircle,
  Package,
  Pencil,
  Plus,
  Printer,
  Search,
  ShieldCheck,
  Stethoscope,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { cash, hasPermission } from './formatters.js';
import api from './api.js';
import { FinancialCharts, PatientsSlipsSection } from './views.jsx';
import { incomeFilterCategories, configs } from './records.js';
import { clinicToday, doctorLabel, openWhatsApp } from './clinicUtils.js';
import { ViewToggle } from './ViewToggle.jsx';
import { deferred } from './ClinicTools.jsx';
import { FollowUpPanel } from './FollowUpPanel.jsx';
import { renderCell } from './cells.jsx';
import { EmptyState, Skeleton } from './Feedback.jsx';

const VisitDisposalDialog = deferred(() =>
  import('./VisitDisposalDialog.jsx').then((module) => ({ default: module.VisitDisposalDialog })),
);
const StockHistoryModal = deferred(() =>
  import('./StockHistoryModal.jsx').then((module) => ({ default: module.StockHistoryModal })),
);

function DataPage({
  config,
  rows,
  loading,
  search,
  setSearch,
  filters,
  setFilters,
  incomeSummary,

  permissions,
  patientsTab,
  setPatientsTab,
  refreshKey,
  onCreate,
  onEdit,
  onStockIn,
  onStatus,
  onPaymentStatus,
  onReceipt,
  onWritePrescription,
  onViewSlip,
  onDispense,
  onDelete,
  onViewPatient,
  onResetPassword,
  onToast,
  user,
}) {
  const [resetCredentials, setResetCredentials] = useState(null);
  const [copiedResetCredentials, setCopiedResetCredentials] = useState(false);
  const [completionTarget, setCompletionTarget] = useState(null);
  const [stockHistoryOpen, setStockHistoryOpen] = useState(false);
  const [viewMode, setViewMode] = useState('table');
  const isAppointment = config.endpoint === '/appointments';
  const filtered = Boolean(
    search.trim() || filters.category || filters.from || filters.to || (isAppointment && filters.date),
  );
  const todayEmpty = isAppointment && !search.trim() && filters.date === clinicToday();
  const { visible, pager } = usePage(rows, search, filters);
  const recordName =
    {
      '/patients': 'patients',
      '/appointments': 'appointments',
      '/stock': 'stock items',
      '/doctors': 'doctors',
      '/income': 'income records',
      '/expenses': 'expenses',
      '/team': 'team members',
    }[config.endpoint] || 'records';
  const isPatients = config.endpoint === '/patients';
  const isStock = config.endpoint === '/stock';
  const canSelectDispenseRecipient =
    hasPermission(permissions, 'patients') || hasPermission(permissions, 'appointments');
  const canPrescriptions = hasPermission(permissions, 'prescriptions');
  const financial = config.endpoint === '/expenses' || config.endpoint === '/income';
  const categoryOptions =
    config.endpoint === '/expenses'
      ? configs.expenses.fields.find(([key]) => key === 'category')[4]
      : incomeFilterCategories;
  async function resetTeamPassword(row) {
    const data = await onResetPassword(row);
    if (data) {
      setResetCredentials(data);
      setCopiedResetCredentials(false);
    }
  }
  const openAppointmentSlip = (row, initialTab = 'pad') => {
    const patientObj = typeof row.patientId === 'object' && row.patientId ? row.patientId : null;
    onWritePrescription({
      initialTab,
      patientId: patientObj?._id || (typeof row.patientId === 'string' ? row.patientId : ''),
      patientName: row.patientName,
      patientCode: patientObj?.patientId || '',
      patientAge: patientObj?.age,
      patientAgeMonths: patientObj?.ageMonths,
      patientGender: patientObj?.gender,
      patientPhone: patientObj?.phone || row.patientPhone || '',
      patientRelationName: row.relationName || patientObj?.relationName || '',
      patientCnic: row.patientCnic || patientObj?.cnic || '',
      patientAddress: row.patientAddress || patientObj?.address || '',
      visitType: row.visitType,
      visitNumber: row.visitNumber,
      appointmentId: row._id,
      doctorId: row.doctorId,
      doctorName: row.doctorName,
      tokenNumber: row.tokenNumber,
      visitDate: row.startsAt,
      visitNotes: row.notes || '',
    });
  };
  return (
    <div className="data-page">
      <div className="page-heading">
        <div>
          <h1>{config.title}</h1>
          <p>{config.subtitle}</p>
        </div>
        <div className="page-heading-actions">
          {financial && <ViewToggle records mode={viewMode} onChange={setViewMode} />}
          {isStock && (
            <button className="secondary-button" onClick={() => setStockHistoryOpen(true)}>
              <Activity size={15} />
              Stock movements
            </button>
          )}
          {isStock && canSelectDispenseRecipient && (
            <button className="secondary-button" onClick={() => onDispense({})}>
              <Package size={15} />
              Dispense stock
            </button>
          )}
          <button className="primary-button" onClick={onCreate}>
            <Plus size={17} />
            {config.add}
          </button>
        </div>
      </div>
      {isPatients && canPrescriptions && (
        <div className="patients-subtabs" role="tablist" aria-label="Patients and slips views">
          <button
            type="button"
            role="tab"
            aria-selected={patientsTab === 'patients'}
            className={patientsTab === 'patients' ? 'active' : ''}
            onClick={() => setPatientsTab('patients')}
          >
            <Users size={14} /> Patients Directory
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={patientsTab === 'slips'}
            className={patientsTab === 'slips' ? 'active' : ''}
            onClick={() => setPatientsTab('slips')}
          >
            <Camera size={14} /> Scanned Slips &amp; Rx History
          </button>
        </div>
      )}
      {isPatients && canPrescriptions && patientsTab === 'slips' ? (
        <PatientsSlipsSection
          onWritePrescription={onWritePrescription}
          onViewSlip={onViewSlip}
          refreshKey={refreshKey}
        />
      ) : (
        <>
          {config.endpoint === '/team' && resetCredentials && (
            <section className="credentials-card">
              <div className="credentials-mark">
                <Check size={18} />
              </div>
              <div className="credentials-copy">
                <b>Password reset — share this credential securely</b>
                <span>
                  {resetCredentials.name} · {resetCredentials.email}
                </span>
                <code>{resetCredentials.password}</code>
              </div>
              <button
                className="secondary-button copy-button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      `Email: ${resetCredentials.email}\nPassword: ${resetCredentials.password}`,
                    );
                    setCopiedResetCredentials(true);
                  } catch {
                    onToast('Clipboard access is unavailable; copy the credential manually.', 'error');
                  }
                }}
              >
                <Copy size={14} />
                {copiedResetCredentials ? 'Copied' : 'Copy credential'}
              </button>
              <button
                className="icon-button credentials-dismiss"
                onClick={() => {
                  setResetCredentials(null);
                  setCopiedResetCredentials(false);
                }}
                aria-label="Dismiss credentials"
              >
                <X size={16} />
              </button>
            </section>
          )}
          {config.endpoint === '/team' && (
            <div className="staff-quota-banner">
              <Users size={15} />
              <b>
                {rows.filter((row) => row.role === 'staff').length} / {user.maxStaff ?? 0} Staff Used
              </b>
              <span>Primary Clinic Admin is not included.</span>
            </div>
          )}
          {isAppointment && <FollowUpPanel user={user} />}
          {config.endpoint === '/income' && (
            <div className="income-summary">
              {[
                ['Today', incomeSummary?.daily],
                ['This month', incomeSummary?.monthly],
                ['This year', incomeSummary?.yearly],
              ].map(([label, amount]) => (
                <div className="income-summary-card" key={label}>
                  <span>{label}</span>
                  <b>{cash(amount)}</b>
                </div>
              ))}
            </div>
          )}
          {financial && viewMode === 'graphical' ? (
            <FinancialCharts
              refreshKey={refreshKey}
              viewMode={viewMode}
              permissions={permissions}
              location={config.endpoint === '/income' ? 'income' : 'expenses'}
            />
          ) : (
            <>
              <section className="panel table-panel">
                <div className="table-toolbar">
                  <div className="result-count" tabIndex={-1} role="status">
                    {loading ? (
                      'Updating…'
                    ) : (
                      <>
                        <b>{rows.length}</b> {rows.length === 1 ? 'record' : 'records'}
                      </>
                    )}
                  </div>
                  <div className="table-tools">
                    {financial && (
                      <>
                        <select
                          className="filter-select"
                          aria-label="Filter by category"
                          value={filters.category}
                          onChange={(e) => setFilters((state) => ({ ...state, category: e.target.value }))}
                        >
                          <option value="">All categories</option>
                          {categoryOptions.map((category) => (
                            <option key={category}>{category}</option>
                          ))}
                        </select>
                        <label className="period-field">
                          From
                          <input
                            className="filter-date"
                            type="date"
                            aria-label="Filter from date"
                            title="From date"
                            value={filters.from}
                            onChange={(e) => setFilters((state) => ({ ...state, from: e.target.value }))}
                          />
                        </label>
                        <label className="period-field">
                          To
                          <input
                            className="filter-date"
                            type="date"
                            aria-label="Filter to date"
                            title="To date"
                            value={filters.to}
                            onChange={(e) => setFilters((state) => ({ ...state, to: e.target.value }))}
                          />
                        </label>
                      </>
                    )}
                    {isAppointment && (
                      <>
                        <input
                          className="filter-date"
                          type="date"
                          aria-label="Filter appointments by date"
                          value={filters.date}
                          onChange={(e) => setFilters((state) => ({ ...state, date: e.target.value }))}
                        />
                        <button
                          type="button"
                          className="text-button"
                          aria-pressed={filters.date === clinicToday()}
                          onClick={() => setFilters((state) => ({ ...state, date: clinicToday() }))}
                        >
                          Today
                        </button>
                        <button
                          type="button"
                          className="text-button"
                          aria-pressed={!filters.date}
                          onClick={() => setFilters((state) => ({ ...state, date: '' }))}
                        >
                          All dates
                        </button>
                      </>
                    )}
                    <label className="search-box">
                      <Search size={16} />
                      <input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        type="search"
                        autoComplete="off"
                        placeholder={isPatients ? 'Name or phone' : `Search ${recordName}…`}
                        aria-label={`Search ${config.title}`}
                      />
                    </label>
                    {rows.length > 0 && (search || filters.from || filters.to || filters.category) && (
                      <button
                        type="button"
                        className="text-button reset-filters"
                        onClick={() => {
                          setSearch('');
                          setFilters((state) => ({ ...state, from: '', to: '', category: '' }));
                        }}
                      >
                        Clear search &amp; filters
                      </button>
                    )}
                  </div>
                </div>
                <div className="table-scroll">
                  <table className={isAppointment ? 'appointment-table' : ''}>
                    <thead>
                      <tr>
                        {config.columns.map(([, label]) => (
                          <th key={label}>{label}</th>
                        ))}
                        <th className="actions-heading">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loading && (
                        <tr>
                          <td colSpan={config.columns.length + 1} className="table-message">
                            <Skeleton label={`Loading ${recordName}…`} />
                          </td>
                        </tr>
                      )}
                      {!loading && rows.length === 0 && (
                        <tr>
                          <td colSpan={config.columns.length + 1} className="table-message">
                            <EmptyState
                              filtered={filtered}
                              title={
                                todayEmpty
                                  ? 'No visits booked today'
                                  : filtered
                                    ? 'No matching records'
                                    : `No ${recordName} yet`
                              }
                              body={
                                todayEmpty
                                  ? 'Select New appointment to start today’s queue.'
                                  : filtered
                                    ? 'Try another search or clear your filters.'
                                    : `Select “${config.add}” above to get started.`
                              }
                              actionLabel={
                                todayEmpty ? 'Show all dates' : filtered ? 'Clear filters' : undefined
                              }
                              onAction={
                                filtered
                                  ? () => {
                                      setSearch('');
                                      setFilters({ category: '', date: '', from: '', to: '' });
                                    }
                                  : onCreate
                              }
                            />
                          </td>
                        </tr>
                      )}
                      {!loading &&
                        visible.map((row) => (
                          <tr key={row._id}>
                            {config.columns.map(([key, label]) => (
                              <td key={key} data-label={label}>
                                {key === 'receipt' && row.receipt ? (
                                  <button
                                    className="receipt-link"
                                    onClick={async () => {
                                      try {
                                        const { data } = await api.get(`/expenses/${row._id}/receipt`, {
                                          responseType: 'blob',
                                        });
                                        const href = URL.createObjectURL(data);
                                        const link = document.createElement('a');
                                        link.href = href;
                                        link.download = row.receipt;
                                        link.click();
                                        URL.revokeObjectURL(href);
                                      } catch {
                                        window.alert('Could not download receipt');
                                      }
                                    }}
                                  >
                                    Download
                                  </button>
                                ) : (
                                  renderCell(key, row[key], row, label)
                                )}
                              </td>
                            ))}
                            <td data-label="Actions">
                              <div className="row-actions">
                                {isAppointment && ['Confirmed', 'Waiting'].includes(row.status) && (
                                  <>
                                    <button
                                      className="row-action action-button success-action"
                                      onClick={() => onStatus(row, 'In Consultation')}
                                      aria-label={`Start consultation for ${row.patientName}`}
                                    >
                                      <Stethoscope size={14} />
                                      Start visit
                                    </button>
                                    <button
                                      className="row-action action-button"
                                      onClick={() => onStatus(row, 'Cancelled')}
                                      aria-label={`Cancel visit for ${row.patientName}`}
                                    >
                                      <X size={14} />
                                      Cancel
                                    </button>
                                  </>
                                )}
                                {isAppointment && row.status === 'In Consultation' && (
                                  <>
                                    <button
                                      className="row-action action-button success-action"
                                      onClick={() => setCompletionTarget(row)}
                                      aria-label={`Complete checkup for ${row.patientName}`}
                                    >
                                      <Check size={14} />
                                      Complete checkup
                                    </button>
                                    <button
                                      className="row-action action-button"
                                      onClick={() => onStatus(row, 'Cancelled')}
                                      aria-label={`Cancel visit for ${row.patientName}`}
                                    >
                                      <X size={14} />
                                      Cancel
                                    </button>
                                  </>
                                )}
                                {isAppointment &&
                                  row.status === 'Completed' &&
                                  row.paymentStatus === 'Unpaid' && (
                                    <button
                                      className="row-action action-button success-action"
                                      onClick={() => onPaymentStatus(row, 'Paid')}
                                    >
                                      <CreditCard size={14} />
                                      Mark paid
                                    </button>
                                  )}
                                {isAppointment && row.status === 'Completed' && (
                                  <button className="row-action action-button" onClick={() => onReceipt(row)}>
                                    <Printer size={14} />
                                    Receipt
                                  </button>
                                )}
                                {isAppointment && canPrescriptions && (
                                  <button
                                    className="row-action action-button"
                                    onClick={() => openAppointmentSlip(row, 'pad')}
                                    aria-label={`Print or scan prescription slip for ${row.patientName}`}
                                  >
                                    <Camera size={14} />
                                    Print / scan Rx
                                  </button>
                                )}
                                {isAppointment &&
                                  canPrescriptions &&
                                  row.prescriptionSummary?.hasSlip &&
                                  row.prescriptionSummary?.latestPrescriptionId && (
                                    <button
                                      className="row-action action-button success-action"
                                      onClick={() =>
                                        onViewSlip({
                                          _id: row.prescriptionSummary.latestPrescriptionId,
                                          patientName: row.patientName,
                                          doctorId: { name: row.doctorName },
                                          appointmentId: { tokenNumber: row.tokenNumber },
                                        })
                                      }
                                      aria-label={`View scanned slip for ${row.patientName}`}
                                    >
                                      <Eye size={14} />
                                      View slip
                                    </button>
                                  )}
                                {isAppointment &&
                                  hasPermission(permissions, 'inventory') &&
                                  canSelectDispenseRecipient && (
                                    <button
                                      className="row-action action-button"
                                      onClick={() =>
                                        onDispense({
                                          patientId:
                                            typeof row.patientId === 'object'
                                              ? row.patientId._id
                                              : row.patientId,
                                          patientName: row.patientName,
                                          appointmentId: row._id,
                                        })
                                      }
                                      aria-label={`Dispense stock for ${row.patientName}`}
                                    >
                                      <Package size={14} />
                                      Dispense
                                    </button>
                                  )}
                                {isAppointment &&
                                  hasPermission(permissions, 'whatsapp') &&
                                  row.patientPhone && (
                                    <button
                                      className="row-action action-button whatsapp-action"
                                      onClick={() => {
                                        const date = new Date(row.startsAt);
                                        const message = `Appointment Token #${String(row.tokenNumber).padStart(2, '0')} at ${user.clinicSettings?.displayName || user.clinicName} on ${date.toLocaleDateString()} at ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} with ${doctorLabel(row.doctorName)}.`;
                                        if (!openWhatsApp(row.patientPhone, message))
                                          onToast(
                                            'This phone number is not a valid Pakistani mobile number.',
                                            'error',
                                          );
                                      }}
                                      aria-label={`WhatsApp appointment for ${row.patientName}`}
                                    >
                                      <MessageCircle size={14} />
                                      WhatsApp
                                    </button>
                                  )}
                                {isStock && (
                                  <button
                                    className="row-action action-button"
                                    onClick={() => onStockIn(row)}
                                    aria-label={`Receive stock for ${row.name}`}
                                  >
                                    <ArrowDownToLine size={14} />
                                    Receive
                                  </button>
                                )}
                                {isStock && canSelectDispenseRecipient && (
                                  <button
                                    className="row-action action-button"
                                    onClick={() => onDispense({ item: row })}
                                    aria-label={`Dispense ${row.name}`}
                                  >
                                    <Package size={14} />
                                    Dispense
                                  </button>
                                )}
                                {!isAppointment &&
                                  !row.appointmentId &&
                                  ((config.endpoint !== '/expenses' && config.endpoint !== '/income') ||
                                    user.role === 'clinic_admin') &&
                                  (config.endpoint !== '/team' || row.role !== 'clinic_admin') && (
                                    <button
                                      className="row-action"
                                      onClick={() => onEdit(row)}
                                      title="Edit"
                                      aria-label={`Edit ${row.name || row.itemCode || 'record'}`}
                                    >
                                      <Pencil size={15} />
                                    </button>
                                  )}
                                {config.endpoint === '/team' && row.role !== 'clinic_admin' && (
                                  <button
                                    className="row-action"
                                    onClick={() => resetTeamPassword(row)}
                                    title={`Reset password for ${row.name}`}
                                    aria-label={`Reset password for ${row.name}`}
                                  >
                                    <KeyRound size={15} />
                                  </button>
                                )}
                                {(config.endpoint === '/expenses' || config.endpoint === '/income') &&
                                  user.role === 'clinic_admin' &&
                                  !row.appointmentId && (
                                    <button
                                      className="row-action delete-action"
                                      onClick={() => onDelete(row)}
                                      title="Delete"
                                      aria-label="Delete record"
                                    >
                                      <Trash2 size={15} />
                                    </button>
                                  )}
                                {['/stock', '/patients', '/doctors'].includes(config.endpoint) &&
                                  user.role === 'clinic_admin' && (
                                    <button
                                      className="row-action delete-action"
                                      onClick={() => onDelete(row)}
                                      title="Delete"
                                      aria-label={`Delete ${row.name || row.itemCode}`}
                                    >
                                      <Trash2 size={15} />
                                    </button>
                                  )}
                                {config.endpoint === '/patients' && (
                                  <button
                                    className="row-action action-button profile-link"
                                    onClick={() => onViewPatient(row)}
                                    title="View patient profile"
                                    aria-label={`View Profile for ${row.name}`}
                                  >
                                    <Eye size={15} /> Profile
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
                {!loading && <Pagination {...pager} />}
              </section>
            </>
          )}
        </>
      )}
      {isStock && !canSelectDispenseRecipient && (
        <p className="permission-note">
          <ShieldCheck size={14} /> Stock dispensing needs Patients or Appointments access so every issue can be
          linked to a clinic visit.
        </p>
      )}
      {config.endpoint === '/expenses' && user.role !== 'clinic_admin' && (
        <p className="permission-note">
          <ShieldCheck size={14} /> Only clinic administrators can edit or delete expense records.
        </p>
      )}
      {stockHistoryOpen && <StockHistoryModal onClose={() => setStockHistoryOpen(false)} />}
      {completionTarget && (
        <VisitDisposalDialog
          key={completionTarget._id}
          appointment={completionTarget}
          canPrescribe={canPrescriptions}
          onClose={() => setCompletionTarget(null)}
          onComplete={async (completion) => {
            const result = await onStatus(completionTarget, 'Completed', completion);
            if (result?.ok) setCompletionTarget(null);
            return result;
          }}
        />
      )}
    </div>
  );
}

export { DataPage };
