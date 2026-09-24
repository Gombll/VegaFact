export type PartialPolicy = 'proporcional' | 'completo';
const day = 86400000;
const stamp = (s: string) => Date.parse(s + 'T00:00:00Z');
const iso = (n: number) => new Date(n).toISOString().slice(0, 10);
// Calendar anniversaries always use the original day, including January 31.
function boundary(start: string, period: string, index: number): string {
  if (period !== 'mes')
    return iso(stamp(start) + index * (period === 'semana' ? 7 : 1) * day);
  const d = new Date(stamp(start));
  const year = d.getUTCFullYear(),
    month = d.getUTCMonth() + index;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return iso(Date.UTC(year, month, Math.min(d.getUTCDate(), last)));
}
export function rentalAccrual(input: {
  start: string;
  cutoff: string;
  returned?: string | null;
  chargedThrough?: string | null;
  rate: number;
  period: string;
  policy: PartialPolicy;
}) {
  const { start, cutoff, returned, rate, period, policy } = input;
  if (!['día', 'semana', 'mes'].includes(period))
    throw new Error('Período de alquiler inválido.');
  const final = !!returned && returned <= cutoff;
  // Charge elapsed nights; a same-day return has a minimum of one day.
  const end = final
    ? returned === start
      ? iso(stamp(start) + day)
      : returned!
    : cutoff;
  const from = input.chargedThrough || start;
  let through = from,
    amount = 0,
    fullPeriods = 0,
    partialDays = 0;
  for (let i = 0; i < 120000; i++) {
    const a = boundary(start, period, i),
      b = boundary(start, period, i + 1);
    if (a >= end) break;
    if (b <= from) continue;
    if (a < from)
      throw new Error(
        'El período anterior no coincide con el calendario del contrato.',
      );
    if (b <= end) {
      amount += rate;
      fullPeriods++;
      through = b;
    } else if (final) {
      partialDays = (stamp(end) - stamp(a)) / day;
      amount +=
        policy === 'completo'
          ? rate
          : Math.round((rate * partialDays) / ((stamp(b) - stamp(a)) / day));
      through = end;
      break;
    } else break;
  }
  if (!Number.isSafeInteger(amount))
    throw new Error('Importe de alquiler fuera de rango.');
  return { from, through, subtotal: amount, fullPeriods, partialDays, final };
}
