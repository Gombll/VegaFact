'use client';
import { DocumentActions } from '../document-actions';
import { Receipt } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cash, Badge, Data } from './shared';
import type { HomeContext } from './use-home-context';

export function SalesView(ctx: HomeContext) {
  const { state, reload, sales, quotes, page, Q, Form, N, setTarget, can, go, find, openDocument } = ctx;
  return (
    <>
      <section className="panel operation-panel operation-panel--records">
        <header className="operation-panel-heading"><Receipt size={22} aria-hidden="true" /><div><h2>{page === 'Ventas' ? 'Ventas registradas' : 'Cotizaciones registradas'}</h2><p>{page === 'Ventas' ? 'Cada venta con su saldo, pagos y PDF interno.' : 'Consulta propuestas y convierte las aceptadas en ventas.'}</p></div></header>
        <Data
          heads={[
            'Documento',
            'Cliente / concepto',
            'Importe',
            'Estado',
            '',
            'Documento PDF',
          ]}
          rows={(page === 'Cotizaciones' ? quotes : sales)
            .filter((s) => find(Object.values(s)))
            .map((s) => [
              <strong key="cell-38135">{s.id}</strong>,
              <div key="cell-38186">
                {s.client}
                <small>{s.concept}</small>
              </div>,
              cash(s.total),
              <Badge key="cell-38387" s={s.state} />,
              page === 'Cotizaciones' ? (
                s.saleId ? (
                  <button
                    key="cell-38531"
                    className="code-link"
                    onClick={() => {
                      go('Ventas');
                      Q(s.saleId!);
                    }}
                  >
                    Ver venta {s.saleId}
                  </button>
                ) : (
                  <Button
                    key="cell-38962"
                    variant="outline"
                    disabled={!can('Convertir cotización')}
                    onClick={() => {
                      setTarget(s.id);
                      Form('Convertir cotización');
                    }}
                  >
                    Convertir en venta
                  </Button>
                )
              ) : s.state === 'Pendiente' ? (
                <Button
                  key="cell-39532"
                  variant="outline"
                  onClick={() => {
                    go('Cobros');
                    Q(s.id);
                  }}
                >
                  Registrar pago
                </Button>
              ) : s.state === 'Pagado' ? (
                'Sin saldo pendiente'
              ) : (
                  s.state === 'Anulado' ? 'Documento anulado' : 'Propuesta en borrador'
              ),
              <DocumentActions
                key="cell-40114"
                kind={page === 'Cotizaciones' ? 'quote' : 'sale'}
                sourceId={s.id}
                documents={state.documents}
                onSaved={reload}
                onError={N}
                onSend={(d) => openDocument({ ready: { kind: 'document', id: d.id, title: `${page === 'Cotizaciones' ? 'Cotización' : 'Comprobante interno'} ${s.id}`, clientId: s.clientId } })}
              />,
            ])}
        />
      </section>
      {page === 'Ventas' && <p className="info-note">Al registrar una venta se abre su comprobante para descargarlo, imprimirlo o enviarlo; si la facturación electrónica está conectada y tu rol emite, sale ya como factura o boleta. El PDF de esta lista es el documento interno.</p>}
    </>
  );
}
