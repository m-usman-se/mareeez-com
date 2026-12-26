import { templates } from './mailCatalog.js';

const dates = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'Asia/Karachi' });
const mailbox = /^[a-z0-9._%+-]+@([a-z0-9.-]+\.[a-z]{2,})$/i;

export function senderConfigured() {
  const from = process.env.EMAIL_FROM || '';
  const address = from.match(/^[\w .-]+ <([^<>]+)>$/)?.[1] || from;
  const domain = address.match(mailbox)?.[1]?.toLowerCase();
  return Boolean(process.env.RESEND_API_KEY && domain && domain !== 'resend.dev'
    && domain === process.env.MAIL_APPROVED_DOMAIN?.toLowerCase());
}

// This module handles individual service events only. Never pass request bodies through.
export async function sendServiceEmail(key, to, variables = {}, eventId) {
  try {
    const entry = templates.find(t => t.alias === 'mareeez-' + key);
    if (!entry || entry.mode === 'Opt-in broadcast' || !senderConfigured()
        || typeof to !== 'string' || !mailbox.test(to)) return false;
    if (entry.fields.length !== Object.keys(variables).length) return false;
    const template = { id: entry.id };
    if (entry.fields.length) template.variables = {};
    for (const field of entry.fields) {
      const value = variables[field];
      if (typeof value !== 'string' || !value.trim() || /[<>"'\x00-\x1f]/.test(value)) return false;
      if (field === 'RESET_URL') {
        const url = new URL(value);
        if (url.protocol !== 'https:' || url.username || url.password ||
            url.origin !== new URL(process.env.CLIENT_URL).origin) return false;
      } else if (value.length > 100 || /[&{}]/.test(value)) return false;
      template.variables[field] = value;
    }
    const headers = { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' };
    if (eventId) headers['Idempotency-Key'] = entry.alias + '/' + eventId;
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], template }),
    });
    if (!response.ok) console.warn('[mail] Delivery rejected', key, response.status);
    return response.ok;
  } catch {
    console.warn('[mail] Delivery unavailable', key);
    return false;
  }
}

export const sendWelcomeEmail = ({ to }) => sendServiceEmail('onboarding', to);
export const sendPasswordResetEmail = ({ to, resetUrl, expiresIn = '1 hour' }) =>
  sendServiceEmail('authentication', to, { VALID_FOR: expiresIn, RESET_URL: resetUrl });

export function sendSubscriptionExpiryAlert({ to, expiresAt }) {
  const date = new Date(expiresAt);
  if (!(date > new Date())) return Promise.resolve(false);
  return sendServiceEmail('reminder', to, { END_DATE: dates.format(date) });
}

export async function notifySubscription(User, clinic) {
  if (!senderConfigured() || !clinic.subscriptionExpiresAt) return;
  try {
    const admin = await User.findOne({ clinicId: clinic._id, role: 'clinic_admin' })
      .sort({ createdAt: 1 }).select('email');
    if (admin) await sendServiceEmail('subscription', admin.email,
      { END_DATE: dates.format(clinic.subscriptionExpiresAt) },
      clinic._id + '-' + new Date(clinic.subscriptionExpiresAt).getTime());
  } catch {
    console.warn('[mail] Subscription notification unavailable');
  }
}
