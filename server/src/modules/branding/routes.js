import { Router } from 'express';
import multer from 'multer';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { Clinic } from '../../models/index.js';
import { allow } from '../../middleware/auth.js';
import { asyncRoute } from '../../middleware/sanitize.js';
import { normalizePakistaniPhone, sendValidationError } from '../../utils/validation.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 10, fieldSize: 64 * 1024 } });
const textFields = ['displayName', 'tagline', 'specialties', 'phone', 'address', 'footerNote'];
const limits = { displayName: 120, tagline: 200, specialties: 300, phone: 32, address: 300, footerNote: 300 };

router.get('/', asyncRoute(async (req, res) => {
  res.json(publicBranding(req.clinic));
}));

router.patch('/', allow('clinic_admin'), receiveLogo, asyncRoute(async (req, res) => {
  const updates = {};
  for (const field of textFields) {
    if (req.body[field] === undefined) continue;
    if (typeof req.body[field] !== 'string' || req.body[field].length > limits[field]) {
      return sendValidationError(res, { [field]: `${field} must be text no longer than ${limits[field]} characters.` });
    }
    updates[field] = req.body[field].trim();
  }
  if (updates.phone) {
    const phone = normalizePakistaniPhone(updates.phone);
    if (!phone) return sendValidationError(res, { phone: 'Enter an 11-digit Pakistani mobile number starting with 03.' });
    updates.phone = phone;
  }
  let newLogo;
  if (req.file) {
    const extension = validatedImageExtension(req.file);
    if (!extension) return sendValidationError(res, { logo: 'Clinic logo must be a valid PNG, JPEG, or WebP image.' });
    newLogo = `${randomBytes(18).toString('hex')}.${extension}`;
    updates.logo = newLogo;
    updates.logoData = req.file.buffer;
  }
  const clinic = await Clinic.findByIdAndUpdate(
    req.user.clinicId, { $set: updates }, { new: true, runValidators: true },
  );
  if (!clinic) {
    return res.status(404).json({ message: 'Clinic not found.' });
  }
  res.json(publicBranding(clinic));
}));

function receiveLogo(req, res, next) {
  upload.single('logo')(req, res, (error) => {
    if (error?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ message: 'Clinic logo must be 5 MB or smaller.' });
    if (error) return next(error);
    next();
  });
}

function validatedImageExtension(file) {
  const bytes = file.buffer;
  const extension = path.extname(file.originalname || '').toLowerCase();
  if (file.mimetype === 'image/png' && extension === '.png'
    && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'png';
  if (file.mimetype === 'image/jpeg' && ['.jpg', '.jpeg'].includes(extension)
    && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (file.mimetype === 'image/webp' && extension === '.webp'
    && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return '';
}

function publicBranding(clinic) {
  return {
    displayName: clinic.displayName || clinic.name,
    tagline: clinic.tagline || '',
    specialties: clinic.specialties || '',
    phone: clinic.phone || '',
    address: clinic.address || '',
    footerNote: clinic.footerNote || '',
    logoUrl: clinic.logo ? `/uploads/clinic-logos/${encodeURIComponent(clinic.logo)}` : '',
  };
}

export default router;
