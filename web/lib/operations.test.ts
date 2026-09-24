import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMovement,
  balance,
  validatePayment,
  safeCsv,
  validateRental,
  technicalState,
} from './operations.ts';
void test('a cylinder cannot be rented twice or beyond its inspection date', () => {
  const bottle = {
    id: 'OX-1',
    gas: 'Oxígeno',
    symbol: 'O₂',
    capacity: '10 m³',
    state: 'Disponible',
    location: 'Almacén',
    date: '2026-10-10',
  };
  assert.doesNotThrow(() => validateRental(bottle, '2026-09-06', '2026-09-20'));
  assert.throws(() =>
    validateRental(
      { ...bottle, state: 'Alquilada' },
      '2026-09-06',
      '2026-09-20',
    ),
  );
  assert.throws(() => validateRental(bottle, '2026-09-06', '2026-11-01'));
  assert.throws(() => validateRental(bottle, '2026-09-20', '2026-09-06'));
});
void test('only an approved refill makes a cylinder available', () => {
  assert.equal(technicalState('Inspección visual', 'Aprobado'), 'Vacía');
  assert.equal(technicalState('Recarga', 'Aprobado'), 'Disponible');
  assert.equal(technicalState('Recarga', 'Rechazado'), 'Dañada');
});
const product = {
  id: 'OX',
  name: 'Oxígeno',
  unit: 'm³',
  stock: 10,
  minimum: 2,
  price: 18,
  kind: 'Gas',
};
const sale = {
  id: 'F001',
  client: 'Cliente',
  concept: 'Gas',
  total: 100,
  state: 'Pendiente',
};
void test('inventory movements reject negative stock and services', () => {
  assert.equal(applyMovement(product, 'Salida', 4), 6);
  assert.throws(() => applyMovement(product, 'Salida', 11));
  assert.throws(() =>
    applyMovement({ ...product, kind: 'Servicio' }, 'Entrada', 1),
  );
  assert.throws(() => applyMovement(product, 'Entrada', NaN));
});
void test('partial payments leave the correct balance and reject excess', () => {
  const payments = [
    {
      id: 'P1',
      sale: 'F001',
      date: '2026-09-06',
      client: 'Cliente',
      amount: 40,
      method: 'Efectivo',
      reference: '',
    },
  ];
  assert.equal(balance(sale, payments), 60);
  assert.equal(validatePayment(sale, payments, 20), 40);
  assert.throws(() => validatePayment(sale, payments, 61));
  assert.throws(() => validatePayment(sale, payments, -1));
  assert.throws(() => validatePayment(sale, payments, NaN));
});
void test('CSV handles empty rows, escaping and spreadsheet formulas', () => {
  assert.equal(safeCsv([]), '');
  assert.match(safeCsv([{ name: '=1+1', note: 'a"b' }]), /"'=1\+1"/);
  assert.match(safeCsv([{ name: 'a"b' }]), /a""b/);
});
