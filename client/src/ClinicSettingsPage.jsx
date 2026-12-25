import { useEffect, useState } from 'react';
import { Building2, Check, ShieldCheck } from 'lucide-react';
import api from './api.js';
import { digitsOnly, validateBrandingValues } from './validation.js';
import { resolveMediaUrl } from './clinicUtils.js';

function ClinicSettingsPage({ user, onSaved }) {
  const [values, setValues] = useState(() => ({
    displayName: user.clinicSettings?.displayName || user.clinicName || '',
    tagline: user.clinicSettings?.tagline || '',
    specialties: user.clinicSettings?.specialties || '',
    phone: user.clinicSettings?.phone || '',
    address: user.clinicSettings?.address || '',
    footerNote: user.clinicSettings?.footerNote || '',
  }));
  const [logo, setLogo] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  useEffect(() => {
    if (!logo) {
      setPreviewUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(logo);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [logo]);

  async function submit(event) {
    event.preventDefault();
    const errors = validateBrandingValues(values, logo);
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      setError('Please correct the highlighted fields.');
      return;
    }
    setSaving(true);
    setError('');
    const form = new FormData();
    for (const [key, value] of Object.entries(values)) form.append(key, value);
    if (logo) form.append('logo', logo);
    try {
      const { data } = await api.patch('/branding', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      onSaved(data);
    } catch (requestError) {
      setFieldErrors(requestError.response?.data?.fieldErrors || {});
      setError(requestError.response?.data?.message || 'Could not save clinic settings.');
    } finally {
      setSaving(false);
    }
  }
  const setField = (field, value) => {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  return (
    <div className="data-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">CLINIC BRANDING &amp; PLAN</div>
          <h1>Clinic Settings</h1>
          <p>Set the clinic identity and printable receipt / prescription letterhead.</p>
        </div>
        <span className="pricing-chip">
          <ShieldCheck size={14} /> {user.clinic?.planTier || 'Clinic Plan'}
          {user.clinic?.monthlyFeePkr != null &&
            ` · PKR ${new Intl.NumberFormat('en-PK').format(user.clinic.monthlyFeePkr)}/month`}
        </span>
      </div>
      <form className="panel settings-panel" onSubmit={submit}>
        <div className="settings-logo-row">
          <div className="settings-logo-preview">
            {previewUrl || user.clinicSettings?.logoUrl ? (
              <img src={previewUrl || resolveMediaUrl(user.clinicSettings.logoUrl)} alt="Clinic logo preview" />
            ) : (
              <Building2 size={26} />
            )}
          </div>
          <label className="field-control">
            Clinic logo
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              aria-invalid={Boolean(fieldErrors.logo)}
              onChange={(event) => setLogo(event.target.files?.[0] || null)}
            />
            <small>PNG, JPEG, or WebP · up to 5 MB</small>
            {fieldErrors.logo && <small className="field-error">{fieldErrors.logo}</small>}
          </label>
        </div>
        <div className="settings-form-grid">
          <label className="field-control">
            Clinic display name
            <input
              required
              maxLength="120"
              aria-invalid={Boolean(fieldErrors.displayName)}
              value={values.displayName}
              onChange={(event) => setField('displayName', event.target.value)}
            />
            {fieldErrors.displayName && <small className="field-error">{fieldErrors.displayName}</small>}
          </label>
          <label className="field-control">
            Phone number
            <input
              type="tel"
              maxLength={11}
              inputMode="numeric"
              pattern="03[0-9]{9}"
              placeholder="03001234567"
              aria-invalid={Boolean(fieldErrors.phone)}
              value={digitsOnly(values.phone, 11)}
              onChange={(event) => setField('phone', digitsOnly(event.target.value, 11))}
            />
            {fieldErrors.phone && <small className="field-error">{fieldErrors.phone}</small>}
          </label>
          <label className="field-control">
            Tagline
            <input
              maxLength="200"
              aria-invalid={Boolean(fieldErrors.tagline)}
              value={values.tagline}
              onChange={(event) => setField('tagline', event.target.value)}
              placeholder="Care with compassion"
            />
            {fieldErrors.tagline && <small className="field-error">{fieldErrors.tagline}</small>}
          </label>
          <label className="field-control">
            Specialties
            <input
              maxLength="300"
              aria-invalid={Boolean(fieldErrors.specialties)}
              value={values.specialties}
              onChange={(event) => setField('specialties', event.target.value)}
              placeholder="Family medicine, pediatrics"
            />
            {fieldErrors.specialties && <small className="field-error">{fieldErrors.specialties}</small>}
          </label>
          <label className="field-control full-width">
            Clinic address
            <textarea
              rows="2"
              maxLength="300"
              aria-invalid={Boolean(fieldErrors.address)}
              value={values.address}
              onChange={(event) => setField('address', event.target.value)}
            />
            {fieldErrors.address && <small className="field-error">{fieldErrors.address}</small>}
          </label>
          <label className="field-control full-width">
            Receipt / Rx footer note
            <textarea
              rows="2"
              maxLength="300"
              aria-invalid={Boolean(fieldErrors.footerNote)}
              value={values.footerNote}
              onChange={(event) => setField('footerNote', event.target.value)}
              placeholder="Please bring this slip on your next visit"
            />
            {fieldErrors.footerNote && <small className="field-error">{fieldErrors.footerNote}</small>}
          </label>
        </div>
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        <div className="settings-actions">
          <span>Saved branding appears on printable documents.</span>
          <button className="primary-button" disabled={saving}>
            {saving ? 'Saving…' : 'Save clinic settings'}
            <Check size={15} />
          </button>
        </div>
      </form>
    </div>
  );
}

export { ClinicSettingsPage };
