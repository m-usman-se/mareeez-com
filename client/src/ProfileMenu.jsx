import { LogOut, UserRound } from 'lucide-react';
import { roleLabel } from './clinicUtils.js';

function ProfileDropdown({ user, onProfile, onLogout }) {
  return (
    <div className="account-dropdown" role="menu">
      <div className="account-identity">
        <div className="account-avatar">{user.name?.[0]}</div>
        <div>
          <b>{user.name}</b>
          <span>{user.email}</span>
        </div>
      </div>
      <div className="account-badges">
        <span className="role-pill">{roleLabel(user.role)}</span>
        <span>{user.clinicName || 'Platform Console'}</span>
      </div>
      <button className="account-menu-item" role="menuitem" onClick={onProfile}>
        <UserRound size={16} /> Profile & Password
      </button>
      <div className="account-divider" />
      <button className="account-menu-item logout-item" role="menuitem" onClick={onLogout}>
        <LogOut size={16} /> Sign out on all devices
      </button>
    </div>
  );
}

export { ProfileDropdown };
