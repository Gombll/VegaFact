'use client';
import { Button } from '@/components/ui/button';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { balance } from '@/lib/operations';
import { money, today, Field, Pick } from './shared';
import type { ViewContext } from './shared';

export function RecordForm(ctx: ViewContext) {
  const { ops, bottles, rentals, sales, saving, result, setResult, form, setForm, target, submit, product, user } = ctx;
  return (
    <section className="panel form-panel">
      <div className="section-heading">
        <div>
          <h2>
            {target ? 'Actualizar' : 'Registrar'} {form.toLowerCase()}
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
            <p className="info-note">
              Las existencias se modifican mediante movimientos de inventario.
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
            <Field name="address" label="Dirección de entrega" />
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
        {form === 'Mantenimiento' && (
          <>
            <Pick
              name="bottle"
              label="Botella en almacén"
              values={bottles
                .filter((x) =>
                  [
                    'Disponible',
                    'En mantenimiento',
                    'En inspección',
                    'En recarga',
                    'Vacía',
                  ].includes(x.state),
                )
                .map((x) => [x.id, `${x.id} · ${x.state}`])}
            />
            <Pick
              name="type"
              label="Trabajo"
              values={[
                'Inspección visual',
                'Prueba hidrostática',
                'Prueba de válvulas',
                'Prueba de fugas',
                'Reparación',
                'Recarga',
              ]}
            />
            <Field name="technician" label="Técnico responsable" />
            <Field
              name="date"
              label="Fecha programada"
              type="date"
              defaultValue={today}
            />
          </>
        )}
        {form === 'Resultado técnico' && (
          <>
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
                <NativeSelectOption value="Aprobado">
                  Aprobado
                </NativeSelectOption>
                <NativeSelectOption value="Rechazado">
                  Rechazado
                </NativeSelectOption>
              </NativeSelect>
            </label>
            <Field
              name="date"
              label="Fecha del trabajo"
              type="date"
              defaultValue={today}
            />
            <Field name="nextDate" label="Próxima inspección" type="date" />
            <Field
              name="cost"
              label="Costo del trabajo (S/)"
              type="number"
              min="0"
              step="0.01"
              defaultValue={0}
            />
            <Field name="notes" label="Trabajo realizado / observaciones" />
            {result === 'Aprobado' &&
              ops.orders.find((o) => o.id === target)?.type === 'Recarga' && (
                <>
                  <Pick
                    name="gasProduct"
                    label="Gas utilizado"
                    values={ops.products
                      .filter(
                        (p) =>
                          p.kind === 'Gas' &&
                          p.gas ===
                            bottles.find(
                              (b) =>
                                b.id ===
                                ops.orders.find((o) => o.id === target)
                                  ?.bottle,
                            )?.gas,
                      )
                      .map((p) => [
                        p.id,
                        p.name + ' · ' + p.stock + ' ' + p.unit,
                      ])}
                  />
                  <Field
                    name="gasQuantity"
                    label="Cantidad consumida"
                    type="number"
                    min="0.001"
                    step="0.001"
                  />
                  <Field name="lot" label="Lote de gas" />
                </>
              )}
            <p className="info-note">
              Una inspección aprobada deja el envase vacío; la recarga
              aprobada lo habilita para alquiler.
            </p>
          </>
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
