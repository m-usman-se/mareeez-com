import { cash } from './formatters.js';
import { permissionsList } from './records.js';
import { doctorLabel, roleLabel } from './clinicUtils.js';

function renderCell(key, value, row, label) {
  if (key === 'status' || key === 'stockStatus') return <Status value={value} />;
  if (key === 'paymentStatus' || key === 'isActive')
    return <Status value={key === 'isActive' ? (value ? 'Active' : 'Inactive') : value} />;
  if (key === 'tokenNumber') return <span className="token-chip">Token #{String(value).padStart(2, '0')}</span>;
  if (key === 'age')
    return (
      <span>
        {value === undefined || value === null
          ? '—'
          : `${value} yrs${row.ageMonths ? ` ${row.ageMonths} mos` : ''}`}
      </span>
    );
  if (key === 'quantity')
    return (
      <span>
        {value} {row.unit} available
      </span>
    );
  if (key === 'batches') {
    const available = (row.batches || []).filter((batch) => batch.quantity > 0);
    if (!available.length) return <span className="cell-muted">No active batch</span>;
    return (
      <span className="batch-summary">
        {available
          .map(
            (batch) =>
              `${batch.batchNumber || 'Unlabelled'} · ${batch.quantity} ${row.unit}${batch.expiryDate ? ` · Exp ${new Date(batch.expiryDate).toLocaleDateString()}` : ''}`,
          )
          .join(' / ')}
      </span>
    );
  }
  if (key === 'role') return <Status value={roleLabel(value)} />;
  if (key === 'doctorName') return doctorLabel(value);
  if (key === 'amount' || key === 'purchasePrice' || key === 'consultationFee')
    return <b className="amount-cell">{cash(value)}</b>;
  if (key === 'permissions')
    return (
      <span className="module-list">
        {permissionsList
          .filter(([permission]) => value?.includes(permission))
          .map(([, title]) => title)
          .join(', ') || 'No modules'}
      </span>
    );
  if (key === 'scheduleSlots')
    return (
      <span className="schedule-summary">
        {value?.length
          ? value
              .map((slot) => `${slot.day?.slice(0, 3) || '—'} ${slot.start || ''}–${slot.end || ''}`)
              .join(', ')
          : '—'}
      </span>
    );
  if (key === 'startsAt' || key === 'date' || key === 'expiryDate' || key === 'createdAt') {
    if (!value) return <span className="cell-muted">—</span>;
    const date = new Date(value);
    return (
      <span className={key === 'expiryDate' && row.expiryStatus === 'Expired' ? 'expired-text' : ''}>
        {key === 'startsAt'
          ? `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })} · ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
          : date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}
        {key === 'expiryDate' && row.expiryStatus !== 'OK' && row.expiryStatus !== 'N/A' ? (
          <small className="cell-subtext">{row.expiryStatus}</small>
        ) : null}
      </span>
    );
  }
  if (Array.isArray(value)) return value.length ? value.join(', ') : <span className="cell-muted">—</span>;
  if (value === undefined || value === null || value === '') return <span className="cell-muted">—</span>;
  if (label === 'Patient ID') return <span className="id-chip">{value}</span>;
  return value;
}

function Status({ value }) {
  const displayValue = value === 'Confirmed' ? 'Waiting' : value;
  const normalized = String(displayValue || '')
    .toLowerCase()
    .replace(/\s+/g, '-');
  return <span className={`status-badge status-${normalized}`}>{displayValue || '—'}</span>;
}

export { renderCell, Status };
