import { Router } from 'express';
import { Clinic, Doctor } from '../../models/index.js';
import { allow } from '../../middleware/auth.js';
import { asyncRoute, validateObjectIdParam } from '../../middleware/sanitize.js';
import {
  normalizePakistaniPhone, normalizePersonName, numberError, personNameError, sendValidationError,
} from '../../utils/validation.js';

const router = Router();
router.param('id', validateObjectIdParam('id'));
const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

router.get('/', asyncRoute(async (req, res) => {
  const filter = { clinicId: req.user.clinicId };
  if (req.query.search) {
    const term = String(req.query.search).trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = ['name', 'specialization', 'phone'].map((key) => ({ [key]: { $regex: term, $options: 'i' } }));
  }
  if (req.query.active === 'true') filter.isActive = true;
  res.json(await Doctor.find(filter).sort({ name: 1 }).limit(500));
}));

router.post('/', asyncRoute(async (req, res) => {
  const { data, fieldErrors } = validateDoctor(req.body);
  if (Object.keys(fieldErrors).length) return sendValidationError(res, fieldErrors, 'Check the doctor details and clinic hours.');
  const isActive = req.body.isActive === undefined ? true : req.body.isActive;
  if (typeof isActive !== 'boolean') return sendValidationError(res, { isActive: 'Doctor status must be Active or Inactive.' });
  const reserved = isActive ? await reserveDoctorSlot(req.user.clinicId) : false;
  if (isActive && !reserved) return res.status(409).json({ message: 'This clinic has reached its active doctor limit. Contact the Super Admin to increase the quota.' });
  try {
    const doctor = await Doctor.create({ ...data, clinicId: req.user.clinicId, isActive });
    res.status(201).json(doctor);
  } catch (error) {
    if (reserved) await releaseDoctorSlot(req.user.clinicId);
    throw error;
  }
}));

router.patch('/:id', asyncRoute(async (req, res) => {
  const doctor = await Doctor.findOne({ _id: req.params.id, clinicId: req.user.clinicId });
  if (!doctor) return res.status(404).json({ message: 'Doctor not found in this clinic' });
  const { data: updates, fieldErrors } = validateDoctor(req.body, true);
  if (Object.keys(fieldErrors).length) return sendValidationError(res, fieldErrors, 'Check the doctor details and clinic hours.');
  const isActive = req.body.isActive === undefined ? doctor.isActive : req.body.isActive;
  if (typeof isActive !== 'boolean') return sendValidationError(res, { isActive: 'Doctor status must be Active or Inactive.' });
  const needsReservation = !doctor.isActive && isActive;
  const reservationMade = needsReservation && await reserveDoctorSlot(req.user.clinicId);
  if (needsReservation && !reservationMade) return res.status(409).json({ message: 'This clinic has reached its active doctor limit. Contact the Super Admin to increase the quota.' });

  try {
    const updated = await Doctor.findOneAndUpdate(
      { _id: doctor._id, clinicId: req.user.clinicId, isActive: doctor.isActive },
      { $set: { ...updates, isActive } },
      { new: true, runValidators: true },
    );
    if (!updated) {
      if (reservationMade) await releaseDoctorSlot(req.user.clinicId);
      return res.status(409).json({ message: 'Doctor status changed during this update. Refresh and try again.' });
    }
    if (doctor.isActive && !isActive) await releaseDoctorSlot(req.user.clinicId);
    res.json(updated);
  } catch (error) {
    if (reservationMade) await releaseDoctorSlot(req.user.clinicId);
    throw error;
  }
}));

router.delete('/:id', allow('clinic_admin'), asyncRoute(async (req, res) => {
  const doctor = await Doctor.findOneAndDelete({ _id: req.params.id, clinicId: req.user.clinicId });
  if (!doctor) return res.status(404).json({ message: 'Doctor not found in this clinic' });
  if (doctor.isActive) await Clinic.updateOne({ _id: req.user.clinicId, doctorCount: { $gt: 0 } }, { $inc: { doctorCount: -1 } });
  res.json({ message: 'Doctor deleted' });
}));

function validateDoctor(body, partial = false) {
  const allowedFields = ['name', 'specialization', 'consultationFee', 'phone', 'scheduleSlots'];
  const data = Object.fromEntries(allowedFields.filter((key) => body[key] !== undefined).map((key) => [key, body[key]]));
  const fieldErrors = {};
  const check = (field, message) => { if (message) fieldErrors[field] = message; };
  if (!partial || data.name !== undefined) {
    check('name', personNameError(data.name));
    if (!fieldErrors.name) data.name = normalizePersonName(data.name);
  }
  if (!partial || data.specialization !== undefined) {
    if (typeof data.specialization !== 'string' || !data.specialization.trim() || data.specialization.length > 120) {
      fieldErrors.specialization = 'Enter a specialization no longer than 120 characters.';
    } else data.specialization = data.specialization.trim();
  }
  if (!partial || data.phone !== undefined) {
    data.phone = normalizePakistaniPhone(data.phone);
    check('phone', data.phone ? '' : 'Enter an 11-digit Pakistani mobile number starting with 03.');
  }
  if (!partial || data.consultationFee !== undefined) {
    check('consultationFee', numberError(data.consultationFee));
    if (!fieldErrors.consultationFee) data.consultationFee = Number(data.consultationFee);
  }
  if (data.scheduleSlots !== undefined && !validScheduleSlots(data.scheduleSlots)) {
    fieldErrors.scheduleSlots = 'Choose valid clinic days and non-overlapping start/end times.';
  }
  if (!partial && data.scheduleSlots === undefined) data.scheduleSlots = [];
  return { data, fieldErrors };
}

function validScheduleSlots(slots) {
  if (!Array.isArray(slots)) return false;
  const usedDays = new Set();
  const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  return slots.every((slot) => {
    if (!slot || !days.includes(slot.day) || usedDays.has(slot.day)
      || !timePattern.test(slot.start) || !timePattern.test(slot.end) || slot.start >= slot.end) return false;
    usedDays.add(slot.day);
    return true;
  });
}

async function reserveDoctorSlot(clinicId) {
  const activeDoctorCount = await Doctor.countDocuments({ clinicId, isActive: true });
  const clinic = await Clinic.findOneAndUpdate(
    {
      _id: clinicId,
      isActive: true,
      $expr: { $lt: [{ $max: [{ $ifNull: ['$doctorCount', 0] }, activeDoctorCount] }, '$maxDoctors'] },
    },
    [{
      $set: { doctorCount: { $add: [{ $max: [{ $ifNull: ['$doctorCount', 0] }, activeDoctorCount] }, 1] } },
    }],
    { new: true },
  );
  return Boolean(clinic);
}

async function releaseDoctorSlot(clinicId) {
  await Clinic.updateOne({ _id: clinicId, doctorCount: { $gt: 0 } }, { $inc: { doctorCount: -1 } });
}

export default router;
