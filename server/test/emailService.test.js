import assert from 'node:assert/strict';
import test from 'node:test';
import { sendPasswordResetEmail, sendWelcomeEmail } from '../utils/emailService.js';

function isolateEnvironment(t) {
  const original = {
    apiKey: process.env.RESEND_API_KEY,
    emailFrom: process.env.EMAIL_FROM,
    clientUrl: process.env.CLIENT_URL,
    fetch: globalThis.fetch,
    warn: console.warn,
  };
  t.after(() => {
    if (original.apiKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = original.apiKey;
    if (original.emailFrom === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = original.emailFrom;
    if (original.clientUrl === undefined) delete process.env.CLIENT_URL;
    else process.env.CLIENT_URL = original.clientUrl;
    globalThis.fetch = original.fetch;
    console.warn = original.warn;
  });
}

test('welcome email uses branded content and keeps credential fields out of logs', async (t) => {
  isolateEnvironment(t);
  process.env.RESEND_API_KEY = 'test-resend-key';
  process.env.EMAIL_FROM = '';
  process.env.CLIENT_URL = 'https://mareeez.example/';
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url, options, payload: JSON.parse(options.body) };
    return { ok: true, status: 200 };
  };

  const sent = await sendWelcomeEmail({
    to: 'staff@example.com',
    name: '<Staff Name>',
    role: 'Staff',
    clinicName: 'Clinic & Care',
    password: 'temporary-password',
  });

  assert.equal(sent, true);
  assert.equal(request.url, 'https://api.resend.com/emails');
  assert.equal(request.options.headers.Authorization, 'Bearer test-resend-key');
  assert.equal(request.payload.from, 'onboarding@resend.dev');
  assert.deepEqual(request.payload.to, ['staff@example.com']);
  assert.match(request.payload.html, /#0D9488/);
  assert.match(request.payload.html, /&lt;Staff Name&gt;/);
  assert.match(request.payload.html, /Clinic &amp; Care/);
  assert.match(request.payload.html, /temporary-password/);
  assert.match(request.payload.html, /https:\/\/mareeez\.example\/login/);
  assert.doesNotMatch(JSON.stringify(warnings), /test-resend-key|temporary-password/);
});

test('email failures are non-throwing and safe reset links reject unsafe protocols', async (t) => {
  isolateEnvironment(t);
  process.env.RESEND_API_KEY = '';
  const warnings = [];
  console.warn = (...args) => warnings.push(args);
  let fetchCalls = 0;
  globalThis.fetch = async () => { fetchCalls += 1; throw new Error('sensitive provider detail'); };

  assert.equal(await sendWelcomeEmail({
    to: 'staff@example.com', name: 'Staff', role: 'Staff', clinicName: 'Clinic', password: 'not-for-logs',
  }), false);
  assert.equal(fetchCalls, 0);

  process.env.RESEND_API_KEY = 'test-resend-key';
  assert.equal(await sendPasswordResetEmail({
    to: 'staff@example.com', name: 'Staff', resetUrl: 'javascript:alert(1)',
  }), false);
  assert.equal(fetchCalls, 0);

  globalThis.fetch = async () => {
    fetchCalls += 1;
    return { ok: false, status: 401 };
  };
  assert.equal(await sendWelcomeEmail({
    to: 'staff@example.com', name: 'Staff', role: 'Staff', clinicName: 'Clinic', password: 'not-for-logs',
  }), false);
  assert.equal(fetchCalls, 1);
  assert.doesNotMatch(JSON.stringify(warnings), /test-resend-key|not-for-logs|sensitive provider detail/);
});
