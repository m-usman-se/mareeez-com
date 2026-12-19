import { Appointment, Patient, PhcRegisterEntry } from '../../models/index.js';

/**
 * Idempotently syncs a clinic Appointment (OPD or Emergency checkup/visit)
 * into the exact PHC "OPD & Emergency Register" (`registerType: 'opd_emergency'`).
 * Cancelled appointments are removed from the register.
 */
export async function syncAppointmentToPhcRegister(appointment, userId, patientCode = '') {
  if (!appointment?._id || !appointment?.clinicId) return null;
  const filter = {
    clinicId: appointment.clinicId,
    registerType: 'opd_emergency',
    appointmentId: appointment._id,
  };

  if (appointment.status === 'Cancelled') {
    await PhcRegisterEntry.deleteOne(filter);
    return null;
  }

  let resolvedCode = patientCode;
  if (!resolvedCode && appointment.patientId) {
    const patientDoc = await Patient.findOne({
      _id: appointment.patientId,
      clinicId: appointment.clinicId,
    }).select('patientId').lean();
    resolvedCode = patientDoc?.patientId || '';
  }

  const visitType = appointment.visitType === 'Emergency' ? 'Emergency' : 'OPD';
  const tokenText = `${visitType} #${String(appointment.tokenNumber).padStart(2, '0')}`;
  const opdMrNumber = resolvedCode ? `${resolvedCode} / ${tokenText}` : tokenText;

  const agePart = appointment.patientAge !== undefined && appointment.patientAge !== null && appointment.patientAge !== ''
    ? `${appointment.patientAge}Y${appointment.patientAgeMonths ? ` ${appointment.patientAgeMonths}M` : ''}`
    : '';
  const sexPart = appointment.patientGender ? appointment.patientGender[0] : '';
  const ageSex = [agePart, sexPart].filter(Boolean).join(' / ');

  const cnicContact = [appointment.patientCnic, appointment.patientPhone]
    .map((val) => String(val || '').trim())
    .filter(Boolean)
    .join(' / ');

  const doctorName = /^dr\.?\s/i.test(appointment.doctorName || '')
    ? appointment.doctorName
    : `Dr. ${appointment.doctorName || ''}`.trim();

  const legacyDisposalMap = {
    'Medication Given': 'Discharged',
    'Follow-up Advised': 'Referred',
  };
  const disposal = legacyDisposalMap[appointment.disposal] || appointment.disposal
    || (appointment.status === 'Completed' ? 'Discharged' : '');

  const updates = {
    $set: {
      clinicId: appointment.clinicId,
      registerType: 'opd_emergency',
      appointmentId: appointment._id,
      entryDate: appointment.startsAt || new Date(),
      dateTime: appointment.startsAt || new Date(),
      opdMrNumber,
      name: appointment.patientName,
      relationName: appointment.relationName || '',
      ageSex,
      visitNumber: appointment.visitNumber || '1',
      cnicContact,
      address: appointment.patientAddress || '',
      serviceOrDoctor: `${visitType} · ${doctorName}`,
      disposal,
      createdBy: userId,
    },
  };
  try {
    return await PhcRegisterEntry.findOneAndUpdate(
      filter,
      updates,
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    return PhcRegisterEntry.findOneAndUpdate(filter, updates, { new: true });
  }
}

/**
 * Ensures any non-cancelled appointments in the clinic that predate auto-sync
 * are reflected in the OPD & Emergency Register without duplicates.
 */
export async function backfillClinicAppointmentsToPhc(clinicId, userId) {
  const existingEntries = await PhcRegisterEntry.find({
    clinicId,
    registerType: 'opd_emergency',
    appointmentId: { $exists: true, $ne: null },
  }).select('appointmentId').lean();

  const syncedIds = new Set(existingEntries.map((entry) => entry.appointmentId.toString()));
  const appointments = await Appointment.find({
    clinicId,
    status: { $ne: 'Cancelled' },
  }).populate('patientId', 'patientId').sort({ startsAt: -1 }).lean();

  const missing = appointments.filter((appt) => !syncedIds.has(appt._id.toString()));
  if (!missing.length) return;

  await Promise.all(missing.map((appt) => {
    const code = typeof appt.patientId === 'object' && appt.patientId ? appt.patientId.patientId : '';
    return syncAppointmentToPhcRegister(
      { ...appt, patientId: typeof appt.patientId === 'object' ? appt.patientId?._id : appt.patientId },
      userId,
      code,
    );
  }));
}
