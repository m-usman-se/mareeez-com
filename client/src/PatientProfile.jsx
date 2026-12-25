import { ModalSurface } from './ModalSurface.jsx';
import { Camera, Eye, FilePlus2, Package, Printer, X } from 'lucide-react';
import { hasPermission } from './formatters.js';
import { doctorLabel } from './clinicUtils.js';
import { Status } from './cells.jsx';

function PatientProfile({ profile, permissions, onClose, onWritePrescription, onViewSlip, onDispense }) {
  const { patient, visits, prescriptions = [] } = profile;
  const details = [
    ['S/O, W/O, D/O', patient.relationName],
    ['CNIC', patient.cnic],
    ['Contact number', patient.phone],
    ['Age', `${patient.age ?? 0} yrs${patient.ageMonths ? ` ${patient.ageMonths} mos` : ''}`],
    ['Gender', patient.gender],
    ['Address', patient.address],
    ['Allergies', patient.allergies?.join(', ') || 'None recorded'],
    ['Existing conditions', patient.conditions?.join(', ') || 'None recorded'],
  ];
  const baseRxContext = {
    patientId: patient._id,
    patientName: patient.name,
    patientCode: patient.patientId,
    patientAge: patient.age,
    patientAgeMonths: patient.ageMonths,
    patientGender: patient.gender,
    patientPhone: patient.phone,
    patientRelationName: patient.relationName,
    patientCnic: patient.cnic,
    patientAddress: patient.address,
  };
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <ModalSurface
        className="record-modal profile-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-title"
      >
        <div className="modal-header">
          <div>
            <div className="eyebrow">{patient.patientId}</div>
            <h2 id="profile-title">{patient.name}</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close profile">
            <X size={19} />
          </button>
        </div>
        <div className="profile-content">
          <div className="profile-details">
            {details.map(([label, value]) => (
              <div key={label}>
                <span>{label}</span>
                <b>{value || '—'}</b>
              </div>
            ))}
          </div>
          <div className="profile-actions">
            {hasPermission(permissions, 'prescriptions') && (
              <button
                className="primary-button"
                onClick={() => onWritePrescription({ ...baseRxContext, initialTab: 'pad' })}
              >
                <Printer size={15} />
                Print / Scan Rx Slip
              </button>
            )}
            {hasPermission(permissions, 'prescriptions') && (
              <button
                className="secondary-button"
                onClick={() => onWritePrescription({ ...baseRxContext, initialTab: 'digital' })}
              >
                <FilePlus2 size={15} />
                Write Digital Rx
              </button>
            )}
            {hasPermission(permissions, 'inventory') && (
              <button
                className="secondary-button"
                onClick={() => onDispense({ patientId: patient._id, patientName: patient.name })}
              >
                <Package size={15} />
                Dispense / Use Stock
              </button>
            )}
          </div>
          <section className="profile-history">
            <h3>Medical history</h3>
            <p>{patient.medicalHistory || 'No medical history recorded.'}</p>
          </section>
          {hasPermission(permissions, 'prescriptions') && (
            <section className="profile-visits">
              <h3>
                Prescriptions &amp; Scanned Slips <span>{prescriptions.length}</span>
              </h3>
              {prescriptions.length ? (
                prescriptions.map((prescription) => (
                  <div className="prescription-history-row" key={prescription._id}>
                    <div>
                      <b>
                        {new Date(prescription.createdAt).toLocaleDateString([], {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                        {prescription.appointmentId?.tokenNumber
                          ? ` · Token #${String(prescription.appointmentId.tokenNumber).padStart(2, '0')}`
                          : ''}
                      </b>
                      <span>
                        {doctorLabel(prescription.doctorId?.name || '')}
                        {prescription.diagnosis ? ` · ${prescription.diagnosis}` : ''}
                      </span>
                      <small>
                        {prescription.medicines?.length
                          ? prescription.medicines.map((medicine) => medicine.name).join(', ')
                          : prescription.slipFile
                            ? 'Handwritten prescription slip attached'
                            : 'No medicines listed'}
                      </small>
                    </div>
                    <div className="prescription-history-actions">
                      {prescription.nextFollowUpAt && (
                        <span className="follow-up-date">
                          Follow-up {new Date(prescription.nextFollowUpAt).toLocaleDateString()}
                        </span>
                      )}
                      {prescription.slipFile ? (
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() => onViewSlip({ ...prescription, patientId: patient })}
                        >
                          <Eye size={13} /> View Slip
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() =>
                            onWritePrescription({
                              ...baseRxContext,
                              existingPrescriptionId: prescription._id,
                              initialTab: 'scan',
                              doctorId: prescription.doctorId?._id,
                              doctorName: prescription.doctorId?.name,
                            })
                          }
                        >
                          <Camera size={13} /> Scan Slip
                        </button>
                      )}
                    </div>
                  </div>
                ))
              ) : (
                <div className="profile-no-visits">No prescriptions or scanned slips yet.</div>
              )}
            </section>
          )}
          <section className="profile-visits">
            <h3>
              Previous visits <span>{visits.length}</span>
            </h3>
            {visits.length ? (
              visits.map((visit) => (
                <div className="profile-visit" key={visit._id}>
                  <div>
                    <b>
                      {new Date(visit.startsAt).toLocaleDateString([], {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                      {visit.tokenNumber ? ` · Token #${String(visit.tokenNumber).padStart(2, '0')}` : ''}
                    </b>
                    <span>
                      {doctorLabel(visit.doctorName)}
                      {visit.notes ? ` · ${visit.notes}` : ''}
                    </span>
                  </div>
                  <div className="visit-actions-cell">
                    <Status value={visit.status} />
                    {hasPermission(permissions, 'prescriptions') && (
                      <button
                        type="button"
                        className="row-action"
                        title="Print / Scan Rx Slip for this visit"
                        onClick={() =>
                          onWritePrescription({
                            ...baseRxContext,
                            initialTab: 'scan',
                            appointmentId: visit._id,
                            doctorId: visit.doctorId,
                            doctorName: visit.doctorName,
                            tokenNumber: visit.tokenNumber,
                            visitDate: visit.startsAt,
                            visitNotes: visit.notes || '',
                          })
                        }
                      >
                        <Camera size={14} />
                      </button>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <div className="profile-no-visits">No visit records yet.</div>
            )}
          </section>
        </div>
        <div className="modal-footer">
          <button className="secondary-button" onClick={onClose}>
            Close profile
          </button>
        </div>
      </ModalSurface>
    </div>
  );
}

export { PatientProfile };
