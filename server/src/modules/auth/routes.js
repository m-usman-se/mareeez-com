import { sendServiceEmail } from '../../../utils/emailService.js';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Clinic, User, normalizePermissions, permissionsForRole } from '../../models/index.js';
import { authenticate, subscriptionStatus } from '../../middleware/auth.js';
import { asyncRoute } from '../../middleware/sanitize.js';
import { emailError, normalizePersonName, passwordError, personNameError, sendValidationError } from '../../utils/validation.js';

const router = Router();
const legacyRoles = { Admin: 'clinic_admin', Staff: 'staff' };

router.post('/register', asyncRoute(async (req, res) => {
  res.status(403).json({ message: 'Clinic accounts are provisioned by the Super Admin.' });
}));

router.post('/login', asyncRoute(async (req, res) => {
  const { email, password } = req.body;
  const normalizedEmail = typeof email === 'string' ? email.toLowerCase().trim() : '';
  const fieldErrors = {};
  const invalidEmail = emailError(normalizedEmail);
  if (invalidEmail) fieldErrors.email = invalidEmail;
  const invalidPassword = passwordError(password);
  if (invalidPassword) fieldErrors.password = invalidPassword;
  if (Object.keys(fieldErrors).length) return sendValidationError(res, fieldErrors, 'Enter a valid email address and password.');
  const user = await User.findOne({ email: normalizedEmail }).select('+password');
  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).json({ message: 'Email or password is incorrect' });
  }
  if (legacyRoles[user.role]) {
    user.role = legacyRoles[user.role];
    user.permissions = permissionsForRole(user.role);
    await user.save();
  }
  if (user.role === 'clinic_admin') {
    user.permissions = permissionsForRole('clinic_admin');
  } else {
    user.permissions = normalizePermissions(user.permissions);
    if (user.role !== 'super_admin') user.permissions = user.permissions.filter((permission) => !['team', 'branding'].includes(permission));
  }
  let clinic = null;
  if (user.role !== 'super_admin') {
    clinic = await Clinic.findById(user.clinicId);
    if (!clinic || !clinic.isActive) return res.status(403).json({ message: 'This clinic is suspended or unavailable. Contact your platform administrator.' });
  }
  res.json({ token: sign(user), user: publicUser(user, clinic) });
}));

router.post('/logout', authenticate, asyncRoute(async (req, res) => {
  await User.updateOne({ _id: req.user._id, tokenVersion: req.user.tokenVersion }, { $inc: { tokenVersion: 1 } });
  res.sendStatus(204);
}));

router.get('/me', authenticate, (req, res) => res.json({ user: publicUser(req.user, req.clinic) }));

router.patch('/change-password', authenticate, asyncRoute(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const fieldErrors = {};
  if (typeof currentPassword !== 'string' || !currentPassword.trim()) fieldErrors.currentPassword = 'Enter your current password.';
  const invalidPassword = passwordError(newPassword);
  if (invalidPassword) fieldErrors.newPassword = invalidPassword;
  if (Object.keys(fieldErrors).length) return sendValidationError(res, fieldErrors);
  const user = await User.findById(req.user._id).select('+password');
  if (!user) return res.status(401).json({ message: 'Session is no longer valid' });
  if (!(await bcrypt.compare(currentPassword, user.password))) {
    return sendValidationError(res, { currentPassword: 'Current password is incorrect.' });
  }
  user.password = newPassword;
  user.tokenVersion += 1;
  await user.save();
  void sendServiceEmail('security', user.email);
  res.json({ user: publicUser(user, req.clinic), token: sign(user) });
}));

router.patch('/me', authenticate, asyncRoute(async (req, res) => {
  const user = await User.findById(req.user._id).select('+password');
  if (!user) return res.status(401).json({ message: 'Session is no longer valid' });
  let passwordChanged = false;
  if (req.body.name !== undefined) {
    const invalidName = personNameError(req.body.name);
    if (invalidName) return sendValidationError(res, { name: invalidName });
    user.name = normalizePersonName(req.body.name);
  }
  if (req.body.currentPassword !== undefined || req.body.newPassword !== undefined) {
    const fieldErrors = {};
    if (typeof req.body.currentPassword !== 'string' || !req.body.currentPassword.trim()) fieldErrors.currentPassword = 'Enter your current password.';
    const invalidPassword = passwordError(req.body.newPassword);
    if (invalidPassword) fieldErrors.newPassword = invalidPassword;
    if (Object.keys(fieldErrors).length) return sendValidationError(res, fieldErrors);
    if (!(await bcrypt.compare(req.body.currentPassword, user.password))) {
      return sendValidationError(res, { currentPassword: 'Current password is incorrect.' });
    }
    user.password = req.body.newPassword;
    user.tokenVersion += 1;
    passwordChanged = true;
  }
  await user.save();
  if (passwordChanged) void sendServiceEmail('security', user.email);
  res.json({ user: publicUser(user, req.clinic), ...(passwordChanged ? { token: sign(user) } : {}) });
}));

function sign(user) {
  const permissions = user.role === 'clinic_admin'
    ? [...permissionsForRole('clinic_admin')]
    : normalizePermissions(user.permissions || permissionsForRole(user.role))
      .filter((permission) => user.role === 'super_admin' || !['team', 'branding'].includes(permission));
  return jwt.sign({
    sub: user._id.toString(),
    tenantId: user.clinicId?.toString() || null,
    clinicId: user.clinicId?.toString() || null,
    role: user.role,
    permissions,
    tokenVersion: user.tokenVersion,
  }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '1d' });
}
function publicUser(user, clinic = null) {
  const permissions = (user.role === 'clinic_admin'
    ? [...permissionsForRole('clinic_admin')]
    : [...(user.permissions || permissionsForRole(user.role))]
      .map((permission) => permission === 'manageStaff' ? 'team' : permission === 'stock' ? 'inventory' : permission))
    .filter((permission) => clinic?.enabledModules?.includes(permission))
    .filter((permission) => user.role === 'clinic_admin' || !['team', 'branding'].includes(permission));
  const status = clinic ? subscriptionStatus(clinic) : 'Active';
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    clinicId: user.clinicId,
    clinicName: clinic?.displayName || clinic?.name || 'Platform Console',
    permissions,
    staffTitle: user.staffTitle || '',
    enabledModules: clinic?.enabledModules || [],
    maxStaff: clinic?.maxStaff ?? 0,
    maxDoctors: clinic?.maxDoctors ?? 0,
    allowedStaffRoles: clinic?.allowedStaffRoles || [],
    subscriptionStatus: status,
    subscriptionExpiresAt: clinic?.subscriptionExpiresAt || null,
    renewalContact: clinic?.renewalContact || '',
    clinic: clinic ? {
      id: clinic._id,
      name: clinic.name,
      planTier: clinic.planTier || 'Small Clinic',
      monthlyFeePkr: clinic.monthlyFeePkr ?? 0,
      enabledModules: clinic.enabledModules || [],
      maxStaff: clinic.maxStaff ?? 0,
      maxDoctors: clinic.maxDoctors ?? 0,
      subscriptionStatus: status,
      subscriptionExpiresAt: clinic.subscriptionExpiresAt || null,
    } : null,
    clinicSettings: clinic ? {
      displayName: clinic.displayName || clinic.name,
      tagline: clinic.tagline || '',
      specialties: clinic.specialties || '',
      phone: clinic.phone || '',
      address: clinic.address || '',
      footerNote: clinic.footerNote || '',
      logoUrl: clinic.logo ? `/uploads/clinic-logos/${encodeURIComponent(clinic.logo)}` : '',
    } : null,
  };
}

export default router;
