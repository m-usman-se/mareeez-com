import { ModalSurface } from './ModalSurface.jsx';
import { useEffect, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { cash, hasPermission } from './formatters.js';
import api from './api.js';
import { digitsOnly, filterPersonNameInput, formatCnicInput, validateRecordValues } from './validation.js';
import { permissionsList, configs } from './records.js';
import { weekdays, pakistanDateAndTime, scheduledClinicDate, doctorLabel } from './clinicUtils.js';

function RecordDialog({ dialog, user, onClose, onSaved, onError }) {
  const config = configs[dialog.type];
  const canViewPatients = hasPermission(user.permissions, 'patients');
  const staffPermissionOptions = permissionsList.filter(([permission]) =>
    user.enabledModules?.includes(permission),
  );
  const [values, setValues] = useState(() => {
    if (dialog.mode === 'stock-in') return { quantity: '', purchasePrice: '', batchNumber: '', expiryDate: '' };
    const initial = {};
    for (const [key] of config.fields) {
      let value = dialog.row?.[key] ?? '';
      if (Array.isArray(value) && key !== 'scheduleSlots') value = value.join(', ');
      if (key === 'date' && value) value = new Date(value).toISOString().slice(0, 10);
      if (key === 'startsAt' && value) value = new Date(value).toISOString().slice(0, 16);
      initial[key] = value;
    }
    if (dialog.type === 'team') {
      initial.permissions = Array.isArray(dialog.row?.permissions)
        ? dialog.row.permissions.filter((permission) => user.enabledModules?.includes(permission))
        : staffPermissionOptions
            .filter(([key]) => dialog.row?.permissions?.[key] ?? ['patients', 'appointments'].includes(key))
            .map(([key]) => key);
    }
    if (dialog.type === 'doctors') {
      initial.isActive = dialog.row?.isActive ?? true;
      initial.scheduleSlots = dialog.row?.scheduleSlots || [];
    }
    if (dialog.type === 'appointments') {
      initial.paymentStatus = dialog.row?.paymentStatus || 'Unpaid';
      initial.visitType = dialog.row?.visitType || 'OPD';
    }
    return initial;
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [patients, setPatients] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [patientType, setPatientType] = useState(canViewPatients ? 'registered' : 'new');
  const [patientSearch, setPatientSearch] = useState('');
  const clinicNow = pakistanDateAndTime();
  const [slotMode, setSlotMode] = useState('queue');
  const [scheduleDay, setScheduleDay] = useState(clinicNow.weekday);
  const [scheduleTime, setScheduleTime] = useState('09:00');
  const scheduledDate = scheduledClinicDate(scheduleDay, scheduleTime);
  const phoneDigits = digitsOnly(values.patientPhone || '', 11);
  const matchingPhonePatients =
    dialog.type === 'appointments' && patientType === 'new' && phoneDigits.length === 11
      ? patients.filter((patient) => digitsOnly(patient.phone || '', 11) === phoneDigits)
      : [];
  useEffect(() => {
    if (dialog.type !== 'appointments') return;
    const patientRequest = canViewPatients ? api.get('/patients') : Promise.resolve({ data: [] });
    Promise.all([patientRequest, api.get('/appointments/doctors')])
      .then(([patientResult, doctorResult]) => {
        setPatients(patientResult.data);
        setDoctors(doctorResult.data);
      })
      .catch((e) => setFormError(e.response?.data?.message || 'Could not load patient and doctor choices'));
  }, [dialog.type, canViewPatients]);

  const setField = (key, value) => {
    setValues((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };
  async function submit(event) {
    event.preventDefault();
    const errors = validateRecordValues(
      dialog.mode === 'stock-in' ? 'stock-in' : dialog.type,
      values,
      dialog.mode,
    );
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      setFormError('Please correct the highlighted fields.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      if (dialog.mode === 'stock-in') {
        await api.post(`/stock/${dialog.row._id}/stock-in`, values);
      } else {
        const body = { ...values };
        if (dialog.type === 'appointments') {
          if (patientType === 'registered') body.patientId = values.patientId;
          else delete body.patientId;
          for (const key of [
            'relationName',
            'patientAge',
            'patientAgeMonths',
            'patientGender',
            'patientCnic',
            'patientAddress',
          ]) {
            if (body[key] === '') delete body[key];
          }
          delete body.visitNumber;
          body.slotMode = slotMode;
          if (body.visitType === 'Emergency') body.slotMode = 'queue';
          if (body.visitType === 'OPD' && slotMode === 'scheduled') {
            if (!scheduledDate) {
              setFormError('Choose a valid clinic day and time.');
              setSaving(false);
              return;
            }
            body.startsAt = new Date(`${scheduledDate}T${scheduleTime}:00+05:00`).toISOString();
            body.autoAdjustSlot = true;
          } else {
            delete body.startsAt;
            delete body.autoAdjustSlot;
          }
        }
        for (const key of ['allergies', 'conditions'])
          if (typeof body[key] === 'string')
            body[key] = body[key]
              .split(',')
              .map((item) => item.trim())
              .filter(Boolean);
        if (dialog.type === 'expenses' && values.receipt instanceof File) {
          const form = new FormData();
          for (const [key, value] of Object.entries(body))
            if (key !== 'receipt' && value !== '') form.append(key, value);
          form.append('receipt', values.receipt);
          await api.post(config.endpoint, form, { headers: { 'Content-Type': 'multipart/form-data' } });
        } else if (dialog.mode === 'edit') {
          await api.patch(`${config.endpoint}/${dialog.row._id}`, body);
        } else await api.post(config.endpoint, body);
      }
      onSaved();
    } catch (requestError) {
      const message = requestError.response?.data?.message || 'Unable to save this record';
      setFieldErrors(requestError.response?.data?.fieldErrors || {});
      setFormError(message);
      onError('');
    } finally {
      setSaving(false);
    }
  }
  const title =
    dialog.mode === 'stock-in'
      ? `Stock in · ${dialog.row.name}`
      : dialog.type === 'team' && dialog.mode === 'edit'
        ? 'Edit team member'
        : dialog.mode === 'edit'
          ? `Edit ${config.title.toLowerCase().replace(/s$/, '')}`
          : config.add;
  const fields =
    dialog.mode === 'stock-in'
      ? [
          ['quantity', 'Quantity received', 'number', true],
          ['purchasePrice', 'Purchase price per unit (Rs.)', 'number'],
          ['batchNumber', 'Batch number', 'text'],
          ['expiryDate', 'Expiry date', 'date'],
        ]
      : config.fields
          .filter(([key]) => {
            if (dialog.mode === 'edit' && key === 'receipt') return false;
            if (dialog.mode === 'edit' && key === 'password') return false;
            if (dialog.type === 'appointments' && key === 'patientId' && !canViewPatients) return false;
            return true;
          })
          .map(([key, label, type, required, options]) => [
            key,
            label,
            type,
            (key === 'password' && dialog.mode === 'create') ||
            (key === 'patientName' && dialog.type === 'appointments' && !canViewPatients)
              ? true
              : required,
            key === 'staffTitle' && dialog.type === 'team' ? user.allowedStaffRoles || [] : options,
          ]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <ModalSurface className="record-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-header">
          <div>
            <div className="eyebrow">{dialog.mode === 'edit' ? 'UPDATE RECORD' : 'CLINIC OPERATIONS'}</div>
            <h2 id="modal-title">{title}</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close">
            <X size={19} />
          </button>
        </div>
        <form onSubmit={submit}>
          <div className="modal-fields">
            {dialog.type === 'appointments' && (
              <>
                <label className="field-control">
                  <span>Visit type</span>
                  <select
                    required
                    value={values.visitType || ''}
                    onChange={(event) => setField('visitType', event.target.value)}
                  >
                    <option value="">Select…</option>
                    <option value="OPD">OPD</option>
                    <option value="Emergency">Emergency</option>
                  </select>
                </label>
                {canViewPatients && (
                  <div className="full-width patient-type-toggle" role="tablist" aria-label="Patient type">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={patientType === 'registered'}
                      className={patientType === 'registered' ? 'active' : ''}
                      onClick={() => {
                        setPatientType('registered');
                        setValues((current) => ({ ...current, patientId: '' }));
                      }}
                    >
                      Registered Patient
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={patientType === 'new'}
                      className={patientType === 'new' ? 'active' : ''}
                      onClick={() => {
                        setPatientType('new');
                        setValues((current) => ({
                          ...current,
                          patientId: '',
                          patientName: '',
                          relationName: '',
                          patientAge: '',
                          patientAgeMonths: '',
                          patientGender: '',
                          patientCnic: '',
                          patientPhone: '',
                          patientAddress: '',
                        }));
                      }}
                    >
                      New Patient
                    </button>
                  </div>
                )}
                {patientType === 'registered' && canViewPatients && (
                  <div className="field-control full-width">
                    <label htmlFor="appointment-patient-search">Search registered patients</label>
                    <input
                      id="appointment-patient-search"
                      type="search"
                      value={patientSearch}
                      onChange={(event) => setPatientSearch(event.target.value)}
                      placeholder="Search by name, phone, or patient ID"
                    />
                    <select
                      aria-label="Registered patient"
                      required
                      value={values.patientId || ''}
                      onChange={(event) => {
                        const patient = patients.find((item) => item._id === event.target.value);
                        setValues((current) => ({
                          ...current,
                          patientId: event.target.value,
                          patientName: patient?.name || '',
                          relationName: patient?.relationName || '',
                          patientAge: patient?.age ?? '',
                          patientAgeMonths: patient?.ageMonths ?? '',
                          patientGender: patient?.gender || '',
                          patientCnic: patient?.cnic || '',
                          patientPhone: patient?.phone || '',
                          patientAddress: patient?.address || '',
                        }));
                      }}
                    >
                      <option value="">Select a patient</option>
                      {patients
                        .filter((patient) =>
                          `${patient.name} ${patient.patientId} ${patient.phone}`
                            .toLowerCase()
                            .includes(patientSearch.toLowerCase()),
                        )
                        .map((patient) => (
                          <option key={patient._id} value={patient._id}>
                            {patient.name} · {patient.patientId}
                          </option>
                        ))}
                    </select>
                  </div>
                )}
                {values.patientId && (
                  <div className="field-control full-width">
                    <span>Patient record</span>
                    <input
                      readOnly
                      value={
                        patients.find((patient) => patient._id === values.patientId)?.patientId ||
                        'Registered patient'
                      }
                    />
                  </div>
                )}
                {values.visitNumber && (
                  <div className="field-control full-width">
                    <span>Visit #</span>
                    <input readOnly value={values.visitNumber} />
                  </div>
                )}
                {values.visitType !== 'Emergency' && (
                  <fieldset className="schedule-checklist full-width">
                    <legend>Appointment timing</legend>
                    <div className="patient-type-toggle" role="group" aria-label="Appointment timing">
                      <button
                        type="button"
                        className={slotMode === 'queue' ? 'active' : ''}
                        onClick={() => setSlotMode('queue')}
                      >
                        Next OPD queue slot
                      </button>
                      <button
                        type="button"
                        className={slotMode === 'scheduled' ? 'active' : ''}
                        onClick={() => setSlotMode('scheduled')}
                      >
                        Schedule by day &amp; time
                      </button>
                    </div>
                    {slotMode === 'queue' ? (
                      <p className="schedule-help">
                        The next available OPD slot is assigned automatically in 30-minute increments.
                      </p>
                    ) : (
                      <div className="schedule-row">
                        <label>
                          Day
                          <select value={scheduleDay} onChange={(event) => setScheduleDay(event.target.value)}>
                            {weekdays.map((day) => (
                              <option key={day}>{day}</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Time
                          <input
                            type="time"
                            required
                            value={scheduleTime}
                            onChange={(event) => setScheduleTime(event.target.value)}
                          />
                        </label>
                        <span>
                          Date:{' '}
                          <b>
                            {scheduledDate
                              ? new Date(`${scheduledDate}T12:00:00+05:00`).toLocaleDateString('en-PK', {
                                  timeZone: 'Asia/Karachi',
                                  dateStyle: 'medium',
                                })
                              : 'Choose a day and time'}
                          </b>
                        </span>
                      </div>
                    )}
                  </fieldset>
                )}
                {values.visitType === 'Emergency' && (
                  <div className="full-width schedule-help">
                    Emergency visits are added immediately using the current time, without waiting behind OPD
                    slots.
                  </div>
                )}
              </>
            )}
            {fields.map(([key, label, type, required, options]) => {
              if (
                dialog.type === 'appointments' &&
                patientType === 'registered' &&
                ['patientName', 'patientPhone'].includes(key)
              )
                return null;
              if (type === 'file')
                return (
                  <label className="field-control full-width" key={key}>
                    {label}
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                      onChange={(e) => setField(key, e.target.files?.[0] || null)}
                    />
                    {values[key]?.name && <small>{values[key].name}</small>}
                  </label>
                );
              if (type === 'patientSelect') return null;
              if (type === 'autoVisitNumber')
                return (
                  <label className="field-control" key={key}>
                    {label}
                    <input readOnly value="Assigned automatically" />
                  </label>
                );
              if (type === 'doctorSelect')
                return (
                  <label className="field-control" key={key}>
                    {label}
                    <select
                      required
                      aria-invalid={Boolean(fieldErrors[key])}
                      value={values[key] || ''}
                      onChange={(e) => {
                        const selected = doctors.find((doctor) => doctor._id === e.target.value);
                        setValues((current) => ({
                          ...current,
                          doctorId: e.target.value,
                          consultationFee: selected ? String(selected.consultationFee) : '',
                        }));
                        setFieldErrors((current) => {
                          const next = { ...current };
                          delete next.doctorId;
                          return next;
                        });
                      }}
                    >
                      <option value="">Select doctor</option>
                      {doctors.map((doctor) => (
                        <option key={doctor._id} value={doctor._id}>
                          {doctorLabel(doctor.name)} · {doctor.specialization} · {cash(doctor.consultationFee)}
                        </option>
                      ))}
                    </select>
                    {fieldErrors[key] && <small className="field-error">{fieldErrors[key]}</small>}
                  </label>
                );
              if (type === 'doctorStatus')
                return (
                  <label className="field-control" key={key}>
                    {label}
                    <select
                      value={String(values[key])}
                      onChange={(event) => setField(key, event.target.value === 'true')}
                    >
                      <option value="true">Active</option>
                      <option value="false">Inactive</option>
                    </select>
                  </label>
                );
              if (type === 'select')
                return (
                  <label className="field-control" key={key}>
                    {label}
                    <select
                      required={required}
                      aria-invalid={Boolean(fieldErrors[key])}
                      value={values[key] || ''}
                      onChange={(e) => setField(key, e.target.value)}
                    >
                      <option value="">Select…</option>
                      {options.map((option) => (
                        <option key={option}>{option}</option>
                      ))}
                    </select>
                    {fieldErrors[key] && <small className="field-error">{fieldErrors[key]}</small>}
                  </label>
                );
              if (type === 'permissions')
                return (
                  <fieldset className="permission-checklist full-width" key={key}>
                    <legend>{label}</legend>
                    <div className="permission-options">
                      {staffPermissionOptions.map(([permission, title]) => (
                        <label key={permission}>
                          <input
                            type="checkbox"
                            checked={values.permissions?.includes(permission) === true}
                            onChange={(event) => {
                              const permissions = new Set(values.permissions || []);
                              if (event.target.checked) permissions.add(permission);
                              else permissions.delete(permission);
                              setField('permissions', [...permissions]);
                            }}
                          />
                          <span>
                            <b>{title}</b>
                            <small>Allow access to {title.toLowerCase()} module</small>
                          </span>
                        </label>
                      ))}
                    </div>
                    <small>Team access management is reserved for Clinic Admins.</small>
                  </fieldset>
                );
              if (type === 'scheduleSlots')
                return (
                  <fieldset className="schedule-checklist full-width" key={key}>
                    <legend>{label}</legend>
                    {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(
                      (day) => {
                        const slot = values.scheduleSlots?.find((item) => item.day === day);
                        return (
                          <div className="schedule-row" key={day}>
                            <label>
                              <input
                                type="checkbox"
                                checked={!!slot}
                                onChange={(event) =>
                                  setField(
                                    'scheduleSlots',
                                    event.target.checked
                                      ? [...(values.scheduleSlots || []), { day, start: '09:00', end: '17:00' }]
                                      : values.scheduleSlots.filter((item) => item.day !== day),
                                  )
                                }
                              />
                              <span>{day}</span>
                            </label>
                            {slot && (
                              <>
                                <input
                                  aria-label={`${day} start`}
                                  type="time"
                                  value={slot.start}
                                  onChange={(event) =>
                                    setField(
                                      'scheduleSlots',
                                      values.scheduleSlots.map((item) =>
                                        item.day === day ? { ...item, start: event.target.value } : item,
                                      ),
                                    )
                                  }
                                />
                                <span>to</span>
                                <input
                                  aria-label={`${day} end`}
                                  type="time"
                                  value={slot.end}
                                  onChange={(event) =>
                                    setField(
                                      'scheduleSlots',
                                      values.scheduleSlots.map((item) =>
                                        item.day === day ? { ...item, end: event.target.value } : item,
                                      ),
                                    )
                                  }
                                />
                              </>
                            )}
                          </div>
                        );
                      },
                    )}
                    {fieldErrors[key] && <small className="field-error">{fieldErrors[key]}</small>}
                  </fieldset>
                );
              if (type === 'textarea')
                return (
                  <label className="field-control full-width" key={key}>
                    {label}
                    <textarea
                      rows="3"
                      aria-invalid={Boolean(fieldErrors[key])}
                      value={values[key] || ''}
                      onChange={(e) => setField(key, e.target.value)}
                    />
                    {fieldErrors[key] && <small className="field-error">{fieldErrors[key]}</small>}
                  </label>
                );
              const isPersonField = ['name', 'patientName', 'relationName'].includes(key);
              const isPhoneField = ['phone', 'patientPhone'].includes(key);
              const isCnicField = ['cnic', 'patientCnic'].includes(key);
              const inputValue = isPhoneField
                ? digitsOnly(values[key], 11)
                : isCnicField
                  ? formatCnicInput(values[key])
                  : (values[key] ?? '');
              return (
                <label
                  className={`field-control ${['address', 'patientAddress', 'medicalHistory', 'notes'].includes(key) ? 'full-width' : ''}`}
                  key={key}
                >
                  {label}
                  <input
                    type={type}
                    required={required}
                    aria-invalid={Boolean(fieldErrors[key])}
                    min={type === 'number' ? 0 : undefined}
                    max={
                      ['age', 'patientAge'].includes(key)
                        ? 130
                        : ['ageMonths', 'patientAgeMonths'].includes(key)
                          ? 11
                          : undefined
                    }
                    maxLength={isPhoneField ? 11 : isCnicField ? 15 : isPersonField ? 120 : undefined}
                    inputMode={isPhoneField || isCnicField ? 'numeric' : undefined}
                    pattern={isPhoneField ? '03\\d{9}' : undefined}
                    minLength={type === 'password' ? 8 : undefined}
                    step={
                      type === 'number'
                        ? ['age', 'ageMonths', 'patientAge', 'patientAgeMonths'].includes(key)
                          ? 1
                          : ['quantity', 'minLevel'].includes(key)
                            ? 1
                            : 'any'
                        : undefined
                    }
                    placeholder={isPhoneField ? '03001234567' : isCnicField ? '35202-1234567-1' : undefined}
                    value={inputValue}
                    onChange={(e) =>
                      setField(
                        key,
                        isPersonField
                          ? filterPersonNameInput(e.target.value)
                          : isPhoneField
                            ? digitsOnly(e.target.value, 11)
                            : isCnicField
                              ? formatCnicInput(e.target.value)
                              : e.target.value,
                      )
                    }
                  />
                  {fieldErrors[key] && <small className="field-error">{fieldErrors[key]}</small>}
                </label>
              );
            })}
          </div>
          {matchingPhonePatients.length > 0 && (
            <div className="duplicate-patient-warning full-width" role="status">
              <b>Possible duplicate phone number</b>
              <span>
                {matchingPhonePatients.map((patient) => `${patient.name} · ${patient.patientId}`).join(' / ')}
              </span>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  const patient = matchingPhonePatients[0];
                  setPatientType('registered');
                  setPatientSearch(patient.phone || patient.patientId);
                  setValues((current) => ({
                    ...current,
                    patientId: patient._id,
                    patientName: patient.name,
                    patientPhone: patient.phone,
                  }));
                }}
              >
                Use existing patient
              </button>
            </div>
          )}
          {formError && (
            <div className="form-error" role="alert">
              {formError}
            </div>
          )}
          <div className="modal-footer">
            <button className="secondary-button" type="button" onClick={onClose}>
              Cancel
            </button>
            <button className="primary-button" disabled={saving}>
              {saving
                ? 'Saving…'
                : dialog.mode === 'edit'
                  ? 'Save changes'
                  : dialog.mode === 'stock-in'
                    ? 'Confirm stock-in'
                    : 'Save record'}
              <ArrowRight size={15} />
            </button>
          </div>
        </form>
      </ModalSurface>
    </div>
  );
}

export { RecordDialog };
