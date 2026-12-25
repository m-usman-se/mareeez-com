import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import App from './App.jsx';

// Discard the entire previous clinic's React state on account changes.
export default function SessionBoundary() {
  const [version, setVersion] = useState(0);
  const navigate = useNavigate();
  useEffect(() => {
    function reset(event) {
      if (event.type === 'storage' && event.key !== null && event.key !== 'clinic-token') return;
      setVersion((n) => n + 1);
      navigate('/login', { replace: true });
    }
    window.addEventListener('storage', reset);
    window.addEventListener('clinic-session-ended', reset);
    return () => {
      window.removeEventListener('storage', reset);
      window.removeEventListener('clinic-session-ended', reset);
    };
  }, [navigate]);
  return <App key={version} />;
}
