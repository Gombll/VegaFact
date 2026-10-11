import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checklists, inspectionAlerts, resultProblem, stateAfterWork } from './maintenance.ts';
import type { CheckResult, WorkType } from './maintenance.ts';

const checks = (type: WorkType, result: CheckResult = 'Conforme') =>
  checklists[type].map((item) => ({ item, result }));

void test('technical results must match a complete, consistent checklist', () => {
  assert.equal(resultProblem({ type: 'Prueba de fugas', result: 'Aprobado', checks: checks('Prueba de fugas') }), null);
  assert.match(resultProblem({ type: 'Prueba de fugas', result: 'Aprobado', checks: checks('Prueba de fugas').slice(1) })!, /lista/);
  const leaking = checks('Prueba de fugas');
  leaking[1] = { ...leaking[1], result: 'No conforme' };
  assert.match(resultProblem({ type: 'Prueba de fugas', result: 'Aprobado', checks: leaking })!, /no conformes/);
  assert.equal(resultProblem({ type: 'Prueba de fugas', result: 'Rechazado', checks: leaking }), null);
  assert.match(resultProblem({ type: 'Prueba de fugas', result: 'Rechazado', checks: checks('Prueba de fugas') })!, /motiva/);
  const notApplicable = checks('Recarga', 'No aplica');
  assert.equal(resultProblem({ type: 'Recarga', result: 'Aprobado', checks: notApplicable }), null);
});

void test('hydrostatic tests require pressure and an acceptable permanent expansion', () => {
  const base = { type: 'Prueba hidrostática' as const, result: 'Aprobado' as const, checks: checks('Prueba hidrostática') };
  assert.match(resultProblem(base)!, /presión/);
  assert.match(resultProblem({ ...base, testPressure: 250 })!, /expansión/);
  assert.equal(resultProblem({ ...base, testPressure: 250, permanentExpansion: 10 }), null);
  assert.match(resultProblem({ ...base, testPressure: 250, permanentExpansion: 10.5 })!, /10 %/);
  const failed = checks('Prueba hidrostática');
  failed[2] = { ...failed[2], result: 'No conforme' };
  assert.equal(resultProblem({ ...base, result: 'Rechazado', checks: failed, testPressure: 250, permanentExpansion: 14 }), null);
});

void test('cylinder state after closing technical work', () => {
  assert.equal(stateAfterWork('Recarga', 'Aprobado'), 'Disponible');
  assert.equal(stateAfterWork('Inspección visual', 'Aprobado'), 'Vacía');
  assert.equal(stateAfterWork('Prueba hidrostática', 'Rechazado', 'Reparar'), 'Dañada');
  assert.equal(stateAfterWork('Prueba hidrostática', 'Rechazado', 'Retirar de servicio'), 'Retirada de servicio');
});

void test('alerts list overdue and upcoming due dates, skipping withdrawn cylinders', () => {
  const bottles = [
    { id: 'A', state: 'Disponible', date: '2026-10-01' },
    { id: 'B', state: 'Alquilada', date: '2026-11-05', nextInspection: '2026-10-20' },
    { id: 'C', state: 'Vacía', date: '2027-06-01' },
    { id: 'D', state: 'Retirada de servicio', date: '2020-01-01' },
  ];
  const alerts = inspectionAlerts(bottles, '2026-10-11', 30);
  assert.deepEqual(alerts.items.map((x) => [x.bottle.id, x.kind, x.days]), [
    ['A', 'Prueba hidrostática', -10],
    ['B', 'Inspección periódica', 9],
    ['B', 'Prueba hidrostática', 25],
  ]);
  assert.equal(alerts.overdue.length, 1);
  assert.equal(alerts.upcoming.length, 2);
});
