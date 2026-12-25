import { ModalSurface } from './ModalSurface.jsx';
import { useState } from 'react';
import { X } from 'lucide-react';
import { digitsOnly, filterPersonNameInput, formatCnicInput } from './validation.js';

function VisitDisposalDialog({ appointment, canPrescribe, onClose, onComplete }) {
  const [disposal, setDisposal] = useState(appointment.disposal || '');
  const [notes, setNotes] = useState(appointment.notes || '');
  const [nextFollowUpAt, setNextFollowUpAt] = useState(
    appointment.nextFollowUpAt ? new Date(appointment.nextFollowUpAt).toISOString().slice(0, 10) : '',
  );
  const patient =
    typeof appointment.patientId === 'object' && appointment.patientId ? appointment.patientId : {};
  const appointmentHasAge =
    appointment.patientAge !== undefined && appointment.patientAge !== null && appointment.patientAge !== '';
  const initialParticulars = {
    relationName: appointment.relationName || patient.relationName || '',
    patientAge: appointment.patientAge ?? patient.age ?? '',
    patientAgeMonths: appointmentHasAge
      ? (appointment.patientAgeMonths ?? patient.ageMonths ?? 0)
      : (patient.ageMonths ?? appointment.patientAgeMonths ?? ''),
    patientGender: appointment.patientGender || patient.gender || '',
    patientCnic: appointment.patientCnic || patient.cnic || '',
    patientPhone: appointment.patientPhone || patient.phone || '',
    patientAddress: appointment.patientAddress || patient.address || '',
  };
  const [particulars, setParticulars] = useState(initialParticulars);
  const [missingParticulars] = useState(() => ({
    relationName: !initialParticulars.relationName.trim(),
    patientAge: initialParticulars.patientAge === '',
    patientAgeMonths: initialParticulars.patientAge === '' || initialParticulars.patientAgeMonths === '',
    patientGender: !initialParticulars.patientGender,
    patientCnic: !initialParticulars.patientCnic,
    patientPhone: !initialParticulars.patientPhone,
    patientAddress: !initialParticulars.patientAddress.trim(),
  }));
  const [fieldErrors, setFieldErrors] = useState({});
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const options = ['Discharged', 'Referred', 'Admitted'];
  const hasMissingParticulars =
    missingParticulars.relationName ||
    missingParticulars.patientAge ||
    missingParticulars.patientGender ||
    missingParticulars.patientPhone ||
    missingParticulars.patientAddress;
  const setParticular = (field, value) => {
    setParticulars((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };
  const complete = async (openPrescription) => {
    if (!options.includes(disposal) || saving) return;
    setSaving(true);
    setSaveError('');
    const patientParticulars = Object.fromEntries(
      Object.entries(particulars).filter(([, value]) => value !== '' && value !== null && value !== undefined),
    );
    try {
      const result = await onComplete({
        disposal,
        notes: notes.trim(),
        nextFollowUpAt,
        openPrescription,
        patientParticulars,
      });
      if (!result?.ok) {
        setSaveError(result?.message || 'Could not save the visit details.');
        setFieldErrors(result?.fieldErrors || {});
      }
    } finally {
      setSaving(false);
    }
  };
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (!saving && event.target === event.currentTarget) onClose();
      }}
    >
      <ModalSurface
        className="record-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="visit-disposal-title"
      >
        <div className="modal-header">
          <div>
            <div className="eyebrow">CHECKUP COMPLETION</div>
            <h2 id="visit-disposal-title">Complete {appointment.patientName}&apos;s visit</h2>
            <p>
              Token #{String(appointment.tokenNumber).padStart(2, '0')} · {appointment.visitType || 'OPD'}
            </p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close" disabled={saving}>
            <X size={19} />
          </button>
        </div>
        <div className="modal-fields">
          <label className="field-control">
            Disposal
            <select required value={disposal} onChange={(event) => setDisposal(event.target.value)}>
              <option value="">Select visit outcome…</option>
              {options.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </label>
          <label className="field-control">
            Follow-up date
            <input
              type="date"
              value={nextFollowUpAt}
              onChange={(event) => setNextFollowUpAt(event.target.value)}
            />
          </label>
          <label className="field-control full-width">
            Clinical notes
            <textarea
              rows="3"
              maxLength="2000"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Notes from today’s checkup (optional)"
            />
          </label>
          {hasMissingParticulars && (
            <>
              <div className="full-width schedule-help">
                <b>Missing OPD register details</b>
                <br />
                Add the patient details you have. They will be saved to the patient record and automatically
                update this visit in the PHC register.
              </div>
              {missingParticulars.relationName && (
                <label className="field-control">
                  S/O, W/O, D/O
                  <input
                    maxLength="120"
                    value={particulars.relationName}
                    aria-invalid={Boolean(fieldErrors.relationName)}
                    onChange={(event) =>
                      setParticular('relationName', filterPersonNameInput(event.target.value))
                    }
                    placeholder="Father / spouse / guardian name"
                  />
                  {fieldErrors.relationName && (
                    <small className="field-error">{fieldErrors.relationName}</small>
                  )}
                </label>
              )}
              {missingParticulars.patientAge && (
                <label className="field-control">
                  Age (years)
                  <input
                    type="number"
                    min="0"
                    max="130"
                    step="1"
                    value={particulars.patientAge}
                    aria-invalid={Boolean(fieldErrors.patientAge)}
                    onChange={(event) => setParticular('patientAge', event.target.value)}
                  />
                  {fieldErrors.patientAge && <small className="field-error">{fieldErrors.patientAge}</small>}
                </label>
              )}
              {missingParticulars.patientAgeMonths && (
                <label className="field-control">
                  Additional age (months)
                  <input
                    type="number"
                    min="0"
                    max="11"
                    step="1"
                    value={particulars.patientAgeMonths}
                    aria-invalid={Boolean(fieldErrors.patientAgeMonths)}
                    onChange={(event) => setParticular('patientAgeMonths', event.target.value)}
                  />
                  {fieldErrors.patientAgeMonths && (
                    <small className="field-error">{fieldErrors.patientAgeMonths}</small>
                  )}
                </label>
              )}
              {missingParticulars.patientGender && (
                <label className="field-control">
                  Sex
                  <select
                    value={particulars.patientGender}
                    aria-invalid={Boolean(fieldErrors.patientGender)}
                    onChange={(event) => setParticular('patientGender', event.target.value)}
                  >
                    <option value="">Select…</option>
                    <option>Female</option>
                    <option>Male</option>
                    <option>Other</option>
                  </select>
                  {fieldErrors.patientGender && (
                    <small className="field-error">{fieldErrors.patientGender}</small>
                  )}
                </label>
              )}
              {missingParticulars.patientCnic && (
                <label className="field-control">
                  CNIC <small>Optional if contact is recorded</small>
                  <input
                    inputMode="numeric"
                    maxLength="15"
                    placeholder="35202-1234567-1"
                    value={formatCnicInput(particulars.patientCnic)}
                    aria-invalid={Boolean(fieldErrors.patientCnic)}
                    onChange={(event) => setParticular('patientCnic', formatCnicInput(event.target.value))}
                  />
                  {fieldErrors.patientCnic && <small className="field-error">{fieldErrors.patientCnic}</small>}
                </label>
              )}
              {missingParticulars.patientPhone && (
                <label className="field-control">
                  Contact number
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength="11"
                    placeholder="03001234567"
                    value={particulars.patientPhone}
                    aria-invalid={Boolean(fieldErrors.patientPhone)}
                    onChange={(event) => setParticular('patientPhone', digitsOnly(event.target.value, 11))}
                  />
                  {fieldErrors.patientPhone && (
                    <small className="field-error">{fieldErrors.patientPhone}</small>
                  )}
                </label>
              )}
              {missingParticulars.patientAddress && (
                <label className="field-control full-width">
                  Address
                  <input
                    maxLength="2000"
                    value={particulars.patientAddress}
                    aria-invalid={Boolean(fieldErrors.patientAddress)}
                    onChange={(event) => setParticular('patientAddress', event.target.value)}
                    placeholder="Patient address"
                  />
                  {fieldErrors.patientAddress && (
                    <small className="field-error">{fieldErrors.patientAddress}</small>
                  )}
                </label>
              )}
            </>
          )}
        </div>
        {saveError && (
          <p className="form-error" role="alert">
            {saveError}
          </p>
        )}
        <div className="modal-footer">
          <button type="button" className="secondary-button" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={() => complete(false)}
            disabled={!options.includes(disposal) || saving}
          >
            {saving ? 'Saving…' : 'Complete without prescription'}
          </button>
          {canPrescribe && (
            <button
              type="button"
              className="primary-button"
              onClick={() => complete(true)}
              disabled={!options.includes(disposal) || saving}
            >
              {saving ? 'Saving…' : 'Complete & print / scan Rx'}
            </button>
          )}
        </div>
      </ModalSurface>
    </div>
  );
}

export { VisitDisposalDialog };
