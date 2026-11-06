'use client';
import { Button } from '@/components/ui/button';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { balance } from '@/lib/operations';
import { money, today, Field, Pick } from './shared';
import type { ViewContext } from './shared';
import { MaintenanceOrderFields, TechnicalResultFields } from './maintenance-forms';
import { AddressSuggestions, addressListId } from '../address-suggestions';

export function RecordForm(ctx: ViewContext) {
  const { ops, bottles, rentals, sales, saving, result, setResult, form, setForm, target, submit, product, user, notice } = ctx;
  return (
    <section className="panel form-panel">
      <div className="section-heading">
        <div>
          <h2>
            {target && form !== 'Resultado técnico' ? 'Actualizar' : 'Registrar'} {form.toLowerCase()}
          </h2>
          <p>Los cambios se validan y guardan en el servidor.</p>
        </div>
      </div>
      <form className="record-form" onSubmit={submit}>
        {form === 'Producto' && (
          <>
            <Field name="code" label="Código" defaultValue={product?.id} />
            <Field
              name="name"
              label="Producto o servicio"
              defaultValue={product?.name}
            />
            <Pick
              name="kind"
              label="Tipo"
              values={['Gas', 'Accesorio', 'Servicio']}
              defaultValue={product?.kind}
            />
            <label>
              Gas permitido (solo productos de gas)
              <NativeSelect name="gas" defaultValue={product?.gas ?? ''}>
                <NativeSelectOption value="">
                  No corresponde / seleccionar
                </NativeSelectOption>
                {[
                  'Oxígeno',
                  'Argón',
                  'Nitrógeno',
                  'Dióxido de carbono',
                  'Acetileno',
                ].map((gas) => (
                  <NativeSelectOption key={gas} value={gas}>
                    {gas}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </label>
            <Pick
              name="unit"
              label="Unidad"
              values={[
                'm³',
                'kg',
                'unidad',
                'día',
                'semana',
                'mes',
                'servicio',
              ]}
              defaultValue={product?.unit}
            />
            <Field
              name="price"
              label="Precio referencial (S/)"
              type="number"
              min="0"
              step="0.01"
              defaultValue={product?.price}
            />
            <Field
              name="minimum"
              label="Stock mínimo"
              type="number"
              min="0"
              step="0.001"
              defaultValue={product?.minimum ?? 0}
            />
            <Field
              name="unitWeight"
              label="Peso por unidad en kg (opcional, para guías)"
              type="number"
              min="0.001"
              step="0.001"
              required={false}
              defaultValue={product?.unitWeight ?? ''}
            />
            <label htmlFor="product-tax-category">
              Tratamiento del IGV (comprobante electrónico)
              <NativeSelect id="product-tax-category" name="taxCategory" defaultValue={product?.taxCategory ?? '10'}>
                <NativeSelectOption value="10">Gravado (IGV 18 %)</NativeSelectOption>
                <NativeSelectOption value="20">Exonerado</NativeSelectOption>
                <NativeSelectOption value="30">Inafecto</NativeSelectOption>
              </NativeSelect>
            </label>
            <p className="info-note">
              Las existencias se modifican mediante movimientos de inventario. Confirma el tratamiento del IGV con tu contador.
            </p>
          </>
        )}
        {form === 'Movimiento' && (
          <>
            <Pick
              name="product"
              label="Producto"
              values={ops.products
                .filter((x) => x.kind !== 'Servicio')
                .map((x) => [x.id, `${x.name} · ${x.stock} ${x.unit}`])}
            />
            <Pick
              name="type"
              label="Movimiento"
              values={[
                'Entrada',
                'Salida',
                'Ajuste positivo',
                'Ajuste negativo',
              ]}
            />
            <Field
              name="quantity"
              label="Cantidad"
              type="number"
              min="0.001"
              step="0.001"
            />
            <Field
              name="date"
              label="Fecha"
              type="date"
              defaultValue={today}
            />
            <Field
              name="reference"
              label="Documento o motivo del movimiento"
            />
          </>
        )}
        {form === 'Pago' && (
          <>
            <Pick
              name="sale"
              label="Comprobante pendiente"
              defaultValue={target}
              values={sales
                .filter((x) => balance(x, ops.payments) > 0)
                .map((x) => [
                  x.id,
                  `${x.id} · ${x.client} · saldo ${money(balance(x, ops.payments))}`,
                ])}
            />
            <Field
              name="amount"
              label="Importe a cobrar (S/)"
              type="number"
              min="0.01"
              step="0.01"
            />
            <Pick
              name="method"
              label="Medio de pago"
              values={['Efectivo', 'Transferencia', 'Tarjeta', 'Yape / Plin']}
            />
            <Field
              name="date"
              label="Fecha de pago"
              type="date"
              defaultValue={today}
            />
            <Field
              name="reference"
              label="Referencia de pago"
              required={false}
            />
          </>
        )}
        {form === 'Garantía' && (
          <>
            <Pick
              name="method"
              label="Medio de recepción y devolución"
              values={[
                'Efectivo',
                'Transferencia',
                'Tarjeta',
                'Yape / Plin',
              ].map((m) => [m, m])}
            />
            <Pick
              name="rental"
              label="Alquiler"
              values={rentals
                .filter((x) => x.state !== 'Devuelto')
                .map((x) => [x.id, `${x.id} · ${x.client}`])}
            />
            <Field
              name="amount"
              label="Garantía recibida (S/)"
              type="number"
              min="0.01"
              step="0.01"
            />
            <Field
              name="date"
              label="Fecha"
              type="date"
              defaultValue={today}
            />
          </>
        )}
        {['Devolver garantía', 'Aplicar garantía'].includes(form) && (
          <>
            <p className="info-note">
              {ops.guarantees.find((g) => g.id === target)?.client} · Saldo
              disponible:{' '}
              {money(
                ops.guarantees.find((g) => g.id === target)?.remaining ?? 0,
              )}
              . La operación se registrará hoy y conservará el historial.
            </p>
            <Field
              name="amount"
              label={
                form === 'Aplicar garantía'
                  ? 'Importe a aplicar (S/)'
                  : 'Importe devuelto (S/)'
              }
              type="number"
              min="0.01"
              step="0.01"
              max={
                ops.guarantees.find((g) => g.id === target)?.remaining ?? 0
              }
            />
            {form === 'Aplicar garantía' ? (
              <Pick
                name="sale"
                label="Deuda del mismo cliente"
                values={sales
                  .filter(
                    (s) =>
                      s.clientId ===
                        ops.guarantees.find((g) => g.id === target)
                          ?.clientId && balance(s, ops.payments) > 0,
                  )
                  .map((s) => [
                    s.id,
                    `${s.id} · ${s.concept} · Pendiente ${money(balance(s, ops.payments))}`,
                  ])}
              />
            ) : (
              <Pick
                name="method"
                label="Medio utilizado para devolver"
                values={[
                  'Efectivo',
                  'Transferencia',
                  'Tarjeta',
                  'Yape / Plin',
                ]}
              />
            )}
            <Field
              name="note"
              label="Motivo / referencia"
              required={false}
              maxLength={1000}
            />
            <p className="info-note">
              {form === 'Aplicar garantía'
                ? 'Se registra un pago con la garantía; no entra efectivo nuevo a Caja. Si se anula esa venta, el importe aplicado quedará pendiente de reembolso, sin restituirse automáticamente a la garantía.'
                : 'Registra dinero ya devuelto. Si eliges Efectivo, Caja registrará automáticamente la salida y deberá tener saldo suficiente.'}
            </p>
          </>
        )}
        {form === 'Entrega' && (
          <>
            <Pick
              name="rental"
              label="Alquiler"
              values={rentals
                .filter((x) => x.state !== 'Devuelto')
                .map((x) => [x.id, `${x.id} · ${x.bottle}`])}
            />
            <Field name="address" label="Dirección de entrega" list={addressListId} />
            <AddressSuggestions state={{ clients: ctx.clients, clientAddresses: ctx.clientAddresses }} />
            <Field name="responsible" label="Responsable" />
            <Field
              name="date"
              label="Fecha prevista"
              type="date"
              defaultValue={today}
            />
            <Pick
              name="condition"
              label="Estado físico de salida"
              values={['Buen estado', 'Observaciones menores']}
            />
          </>
        )}
        {form === 'Devolución' && (
          <>
            <Field
              name="date"
              label="Fecha real de devolución"
              type="date"
              defaultValue={today}
            />
            <Field name="responsible" label="Recibido por" />
            <Pick
              name="condition"
              label="Estado físico"
              values={['Buen estado', 'Con daños']}
            />
            <Field
              name="residual"
              label="Gas residual (% estimado)"
              type="number"
              min="0"
              max="100"
              defaultValue={0}
            />
            <Field
              name="penalty"
              label="Penalidad acordada (S/)"
              type="number"
              min="0"
              step="0.01"
              defaultValue={0}
            />
            <Field name="notes" label="Observaciones de recepción" />
          </>
        )}
        {form === 'Mantenimiento' && <MaintenanceOrderFields bottles={bottles} notice={notice} />}
        {form === 'Resultado técnico' && (
          <TechnicalResultFields ops={ops} bottles={bottles} result={result} setResult={setResult} target={target} />
        )}
        {form === 'Usuario' && (
          <>
            <Field name="name" label="Nombre" defaultValue={user?.name} />
            <Field
              name="email"
              label="Correo"
              type="email"
              defaultValue={user?.email}
            />
            <Pick
              name="role"
              label="Rol"
              defaultValue={user?.role}
              values={[
                'Administrador',
                'Vendedor',
                'Almacenero',
                'Técnico',
                'Contador',
              ]}
            />
            <p className="info-note">
              {process.env.NEXT_PUBLIC_VEGA_LOCAL === '1' ? 'Después de crear el usuario, asigna su contraseña desde Mi acceso. Utilizará este correo para entrar.' : 'El correo debe coincidir con la cuenta ChatGPT del usuario. El acceso al sitio debe autorizarse también en su configuración de acceso.'}
            </p>
          </>
        )}
        {form === 'Empresa' && (
          <>
            <Field
              name="name"
              label="Razón social"
              defaultValue={ops.company.name}
            />
            <Field
              name="ruc"
              label="RUC"
              pattern="[0-9]{11}"
              defaultValue={ops.company.ruc}
            />
            <Field
              name="address"
              label="Dirección fiscal"
              defaultValue={ops.company.address}
            />
            <Field
              name="warehouse"
              label="Almacén principal"
              defaultValue={ops.company.warehouse}
            />
            <Field
              name="series"
              label="Serie de referencia"
              pattern="[A-Za-z][0-9]{3}"
              defaultValue={ops.company.series}
            />
            <Field
              name="tax"
              label="Impuesto de referencia (%)"
              type="number"
              min="0"
              max="100"
              step="0.01"
              defaultValue={ops.company.tax}
            />
            <label className="wide-field">
              Condiciones generales del contrato de alquiler
              <textarea name="contractTerms" maxLength={4000} rows={5} defaultValue={ops.company.contract_terms ?? ''} placeholder="Responsabilidad por daños o pérdida, uso permitido, plazos de devolución, penalidades…" />
            </label>
            <p className="info-note">Se imprimen en cada contrato de alquiler, después de las condiciones propias del alquiler. Revísalas con tu asesor legal.</p>
            <h3 className="form-section">Documentos impresos</h3>
            <label>
              Color de marca
              <span className="color-field">
                <input type="color" name="brandColor" defaultValue={ops.company.brand_color ?? '#1f3a5f'} aria-describedby="brand-color-note" />
              </span>
            </label>
            <Field name="quoteValidityDays" label="Validez de la cotización (días)" type="number" min="1" max={365} step="1" defaultValue={ops.company.quote_validity_days ?? 15} />
            <Field name="phone" label="Teléfono" type="tel" maxLength={60} required={false} defaultValue={ops.company.phone ?? ''} />
            <Field name="documentEmail" label="Correo de contacto" type="email" maxLength={254} required={false} defaultValue={ops.company.email ?? ''} />
            <Field name="website" label="Página web" maxLength={200} required={false} defaultValue={ops.company.website ?? ''} />
            <label className="wide-field">
              Cuentas bancarias para pago
              <textarea name="bankAccounts" maxLength={600} rows={3} defaultValue={ops.company.bank_accounts ?? ''} placeholder={'BCP Soles 191-1234567-0-12 · CCI 002-191-001234567012-55\nBBVA Soles 0011-0123-0100012345'} />
            </label>
            <label className="wide-field">
              Condiciones de la cotización
              <textarea name="quoteTerms" maxLength={1000} rows={3} defaultValue={ops.company.quote_terms ?? ''} placeholder="Precios incluyen IGV. Entrega en 24 horas en Lima Metropolitana. Pago al contado o crédito aprobado…" />
            </label>
            <label className="wide-field">
              Nota libre en los documentos
              <textarea name="documentNote" maxLength={500} rows={2} defaultValue={ops.company.document_note ?? ''} placeholder="Gracias por su preferencia. Horario de atención: lunes a sábado de 8:00 a 18:00." />
            </label>
            <p className="info-note" id="brand-color-note">El color se usa en la franja superior, títulos y tablas. Si es muy claro, el texto se oscurece solo para que se lea bien. Las cuentas se imprimen en facturas, boletas, cotizaciones, ventas, contratos y estados de cuenta; la nota, en los documentos que se entregan al cliente.</p>
          </>
        )}
        <div className="form-actions">
          <Button type="button" variant="outline" onClick={() => setForm('')}>
            Cancelar
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar'}
          </Button>
        </div>
      </form>
    </section>
  );
}
