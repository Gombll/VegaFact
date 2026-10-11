'use client';
import { useState } from 'react';
import type { SyntheticEvent } from 'react';
import type { Props, ViewContext } from './views/shared';
import { RecordForm } from './views/record-form';
import { InventoryView } from './views/inventory';
import { CollectionsView } from './views/collections';
import { DeliveriesView } from './views/deliveries';
import { MaintenanceView } from './views/maintenance';
import { SettingsView } from './views/settings';
import { ReportsView } from './views/reports';

export function ExtendedViews(p: Props) {
  const { page, query, ops, notice, command } = p;
  const can = (action: string) => p.actions.includes(action);
  const [result, setResult] = useState('');
  const [form, setForm] = useState(''),
    [target, setTarget] = useState('');
  const open = (name: string, id = '') => {
    if (!can(name)) {
      notice('Tu rol no permite esta operación.');
      return;
    }
    setResult('');
    setForm(name);
    setTarget(id);
    notice('');
  };
  const match = (values: unknown[]) =>
    values.join(' ').toLowerCase().includes(query.toLowerCase());
  const filtered = <T extends object>(rows: T[]) =>
    rows.filter((r) => match(Object.values(r)));
  const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = Object.fromEntries(
      new FormData(event.currentTarget).entries(),
    );
    try {
      await command(form, { ...data, target: target || undefined });
      setForm('');
      notice('Registro guardado en la base de datos.');
    } catch (error) {
      notice(error instanceof Error ? error.message : 'No se pudo guardar.');
    }
  };
  const run = async (action: string, id: string) => {
    try {
      await command(action, { target: id });
      notice('Operación guardada.');
    } catch (error) {
      notice(error instanceof Error ? error.message : 'No se pudo guardar.');
    }
  };
  const product = ops.products.find((x) => x.id === target),
    user = ops.users.find((x) => x.id === target);
  const ctx: ViewContext = { ...p, can, result, setResult, form, setForm, target, setTarget, open, match, filtered, submit, run, product, user };
  if (form) return <RecordForm {...ctx} />;
  if (page === 'Inventario') return <InventoryView {...ctx} />;
  if (page === 'Cobros') return <CollectionsView {...ctx} />;
  if (page === 'Devoluciones' || page === 'Entregas') return <DeliveriesView {...ctx} />;
  if (page === 'Mantenimiento') return <MaintenanceView {...ctx} />;
  if (page === 'Configuración') return <SettingsView {...ctx} />;
  if (page === 'Reportes') return <ReportsView {...ctx} />;
  return null;
}
