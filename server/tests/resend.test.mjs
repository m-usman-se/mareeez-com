import test from 'node:test';
import assert from 'node:assert/strict';
import { templates } from '../utils/mailCatalog.js';
import { sendServiceEmail, sendWelcomeEmail, sendPasswordResetEmail, sendSubscriptionExpiryAlert } from '../utils/emailService.js';

test('Resend dispatch with fake transport and no real recipients', async t => {
  const env = process.env;
  process.env = { RESEND_API_KEY: 'test', EMAIL_FROM: 'Mareeez <team@example.org>', CLIENT_URL: 'https://example.org' };
  t.after(() => { process.env = env; });
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, request) => {
    assert.equal(url, 'https://api.resend.com/emails');
    requests.push(JSON.parse(request.body));
    return { ok: true };
  });
  const to = 'demo@example.org';
  assert.equal(new Set(templates.map(t => t.id)).size, 21);
  assert.equal(await sendWelcomeEmail({ to }), false);
  process.env.MAIL_APPROVED_DOMAIN = 'example.org';
  assert.equal(await sendServiceEmail('security', to + ',' + to), false);
  assert.equal(await sendServiceEmail('billing', to, { AMOUNT_PKR: '300' }), false);
  assert.equal(await sendPasswordResetEmail({ to, resetUrl: 'https://other.example.org/reset' }), false);
  for (const item of templates.filter(t => t.mode === 'Opt-in broadcast')) {
    assert.equal(await sendServiceEmail(item.alias.slice(8), to), false);
  }
  assert.equal(requests.length, 0);
  assert.equal(await sendWelcomeEmail({ to, password: 'never-send' }), true);
  assert.equal(await sendPasswordResetEmail({ to, resetUrl: 'https://example.org/reset?t=test' }), true);
  assert.equal(await sendSubscriptionExpiryAlert({ to, expiresAt: '2099-10-01' }), true);
  for (const key of ['notification', 'subscription', 'security', 'system-alert']) {
    assert.equal(await sendServiceEmail(key, to, key === 'subscription' ? { END_DATE: '1 October 2099' } : {}), true);
  }
  assert.equal(requests.length, 7);
  assert.ok(!JSON.stringify(requests).includes('never-send'));
  assert.deepEqual(requests[0].to, [to]);
  assert.equal(requests[0].template.id, templates[0].id);
});
