import { Activity, ClipboardList } from 'lucide-react';

function ViewToggle({ mode, onChange, records = false }) {
  return (
    <div className="view-toggle" role="group" aria-label="View mode">
      <button
        aria-pressed={mode === 'table'}
        className={mode === 'table' ? 'active' : ''}
        onClick={() => onChange('table')}
      >
        <ClipboardList size={14} />
        {records ? 'Records' : 'Summary'}
      </button>
      <button
        aria-pressed={mode === 'graphical'}
        className={mode === 'graphical' ? 'active' : ''}
        onClick={() => onChange('graphical')}
      >
        <Activity size={14} />
        Charts
      </button>
    </div>
  );
}

export { ViewToggle };
