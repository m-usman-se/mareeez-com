import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const { Schema, model } = mongoose;
export const moduleKeys = ['dashboard', 'patients', 'appointments', 'doctors', 'prescriptions', 'inventory', 'expenses', 'earnings', 'reports', 'team', 'branding', 'whatsapp', 'phc_register'];
const permissionNames = [...moduleKeys];
const permissionAliases = { stock: 'inventory', manageStaff: 'team' };
const personNamePattern = /^(?=.*[A-Za-z])[A-Za-z .-]{2,120}$/;
const emailPattern = /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+$/i;
const numericPattern = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const phonePattern = /^03\d{9}$/;
const cnicPattern = /^\d{13}$/;
const isOptionalPersonName = (value) => !value || personNamePattern.test(value.trim());
const isValidOptionalPhone = (value) => !value || phonePattern.test(value.replace(/[\s-]/g, ''));
const isInteger = (value) => Number.isSafeInteger(value);
const isValidBloodPressure = (value) => {
  if (!value) return true;
  const match = /^(\d{2,3})\s*\/\s*(\d{2,3})$/.exec(value);
  if (!match) return false;
  const systolic = Number(match[1]);
  const diastolic = Number(match[2]);
  return systolic >= 50 && systolic <= 250 && diastolic >= 30 && diastolic <= 150 && systolic > diastolic;
};
const isValidBloodSugar = (value) => !value || (numericPattern.test(value.trim())
  && Number.isFinite(Number(value)) && Number(value) >= 20 && Number(value) <= 800);
const isValidAgeSex = (value) => {
  if (!value) return true;
  const match = /^(\d{1,3})\s*Y(?:\s+(\d{1,2})\s*M)?(?:\s*\/\s*(M|F|O))?$/i.exec(value.trim());
  return Boolean(match && Number(match[1]) <= 130 && (match[2] === undefined || Number(match[2]) <= 11));
};

export function normalizePermissions(permissions = []) {
  return [...new Set(permissions.map((permission) => permissionAliases[permission] || permission).filter((permission) => permissionNames.includes(permission)))];
}

export function permissionsForRole(role) {
  if (role === 'clinic_admin') return [...permissionNames];
  if (role === 'super_admin') return [];
  return ['dashboard'];
}

export const Clinic = model('Clinic', new Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, lowercase: true, trim: true, unique: true, sparse: true, match: emailPattern, maxlength: 254 },
  phone: { type: String, trim: true, default: '', validate: { validator: isValidOptionalPhone, message: 'Phone must be an 11-digit Pakistani mobile number starting with 03.' } },
  address: { type: String, trim: true, default: '' },
  displayName: { type: String, trim: true, default: '' },
  tagline: { type: String, trim: true, default: '' },
  specialties: { type: String, trim: true, default: '' },
  logoData: { type: Buffer, select: false },
  logo: { type: String, default: '' },
  footerNote: { type: String, trim: true, default: '' },
  renewalContact: { type: String, trim: true, default: '', validate: { validator: isValidOptionalPhone, message: 'Renewal contact must be an 11-digit Pakistani mobile number starting with 03.' } },
  isActive: { type: Boolean, default: true, index: true },
  subscriptionPlan: { type: String, enum: ['Starter', 'Professional', 'Enterprise'], default: 'Starter' },
  planTier: { type: String, enum: ['Solo Practitioner', 'Small Clinic', 'Custom'], default: 'Small Clinic' },
  enabledModules: { type: [{ type: String, enum: moduleKeys }], default: () => [...moduleKeys] },
  maxDoctors: { type: Number, min: 0, validate: { validator: isInteger, message: 'Maximum doctors must be a whole number.' }, default: function defaultDoctorLimit() { return this.planTier === 'Small Clinic' ? 3 : 1; } },
  maxStaff: { type: Number, min: 0, validate: { validator: isInteger, message: 'Maximum staff must be a whole number.' }, default: function defaultStaffLimit() { return this.planTier === 'Small Clinic' ? 5 : 1; } },
  allowedStaffRoles: { type: [{ type: String, enum: ['Receptionist', 'Clinic Manager', 'Accountant'] }], default: ['Receptionist', 'Clinic Manager', 'Accountant'] },
  monthlyFeePkr: { type: Number, min: 0, default: 0 },
  subscriptionExpiresAt: { type: Date, default: null },
  doctorCount: { type: Number, min: 0, validate: { validator: isInteger, message: 'Doctor count must be a whole number.' }, default: 0 },
  staffCount: { type: Number, min: 0, validate: { validator: isInteger, message: 'Staff count must be a whole number.' }, default: 0 },
}, { timestamps: true }));

const userSchema = new Schema({
  clinicId: { type: Schema.Types.ObjectId, ref: 'Clinic', required: function requiredForClinicRoles() { return this.role !== 'super_admin'; }, index: true },
  name: { type: String, required: true, trim: true, maxlength: 120, match: personNamePattern },
  email: { type: String, required: true, lowercase: true, trim: true, unique: true, match: emailPattern, maxlength: 254 },
  password: { type: String, required: true, minLength: 8, select: false, validate: { validator: (value) => Boolean(value.trim()), message: 'Password cannot be blank.' } },
  tokenVersion: { type: Number, min: 0, default: 0 },
  role: { type: String, enum: ['super_admin', 'clinic_admin', 'staff'], default: 'staff', index: true },
  permissions: { type: [{ type: String, enum: permissionNames }], default() { return permissionsForRole(this?.role || 'staff'); } },
  staffTitle: { type: String, trim: true, default: '' },
}, { timestamps: true });

userSchema.pre('save', async function hashModifiedPassword() {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, 12);
});

export const User = model('User', userSchema);

const scoped = { clinicId: { type: Schema.Types.ObjectId, ref: 'Clinic', required: true, index: true } };

export const Doctor = model('Doctor', new Schema({
  ...scoped,
  name: { type: String, required: true, trim: true, maxlength: 120, match: personNamePattern },
  specialization: { type: String, required: true, trim: true },
  consultationFee: { type: Number, min: 0, required: true, default: 0 },
  phone: { type: String, required: true, trim: true, match: phonePattern },
  scheduleSlots: [{
    day: { type: String, enum: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] },
    start: { type: String, match: /^(?:[01]\d|2[0-3]):[0-5]\d$/ },
    end: { type: String, match: /^(?:[01]\d|2[0-3]):[0-5]\d$/ },
  }],
  isActive: { type: Boolean, default: true, index: true },
}, { timestamps: true }).index({ clinicId: 1, name: 1 }));

export const Patient = model('Patient', new Schema({
  ...scoped,
  patientId: { type: String, required: true },
  name: { type: String, required: true, trim: true, maxlength: 120, match: personNamePattern },
  relationName: { type: String, trim: true, default: '', validate: { validator: isOptionalPersonName, message: 'Relation name contains invalid characters.' } },
  age: { type: Number, min: 0, max: 130, validate: { validator: (value) => value === undefined || isInteger(value), message: 'Age must be a whole number from 0 to 130.' } },
  ageMonths: { type: Number, min: 0, max: 11, validate: { validator: isInteger, message: 'Additional age must be a whole number from 0 to 11.' }, default: 0 },
  gender: { type: String, enum: ['Female', 'Male', 'Other'] },
  cnic: { type: String, trim: true, default: '', validate: { validator: (value) => !value || cnicPattern.test(value), message: 'CNIC must contain exactly 13 digits.' } },
  phone: { type: String, required: true, trim: true, match: phonePattern },
  address: String,
  allergies: [String],
  conditions: [String],
  medicalHistory: String,
}, { timestamps: true }).index({ clinicId: 1, patientId: 1 }, { unique: true }));

export const disposalOptions = ['Discharged', 'Referred', 'Admitted'];

export const Appointment = model('Appointment', new Schema({
  ...scoped,
  patientId: { type: Schema.Types.ObjectId, ref: 'Patient' },
  visitType: { type: String, enum: ['OPD', 'Emergency'], default: 'OPD' },
  patientName: { type: String, required: true, trim: true, maxlength: 120, match: personNamePattern },
  relationName: { type: String, trim: true, default: '', validate: { validator: isOptionalPersonName, message: 'Relation name contains invalid characters.' } },
  patientAge: { type: Number, min: 0, max: 130, validate: { validator: (value) => value === undefined || isInteger(value), message: 'Age must be a whole number from 0 to 130.' } },
  patientAgeMonths: { type: Number, min: 0, max: 11, validate: { validator: isInteger, message: 'Additional age must be a whole number from 0 to 11.' }, default: 0 },
  patientGender: { type: String, enum: ['', 'Female', 'Male', 'Other'], default: '' },
  patientCnic: { type: String, trim: true, default: '', validate: { validator: (value) => !value || cnicPattern.test(value), message: 'CNIC must contain exactly 13 digits.' } },
  patientPhone: { type: String, trim: true, default: '', validate: { validator: (value) => !value || phonePattern.test(value), message: 'Phone must be an 11-digit Pakistani mobile number starting with 03.' } },
  patientAddress: { type: String, trim: true, default: '' },
  visitNumber: { type: String, trim: true, default: '1' },
  disposal: { type: String, enum: ['', ...disposalOptions], default: '' },
  doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
  doctorName: { type: String, required: true, trim: true, maxlength: 120, match: personNamePattern },
  startsAt: { type: Date, required: true },
  tokenDate: { type: String, required: true },
  tokenNumber: { type: Number, min: 1, required: true, validate: { validator: isInteger, message: 'Token number must be a positive whole number.' } },
  consultationFee: { type: Number, min: 0, required: true, default: 0 },
  paymentStatus: { type: String, enum: ['Paid', 'Unpaid'], default: 'Unpaid' },
  completedAt: Date,
  notes: String,
  status: { type: String, enum: ['Confirmed', 'Waiting', 'In Consultation', 'Completed', 'Cancelled'], default: 'Waiting' },
  nextFollowUpAt: { type: Date, default: null },
}, { timestamps: true }).index(
  { clinicId: 1, doctorId: 1, startsAt: 1 },
  {
    unique: true,
    partialFilterExpression: {
      $or: [
        { status: 'Confirmed' },
        { status: 'Waiting' },
        { status: 'In Consultation' },
      ],
    },
    name: 'appointment_active_slot',
  },
).index(
  { clinicId: 1, tokenDate: 1, tokenNumber: 1 },
  { unique: true, partialFilterExpression: { tokenNumber: { $type: 'number' } } },
));

const stockBatchSchema = new Schema({
  batchNumber: { type: String, trim: true, default: '' },
  quantity: { type: Number, min: 0, validate: { validator: isInteger, message: 'Batch quantity must be a non-negative whole number.' }, required: true },
  purchasePrice: { type: Number, min: 0, default: 0 },
  expiryDate: Date,
  receivedAt: { type: Date, default: Date.now },
});

export const StockItem = model('StockItem', new Schema({
  ...scoped,
  itemCode: { type: String, required: true, trim: true, uppercase: true },
  name: { type: String, required: true, trim: true },
  category: { type: String, required: true },
  unit: { type: String, required: true },
  quantity: { type: Number, min: 0, validate: { validator: isInteger, message: 'Quantity must be a non-negative whole number.' }, default: 0 },
  minLevel: { type: Number, min: 0, validate: { validator: isInteger, message: 'Minimum stock must be a non-negative whole number.' }, default: 0 },
  purchasePrice: { type: Number, min: 0, default: 0 },
  batchNumber: String,
  expiryDate: Date,
  batches: { type: [stockBatchSchema], default: [] },
}, { timestamps: true }).index({ clinicId: 1, itemCode: 1 }, { unique: true }));
export const Stock = StockItem;

export const StockTransaction = model('StockTransaction', new Schema({
  ...scoped,
  itemId: { type: Schema.Types.ObjectId, ref: 'StockItem', required: true },
  transactionType: { type: String, enum: ['in', 'out'], default: 'in', index: true },
  dispenseId: { type: String, default: '' },
  itemCode: String,
  itemName: String,
  quantity: { type: Number, min: 1, required: true, validate: { validator: isInteger, message: 'Transaction quantity must be a whole number.' } },
  purchasePrice: { type: Number, min: 0, default: 0 },
  batchNumber: String,
  expiryDate: Date,
  patientId: { type: Schema.Types.ObjectId, ref: 'Patient' },
  patientName: { type: String, trim: true, default: '', validate: { validator: isOptionalPersonName, message: 'Patient name contains invalid characters.' } },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  receivedAt: { type: Date, default: Date.now },
}, { timestamps: true }));

export const StockDispense = model('StockDispense', new Schema({
  ...scoped,
  dispenseId: { type: String, required: true, unique: true },
  patientId: { type: Schema.Types.ObjectId, ref: 'Patient' },
  patientName: { type: String, required: true, trim: true, maxlength: 120, match: personNamePattern },
  appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment' },
  items: [{
    itemId: { type: Schema.Types.ObjectId, ref: 'StockItem', required: true },
    itemCode: String,
    itemName: String,
    quantity: { type: Number, min: 1, required: true, validate: { validator: isInteger, message: 'Dispensed quantity must be a whole number.' } },
    unit: String,
    batchNumber: String,
    expiryDate: Date,
  }],
  chargeAmount: { type: Number, min: 0, default: 0 },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true }).index({ clinicId: 1, createdAt: -1 }));

export const Expense = model('Expense', new Schema({
  ...scoped,
  category: { type: String, required: true },
  amount: { type: Number, required: true, min: 0 },
  date: { type: Date, required: true },
  paymentMethod: { type: String, enum: ['Cash', 'Bank', 'Online'], required: true },
  notes: String,
  receiptData: { type: Buffer, select: false },
  receipt: String,
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true }));

export const Income = model('Income', new Schema({
  ...scoped,
  category: { type: String, enum: ['Consultation Fee', 'Operation', 'Medical Procedure', 'Lab Test', 'Dressing / Injection', 'Medicine / Consumables'], required: true },
  amount: { type: Number, required: true, min: 0 },
  date: { type: Date, required: true },
  patientName: { type: String, trim: true, default: '', validate: { validator: isOptionalPersonName, message: 'Patient name contains invalid characters.' } },
  patientId: { type: Schema.Types.ObjectId, ref: 'Patient' },
  doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor' },
  appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment' },
  dispenseId: { type: String, default: '' },
  notes: String,
}, { timestamps: true }).index(
  { clinicId: 1, appointmentId: 1 },
  { unique: true, partialFilterExpression: { appointmentId: { $exists: true } } },
));
export const Earning = Income;

export const Counter = model('Counter', new Schema({
  ...scoped,
  year: { type: Number, required: true },
  value: { type: Number, default: 0 },
}).index({ clinicId: 1, year: 1 }, { unique: true }));

export const AppointmentTokenCounter = model('AppointmentTokenCounter', new Schema({
  ...scoped,
  dateKey: { type: String, required: true },
  value: { type: Number, min: 0, default: 0 },
}).index({ clinicId: 1, dateKey: 1 }, { unique: true }));

export const Prescription = model('Prescription', new Schema({
  ...scoped,
  patientId: { type: Schema.Types.ObjectId, ref: 'Patient', index: true },
  patientName: { type: String, trim: true, default: '', validate: { validator: isOptionalPersonName, message: 'Patient name contains invalid characters.' } },
  doctorId: { type: Schema.Types.ObjectId, ref: 'Doctor', required: true },
  appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment', index: true },
  recordType: { type: String, enum: ['digital', 'handwritten_scan', 'combined'], default: 'digital' },
  vitals: {
    bloodPressure: { type: String, trim: true, default: '', validate: { validator: isValidBloodPressure, message: 'Blood pressure must be a realistic systolic/diastolic value.' } },
    temperatureF: { type: Number, min: 90, max: 110 },
    pulse: { type: Number, min: 30, max: 250 },
    weightKg: { type: Number, min: 0.5, max: 300 },
    bloodSugar: { type: String, trim: true, default: '', validate: { validator: isValidBloodSugar, message: 'Blood sugar must be from 20 to 800 mg/dL.' } },
  },
  complaints: { type: String, trim: true, default: '' },
  diagnosis: { type: String, trim: true, default: '' },
  medicines: [{
    name: { type: String, required: true, trim: true },
    dosage: { type: String, required: true, trim: true },
    timing: { type: String, enum: ['After Meal', 'Before Meal'], required: true },
    duration: { type: String, required: true, trim: true },
  }],
  advice: { type: String, trim: true, default: '' },
  notes: { type: String, trim: true, default: '' },
  nextFollowUpAt: { type: Date, default: null, index: true },
  slipFileData: { type: Buffer, select: false },
  slipFile: { type: String, default: '' },
  slipOriginalName: { type: String, default: '' },
  slipMimeType: { type: String, default: '' },
  slipUploadedAt: { type: Date, default: null },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true }).index({ clinicId: 1, patientId: 1, createdAt: -1 }).index({ clinicId: 1, appointmentId: 1 }));

export const phcRegisterTypes = [
  'opd_emergency',
  'consumables_hygiene',
  'complaints_feedback',
  'staff_leave_reliever',
  'visitor',
];

export const PhcRegisterEntry = model('PhcRegisterEntry', new Schema({
  ...scoped,
  registerType: { type: String, enum: phcRegisterTypes, required: true, index: true },
  appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment', index: true },
  entryDate: { type: Date, required: true, default: Date.now, index: true },
  // 1. OPD & Emergency Register
  dateTime: { type: Date },
  opdMrNumber: { type: String, trim: true, default: '' },
  name: { type: String, trim: true, default: '', validate: { validator: isOptionalPersonName, message: 'Name contains invalid characters.' } },
  relationName: { type: String, trim: true, default: '', validate: { validator: isOptionalPersonName, message: 'Relation name contains invalid characters.' } },
  ageSex: { type: String, trim: true, default: '', validate: { validator: isValidAgeSex, message: 'Enter a valid age and sex.' } },
  visitNumber: { type: String, trim: true, default: '' },
  cnicContact: { type: String, trim: true, default: '' },
  address: { type: String, trim: true, default: '' },
  serviceOrDoctor: { type: String, trim: true, default: '' },
  disposal: { type: String, enum: ['', ...disposalOptions], default: '' },
  // 2. Consumables & Daily Hygiene Log
  itemDescription: { type: String, trim: true, default: '' },
  received: { type: String, trim: true, default: '', match: /^\d*$/ },
  issued: { type: String, trim: true, default: '', match: /^\d*$/ },
  balance: { type: String, trim: true, default: '', match: /^\d*$/ },
  hygieneStatus: { type: String, trim: true, default: '' },
  remarks: { type: String, trim: true, default: '' },
  staffSign: { type: String, trim: true, default: '', validate: { validator: isOptionalPersonName, message: 'Staff name contains invalid characters.' } },
  // 3. Complaints & Feedback Register
  complainantParticulars: { type: String, trim: true, default: '', validate: { validator: isOptionalPersonName, message: 'Complainant name contains invalid characters.' } },
  contactNo: { type: String, trim: true, default: '', validate: { validator: (value) => !value || phonePattern.test(value), message: 'Phone must be an 11-digit Pakistani mobile number starting with 03.' } },
  complaintDetail: { type: String, trim: true, default: '' },
  priority: { type: String, trim: true, default: '' },
  investigationDetail: { type: String, trim: true, default: '' },
  datesComplainantContacted: { type: String, trim: true, default: '' },
  outcome: { type: String, trim: true, default: '' },
  dateComplainantInformed: { type: String, trim: true, default: '' },
  qualityImprovement: { type: String, trim: true, default: '' },
  signature: { type: String, trim: true, default: '' },
  // 4. Staff Leave & Reliever Register
  employeeId: { type: String, trim: true, default: '' },
  employeeName: { type: String, trim: true, default: '', validate: { validator: isOptionalPersonName, message: 'Employee name contains invalid characters.' } },
  department: { type: String, trim: true, default: '' },
  designation: { type: String, trim: true, default: '' },
  leaveType: { type: String, trim: true, default: '' },
  startDate: { type: Date },
  endDate: { type: Date },
  numberOfDays: { type: Number, min: 0, validate: { validator: (value) => value === undefined || isInteger(value), message: 'Number of days must be a non-negative whole number.' } },
  relieverNameDesignation: { type: String, trim: true, default: '' },
  // 5. Visitor Register
  srNo: { type: Number, min: 1, validate: { validator: (value) => value === undefined || isInteger(value), message: 'Serial number must be a positive whole number.' } },
  visitDate: { type: String, trim: true, default: '' },
  visitTime: { type: String, trim: true, default: '' },
  visitorName: { type: String, trim: true, default: '', validate: { validator: isOptionalPersonName, message: 'Visitor name contains invalid characters.' } },
  purposeOfVisit: { type: String, trim: true, default: '' },
  cnicNo: { type: String, trim: true, default: '', validate: { validator: (value) => !value || cnicPattern.test(value), message: 'CNIC must contain exactly 13 digits.' } },
  visitingDepartment: { type: String, trim: true, default: '' },
  visitingStaffName: { type: String, trim: true, default: '', validate: { validator: isOptionalPersonName, message: 'Visiting staff name contains invalid characters.' } },
  visitorSignature: { type: String, trim: true, default: '' },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true })
  .index({ clinicId: 1, registerType: 1, entryDate: -1 })
  .index(
    { clinicId: 1, registerType: 1, appointmentId: 1 },
    { unique: true, partialFilterExpression: { appointmentId: { $exists: true } } },
  ));
