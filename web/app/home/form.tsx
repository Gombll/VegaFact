'use client';
import { useRef, useState } from 'react';
import { ScanButton } from '../scan-button';
import { AddressSuggestions, addressListId } from '../address-suggestions';
import { limaDate } from '@/lib/dashboard';
import { BillingEditor } from '../billing-editor';
import { QuickClient } from '../quick-client';
import { UbigeoPicker } from '../ubigeo-picker';
import { Checkbox } from '@/components/ui/checkbox';
import { validRuc } from '@/lib/company';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cash } from './shared';
import type { HomeContext } from './use-home-context';

export function HomeForm(ctx: HomeContext) {
  const { state, saving, ops, bottles, clients, quotes, form, Form, target, clientRuc, setClientRuc, rucLookup, rucBusy, editingClient, renewing, available, save, field, lookupClientRuc, N, can, command } = ctx;
  const picker = useRef<HTMLFieldSetElement>(null);
  // Controlled so a client registered from the dialog becomes the selection.
  const [client, setClient] = useState(clients[0]?.doc ?? '');
  // Goods leave the chosen warehouse; the server records the transfer to the main one.
  const warehousePick = state.warehouses.length > 1 && (
    <label>
      Almacén de salida
      <select name="warehouse" defaultValue="main">
        {state.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
      </select>
    </label>
  );
  return (
    <section className="panel form-panel">
      <h2>
        {form === 'Renovar'
          ? 'Renovar alquiler'
          : (target ? 'Editar ' : 'Registrar ') + form.toLowerCase()}
      </h2>
      <p>Completa los datos para guardar el registro.</p>
      <form className="record-form" onSubmit={save}>
        {form === 'Convertir cotización' ? (
          <>
            <p className="info-note">
              {target} ·{' '}
              {cash(quotes.find((q) => q.id === target)?.total || 0)}.
              Se conservarán las partidas y los importes; la venta
              descontará el stock disponible.
            </p>
            <label>
              Condición de pago
              <select name="condition">
                <option>Crédito</option>
                <option>Contado</option>
              </select>
            </label>
            {warehousePick}
            <label>
              Medio de pago (si es al contado)
              <select name="method">
                <option>Efectivo</option>
                <option>Transferencia</option>
                <option>Tarjeta</option>
                <option>Yape / Plin</option>
              </select>
            </label>
          </>
        ) : form === 'Renovar' ? (
          <>
            <p className="info-note">
              {renewing?.id} · {renewing?.client} · {renewing?.bottle}.
              Devolución actual: {renewing?.end}. La renovación se
              aplica a esta botella.
            </p>
            {field('date', 'Nueva devolución prevista', 'date', {
              min: renewing?.end,
              max: bottles.find((b) => b.id === renewing?.bottle)?.date,
            })}
          </>
        ) : form === 'Cliente' ? (
          <>
            {field('name', 'Razón social o nombre', 'text', {
              defaultValue: editingClient?.name,
            })}
            <label htmlFor="client-document">
              RUC o DNI
              <Input
                id="client-document"
                name="doc"
                type="text"
                required
                pattern="[0-9]{8}|[0-9]{11}"
                value={target ? editingClient?.doc || '' : clientRuc}
                readOnly={!!target}
                onChange={(event) => setClientRuc(event.currentTarget.value.replace(/\D/g, '').slice(0, 11))}
                inputMode="numeric"
                autoComplete="off"
              />
            </label>
            {!target && validRuc(clientRuc) && (
              <div className="client-ruc-lookup">
                <Button type="button" variant="outline" size="sm" onClick={lookupClientRuc} disabled={rucBusy}>
                  {rucBusy ? 'Consultando…' : 'Completar con ApiFact'}
                </Button>
                <span>Consulta del padrón RUC. Puedes editar los datos o ingresarlos manualmente.</span>
                {rucLookup && <output aria-live="polite">{rucLookup}</output>}
              </div>
            )}
            {field('contact', 'Contacto', 'text', {
              defaultValue: editingClient?.contact,
              required: false,
            })}
            {field('phone', 'Celular / WhatsApp', 'tel', {
              defaultValue: editingClient?.phone,
              required: false,
              inputMode: 'tel',
              autoComplete: 'tel',
              maxLength: 30,
              placeholder: '987 654 321',
            })}
            {field('address', 'Dirección fiscal / entrega', 'text', {
              defaultValue: editingClient?.address,
              required: false,
            })}
            <UbigeoPicker key={editingClient?.ubigeo ?? 'nuevo'} defaultValue={editingClient?.ubigeo ?? ''} />
            {field('email', 'Correo electrónico', 'email', {
              defaultValue: editingClient?.email,
              required: false,
            })}
            {field('credit', 'Límite de crédito (S/)', 'number', {
              min: '0',
              step: '0.01',
              defaultValue: editingClient?.credit ?? '0',
            })}
          </>
        ) : form === 'Botella' ? (
          <>
            {field('code', 'Código único')}
            <label>
              Gas
              <select name="gas">
                <option>Oxígeno</option>
                <option>Argón</option>
                <option>Nitrógeno</option>
                <option>Dióxido de carbono</option>
                <option>Acetileno</option>
              </select>
            </label>
            {field('capacity', 'Capacidad (ej. 10 m³)')}
            {field('grossWeight', 'Peso lleno en kg (opcional, para guías)', 'number', { required: false, min: '0.1', step: '0.1' })}
            <label>
              Estado inicial
              <select name="state">
                <option>Vacía</option>
                <option>Disponible</option>
              </select>
            </label>
            {field('serial', 'Número de serie', 'text', {
              required: false,
            })}
            {field('brand', 'Marca / fabricante', 'text', {
              required: false,
            })}
            <label>
              Propietario
              <select name="owner">
                <option>Empresa</option>
                <option>Cliente</option>
                <option>Tercero</option>
              </select>
            </label>
            {field('lastTest', 'Última prueba hidrostática (opcional)', 'date', { required: false })}
            {field('date', 'Próxima prueba hidrostática', 'date')}
          </>
        ) : (
          <>
            <div className="client-pick">
              <label>
                Cliente
                <select name="client" required value={client} onChange={(e) => setClient(e.target.value)}>
                  {!clients.length && <option value="">Registra el primer cliente</option>}
                  {clients.map((c) => (
                    <option key={c.doc} value={c.doc}>
                      {c.name} · {c.doc}
                    </option>
                  ))}
                </select>
              </label>
              {can('Cliente') && (
                <QuickClient command={command} saving={saving} clients={clients} onCreated={(doc, name, isNew) => { setClient(doc); N(`Cliente ${name} ${isNew ? 'registrado y seleccionado' : 'seleccionado'}.`); }} />
              )}
            </div>
            {form === 'Alquiler' ? (
              <>
                <fieldset className="bottle-picker" ref={picker}>
                  <legend>Botellas disponibles</legend>
                  {available.length > 0 && (
                    <div className="bottle-picker__scan">
                      <ScanButton
                        label="Escanear botella"
                        onCode={(code) => {
                          const input = picker.current?.querySelector<HTMLInputElement>(`input[name="bottle"][value="${CSS.escape(code)}"]`);
                          if (!input) {
                            N(`${code} no está disponible para alquiler.`);
                            return;
                          }
                          if (!input.checked) input.closest('label')?.querySelector<HTMLElement>('[role="checkbox"]')?.click();
                          N(`${code} seleccionada.`);
                        }}
                      />
                    </div>
                  )}
                  {available.length ? (
                    available.map((b) => (
                      <label key={b.id}>
                        <Checkbox name="bottle" value={b.id} />
                        {b.id} · {b.gas} · {b.capacity}
                      </label>
                    ))
                  ) : (
                    <p>
                      No hay botellas disponibles. Registra una botella
                      o completa su recarga.
                    </p>
                  )}
                </fieldset>
    
                {field('date', 'Devolución prevista', 'date', {
                  min: limaDate(),
                })}
                {field('start', 'Fecha de entrega', 'date', {
                  defaultValue: limaDate(),
                })}
                {field(
                  'rate',
                  'Tarifa por botella sin IGV (S/)',
                  'number',
                  {
                    min: '0.01',
                    step: '0.01',
                  },
                )}
                <label>
                  Periodicidad
                  <select name="period">
                    <option>día</option>
                    <option>semana</option>
                    <option>mes</option>
                  </select>
                </label>
                {field('address', 'Dirección de entrega', 'text', { list: addressListId })}
                <AddressSuggestions state={state} />
                {field('conditions', 'Condiciones del alquiler')}
              </>
            ) : (
              <>
                <BillingEditor
                  products={ops.products}
                  tax={ops.company.tax}
                  quote={form === 'Cotización'}
                />
                {form !== 'Cotización' && warehousePick}
              </>
            )}
          </>
        )}
        <div className="form-actions">
          <Button
            type="button"
            variant="outline"
            onClick={() => Form('')}
          >
            Cancelar
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar ' + form.toLowerCase()}
          </Button>
        </div>
      </form>
    </section>
  );
}
