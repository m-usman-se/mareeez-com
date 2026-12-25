import { ModalSurface } from './ModalSurface.jsx';
import { MessageCircle, Printer, X } from 'lucide-react';
import { cash } from './formatters.js';
import { BrandLogo } from './BrandLogo.jsx';
import { resolveMediaUrl, doctorLabel, openWhatsApp } from './clinicUtils.js';

function AppointmentReceipt({ appointment, clinicName, branding, whatsappEnabled, onClose }) {
  const patientId =
    appointment.patientId && typeof appointment.patientId === 'object' ? appointment.patientId.patientId : null;
  const date = new Date(appointment.startsAt);
  return (
    <div
      className="modal-backdrop receipt-print-root"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <ModalSurface className="receipt-modal" role="dialog" aria-modal="true" aria-labelledby="receipt-title">
        <div className="receipt-header">
          {branding?.logoUrl ? (
            <img className="receipt-clinic-logo" src={resolveMediaUrl(branding.logoUrl)} alt="" />
          ) : (
            <div className="receipt-mark">
              <BrandLogo size={32} />
            </div>
          )}
          <div>
            <h2 id="receipt-title">{branding?.displayName || clinicName || 'Clinic'}</h2>
            {branding?.tagline && <p>{branding.tagline}</p>}
            {branding?.specialties && <p>{branding.specialties}</p>}
            <p>Appointment receipt</p>
          </div>
          <button className="icon-button receipt-close" onClick={onClose} aria-label="Close receipt">
            <X size={19} />
          </button>
        </div>
        <div className="receipt-token">Token #{String(appointment.tokenNumber).padStart(2, '0')}</div>
        <div className="receipt-details">
          <div>
            <span>Patient</span>
            <b>{appointment.patientName}</b>
          </div>
          <div>
            <span>Patient ID</span>
            <b>{patientId || '—'}</b>
          </div>
          <div>
            <span>Doctor</span>
            <b>{doctorLabel(appointment.doctorName)}</b>
          </div>
          <div>
            <span>Date</span>
            <b>{date.toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' })}</b>
          </div>
          <div>
            <span>Consultation fee</span>
            <b>
              {appointment.paymentStatus === 'Paid'
                ? `Fee paid · ${cash(appointment.consultationFee)}`
                : `Unpaid · ${cash(appointment.consultationFee)}`}
            </b>
          </div>
          {branding?.phone && (
            <div>
              <span>Clinic phone</span>
              <b>{branding.phone}</b>
            </div>
          )}
          {branding?.address && (
            <div className="full-width">
              <span>Clinic address</span>
              <b>{branding.address}</b>
            </div>
          )}
        </div>
        {branding?.footerNote && <p className="receipt-clinic-note">{branding.footerNote}</p>}
        <div className="receipt-footer">
          <button className="secondary-button" onClick={onClose}>
            Close
          </button>
          {whatsappEnabled && appointment.patientPhone && (
            <button
              className="secondary-button whatsapp-button"
              onClick={() => {
                const message = `Receipt from ${branding?.displayName || clinicName || 'the clinic'}: Token #${String(appointment.tokenNumber).padStart(2, '0')}, consultation fee ${appointment.paymentStatus === 'Paid' ? 'paid' : 'unpaid'} (${cash(appointment.consultationFee)}).`;
                if (!openWhatsApp(appointment.patientPhone, message))
                  window.alert('This phone number is not a valid Pakistani mobile number.');
              }}
            >
              <MessageCircle size={15} />
              WhatsApp receipt
            </button>
          )}
          <button className="primary-button" onClick={() => window.print()}>
            <Printer size={15} />
            Print receipt
          </button>
        </div>
      </ModalSurface>
    </div>
  );
}

export { AppointmentReceipt };
