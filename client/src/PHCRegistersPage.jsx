import './clinical.css';
import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle, ArrowDownToLine, ArrowRight, CheckCircle2, ClipboardCheck,
  Pencil, Plus, Printer, Search, ShieldCheck, Trash2, X,
} from 'lucide-react';
import api from './api.js';
import { digitsOnly, filterPersonNameInput, formatCnicInput, validatePhcValues } from './validation.js';

const clinicDateParts = (value = new Date()) => {
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return null;
  return Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(dt).map(({ type, value: part }) => [type, part]));
};

const localDateTimeInput = (value = new Date()) => {
  const parts = clinicDateParts(value);
  return parts ? `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}` : '';
};

const localDateInput = (value = new Date()) => {
  const parts = clinicDateParts(value);
  return parts ? `${parts.year}-${parts.month}-${parts.day}` : '';
};

const localTimeInput = (value = new Date()) => {
  const parts = clinicDateParts(value);
  return parts ? `${parts.hour}:${parts.minute}` : '';
};

const normalizeDisposal = (value) => ({
  'Medication Given': 'Discharged',
  'Follow-up Advised': 'Referred',
}[value] || value);

export const PHC_REGISTERS = [
  {
    id: 'opd_emergency',
    title: 'OPD & Emergency Register',
    shortTitle: '1. OPD & Emergency',
    subtitle: 'Exact Punjab Healthcare Commission (PHC) OPD & Emergency patient log.',
    columns: [
      ['dateTime', 'Date/Time'],
      ['opdMrNumber', 'OPD # / MR #'],
      ['name', 'Name'],
      ['relationName', 'S/O, W/O, D/O'],
      ['ageSex', 'Age/Sex'],
      ['visitNumber', 'Visit #'],
      ['cnicContact', 'CNIC / Contact #'],
      ['address', 'Address'],
      ['serviceOrDoctor', 'Required Service / Doctor'],
      ['disposal', 'Disposal'],
    ],
    fields: [
      ['dateTime', 'Date/Time', 'datetime-local', true],
      ['opdMrNumber', 'OPD # / MR #', 'text', false, 'e.g. PAT-2026-0001 / OPD-12'],
      ['name', 'Name', 'text', true, 'Patient full name'],
      ['relationName', 'S/O, W/O, D/O', 'text', false, 'e.g. S/O Muhammad Tariq'],
      ['ageSex', 'Age/Sex', 'text', false, 'e.g. 34Y / M'],
      ['visitNumber', 'Visit #', 'text', false, 'e.g. 1st / Follow-up #2'],
      ['cnicContact', 'CNIC / Contact #', 'text', false, 'e.g. 35202-XXXXXXX-X / 0300-1234567'],
      ['address', 'Address', 'text', false, 'Residential address'],
      ['serviceOrDoctor', 'Required Service / Doctor', 'text', true, 'e.g. General OPD / Dr. Ahmed'],
      ['disposal', 'Disposal', 'select', false, ['Discharged', 'Referred', 'Admitted']],
    ],
  },
  {
    id: 'consumables_hygiene',
    title: 'Consumables & Daily Hygiene Log',
    shortTitle: '2. Consumables & Hygiene',
    subtitle: 'Consumable stock ledger and daily clinic mopping / hygiene compliance log.',
    columns: [
      ['dateTime', 'Date/Time'],
      ['itemDescription', 'Item / Description'],
      ['received', 'Received'],
      ['issued', 'Issued'],
      ['balance', 'Balance'],
      ['hygieneStatus', 'Daily Mopping / Hygiene Status'],
      ['remarks', 'Remarks'],
      ['staffSign', 'Staff / Sign'],
    ],
    fields: [
      ['dateTime', 'Date/Time', 'datetime-local', true],
      ['itemDescription', 'Item / Description', 'text', true, 'e.g. Phenyl / Disinfectant / Gloves / Daily Clinic Cleaning'],
      ['received', 'Received', 'number', false, '0'],
      ['issued', 'Issued', 'number', false, '0'],
      ['balance', 'Balance', 'number', false, 'Leave blank to calculate balance'],
      ['hygieneStatus', 'Daily Mopping / Hygiene Status', 'select-or-text', true, [
        'Mopped & Sanitized (Morning & Evening)',
        'Mopped & Sanitized (Morning)',
        'Mopped & Sanitized (Evening)',
        'Deep Disinfection Completed',
        'Pending',
      ]],
      ['remarks', 'Remarks', 'text', false, 'Waiting area, consultation room & washroom sanitized'],
      ['staffSign', 'Staff / Sign', 'text', true, 'Staff name / initials'],
    ],
  },
  {
    id: 'complaints_feedback',
    title: 'Complaints & Feedback Register',
    shortTitle: '3. Complaints & Feedback',
    subtitle: 'PHC patient complaint intake, investigation, resolution, and quality improvement log.',
    columns: [
      ['dateTime', 'Date/Time'],
      ['complainantParticulars', 'Complainant Particulars'],
      ['contactNo', 'Contact No.'],
      ['complaintDetail', 'Detail of the Complaint'],
      ['priority', 'Priority'],
      ['investigationDetail', 'Detail of the Investigation'],
      ['datesComplainantContacted', 'Date(s) Complainant Contacted'],
      ['outcome', 'Outcome'],
      ['dateComplainantInformed', 'Date Complainant Informed'],
      ['qualityImprovement', 'Quality Improvement / Policy or Procedure Change'],
      ['signature', 'Signature'],
    ],
    fields: [
      ['dateTime', 'Date/Time', 'datetime-local', true],
      ['complainantParticulars', 'Complainant Particulars', 'text', true, 'Name & relation / MR #'],
      ['contactNo', 'Contact No.', 'tel', false, '03XX-XXXXXXX'],
      ['complaintDetail', 'Detail of the Complaint', 'textarea', true, 'Exact description of complaint or feedback'],
      ['priority', 'Priority', 'select', false, ['Low', 'Medium', 'High', 'Urgent']],
      ['investigationDetail', 'Detail of the Investigation', 'textarea', false, 'Findings & verification steps'],
      ['datesComplainantContacted', 'Date(s) Complainant Contacted', 'text', false, 'e.g. 2026-12-05'],
      ['outcome', 'Outcome', 'textarea', false, 'Resolution / action taken'],
      ['dateComplainantInformed', 'Date Complainant Informed', 'text', false, 'e.g. 2026-12-06'],
      ['qualityImprovement', 'Quality Improvement / Policy or Procedure Change', 'textarea', false, 'Preventive SOP / policy update'],
      ['signature', 'Signature', 'text', false, 'Clinic Incharge / Admin sign'],
    ],
  },
  {
    id: 'staff_leave_reliever',
    title: 'Staff Leave & Reliever Register',
    shortTitle: '4. Staff Leave & Reliever',
    subtitle: 'Staff leave records and designated duty relievers for PHC inspection readiness.',
    columns: [
      ['employeeId', 'Employee ID'],
      ['employeeName', 'Employee Name'],
      ['department', 'Department'],
      ['designation', 'Position/Designation'],
      ['leaveType', 'Leave Type'],
      ['startDate', 'Start Date'],
      ['endDate', 'End Date'],
      ['numberOfDays', 'Number of Days'],
      ['relieverNameDesignation', 'Reliever Name/Designation'],
    ],
    fields: [
      ['employeeId', 'Employee ID', 'text', false, 'e.g. EMP-01'],
      ['employeeName', 'Employee Name', 'text', true, 'Full name'],
      ['department', 'Department', 'text', false, 'e.g. OPD / Reception / Nursing'],
      ['designation', 'Position/Designation', 'text', false, 'e.g. Receptionist / Dispenser / MO'],
      ['leaveType', 'Leave Type', 'select', true, ['Casual Leave', 'Sick Leave', 'Annual Leave', 'Emergency Leave', 'Unpaid Leave']],
      ['startDate', 'Start Date', 'date', true],
      ['endDate', 'End Date', 'date', true],
      ['numberOfDays', 'Number of Days', 'number', false, 'Auto-calculated if left blank'],
      ['relieverNameDesignation', 'Reliever Name/Designation', 'text', false, 'Name & designation of covering staff'],
    ],
  },
  {
    id: 'visitor',
    title: 'Visitor Register',
    shortTitle: '5. Visitor Register',
    subtitle: 'Clinic visitor, vendor, and inspection entry log.',
    columns: [
      ['srNo', 'Sr. #'],
      ['visitDate', 'Date'],
      ['visitTime', 'Time'],
      ['visitorName', 'Visitor Name'],
      ['purposeOfVisit', 'Purpose of Visit'],
      ['contactNo', 'Contact #'],
      ['cnicNo', 'CNIC #'],
      ['visitingDepartment', 'Visiting Department'],
      ['visitingStaffName', 'Visiting Staff Name'],
      ['visitorSignature', 'Visitor Signature'],
    ],
    fields: [
      ['srNo', 'Sr. #', 'number', false, 'Auto-assigned if blank'],
      ['visitDate', 'Date', 'date', true],
      ['visitTime', 'Time', 'time', false],
      ['visitorName', 'Visitor Name', 'text', true, 'Full name'],
      ['purposeOfVisit', 'Purpose of Visit', 'text', true, 'e.g. Medical Rep / PHC Inspection / Maintenance'],
      ['contactNo', 'Contact #', 'tel', false, '03XX-XXXXXXX'],
      ['cnicNo', 'CNIC #', 'text', false, 'XXXXX-XXXXXXX-X'],
      ['visitingDepartment', 'Visiting Department', 'text', false, 'e.g. Admin / OPD / Pharmacy'],
      ['visitingStaffName', 'Visiting Staff Name', 'text', false, 'Staff or doctor visited'],
      ['visitorSignature', 'Visitor Signature', 'text', false, 'Initials / signed'],
    ],
  },
];

export function PHCRegistersPage({ user, initialTab = 'opd_emergency', permissions = [], onToast, onHygieneStatusChange }) {
  const [activeRegisterId, setActiveRegisterId] = useState(initialTab);
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState('');
  const [modalState, setModalState] = useState(null);
  const [exportBusy, setExportBusy] = useState('');
  const [printingRegister, setPrintingRegister] = useState(false);
  const [revision, refresh] = React.useReducer(n => n + 1, 0);
  const [loadFailed, setLoadFailed] = useState(false);
  const filtered = Boolean(search.trim() || from || to);
  const clearFilters = () => { setSearch(''); setFrom(''); setTo(''); };
  const [clock, setClock] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const handleAfterPrint = () => setPrintingRegister(false);
    window.addEventListener('afterprint', handleAfterPrint);
    return () => window.removeEventListener('afterprint', handleAfterPrint);
  }, []);

  useEffect(() => {
    if (initialTab && PHC_REGISTERS.some((reg) => reg.id === initialTab)) {
      setActiveRegisterId(initialTab);
    }
  }, [initialTab]);

  const activeRegister = PHC_REGISTERS.find((reg) => reg.id === activeRegisterId) || PHC_REGISTERS[0];

  const loadData = useCallback(async (signal) => {
    try {
      const params = {
        registerType: activeRegisterId,
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
      };
      const [entriesRes, statusRes] = await Promise.all([
        api.get('/phc-registers', { params, signal }),
        api.get('/phc-registers/status/today', { signal }),
      ]);
      if (signal?.aborted) return;
      setRows(Array.isArray(entriesRes.data) ? entriesRes.data : []);
      setStatus(statusRes.data);

    } catch (requestError) {
      if (signal?.aborted || requestError.code === 'ERR_CANCELED') return;
      setRows([]);
      setLoadFailed(true);
      setError(requestError.response?.data?.message || 'Could not load PHC register entries.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [activeRegisterId, search, from, to]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setLoadFailed(false);
    const timer = setTimeout(() => loadData(controller.signal), search.trim() ? 250 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [loadData, revision, search]);

  async function downloadExcel(endpoint, filename) {
    setExportBusy(filename);
    setError('');
    try {
      const params = { ...(search.trim() ? { search: search.trim() } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}) };
      const response = await api.get(endpoint, { responseType: 'blob', params });
      const href = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = href;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(href), 60000);
      onToast('PHC Excel sheet exported');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to export PHC register.');
    } finally {
      setExportBusy('');
    }
  }

  async function deleteEntry(row) {
    if (!window.confirm('Delete this PHC register entry? This action cannot be undone.')) return;
    try {
      await api.delete(`/phc-registers/${row._id}`);
      onToast('Register entry deleted');
      refresh();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not delete register entry.');
    }
  }

  function openQuickHygieneModal() {
    setActiveRegisterId('consumables_hygiene');
    setModalState({
      mode: 'create',
      register: PHC_REGISTERS.find((reg) => reg.id === 'consumables_hygiene'),
      prefill: {
        dateTime: localDateTimeInput(),
        itemDescription: 'Daily Clinic Mopping & Surface Disinfection',
        hygieneStatus: 'Mopped & Sanitized (Morning & Evening)',
        staffSign: user?.name || '',
      },
    });
  }

  const clinicHour = Number(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Karachi',
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(clock)));
  const hygieneMissing = Boolean(status && !status.hygieneLoggedToday && clinicHour >= 16);
  const branding = user?.clinicSettings || {};

  // Only publish actual status changes, even if the parent recreates its callback.
  const notifyHygiene = React.useRef(onHygieneStatusChange);
  useEffect(() => {
    notifyHygiene.current = onHygieneStatusChange;
  }, [onHygieneStatusChange]);
  useEffect(() => {
    if (status) notifyHygiene.current?.({ ...status, hygieneReminderDue: hygieneMissing });
  }, [status, hygieneMissing]);

  return (
    <div className="data-page phc-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">CLINIC RECORDS</div>
          <h1>PHC registers</h1>
          <p>Choose a register to record an entry, print a date range or export to Excel.</p>
        </div>
        <div className="page-heading-actions">
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              setPrintingRegister(true);
              window.setTimeout(() => window.print(), 40);
            }}
            title="Print this register" disabled={loading || loadFailed}
          >
            <Printer size={15} /> Print register
          </button>
          <button
            type="button"
            className="secondary-button"
            disabled={!!exportBusy}
            onClick={() => downloadExcel(
              `/phc-registers/${activeRegister.id}/export.xlsx`,
              `phc-${activeRegister.id}-${localDateInput()}.xlsx`,
            )}
          >
            <ArrowDownToLine size={15} /> {exportBusy.startsWith('phc-' + activeRegister.id) ? 'Exporting…' : 'Export register'}
          </button>
          <button
            type="button"
            className="secondary-button"
            disabled={!!exportBusy}
            onClick={() => downloadExcel(
              '/phc-registers/compliance-pack.xlsx',
              `phc-5-registers-pack-${localDateInput()}.xlsx`,
            )}
          >
            <ShieldCheck size={15} /> {exportBusy.startsWith('phc-5-') ? 'Exporting…' : 'Export all five'}
          </button>
          <button
            type="button"
            className="primary-button"
            onClick={() => setModalState({ mode: 'create', register: activeRegister })}
          >
            <Plus size={16} /> Add Entry
          </button>
        </div>
      </div>

      {hygieneMissing ? (
        <div className="hygiene-reminder-banner" role="status">
          <div className="hygiene-reminder-copy">
            <AlertTriangle size={18} />
            <div>
              <b>End-of-day reminder: today&apos;s hygiene log is still pending.</b>
              <span>Record today&apos;s consumables and daily cleaning status when your team is ready.</span>
            </div>
          </div>
          <button type="button" className="primary-button" onClick={openQuickHygieneModal}>
            <ClipboardCheck size={15} /> Log Today&apos;s Hygiene
          </button>
        </div>
      ) : status?.hygieneLoggedToday ? (
        <div className="hygiene-complete-banner" role="status">
          <CheckCircle2 size={16} />
          <span>
            <b>Today&apos;s Consumables &amp; Daily Hygiene Log Recorded</b> ({status.todayHygieneCount}{' '}
            {status.todayHygieneCount === 1 ? 'entry' : 'entries'} today)
          </span>
        </div>
      ) : null}

      <div className="phc-tabs" role="group" aria-label="PHC Compliance Registers">
        {PHC_REGISTERS.map((reg) => {
          const count = status?.countsByRegister?.[reg.id] ?? (status ? 0 : "–");
          const needsAttention = reg.id === 'consumables_hygiene' && hygieneMissing;
          return (
            <button
              key={reg.id}
              type="button"
              aria-pressed={activeRegisterId === reg.id}
              className={`phc-tab ${activeRegisterId === reg.id ? 'active' : ''}`}
              onClick={() => { setActiveRegisterId(reg.id); setSearch(''); }}
            >
              <span>{reg.shortTitle.replace(/^\d+\. /, "")}</span>
              <span className="phc-tab-count">{count}</span>
              {needsAttention && <span className="nav-dot" title="Daily hygiene entry due today" />}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="error-banner" role="alert">
          {error}
          <button onClick={() => setError('')} aria-label="Dismiss"><X size={16} /></button>
        </div>
      )}

      <section className="panel table-panel clinical-history">
        <div className="table-toolbar">
          <div>
            <div className="result-count">
              <b>{activeRegister.title}</b>
              <span className="toolbar-divider" />
              <span aria-live="polite">{loading ? 'Updating…' : loadFailed ? 'Unavailable' : rows.length + (rows.length === 1 ? ' record' : ' records')}</span>
            </div>
          </div>
          <div className="table-tools">
            <label className="clinical-date">From<input
              className="filter-date"
              type="date"
              aria-label="Filter from date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            /></label>
            <label className="clinical-date">To<input
              className="filter-date"
              type="date"
              aria-label="Filter to date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
            /></label>
            <label className="search-box">
              <Search size={16} />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search entries…"
                aria-label={`Search ${activeRegister.title}`}
              />
            </label>
            {filtered && <button className="text-button" type="button" onClick={clearFilters}>Clear filters</button>}
          </div>
        </div>
        {loading || loadFailed || !rows.length ? (
          <div className="clinical-state" role="status">
            {loading ? <div className="motion-safe:animate-pulse space-y-3" aria-label="Loading entries">
              <div className="h-3 rounded bg-slate-200" /><div className="h-3 w-3/4 rounded bg-slate-200" />
            </div> : loadFailed ? (
              <button type="button" className="secondary-button" onClick={refresh}>Retry loading entries</button>
            ) : filtered ? 'No entries match these filters.' : <>
              <ClipboardCheck className="mx-auto mb-2 text-teal-700" />
              <strong className="block text-slate-800">No entries yet</strong>
              Select Add Entry to start this register.
            </>}
          </div>
        ) : (
        <div className="table-scroll" tabIndex={0} role="region" aria-label={activeRegister.title}>
          <table className="phc-register-table">
            <thead>
              <tr>
                {activeRegister.columns.map(([key, label]) => (
                  <th key={key}>{label}</th>
                ))}
                <th className="actions-heading">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row._id}>
                  {activeRegister.columns.map(([key, label]) => (
                    <td data-label={label} key={key}>{formatDisplayCell(key, row[key])}</td>
                  ))}
                  <td data-label="Actions">
                    <div className="row-actions">
                      <button
                        type="button"
                        className="row-action"
                        title="Edit entry"
                        onClick={() => setModalState({ mode: 'edit', register: activeRegister, row })}
                      >
                        <Pencil size={15} />
                      </button>
                      {user?.role === 'clinic_admin' && (
                        <button
                          type="button"
                          className="row-action delete-action"
                          title="Delete entry"
                          onClick={() => deleteEntry(row)}
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        )}
      </section>

      {/* Official @media print PHC Compliance Register Sheet (zero format alteration) */}
      {printingRegister && (
      <div className="phc-print-sheet">
        <header className="phc-print-header">
          <div>
            <h1>{branding.displayName || user?.clinicName || 'Clinic'}</h1>
            {branding.address && <p>{branding.address}</p>}
            {branding.phone && <p>Contact: {branding.phone}</p>}
          </div>
          <div className="phc-print-title-block">
            <span>PUNJAB HEALTHCARE COMMISSION (PHC) COMPLIANCE REGISTER</span>
            <h2>{activeRegister.title}</h2>
            <p>
              Printed: {new Date().toLocaleDateString()} {from || to ? `· Period: ${from || 'Start'} to ${to || 'Present'}` : ''}
            </p>
          </div>
        </header>
        <table>
          <thead>
            <tr>
              {activeRegister.columns.map(([key, label]) => (
                <th key={key}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={activeRegister.columns.length}>No entries recorded for this period.</td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row._id}>
                  {activeRegister.columns.map(([key]) => (
                    <td key={key}>{formatDisplayCell(key, row[key], true)}</td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
        <footer className="phc-print-footer">
          <span>Verified By / Clinic Incharge Signature: ____________________________</span>
          <span>mareeez.com · Smart Clinic Management, Zero PHC Tension.</span>
        </footer>
      </div>
      )}

      {modalState && (
        <PHCEntryModal
          modalState={modalState}
          user={user}
          canReadPatients={permissions.includes('patients')}
          onClose={() => setModalState(null)}
          onSaved={() => {
            setModalState(null);
            onToast(modalState.mode === 'edit' ? 'PHC register entry updated' : 'PHC register entry saved');
            refresh();
          }}
        />
      )}
    </div>
  );
}

function PHCEntryModal({ modalState, user, canReadPatients, onClose, onSaved }) {
  const { mode, register, row, prefill } = modalState;
  const [values, setValues] = useState(() => {
    const initial = {};
    for (const [key, , type] of register.fields) {
      let val = row?.[key] ?? prefill?.[key] ?? '';
      if (type === 'datetime-local') val = row?.[key] ? localDateTimeInput(row[key]) : (prefill?.[key] || localDateTimeInput());
      else if (type === 'date') {
        if (row?.[key]) val = localDateInput(row[key]);
        else if (key === 'visitDate') val = localDateInput();
      } else if (type === 'time' && !val && key === 'visitTime') {
        val = localTimeInput();
      }
      if (key === 'disposal') val = normalizeDisposal(val);
      initial[key] = val;
    }
    if (register.id === 'consumables_hygiene' && !initial.staffSign && mode === 'create') {
      initial.staffSign = user?.name || '';
    }
    return initial;
  });
  const [patients, setPatients] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    if (register.id !== 'opd_emergency' || mode !== 'create' || !canReadPatients) return undefined;
    const controller = new AbortController();
    api.get('/patients', { signal: controller.signal })
      .then(({ data }) => { if (Array.isArray(data)) setPatients(data); })
      .catch((requestError) => {
        if (controller.signal.aborted || requestError.code === 'ERR_CANCELED') return;
        setError(requestError.response?.data?.message || 'Could not load patients for register prefill.');
      });
    return () => controller.abort();
  }, [register.id, mode, canReadPatients]);

  const setField = (key, val) => {
    setValues((current) => ({ ...current, [key]: val }));
    setFieldErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  function prefillFromPatient(patientObjectId) {
    const patient = patients.find((p) => p._id === patientObjectId);
    if (!patient) return;
    const sexShort = patient.gender ? patient.gender[0] : '';
    const age = patient.age ?? '';
    const ageMonths = patient.ageMonths ?? 0;
    setValues((current) => ({
      ...current,
      opdMrNumber: patient.patientId || '',
      name: patient.name || '',
      ageSex: `${age}Y${ageMonths ? ` ${ageMonths}M` : ''}${sexShort ? ` / ${sexShort}` : ''}`,
      relationName: patient.relationName || '',
      cnicContact: [patient.cnic, patient.phone].filter(Boolean).join(' / '),
      address: patient.address || '',
    }));
  }

  async function submit(event) {
    event.preventDefault();
    const errors = validatePhcValues(register.id, values);
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      setError('Please correct the highlighted fields.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = { ...values, registerType: register.id };
      if (register.id === 'consumables_hygiene' && payload.balance === '') delete payload.balance;
      if (mode === 'edit') {
        await api.patch(`/phc-registers/${row._id}`, payload);
      } else {
        await api.post('/phc-registers', payload);
      }
      onSaved();
    } catch (requestError) {
      setFieldErrors(requestError.response?.data?.fieldErrors || {});
      setError(requestError.response?.data?.message || 'Unable to save PHC register entry.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="record-modal phc-entry-modal" role="dialog" aria-modal="true" aria-labelledby="phc-modal-title">
        <div className="modal-header">
          <div>
            <div className="eyebrow">PHC COMPLIANCE REGISTER</div>
            <h2 id="phc-modal-title">{mode === 'edit' ? `Edit · ${register.title}` : `New Entry · ${register.title}`}</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close"><X size={19} /></button>
        </div>

        <form onSubmit={submit}>
          <div className="modal-fields">
            {register.id === 'opd_emergency' && mode === 'create' && patients.length > 0 && (
              <label className="field-control full-width">
                Quick pre-fill from registered patient (optional)
                <select defaultValue="" onChange={(event) => prefillFromPatient(event.target.value)}>
                  <option value="">Choose a patient to pre-fill MR #, Name, Age/Sex, Contact, Address…</option>
                  {patients.map((patient) => (
                    <option key={patient._id} value={patient._id}>
                      {patient.name} · {patient.patientId} · {patient.phone}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {register.fields.map(([key, label, type, required, extra]) => {
              if (type === 'select') {
                return (
                  <label className="field-control" key={key}>
                    {label}
                    <select required={required} aria-invalid={Boolean(fieldErrors[key])} value={values[key] ?? ''} onChange={(event) => setField(key, event.target.value)}>
                      <option value="">Select…</option>
                      {extra.map((option) => <option key={option} value={option}>{option}</option>)}
                    </select>
                    {fieldErrors[key] && <small className="field-error">{fieldErrors[key]}</small>}
                  </label>
                );
              }
              if (type === 'select-or-text') {
                return (
                  <label className="field-control full-width" key={key}>
                    {label}
                    <input
                      list={`phc-list-${key}`}
                      required={required}
                      aria-invalid={Boolean(fieldErrors[key])}
                      value={values[key] ?? ''}
                      onChange={(event) => setField(key, event.target.value)}
                      placeholder="Select or type hygiene status…"
                    />
                    <datalist id={`phc-list-${key}`}>
                      {extra.map((option) => <option key={option} value={option} />)}
                    </datalist>
                    {fieldErrors[key] && <small className="field-error">{fieldErrors[key]}</small>}
                  </label>
                );
              }
              if (type === 'textarea') {
                return (
                  <label className="field-control full-width" key={key}>
                    {label}
                    <textarea
                      rows="2"
                      required={required}
                      aria-invalid={Boolean(fieldErrors[key])}
                      placeholder={typeof extra === 'string' ? extra : undefined}
                      value={values[key] ?? ''}
                      onChange={(event) => setField(key, event.target.value)}
                    />
                    {fieldErrors[key] && <small className="field-error">{fieldErrors[key]}</small>}
                  </label>
                );
              }
              return (
                <label className={`field-control ${['address', 'remarks', 'relieverNameDesignation'].includes(key) ? 'full-width' : ''}`} key={key}>
                  {label}
                  <input
                    type={type}
                    required={required}
                    aria-invalid={Boolean(fieldErrors[key])}
                    min={type === 'number' ? 0 : undefined}
                    maxLength={key === 'contactNo' ? 11 : key === 'cnicNo' ? 15 : ['name', 'relationName', 'employeeName', 'visitorName', 'visitingStaffName', 'staffSign', 'complainantParticulars'].includes(key) ? 120 : undefined}
                    inputMode={['contactNo', 'cnicNo'].includes(key) ? 'numeric' : undefined}
                    pattern={key === 'contactNo' ? '03\\d{9}' : undefined}
                    placeholder={typeof extra === 'string' ? extra : undefined}
                    value={values[key] ?? ''}
                    onChange={(event) => {
                      const personFields = ['name', 'relationName', 'employeeName', 'visitorName', 'visitingStaffName', 'staffSign', 'complainantParticulars'];
                      const value = personFields.includes(key) ? filterPersonNameInput(event.target.value)
                        : key === 'contactNo' ? digitsOnly(event.target.value, 11)
                          : key === 'cnicNo' ? formatCnicInput(event.target.value)
                            : event.target.value;
                      setField(key, value);
                    }}
                  />
                  {fieldErrors[key] && <small className="field-error">{fieldErrors[key]}</small>}
                </label>
              );
            })}
          </div>
          {error && <div className="form-error" role="alert">{error}</div>}
          <div className="modal-footer">
            <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>
            <button className="primary-button" disabled={saving}>
              {saving ? 'Saving…' : mode === 'edit' ? 'Save Changes' : 'Save Register Entry'} <ArrowRight size={15} />
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function formatDisplayCell(key, value, plainText = false) {
  if (value === undefined || value === null || value === '') return plainText ? '' : <span className="cell-muted">—</span>;
  if (key === 'disposal') value = normalizeDisposal(value);
  if (key === 'dateTime') {
    const dt = new Date(value);
    if (Number.isNaN(dt.getTime())) return String(value);
    return `${dt.toLocaleDateString([], { timeZone: 'Asia/Karachi', month: 'short', day: 'numeric', year: 'numeric' })} ${dt.toLocaleTimeString([], { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit' })}`;
  }
  if (key === 'startDate' || key === 'endDate') {
    const dt = new Date(value);
    return Number.isNaN(dt.getTime()) ? String(value) : dt.toLocaleDateString([], { timeZone: 'Asia/Karachi', month: 'short', day: 'numeric', year: 'numeric' });
  }
  if (key === 'disposal' && !plainText) {
    const tone = value === 'Discharged'
      ? 'status-completed'
      : value === 'Follow-up Advised'
        ? 'status-low-stock'
        : value === 'Referred'
          ? 'status-cancelled'
          : 'status-in-stock';
    return <span className={`status-badge ${tone}`}>{value}</span>;
  }
  if (key === 'priority' && !plainText) {
    const tone = value === 'Urgent' || value === 'High' ? 'status-cancelled' : value === 'Medium' ? 'status-low-stock' : 'status-in-stock';
    return <span className={`status-badge ${tone}`}>{value}</span>;
  }
  if (key === 'srNo' && !plainText) {
    return <span className="id-chip">#{value}</span>;
  }
  return value;
}
