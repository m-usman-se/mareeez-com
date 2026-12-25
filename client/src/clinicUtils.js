import { hasPermission } from './formatters.js';
import api from './api.js';
import { whatsappUrl } from './phone.js';
import { navigation } from './navigation.js';

const stockChoiceLabel = (item) => {
  const batch = [...(item.batches || [])]
    .filter((entry) => entry.quantity > 0)
    .sort(
      (left, right) =>
        (left.expiryDate ? new Date(left.expiryDate).getTime() : Infinity) -
        (right.expiryDate ? new Date(right.expiryDate).getTime() : Infinity),
    )[0];
  const details = [
    batch?.batchNumber ? `Batch ${batch.batchNumber}` : '',
    batch?.expiryDate ? `Exp ${new Date(batch.expiryDate).toLocaleDateString()}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return `${item.name} — ${item.quantity} ${item.unit} available${details ? ` · ${details}` : ''}`;
};

const resolveMediaUrl = (value) =>
  value
    ? /^https?:\/\//i.test(value)
      ? value
      : `${api.defaults.baseURL.replace(/\/api\/?$/, '')}${value}`
    : '';

const localDateString = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function pakistanDateAndTime(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'long',
    hourCycle: 'h23',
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

const doctorLabel = (name) => (/^dr\.?\s/i.test(name || '') ? name : `Dr. ${name || ''}`);

const openWhatsApp = (phone, message) => {
  const url = whatsappUrl(phone, message);
  if (!url) return false;
  window.open(url, '_blank', 'noopener,noreferrer');
  return true;
};

const roleLabel = (role) =>
  ({
    super_admin: 'Super Admin',
    clinic_admin: 'Clinic Admin',
    staff: 'Staff',
  })[role] || 'Staff';

const landingPageForUser = (user) =>
  user.role === 'super_admin'
    ? 'super-admin'
    : navigation.find((item) => item.id !== 'super-admin' && hasPermission(user.permissions, item.permission))
        ?.id || 'dashboard';

export {
  stockChoiceLabel,
  resolveMediaUrl,
  localDateString,
  weekdays,
  pakistanDateAndTime,
  scheduledClinicDate,
  clinicToday,
  doctorLabel,
  openWhatsApp,
  roleLabel,
  landingPageForUser,
};
