import type { Sale } from './operations.ts';

export function limaDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function salesSummary(sales: Sale[], now = new Date()) {
  const today = limaDate(now);
  const valid = sales.filter((s) => s.state !== 'Anulado');
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(today + 'T12:00:00Z');
    date.setUTCDate(date.getUTCDate() - (6 - i));
    const key = date.toISOString().slice(0, 10);
    return {
      date: key,
      label: new Intl.DateTimeFormat('es-PE', {
        weekday: 'short',
        timeZone: 'America/Lima',
      }).format(date),
      total: valid
        .filter((s) => s.date === key)
        .reduce((n, s) => n + s.total, 0),
    };
  });
  const current = valid.filter((s) => s.date === today);
  return {
    today,
    days,
    daily: current.reduce((n, s) => n + s.total, 0),
    count: current.length,
    weekly: days.reduce((n, d) => n + d.total, 0),
    maximum: Math.max(1, ...days.map((d) => d.total)),
    monthly: valid
      .filter((s) => s.date?.startsWith(today.slice(0, 7)) && s.date <= today)
      .reduce((n, s) => n + s.total, 0),
  };
}
