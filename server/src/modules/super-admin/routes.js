import { readSnapshot } from '../../recovery.js';
import { rateLimit } from 'express-rate-limit';
import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { Clinic, Doctor, User, moduleKeys, permissionsForRole } from '../../models/index.js';
import { subscriptionStatus } from '../../middleware/auth.js';
import { asyncRoute, validateObjectIdParam } from '../../middleware/sanitize.js';
import { sendWelcomeEmail, sendServiceEmail, notifySubscription, senderConfigured } from '../../../utils/emailService.js';
import {
  dateError, emailError, normalizePakistaniPhone, normalizePersonName, numberError, passwordError,
  personNameError, sendValidationError,
} from '../../utils/validation.js';

import { templates } from '../../../utils/mailCatalog.js';

const router = Router();
router.get('/email-templates', (_req, res) => {
  res.json({ templates, configured: senderConfigured() });
});
router.param('id', validateObjectIdParam('id'));
router.param('clinicId', validateObjectIdParam('clinicId'));
const planModules = {
  'Solo Practitioner': ['dashboard', 'patients', 'appointments', 'doctors', 'prescriptions', 'earnings', 'whatsapp', 'phc_register'],
  'Small Clinic': moduleKeys,
  Custom: moduleKeys,
};
const staffRoles = ['Receptionist', 'Clinic Manager', 'Accountant'];

// Mounted only after authentication and requireSuperAdmin. No restore over HTTP.
router.get('/backups', asyncRoute(async (req, res) => {
  const entries = await User.db.db.collection('recovery_v1')
    .find({}, { projection: { verifiedAt: 1 } }).sort({ _id: -1 }).limit(3).toArray();
  res.json({ enabled: Boolean(process.env.BACKUP_KEY), entries });
}));

router.get('/backups/:day', rateLimit({ windowMs: 60000, limit: 3 }), asyncRoute(async (req, res) => {
  const day = req.params.day;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return res.sendStatus(400);
  const archive = await readSnapshot(User.db.db, day);
  res.attachment('mareeez-' + day + '.mrz').type('application/octet-stream').send(archive);
}));

router.get('/clinics', asyncRoute(async (req, res) => {
  const clinics = await Clinic.find().sort({ createdAt: -1 }).lean();
  const clinicIds = clinics.map((clinic) => clinic._id);
  const [counts, doctorCounts] = await Promise.all([User.aggregate([
    { $match: { clinicId: { $in: clinicIds } } },
    { $group: {
      _id: '$clinicId',
      staff: { $sum: { $cond: [{ $eq: ['$role', 'staff'] }, 1, 0] } },
      admins: { $sum: { $cond: [{ $eq: ['$role', 'clinic_admin'] }, 1, 0] } },
    } },
  ]), Doctor.aggregate([
    { $match: { clinicId: { $in: clinicIds }, isActive: true } },
    { $group: { _id: '$clinicId', doctors: { $sum: 1 } } },
  ])]);
  const countById = new Map(counts.map((count) => [count._id.toString(), count]));
  const doctorCountById = new Map(doctorCounts.map((count) => [count._id.toString(), count.doctors]));
  res.json(clinics.map((clinic) => {
    const count = countById.get(clinic._id.toString()) || {};
    return {
      ...clinic,
      planTier: clinic.planTier || 'Small Clinic',
      enabledModules: clinic.enabledModules || planModules['Small Clinic'],
      maxDoctors: clinic.maxDoctors ?? 3,
      maxStaff: clinic.maxStaff ?? 5,
      allowedStaffRoles: clinic.allowedStaffRoles || staffRoles,
      monthlyFeePkr: clinic.monthlyFeePkr ?? 0,
      doctorCount: doctorCountById.get(clinic._id.toString()) || 0,
      staffCount: count.staff || 0,
      adminCount: count.admins || 0,
      subscriptionStatus: subscriptionStatus(clinic),
    };
  }));
}));

router.post('/clinics', asyncRoute(async (req, res) => {
  const { name, email, phone = '', address = '', adminName, adminEmail } = req.body;
  const submittedAdminPassword = req.body.adminPassword;
  const clinicEmail = String(email || '').toLowerCase().trim();
  const normalizedAdminEmail = String(adminEmail || '').toLowerCase().trim();
  const { plan, fieldErrors: planErrors } = validatePlan(req.body, true);
  const fieldErrors = {};
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 120) fieldErrors.name = 'Enter a clinic name no longer than 120 characters.';
  if (emailError(clinicEmail)) fieldErrors.email = emailError(clinicEmail);
  if (personNameError(adminName)) fieldErrors.adminName = personNameError(adminName);
  if (emailError(normalizedAdminEmail)) fieldErrors.adminEmail = emailError(normalizedAdminEmail);
  if (req.body.phone !== undefined && typeof phone !== 'string') fieldErrors.phone = 'Enter a phone number as text.';
  else if (phone && !normalizePakistaniPhone(phone)) fieldErrors.phone = 'Enter an 11-digit Pakistani mobile number starting with 03.';
  if (typeof address !== 'string' || address.length > 300) fieldErrors.address = 'Address must be text no longer than 300 characters.';
  Object.assign(fieldErrors, planErrors);
  if (Object.keys(fieldErrors).length) return sendValidationError(res, fieldErrors, 'Correct the clinic and primary admin details.');
  const invalidPassword = submittedAdminPassword === undefined ? '' : passwordError(submittedAdminPassword);
  if (invalidPassword) return sendValidationError(res, { adminPassword: invalidPassword });
  if (await User.exists({ email: normalizedAdminEmail })) {
    return res.status(409).json({ message: 'An account already exists for the admin email address' });
  }
  const initialPassword = submittedAdminPassword || randomBytes(24).toString('base64url');
  const clinic = await Clinic.create({
    name: name.trim(), email: clinicEmail, phone: normalizePakistaniPhone(String(phone || '')) || '', address: String(address).trim(), ...plan,
  });
  let admin;
  try {
    admin = await User.create({
      clinicId: clinic._id,
      name: normalizePersonName(adminName),
      email: normalizedAdminEmail,
      password: initialPassword,
      role: 'clinic_admin',
      permissions: permissionsForRole('clinic_admin'),
    });
  } catch (error) {
    await Clinic.findByIdAndDelete(clinic._id);
    throw error;
  }
  void sendWelcomeEmail({
    to: admin.email,
    name: admin.name,
    role: 'Clinic Admin',
    clinicName: clinic.name,
  });
  res.status(201).json({
    clinic,
    admin: { name: admin.name, email: admin.email, password: initialPassword, role: admin.role },
  });
}));

router.patch('/clinics/:id', asyncRoute(async (req, res) => {
  const existing = await Clinic.findById(req.params.id);
  if (!existing) return res.status(404).json({ message: 'Clinic not found' });
  const { plan, fieldErrors } = validatePlan(req.body, false, existing);
  if (Object.keys(fieldErrors).length) return sendValidationError(res, fieldErrors, 'Check the clinic plan, modules, quotas, subscription date, and staff role presets.');
  const [doctorCount, staffCount] = await Promise.all([
    Doctor.countDocuments({ clinicId: existing._id, isActive: true }),
    User.countDocuments({ clinicId: existing._id, role: 'staff' }),
  ]);
  if (plan.maxDoctors < doctorCount) return res.status(409).json({ message: 'Doctor limit cannot be lower than the clinic’s current doctor count' });
  if (plan.maxStaff < staffCount) return res.status(409).json({ message: 'Staff limit cannot be lower than the clinic’s current staff count' });
  const clinic = await Clinic.findByIdAndUpdate(
    existing._id, { $set: { ...plan, doctorCount, staffCount } }, { new: true, runValidators: true },
  );
  if (clinic?.subscriptionExpiresAt && +existing.subscriptionExpiresAt !== +clinic.subscriptionExpiresAt) {
    void notifySubscription(User, clinic);
  }
  res.json(clinic);
}));

router.patch('/clinics/:id/subscription', asyncRoute(async (req, res) => {
  const clinic = await Clinic.findById(req.params.id);
  if (!clinic) return res.status(404).json({ message: 'Clinic not found' });
  let expiresAt;
  if ([1, 6, 12].includes(Number(req.body.months))) {
    expiresAt = clinic.subscriptionExpiresAt && clinic.subscriptionExpiresAt > new Date()
      ? new Date(clinic.subscriptionExpiresAt) : new Date();
    expiresAt.setMonth(expiresAt.getMonth() + Number(req.body.months));
  } else if (typeof req.body.subscriptionExpiresAt === 'string') {
    expiresAt = parseExpiryDate(req.body.subscriptionExpiresAt);
    if (Number.isNaN(expiresAt.getTime()) || expiresAt <= new Date()) {
      return sendValidationError(res, { subscriptionExpiresAt: 'Choose a valid future subscription expiry date.' });
    }
  } else {
    return sendValidationError(res, { months: 'Choose a renewal term or a custom future date.' });
  }
  clinic.subscriptionExpiresAt = expiresAt;
  const changed = clinic.isModified('subscriptionExpiresAt');
  await clinic.save();
  if (changed) void notifySubscription(User, clinic);
  res.json({ subscriptionExpiresAt: clinic.subscriptionExpiresAt, subscriptionStatus: subscriptionStatus(clinic) });
}));

router.patch('/clinics/:id/status', asyncRoute(async (req, res) => {
  if (typeof req.body.isActive !== 'boolean') return sendValidationError(res, { isActive: 'Choose whether the clinic is active.' });
  const clinic = await Clinic.findByIdAndUpdate(
    req.params.id, { isActive: req.body.isActive }, { new: true, runValidators: true },
  );
  if (!clinic) return res.status(404).json({ message: 'Clinic not found' });
  res.json(clinic);
}));

router.patch('/clinics/:clinicId/reset-password', asyncRoute(async (req, res) => {
  const clinic = await Clinic.findById(req.params.clinicId).select('name');
  if (!clinic) return res.status(404).json({ message: 'Clinic not found' });
  const admin = await User.findOne({ clinicId: clinic._id, role: 'clinic_admin' }).sort({ createdAt: 1 });
  if (!admin) return res.status(404).json({ message: 'Clinic Admin not found' });
  const submittedPassword = req.body?.newPassword;
  const invalidPassword = submittedPassword === undefined ? '' : passwordError(submittedPassword);
  if (invalidPassword) return sendValidationError(res, { newPassword: invalidPassword });
  const password = submittedPassword || randomBytes(24).toString('base64url');
  admin.password = password;
  admin.tokenVersion += 1;
  await admin.save();
  void sendServiceEmail('security', admin.email);
  res.json({ name: admin.name, email: admin.email, password, clinicName: clinic.name });
}));

function validatePlan(input, creating, existing = {}) {
  const fieldErrors = {};
  const planTier = input.planTier ?? existing.planTier ?? 'Solo Practitioner';
  if (!Object.prototype.hasOwnProperty.call(planModules, planTier)) fieldErrors.planTier = 'Choose a valid clinic plan.';
  const tierChanged = input.planTier !== undefined && input.planTier !== existing.planTier;
  const enabledModules = input.enabledModules === undefined
    ? (creating || input.planTier !== undefined ? planModules[planTier] : existing.enabledModules || planModules[planTier])
    : input.enabledModules;
  if (!Array.isArray(enabledModules) || enabledModules.some((module) => !moduleKeys.includes(module))) fieldErrors.enabledModules = 'Choose valid clinic modules.';
  const defaultDoctors = planTier === 'Small Clinic' ? 3 : 1;
  const defaultStaff = planTier === 'Small Clinic' ? 5 : 1;
  const maxDoctors = Number(input.maxDoctors ?? (tierChanged ? defaultDoctors : existing.maxDoctors ?? defaultDoctors));
  const maxStaff = Number(input.maxStaff ?? (tierChanged ? defaultStaff : existing.maxStaff ?? defaultStaff));
  const monthlyFeePkr = Number(input.monthlyFeePkr ?? existing.monthlyFeePkr ?? 0);
  if (numberError(input.maxDoctors ?? (tierChanged ? defaultDoctors : existing.maxDoctors ?? defaultDoctors), { min: 0, integer: true })) {
    fieldErrors.maxDoctors = 'Enter a non-negative whole-number doctor quota.';
  }
  if (numberError(input.maxStaff ?? (tierChanged ? defaultStaff : existing.maxStaff ?? defaultStaff), { min: 0, integer: true })) {
    fieldErrors.maxStaff = 'Enter a non-negative whole-number staff quota.';
  }
  if (numberError(input.monthlyFeePkr ?? existing.monthlyFeePkr ?? 0, { min: 0 })) {
    fieldErrors.monthlyFeePkr = 'Enter a non-negative subscription fee.';
  }
  const defaultStaffRoles = planTier === 'Small Clinic' ? staffRoles : ['Receptionist'];
  const allowedStaffRoles = input.allowedStaffRoles ?? (tierChanged ? defaultStaffRoles : existing.allowedStaffRoles ?? defaultStaffRoles);
  if (!Array.isArray(allowedStaffRoles) || allowedStaffRoles.some((role) => !staffRoles.includes(role))) {
    fieldErrors.allowedStaffRoles = 'Choose valid staff role presets.';
  }
  const result = {
    planTier,
    enabledModules: Array.isArray(enabledModules) ? [...new Set(enabledModules)] : [],
    maxDoctors,
    maxStaff,
    monthlyFeePkr,
    allowedStaffRoles: Array.isArray(allowedStaffRoles) ? [...new Set(allowedStaffRoles)] : [],
  };
  if (input.renewalContact !== undefined) {
    if (typeof input.renewalContact !== 'string'
      || (input.renewalContact.trim() && !normalizePakistaniPhone(input.renewalContact))) {
      fieldErrors.renewalContact = 'Enter an 11-digit Pakistani mobile number starting with 03.';
    }
    result.renewalContact = normalizePakistaniPhone(input.renewalContact) || '';
  }
  if (input.subscriptionExpiresAt !== undefined) {
    if (input.subscriptionExpiresAt === '' || input.subscriptionExpiresAt === null) result.subscriptionExpiresAt = null;
    else {
      const expiry = parseExpiryDate(input.subscriptionExpiresAt);
      if (dateError(input.subscriptionExpiresAt) || Number.isNaN(expiry.getTime())) {
        fieldErrors.subscriptionExpiresAt = 'Enter a valid subscription expiry date.';
      } else result.subscriptionExpiresAt = expiry;
    }
  }
  return { plan: Object.keys(fieldErrors).length ? null : result, fieldErrors };
}

function parseExpiryDate(value) {
  if (typeof value !== 'string') return new Date(Number.NaN);
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(year, month - 1, day, 23, 59, 59, 999);
    if (date.getFullYear() !== year || date.getMonth() + 1 !== month || date.getDate() !== day) return new Date(Number.NaN);
    return date;
  }
  const date = new Date(value);
  return date;
}

export default router;
