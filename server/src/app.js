import { registerResearch } from './research.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import authRoutes from './modules/auth/routes.js';
import dashboardRoutes from './modules/dashboard/routes.js';
import patientRoutes from './modules/patients/routes.js';
import doctorRoutes from './modules/doctors/routes.js';
import appointmentRoutes from './modules/appointments/routes.js';
import stockRoutes from './modules/stock/routes.js';
import expenseRoutes from './modules/expenses/routes.js';
import incomeRoutes from './modules/income/routes.js';
import reportRoutes from './modules/reports/routes.js';
import teamRoutes from './modules/team/routes.js';
import superAdminRoutes from './modules/super-admin/routes.js';
import clinicRoutes from './modules/clinic/routes.js';
import analyticsRoutes from './modules/analytics/routes.js';
import brandingRoutes from './modules/branding/routes.js';
import prescriptionRoutes from './modules/prescriptions/routes.js';
import phcRegisterRoutes from './modules/phc-registers/routes.js';
import { authenticate, requireActiveSubscription, requirePermission, requireSuperAdmin } from './middleware/auth.js';
import { Clinic } from './models/index.js';
import { asyncRoute, rejectMongoOperators } from './middleware/sanitize.js';

const app = express();
const serverDirectory = path.dirname(fileURLToPath(import.meta.url));
app.disable('x-powered-by');
// Render terminates connections at its reverse proxy. Keep direct local requests untrusted.
if (process.env.RENDER === 'true') app.set('trust proxy', 1);
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});
app.set('query parser', 'simple');
app.use(helmet());
const configuredOrigins = [
  process.env.CLIENT_URL,
  ...(process.env.CORS_ORIGINS || '').split(',').map((origin) => origin.trim()),
].filter(Boolean);
if (process.env.NODE_ENV !== 'production') {
  configuredOrigins.push(
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:5174',
    'http://127.0.0.1:5174',
    'http://localhost:5175',
    'http://127.0.0.1:5175',
  );
}
const allowedOrigins = new Set(configuredOrigins.filter((origin) => (
  process.env.NODE_ENV !== 'production' || !/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(origin)
)));
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(null, false);
  },
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(morgan(':method :status :response-time ms'));
app.use(rejectMongoOperators);
app.use(
  '/uploads/clinic-logos',
  helmet.crossOriginResourcePolicy({ policy: 'cross-origin' }),
  express.static(path.resolve(serverDirectory, '../uploads/clinic-logos'), { dotfiles: 'deny', index: false, maxAge: '1d' }),
);

app.get('/uploads/clinic-logos/:filename', helmet.crossOriginResourcePolicy({ policy: 'cross-origin' }), asyncRoute(async (req, res) => {
  const { filename } = req.params;
  if (!/^[a-f0-9]{36}\.(png|jpe?g|webp)$/.test(filename)) return res.sendStatus(404);
  const clinic = await Clinic.findOne({ logo: filename }).select('+logoData');
  if (!clinic?.logoData) return res.sendStatus(404);
  res.type(path.extname(filename)).send(Buffer.from(clinic.logoData));
}));

app.get('/api/health', (req, res) => res.json({ status: 'ok', service: 'mareeez-clinic-api' }));
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 600, standardHeaders: true, legacyHeaders: false }));
app.post('/api/auth/login', rateLimit({
  windowMs: 15 * 60 * 1000, limit: 30, skipSuccessfulRequests: true,
  standardHeaders: true, legacyHeaders: false,
  message: { message: 'Too many unsuccessful sign-ins. Try again in 15 minutes.' },
}));
app.use('/api/auth', authRoutes);
registerResearch(app, [authenticate, requireSuperAdmin]);
app.use('/api', authenticate);
app.use('/api/super-admin', requireSuperAdmin, superAdminRoutes);
app.use('/api', requireActiveSubscription);
app.use('/api/dashboard', requirePermission('dashboard'), dashboardRoutes);
app.use('/api/patients', requirePermission('patients'), patientRoutes);
app.use('/api/doctors', requirePermission('doctors'), doctorRoutes);
app.use('/api/appointments', requirePermission('appointments'), appointmentRoutes);
app.use('/api/stock', requirePermission('inventory'), stockRoutes);
app.use('/api/expenses', requirePermission('expenses'), expenseRoutes);
app.use('/api/income', requirePermission('earnings'), incomeRoutes);
app.use('/api/reports', requirePermission('reports'), reportRoutes);
app.use('/api/team', requirePermission('manageStaff'), teamRoutes);
app.use('/api/clinic', requirePermission('manageStaff'), clinicRoutes);
app.use('/api/branding', requirePermission('branding'), brandingRoutes);
app.use('/api/prescriptions', requirePermission('prescriptions'), prescriptionRoutes);
app.use('/api/phc-registers', requirePermission('phc_register'), phcRegisterRoutes);
app.use('/api/analytics', analyticsRoutes);

app.use((req, res) => res.status(404).json({ message: 'Endpoint not found' }));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.name === 'ValidationError') {
    const fieldErrors = Object.fromEntries(Object.entries(error.errors || {}).map(([field, issue]) => [field, issue.message]));
    return res.status(400).json({ message: 'Please correct the invalid fields.', fieldErrors });
  }
  if (error.name === 'CastError') {
    return res.status(400).json({ message: 'One or more fields contain an invalid value.', fieldErrors: { [error.path || 'input']: 'Enter a valid value.' } });
  }
  if (error.status === 413) return res.status(413).json({ message: 'Request is too large.' });
  if (error.status === 400) return res.status(400).json({ message: 'Invalid request.' });
  if (error.code === 11000) return res.status(409).json({ message: 'A record with that unique value already exists' });
  if (error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ message: 'Uploaded file exceeds the maximum allowed size' });
  if (error.name === 'MulterError') return res.status(400).json({ message: 'The uploaded file or form fields are invalid.' });
  console.error('Unhandled API error', { name: error.name, code: error.code, method: req.method });
  res.status(500).json({ message: 'An unexpected server error occurred' });
});

export default app;
