import { ModalSurface } from './ModalSurface.jsx';
import { useState } from 'react';
import { ArrowRight, KeyRound, X } from 'lucide-react';
import api from './api.js';
import { filterPersonNameInput, validateProfileValues } from './validation.js';
import { roleLabel } from './clinicUtils.js';

function ProfileDialog({ user, onClose, onSaved, onToast }) {
  const [name, setName] = useState(user.name || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const passwordChanged = Boolean(currentPassword || newPassword);
    const validationErrors = validateProfileValues({ name, currentPassword, newPassword }, passwordChanged);
    setFieldErrors(validationErrors);
    if (Object.keys(validationErrors).length) {
      const message = 'Please correct the highlighted fields.';
      setError(message);
      onToast(message, 'error');
      return;
    }
    setBusy(true);
    setError('');
    try {
      let updatedUser = user;
      let token;
      if (passwordChanged) {
        const { data } = await api.patch('/auth/change-password', { currentPassword, newPassword });
        updatedUser = data.user;
        token = data.token;
        localStorage.setItem('clinic-token', token);
      }
      if (name.trim() !== user.name) {
        const { data } = await api.patch('/auth/me', { name });
        updatedUser = data.user;
      }
      onSaved(updatedUser, token, passwordChanged);
    } catch (requestError) {
      const message = requestError.response?.data?.message || 'Could not update your profile';
      setFieldErrors(requestError.response?.data?.fieldErrors || {});
      setError(message);
      onToast(message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <ModalSurface
        className="record-modal profile-account-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-profile-title"
      >
        <div className="modal-header">
          <div>
            <div className="eyebrow">ACCOUNT SETTINGS</div>
            <h2 id="account-profile-title">Profile & Password</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close">
            <X size={19} />
          </button>
        </div>
        <form onSubmit={submit}>
          <div className="modal-fields">
            <label className="field-control">
              Full name
              <input
                required
                maxLength={120}
                aria-invalid={Boolean(fieldErrors.name)}
                value={name}
                onChange={(event) => setName(filterPersonNameInput(event.target.value))}
              />
              {fieldErrors.name && <small className="field-error">{fieldErrors.name}</small>}
            </label>
            <label className="field-control">
              Email address
              <input disabled value={user.email} />
            </label>
            <label className="field-control">
              Role
              <input disabled value={roleLabel(user.role)} />
            </label>
            <label className="field-control">
              Clinic
              <input disabled value={user.clinicName || 'Platform Console'} />
            </label>
            <div className="full-width password-section">
              <h3>
                <KeyRound size={15} /> Change password
              </h3>
              <p>Leave both password fields blank to keep your current password.</p>
            </div>
            <label className="field-control">
              Current password
              <input
                type="password"
                autoComplete="current-password"
                aria-invalid={Boolean(fieldErrors.currentPassword)}
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
              />
              {fieldErrors.currentPassword && (
                <small className="field-error">{fieldErrors.currentPassword}</small>
              )}
            </label>
            <label className="field-control">
              New password
              <input
                type="password"
                minLength="8"
                autoComplete="new-password"
                aria-invalid={Boolean(fieldErrors.newPassword)}
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
              />
              {fieldErrors.newPassword && <small className="field-error">{fieldErrors.newPassword}</small>}
            </label>
          </div>
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          <div className="modal-footer">
            <button type="button" className="secondary-button" onClick={onClose}>
              Cancel
            </button>
            <button className="primary-button" disabled={busy}>
              {busy ? 'Saving…' : 'Save profile'}
              <ArrowRight size={15} />
            </button>
          </div>
        </form>
      </ModalSurface>
    </div>
  );
}

export { ProfileDialog };
