import { useState } from 'react';
import { ArrowLeft, LogOut, ShieldCheck } from 'lucide-react';

function AccessDenied({ onBack, onLogout }) {
  return (
    <section className="access-denied panel">
      <div className="denied-icon">
        <ShieldCheck size={23} />
      </div>
      <div className="eyebrow">ACCESS RESTRICTED</div>
      <h1>You don’t have permission to view this page</h1>
      <p>Your clinic administrator controls which modules are available to your account.</p>
      <div className="access-denied-actions">
        <button className="primary-button" onClick={onBack}>
          <ArrowLeft size={15} /> Return to your workspace
        </button>
        <button className="secondary-button" onClick={onLogout}>
          <LogOut size={15} /> Sign out
        </button>
      </div>
    </section>
  );
}

function SubscriptionExpired({ user, onLogout, onRefresh }) {
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  async function checkRenewal() {
    setChecking(true);
    setError('');
    try {
      await onRefresh();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not refresh subscription status.');
    } finally {
      setChecking(false);
    }
  }
  return (
    <section className="subscription-lock panel">
      <div className="subscription-lock-icon">
        <ShieldCheck size={25} />
      </div>
      <div className="eyebrow">WORKSPACE PAUSED</div>
      <h1>Subscription Expired</h1>
      <p>Access to clinic operations is paused until the subscription is renewed.</p>
      {user.subscriptionExpiresAt && (
        <span>Expired on {new Date(user.subscriptionExpiresAt).toLocaleDateString()}</span>
      )}
      {user.renewalContact && (
        <p className="subscription-contact">
          Contact the platform administrator: <b>{user.renewalContact}</b>
        </p>
      )}
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      <button className="primary-button" disabled={checking} onClick={checkRenewal}>
        {checking ? 'Checking…' : 'Check renewal status'}
      </button>
      <button className="secondary-button" onClick={onLogout}>
        <LogOut size={15} /> Sign out
      </button>
    </section>
  );
}

export { AccessDenied, SubscriptionExpired };
