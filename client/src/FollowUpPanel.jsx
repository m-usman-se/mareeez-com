import { useEffect, useState } from 'react';
import { Activity, CalendarDays, MessageCircle } from 'lucide-react';
import { hasPermission } from './formatters.js';
import api from './api.js';
import { doctorLabel, openWhatsApp } from './clinicUtils.js';

function FollowUpPanel({ user }) {
  const [followUps, setFollowUps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const prescriptionRequest =
      user.enabledModules?.includes('prescriptions') && hasPermission(user.permissions, 'prescriptions')
        ? api.get('/prescriptions/follow-ups', { params: { days: 7 }, signal: controller.signal })
        : Promise.resolve({ data: [] });
    const appointmentRequest =
      user.enabledModules?.includes('appointments') && hasPermission(user.permissions, 'appointments')
        ? api.get('/appointments', {
            params: { status: 'Completed', followUpDays: 7 },
            signal: controller.signal,
          })
        : Promise.resolve({ data: [] });
    Promise.all([prescriptionRequest, appointmentRequest])
      .then(([prescriptionResponse, appointmentResponse]) => {
        if (!Array.isArray(prescriptionResponse.data) || !Array.isArray(appointmentResponse.data)) {
          throw new Error('The server returned an invalid follow-up response.');
        }
        const prescriptionRows = prescriptionResponse.data.map((item) => ({
          ...item,
          followUpType: 'prescription',
        }));
        const coveredAppointments = new Set(
          prescriptionRows
            .map((item) => item.appointmentId?._id || item.appointmentId)
            .filter(Boolean)
            .map(String),
        );
        const clinicDate = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Karachi',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date());
        const followUpStart = new Date(`${clinicDate}T00:00:00+05:00`);
        const followUpEnd = new Date(followUpStart);
        followUpEnd.setUTCDate(followUpEnd.getUTCDate() + 8);
        const visitRows = appointmentResponse.data
          .filter((item) => {
            const date = new Date(item.nextFollowUpAt);
            return (
              item.nextFollowUpAt &&
              !Number.isNaN(date.getTime()) &&
              date >= followUpStart &&
              date < followUpEnd
            );
          })
          .filter((item) => !coveredAppointments.has(String(item._id)))
          .map((item) => ({ ...item, followUpType: 'visit' }));
        setFollowUps(
          [...prescriptionRows, ...visitRows].sort(
            (left, right) => new Date(left.nextFollowUpAt) - new Date(right.nextFollowUpAt),
          ),
        );
      })
      .catch((requestError) => {
        if (controller.signal.aborted || requestError.code === 'ERR_CANCELED') return;
        setError(
          requestError.response?.data?.message || requestError.message || 'Could not load upcoming follow-ups.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  return (
    <section className="panel follow-up-panel">
      <div className="panel-heading">
        <div>
          <h2>Upcoming follow-ups</h2>
          <p>Patients due today or within the next seven days</p>
        </div>
        <CalendarDays size={17} />
      </div>
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      {loading ? (
        <div className="follow-up-empty">
          <Activity size={15} /> Loading follow-ups…
        </div>
      ) : followUps.length ? (
        <div className="follow-up-list">
          {followUps.map((item) => {
            const patient = item.patientId || {};
            const date = item.nextFollowUpAt ? new Date(item.nextFollowUpAt) : null;
            const patientName = patient.name || item.patientName || 'Patient';
            const patientPhone = patient.phone || item.patientPhone;
            const doctorName = item.doctorId?.name || item.doctorName || '';
            return (
              <div className="follow-up-row" key={`${item.followUpType}-${item._id}`}>
                <div>
                  <b>{patientName}</b>
                  <span>
                    {patient.patientId || (item.followUpType === 'visit' ? `Token #${item.tokenNumber}` : '—')}{' '}
                    · {doctorLabel(doctorName)}
                    {item.followUpType === 'visit' ? ' · Visit follow-up' : ''}
                  </span>
                </div>
                <time>{date?.toLocaleDateString() || '—'}</time>
                {hasPermission(user.permissions, 'whatsapp') && patientPhone && (
                  <button
                    className="row-action whatsapp-action"
                    title="Send follow-up reminder on WhatsApp"
                    aria-label={`WhatsApp reminder for ${patientName}`}
                    onClick={() => {
                      const message = `A polite reminder from ${user.clinicSettings?.displayName || user.clinicName}: your follow-up visit is scheduled for ${date?.toLocaleDateString() || 'your planned date'}. We look forward to seeing you.`;
                      if (!openWhatsApp(patientPhone, message))
                        window.alert('This phone number is not a valid Pakistani mobile number.');
                    }}
                  >
                    <MessageCircle size={15} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="follow-up-empty">No follow-ups due this week.</div>
      )}
    </section>
  );
}

export { FollowUpPanel };
