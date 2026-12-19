import { Router } from 'express';
import { Appointment, Expense, Income } from '../../models/index.js';
import { asyncRoute } from '../../middleware/sanitize.js';

const router = Router();

router.get('/finance', asyncRoute(async (req, res) => {
  const canAccessModule = (module) => req.user.permissions?.includes(module) === true
    && req.clinic?.enabledModules?.includes(module) === true;
  const canSeeExpenses = canAccessModule('expenses');
  const canSeeAppointments = canAccessModule('appointments');
  const canSeeIncome = canAccessModule('earnings');
  if (!canSeeIncome && !canSeeExpenses && !canSeeAppointments) return res.status(403).json({ message: 'Analytics permission is required' });

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth() - 5, 1);
  const dayStart = new Date(now); dayStart.setDate(dayStart.getDate() - 13); dayStart.setHours(0, 0, 0, 0);
  const clinicId = req.user.clinicId;
  const monthKeys = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  });
  const dayKeys = Array.from({ length: 14 }, (_, index) => {
    const date = new Date(dayStart);
    date.setDate(dayStart.getDate() + index);
    return date.toISOString().slice(0, 10);
  });
  const [
    incomeByMonth, expensesByMonth, expensesByCategory, dailyEarnings, monthlyEarnings,
    dailyIncomeRows, dailyExpenseRows, appointmentRows,
  ] = await Promise.all([
    canSeeIncome && canSeeExpenses ? Income.aggregate([
      { $match: { clinicId, date: { $gte: monthStart, $lte: now } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$date' } }, earnings: { $sum: '$amount' } } },
      { $sort: { _id: 1 } },
    ]) : Promise.resolve([]),
    canSeeIncome && canSeeExpenses ? Expense.aggregate([
      { $match: { clinicId, date: { $gte: monthStart, $lte: now } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$date' } }, expenses: { $sum: '$amount' } } },
      { $sort: { _id: 1 } },
    ]) : Promise.resolve([]),
    canSeeExpenses ? Expense.aggregate([
      { $match: { clinicId, date: { $gte: monthStart, $lte: now } } },
      { $group: { _id: '$category', amount: { $sum: '$amount' } } },
      { $sort: { amount: -1 } },
    ]) : Promise.resolve([]),
    canSeeIncome ? Income.aggregate([
      { $match: { clinicId, date: { $gte: dayStart, $lte: now } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$date' } }, amount: { $sum: '$amount' } } },
      { $sort: { _id: 1 } },
    ]) : Promise.resolve([]),
    canSeeIncome ? Income.aggregate([
      { $match: { clinicId, date: { $gte: monthStart, $lte: now } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$date' } }, amount: { $sum: '$amount' } } },
      { $sort: { _id: 1 } },
    ]) : Promise.resolve([]),
    canSeeIncome && canSeeExpenses ? Income.aggregate([
      { $match: { clinicId, date: { $gte: dayStart, $lte: now } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$date' } }, amount: { $sum: '$amount' } } },
    ]) : Promise.resolve([]),
    canSeeIncome && canSeeExpenses ? Expense.aggregate([
      { $match: { clinicId, date: { $gte: dayStart, $lte: now } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$date' } }, amount: { $sum: '$amount' } } },
    ]) : Promise.resolve([]),
    canSeeAppointments ? Appointment.aggregate([
      { $match: { clinicId, startsAt: { $gte: monthStart, $lte: now } } },
      { $group: {
        _id: { month: { $dateToString: { format: '%Y-%m', date: '$startsAt' } }, status: '$status' },
        count: { $sum: 1 },
      } },
    ]) : Promise.resolve([]),
  ]);
  const byMonth = (rows, key) => new Map(rows.map((row) => [row._id, row[key]]));
  const incomeMap = byMonth(incomeByMonth, 'earnings');
  const expenseMap = byMonth(expensesByMonth, 'expenses');
  const incomeByDay = byMonth(dailyIncomeRows, 'amount');
  const expensesByDay = byMonth(dailyExpenseRows, 'amount');
  const appointmentMap = new Map();
  for (const row of appointmentRows) {
    const counts = appointmentMap.get(row._id.month) || {
      confirmed: 0, inConsultation: 0, completed: 0, cancelled: 0,
    };
    const statusKey = row._id.status === 'Confirmed' || row._id.status === 'Waiting'
      ? 'confirmed'
      : row._id.status === 'In Consultation'
        ? 'inConsultation'
        : row._id.status.toLowerCase();
    counts[statusKey] = (counts[statusKey] || 0) + row.count;
    appointmentMap.set(row._id.month, counts);
  }
  res.json({
    monthlyComparison: canSeeIncome && canSeeExpenses
      ? monthKeys.map((month) => ({ month, earnings: incomeMap.get(month) || 0, expenses: expenseMap.get(month) || 0 }))
      : [],
    dailyComparison: canSeeIncome && canSeeExpenses
      ? dayKeys.map((date) => ({ date, earnings: incomeByDay.get(date) || 0, expenses: expensesByDay.get(date) || 0 }))
      : [],
    expensesByCategory: canSeeExpenses ? expensesByCategory.map((row) => ({ category: row._id, amount: row.amount })) : [],
    dailyEarnings: canSeeIncome ? dailyEarnings.map((row) => ({ date: row._id, amount: row.amount })) : [],
    monthlyEarnings: canSeeIncome ? monthlyEarnings.map((row) => ({ month: row._id, amount: row.amount })) : [],
    appointmentTrends: canSeeAppointments
      ? monthKeys.map((month) => ({ month, ...(appointmentMap.get(month) || {
        confirmed: 0, inConsultation: 0, completed: 0, cancelled: 0,
      }) }))
      : [],
  });
}));

export default router;
