'use client';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { inspectionAlerts, overdueText } from '@/lib/maintenance';
import { DocumentActions } from '../document-actions';
import { Rows, today } from './shared';
import type { ViewContext } from './shared';

const dueLabel = (days: number) =>
  days < 0 ? `Vencida hace ${-days} ${days === -1 ? 'día' : 'días'}` : days === 0 ? 'Vence hoy' : `En ${days} ${days === 1 ? 'día' : 'días'}`;

export function MaintenanceView(ctx: ViewContext) {
  const { ops, bottles, saving, can, open, filtered, documents, reload, notice } = ctx;
  const alerts = inspectionAlerts(bottles, today, 30);
  const newOrder = (
    <Button disabled={saving || !can('Mantenimiento')} onClick={() => open('Mantenimiento')}>
      <Plus size={16} />
      Nueva orden
    </Button>
  );
  return (
    <Tabs defaultValue="vencimientos">
      <TabsList>
        <TabsTrigger value="vencimientos">
          Vencimientos{alerts.overdue.length ? ` (${overdueText(alerts.overdue.length)})` : ''}
        </TabsTrigger>
        <TabsTrigger value="pendientes">Botellas por revisar</TabsTrigger>
        <TabsTrigger value="ordenes">Órdenes técnicas</TabsTrigger>
        <TabsTrigger value="historial">Historial</TabsTrigger>
      </TabsList>
      <TabsContent value="vencimientos">
        <section className="panel">
          <div className="section-heading">
            <div>
              <h2>Pruebas e inspecciones por vencer</h2>
              <p>
                {overdueText(alerts.overdue.length)} y {alerts.upcoming.length} en los próximos 30 días. Las botellas
                retiradas de servicio no se incluyen.
              </p>
            </div>
            {newOrder}
          </div>
          <Rows
            heads={['Botella', 'Control', 'Vence', 'Plazo', 'Estado', 'Ubicación']}
            rows={filtered(alerts.items.map((x) => ({ ...x, id: x.bottle.id }))).map((x) => [
              x.bottle.id,
              x.kind,
              x.due,
              <span key="due" className={'status ' + (x.days < 0 ? 'red' : 'amber')}>
                <i />
                {dueLabel(x.days)}
              </span>,
              x.bottle.state,
              x.bottle.location,
            ])}
          />
        </section>
      </TabsContent>
      <TabsContent value="pendientes">
        <section className="panel">
          <div className="section-heading">
            <h2>Inspección, mantenimiento y recarga</h2>
            {newOrder}
          </div>
          <Rows
            heads={['Botella', 'Estado', 'Última prueba', 'Próxima prueba', 'Próxima inspección', 'Ubicación']}
            rows={filtered(
              bottles.filter((x) =>
                ['En mantenimiento', 'En inspección', 'En recarga', 'Vacía', 'Dañada'].includes(x.state),
              ),
            ).map((x) => [x.id, x.state, x.lastTest || '—', x.date, x.nextInspection || '—', x.location])}
          />
        </section>
      </TabsContent>
      <TabsContent value="ordenes">
        <section className="panel">
          <div className="section-heading">
            <h2>Órdenes de trabajo</h2>
            {newOrder}
          </div>
          <Rows
            heads={['Orden', 'Botella', 'Trabajo', 'Técnico / fecha', 'Estado', 'Resultado', 'PDF']}
            rows={filtered(ops.orders).map((x) => {
              const failed = (x.checks ?? []).filter((c) => c.result === 'No conforme').map((c) => c.item);
              return [
                x.id,
                x.bottle,
                x.type,
                <div key="who">
                  {x.technician}
                  <small>{x.completedDate ? `${x.date} → ${x.completedDate}` : x.date}</small>
                </div>,
                x.state,
                x.state === 'Pendiente' ? (
                  <Button
                    key="result"
                    variant="outline"
                    disabled={saving || !can('Resultado técnico')}
                    onClick={() => open('Resultado técnico', x.id)}
                  >
                    Registrar resultado
                  </Button>
                ) : (
                  <div key="result" className="technical-result">
                    {x.result}
                    {x.disposition && <small>Destino: {x.disposition}</small>}
                    {x.testPressure != null && (
                      <small>
                        Presión {x.testPressure} bar · expansión permanente {x.permanentExpansion} %
                      </small>
                    )}
                    {failed.length > 0 && <small>No conforme: {failed.join('; ')}</small>}
                  </div>
                ),
                <DocumentActions
                  key="pdf"
                  kind="service-order"
                  sourceId={x.id}
                  documents={documents}
                  onSaved={reload}
                  onError={notice}
                />,
              ];
            })}
          />
        </section>
      </TabsContent>
      <TabsContent value="historial">
        <section className="panel">
          <Rows
            heads={['Fecha', 'Botella', 'Movimiento', 'Ubicación', 'Detalle']}
            rows={filtered(ops.history).map((x) => [x.date, x.bottle, x.action, x.location, x.note])}
          />
        </section>
      </TabsContent>
    </Tabs>
  );
}
