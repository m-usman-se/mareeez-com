import { ClipboardList, Plus, SearchX, X, AlertCircle } from 'lucide-react';
export function Skeleton({ label = 'Loading records', rows = 3 }) {
  return (
    <div role="status" className="w-full min-w-0 space-y-3 px-4 py-5 text-left">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} aria-hidden="true" className="flex items-center gap-3 motion-safe:animate-pulse">
          <span className="h-9 w-9 shrink-0 rounded-xl bg-slate-100" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-1/3 rounded bg-slate-200" />
            <div className="h-2 w-2/3 rounded bg-slate-100" />
          </div>
          <span className="h-6 w-16 rounded-full bg-slate-100" />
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
