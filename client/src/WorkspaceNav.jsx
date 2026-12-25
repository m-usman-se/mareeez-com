import { Menu } from 'lucide-react';
const groups = [
  ['Clinic', ['dashboard', 'patients', 'appointments', 'phc-registers', 'doctors']],
  ['Operations', ['stock', 'income', 'expenses', 'reports']],
  ['Administration', ['team', 'settings', 'super-admin']],
];
export function WorkspaceNav({ items, active, select, lowStock, hygieneDue }) {
  return (
    <nav className="main-nav" aria-label="Main navigation">
      {groups.map(([label, keys]) => {
        const allowed = keys.map((key) => items.find((item) => item.id === key)).filter(Boolean);
        if (!allowed.length) return null;
        return (
          <div key={label}>
            <div className="nav-caption">{label}</div>
            {allowed.map(({ id, label, icon: Icon }) => (
              <button
                type="button"
                key={id}
                aria-current={active === id ? 'page' : undefined}
                className={'nav-item ' + (active === id ? 'selected' : '')}
                onClick={() => select(id)}
              >
                <Icon size={18} strokeWidth={1.8} />
                <span>{label}</span>
                {((id === 'stock' && lowStock) || (id === 'phc-registers' && hygieneDue)) && (
                  <span
                    className="nav-dot"
                    title={id === 'stock' ? 'Low stock' : 'Daily hygiene entry due today'}
                  />
                )}
              </button>
            ))}
          </div>
        );
      })}
    </nav>
  );
}
const shortcuts = { dashboard: 'Home', patients: 'Patients', appointments: 'Visits' };
export function PocketNav({ items, active, select, openMenu }) {
  const links = items.filter((item) => shortcuts[item.id]);
  if (!links.length) return null;
  return (
    <nav className="pocket-nav" aria-label="Clinic shortcuts">
      {links.map(({ id, icon: Icon }) => (
        <button
          key={id}
          aria-current={active === id ? 'page' : undefined}
          onClick={() => select(id, id === 'patients' ? { patientsTab: 'patients' } : {})}
        >
          <Icon size={19} />
          {shortcuts[id]}
        </button>
      ))}
      <button onClick={openMenu}>
        <Menu size={19} />
        More
      </button>
    </nav>
  );
}
