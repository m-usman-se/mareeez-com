import 'dotenv/config';
import mongoose from 'mongoose';
import { User, permissionsForRole } from './src/models/index.js';

const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/clinic_management';
const superAdminEmail = (process.env.SUPER_ADMIN_EMAIL || 'superadmin@clinicsaas.com').toLowerCase().trim();
const superAdminPassword = process.env.SUPER_ADMIN_PASSWORD;
const legacyCollections = [
  'clinics', 'users', 'patients', 'appointments', 'stock', 'stocks', 'stockitems',
  'expenses', 'earnings', 'incomes', 'stocktransactions', 'stockdispenses', 'prescriptions',
  'counters', 'doctors', 'appointmenttokencounters', 'phcregisterentries',
];

function assertSafeResetTarget(connectionString) {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to reset a production database.');
  const parsed = new URL(connectionString);
  const database = decodeURIComponent(parsed.pathname.slice(1).split('/')[0] || '');
  const localHosts = ['localhost', '127.0.0.1', '::1'];
  if (!database || ['admin', 'config', 'local'].includes(database)) {
    throw new Error('MONGODB_URI must target an application database, not a MongoDB system database.');
  }
  if (!localHosts.includes(parsed.hostname.toLowerCase()) && process.env.ALLOW_REMOTE_DB_RESET !== 'true') {
    throw new Error('Refusing to reset a remote database. Set ALLOW_REMOTE_DB_RESET=true only after verifying the target.');
  }
  return { host: parsed.hostname, database };
}

async function resetAndSeed() {
  const target = assertSafeResetTarget(uri);
  if (!/^\S+@\S+\.\S+$/.test(superAdminEmail)) throw new Error('SUPER_ADMIN_EMAIL must be a valid email address.');
  if (typeof superAdminPassword !== 'string' || !superAdminPassword.trim() || superAdminPassword.length < 12) {
    throw new Error('Set a non-blank SUPER_ADMIN_PASSWORD of at least 12 characters before resetting the database.');
  }

  await mongoose.connect(uri);
  try {
    const collections = await mongoose.connection.db.listCollections({}, { nameOnly: true }).toArray();
    const existing = new Set(collections.filter((collection) => collection.type === 'collection').map((collection) => collection.name));
    let removed = 0;
    for (const collectionName of legacyCollections) {
      if (!existing.has(collectionName)) continue;
      const result = await mongoose.connection.db.collection(collectionName).deleteMany({});
      removed += result.deletedCount;
    }

    await User.create({
      name: 'Clinic SaaS Super Admin',
      email: superAdminEmail,
      password: superAdminPassword,
      role: 'super_admin',
      permissions: permissionsForRole('super_admin'),
    });

    const userCount = await User.countDocuments({});
    if (userCount !== 1) throw new Error(`Reset verification failed: expected one user, found ${userCount}.`);
    const remaining = await Promise.all(legacyCollections.filter((name) => name !== 'users').map(async (name) => ({
      name,
      count: existing.has(name) ? await mongoose.connection.db.collection(name).countDocuments({}) : 0,
    })));
    const nonEmpty = remaining.filter((collection) => collection.count > 0);
    if (nonEmpty.length) throw new Error(`Reset verification failed: remaining records in ${nonEmpty.map((collection) => collection.name).join(', ')}.`);
    console.log(`Database reset complete: ${target.database} on ${target.host}; removed ${removed} existing records.`);
    console.log(`Email: ${superAdminEmail}`);
    console.log('Password read from SUPER_ADMIN_PASSWORD; it is not printed.');
  } finally {
    await mongoose.disconnect();
  }
}

resetAndSeed().catch((error) => {
  console.error('Database reset failed:', { name: error.name, code: error.code });
  process.exitCode = 1;
});
