const personNamePattern = /^(?=.*[A-Za-z])[A-Za-z .-]+$/;
const emailPattern = /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+$/i;
const numericPattern = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

export function filterPersonNameInput(value) {
  return String(value ?? '').replace(/[^A-Za-z .-]/g, '').replace(/\s{2,}/g, ' ');
}

export function digitsOnly(value, maxLength = 11) {
  return String(value ?? '').replace(/\D/g, '').slice(0, maxLength);
}

export function formatCnicInput(value) {
  const digits = digitsOnly(value, 13);
  if (digits.length <= 5) return digits;
  if (digits.length <= 12) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
}

export function ageSexError(value, optional = true) {
  if (typeof value !== 'string') return optional ? '' : 'Enter a valid age and sex.';
  const text = value.trim();
  if (!text && optional) return '';
  const match = /^(\d{1,3})\s*Y(?:\s+(\d{1,2})\s*M)?(?:\s*\/\s*(M|F|O))?$/i.exec(text);
  if (!match || Number(match[1]) > 130 || (match[2] !== undefined && Number(match[2]) > 11)) {
    return 'Use age from 0 to 130 years, optional months from 0 to 11, and optional sex M/F/O (for example 34Y / M).';
  }
  return '';
}

function normalizeName(value) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

function validName(value, optional = false) {
  const name = normalizeName(value);
  return (!name && optional) || (name.length >= 2 && personNamePattern.test(name));
}

function validPhone(value, optional = false) {
  const phone = String(value ?? '').replace(/[\s-]/g, '');
  return (!phone && optional) || /^03\d{9}$/.test(phone);
}

function validCnic(value, optional = false) {
  const cnic = String(value ?? '');
  return (!cnic && optional) || /^(?:\d{13}|\d{5}-\d{7}-\d)$/.test(cnic);
}

function validDate(value, optional = false) {
  if (!value && optional) return true;
  if (typeof value !== 'string') return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    return parsed.getUTCFullYear() === year && parsed.getUTCMonth() + 1 === month && parsed.getUTCDate() === day;
  }
  return !Number.isNaN(new Date(value).getTime());
}

function finiteNumber(value, { min = 0, max = Number.POSITIVE_INFINITY, integer = false } = {}) {
  if (value === '' || value === undefined || value === null || typeof value === 'boolean') return false;
  if (typeof value === 'string' && !numericPattern.test(value.trim())) return false;
  const number = Number(value);
  return Number.isFinite(number) && number >= min && number <= max && (!integer || Number.isSafeInteger(number));
}

export function isValidDateValue(value, optional = false) {
  return validDate(value, optional);
}

export function isNonNegativeNumber(value, integer = false) {
  return finiteNumber(value, { min: 0, integer });
}

function validEmail(value) {
  const email = String(value ?? '').trim();
  return email.length <= 254 && email.split('@')[0]?.length <= 64 && !email.includes('..') && emailPattern.test(email);
}

export function validateCredentialValues(values, { requirePassword = true } = {}) {
  const errors = {};
  if (!validEmail(values.email)) errors.email = 'Enter a valid email address.';
  if (requirePassword && (typeof values.password !== 'string' || !values.password.trim() || values.password.length < 8)) {
    errors.password = 'Password must be non-blank and at least 8 characters.';
  }
  if (values.newPassword !== undefined && values.newPassword !== ''
    && (typeof values.newPassword !== 'string' || !values.newPassword.trim() || values.newPassword.length < 8)) {
    errors.newPassword = 'Password must be non-blank and at least 8 characters.';
  }
  return errors;
}

export function validateProfileValues(values, changingPassword = false) {
  const errors = {};
  if (!validName(values.name)) errors.name = 'Use at least 2 letters; only letters, spaces, dots, and hyphens are allowed.';
  if (changingPassword) {
    if (!String(values.currentPassword || '').trim()) errors.currentPassword = 'Enter your current password.';
    if (!String(values.newPassword || '').trim() || String(values.newPassword).length < 8) {
      errors.newPassword = 'New password must be non-blank and at least 8 characters.';
    }
  }
  return errors;
}

export function validateBrandingValues(values, logo) {
  const errors = {};
  if (typeof values.displayName !== 'string' || !values.displayName.trim() || values.displayName.length > 120) {
    errors.displayName = 'Enter a clinic display name no longer than 120 characters.';
  }
  if (values.phone && !validPhone(values.phone)) errors.phone = 'Enter an 11-digit Pakistani mobile number starting with 03.';
  for (const [field, max] of Object.entries({ tagline: 200, specialties: 300, address: 300, footerNote: 300 })) {
    if (values[field] !== undefined && (typeof values[field] !== 'string' || values[field].length > max)) {
      errors[field] = `This field must be ${max} characters or fewer.`;
    }
  }
  if (logo && (
    logo.size > 5 * 1024 * 1024
    || !['image/png', 'image/jpeg', 'image/webp'].includes(logo.type)
    || !/\.(?:png|jpe?g|webp)$/i.test(logo.name || '')
  )) errors.logo = 'Choose a PNG, JPEG, or WebP logo no larger than 5 MB.';
  return errors;
}

export function validateClinicProvision(values, creating = true) {
  const errors = {};
  if (creating) {
    if (typeof values.name !== 'string' || !values.name.trim() || values.name.length > 120) errors.name = 'Enter a clinic name no longer than 120 characters.';
    if (!validEmail(values.email)) errors.email = 'Enter a valid clinic email address.';
    if (!validName(values.adminName)) errors.adminName = 'Enter a valid admin name.';
    if (!validEmail(values.adminEmail)) errors.adminEmail = 'Enter a valid admin email address.';
    if (typeof values.adminPassword !== 'string' || !values.adminPassword.trim() || values.adminPassword.length < 8) {
      errors.adminPassword = 'Password must be non-blank and at least 8 characters.';
    }
  }
  if (values.phone && !validPhone(values.phone)) errors.phone = 'Enter an 11-digit Pakistani mobile number starting with 03.';
  if (values.renewalContact && !validPhone(values.renewalContact)) errors.renewalContact = 'Enter an 11-digit Pakistani mobile number starting with 03.';
  if (!finiteNumber(values.maxDoctors, { min: 0, integer: true })) errors.maxDoctors = 'Enter a non-negative whole number.';
  if (!finiteNumber(values.maxStaff, { min: 0, integer: true })) errors.maxStaff = 'Enter a non-negative whole number.';
  if (!finiteNumber(values.monthlyFeePkr, { min: 0 })) errors.monthlyFeePkr = 'Enter a non-negative subscription fee.';
  if (!validDate(values.subscriptionExpiresAt, true)) errors.subscriptionExpiresAt = 'Enter a valid subscription expiry date.';
  return errors;
}

export function validateRecordValues(type, values, mode = 'create') {
  const errors = {};
  const add = (field, message) => { if (message) errors[field] = message; };
  const personFields = {
    patients: ['name', 'relationName'],
    appointments: ['patientName', 'relationName'],
    doctors: ['name'],
    team: ['name'],
    income: ['patientName'],
  }[type] || [];
  for (const field of personFields) {
    const required = field === 'name' || (field === 'patientName' && type === 'appointments');
    if (!validName(values[field], !required)) add(field, required ? 'Use a name with at least 2 letters; only letters, spaces, dots, and hyphens are allowed.' : 'Use letters, spaces, dots, and hyphens only.');
  }

  if (['patients', 'appointments'].includes(type)) {
    const phoneField = type === 'patients' ? 'phone' : 'patientPhone';
    const cnicField = type === 'patients' ? 'cnic' : 'patientCnic';
    add(phoneField, validPhone(values[phoneField]) ? '' : 'Enter an 11-digit Pakistani mobile number starting with 03.');
    add(cnicField, validCnic(values[cnicField], true) ? '' : 'Enter exactly 13 CNIC digits.');
    const ageField = type === 'patients' ? 'age' : 'patientAge';
    if (values[ageField] !== '' && values[ageField] !== undefined
      && !finiteNumber(values[ageField], { min: 0, max: 130, integer: true })) {
      add(ageField, 'Age must be a whole number from 0 to 130.');
    }
    const genderField = type === 'patients' ? 'gender' : 'patientGender';
    if (values[genderField] && !['Female', 'Male', 'Other'].includes(values[genderField])) {
      add(genderField, 'Choose Female, Male, or Other.');
    }
    const monthsField = type === 'patients' ? 'ageMonths' : 'patientAgeMonths';
    if (values[monthsField] !== '' && values[monthsField] !== undefined
      && !finiteNumber(values[monthsField], { min: 0, max: 11, integer: true })) {
      add(monthsField, 'Additional months must be a whole number from 0 to 11.');
    }
  }

  if (type === 'doctors') {
    add('phone', validPhone(values.phone) ? '' : 'Enter an 11-digit Pakistani mobile number starting with 03.');
    if (!finiteNumber(values.consultationFee)) add('consultationFee', 'Fee must be a non-negative number.');
  }
  if (type === 'team') {
    add('email', validEmail(values.email) ? '' : 'Enter a valid email address.');
    if ((mode === 'create' || values.password) && (typeof values.password !== 'string' || !values.password.trim() || values.password.length < 8)) {
      add('password', 'Password must be non-blank and at least 8 characters.');
    }
  }
  if (['expenses', 'income'].includes(type)) {
    if (!finiteNumber(values.amount)) add('amount', 'Amount must be a non-negative number.');
    if (!validDate(values.date)) add('date', 'Enter a valid date.');
  }
  if (type === 'stock') {
    for (const field of ['quantity', 'minLevel']) {
      if (values[field] !== '' && !finiteNumber(values[field], { integer: true })) add(field, 'Quantity must be a non-negative whole number.');
    }
    if (values.purchasePrice !== '' && !finiteNumber(values.purchasePrice)) add('purchasePrice', 'Price must be a non-negative number.');
    if (!validDate(values.expiryDate, true)) add('expiryDate', 'Enter a valid expiry date.');
  }
  if (type === 'stock-in') {
    if (!finiteNumber(values.quantity, { min: 1, integer: true })) add('quantity', 'Received quantity must be a positive whole number.');
    if (values.purchasePrice !== '' && values.purchasePrice !== undefined && !finiteNumber(values.purchasePrice)) {
      add('purchasePrice', 'Price must be a non-negative number.');
    }
  }
  if (type === 'doctors' && Array.isArray(values.scheduleSlots)) {
    const days = new Set();
    for (const slot of values.scheduleSlots) {
      if (!slot || days.has(slot.day) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(slot.start)
        || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(slot.end) || slot.start >= slot.end) {
        add('scheduleSlots', 'Clinic hours must have unique days and valid start/end times.');
        break;
      }
      days.add(slot.day);
    }
  }
  if (type === 'expenses' && values.receipt && (
    values.receipt.size > 5 * 1024 * 1024
    || !['application/pdf', 'image/jpeg', 'image/png'].includes(values.receipt.type)
    || !/\.(?:pdf|jpe?g|png)$/i.test(values.receipt.name || '')
  )) add('receipt', 'Choose a PDF, JPEG, or PNG file no larger than 5 MB.');
  if (values.startsAt && !validDate(values.startsAt)) add('startsAt', 'Enter a valid appointment date and time.');
  return errors;
}

export function validateCommonPersonField(field, value, { optional = false } = {}) {
  if (['name', 'patientName', 'relationName', 'employeeName', 'visitorName', 'visitingStaffName', 'staffSign', 'complainantParticulars'].includes(field)) {
    return validName(value, optional) ? '' : 'Use at least 2 letters; only letters, spaces, dots, and hyphens are allowed.';
  }
  if (['phone', 'patientPhone', 'contactNo', 'phoneNumber'].includes(field)) {
    return validPhone(value, optional) ? '' : 'Enter an 11-digit Pakistani mobile number starting with 03.';
  }
  if (['cnic', 'patientCnic', 'cnicNo'].includes(field)) {
    return validCnic(value, optional) ? '' : 'Enter exactly 13 CNIC digits.';
  }
  return '';
}

export function validatePhcValues(type, values) {
  const errors = {};
  const checkName = (field, optional = false, value = values[field]) => {
    if (!validName(value, optional)) errors[field] = 'Use at least 2 letters; only letters, spaces, dots, and hyphens are allowed.';
  };
  const checkPhone = (field) => {
    if (values[field] && !validPhone(values[field])) errors[field] = 'Enter an 11-digit Pakistani mobile number starting with 03.';
  };
  if (type !== 'staff_leave_reliever' && type !== 'visitor') {
    if (!validDate(values.dateTime)) errors.dateTime = 'Enter a valid date and time.';
  }
  if (type === 'opd_emergency') {
    checkName('name');
    checkName('relationName', true, String(values.relationName || '').replace(/^(?:S\/O|W\/O|D\/O)\s*/i, ''));
    if (values.ageSex && ageSexError(values.ageSex)) errors.ageSex = ageSexError(values.ageSex);
    if (values.cnicContact) {
      const parts = values.cnicContact.split('/').map((part) => part.trim()).filter(Boolean);
      if (!parts.length || parts.some((part) => !validCnic(part) && !validPhone(part))) {
        errors.cnicContact = 'Enter a valid CNIC and/or Pakistani mobile number.';
      }
    }
  } else if (type === 'consumables_hygiene') {
    checkName('staffSign');
    for (const field of ['received', 'issued', 'balance']) {
      if (values[field] !== '' && values[field] !== undefined && !finiteNumber(values[field], { min: 0, integer: true })) {
        errors[field] = 'Enter a non-negative whole-number quantity.';
      }
    }
  } else if (type === 'complaints_feedback') {
    checkName('complainantParticulars');
    checkPhone('contactNo');
    for (const field of ['datesComplainantContacted', 'dateComplainantInformed']) {
      if (values[field]) {
        const dates = values[field].split(',').map((date) => date.trim());
        if (dates.some((date) => !validDate(date))) errors[field] = 'Enter valid dates separated by commas.';
      }
    }
  } else if (type === 'staff_leave_reliever') {
    checkName('employeeName');
    if (!validDate(values.startDate)) errors.startDate = 'Enter a valid start date.';
    if (!validDate(values.endDate)) errors.endDate = 'Enter a valid end date.';
    if (values.startDate && values.endDate && values.endDate < values.startDate) errors.endDate = 'End date cannot be before start date.';
    if (values.numberOfDays !== '' && values.numberOfDays !== undefined
      && !finiteNumber(values.numberOfDays, { min: 0, integer: true })) errors.numberOfDays = 'Enter a non-negative whole number of days.';
    if (values.relieverNameDesignation) {
      const name = values.relieverNameDesignation.split('/')[0].trim();
      if (!validName(name)) errors.relieverNameDesignation = 'Enter a valid reliever name before the designation.';
    }
  } else if (type === 'visitor') {
    if (!validDate(values.visitDate)) errors.visitDate = 'Enter a valid visit date.';
    if (values.visitTime && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(values.visitTime)) errors.visitTime = 'Enter time in 24-hour HH:MM format.';
    checkName('visitorName');
    if (values.visitingStaffName) checkName('visitingStaffName');
    checkPhone('contactNo');
    if (values.cnicNo && !validCnic(values.cnicNo)) errors.cnicNo = 'Enter exactly 13 CNIC digits.';
  }
  return errors;
}

export function validateVitalValues(input) {
  const errors = {};
  const bp = String(input.bloodPressure || '').trim();
  if (bp) {
    const match = /^(\d{2,3})\s*\/\s*(\d{2,3})$/.exec(bp);
    const systolic = match ? Number(match[1]) : NaN;
    const diastolic = match ? Number(match[2]) : NaN;
    if (!match || systolic < 50 || systolic > 250 || diastolic < 30 || diastolic > 150 || systolic <= diastolic) {
      errors.bloodPressure = 'Use systolic/diastolic mmHg within realistic bounds (e.g. 120/80).';
    }
  }
  const bounds = {
    temperatureF: [90, 110, 'Temperature must be from 90 to 110 °F.'],
    pulse: [30, 250, 'Pulse must be from 30 to 250 bpm.'],
    weightKg: [0.5, 300, 'Weight must be from 0.5 to 300 kg.'],
    bloodSugar: [20, 800, 'Blood sugar must be from 20 to 800 mg/dL.'],
  };
  for (const [field, [min, max, message]] of Object.entries(bounds)) {
    if (input[field] !== '' && input[field] !== undefined
      && !finiteNumber(input[field], { min, max })) errors[field] = message;
  }
  return errors;
}

export function validateMedicineValues(medicines) {
  const errors = {};
  if (!Array.isArray(medicines) || medicines.length < 1 || medicines.length > 50) {
    errors.medicines = 'Add between 1 and 50 medicine rows.';
    return errors;
  }

  medicines.forEach((medicine, index) => {
    if (!medicine.name.trim()) errors[`medicine-${index}-name`] = 'Medicine name is required.';
    if (!medicine.dosage.trim()) errors[`medicine-${index}-dosage`] = 'Dosage is required.';
    if (!medicine.duration.trim()) errors[`medicine-${index}-duration`] = 'Duration is required.';
    if (!['After Meal', 'Before Meal'].includes(medicine.timing)) errors[`medicine-${index}-timing`] = 'Choose a meal timing.';
  });
  return errors;
}

export function validateSlipFile(file) {
  if (!file) return 'Choose a prescription scan or capture a photo.';
  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
  const allowedExtension = /\.(?:jpe?g|png|webp|pdf)$/i.test(file.name || '');
  if (!allowedTypes.includes(file.type) || !allowedExtension) {
    return 'Choose a JPEG, PNG, WebP, or PDF prescription file.';
  }
  if (file.size > 8 * 1024 * 1024) return 'Prescription files must be 8 MB or smaller.';
  return '';
}
