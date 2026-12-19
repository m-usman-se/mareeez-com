import { Router } from 'express';
import ExcelJS from 'exceljs';
import { PhcRegisterEntry, disposalOptions, phcRegisterTypes } from '../../models/index.js';
import { allow } from '../../middleware/auth.js';
import { asyncRoute, validateObjectIdParam } from '../../middleware/sanitize.js';
import { clinicDateKey, clinicDayBounds, clinicHour, clinicLocalDateTimeInput } from '../../utils/clinicTime.js';
import { backfillClinicAppointmentsToPhc } from './sync.js';
import {
  ageSexError, dateError, normalizePakistaniCnic, normalizePakistaniPhone, normalizePersonName,
  normalizeRelationName, numberError, personNameError, relationNameError,
  sendValidationError,
} from '../../utils/validation.js';

const router = Router();
router.param('id', validateObjectIdParam('id'));
const disposals = disposalOptions;

function parseClinicDateTime(value) {
  const text = String(value || '');
  const localDateTime = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2}))?$/.exec(text);
  return localDateTime
    ? new Date(`${localDateTime[1]}:${localDateTime[2] || '00'}+05:00`)
    : new Date(text);
}

async function findPossibleOpdDuplicate(clinicId, data, excludeId) {
  const visitDate = data.dateTime || data.entryDate;
  if (!visitDate || Number.isNaN(new Date(visitDate).getTime())) return null;
  const { start, end } = clinicDayBounds(clinicDateKey(visitDate));
  const possibleDuplicates = [];
  if (data.opdMrNumber) {
    possibleDuplicates.push({ opdMrNumber: data.opdMrNumber, entryDate: { $gte: start, $lt: end } });
  }
  if (data.cnicContact) {
    const minuteStart = new Date(visitDate);
    minuteStart.setSeconds(0, 0);
    possibleDuplicates.push({
      name: data.name,
      cnicContact: data.cnicContact,
      dateTime: { $gte: minuteStart, $lt: new Date(minuteStart.getTime() + 60000) },
    });
  }
  if (!possibleDuplicates.length) return null;
  return PhcRegisterEntry.findOne({
    clinicId,
    registerType: 'opd_emergency',
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    $or: possibleDuplicates,
  }).select('_id').lean();
}

const registerDefinitions = {
  opd_emergency: {
    title: 'OPD & Emergency Register',
    sheetName: '1. OPD & Emergency',
    columns: [
      ['dateTime', 'Date/Time'],
      ['opdMrNumber', 'OPD # / MR #'],
      ['name', 'Name'],
      ['relationName', 'S/O, W/O, D/O'],
      ['ageSex', 'Age/Sex'],
      ['visitNumber', 'Visit #'],
      ['cnicContact', 'CNIC / Contact #'],
      ['address', 'Address'],
      ['serviceOrDoctor', 'Required Service / Doctor'],
      ['disposal', 'Disposal'],
    ],
    searchFields: ['opdMrNumber', 'name', 'relationName', 'cnicContact', 'address', 'serviceOrDoctor', 'disposal'],
  },
  consumables_hygiene: {
    title: 'Consumables & Daily Hygiene Log',
    sheetName: '2. Consumables & Hygiene',
    columns: [
      ['dateTime', 'Date/Time'],
      ['itemDescription', 'Item / Description'],
      ['received', 'Received'],
      ['issued', 'Issued'],
      ['balance', 'Balance'],
      ['hygieneStatus', 'Daily Mopping / Hygiene Status'],
      ['remarks', 'Remarks'],
      ['staffSign', 'Staff / Sign'],
    ],
    searchFields: ['itemDescription', 'hygieneStatus', 'remarks', 'staffSign'],
  },
  complaints_feedback: {
    title: 'Complaints & Feedback Register',
    sheetName: '3. Complaints & Feedback',
    columns: [
      ['dateTime', 'Date/Time'],
      ['complainantParticulars', 'Complainant Particulars'],
      ['contactNo', 'Contact No.'],
      ['complaintDetail', 'Detail of the Complaint'],
      ['priority', 'Priority'],
      ['investigationDetail', 'Detail of the Investigation'],
      ['datesComplainantContacted', 'Date(s) Complainant Contacted'],
      ['outcome', 'Outcome'],
      ['dateComplainantInformed', 'Date Complainant Informed'],
      ['qualityImprovement', 'Quality Improvement / Policy or Procedure Change'],
      ['signature', 'Signature'],
    ],
    searchFields: ['complainantParticulars', 'contactNo', 'complaintDetail', 'priority', 'outcome', 'qualityImprovement'],
  },
  staff_leave_reliever: {
    title: 'Staff Leave & Reliever Register',
    sheetName: '4. Staff Leave & Reliever',
    columns: [
      ['employeeId', 'Employee ID'],
      ['employeeName', 'Employee Name'],
      ['department', 'Department'],
      ['designation', 'Position/Designation'],
      ['leaveType', 'Leave Type'],
      ['startDate', 'Start Date'],
      ['endDate', 'End Date'],
      ['numberOfDays', 'Number of Days'],
      ['relieverNameDesignation', 'Reliever Name/Designation'],
    ],
    searchFields: ['employeeId', 'employeeName', 'department', 'designation', 'leaveType', 'relieverNameDesignation'],
  },
  visitor: {
    title: 'Visitor Register',
    sheetName: '5. Visitor Register',
    columns: [
      ['srNo', 'Sr. #'],
      ['visitDate', 'Date'],
      ['visitTime', 'Time'],
      ['visitorName', 'Visitor Name'],
      ['purposeOfVisit', 'Purpose of Visit'],
      ['contactNo', 'Contact #'],
      ['cnicNo', 'CNIC #'],
      ['visitingDepartment', 'Visiting Department'],
      ['visitingStaffName', 'Visiting Staff Name'],
      ['visitorSignature', 'Visitor Signature'],
    ],
    searchFields: ['visitorName', 'purposeOfVisit', 'contactNo', 'cnicNo', 'visitingDepartment', 'visitingStaffName'],
  },
};

router.get('/status/today', asyncRoute(async (req, res) => {
  const clinicId = req.user.clinicId;
  await backfillClinicAppointmentsToPhc(clinicId, req.user._id);
  const { start, end } = clinicDayBounds(clinicDateKey());

  const [todayHygieneCount, latestHygieneEntry, groupedCounts] = await Promise.all([
    PhcRegisterEntry.countDocuments({
      clinicId,
      registerType: 'consumables_hygiene',
      entryDate: { $gte: start, $lt: end },
    }),
    PhcRegisterEntry.findOne({ clinicId, registerType: 'consumables_hygiene' }).sort({ entryDate: -1, createdAt: -1 }).lean(),
    PhcRegisterEntry.aggregate([
      { $match: { clinicId } },
      { $group: { _id: '$registerType', count: { $sum: 1 } } },
    ]),
  ]);

  const countsByRegister = Object.fromEntries(phcRegisterTypes.map((type) => [type, 0]));
  for (const row of groupedCounts) countsByRegister[row._id] = row.count;

  res.json({
    hygieneLoggedToday: todayHygieneCount > 0,
    hygieneReminderDue: todayHygieneCount === 0 && clinicHour() >= 16,
    todayHygieneCount,
    latestHygieneEntry,
    countsByRegister,
  });
}));

router.get('/compliance-pack.xlsx', asyncRoute(async (req, res) => {
  const clinicId = req.user.clinicId;
  await backfillClinicAppointmentsToPhc(clinicId, req.user._id);
  const dateErrors = validateDateRangeQuery(req.query);
  if (Object.keys(dateErrors).length) return sendValidationError(res, dateErrors);
  const dateFilter = buildDateFilter(req.query);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'mareeez.com';
  workbook.created = new Date();

  for (const registerType of phcRegisterTypes) {
    const def = registerDefinitions[registerType];
    const filter = { clinicId, registerType, ...(dateFilter ? { entryDate: dateFilter } : {}) };
    const entries = await PhcRegisterEntry.find(filter)
        .sort(registerType === 'visitor' ? { srNo: 1, entryDate: 1 } : { entryDate: -1, createdAt: -1 })
      .lean();
    addRegisterWorksheet(workbook, def, entries, req.clinic?.displayName || req.clinic?.name || 'Clinic');
  }

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="phc-compliance-registers-${new Date().toISOString().slice(0, 10)}.xlsx"`);
  await workbook.xlsx.write(res);
  res.end();
}));

router.get('/:registerType/export.xlsx', asyncRoute(async (req, res) => {
  const { registerType } = req.params;
  const def = registerDefinitions[registerType];
  if (!def) return res.status(404).json({ message: 'PHC register not found.' });
  const dateErrors = validateDateRangeQuery(req.query);
  if (Object.keys(dateErrors).length) return sendValidationError(res, dateErrors);
  if (registerType === 'opd_emergency') await backfillClinicAppointmentsToPhc(req.user.clinicId, req.user._id);

  const filter = buildListFilter(req.user.clinicId, registerType, req.query);
  const entries = await PhcRegisterEntry.find(filter)
    .sort(registerType === 'visitor' ? { srNo: 1, entryDate: 1 } : { entryDate: -1, createdAt: -1 })
    .lean();

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'mareeez.com';
  workbook.created = new Date();
  addRegisterWorksheet(workbook, def, entries, req.clinic?.displayName || req.clinic?.name || 'Clinic');

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="phc-${registerType}-${new Date().toISOString().slice(0, 10)}.xlsx"`);
  await workbook.xlsx.write(res);
  res.end();
}));

router.get('/', asyncRoute(async (req, res) => {
  const registerType = String(req.query.registerType || '');
  if (!phcRegisterTypes.includes(registerType)) {
    return res.status(400).json({ message: 'Choose a valid PHC register type.' });
  }
  const dateErrors = validateDateRangeQuery(req.query);
  if (Object.keys(dateErrors).length) return sendValidationError(res, dateErrors);
  if (registerType === 'opd_emergency') await backfillClinicAppointmentsToPhc(req.user.clinicId, req.user._id);
  const filter = buildListFilter(req.user.clinicId, registerType, req.query);
  const entries = await PhcRegisterEntry.find(filter)
    .sort(registerType === 'visitor' ? { srNo: 1, entryDate: 1 } : { entryDate: -1, createdAt: -1 });
  res.json(entries);
}));

router.post('/', allow('clinic_admin', 'staff'), asyncRoute(async (req, res) => {
  const registerType = String(req.body.registerType || '');
  if (!phcRegisterTypes.includes(registerType)) {
    return res.status(400).json({ message: 'Choose a valid PHC register type.' });
  }
  const parsed = await validateRegisterPayload(registerType, req.body, req.user.clinicId, false);
  if (parsed.error) return res.status(400).json({ message: parsed.error, fieldErrors: parsed.fieldErrors || {} });

  if (registerType === 'opd_emergency') {
    const duplicate = await findPossibleOpdDuplicate(req.user.clinicId, parsed.data);
    if (duplicate) {
      return res.status(409).json({
        message: 'A likely duplicate visit already exists for this patient and date. Review the existing OPD & Emergency Register entry.',
        duplicateEntryId: duplicate._id,
      });
    }
  }

  const entry = await PhcRegisterEntry.create({
    clinicId: req.user.clinicId,
    registerType,
    ...parsed.data,
    createdBy: req.user._id,
  });
  res.status(201).json(entry);
}));

router.patch('/:id', allow('clinic_admin', 'staff'), asyncRoute(async (req, res) => {
  if (!isObjectId(req.params.id)) return res.status(400).json({ message: 'Register entry ID is invalid.' });
  const existing = await PhcRegisterEntry.findOne({ _id: req.params.id, clinicId: req.user.clinicId });
  if (!existing) return res.status(404).json({ message: 'Register entry not found.' });

  const parsed = await validateRegisterPayload(existing.registerType, req.body, req.user.clinicId, true, existing);
  if (parsed.error) return res.status(400).json({ message: parsed.error, fieldErrors: parsed.fieldErrors || {} });

  if (existing.registerType === 'opd_emergency') {
    const duplicate = await findPossibleOpdDuplicate(
      req.user.clinicId,
      { ...existing.toObject(), ...parsed.data },
      existing._id,
    );
    if (duplicate) {
      return res.status(409).json({
        message: 'A likely duplicate visit already exists for this patient and date. Review the existing OPD & Emergency Register entry.',
        duplicateEntryId: duplicate._id,
      });
    }
  }

  const updated = await PhcRegisterEntry.findOneAndUpdate(
    { _id: existing._id, clinicId: req.user.clinicId },
    { $set: parsed.data },
    { new: true, runValidators: true },
  );
  res.json(updated);
}));

router.delete('/:id', allow('clinic_admin'), asyncRoute(async (req, res) => {
  if (!isObjectId(req.params.id)) return res.status(400).json({ message: 'Register entry ID is invalid.' });
  const deleted = await PhcRegisterEntry.findOneAndDelete({ _id: req.params.id, clinicId: req.user.clinicId });
  if (!deleted) return res.status(404).json({ message: 'Register entry not found.' });
  res.json({ message: 'Register entry deleted.' });
}));

function buildDateFilter(query) {
  if (!query.from && !query.to) return null;
  const dateFilter = {};
  if (query.from) dateFilter.$gte = clinicDayBounds(query.from).start;
  if (query.to) dateFilter.$lt = clinicDayBounds(query.to).end;
  return Object.keys(dateFilter).length ? dateFilter : null;
}

function validateDateRangeQuery(query) {
  const errors = {};
  for (const field of ['from', 'to']) {
    if (query[field] !== undefined && (dateError(query[field]) || !/^\d{4}-\d{2}-\d{2}$/.test(query[field]))) {
      errors[field] = 'Date filters must use a valid YYYY-MM-DD date.';
    }
  }
  if (query.from && query.to && query.from > query.to) errors.to = 'End date cannot be before start date.';
  return errors;
}

function buildListFilter(clinicId, registerType, query) {
  const filter = { clinicId, registerType };
  const dateFilter = buildDateFilter(query);
  if (dateFilter) filter.entryDate = dateFilter;
  if (query.search) {
    const term = String(query.search).trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const fields = registerDefinitions[registerType].searchFields;
    if (term && fields.length) {
      filter.$or = fields.map((key) => ({ [key]: { $regex: term, $options: 'i' } }));
    }
  }
  return filter;
}

async function validateRegisterPayload(registerType, body, clinicId, isPatch, existing = null) {
  const data = {};
  const fieldErrors = {};
  const str = (key, max = 500) => {
    if (body[key] === undefined) return undefined;
    if (typeof body[key] !== 'string') {
      fieldErrors[key] = 'Enter text for this field.';
      return '';
    }
    if (body[key].length > max) {
      fieldErrors[key] = `This field must be ${max} characters or fewer.`;
      return '';
    }
    return body[key].trim();
  };
  const validPerson = (field, value, { optional = false, relation = false } = {}) => {
    const message = relation ? relationNameError(value) : personNameError(value, { required: !optional });
    if (message) fieldErrors[field] = message;
  };
  const validContact = (field, value) => {
    if (value && !normalizePakistaniPhone(value)) fieldErrors[field] = 'Enter an 11-digit Pakistani mobile number starting with 03.';
  };

  if (registerType === 'opd_emergency') {
    const fields = ['opdMrNumber', 'name', 'relationName', 'ageSex', 'visitNumber', 'cnicContact', 'address', 'serviceOrDoctor', 'disposal'];
    for (const key of fields) {
      const value = str(key, 400);
      if (value !== undefined) data[key] = value;
    }
    if (data.name !== undefined) {
      validPerson('name', data.name);
      data.name = normalizePersonName(data.name);
    }
    if (data.ageSex !== undefined && data.ageSex && ageSexError(data.ageSex)) {
      fieldErrors.ageSex = ageSexError(data.ageSex);
    }
    if (data.relationName !== undefined && data.relationName) {
      validPerson('relationName', data.relationName, { optional: true, relation: true });
      data.relationName = normalizeRelationName(data.relationName);
    }
    if (data.cnicContact !== undefined && data.cnicContact) {
      const parts = data.cnicContact.split('/').map((part) => part.trim()).filter(Boolean);
      if (!parts.length || parts.some((part) => !normalizePakistaniCnic(part) && !normalizePakistaniPhone(part))) {
        fieldErrors.cnicContact = 'Enter a valid 13-digit CNIC and/or 11-digit Pakistani mobile number.';
      } else {
        data.cnicContact = parts.map((part) => normalizePakistaniCnic(part) || normalizePakistaniPhone(part)).join(' / ');
      }
    }
    if (body.dateTime !== undefined || !isPatch) {
      const dt = body.dateTime ? parseClinicDateTime(body.dateTime) : new Date();
      if (!body.dateTime || dateError(body.dateTime)) fieldErrors.dateTime = 'Enter a valid Date/Time for OPD & Emergency entry.';
      data.dateTime = dt;
      data.entryDate = dt;
    }
    if (Object.keys(fieldErrors).length) return { error: 'Correct the highlighted OPD & Emergency fields.', fieldErrors };
    if (data.disposal && !disposals.includes(data.disposal)) {
      fieldErrors.disposal = 'Choose a valid disposal option.';
    }
    const finalName = data.name ?? existing?.name;
    const finalService = data.serviceOrDoctor ?? existing?.serviceOrDoctor;
    if (!finalName || !finalService) {
      fieldErrors.name = !finalName ? 'Patient name is required.' : fieldErrors.name;
      if (!finalService) fieldErrors.serviceOrDoctor = 'Required Service / Doctor is required.';
    }
    if (Object.keys(fieldErrors).length) return { error: 'Correct the highlighted OPD & Emergency fields.', fieldErrors };
    return { data };
  }

  if (registerType === 'consumables_hygiene') {
    const fields = ['itemDescription', 'received', 'issued', 'balance', 'hygieneStatus', 'remarks', 'staffSign'];
    for (const key of fields) {
      const value = str(key, 400);
      if (value !== undefined) data[key] = value;
    }
    for (const key of ['received', 'issued', 'balance']) {
      if (data[key] !== undefined && data[key] !== '') {
        const message = numberError(data[key], { min: 0, integer: true });
        if (message) fieldErrors[key] = 'Enter a non-negative whole-number quantity.';
        else data[key] = String(Number(data[key]));
      }
    }
    if (data.staffSign !== undefined) {
      validPerson('staffSign', data.staffSign);
      data.staffSign = normalizePersonName(data.staffSign);
    }
    if (body.dateTime !== undefined || !isPatch) {
      const dt = body.dateTime ? parseClinicDateTime(body.dateTime) : new Date();
      if (!body.dateTime || dateError(body.dateTime)) fieldErrors.dateTime = 'Enter a valid Date/Time for the hygiene log entry.';
      data.dateTime = dt;
      data.entryDate = dt;
    }
    if (!isPatch && data.balance === undefined && !Object.keys(fieldErrors).length) {
      const latest = data.itemDescription
        ? await PhcRegisterEntry.findOne({
          clinicId,
          registerType,
          itemDescription: data.itemDescription,
          entryDate: { $lt: data.entryDate },
        }).sort({ entryDate: -1, createdAt: -1 }).select('balance').lean()
        : null;
      const received = Number(data.received || 0);
      const issued = Number(data.issued || 0);
      const balance = Number(latest?.balance || 0) + received - issued;
      if (balance < 0) fieldErrors.issued = 'Issued quantity cannot exceed the available balance.';
      else data.balance = String(balance);
    }
    if (Object.keys(fieldErrors).length) return { error: 'Correct the highlighted hygiene fields.', fieldErrors };
    const finalItem = data.itemDescription ?? existing?.itemDescription;
    const finalHygiene = data.hygieneStatus ?? existing?.hygieneStatus;
    const finalStaff = data.staffSign ?? existing?.staffSign;
    if (!finalItem || !finalHygiene || !finalStaff) {
      fieldErrors.itemDescription = !finalItem ? 'Item / Description is required.' : fieldErrors.itemDescription;
      if (!finalHygiene) fieldErrors.hygieneStatus = 'Daily Mopping / Hygiene Status is required.';
      if (!finalStaff) fieldErrors.staffSign = 'Staff / Sign is required.';
    }
    if (Object.keys(fieldErrors).length) return { error: 'Correct the highlighted hygiene fields.', fieldErrors };
    return { data };
  }

  if (registerType === 'complaints_feedback') {
    const fields = [
      'complainantParticulars', 'contactNo', 'complaintDetail', 'priority',
      'investigationDetail', 'datesComplainantContacted', 'outcome',
      'dateComplainantInformed', 'qualityImprovement', 'signature',
    ];
    for (const key of fields) {
      const value = str(key, 1500);
      if (value !== undefined) data[key] = value;
    }
    if (data.complainantParticulars !== undefined) {
      validPerson('complainantParticulars', data.complainantParticulars);
      data.complainantParticulars = normalizePersonName(data.complainantParticulars);
    }
    if (data.contactNo !== undefined) {
      validContact('contactNo', data.contactNo);
      if (data.contactNo) data.contactNo = normalizePakistaniPhone(data.contactNo);
    }
    for (const field of ['datesComplainantContacted', 'dateComplainantInformed']) {
      if (data[field]) {
        const dates = data[field].split(',').map((date) => date.trim());
        if (dates.some((date) => dateError(date))) fieldErrors[field] = 'Enter valid dates separated by commas.';
      }
    }
    if (body.dateTime !== undefined || !isPatch) {
      const dt = body.dateTime ? parseClinicDateTime(body.dateTime) : new Date();
      if (!body.dateTime || dateError(body.dateTime)) fieldErrors.dateTime = 'Enter a valid Date/Time for the complaint entry.';
      data.dateTime = dt;
      data.entryDate = dt;
    }
    if (Object.keys(fieldErrors).length) return { error: 'Correct the highlighted complaint fields.', fieldErrors };
    const finalComplainant = data.complainantParticulars ?? existing?.complainantParticulars;
    const finalDetail = data.complaintDetail ?? existing?.complaintDetail;
    if (!finalComplainant || !finalDetail) {
      if (!finalComplainant) fieldErrors.complainantParticulars = 'Complainant name is required.';
      if (!finalDetail) fieldErrors.complaintDetail = 'Detail of the Complaint is required.';
    }
    if (Object.keys(fieldErrors).length) return { error: 'Correct the highlighted complaint fields.', fieldErrors };
    return { data };
  }

  if (registerType === 'staff_leave_reliever') {
    const fields = ['employeeId', 'employeeName', 'department', 'designation', 'leaveType', 'relieverNameDesignation'];
    for (const key of fields) {
      const value = str(key, 300);
      if (value !== undefined) data[key] = value;
    }
    if (data.employeeName !== undefined) {
      validPerson('employeeName', data.employeeName);
      data.employeeName = normalizePersonName(data.employeeName);
    }
    if (data.relieverNameDesignation !== undefined && data.relieverNameDesignation) {
      const relieverName = data.relieverNameDesignation.split('/')[0].trim();
      validPerson('relieverNameDesignation', relieverName);
    }
    if (body.startDate !== undefined) {
      const start = parseClinicDateTime(`${body.startDate}T00:00`);
      if (dateError(body.startDate)) fieldErrors.startDate = 'Enter a valid Start Date.';
      data.startDate = start;
      data.entryDate = start;
    }
    if (body.endDate !== undefined) {
      const end = parseClinicDateTime(`${body.endDate}T00:00`);
      if (dateError(body.endDate)) fieldErrors.endDate = 'Enter a valid End Date.';
      data.endDate = end;
    }
    const startRef = data.startDate ?? existing?.startDate;
    const endRef = data.endDate ?? existing?.endDate;
    if (startRef && endRef && endRef < startRef) {
      return { error: 'End Date cannot be before Start Date.' };
    }
    if (body.numberOfDays !== undefined && body.numberOfDays !== '') {
      const days = Number(body.numberOfDays);
      const message = numberError(body.numberOfDays, { min: 0, integer: true });
      if (message) fieldErrors.numberOfDays = 'Number of Days must be a non-negative whole number.';
      else data.numberOfDays = days;
    } else if (startRef && endRef && (body.startDate !== undefined || body.endDate !== undefined)) {
      data.numberOfDays = Math.max(1, Math.round((endRef - startRef) / 86400000) + 1);
    }
    const finalEmployee = data.employeeName ?? existing?.employeeName;
    const finalLeave = data.leaveType ?? existing?.leaveType;
    if (!finalEmployee || !finalLeave || !startRef || !endRef) {
      if (!finalEmployee) fieldErrors.employeeName = 'Employee Name is required.';
      if (!finalLeave) fieldErrors.leaveType = 'Leave Type is required.';
      if (!startRef) fieldErrors.startDate = 'Start Date is required.';
      if (!endRef) fieldErrors.endDate = 'End Date is required.';
    }
    if (Object.keys(fieldErrors).length) return { error: 'Correct the highlighted leave fields.', fieldErrors };
    return { data };
  }

  if (registerType === 'visitor') {
    const fields = ['visitDate', 'visitTime', 'visitorName', 'purposeOfVisit', 'contactNo', 'cnicNo', 'visitingDepartment', 'visitingStaffName', 'visitorSignature'];
    for (const key of fields) {
      const value = str(key, 300);
      if (value !== undefined) data[key] = value;
    }
    if (data.visitorName !== undefined) {
      validPerson('visitorName', data.visitorName);
      data.visitorName = normalizePersonName(data.visitorName);
    }
    if (data.visitingStaffName !== undefined && data.visitingStaffName) {
      validPerson('visitingStaffName', data.visitingStaffName, { optional: true });
      data.visitingStaffName = normalizePersonName(data.visitingStaffName);
    }
    if (data.contactNo !== undefined) {
      validContact('contactNo', data.contactNo);
      if (data.contactNo) data.contactNo = normalizePakistaniPhone(data.contactNo);
    }
    if (data.cnicNo) {
      const cnic = normalizePakistaniCnic(data.cnicNo);
      if (!cnic) fieldErrors.cnicNo = 'Enter exactly 13 CNIC digits.';
      else data.cnicNo = cnic;
    }
    if (body.srNo !== undefined && body.srNo !== '') {
      const srNo = Number(body.srNo);
      if (!Number.isInteger(srNo) || srNo < 1) return { error: 'Sr. # must be a positive whole number.' };
      data.srNo = srNo;
    } else if (!isPatch) {
      const latest = await PhcRegisterEntry.findOne({ clinicId, registerType: 'visitor' }).sort({ srNo: -1 }).select('srNo').lean();
      data.srNo = (latest?.srNo || 0) + 1;
    }
    const visitDateText = data.visitDate ?? existing?.visitDate ?? new Date().toISOString().slice(0, 10);
    data.visitDate = visitDateText;
    if (body.visitDate !== undefined || !isPatch) {
      if (dateError(visitDateText)) fieldErrors.visitDate = 'Enter a valid visit date.';
      else data.entryDate = parseClinicDateTime(`${visitDateText}T00:00`);
    }
    if (data.visitTime && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(data.visitTime)) fieldErrors.visitTime = 'Enter a valid time in 24-hour HH:MM format.';
    if (Object.keys(fieldErrors).length) return { error: 'Correct the highlighted visitor fields.', fieldErrors };
    const finalVisitor = data.visitorName ?? existing?.visitorName;
    const finalPurpose = data.purposeOfVisit ?? existing?.purposeOfVisit;
    if (!finalVisitor || !finalPurpose) {
      if (!finalVisitor) fieldErrors.visitorName = 'Visitor Name is required.';
      if (!finalPurpose) fieldErrors.purposeOfVisit = 'Purpose of Visit is required.';
    }
    if (Object.keys(fieldErrors).length) return { error: 'Correct the highlighted visitor fields.', fieldErrors };
    return { data };
  }

  return { error: 'Unsupported PHC register type.' };
}

function addRegisterWorksheet(workbook, def, entries, clinicName) {
  const sheet = workbook.addWorksheet(def.sheetName.slice(0, 31));
  sheet.addRow([`${clinicName} — ${def.title} (PHC Compliance Record)`]);
  sheet.getRow(1).font = { bold: true, size: 12, color: { argb: 'FF1E293B' } };
  const headers = def.columns.map(([, label]) => label);
  const headerRow = sheet.addRow(headers);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D9488' } };

  if (entries.length === 0) {
    sheet.addRow(['No records logged for this register yet.']);
  } else {
    for (const entry of entries) {
      sheet.addRow(def.columns.map(([key]) => formatCell(key, entry[key])));
    }
  }

  sheet.columns = headers.map((header) => ({
    width: Math.min(38, Math.max(15, header.length + 4)),
  }));
  sheet.views = [{ state: 'frozen', ySplit: 2 }];
}

function formatCell(key, value) {
  if (value === undefined || value === null || value === '') return '';
  if (key === 'dateTime') {
    const dt = new Date(value);
    if (Number.isNaN(dt.getTime())) return String(value);
    return clinicLocalDateTimeInput(dt).replace('T', ' ');
  }
  if (key === 'startDate' || key === 'endDate') {
    const dt = new Date(value);
    return Number.isNaN(dt.getTime()) ? String(value) : dt.toISOString().slice(0, 10);
  }
  return value;
}

function isObjectId(value) {
  return typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);
}

export default router;
