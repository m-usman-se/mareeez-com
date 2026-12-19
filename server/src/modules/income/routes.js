import { Router } from 'express';
import { Income } from '../../models/index.js';
import { allow } from '../../middleware/auth.js';
import { asyncRoute, validateObjectIdParam } from '../../middleware/sanitize.js';
import {
  dateError, normalizePersonName, numberError, personNameError, sendValidationError,
} from '../../utils/validation.js';

const router = Router();
router.param('id', validateObjectIdParam('id'));
const categories = ['Consultation Fee', 'Operation', 'Medical Procedure', 'Lab Test', 'Dressing / Injection', 'Medicine / Consumables'];
const manualCategories = categories.filter((category) => !['Consultation Fee', 'Medicine / Consumables'].includes(category));

router.get('/', asyncRoute(async (req, res) => {
  const filter = { clinicId: req.user.clinicId };
  if (categories.includes(req.query.category)) filter.category = req.query.category;
  if (req.query.search) {
    const term = String(req.query.search).trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = ['category', 'patientName', 'notes'].map((key) => ({ [key]: { $regex: term, $options: 'i' } }));
  }
  if (req.query.from || req.query.to) {
    if (dateError(req.query.from, { required: false }) || dateError(req.query.to, { required: false })) {
      return res.status(400).json({ message: 'Date filters must contain valid dates.' });
    }
    if (req.query.from && req.query.to && new Date(req.query.from) > new Date(req.query.to)) {
      return res.status(400).json({ message: 'From date cannot be after To date.' });
    }
    filter.date = {};
    if (req.query.from) filter.date.$gte = new Date(req.query.from);
    if (req.query.to) {
      filter.date.$lt = new Date(req.query.to);
      filter.date.$lt.setDate(filter.date.$lt.getDate() + 1);
    }
  }
  res.json(await Income.find(filter).sort({ date: -1 }).limit(1000));
}));

router.get('/summary', asyncRoute(async (req, res) => {
  const now = new Date();
  const dayStart = new Date(now); dayStart.setHours(0, 0, 0, 0);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const yearStart = new Date(now.getFullYear(), 0, 1);
  const yearEnd = new Date(now.getFullYear() + 1, 0, 1);
  const totals = await Income.aggregate([
    { $match: { clinicId: req.user.clinicId, date: { $gte: yearStart, $lte: now, $lt: yearEnd } } },
    { $group: {
      _id: null,
      yearly: { $sum: '$amount' },
      monthly: { $sum: { $cond: [{ $gte: ['$date', monthStart] }, '$amount', 0] } },
      daily: { $sum: { $cond: [{ $gte: ['$date', dayStart] }, '$amount', 0] } },
    } },
  ]);
  res.json(totals[0] || { daily: 0, monthly: 0, yearly: 0 });
}));

router.post('/', allow('clinic_admin', 'staff'), asyncRoute(async (req, res) => {
  const { category, amount, date, patientName, notes } = req.body;
  const fieldErrors = {};
  if (!manualCategories.includes(category)) fieldErrors.category = 'Choose a valid manual income category.';
  if (numberError(amount)) fieldErrors.amount = 'Amount must be a non-negative number.';
  if (dateError(date)) fieldErrors.date = 'Enter a valid income date.';
  if (patientName !== undefined && personNameError(patientName, { required: false })) fieldErrors.patientName = 'Enter a valid patient name.';
  if (notes !== undefined && (typeof notes !== 'string' || notes.length > 2000)) fieldErrors.notes = 'Notes must be 2000 characters or fewer.';
  if (Object.keys(fieldErrors).length) return sendValidationError(res, fieldErrors);
  res.status(201).json(await Income.create({
    clinicId: req.user.clinicId, category, amount: Number(amount), date: new Date(date),
    patientName: normalizePersonName(patientName || ''), notes: notes?.trim() || '',
  }));
}));

router.patch('/:id', allow('clinic_admin'), asyncRoute(async (req, res) => {
  const record = await Income.findOne({ _id: req.params.id, clinicId: req.user.clinicId });
  if (!record) return res.status(404).json({ message: 'Income record not found' });
  if (record.appointmentId) return res.status(403).json({ message: 'Consultation income is managed automatically from its appointment' });
  const updates = {};
  for (const key of ['category', 'amount', 'date', 'patientName', 'notes']) if (req.body[key] !== undefined) updates[key] = req.body[key];
  if (updates.category && !manualCategories.includes(updates.category)) return res.status(400).json({ message: 'Consultation income is managed automatically from its appointment' });
  if (updates.amount !== undefined && numberError(updates.amount)) return sendValidationError(res, { amount: 'Amount must be a non-negative number.' });
  if (updates.date !== undefined && dateError(updates.date)) return sendValidationError(res, { date: 'Enter a valid income date.' });
  if (updates.patientName !== undefined && personNameError(updates.patientName, { required: false })) return sendValidationError(res, { patientName: 'Enter a valid patient name.' });
  if (updates.notes !== undefined && (typeof updates.notes !== 'string' || updates.notes.length > 2000)) return sendValidationError(res, { notes: 'Notes must be 2000 characters or fewer.' });
  if (updates.amount !== undefined) updates.amount = Number(updates.amount);
  if (updates.date !== undefined) updates.date = new Date(updates.date);
  if (updates.patientName !== undefined) updates.patientName = normalizePersonName(updates.patientName || '');
  if (updates.notes !== undefined) updates.notes = updates.notes.trim();
  const updated = await Income.findOneAndUpdate({ _id: record._id, clinicId: req.user.clinicId, appointmentId: { $exists: false } }, updates, { new: true, runValidators: true });
  if (!updated) return res.status(409).json({ message: 'Income record changed; refresh and try again' });
  res.json(updated);
}));

router.delete('/:id', allow('clinic_admin'), asyncRoute(async (req, res) => {
  const existing = await Income.findOne({ _id: req.params.id, clinicId: req.user.clinicId });
  if (!existing) return res.status(404).json({ message: 'Income record not found' });
  if (existing.appointmentId) return res.status(403).json({ message: 'Consultation income is managed automatically from its appointment' });
  const record = await Income.findOneAndDelete({ _id: existing._id, clinicId: req.user.clinicId, appointmentId: { $exists: false } });
  if (!record) return res.status(404).json({ message: 'Income record not found' });
  res.json({ message: 'Income record deleted' });
}));

export default router;
