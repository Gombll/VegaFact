'use client';
import { Plus } from 'lucide-react';
import { DocumentActions } from '../document-actions';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { balance } from '@/lib/operations';
import { money, Rows, DownloadRows } from './shared';
import type { ViewContext } from './shared';

export function CollectionsView(ctx: ViewContext) {
  const { ops, rentals, sales, notice, saving, documents, reload, can, open, filtered, guarantees } = ctx;
  return (
    <Tabs defaultValue="pendientes">
      <TabsList>
        <TabsTrigger value="pendientes">Cuentas por cobrar</TabsTrigger>
        <TabsTrigger value="pagos">Pagos recibidos</TabsTrigger>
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
        {guarantees}
      </TabsContent>
    </Tabs>
  );
}
