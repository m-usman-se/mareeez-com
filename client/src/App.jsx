import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity, AlertTriangle, ArrowDownToLine, ArrowLeft, ArrowRight, BadgeDollarSign,
  Building2, CalendarDays, Camera, Check, ClipboardCheck, ClipboardList, Copy, CreditCard,
  Eye, EyeOff, FileBarChart2, FilePlus2, KeyRound, LayoutDashboard, LogOut, Menu, MessageCircle, Package, Pencil, Plus, Printer, Search, Settings,
  ShieldCheck, Stethoscope, Trash2, UserRound, Users, X,
} from 'lucide-react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart,
  Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import api, { downloadReport } from './api.js';
import { whatsappUrl } from './phone.js';
import {
  digitsOnly, filterPersonNameInput, formatCnicInput, isNonNegativeNumber,
  isValidDateValue, validateBrandingValues, validateClinicProvision,
  validateCredentialValues, validateProfileValues, validateRecordValues,
} from './validation.js';
import { BrandLogo } from './BrandLogo.jsx';
import { PHCRegistersPage } from './PHCRegistersPage.jsx';
import { PatientsSlipsSection, PrescriptionWorkflowModal, SlipPreviewModal } from './PrescriptionWorkflow.jsx';

const navigation = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard, permission: 'dashboard' },
  { id: 'patients', label: 'Patients & Slips', icon: Users, permission: 'patients' },
  { id: 'appointments', label: 'Appointments', icon: CalendarDays, permission: 'appointments' },
  { id: 'phc-registers', label: 'PHC Registers', icon: ClipboardCheck, permission: 'phc_register' },
  { id: 'doctors', label: 'Doctors / Specialists', icon: Stethoscope, permission: 'doctors' },
  { id: 'stock', label: 'Inventory', icon: Package, permission: 'inventory' },
  { id: 'expenses', label: 'Expenses', icon: CreditCard, permission: 'expenses' },
  { id: 'income', label: 'Earnings', icon: BadgeDollarSign, permission: 'earnings' },
  { id: 'team', label: 'Team access', icon: ShieldCheck, permission: 'team' },
  { id: 'reports', label: 'Reports', icon: FileBarChart2, permission: 'reports' },
  { id: 'settings', label: 'Clinic Settings', icon: Settings, permission: 'branding' },
  { id: 'super-admin', label: 'Platform clinics', icon: Building2, permission: 'super_admin' },
];
const pathForPage = Object.fromEntries(navigation.map((item) => [item.id, `/${item.id}`]));
pathForPage.login = '/login';
const pageForPath = Object.fromEntries(Object.entries(pathForPage).map(([page, path]) => [path, page]));
const permissionsList = [
  ['dashboard', 'Dashboard'], ['patients', 'Patients'], ['appointments', 'Appointments'],
  ['phc_register', 'PHC Registers'], ['doctors', 'Doctors'], ['prescriptions', 'Prescriptions'],
  ['inventory', 'Inventory'], ['expenses', 'Expenses'], ['earnings', 'Earnings'],
  ['reports', 'Reports'], ['whatsapp', 'WhatsApp'],
];
const moduleLabels = [
  ['dashboard', 'Dashboard'], ['patients', 'Patients'], ['appointments', 'Appointments'], ['phc_register', 'PHC Registers'],
  ['doctors', 'Doctors'], ['prescriptions', 'Prescriptions'], ['inventory', 'Inventory'], ['expenses', 'Expenses'],
  ['earnings', 'Earnings'], ['reports', 'Reports'], ['team', 'Team access'], ['branding', 'Branding'], ['whatsapp', 'WhatsApp'],
];
const soloModules = ['dashboard', 'patients', 'appointments', 'phc_register', 'doctors', 'prescriptions', 'earnings', 'whatsapp'];
const allModuleKeys = moduleLabels.map(([key]) => key);
const incomeFilterCategories = ['Consultation Fee', 'Operation', 'Medical Procedure', 'Lab Test', 'Dressing / Injection', 'Medicine / Consumables'];

const configs = {
  patients: {
    title: 'Patients & Prescription Slips', subtitle: 'Maintain patient profiles, clinical history, and digitized handwritten Rx slips.',
    endpoint: '/patients', add: 'Add patient',
    columns: [['patientId', 'Patient ID'], ['name', 'Patient'], ['phone', 'Phone'], ['age', 'Age'], ['gender', 'Gender'], ['conditions', 'Conditions']],
    fields: [
      ['name', 'Full name', 'text', true], ['phone', 'Contact number', 'tel', true],
      ['age', 'Age (years) - optional', 'number'], ['ageMonths', 'Additional months (optional)', 'number'],
      ['gender', 'Gender', 'select', false, ['Female', 'Male', 'Other']],
      ['address', 'Residential address', 'text'], ['allergies', 'Allergies (comma separated)', 'text'],
      ['conditions', 'Existing conditions (comma separated)', 'text'], ['medicalHistory', 'Medical history', 'textarea'],
    ],
  },
  appointments: {
    title: 'Daily Token & Appointments', subtitle: 'Book visits and manage your clinic queue.',
    endpoint: '/appointments', add: 'New appointment',
    columns: [['tokenNumber', 'Daily token'], ['visitType', 'Visit type'], ['startsAt', 'Date & time'], ['patientName', 'Patient'], ['doctorName', 'Doctor'], ['consultationFee', 'Consultation fee (Rs.)'], ['paymentStatus', 'Payment'], ['status', 'Status']],
    fields: [
      ['patientName', 'Patient name', 'text', true], ['patientPhone', 'Contact number', 'tel', true],
      ['doctorId', 'Doctor', 'doctorSelect', true],
      ['consultationFee', 'Doctor Consultation Fee (Rs.)', 'number', true],
      ['paymentStatus', 'Payment status', 'select', true, ['Paid', 'Unpaid']],
    ],
  },
  doctors: {
    title: 'Doctor directory', subtitle: 'Manage doctors, consultation fees, and clinic timings.',
    endpoint: '/doctors', add: 'Add doctor',
    columns: [['name', 'Doctor'], ['specialization', 'Specialization'], ['phone', 'Phone'], ['consultationFee', 'Consultation fee (Rs.)'], ['scheduleSlots', 'Clinic timings'], ['isActive', 'Status']],
    fields: [
      ['name', 'Full name', 'text', true], ['specialization', 'Specialization', 'text', true],
      ['consultationFee', 'Consultation fee (Rs.)', 'number', true], ['phone', 'Phone number', 'tel', true],
      ['scheduleSlots', 'Clinic days and timings', 'scheduleSlots'], ['isActive', 'Status', 'doctorStatus'],
    ],
  },
  stock: {
    title: 'Inventory', subtitle: 'Monitor supplies, stock levels, batches, and expiry dates.',
    endpoint: '/stock', add: 'Add item',
    columns: [['itemCode', 'Item code'], ['name', 'Item'], ['category', 'Category'], ['quantity', 'Available'], ['unit', 'Unit'], ['minLevel', 'Minimum'], ['batches', 'Batches / Expiry'], ['stockStatus', 'Status']],
    fields: [
      ['itemCode', 'Item code', 'text', true], ['name', 'Item name', 'text', true],
      ['category', 'Category', 'text', true], ['unit', 'Unit of measure', 'text', true],
      ['minLevel', 'Minimum stock level', 'number'],
    ],
  },
  expenses: {
    title: 'Expenses', subtitle: 'Keep track of clinic operating costs and receipts.',
    endpoint: '/expenses', add: 'Record expense',
    columns: [['date', 'Date'], ['category', 'Category'], ['amount', 'Amount'], ['paymentMethod', 'Paid via'], ['notes', 'Description'], ['receipt', 'Receipt']],
    fields: [
      ['category', 'Expense category', 'select', true, ['Staff Salaries', 'Electricity & Utilities', 'Rent', 'Medical Supplies', 'Medicine Purchases', 'Equipment & Maintenance', 'Cleaning & Other Expenses']],
      ['amount', 'Amount (Rs.)', 'number', true], ['date', 'Date', 'date', true],
      ['paymentMethod', 'Payment method', 'select', true, ['Cash', 'Bank', 'Online']],
      ['notes', 'Notes', 'textarea'], ['receipt', 'Receipt / invoice (PDF, JPG, PNG; max 5 MB)', 'file'],
    ],
  },
  income: {
    title: 'Earnings', subtitle: 'Review consultation income and add procedure or service income.',
    endpoint: '/income', add: 'Add procedure income',
    columns: [['date', 'Date'], ['category', 'Category'], ['patientName', 'Patient'], ['amount', 'Amount'], ['notes', 'Notes']],
    fields: [
      ['category', 'Income category', 'select', true, ['Operation', 'Medical Procedure', 'Lab Test', 'Dressing / Injection']],
      ['amount', 'Amount (Rs.)', 'number', true], ['date', 'Date', 'date', true], ['patientName', 'Patient name', 'text'], ['notes', 'Notes', 'textarea'],
    ],
  },
  team: {
    title: 'Team access', subtitle: 'Add staff members and choose the clinic modules they can access.',
    endpoint: '/team', add: 'Add team member',
    columns: [['name', 'Team member'], ['email', 'Email'], ['staffTitle', 'Staff position'], ['permissions', 'Modules'], ['createdAt', 'Joined']],
    fields: [
      ['name', 'Full name', 'text', true], ['email', 'Email address', 'email', true],
      ['password', 'Password (8+ characters)', 'password', true],
      ['staffTitle', 'Staff position', 'select', false, []],
      ['permissions', 'Module permissions', 'permissions'],
    ],
  },
};

const reportCards = [
  { id: 'inventory', title: 'Inventory Report', description: 'Stock levels, receipts, and expiry alerts', permission: 'inventory', options: [['inventory', 'Current inventory'], ['stock-in', 'Stock-in history'], ['low-stock', 'Low-stock items'], ['expiry', 'Expired & near-expiry']] },
  { id: 'appointments', title: 'Appointments & Visits Report', description: 'Daily, weekly, monthly, or patient-wise visits', permission: 'appointments', options: [['appointments-daily', 'Daily'], ['appointments-weekly', 'Weekly'], ['appointments-monthly', 'Monthly'], ['appointments-custom', 'Custom date range'], ['patient-visits', 'Patient-wise visit history']] },
  { id: 'earnings', title: 'Earnings / Income Report', description: 'Income totals across any reporting period', permission: 'earnings', options: [['earnings-daily', 'Daily'], ['earnings-weekly', 'Weekly'], ['earnings-monthly', 'Monthly'], ['earnings-yearly', 'Yearly'], ['earnings-custom', 'Custom date range']] },
  { id: 'expenses', title: 'Expenses Report', description: 'Expense totals with optional category filter', permission: 'expenses', options: [['expenses-daily', 'Daily'], ['expenses-weekly', 'Weekly'], ['expenses-monthly', 'Monthly'], ['expenses-yearly', 'Yearly'], ['expenses-custom', 'Custom date range']] },
];

const cash = (value) => `Rs. ${new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 }).format(Number(value) || 0)}`;
const stockChoiceLabel = (item) => {
  const batch = [...(item.batches || [])].filter((entry) => entry.quantity > 0)
    .sort((left, right) => (left.expiryDate ? new Date(left.expiryDate).getTime() : Infinity)
      - (right.expiryDate ? new Date(right.expiryDate).getTime() : Infinity))[0];
  const details = [
    batch?.batchNumber ? `Batch ${batch.batchNumber}` : '',
    batch?.expiryDate ? `Exp ${new Date(batch.expiryDate).toLocaleDateString()}` : '',
  ].filter(Boolean).join(' · ');
  return `${item.name} — ${item.quantity} ${item.unit} available${details ? ` · ${details}` : ''}`;
};
const resolveMediaUrl = (value) => value ? (/^https?:\/\//i.test(value) ? value : `${api.defaults.baseURL.replace(/\/api\/?$/, '')}${value}`) : '';
const localDateString = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function pakistanDateAndTime(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', weekday: 'long', hourCycle: 'h23',
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
}
function scheduledClinicDate(day, time, now = new Date()) {
  if (!day || !/^\d{2}:\d{2}$/.test(time || '')) return '';
  const current = pakistanDateAndTime(now);
  const currentDay = weekdays.indexOf(current.weekday);
  const targetDay = weekdays.indexOf(day);
  if (currentDay < 0 || targetDay < 0) return '';
  const [year, month, date] = [Number(current.year), Number(current.month), Number(current.day)];
  const targetDate = new Date(Date.UTC(year, month - 1, date));
  let daysAhead = (targetDay - currentDay + 7) % 7;
  if (daysAhead === 0 && time <= `${current.hour}:${current.minute}`) daysAhead = 7;
  targetDate.setUTCDate(targetDate.getUTCDate() + daysAhead);
  return `${targetDate.getUTCFullYear()}-${String(targetDate.getUTCMonth() + 1).padStart(2, '0')}-${String(targetDate.getUTCDate()).padStart(2, '0')}`;
}
function clinicToday() {
  const { year, month, day } = pakistanDateAndTime();
  return `${year}-${month}-${day}`;
}
const doctorLabel = (name) => /^dr\.?\s/i.test(name || '') ? name : `Dr. ${name || ''}`;
const hasPermission = (permissions, permission) => Array.isArray(permissions) && permissions.includes(permission);
const openWhatsApp = (phone, message) => {
  const url = whatsappUrl(phone, message);
  if (!url) return false;
  window.open(url, '_blank', 'noopener,noreferrer');
  return true;
};
const roleLabel = (role) => ({
  super_admin: 'Super Admin', clinic_admin: 'Clinic Admin', staff: 'Staff',
})[role] || 'Staff';
const landingPageForUser = (user) => user.role === 'super_admin'
  ? 'super-admin'
  : navigation.find((item) => item.id !== 'super-admin' && hasPermission(user.permissions, item.permission))?.id || 'dashboard';

export default function App() {
  const [user, setUser] = useState(null);
  useEffect(() => {
    const refreshSession = event => {
      if (event.key === 'clinic-token' || event.key === null) window.location.reload();
    };
    window.addEventListener('storage', refreshSession);
    return () => window.removeEventListener('storage', refreshSession);
  }, []);
  const [authReady, setAuthReady] = useState(() => !localStorage.getItem('clinic-token'));
  const [active, setActive] = useState(() => pageForPath[window.location.pathname] || 'not-found');
  const [records, setRecords] = useState([]);
  const [dashboard, setDashboard] = useState(null);
  const [appointments, setAppointments] = useState([]);
  const [incomeSummary, setIncomeSummary] = useState(null);
  const [financeAnalytics, setFinanceAnalytics] = useState(null);
  const [viewMode, setViewMode] = useState('graphical');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ category: '', date: clinicToday(), from: '', to: '' });
  const [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState(null);
  const [patientProfile, setPatientProfile] = useState(null);
  const [prescriptionContext, setPrescriptionContext] = useState(null);
  const [slipPreview, setSlipPreview] = useState(null);
  const [patientsTab, setPatientsTab] = useState('patients');
  const [phcInitialTab, setPhcInitialTab] = useState('opd_emergency');
  const [phcHygieneMissing, setPhcHygieneMissing] = useState(false);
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
  const [navigationVersion, setNavigationVersion] = useState(0);
  const showToast = (message, type = 'success') => setToast({ message, type });

  const clearPageData = useCallback(() => {
    setRecords([]);
    setDashboard(null);
    setAppointments([]);
    setIncomeSummary(null);
    setFinanceAnalytics(null);
  }, []);
  const transitionToPage = useCallback((page) => {
    clearPageData();
    setActive(page);
    setSearch('');
    setFilters({ category: '', date: page === 'appointments' ? clinicToday() : '', from: '', to: '' });
    setError('');
    setLoading(Boolean(configs[page] || page === 'dashboard'));
    setMobileNav(false);
    setAvatarMenuOpen(false);
    setNavigationVersion((version) => version + 1);
  }, [clearPageData]);

  useEffect(() => {
    const activePage = navigation.find((item) => item.id === active);
    if (!user || user.subscriptionStatus === 'Expired' || active === 'reports' || active === 'super-admin' || active === 'settings' || active === 'phc-registers' || active === 'login'
      || !configs[active] && active !== 'dashboard'
      || user.role === 'super_admin' || !activePage || !hasPermission(user.permissions, activePage.permission)) {
      setLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    const { signal } = controller;
    const loadPageData = async () => {
      setLoading(true);
      setError('');
      try {
        if (active === 'dashboard') {
          const [stats, visits, analytics] = await Promise.all([
            api.get('/dashboard', { signal }),
            hasPermission(user.permissions, 'appointments')
              ? api.get('/appointments', { params: { date: clinicToday() }, signal })
              : Promise.resolve({ data: [] }),
            ['earnings', 'expenses', 'appointments'].some((permission) => hasPermission(user.permissions, permission))
              ? api.get('/analytics/finance', { signal })
              : Promise.resolve({ data: null }),
          ]);
          if (signal.aborted) return;
          if (!Array.isArray(visits.data)) throw new Error('The server returned an invalid appointments response.');
          setDashboard(stats.data);
          if (stats.data?.phcHygieneLoggedToday !== undefined) {
            setPhcHygieneMissing(!stats.data.phcHygieneLoggedToday);
          }
          setAppointments(visits.data.slice(0, 6));
          setFinanceAnalytics(analytics.data);
        } else {
          const params = { ...(search ? { search } : {}), ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)) };
          const [response, summary, analytics] = await Promise.all([
            api.get(configs[active].endpoint, { params, signal }),
            active === 'income' ? api.get('/income/summary', { signal }) : Promise.resolve({ data: null }),
            active === 'income' || active === 'expenses' ? api.get('/analytics/finance', { signal }) : Promise.resolve({ data: null }),
          ]);
          if (signal.aborted) return;
          if (!Array.isArray(response.data) || response.data.some((row) => !row || typeof row !== 'object')) {
            throw new Error('The server returned an invalid records response.');
          }
          setRecords(response.data);
          if (active === 'income') setIncomeSummary(summary.data);
          if (active === 'income' || active === 'expenses') setFinanceAnalytics(analytics.data);
        }
      } catch (requestError) {
        if (signal.aborted || requestError.code === 'ERR_CANCELED') return;
        setError(requestError.response?.data?.message || requestError.message || 'Unable to load clinic data. Check the API connection and try again.');
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    };
    loadPageData();
    return () => controller.abort();
  },   [active, search, filters, user, refresh, navigationVersion]);
  useEffect(() => {
    let activeRequest = true;
    if (!localStorage.getItem('clinic-token')) { setAuthReady(true); return undefined; }
    api.get('/auth/me').then(({ data }) => {
      if (!activeRequest) return;
      localStorage.setItem('clinic-user', JSON.stringify(data.user));
      setUser(data.user);
    }).catch((requestError) => {
      if (!activeRequest) return;
      if (requestError.response?.status === 401 || requestError.response?.status === 403) {
        localStorage.removeItem('clinic-token');
        localStorage.removeItem('clinic-user');
        setUser(null);
      } else setError(requestError.response?.data?.message || 'Could not refresh account permissions');
    }).finally(() => {
      if (activeRequest) setAuthReady(true);
    });
    return () => { activeRequest = false; };
  }, []);
  useEffect(() => {
    const handleExpired = () => {
      setUser((current) => {
        if (!current) return current;
        const updated = { ...current, subscriptionStatus: 'Expired' };
        localStorage.setItem('clinic-user', JSON.stringify(updated));
        return updated;
      });
    };
    const handleEntitlementsChanged = () => {
      api.get('/auth/me').then(({ data }) => {
        localStorage.setItem('clinic-user', JSON.stringify(data.user));
        setUser(data.user);
      }).catch((requestError) => {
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
  useEffect(() => {
    const handlePopState = () => {
      transitionToPage(pageForPath[window.location.pathname] || 'not-found');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [transitionToPage]);
  useEffect(() => {
    if (!authReady) return;
    if (!user && active !== 'login') {
      window.history.replaceState({}, '', '/login');
      setActive('login');
    } else if (user && active === 'login') {
      const page = landingPageForUser(user);
      window.history.replaceState({}, '', pathForPage[page]);
      transitionToPage(page);
    }
  }, [authReady, user, active, transitionToPage]);
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const closeMenu = (event) => {
      if (event.type === 'keydown' && event.key === 'Escape') setAvatarMenuOpen(false);
      if (event.type === 'mousedown' && avatarMenuRef.current && !avatarMenuRef.current.contains(event.target)) setAvatarMenuOpen(false);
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
        method: 'POST', signal: controller.signal, keepalive: true, headers: { Authorization: 'Bearer ' + token },
      }).then(res => res.ok).catch(() => false);
      clearTimeout(timer);
      if (!revoked) window.alert('Signed out locally. Other sessions may still be active.');
    }
    window.location.replace('/login');
  };
  const selectPage = useCallback((page, options = {}) => {
    if (options.phcTab) setPhcInitialTab(options.phcTab);
    if (options.patientsTab) setPatientsTab(options.patientsTab);
    const path = pathForPage[page] || '/dashboard';
    if (window.location.pathname !== path) window.history.pushState({}, '', path);
    transitionToPage(page);
  }, [transitionToPage]);

  if (!authReady) return <div className="auth-loading"><Activity size={20} /> Checking your clinic access…</div>;
  if (!user) return <AuthPage onLogin={(data) => {
    localStorage.setItem('clinic-token', data.token);
    localStorage.setItem('clinic-user', JSON.stringify(data.user));
    setUser(data.user);
    selectPage(landingPageForUser(data.user));
  }} />;

  const page = navigation.find((item) => item.id === active);
  const visibleNavigation = user.role === 'super_admin'
    ? navigation.filter((item) => item.id === 'super-admin')
    : navigation.filter((item) => item.permission !== 'super_admin' && hasPermission(user.permissions, item.permission));
  const section = configs[active];
  const subscriptionExpired = user.role !== 'super_admin' && user.subscriptionStatus === 'Expired';
  const subscriptionExpiring = user.role !== 'super_admin' && user.subscriptionStatus === 'Expiring Soon';
  const clinicMonthlyFee = user.role === 'super_admin' ? null : user.clinic?.monthlyFeePkr ?? 5000;
  const accessDenied = user.role === 'super_admin'
    ? active !== 'super-admin'
    : !page || page.permission === 'super_admin' || !hasPermission(user.permissions, page.permission);

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <div className="brand-mark"><BrandLogo size={36} /></div>
          <div><strong>mareeez.com</strong><span>PHC COMPLIANCE SAAS</span></div>
          <button className="mobile-close icon-button" onClick={() => setMobileNav(false)} aria-label="Close menu"><X size={19} /></button>
        </div>
        <div className="clinic-switch"><div className="clinic-avatar"><Stethoscope size={17} /></div><div><b>{user.clinicName || 'Platform Console'}</b><span>{roleLabel(user.role)}</span></div></div>
        <div className="nav-caption">WORKSPACE</div>
        <nav className="main-nav" aria-label="Main navigation">
          {visibleNavigation.map(({ id, label, icon: Icon }) => (
            <button key={id} className={`nav-item ${active === id ? 'selected' : ''}`} onClick={() => selectPage(id)}>
              <Icon size={18} strokeWidth={1.8} /><span>{label}</span>
              {id === 'stock' && dashboard?.lowStockItems > 0 && <span className="nav-dot" />}
              {id === 'phc-registers' && phcHygieneMissing && <span className="nav-dot" title="Daily hygiene entry due today" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="support-card"><div className="support-icon"><ShieldCheck size={18} /></div><b>PHC Protection Layer</b><p>Smart Clinic Management, Zero PHC Tension.</p><span>{user.role === 'super_admin' ? 'PLATFORM SAAS' : `PKR ${new Intl.NumberFormat('en-PK').format(clinicMonthlyFee)}/MONTH`}</span></div>
        </div>
      </aside>
      {mobileNav && <button className="scrim" onClick={() => setMobileNav(false)} aria-label="Close navigation" />}
      <main className="main-area">
        <header className="topbar">
          <button className="mobile-menu icon-button" onClick={() => setMobileNav(true)} aria-label="Open menu"><Menu size={21} /></button>
          <div className="breadcrumbs"><span>{user.role === 'super_admin' ? 'Platform' : user.clinicName || 'Workspace'}</span><ArrowRight size={13} /><b>{page?.label || 'Access'}</b></div>
          <div className="topbar-right"><div className="date-chip"><CalendarDays size={15} />{new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date())}</div><div className="avatar-menu-anchor" ref={avatarMenuRef}><button className="top-avatar avatar-trigger" aria-label="Open account menu" aria-expanded={avatarMenuOpen} onClick={() => setAvatarMenuOpen((open) => !open)}>{user.name?.[0]}</button>{avatarMenuOpen && <ProfileDropdown user={user} onProfile={() => { setAvatarMenuOpen(false); setProfileOpen(true); }} onLogout={logout} />}</div></div>
        </header>
        <div className="page-content" key={active}>
          {subscriptionExpired ? <SubscriptionExpired user={user} onLogout={logout} onRefresh={async () => {
            const { data } = await api.get('/auth/me');
            localStorage.setItem('clinic-user', JSON.stringify(data.user));
            setUser(data.user);
          }} /> : <>
          {subscriptionExpiring && <div className="renewal-banner" role="status"><ShieldCheck size={17} /><span><b>Subscription renewal due soon</b> · Expires {new Date(user.subscriptionExpiresAt).toLocaleDateString()}{user.renewalContact ? ` · Contact ${user.renewalContact}` : ''}</span></div>}
          {accessDenied ? <AccessDenied onBack={() => selectPage(user.role === 'super_admin' ? 'super-admin' : 'dashboard')} onLogout={logout} /> : <>
            {error && <div className="error-banner" role="alert">{error}<button onClick={() => setError('')} aria-label="Dismiss"><X size={16} /></button></div>}
            {active === 'dashboard' && <Dashboard stats={dashboard} appointments={appointments} loading={loading} onNavigate={selectPage} onQuickAction={(type) => setDialog({ mode: 'create', type })} permissions={user.permissions} analytics={financeAnalytics} viewMode={viewMode} setViewMode={setViewMode} />}
            {active === 'super-admin' && <SuperAdminDashboard onToast={showToast} />}
            {active === 'phc-registers' && (
              <PHCRegistersPage
                user={user}
                initialTab={phcInitialTab}
                permissions={user.permissions}
                onToast={showToast}
                onHygieneStatusChange={(status) => {
                  setPhcHygieneMissing(Boolean(status?.hygieneReminderDue));
                  setDashboard((current) => current ? {
                    ...current,
                    phcHygieneLoggedToday: Boolean(status?.hygieneLoggedToday),
                    phcHygieneReminderDue: Boolean(status?.hygieneReminderDue),
                  } : current);
                }}
              />
            )}
            {active === 'settings' && <ClinicSettingsPage user={user} onSaved={(updated) => {
              const nextUser = { ...user, clinicName: updated.displayName || user.clinicName, clinicSettings: updated };
              localStorage.setItem('clinic-user', JSON.stringify(nextUser));
              setUser(nextUser);
              showToast('Clinic settings saved');
            }} />}
            {section && (
              <DataPage
                config={section} rows={records} loading={loading} search={search} setSearch={setSearch} filters={filters} setFilters={setFilters} incomeSummary={incomeSummary}
                analytics={financeAnalytics} viewMode={viewMode} setViewMode={setViewMode} permissions={user.permissions}
                patientsTab={patientsTab} setPatientsTab={setPatientsTab} refreshKey={refresh}
                onToast={showToast}
                onResetPassword={async (row) => {
                  if (!window.confirm(`Reset the password for ${row.name}? Their current session will be revoked.`)) return null;
                  try {
                    const { data } = await api.patch(`/clinic/users/${row._id}/reset-password`);
                    showToast('Password reset successfully. Copy the new credential below.');
                    setRefresh((value) => value + 1);
                    return data;
                  } catch (requestError) {
                    showToast(requestError.response?.data?.message || 'Could not reset this team member password', 'error');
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
                      ...(status === 'Completed' ? {
                        notes: completion.notes || '',
                        nextFollowUpAt: completion.nextFollowUpAt || null,
                        ...(completion.patientParticulars || {}),
                      } : {}),
                    });
                    showToast(`Appointment marked ${status.toLowerCase()}`);
                    setRefresh((v) => v + 1);
                    if (status === 'Completed' && completion.openPrescription && hasPermission(user.permissions, 'prescriptions')) {
                      const patientObj = typeof row.patientId === 'object' && row.patientId ? row.patientId : null;
                      const particulars = completion.patientParticulars || {};
                      setPrescriptionContext({
                        justCompleted: true,
                        initialTab: 'pad',
                        appointmentId: row._id,
                        patientId: patientObj?._id || (typeof row.patientId === 'string' ? row.patientId : ''),
                        patientName: row.patientName,
                        patientCode: patientObj?.patientId || '',
                        patientAge: particulars.patientAge ?? row.patientAge ?? patientObj?.age,
                        patientAgeMonths: particulars.patientAgeMonths ?? row.patientAgeMonths ?? patientObj?.ageMonths,
                        patientGender: particulars.patientGender || row.patientGender || patientObj?.gender,
                        patientPhone: particulars.patientPhone || row.patientPhone || patientObj?.phone || '',
                        patientRelationName: particulars.relationName || row.relationName || patientObj?.relationName || '',
                        patientCnic: particulars.patientCnic || row.patientCnic || patientObj?.cnic || '',
                        patientAddress: particulars.patientAddress || row.patientAddress || patientObj?.address || '',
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
                  try { await api.patch(`/appointments/${row._id}`, { paymentStatus }); showToast('Appointment payment marked paid'); setRefresh((v) => v + 1); }
                  catch (e) { setError(e.response?.data?.message || 'Could not update payment status'); }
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
                  } catch (e) { setError(e.response?.data?.message || 'Could not delete record'); }
                }}
                onViewPatient={async (row) => {
                  try {
                    const { data } = await api.get(`/patients/${row._id}`);
                    if (!data?.patient || !Array.isArray(data.visits)) throw new Error('The server returned an invalid patient profile.');
                    setPatientProfile(data);
                  } catch (e) { setError(e.response?.data?.message || e.message || 'Could not load patient profile'); }
                }}
                user={user}
              />
            )}
            {active === 'reports' && <Reports
              permissions={user.permissions}
              busy={reportBusy}
              onDownload={async (name, params) => {
              setReportBusy(name); setError('');
              try { await downloadReport(name, params); showToast('Excel report downloaded'); }
              catch (e) { setError(e.response?.data?.message || 'Unable to download report'); }
              finally { setReportBusy(''); }
            }}
              onPrint={async (name, params) => {
                const { data } = await api.get(`/reports/${name}/summary`, { params });
                return data;
              }}
            />}
          </>}
          </>}
          <footer className="page-footer"><span>© {new Date().getFullYear()} <b>mareeez.com</b> · Smart Clinic Management, Zero PHC Tension.</span><span>PHC Compliance SaaS · <b>{user.role === 'super_admin' ? 'Platform console' : `PKR ${new Intl.NumberFormat('en-PK').format(clinicMonthlyFee)}/month`}</b></span></footer>
        </div>
      </main>
      {dialog && <RecordDialog
        dialog={dialog}
        user={user}
        onClose={() => setDialog(null)}
        onSaved={() => { setDialog(null); setRefresh((v) => v + 1); showToast(dialog.mode === 'edit' ? 'Changes saved' : 'Record created successfully'); }}
        onError={setError}
      />}
      {patientProfile && <PatientProfile
        profile={patientProfile}
        permissions={user.permissions}
        onClose={() => setPatientProfile(null)}
        onWritePrescription={(context) => setPrescriptionContext(context)}
        onViewSlip={(prescription) => setSlipPreview(prescription)}
        onDispense={(context) => setDispenseContext(context)}
      />}
      {prescriptionContext && <PrescriptionWorkflowModal
        context={prescriptionContext}
        user={user}
        onClose={() => setPrescriptionContext(null)}
        onViewSlip={(prescription) => setSlipPreview(prescription)}
        onSaved={(saved, message) => {
          showToast(message || 'Prescription saved');
          setRefresh((value) => value + 1);
          if (patientProfile) api.get(`/patients/${patientProfile.patient._id}`)
            .then(({ data }) => setPatientProfile(data))
            .catch((requestError) => setError(requestError.response?.data?.message || 'Could not refresh patient prescriptions'));
        }}
      />}
      {slipPreview && <SlipPreviewModal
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
      />}
      {dispenseContext && <DispenseDialog context={dispenseContext} user={user} onClose={() => setDispenseContext(null)} onSaved={() => {
        setDispenseContext(null);
        showToast('Stock dispensed successfully');
        setRefresh((value) => value + 1);
      }} />}
      {receiptAppointment && <AppointmentReceipt appointment={receiptAppointment} clinicName={user.clinicName} branding={user.clinicSettings} whatsappEnabled={hasPermission(user.permissions, 'whatsapp')} onClose={() => setReceiptAppointment(null)} />}
      {profileOpen && <ProfileDialog user={user} onClose={() => setProfileOpen(false)} onToast={showToast} onSaved={(updated, token, passwordChanged) => {
        if (token) localStorage.setItem('clinic-token', token);
        localStorage.setItem('clinic-user', JSON.stringify(updated));
        setUser(updated);
        setProfileOpen(false);
        showToast(passwordChanged ? 'Profile and password updated' : 'Profile updated');
      }} />}
      {toast && <div className={`toast toast-${toast.type}`} role={toast.type === 'error' ? 'alert' : 'status'}><span className="toast-check">{toast.type === 'error' ? <X size={14} /> : <Check size={14} />}</span>{toast.message}</div>}
    </div>
  );
}

function AuthPage({ onLogin }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  async function submit(event) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget).entries());
    const errors = validateCredentialValues(form);
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setBusy(true); setError('');
    try {
      const { data } = await api.post('/auth/login', form);
      onLogin(data);
    } catch (requestError) {
      setFieldErrors(requestError.response?.data?.fieldErrors || {});
      setError(requestError.response?.data?.message || 'Could not connect. Please try again.');
    } finally { setBusy(false); }
  }
  return (
    <div className="auth-page">
      <div className="auth-visual">
        <div className="auth-brand">
          <div className="brand-mark"><BrandLogo size={38} darkSurface /></div>
          <div><strong>mareeez.com</strong><span>PHC COMPLIANCE SAAS</span></div>
        </div>
        <div className="auth-message">
          <span className="eyebrow">CLINIC MANAGEMENT &amp; COMPLIANCE PLATFORM</span>
          <h1>Smart Clinic Management,<br />Zero PHC Tension.</h1>
          <p className="auth-subtagline">Handwrite as usual, digitize in seconds.</p>
          <p>Built for independent clinics (1–3 doctors) in Pakistan with daily OPD tokens, instant Rx print-and-scan, and all 5 exact PHC registers.</p>
          <div className="auth-plan-pill"><ShieldCheck size={15} /> <a href="/#pricing">Explore plans &amp; request pricing</a></div>
          <div className="auth-trust"><ShieldCheck size={17} /> Tenant-isolated, audit-ready &amp; PKR-localized.</div>
        </div>
        <div className="auth-decoration decoration-one" />
        <div className="auth-decoration decoration-two" />
        <span className="auth-version">MAREEEZ.COM · CLINIC MANAGEMENT &amp; PHC COMPLIANCE PLATFORM</span>
      </div>
      <div className="auth-panel"><form className="auth-form" onSubmit={submit}><div className="auth-form-icon"><BrandLogo size={38} /></div><span className="eyebrow">WELCOME TO MAREEEZ.COM</span><h2>Sign in to your clinic</h2><p>Clinic Management &amp; Compliance Platform. Clinic accounts are provisioned by the Super Admin.</p>
        <label>Email address<input name="email" type="email" autoComplete="username" required aria-invalid={Boolean(fieldErrors.email)} placeholder="you@clinic.com" />{fieldErrors.email && <small className="field-error">{fieldErrors.email}</small>}</label><label>Password<input name="password" type="password" autoComplete="current-password" required aria-invalid={Boolean(fieldErrors.password)} placeholder="Enter your password" />{fieldErrors.password && <small className="field-error">{fieldErrors.password}</small>}</label>
        {error && <div className="auth-error" role="alert">{error}</div>}<button className="primary-button auth-submit" disabled={busy}>{busy ? 'Please wait…' : 'Sign in'}<ArrowRight size={16} /></button>
      </form><div className="auth-legal"><a href="/" style={{ textDecoration: "underline" }}>New to Mareeez? View features, pricing &amp; demo</a></div></div>
    </div>
  );
}

function ProfileDropdown({ user, onProfile, onLogout }) {
  return <div className="account-dropdown" role="menu">
    <div className="account-identity"><div className="account-avatar">{user.name?.[0]}</div><div><b>{user.name}</b><span>{user.email}</span></div></div>
    <div className="account-badges"><span className="role-pill">{roleLabel(user.role)}</span><span>{user.clinicName || 'Platform Console'}</span></div>
    <button className="account-menu-item" role="menuitem" onClick={onProfile}><UserRound size={16} /> Profile & Password</button>
    <div className="account-divider" />
    <button className="account-menu-item logout-item" role="menuitem" onClick={onLogout}><LogOut size={16} /> Sign out on all devices</button>
  </div>;
}

function ProfileDialog({ user, onClose, onSaved, onToast }) {
  const [name, setName] = useState(user.name || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const passwordChanged = Boolean(currentPassword || newPassword);
    const validationErrors = validateProfileValues({ name, currentPassword, newPassword }, passwordChanged);
    setFieldErrors(validationErrors);
    if (Object.keys(validationErrors).length) {
      const message = 'Please correct the highlighted fields.';
      setError(message);
      onToast(message, 'error');
      return;
    }
    setBusy(true); setError('');
    try {
      let updatedUser = user;
      let token;
      if (passwordChanged) {
        const { data } = await api.patch('/auth/change-password', { currentPassword, newPassword });
        updatedUser = data.user;
        token = data.token;
        localStorage.setItem('clinic-token', token);
      }
      if (name.trim() !== user.name) {
        const { data } = await api.patch('/auth/me', { name });
        updatedUser = data.user;
      }
      onSaved(updatedUser, token, passwordChanged);
    } catch (requestError) {
      const message = requestError.response?.data?.message || 'Could not update your profile';
      setFieldErrors(requestError.response?.data?.fieldErrors || {});
      setError(message);
      onToast(message, 'error');
    } finally { setBusy(false); }
  }

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="record-modal profile-account-modal" role="dialog" aria-modal="true" aria-labelledby="account-profile-title">
    <div className="modal-header"><div><div className="eyebrow">ACCOUNT SETTINGS</div><h2 id="account-profile-title">Profile & Password</h2></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={19} /></button></div>
    <form onSubmit={submit}><div className="modal-fields">
      <label className="field-control">Full name<input required maxLength={120} aria-invalid={Boolean(fieldErrors.name)} value={name} onChange={(event) => setName(filterPersonNameInput(event.target.value))} />{fieldErrors.name && <small className="field-error">{fieldErrors.name}</small>}</label>
      <label className="field-control">Email address<input disabled value={user.email} /></label>
      <label className="field-control">Role<input disabled value={roleLabel(user.role)} /></label>
      <label className="field-control">Clinic<input disabled value={user.clinicName || 'Platform Console'} /></label>
      <div className="full-width password-section"><h3><KeyRound size={15} /> Change password</h3><p>Leave both password fields blank to keep your current password.</p></div>
      <label className="field-control">Current password<input type="password" autoComplete="current-password" aria-invalid={Boolean(fieldErrors.currentPassword)} value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />{fieldErrors.currentPassword && <small className="field-error">{fieldErrors.currentPassword}</small>}</label>
      <label className="field-control">New password<input type="password" minLength="8" autoComplete="new-password" aria-invalid={Boolean(fieldErrors.newPassword)} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />{fieldErrors.newPassword && <small className="field-error">{fieldErrors.newPassword}</small>}</label>
    </div>{error && <div className="form-error" role="alert">{error}</div>}<div className="modal-footer"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}<ArrowRight size={15} /></button></div></form>
  </section></div>;
}

function AccessDenied({ onBack, onLogout }) {
  return <section className="access-denied panel"><div className="denied-icon"><ShieldCheck size={23} /></div><div className="eyebrow">ACCESS RESTRICTED</div><h1>You don’t have permission to view this page</h1><p>Your clinic administrator controls which modules are available to your account.</p><div className="access-denied-actions"><button className="primary-button" onClick={onBack}><ArrowLeft size={15} /> Return to your workspace</button><button className="secondary-button" onClick={onLogout}><LogOut size={15} /> Sign out</button></div></section>;
}

function SubscriptionExpired({ user, onLogout, onRefresh }) {
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  async function checkRenewal() {
    setChecking(true); setError('');
    try { await onRefresh(); }
    catch (requestError) { setError(requestError.response?.data?.message || 'Could not refresh subscription status.'); }
    finally { setChecking(false); }
  }
  return <section className="subscription-lock panel">
    <div className="subscription-lock-icon"><ShieldCheck size={25} /></div>
    <div className="eyebrow">WORKSPACE PAUSED</div>
    <h1>Subscription Expired</h1>
    <p>Access to clinic operations is paused until the subscription is renewed.</p>
    {user.subscriptionExpiresAt && <span>Expired on {new Date(user.subscriptionExpiresAt).toLocaleDateString()}</span>}
    {user.renewalContact && <p className="subscription-contact">Contact the platform administrator: <b>{user.renewalContact}</b></p>}
    {error && <div className="form-error" role="alert">{error}</div>}
    <button className="primary-button" disabled={checking} onClick={checkRenewal}>{checking ? 'Checking…' : 'Check renewal status'}</button>
    <button className="secondary-button" onClick={onLogout}><LogOut size={15} /> Sign out</button>
  </section>;
}

function ClinicSettingsPage({ user, onSaved }) {
  const [values, setValues] = useState(() => ({
    displayName: user.clinicSettings?.displayName || user.clinicName || '',
    tagline: user.clinicSettings?.tagline || '',
    specialties: user.clinicSettings?.specialties || '',
    phone: user.clinicSettings?.phone || '',
    address: user.clinicSettings?.address || '',
    footerNote: user.clinicSettings?.footerNote || '',
  }));
  const [logo, setLogo] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  useEffect(() => {
    if (!logo) { setPreviewUrl(''); return undefined; }
    const url = URL.createObjectURL(logo);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [logo]);

  async function submit(event) {
    event.preventDefault();
    const errors = validateBrandingValues(values, logo);
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      setError('Please correct the highlighted fields.');
      return;
    }
    setSaving(true); setError('');
    const form = new FormData();
    for (const [key, value] of Object.entries(values)) form.append(key, value);
    if (logo) form.append('logo', logo);
    try {
      const { data } = await api.patch('/branding', form, { headers: { 'Content-Type': 'multipart/form-data' } });
      onSaved(data);
    } catch (requestError) {
      setFieldErrors(requestError.response?.data?.fieldErrors || {});
      setError(requestError.response?.data?.message || 'Could not save clinic settings.');
    } finally { setSaving(false); }
  }
  const setField = (field, value) => {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => { const next = { ...current }; delete next[field]; return next; });
  };

  return <div className="data-page">
    <div className="page-heading"><div><div className="eyebrow">CLINIC BRANDING &amp; PLAN</div><h1>Clinic Settings</h1><p>Set the clinic identity and printable receipt / prescription letterhead.</p></div><span className="pricing-chip"><ShieldCheck size={14} /> {user.clinic?.planTier || 'Clinic Plan'} · PKR {new Intl.NumberFormat('en-PK').format(user.clinic?.monthlyFeePkr ?? 5000)}/month</span></div>
    <form className="panel settings-panel" onSubmit={submit}>
      <div className="settings-logo-row">
        <div className="settings-logo-preview">{previewUrl || user.clinicSettings?.logoUrl ? <img src={previewUrl || resolveMediaUrl(user.clinicSettings.logoUrl)} alt="Clinic logo preview" /> : <Building2 size={26} />}</div>
        <label className="field-control">Clinic logo<input type="file" accept="image/png,image/jpeg,image/webp" aria-invalid={Boolean(fieldErrors.logo)} onChange={(event) => setLogo(event.target.files?.[0] || null)} /><small>PNG, JPEG, or WebP · up to 5 MB</small>{fieldErrors.logo && <small className="field-error">{fieldErrors.logo}</small>}</label>
      </div>
      <div className="settings-form-grid">
        <label className="field-control">Clinic display name<input required maxLength="120" aria-invalid={Boolean(fieldErrors.displayName)} value={values.displayName} onChange={(event) => setField('displayName', event.target.value)} />{fieldErrors.displayName && <small className="field-error">{fieldErrors.displayName}</small>}</label>
        <label className="field-control">Phone number<input type="tel" maxLength={11} inputMode="numeric" pattern="03[0-9]{9}" placeholder="03001234567" aria-invalid={Boolean(fieldErrors.phone)} value={digitsOnly(values.phone, 11)} onChange={(event) => setField('phone', digitsOnly(event.target.value, 11))} />{fieldErrors.phone && <small className="field-error">{fieldErrors.phone}</small>}</label>
        <label className="field-control">Tagline<input maxLength="200" aria-invalid={Boolean(fieldErrors.tagline)} value={values.tagline} onChange={(event) => setField('tagline', event.target.value)} placeholder="Care with compassion" />{fieldErrors.tagline && <small className="field-error">{fieldErrors.tagline}</small>}</label>
        <label className="field-control">Specialties<input maxLength="300" aria-invalid={Boolean(fieldErrors.specialties)} value={values.specialties} onChange={(event) => setField('specialties', event.target.value)} placeholder="Family medicine, pediatrics" />{fieldErrors.specialties && <small className="field-error">{fieldErrors.specialties}</small>}</label>
        <label className="field-control full-width">Clinic address<textarea rows="2" maxLength="300" aria-invalid={Boolean(fieldErrors.address)} value={values.address} onChange={(event) => setField('address', event.target.value)} />{fieldErrors.address && <small className="field-error">{fieldErrors.address}</small>}</label>
        <label className="field-control full-width">Receipt / Rx footer note<textarea rows="2" maxLength="300" aria-invalid={Boolean(fieldErrors.footerNote)} value={values.footerNote} onChange={(event) => setField('footerNote', event.target.value)} placeholder="Please bring this slip on your next visit" />{fieldErrors.footerNote && <small className="field-error">{fieldErrors.footerNote}</small>}</label>
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="settings-actions"><span>Saved branding appears on printable documents.</span><button className="primary-button" disabled={saving}>{saving ? 'Saving…' : 'Save clinic settings'}<Check size={15} /></button></div>
    </form>
  </div>;
}

function RecoveryPanel() {
  const [snapshots, setSnapshots] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/super-admin/backups');
      setSnapshots(data);
      setMessage('');
    } catch { setMessage('Could not check backup status.'); }
  }, []);
  useEffect(() => { load(); }, [load]);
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
    } catch { setMessage('Download failed. Check the server logs and retry.'); }
    finally { setBusy(false); }
  }
  const latest = snapshots?.entries?.[0];
  const stale = latest && Date.now() - Date.parse(latest.verifiedAt) > 36 * 3600000;
  return <section style={{padding:'16px',border:'1px solid #ccdbdf',borderRadius:12,background:'white',marginBottom:18}}>
    <strong>Database recovery · all clinics</strong>
    <p role="status">{!snapshots ? 'Checking…' : !snapshots.enabled ? 'Backups disabled' : !latest ? 'No verified backup yet' :
      (stale ? 'Overdue. Last verified ' : 'Last verified ') + new Date(latest.verifiedAt).toLocaleString()}</p>
    <p>Last three active days on this cluster. Download a copy for separate storage.</p>
    <div style={{display:'flex',flexWrap:'wrap',gap:8,marginTop:8}}>
      <button className="secondary-button" type="button" onClick={load}>Refresh status</button>
      {snapshots?.entries.map(item => <button className="secondary-button" type="button" key={item._id}
        disabled={busy} onClick={() => download(item._id)}>Download {item._id}</button>)}
    </div>
    {message && <p role="status">{message}</p>}
  </section>;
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
    setLoading(true); setError('');
    try {
      const { data } = await api.get('/super-admin/clinics');
      setClinics(data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not load tenant clinics');
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { loadClinics(); }, [loadClinics]);

  async function createClinic(event) {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(event.currentTarget).entries());
    Object.assign(payload, { planTier, enabledModules, maxDoctors, maxStaff, monthlyFeePkr, allowedStaffRoles, subscriptionExpiresAt: subscriptionExpiryDraft, renewalContact: renewalContactDraft });
    const errors = validateClinicProvision(payload, !editingClinic);
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      setError('Please correct the highlighted fields.');
      return;
    }
    setSaving(true); setError('');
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
    } finally { setSaving(false); }
  }

  function openClinicPlan(clinic = null) {
    setEditingClinic(clinic);
    setPlanTier(clinic?.planTier || 'Solo Practitioner');
    setEnabledModules(clinic?.enabledModules || soloModules);
    setMaxDoctors(clinic?.maxDoctors ?? (clinic?.planTier === 'Small Clinic' ? 3 : 1));
    setMaxStaff(clinic?.maxStaff ?? (clinic?.planTier === 'Small Clinic' ? 5 : 1));
    setMonthlyFeePkr(clinic ? (clinic.monthlyFeePkr ?? 5000) : 5000);
    setAllowedStaffRoles(clinic?.allowedStaffRoles || ['Receptionist']);
    setSubscriptionExpiryDraft(clinic?.subscriptionExpiresAt ? new Date(clinic.subscriptionExpiresAt).toISOString().slice(0, 10) : '');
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
      const { data } = await api.patch(`/super-admin/clinics/${clinic._id}/status`, { isActive: !clinic.isActive });
      setClinics((items) => items.map((item) => item._id === clinic._id ? { ...item, isActive: data.isActive } : item));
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
    setQuotaBusy(clinic._id); setError('');
    try {
      const { data } = await api.patch(`/super-admin/clinics/${clinic._id}`, { maxDoctors });
      setClinics((items) => items.map((item) => item._id === clinic._id ? { ...item, maxDoctors: data.maxDoctors } : item));
      setQuotaDrafts((drafts) => { const next = { ...drafts }; delete next[clinic._id]; return next; });
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not change the doctor limit');
    } finally { setQuotaBusy(''); }
  }

  async function renewClinic(clinic, months) {
    setRenewalBusy(clinic._id); setError('');
    try {
      const { data } = await api.patch(`/super-admin/clinics/${clinic._id}/subscription`, { months });
      setClinics((items) => items.map((item) => item._id === clinic._id ? { ...item, ...data } : item));
      onToast(`${clinic.name} subscription extended`);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not renew this subscription');
    } finally { setRenewalBusy(''); }
  }

  async function renewToCustomDate(clinic) {
    const expiryEnd = new Date(`${renewalDates[clinic._id]}T23:59:59`);
    if (!isValidDateValue(renewalDates[clinic._id]) || Number.isNaN(expiryEnd.getTime()) || expiryEnd <= new Date()) {
      setError('Choose a valid future subscription expiry date.');
      return;
    }
    setRenewalBusy(clinic._id); setError('');
    try {
      const { data } = await api.patch(`/super-admin/clinics/${clinic._id}/subscription`, { subscriptionExpiresAt: renewalDates[clinic._id] });
      setClinics((items) => items.map((item) => item._id === clinic._id ? { ...item, ...data } : item));
      setRenewalDates((drafts) => { const next = { ...drafts }; delete next[clinic._id]; return next; });
      onToast(`${clinic.name} subscription renewed`);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not set the subscription date');
    } finally { setRenewalBusy(''); }
  }

  async function resetAdminPassword(clinic) {
    if (!window.confirm(`Issue a new password for ${clinic.name}'s primary Clinic Admin? Existing admin sessions will be revoked.`)) return;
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

  const visibleClinics = clinics.filter((clinic) => `${clinic.name} ${clinic.email} ${clinic.planTier || clinic.subscriptionPlan}`.toLowerCase().includes(search.toLowerCase()));
  return <div className="super-admin-page">
    <RecoveryPanel />
    <div className="page-heading"><div><div className="eyebrow">PLATFORM OPERATIONS</div><h1>Super Admin Console</h1><p>Provision tenants, module entitlements, and clinic subscriptions.</p></div><button className="primary-button" onClick={() => openClinicPlan()}><Plus size={16} /> Create clinic</button></div>
    {error && <div className="error-banner" role="alert">{error}<button onClick={() => setError('')} aria-label="Dismiss"><X size={16} /></button></div>}
    {credentials && <section className="credentials-card"><div className="credentials-mark"><Check size={18} /></div><div className="credentials-copy"><b>{credentials.heading}</b><span>{credentials.clinicName ? `${credentials.clinicName} · ` : ''}{credentials.name} · {credentials.email}</span><code>{credentials.password}</code></div><button className="secondary-button copy-button" onClick={async () => {
      try { await navigator.clipboard.writeText(`Email: ${credentials.email}\nPassword: ${credentials.password}`); setCopied(true); }
      catch { setError('Clipboard access is unavailable; copy the credentials manually.'); }
    }}><Copy size={14} />{copied ? 'Copied' : 'Copy credentials'}</button><button className="icon-button credentials-dismiss" onClick={() => { setCredentials(null); setCopied(false); }} aria-label="Dismiss credentials"><X size={16} /></button></section>}
    <div className="tenant-stats"><div><span>Total clinics</span><b>{clinics.length}</b></div><div><span>Active</span><b>{clinics.filter((clinic) => clinic.isActive).length}</b></div><div><span>Suspended</span><b>{clinics.filter((clinic) => !clinic.isActive).length}</b></div><div><span>Doctors</span><b>{clinics.reduce((total, clinic) => total + clinic.doctorCount, 0)}</b></div></div>
    <section className="panel tenant-panel"><div className="tenant-toolbar"><div><h2>Registered clinics</h2><p>All clinic tenants and their assigned team counts</p></div><label className="search-box"><Search size={16} /><input placeholder="Search clinics…" value={search} onChange={(event) => setSearch(event.target.value)} /></label></div>
      <div className="table-scroll"><table className="tenant-table"><thead><tr><th>CLINIC</th><th>PLAN & MODULES</th><th>TEAM / DOCTORS</th><th>QUOTAS</th><th>SUBSCRIPTION</th><th>ACTIONS</th></tr></thead><tbody>
        {loading && <tr><td colSpan="6" className="table-message">Loading clinic tenants…</td></tr>}
        {!loading && visibleClinics.length === 0 && <tr><td colSpan="6" className="table-message">No clinics found.</td></tr>}
        {!loading && visibleClinics.map((clinic) => {
          const status = clinic.isActive ? clinic.subscriptionStatus || 'Active' : 'Suspended';
          const planName = clinic.planTier || clinic.subscriptionPlan;
          return <tr key={clinic._id}>
            <td><div className="tenant-name"><span className="tenant-avatar"><Building2 size={16} /></span><span><b>{clinic.name}</b><small>{clinic.email}{clinic.phone ? ` · ${clinic.phone}` : ''}</small></span></div></td>
            <td><span className="plan-tag">{planName}</span><small className="tenant-module-count">{clinic.enabledModules?.length || 0} modules · {cash(clinic.monthlyFeePkr)} / month</small></td>
            <td><div className="tenant-counts"><b>{clinic.staffCount}</b> / {clinic.maxStaff} staff<br /><b>{clinic.doctorCount}</b> / {clinic.maxDoctors} doctors</div></td>
            <td><button className="tenant-toggle activate-toggle" onClick={() => openClinicPlan(clinic)}>Modules & Plan</button></td>
            <td><span className={`status-badge status-${status.toLowerCase().replace(/\s+/g, '-')}`}>{status}</span><small className="tenant-module-count">{clinic.subscriptionExpiresAt ? `Until ${new Date(clinic.subscriptionExpiresAt).toLocaleDateString()}` : 'No expiry date'}</small>
              <div className="tenant-renewals"><button disabled={renewalBusy === clinic._id} onClick={() => renewClinic(clinic, 1)}>+1 Month</button><button disabled={renewalBusy === clinic._id} onClick={() => renewClinic(clinic, 6)}>+6 Months</button><button disabled={renewalBusy === clinic._id} onClick={() => renewClinic(clinic, 12)}>+1 Year</button></div>
              <div className="tenant-custom-renew"><input aria-label={`Custom expiry for ${clinic.name}`} type="date" value={renewalDates[clinic._id] || ''} onChange={(event) => setRenewalDates((drafts) => ({ ...drafts, [clinic._id]: event.target.value }))} /><button disabled={!renewalDates[clinic._id] || renewalBusy === clinic._id} onClick={() => renewToCustomDate(clinic)}>Set</button></div>
            </td>
            <td><div className="tenant-actions"><button className={`tenant-toggle ${clinic.isActive ? 'suspend-toggle' : 'activate-toggle'}`} onClick={() => toggleClinic(clinic)}>{clinic.isActive ? 'Suspend' : 'Activate'}</button><button className="tenant-toggle reset-admin-toggle" onClick={() => resetAdminPassword(clinic)}>Reset admin password</button></div></td>
          </tr>;
        })}
      </tbody></table></div>
    </section>
    {formOpen && <div className="modal-backdrop"><section className="record-modal tenant-modal" role="dialog" aria-modal="true" aria-labelledby="create-clinic-title"><div className="modal-header"><div><div className="eyebrow">{editingClinic ? 'MODULES & PLAN' : 'TENANT PROVISIONING'}</div><h2 id="create-clinic-title">{editingClinic ? `Edit ${editingClinic.name}` : 'Create a clinic'}</h2></div><button className="icon-button" onClick={() => { setFormOpen(false); setEditingClinic(null); }} aria-label="Close"><X size={19} /></button></div>
      <form onSubmit={createClinic}><div className="modal-fields">
        {!editingClinic && <><label className="field-control">Clinic name<input name="name" required maxLength={120} aria-invalid={Boolean(fieldErrors.name)} />{fieldErrors.name && <small className="field-error">{fieldErrors.name}</small>}</label><label className="field-control">Clinic email<input name="email" type="email" required aria-invalid={Boolean(fieldErrors.email)} />{fieldErrors.email && <small className="field-error">{fieldErrors.email}</small>}</label><label className="field-control">Phone<input name="phone" type="tel" maxLength={11} inputMode="numeric" pattern="03[0-9]{9}" onChange={(event) => { event.target.value = digitsOnly(event.target.value, 11); }} aria-invalid={Boolean(fieldErrors.phone)} />{fieldErrors.phone && <small className="field-error">{fieldErrors.phone}</small>}</label><label className="field-control full-width">Address<input name="address" maxLength={300} aria-invalid={Boolean(fieldErrors.address)} />{fieldErrors.address && <small className="field-error">{fieldErrors.address}</small>}</label></>}
        <label className="field-control full-width">Package preset<select aria-invalid={Boolean(fieldErrors.planTier)} value={planTier} onChange={(event) => selectPlanTier(event.target.value)}><option>Solo Practitioner</option><option>Small Clinic</option><option>Custom</option></select>{fieldErrors.planTier && <small className="field-error">{fieldErrors.planTier}</small>}</label>
        <fieldset className="permission-checklist full-width"><legend>Enabled modules</legend><div className="permission-options plan-module-options">{moduleLabels.map(([key, title]) => <label key={key}><input type="checkbox" checked={enabledModules.includes(key)} onChange={(event) => setEnabledModules((modules) => event.target.checked ? [...modules, key] : modules.filter((module) => module !== key))} /><span><b>{title}</b></span></label>)}</div><small>Presets select a starting package; modules can be toggled individually.</small>{fieldErrors.enabledModules && <small className="field-error">{fieldErrors.enabledModules}</small>}</fieldset>
        <label className="field-control">Maximum doctors<input type="number" min="0" step="1" value={maxDoctors} aria-invalid={Boolean(fieldErrors.maxDoctors)} onChange={(event) => setMaxDoctors(event.target.value)} required />{fieldErrors.maxDoctors && <small className="field-error">{fieldErrors.maxDoctors}</small>}</label>
        <label className="field-control">Maximum staff accounts<input type="number" min="0" step="1" value={maxStaff} aria-invalid={Boolean(fieldErrors.maxStaff)} onChange={(event) => setMaxStaff(event.target.value)} required />{fieldErrors.maxStaff && <small className="field-error">{fieldErrors.maxStaff}</small>}</label>
        <label className="field-control">Monthly fee (Rs.)<input type="number" min="0" step="any" value={monthlyFeePkr} aria-invalid={Boolean(fieldErrors.monthlyFeePkr)} onChange={(event) => setMonthlyFeePkr(event.target.value)} />{fieldErrors.monthlyFeePkr && <small className="field-error">{fieldErrors.monthlyFeePkr}</small>}</label>
        <label className="field-control">Subscription expiry<input type="date" value={subscriptionExpiryDraft} aria-invalid={Boolean(fieldErrors.subscriptionExpiresAt)} onChange={(event) => setSubscriptionExpiryDraft(event.target.value)} />{fieldErrors.subscriptionExpiresAt && <small className="field-error">{fieldErrors.subscriptionExpiresAt}</small>}</label>
        <label className="field-control full-width">Renewal phone / WhatsApp<input maxLength={11} inputMode="numeric" pattern="03[0-9]{9}" value={digitsOnly(renewalContactDraft, 11)} onChange={(event) => setRenewalContactDraft(digitsOnly(event.target.value, 11))} placeholder="03001234567" aria-invalid={Boolean(fieldErrors.renewalContact)} />{fieldErrors.renewalContact && <small className="field-error">{fieldErrors.renewalContact}</small>}</label>
        <fieldset className="permission-checklist full-width"><legend>Allowed staff position presets</legend><div className="permission-options plan-module-options">{['Receptionist', 'Clinic Manager', 'Accountant'].map((role) => <label key={role}><input type="checkbox" checked={allowedStaffRoles.includes(role)} onChange={(event) => setAllowedStaffRoles((roles) => event.target.checked ? [...roles, role] : roles.filter((value) => value !== role))} /><span><b>{role}</b></span></label>)}</div>{fieldErrors.allowedStaffRoles && <small className="field-error">{fieldErrors.allowedStaffRoles}</small>}</fieldset>
        {!editingClinic && <><div className="full-width tenant-admin-divider"><span>PRIMARY CLINIC ADMIN</span></div>
          <label className="field-control">Admin full name<input name="adminName" required maxLength={120} aria-invalid={Boolean(fieldErrors.adminName)} onChange={(event) => { event.target.value = filterPersonNameInput(event.target.value); }} />{fieldErrors.adminName && <small className="field-error">{fieldErrors.adminName}</small>}</label><label className="field-control">Admin email<input name="adminEmail" type="email" required aria-invalid={Boolean(fieldErrors.adminEmail)} />{fieldErrors.adminEmail && <small className="field-error">{fieldErrors.adminEmail}</small>}</label>
          <label className="field-control full-width">Admin password<div className="password-input-row"><input name="adminPassword" type={adminPasswordVisible ? 'text' : 'password'} autoComplete="new-password" minLength="8" value={adminPassword} onChange={(event) => setAdminPassword(event.target.value)} required aria-invalid={Boolean(fieldErrors.adminPassword)} /><button type="button" className="password-visibility-button" aria-label={adminPasswordVisible ? 'Hide admin password' : 'Show admin password'} onClick={() => setAdminPasswordVisible((visible) => !visible)}>{adminPasswordVisible ? <EyeOff size={15} /> : <Eye size={15} />}</button></div>{fieldErrors.adminPassword && <small className="field-error">{fieldErrors.adminPassword}</small>}<button type="button" className="password-generate-button" onClick={generateAdminPassword}>Generate secure password</button></label>
        </>}
      </div>{error && <div className="form-error">{error}</div>}<div className="modal-footer"><button className="secondary-button" type="button" onClick={() => { setFormOpen(false); setEditingClinic(null); }}>Cancel</button><button className="primary-button" disabled={saving}>{saving ? 'Saving…' : editingClinic ? 'Save plan' : 'Create clinic & admin'}<ArrowRight size={15} /></button></div></form>
    </section></div>}
  </div>;
}

function Dashboard({ stats, appointments, loading, onNavigate, onQuickAction, permissions, analytics, viewMode, setViewMode }) {
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);
  const todayLabel = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date());
  const kpis = [
    { permission: 'appointments', label: "Today's Appointments", value: stats?.todayAppointments ?? '—', icon: CalendarDays, tone: 'mint', detail: `Completed ${stats?.todayCompletedAppointments ?? 0} · Pending ${stats?.todayPendingAppointments ?? 0}` },
    { permission: 'patients', label: 'Total Patients', value: stats?.patients ?? '—', icon: Users, tone: 'blue', detail: 'Registered records' },
    { permission: 'earnings', label: 'Earnings (Rs.)', value: cash(stats?.todayIncome), icon: BadgeDollarSign, tone: 'green', detail: `Today · This month ${cash(stats?.monthlyIncome)}` },
    { permission: 'inventory', label: 'Stock Alerts', value: stats?.stockAlerts ?? '—', icon: Package, tone: 'orange', detail: `Low-stock + near-expiry · ${stats?.lowStockItems ?? 0} low, ${stats?.outOfStockItems ?? 0} out, ${stats?.nearExpiryItems ?? 0} near expiry`, warning: Number(stats?.stockAlerts) > 0 },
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
  const hygieneMissingToday = canPhc
    && stats?.phcHygieneLoggedToday === false
    && Number(pakistanDateAndTime(new Date(clock)).hour) >= 16;
  const hasPerformanceData = canAppointments || canEarnings && canExpenses;
  return (
    <>
      <div className="welcome-row"><div><div className="eyebrow">{todayLabel.toUpperCase()}</div><h1>Good day, team <span className="wave">✳</span></h1><p>Smart Clinic Management, Zero PHC Tension — here&apos;s your clinic today.</p></div>{canAppointments && <button className="primary-button" onClick={() => onQuickAction('appointments')}><Plus size={17} /> Book appointment</button>}</div>
      {hygieneMissingToday && (
        <div className="hygiene-reminder-banner" role="status">
          <div className="hygiene-reminder-copy">
            <AlertTriangle size={18} />
            <div>
              <b>End-of-day reminder: today&apos;s hygiene log is still pending.</b>
              <span>Record today&apos;s consumables and daily cleaning status when your team is ready.</span>
            </div>
          </div>
          <button type="button" className="primary-button" onClick={() => onNavigate('phc-registers', { phcTab: 'consumables_hygiene' })}>
            <ClipboardCheck size={15} /> Log Today&apos;s Hygiene
          </button>
        </div>
      )}
      <section className="dashboard-alerts" aria-label="Today's clinic actions">
        <div className="dashboard-alerts-heading"><div><h2>Today’s clinic actions</h2><p>Items that may need attention during the shift</p></div></div>
        <div className="dashboard-alert-grid">
          {canAppointments && <button type="button" className="dashboard-alert-card" onClick={() => onNavigate('appointments')}>
            <span>Waiting</span><b>{loading ? '—' : stats?.todayPendingAppointments ?? 0}</b><small>Patients in today’s queue</small>
          </button>}
          {canAppointments && <button type="button" className="dashboard-alert-card" onClick={() => onNavigate('appointments')}>
            <span>In consultation</span><b>{loading ? '—' : stats?.todayInConsultationAppointments ?? 0}</b><small>Visits currently underway</small>
          </button>}
          {canAppointments && <button type="button" className="dashboard-alert-card alert-attention" onClick={() => onNavigate('appointments')}>
            <span>Unpaid fees</span><b>{loading ? '—' : stats?.todayUnpaidAppointments ?? 0}</b><small>Today’s visits to reconcile</small>
          </button>}
          {canInventory && <button type="button" className="dashboard-alert-card alert-attention" onClick={() => onNavigate('stock')}>
            <span>Stock attention</span><b>{loading ? '—' : stats?.stockAlerts ?? 0}</b><small>{stats?.outOfStockItems ?? 0} out · {stats?.nearExpiryItems ?? 0} near expiry</small>
          </button>}
          {canExpenses && <button type="button" className="dashboard-alert-card" onClick={() => onNavigate('expenses')}>
            <span>Expenses today</span><b>{loading ? '—' : cash(stats?.todayExpenses)}</b><small>Open today’s expense records</small>
          </button>}
        </div>
      </section>
      <div className="kpi-grid">{kpis.map(({ label, value, icon: Icon, tone, detail, warning }) => <article className={`kpi-card ${warning ? 'kpi-warning' : ''}`} key={label}><div className="kpi-top"><span>{label}</span><div className={`kpi-icon ${tone}`}>{warning && <span className="warning-indicator" aria-label="Stock warning">!</span>}<Icon size={18} /></div></div><strong>{loading ? <span className="skeleton skeleton-number" /> : value}</strong><div className="kpi-foot">{detail}</div></article>)}</div>
      <div className="dashboard-panels"><section className="panel appointments-panel"><div className="panel-heading"><div><h2>Daily token & appointments</h2><p>Stay on top of your clinic queue</p></div>{canAppointments && <button className="text-button" onClick={() => onNavigate('appointments')}>View all <ArrowRight size={15} /></button>}</div>
        {canAppointments ? appointments.length ? <div className="appointment-list">{appointments.map((item) => <div className="appointment-row" key={item._id}><div className="token-chip">#{String(item.tokenNumber).padStart(2, '0')}</div><div className="appointment-time">{new Date(item.startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div><div className="appointment-person"><div className="person-avatar">{item.patientName?.[0]}</div><div><b>{item.patientName}</b><span>{item.visitType || 'OPD'} · {doctorLabel(item.doctorName)}</span></div></div><Status value={item.status} /></div>)}</div> : <EmptyState loading={loading} title="No appointments yet" body="Book the first visit to start today’s queue." actionLabel="Book appointment" onAction={() => onQuickAction('appointments')} /> : <div className="empty-placeholder">Your dashboard modules are configured by your clinic administrator.</div>}
        </section><section className="panel quick-panel"><div className="panel-heading"><div><h2>Quick actions</h2><p>Common tasks, one click away</p></div><div className="quick-spark"><Activity size={16} /></div></div><div className="quick-actions">{quickActions.map(([type, title, caption, Icon, tone]) => <button key={type} className="quick-action" onClick={() => onQuickAction(type)}><span className={`quick-icon ${tone}`}><Icon size={17} /></span><span><b>{title}</b><small>{caption}</small></span><ArrowRight size={15} className="quick-arrow" /></button>)}{canPhc && <button className="quick-action" onClick={() => onNavigate('phc-registers')}><span className="quick-icon quick-mint"><ClipboardCheck size={17} /></span><span><b>PHC Registers</b><small>5 official registers &amp; hygiene log</small></span><ArrowRight size={15} className="quick-arrow" /></button>}</div></section></div>
      {hasPerformanceData && <section className="panel dashboard-finance"><div className="finance-heading"><div><h2>Clinic performance overview</h2><p>Income, expenses, and appointment trends at a glance</p></div><ViewToggle mode={viewMode} onChange={setViewMode} /></div><FinancialCharts analytics={analytics} viewMode={viewMode} permissions={permissions} location="dashboard" /></section>}
    </>
  );
}

function ViewToggle({ mode, onChange }) {
  return <div className="view-toggle" role="group" aria-label="View mode">
    <button className={mode === 'table' ? 'active' : ''} onClick={() => onChange('table')}><ClipboardList size={14} />Table / Summary View</button>
    <button className={mode === 'graphical' ? 'active' : ''} onClick={() => onChange('graphical')}><Activity size={14} />Graphical View</button>
  </div>;
}

function FinancialCharts({ analytics, viewMode, permissions, location }) {
  if (!analytics) return <div className="analytics-loading"><Activity size={18} /> Loading financial analytics…</div>;
  const canEarnings = hasPermission(permissions, 'earnings');
  const canExpenses = hasPermission(permissions, 'expenses');
  const canAppointments = hasPermission(permissions, 'appointments');
  const colors = ['#197f78', '#6f91bd', '#e3a65c', '#9d84be', '#df7c76', '#5f9a78', '#81abb1'];
  const incomeTable = analytics.monthlyEarnings || [];
  const expenseTable = analytics.expensesByCategory || [];
  const comparison = analytics.monthlyComparison || [];
  const dailyComparison = analytics.dailyComparison || [];
  const money = (value) => cash(value);
  const monthLabel = (value) => new Date(`${value}-01T00:00:00`).toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
  const dayLabel = (value) => new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  if (viewMode === 'table') return <div className="analytics-table-wrap">
    {canEarnings && <div className="analytics-table-block"><h3>Earnings by month</h3><div className="table-scroll"><table><thead><tr><th>Month</th><th>Total earnings</th></tr></thead><tbody>{incomeTable.filter((row) => row.amount > 0).slice(-7).map((row) => <tr key={row.month}><td>{monthLabel(row.month)}</td><td>{money(row.amount)}</td></tr>)}{incomeTable.every((row) => row.amount === 0) && <tr><td colSpan="2">No earnings in this period.</td></tr>}</tbody></table></div></div>}
    {canExpenses && <div className="analytics-table-block"><h3>Expenses by category</h3><div className="table-scroll"><table><thead><tr><th>Category</th><th>Total expenses</th></tr></thead><tbody>{expenseTable.filter((row) => row.amount > 0).map((row) => <tr key={row.category}><td>{row.category}</td><td>{money(row.amount)}</td></tr>)}{expenseTable.every((row) => row.amount === 0) && <tr><td colSpan="2">No expenses in this period.</td></tr>}</tbody></table></div></div>}
    {canEarnings && canExpenses && <div className="analytics-table-block"><h3>Monthly income vs. expenses</h3><div className="table-scroll"><table><thead><tr><th>Month</th><th>Earnings</th><th>Expenses</th></tr></thead><tbody>{comparison.filter((row) => row.earnings > 0 || row.expenses > 0).slice(-7).map((row) => <tr key={row.month}><td>{monthLabel(row.month)}</td><td>{money(row.earnings)}</td><td>{money(row.expenses)}</td></tr>)}</tbody></table></div></div>}
    {canEarnings && canExpenses && <div className="analytics-table-block"><h3>Daily income vs. expenses</h3><div className="table-scroll"><table><thead><tr><th>Date</th><th>Earnings</th><th>Expenses</th></tr></thead><tbody>{dailyComparison.filter((row) => row.earnings > 0 || row.expenses > 0).slice(-7).map((row) => <tr key={row.date}><td>{dayLabel(row.date)}</td><td>{money(row.earnings)}</td><td>{money(row.expenses)}</td></tr>)}</tbody></table></div></div>}
    {canAppointments && <div className="analytics-table-block"><h3>Monthly appointments</h3><div className="table-scroll"><table><thead><tr><th>Month</th><th>Waiting</th><th>In consultation</th><th>Completed</th><th>Cancelled</th></tr></thead><tbody>{(analytics.appointmentTrends || []).filter((row) => row.confirmed || row.inConsultation || row.completed || row.cancelled).slice(-7).map((row) => <tr key={row.month}><td>{monthLabel(row.month)}</td><td>{row.confirmed}</td><td>{row.inConsultation}</td><td>{row.completed}</td><td>{row.cancelled}</td></tr>)}</tbody></table></div></div>}
  </div>;

  const chartCard = (title, subtitle, chart) => <article className="chart-card"><div className="chart-title"><h3>{title}</h3><span>{subtitle}</span></div><div className="chart-area">{chart}</div></article>;
  const compareChart = chartCard('Income vs. expenses', 'Monthly comparison · 6 months',
    <ResponsiveContainer width="100%" height="100%"><BarChart data={comparison} margin={{ top: 8, right: 12, left: -14, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf1f3" /><XAxis dataKey="month" tickFormatter={monthLabel} tickLine={false} axisLine={false} fontSize={10} /><YAxis tickFormatter={cash} tickLine={false} axisLine={false} fontSize={9} /><Tooltip formatter={(value) => money(value)} labelFormatter={monthLabel} /><Legend /><Bar dataKey="earnings" name="Earnings" fill="#197f78" radius={[4, 4, 0, 0]} /><Bar dataKey="expenses" name="Expenses" fill="#e1a15e" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer>);
  const dailyCompareChart = chartCard('Daily income vs. expenses', 'Recent 14 days',
    <ResponsiveContainer width="100%" height="100%"><AreaChart data={dailyComparison} margin={{ top: 8, right: 12, left: -14, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf1f3" /><XAxis dataKey="date" tickFormatter={dayLabel} tickLine={false} axisLine={false} fontSize={9} /><YAxis tickFormatter={cash} tickLine={false} axisLine={false} fontSize={9} /><Tooltip formatter={(value) => money(value)} labelFormatter={dayLabel} /><Legend /><Area type="monotone" dataKey="earnings" name="Earnings" stroke="#197f78" fill="#197f7828" strokeWidth={2} /><Area type="monotone" dataKey="expenses" name="Expenses" stroke="#e1a15e" fill="#e1a15e28" strokeWidth={2} /></AreaChart></ResponsiveContainer>);
  const expenseChart = chartCard('Expense breakdown', 'Category totals · 6 months',
    expenseTable.length ? <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={expenseTable} dataKey="amount" nameKey="category" innerRadius={56} outerRadius={91} paddingAngle={3} stroke="none">{expenseTable.map((row, index) => <Cell key={row.category} fill={colors[index % colors.length]} />)}</Pie><Tooltip formatter={(value) => money(value)} /><Legend verticalAlign="bottom" height={35} wrapperStyle={{ fontSize: 9 }} /></PieChart></ResponsiveContainer> : <div className="chart-empty">No expenses recorded in the last six months.</div>);
  const dailyChart = chartCard('Daily earnings', 'Recent 14 days',
    <ResponsiveContainer width="100%" height="100%"><AreaChart data={analytics.dailyEarnings} margin={{ top: 8, right: 12, left: -14, bottom: 0 }}><defs><linearGradient id="dailyEarningsFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#197f78" stopOpacity={0.24} /><stop offset="95%" stopColor="#197f78" stopOpacity={0.01} /></linearGradient></defs><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf1f3" /><XAxis dataKey="date" tickFormatter={(value) => new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} tickLine={false} axisLine={false} fontSize={9} /><YAxis tickFormatter={cash} tickLine={false} axisLine={false} fontSize={9} /><Tooltip formatter={(value) => money(value)} /><Area type="monotone" dataKey="amount" name="Earnings" stroke="#197f78" fill="url(#dailyEarningsFill)" strokeWidth={2} /></AreaChart></ResponsiveContainer>);
  const monthlyChart = chartCard('Monthly earnings trend', 'Monthly totals · 6 months',
    <ResponsiveContainer width="100%" height="100%"><LineChart data={incomeTable} margin={{ top: 8, right: 12, left: -14, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf1f3" /><XAxis dataKey="month" tickFormatter={monthLabel} tickLine={false} axisLine={false} fontSize={10} /><YAxis tickFormatter={cash} tickLine={false} axisLine={false} fontSize={9} /><Tooltip formatter={(value) => money(value)} labelFormatter={monthLabel} /><Line type="monotone" dataKey="amount" name="Earnings" stroke="#6f91bd" strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} /></LineChart></ResponsiveContainer>);
  const appointmentChart = chartCard('Appointment trends', 'Monthly status · 6 months',
    <ResponsiveContainer width="100%" height="100%"><BarChart data={analytics.appointmentTrends || []} margin={{ top: 8, right: 12, left: -14, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf1f3" /><XAxis dataKey="month" tickFormatter={monthLabel} tickLine={false} axisLine={false} fontSize={10} /><YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={9} /><Tooltip labelFormatter={monthLabel} /><Legend /><Bar dataKey="confirmed" name="Waiting" stackId="appointments" fill="#197f78" /><Bar dataKey="inConsultation" name="In consultation" stackId="appointments" fill="#e1a15e" /><Bar dataKey="completed" name="Completed" stackId="appointments" fill="#6f91bd" /><Bar dataKey="cancelled" name="Cancelled" stackId="appointments" fill="#df7c76" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer>);

  if (location === 'dashboard') return <div className="charts-grid dashboard-chart-grid">{canEarnings && canExpenses && compareChart}{canAppointments && appointmentChart}</div>;
  if (location === 'income') return <div className="charts-grid">{canEarnings && dailyChart}{canEarnings && monthlyChart}{canEarnings && canExpenses && dailyCompareChart}{canEarnings && canExpenses && compareChart}{canAppointments && appointmentChart}</div>;
  return <div className="charts-grid">{canExpenses && expenseChart}{canEarnings && canExpenses && dailyCompareChart}{canEarnings && canExpenses && compareChart}{canAppointments && appointmentChart}</div>;
}

function DataPage({ config, rows, loading, search, setSearch, filters, setFilters, incomeSummary, analytics, viewMode, setViewMode, permissions, patientsTab, setPatientsTab, refreshKey, onCreate, onEdit, onStockIn, onStatus, onPaymentStatus, onReceipt, onWritePrescription, onViewSlip, onDispense, onDelete, onViewPatient, onResetPassword, onToast, user }) {
  const [resetCredentials, setResetCredentials] = useState(null);
  const [copiedResetCredentials, setCopiedResetCredentials] = useState(false);
  const [completionTarget, setCompletionTarget] = useState(null);
  const [stockHistoryOpen, setStockHistoryOpen] = useState(false);
  const isAppointment = config.endpoint === '/appointments';
  const isPatients = config.endpoint === '/patients';
  const isStock = config.endpoint === '/stock';
  const canSelectDispenseRecipient = hasPermission(permissions, 'patients') || hasPermission(permissions, 'appointments');
  const canPrescriptions = hasPermission(permissions, 'prescriptions');
  const financial = config.endpoint === '/expenses' || config.endpoint === '/income';
  const categoryOptions = config.endpoint === '/expenses'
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
      <div className="page-heading"><div><div className="eyebrow">CLINIC OPERATIONS</div><h1>{config.title}</h1><p>{config.subtitle}</p></div><div className="page-heading-actions">{financial && <ViewToggle mode={viewMode} onChange={setViewMode} />}{isStock && <button className="secondary-button" onClick={() => setStockHistoryOpen(true)}><Activity size={15} />Stock movements</button>}{isStock && canSelectDispenseRecipient && <button className="secondary-button" onClick={() => onDispense({})}><Package size={15} />Dispense / Use Stock</button>}<button className="primary-button" onClick={onCreate}><Plus size={17} />{config.add}</button></div></div>
      {isPatients && canPrescriptions && (
        <div className="patients-subtabs" role="tablist" aria-label="Patients and slips views">
          <button type="button" role="tab" aria-selected={patientsTab === 'patients'} className={patientsTab === 'patients' ? 'active' : ''} onClick={() => setPatientsTab('patients')}>
            <Users size={14} /> Patients Directory
          </button>
          <button type="button" role="tab" aria-selected={patientsTab === 'slips'} className={patientsTab === 'slips' ? 'active' : ''} onClick={() => setPatientsTab('slips')}>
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
      ) : <>
      {config.endpoint === '/team' && resetCredentials && <section className="credentials-card"><div className="credentials-mark"><Check size={18} /></div><div className="credentials-copy"><b>Password reset — share this credential securely</b><span>{resetCredentials.name} · {resetCredentials.email}</span><code>{resetCredentials.password}</code></div><button className="secondary-button copy-button" onClick={async () => {
        try { await navigator.clipboard.writeText(`Email: ${resetCredentials.email}\nPassword: ${resetCredentials.password}`); setCopiedResetCredentials(true); }
        catch { onToast('Clipboard access is unavailable; copy the credential manually.', 'error'); }
      }}><Copy size={14} />{copiedResetCredentials ? 'Copied' : 'Copy credential'}</button><button className="icon-button credentials-dismiss" onClick={() => { setResetCredentials(null); setCopiedResetCredentials(false); }} aria-label="Dismiss credentials"><X size={16} /></button></section>}
      {config.endpoint === '/team' && <div className="staff-quota-banner"><Users size={15} /><b>{rows.filter((row) => row.role === 'staff').length} / {user.maxStaff ?? 0} Staff Used</b><span>Primary Clinic Admin is not included.</span></div>}
      {isAppointment && <FollowUpPanel user={user} />}
      {config.endpoint === '/income' && <div className="income-summary">{[['Today', incomeSummary?.daily], ['This month', incomeSummary?.monthly], ['This year', incomeSummary?.yearly]].map(([label, amount]) => <div className="income-summary-card" key={label}><span>{label}</span><b>{cash(amount)}</b></div>)}</div>}
      {financial && viewMode === 'graphical' ? <FinancialCharts analytics={analytics} viewMode={viewMode} permissions={permissions} location={config.endpoint === '/income' ? 'income' : 'expenses'} /> : <>
      <section className="panel table-panel"><div className="table-toolbar"><div className="result-count"><b>{rows.length}</b> {rows.length === 1 ? 'record' : 'records'}<span className="toolbar-divider" />Updated live</div><div className="table-tools">
        {financial && <><select className="filter-select" aria-label="Filter by category" value={filters.category} onChange={(e) => setFilters((state) => ({ ...state, category: e.target.value }))}><option value="">All categories</option>{categoryOptions.map((category) => <option key={category}>{category}</option>)}</select><input className="filter-date" type="date" aria-label="Filter from date" value={filters.from} onChange={(e) => setFilters((state) => ({ ...state, from: e.target.value }))} /><input className="filter-date" type="date" aria-label="Filter to date" value={filters.to} onChange={(e) => setFilters((state) => ({ ...state, to: e.target.value }))} /></>}
        {isAppointment && <><input className="filter-date" type="date" aria-label="Filter appointments by date" value={filters.date} onChange={(e) => setFilters((state) => ({ ...state, date: e.target.value }))} /><button type="button" className="text-button" onClick={() => setFilters((state) => ({ ...state, date: clinicToday() }))}>Today</button><button type="button" className="text-button" onClick={() => setFilters((state) => ({ ...state, date: '' }))}>All dates</button></>}
        <label className="search-box"><Search size={16} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={`Search ${config.title.toLowerCase()}…`} aria-label={`Search ${config.title}`} /></label></div></div>
        <div className="table-scroll"><table className={isAppointment ? 'appointment-table' : ''}><thead><tr>{config.columns.map(([, label]) => <th key={label}>{label}</th>)}<th className="actions-heading">Actions</th></tr></thead><tbody>
          {loading && <tr><td colSpan={config.columns.length + 1} className="table-message">Loading clinic records…</td></tr>}
          {!loading && rows.length === 0 && <tr><td colSpan={config.columns.length + 1} className="table-message"><EmptyState title="Nothing here yet" body="Add your first record to get started." actionLabel={config.add} onAction={onCreate} /></td></tr>}
          {!loading && rows.map((row) => <tr key={row._id}>{config.columns.map(([key, label]) => <td key={key} data-label={label}>{key === 'receipt' && row.receipt ? <button className="receipt-link" onClick={async () => {
            try {
              const { data } = await api.get(`/expenses/${row._id}/receipt`, { responseType: 'blob' });
              const href = URL.createObjectURL(data); const link = document.createElement('a');
              link.href = href; link.download = row.receipt; link.click(); URL.revokeObjectURL(href);
            } catch { window.alert('Could not download receipt'); }
          }}>Download</button> : renderCell(key, row[key], row, label)}</td>          )}<td data-label="Actions"><div className="row-actions">
            {isAppointment && ['Confirmed', 'Waiting'].includes(row.status) && <><button className="row-action action-button success-action" onClick={() => onStatus(row, 'In Consultation')} aria-label={`Start consultation for ${row.patientName}`}><Stethoscope size={14} />Start visit</button><button className="row-action action-button" onClick={() => onStatus(row, 'Cancelled')} aria-label={`Cancel visit for ${row.patientName}`}><X size={14} />Cancel</button></>}
            {isAppointment && row.status === 'In Consultation' && <><button className="row-action action-button success-action" onClick={() => setCompletionTarget(row)} aria-label={`Complete checkup for ${row.patientName}`}><Check size={14} />Complete checkup</button><button className="row-action action-button" onClick={() => onStatus(row, 'Cancelled')} aria-label={`Cancel visit for ${row.patientName}`}><X size={14} />Cancel</button></>}
            {isAppointment && row.status === 'Completed' && row.paymentStatus === 'Unpaid' && <button className="row-action action-button success-action" onClick={() => onPaymentStatus(row, 'Paid')}><CreditCard size={14} />Mark paid</button>}
            {isAppointment && row.status === 'Completed' && <button className="row-action action-button" onClick={() => onReceipt(row)}><Printer size={14} />Receipt</button>}
            {isAppointment && canPrescriptions && <button className="row-action action-button" onClick={() => openAppointmentSlip(row, 'pad')} aria-label={`Print or scan prescription slip for ${row.patientName}`}><Camera size={14} />Print / scan Rx</button>}
            {isAppointment && canPrescriptions && row.prescriptionSummary?.hasSlip && row.prescriptionSummary?.latestPrescriptionId && <button className="row-action action-button success-action" onClick={() => onViewSlip({ _id: row.prescriptionSummary.latestPrescriptionId, patientName: row.patientName, doctorId: { name: row.doctorName }, appointmentId: { tokenNumber: row.tokenNumber } })} aria-label={`View scanned slip for ${row.patientName}`}><Eye size={14} />View slip</button>}
            {isAppointment && hasPermission(permissions, 'inventory') && canSelectDispenseRecipient && <button className="row-action action-button" onClick={() => onDispense({ patientId: typeof row.patientId === 'object' ? row.patientId._id : row.patientId, patientName: row.patientName, appointmentId: row._id })} aria-label={`Dispense stock for ${row.patientName}`}><Package size={14} />Dispense</button>}
            {isAppointment && hasPermission(permissions, 'whatsapp') && row.patientPhone && <button className="row-action action-button whatsapp-action" onClick={() => {
              const date = new Date(row.startsAt);
              const message = `Appointment Token #${String(row.tokenNumber).padStart(2, '0')} at ${user.clinicSettings?.displayName || user.clinicName} on ${date.toLocaleDateString()} at ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} with ${doctorLabel(row.doctorName)}.`;
              if (!openWhatsApp(row.patientPhone, message)) onToast('This phone number is not a valid Pakistani mobile number.', 'error');
            }} aria-label={`WhatsApp appointment for ${row.patientName}`}><MessageCircle size={14} />WhatsApp</button>}
            {isStock && <button className="row-action action-button" onClick={() => onStockIn(row)} aria-label={`Receive stock for ${row.name}`}><ArrowDownToLine size={14} />Receive</button>}
            {isStock && canSelectDispenseRecipient && <button className="row-action action-button" onClick={() => onDispense({ item: row })} aria-label={`Dispense ${row.name}`}><Package size={14} />Dispense</button>}
            {!isAppointment && (!row.appointmentId) && (config.endpoint !== '/expenses' && config.endpoint !== '/income' || user.role === 'clinic_admin') && (config.endpoint !== '/team' || row.role !== 'clinic_admin') && <button className="row-action" onClick={() => onEdit(row)} title="Edit" aria-label={`Edit ${row.name || row.itemCode || 'record'}`}><Pencil size={15} /></button>}
            {config.endpoint === '/team' && row.role !== 'clinic_admin' && <button className="row-action" onClick={() => resetTeamPassword(row)} title={`Reset password for ${row.name}`} aria-label={`Reset password for ${row.name}`}><KeyRound size={15} /></button>}
            {(config.endpoint === '/expenses' || config.endpoint === '/income') && user.role === 'clinic_admin' && !row.appointmentId && <button className="row-action delete-action" onClick={() => onDelete(row)} title="Delete" aria-label="Delete record"><Trash2 size={15} /></button>}
            {['/stock', '/patients', '/doctors'].includes(config.endpoint) && user.role === 'clinic_admin' && <button className="row-action delete-action" onClick={() => onDelete(row)} title="Delete" aria-label={`Delete ${row.name || row.itemCode}`}><Trash2 size={15} /></button>}
            {config.endpoint === '/patients' && <button className="row-action" onClick={() => onViewPatient(row)} title="View Profile" aria-label={`View Profile for ${row.name}`}><Eye size={15} /></button>}
          </div></td></tr>
          )}
        </tbody></table></div>
        <div className="table-bottom"><span>Showing {rows.length} {rows.length === 1 ? 'record' : 'records'}</span><div><button className="pager-button" disabled><ArrowLeft size={14} /></button><span className="page-number">1</span><button className="pager-button" disabled><ArrowRight size={14} /></button></div></div>
      </section>
      </>}
      </>}
      {isStock && !canSelectDispenseRecipient && <p className="permission-note"><ShieldCheck size={14} /> Stock dispensing needs Patients or Appointments access so every issue can be linked to a clinic visit.</p>}
      {config.endpoint === '/expenses' && user.role !== 'clinic_admin' && <p className="permission-note"><ShieldCheck size={14} /> Only clinic administrators can edit or delete expense records.</p>}
      {stockHistoryOpen && <StockHistoryModal onClose={() => setStockHistoryOpen(false)} />}
      {completionTarget && <VisitDisposalDialog
        key={completionTarget._id}
        appointment={completionTarget}
        canPrescribe={canPrescriptions}
        onClose={() => setCompletionTarget(null)}
        onComplete={async (completion) => {
          const result = await onStatus(completionTarget, 'Completed', completion);
          if (result?.ok) setCompletionTarget(null);
          return result;
        }}
      />}
    </div>
  );
}

function VisitDisposalDialog({ appointment, canPrescribe, onClose, onComplete }) {
  const [disposal, setDisposal] = useState(appointment.disposal || '');
  const [notes, setNotes] = useState(appointment.notes || '');
  const [nextFollowUpAt, setNextFollowUpAt] = useState(appointment.nextFollowUpAt ? new Date(appointment.nextFollowUpAt).toISOString().slice(0, 10) : '');
  const patient = typeof appointment.patientId === 'object' && appointment.patientId ? appointment.patientId : {};
  const appointmentHasAge = appointment.patientAge !== undefined && appointment.patientAge !== null && appointment.patientAge !== '';
  const initialParticulars = {
    relationName: appointment.relationName || patient.relationName || '',
    patientAge: appointment.patientAge ?? patient.age ?? '',
    patientAgeMonths: appointmentHasAge
      ? appointment.patientAgeMonths ?? patient.ageMonths ?? 0
      : patient.ageMonths ?? appointment.patientAgeMonths ?? '',
    patientGender: appointment.patientGender || patient.gender || '',
    patientCnic: appointment.patientCnic || patient.cnic || '',
    patientPhone: appointment.patientPhone || patient.phone || '',
    patientAddress: appointment.patientAddress || patient.address || '',
  };
  const [particulars, setParticulars] = useState(initialParticulars);
  const [missingParticulars] = useState(() => ({
    relationName: !initialParticulars.relationName.trim(),
    patientAge: initialParticulars.patientAge === '',
    patientAgeMonths: initialParticulars.patientAge === '' || initialParticulars.patientAgeMonths === '',
    patientGender: !initialParticulars.patientGender,
    patientCnic: !initialParticulars.patientCnic,
    patientPhone: !initialParticulars.patientPhone,
    patientAddress: !initialParticulars.patientAddress.trim(),
  }));
  const [fieldErrors, setFieldErrors] = useState({});
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const options = ['Discharged', 'Referred', 'Admitted'];
  const hasMissingParticulars = missingParticulars.relationName
    || missingParticulars.patientAge
    || missingParticulars.patientGender
    || missingParticulars.patientPhone
    || missingParticulars.patientAddress;
  const setParticular = (field, value) => {
    setParticulars((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };
  const complete = async (openPrescription) => {
    if (!options.includes(disposal) || saving) return;
    setSaving(true);
    setSaveError('');
    const patientParticulars = Object.fromEntries(
      Object.entries(particulars).filter(([, value]) => value !== '' && value !== null && value !== undefined),
    );
    try {
      const result = await onComplete({
        disposal,
        notes: notes.trim(),
        nextFollowUpAt,
        openPrescription,
        patientParticulars,
      });
      if (!result?.ok) {
        setSaveError(result?.message || 'Could not save the visit details.');
        setFieldErrors(result?.fieldErrors || {});
      }
    } finally {
      setSaving(false);
    }
  };
  return <div className="modal-backdrop" onMouseDown={(event) => { if (!saving && event.target === event.currentTarget) onClose(); }}>
    <section className="record-modal" role="dialog" aria-modal="true" aria-labelledby="visit-disposal-title">
      <div className="modal-header"><div><div className="eyebrow">CHECKUP COMPLETION</div><h2 id="visit-disposal-title">Complete {appointment.patientName}&apos;s visit</h2><p>Token #{String(appointment.tokenNumber).padStart(2, '0')} · {appointment.visitType || 'OPD'}</p></div><button className="icon-button" onClick={onClose} aria-label="Close" disabled={saving}><X size={19} /></button></div>
      <div className="modal-fields"><label className="field-control">Disposal<select required value={disposal} onChange={(event) => setDisposal(event.target.value)}><option value="">Select visit outcome…</option>{options.map((option) => <option key={option}>{option}</option>)}</select></label>
        <label className="field-control">Follow-up date<input type="date" value={nextFollowUpAt} onChange={(event) => setNextFollowUpAt(event.target.value)} /></label>
        <label className="field-control full-width">Clinical notes<textarea rows="3" maxLength="2000" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Notes from today’s checkup (optional)" /></label>
        {hasMissingParticulars && <>
          <div className="full-width schedule-help"><b>Missing OPD register details</b><br />Add the patient details you have. They will be saved to the patient record and automatically update this visit in the PHC register.</div>
          {missingParticulars.relationName && <label className="field-control">S/O, W/O, D/O<input maxLength="120" value={particulars.relationName} aria-invalid={Boolean(fieldErrors.relationName)} onChange={(event) => setParticular('relationName', filterPersonNameInput(event.target.value))} placeholder="Father / spouse / guardian name" />{fieldErrors.relationName && <small className="field-error">{fieldErrors.relationName}</small>}</label>}
          {missingParticulars.patientAge && <label className="field-control">Age (years)<input type="number" min="0" max="130" step="1" value={particulars.patientAge} aria-invalid={Boolean(fieldErrors.patientAge)} onChange={(event) => setParticular('patientAge', event.target.value)} />{fieldErrors.patientAge && <small className="field-error">{fieldErrors.patientAge}</small>}</label>}
          {missingParticulars.patientAgeMonths && <label className="field-control">Additional age (months)<input type="number" min="0" max="11" step="1" value={particulars.patientAgeMonths} aria-invalid={Boolean(fieldErrors.patientAgeMonths)} onChange={(event) => setParticular('patientAgeMonths', event.target.value)} />{fieldErrors.patientAgeMonths && <small className="field-error">{fieldErrors.patientAgeMonths}</small>}</label>}
          {missingParticulars.patientGender && <label className="field-control">Sex<select value={particulars.patientGender} aria-invalid={Boolean(fieldErrors.patientGender)} onChange={(event) => setParticular('patientGender', event.target.value)}><option value="">Select…</option><option>Female</option><option>Male</option><option>Other</option></select>{fieldErrors.patientGender && <small className="field-error">{fieldErrors.patientGender}</small>}</label>}
          {missingParticulars.patientCnic && <label className="field-control">CNIC <small>Optional if contact is recorded</small><input inputMode="numeric" maxLength="15" placeholder="35202-1234567-1" value={formatCnicInput(particulars.patientCnic)} aria-invalid={Boolean(fieldErrors.patientCnic)} onChange={(event) => setParticular('patientCnic', formatCnicInput(event.target.value))} />{fieldErrors.patientCnic && <small className="field-error">{fieldErrors.patientCnic}</small>}</label>}
          {missingParticulars.patientPhone && <label className="field-control">Contact number<input type="tel" inputMode="numeric" maxLength="11" placeholder="03001234567" value={particulars.patientPhone} aria-invalid={Boolean(fieldErrors.patientPhone)} onChange={(event) => setParticular('patientPhone', digitsOnly(event.target.value, 11))} />{fieldErrors.patientPhone && <small className="field-error">{fieldErrors.patientPhone}</small>}</label>}
          {missingParticulars.patientAddress && <label className="field-control full-width">Address<input maxLength="2000" value={particulars.patientAddress} aria-invalid={Boolean(fieldErrors.patientAddress)} onChange={(event) => setParticular('patientAddress', event.target.value)} placeholder="Patient address" />{fieldErrors.patientAddress && <small className="field-error">{fieldErrors.patientAddress}</small>}</label>}
        </>}
      </div>
      {saveError && <p className="form-error" role="alert">{saveError}</p>}
      <div className="modal-footer"><button type="button" className="secondary-button" onClick={onClose} disabled={saving}>Cancel</button><button type="button" className="secondary-button" onClick={() => complete(false)} disabled={!options.includes(disposal) || saving}>{saving ? 'Saving…' : 'Complete without prescription'}</button>{canPrescribe && <button type="button" className="primary-button" onClick={() => complete(true)} disabled={!options.includes(disposal) || saving}>{saving ? 'Saving…' : 'Complete & print / scan Rx'}</button>}</div>
    </section>
  </div>;
}

function FollowUpPanel({ user }) {
  const [followUps, setFollowUps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const prescriptionRequest = user.enabledModules?.includes('prescriptions')
      && hasPermission(user.permissions, 'prescriptions')
      ? api.get('/prescriptions/follow-ups', { params: { days: 7 }, signal: controller.signal })
      : Promise.resolve({ data: [] });
    const appointmentRequest = user.enabledModules?.includes('appointments')
      && hasPermission(user.permissions, 'appointments')
      ? api.get('/appointments', { params: { status: 'Completed', followUpDays: 7 }, signal: controller.signal })
      : Promise.resolve({ data: [] });
    Promise.all([prescriptionRequest, appointmentRequest])
      .then(([prescriptionResponse, appointmentResponse]) => {
        if (!Array.isArray(prescriptionResponse.data) || !Array.isArray(appointmentResponse.data)) {
          throw new Error('The server returned an invalid follow-up response.');
        }
        const prescriptionRows = prescriptionResponse.data.map((item) => ({ ...item, followUpType: 'prescription' }));
        const coveredAppointments = new Set(prescriptionRows
          .map((item) => item.appointmentId?._id || item.appointmentId)
          .filter(Boolean)
          .map(String));
        const clinicDate = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit',
        }).format(new Date());
        const followUpStart = new Date(`${clinicDate}T00:00:00+05:00`);
        const followUpEnd = new Date(followUpStart);
        followUpEnd.setUTCDate(followUpEnd.getUTCDate() + 8);
        const visitRows = appointmentResponse.data
          .filter((item) => {
            const date = new Date(item.nextFollowUpAt);
            return item.nextFollowUpAt && !Number.isNaN(date.getTime()) && date >= followUpStart && date < followUpEnd;
          })
          .filter((item) => !coveredAppointments.has(String(item._id)))
          .map((item) => ({ ...item, followUpType: 'visit' }));
        setFollowUps([...prescriptionRows, ...visitRows].sort((left, right) => (
          new Date(left.nextFollowUpAt) - new Date(right.nextFollowUpAt)
        )));
      })
      .catch((requestError) => {
        if (controller.signal.aborted || requestError.code === 'ERR_CANCELED') return;
        setError(requestError.response?.data?.message || requestError.message || 'Could not load upcoming follow-ups.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  return <section className="panel follow-up-panel">
    <div className="panel-heading"><div><h2>Upcoming follow-ups</h2><p>Patients due today or within the next seven days</p></div><CalendarDays size={17} /></div>
    {error && <div className="form-error" role="alert">{error}</div>}
    {loading ? <div className="follow-up-empty"><Activity size={15} /> Loading follow-ups…</div>
      : followUps.length ? <div className="follow-up-list">{followUps.map((item) => {
        const patient = item.patientId || {};
        const date = item.nextFollowUpAt ? new Date(item.nextFollowUpAt) : null;
        const patientName = patient.name || item.patientName || 'Patient';
        const patientPhone = patient.phone || item.patientPhone;
        const doctorName = item.doctorId?.name || item.doctorName || '';
        return <div className="follow-up-row" key={`${item.followUpType}-${item._id}`}><div><b>{patientName}</b><span>{patient.patientId || (item.followUpType === 'visit' ? `Token #${item.tokenNumber}` : '—')} · {doctorLabel(doctorName)}{item.followUpType === 'visit' ? ' · Visit follow-up' : ''}</span></div><time>{date?.toLocaleDateString() || '—'}</time>{hasPermission(user.permissions, 'whatsapp') && patientPhone && <button className="row-action whatsapp-action" title="Send follow-up reminder on WhatsApp" aria-label={`WhatsApp reminder for ${patientName}`} onClick={() => {
          const message = `A polite reminder from ${user.clinicSettings?.displayName || user.clinicName}: your follow-up visit is scheduled for ${date?.toLocaleDateString() || 'your planned date'}. We look forward to seeing you.`;
          if (!openWhatsApp(patientPhone, message)) window.alert('This phone number is not a valid Pakistani mobile number.');
        }}><MessageCircle size={15} /></button>}</div>;
      })}</div> : <div className="follow-up-empty">No follow-ups due this week.</div>}
  </section>;
}

function DispenseDialog({ context, user, onClose, onSaved }) {
  const [stockItems, setStockItems] = useState([]);
  const [patients, setPatients] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [patientId, setPatientId] = useState(context.patientId || '');
  const [appointmentId, setAppointmentId] = useState(context.appointmentId || '');
  const [patientName, setPatientName] = useState(context.patientName || '');
  const [chargeAmount, setChargeAmount] = useState('');
  const [items, setItems] = useState([{ stockItemId: context.item?._id || '', quantity: '1' }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  useEffect(() => {
    const controller = new AbortController();
    const requests = [
      api.get('/stock', { signal: controller.signal }),
      context.patientId || !hasPermission(user.permissions, 'patients') ? Promise.resolve({ data: [] }) : api.get('/patients', { signal: controller.signal }),
      context.appointmentId || !hasPermission(user.permissions, 'appointments')
        ? Promise.resolve({ data: [] })
        : api.get('/appointments', { params: { date: clinicToday() }, signal: controller.signal }),
    ];
    Promise.all(requests).then(([stockResponse, patientResponse, appointmentResponse]) => {
      if (!Array.isArray(stockResponse.data) || !Array.isArray(patientResponse.data) || !Array.isArray(appointmentResponse.data)) {
        throw new Error('The server returned an invalid dispensing selection list.');
      }
      setStockItems(stockResponse.data);
      setPatients(patientResponse.data);
      setAppointments(appointmentResponse.data);
    }).catch((requestError) => {
      if (controller.signal.aborted || requestError.code === 'ERR_CANCELED') return;
      setError(requestError.response?.data?.message || requestError.message || 'Could not load dispensing options.');
    });
    return () => controller.abort();
  }, [context.appointmentId, context.item?._id, context.patientId, user.permissions]);

  function selectRecipient(value) {
    if (value.startsWith('visit:')) {
      const selected = appointments.find((appointment) => appointment._id === value.slice(6));
      setAppointmentId(selected?._id || '');
      setPatientId(typeof selected?.patientId === 'object' ? selected.patientId._id : selected?.patientId || '');
      setPatientName(selected?.patientName || '');
    } else {
      const selected = patients.find((patient) => patient._id === value);
      setPatientId(selected?._id || '');
      setAppointmentId('');
      setPatientName(selected?.name || '');
    }
  }
  async function submit(event) {
    event.preventDefault();
    const errors = {};
    if (!patientId && !appointmentId) errors.recipient = 'Select a patient or visit.';
    if (!items.length || items.length > 50) errors.items = 'Add between 1 and 50 stock items.';
    const totals = new Map();
    items.forEach((item, index) => {
      if (!item.stockItemId) errors[`stockItem-${index}`] = 'Select a stock item.';
      if (!isNonNegativeNumber(item.quantity, true) || Number(item.quantity) < 1) {
        errors[`quantity-${index}`] = 'Quantity must be a positive whole number.';
      }
      if (item.stockItemId && isNonNegativeNumber(item.quantity, true)) {
        totals.set(item.stockItemId, (totals.get(item.stockItemId) || 0) + Number(item.quantity));
      }
    });
    for (const [stockItemId, quantity] of totals) {
      const stockItem = stockItems.find((item) => item._id === stockItemId);
      if (stockItem && quantity > stockItem.quantity) {
        items.forEach((item, index) => {
          if (item.stockItemId === stockItemId) errors[`quantity-${index}`] = `Only ${stockItem.quantity} ${stockItem.unit} available.`;
        });
      }
    }
    if (chargeAmount !== '' && !isNonNegativeNumber(chargeAmount)) errors.chargeAmount = 'Charge must be a non-negative number.';
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      setError('Please correct the highlighted fields.');
      return;
    }
    setBusy(true); setError('');
    try {
      await api.post('/stock/dispense', {
        ...(patientId ? { patientId } : {}),
        ...(appointmentId ? { appointmentId } : {}),
        items,
        ...(chargeAmount ? { chargeAmount: Number(chargeAmount) } : {}),
      });
      onSaved();
    } catch (requestError) {
      setFieldErrors(requestError.response?.data?.fieldErrors || {});
      setError(requestError.response?.data?.message || 'Could not dispense the selected stock.');
    } finally { setBusy(false); }
  }
  const fixedRecipient = Boolean(context.patientId || context.appointmentId);
  const canCharge = hasPermission(user.permissions, 'earnings') && user.enabledModules?.includes('earnings');
  const canSelectPatients = hasPermission(user.permissions, 'patients');
  const canSelectAppointments = hasPermission(user.permissions, 'appointments');

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="record-modal dispense-modal" role="dialog" aria-modal="true" aria-labelledby="dispense-title">
    <div className="modal-header"><div><div className="eyebrow">INVENTORY</div><h2 id="dispense-title">Dispense / Use Stock</h2><p>Stock is deducted only after availability is confirmed.</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={19} /></button></div>
    <form onSubmit={submit}><div className="modal-fields">
      {fixedRecipient ? <div className="field-control full-width"><span>Patient / Visit</span><input readOnly value={`${patientName || 'Visit patient'}${appointmentId ? ' · linked to visit' : ''}`} /></div>
        : <label className="field-control full-width">Select patient or visit<select required aria-invalid={Boolean(fieldErrors.recipient)} value={appointmentId ? `visit:${appointmentId}` : patientId} onChange={(event) => { selectRecipient(event.target.value); setFieldErrors((current) => { const next = { ...current }; delete next.recipient; return next; }); }}><option value="">Select a patient or visit</option>{canSelectPatients && <optgroup label="Patients">{patients.map((patient) => <option value={patient._id} key={patient._id}>{patient.name} · {patient.patientId}</option>)}</optgroup>}{canSelectAppointments && <optgroup label="Today’s visits">{appointments.map((appointment) => <option value={`visit:${appointment._id}`} key={appointment._id}>Token #{String(appointment.tokenNumber).padStart(2, '0')} · {appointment.patientName} · {new Date(appointment.startsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</option>)}</optgroup>}</select>{fieldErrors.recipient && <small className="field-error">{fieldErrors.recipient}</small>}</label>}
      <div className="full-width medicine-editor"><div className="medicine-editor-heading"><b>Items to dispense</b><button type="button" className="text-button" disabled={items.length >= 50} onClick={() => setItems((current) => [...current, { stockItemId: '', quantity: '1' }])}><Plus size={14} />Add item</button></div>
        {fieldErrors.items && <small className="field-error">{fieldErrors.items}</small>}
        {items.map((item, index) => <div className="dispense-item-row" key={index}><select required aria-label="Stock item" aria-invalid={Boolean(fieldErrors[`stockItem-${index}`])} value={item.stockItemId} onChange={(event) => setItems((current) => current.map((entry, itemIndex) => itemIndex === index ? { ...entry, stockItemId: event.target.value } : entry))}><option value="">Select item</option>{stockItems.map((stockItem) => <option value={stockItem._id} key={stockItem._id} disabled={stockItem.quantity < 1}>{stockChoiceLabel(stockItem)}</option>)}</select><input required aria-label="Quantity used" type="number" min="1" step="1" aria-invalid={Boolean(fieldErrors[`quantity-${index}`])} value={item.quantity} onChange={(event) => setItems((current) => current.map((entry, itemIndex) => itemIndex === index ? { ...entry, quantity: event.target.value } : entry))} /><button type="button" className="row-action delete-action" disabled={items.length === 1} aria-label="Remove item" onClick={() => setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))}><X size={14} /></button>{(fieldErrors[`stockItem-${index}`] || fieldErrors[`quantity-${index}`]) && <small className="field-error">{fieldErrors[`stockItem-${index}`] || fieldErrors[`quantity-${index}`]}</small>}</div>)}
      </div>
      {canCharge && <label className="field-control">Charge to patient (Rs.)<input type="number" min="0" step="any" aria-invalid={Boolean(fieldErrors.chargeAmount)} value={chargeAmount} onChange={(event) => setChargeAmount(event.target.value)} placeholder="Optional" />{fieldErrors.chargeAmount && <small className="field-error">{fieldErrors.chargeAmount}</small>}</label>}
    </div>{error && <div className="form-error" role="alert">{error}</div>}<div className="modal-footer"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={busy || stockItems.length === 0}>{busy ? 'Processing…' : 'Confirm dispense'}<ArrowRight size={15} /></button></div></form>
  </section></div>;
}

function StockHistoryModal({ onClose }) {
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    api.get('/stock/transactions', { signal: controller.signal })
      .then(({ data }) => {
        if (!Array.isArray(data)) throw new Error('The server returned an invalid stock movement list.');
        setTransactions(data);
      })
      .catch((requestError) => {
        if (controller.signal.aborted || requestError.code === 'ERR_CANCELED') return;
        setError(requestError.response?.data?.message || requestError.message || 'Could not load stock movements.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="record-modal stock-history-modal" role="dialog" aria-modal="true" aria-labelledby="stock-history-title">
      <div className="modal-header"><div><div className="eyebrow">INVENTORY AUDIT</div><h2 id="stock-history-title">Stock movement history</h2><p>Receipts and issues, including batch and expiry details.</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={19} /></button></div>
      {error && <div className="form-error" role="alert">{error}</div>}
      {loading ? <div className="analytics-loading"><Activity size={18} /> Loading stock movements…</div> : transactions.length ? <div className="table-scroll stock-history-scroll">
        <table><thead><tr><th>Date</th><th>Movement</th><th>Item</th><th>Quantity</th><th>Batch / Expiry</th><th>Patient / Reference</th></tr></thead>
          <tbody>{transactions.map((transaction) => <tr key={transaction._id}>
            <td>{new Date(transaction.receivedAt).toLocaleString()}</td>
            <td><Status value={transaction.transactionType === 'in' ? 'Received' : 'Issued'} /></td>
            <td>{transaction.itemName} · {transaction.itemCode}</td>
            <td>{transaction.quantity}</td>
            <td>{[transaction.batchNumber, transaction.expiryDate ? `Exp ${new Date(transaction.expiryDate).toLocaleDateString()}` : ''].filter(Boolean).join(' · ') || '—'}</td>
            <td>{transaction.patientName || '—'}</td>
          </tr>)}</tbody>
        </table>
      </div> : <div className="empty-state"><b>No stock movements yet</b><span>Received and dispensed stock will appear here.</span></div>}
      <div className="modal-footer"><button type="button" className="secondary-button" onClick={onClose}>Close</button></div>
    </section>
  </div>;
}

function renderCell(key, value, row, label) {
  if (key === 'status' || key === 'stockStatus') return <Status value={value} />;
  if (key === 'paymentStatus' || key === 'isActive') return <Status value={key === 'isActive' ? value ? 'Active' : 'Inactive' : value} />;
  if (key === 'tokenNumber') return <span className="token-chip">Token #{String(value).padStart(2, '0')}</span>;
  if (key === 'age') return <span>{value === undefined || value === null ? '—' : `${value} yrs${row.ageMonths ? ` ${row.ageMonths} mos` : ''}`}</span>;
  if (key === 'quantity') return <span>{value} {row.unit} available</span>;
  if (key === 'batches') {
    const available = (row.batches || []).filter((batch) => batch.quantity > 0);
    if (!available.length) return <span className="cell-muted">No active batch</span>;
    return <span className="batch-summary">{available.map((batch) => `${batch.batchNumber || 'Unlabelled'} · ${batch.quantity} ${row.unit}${batch.expiryDate ? ` · Exp ${new Date(batch.expiryDate).toLocaleDateString()}` : ''}`).join(' / ')}</span>;
  }
  if (key === 'role') return <Status value={roleLabel(value)} />;
  if (key === 'doctorName') return doctorLabel(value);
  if (key === 'amount' || key === 'purchasePrice' || key === 'consultationFee') return <b className="amount-cell">{cash(value)}</b>;
  if (key === 'permissions') return <span className="module-list">{permissionsList.filter(([permission]) => value?.includes(permission)).map(([, title]) => title).join(', ') || 'No modules'}</span>;
  if (key === 'scheduleSlots') return <span className="schedule-summary">{value?.length ? value.map((slot) => `${slot.day?.slice(0, 3) || '—'} ${slot.start || ''}–${slot.end || ''}`).join(', ') : '—'}</span>;
  if (key === 'startsAt' || key === 'date' || key === 'expiryDate' || key === 'createdAt') {
    if (!value) return <span className="cell-muted">—</span>;
    const date = new Date(value);
    return <span className={key === 'expiryDate' && row.expiryStatus === 'Expired' ? 'expired-text' : ''}>{key === 'startsAt' ? `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })} · ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}{key === 'expiryDate' && row.expiryStatus !== 'OK' && row.expiryStatus !== 'N/A' ? <small className="cell-subtext">{row.expiryStatus}</small> : null}</span>;
  }
  if (Array.isArray(value)) return value.length ? value.join(', ') : <span className="cell-muted">—</span>;
  if (value === undefined || value === null || value === '') return <span className="cell-muted">—</span>;
  if (label === 'Patient ID') return <span className="id-chip">{value}</span>;
  return value;
}

function Status({ value }) {
  const displayValue = value === 'Confirmed' ? 'Waiting' : value;
  const normalized = String(displayValue || '').toLowerCase().replace(/\s+/g, '-');
  return <span className={`status-badge status-${normalized}`}>{displayValue || '—'}</span>;
}

function EmptyState({ title, body, loading = false, actionLabel, onAction }) {
  return <div className="empty-state"><div className="empty-icon">{loading ? <Activity size={18} /> : <ClipboardList size={18} />}</div><b>{loading ? 'Loading records' : title}</b><span>{loading ? 'This should only take a moment.' : body}</span>{!loading && actionLabel && onAction && <button className="text-button empty-action" onClick={onAction}><Plus size={14} />{actionLabel}</button>}</div>;
}

function PatientProfile({ profile, permissions, onClose, onWritePrescription, onViewSlip, onDispense }) {
  const { patient, visits, prescriptions = [] } = profile;
  const details = [
    ['S/O, W/O, D/O', patient.relationName],
    ['CNIC', patient.cnic],
    ['Contact number', patient.phone],
    ['Age', `${patient.age ?? 0} yrs${patient.ageMonths ? ` ${patient.ageMonths} mos` : ''}`],
    ['Gender', patient.gender], ['Address', patient.address], ['Allergies', patient.allergies?.join(', ') || 'None recorded'],
    ['Existing conditions', patient.conditions?.join(', ') || 'None recorded'],
  ];
  const baseRxContext = {
    patientId: patient._id,
    patientName: patient.name,
    patientCode: patient.patientId,
    patientAge: patient.age,
    patientAgeMonths: patient.ageMonths,
    patientGender: patient.gender,
    patientPhone: patient.phone,
    patientRelationName: patient.relationName,
    patientCnic: patient.cnic,
    patientAddress: patient.address,
  };
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="record-modal profile-modal" role="dialog" aria-modal="true" aria-labelledby="profile-title">
    <div className="modal-header"><div><div className="eyebrow">{patient.patientId}</div><h2 id="profile-title">{patient.name}</h2></div><button className="icon-button" onClick={onClose} aria-label="Close profile"><X size={19} /></button></div>
    <div className="profile-content"><div className="profile-details">{details.map(([label, value]) => <div key={label}><span>{label}</span><b>{value || '—'}</b></div>)}</div>
      <div className="profile-actions">
        {hasPermission(permissions, 'prescriptions') && <button className="primary-button" onClick={() => onWritePrescription({ ...baseRxContext, initialTab: 'pad' })}><Printer size={15} />Print / Scan Rx Slip</button>}
        {hasPermission(permissions, 'prescriptions') && <button className="secondary-button" onClick={() => onWritePrescription({ ...baseRxContext, initialTab: 'digital' })}><FilePlus2 size={15} />Write Digital Rx</button>}
        {hasPermission(permissions, 'inventory') && <button className="secondary-button" onClick={() => onDispense({ patientId: patient._id, patientName: patient.name })}><Package size={15} />Dispense / Use Stock</button>}
      </div>
      <section className="profile-history"><h3>Medical history</h3><p>{patient.medicalHistory || 'No medical history recorded.'}</p></section>
      {hasPermission(permissions, 'prescriptions') && <section className="profile-visits"><h3>Prescriptions &amp; Scanned Slips <span>{prescriptions.length}</span></h3>{prescriptions.length ? prescriptions.map((prescription) => <div className="prescription-history-row" key={prescription._id}><div><b>{new Date(prescription.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}{prescription.appointmentId?.tokenNumber ? ` · Token #${String(prescription.appointmentId.tokenNumber).padStart(2, '0')}` : ''}</b><span>{doctorLabel(prescription.doctorId?.name || '')}{prescription.diagnosis ? ` · ${prescription.diagnosis}` : ''}</span><small>{prescription.medicines?.length ? prescription.medicines.map((medicine) => medicine.name).join(', ') : (prescription.slipFile ? 'Handwritten prescription slip attached' : 'No medicines listed')}</small></div><div className="prescription-history-actions">{prescription.nextFollowUpAt && <span className="follow-up-date">Follow-up {new Date(prescription.nextFollowUpAt).toLocaleDateString()}</span>}{prescription.slipFile ? <button type="button" className="secondary-button" onClick={() => onViewSlip({ ...prescription, patientId: patient })}><Eye size={13} /> View Slip</button> : <button type="button" className="secondary-button" onClick={() => onWritePrescription({ ...baseRxContext, existingPrescriptionId: prescription._id, initialTab: 'scan', doctorId: prescription.doctorId?._id, doctorName: prescription.doctorId?.name })}><Camera size={13} /> Scan Slip</button>}</div></div>) : <div className="profile-no-visits">No prescriptions or scanned slips yet.</div>}</section>}
      <section className="profile-visits"><h3>Previous visits <span>{visits.length}</span></h3>{visits.length ? visits.map((visit) => <div className="profile-visit" key={visit._id}><div><b>{new Date(visit.startsAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}{visit.tokenNumber ? ` · Token #${String(visit.tokenNumber).padStart(2, '0')}` : ''}</b><span>{doctorLabel(visit.doctorName)}{visit.notes ? ` · ${visit.notes}` : ''}</span></div><div className="visit-actions-cell"><Status value={visit.status} />{hasPermission(permissions, 'prescriptions') && <button type="button" className="row-action" title="Print / Scan Rx Slip for this visit" onClick={() => onWritePrescription({ ...baseRxContext, initialTab: 'scan', appointmentId: visit._id, doctorId: visit.doctorId, doctorName: visit.doctorName, tokenNumber: visit.tokenNumber, visitDate: visit.startsAt, visitNotes: visit.notes || '' })}><Camera size={14} /></button>}</div></div>) : <div className="profile-no-visits">No visit records yet.</div>}</section>
    </div><div className="modal-footer"><button className="secondary-button" onClick={onClose}>Close profile</button></div>
  </section></div>;
}

function AppointmentReceipt({ appointment, clinicName, branding, whatsappEnabled, onClose }) {
  const patientId = appointment.patientId && typeof appointment.patientId === 'object' ? appointment.patientId.patientId : null;
  const date = new Date(appointment.startsAt);
  return <div className="modal-backdrop receipt-print-root" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="receipt-modal" role="dialog" aria-modal="true" aria-labelledby="receipt-title">
    <div className="receipt-header">{branding?.logoUrl ? <img className="receipt-clinic-logo" src={resolveMediaUrl(branding.logoUrl)} alt="" /> : <div className="receipt-mark"><BrandLogo size={32} /></div>}<div><h2 id="receipt-title">{branding?.displayName || clinicName || 'Clinic'}</h2>{branding?.tagline && <p>{branding.tagline}</p>}{branding?.specialties && <p>{branding.specialties}</p>}<p>Appointment receipt</p></div><button className="icon-button receipt-close" onClick={onClose} aria-label="Close receipt"><X size={19} /></button></div>
    <div className="receipt-token">Token #{String(appointment.tokenNumber).padStart(2, '0')}</div>
    <div className="receipt-details">
      <div><span>Patient</span><b>{appointment.patientName}</b></div>
      <div><span>Patient ID</span><b>{patientId || '—'}</b></div>
      <div><span>Doctor</span><b>{doctorLabel(appointment.doctorName)}</b></div>
      <div><span>Date</span><b>{date.toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' })}</b></div>
      <div><span>Consultation fee</span><b>{appointment.paymentStatus === 'Paid' ? `Fee paid · ${cash(appointment.consultationFee)}` : `Unpaid · ${cash(appointment.consultationFee)}`}</b></div>
      {branding?.phone && <div><span>Clinic phone</span><b>{branding.phone}</b></div>}
      {branding?.address && <div className="full-width"><span>Clinic address</span><b>{branding.address}</b></div>}
    </div>
    {branding?.footerNote && <p className="receipt-clinic-note">{branding.footerNote}</p>}
    <div className="receipt-footer"><button className="secondary-button" onClick={onClose}>Close</button>{whatsappEnabled && appointment.patientPhone && <button className="secondary-button whatsapp-button" onClick={() => {
      const message = `Receipt from ${branding?.displayName || clinicName || 'the clinic'}: Token #${String(appointment.tokenNumber).padStart(2, '0')}, consultation fee ${appointment.paymentStatus === 'Paid' ? 'paid' : 'unpaid'} (${cash(appointment.consultationFee)}).`;
      if (!openWhatsApp(appointment.patientPhone, message)) window.alert('This phone number is not a valid Pakistani mobile number.');
    }}><MessageCircle size={15} />WhatsApp receipt</button>}<button className="primary-button" onClick={() => window.print()}><Printer size={15} />Print receipt</button></div>
  </section></div>;
}

function Reports({ busy, permissions, onDownload, onPrint }) {
  const [selected, setSelected] = useState(null);
  const [reportType, setReportType] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [category, setCategory] = useState('');
  const [patientName, setPatientName] = useState('');
  const [formError, setFormError] = useState('');
  const [printData, setPrintData] = useState(null);
  const visibleCards = reportCards.filter((card) => hasPermission(permissions, card.permission));
  const customRange = reportType.endsWith('-custom');
  const params = {
    ...(startDate && endDate ? { startDate, endDate } : {}),
    ...(category ? { category } : {}),
    ...(patientName.trim() ? { patientName: patientName.trim() } : {}),
  };
  const supportsDateRange = reportType === 'stock-in' || reportType.startsWith('appointments-')
    || reportType.startsWith('earnings-') || reportType.startsWith('expenses-') || reportType === 'patient-visits';
  const reportOptions = selected?.options.filter(([value]) => value !== 'patient-visits' || hasPermission(permissions, 'patients')) || [];

  function chooseReport(card) {
    setSelected(card);
    setReportType(card.options[0][0]);
    setStartDate('');
    setEndDate('');
    setCategory('');
    setPatientName('');
    setFormError('');
    setPrintData(null);
  }

  function setPreset(preset) {
    const today = new Date();
    const from = new Date(today);
    const to = new Date(today);
    if (preset === 'week') from.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    if (preset === 'month') from.setDate(1);
    if (preset === 'year') from.setMonth(0, 1);
    setStartDate(localDateString(from));
    setEndDate(localDateString(to));
    setFormError('');
  }

  function validateRange() {
    if (Boolean(startDate) !== Boolean(endDate)) {
      setFormError('Choose both a From Date and a To Date, or clear both dates.');
      return false;
    }
    if (customRange && (!startDate || !endDate)) {
      setFormError('Choose both a From Date and a To Date.');
      return false;
    }
    if (startDate && endDate && startDate > endDate) {
      setFormError('From Date must be on or before To Date.');
      return false;
    }
    setFormError('');
    return true;
  }

  async function printReport() {
    if (!validateRange()) return;
    try {
      const data = await onPrint(reportType, params);
      setPrintData(data);
      window.setTimeout(() => window.print(), 0);
    } catch (error) {
      setFormError(error.response?.data?.message || 'Unable to prepare the print summary.');
    }
  }

  return <div className="reports-page"><div className="page-heading"><div><div className="eyebrow">CLINIC INSIGHTS</div><h1>Reports & exports</h1><p>Configure a report, date range, and export format.</p></div><div className="excel-tag"><FileBarChart2 size={17} /> XLSX EXPORTS</div></div>
    <div className="report-cards">{visibleCards.map((card, index) => <button className="report-card report-card-launch" key={card.id} onClick={() => chooseReport(card)}><span className={`report-icon report-icon-${index}`}><FileBarChart2 size={18} /></span><span className="report-card-copy"><b>{card.title}</b><span>{card.description}</span></span><ArrowRight size={17} className="report-open-icon" /></button>)}</div>
    <div className="report-note"><ShieldCheck size={17} /><span><b>Always current.</b> Each export is generated from your clinic’s latest saved records at download time.</span></div>
    {selected && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}><section className="record-modal report-config-modal" role="dialog" aria-modal="true" aria-labelledby="report-config-title">
      <div className="modal-header"><div><div className="eyebrow">CONFIGURE & EXPORT</div><h2 id="report-config-title">{selected.title}</h2></div><button className="icon-button" onClick={() => setSelected(null)} aria-label="Close"><X size={19} /></button></div>
      <div className="modal-fields report-config-fields">
        <label className="field-control full-width">Report type<select value={reportType} onChange={(event) => { setReportType(event.target.value); setFormError(''); setPrintData(null); }}>{
          reportOptions.map(([value, label]) => <option value={value} key={value}>{label}</option>)
        }</select></label>
        {selected.id === 'expenses' && <label className="field-control full-width">Category filter<select value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All categories</option>{configs.expenses.fields.find(([key]) => key === 'category')[4].map((item) => <option key={item}>{item}</option>)}</select></label>}
        {reportType === 'patient-visits' && <label className="field-control full-width">Patient name (optional)<input value={patientName} onChange={(event) => setPatientName(event.target.value)} placeholder="Filter visit history by patient" /></label>}
        {supportsDateRange && <><div className="full-width"><span className="report-field-label">Quick presets</span><div className="report-presets"><button type="button" onClick={() => setPreset('today')}>Today</button><button type="button" onClick={() => setPreset('week')}>This Week</button><button type="button" onClick={() => setPreset('month')}>This Month</button><button type="button" onClick={() => setPreset('year')}>This Year</button></div></div>
          <label className="field-control">From Date<input type="date" value={startDate} onChange={(event) => { setStartDate(event.target.value); setFormError(''); }} /></label>
          <label className="field-control">To Date<input type="date" value={endDate} onChange={(event) => { setEndDate(event.target.value); setFormError(''); }} /></label></>}
        {formError && <div className="form-error full-width" role="alert">{formError}</div>}
      </div>
      <div className="modal-footer"><button className="secondary-button" onClick={() => setSelected(null)}>Cancel</button><button className="secondary-button report-print-button" disabled={!!busy} onClick={printReport}><Printer size={15} />Print Summary</button><button className="primary-button" disabled={!!busy} onClick={() => { if (validateRange()) onDownload(reportType, params); }}>{busy === reportType ? <span className="mini-spinner" /> : <ArrowDownToLine size={15} />}Export Excel (.xlsx)</button></div>
    </section></div>}
    {printData && <div className="report-print-sheet"><h1>{selected?.title || 'Clinic report'}</h1><p>{reportType.replaceAll('-', ' ')} · {printData.period || 'All available records'}</p><table><thead><tr>{(printData.rows[0] ? Object.keys(printData.rows[0]) : ['Result']).map((column) => <th key={column}>{column}</th>)}</tr></thead><tbody>{printData.rows.length ? printData.rows.map((row, index) => <tr key={index}>{Object.values(row).map((value, cellIndex) => <td key={cellIndex}>{value ?? ''}</td>)}</tr>) : <tr><td>No records for this report period</td></tr>}</tbody></table></div>}
  </div>;
}

function RecordDialog({ dialog, user, onClose, onSaved, onError }) {
  const config = configs[dialog.type];
  const canViewPatients = hasPermission(user.permissions, 'patients');
  const staffPermissionOptions = permissionsList.filter(([permission]) => user.enabledModules?.includes(permission));
  const [values, setValues] = useState(() => {
    if (dialog.mode === 'stock-in') return { quantity: '', purchasePrice: '', batchNumber: '', expiryDate: '' };
    const initial = {};
    for (const [key] of config.fields) {
      let value = dialog.row?.[key] ?? '';
      if (Array.isArray(value) && key !== 'scheduleSlots') value = value.join(', ');
      if (key === 'date' && value) value = new Date(value).toISOString().slice(0, 10);
      if (key === 'startsAt' && value) value = new Date(value).toISOString().slice(0, 16);
      initial[key] = value;
    }
    if (dialog.type === 'team') {
      initial.permissions = Array.isArray(dialog.row?.permissions)
        ? dialog.row.permissions.filter((permission) => user.enabledModules?.includes(permission))
        : staffPermissionOptions.filter(([key]) => dialog.row?.permissions?.[key] ?? ['patients', 'appointments'].includes(key)).map(([key]) => key);
    }
    if (dialog.type === 'doctors') {
      initial.isActive = dialog.row?.isActive ?? true;
      initial.scheduleSlots = dialog.row?.scheduleSlots || [];
    }
    if (dialog.type === 'appointments') {
      initial.paymentStatus = dialog.row?.paymentStatus || 'Unpaid';
      initial.visitType = dialog.row?.visitType || 'OPD';
    }
    return initial;
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [patients, setPatients] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [patientType, setPatientType] = useState(canViewPatients ? 'registered' : 'new');
  const [patientSearch, setPatientSearch] = useState('');
  const clinicNow = pakistanDateAndTime();
  const [slotMode, setSlotMode] = useState('queue');
  const [scheduleDay, setScheduleDay] = useState(clinicNow.weekday);
  const [scheduleTime, setScheduleTime] = useState('09:00');
  const scheduledDate = scheduledClinicDate(scheduleDay, scheduleTime);
  const phoneDigits = digitsOnly(values.patientPhone || '', 11);
  const matchingPhonePatients = dialog.type === 'appointments' && patientType === 'new' && phoneDigits.length === 11
    ? patients.filter((patient) => digitsOnly(patient.phone || '', 11) === phoneDigits)
    : [];
  useEffect(() => {
    if (dialog.type !== 'appointments') return;
    const patientRequest = canViewPatients ? api.get('/patients') : Promise.resolve({ data: [] });
    Promise.all([patientRequest, api.get('/appointments/doctors')])
      .then(([patientResult, doctorResult]) => { setPatients(patientResult.data); setDoctors(doctorResult.data); })
      .catch((e) => setFormError(e.response?.data?.message || 'Could not load patient and doctor choices'));
  }, [dialog.type, canViewPatients]);

  const setField = (key, value) => {
    setValues((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };
  async function submit(event) {
    event.preventDefault();
    const errors = validateRecordValues(dialog.mode === 'stock-in' ? 'stock-in' : dialog.type, values, dialog.mode);
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      setFormError('Please correct the highlighted fields.');
      return;
    }
    setSaving(true); setFormError('');
    try {
      if (dialog.mode === 'stock-in') {
        await api.post(`/stock/${dialog.row._id}/stock-in`, values);
      } else {
        const body = { ...values };
        if (dialog.type === 'appointments') {
          if (patientType === 'registered') body.patientId = values.patientId;
          else delete body.patientId;
          for (const key of ['relationName', 'patientAge', 'patientAgeMonths', 'patientGender', 'patientCnic', 'patientAddress']) {
            if (body[key] === '') delete body[key];
          }
          delete body.visitNumber;
          body.slotMode = slotMode;
          if (body.visitType === 'Emergency') body.slotMode = 'queue';
          if (body.visitType === 'OPD' && slotMode === 'scheduled') {
            if (!scheduledDate) {
              setFormError('Choose a valid clinic day and time.');
              setSaving(false);
              return;
            }
            body.startsAt = new Date(`${scheduledDate}T${scheduleTime}:00+05:00`).toISOString();
            body.autoAdjustSlot = true;
          } else {
            delete body.startsAt;
            delete body.autoAdjustSlot;
          }
        }
        for (const key of ['allergies', 'conditions']) if (typeof body[key] === 'string') body[key] = body[key].split(',').map((item) => item.trim()).filter(Boolean);
        if (dialog.type === 'expenses' && values.receipt instanceof File) {
          const form = new FormData();
          for (const [key, value] of Object.entries(body)) if (key !== 'receipt' && value !== '') form.append(key, value);
          form.append('receipt', values.receipt);
          await api.post(config.endpoint, form, { headers: { 'Content-Type': 'multipart/form-data' } });
        } else if (dialog.mode === 'edit') {
          await api.patch(`${config.endpoint}/${dialog.row._id}`, body);
        } else await api.post(config.endpoint, body);
      }
      onSaved();
    } catch (requestError) {
      const message = requestError.response?.data?.message || 'Unable to save this record';
      setFieldErrors(requestError.response?.data?.fieldErrors || {});
      setFormError(message);
      onError('');
    } finally { setSaving(false); }
  }
  const title = dialog.mode === 'stock-in' ? `Stock in · ${dialog.row.name}` : dialog.type === 'team' && dialog.mode === 'edit' ? 'Edit team member' : dialog.mode === 'edit' ? `Edit ${config.title.toLowerCase().replace(/s$/, '')}` : config.add;
  const fields = dialog.mode === 'stock-in'
    ? [['quantity', 'Quantity received', 'number', true], ['purchasePrice', 'Purchase price per unit (Rs.)', 'number'], ['batchNumber', 'Batch number', 'text'], ['expiryDate', 'Expiry date', 'date']]
    : config.fields.filter(([key]) => {
      if (dialog.mode === 'edit' && key === 'receipt') return false;
      if (dialog.mode === 'edit' && key === 'password') return false;
      if (dialog.type === 'appointments' && key === 'patientId' && !canViewPatients) return false;
      return true;
    }).map(([key, label, type, required, options]) => [
      key, label, type,
      key === 'password' && dialog.mode === 'create' || key === 'patientName' && dialog.type === 'appointments' && !canViewPatients ? true : required,
      key === 'staffTitle' && dialog.type === 'team' ? user.allowedStaffRoles || [] : options,
    ]);

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="record-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-header"><div><div className="eyebrow">{dialog.mode === 'edit' ? 'UPDATE RECORD' : 'CLINIC OPERATIONS'}</div><h2 id="modal-title">{title}</h2></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={19} /></button></div>
    <form onSubmit={submit}><div className="modal-fields">{dialog.type === 'appointments' && <>
      <label className="field-control"><span>Visit type</span><select required value={values.visitType || ''} onChange={(event) => setField('visitType', event.target.value)}><option value="">Select…</option><option value="OPD">OPD</option><option value="Emergency">Emergency</option></select></label>
      {canViewPatients && <div className="full-width patient-type-toggle" role="tablist" aria-label="Patient type"><button type="button" role="tab" aria-selected={patientType === 'registered'} className={patientType === 'registered' ? 'active' : ''} onClick={() => { setPatientType('registered'); setValues((current) => ({ ...current, patientId: '' })); }}>Registered Patient</button><button type="button" role="tab" aria-selected={patientType === 'new'} className={patientType === 'new' ? 'active' : ''} onClick={() => { setPatientType('new'); setValues((current) => ({ ...current, patientId: '', patientName: '', relationName: '', patientAge: '', patientAgeMonths: '', patientGender: '', patientCnic: '', patientPhone: '', patientAddress: '' })); }}>New Patient</button></div>}
      {patientType === 'registered' && canViewPatients && <div className="field-control full-width"><label htmlFor="appointment-patient-search">Search registered patients</label><input id="appointment-patient-search" type="search" value={patientSearch} onChange={(event) => setPatientSearch(event.target.value)} placeholder="Search by name, phone, or patient ID" /><select aria-label="Registered patient" required value={values.patientId || ''} onChange={(event) => {
        const patient = patients.find((item) => item._id === event.target.value);
        setValues((current) => ({
          ...current,
          patientId: event.target.value,
          patientName: patient?.name || '',
          relationName: patient?.relationName || '',
          patientAge: patient?.age ?? '',
          patientAgeMonths: patient?.ageMonths ?? '',
          patientGender: patient?.gender || '',
          patientCnic: patient?.cnic || '',
          patientPhone: patient?.phone || '',
          patientAddress: patient?.address || '',
        }));
      }}><option value="">Select a patient</option>{patients.filter((patient) => `${patient.name} ${patient.patientId} ${patient.phone}`.toLowerCase().includes(patientSearch.toLowerCase())).map((patient) => <option key={patient._id} value={patient._id}>{patient.name} · {patient.patientId}</option>)}</select></div>}
      {values.patientId && <div className="field-control full-width"><span>Patient record</span><input readOnly value={patients.find((patient) => patient._id === values.patientId)?.patientId || 'Registered patient'} /></div>}
      {values.visitNumber && <div className="field-control full-width"><span>Visit #</span><input readOnly value={values.visitNumber} /></div>}
      {values.visitType !== 'Emergency' && <fieldset className="schedule-checklist full-width"><legend>Appointment timing</legend><div className="patient-type-toggle" role="group" aria-label="Appointment timing"><button type="button" className={slotMode === 'queue' ? 'active' : ''} onClick={() => setSlotMode('queue')}>Next OPD queue slot</button><button type="button" className={slotMode === 'scheduled' ? 'active' : ''} onClick={() => setSlotMode('scheduled')}>Schedule by day &amp; time</button></div>{slotMode === 'queue' ? <p className="schedule-help">The next available OPD slot is assigned automatically in 30-minute increments.</p> : <div className="schedule-row"><label>Day<select value={scheduleDay} onChange={(event) => setScheduleDay(event.target.value)}>{weekdays.map((day) => <option key={day}>{day}</option>)}</select></label><label>Time<input type="time" required value={scheduleTime} onChange={(event) => setScheduleTime(event.target.value)} /></label><span>Date: <b>{scheduledDate ? new Date(`${scheduledDate}T12:00:00+05:00`).toLocaleDateString('en-PK', { timeZone: 'Asia/Karachi', dateStyle: 'medium' }) : 'Choose a day and time'}</b></span></div>}</fieldset>}
      {values.visitType === 'Emergency' && <div className="full-width schedule-help">Emergency visits are added immediately using the current time, without waiting behind OPD slots.</div>}
    </>}{fields.map(([key, label, type, required, options]) => {
      if (dialog.type === 'appointments' && patientType === 'registered'
        && ['patientName', 'patientPhone'].includes(key)) return null;
      if (type === 'file') return <label className="field-control full-width" key={key}>{label}<input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(e) => setField(key, e.target.files?.[0] || null)} />{values[key]?.name && <small>{values[key].name}</small>}</label>;
      if (type === 'patientSelect') return null;
      if (type === 'autoVisitNumber') return <label className="field-control" key={key}>{label}<input readOnly value="Assigned automatically" /></label>;
      if (type === 'doctorSelect') return <label className="field-control" key={key}>{label}<select required aria-invalid={Boolean(fieldErrors[key])} value={values[key] || ''} onChange={(e) => {
        const selected = doctors.find((doctor) => doctor._id === e.target.value);
        setValues((current) => ({ ...current, doctorId: e.target.value, consultationFee: selected ? String(selected.consultationFee) : '' }));
        setFieldErrors((current) => { const next = { ...current }; delete next.doctorId; return next; });
      }}><option value="">Select doctor</option>{doctors.map((doctor) => <option key={doctor._id} value={doctor._id}>{doctorLabel(doctor.name)} · {doctor.specialization} · {cash(doctor.consultationFee)}</option>)}</select>{fieldErrors[key] && <small className="field-error">{fieldErrors[key]}</small>}</label>;
      if (type === 'doctorStatus') return <label className="field-control" key={key}>{label}<select value={String(values[key])} onChange={(event) => setField(key, event.target.value === 'true')}><option value="true">Active</option><option value="false">Inactive</option></select></label>;
      if (type === 'select') return <label className="field-control" key={key}>{label}<select required={required} aria-invalid={Boolean(fieldErrors[key])} value={values[key] || ''} onChange={(e) => setField(key, e.target.value)}><option value="">Select…</option>{options.map((option) => <option key={option}>{option}</option>)}</select>{fieldErrors[key] && <small className="field-error">{fieldErrors[key]}</small>}</label>;
      if (type === 'permissions') return <fieldset className="permission-checklist full-width" key={key}><legend>{label}</legend><div className="permission-options">{staffPermissionOptions.map(([permission, title]) => <label key={permission}><input type="checkbox" checked={values.permissions?.includes(permission) === true} onChange={(event) => {
        const permissions = new Set(values.permissions || []);
        if (event.target.checked) permissions.add(permission);
        else permissions.delete(permission);
        setField('permissions', [...permissions]);
      }} /><span><b>{title}</b><small>Allow access to {title.toLowerCase()} module</small></span></label>)}</div><small>Team access management is reserved for Clinic Admins.</small></fieldset>;
      if (type === 'scheduleSlots') return <fieldset className="schedule-checklist full-width" key={key}><legend>{label}</legend>{['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day) => {
        const slot = values.scheduleSlots?.find((item) => item.day === day);
        return <div className="schedule-row" key={day}><label><input type="checkbox" checked={!!slot} onChange={(event) => setField('scheduleSlots', event.target.checked ? [...(values.scheduleSlots || []), { day, start: '09:00', end: '17:00' }] : values.scheduleSlots.filter((item) => item.day !== day))} /><span>{day}</span></label>{slot && <><input aria-label={`${day} start`} type="time" value={slot.start} onChange={(event) => setField('scheduleSlots', values.scheduleSlots.map((item) => item.day === day ? { ...item, start: event.target.value } : item))} /><span>to</span><input aria-label={`${day} end`} type="time" value={slot.end} onChange={(event) => setField('scheduleSlots', values.scheduleSlots.map((item) => item.day === day ? { ...item, end: event.target.value } : item))} /></>}</div>;
      })}{fieldErrors[key] && <small className="field-error">{fieldErrors[key]}</small>}</fieldset>;
      if (type === 'textarea') return <label className="field-control full-width" key={key}>{label}<textarea rows="3" aria-invalid={Boolean(fieldErrors[key])} value={values[key] || ''} onChange={(e) => setField(key, e.target.value)} />{fieldErrors[key] && <small className="field-error">{fieldErrors[key]}</small>}</label>;
      const isPersonField = ['name', 'patientName', 'relationName'].includes(key);
      const isPhoneField = ['phone', 'patientPhone'].includes(key);
      const isCnicField = ['cnic', 'patientCnic'].includes(key);
      const inputValue = isPhoneField ? digitsOnly(values[key], 11) : isCnicField ? formatCnicInput(values[key]) : values[key] ?? '';
      return <label className={`field-control ${['address', 'patientAddress', 'medicalHistory', 'notes'].includes(key) ? 'full-width' : ''}`} key={key}>{label}<input type={type} required={required} aria-invalid={Boolean(fieldErrors[key])} min={type === 'number' ? 0 : undefined} max={['age', 'patientAge'].includes(key) ? 130 : ['ageMonths', 'patientAgeMonths'].includes(key) ? 11 : undefined} maxLength={isPhoneField ? 11 : isCnicField ? 15 : isPersonField ? 120 : undefined} inputMode={isPhoneField || isCnicField ? 'numeric' : undefined} pattern={isPhoneField ? '03\\d{9}' : undefined} minLength={type === 'password' ? 8 : undefined} step={type === 'number' ? ['age', 'ageMonths', 'patientAge', 'patientAgeMonths'].includes(key) ? 1 : ['quantity', 'minLevel'].includes(key) ? 1 : 'any' : undefined} placeholder={isPhoneField ? '03001234567' : isCnicField ? '35202-1234567-1' : undefined} value={inputValue} onChange={(e) => setField(key, isPersonField ? filterPersonNameInput(e.target.value) : isPhoneField ? digitsOnly(e.target.value, 11) : isCnicField ? formatCnicInput(e.target.value) : e.target.value)} />{fieldErrors[key] && <small className="field-error">{fieldErrors[key]}</small>}</label>;
    })}</div>{matchingPhonePatients.length > 0 && <div className="duplicate-patient-warning full-width" role="status"><b>Possible duplicate phone number</b><span>{matchingPhonePatients.map((patient) => `${patient.name} · ${patient.patientId}`).join(' / ')}</span><button type="button" className="text-button" onClick={() => {
      const patient = matchingPhonePatients[0];
      setPatientType('registered');
      setPatientSearch(patient.phone || patient.patientId);
      setValues((current) => ({ ...current, patientId: patient._id, patientName: patient.name, patientPhone: patient.phone }));
    }}>Use existing patient</button></div>}{formError && <div className="form-error" role="alert">{formError}</div>}<div className="modal-footer"><button className="secondary-button" type="button" onClick={onClose}>Cancel</button><button className="primary-button" disabled={saving}>{saving ? 'Saving…' : dialog.mode === 'edit' ? 'Save changes' : dialog.mode === 'stock-in' ? 'Confirm stock-in' : 'Save record'}<ArrowRight size={15} /></button></div></form></section></div>;
}
