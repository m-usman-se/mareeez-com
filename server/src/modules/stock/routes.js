import { Router } from 'express';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { Appointment, Income, Patient, StockDispense, StockItem, StockTransaction } from '../../models/index.js';
import { allow } from '../../middleware/auth.js';
import { asyncRoute, validateObjectIdParam } from '../../middleware/sanitize.js';
import { dateError, numberError, sendValidationError } from '../../utils/validation.js';

const router = Router();
router.param('id', validateObjectIdParam('id'));
const catalogFields = ['itemCode', 'name', 'category', 'unit', 'minLevel'];
const pickCatalog = (data) => Object.fromEntries(catalogFields.filter((key) => data[key] !== undefined).map((key) => [key, data[key]]));

router.get('/', asyncRoute(async (req, res) => {
  const filter = { clinicId: req.user.clinicId };
  if (req.query.search) {
    const term = String(req.query.search).trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = ['name', 'itemCode', 'category'].map((key) => ({ [key]: { $regex: term, $options: 'i' } }));
  }
  const items = await StockItem.find(filter).sort({ name: 1 }).limit(500);
  res.json(items.map((item) => {
    const itemData = item.toObject();
    const batches = itemData.batches?.length ? itemData.batches : itemData.quantity > 0 ? [{
      batchNumber: itemData.batchNumber || '',
      quantity: itemData.quantity,
      purchasePrice: itemData.purchasePrice || 0,
      expiryDate: itemData.expiryDate,
    }] : [];
    const availableBatches = batches.filter((batch) => batch.quantity > 0)
      .sort((left, right) => (left.expiryDate ? new Date(left.expiryDate).getTime() : Infinity)
        - (right.expiryDate ? new Date(right.expiryDate).getTime() : Infinity));
    const nextBatch = availableBatches[0];
    const expiryDate = nextBatch?.expiryDate || null;
    return {
      ...itemData,
      batches,
      batchNumber: nextBatch?.batchNumber || itemData.batchNumber,
      expiryDate,
      stockStatus: item.quantity <= 0 ? 'Out of stock' : item.quantity <= item.minLevel ? 'Low stock' : 'In stock',
      expiryStatus: expiryDate ? (expiryDate < new Date() ? 'Expired' : expiryDate < new Date(Date.now() + 30 * 86400000) ? 'Near expiry' : 'OK') : 'N/A',
    };
  }));
}));

router.post('/', allow('clinic_admin', 'staff'), asyncRoute(async (req, res) => {
  const data = pickCatalog(req.body);
  const fieldErrors = validateStockItem(data, true);
  if (Object.keys(fieldErrors).length) return sendValidationError(res, fieldErrors);
  if (data.minLevel === '') delete data.minLevel;
  for (const field of ['minLevel']) {
    if (data[field] !== undefined && data[field] !== '') data[field] = Number(data[field]);
  }
  for (const field of ['itemCode', 'name', 'category', 'unit']) {
    if (data[field] !== undefined) data[field] = data[field].trim();
  }
  const item = await StockItem.create({ ...data, clinicId: req.user.clinicId });
  res.status(201).json(item);
}));

router.post('/:id/stock-in', allow('clinic_admin', 'staff'), asyncRoute(async (req, res) => {
  const amount = Number(req.body.quantity);
  if (numberError(req.body.quantity, { min: 1, integer: true })) return sendValidationError(res, { quantity: 'Received quantity must be a positive whole number.' });
  const purchasePrice = req.body.purchasePrice === undefined || req.body.purchasePrice === '' ? undefined : Number(req.body.purchasePrice);
  if (purchasePrice !== undefined && numberError(req.body.purchasePrice)) return sendValidationError(res, { purchasePrice: 'Purchase price must be a non-negative number.' });
  if (req.body.batchNumber !== undefined && (typeof req.body.batchNumber !== 'string' || req.body.batchNumber.length > 120)) {
    return sendValidationError(res, { batchNumber: 'Batch number must be 120 characters or fewer.' });
  }
  const expiryDate = req.body.expiryDate === undefined || !req.body.expiryDate ? undefined : new Date(req.body.expiryDate);
  if (expiryDate && dateError(req.body.expiryDate)) return sendValidationError(res, { expiryDate: 'Expiry date is invalid.' });
  let item = await StockItem.findOne({ _id: req.params.id, clinicId: req.user.clinicId });
  if (!item) return res.status(404).json({ message: 'Stock item not found' });
  if (!item.batches.length && item.quantity > 0) {
    const legacyBatch = {
      _id: new mongoose.Types.ObjectId(),
      batchNumber: item.batchNumber || '',
      quantity: item.quantity,
      purchasePrice: item.purchasePrice || 0,
      expiryDate: item.expiryDate,
      receivedAt: item.updatedAt || item.createdAt || new Date(),
    };
    await StockItem.updateOne(
      { _id: item._id, clinicId: req.user.clinicId, quantity: item.quantity, batches: { $size: 0 }, __v: item.__v },
      { $set: { batches: [legacyBatch] }, $inc: { __v: 1 } },
    );
    item = await StockItem.findOne({ _id: req.params.id, clinicId: req.user.clinicId });
  }
  const batchNumber = String(req.body.batchNumber || '').trim();
  const receivedAt = new Date();
  const itemAfterStockIn = await StockItem.findOneAndUpdate(
    { _id: req.params.id, clinicId: req.user.clinicId },
    {
      $inc: { quantity: amount, __v: 1 },
      $push: { batches: { batchNumber, quantity: amount, purchasePrice: purchasePrice ?? item.purchasePrice ?? 0, expiryDate, receivedAt } },
      $set: {
        batchNumber,
        ...(expiryDate ? { expiryDate } : {}),
        ...(purchasePrice !== undefined ? { purchasePrice } : {}),
      },
    },
    { new: true, runValidators: true },
  );
  if (!itemAfterStockIn) return res.status(404).json({ message: 'Stock item not found' });
  const transaction = await StockTransaction.create({
    clinicId: req.user.clinicId, itemId: itemAfterStockIn._id, itemCode: itemAfterStockIn.itemCode, itemName: itemAfterStockIn.name,
    transactionType: 'in', quantity: amount, purchasePrice: purchasePrice ?? itemAfterStockIn.purchasePrice,
    batchNumber, expiryDate,
    createdBy: req.user._id,
  });
  res.status(201).json({ item: itemAfterStockIn, transaction });
}));

router.post('/dispense', allow('clinic_admin', 'staff'), asyncRoute(async (req, res) => {
  const { patientId, appointmentId } = req.body;
  const rawChargeAmount = req.body.chargeAmount ?? 0;
  const chargeAmount = Number(rawChargeAmount);
  if (numberError(rawChargeAmount)) return sendValidationError(res, { chargeAmount: 'Patient charge must be a non-negative amount.' });
  if (chargeAmount > 0) {
    if (!req.clinic.enabledModules.includes('earnings')) return res.status(403).json({ message: 'Earnings are not enabled for this clinic plan.' });
    if (!req.user.permissions.includes('earnings')) return res.status(403).json({ message: 'Permission required: earnings' });
  }
  if (!Array.isArray(req.body.items) || req.body.items.length < 1 || req.body.items.length > 50) {
    return res.status(400).json({ message: 'Select between 1 and 50 stock items to dispense.' });
  }
  if (patientId !== undefined && !isObjectId(patientId)) return res.status(400).json({ message: 'Patient ID is invalid.' });
  if (appointmentId !== undefined && !isObjectId(appointmentId)) return res.status(400).json({ message: 'Appointment ID is invalid.' });
  if (!patientId && !appointmentId) return res.status(400).json({ message: 'Select a patient or visit before dispensing stock.' });

  const [patient, appointment] = await Promise.all([
    patientId ? Patient.findOne({ _id: patientId, clinicId: req.user.clinicId }) : Promise.resolve(null),
    appointmentId ? Appointment.findOne({ _id: appointmentId, clinicId: req.user.clinicId }) : Promise.resolve(null),
  ]);
  if (patientId && !patient) return res.status(400).json({ message: 'Patient not found in this clinic.' });
  if (appointmentId && !appointment) return res.status(400).json({ message: 'Visit not found in this clinic.' });
  if (appointment?.patientId && patient && appointment.patientId.toString() !== patient._id.toString()) {
    return res.status(400).json({ message: 'The selected visit belongs to a different patient.' });
  }
  const linkedPatient = patient || (appointment?.patientId ? await Patient.findOne({ _id: appointment.patientId, clinicId: req.user.clinicId }) : null);
  const patientName = linkedPatient?.name || appointment?.patientName;
  if (!patientName) return res.status(400).json({ message: 'The visit does not contain a patient name.' });

  const requested = new Map();
  for (const entry of req.body.items) {
    if (!entry || !isObjectId(entry.stockItemId) || numberError(entry.quantity, { min: 1, integer: true }) || !Number.isSafeInteger(Number(entry.quantity))) {
      return sendValidationError(res, { items: 'Each stock item needs a valid item ID and positive whole-number quantity.' });
    }
    requested.set(entry.stockItemId, (requested.get(entry.stockItemId) || 0) + Number(entry.quantity));
  }
  const itemIds = [...requested.keys()];
  const items = await StockItem.find({ _id: { $in: itemIds }, clinicId: req.user.clinicId }).lean();
  if (items.length !== itemIds.length) return res.status(400).json({ message: 'One or more selected items are not in this clinic inventory.' });

  const dispenseId = randomUUID();
  const deductions = [];
  try {
    const updatedItems = [];
    for (const item of items) {
      const quantity = requested.get(item._id.toString());
      if (item.quantity < quantity) {
        const error = new Error(`Insufficient stock for ${item.name}.`);
        error.code = 'INSUFFICIENT_STOCK';
        throw error;
      }
      const currentBatches = item.batches?.length ? item.batches.map((batch) => ({ ...batch })) : item.quantity > 0 ? [{
        _id: new mongoose.Types.ObjectId(),
        batchNumber: item.batchNumber || '',
        quantity: item.quantity,
        purchasePrice: item.purchasePrice || 0,
        expiryDate: item.expiryDate,
        receivedAt: item.updatedAt || item.createdAt || new Date(),
      }] : [];
      const sortedBatches = currentBatches.filter((batch) => batch.quantity > 0).sort((left, right) => (
        (left.expiryDate ? new Date(left.expiryDate).getTime() : Infinity)
        - (right.expiryDate ? new Date(right.expiryDate).getTime() : Infinity)
      ));
      let remaining = quantity;
      const allocations = [];
      for (const batch of sortedBatches) {
        if (!remaining) break;
        const allocated = Math.min(remaining, batch.quantity);
        batch.quantity -= allocated;
        remaining -= allocated;
        allocations.push({
          _id: batch._id,
          quantity: allocated,
          batchNumber: batch.batchNumber || '',
          purchasePrice: batch.purchasePrice || item.purchasePrice || 0,
          expiryDate: batch.expiryDate,
        });
      }
      if (remaining > 0) {
        const error = new Error(`Insufficient batch stock for ${item.name}.`);
        error.code = 'INSUFFICIENT_STOCK';
        throw error;
      }
      const updated = await StockItem.findOneAndUpdate(
        { _id: item._id, clinicId: req.user.clinicId, quantity: { $gte: quantity }, __v: item.__v || 0 },
        { $set: { quantity: item.quantity - quantity, batches: currentBatches }, $inc: { __v: 1 } },
        { new: true, runValidators: true },
      );
      if (!updated) {
        const error = new Error(`Inventory for ${item.name} changed while you were dispensing. Refresh and try again.`);
        error.code = 'INVENTORY_CHANGED';
        throw error;
      }
      deductions.push({ item, quantity, allocations });
      updatedItems.push(updated);
    }
    const dispense = await StockDispense.create({
      clinicId: req.user.clinicId,
      dispenseId,
      patientId: linkedPatient?._id,
      patientName,
      appointmentId: appointment?._id,
      items: deductions.flatMap(({ item, allocations }) => allocations.map((allocation) => ({
        itemId: item._id, itemCode: item.itemCode, itemName: item.name,
        quantity: allocation.quantity, unit: item.unit, batchNumber: allocation.batchNumber, expiryDate: allocation.expiryDate,
      }))),
      chargeAmount,
      createdBy: req.user._id,
    });
    const transactions = await StockTransaction.insertMany(deductions.flatMap(({ item, allocations }) => allocations.map((allocation) => ({
      clinicId: req.user.clinicId,
      itemId: item._id,
      itemCode: item.itemCode,
      itemName: item.name,
      transactionType: 'out',
      dispenseId,
      quantity: allocation.quantity,
      purchasePrice: allocation.purchasePrice,
      batchNumber: allocation.batchNumber,
      expiryDate: allocation.expiryDate,
      patientId: linkedPatient?._id,
      patientName,
      createdBy: req.user._id,
    }))));
    const income = chargeAmount > 0 ? await Income.create({
      clinicId: req.user.clinicId,
      category: 'Medicine / Consumables',
      amount: chargeAmount,
      date: new Date(),
      patientName,
      patientId: linkedPatient?._id,
      dispenseId,
      notes: `Stock dispense ${dispenseId}`,
    }) : null;
    res.status(201).json({ dispense, transactions, income, items: updatedItems });
  } catch (error) {
    const rollbackErrors = [];
    for (const operation of [
      () => Income.deleteMany({ clinicId: req.user.clinicId, dispenseId }),
      () => StockTransaction.deleteMany({ clinicId: req.user.clinicId, dispenseId }),
      () => StockDispense.deleteOne({ clinicId: req.user.clinicId, dispenseId }),
      ...deductions.flatMap(({ item, allocations }) => allocations.map((allocation) => () => StockItem.updateOne(
        { _id: item._id, clinicId: req.user.clinicId },
        { $inc: { quantity: allocation.quantity, 'batches.$[batch].quantity': allocation.quantity } },
        { arrayFilters: [{ 'batch._id': allocation._id }] },
      ))),
    ]) {
      try { await operation(); } catch (rollbackError) { rollbackErrors.push(rollbackError); }
    }
    if (rollbackErrors.length) {
      console.error('Stock dispense rollback was incomplete', {
        dispenseId,
        errors: rollbackErrors.map((rollbackError) => ({ name: rollbackError.name, code: rollbackError.code })),
      });
    }
    if (error.code === 'INSUFFICIENT_STOCK' || error.code === 'INVENTORY_CHANGED') return res.status(409).json({ message: error.message });
    throw error;
  }
}));

router.get('/transactions', asyncRoute(async (req, res) => {
  res.json(await StockTransaction.find({ clinicId: req.user.clinicId }).sort({ receivedAt: -1 }));
}));

router.patch('/:id', allow('clinic_admin', 'staff'), asyncRoute(async (req, res) => {
  const data = pickCatalog(req.body);
  const fieldErrors = validateStockItem(data, false);
  if (Object.keys(fieldErrors).length) return sendValidationError(res, fieldErrors);
  if (data.minLevel === '') delete data.minLevel;
  for (const field of ['quantity', 'minLevel', 'purchasePrice']) {
    if (data[field] !== undefined && data[field] !== '') data[field] = Number(data[field]);
  }
  if (data.expiryDate === '') data.expiryDate = null;
  for (const field of ['itemCode', 'name', 'category', 'unit', 'batchNumber']) {
    if (data[field] !== undefined) data[field] = data[field].trim();
  }
  const item = await StockItem.findOneAndUpdate(
    { _id: req.params.id, clinicId: req.user.clinicId }, { $set: data, $inc: { __v: 1 } }, { new: true, runValidators: true },
  );
  if (!item) return res.status(404).json({ message: 'Stock item not found' });
  res.json(item);
}));

router.delete('/:id', allow('clinic_admin'), asyncRoute(async (req, res) => {
  const item = await StockItem.findOneAndDelete({ _id: req.params.id, clinicId: req.user.clinicId });
  if (!item) return res.status(404).json({ message: 'Stock item not found' });
  res.json({ message: 'Stock item deleted' });
}));

function isObjectId(value) {
  return typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);
}

function validateStockItem(data, creating) {
  const errors = {};
  for (const field of ['itemCode', 'name', 'category', 'unit']) {
    if ((creating || data[field] !== undefined)
      && (typeof data[field] !== 'string' || !data[field].trim() || data[field].length > 120)) {
      errors[field] = `${field} is required and must be 120 characters or fewer.`;
    }
  }
  for (const field of ['quantity', 'minLevel']) {
    if (data[field] !== undefined && data[field] !== '') {
      const message = numberError(data[field], { min: 0, integer: true });
      if (message) errors[field] = 'Quantity must be a non-negative whole number.';
    }
  }
  if (data.purchasePrice !== undefined && data.purchasePrice !== '') {
    const message = numberError(data.purchasePrice);
    if (message) errors.purchasePrice = 'Purchase price must be a non-negative number.';
  }
  if (data.expiryDate !== undefined && data.expiryDate !== '' && dateError(data.expiryDate)) {
    errors.expiryDate = 'Expiry date must be valid.';
  }
  if (data.batchNumber !== undefined && (typeof data.batchNumber !== 'string' || data.batchNumber.length > 120)) {
    errors.batchNumber = 'Batch number must be 120 characters or fewer.';
  }
  return errors;
}

export default router;
