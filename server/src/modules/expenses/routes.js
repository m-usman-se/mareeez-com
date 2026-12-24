import { Router } from 'express';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Expense } from '../../models/index.js';
import { allow } from '../../middleware/auth.js';
import { asyncRoute, validateObjectIdParam } from '../../middleware/sanitize.js';
import { dateError, numberError, sendValidationError } from '../../utils/validation.js';

const router = Router();
router.param('id', validateObjectIdParam('id'));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 10, fieldSize: 64 * 1024 } });
const receiptDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../uploads/receipts');
const categories = [
  'Staff Salaries', 'Electricity & Utilities', 'Rent', 'Medical Supplies',
  'Medicine Purchases', 'Equipment & Maintenance', 'Cleaning & Other Expenses',
];
const methods = ['Cash', 'Bank', 'Online'];

router.get('/', asyncRoute(async (req, res) => {
  const filter = { clinicId: req.user.clinicId };
  if (categories.includes(req.query.category)) filter.category = req.query.category;
  if (req.query.search) {
    const term = String(req.query.search).trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = ['category', 'notes', 'paymentMethod'].map((key) => ({ [key]: { $regex: term, $options: 'i' } }));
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
  res.json(await Expense.find(filter).sort({ date: -1 }).limit(1000));
}));

router.post('/', upload.single('receipt'), asyncRoute(async (req, res) => {
  const { category, amount, date, paymentMethod, notes } = req.body;
  const fieldErrors = {};
  if (!categories.includes(category)) fieldErrors.category = 'Choose a valid expense category.';
  if (!methods.includes(paymentMethod)) fieldErrors.paymentMethod = 'Choose a valid payment method.';
  if (numberError(amount)) fieldErrors.amount = 'Amount must be a non-negative number.';
  if (dateError(date)) fieldErrors.date = 'Enter a valid expense date.';
  if (notes !== undefined && (typeof notes !== 'string' || notes.length > 2000)) fieldErrors.notes = 'Notes must be 2000 characters or fewer.';
  if (Object.keys(fieldErrors).length) return sendValidationError(res, fieldErrors);
  let receipt;
  if (req.file) {
    const type = validImageOrPdf(req.file);
    if (!type) return sendValidationError(res, { receipt: 'Receipt must be a valid PDF, JPEG, or PNG file.' });
    receipt = `${randomUUID()}.${type.extension}`;
  }
  const expense = await Expense.create({
    clinicId: req.user.clinicId, createdBy: req.user._id, category, amount: Number(amount),
    date: new Date(date), paymentMethod, notes: notes?.trim() || '', receipt, receiptData: req.file?.buffer,
  });
  const result = expense.toObject();
  delete result.receiptData;
  res.status(201).json(result);
}));

router.patch('/:id', allow('clinic_admin'), asyncRoute(async (req, res) => {
  const updates = {};
  for (const key of ['category', 'amount', 'date', 'paymentMethod', 'notes']) if (req.body[key] !== undefined) updates[key] = req.body[key];
  if (updates.category !== undefined && !categories.includes(updates.category)) return sendValidationError(res, { category: 'Choose a valid expense category.' });
  if (updates.paymentMethod !== undefined && !methods.includes(updates.paymentMethod)) return sendValidationError(res, { paymentMethod: 'Choose a valid payment method.' });
  if (updates.amount !== undefined && numberError(updates.amount)) return sendValidationError(res, { amount: 'Amount must be a non-negative number.' });
  if (updates.date !== undefined && dateError(updates.date)) return sendValidationError(res, { date: 'Enter a valid expense date.' });
  if (updates.notes !== undefined && (typeof updates.notes !== 'string' || updates.notes.length > 2000)) return sendValidationError(res, { notes: 'Notes must be 2000 characters or fewer.' });
  if (updates.amount !== undefined) updates.amount = Number(updates.amount);
  if (updates.date !== undefined) updates.date = new Date(updates.date);
  if (updates.notes !== undefined) updates.notes = updates.notes.trim();
  const expense = await Expense.findOneAndUpdate(
    { _id: req.params.id, clinicId: req.user.clinicId }, updates, { new: true, runValidators: true },
  );
  if (!expense) return res.status(404).json({ message: 'Expense not found' });
  res.json(expense);
}));

router.delete('/:id', allow('clinic_admin'), asyncRoute(async (req, res) => {
  const expense = await Expense.findOneAndDelete({ _id: req.params.id, clinicId: req.user.clinicId });
  if (!expense) return res.status(404).json({ message: 'Expense not found' });
  res.json({ message: 'Expense deleted' });
}));

router.get('/:id/receipt', asyncRoute(async (req, res) => {
  const expense = await Expense.findOne({ _id: req.params.id, clinicId: req.user.clinicId }).select('+receiptData');
  if (!expense?.receipt) return res.status(404).json({ message: 'Receipt not found' });
  if (expense.receiptData) return res.type(path.extname(expense.receipt)).send(Buffer.from(expense.receiptData));
  res.sendFile(path.join(receiptDir, path.basename(expense.receipt)), (error) => {
    if (error && !res.headersSent) res.status(404).json({ message: 'Receipt file not found' });
  });
}));

function validImageOrPdf(file) {
  const buffer = file.buffer;
  const extension = path.extname(file.originalname || '').toLowerCase();
  if (file.mimetype === 'application/pdf' && extension === '.pdf' && buffer.subarray(0, 5).toString() === '%PDF-') return { extension: 'pdf' };
  if (file.mimetype === 'image/png' && extension === '.png' && buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return { extension: 'png' };
  if (file.mimetype === 'image/jpeg' && ['.jpg', '.jpeg'].includes(extension) && buffer.length >= 3 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255) return { extension: 'jpg' };
  return null;
}

export default router;
