const RESEND_URL = 'https://api.resend.com/emails';
const DEFAULT_FROM = 'onboarding@resend.dev';
const REQUEST_TIMEOUT_MS = 8000;

export function sendWelcomeEmail({ to, name, role, clinicName }) {
  return prepareAndDeliver(() => {
    const loginUrl = safeUrl(`${(process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '')}/login`);
    return {
      to,
      subject: `Welcome to mareeez.com, ${name}`,
      html: emailLayout(`
        <h1>Welcome, ${escapeHtml(name)}</h1>
        <p>Your mareeez.com account is ready. Sign in with the details below.</p>
        <table role="presentation" cellpadding="8" cellspacing="0">
          ${detailRow('Role', role)}
          ${detailRow('Clinic', clinicName)}
          ${detailRow('Login email', to)}
        </table>
        ${loginButton(loginUrl)}
        <p style="color:#64748b;font-size:13px">Get your temporary password directly from your administrator and change it after sign-in.</p>
      `),
      text: `Welcome to mareeez.com, ${name}.\nRole: ${role}\nClinic: ${clinicName}\nLogin email: ${to}\nGet your temporary password directly from your administrator.\nSign in: ${loginUrl}`,
    };
  });
}

export function sendPasswordResetEmail({ to, name, resetUrl, expiresIn = '1 hour' }) {
  return prepareAndDeliver(() => {
    const link = safeUrl(resetUrl);
    return {
      to,
      subject: 'Reset your mareeez.com password',
      html: emailLayout(`
        <h1>Password reset</h1>
        <p>Hello ${escapeHtml(name)}, use the secure link below to reset your password. This link expires in ${escapeHtml(expiresIn)}.</p>
        ${loginButton(link, 'Reset password')}
      `),
      text: `Hello ${name}, reset your mareeez.com password using this link: ${link}\nThis link expires in ${expiresIn}.`,
    };
  });
}

export function sendSubscriptionExpiryAlert({ to, name, clinicName, expiresAt }) {
  return prepareAndDeliver(() => {
    const loginUrl = safeUrl(`${(process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '')}/login`);
    return {
      to,
      subject: 'Your mareeez.com clinic subscription is expiring',
      html: emailLayout(`
        <h1>Subscription reminder</h1>
        <p>Hello ${escapeHtml(name)}, the subscription for ${escapeHtml(clinicName)} expires on ${escapeHtml(expiresAt)}.</p>
        <p>Please contact your platform administrator to renew access.</p>
        ${loginButton(loginUrl)}
      `),
      text: `Hello ${name}, the subscription for ${clinicName} expires on ${expiresAt}. Please contact your platform administrator to renew access.\nSign in: ${loginUrl}`,
    };
  });
}

export function sendAnnouncementEmail({ to, name, subject, message }) {
  return prepareAndDeliver(() => {
    const safeSubject = String(subject || 'mareeez.com update').replace(/[\r\n]+/g, ' ').slice(0, 180);
    return {
      to,
      subject: safeSubject,
      html: emailLayout(`<h1>Hello ${escapeHtml(name)}</h1><p>${escapeHtml(message).replace(/\n/g, '<br>')}</p>`),
      text: `Hello ${name},\n\n${message}`,
    };
  });
}

async function prepareAndDeliver(createMessage) {
  try {
    return await deliver(createMessage());
  } catch (error) {
    console.warn('[email] Message preparation failed.', { name: error.name });
    return false;
  }
}

async function deliver({ to, subject, html, text }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn('[email] Skipped: RESEND_API_KEY is not configured.');
    return false;
  }
  if (typeof to !== 'string' || !to.trim()) {
    console.warn('[email] Skipped: recipient is missing.');
    return false;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(RESEND_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || DEFAULT_FROM,
        to: [to.trim()],
        subject,
        html,
        text,
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      console.warn('[email] Resend rejected the message.', { status: response.status });
      return false;
    }
    return true;
  } catch (error) {
    console.warn('[email] Resend request failed.', { name: error.name });
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

function emailLayout(content) {
  return `<!doctype html>
    <html><body style="margin:0;background:#f1f5f9;font-family:Arial,sans-serif;color:#1E293B">
      <div style="max-width:600px;margin:32px auto;background:#FFFFFF;border-radius:12px;overflow:hidden">
        <div style="padding:24px 32px;background:#0D9488;color:#FFFFFF;font-size:20px;font-weight:bold">mareeez.com</div>
        <div style="padding:28px 32px;line-height:1.6">${content}</div>
        <div style="padding:16px 32px;background:#f8fafc;color:#64748b;font-size:12px">Clinic Management &amp; PHC Compliance Platform</div>
      </div>
    </body></html>`;
}

function detailRow(label, value) {
  return `<tr><td style="color:#64748b">${escapeHtml(label)}</td><td style="color:#1E293B;font-weight:bold">${escapeHtml(value)}</td></tr>`;
}

function loginButton(url, label = 'Sign in to mareeez.com') {
  return `<p style="margin:24px 0"><a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 20px;background:#0D9488;color:#FFFFFF;text-decoration:none;border-radius:6px">${escapeHtml(label)}</a></p>`;
}

function safeUrl(value) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Email link must use HTTP or HTTPS.');
  return url.toString();
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}
