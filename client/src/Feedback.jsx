import { useState, useEffect } from 'react';
import { ClipboardList, Plus, SearchX, X, AlertCircle } from 'lucide-react';

export function WaitText({ label }) {
  const [slow, setSlow] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 5500);
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  if (offline) return 'You’re offline. Check your connection.';
  return slow ? 'Still working. This can take a moment on the first visit.' : label;
}
export function PulseTrace() {
  const line = 'M2 16 H16 L20 11 L25 25 L32 3 L37 20 L41 16 H58';
  return (
    <svg className="mrz-trace" viewBox="0 0 60 28" aria-hidden="true">
      <path d={line} />
      <path d={line} pathLength="100" />
    </svg>
  );
}
export function WorkspaceLoader() {
  return (
    <main className="mrz-start">
      <div role="status" className="mrz-delay">
        <img src="/mareeez-logo.png" width="56" height="56" alt="" />
        <strong>Mareeez</strong>
        <span className="mrz-track" aria-hidden="true" />
        <small>
          <WaitText label="Checking your clinic access…" />
        </small>
      </div>
    </main>
  );
}
export function Skeleton({ label = 'Loading records…', rows = 3 }) {
  return (
    <div className="mrz-load mrz-delay" role="status">
      <div className="mrz-caption">
        <PulseTrace />
        <WaitText label={label} />
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} aria-hidden="true" className="mrz-row">
          <i />
          <span />
          <b />
        </div>
      ))}
    </div>
  );
}
export function EmptyState({ title, body, loading = false, actionLabel, onAction, filtered = false }) {
  if (loading) return <Skeleton />;
  const Icon = filtered ? SearchX : ClipboardList;
  return (
    <div className="empty-state" role="status">
      <div className="empty-icon">
        <Icon size={20} />
      </div>
      <b>{title}</b>
      <span>{body}</span>
      {actionLabel && onAction && (
        <button type="button" className="text-button empty-action" onClick={onAction}>
          {!filtered && <Plus size={14} />}
          {actionLabel}
        </button>
      )}
    </div>
  );
}
export function ErrorNotice({ message, dismiss, retry }) {
  return (
    <div className="error-banner flex flex-wrap items-center gap-3" role="alert">
      <AlertCircle size={18} />
      <span className="min-w-0 flex-1 break-words">{message}</span>
      {retry && (
        <button type="button" className="font-semibold underline underline-offset-4" onClick={retry}>
          Retry
        </button>
      )}
      {dismiss && (
        <button type="button" onClick={dismiss} aria-label="Dismiss">
          <X size={16} />
        </button>
      )}
    </div>
  );
}
