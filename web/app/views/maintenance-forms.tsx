'use client';
import { useRef } from 'react';
import type { MouseEvent } from 'react';
import { ScanButton } from '../scan-button';
import { Button } from '@/components/ui/button';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import {
  checklists,
  checkResults,
  maxPermanentExpansion,
  rejectDispositions,
  serviceableStates,
  workTypes,
} from '@/lib/maintenance';
import type { WorkType } from '@/lib/maintenance';
import { today, Field, Pick } from './shared';
import type { ViewContext } from './shared';

export function MaintenanceOrderFields({ bottles, notice }: { bottles: ViewContext['bottles']; notice: ViewContext['notice'] }) {
  const scanArea = useRef<HTMLDivElement>(null);
  const selectScanned = (code: string) => {
    const select = scanArea.current?.closest('form')?.querySelector<HTMLSelectElement>('select[name="bottle"]');
    if (!select || ![...select.options].some((o) => o.value === code)) {
      notice(`${code} no está disponible para trabajo técnico.`);
      return;
    }
    select.value = code;
    notice(`${code} seleccionada.`);
  };
  return (
    <>
      <div className="form-scan" ref={scanArea}>
        <ScanButton label="Escanear botella" onCode={selectScanned} />
      </div>
      <Pick
        name="bottle"
        label="Botella"
        values={bottles
          .filter((x) => serviceableStates.includes(x.state))
          .map((x) => [x.id, `${x.id} · ${x.state}${x.date < today ? ' · prueba vencida' : ''}`])}
      />
      <Pick name="type" label="Trabajo" values={[...workTypes]} />
      <Field name="technician" label="Técnico responsable" />
      <Field name="date" label="Fecha programada" type="date" defaultValue={today} />
      <p className="info-note">
        Las botellas dañadas solo admiten reparación o inspección. No se puede programar una recarga si la prueba
        hidrostática está vencida.
      </p>
    </>
  );
}

const markAllConforming = (event: MouseEvent<HTMLButtonElement>) => {
  event.currentTarget.form
    ?.querySelectorAll<HTMLInputElement>('.technical-checklist input[value="Conforme"]')
    .forEach((input) => {
      input.checked = true;
    });
};

type ResultContext = { [K in 'ops' | 'bottles' | 'result' | 'setResult' | 'target']: ViewContext[K] };

export function TechnicalResultFields(ctx: ResultContext) {
  const { ops, bottles, result, setResult, target } = ctx;
  const order = ops.orders.find((o) => o.id === target);
  if (!order) return <p className="info-note">La orden seleccionada ya no está disponible.</p>;
  const type = order.type as WorkType;
  const bottle = bottles.find((b) => b.id === order.bottle);
  const hydrostatic = type === 'Prueba hidrostática';
  return (
    <>
      <p className="info-note technical-order-summary">
        <strong>{type}</strong> · Botella {order.bottle}
        {bottle ? ` · ${bottle.gas} ${bottle.capacity}` : ''} · Orden programada el {order.date}
        {bottle?.date ? ` · Prueba hidrostática vigente hasta ${bottle.date}` : ''}
      </p>
      <fieldset className="technical-checklist">
        <legend>Lista de verificación</legend>
        {(checklists[type] ?? []).map((item, i) => (
          <div key={item} className="technical-check" role="radiogroup" aria-label={item}>
            <span>{item}</span>
            <div>
              {checkResults.map((value) => (
                <label key={value} className={'check-option check-option--' + (value === 'No conforme' ? 'fail' : value === 'Conforme' ? 'pass' : 'na')}>
                  <input type="radio" name={'check-' + i} value={value} required />
                  {value}
                </label>
              ))}
            </div>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" onClick={markAllConforming}>
          Marcar todo conforme
        </Button>
      </fieldset>
      <label htmlFor="technical-result">
        Resultado
        <NativeSelect
          id="technical-result"
          name="result"
          required
          value={result}
          onChange={(e) => setResult(e.target.value)}
        >
          <NativeSelectOption value="" disabled>
            Seleccionar
          </NativeSelectOption>
          <NativeSelectOption value="Aprobado">Aprobado</NativeSelectOption>
          <NativeSelectOption value="Rechazado">Rechazado</NativeSelectOption>
        </NativeSelect>
      </label>
      <Field name="date" label="Fecha del trabajo" type="date" defaultValue={today} />
      {result === 'Rechazado' && (
        <Pick name="disposition" label="Destino de la botella" values={[...rejectDispositions]} />
      )}
      {hydrostatic && (
        <>
          <Field name="testPressure" label="Presión de prueba (bar)" type="number" min="0.01" step="0.01" />
          <Field
            name="permanentExpansion"
            label={`Expansión permanente (% de la total, máx. ${maxPermanentExpansion} %)`}
            type="number"
            min="0"
            max="100"
            step="0.01"
          />
          {result === 'Aprobado' && <Field name="nextDate" label="Próxima prueba hidrostática" type="date" />}
        </>
      )}
      <Field name="nextInspection" label="Próxima inspección periódica (opcional)" type="date" min={today} required={false} />
      <Field name="cost" label="Costo del trabajo (S/)" type="number" min="0" step="0.01" defaultValue={0} />
      <Field name="notes" label="Trabajo realizado / observaciones" />
      {result === 'Aprobado' && type === 'Recarga' && (
        <>
          <Pick
            name="gasProduct"
            label="Gas utilizado"
            values={ops.products
              .filter((p) => p.kind === 'Gas' && p.gas === bottle?.gas)
              .map((p) => [p.id, p.name + ' · ' + p.stock + ' ' + p.unit])}
          />
          <Field name="gasQuantity" label="Cantidad consumida" type="number" min="0.001" step="0.001" />
          <Field name="lot" label="Lote de gas" />
        </>
      )}
      <p className="info-note">
        Un punto no conforme exige rechazar el trabajo. La aprobación deja el envase vacío, salvo la recarga, que lo
        habilita para alquiler. Solo la prueba hidrostática aprobada cambia su fecha de vencimiento; una botella
        retirada de servicio no puede volver a operar.
      </p>
    </>
  );
}
