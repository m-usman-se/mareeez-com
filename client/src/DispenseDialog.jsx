import { ModalSurface } from './ModalSurface.jsx';
import { useEffect, useState } from 'react';
import { ArrowRight, Plus, X } from 'lucide-react';
import { hasPermission } from './formatters.js';
import api from './api.js';
import { isNonNegativeNumber } from './validation.js';
import { stockChoiceLabel, clinicToday } from './clinicUtils.js';

function DispenseDialog({ context, user, onClose, onSaved }) {
  const [stockItems, setStockItems] = useState([]);
  const [patients, setPatients] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [patientId, setPatientId] = useState(context.patientId || '');
  const [appointmentId, setAppointmentId] = useState(context.appointmentId || '');
  const [patientName, setPatientName] = useState(context.patientName || '');
  const [chargeAmount, setChargeAmount] = useState('');
  const [items, setItems] = useState([{ stockItemId: context.item?._id || '', quantity: '1' }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  useEffect(() => {
    const controller = new AbortController();
    const requests = [
      api.get('/stock', { signal: controller.signal }),
      context.patientId || !hasPermission(user.permissions, 'patients')
        ? Promise.resolve({ data: [] })
        : api.get('/patients', { signal: controller.signal }),
      context.appointmentId || !hasPermission(user.permissions, 'appointments')
        ? Promise.resolve({ data: [] })
        : api.get('/appointments', { params: { date: clinicToday() }, signal: controller.signal }),
    ];
    Promise.all(requests)
      .then(([stockResponse, patientResponse, appointmentResponse]) => {
        if (
          !Array.isArray(stockResponse.data) ||
          !Array.isArray(patientResponse.data) ||
          !Array.isArray(appointmentResponse.data)
        ) {
          throw new Error('The server returned an invalid dispensing selection list.');
        }
        setStockItems(stockResponse.data);
        setPatients(patientResponse.data);
        setAppointments(appointmentResponse.data);
      })
      .catch((requestError) => {
        if (controller.signal.aborted || requestError.code === 'ERR_CANCELED') return;
        setError(
          requestError.response?.data?.message || requestError.message || 'Could not load dispensing options.',
        );
      });
    return () => controller.abort();
  }, [context.appointmentId, context.item?._id, context.patientId, user.permissions]);

  function selectRecipient(value) {
    if (value.startsWith('visit:')) {
      const selected = appointments.find((appointment) => appointment._id === value.slice(6));
      setAppointmentId(selected?._id || '');
      setPatientId(
        typeof selected?.patientId === 'object' ? selected.patientId._id : selected?.patientId || '',
      );
      setPatientName(selected?.patientName || '');
    } else {
      const selected = patients.find((patient) => patient._id === value);
      setPatientId(selected?._id || '');
      setAppointmentId('');
      setPatientName(selected?.name || '');
    }
  }
  async function submit(event) {
    event.preventDefault();
    const errors = {};
    if (!patientId && !appointmentId) errors.recipient = 'Select a patient or visit.';
    if (!items.length || items.length > 50) errors.items = 'Add between 1 and 50 stock items.';
    const totals = new Map();
    items.forEach((item, index) => {
      if (!item.stockItemId) errors[`stockItem-${index}`] = 'Select a stock item.';
      if (!isNonNegativeNumber(item.quantity, true) || Number(item.quantity) < 1) {
        errors[`quantity-${index}`] = 'Quantity must be a positive whole number.';
      }
      if (item.stockItemId && isNonNegativeNumber(item.quantity, true)) {
        totals.set(item.stockItemId, (totals.get(item.stockItemId) || 0) + Number(item.quantity));
      }
    });
    for (const [stockItemId, quantity] of totals) {
      const stockItem = stockItems.find((item) => item._id === stockItemId);
      if (stockItem && quantity > stockItem.quantity) {
        items.forEach((item, index) => {
          if (item.stockItemId === stockItemId)
            errors[`quantity-${index}`] = `Only ${stockItem.quantity} ${stockItem.unit} available.`;
        });
      }
    }
    if (chargeAmount !== '' && !isNonNegativeNumber(chargeAmount))
      errors.chargeAmount = 'Charge must be a non-negative number.';
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      setError('Please correct the highlighted fields.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.post('/stock/dispense', {
        ...(patientId ? { patientId } : {}),
        ...(appointmentId ? { appointmentId } : {}),
        items,
        ...(chargeAmount ? { chargeAmount: Number(chargeAmount) } : {}),
      });
      onSaved();
    } catch (requestError) {
      setFieldErrors(requestError.response?.data?.fieldErrors || {});
      setError(requestError.response?.data?.message || 'Could not dispense the selected stock.');
    } finally {
      setBusy(false);
    }
  }
  const fixedRecipient = Boolean(context.patientId || context.appointmentId);
  const canCharge = hasPermission(user.permissions, 'earnings') && user.enabledModules?.includes('earnings');
  const canSelectPatients = hasPermission(user.permissions, 'patients');
  const canSelectAppointments = hasPermission(user.permissions, 'appointments');

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <ModalSurface
        className="record-modal dispense-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dispense-title"
      >
        <div className="modal-header">
          <div>
            <div className="eyebrow">INVENTORY</div>
            <h2 id="dispense-title">Dispense / Use Stock</h2>
            <p>Stock is deducted only after availability is confirmed.</p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close">
            <X size={19} />
          </button>
        </div>
        <form onSubmit={submit}>
          <div className="modal-fields">
            {fixedRecipient ? (
              <div className="field-control full-width">
                <span>Patient / Visit</span>
                <input
                  readOnly
                  value={`${patientName || 'Visit patient'}${appointmentId ? ' · linked to visit' : ''}`}
                />
              </div>
            ) : (
              <label className="field-control full-width">
                Select patient or visit
                <select
                  required
                  aria-invalid={Boolean(fieldErrors.recipient)}
                  value={appointmentId ? `visit:${appointmentId}` : patientId}
                  onChange={(event) => {
                    selectRecipient(event.target.value);
                    setFieldErrors((current) => {
                      const next = { ...current };
                      delete next.recipient;
                      return next;
                    });
                  }}
                >
                  <option value="">Select a patient or visit</option>
                  {canSelectPatients && (
                    <optgroup label="Patients">
                      {patients.map((patient) => (
                        <option value={patient._id} key={patient._id}>
                          {patient.name} · {patient.patientId}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {canSelectAppointments && (
                    <optgroup label="Today’s visits">
                      {appointments.map((appointment) => (
                        <option value={`visit:${appointment._id}`} key={appointment._id}>
                          Token #{String(appointment.tokenNumber).padStart(2, '0')} · {appointment.patientName}{' '}
                          ·{' '}
                          {new Date(appointment.startsAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                {fieldErrors.recipient && <small className="field-error">{fieldErrors.recipient}</small>}
              </label>
            )}
            <div className="full-width medicine-editor">
              <div className="medicine-editor-heading">
                <b>Items to dispense</b>
                <button
                  type="button"
                  className="text-button"
                  disabled={items.length >= 50}
                  onClick={() => setItems((current) => [...current, { stockItemId: '', quantity: '1' }])}
                >
                  <Plus size={14} />
                  Add item
                </button>
              </div>
              {fieldErrors.items && <small className="field-error">{fieldErrors.items}</small>}
              {items.map((item, index) => (
                <div className="dispense-item-row" key={index}>
                  <select
                    required
                    aria-label="Stock item"
                    aria-invalid={Boolean(fieldErrors[`stockItem-${index}`])}
                    value={item.stockItemId}
                    onChange={(event) =>
                      setItems((current) =>
                        current.map((entry, itemIndex) =>
                          itemIndex === index ? { ...entry, stockItemId: event.target.value } : entry,
                        ),
                      )
                    }
                  >
                    <option value="">Select item</option>
                    {stockItems.map((stockItem) => (
                      <option value={stockItem._id} key={stockItem._id} disabled={stockItem.quantity < 1}>
                        {stockChoiceLabel(stockItem)}
                      </option>
                    ))}
                  </select>
                  <input
                    required
                    aria-label="Quantity used"
                    type="number"
                    min="1"
                    step="1"
                    aria-invalid={Boolean(fieldErrors[`quantity-${index}`])}
                    value={item.quantity}
                    onChange={(event) =>
                      setItems((current) =>
                        current.map((entry, itemIndex) =>
                          itemIndex === index ? { ...entry, quantity: event.target.value } : entry,
                        ),
                      )
                    }
                  />
                  <button
                    type="button"
                    className="row-action delete-action"
                    disabled={items.length === 1}
                    aria-label="Remove item"
                    onClick={() => setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                  >
                    <X size={14} />
                  </button>
                  {(fieldErrors[`stockItem-${index}`] || fieldErrors[`quantity-${index}`]) && (
                    <small className="field-error">
                      {fieldErrors[`stockItem-${index}`] || fieldErrors[`quantity-${index}`]}
                    </small>
                  )}
                </div>
              ))}
            </div>
            {canCharge && (
              <label className="field-control">
                Charge to patient (Rs.)
                <input
                  type="number"
                  min="0"
                  step="any"
                  aria-invalid={Boolean(fieldErrors.chargeAmount)}
                  value={chargeAmount}
                  onChange={(event) => setChargeAmount(event.target.value)}
                  placeholder="Optional"
                />
                {fieldErrors.chargeAmount && <small className="field-error">{fieldErrors.chargeAmount}</small>}
              </label>
            )}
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
            <button className="primary-button" disabled={busy || stockItems.length === 0}>
              {busy ? 'Processing…' : 'Confirm dispense'}
              <ArrowRight size={15} />
            </button>
          </div>
        </form>
      </ModalSurface>
    </div>
  );
}

export { DispenseDialog };
