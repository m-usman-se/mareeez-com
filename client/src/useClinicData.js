import { useCallback, useState, useEffect } from 'react';
import { configs } from './records.js';
import { navigation } from './navigation.js';
import { hasPermission } from './formatters.js';
import { clinicToday } from './clinicUtils.js';
import api from './api.js';

export function useClinicData({ user, active, search, filters, refresh, setError }) {
  const [records, setRecords] = useState([]);
  const [dashboard, setDashboard] = useState(null);
  const [appointments, setAppointments] = useState([]);
  const [incomeSummary, setIncomeSummary] = useState(null);
  const [financeAnalytics, setFinanceAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [phcHygieneMissing, setPhcHygieneMissing] = useState(false);
  const [retryable, setRetryable] = useState(false);
  const clearPageData = useCallback(() => {
    setRecords([]);
    setRetryable(false);
    setDashboard(null);
    setAppointments([]);
    setIncomeSummary(null);
    setFinanceAnalytics(null);
  }, []);
  useEffect(() => {
    const activePage = navigation.find((item) => item.id === active);
    if (
      !user ||
      user.subscriptionStatus === 'Expired' ||
      active === 'reports' ||
      active === 'super-admin' ||
      active === 'settings' ||
      active === 'phc-registers' ||
      active === 'login' ||
      (!configs[active] && active !== 'dashboard') ||
      user.role === 'super_admin' ||
      !activePage ||
      !hasPermission(user.permissions, activePage.permission)
    ) {
      setLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    const { signal } = controller;
    const loadPageData = async () => {
      setRetryable(false);
      setLoading(true);
      setError('');
      try {
        if (active === 'dashboard') {
          const [stats, visits, analytics] = await Promise.all([
            api.get('/dashboard', { signal }),
            hasPermission(user.permissions, 'appointments')
              ? api.get('/appointments', { params: { date: clinicToday() }, signal })
              : Promise.resolve({ data: [] }),
            ['earnings', 'expenses', 'appointments'].some((permission) =>
              hasPermission(user.permissions, permission),
            )
              ? api.get('/analytics/finance', { signal })
              : Promise.resolve({ data: null }),
          ]);
          if (signal.aborted) return;
          if (!Array.isArray(visits.data))
            throw new Error('The server returned an invalid appointments response.');
          setDashboard(stats.data);
          if (stats.data?.phcHygieneLoggedToday !== undefined) {
            setPhcHygieneMissing(!stats.data.phcHygieneLoggedToday);
          }
          setAppointments(visits.data.slice(0, 6));
          setFinanceAnalytics(analytics.data);
        } else {
          const params = {
            ...(search ? { search } : {}),
            ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
          };
          const [response, summary, analytics] = await Promise.all([
            api.get(configs[active].endpoint, { params, signal }),
            active === 'income' ? api.get('/income/summary', { signal }) : Promise.resolve({ data: null }),
            active === 'income' || active === 'expenses'
              ? api.get('/analytics/finance', { signal })
              : Promise.resolve({ data: null }),
          ]);
          if (signal.aborted) return;
          if (!Array.isArray(response.data) || response.data.some((row) => !row || typeof row !== 'object')) {
            throw new Error('The server returned an invalid records response.');
          }
          setRecords(response.data);
          if (active === 'income') setIncomeSummary(summary.data);
          if (active === 'income' || active === 'expenses') setFinanceAnalytics(analytics.data);
        }
      } catch (requestError) {
        if (signal.aborted || requestError.code === 'ERR_CANCELED') return;
        setRetryable(true);
        setError(
          requestError.response?.data?.message ||
            requestError.message ||
            'Unable to load clinic data. Check the API connection and try again.',
        );
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    };
    const timer = setTimeout(loadPageData, search ? 250 : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [active, search, filters, user, refresh, setError]);

  return {
    records,
    dashboard,
    appointments,
    incomeSummary,
    financeAnalytics,
    loading,
    phcHygieneMissing,
    retryable,
    setDashboard,
    setPhcHygieneMissing,
    setLoading,
    clearPageData,
  };
}
