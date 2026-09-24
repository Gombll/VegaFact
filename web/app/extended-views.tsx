'use client';
import { useState } from 'react';
import { DocumentActions } from './document-actions';
import type { SavedDocument } from './document-actions';
import type { Command } from './use-vega-state';
import type { ReactNode, SyntheticEvent } from 'react';
import { Plus, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  NativeSelect,
  NativeSelectOption,
} from '@/components/ui/native-select';
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from '@/components/ui/table';
import { balance, safeCsv } from '@/lib/operations';
import type {
  Operations,
  Bottle,
  Client,
  Rental,
  Sale,
} from '@/lib/operations';
type Props = {
  actions: string[];
  page: string;
  query: string;
  ops: Operations;
  bottles: Bottle[];
  clients: Client[];
  rentals: Rental[];
  sales: Sale[];
  notice: (text: string) => void;
  command: Command;
  saving: boolean;
  documents: SavedDocument[];
  reload: () => Promise<void>;
};
const money = (n: number) =>
  new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(
    n,
  );
const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());
function Rows({ heads, rows }: { heads: string[]; rows: ReactNode[][] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {heads.map((h) => (
            <TableHead key={h}>{h}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.length ? (
          rows.map((r, i) => (
            <TableRow key={i}>
              {r.map((c, j) => (
                <TableCell key={j}>{c}</TableCell>
              ))}
            </TableRow>
          ))
        ) : (
          <TableRow>
            <TableCell colSpan={heads.length}>
              <div className="empty">No hay registros en esta vista.</div>
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}
function Field({
  label,
  name,
  type = 'text',
  defaultValue,
  required = true,
  ...rest
}: {
  label: string;
  name: string;
  type?: string;
  defaultValue?: string | number;
  required?: boolean;
  min?: string;
  step?: string;
  max?: string | number;
  maxLength?: number;
  pattern?: string;
}) {
  return (
    <label>
      {label}
      <Input
        name={name}
        type={type}
        defaultValue={defaultValue}
        required={required}
        {...rest}
      />
    </label>
  );
}
function Pick({
  label,
  name,
  values,
  defaultValue,
}: {
  label: string;
  name: string;
  values: (string | [string, string])[];
  defaultValue?: string;
}) {
  return (
    <label>
      {label}
      <NativeSelect name={name} required defaultValue={defaultValue ?? ''}>
        <NativeSelectOption value="" disabled>
          Seleccionar
        </NativeSelectOption>
        {values.map((v) => {
          const [id, text] = Array.isArray(v) ? v : [v, v];
          return (
            <NativeSelectOption key={id} value={id}>
              {text}
            </NativeSelectOption>
          );
        })}
      </NativeSelect>
    </label>
  );
}
function DownloadRows({
  rows,
  label = 'Exportar CSV',
}: {
  rows: Record<string, unknown>[];
  label?: string;
}) {
  return (
    <Button
      variant="outline"
      disabled={!rows.length}
      onClick={() => {
        const url = URL.createObjectURL(
          new Blob([safeCsv(rows)], { type: 'text/csv;charset=utf-8' }),
        );
        const a = document.createElement('a');
        a.href = url;
        a.download = 'vegafact-registros.csv';
        a.click();
        URL.revokeObjectURL(url);
      }}
    >
      <Download size={16} />
      {label}
    </Button>
  );
}
export function ExtendedViews(p: Props) {
  const {
    page,
    query,
    ops,
    bottles,
    clients,
    rentals,
    sales,
    notice,
    command,
    saving,
    documents,
    reload,
  } = p;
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
  if (form)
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
  if (page === 'Inventario')
    return (
      <Tabs defaultValue="productos">
        <TabsList>
          <TabsTrigger value="productos">Productos y servicios</TabsTrigger>
          <TabsTrigger value="movimientos">Movimientos / Kardex</TabsTrigger>
          <TabsTrigger value="almacen">Almacén</TabsTrigger>
        </TabsList>
        <TabsContent value="productos">
          <section className="panel">
            <div className="section-heading">
              <div>
                <h2>Productos y servicios</h2>
                <p>Existencias de gas separadas de los envases</p>
              </div>
              <div className="heading-actions">
                <DownloadRows rows={filtered(ops.products)} />
                <Button
                  disabled={saving || !can('Producto')}
                  onClick={() => open('Producto')}
                >
                  <Plus size={16} />
                  Nuevo producto
                </Button>
              </div>
            </div>
            <Rows
              heads={[
                'Código',
                'Producto',
                'Tipo / unidad',
                'Stock',
                'Precio',
                '',
              ]}
              rows={filtered(ops.products).map((x) => [
                x.id,
                x.name,
                `${x.kind} · ${x.unit}`,
                x.kind === 'Servicio' ? (
                  'No aplica'
                ) : (
                  <span
                    key="cell-21011"
                    className={x.stock < x.minimum ? 'low-stock' : ''}
                  >
                    {x.stock} {x.unit}
                    {x.stock < x.minimum ? ' · Bajo mínimo' : ''}
                  </span>
                ),
                money(x.price),
                <Button
                  key="cell-21269"
                  variant="ghost"
                  disabled={saving || !can('Producto')}
                  onClick={() => open('Producto', x.id)}
                >
                  Editar
                </Button>,
              ])}
            />
          </section>
        </TabsContent>
        <TabsContent value="movimientos">
          <section className="panel">
            <div className="section-heading">
              <h2>Entradas, salidas y ajustes</h2>
              <div className="heading-actions">
                <DownloadRows rows={filtered(ops.movements)} />
                <Button
                  disabled={saving || !can('Movimiento')}
                  onClick={() => open('Movimiento')}
                >
                  <Plus size={16} />
                  Registrar movimiento
                </Button>
              </div>
            </div>
            <Rows
              heads={[
                'Fecha',
                'Producto',
                'Tipo',
                'Cantidad',
                'Saldo',
                'Referencia',
              ]}
              rows={filtered(ops.movements).map((x) => [
                x.date,
                x.item,
                x.type,
                x.quantity,
                x.balance,
                x.reference,
              ])}
            />
          </section>
        </TabsContent>
        <TabsContent value="almacen">
          <section className="panel simple-panel">
            <h2>{ops.company.warehouse}</h2>
            <p>
              {
                bottles.filter(
                  (x) =>
                    x.location === 'Almacén principal' ||
                    x.location === ops.company.warehouse,
                ).length
              }{' '}
              envases localizados en almacén. Las cantidades de gas se consultan
              por producto.
            </p>
            <Rows
              heads={['Botella', 'Estado', 'Capacidad']}
              rows={bottles
                .filter(
                  (x) =>
                    x.location === 'Almacén principal' ||
                    x.location === ops.company.warehouse,
                )
                .map((x) => [x.id, x.state, x.capacity])}
            />
          </section>
        </TabsContent>
      </Tabs>
    );
  if (page === 'Cobros')
    return (
      <Tabs defaultValue="pendientes">
        <TabsList>
          <TabsTrigger value="pendientes">Cuentas por cobrar</TabsTrigger>
          <TabsTrigger value="pagos">Pagos / caja</TabsTrigger>
          <TabsTrigger value="garantias">Garantías</TabsTrigger>
        </TabsList>
        <TabsContent value="pendientes">
          <section className="panel">
            <div className="section-heading">
              <h2>Saldo por comprobante</h2>
              <Button
                disabled={saving || !can('Pago')}
                onClick={() => open('Pago')}
              >
                <Plus size={16} />
                Registrar pago
              </Button>
            </div>
            <Rows
              heads={['Comprobante', 'Cliente', 'Total', 'Pagado', 'Saldo', '']}
              rows={filtered(sales)
                .filter((x) => x.state !== 'Anulado')
                .map((x) => [
                  x.id,
                  x.client,
                  money(x.total),
                  money(x.total - balance(x, ops.payments)),
                  money(balance(x, ops.payments)),
                  balance(x, ops.payments) > 0 ? (
                    <Button
                      key="cell-24732"
                      variant="outline"
                      disabled={saving || !can('Pago')}
                      onClick={() => open('Pago', x.id)}
                    >
                      Cobrar
                    </Button>
                  ) : (
                    'Pagado'
                  ),
                ])}
            />
          </section>
        </TabsContent>
        <TabsContent value="pagos">
          <section className="panel">
            <div className="section-heading">
              <div>
                <h2>Pagos registrados</h2>
                <p>
                  Total cobrado:{' '}
                  {money(ops.payments.reduce((s, p) => s + p.amount, 0))}
                </p>
              </div>
              <DownloadRows rows={filtered(ops.payments)} />
            </div>
            <Rows
              heads={[
                'Fecha',
                'Comprobante',
                'Cliente',
                'Medio',
                'Importe',
                'Referencia',
                'Constancia PDF',
              ]}
              rows={filtered(ops.payments).map((x) => [
                x.date,
                x.sale,
                x.client,
                x.method,
                money(x.amount),
                x.reference,
                <DocumentActions
                  key="cell-26037"
                  kind="payment"
                  sourceId={x.id}
                  documents={documents}
                  onSaved={reload}
                  onError={notice}
                />,
              ])}
            />
          </section>
        </TabsContent>
        <TabsContent value="garantias">
          <section className="panel">
            <div className="section-heading">
              <h2>Garantías recibidas</h2>
              <Button
                disabled={saving || !can('Garantía')}
                onClick={() => open('Garantía')}
              >
                <Plus size={16} />
                Registrar garantía
              </Button>
            </div>
            <Rows
              heads={[
                'Contrato',
                'Cliente',
                'Recibido',
                'Disponible',
                'Medio',
                'Estado',
                '',
              ]}
              rows={filtered(ops.guarantees).map((x) => [
                x.rental,
                x.client,
                money(x.amount),
                money(x.remaining ?? 0),
                x.method || 'Sin registrar',
                x.state,
                x.state === 'Retenida' ? (
                  <div key={x.id} className="row-actions">
                    <Button
                      key="cell-27065"
                      variant="outline"
                      disabled={
                        saving ||
                        !can('Devolver garantía') ||
                        rentals.find((r) => r.id === x.rental)?.state !==
                          'Devuelto'
                      }
                      onClick={() => open('Devolver garantía', x.id)}
                    >
                      Devolver importe
                    </Button>
                    <Button
                      variant="outline"
                      disabled={
                        saving ||
                        !can('Aplicar garantía') ||
                        rentals.find((r) => r.id === x.rental)?.state !==
                          'Devuelto'
                      }
                      onClick={() => open('Aplicar garantía', x.id)}
                    >
                      Aplicar a deuda
                    </Button>
                  </div>
                ) : (
                  'Sin saldo disponible'
                ),
              ])}
            />
            <p className="table-footer">
              La garantía puede devolverse después de recibir la botella. No se
              aplica automáticamente a penalidades. Elige cuánto devolver o qué
              deuda pagar. Incluso para garantías antiguas, una devolución en
              efectivo registra la salida de Caja: no dupliques el retiro
              manualmente.
            </p>
          </section>
        </TabsContent>
      </Tabs>
    );
  if (page === 'Devoluciones' || page === 'Entregas')
    return (
      <Tabs defaultValue={page === 'Entregas' ? 'entregas' : 'devoluciones'}>
        <TabsList>
          <TabsTrigger value="entregas">Entregas</TabsTrigger>
          <TabsTrigger value="devoluciones">Devoluciones</TabsTrigger>
          <TabsTrigger value="registro">Recepciones</TabsTrigger>
        </TabsList>
        <TabsContent value="entregas">
          <section className="panel">
            <div className="section-heading">
              <h2>Programación de entregas</h2>
              <Button
                disabled={saving || !can('Entrega')}
                onClick={() => open('Entrega')}
              >
                <Plus size={16} />
                Programar entrega
              </Button>
            </div>
            <Rows
              heads={[
                'Fecha',
                'Botella / cliente',
                'Dirección',
                'Responsable',
                'Estado',
                '',
              ]}
              rows={filtered(
                ops.deliveries.filter((x) => x.state !== 'Devuelto'),
              ).map((x) => [
                x.date,
                <div key="cell-29073">
                  {x.bottle}
                  <small>{x.client}</small>
                </div>,
                x.address,
                x.responsible,
                x.state,
                x.state === 'Programada' ? (
                  <Button
                    key="cell-29320"
                    variant="outline"
                    disabled={saving || !can('Confirmar entrega')}
                    onClick={() => void run('Confirmar entrega', x.id)}
                  >
                    Confirmar entrega
                  </Button>
                ) : (
                  'Confirmada'
                ),
              ])}
            />
          </section>
        </TabsContent>
        <TabsContent value="devoluciones">
          <section className="panel">
            <div className="section-heading">
              <h2>Botellas pendientes de retorno</h2>
            </div>
            <Rows
              heads={[
                'Alquiler',
                'Cliente',
                'Botella',
                'Fecha prevista',
                'Estado',
                '',
              ]}
              rows={filtered(rentals.filter((x) => x.state !== 'Devuelto')).map(
                (x) => [
                  x.id,
                  x.client,
                  x.bottle,
                  x.end,
                  x.state,
                  <Button
                    key="cell-30416"
                    variant="outline"
                    disabled={saving || !can('Devolución')}
                    onClick={() => open('Devolución', x.id)}
                  >
                    Recibir botella
                  </Button>,
                ],
              )}
            />
          </section>
        </TabsContent>
        <TabsContent value="registro">
          <section className="panel">
            <Rows
              heads={[
                'Fecha',
                'Botella',
                'Estado físico',
                'Gas residual',
                'Penalidad',
                'Recibió',
              ]}
              rows={filtered(
                ops.deliveries.filter((x) => x.state === 'Devuelto'),
              ).map((x) => [
                x.date,
                x.bottle,
                x.condition,
                x.residual + '%',
                money(x.penalty),
                x.responsible,
              ])}
            />
          </section>
        </TabsContent>
      </Tabs>
    );
  if (page === 'Mantenimiento')
    return (
      <Tabs defaultValue="pendientes">
        <TabsList>
          <TabsTrigger value="pendientes">Botellas por revisar</TabsTrigger>
          <TabsTrigger value="ordenes">Órdenes técnicas</TabsTrigger>
          <TabsTrigger value="historial">Historial</TabsTrigger>
        </TabsList>
        <TabsContent value="pendientes">
          <section className="panel">
            <div className="section-heading">
              <h2>Inspección, mantenimiento y recarga</h2>
              <Button
                disabled={saving || !can('Mantenimiento')}
                onClick={() => open('Mantenimiento')}
              >
                <Plus size={16} />
                Nueva orden
              </Button>
            </div>
            <Rows
              heads={['Botella', 'Estado', 'Próxima prueba', 'Ubicación']}
              rows={filtered(
                bottles.filter((x) =>
                  [
                    'En mantenimiento',
                    'En inspección',
                    'En recarga',
                    'Vacía',
                    'Dañada',
                  ].includes(x.state),
                ),
              ).map((x) => [x.id, x.state, x.date, x.location])}
            />
          </section>
        </TabsContent>
        <TabsContent value="ordenes">
          <section className="panel">
            <div className="section-heading">
              <h2>Órdenes de trabajo</h2>
              <Button
                disabled={saving || !can('Mantenimiento')}
                onClick={() => open('Mantenimiento')}
              >
                Nueva orden
              </Button>
            </div>
            <Rows
              heads={[
                'Orden',
                'Botella',
                'Trabajo',
                'Técnico / fecha',
                'Estado',
                '',
              ]}
              rows={filtered(ops.orders).map((x) => [
                x.id,
                x.bottle,
                x.type,
                <div key="cell-33533">
                  {x.technician}
                  <small>{x.date}</small>
                </div>,
                x.state,
                x.state === 'Pendiente' ? (
                  <Button
                    key="cell-33723"
                    variant="outline"
                    disabled={saving || !can('Resultado técnico')}
                    onClick={() => open('Resultado técnico', x.id)}
                  >
                    Registrar resultado
                  </Button>
                ) : (
                  x.result
                ),
              ])}
            />
          </section>
        </TabsContent>
        <TabsContent value="historial">
          <section className="panel">
            <Rows
              heads={['Fecha', 'Botella', 'Movimiento', 'Ubicación', 'Detalle']}
              rows={filtered(ops.history).map((x) => [
                x.date,
                x.bottle,
                x.action,
                x.location,
                x.note,
              ])}
            />
          </section>
        </TabsContent>
      </Tabs>
    );
  if (page === 'Configuración')
    return (
      <Tabs defaultValue="empresa">
        <TabsList>
          <TabsTrigger value="empresa">Empresa</TabsTrigger>
          <TabsTrigger value="usuarios">Usuarios y roles</TabsTrigger>
          <TabsTrigger value="integraciones">Integraciones</TabsTrigger>
        </TabsList>
        <TabsContent value="empresa">
          <section className="panel simple-panel">
            <div className="section-heading">
              <h2>Datos de la empresa</h2>
              <Button
                disabled={saving || !can('Empresa')}
                onClick={() => open('Empresa')}
              >
                Editar configuración
              </Button>
            </div>
            <Rows
              heads={['Dato', 'Valor']}
              rows={[
                ['Razón social', ops.company.name],
                ['RUC', ops.company.ruc || 'Sin configurar'],
                ['Dirección', ops.company.address || 'Sin configurar'],
                ['Almacén', ops.company.warehouse],
                ['Moneda', ops.company.currency],
                ['Serie referencial', ops.company.series],
                ['Impuesto referencial', ops.company.tax + '%'],
              ]}
            />
          </section>
        </TabsContent>
        <TabsContent value="usuarios">
          <section className="panel">
            <div className="section-heading">
              <h2>Usuarios y roles</h2>
              <Button
                disabled={saving || !can('Usuario')}
                onClick={() => open('Usuario')}
              >
                <Plus size={16} />
                Nuevo usuario
              </Button>
            </div>
            <Rows
              heads={['Nombre', 'Correo', 'Rol', 'Estado', '']}
              rows={ops.users.map((x) => [
                x.name,
                x.email,
                x.role,
                x.state,
                <div key="cell-36536" className="row-actions">
                  <Button
                    variant="ghost"
                    disabled={saving || !can('Usuario')}
                    onClick={() => open('Usuario', x.id)}
                  >
                    Editar
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={x.id === 'owner'}
                    onClick={() => void run('Estado usuario', x.id)}
                  >
                    {x.state === 'Activo' ? 'Desactivar' : 'Activar'}
                  </Button>
                </div>,
              ])}
            />
            <p className="table-footer">
              Los permisos se validan en el servidor para cada operación.
            </p>
          </section>
        </TabsContent>
        <TabsContent value="integraciones">
          <section className="panel simple-panel">
            <h2>Conexiones y documentos</h2>
            <Rows
              heads={['Integración', 'Estado']}
              rows={[
                ['Inicio de sesión', process.env.NEXT_PUBLIC_VEGA_LOCAL === '1' ? 'Correo y contraseña · sesión local' : 'ChatGPT · identidad verificada'],
                ['Envío de correo', 'Servicio por configurar'],
                [
                  'Documentos PDF',
                  'Generación, almacenamiento y descarga disponibles',
                ],
                ['SUNAT / proveedor electrónico', 'Proveedor por definir'],
                ['Base de datos', 'Conectada · Cloudflare D1'],
                ['Firma y fotografías', 'Pendiente de almacenamiento'],
                [
                  'Exportación de datos',
                  'CSV disponible · no sustituye un respaldo completo',
                ],
              ]}
            />
          </section>
        </TabsContent>
      </Tabs>
    );
  if (page === 'Reportes')
    return (
      <section className="panel">
        <div className="section-heading">
          <h2>Resultados de la empresa</h2>
          <DownloadRows
            rows={sales.map((s) => ({
              ...s,
              balance: balance(s, ops.payments),
            }))}
            label="Exportar ventas y saldos"
          />
        </div>
        <Rows
          heads={['Indicador', 'Resultado']}
          rows={[
            [
              'Total facturado vigente',
              money(
                sales
                  .filter((s) => s.state !== 'Anulado')
                  .reduce((n, s) => n + s.total, 0),
              ),
            ],
            [
              'Cobros registrados',
              money(ops.payments.reduce((n, s) => n + s.amount, 0)),
            ],
            [
              'Saldo por cobrar',
              money(sales.reduce((n, s) => n + balance(s, ops.payments), 0)),
            ],
            [
              'Garantías retenidas',
              money(
                ops.guarantees
                  .filter((g) => g.state === 'Retenida')
                  .reduce((n, g) => n + (g.remaining ?? g.amount), 0),
              ),
            ],
            [
              'Alquileres activos',
              rentals.filter((r) => r.state !== 'Devuelto').length,
            ],
            [
              'Botellas disponibles',
              bottles.filter((b) => b.state === 'Disponible').length,
            ],
            ['Movimientos de inventario', ops.movements.length],
            ['Clientes registrados', clients.length],
          ]}
        />
        <div className="section-heading">
          <h2>Botellas por estado</h2>
          <DownloadRows rows={bottles} />
        </div>
        <Rows
          heads={['Estado', 'Cantidad']}
          rows={[...new Set(bottles.map((b) => b.state))].map((s) => [
            s,
            bottles.filter((b) => b.state === s).length,
          ])}
        />
        <div className="section-heading">
          <h2>Documentos guardados</h2>
        </div>
        <Rows
          heads={['Fecha', 'Archivo', 'Acciones']}
          rows={documents.map((d) => [
            new Date(d.created).toLocaleString('es-PE'),
            d.filename,
            <div key="cell-40447" className="document-actions">
              <a href={'/api/documents/' + d.id + '?download'}>Descargar PDF</a>
              <a
                href={'/api/documents/' + d.id}
                target="_blank"
                rel="noreferrer"
              >
                Abrir / imprimir
              </a>
            </div>,
          ])}
        />
      </section>
    );
  return null;
}
