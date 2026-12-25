import { useClinicData } from './useClinicData.js';
import { useLocation, useNavigate } from 'react-router-dom';
import { ErrorNotice, Skeleton } from './Feedback.jsx';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, CalendarDays, Check, Menu, ShieldCheck, Stethoscope, X } from 'lucide-react';
import ClinicTools, { deferred } from './ClinicTools.jsx';
import { hasPermission } from './formatters.js';
import api, { downloadReport } from './api.js';
import { BrandLogo } from './BrandLogo.jsx';
import { PHCRegistersPage, PrescriptionWorkflowModal, SlipPreviewModal } from './views.jsx';
import { navigation, pathForPage, pageForPath } from './navigation.js';
import { configs } from './records.js';
import { clinicToday, roleLabel, landingPageForUser } from './clinicUtils.js';
import { AuthPage } from './AuthPage.jsx';
import { ProfileDropdown } from './ProfileMenu.jsx';
import { AccessDenied, SubscriptionExpired } from './AccessViews.jsx';

const ProfileDialog = deferred(() =>
  import('./ProfileDialog.jsx').then((module) => ({ default: module.ProfileDialog })),
);
const ClinicSettingsPage = deferred(() =>
  import('./ClinicSettingsPage.jsx').then((module) => ({ default: module.ClinicSettingsPage })),
);
const SuperAdminDashboard = deferred(() =>
  import('./SuperAdminDashboard.jsx').then((module) => ({ default: module.SuperAdminDashboard })),
);
const Dashboard = deferred(() => import('./Dashboard.jsx').then((module) => ({ default: module.Dashboard })));
const DataPage = deferred(() => import('./DataPage.jsx').then((module) => ({ default: module.DataPage })));
const DispenseDialog = deferred(() =>
  import('./DispenseDialog.jsx').then((module) => ({ default: module.DispenseDialog })),
);
const PatientProfile = deferred(() =>
  import('./PatientProfile.jsx').then((module) => ({ default: module.PatientProfile })),
);
const AppointmentReceipt = deferred(() =>
  import('./AppointmentReceipt.jsx').then((module) => ({ default: module.AppointmentReceipt })),
);
const Reports = deferred(() => import('./Reports.jsx').then((module) => ({ default: module.Reports })));
const RecordDialog = deferred(() =>
  import('./RecordDialog.jsx').then((module) => ({ default: module.RecordDialog })),
);

export default function App() {
  const [user, setUser] = useState(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const active = pageForPath[pathname] || 'not-found';
  const [authRetry, recheck] = useState(0);
  const [sessionError, setSessionError] = useState(false);
  const [authReady, setAuthReady] = useState(() => !localStorage.getItem('clinic-token'));
  useEffect(() => {
    localStorage.removeItem('clinic-user');
  }, []);
  const [viewMode, setViewMode] = useState('graphical');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({
    category: '',
    date: active === 'appointments' ? clinicToday() : '',
    from: '',
    to: '',
  });
  const [dialog, setDialog] = useState(null);
  const [patientProfile, setPatientProfile] = useState(null);
  const [prescriptionContext, setPrescriptionContext] = useState(null);
  const [slipPreview, setSlipPreview] = useState(null);
  const [patientsTab, setPatientsTab] = useState('patients');
  const [phcInitialTab, setPhcInitialTab] = useState('opd_emergency');
  const [dispenseContext, setDispenseContext] = useState(null);
  const [receiptAppointment, setReceiptAppointment] = useState(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const avatarMenuRef = useRef(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [reportBusy, setReportBusy] = useState('');
  const [refresh, setRefresh] = useState(0);

  const showToast = (message, type = 'success') => setToast({ message, type });

  const {
    records,
    dashboard,
    appointments,
    incomeSummary,
    financeAnalytics,
    loading,
    phcHygieneMissing,
    retryable,
    setDashboard,
    setPhcHygieneMissing,
    setLoading,
    clearPageData,
  } = useClinicData({ user, active, search, filters, refresh, setError });
  const transitionToPage = useCallback(
    (page) => {
      clearPageData();
      setPatientProfile(null);
      setDialog(null);
      setSlipPreview(null);
      setPrescriptionContext(null);
      setDispenseContext(null);
      setReceiptAppointment(null);
      setProfileOpen(false);
      setSearch('');
      setFilters({ category: '', date: page === 'appointments' ? clinicToday() : '', from: '', to: '' });
      setError('');
      setLoading(Boolean(configs[page] || page === 'dashboard'));
      setMobileNav(false);
      setAvatarMenuOpen(false);
    },
    [clearPageData],
  );

  useEffect(() => {
    let activeRequest = true;
    if (!localStorage.getItem('clinic-token')) {
      setAuthReady(true);
      return undefined;
    }
    api
      .get('/auth/me')
      .then(({ data }) => {
        if (!activeRequest) return;
        setUser(data.user);
      })
      .catch((requestError) => {
        if (!activeRequest) return;
        if (requestError.response?.status === 401 || requestError.response?.status === 403) {
          localStorage.removeItem('clinic-token');
          localStorage.removeItem('clinic-user');
          setUser(null);
        } else setSessionError(true);
      })
      .finally(() => {
        if (activeRequest) setAuthReady(true);
      });
    return () => {
      activeRequest = false;
    };
  }, [authRetry]);
  useEffect(() => {
    const handleExpired = () => {
      setUser((current) => {
        if (!current) return current;
        const updated = { ...current, subscriptionStatus: 'Expired' };
        return updated;
      });
    };
    const handleEntitlementsChanged = () => {
      api
        .get('/auth/me')
        .then(({ data }) => {
          setUser(data.user);
        })
        .catch((requestError) => {
          setError(requestError.response?.data?.message || 'Could not refresh clinic access.');
        });
    };
    window.addEventListener('clinic-subscription-expired', handleExpired);
    window.addEventListener('clinic-entitlements-changed', handleEntitlementsChanged);
    return () => {
      window.removeEventListener('clinic-subscription-expired', handleExpired);
      window.removeEventListener('clinic-entitlements-changed', handleEntitlementsChanged);
    };
  }, []);
  const lastPage = useRef(active);
  React.useLayoutEffect(() => {
    if (lastPage.current !== active) {
      lastPage.current = active;
      transitionToPage(active);
      window.scrollTo(0, 0);
      document.querySelector('.page-content')?.focus({ preventScroll: true });
    }
    document.title =
      (navigation.find((item) => item.id === active)?.label || (active === 'login' ? 'Sign in' : 'Workspace')) +
      ' · Mareeez';
  }, [active, transitionToPage]);
  useEffect(() => {
    if (!authReady || sessionError) return;
    if (!user && active !== 'login') navigate('/login', { replace: true });
    else if (user && active === 'login') navigate(pathForPage[landingPageForUser(user)], { replace: true });
  }, [active, user, authReady, navigate, sessionError]);
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const closeMenu = (event) => {
      if (event.type === 'keydown' && event.key === 'Escape') {
        setAvatarMenuOpen(false);
        setMobileNav(false);
      }
      if (event.type === 'mousedown' && avatarMenuRef.current && !avatarMenuRef.current.contains(event.target))
        setAvatarMenuOpen(false);
    };
    document.addEventListener('mousedown', closeMenu);
    document.addEventListener('keydown', closeMenu);
    return () => {
      document.removeEventListener('mousedown', closeMenu);
      document.removeEventListener('keydown', closeMenu);
    };
  }, []);

  const logout = async () => {
    const token = localStorage.getItem('clinic-token');
    localStorage.removeItem('clinic-token');
    localStorage.removeItem('clinic-user');
    setUser(null);
    setAuthReady(false);
    if (token) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      const revoked = await fetch(api.defaults.baseURL.replace(/\/$/, '') + '/auth/logout', {
        method: 'POST',
        signal: controller.signal,
        keepalive: true,
        headers: { Authorization: 'Bearer ' + token },
      })
        .then((res) => res.ok)
        .catch(() => false);
      clearTimeout(timer);
      if (!revoked) window.alert('Signed out locally. Other sessions may still be active.');
    }
    window.dispatchEvent(new Event('clinic-session-ended'));
  };
  const selectPage = useCallback(
    (page, options = {}) => {
      if (options.phcTab) setPhcInitialTab(options.phcTab);
      if (options.patientsTab) setPatientsTab(options.patientsTab);
      const path = pathForPage[page] || '/dashboard';
      if (pathname !== path) navigate(path, { replace: active === 'login' });
      else {
        setMobileNav(false);
        setAvatarMenuOpen(false);
      }
    },
    [pathname, active, navigate],
  );

  if (!authReady || (user && active === 'login'))
    return (
      <div className="mx-auto mt-20 max-w-lg px-5">
        <p className="px-4 font-semibold text-slate-700">Checking your clinic access…</p>
        <Skeleton label="Checking access" />
      </div>
    );
  if (sessionError)
    return (
      <main
        className="mx-auto mt-20 max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
        role="alert"
      >
        <h1 className="text-xl font-semibold">Couldn’t verify your session</h1>
        <p className="my-4 text-slate-600">Check your connection and try again.</p>
        <div className="flex gap-3">
          <button
            className="primary-button"
            onClick={() => {
              setAuthReady(false);
              setSessionError(false);
              recheck((n) => n + 1);
            }}
          >
            Retry
          </button>
          <button className="secondary-button" onClick={logout}>
            Sign out
          </button>
        </div>
      </main>
    );
  if (!user)
    return (
      <AuthPage
        onLogin={(data) => {
          localStorage.setItem('mareeez.lastActivity', String(Date.now()));
          localStorage.setItem('clinic-token', data.token);
          setUser(data.user);
          selectPage(landingPageForUser(data.user));
        }}
      />
    );

  const page = navigation.find((item) => item.id === active);
  const visibleNavigation =
    user.role === 'super_admin'
      ? navigation.filter((item) => item.id === 'super-admin')
      : navigation.filter(
          (item) => item.permission !== 'super_admin' && hasPermission(user.permissions, item.permission),
        );
  const section = configs[active];
  const subscriptionExpired = user.role !== 'super_admin' && user.subscriptionStatus === 'Expired';
  const subscriptionExpiring = user.role !== 'super_admin' && user.subscriptionStatus === 'Expiring Soon';
  const clinicMonthlyFee = user.role === 'super_admin' ? null : user.clinic?.monthlyFeePkr;
  const accessDenied =
    user.role === 'super_admin'
      ? active !== 'super-admin'
      : !page || page.permission === 'super_admin' || !hasPermission(user.permissions, page.permission);

  return (
    <div className="app-shell">
      <aside id="clinic-nav" className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">
            <BrandLogo size={36} />
          </div>
          <div>
            <strong>mareeez.com</strong>
            <span>PHC COMPLIANCE SAAS</span>
          </div>
          <button
            className="mobile-close icon-button"
            onClick={() => setMobileNav(false)}
            aria-label="Close menu"
          >
            <X size={19} />
          </button>
        </div>
        <div className="clinic-switch">
          <div className="clinic-avatar">
            <Stethoscope size={17} />
          </div>
          <div>
            <b>{user.clinicName || 'Platform Console'}</b>
            <span>{roleLabel(user.role)}</span>
          </div>
        </div>
        <div className="nav-caption">WORKSPACE</div>
        <nav className="main-nav" aria-label="Main navigation">
          {visibleNavigation.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              aria-current={active === id ? 'page' : undefined}
              className={`nav-item ${active === id ? 'selected' : ''}`}
              onClick={() => selectPage(id)}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
              {id === 'stock' && dashboard?.lowStockItems > 0 && <span className="nav-dot" />}
              {id === 'phc-registers' && phcHygieneMissing && (
                <span className="nav-dot" title="Daily hygiene entry due today" />
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="support-card">
            <div className="support-icon">
              <ShieldCheck size={18} />
            </div>
            <b>Clinic workspace</b>
            <p>Clinic records and daily operations.</p>
            <span>
              {user.role === 'super_admin'
                ? 'PLATFORM SAAS'
                : clinicMonthlyFee == null
                  ? 'Clinic plan'
                  : `PKR ${new Intl.NumberFormat('en-PK').format(clinicMonthlyFee)}/MONTH`}
            </span>
          </div>
        </div>
      </aside>
      {mobileNav && (
        <button className="scrim" onClick={() => setMobileNav(false)} aria-label="Close navigation" />
      )}
      <main className="main-area">
        <header className="topbar">
          <button
            className="mobile-menu icon-button"
            onClick={() => {
              setMobileNav(true);
              requestAnimationFrame(() => document.querySelector('.mobile-close')?.focus());
            }}
            aria-label="Open menu"
            aria-expanded={mobileNav}
            aria-controls="clinic-nav"
          >
            <Menu size={21} />
          </button>
          <div className="breadcrumbs">
            <span>{user.role === 'super_admin' ? 'Platform' : user.clinicName || 'Workspace'}</span>
            <ArrowRight size={13} />
            <b>{page?.label || 'Access'}</b>
          </div>
          <div className="topbar-right">
            <ClinicTools
              items={subscriptionExpired ? [] : visibleNavigation}
              active={active}
              navigate={selectPage}
            />
            <div className="date-chip">
              <CalendarDays size={15} />
              {new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).format(
                new Date(),
              )}
            </div>
            <div className="avatar-menu-anchor" ref={avatarMenuRef}>
              <button
                className="top-avatar avatar-trigger"
                aria-label="Open account menu"
                aria-expanded={avatarMenuOpen}
                onClick={() => setAvatarMenuOpen((open) => !open)}
              >
                {user.name?.[0]}
              </button>
              {avatarMenuOpen && (
                <ProfileDropdown
                  user={user}
                  onProfile={() => {
                    setAvatarMenuOpen(false);
                    setProfileOpen(true);
                  }}
                  onLogout={logout}
                />
              )}
            </div>
          </div>
        </header>
        <div className="page-content focus:outline-none" tabIndex={-1} key={active}>
          {subscriptionExpired ? (
            <SubscriptionExpired
              user={user}
              onLogout={logout}
              onRefresh={async () => {
                const { data } = await api.get('/auth/me');
                setUser(data.user);
              }}
            />
          ) : (
            <>
              {subscriptionExpiring && (
                <div className="renewal-banner" role="status">
                  <ShieldCheck size={17} />
                  <span>
                    <b>Subscription renewal due soon</b> · Expires{' '}
                    {new Date(user.subscriptionExpiresAt).toLocaleDateString()}
                    {user.renewalContact ? ` · Contact ${user.renewalContact}` : ''}
                  </span>
                </div>
              )}
              {accessDenied ? (
                <AccessDenied onBack={() => selectPage(landingPageForUser(user))} onLogout={logout} />
              ) : (
                <>
                  {error && (
                    <ErrorNotice
                      message={error}
                      dismiss={retryable ? null : () => setError('')}
                      retry={retryable ? () => setRefresh((v) => v + 1) : null}
                    />
                  )}
                  {!retryable && active === 'dashboard' && (
                    <Dashboard
                      stats={dashboard}
                      appointments={appointments}
                      loading={loading}
                      onNavigate={selectPage}
                      onQuickAction={(type) => setDialog({ mode: 'create', type })}
                      permissions={user.permissions}
                      analytics={financeAnalytics}
                      viewMode={viewMode}
                      setViewMode={setViewMode}
                    />
                  )}
                  {active === 'super-admin' && <SuperAdminDashboard onToast={showToast} />}
                  {active === 'phc-registers' && (
                    <PHCRegistersPage
                      user={user}
                      initialTab={phcInitialTab}
                      permissions={user.permissions}
                      onToast={showToast}
                      onHygieneStatusChange={(status) => {
                        setPhcHygieneMissing(Boolean(status?.hygieneReminderDue));
                        setDashboard((current) =>
                          current
                            ? {
                                ...current,
                                phcHygieneLoggedToday: Boolean(status?.hygieneLoggedToday),
                                phcHygieneReminderDue: Boolean(status?.hygieneReminderDue),
                              }
                            : current,
                        );
                      }}
                    />
                  )}
                  {active === 'settings' && (
                    <ClinicSettingsPage
                      user={user}
                      onSaved={(updated) => {
                        const nextUser = {
                          ...user,
                          clinicName: updated.displayName || user.clinicName,
                          clinicSettings: updated,
                        };
                        setUser(nextUser);
                        showToast('Clinic settings saved');
                      }}
                    />
                  )}
                  {section && !retryable && (
                    <DataPage
                      config={section}
                      rows={records}
                      loading={loading}
                      search={search}
                      setSearch={(value) => {
                        setLoading(true);
                        setSearch(value);
                      }}
                      filters={filters}
                      setFilters={setFilters}
                      incomeSummary={incomeSummary}
                      analytics={financeAnalytics}
                      viewMode={viewMode}
                      setViewMode={setViewMode}
                      permissions={user.permissions}
                      patientsTab={patientsTab}
                      setPatientsTab={setPatientsTab}
                      refreshKey={refresh}
                      onToast={showToast}
                      onResetPassword={async (row) => {
                        if (
                          !window.confirm(
                            `Reset the password for ${row.name}? Their current session will be revoked.`,
                          )
                        )
                          return null;
                        try {
                          const { data } = await api.patch(`/clinic/users/${row._id}/reset-password`);
                          showToast('Password reset successfully. Copy the new credential below.');
                          setRefresh((value) => value + 1);
                          return data;
                        } catch (requestError) {
                          showToast(
                            requestError.response?.data?.message || 'Could not reset this team member password',
                            'error',
                          );
                          return null;
                        }
                      }}
                      onCreate={() => setDialog({ mode: 'create', type: active })}
                      onEdit={(row) => setDialog({ mode: 'edit', type: active, row })}
                      onStockIn={(row) => setDialog({ mode: 'stock-in', type: active, row })}
                      onStatus={async (row, status, completion = {}) => {
                        try {
                          await api.patch(`/appointments/${row._id}`, {
                            status,
                            ...(completion.disposal ? { disposal: completion.disposal } : {}),
                            ...(status === 'Completed'
                              ? {
                                  notes: completion.notes || '',
                                  nextFollowUpAt: completion.nextFollowUpAt || null,
                                  ...(completion.patientParticulars || {}),
                                }
                              : {}),
                          });
                          showToast(`Appointment marked ${status.toLowerCase()}`);
                          setRefresh((v) => v + 1);
                          if (
                            status === 'Completed' &&
                            completion.openPrescription &&
                            hasPermission(user.permissions, 'prescriptions')
                          ) {
                            const patientObj =
                              typeof row.patientId === 'object' && row.patientId ? row.patientId : null;
                            const particulars = completion.patientParticulars || {};
                            setPrescriptionContext({
                              justCompleted: true,
                              initialTab: 'pad',
                              appointmentId: row._id,
                              patientId:
                                patientObj?._id || (typeof row.patientId === 'string' ? row.patientId : ''),
                              patientName: row.patientName,
                              patientCode: patientObj?.patientId || '',
                              patientAge: particulars.patientAge ?? row.patientAge ?? patientObj?.age,
                              patientAgeMonths:
                                particulars.patientAgeMonths ?? row.patientAgeMonths ?? patientObj?.ageMonths,
                              patientGender:
                                particulars.patientGender || row.patientGender || patientObj?.gender,
                              patientPhone:
                                particulars.patientPhone || row.patientPhone || patientObj?.phone || '',
                              patientRelationName:
                                particulars.relationName || row.relationName || patientObj?.relationName || '',
                              patientCnic: particulars.patientCnic || row.patientCnic || patientObj?.cnic || '',
                              patientAddress:
                                particulars.patientAddress || row.patientAddress || patientObj?.address || '',
                              visitType: row.visitType,
                              visitNumber: row.visitNumber,
                              doctorId: row.doctorId,
                              doctorName: row.doctorName,
                              tokenNumber: row.tokenNumber,
                              visitDate: row.startsAt,
                              visitNotes: completion.notes || row.notes || '',
                              nextFollowUpAt: completion.nextFollowUpAt || '',
                            });
                          }
                          return { ok: true };
                        } catch (e) {
                          setError(e.response?.data?.message || 'Could not update appointment');
                          return {
                            ok: false,
                            message: e.response?.data?.message || 'Could not update appointment',
                            fieldErrors: e.response?.data?.fieldErrors || {},
                          };
                        }
                      }}
                      onPaymentStatus={async (row, paymentStatus) => {
                        try {
                          await api.patch(`/appointments/${row._id}`, { paymentStatus });
                          showToast('Appointment payment marked paid');
                          setRefresh((v) => v + 1);
                        } catch (e) {
                          setError(e.response?.data?.message || 'Could not update payment status');
                        }
                      }}
                      onReceipt={setReceiptAppointment}
                      onWritePrescription={(context) => setPrescriptionContext(context)}
                      onViewSlip={(prescription) => setSlipPreview(prescription)}
                      onDispense={(context) => setDispenseContext(context)}
                      onDelete={async (row) => {
                        if (!window.confirm('Delete this record? This action cannot be undone.')) return;
                        try {
                          await api.delete(`${section.endpoint}/${row._id}`);
                          showToast('Record deleted');
                          setRefresh((v) => v + 1);
                        } catch (e) {
                          setError(e.response?.data?.message || 'Could not delete record');
                        }
                      }}
                      onViewPatient={async (row) => {
                        try {
                          const { data } = await api.get(`/patients/${row._id}`);
                          if (!data?.patient || !Array.isArray(data.visits))
                            throw new Error('The server returned an invalid patient profile.');
                          setPatientProfile(data);
                        } catch (e) {
                          setError(e.response?.data?.message || e.message || 'Could not load patient profile');
                        }
                      }}
                      user={user}
                    />
                  )}
                  {active === 'reports' && (
                    <Reports
                      permissions={user.permissions}
                      busy={reportBusy}
                      onDownload={async (name, params) => {
                        setReportBusy(name);
                        setError('');
                        try {
                          await downloadReport(name, params);
                          showToast('Excel report downloaded');
                        } catch (e) {
                          setError(e.response?.data?.message || 'Unable to download report');
                        } finally {
                          setReportBusy('');
                        }
                      }}
                      onPrint={async (name, params) => {
                        const { data } = await api.get(`/reports/${name}/summary`, { params });
                        return data;
                      }}
                    />
                  )}
                </>
              )}
            </>
          )}
          <footer className="page-footer">
            <span>
              © {new Date().getFullYear()} <b>mareeez.com</b> · Clinic records and daily operations.
            </span>
            <span>
              PHC Compliance SaaS ·{' '}
              <b>
                {user.role === 'super_admin'
                  ? 'Platform console'
                  : clinicMonthlyFee == null
                    ? 'Clinic plan'
                    : `PKR ${new Intl.NumberFormat('en-PK').format(clinicMonthlyFee)}/month`}
              </b>
            </span>
          </footer>
        </div>
      </main>
      {dialog && (
        <RecordDialog
          dialog={dialog}
          user={user}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            setRefresh((v) => v + 1);
            showToast(dialog.mode === 'edit' ? 'Changes saved' : 'Record created successfully');
          }}
          onError={setError}
        />
      )}
      {patientProfile && (
        <PatientProfile
          profile={patientProfile}
          permissions={user.permissions}
          onClose={() => setPatientProfile(null)}
          onWritePrescription={(context) => setPrescriptionContext(context)}
          onViewSlip={(prescription) => setSlipPreview(prescription)}
          onDispense={(context) => setDispenseContext(context)}
        />
      )}
      {prescriptionContext && (
        <PrescriptionWorkflowModal
          context={prescriptionContext}
          user={user}
          onClose={() => setPrescriptionContext(null)}
          onViewSlip={(prescription) => setSlipPreview(prescription)}
          onSaved={(saved, message) => {
            showToast(message || 'Prescription saved');
            setRefresh((value) => value + 1);
            if (patientProfile)
              api
                .get(`/patients/${patientProfile.patient._id}`)
                .then(({ data }) => setPatientProfile(data))
                .catch((requestError) =>
                  setError(requestError.response?.data?.message || 'Could not refresh patient prescriptions'),
                );
          }}
        />
      )}
      {slipPreview && (
        <SlipPreviewModal
          prescription={slipPreview}
          onClose={() => setSlipPreview(null)}
          onReplaceSlip={(prescription) => {
            setSlipPreview(null);
            setPrescriptionContext({
              existingPrescriptionId: prescription._id,
              initialTab: 'scan',
              patientId: prescription.patientId?._id,
              patientName: prescription.patientId?.name || prescription.patientName,
              patientCode: prescription.patientId?.patientId,
              doctorId: prescription.doctorId?._id,
              doctorName: prescription.doctorId?.name,
              tokenNumber: prescription.appointmentId?.tokenNumber,
            });
          }}
        />
      )}
      {dispenseContext && (
        <DispenseDialog
          context={dispenseContext}
          user={user}
          onClose={() => setDispenseContext(null)}
          onSaved={() => {
            setDispenseContext(null);
            showToast('Stock dispensed successfully');
            setRefresh((value) => value + 1);
          }}
        />
      )}
      {receiptAppointment && (
        <AppointmentReceipt
          appointment={receiptAppointment}
          clinicName={user.clinicName}
          branding={user.clinicSettings}
          whatsappEnabled={hasPermission(user.permissions, 'whatsapp')}
          onClose={() => setReceiptAppointment(null)}
        />
      )}
      {profileOpen && (
        <ProfileDialog
          user={user}
          onClose={() => setProfileOpen(false)}
          onToast={showToast}
          onSaved={(updated, token, passwordChanged) => {
            if (token) localStorage.setItem('clinic-token', token);
            setUser(updated);
            setProfileOpen(false);
            showToast(passwordChanged ? 'Profile and password updated' : 'Profile updated');
          }}
        />
      )}
      {toast && (
        <div className={`toast toast-${toast.type}`} role={toast.type === 'error' ? 'alert' : 'status'}>
          <span className="toast-check">{toast.type === 'error' ? <X size={14} /> : <Check size={14} />}</span>
          {toast.message}
        </div>
      )}
    </div>
  );
}
