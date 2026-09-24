import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rentalAccrual } from './rental-billing.ts';
void test('monthly anniversaries do not drift after February; elapsed periods only', () => {
  const base = {
    start: '2024-01-31',
    cutoff: '2024-03-30',
    rate: 3100,
    period: 'mes',
    policy: 'proporcional' as const,
  };
  assert.equal(rentalAccrual(base).through, '2024-02-29');
  assert.equal(rentalAccrual({ ...base, cutoff: '2024-03-31' }).subtotal, 6200);
  assert.equal(
    rentalAccrual({
      ...base,
      cutoff: '2024-03-31',
      chargedThrough: '2024-02-29',
    }).subtotal,
    3100,
  );
});
void test('return proration, full-period policy and minimum one-day rental', () => {
  const base = {
    start: '2024-01-01',
    cutoff: '2024-01-11',
    returned: '2024-01-11',
    rate: 7000,
    period: 'semana',
    policy: 'proporcional' as const,
  };
  assert.equal(rentalAccrual(base).subtotal, 10000);
  assert.equal(rentalAccrual({ ...base, policy: 'completo' }).subtotal, 14000);
  assert.equal(
    rentalAccrual({ ...base, chargedThrough: '2024-01-08' }).subtotal,
    3000,
  );
  assert.equal(
    rentalAccrual({ ...base, returned: base.start, cutoff: base.start })
      .subtotal,
    1000,
  );
  assert.equal(
    rentalAccrual({ ...base, returned: null, cutoff: '2024-01-05' }).subtotal,
    0,
  );
  assert.equal(
    rentalAccrual({
      ...base,
      returned: null,
      cutoff: '2024-01-08',
      chargedThrough: '2024-01-08',
    }).subtotal,
    0,
  );
});
