import {
  BadgeDollarSign,
  Building2,
  CalendarDays,
  ClipboardCheck,
  CreditCard,
  FileBarChart2,
  LayoutDashboard,
  Package,
  Settings,
  ShieldCheck,
  Stethoscope,
  Users,
} from 'lucide-react';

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

export { navigation, pathForPage, pageForPath };
