'use client';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { money, Rows, DownloadRows } from './shared';
import type { ViewContext } from './shared';

export function InventoryView(ctx: ViewContext) {
  const { ops, bottles, saving, can, open, filtered } = ctx;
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
}
