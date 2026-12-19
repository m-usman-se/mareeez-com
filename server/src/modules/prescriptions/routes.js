import { Router } from 'express';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Appointment, Doctor, Patient, Prescription } from '../../models/index.js';
import { allow } from '../../middleware/auth.js';
import { asyncRoute, validateObjectIdParam } from '../../middleware/sanitize.js';
import { clinicDateKey, clinicDayBounds } from '../../utils/clinicTime.js';
import {
  dateError, normalizePersonName, personNameError, sendValidationError,
  validateMedicineRows, validateVitals as validateVitalsRules,
} from '../../utils/validation.js';

const router = Router();
router.param('id', validateObjectIdParam('id'));
const timings = ['After Meal', 'Before Meal'];
const maxText = { complaints: 3000, diagnosis: 2000, advice: 3000, notes: 3000 };
const slipDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../uploads/prescription-slips');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1, fields: 20, fieldSize: 64 * 1024 } });

router.get('/doctors', asyncRoute(async (req, res) => {
  const doctors = await Doctor.find({ clinicId: req.user.clinicId, isActive: true })
    .select('name specialization')
    .sort({ name: 1 });
  res.json(doctors);
}));

router.get('/follow-ups', asyncRoute(async (req, res) => {
  const parsedDays = Number(req.query.days ?? 7);
  if (!Number.isInteger(parsedDays) || parsedDays < 1 || parsedDays > 90) {
    return res.status(400).json({ message: 'Follow-up days must be a whole number between 1 and 90.' });
  }
  const from = clinicDayBounds(clinicDateKey()).start;
  const to = new Date(from);
  to.setUTCDate(to.getUTCDate() + parsedDays + 1);
  const followUps = await Prescription.find({
    clinicId: req.user.clinicId,
    nextFollowUpAt: { $gte: from, $lt: to },
  }).populate('patientId', 'name patientId phone').populate('doctorId', 'name specialization').sort({ nextFollowUpAt: 1 }).limit(200);
  res.json(followUps);
}));

router.get('/', asyncRoute(async (req, res) => {
  const filter = { clinicId: req.user.clinicId };
  if (req.query.patientId !== undefined) {
    if (!isObjectId(req.query.patientId)) return res.status(400).json({ message: 'Patient ID is invalid.' });
    filter.patientId = req.query.patientId;
  }
  if (req.query.appointmentId !== undefined) {
    if (!isObjectId(req.query.appointmentId)) return res.status(400).json({ message: 'Appointment ID is invalid.' });
    filter.appointmentId = req.query.appointmentId;
  }
  if (req.query.hasSlip === 'true') {
    filter.slipFile = { $ne: '' };
  }
  const prescriptions = await Prescription.find(filter)
    .populate('patientId', 'name patientId age ageMonths gender phone relationName cnic address')
    .populate('doctorId', 'name specialization')
    .populate('appointmentId', 'tokenNumber startsAt status patientName patientPhone visitType visitNumber relationName patientCnic patientAddress')
    .sort({ createdAt: -1 })
    .limit(500);
  const search = String(req.query.search || '').trim().toLowerCase();
  if (!search) return res.json(prescriptions);
  const filtered = prescriptions.filter((item) => {
    const patientName = item.patientId?.name || item.patientName || item.appointmentId?.patientName || '';
    const patientCode = item.patientId?.patientId || '';
    const doctorName = item.doctorId?.name || '';
    const token = item.appointmentId?.tokenNumber ? `token #${item.appointmentId.tokenNumber}` : '';
    const haystack = `${patientName} ${patientCode} ${doctorName} ${token} ${item.diagnosis || ''} ${item.complaints || ''} ${item.notes || ''}`.toLowerCase();
    return haystack.includes(search);
  });
  res.json(filtered);
}));

router.post('/', receiveSlip, asyncRoute(async (req, res) => {
  const created = await createPrescriptionRecord(req, res, false);
  if (created) res.status(201).json(created);
}));

router.post('/slips', receiveSlip, asyncRoute(async (req, res) => {
  const created = await createPrescriptionRecord(req, res, true);
  if (created) res.status(201).json(created);
}));

router.post('/:id/slip', allow('clinic_admin', 'staff'), receiveSlip, asyncRoute(async (req, res) => {
  if (!isObjectId(req.params.id)) return res.status(400).json({ message: 'Prescription ID is invalid.' });
  const existing = await Prescription.findOne({ _id: req.params.id, clinicId: req.user.clinicId });
  if (!existing) return res.status(404).json({ message: 'Prescription record not found.' });
  if (!req.file) return sendValidationError(res, { slip: 'Attach a scanned image (JPG, PNG, WebP) or PDF slip.' });
  const type = validSlipFile(req.file);
  if (!type) return sendValidationError(res, { slip: 'Prescription slip must be a valid JPEG, PNG, WebP image or PDF.' });
  await mkdir(slipDir, { recursive: true });
  const filename = `${randomUUID()}.${type.extension}`;
  await writeFile(path.join(slipDir, filename), req.file.buffer, { flag: 'wx' });
  const previousFile = existing.slipFile;
  existing.slipFile = filename;
  existing.slipOriginalName = String(req.file.originalname || filename).slice(0, 180);
  existing.slipMimeType = type.mimeType;
  existing.slipUploadedAt = new Date();
  existing.recordType = existing.medicines?.length ? 'combined' : 'handwritten_scan';
  if (typeof req.body.notes === 'string') existing.notes = req.body.notes.trim().slice(0, maxText.notes);
  if (typeof req.body.diagnosis === 'string' && req.body.diagnosis.trim()) {
    existing.diagnosis = req.body.diagnosis.trim().slice(0, maxText.diagnosis);
  }
  await existing.save();
  if (previousFile) {
    try {
      await unlink(path.join(slipDir, path.basename(previousFile)));
    } catch (error) {
      if (error.code !== 'ENOENT') console.error('Unable to remove replaced prescription slip', { name: error.name, code: error.code });
    }
  }
  res.json(await existing.populate([
    { path: 'patientId', select: 'name patientId age ageMonths gender phone relationName cnic address' },
    { path: 'doctorId', select: 'name specialization' },
    { path: 'appointmentId', select: 'tokenNumber startsAt status patientName patientPhone visitType visitNumber relationName patientCnic patientAddress' },
  ]));
}));

router.get('/:id/slip', asyncRoute(async (req, res) => {
  if (!isObjectId(req.params.id)) return res.status(400).json({ message: 'Prescription ID is invalid.' });
  const prescription = await Prescription.findOne({ _id: req.params.id, clinicId: req.user.clinicId });
  if (!prescription?.slipFile) return res.status(404).json({ message: 'Scanned prescription slip not found.' });
  if (prescription.slipMimeType) res.type(prescription.slipMimeType);
  res.sendFile(path.join(slipDir, path.basename(prescription.slipFile)), (error) => {
    if (error && !res.headersSent) res.status(404).json({ message: 'Prescription slip file not found.' });
  });
}));

router.delete('/:id/slip', allow('clinic_admin', 'staff'), asyncRoute(async (req, res) => {
  if (!isObjectId(req.params.id)) return res.status(400).json({ message: 'Prescription ID is invalid.' });
  const prescription = await Prescription.findOne({ _id: req.params.id, clinicId: req.user.clinicId });
  if (!prescription?.slipFile) return res.status(404).json({ message: 'Scanned prescription slip not found.' });
  const previousFile = prescription.slipFile;
  prescription.slipFile = '';
  prescription.slipOriginalName = '';
  prescription.slipMimeType = '';
  prescription.slipUploadedAt = null;
  if (prescription.medicines?.length) prescription.recordType = 'digital';
  await prescription.save();
  try {
    await unlink(path.join(slipDir, path.basename(previousFile)));
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('Unable to delete prescription slip file', { name: error.name, code: error.code });
  }
  res.json({ message: 'Scanned slip removed.' });
}));

async function createPrescriptionRecord(req, res, requireSlipFile) {
  const { patientId, doctorId, appointmentId } = req.body;
  if (!patientId && !appointmentId) {
    sendValidationError(res, { patientId: 'Select a patient or visit for the prescription.' });
    return null;
  }
  let appointment = null;
  if (appointmentId) {
    if (!isObjectId(appointmentId)) {
      sendValidationError(res, { appointmentId: 'Appointment ID is invalid.' });
      return null;
    }
    appointment = await Appointment.findOne({ _id: appointmentId, clinicId: req.user.clinicId });
    if (!appointment) {
      res.status(400).json({ message: 'Appointment not found in this clinic.' });
      return null;
    }
  }

  const resolvedPatientId = patientId || (appointment?.patientId ? appointment.patientId.toString() : '');
  const resolvedDoctorId = doctorId || (appointment?.doctorId ? appointment.doctorId.toString() : '');
  if (!isObjectId(resolvedDoctorId)) {
    sendValidationError(res, { doctorId: 'Select an active doctor from this clinic.' });
    return null;
  }
  if (resolvedPatientId && !isObjectId(resolvedPatientId)) {
    sendValidationError(res, { patientId: 'Patient ID is invalid.' });
    return null;
  }

  const [patient, doctor] = await Promise.all([
    resolvedPatientId ? Patient.findOne({ _id: resolvedPatientId, clinicId: req.user.clinicId }).select('_id name') : Promise.resolve(null),
    Doctor.findOne({ _id: resolvedDoctorId, clinicId: req.user.clinicId }).select('_id isActive'),
  ]);
  if (resolvedPatientId && !patient) {
    res.status(400).json({ message: 'Patient not found in this clinic.' });
    return null;
  }
  if (!doctor || (!appointment && !doctor.isActive)) {
    sendValidationError(res, { doctorId: 'Select an active doctor from this clinic.' });
    return null;
  }
  if (appointment && resolvedPatientId && appointment.patientId && appointment.patientId.toString() !== resolvedPatientId) {
    res.status(400).json({ message: 'The appointment belongs to a different patient.' });
    return null;
  }
  if (appointment && doctorId && appointment.doctorId && appointment.doctorId.toString() !== resolvedDoctorId) {
    res.status(400).json({ message: 'The appointment belongs to a different doctor.' });
    return null;
  }

  let parsedMedicines;
  let parsedVitals;
  try {
    parsedMedicines = parseJsonField(req.body.medicines, []);
    parsedVitals = parseJsonField(req.body.vitals, {});
  } catch (error) {
    res.status(400).json({ message: error.message });
    return null;
  }

  let slipFile = '';
  let slipOriginalName = '';
  let slipMimeType = '';
  let slipUploadedAt = null;

  if (requireSlipFile && !req.file) {
    sendValidationError(res, { slip: 'Upload or capture a photo/scan of the handwritten prescription slip.' });
    return null;
  }

  if (req.file) {
    const type = validSlipFile(req.file);
    if (!type) {
      sendValidationError(res, { slip: 'Prescription slip must be a valid JPEG, PNG, WebP image or PDF.' });
      return null;
    }
    await mkdir(slipDir, { recursive: true });
    slipFile = `${randomUUID()}.${type.extension}`;
    await writeFile(path.join(slipDir, slipFile), req.file.buffer, { flag: 'wx' });
    slipOriginalName = String(req.file.originalname || slipFile).slice(0, 180);
    slipMimeType = type.mimeType;
    slipUploadedAt = new Date();
  }

  const medicines = Array.isArray(parsedMedicines)
    ? parsedMedicines.map((item) => ({
      name: typeof item?.name === 'string' ? item.name.trim() : '',
      dosage: typeof item?.dosage === 'string' ? item.dosage.trim() : '',
      timing: item?.timing,
      duration: typeof item?.duration === 'string' ? item.duration.trim() : '',
    }))
    : [];

  const allowEmptyMedicines = Boolean(slipFile || req.body.recordType === 'handwritten_scan');
  if (!allowEmptyMedicines && (medicines.length < 1 || medicines.length > 50)) {
    if (slipFile) await safeUnlink(slipFile);
    sendValidationError(res, { medicines: 'Add between 1 and 50 medicines or attach a scanned prescription slip.' });
    return null;
  }
  if (medicines.length > 50 || medicines.some((item) => !item.name || item.name.length > 120 || !item.dosage || item.dosage.length > 80
    || !timings.includes(item.timing) || !item.duration || item.duration.length > 80)) {
    if (slipFile) await safeUnlink(slipFile);
    sendValidationError(res, { medicines: 'Check each medicine name, dosage pattern, meal timing, and duration.' });
    return null;
  }
  const medicineErrors = validateMedicineRows(medicines, timings);
  if (medicines.length && Object.keys(medicineErrors).length) {
    if (slipFile) await safeUnlink(slipFile);
    return sendValidationError(res, medicineErrors);
  }

  for (const field of Object.keys(maxText)) {
    if (req.body[field] !== undefined && (typeof req.body[field] !== 'string' || req.body[field].length > maxText[field])) {
      if (slipFile) await safeUnlink(slipFile);
      sendValidationError(res, { [field]: `${field} must be text no longer than ${maxText[field]} characters.` });
      return null;
    }
  }

  const followUp = req.body.nextFollowUpAt
    ? /^\d{4}-\d{2}-\d{2}$/.test(req.body.nextFollowUpAt)
      ? new Date(`${req.body.nextFollowUpAt}T00:00:00+05:00`)
      : new Date(req.body.nextFollowUpAt)
    : null;
  if (req.body.nextFollowUpAt && dateError(req.body.nextFollowUpAt)) {
    if (slipFile) await safeUnlink(slipFile);
    sendValidationError(res, { nextFollowUpAt: 'Follow-up date is invalid.' });
    return null;
  }

  const validatedVitals = validateVitalsRules(parsedVitals || {});
  if (!validatedVitals.values) {
    if (slipFile) await safeUnlink(slipFile);
    return sendValidationError(res, validatedVitals.fieldErrors, 'Correct the vital sign values.');
  }
  const vitals = validatedVitals.values;

  if (req.body.patientName !== undefined && personNameError(req.body.patientName, { required: false })) {
    if (slipFile) await safeUnlink(slipFile);
    return sendValidationError(res, { patientName: 'Enter a valid patient name.' });
  }

  const recordType = slipFile
    ? (medicines.length ? 'combined' : 'handwritten_scan')
    : 'digital';

  try {
    const prescription = await Prescription.create({
      clinicId: req.user.clinicId,
      patientId: patient?._id,
      patientName: patient?.name || appointment?.patientName || normalizePersonName(req.body.patientName || ''),
      doctorId: doctor._id,
      appointmentId: appointment?._id,
      recordType,
      vitals,
      complaints: (req.body.complaints || '').trim(),
      diagnosis: (req.body.diagnosis || '').trim(),
      medicines,
      advice: (req.body.advice || '').trim(),
      notes: (req.body.notes || '').trim(),
      nextFollowUpAt: followUp,
      slipFile,
      slipOriginalName,
      slipMimeType,
      slipUploadedAt,
      createdBy: req.user._id,
    });
    return await prescription.populate([
      { path: 'patientId', select: 'name patientId age ageMonths gender phone relationName cnic address' },
      { path: 'doctorId', select: 'name specialization' },
      { path: 'appointmentId', select: 'tokenNumber startsAt status patientName patientPhone visitType visitNumber relationName patientCnic patientAddress' },
    ]);
  } catch (error) {
    if (slipFile) await safeUnlink(slipFile);
    throw error;
  }
}

async function safeUnlink(filename) {
  try {
    await unlink(path.join(slipDir, path.basename(filename)));
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('Unable to remove temporary prescription slip', { name: error.name, code: error.code });
    }
  }
}

function receiveSlip(req, res, next) {
  if (!req.is('multipart/form-data')) return next();
  upload.single('slip')(req, res, (error) => {
    if (error?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ message: 'Prescription slip must be 8 MB or smaller.' });
    if (error) return next(error);
    next();
  });
}

function validSlipFile(file) {
  const { buffer, mimetype } = file;
  const extension = path.extname(file.originalname || '').toLowerCase();
  if (!buffer || buffer.length < 4) return null;
  if (mimetype === 'application/pdf' && extension === '.pdf' && buffer.subarray(0, 5).toString() === '%PDF-') return { extension: 'pdf', mimeType: 'application/pdf' };
  if (mimetype === 'image/png' && extension === '.png' && buffer.length >= 8
    && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return { extension: 'png', mimeType: 'image/png' };
  if (mimetype === 'image/jpeg' && ['.jpg', '.jpeg'].includes(extension) && buffer.length >= 3
    && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { extension: 'jpg', mimeType: 'image/jpeg' };
  if (mimetype === 'image/webp' && extension === '.webp' && buffer.length >= 12
    && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return { extension: 'webp', mimeType: 'image/webp' };
  return null;
}

function parseJsonField(value, defaultValue) {
  if (value === undefined || value === '') return defaultValue;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    throw new Error('A structured prescription field contains invalid JSON.');
  }
}

function isObjectId(value) {
  return typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);
}

export default router;
