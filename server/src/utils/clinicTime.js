const clinicTimeZone = 'Asia/Karachi';

export function clinicDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: clinicTimeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function clinicDayBounds(dateKey = clinicDateKey()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) throw new TypeError('Invalid clinic date key');
  const start = new Date(`${dateKey}T00:00:00+05:00`);
  if (Number.isNaN(start.getTime()) || clinicDateKey(start) !== dateKey) throw new TypeError('Invalid clinic date key');
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  return { start, end };
}

export function clinicLocalDateTimeInput(date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: clinicTimeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}

export function clinicHour(date = new Date()) {
  return Number(new Intl.DateTimeFormat('en-US', {
    timeZone: clinicTimeZone,
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(date));
}
