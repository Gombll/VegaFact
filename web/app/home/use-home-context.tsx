'use client';
import { useState } from 'react';
import { salesSummary } from '@/lib/dashboard';
import { useVegaState } from '../use-vega-state';
import { balance, safeCsv } from '@/lib/operations';
import type { Bottle } from '@/lib/operations';
import { validRuc } from '@/lib/company';
import { useInventoryTool } from '../model-tools';
import type { DocumentRequest } from '../document-dialog';
import { Input } from '@/components/ui/input';

/** State and handlers of the main workspace, shared by its page views. */
export function useHomeContext() {
  const localMode = process.env.NEXT_PUBLIC_VEGA_LOCAL === '1';
  const { state, loading, saving, error, status, reload, command } =
    useVegaState();
  const { ops, bottles, clients, rentals, sales, quotes } = state;
  const [page, P] = useState('Resumen'),
    [query, Q] = useState(''),
    [filter, F] = useState('Todos'),
    [form, Form] = useState(''),
    [notice, N] = useState(''),
    [detail, D] = useState<Bottle | null>(null),
    [target, setTarget] = useState(''),
    // The document shown right after a sale or quote, or opened to send from a list.
    [documentRequest, openDocument] = useState<DocumentRequest | null>(null);
  const [clientRuc, setClientRuc] = useState(''),
    [rucLookup, setRucLookup] = useState(''),
    [rucBusy, setRucBusy] = useState(false);
  const summary = salesSummary(sales);
  const can = (action: string) => state.actions.includes(action);
  const logout = async () => {
    if (localMode) {
      try {
        const response = await fetch('/api/local-auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'logout' }) });
        if (!response.ok) throw new Error();
        window.location.assign('/');
      } catch { N('No se pudo cerrar la sesión. Reintenta.'); }
    } else window.location.href = '/signout-with-chatgpt?return_to=/';
  };
  const editingClient = clients.find((c) => (c.id || c.doc) === target);
  const renewing = rentals.find((r) => r.id === target);
  useInventoryTool(bottles);
  const go = (s: string) => {
      P(s);
      Q('');
      F('Todos');
      Form('');
      setTarget('');
      N('');
    },
    find = (v: unknown[]) =>
      v.join(' ').toLowerCase().includes(query.toLowerCase());
  const available = bottles.filter((b) => b.state === 'Disponible'),
    pending = sales.reduce((n, s) => n + balance(s, ops.payments), 0);
  const exportCSV = () => {
    const rows =
      page === 'Botellas'
        ? bottles
        : page === 'Clientes'
          ? clients
          : page === 'Alquileres' || page === 'Devoluciones'
            ? rentals
            : page === 'Cotizaciones'
              ? quotes
              : sales;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([safeCsv(rows)], { type: 'text/csv;charset=utf-8' }),
    );
    a.download = 'vegafact-' + page + '.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const save = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const payload: Record<string, unknown> = Object.fromEntries(d.entries());
    if (target) payload.target = target;
    if (form === 'Alquiler') payload.bottles = d.getAll('bottle');
    if (typeof payload.items === 'string')
      payload.items = JSON.parse(payload.items);
    try {
      const created = await command(form, payload);
      Form('');
      if (created) { N(''); openDocument({ created }); }
      else N('Registro guardado en la base de datos.');
    } catch (e) {
      N(e instanceof Error ? e.message : 'No se pudo guardar.');
    }
  };
  const action =
    page === 'Clientes'
      ? 'Cliente'
      : page === 'Botellas'
        ? 'Botella'
        : page === 'Alquileres'
          ? 'Alquiler'
          : page === 'Cotizaciones'
            ? 'Cotización'
            : 'Venta';
  const field = (name: string, label: string, type = 'text', extra = {}) => (
    <label>
      {label}
      <Input name={name} type={type} required {...extra} />
    </label>
  );
  const lookupClientRuc = async (event: React.MouseEvent<HTMLButtonElement>) => {
    const ownerForm = event.currentTarget.form;
    const nameField = ownerForm?.elements.namedItem('name') as HTMLInputElement | null;
    const addressField = ownerForm?.elements.namedItem('address') as HTMLInputElement | null;
    if (!validRuc(clientRuc)) {
      setRucLookup('Ingresa un RUC válido de 11 dígitos. También puedes completar los datos manualmente.');
      return;
    }
    setRucBusy(true);
    setRucLookup('Consultando ApiFact…');
    try {
      const response = await fetch(`/api/clients/ruc/${clientRuc}`, { cache: 'no-store' });
      const result = await response.json() as { error?: string; name?: string | null; address?: string | null; stale?: boolean; period?: string | null };
      if (!response.ok) throw new Error(result.error || 'No se pudo consultar ApiFact. Puedes completar los datos manualmente.');
      if (result.name) nameField!.value = result.name;
      if (result.address) addressField!.value = result.address;
      const missing = !result.name || !result.address;
      const age = result.period ? ` Padrón ${result.period}.` : '';
      setRucLookup(`${missing ? 'Consulta realizada; faltan datos en el padrón.' : 'Datos completados desde el padrón.'}${result.stale ? ' El padrón puede estar desactualizado.' : ''}${age} Revisa y edita los campos antes de guardar.`);
    } catch (error) {
      setRucLookup(error instanceof Error ? `${error.message} El registro manual sigue disponible.` : 'No se pudo consultar ApiFact. Puedes ingresar los datos manualmente.');
    } finally {
      setRucBusy(false);
    }
  };
  return { localMode, state, loading, saving, error, status, reload, command, ops, bottles, clients, rentals, sales, quotes, page, P, query, Q, filter, F, form, Form, notice, N, detail, D, target, setTarget, clientRuc, setClientRuc, rucLookup, setRucLookup, rucBusy, setRucBusy, summary, can, logout, documentRequest, openDocument, editingClient, renewing, go, find, available, pending, exportCSV, save, action, field, lookupClientRuc };
}

export type HomeContext = ReturnType<typeof useHomeContext>;
