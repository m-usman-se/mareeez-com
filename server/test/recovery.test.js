import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { daily, readSnapshot, restore, unpack } from '../src/recovery.js';
import app from '../src/app.js';
import { User, Clinic, permissionsForRole } from '../src/models/index.js';

test('isolated recovery and clinic session checks', { skip: !process.env.LOCAL_REPLICA_TEST }, async t => {
  const id = randomUUID().replaceAll('-', '').slice(0, 12);
  process.env.BACKUP_KEY = randomBytes(32).toString('hex');
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  await mongoose.connect('mongodb://127.0.0.1:27124/mareeez_test_' + id);
  const db = mongoose.connection.db;
  const target = db.client.db('mareeez_restore_' + id);
  const http = app.listen(0, '127.0.0.1');
  t.after(async () => {
    http.close();
    await mongoose.disconnect();
  });
  await Promise.all(Object.values(mongoose.models).map(m => m.init()));
  const clinic = await Clinic.create({ name: 'Sample Clinic', email: 'clinic@example.test' });
  const password = randomBytes(18).toString('hex');
  const user = await User.create({ role: 'clinic_admin', permissions: permissionsForRole('clinic_admin'),
    clinicId: clinic._id, email: 'admin@example.test', name: 'Clinic Admin', password });
  const blob = randomBytes(5 * 1024 ** 2);
  const medical = db.collection('prescriptions');
  const { insertedId } = await medical.insertOne({ clinicId: clinic._id, slipFileData: blob, createdAt: new Date() });
  const url = 'http://127.0.0.1:' + http.address().port + '/api/auth/';
  const login = () => fetch(url+'login', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:user.email,password})});
  const response = await login();
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  const headers = {Authorization:'Bearer ' + (await response.json()).token};
  await t.test('daily retention and authenticated readback', async () => {
    for (const day of [1,1,2,3,4]) await daily(db, new Date(Date.UTC(2026,0,day)));
    assert.equal(await db.collection('recovery_v1').countDocuments(), 3);
    await assert.rejects(readSnapshot(db,'2026-01-01'));
  });
  const file = await readSnapshot(db,'2026-01-04');
  await t.test('wrong key and damaged archive leave target untouched', async () => {
    const original = process.env.BACKUP_KEY;
    process.env.BACKUP_KEY = randomBytes(32).toString('hex');
    await assert.rejects(unpack(file));
    process.env.BACKUP_KEY = original;
    const damaged = Buffer.from(file);
    damaged[40] ^= 1;
    await assert.rejects(restore(target, damaged));
    assert.equal(await target.listCollections().hasNext(), false);
  });
  await t.test('restore includes scans, users and unique indexes and refuses overwrite', async () => {
    await medical.deleteOne({ _id: insertedId });
    await assert.rejects(restore(db,file), /fresh/);
    await restore(target,file);
    const doc = await target.collection('prescriptions').findOne({_id:insertedId});
    assert.ok(doc.slipFileData.buffer.equals(blob));
    assert.ok(doc.clinicId.equals(clinic._id));
    assert.ok(doc.createdAt instanceof Date);
    const users = target.collection('users');
    assert.equal((await users.findOne({_id:user._id})).tokenVersion,1);
    assert.ok((await users.indexes()).some(i => i.key.email && i.unique));
    await assert.rejects(restore(target,file), /empty/);
  });
  await t.test('routine session refresh and sign out', async () => {
    for(let n=0;n<32;n++) assert.equal((await fetch(url+'me',{headers})).status,200);
    assert.equal((await fetch(url+'logout',{headers,method:'POST'})).status,204);
    assert.equal((await fetch(url+'me',{headers})).status,401);
    assert.equal((await login()).status,200);
  });
});

test('welcome email omits password in both text and HTML', async t => {
  const { sendWelcomeEmail } = await import('../utils/emailService.js');
  const saved = process.env.RESEND_API_KEY;
  process.env.RESEND_API_KEY = 'local-testing-only';
  t.after(() => {
    if (saved === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = saved;
  });
  const password = randomBytes(20).toString('hex');
  let body;
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    body = JSON.parse(options.body);
    return { ok: true };
  });
  await sendWelcomeEmail({ to:'test@example.test', name:'Sample', role:'Staff', clinicName:'Test', password });
  assert.ok(body.text && body.html);
  assert.ok(!JSON.stringify(body).includes(password));
});
