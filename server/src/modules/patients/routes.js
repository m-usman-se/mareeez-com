import { Router } from 'express';
import { Counter, Patient, Appointment, Prescription } from '../../models/index.js';
import { allow } from '../../middleware/auth.js';
import { asyncRoute, validateObjectIdParam } from '../../middleware/sanitize.js';
import {
  allowedGenders, normalizePakistaniCnic, normalizePakistaniPhone, normalizePersonName,
  normalizeRelationName, numberError, personNameError, relationNameError, sendValidationError,
} from '../../utils/validation.js';

const router = Router();
router.param('id', validateObjectIdParam('id'));
const patientFields = ['name', 'relationName', 'age', 'ageMonths', 'gender', 'cnic', 'phone', 'address', 'allergies', 'conditions', 'medicalHistory'];
const pick = (source, fields) => Object.fromEntries(fields.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]));

router.get('/', asyncRoute(async (req, res) => {
  const search = String(req.query.search || '').trim().slice(0, 100);
  const filter = { clinicId: req.user.clinicId };
  if (search) filter.$or = ['name', 'phone', 'patientId', 'cnic'].map((key) => ({ [key]: { $regex: escapeRegex(search), $options: 'i' } }));
  const patients = await Patient.find(filter).sort({ createdAt: -1 }).limit(500);
  res.json(patients);
}));

router.post('/', asyncRoute(async (req, res) => {
  const data = pick(req.body, patientFields);
  const fieldErrors = validatePatientFields(data, true);
  if (Object.keys(fieldErrors).length) return sendValidationError(res, fieldErrors);
  if (data.age === '') delete data.age;
  if (data.ageMonths === '') delete data.ageMonths;
  if (data.gender === '') delete data.gender;
  data.name = normalizePersonName(data.name);
  if (data.relationName !== undefined) data.relationName = normalizeRelationName(data.relationName);
  data.phone = normalizePakistaniPhone(data.phone);
  if (data.cnic) data.cnic = normalizePakistaniCnic(data.cnic);
  if (data.age !== undefined) data.age = Number(data.age);
  if (data.ageMonths !== undefined) data.ageMonths = Number(data.ageMonths);
  const year = new Date().getFullYear();
  const counter = await Counter.findOneAndUpdate(
    { clinicId: req.user.clinicId, year }, { $inc: { value: 1 } }, { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  const patient = await Patient.create({ ...data, clinicId: req.user.clinicId, patientId: `PAT-${year}-${String(counter.value).padStart(4, '0')}` });
  res.status(201).json(patient);
}));

router.get('/:id', asyncRoute(async (req, res) => {
  const patient = await Patient.findOne({ _id: req.params.id, clinicId: req.user.clinicId });
  if (!patient) return res.status(404).json({ message: 'Patient not found' });
  const [visits, prescriptions] = await Promise.all([
    Appointment.find({ clinicId: req.user.clinicId, patientId: patient._id }).sort({ startsAt: -1 }).limit(100),
    req.clinic.enabledModules.includes('prescriptions') && req.user.permissions.includes('prescriptions')
      ? Prescription.find({ clinicId: req.user.clinicId, patientId: patient._id })
        .populate('patientId', 'name patientId age ageMonths gender phone relationName cnic address')
        .populate('doctorId', 'name specialization')
        .populate('appointmentId', 'tokenNumber startsAt status visitType visitNumber relationName patientCnic patientAddress patientPhone')
        .sort({ createdAt: -1 }).limit(100)
      : Promise.resolve(undefined),
  ]);
  res.json({ patient, visits, ...(prescriptions ? { prescriptions } : {}) });
}));

router.patch('/:id', asyncRoute(async (req, res) => {
  const data = pick(req.body, patientFields);
  const fieldErrors = validatePatientFields(data, false);
  if (Object.keys(fieldErrors).length) return sendValidationError(res, fieldErrors);
  if (data.name !== undefined) data.name = normalizePersonName(data.name);
  if (data.relationName !== undefined) data.relationName = normalizeRelationName(data.relationName);
  if (data.phone !== undefined) data.phone = normalizePakistaniPhone(data.phone);
  if (data.cnic) data.cnic = normalizePakistaniCnic(data.cnic);
  if (data.age !== undefined) data.age = Number(data.age);
  if (data.ageMonths !== undefined) data.ageMonths = Number(data.ageMonths);
  const patient = await Patient.findOneAndUpdate(
    { _id: req.params.id, clinicId: req.user.clinicId }, data, { new: true, runValidators: true },
  );
  if (!patient) return res.status(404).json({ message: 'Patient not found' });
  res.json(patient);
}));

router.delete('/:id', allow('clinic_admin'), asyncRoute(async (req, res) => {
  const patient = await Patient.findOneAndDelete({ _id: req.params.id, clinicId: req.user.clinicId });
  if (!patient) return res.status(404).json({ message: 'Patient not found' });
  res.json({ message: 'Patient deleted' });
}));

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function validatePatientFields(data, creating) {
  const errors = {};
  const check = (field, message) => { if (message) errors[field] = message; };
  if (creating || data.name !== undefined) check('name', personNameError(data.name));
  if (data.relationName !== undefined) check('relationName', relationNameError(data.relationName));
  if (creating || data.phone !== undefined) {
    check('phone', normalizePakistaniPhone(data.phone) ? '' : 'Enter an 11-digit Pakistani mobile number starting with 03.');
  }
  if (data.cnic !== undefined && data.cnic !== '') {
    check('cnic', normalizePakistaniCnic(data.cnic) ? '' : 'Enter exactly 13 CNIC digits.');
  }
  if (data.age !== undefined && data.age !== '') {
    check('age', numberError(data.age, { min: 0, max: 130, integer: true }));
  }
  if (data.ageMonths !== undefined && data.ageMonths !== '') {
    check('ageMonths', numberError(data.ageMonths, { min: 0, max: 11, integer: true }));
  }
  if (data.gender !== undefined && data.gender !== '') {
    check('gender', allowedGenders.includes(data.gender) ? '' : 'Choose Female, Male, or Other.');
  }
  for (const field of ['address', 'medicalHistory']) {
    if (data[field] !== undefined && (typeof data[field] !== 'string' || data[field].length > 2000)) {
      errors[field] = `${field} must be text no longer than 2000 characters.`;
    }
  }
  for (const field of ['allergies', 'conditions']) {
    if (data[field] !== undefined && (!Array.isArray(data[field]) || data[field].some((item) => typeof item !== 'string' || item.length > 200))) {
      errors[field] = `${field} must be a list of text values.`;
    }
  }
  return errors;
}
export default router;
