import axios from 'axios';

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api' });
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('clinic-token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
api.interceptors.response.use((response) => response, (error) => {
  if (error.response?.status === 402 && error.response?.data?.code === 'SUBSCRIPTION_EXPIRED') {
    window.dispatchEvent(new Event('clinic-subscription-expired'));
  } else if (error.response?.status === 403
    && error.response?.data?.message === 'This module is not enabled for your clinic plan. Contact administrator to upgrade.') {
    window.dispatchEvent(new Event('clinic-entitlements-changed'));
  }
  return Promise.reject(error);
});

export async function downloadReport(name, params = {}) {
  const response = await api.get(`/reports/${name}.xlsx`, { responseType: 'blob', params });
  const href = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = href;
  link.download = `${name}-${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(href);
}

export default api;
