import { Router } from 'express';
import {
  Appointment, AppointmentTokenCounter, Counter, Doctor, Income, Patient, Prescription, disposalOptions,
} from '../../models/index.js';
import { allow } from '../../middleware/auth.js';
import { asyncRoute, validateObjectIdParam } from '../../middleware/sanitize.js';
import { clinicDateKey, clinicDayBounds, clinicLocalDateTimeInput } from '../../utils/clinicTime.js';
import {
  allowedGenders, dateError, normalizePakistaniCnic, normalizePakistaniPhone,
  normalizePersonName, normalizeRelationName, numberError, personNameError,
  relationNameError, sendValidationError,
} from '../../utils/validation.js';
import { syncAppointmentToPhcRegister } from '../phc-registers/sync.js';

const router = Router();
router.param('id', validateObjectIdParam('id'));
const statuses = ['Confirmed', 'Waiting', 'In Consultation', 'Completed', 'Cancelled'];
const visitTypes = ['OPD', 'Emergency'];
const genders = allowedGenders;

router.get('/doctors', asyncRoute(async (req, res) => {
  const doctors = await Doctor.find({ clinicId: req.user.clinicId, isActive: true })
    .select('name specialization consultationFee scheduleSlots')
    .sort({ name: 1 });
  res.json(doctors);
}));

router.get('/next-slot', asyncRoute(async (req, res) => {
  const { doctorId, date, patientId } = req.query;
  if (doctorId !== undefined && !isObjectId(String(doctorId))) return res.status(400).json({ message: 'Doctor ID is invalid.' });
  if (patientId !== undefined && !isObjectId(String(patientId))) return res.status(400).json({ message: 'Patient ID is invalid.' });
  if (date !== undefined && (dateError(date) || !/^\d{4}-\d{2}-\d{2}$/.test(date))) return res.status(400).json({ message: 'Enter a valid clinic date.' });
  let doctor = null;
  if (doctorId && isObjectId(String(doctorId))) {
    doctor = await Doctor.findOne({ _id: doctorId, clinicId: req.user.clinicId, isActive: true })
      .select('name scheduleSlots consultationFee');
  }
  const dateKey = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? date
    : clinicDateKey(new Date());

  const [slotInfo, nextVisitNumber] = await Promise.all([
    doctor ? computeNextOpdSlot(req.user.clinicId, doctor, dateKey) : Promise.resolve(null),
    patientId && isObjectId(String(patientId))
      ? Appointment.countDocuments({ clinicId: req.user.clinicId, patientId, status: { $ne: 'Cancelled' } }).then((count) => String(count + 1))
      : Promise.resolve('1'),
  ]);

  res.json({
    dateKey,
    ...(slotInfo ? {
      startsAt: slotInfo.startsAt.toISOString(),
      localDateTime: toLocalDateTimeInput(slotInfo.startsAt),
      opdQueueCount: slotInfo.opdQueueCount,
    } : {}),
    nextVisitNumber,
  });
}));

router.get('/', asyncRoute(async (req, res) => {
  const filter = { clinicId: req.user.clinicId };
  if (req.query.status !== undefined) {
    if (!statuses.includes(req.query.status)) return res.status(400).json({ message: 'Appointment status is invalid.' });
    filter.status = req.query.status === 'Waiting'
      ? { $in: ['Waiting', 'Confirmed'] }
      : req.query.status;
  }
  if (req.query.visitType !== undefined) {
    if (!visitTypes.includes(req.query.visitType)) return res.status(400).json({ message: 'Visit type must be OPD or Emergency.' });
    filter.visitType = req.query.visitType;
  }
  if (req.query.date !== undefined) {
    if (dateError(req.query.date) || !/^\d{4}-\d{2}-\d{2}$/.test(req.query.date)) {
      return res.status(400).json({ message: 'Appointment date must be a valid YYYY-MM-DD date.' });
    }
    const { start, end } = clinicDayBounds(req.query.date);
    filter.startsAt = { $gte: start, $lt: end };
  }
  if (req.query.followUpDays !== undefined) {
    const days = Number(req.query.followUpDays);
    if (!Number.isInteger(days) || days < 1 || days > 90) {
      return res.status(400).json({ message: 'Follow-up days must be a whole number between 1 and 90.' });
    }
    if (req.query.status !== undefined && req.query.status !== 'Completed') {
      return res.status(400).json({ message: 'Follow-up searches are limited to completed visits.' });
    }
    const from = clinicDayBounds(clinicDateKey()).start;
    const to = new Date(from);
    to.setUTCDate(to.getUTCDate() + days + 1);
    filter.status = 'Completed';
    filter.nextFollowUpAt = { $gte: from, $lt: to };
  }
  if (req.query.search) {
    const term = String(req.query.search).trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = ['patientName', 'doctorName', 'patientCnic', 'patientPhone', 'relationName'].map((key) => ({ [key]: { $regex: term, $options: 'i' } }));
  }
  const sort = req.query.followUpDays ? { nextFollowUpAt: 1 } : req.query.date ? { tokenNumber: 1 } : { startsAt: -1 };
  const rows = await Appointment.find(filter)
    .populate('patientId', 'patientId age ageMonths gender phone relationName cnic address')
    .sort(sort)
    .limit(req.query.followUpDays ? 200 : 500)
    .lean();
  const appointmentIds = rows.map((row) => row._id);
  const prescriptions = appointmentIds.length
    ? await Prescription.find({ clinicId: req.user.clinicId, appointmentId: { $in: appointmentIds } })
      .select('appointmentId slipFile recordType createdAt')
      .sort({ createdAt: -1 })
      .lean()
    : [];
  const rxByAppointment = new Map();
  for (const rx of prescriptions) {
    const key = rx.appointmentId?.toString();
    if (!key) continue;
    const summary = rxByAppointment.get(key) || { count: 0, hasSlip: false, latestPrescriptionId: rx._id };
    summary.count += 1;
    if (rx.slipFile) summary.hasSlip = true;
    rxByAppointment.set(key, summary);
  }
  res.json(rows.map((row) => ({
    ...row,
    prescriptionSummary: rxByAppointment.get(row._id.toString()) || { count: 0, hasSlip: false, latestPrescriptionId: null },
  })));
}));

router.post('/', asyncRoute(async (req, res) => {
  const {
    patientId, patientName, relationName, patientAge, patientAgeMonths, patientGender,
    patientCnic, patientPhone, patientAddress, disposal,
    doctorId, startsAt, notes, slotMode = 'queue',
  } = req.body;
  const visitType = req.body.visitType === undefined ? 'OPD' : req.body.visitType;
  if (!visitTypes.includes(visitType)) return sendValidationError(res, { visitType: 'Visit type must be OPD or Emergency.' });

  const requestedStatus = req.body.status === undefined ? 'Waiting' : req.body.status;
  if (!['Waiting', 'Confirmed'].includes(requestedStatus)) {
    return sendValidationError(res, { status: 'New visits must start in the Waiting queue.' });
  }
  if (disposal !== undefined && disposal !== '' && !disposalOptions.includes(disposal)) {
    return sendValidationError(res, { disposal: 'Choose a valid disposal outcome.' });
  }
  if (patientGender !== undefined && patientGender !== '' && !genders.includes(patientGender)) {
    return sendValidationError(res, { patientGender: 'Choose Female, Male, or Other.' });
  }
  if (!['queue', 'scheduled'].includes(slotMode)) {
    return sendValidationError(res, { slotMode: 'Choose queue or scheduled appointment mode.' });
  }
  if (startsAt !== undefined && startsAt !== '' && dateError(startsAt)) {
    return sendValidationError(res, { startsAt: 'Enter a valid appointment date and time.' });
  }
  if (visitType === 'Emergency' && slotMode === 'scheduled') {
    return sendValidationError(res, { slotMode: 'Emergency visits use the current time and cannot be scheduled.' });
  }
  if (visitType === 'OPD' && slotMode === 'scheduled' && !startsAt) {
    return sendValidationError(res, { startsAt: 'Choose a scheduled appointment date and time.' });
  }
  if (!isObjectId(doctorId)) return sendValidationError(res, { doctorId: 'Select a valid doctor for this checkup / appointment.' });
  const doctor = await Doctor.findOne({ _id: doctorId, clinicId: req.user.clinicId, isActive: true });
  if (!doctor) return sendValidationError(res, { doctorId: 'Select an active doctor from this clinic.' });

  let patient = null;
  if (patientId) {
    if (!isObjectId(patientId)) return sendValidationError(res, { patientId: 'Patient ID is invalid.' });
    patient = await Patient.findOne({ _id: patientId, clinicId: req.user.clinicId });
    if (!patient) return sendValidationError(res, { patientId: 'Patient not found in this clinic.' });
  }

  const rawName = patientName ?? patient?.name ?? '';
  const rawRelation = relationName ?? patient?.relationName ?? '';
  const nameError = personNameError(rawName);
  const relationError = relationNameError(rawRelation);
  if (nameError || relationError) {
    const fieldErrors = {};
    if (nameError) fieldErrors.patientName = nameError;
    if (relationError) fieldErrors.relationName = relationError;
    return sendValidationError(res, fieldErrors);
  }
  const name = normalizePersonName(rawName);
  const cleanPhone = normalizePakistaniPhone(patientPhone ?? patient?.phone ?? '');
  const cleanRelation = normalizeRelationName(rawRelation);
  const rawCnic = patientCnic ?? patient?.cnic ?? '';
  const cleanCnic = rawCnic ? normalizePakistaniCnic(rawCnic) : '';
  const cleanAddress = String(patientAddress ?? patient?.address ?? '').trim();
  const cleanGender = patientGender || patient?.gender || '';

  const identityErrors = {};
  if (!cleanPhone) identityErrors.patientPhone = 'Enter an 11-digit Pakistani mobile number starting with 03.';
  if (rawCnic && !cleanCnic) identityErrors.patientCnic = 'Enter exactly 13 CNIC digits.';
  if (cleanGender && !genders.includes(cleanGender)) identityErrors.patientGender = 'Choose Female, Male, or Other.';
  if (Object.keys(identityErrors).length) return sendValidationError(res, identityErrors);

  const rawAge = patientAge !== undefined && patientAge !== '' ? patientAge : patient?.age;
  const parsedAge = rawAge === undefined || rawAge === '' ? undefined : Number(rawAge);
  const ageError = rawAge === undefined || rawAge === '' ? '' : numberError(rawAge, { min: 0, max: 130, integer: true });
  if (ageError) return sendValidationError(res, { patientAge: 'Age must be a whole number from 0 to 130.' });
  const rawAgeMonths = patientAgeMonths !== undefined && patientAgeMonths !== ''
    ? patientAgeMonths
    : (patient?.ageMonths ?? 0);
  const parsedAgeMonths = Number(rawAgeMonths);
  if (parsedAge !== undefined && numberError(rawAgeMonths, { min: 0, max: 11, integer: true })) {
    return sendValidationError(res, { patientAgeMonths: 'Additional age months must be a whole number from 0 to 11.' });
  }

  const rawConsultationFee = req.body.consultationFee === undefined || req.body.consultationFee === ''
    ? doctor.consultationFee
    : req.body.consultationFee;
  const consultationFee = req.body.consultationFee === undefined || req.body.consultationFee === ''
    ? doctor.consultationFee
    : Number(req.body.consultationFee);
  if (numberError(rawConsultationFee)) {
    return sendValidationError(res, { consultationFee: 'Consultation fee must be a non-negative amount.' });
  }
  const paymentStatus = req.body.paymentStatus === undefined ? 'Unpaid' : req.body.paymentStatus;
  if (!['Paid', 'Unpaid'].includes(paymentStatus)) return sendValidationError(res, { paymentStatus: 'Choose Paid or Unpaid.' });

  // Determine visit date/time according to OPD (30-min slots or scheduled) vs Emergency (immediate current time)
  let date;
  let tokenDate;
  if (visitType === 'Emergency') {
    date = new Date();
    tokenDate = clinicDateKey(date);
    // Avoid exact millisecond collision with an active Confirmed appointment for the same doctor
    while (await Appointment.exists({
      clinicId: req.user.clinicId, doctorId: doctor._id, startsAt: date,
      status: { $in: ['Confirmed', 'Waiting', 'In Consultation'] },
    })) {
      date = new Date(date.getTime() + 1000);
    }
  } else if (slotMode === 'queue' || !startsAt) {
    const requestedDate = startsAt ? new Date(startsAt) : new Date();
    tokenDate = startsAt && !Number.isNaN(requestedDate.getTime())
      ? dateKeyFrom(startsAt, requestedDate)
      : clinicDateKey(new Date());
    const slotInfo = await computeNextOpdSlot(req.user.clinicId, doctor, tokenDate);
    date = slotInfo.startsAt;
  } else {
    date = new Date(startsAt);
    if (dateError(startsAt)) return sendValidationError(res, { startsAt: 'Enter a valid appointment date and time.' });
    date.setSeconds(0, 0);
    if (date < new Date()) return sendValidationError(res, { startsAt: 'Scheduled appointment must be in the future.' });
    tokenDate = dateKeyFrom(startsAt, date);
    if (req.body.autoAdjustSlot === true) {
      while (await Appointment.exists({
        clinicId: req.user.clinicId, doctorId: doctor._id, startsAt: date,
        status: { $in: ['Confirmed', 'Waiting', 'In Consultation'] },
      })) {
        date = new Date(date.getTime() + 30 * 60 * 1000);
      }
      tokenDate = clinicDateKey(date);
    }
  }

  // Keep the visit and the patient record in sync, even when the Patients module is hidden.
  let createdPatientForVisit = false;
  if (patient) {
    const patientPatch = {};
    if (name !== patient.name) patientPatch.name = name;
    if (cleanRelation !== patient.relationName) patientPatch.relationName = cleanRelation;
    if (cleanCnic !== patient.cnic) patientPatch.cnic = cleanCnic;
    if (cleanAddress !== patient.address) patientPatch.address = cleanAddress;
    if (cleanPhone !== patient.phone) patientPatch.phone = cleanPhone;
    if (parsedAge !== undefined && parsedAge !== patient.age) patientPatch.age = parsedAge;
    if (parsedAge !== undefined && parsedAgeMonths !== patient.ageMonths) patientPatch.ageMonths = parsedAgeMonths;
    if (cleanGender && cleanGender !== patient.gender) patientPatch.gender = cleanGender;
    if (Object.keys(patientPatch).length) {
      await Patient.updateOne({ _id: patient._id, clinicId: req.user.clinicId }, { $set: patientPatch });
    }
  } else {
    const year = Number(clinicDateKey(new Date()).slice(0, 4));
    const counter = await Counter.findOneAndUpdate(
      { clinicId: req.user.clinicId, year },
      { $inc: { value: 1 } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    patient = await Patient.create({
      clinicId: req.user.clinicId,
      patientId: `PAT-${year}-${String(counter.value).padStart(4, '0')}`,
      name,
      relationName: cleanRelation,
      cnic: cleanCnic,
      phone: cleanPhone,
      address: cleanAddress,
      ...(parsedAge !== undefined ? { age: parsedAge, ageMonths: parsedAgeMonths } : {}),
      ...(cleanGender ? { gender: cleanGender } : {}),
    });
    createdPatientForVisit = true;
  }

  const computedVisitNumber = String((await Appointment.countDocuments({
    clinicId: req.user.clinicId,
    patientId: patient._id,
    status: { $ne: 'Cancelled' },
  })) + 1);

  let appointmentCreated = false;
  try {
    const tokenNumber = await nextTokenNumber(req.user.clinicId, tokenDate);
    const appointment = await Appointment.create({
      clinicId: req.user.clinicId,
      patientId: patient?._id,
      visitType,
      patientName: name,
      relationName: cleanRelation,
      ...(parsedAge !== undefined ? { patientAge: parsedAge, patientAgeMonths: parsedAgeMonths } : {}),
      ...(cleanGender ? { patientGender: cleanGender } : {}),
      patientCnic: cleanCnic,
      patientPhone: cleanPhone,
      patientAddress: cleanAddress,
      visitNumber: computedVisitNumber,
      disposal: disposal || '',
      doctorId: doctor._id,
      doctorName: doctor.name,
      startsAt: date,
      tokenDate,
      tokenNumber,
      consultationFee,
      paymentStatus,
      status: requestedStatus,
      notes: typeof notes === 'string' ? notes.trim() : '',
    });
    appointmentCreated = true;

    await Promise.all([
      syncConsultationIncome(appointment),
      syncAppointmentToPhcRegister(appointment, req.user._id, patient?.patientId || ''),
    ]);

    const populated = await Appointment.findById(appointment._id)
      .populate('patientId', 'patientId age ageMonths gender phone relationName cnic address')
      .lean();
    res.status(201).json({
      ...populated,
      prescriptionSummary: { count: 0, hasSlip: false, latestPrescriptionId: null },
    });
  } catch (error) {
    if (!appointmentCreated && createdPatientForVisit) {
      await Patient.deleteOne({ _id: patient._id, clinicId: req.user.clinicId });
    }
    if (error.code === 11000) return res.status(409).json({ message: 'This doctor already has a confirmed appointment at that time' });
    throw error;
  }
}));

router.patch('/:id', allow('clinic_admin', 'staff'), asyncRoute(async (req, res) => {
  const updates = {};
  if (req.body.status !== undefined) {
    if (!statuses.includes(req.body.status)) return sendValidationError(res, { status: 'Choose a valid appointment status.' });
    updates.status = req.body.status;
  }
  if (req.body.visitType !== undefined) {
    if (!visitTypes.includes(req.body.visitType)) return sendValidationError(res, { visitType: 'Visit type must be OPD or Emergency.' });
    updates.visitType = req.body.visitType;
  }
  if (req.body.disposal !== undefined) {
    if (req.body.disposal !== '' && !disposalOptions.includes(req.body.disposal)) {
      return sendValidationError(res, { disposal: 'Choose a valid disposal outcome.' });
    }
    updates.disposal = req.body.disposal;
  }
  for (const textField of ['notes', 'relationName', 'patientCnic', 'patientPhone', 'patientAddress', 'visitNumber', 'patientName']) {
    if (req.body[textField] !== undefined) {
      if (typeof req.body[textField] !== 'string') return sendValidationError(res, { [textField]: `${textField} must be text.` });
      const maxLength = textField === 'notes' || textField === 'patientAddress' ? 2000 : 120;
      if (req.body[textField].length > maxLength) return sendValidationError(res, { [textField]: `${textField} must be ${maxLength} characters or fewer.` });
      if (textField === 'visitNumber' && !/^[1-9]\d{0,8}$/.test(req.body[textField])) {
        return sendValidationError(res, { visitNumber: 'Visit number must be a positive whole number.' });
      }
      if (textField === 'notes' && req.body[textField].length > 2000) return sendValidationError(res, { notes: 'Visit notes must be 2000 characters or fewer.' });
      updates[textField] = req.body[textField].trim();
    }
  }
  if (updates.patientName !== undefined) {
    const invalidName = personNameError(updates.patientName);
    if (invalidName) return sendValidationError(res, { patientName: invalidName });
    updates.patientName = normalizePersonName(updates.patientName);
  }
  if (updates.relationName !== undefined) {
    const invalidRelation = relationNameError(updates.relationName);
    if (invalidRelation) return sendValidationError(res, { relationName: invalidRelation });
    updates.relationName = normalizeRelationName(updates.relationName);
  }
  if (updates.patientPhone !== undefined) {
    updates.patientPhone = normalizePakistaniPhone(updates.patientPhone);
    if (!updates.patientPhone) return sendValidationError(res, { patientPhone: 'Enter an 11-digit Pakistani mobile number starting with 03.' });
  }
  if (updates.patientCnic) {
    updates.patientCnic = normalizePakistaniCnic(updates.patientCnic);
    if (!updates.patientCnic) return sendValidationError(res, { patientCnic: 'Enter exactly 13 CNIC digits.' });
  }
  if (req.body.patientGender !== undefined) {
    if (!genders.includes(req.body.patientGender)) return sendValidationError(res, { patientGender: 'Choose Female, Male, or Other.' });
    updates.patientGender = req.body.patientGender;
  }
  if (req.body.patientAge !== undefined && req.body.patientAge !== '') {
    const age = Number(req.body.patientAge);
    if (numberError(req.body.patientAge, { min: 0, max: 130, integer: true })) return sendValidationError(res, { patientAge: 'Age must be a whole number from 0 to 130.' });
    updates.patientAge = age;
  }
  if (req.body.patientAgeMonths !== undefined && req.body.patientAgeMonths !== '') {
    const ageMonths = Number(req.body.patientAgeMonths);
    if (numberError(req.body.patientAgeMonths, { min: 0, max: 11, integer: true })) {
      return sendValidationError(res, { patientAgeMonths: 'Additional age must be a whole number from 0 to 11.' });
    }
    updates.patientAgeMonths = ageMonths;
  }
  if (req.body.startsAt !== undefined) {
    const date = new Date(req.body.startsAt);
    if (dateError(req.body.startsAt)) return sendValidationError(res, { startsAt: 'Enter a valid appointment date and time.' });
    date.setSeconds(0, 0);
    updates.startsAt = date;
    updates.tokenDate = dateKeyFrom(req.body.startsAt, date);
  }
  if (req.body.consultationFee !== undefined) {
    const fee = Number(req.body.consultationFee);
    if (numberError(req.body.consultationFee)) return sendValidationError(res, { consultationFee: 'Consultation fee must be a non-negative amount.' });
    updates.consultationFee = fee;
  }
  if (req.body.paymentStatus !== undefined) {
    if (!['Paid', 'Unpaid'].includes(req.body.paymentStatus)) return sendValidationError(res, { paymentStatus: 'Choose Paid or Unpaid.' });
    updates.paymentStatus = req.body.paymentStatus;
  }
  if (req.body.notes !== undefined && (typeof req.body.notes !== 'string' || req.body.notes.length > 2000)) {
    return sendValidationError(res, { notes: 'Visit notes must be 2000 characters or fewer.' });
  }
  if (req.body.nextFollowUpAt !== undefined) {
    if (req.body.nextFollowUpAt === '' || req.body.nextFollowUpAt === null) updates.nextFollowUpAt = null;
    else {
      const followUpDate = /^\d{4}-\d{2}-\d{2}$/.test(req.body.nextFollowUpAt)
        ? new Date(`${req.body.nextFollowUpAt}T00:00:00+05:00`)
        : new Date(req.body.nextFollowUpAt);
      if (dateError(req.body.nextFollowUpAt)) return sendValidationError(res, { nextFollowUpAt: 'Enter a valid follow-up date.' });
      updates.nextFollowUpAt = followUpDate;
    }
  }
  try {
    const existing = await Appointment.findOne({ _id: req.params.id, clinicId: req.user.clinicId });
    if (!existing) return res.status(404).json({ message: 'Appointment not found' });
    const currentStatus = existing.status === 'Confirmed' ? 'Waiting' : existing.status;
    if (updates.status === 'In Consultation' && !['Waiting', 'In Consultation'].includes(currentStatus)) {
      return sendValidationError(res, { status: 'Only waiting visits can move into consultation.' });
    }
    if (updates.status === 'Completed' && currentStatus !== 'In Consultation') {
      return sendValidationError(res, { status: 'Move the visit into consultation before completing it.' });
    }
    if (updates.status === 'Cancelled' && currentStatus === 'Completed') {
      return sendValidationError(res, { status: 'Completed visits cannot be cancelled.' });
    }
    const finalDisposal = updates.disposal !== undefined ? updates.disposal : existing.disposal;
    if ((updates.status === 'Completed' || existing.status === 'Completed') && !finalDisposal) {
      return sendValidationError(res, { disposal: 'Select a disposal before completing the checkup.' });
    }
    if (updates.tokenDate !== undefined && updates.tokenDate !== existing.tokenDate) {
      updates.tokenNumber = await nextTokenNumber(req.user.clinicId, updates.tokenDate);
    }
    if (updates.status === 'Completed' && existing.status !== 'Completed') updates.completedAt = new Date();
    const appointment = await Appointment.findOneAndUpdate(
      { _id: existing._id, clinicId: req.user.clinicId }, updates, { new: true, runValidators: true },
    );
    if (existing.patientId) {
      const patientUpdates = {};
      for (const [appointmentField, patientField] of Object.entries({
        patientName: 'name',
        relationName: 'relationName',
        patientAge: 'age',
        patientAgeMonths: 'ageMonths',
        patientGender: 'gender',
        patientCnic: 'cnic',
        patientPhone: 'phone',
        patientAddress: 'address',
      })) {
        if (updates[appointmentField] !== undefined) patientUpdates[patientField] = updates[appointmentField];
      }
      if (Object.keys(patientUpdates).length) {
        await Patient.updateOne(
          { _id: existing.patientId, clinicId: req.user.clinicId },
          { $set: patientUpdates },
          { runValidators: true },
        );
      }
    }
    await Promise.all([
      syncConsultationIncome(appointment),
      syncAppointmentToPhcRegister(appointment, req.user._id),
    ]);
    res.json(appointment);
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'This doctor already has a confirmed appointment at that time' });
    throw error;
  }
}));

async function computeNextOpdSlot(clinicId, doctor, dateKey) {
  const existing = await Appointment.find({
    clinicId,
    doctorId: doctor._id,
    tokenDate: dateKey,
    status: { $ne: 'Cancelled' },
  }).select('startsAt visitType status').sort({ startsAt: 1 }).lean();

  const slotDate = new Date(`${dateKey}T09:00:00+05:00`);
  const dayName = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Karachi', weekday: 'long' }).format(slotDate);
  const scheduleForDay = doctor.scheduleSlots?.find((slot) => slot.day === dayName);
  if (scheduleForDay?.start) {
    const scheduledDate = new Date(`${dateKey}T${scheduleForDay.start}:00+05:00`);
    slotDate.setTime(scheduledDate.getTime());
  }

  const now = new Date();
  if (dateKey === clinicDateKey(now)) {
    const roundedNow = new Date(now);
    const mins = roundedNow.getMinutes();
    const remainder = mins % 30;
    if (remainder !== 0 || roundedNow.getSeconds() > 0) {
      roundedNow.setMinutes(mins + (30 - remainder), 0, 0);
    } else {
      roundedNow.setSeconds(0, 0);
    }
    if (roundedNow > slotDate) slotDate.setTime(roundedNow.getTime());
  }

  const opdAppointments = existing.filter((item) => item.visitType !== 'Emergency');
  if (opdAppointments.length > 0) {
    const latestOpd = new Date(opdAppointments[opdAppointments.length - 1].startsAt);
    latestOpd.setSeconds(0, 0);
    const nextAfterLatest = new Date(latestOpd.getTime() + 30 * 60 * 1000);
    if (nextAfterLatest > slotDate) slotDate.setTime(nextAfterLatest.getTime());
  }

  const occupiedConfirmed = new Set(
    existing
      .filter((item) => ['Confirmed', 'Waiting', 'In Consultation'].includes(item.status))
      .map((item) => {
        const dt = new Date(item.startsAt);
        dt.setSeconds(0, 0);
        return dt.getTime();
      }),
  );

  let candidate = new Date(slotDate);
  while (occupiedConfirmed.has(candidate.getTime())) {
    candidate = new Date(candidate.getTime() + 30 * 60 * 1000);
  }

  return { startsAt: candidate, opdQueueCount: opdAppointments.length };
}

async function nextTokenNumber(clinicId, tokenDate) {
  const latestAppointment = await Appointment.findOne({ clinicId, tokenDate })
    .sort({ tokenNumber: -1 })
    .select('tokenNumber')
    .lean();
  const existingMax = latestAppointment?.tokenNumber || 0;
  const filter = { clinicId, dateKey: tokenDate };
  const increment = [
    { $set: {
      clinicId,
      dateKey: tokenDate,
      value: { $add: [{ $max: [{ $ifNull: ['$value', 0] }, existingMax] }, 1] },
    } },
  ];
  try {
    const counter = await AppointmentTokenCounter.findOneAndUpdate(
      filter,
      increment,
      { upsert: true, new: true },
    );
    return counter.value;
  } catch (error) {
    if (error.code !== 11000) throw error;
    const counter = await AppointmentTokenCounter.findOneAndUpdate(
      filter,
      increment,
      { new: true },
    );
    if (!counter) throw error;
    return counter.value;
  }
}

function dateKeyFrom(input, date) {
  const submitted = typeof input === 'string' ? input.slice(0, 10) : '';
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)) return input;
  return clinicDateKey(date);
}

function toLocalDateTimeInput(date) {
  return clinicLocalDateTimeInput(date);
}

async function syncConsultationIncome(appointment) {
  const filter = { clinicId: appointment.clinicId, appointmentId: appointment._id };
  if (appointment.status !== 'Completed' || appointment.paymentStatus !== 'Paid' || appointment.consultationFee <= 0) {
    await Income.deleteOne(filter);
    return;
  }
  try {
    await Income.updateOne(
      filter,
      { $set: {
        clinicId: appointment.clinicId,
        appointmentId: appointment._id,
        patientId: appointment.patientId,
        doctorId: appointment.doctorId,
        category: 'Consultation Fee',
        amount: appointment.consultationFee,
        date: appointment.completedAt || new Date(),
        patientName: appointment.patientName,
        notes: `Consultation fee for ${appointment.visitType || 'OPD'} Token #${String(appointment.tokenNumber).padStart(2, '0')}`,
      } },
      { upsert: true, setDefaultsOnInsert: true },
    );
  } catch (error) {
    if (error.code !== 11000 || !(await Income.exists(filter))) throw error;
  }
}

function isObjectId(value) {
  return typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);
}

export default router;
