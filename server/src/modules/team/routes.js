import { Router } from 'express';
import { Clinic, moduleKeys, normalizePermissions, User } from '../../models/index.js';
import { requirePermission } from '../../middleware/auth.js';
import { asyncRoute, validateObjectIdParam } from '../../middleware/sanitize.js';
import { emailError, normalizePersonName, passwordError, personNameError, sendValidationError } from '../../utils/validation.js';
import { sendWelcomeEmail, sendServiceEmail } from '../../../utils/emailService.js';

const router = Router();
router.param('id', validateObjectIdParam('id'));
const permissionNames = moduleKeys.filter((module) => !['team', 'branding'].includes(module));

router.use(requirePermission('team'));

router.get('/', asyncRoute(async (req, res) => {
  const filter = { clinicId: req.user.clinicId };
  if (req.query.search) {
    const term = String(req.query.search).trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = ['name', 'email', 'role'].map((key) => ({ [key]: { $regex: term, $options: 'i' } }));
  }
  const members = await User.find(filter).select('name email role permissions staffTitle createdAt').sort({ name: 1 });
  res.json(members.map(publicMember));
}));

router.post('/', asyncRoute(async (req, res) => {
  const { name, email, password } = req.body;
  const normalizedEmail = String(email || '').toLowerCase().trim();
  const fieldErrors = {
    name: personNameError(name),
    email: emailError(normalizedEmail),
    password: passwordError(password),
  };
  for (const [field, message] of Object.entries(fieldErrors)) if (!message) delete fieldErrors[field];
  if (Object.keys(fieldErrors).length) return sendValidationError(res, fieldErrors);
  const permissions = permissionsFor(req.body.permissions ?? [], req.clinic.enabledModules);
  if (!permissions) return sendValidationError(res, { permissions: 'Choose permissions from the available clinic modules.' });
  const staffTitle = validateStaffTitle(req.body.staffTitle, req.clinic.allowedStaffRoles);
  if (staffTitle === null) return sendValidationError(res, { staffTitle: 'Choose a staff position enabled for this clinic.' });
  if (await User.exists({ email: normalizedEmail })) return res.status(409).json({ message: 'An account already exists for that email address' });
  if (!await reserveStaffSlot(req.user.clinicId)) return res.status(409).json({ message: 'This clinic has reached its staff account limit.' });
  let user;
  try {
    user = await User.create({
      clinicId: req.user.clinicId,
      name: normalizePersonName(name),
      email: normalizedEmail,
      password,
      role: 'staff',
      permissions,
      staffTitle,
    });
  } catch (error) {
    await Clinic.updateOne({ _id: req.user.clinicId, staffCount: { $gt: 0 } }, { $inc: { staffCount: -1 } });
    throw error;
  }
  void sendWelcomeEmail({
    to: user.email,
    name: user.name,
    role: staffTitle ? `Staff - ${staffTitle}` : 'Staff',
    clinicName: req.clinic.displayName || req.clinic.name,
  });
  res.status(201).json(publicMember(user));
}));

router.patch('/:id', asyncRoute(async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, clinicId: req.user.clinicId, role: 'staff' });
  if (!user) return res.status(404).json({ message: 'Staff member not found' });
  if (req.body.role !== undefined && req.body.role !== 'staff') {
    return res.status(400).json({ message: 'Doctors are managed in the clinic doctor directory; team accounts are Staff only.' });
  }
  if (req.body.name !== undefined) {
    const nameError = personNameError(req.body.name);
    if (nameError) return sendValidationError(res, { name: nameError });
    user.name = normalizePersonName(req.body.name);
  }
  const previousEmail = user.email;
  const previousPermissions = JSON.stringify(user.permissions);
  if (req.body.email !== undefined) {
    const email = String(req.body.email).toLowerCase().trim();
    const validationMessage = emailError(email);
    if (validationMessage) return sendValidationError(res, { email: validationMessage });
    if (email !== user.email && await User.exists({ email })) return res.status(409).json({ message: 'An account already exists for that email address' });
    user.email = email;
  }
  if (req.body.password !== undefined && req.body.password !== '') {
    const validationMessage = passwordError(req.body.password);
    if (validationMessage) return sendValidationError(res, { password: validationMessage });
    user.password = req.body.password;
    user.tokenVersion += 1;
  }
  if (req.body.permissions !== undefined) {
    const permissions = permissionsFor(req.body.permissions, req.clinic.enabledModules);
    if (!permissions) return sendValidationError(res, { permissions: 'Choose permissions from the available clinic modules.' });
    user.permissions = permissions;
    user.tokenVersion += 1;
  }
  if (req.body.staffTitle !== undefined) {
    const staffTitle = validateStaffTitle(req.body.staffTitle, req.clinic.allowedStaffRoles);
    if (staffTitle === null) return sendValidationError(res, { staffTitle: 'Choose a staff position enabled for this clinic.' });
    user.staffTitle = staffTitle;
  }
  await user.save();
  if (req.body.password) void sendServiceEmail('security', previousEmail);
  if (req.body.permissions !== undefined && previousPermissions !== JSON.stringify(user.permissions)) {
    void sendServiceEmail('notification', user.email);
  }
  res.json(publicMember(user));
}));

function permissionsFor(input, enabledModules) {
  if (!Array.isArray(input) || input.some((permission) => !permissionNames.includes(permission))) return null;
  if (input.some((permission) => !enabledModules.includes(permission))) return null;
  return [...new Set(input)];
}

function validateStaffTitle(input, enabledRoles) {
  if (input === undefined || input === '') return '';
  if (typeof input !== 'string' || !enabledRoles.includes(input)) return null;
  return input;
}

async function reserveStaffSlot(clinicId) {
  const existingStaffCount = await User.countDocuments({ clinicId, role: 'staff' });
  const clinic = await Clinic.findOneAndUpdate(
    {
      _id: clinicId,
      isActive: true,
      $expr: { $lt: [{ $max: [{ $ifNull: ['$staffCount', 0] }, existingStaffCount] }, '$maxStaff'] },
    },
    [{
      $set: { staffCount: { $add: [{ $max: [{ $ifNull: ['$staffCount', 0] }, existingStaffCount] }, 1] } },
    }],
    { new: true },
  );
  return Boolean(clinic);
}

function publicMember(user) {
  return {
    _id: user._id, id: user._id, name: user.name, email: user.email, role: user.role,
    permissions: normalizePermissions(user.permissions), staffTitle: user.staffTitle, createdAt: user.createdAt,
  };
}

export default router;
