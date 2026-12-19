import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { User } from '../../models/index.js';
import { allow } from '../../middleware/auth.js';
import { asyncRoute, validateObjectIdParam } from '../../middleware/sanitize.js';
import { passwordError, sendValidationError } from '../../utils/validation.js';

const router = Router();
router.param('userId', validateObjectIdParam('userId'));

router.patch('/users/:userId/reset-password', allow('clinic_admin'), asyncRoute(async (req, res) => {
  const member = await User.findOne({
    _id: req.params.userId,
    clinicId: req.user.clinicId,
    role: 'staff',
  });
  if (!member) return res.status(404).json({ message: 'Staff member not found in this clinic' });

  const submittedPassword = req.body?.newPassword;
  const invalidPassword = submittedPassword === undefined ? '' : passwordError(submittedPassword);
  if (invalidPassword) return sendValidationError(res, { newPassword: invalidPassword });
  const password = submittedPassword || randomBytes(24).toString('base64url');
  member.password = password;
  member.tokenVersion += 1;
  await member.save();

  res.json({ name: member.name, email: member.email, password, role: member.role });
}));

export default router;
