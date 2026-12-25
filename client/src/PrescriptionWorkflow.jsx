import './clinical.css';
import React, { useEffect, useRef, useState } from 'react';
import {
  Activity, ArrowDownToLine, ArrowRight, Camera, Check, Eye, FileImage,
  FilePlus2, FileText, Plus, Printer, Search, Upload, X,
} from 'lucide-react';
import api from './api.js';
import { compressSlipImage, formatBytes } from './imageCompress.js';
import { BrandLogo } from './BrandLogo.jsx';
import {
  isValidDateValue, validateMedicineValues, validateSlipFile, validateVitalValues,
} from './validation.js';

const doctorLabel = (name) => /^dr\.?\s/i.test(name || '') ? name : `Dr. ${name || ''}`;
const resolveMediaUrl = (value, apiBase) => value
  ? (/^https?:\/\//i.test(value) ? value : `${apiBase.replace(/\/api\/?$/, '')}${value}`)
  : '';

function DoctorField({ doctors, doctorId, onChange, error, required = false }) {
  return (
    <label className={required ? 'field-control full-width' : 'field-control'}>
      Doctor
      <select required={required} value={doctorId} aria-invalid={Boolean(error)} onChange={event => onChange(event.target.value)}>
        <option value="">Select doctor</option>
        {doctors.map(doctor => (
          <option value={doctor._id} key={doctor._id}>{doctorLabel(doctor.name)} · {doctor.specialization}</option>
        ))}
      </select>
      {error && <small className="field-error">{error}</small>}
    </label>
  );
}

function VitalFields({ vitals, setVitals, fieldErrors, setFieldErrors }) {
  return (
    <div className="vitals-grid">
      {[['bloodPressure', 'BP (e.g. 120/80)', 'text'], ['temperatureF', 'Temp (°F)', 'number'], ['pulse', 'Pulse', 'number'], ['weightKg', 'Weight (kg)', 'number'], ['bloodSugar', 'Blood sugar', 'text']].map(([key, label, type]) => (
        <label className="field-control" key={key}>
          {label}
          <input
            type={type}
            min={type === 'number' ? 0 : undefined}
            step={type === 'number' ? 'any' : undefined}
            aria-invalid={Boolean(fieldErrors[key] || fieldErrors[`vitals.${key}`])}
            value={vitals[key]}
            onChange={(event) => {
              setVitals((current) => ({ ...current, [key]: event.target.value }));
              setFieldErrors((current) => { const next = { ...current }; delete next[key]; delete next[`vitals.${key}`]; return next; });
            }}
          />
          {(fieldErrors[key] || fieldErrors[`vitals.${key}`]) && <small className="field-error">{fieldErrors[key] || fieldErrors[`vitals.${key}`]}</small>}
        </label>
      ))}
    </div>
  );
}

export function PrescriptionWorkflowModal({ context, user, onClose, onSaved, onViewSlip }) {
  const [tab, setTab] = useState(context.initialTab || 'pad');
  const [doctors, setDoctors] = useState([]);
  const [doctorId, setDoctorId] = useState(context.doctorId || '');
  const [vitals, setVitals] = useState({ bloodPressure: '', temperatureF: '', pulse: '', weightKg: '', bloodSugar: '' });
  const [complaints, setComplaints] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [medicines, setMedicines] = useState([{ name: '', dosage: '1+0+1', timing: 'After Meal', duration: '5 Days' }]);
  const [advice, setAdvice] = useState('');
  const [notes, setNotes] = useState(context.visitNotes || '');
  const [nextFollowUpAt, setNextFollowUpAt] = useState(() => context.nextFollowUpAt
    ? new Date(context.nextFollowUpAt).toISOString().slice(0, 10)
    : '');
  const [paperSize, setPaperSize] = useState('A4');
  const [savedPrescription, setSavedPrescription] = useState(null);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);

  // Scan & attach slip state
  const [slipFile, setSlipFile] = useState(null);
  const [slipMeta, setSlipMeta] = useState(null);
  const [slipPreviewUrl, setSlipPreviewUrl] = useState('');
  const [compressing, setCompressing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  const [doctorRevision, retryDoctors] = React.useReducer(n => n + 1, 0);
  const [doctorStatus, setDoctorStatus] = useState('loading');
  useEffect(() => {
    if (context.existingPrescriptionId) return;
    setDoctorStatus('loading');
    const controller = new AbortController();
    api.get('/prescriptions/doctors', { signal: controller.signal })
      .then(({ data }) => {
        if (!Array.isArray(data)) throw new Error('The server returned an invalid doctor list.');
        if (controller.signal.aborted) return;
        setDoctorStatus(data.length ? 'ready' : 'empty');
        setDoctors(data);
        if (!context.doctorId && data.length) setDoctorId(data[0]._id);
      })
      .catch((requestError) => {
        if (controller.signal.aborted || requestError.code === 'ERR_CANCELED') return;
        setDoctorStatus('error');
      });
    return () => controller.abort();
  }, [context.doctorId, context.existingPrescriptionId, doctorRevision]);

  useEffect(() => {
    if (!slipFile || (!slipFile.type?.startsWith('image/') && slipFile.type !== 'application/pdf')) {
      setSlipPreviewUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(slipFile);
    setSlipPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [slipFile]);

  const selectedDoctor = doctors.find((doctor) => doctor._id === doctorId) || {
    name: context.doctorName || '',
    specialization: '',
  };

  const doctorProps = { doctors, doctorId, error: fieldErrors.doctorId, onChange: value => {
    setDoctorId(value);
    setFieldErrors(current => ({ ...current, doctorId: undefined }));
  } };

  function updateMedicine(index, field, value) {
    setMedicines((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, [field]: value } : item));
  }

  async function handleSlipSelection(event) {
    const rawFile = event.target.files?.[0];
    event.target.value = '';
    if (!rawFile) return;
    const fileError = validateSlipFile(rawFile);
    if (fileError) {
      setSlipFile(null);
      setSlipMeta(null);
      setFieldErrors((current) => ({ ...current, slip: fileError }));
      return;
    }
    setError('');
    setFieldErrors((current) => { const next = { ...current }; delete next.slip; return next; });
    setSlipFile(null);
    setSlipMeta(null);
    setCompressing(true);
    try {
      const result = await compressSlipImage(rawFile);
      const preparedFileError = validateSlipFile(result.file);
      if (preparedFileError) {
        setFieldErrors((current) => ({ ...current, slip: preparedFileError }));
        return;
      }
      setSlipFile(result.file);
      setSlipMeta(result);
    } catch (requestError) {
      setFieldErrors((current) => ({ ...current, slip: requestError.message || 'Could not prepare this prescription file.' }));
    } finally {
      setCompressing(false);
    }
  }

  async function saveDigitalPrescription(event) {
    event.preventDefault();
    if (!context.patientId && !context.appointmentId) {
      setError('Select a registered patient or appointment first.');
      return;
    }
    const validationErrors = {
      ...validateVitalValues(vitals),
      ...validateMedicineValues(medicines),
    };
    if (nextFollowUpAt && !isValidDateValue(nextFollowUpAt)) {
      validationErrors.nextFollowUpAt = 'Enter a valid follow-up date.';
    }
    if (!doctorId) validationErrors.doctorId = 'Select a doctor.';
    setFieldErrors(validationErrors);
    if (Object.keys(validationErrors).length) {
      setError('Please correct the highlighted fields.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post('/prescriptions', {
        ...(context.patientId ? { patientId: context.patientId } : {}),
        ...(context.patientName ? { patientName: context.patientName } : {}),
        doctorId,
        ...(context.appointmentId ? { appointmentId: context.appointmentId } : {}),
        vitals,
        complaints,
        diagnosis,
        medicines,
        advice,
        notes,
        ...(nextFollowUpAt ? { nextFollowUpAt } : {}),
      });
      setSavedPrescription(data);
      setPrintPreviewOpen(true);
      onSaved(data, 'Prescription saved');
    } catch (requestError) {
      setFieldErrors(requestError.response?.data?.fieldErrors || {});
      setError(requestError.response?.data?.message || 'Could not save this prescription.');
    } finally {
      setBusy(false);
    }
  }

  async function uploadScannedSlip(event) {
    event.preventDefault();
    const validationErrors = {};
    const slipError = validateSlipFile(slipFile);
    if (slipError) validationErrors.slip = slipError;
    if (nextFollowUpAt && !isValidDateValue(nextFollowUpAt)) validationErrors.nextFollowUpAt = 'Enter a valid follow-up date.';
    if (!context.existingPrescriptionId && !doctorId) validationErrors.doctorId = 'Select a doctor.';
    setFieldErrors(validationErrors);
    if (Object.keys(validationErrors).length) {
      setError('Please correct the highlighted fields.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      form.append('slip', slipFile);
      if (notes.trim()) form.append('notes', notes.trim());
      if (diagnosis.trim()) form.append('diagnosis', diagnosis.trim());

      let data;
      if (context.existingPrescriptionId) {
        const response = await api.post(`/prescriptions/${context.existingPrescriptionId}/slip`, form, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        data = response.data;
      } else {
        if (context.patientId) form.append('patientId', context.patientId);
        if (context.patientName) form.append('patientName', context.patientName);
        if (context.appointmentId) form.append('appointmentId', context.appointmentId);
        if (doctorId) form.append('doctorId', doctorId);
        if (complaints.trim()) form.append('complaints', complaints.trim());
        if (advice.trim()) form.append('advice', advice.trim());
        if (nextFollowUpAt) form.append('nextFollowUpAt', nextFollowUpAt);
        form.append('vitals', JSON.stringify(vitals));
        form.append('recordType', 'handwritten_scan');
        const response = await api.post('/prescriptions/slips', form, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        data = response.data;
      }
      onSaved(data, 'Handwritten slip attached & saved');
      onClose();
    } catch (requestError) {
      setFieldErrors(requestError.response?.data?.fieldErrors || {});
      setError(requestError.response?.data?.message || 'Could not upload the scanned prescription slip.');
    } finally {
      setBusy(false);
    }
  }

  function buildPadPreviewPrescription() {
    return {
      createdAt: new Date().toISOString(),
      patientId: {
        name: context.patientName || 'Patient',
        patientId: context.patientCode || '',
        age: context.patientAge,
        ageMonths: context.patientAgeMonths,
        gender: context.patientGender,
        phone: context.patientPhone,
        relationName: context.patientRelationName,
        cnic: context.patientCnic,
        address: context.patientAddress,
      },
      appointmentId: context.tokenNumber ? {
        tokenNumber: context.tokenNumber,
        startsAt: context.visitDate || new Date().toISOString(),
        visitType: context.visitType,
        visitNumber: context.visitNumber,
      } : null,
      doctorId: selectedDoctor,
      vitals,
      complaints,
      diagnosis,
      medicines: [],
      advice,
      notes,
      nextFollowUpAt: nextFollowUpAt || null,
      isHandwrittenPad: true,
    };
  }

  if (printPreviewOpen) {
    const sheetData = savedPrescription || buildPadPreviewPrescription();
    return (
      <div className={`modal-backdrop prescription-print-root paper-${paperSize.toLowerCase()}`}>
        <div className="prescription-preview-controls">
          <button
            className="secondary-button"
            onClick={() => {
              setPrintPreviewOpen(false);
              if (savedPrescription) onClose();
            }}
          >
            {savedPrescription ? 'Done' : 'Back to Rx Workflow'}
          </button>
          {!savedPrescription && (
            <button
              className="secondary-button"
              onClick={() => {
                setPrintPreviewOpen(false);
                setTab('scan');
              }}
            >
              <Camera size={14} /> Proceed to Scan & Attach
            </button>
          )}
          <label>
            Paper size
            <select value={paperSize} onChange={(event) => setPaperSize(event.target.value)}>
              <option>A4</option>
              <option>A5</option>
            </select>
          </label>
          <button className="primary-button" onClick={() => window.print()}>
            <Printer size={15} /> Print Prescription Pad
          </button>
        </div>
        <PrescriptionPadPrint
          prescription={sheetData}
          branding={user.clinicSettings}
          clinicName={user.clinicName}
        />
      </div>
    );
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="record-modal prescription-form-modal" role="dialog" aria-modal="true" aria-labelledby="prescription-workflow-title">
        <div className="modal-header">
          <div>
            <div className="eyebrow">
              {context.justCompleted ? 'CHECKUP COMPLETED' : 'PATIENT VISIT'}
            </div>
            <h2 id="prescription-workflow-title">
              {context.existingPrescriptionId ? 'Attach Scanned Prescription Slip' : 'Prescription Pad & Slip Scanner'}
            </h2>
            <p>
              {context.patientName || 'Patient'}
              {context.tokenNumber ? ` · Token #${String(context.tokenNumber).padStart(2, '0')}` : ''}
              {context.patientCode ? ` · ${context.patientCode}` : ''}
            </p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close"><X size={19} /></button>
        </div>

        {!context.existingPrescriptionId && (
          <div className="workflow-tabs" role="group" aria-label="Prescription workflow steps">
            <button
              type="button"
              disabled={busy}
              aria-pressed={tab === 'pad'}
              className={tab === 'pad' ? 'active' : ''}
              onClick={() => { setTab('pad'); setError(''); }}
            >
              <Printer size={14} /> Print pad
            </button>
            <button
              type="button"
              disabled={busy}
              aria-pressed={tab === 'scan'}
              className={tab === 'scan' ? 'active' : ''}
              onClick={() => { setTab('scan'); setError(''); }}
            >
              <Camera size={14} /> Attach scan
            </button>
            <button
              type="button"
              disabled={busy}
              aria-pressed={tab === 'digital'}
              className={tab === 'digital' ? 'active' : ''}
              onClick={() => { setTab('digital'); setError(''); }}
            >
              <FilePlus2 size={14} /> Digital Rx
            </button>
          </div>
        )}

        {!context.existingPrescriptionId && doctorStatus !== 'ready' && (
          <div role="status" className="mx-5 mt-4 flex flex-wrap items-center gap-2 text-sm text-slate-700">
            {doctorStatus === 'loading' ? 'Loading doctors…' : <>
              {doctorStatus === 'error' ? 'Could not load clinic doctors.' : 'No doctors available. Add one in Doctors first.'}
              <button className="text-button" type="button" onClick={retryDoctors}>Refresh list</button>
            </>}
          </div>
        )}
        {tab === 'pad' && !context.existingPrescriptionId && (
          <div className="workflow-panel">
            <div className="workflow-callout">
              <FileText size={16} />
              <div>
                <b>Print a blank prescription pad</b>
                <span>Patient details are included. Add optional vitals, print the pad and attach the signed scan after the visit.</span>
              </div>
            </div>
            <div className="modal-fields">
              <DoctorField {...doctorProps} />
              <label className="field-control">
                Paper format
                <select value={paperSize} onChange={(event) => setPaperSize(event.target.value)}>
                  <option value="A4">A4 Portrait (Standard Letterhead)</option>
                  <option value="A5">A5 Portrait (Half-Sheet Pad)</option>
                </select>
              </label>
              <div className="full-width">
                <span className="report-field-label">Pre-print Vitals (optional — leave blank to handwrite on paper)</span>
                <VitalFields vitals={vitals} setVitals={setVitals} fieldErrors={fieldErrors} setFieldErrors={setFieldErrors} />
              </div>
              <label className="field-control full-width">
                Pre-print Notes / Chief Complaint (optional)
                <textarea rows="2" maxLength="3000" value={complaints} onChange={(event) => setComplaints(event.target.value)} placeholder="Leave blank for open handwriting space on paper" />
              </label>
            </div>
            <div className="modal-footer workflow-footer">
              <button type="button" className="secondary-button" onClick={onClose}>Close</button>
              <button type="button" className="secondary-button" onClick={() => setTab('scan')}>
                <Camera size={14} /> Already written? Scan & Attach
              </button>
              <button type="button" className="primary-button" onClick={() => setPrintPreviewOpen(true)}>
                <Printer size={15} /> Preview & Print Rx Pad
              </button>
            </div>
          </div>
        )}

        {(tab === 'scan' || context.existingPrescriptionId) && (
          <form onSubmit={uploadScannedSlip}>
            <div className="modal-fields">
              {!context.existingPrescriptionId && (
                <DoctorField {...doctorProps} required />
              )}

              <div className="full-width slip-capture-box">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  aria-invalid={Boolean(fieldErrors.slip)}
                  onChange={handleSlipSelection}
                  hidden
                />
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  aria-invalid={Boolean(fieldErrors.slip)}
                  onChange={handleSlipSelection}
                  hidden
                />
                <div className="slip-capture-actions">
                  <button type="button" className="primary-button" disabled={compressing || busy} onClick={() => cameraInputRef.current?.click()}>
                    <Camera size={15} /> Capture Photo (Camera)
                  </button>
                  <button type="button" className="secondary-button" disabled={compressing || busy} onClick={() => fileInputRef.current?.click()}>
                    <Upload size={15} /> Upload Scan / Image / PDF
                  </button>
                </div>
                <p className="slip-capture-hint">
                  Photos are automatically compressed in your browser for fast clinic upload (JPG, PNG, WebP, or PDF up to 8 MB).
                </p>
                {fieldErrors.slip && <small className="field-error" role="alert">{fieldErrors.slip}</small>}

                {compressing && (
                  <div className="slip-compress-status" role="status">
                    <Activity size={14} /> Optimizing prescription photo…
                  </div>
                )}

                {slipFile && !compressing && (
                  <div className="slip-file-summary">
                    <div className="slip-file-meta">
                      <FileImage size={16} />
                      <div>
                        <b>{slipFile.name}</b>
                        <span>
                          {formatBytes(slipMeta?.compressedSize)}
                          {slipMeta?.wasCompressed
                            ? ` (compressed from ${formatBytes(slipMeta.originalSize)})`
                            : ''}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="row-action delete-action"
                      aria-label="Remove selected slip" disabled={busy}
                      onClick={() => { setSlipFile(null); setSlipMeta(null); }}
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}

                {slipFile && slipPreviewUrl && (
                  <div className="slip-preview-frame">
                    {slipFile.type === 'application/pdf'
                      ? <iframe title="Prescription slip PDF preview" src={slipPreviewUrl} />
                      : <img src={slipPreviewUrl} alt="Handwritten prescription slip preview" />}
                  </div>
                )}
              </div>

              <label className="field-control">
                Diagnosis / Summary (optional)
                <input maxLength="2000" value={diagnosis} onChange={(event) => setDiagnosis(event.target.value)} placeholder="e.g. Viral URI, Hypertension follow-up" />
              </label>
              {!context.existingPrescriptionId && (
                <label className="field-control">
                  Next follow-up date (optional)
                  <input type="date" value={nextFollowUpAt} aria-invalid={Boolean(fieldErrors.nextFollowUpAt)} onChange={(event) => { setNextFollowUpAt(event.target.value); setFieldErrors((current) => { const next = { ...current }; delete next.nextFollowUpAt; return next; }); }} />
                  {fieldErrors.nextFollowUpAt && <small className="field-error">{fieldErrors.nextFollowUpAt}</small>}
                </label>
              )}
              <label className="field-control full-width">
                Visit / Slip Notes (optional)
                <textarea rows="2" maxLength="3000" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Any quick notes for clinic staff or next visit" />
              </label>
            </div>
            {error && <div className="form-error" role="alert">{error}</div>}
            <div className="modal-footer">
              <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>
              <button className="primary-button" disabled={busy || compressing || !slipFile}>
                {busy ? 'Uploading…' : 'Save & Attach Slip'} <Check size={15} />
              </button>
            </div>
          </form>
        )}

        {tab === 'digital' && !context.existingPrescriptionId && (
          <form onSubmit={saveDigitalPrescription}>
            <div className="modal-fields">
              <DoctorField {...doctorProps} required />
              <div className="full-width">
                <span className="report-field-label">Vitals</span>
                <VitalFields vitals={vitals} setVitals={setVitals} fieldErrors={fieldErrors} setFieldErrors={setFieldErrors} />
              </div>
              <label className="field-control full-width">
                Chief complaints / symptoms
                <textarea rows="2" maxLength="3000" value={complaints} onChange={(event) => setComplaints(event.target.value)} />
              </label>
              <label className="field-control full-width">
                Diagnosis
                <textarea rows="2" maxLength="2000" value={diagnosis} onChange={(event) => setDiagnosis(event.target.value)} />
              </label>
              <div className="full-width medicine-editor">
                <div className="medicine-editor-heading">
                  <b>Medicines</b>
                  <button type="button" className="text-button" disabled={medicines.length >= 50} onClick={() => setMedicines((items) => [...items, { name: '', dosage: '1+0+1', timing: 'After Meal', duration: '5 Days' }])}>
                    <Plus size={14} /> Add medicine
                  </button>
                </div>
                {fieldErrors.medicines && <small className="field-error">{fieldErrors.medicines}</small>}
                {medicines.map((medicine, index) => (
                  <div className="medicine-edit-row" key={index}>
                    <input aria-label="Medicine name" required maxLength={120} placeholder="Medicine name" aria-invalid={Boolean(fieldErrors[`medicine-${index}-name`] || fieldErrors[`medicines.${index}`])} value={medicine.name} onChange={(event) => updateMedicine(index, 'name', event.target.value)} />
                    <select aria-label="Dosage pattern" value={['1+0+1', '1+1+1', '0+0+1', 'SOS'].includes(medicine.dosage) ? medicine.dosage : 'Custom'} onChange={(event) => updateMedicine(index, 'dosage', event.target.value === 'Custom' ? '' : event.target.value)}>
                      <option>1+0+1</option><option>1+1+1</option><option>0+0+1</option><option>SOS</option><option>Custom</option>
                    </select>
                    {!['1+0+1', '1+1+1', '0+0+1', 'SOS'].includes(medicine.dosage) && (
                      <input aria-label="Custom dosage pattern" required placeholder="Custom dosage" aria-invalid={Boolean(fieldErrors[`medicine-${index}-dosage`] || fieldErrors[`medicines.${index}`])} value={medicine.dosage} onChange={(event) => updateMedicine(index, 'dosage', event.target.value)} />
                    )}
                    <select aria-label="Meal timing" aria-invalid={Boolean(fieldErrors[`medicine-${index}-timing`] || fieldErrors[`medicines.${index}`])} value={medicine.timing} onChange={(event) => updateMedicine(index, 'timing', event.target.value)}>
                      <option>After Meal</option><option>Before Meal</option>
                    </select>
                    <input aria-label="Duration" required maxLength={80} placeholder="5 Days" aria-invalid={Boolean(fieldErrors[`medicine-${index}-duration`] || fieldErrors[`medicines.${index}`])} value={medicine.duration} onChange={(event) => updateMedicine(index, 'duration', event.target.value)} />
                    {(fieldErrors[`medicine-${index}-name`] || fieldErrors[`medicine-${index}-dosage`] || fieldErrors[`medicine-${index}-duration`] || fieldErrors[`medicine-${index}-timing`] || fieldErrors[`medicines.${index}`]) && <small className="field-error">{fieldErrors[`medicine-${index}-name`] || fieldErrors[`medicine-${index}-dosage`] || fieldErrors[`medicine-${index}-duration`] || fieldErrors[`medicine-${index}-timing`] || fieldErrors[`medicines.${index}`]}</small>}
                    <button type="button" className="row-action delete-action" disabled={medicines.length === 1} aria-label="Remove medicine" onClick={() => setMedicines((items) => items.filter((_, itemIndex) => itemIndex !== index))}>
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>
              <label className="field-control full-width">
                Advice
                <textarea rows="2" maxLength="3000" value={advice} onChange={(event) => setAdvice(event.target.value)} />
              </label>
              <label className="field-control">
                Next follow-up date
                <input type="date" value={nextFollowUpAt} aria-invalid={Boolean(fieldErrors.nextFollowUpAt)} onChange={(event) => { setNextFollowUpAt(event.target.value); setFieldErrors((current) => { const next = { ...current }; delete next.nextFollowUpAt; return next; }); }} />
                {fieldErrors.nextFollowUpAt && <small className="field-error">{fieldErrors.nextFollowUpAt}</small>}
              </label>
            </div>
            {error && <div className="form-error" role="alert">{error}</div>}
            <div className="modal-footer">
              <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>
              <button className="primary-button" disabled={busy || doctors.length === 0}>
                {busy ? 'Saving…' : 'Save & Prepare Print View'} <ArrowRight size={15} />
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}

export function PrescriptionPadPrint({ prescription, branding, clinicName }) {
  const patient = prescription.patientId || {};
  const doctor = prescription.doctorId || {};
  const appointment = prescription.appointmentId || {};
  const apiBase = api.defaults.baseURL || '';
  const vitalsEntries = [
    ['BP', prescription.vitals?.bloodPressure],
    ['Temp', prescription.vitals?.temperatureF && `${prescription.vitals.temperatureF} °F`],
    ['Pulse', prescription.vitals?.pulse],
    ['Weight', prescription.vitals?.weightKg && `${prescription.vitals.weightKg} kg`],
    ['Blood Sugar', prescription.vitals?.bloodSugar],
  ].filter(([, value]) => value !== undefined && value !== '');

  return (
    <article className="prescription-print-sheet">
      <header className="prescription-letterhead">
        {branding?.logoUrl
          ? <img src={resolveMediaUrl(branding.logoUrl, apiBase)} alt="" />
          : <BrandLogo size={70} />}
        <div className="letterhead-meta">
          <h1>{branding?.displayName || clinicName || 'Clinic'}</h1>
          {branding?.tagline && <p>{branding.tagline}</p>}
          {branding?.specialties && <p>{branding.specialties}</p>}
          {branding?.address && <p>{branding.address}</p>}
          {branding?.phone && <p>Tel: {branding.phone}</p>}
        </div>
        {appointment?.tokenNumber && (
          <div className="pad-token-box">
            <span>TOKEN</span>
            <strong>#{String(appointment.tokenNumber).padStart(2, '0')}</strong>
          </div>
        )}
      </header>

      <div className="prescription-patient">
        <h2>Prescription / Doctor Parchi</h2>
        <div><span>Patient</span><b>{patient.name || prescription.patientName || '—'}</b></div>
        <div><span>Patient / MR ID</span><b>{patient.patientId || '—'}</b></div>
        <div><span>Age / Gender</span><b>{patient.age !== undefined ? `${patient.age} yrs${patient.ageMonths ? ` ${patient.ageMonths} mos` : ''}` : '—'}{patient.gender ? ` · ${patient.gender}` : ''}</b></div>
        <div><span>S/O, W/O, D/O</span><b>{patient.relationName || appointment?.relationName || '—'}</b></div>
        <div><span>Contact</span><b>{patient.phone || appointment?.patientPhone || '—'}</b></div>
        <div><span>CNIC</span><b>{patient.cnic || appointment?.patientCnic || '—'}</b></div>
        <div><span>Address</span><b>{patient.address || appointment?.patientAddress || '—'}</b></div>
        {appointment?.visitType && <div><span>Visit / Visit #</span><b>{appointment.visitType}{appointment.visitNumber ? ` · ${appointment.visitNumber}` : ''}</b></div>}
        <div><span>Date</span><b>{new Date(prescription.createdAt || Date.now()).toLocaleDateString()}</b></div>
        <div><span>Doctor</span><b>{doctorLabel(doctor.name || '')}{doctor.specialization ? ` · ${doctor.specialization}` : ''}</b></div>
      </div>

      <section className="prescription-vitals">
        <h3>Vitals</h3>
        {vitalsEntries.length > 0 ? (
          <div>{vitalsEntries.map(([label, value]) => <span key={label}><b>{label}:</b> {value}</span>)}</div>
        ) : (
          <div className="blank-vitals-line">
            <span>BP: ____________</span>
            <span>Temp: ________ °F</span>
            <span>Pulse: ________</span>
            <span>Wt: ________ kg</span>
            <span>Sugar: __________</span>
          </div>
        )}
      </section>

      {prescription.complaints && (
        <section className="prescription-notes">
          <h3>Chief Complaints / Symptoms</h3>
          <p>{prescription.complaints}</p>
        </section>
      )}
      {prescription.diagnosis && (
        <section className="prescription-notes">
          <h3>Diagnosis</h3>
          <p>{prescription.diagnosis}</p>
        </section>
      )}

      {prescription.medicines?.length > 0 ? (
        <section className="prescription-medicines">
          <h3>Rx</h3>
          <table>
            <thead>
              <tr><th>Medicine</th><th>Dosage</th><th>Timing</th><th>Duration</th></tr>
            </thead>
            <tbody>
              {prescription.medicines.map((medicine, index) => (
                <tr key={`${medicine.name}-${index}`}>
                  <td>{medicine.name}</td>
                  <td>{medicine.dosage}</td>
                  <td>{medicine.timing}</td>
                  <td>{medicine.duration}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : (
        <section className="handwritten-rx-pad">
          <div className="rx-symbol">℞</div>
          <div className="rx-writing-lines" aria-label="Handwritten prescription writing area">
            {Array.from({ length: 12 }).map((_, index) => <div className="rx-line" key={index} />)}
          </div>
        </section>
      )}

      {prescription.advice && (
        <section className="prescription-notes">
          <h3>Advice</h3>
          <p>{prescription.advice}</p>
        </section>
      )}

      <div className="pad-signature-row">
        <div>
          <span>Next Follow-up:</span>
          <b>{prescription.nextFollowUpAt ? new Date(prescription.nextFollowUpAt).toLocaleDateString() : '____________________'}</b>
        </div>
        <div className="pad-signature-box">
          <div className="signature-line" />
          <span>Doctor&apos;s Signature &amp; Stamp</span>
        </div>
      </div>

      <footer>
        {branding?.footerNote || 'Please bring this prescription slip on your next visit.'} · Powered by mareeez.com
      </footer>
    </article>
  );
}

export function SlipPreviewModal({ prescription, onClose, onReplaceSlip }) {
  const [blobUrl, setBlobUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setBlobUrl('');
    let active = true;
    let objectUrl = '';
    setLoading(true);
    setError('');
    api.get(`/prescriptions/${prescription._id}/slip`, { responseType: 'blob', signal: controller.signal })
      .then(({ data }) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(data);
        setBlobUrl(objectUrl);
      })
      .catch((requestError) => {
        if (!active) return;
        setError(requestError.response?.data?.message || 'Could not load scanned prescription slip.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [prescription._id, prescription.slipFile]);

  const isPdf = prescription.slipMimeType === 'application/pdf';
  const patientName = prescription.patientId?.name || prescription.patientName || 'Patient';

  return (
    <div className="modal-backdrop slip-print-root" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="record-modal slip-viewer-modal" role="dialog" aria-modal="true" aria-labelledby="slip-viewer-title">
        <div className="modal-header">
          <div>
            <div className="eyebrow">SCANNED PRESCRIPTION SLIP</div>
            <h2 id="slip-viewer-title">{patientName}</h2>
            <p>
              {doctorLabel(prescription.doctorId?.name || '')}
              {prescription.appointmentId?.tokenNumber ? ` · Token #${String(prescription.appointmentId.tokenNumber).padStart(2, '0')}` : ''}
              {prescription.slipUploadedAt ? ` · Uploaded ${new Date(prescription.slipUploadedAt).toLocaleString()}` : ''}
            </p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close slip viewer"><X size={19} /></button>
        </div>

        <div className="slip-viewer-body">
          {loading && <div className="analytics-loading"><Activity size={17} /> Loading scanned slip…</div>}
          {error && <div className="form-error" role="alert">{error}</div>}
          {!loading && !error && blobUrl && (
            isPdf ? (
              <iframe title="Prescription Slip PDF" src={blobUrl} className="slip-pdf-frame" />
            ) : (
              <img src={blobUrl} alt={`Scanned prescription slip for ${patientName}`} className="slip-full-image" />
            )
          )}
          {(prescription.diagnosis || prescription.notes) && (
            <div className="slip-viewer-notes">
              {prescription.diagnosis && <div><b>Diagnosis:</b> {prescription.diagnosis}</div>}
              {prescription.notes && <div><b>Notes:</b> {prescription.notes}</div>}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="secondary-button" onClick={onClose}>Close</button>
          {onReplaceSlip && (
            <button type="button" className="secondary-button" onClick={() => onReplaceSlip(prescription)}>
              <Camera size={14} /> Replace Scan
            </button>
          )}
          {blobUrl && (
            <a className="secondary-button link-button" href={blobUrl} download={prescription.slipOriginalName || 'prescription-slip'}>
              <ArrowDownToLine size={14} /> Download
            </a>
          )}
          {!isPdf && blobUrl && (
            <button type="button" className="primary-button" onClick={() => window.print()}>
              <Printer size={14} /> Print Slip
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

export function PatientsSlipsSection({ onWritePrescription, onViewSlip, refreshKey }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [slipsOnly, setSlipsOnly] = useState(false);
  const [revision, retry] = React.useReducer(n => n + 1, 0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const timer = setTimeout(() => api.get('/prescriptions', {
      params: {
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(slipsOnly ? { hasSlip: 'true' } : {}),
      },
      signal: controller.signal,
    })
      .then(({ data }) => {
        if (!Array.isArray(data)) throw new Error('Invalid prescription history response.');
        if (!controller.signal.aborted) setItems(data);
      })
      .catch((requestError) => {
        if (controller.signal.aborted || requestError.code === 'ERR_CANCELED') return;
        setError(requestError.response?.data?.message || requestError.message || 'Could not load prescription slips.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      }), search.trim() ? 250 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [search, slipsOnly, refreshKey, revision]);

  return (
    <section className="panel table-panel clinical-history rx-history">
      <div className="table-toolbar">
        <div className="result-count">
          <b>{loading ? 'Updating…' : error ? 'Unavailable' : items.length + (items.length === 1 ? ' prescription' : ' prescriptions')}</b>
          <span className="toolbar-divider" />
          Digital &amp; handwritten scans
        </div>
        <div className="table-tools">
          <div className="view-toggle" role="group" aria-label="Filter prescription slips">
            <button type="button" aria-pressed={!slipsOnly} className={!slipsOnly ? 'active' : ''} onClick={() => setSlipsOnly(false)}>All Rx &amp; Slips</button>
            <button type="button" aria-pressed={slipsOnly} className={slipsOnly ? 'active' : ''} onClick={() => setSlipsOnly(true)}>Scanned Slips Only</button>
          </div>
          <label className="search-box">
            <Search size={16} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search patient, ID, token, doctor…"
              aria-label="Search prescription slips"
            />
          </label>
        </div>
      </div>

      {loading ? <div className="clinical-state motion-safe:animate-pulse" role="status">
        Loading prescriptions…
        <div className="mt-3 h-3 rounded bg-slate-200" />
      </div> : error ? <div role="alert" className="clinical-state">
        <p className="mb-3 text-red-700">{error}</p>
        <button type="button" className="secondary-button" onClick={retry}>Retry</button>
      </div> : !items.length ? <div className="clinical-state" role="status">
        <FileText className="mx-auto mb-2 text-teal-700" />
        {search.trim() || slipsOnly ? <>
          <strong className="block text-slate-800">No matching prescriptions</strong>
          <button type="button" className="text-button" onClick={() => { setSearch(''); setSlipsOnly(false); }}>Clear filters</button>
        </> : 'Open a patient profile or complete an appointment to print or scan a prescription.'}
      </div> : (
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Prescription history">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Patient</th>
              <th>Doctor</th>
              <th>Visit / Token</th>
              <th>Type</th>
              <th>Diagnosis / Medicines</th>
              <th>Scanned Slip</th>
              <th className="actions-heading">Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const patient = item.patientId || {};
              const patientName = patient.name || item.patientName || item.appointmentId?.patientName || 'Patient';
              const hasSlip = Boolean(item.slipFile);
              return (
                <tr key={item._id}>
                  <td data-label="Date">{new Date(item.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}</td>
                  <td data-label="Patient">
                    <b>{patientName}</b>
                    {patient.patientId && <small className="cell-subtext">{patient.patientId}</small>}
                  </td>
                  <td data-label="Doctor">{doctorLabel(item.doctorId?.name || '')}</td>
                  <td data-label="Visit">
                    {item.appointmentId?.tokenNumber
                      ? <span className="token-chip">Token #{String(item.appointmentId.tokenNumber).padStart(2, '0')}</span>
                      : <span className="cell-muted">Direct Rx</span>}
                  </td>
                  <td data-label="Type">
                    <span className={`status-badge ${hasSlip ? 'status-completed' : 'status-in-stock'}`}>
                      {item.recordType === 'combined' ? 'Digital + Scan' : hasSlip ? 'Handwritten Scan' : 'Digital Rx'}
                    </span>
                  </td>
                  <td data-label="Diagnosis / medicines">
                    <span>{item.diagnosis || item.notes || '—'}</span>
                    {item.medicines?.length > 0 && (
                      <small className="cell-subtext">{item.medicines.map((m) => m.name).join(', ')}</small>
                    )}
                  </td>
                  <td data-label="Scanned slip">
                    {hasSlip ? (
                      <button type="button" className="receipt-link" onClick={() => onViewSlip(item)}>
                        View Slip
                      </button>
                    ) : (
                      <span className="cell-muted">Not scanned</span>
                    )}
                  </td>
                  <td data-label="Actions">
                    <div className="row-actions">
                      {hasSlip && (
                        <button type="button" className="row-action" title="View scanned slip" onClick={() => onViewSlip(item)}>
                          <Eye size={15} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="row-action"
                        title={hasSlip ? 'Replace scanned slip' : 'Scan & attach handwritten slip'}
                        onClick={() => onWritePrescription({
                          existingPrescriptionId: item._id,
                          initialTab: 'scan',
                          patientId: patient._id,
                          patientName,
                          patientCode: patient.patientId,
                          doctorId: item.doctorId?._id,
                          doctorName: item.doctorId?.name,
                          tokenNumber: item.appointmentId?.tokenNumber,
                        })}
                      >
                        <Camera size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      )}
    </section>
  );
}
