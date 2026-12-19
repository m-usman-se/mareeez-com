import { Router } from 'express';
import { Appointment, Expense, Income, Patient, PhcRegisterEntry, StockItem } from '../../models/index.js';
import { asyncRoute } from '../../middleware/sanitize.js';
import { clinicDateKey, clinicDayBounds, clinicHour } from '../../utils/clinicTime.js';

const router = Router();

router.get('/', asyncRoute(async (req, res) => {
  const clinicId = req.user.clinicId;
  const now = new Date();
  const { start, end } = clinicDayBounds(clinicDateKey(now));
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const stockAlertEnd = new Date(start); stockAlertEnd.setDate(stockAlertEnd.getDate() + 30);
  const expirySoonFilter = { $or: [
    { batches: { $elemMatch: { quantity: { $gt: 0 }, expiryDate: { $gte: start, $lte: stockAlertEnd } } } },
      { $or: [{ batches: { $size: 0 } }, { batches: { $exists: false } }], expiryDate: { $gte: start, $lte: stockAlertEnd } },
  ] };
  const permissions = req.user.permissions || [];
  const can = (permission) => permissions.includes(permission);
  const fields = [];
  const queries = [];
  const add = (field, query) => { fields.push(field); queries.push(query); };
  if (can('patients')) add('patients', Patient.countDocuments({ clinicId }));
  if (can('appointments')) {
    add('totalAppointments', Appointment.countDocuments({ clinicId }));
    add('todayAppointments', Appointment.countDocuments({ clinicId, startsAt: { $gte: start, $lt: end } }));
    add('todayCompletedAppointments', Appointment.countDocuments({ clinicId, startsAt: { $gte: start, $lt: end }, status: 'Completed' }));
    add('todayPendingAppointments', Appointment.countDocuments({ clinicId, startsAt: { $gte: start, $lt: end }, status: { $in: ['Confirmed', 'Waiting'] } }));
    add('todayInConsultationAppointments', Appointment.countDocuments({ clinicId, startsAt: { $gte: start, $lt: end }, status: 'In Consultation' }));
    add('todayUnpaidAppointments', Appointment.countDocuments({ clinicId, startsAt: { $gte: start, $lt: end }, paymentStatus: 'Unpaid' }));
    add('upcomingAppointments', Appointment.countDocuments({ clinicId, startsAt: { $gte: now }, status: { $in: ['Confirmed', 'Waiting'] } }));
    add('completedAppointments', Appointment.countDocuments({ clinicId, status: 'Completed' }));
    add('cancelledAppointments', Appointment.countDocuments({ clinicId, status: 'Cancelled' }));
  }
  if (can('inventory')) {
    add('totalStockItems', StockItem.countDocuments({ clinicId }));
    add('outOfStockItems', StockItem.countDocuments({ clinicId, quantity: { $lte: 0 } }));
    add('lowStockItems', StockItem.countDocuments({ clinicId, $expr: { $and: [{ $gt: ['$quantity', 0] }, { $lte: ['$quantity', '$minLevel'] }] } }));
    add('nearExpiryItems', StockItem.countDocuments({ clinicId, ...expirySoonFilter }));
    add('stockAlerts', StockItem.countDocuments({
      clinicId,
      $or: [
        { $expr: { $lte: ['$quantity', '$minLevel'] } },
        { $and: [expirySoonFilter] },
        { batches: { $elemMatch: { quantity: { $gt: 0 }, expiryDate: { $lte: stockAlertEnd } } } },
        { $or: [{ batches: { $size: 0 } }, { batches: { $exists: false } }], expiryDate: { $lte: stockAlertEnd } },
      ],
    }));
  }
  if (can('earnings')) add('todayIncome', Income.aggregate([{ $match: { clinicId, date: { $gte: start, $lt: end } } }, { $group: { _id: null, total: { $sum: '$amount' } } }]));
  if (can('earnings')) add('monthlyIncome', Income.aggregate([{ $match: { clinicId, date: { $gte: monthStart, $lt: new Date(now.getFullYear(), now.getMonth() + 1, 1) } } }, { $group: { _id: null, total: { $sum: '$amount' } } }]));
  if (can('expenses')) add('todayExpenses', Expense.aggregate([{ $match: { clinicId, date: { $gte: start, $lt: end } } }, { $group: { _id: null, total: { $sum: '$amount' } } }]));
  if (can('phc_register')) {
    add('phcHygieneTodayCount', PhcRegisterEntry.countDocuments({
      clinicId,
      registerType: 'consumables_hygiene',
      entryDate: { $gte: start, $lt: end },
    }));
  }
  const values = await Promise.all(queries);
  const result = {};
  fields.forEach((field, index) => {
    const value = values[index];
    result[field] = Array.isArray(value) ? value[0]?.total || 0 : value;
  });
  if (can('phc_register')) {
    result.phcHygieneLoggedToday = Number(result.phcHygieneTodayCount || 0) > 0;
    result.phcHygieneReminderDue = !result.phcHygieneLoggedToday && clinicHour(now) >= 16;
  }
  res.json(result);
}));

export default router;
