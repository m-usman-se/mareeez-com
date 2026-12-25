import { useState } from 'react';
import { Eye, EyeOff, ArrowRight, ShieldCheck } from 'lucide-react';
import api from './api.js';
import { validateCredentialValues } from './validation.js';
import { BrandLogo } from './BrandLogo.jsx';

function AuthPage({ onLogin }) {
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  async function submit(event) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget).entries());
    const errors = validateCredentialValues(form);
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post('/auth/login', form);
      onLogin(data);
    } catch (requestError) {
      setFieldErrors(requestError.response?.data?.fieldErrors || {});
      setError(requestError.response?.data?.message || 'Could not connect. Please try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-page">
      <div className="auth-visual">
        <div className="auth-brand">
          <div className="brand-mark">
            <BrandLogo size={38} darkSurface />
          </div>
          <div>
            <strong>mareeez.com</strong>
            <span>PHC COMPLIANCE SAAS</span>
          </div>
        </div>
        <div className="auth-message">
          <span className="eyebrow">CLINIC MANAGEMENT &amp; COMPLIANCE PLATFORM</span>
          <h1>
            From the first token
            <br />
            to the last visit.
          </h1>
          <p className="auth-subtagline">Keep handwritten prescriptions with each patient’s history.</p>
          <p>Manage appointments, print prescription slips and prepare five PHC registers for your clinic.</p>
          <div className="auth-plan-pill">
            <ShieldCheck size={15} /> <a href="/#pricing">Explore plans &amp; request pricing</a>
          </div>
          <div className="auth-trust">
            <ShieldCheck size={17} /> Use your own account on shared clinic computers.
          </div>
        </div>
        <div className="auth-decoration decoration-one" />
        <div className="auth-decoration decoration-two" />
        <span className="auth-version">MAREEEZ.COM · CLINIC MANAGEMENT &amp; PHC COMPLIANCE PLATFORM</span>
      </div>
      <div className="auth-panel">
        <form className="auth-form" onSubmit={submit}>
          <div className="auth-form-icon">
            <BrandLogo size={38} />
          </div>
          <span className="eyebrow">WELCOME TO MAREEEZ.COM</span>
          <h2>Sign in to your clinic</h2>
          <p>Use the email and password provided by your clinic administrator.</p>
          <label>
            Email address
            <input
              name="email"
              type="email"
              autoComplete="username"
              required
              aria-invalid={Boolean(fieldErrors.email)}
              placeholder="you@clinic.com"
            />
            {fieldErrors.email && <small className="field-error">{fieldErrors.email}</small>}
          </label>
          <div className="mb-4 flex flex-col gap-2">
            <label className="!mb-0" htmlFor="login-password">
              Password
            </label>
            <div className="relative">
              <input
                id="login-password"
                className="w-full !pr-12"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                aria-invalid={Boolean(fieldErrors.password)}
                placeholder="Enter your password"
              />
              <button
                type="button"
                className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-lg text-slate-500 hover:text-teal-800"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((value) => !value)}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {fieldErrors.password && <small className="field-error">{fieldErrors.password}</small>}
          </div>
          {error && (
            <div className="auth-error" role="alert">
              {error}
            </div>
          )}
          <button className="primary-button auth-submit" disabled={busy}>
            {busy ? 'Please wait…' : 'Sign in'}
            <ArrowRight size={16} />
          </button>
          <details className="login-help">
            <summary>Forgot your password?</summary>
            <p>
              Staff can ask a clinic admin to open Team access and choose Reset password. Clinic admins can
              contact their platform administrator. Never share passwords or patient details on WhatsApp.
            </p>
          </details>
        </form>
        <div className="auth-legal">
          <a href="/" style={{ textDecoration: 'underline' }}>
            New to Mareeez? View features, pricing &amp; demo
          </a>
        </div>
      </div>
    </div>
  );
}

export { AuthPage };
