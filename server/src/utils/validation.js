export const allowedGenders = ['Female', 'Male', 'Other'];

const emailPattern = /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+$/i;
const personNamePattern = /^(?=.*[A-Za-z])[A-Za-z .-]+$/;
const numericPattern = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

export function normalizePersonName(value) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

export function normalizeRelationName(value) {
  if (typeof value !== 'string') return '';
  return normalizePersonName(value.replace(/^(?:S\/O|W\/O|D\/O)\s*/i, ''));
}

export function ageSexError(value, { optional = true } = {}) {
  if (typeof value !== 'string') return optional ? '' : 'Enter a valid age and sex.';
  const text = value.trim();
  if (!text && optional) return '';
  const match = /^(\d{1,3})\s*Y(?:\s+(\d{1,2})\s*M)?(?:\s*\/\s*(M|F|O))?$/i.exec(text);
  if (!match || Number(match[1]) > 130 || (match[2] !== undefined && Number(match[2]) > 11)) {
    return 'Use age from 0 to 130 years, optional months from 0 to 11, and optional sex M/F/O (for example 34Y / M).';
  }
  return '';
}

export function relationNameError(value) {
  return personNameError(normalizeRelationName(value), { required: false });
}

export function personNameError(value, { required = true, maxLength = 120 } = {}) {
  if (typeof value !== 'string') return required ? 'Enter a valid name.' : '';
  const name = normalizePersonName(value);
  if (!name) return required ? 'Name is required.' : '';
  if (name.length < 2) return 'Name must contain at least 2 characters.';
  if (name.length > maxLength) return `Name must be ${maxLength} characters or fewer.`;
  if (!personNamePattern.test(name)) return 'Use letters, spaces, dots, and hyphens only.';
  return '';
}

export function normalizePakistaniPhone(value) {
  if (typeof value !== 'string') return null;
  const phone = value.replace(/[\s-]/g, '');
  return /^03\d{9}$/.test(phone) ? phone : null;
}

export function normalizePakistaniCnic(value) {
  if (typeof value !== 'string') return null;
  if (!/^(?:\d{13}|\d{5}-\d{7}-\d)$/.test(value)) return null;
  const cnic = value.replace(/-/g, '');
  return cnic;
}

export function emailError(value) {
  if (typeof value !== 'string') return 'Enter a valid email address.';
  const email = value.trim();
  if (!email || email.length > 254 || email.split('@')[0]?.length > 64
    || email.includes('..') || !emailPattern.test(email)) {
    return 'Enter a valid email address.';
  }
  return '';
}

export function passwordError(value) {
  if (typeof value !== 'string' || !value.trim()) return 'Password cannot be blank.';
  return value.length < 8 ? 'Password must be at least 8 characters.' : '';
}

export function numberError(value, { min = 0, max = Number.POSITIVE_INFINITY, integer = false, required = true } = {}) {
  if ((value === undefined || value === null || value === '') && !required) return '';
  if (typeof value === 'boolean' || value === '' || value === undefined || value === null) return 'Enter a number.';
  if (typeof value === 'string' && !numericPattern.test(value.trim())) return 'Enter a valid number.';
  const number = Number(value);
  if (!Number.isFinite(number)) return 'Enter a valid number.';
  if (integer && !Number.isSafeInteger(number)) return 'Enter a whole number within the supported range.';
  if (number < min || number > max) {
    return `Enter a number from ${min} to ${Number.isFinite(max) ? max : 'above'}.`;
  }
  return '';
}

export function dateError(value, { required = true } = {}) {
  if ((value === undefined || value === null || value === '') && !required) return '';
  if (typeof value !== 'string' && !(value instanceof Date)) return 'Enter a valid date.';
  if (value === '') return 'Enter a valid date.';
  if (value instanceof Date && Number.isNaN(value.getTime())) return 'Enter a valid date.';
  const text = value instanceof Date ? value.toISOString() : value;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const [year, month, day] = text.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) {
      return 'Enter a valid date.';
    }
    return '';
  }
  return Number.isNaN(new Date(text).getTime()) ? 'Enter a valid date.' : '';
}

export function validateVitals(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { fieldErrors: { vitals: 'Enter valid vital signs.' }, values: null };
  }
  const fieldErrors = {};
  const values = {};
  const bp = input.bloodPressure;
  if (bp !== undefined && bp !== '') {
    const match = typeof bp === 'string' ? /^(\d{2,3})\s*\/\s*(\d{2,3})$/.exec(bp.trim()) : null;
    const systolic = match ? Number(match[1]) : NaN;
    const diastolic = match ? Number(match[2]) : NaN;
    if (!match || systolic < 50 || systolic > 250 || diastolic < 30 || diastolic > 150 || systolic <= diastolic) {
      fieldErrors.bloodPressure = 'Use systolic/diastolic mmHg (for example 120/80) within realistic bounds.';
    } else values.bloodPressure = `${systolic}/${diastolic}`;
  }
  const bounds = {
    temperatureF: { min: 90, max: 110, label: 'Temperature must be from 90 to 110 °F.' },
    pulse: { min: 30, max: 250, label: 'Pulse must be from 30 to 250 bpm.' },
    weightKg: { min: 0.5, max: 300, label: 'Weight must be from 0.5 to 300 kg.' },
  };
  for (const [field, { min, max, label }] of Object.entries(bounds)) {
    if (input[field] === undefined || input[field] === '') continue;
    const message = numberError(input[field], { min, max });
    if (message) fieldErrors[field] = label;
    else values[field] = Number(input[field]);
  }
  if (input.bloodSugar !== undefined && input.bloodSugar !== '') {
    const message = numberError(input.bloodSugar, { min: 20, max: 800 });
    if (message) fieldErrors.bloodSugar = 'Blood sugar must be from 20 to 800 mg/dL.';
    else values.bloodSugar = String(Number(input.bloodSugar));
  }
  return { fieldErrors, values: Object.keys(fieldErrors).length ? null : values };
}

export function validateMedicineRows(medicines, timings = ['After Meal', 'Before Meal']) {
  if (!Array.isArray(medicines) || medicines.length < 1 || medicines.length > 50) {
    return { medicines: 'Add between 1 and 50 medicine rows.' };
  }
  const errors = {};
  medicines.forEach((medicine, index) => {
    if (!medicine || typeof medicine !== 'object'
      || typeof medicine.name !== 'string' || !medicine.name.trim()
      || typeof medicine.dosage !== 'string' || !medicine.dosage.trim()
      || typeof medicine.duration !== 'string' || !medicine.duration.trim()
      || !timings.includes(medicine.timing)) {
      errors[`medicines.${index}`] = 'Medicine name, dosage, meal timing, and duration are required.';
    }
  });
  return errors;
}

export function sendValidationError(res, fieldErrors, message = 'Please correct the highlighted fields.') {
  return res.status(400).json({ message, fieldErrors });
}
