export function normalizePakistaniPhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (/^0092\d{10}$/.test(digits)) return digits.slice(2);
  if (/^92\d{10}$/.test(digits)) return digits;
  if (/^03\d{9}$/.test(digits)) return `92${digits.slice(1)}`;
  if (/^3\d{9}$/.test(digits)) return `92${digits}`;
  return null;
}

export function whatsappUrl(phone, message) {
  const normalized = normalizePakistaniPhone(phone);
  return normalized ? `https://wa.me/${normalized}?text=${encodeURIComponent(message)}` : null;
}
