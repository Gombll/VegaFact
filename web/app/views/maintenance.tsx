'use client';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Rows } from './shared';
import type { ViewContext } from './shared';

export function MaintenanceView(ctx: ViewContext) {
  const { ops, bottles, saving, can, open, filtered } = ctx;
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
}
