'use client';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { money, Rows, DownloadRows } from './shared';
import type { ViewContext } from './shared';

export function InventoryView(ctx: ViewContext) {
  const { ops, bottles, saving, can, open, filtered } = ctx;
  const [lowOnly, setLowOnly] = useState(false), [kardex, setKardex] = useState('');
  const isLow = (x: (typeof ops.products)[number]) => x.kind !== 'Servicio' && x.stock < x.minimum;
  const low = ops.products.filter(isLow);
  // Kardex: the product's movements in chronological order; balance is the company total after each one.
  const kardexRows = ops.movements.filter((m) => m.item === kardex).slice().reverse();
  const kardexProduct = ops.products.find((x) => x.id === kardex);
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
              <Button variant={lowOnly ? 'default' : 'outline'} aria-pressed={lowOnly} onClick={() => setLowOnly(!lowOnly)}>
                Bajo mínimo ({low.length})
              </Button>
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
            rows={filtered(lowOnly ? low : ops.products).map((x) => [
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
          <label className="kardex-pick">
            Kardex del producto
            <select value={kardex} onChange={(e) => setKardex(e.target.value)}>
              <option value="">Todos los movimientos</option>
              {ops.products.filter((x) => x.kind !== 'Servicio').map((x) => <option key={x.id} value={x.id}>{x.id} · {x.name}</option>)}
            </select>
          </label>
          {kardexProduct ? (
            <>
              <p className="info-note">
                Kardex de {kardexProduct.name}: stock actual {kardexProduct.stock} {kardexProduct.unit} · mínimo {kardexProduct.minimum}. Saldo total de la empresa después de cada movimiento.
              </p>
              <DownloadRows rows={kardexRows.map((m) => ({ fecha: m.date, tipo: m.type, entrada: ['Entrada', 'Ajuste positivo'].includes(m.type) ? m.quantity : '', salida: ['Entrada', 'Ajuste positivo'].includes(m.type) ? '' : m.quantity, saldo: m.balance, referencia: m.reference }))} />
              <Rows
                heads={['Fecha', 'Tipo', 'Entrada', 'Salida', 'Saldo', 'Referencia']}
                rows={kardexRows.map((m) => [
                  m.date,
                  m.type,
                  ['Entrada', 'Ajuste positivo'].includes(m.type) ? m.quantity : '',
                  ['Entrada', 'Ajuste positivo'].includes(m.type) ? '' : m.quantity,
                  m.balance,
                  m.reference,
                ])}
              />
            </>
          ) : (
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
          )}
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
}
