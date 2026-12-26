import { ModalSurface } from './ModalSurface.jsx';
import { Skeleton, EmptyState, ErrorNotice } from './Feedback.jsx';
import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Building2, Check, Copy, Eye, EyeOff, Plus, Search, X } from 'lucide-react';
import { cash } from './formatters.js';
import api from './api.js';
import {
  digitsOnly,
  filterPersonNameInput,
  isNonNegativeNumber,
  isValidDateValue,
  validateClinicProvision,
} from './validation.js';
import { moduleLabels, soloModules, allModuleKeys } from './records.js';

function RecoveryPanel() {
  const [snapshots, setSnapshots] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/super-admin/backups');
      setSnapshots(data);
      setMessage('');
    } catch {
      setMessage('Could not check backup status.');
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  async function download(day) {
    setBusy(true);
    try {
      const { data } = await api.get('/super-admin/backups/' + day, { responseType: 'blob' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(data);
      link.download = 'mareeez-' + day + '.mrz';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      setMessage('Keep the encrypted file outside Atlas and store BACKUP_KEY separately.');
    } catch {
      setMessage('Download failed. Check the server logs and retry.');
    } finally {
      setBusy(false);
    }
  }
  const latest = snapshots?.entries?.[0];
  const stale = latest && Date.now() - Date.parse(latest.verifiedAt) > 36 * 3600000;
  return (
    <section
      style={{
        padding: '16px',
        border: '1px solid #ccdbdf',
        borderRadius: 12,
        background: 'white',
        marginBottom: 18,
      }}
    >
      <strong>Database recovery · all clinics</strong>
      <p role="status">
        {!snapshots
          ? 'Checking…'
          : !snapshots.enabled
            ? 'Backups disabled'
            : !latest
              ? 'No verified backup yet'
              : (stale ? 'Overdue. Last verified ' : 'Last verified ') +
                new Date(latest.verifiedAt).toLocaleString()}
      </p>
      <p>Last three active days on this cluster. Download a copy for separate storage.</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
        <button className="secondary-button" type="button" onClick={load}>
          Refresh status
        </button>
        {snapshots?.entries.map((item) => (
          <button
            className="secondary-button"
            type="button"
            key={item._id}
            disabled={busy}
            onClick={() => download(item._id)}
          >
            Download {item._id}
          </button>
        ))}
      </div>
      {message && <p role="status">{message}</p>}
    </section>
  );
}

function SuperAdminDashboard({ onToast }) {
  const [clinics, setClinics] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingClinic, setEditingClinic] = useState(null);
  const [planTier, setPlanTier] = useState('Solo Practitioner');
  const [enabledModules, setEnabledModules] = useState(soloModules);
  const [maxDoctors, setMaxDoctors] = useState(1);
  const [maxStaff, setMaxStaff] = useState(1);
  const [monthlyFeePkr, setMonthlyFeePkr] = useState(5000);
  const [allowedStaffRoles, setAllowedStaffRoles] = useState(['Receptionist']);
  const [subscriptionExpiryDraft, setSubscriptionExpiryDraft] = useState('');
  const [renewalContactDraft, setRenewalContactDraft] = useState('');
  const [renewalDates, setRenewalDates] = useState({});
  const [renewalBusy, setRenewalBusy] = useState('');
  const [credentials, setCredentials] = useState(null);
  const [quotaDrafts, setQuotaDrafts] = useState({});
  const [quotaBusy, setQuotaBusy] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [copied, setCopied] = useState(false);
  const [adminPassword, setAdminPassword] = useState('');
  const [adminPasswordVisible, setAdminPasswordVisible] = useState(false);

  const loadClinics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/super-admin/clinics');
      setClinics(data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not load tenant clinics');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    loadClinics();
  }, [loadClinics]);

  async function createClinic(event) {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(event.currentTarget).entries());
    Object.assign(payload, {
      planTier,
      enabledModules,
      maxDoctors,
      maxStaff,
      monthlyFeePkr,
      allowedStaffRoles,
      subscriptionExpiresAt: subscriptionExpiryDraft,
      renewalContact: renewalContactDraft,
    });
    const errors = validateClinicProvision(payload, !editingClinic);
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      setError('Please correct the highlighted fields.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      if (editingClinic) {
        await api.patch(`/super-admin/clinics/${editingClinic._id}`, payload);
      } else {
        const { data } = await api.post('/super-admin/clinics', payload);
        setCredentials({ ...data.admin, heading: 'Clinic created — admin credentials are shown once' });
        setCopied(false);
        setAdminPassword('');
      }
      setFormOpen(false);
      setEditingClinic(null);
      await loadClinics();
      onToast(editingClinic ? 'Clinic plan updated' : 'Clinic and Clinic Admin created successfully');
    } catch (requestError) {
      const message = requestError.response?.data?.message || 'Could not create clinic';
      setFieldErrors(requestError.response?.data?.fieldErrors || {});
      setError(message);
      onToast(message, 'error');
    } finally {
      setSaving(false);
    }
  }

  function openClinicPlan(clinic = null) {
    setEditingClinic(clinic);
    setPlanTier(clinic?.planTier || 'Solo Practitioner');
    setEnabledModules(clinic?.enabledModules || soloModules);
    setMaxDoctors(clinic?.maxDoctors ?? (clinic?.planTier === 'Small Clinic' ? 3 : 1));
    setMaxStaff(clinic?.maxStaff ?? (clinic?.planTier === 'Small Clinic' ? 5 : 1));
    setMonthlyFeePkr(clinic ? (clinic.monthlyFeePkr ?? 5000) : 5000);
    setAllowedStaffRoles(clinic?.allowedStaffRoles || ['Receptionist']);
    setSubscriptionExpiryDraft(
      clinic?.subscriptionExpiresAt ? new Date(clinic.subscriptionExpiresAt).toISOString().slice(0, 10) : '',
    );
    setRenewalContactDraft(clinic?.renewalContact || '');
    setFormOpen(true);
    setAdminPassword('');
    setAdminPasswordVisible(false);
    setError('');
    setFieldErrors({});
  }

  function selectPlanTier(tier) {
    setPlanTier(tier);
    if (tier === 'Solo Practitioner') {
      setEnabledModules(soloModules);
      setMaxDoctors(1);
      setMaxStaff(1);
      setAllowedStaffRoles(['Receptionist']);
    } else if (tier === 'Small Clinic') {
      setEnabledModules(allModuleKeys);
      setMaxDoctors(3);
      setMaxStaff(5);
      setAllowedStaffRoles(['Receptionist', 'Clinic Manager', 'Accountant']);
    } else {
      setEnabledModules(allModuleKeys);
    }
  }

  function generateAdminPassword() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%_-';
    const bytes = new Uint8Array(24);
    window.crypto.getRandomValues(bytes);
    setAdminPassword(Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join(''));
    setAdminPasswordVisible(true);
  }

  async function toggleClinic(clinic) {
    setError('');
    try {
      const { data } = await api.patch(`/super-admin/clinics/${clinic._id}/status`, {
        isActive: !clinic.isActive,
      });
      setClinics((items) =>
        items.map((item) => (item._id === clinic._id ? { ...item, isActive: data.isActive } : item)),
      );
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not change clinic status');
    }
  }

  async function saveDoctorLimit(clinic) {
    const maxDoctors = Number(quotaDrafts[clinic._id] ?? clinic.maxDoctors);
    if (!isNonNegativeNumber(quotaDrafts[clinic._id] ?? clinic.maxDoctors, true)) {
      setError('Doctor limit must be a non-negative whole number.');
      return;
    }
    setQuotaBusy(clinic._id);
    setError('');
    try {
      const { data } = await api.patch(`/super-admin/clinics/${clinic._id}`, { maxDoctors });
      setClinics((items) =>
        items.map((item) => (item._id === clinic._id ? { ...item, maxDoctors: data.maxDoctors } : item)),
      );
      setQuotaDrafts((drafts) => {
        const next = { ...drafts };
        delete next[clinic._id];
        return next;
      });
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not change the doctor limit');
    } finally {
      setQuotaBusy('');
    }
  }

  async function renewClinic(clinic, months) {
    setRenewalBusy(clinic._id);
    setError('');
    try {
      const { data } = await api.patch(`/super-admin/clinics/${clinic._id}/subscription`, { months });
      setClinics((items) => items.map((item) => (item._id === clinic._id ? { ...item, ...data } : item)));
      onToast(`${clinic.name} subscription extended`);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not renew this subscription');
    } finally {
      setRenewalBusy('');
    }
  }

  async function renewToCustomDate(clinic) {
    const expiryEnd = new Date(`${renewalDates[clinic._id]}T23:59:59`);
    if (
      !isValidDateValue(renewalDates[clinic._id]) ||
      Number.isNaN(expiryEnd.getTime()) ||
      expiryEnd <= new Date()
    ) {
      setError('Choose a valid future subscription expiry date.');
      return;
    }
    setRenewalBusy(clinic._id);
    setError('');
    try {
      const { data } = await api.patch(`/super-admin/clinics/${clinic._id}/subscription`, {
        subscriptionExpiresAt: renewalDates[clinic._id],
      });
      setClinics((items) => items.map((item) => (item._id === clinic._id ? { ...item, ...data } : item)));
      setRenewalDates((drafts) => {
        const next = { ...drafts };
        delete next[clinic._id];
        return next;
      });
      onToast(`${clinic.name} subscription renewed`);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not set the subscription date');
    } finally {
      setRenewalBusy('');
    }
  }

  async function resetAdminPassword(clinic) {
    if (
      !window.confirm(
        `Issue a new password for ${clinic.name}'s primary Clinic Admin? Existing admin sessions will be revoked.`,
      )
    )
      return;
    setError('');
    try {
      const { data } = await api.patch(`/super-admin/clinics/${clinic._id}/reset-password`);
      setCredentials({ ...data, heading: 'Primary Clinic Admin password reset — credentials are shown once' });
      setCopied(false);
      onToast('Clinic Admin password reset successfully');
    } catch (requestError) {
      const message = requestError.response?.data?.message || 'Could not reset the Clinic Admin password';
      setError(message);
      onToast(message, 'error');
    }
  }

  const visibleClinics = clinics.filter((clinic) =>
    `${clinic.name} ${clinic.email} ${clinic.planTier || clinic.subscriptionPlan}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  return (
    <div className="super-admin-page">
      <RecoveryPanel />
      <EmailTemplates />
      <ResearchSummary />
      <div className="page-heading">
        <div>
          <div className="eyebrow">PLATFORM OPERATIONS</div>
          <h1>Super Admin Console</h1>
          <p>Provision tenants, module entitlements, and clinic subscriptions.</p>
        </div>
        <button className="primary-button" onClick={() => openClinicPlan()}>
          <Plus size={16} /> Create clinic
        </button>
      </div>
      {error && <ErrorNotice message={error} dismiss={() => setError('')} />}
      {credentials && (
        <section className="credentials-card">
          <div className="credentials-mark">
            <Check size={18} />
          </div>
          <div className="credentials-copy">
            <b>{credentials.heading}</b>
            <span>
              {credentials.clinicName ? `${credentials.clinicName} · ` : ''}
              {credentials.name} · {credentials.email}
            </span>
            <code>{credentials.password}</code>
          </div>
          <button
            className="secondary-button copy-button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(
                  `Email: ${credentials.email}\nPassword: ${credentials.password}`,
                );
                setCopied(true);
              } catch {
                setError('Clipboard access is unavailable; copy the credentials manually.');
              }
            }}
          >
            <Copy size={14} />
            {copied ? 'Copied' : 'Copy credentials'}
          </button>
          <button
            className="icon-button credentials-dismiss"
            onClick={() => {
              setCredentials(null);
              setCopied(false);
            }}
            aria-label="Dismiss credentials"
          >
            <X size={16} />
          </button>
        </section>
      )}
      <div className="tenant-stats">
        <div>
          <span>Total clinics</span>
          <b>{clinics.length}</b>
        </div>
        <div>
          <span>Active</span>
          <b>{clinics.filter((clinic) => clinic.isActive).length}</b>
        </div>
        <div>
          <span>Suspended</span>
          <b>{clinics.filter((clinic) => !clinic.isActive).length}</b>
        </div>
        <div>
          <span>Doctors</span>
          <b>{clinics.reduce((total, clinic) => total + clinic.doctorCount, 0)}</b>
        </div>
      </div>
      <section className="panel tenant-panel">
        <div className="tenant-toolbar">
          <div>
            <h2>Registered clinics</h2>
            <p>All clinic tenants and their assigned team counts</p>
          </div>
          <label className="search-box">
            <Search size={16} />
            <input
              placeholder="Search clinics…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
        </div>
        <div className="table-scroll">
          <table className="tenant-table">
            <thead>
              <tr>
                <th>CLINIC</th>
                <th>PLAN & MODULES</th>
                <th>TEAM / DOCTORS</th>
                <th>QUOTAS</th>
                <th>SUBSCRIPTION</th>
                <th>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td colSpan="6" className="table-message">
                    <Skeleton label="Loading clinics" />
                  </td>
                </tr>
              )}
              {!loading && visibleClinics.length === 0 && (
                <tr>
                  <td colSpan="6" className="table-message">
                    <EmptyState title="No clinics found" body="Check the clinic name or create a new clinic." />
                  </td>
                </tr>
              )}
              {!loading &&
                visibleClinics.map((clinic) => {
                  const status = clinic.isActive ? clinic.subscriptionStatus || 'Active' : 'Suspended';
                  const planName = clinic.planTier || clinic.subscriptionPlan;
                  return (
                    <tr key={clinic._id}>
                      <td>
                        <div className="tenant-name">
                          <span className="tenant-avatar">
                            <Building2 size={16} />
                          </span>
                          <span>
                            <b>{clinic.name}</b>
                            <small>
                              {clinic.email}
                              {clinic.phone ? ` · ${clinic.phone}` : ''}
                            </small>
                          </span>
                        </div>
                      </td>
                      <td>
                        <span className="plan-tag">{planName}</span>
                        <small className="tenant-module-count">
                          {clinic.enabledModules?.length || 0} modules · {cash(clinic.monthlyFeePkr)} / month
                        </small>
                      </td>
                      <td>
                        <div className="tenant-counts">
                          <b>{clinic.staffCount}</b> / {clinic.maxStaff} staff
                          <br />
                          <b>{clinic.doctorCount}</b> / {clinic.maxDoctors} doctors
                        </div>
                      </td>
                      <td>
                        <button
                          className="tenant-toggle activate-toggle"
                          onClick={() => openClinicPlan(clinic)}
                        >
                          Modules & Plan
                        </button>
                      </td>
                      <td>
                        <span className={`status-badge status-${status.toLowerCase().replace(/\s+/g, '-')}`}>
                          {status}
                        </span>
                        <small className="tenant-module-count">
                          {clinic.subscriptionExpiresAt
                            ? `Until ${new Date(clinic.subscriptionExpiresAt).toLocaleDateString()}`
                            : 'No expiry date'}
                        </small>
                        <div className="tenant-renewals">
                          <button disabled={renewalBusy === clinic._id} onClick={() => renewClinic(clinic, 1)}>
                            +1 Month
                          </button>
                          <button disabled={renewalBusy === clinic._id} onClick={() => renewClinic(clinic, 6)}>
                            +6 Months
                          </button>
                          <button disabled={renewalBusy === clinic._id} onClick={() => renewClinic(clinic, 12)}>
                            +1 Year
                          </button>
                        </div>
                        <div className="tenant-custom-renew">
                          <input
                            aria-label={`Custom expiry for ${clinic.name}`}
                            type="date"
                            value={renewalDates[clinic._id] || ''}
                            onChange={(event) =>
                              setRenewalDates((drafts) => ({ ...drafts, [clinic._id]: event.target.value }))
                            }
                          />
                          <button
                            disabled={!renewalDates[clinic._id] || renewalBusy === clinic._id}
                            onClick={() => renewToCustomDate(clinic)}
                          >
                            Set
                          </button>
                        </div>
                      </td>
                      <td>
                        <div className="tenant-actions">
                          <button
                            className={`tenant-toggle ${clinic.isActive ? 'suspend-toggle' : 'activate-toggle'}`}
                            onClick={() => toggleClinic(clinic)}
                          >
                            {clinic.isActive ? 'Suspend' : 'Activate'}
                          </button>
                          <button
                            className="tenant-toggle reset-admin-toggle"
                            onClick={() => resetAdminPassword(clinic)}
                          >
                            Reset admin password
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </section>
      {formOpen && (
        <div className="modal-backdrop">
          <ModalSurface
            className="record-modal tenant-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-clinic-title"
          >
            <div className="modal-header">
              <div>
                <div className="eyebrow">{editingClinic ? 'MODULES & PLAN' : 'TENANT PROVISIONING'}</div>
                <h2 id="create-clinic-title">
                  {editingClinic ? `Edit ${editingClinic.name}` : 'Create a clinic'}
                </h2>
              </div>
              <button
                className="icon-button"
                onClick={() => {
                  setFormOpen(false);
                  setEditingClinic(null);
                }}
                aria-label="Close"
              >
                <X size={19} />
              </button>
            </div>
            <form onSubmit={createClinic}>
              <div className="modal-fields">
                {!editingClinic && (
                  <>
                    <label className="field-control">
                      Clinic name
                      <input name="name" required maxLength={120} aria-invalid={Boolean(fieldErrors.name)} />
                      {fieldErrors.name && <small className="field-error">{fieldErrors.name}</small>}
                    </label>
                    <label className="field-control">
                      Clinic email
                      <input name="email" type="email" required aria-invalid={Boolean(fieldErrors.email)} />
                      {fieldErrors.email && <small className="field-error">{fieldErrors.email}</small>}
                    </label>
                    <label className="field-control">
                      Phone
                      <input
                        name="phone"
                        type="tel"
                        maxLength={11}
                        inputMode="numeric"
                        pattern="03[0-9]{9}"
                        onChange={(event) => {
                          event.target.value = digitsOnly(event.target.value, 11);
                        }}
                        aria-invalid={Boolean(fieldErrors.phone)}
                      />
                      {fieldErrors.phone && <small className="field-error">{fieldErrors.phone}</small>}
                    </label>
                    <label className="field-control full-width">
                      Address
                      <input name="address" maxLength={300} aria-invalid={Boolean(fieldErrors.address)} />
                      {fieldErrors.address && <small className="field-error">{fieldErrors.address}</small>}
                    </label>
                  </>
                )}
                <label className="field-control full-width">
                  Package preset
                  <select
                    aria-invalid={Boolean(fieldErrors.planTier)}
                    value={planTier}
                    onChange={(event) => selectPlanTier(event.target.value)}
                  >
                    <option>Solo Practitioner</option>
                    <option>Small Clinic</option>
                    <option>Custom</option>
                  </select>
                  {fieldErrors.planTier && <small className="field-error">{fieldErrors.planTier}</small>}
                </label>
                <fieldset className="permission-checklist full-width">
                  <legend>Enabled modules</legend>
                  <div className="permission-options plan-module-options">
                    {moduleLabels.map(([key, title]) => (
                      <label key={key}>
                        <input
                          type="checkbox"
                          checked={enabledModules.includes(key)}
                          onChange={(event) =>
                            setEnabledModules((modules) =>
                              event.target.checked
                                ? [...modules, key]
                                : modules.filter((module) => module !== key),
                            )
                          }
                        />
                        <span>
                          <b>{title}</b>
                        </span>
                      </label>
                    ))}
                  </div>
                  <small>Presets select a starting package; modules can be toggled individually.</small>
                  {fieldErrors.enabledModules && (
                    <small className="field-error">{fieldErrors.enabledModules}</small>
                  )}
                </fieldset>
                <label className="field-control">
                  Maximum doctors
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={maxDoctors}
                    aria-invalid={Boolean(fieldErrors.maxDoctors)}
                    onChange={(event) => setMaxDoctors(event.target.value)}
                    required
                  />
                  {fieldErrors.maxDoctors && <small className="field-error">{fieldErrors.maxDoctors}</small>}
                </label>
                <label className="field-control">
                  Maximum staff accounts
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={maxStaff}
                    aria-invalid={Boolean(fieldErrors.maxStaff)}
                    onChange={(event) => setMaxStaff(event.target.value)}
                    required
                  />
                  {fieldErrors.maxStaff && <small className="field-error">{fieldErrors.maxStaff}</small>}
                </label>
                <label className="field-control">
                  Monthly fee (Rs.)
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={monthlyFeePkr}
                    aria-invalid={Boolean(fieldErrors.monthlyFeePkr)}
                    onChange={(event) => setMonthlyFeePkr(event.target.value)}
                  />
                  {fieldErrors.monthlyFeePkr && (
                    <small className="field-error">{fieldErrors.monthlyFeePkr}</small>
                  )}
                </label>
                <label className="field-control">
                  Subscription expiry
                  <input
                    type="date"
                    value={subscriptionExpiryDraft}
                    aria-invalid={Boolean(fieldErrors.subscriptionExpiresAt)}
                    onChange={(event) => setSubscriptionExpiryDraft(event.target.value)}
                  />
                  {fieldErrors.subscriptionExpiresAt && (
                    <small className="field-error">{fieldErrors.subscriptionExpiresAt}</small>
                  )}
                </label>
                <label className="field-control full-width">
                  Renewal phone / WhatsApp
                  <input
                    maxLength={11}
                    inputMode="numeric"
                    pattern="03[0-9]{9}"
                    value={digitsOnly(renewalContactDraft, 11)}
                    onChange={(event) => setRenewalContactDraft(digitsOnly(event.target.value, 11))}
                    placeholder="03001234567"
                    aria-invalid={Boolean(fieldErrors.renewalContact)}
                  />
                  {fieldErrors.renewalContact && (
                    <small className="field-error">{fieldErrors.renewalContact}</small>
                  )}
                </label>
                <fieldset className="permission-checklist full-width">
                  <legend>Allowed staff position presets</legend>
                  <div className="permission-options plan-module-options">
                    {['Receptionist', 'Clinic Manager', 'Accountant'].map((role) => (
                      <label key={role}>
                        <input
                          type="checkbox"
                          checked={allowedStaffRoles.includes(role)}
                          onChange={(event) =>
                            setAllowedStaffRoles((roles) =>
                              event.target.checked ? [...roles, role] : roles.filter((value) => value !== role),
                            )
                          }
                        />
                        <span>
                          <b>{role}</b>
                        </span>
                      </label>
                    ))}
                  </div>
                  {fieldErrors.allowedStaffRoles && (
                    <small className="field-error">{fieldErrors.allowedStaffRoles}</small>
                  )}
                </fieldset>
                {!editingClinic && (
                  <>
                    <div className="full-width tenant-admin-divider">
                      <span>PRIMARY CLINIC ADMIN</span>
                    </div>
                    <label className="field-control">
                      Admin full name
                      <input
                        name="adminName"
                        required
                        maxLength={120}
                        aria-invalid={Boolean(fieldErrors.adminName)}
                        onChange={(event) => {
                          event.target.value = filterPersonNameInput(event.target.value);
                        }}
                      />
                      {fieldErrors.adminName && <small className="field-error">{fieldErrors.adminName}</small>}
                    </label>
                    <label className="field-control">
                      Admin email
                      <input
                        name="adminEmail"
                        type="email"
                        required
                        aria-invalid={Boolean(fieldErrors.adminEmail)}
                      />
                      {fieldErrors.adminEmail && (
                        <small className="field-error">{fieldErrors.adminEmail}</small>
                      )}
                    </label>
                    <label className="field-control full-width">
                      Admin password
                      <div className="password-input-row">
                        <input
                          name="adminPassword"
                          type={adminPasswordVisible ? 'text' : 'password'}
                          autoComplete="new-password"
                          minLength="8"
                          value={adminPassword}
                          onChange={(event) => setAdminPassword(event.target.value)}
                          required
                          aria-invalid={Boolean(fieldErrors.adminPassword)}
                        />
                        <button
                          type="button"
                          className="password-visibility-button"
                          aria-label={adminPasswordVisible ? 'Hide admin password' : 'Show admin password'}
                          onClick={() => setAdminPasswordVisible((visible) => !visible)}
                        >
                          {adminPasswordVisible ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </div>
                      {fieldErrors.adminPassword && (
                        <small className="field-error">{fieldErrors.adminPassword}</small>
                      )}
                      <button
                        type="button"
                        className="password-generate-button"
                        onClick={generateAdminPassword}
                      >
                        Generate secure password
                      </button>
                    </label>
                  </>
                )}
              </div>
              {error && <div className="form-error">{error}</div>}
              <div className="modal-footer">
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => {
                    setFormOpen(false);
                    setEditingClinic(null);
                  }}
                >
                  Cancel
                </button>
                <button className="primary-button" disabled={saving}>
                  {saving ? 'Saving…' : editingClinic ? 'Save plan' : 'Create clinic & admin'}
                  <ArrowRight size={15} />
                </button>
              </div>
            </form>
          </ModalSurface>
        </div>
      )}
    </div>
  );
}

export { SuperAdminDashboard };

function EmailTemplates() {
  const [catalog, setCatalog] = useState(null);
  const [failed, setFailed] = useState(false);
  async function loadTemplates() {
    setFailed(false);
    try {
      const { data } = await api.get('/super-admin/email-templates');
      if (!Array.isArray(data?.templates)) throw new Error();
      setCatalog(data);
    } catch {
      setFailed(true);
    }
  }
  return (
    <details className="my-4 rounded-2xl border border-slate-200 bg-white p-4 text-slate-800"
      onToggle={event => { if (event.currentTarget.open && !catalog) void loadTemplates(); }}>
      <summary className="cursor-pointer font-semibold">Email templates · Resend</summary>
      {failed ? <button type="button" className="mt-3 underline" onClick={loadTemplates}>Unable to load templates. Retry</button>
        : !catalog ? <p role="status">Loading templates…</p> : <>
          <p className="mt-3 text-sm font-medium">{catalog.configured
            ? 'Sender configured. Check delivery events in Resend.'
            : 'Delivery paused. Verify a sending domain and configure the sender on Render.'}</p>
          <p className="my-2 text-sm">Open a template to review it in Resend. Use broadcasts only for subscribers who opted in. Never include patient data.</p>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {catalog.templates.map(item => <li key={item.id} className="min-w-0">
              <a href={'https://resend.com/templates/' + item.id} target="_blank" rel="noopener noreferrer"
                className="block h-full rounded-xl border border-slate-200 p-3 hover:border-teal-600 focus-visible:outline-teal-700">
                <strong className="block text-sm text-teal-800">{item.category} ↗</strong>
                <span className="block py-1 text-sm">{item.subject}</span>
                <span className="block text-xs text-slate-600">{item.mode}</span>
              </a>
            </li>)}
          </ul>
        </>}
    </details>
  );
}

function ResearchSummary() {
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('');
  async function refresh() {
    setStatus('Loading…');
    try {
      const response = await api.get('/super-admin/research');
      setData(response.data);
      setStatus('');
    } catch { setStatus('Could not load results. Please retry.'); }
  }
  return <details className="my-4 rounded-xl border bg-white p-4" onToggle={e => {
    if (e.currentTarget.open && !data) void refresh();
  }}>
    <summary className="cursor-pointer font-semibold">Clinic survey &amp; email requests</summary>
    <div className="my-3 flex flex-wrap gap-4">
      <a href="/survey" className="underline">View survey</a>
      <button type="button" onClick={refresh} disabled={status === 'Loading…'}>Refresh totals</button>
    </div>
    <p role="status">{status}</p>
    {data && <>
      <p>{data.responses} submissions · {data.signups} email requests pending confirmation</p>
      <p className="text-sm">Last 90 days. Submissions are self-reported and may include repeat respondents.</p>
      <div className="grid gap-3 py-3 sm:grid-cols-2 lg:grid-cols-3">
        {Object.entries(data.totals).map(([key, rows]) => <div className="rounded-lg border p-3" key={key}>
          <strong className="capitalize">{key}</strong>
          {rows.map(row => <div key={row._id} className="flex justify-between gap-2 text-sm"><span>{row._id}</span><b>{row.count}</b></div>)}
        </div>)}
      </div>
    </>}
  </details>;
}
