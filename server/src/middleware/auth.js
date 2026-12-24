import jwt from 'jsonwebtoken';
import { Clinic, User, normalizePermissions, permissionsForRole } from '../models/index.js';

const legacyRoles = { Admin: 'clinic_admin', Staff: 'staff' };
const moduleAliases = { stock: 'inventory', manageStaff: 'team' };
export const moduleDisabledMessage = 'This module is not enabled for your clinic plan. Contact administrator to upgrade.';

export function subscriptionStatus(clinic, now = new Date()) {
  if (!clinic?.isActive) return 'Suspended';
  if (!clinic.subscriptionExpiresAt) return 'Active';
  const remaining = new Date(clinic.subscriptionExpiresAt).getTime() - now.getTime();
  if (remaining <= 0) return 'Expired';
  if (remaining <= 7 * 24 * 60 * 60 * 1000) return 'Expiring Soon';
  return 'Active';
}

export async function authenticate(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ message: 'Authentication required' });
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    const user = await User.findById(payload.sub).select('name email role clinicId permissions staffTitle tokenVersion');
    if (!user) return res.status(401).json({ message: 'Session is no longer valid' });
    if (legacyRoles[user.role]) {
      user.role = legacyRoles[user.role];
      user.permissions = permissionsForRole(user.role);
    }
    if (!user.permissions) user.permissions = permissionsForRole(user.role);
    if (user.role === 'clinic_admin') user.permissions = permissionsForRole('clinic_admin');
    user.permissions = normalizePermissions(user.permissions);
    if (user.role !== 'clinic_admin') user.permissions = user.permissions.filter((permission) => !['team', 'branding'].includes(permission));
    const tenantId = user.clinicId?.toString() || null;
    const tokenPermissions = Array.isArray(payload.permissions) ? [...payload.permissions].sort() : [];
    const currentPermissions = [...user.permissions].sort();
    if (payload.role !== user.role || payload.tenantId !== tenantId || payload.clinicId !== tenantId || payload.tokenVersion !== user.tokenVersion
      || JSON.stringify(tokenPermissions) !== JSON.stringify(currentPermissions)) {
      return res.status(401).json({ message: 'Session claims no longer match this account. Sign in again.' });
    }
    if (user.role === 'super_admin') {
      req.user = user;
      return next();
    }
    const clinic = await Clinic.findById(user.clinicId);
    if (!clinic) return res.status(403).json({ message: 'This account is not associated with an active clinic' });
    if (!clinic.isActive) return res.status(403).json({ message: 'This clinic is suspended. Contact your platform administrator.' });
    user.permissions = user.permissions.filter((permission) => clinic.enabledModules.includes(permission));
    req.clinic = clinic;
    req.user = user;
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Invalid or expired session' });
    }
    next(error);
  }
}

export function allow(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: 'You do not have permission to perform this action' });
    }
    next();
  };
}

export function requirePermission(permission) {
  return (req, res, next) => {
    const module = moduleAliases[permission] || permission;
    if (module === 'team' && req.user?.role !== 'clinic_admin') {
      return res.status(403).json({ message: 'Only Clinic Admins may manage clinic staff' });
    }
    if (req.user?.role === 'super_admin') return next();
    if (!req.clinic?.enabledModules?.includes(module)) return res.status(403).json({ message: moduleDisabledMessage });
    if (req.user?.permissions?.includes(module)) return next();
    return res.status(403).json({ message: `Permission required: ${module}` });
  };
}

export function requireActiveSubscription(req, res, next) {
  if (!req.clinic || !req.user?.clinicId || req.user.role === 'super_admin') {
    return res.status(403).json({ message: 'A clinic account is required.' });
  }
  if (subscriptionStatus(req.clinic) === 'Expired') {
    return res.status(402).json({ code: 'SUBSCRIPTION_EXPIRED', message: 'Your clinic subscription has expired.' });
  }
  next();
}

export const requireSuperAdmin = allow('super_admin');
