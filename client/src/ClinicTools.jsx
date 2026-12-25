import React, { useState, useEffect, useRef } from 'react';
import { Search, X } from 'lucide-react';

const preference = 'mareeez.idleMinutes';
const activity = 'mareeez.lastActivity';

export function deferred(load) {
  const View = React.lazy(load);
  return function LazyView(props) {
    return <Guard><React.Suspense fallback={<p role="status">Loading view…</p>}><View {...props}/></React.Suspense></Guard>;
  };
}

export class Guard extends React.Component {
  state = { failed:false };
  static getDerivedStateFromError() { return { failed:true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <section role="alert" style={{padding:24}}>
      <h2>This view could not load.</h2>
      <p>Check your connection. Reloading clears any unsaved changes.</p>
      <button className="primary-button" onClick={()=>window.location.reload()}>Reload</button>
    </section>;
  }
}

export default function ClinicTools({ items, active, navigate }) {
  const pane = useRef(null);
  const input = useRef(null);
  const [query,setQuery] = useState('');
  const [offline,setOffline] = useState(!navigator.onLine);
  const [minutes,setMinutes] = useState(localStorage.getItem(preference) || '0');
  const [seconds,setSeconds] = useState(null);
  const filtered = items.filter(item=>item.label.toLowerCase().includes(query.trim().toLowerCase()));
  function open() {
    if (document.querySelector('dialog[open],.modal-backdrop,[role="dialog"]')) return;
    setQuery('');
    pane.current.showModal();
    input.current.focus();
  }
  function jump(id) {
    pane.current.close();
    if (id !== active) navigate(id);
  }
  useEffect(()=>{
    const keys = e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='k') {
        e.preventDefault();
        open();
      }
    };
    const sync = e => { if (e.key === preference) setMinutes(e.newValue || '0'); };
    const update = () => setOffline(!navigator.onLine);
    const events = { keydown: keys, storage: sync, online: update, offline: update };
    for (const [event,fn] of Object.entries(events)) window.addEventListener(event,fn);
    return ()=>{for(const [event,fn] of Object.entries(events)) window.removeEventListener(event,fn);};
  },[]);
  useEffect(()=>{
    setSeconds(null);
    if (!['5','15','30'].includes(minutes)) return;
    if (!localStorage.getItem(activity)) localStorage.setItem(activity,String(Date.now()));
    const tick = event => {
      const now = Date.now();
      const age = now - Number(localStorage.getItem(activity));
      const left = Number(minutes)*60000 - age;
      if (left <= 0) {
        localStorage.removeItem('clinic-token');
        localStorage.removeItem('clinic-user');
        window.location.replace('/login');
      } else if (age>1000 && ['pointerdown','keydown'].includes(event?.type)) {
        localStorage.setItem(activity,String(now));
        setSeconds(null);
      } else setSeconds(left<=60000 ? Math.ceil(left/1000) : null);
    };
    const timer = setInterval(tick,1000);
    const events = ['pointerdown','keydown','pageshow','focus'];
    events.forEach(name=>window.addEventListener(name,tick,true));
    tick();
    return ()=>{
      clearInterval(timer);
      events.forEach(name=>window.removeEventListener(name,tick,true));
    };
  },[minutes]);
  return <>
    <button type="button" className="finder" onClick={open} title="Quick access (Ctrl K)" aria-label="Quick access"><Search size={17}/><span>Quick access · Ctrl K</span></button>
    {(offline || seconds!==null) && <div className="connection-note" role="alert">
      {offline && <span>Offline. Keep this tab open and check unsaved changes when reconnected.</span>}
      {seconds!==null && <button onClick={()=>localStorage.setItem(activity,String(Date.now()))}>Signing out in {seconds}s · Stay signed in</button>}
    </div>}
    <dialog className="quick-panel" aria-label="Quick access" ref={pane}>
      <div><strong>Quick access</strong><button onClick={()=>pane.current.close()} aria-label="Close"><X size={18}/></button></div>
      <input type="search" ref={input} aria-label="Find a module" placeholder="Find a module" value={query} onChange={e=>setQuery(e.target.value)}
        onKeyDown={e=>{if (e.key==='Enter' && filtered.length) jump(filtered[0].id);}}/>
      <section>{filtered.map(({id,label,icon:Icon})=><button key={id} aria-current={active===id?'page':undefined} onClick={()=>jump(id)}><Icon size={16}/>{label}</button>)}
        {!filtered.length && <p>No matching module in your account.</p>}
      </section>
      <label>Sign out this browser after inactivity
        <select value={minutes} onChange={e=>{
          localStorage.setItem(activity,String(Date.now()));
          localStorage.setItem(preference,e.target.value);
          setMinutes(e.target.value);
        }}>
          <option value="0">Off</option>{[5,15,30].map(n=><option key={n} value={n}>{n} minutes</option>)}
        </select>
      </label>
      <small>Applies to every Mareeez tab on this browser. Save work before stepping away.</small>
    </dialog>
  </>;
}
