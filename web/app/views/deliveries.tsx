'use client';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { money, Rows } from './shared';
import type { ViewContext } from './shared';

export function DeliveriesView(ctx: ViewContext) {
  const { page, ops, rentals, saving, can, open, filtered, run, evidence } = ctx;
  return (
    <Tabs defaultValue={page === 'Entregas' ? 'entregas' : 'devoluciones'}>
      <TabsList>
        <TabsTrigger value="entregas">Entregas</TabsTrigger>
        {evidence && <TabsTrigger value="constancias">Constancias de entrega</TabsTrigger>}
        <TabsTrigger value="devoluciones">Por devolver</TabsTrigger>
        <TabsTrigger value="registro">Devoluciones recibidas</TabsTrigger>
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
      {evidence && <TabsContent value="constancias">{evidence}</TabsContent>}
    </Tabs>
  );
}
