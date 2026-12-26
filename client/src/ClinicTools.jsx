import React, { useState, useEffect, useRef } from 'react';
import { Skeleton } from './Feedback.jsx';
import { Search, X, ChevronRight, Check } from 'lucide-react';

const preference = 'mareeez.idleMinutes';
const activity = 'mareeez.lastActivity';

export function deferred(load) {
  const View = React.lazy(load);
  return function LazyView(props) {
    return (
      <Guard>
        <React.Suspense fallback={<Skeleton label="Opening workspace…" rows={2} />}>
          <View {...props} />
        </React.Suspense>
      </Guard>
    );
  };
}

export class Guard extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section role="alert" style={{ padding: 24 }}>
        <h2>This view could not load.</h2>
        <p>Check your connection. Reloading clears any unsaved changes.</p>
        <button className="primary-button" onClick={() => window.location.reload()}>
          Reload
        </button>
      </section>
    );
  }
}

export default function ClinicTools({ items, active, navigate }) {
  const pane = useRef(null);
  const input = useRef(null);
  const [cursor, setCursor] = useState(0);
  const [query, setQuery] = useState('');
  const [offline, setOffline] = useState(!navigator.onLine);
  const [minutes, setMinutes] = useState(localStorage.getItem(preference) || '0');
  const [seconds, setSeconds] = useState(null);
  const synonyms = {
    appointments: 'queue token booking opd visit',
    patients: 'prescription history scan rx patient',
    stock: 'medicine stock pharmacy dispense',
    income: 'fees payments revenue income',
    team: 'staff users password',
    settings: 'branding logo',
    dashboard: 'dashboard home',
    'phc-registers': 'hygiene records',
  };
  const filtered = items.filter(({ id, label }) =>
    [label, synonyms[id]].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  );
  function open() {
    if (document.querySelector('dialog[open],.modal-backdrop,[role="dialog"]')) return;
    setQuery('');
    setCursor(0);
    pane.current.showModal();
    pane.current.querySelector('section').scrollTop = 0;
    input.current.focus();
  }
  function jump(id) {
    pane.current.close();
    if (id !== active) navigate(id);
  }
  useEffect(() => {
    const keys = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        open();
      }
    };
    const sync = (e) => {
      if (e.key === preference) setMinutes(e.newValue || '0');
    };
    const update = () => setOffline(!navigator.onLine);
    const events = { keydown: keys, storage: sync, online: update, offline: update };
    for (const [event, fn] of Object.entries(events)) window.addEventListener(event, fn);
    return () => {
      for (const [event, fn] of Object.entries(events)) window.removeEventListener(event, fn);
    };
  }, []);
  useEffect(() => {
    setSeconds(null);
    if (!['5', '15', '30'].includes(minutes)) return;
    if (!localStorage.getItem(activity)) localStorage.setItem(activity, String(Date.now()));
    const tick = (event) => {
      const now = Date.now();
      const age = now - Number(localStorage.getItem(activity));
      const left = Number(minutes) * 60000 - age;
      if (left <= 0) {
        localStorage.removeItem('clinic-token');
        localStorage.removeItem('clinic-user');
        window.dispatchEvent(new Event('clinic-session-ended'));
      } else if (age > 1000 && ['pointerdown', 'keydown'].includes(event?.type)) {
        localStorage.setItem(activity, String(now));
        setSeconds(null);
      } else setSeconds(left <= 60000 ? Math.ceil(left / 1000) : null);
    };
    const timer = setInterval(tick, 1000);
    const events = ['pointerdown', 'keydown', 'pageshow', 'focus'];
    events.forEach((name) => window.addEventListener(name, tick, true));
    tick();
    return () => {
      clearInterval(timer);
      events.forEach((name) => window.removeEventListener(name, tick, true));
    };
  }, [minutes]);
  return (
    <>
      <button
        type="button"
        className="finder"
        onClick={open}
        title="Quick access (Ctrl K)"
        aria-label="Quick access"
      >
        <Search size={17} />
        <span>
          Quick access <kbd className="ml-1 rounded border border-slate-200 px-1 text-xs">Ctrl K</kbd>
        </span>
      </button>
      {(offline || seconds !== null) && (
        <div className="connection-note" role="alert">
          {offline && <span>Offline. Keep this tab open and check unsaved changes when reconnected.</span>}
          {seconds !== null && (
            <button onClick={() => localStorage.setItem(activity, String(Date.now()))}>
              Signing out in {seconds}s · Stay signed in
            </button>
          )}
        </div>
      )}
      <dialog className="quick-panel" aria-label="Quick access" ref={pane}>
        <div>
          <strong>Quick access</strong>
          <button onClick={() => pane.current.close()} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <input
          type="search"
          ref={input}
          aria-label="Find a module"
          placeholder="Search pages or tasks"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setCursor(0);
          }}
          onKeyDown={(e) => {
            if (!filtered.length || e.nativeEvent.isComposing) return;
            if (e.key === 'Enter') jump((filtered[cursor] || filtered[0]).id);
            if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
              e.preventDefault();
              const next = (cursor + (e.key === 'ArrowDown' ? 1 : -1) + filtered.length) % filtered.length;
              setCursor(next);
              pane.current.querySelectorAll('section button')[next]?.scrollIntoView({ block: 'nearest' });
            }
          }}
        />
        <section aria-label="Available modules" className="flex flex-col gap-1">
          {filtered.map(({ id, label, icon: Icon }, index) => (
            <button
              key={id}
              className={`w-full shrink-0 text-left transition-colors ${cursor === index ? 'ring-2 ring-inset ring-teal-600' : ''}`}
              aria-current={active === id ? 'page' : undefined}
              onClick={() => jump(id)}
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-teal-50 text-teal-800">
                <Icon size={17} />
              </span>
              <span className="flex-1 font-medium">{label}</span>
              {active === id ? <Check size={16} /> : <ChevronRight size={15} />}
            </button>
          ))}
          {!filtered.length && <p>No matches. Try a different module name.</p>}
        </section>
        <label>
          Sign out this browser after inactivity
          <select
            value={minutes}
            onChange={(e) => {
              localStorage.setItem(activity, String(Date.now()));
              localStorage.setItem(preference, e.target.value);
              setMinutes(e.target.value);
            }}
          >
            <option value="0">Off</option>
            {[5, 15, 30].map((n) => (
              <option key={n} value={n}>
                {n} minutes
              </option>
            ))}
          </select>
        </label>
        <small>Applies to every Mareeez tab on this browser. Save work before stepping away.</small>
      </dialog>
    </>
  );
}
