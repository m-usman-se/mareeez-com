import { sendServiceEmail } from '../utils/emailService.js';
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { gzip, gunzip } from 'node:zlib';
import { promisify } from 'node:util';
import mongoose from 'mongoose';
import './models/index.js';

const { BSON } = mongoose.mongo;
const compress = promisify(gzip);
const decompress = promisify(gunzip);
const MiB = 1024 ** 2;
const maxPacked = 32 * MiB;
const maxRaw = 64 * MiB;
const names = () => [...new Set(Object.values(mongoose.models).map(m => m.collection.name))].sort();
const snapshots = 'recovery_v1';
const parts = 'recovery_parts_v1';
const fail = reason => { throw new Error(reason); };

function key() {
  const hex = process.env.BACKUP_KEY;
  if (!/^[a-f0-9]{64}$/i.test(hex || '')) fail('BACKUP_KEY must contain 32 random bytes in hex');
  return Buffer.from(hex, 'hex');
}

export async function pack(db) {
  const session = db.client.startSession({ snapshot: true });
  const collections = [];
  let bytes = 0;
  try {
    const present = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name));
    for (const name of names()) {
      if (!present.has(name)) continue;
      const source = db.collection(name);
      const indexes = (await source.indexes()).filter(i => i.name !== '_id_')
        .map(({ v, ns, ...spec }) => spec);
      const rows = [];
      for await (const raw of source.find({}, { session, raw: true, batchSize: 100 })) {
        bytes += raw.length;
        if (bytes > maxRaw) fail('Recovery source size limit exceeded');
        rows.push(Buffer.from(raw));
      }
      collections.push({ name, indexes, rows });
    }
  } finally { await session.endSession(); }
  if (!collections.some(c => c.name === 'users' && c.rows.length)) fail('Refusing empty account database');
  const plain = BSON.serialize({ version: 1, created: new Date(), collections });
  if (plain.length > maxRaw) fail('Recovery archive size limit exceeded');
  const zipped = await compress(plain);
  if (zipped.length > maxPacked) fail('Compressed recovery size limit exceeded');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([cipher.update(zipped), cipher.final()]);
  return Buffer.concat([Buffer.from('MRZ1'), iv, cipher.getAuthTag(), body]);
}

export async function unpack(data) {
  if (data.length > maxPacked + 32 || data.subarray(0, 4).toString() !== 'MRZ1') fail('Invalid archive');
  const decipher = createDecipheriv('aes-256-gcm', key(), data.subarray(4, 16));
  decipher.setAuthTag(data.subarray(16, 32));
  const packed = Buffer.concat([decipher.update(data.subarray(32)), decipher.final()]);
  const archive = BSON.deserialize(await decompress(packed, { maxOutputLength: maxRaw }), { promoteBuffers: true });
  if (archive.version !== 1 || !archive.collections.every(c => names().includes(c.name))) fail('Unsupported archive');
  return archive;
}

export async function restore(db, data) {
  const archive = await unpack(data);
  if (!/^mareeez_restore_[a-z0-9_]{1,32}$/.test(db.databaseName)) fail('Use a fresh mareeez_restore_* database');
  if (await db.listCollections().hasNext()) fail('Target must be empty');
  for (const { name, rows, indexes } of archive.collections) {
    const dest = await db.createCollection(name);
    if (indexes.length) await dest.createIndexes(indexes);
    for (let i = 0; i < rows.length; i += 100) {
      const docs = rows.slice(i, i + 100).map(row => BSON.deserialize(row, { promoteValues: false }));
      await dest.insertMany(docs);
    }
    if (await dest.countDocuments() !== rows.length) fail('Row count mismatch');
  }
  // Require fresh logins before recovery data is brought back into service.
  await db.collection('users').updateMany({}, { $inc: { tokenVersion: 1 }, $unset: { resetDigest: '', resetUntil: '' } });
}

export async function readSnapshot(db, id) {
  const item = await db.collection(snapshots).findOne({ _id: id });
  if (!item) fail('Snapshot missing');
  const rows = await db.collection(parts).find({ run: item.run }).sort({ seq: 1 }).toArray();
  if (rows.length !== item.count) fail('Snapshot incomplete');
  const data = Buffer.concat(rows.map(row => row.payload.buffer));
  await unpack(data);
  return data;
}

export async function daily(db, now = new Date()) {
  const day = new Date(+now + 5 * 3600000).toISOString().slice(0, 10);
  const catalog = db.collection(snapshots);
  const chunks = db.collection(parts);
  if (await catalog.findOne({ _id: day })) return;
  const data = await pack(db);
  const run = randomUUID();
  let count = 0;
  for (let i = 0; i < data.length; i += 4 * MiB) {
    await chunks.insertOne({ run, seq: count++, created: new Date(), payload: data.subarray(i, i + 4 * MiB) });
  }
  const saved = await chunks.find({ run }).sort({ seq: 1 }).toArray();
  const copy = Buffer.concat(saved.map(row => row.payload.buffer));
  if (!copy.equals(data)) fail('Backup readback mismatch');
  await unpack(copy);
  try {
    await catalog.insertOne({ _id: day, run, count, verifiedAt: new Date() });
  } catch (err) {
    if (err.code !== 11000) throw err;
    await chunks.deleteMany({ run });
    return;
  }
  console.info('Recovery snapshot verified', day);
  const entries = await catalog.find().sort({ _id: -1 }).toArray();
  for (const old of entries.slice(3)) {
    await catalog.deleteOne({ _id: old._id, run: old.run });
    await chunks.deleteMany({ run: old.run });
  }
  await chunks.deleteMany({ run: { $nin: entries.map(e => e.run) }, created: { $lt: new Date(Date.now() - 86400000) } });
}

export function scheduleRecovery(db) {
  let active = false;
  const tick = async () => {
    if (active) return;
    active = true;
    try { await daily(db); }
    catch (err) {
      console.error('Recovery snapshot failed', err.name, err.code || 'check configuration and size');
      void sendServiceEmail('system-alert', process.env.SUPER_ADMIN_EMAIL, {}, new Date().toISOString().slice(0, 10));
    }
    finally { active = false; }
  };
  void tick();
  setInterval(tick, 30 * 60000).unref();
}
