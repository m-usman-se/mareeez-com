import { Router } from 'express';
import ExcelJS from 'exceljs';
import { Appointment, Expense, Income, StockItem, StockTransaction } from '../../models/index.js';
import { asyncRoute } from '../../middleware/sanitize.js';

const router = Router();
const reportNames = [
  'inventory', 'stock-in', 'low-stock', 'expiry',
  'appointments-daily', 'appointments-weekly', 'appointments-monthly', 'appointments-custom',
  'patient-visits',
  'earnings-daily', 'earnings-weekly', 'earnings-monthly', 'earnings-yearly', 'earnings-custom',
  'expenses-daily', 'expenses-weekly', 'expenses-monthly', 'expenses-yearly', 'expenses-custom',
];
const expenseCategories = [
  'Staff Salaries', 'Electricity & Utilities', 'Rent', 'Medical Supplies',
  'Medicine Purchases', 'Equipment & Maintenance', 'Cleaning & Other Expenses',
];

router.get('/:report.xlsx', asyncRoute(async (req, res) => {
  const { report } = req.params;
  if (!reportNames.includes(report)) return res.status(404).json({ message: 'Report not found' });
  if (!hasReportPermission(report, req.user.permissions)) {
    return res.status(403).json({ message: 'You do not have permission to export this report' });
  }
  const { rows } = await buildReport(report, req.query, req.user.clinicId);
  const exportRows = rows.length ? rows : [{ Result: 'No records for this report period' }];
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'mareeez.com';
  workbook.created = new Date();
  const sheet = workbook.addWorksheet(report.slice(0, 31));
  sheet.columns = Object.keys(exportRows[0]).map((header) => ({
    header,
    key: header,
    width: Math.min(34, Math.max(14, header.length + 3)),
  }));
  sheet.addRows(exportRows);
  sheet.columns.forEach((column, index) => {
    if (['Amount (PKR)', 'Purchase Price (PKR)', 'Consultation Fee (PKR)'].includes(column.header)) {
      sheet.getColumn(index + 1).numFmt = '"Rs. "#,##0';
    }
  });
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D9488' } };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${report}-${new Date().toISOString().slice(0, 10)}.xlsx"`);
  await workbook.xlsx.write(res);
  res.end();
}));

router.get('/:report/summary', asyncRoute(async (req, res) => {
  const { report } = req.params;
  if (!reportNames.includes(report)) return res.status(404).json({ message: 'Report not found' });
  if (!hasReportPermission(report, req.user.permissions)) {
    return res.status(403).json({ message: 'You do not have permission to view this report' });
  }
  res.json(await buildReport(report, req.query, req.user.clinicId));
}));

function hasReportPermission(report, permissions = []) {
  const required = report.startsWith('earnings-') ? ['earnings']
    : report.startsWith('expenses-') ? ['expenses']
      : ['inventory', 'stock-in', 'low-stock', 'expiry'].includes(report) ? ['inventory']
        : report === 'patient-visits' ? ['patients', 'appointments'] : ['appointments'];
  return required.every((permission) => permissions.includes(permission));
}

async function buildReport(report, query, clinicId) {
  const range = dateRangeForReport(report, query);
  const patientName = typeof query.patientName === 'string' ? query.patientName.trim().slice(0, 100) : '';
  const category = typeof query.category === 'string' ? query.category : '';
  if (category && !expenseCategories.includes(category)) throw badRequest('Invalid expense category');
  let rows = [];

  if (['inventory', 'low-stock', 'expiry'].includes(report)) {
    const filter = report === 'low-stock'
      ? { clinicId, $expr: { $lte: ['$quantity', '$minLevel'] } }
      : { clinicId };
    const items = await StockItem.find(filter).sort({ name: 1 }).lean();
    rows = items.flatMap((item) => {
      const batches = item.batches?.length ? item.batches : [{
        quantity: item.quantity,
        purchasePrice: item.purchasePrice,
        batchNumber: item.batchNumber,
        expiryDate: item.expiryDate,
      }];
      return batches
        .filter((batch) => report !== 'expiry' || batch.expiryDate && new Date(batch.expiryDate) <= new Date(Date.now() + 90 * 86400000))
        .map((batch) => ({
          'Item Code': item.itemCode, Item: item.name, Category: item.category, Unit: item.unit,
          Quantity: batch.quantity, 'Total Available': item.quantity, 'Minimum Level': item.minLevel,
          'Purchase Price (PKR)': batch.purchasePrice ?? item.purchasePrice,
          Batch: batch.batchNumber || '', 'Expiry Date': dateText(batch.expiryDate),
        }));
    });
  } else if (report === 'stock-in') {
    const filter = { clinicId, $or: [{ transactionType: 'in' }, { transactionType: { $exists: false } }] };
    if (range) filter.receivedAt = { $gte: range.from, $lt: range.to };
    const transactions = await StockTransaction.find(filter).sort({ receivedAt: -1 }).lean();
    rows = transactions.map((item) => ({
      Date: dateText(item.receivedAt), 'Item Code': item.itemCode, Item: item.itemName, Quantity: item.quantity,
      'Purchase Price (PKR)': item.purchasePrice, Batch: item.batchNumber || '', 'Expiry Date': dateText(item.expiryDate),
    }));
  } else if (report.startsWith('appointments-') || report === 'patient-visits') {
    const filter = { clinicId };
    if (range) filter.startsAt = { $gte: range.from, $lt: range.to };
    if (patientName) filter.patientName = { $regex: escapeRegex(patientName), $options: 'i' };
    const appointments = await Appointment.find(filter).sort({ patientName: 1, startsAt: -1 }).lean();
    rows = appointments.map((item) => ({
      Patient: item.patientName, 'Token #': item.tokenNumber, Date: dateText(item.startsAt), Doctor: item.doctorName,
      'Consultation Fee (PKR)': item.consultationFee, Payment: item.paymentStatus, Status: item.status, Notes: item.notes || '',
    }));
  } else if (report.startsWith('expenses-')) {
    const filter = { clinicId };
    if (range) filter.date = { $gte: range.from, $lt: range.to };
    if (category) filter.category = category;
    const expenses = await Expense.find(filter).sort({ date: -1 }).lean();
    rows = expenses.map((item) => ({
      Date: dateText(item.date), Category: item.category, 'Amount (PKR)': item.amount,
      'Payment Method': item.paymentMethod, Notes: item.notes || '', Receipt: item.receipt || '',
    }));
    rows.push({ Date: 'TOTAL', Category: `${expenses.length} records`, 'Amount (PKR)': expenses.reduce((sum, item) => sum + item.amount, 0), 'Payment Method': '', Notes: '', Receipt: '' });
  } else {
    const filter = { clinicId };
    if (range) filter.date = { $gte: range.from, $lt: range.to };
    const earnings = await Income.find(filter).sort({ date: -1 }).lean();
    rows = earnings.map((item) => ({
      Date: dateText(item.date), Category: item.category, 'Amount (PKR)': item.amount,
      Patient: item.patientName || '', Notes: item.notes || '',
    }));
    rows.push({ Date: 'TOTAL', Category: `${earnings.length} records`, 'Amount (PKR)': earnings.reduce((sum, item) => sum + item.amount, 0), Patient: '', Notes: '' });
  }

  return {
    report,
    period: range ? `${localDateText(range.from)} to ${localDateText(new Date(range.to.getTime() - 86400000))}` : 'All available records',
    rows,
  };
}

function dateRangeForReport(report, query) {
  const hasStart = query.startDate !== undefined;
  const hasEnd = query.endDate !== undefined;
  if (hasStart !== hasEnd) throw badRequest('Both startDate and endDate are required');
  if (hasStart) {
    const from = parseDate(query.startDate);
    const endDate = parseDate(query.endDate);
    if (!from || !endDate) throw badRequest('Dates must use the YYYY-MM-DD format');
    const to = new Date(endDate);
    to.setDate(to.getDate() + 1);
    if (from >= to) throw badRequest('startDate must be on or before endDate');
    return { from, to };
  }

  const now = new Date();
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  let from;
  let to;
  if (report.endsWith('-daily')) {
    from = start;
    to = new Date(start); to.setDate(to.getDate() + 1);
  } else if (report.endsWith('-weekly')) {
    from = new Date(start); from.setDate(from.getDate() - ((from.getDay() + 6) % 7));
    to = new Date(from); to.setDate(to.getDate() + 7);
  } else if (report.endsWith('-monthly')) {
    from = new Date(now.getFullYear(), now.getMonth(), 1);
    to = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  } else if (report.endsWith('-yearly')) {
    from = new Date(now.getFullYear(), 0, 1);
    to = new Date(now.getFullYear() + 1, 0, 1);
  } else if (report.endsWith('-custom')) {
    throw badRequest('Custom reports require startDate and endDate');
  }
  return from ? { from, to } : null;
}

function parseDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00`);
  const [year, month, day] = value.split('-').map(Number);
  return Number.isNaN(date.getTime()) || date.getFullYear() !== year || date.getMonth() + 1 !== month || date.getDate() !== day ? null : date;
}

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function dateText(date) {
  return date ? new Date(date).toISOString().slice(0, 10) : '';
}

function localDateText(date) {
  const value = new Date(date);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}

export default router;
