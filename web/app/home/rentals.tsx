'use client';
import { DocumentActions } from '../document-actions';
import { Button } from '@/components/ui/button';
import { Badge, Data } from './shared';
import type { HomeContext } from './use-home-context';

export function RentalsView(ctx: HomeContext) {
  const { state, reload, bottles, rentals, Q, filter, Form, N, D, setTarget, can, go, find } = ctx;
  return (
    <section className="panel">
      <Data
        heads={[
          'Contrato',
          'Cliente',
          'Botella',
          'Devolución prevista',
          'Estado',
          '',
          'Contrato PDF',
          'Renovación',
        ]}
        rows={rentals
          .filter(
            (r) =>
              find(Object.values(r)) &&
              (filter === 'Todos' || filter === r.state),
          )
          .map((r) => [
            // Contract codes carry a UUID; show its start and keep the full code on hover.
            <span key="id" className="short-id" title={r.id}>{r.id.length > 14 ? r.id.slice(0, 12) + '…' : r.id}</span>,
            r.client,
            <button
              key="cell-35339"
              className="code-link"
              onClick={() =>
                D(bottles.find((b) => b.id === r.bottle) || null)
              }
            >
              {r.bottle}
            </button>,
            r.end,
            <Badge key="cell-35695" s={r.state} />,
            r.state === 'Devuelto' ? (
              'Recibida para inspección'
            ) : (
              <Button
                key="cell-35876"
                variant="outline"
                onClick={() => {
                  go('Devoluciones');
                  Q(r.bottle);
                }}
              >
                Registrar devolución
              </Button>
            ),
            ['Administrador', 'Vendedor', 'Contador'].includes(
              state.user.role,
            ) ? (
              <DocumentActions
                key="cell-36414"
                kind="rental"
                sourceId={r.id}
                documents={state.documents}
                onSaved={reload}
                onError={N}
              />
            ) : null,
            can('Renovar') &&
            !['Devuelto', 'Cancelado'].includes(r.state) ? (
              <Button
                key="cell-36862"
                variant="outline"
                onClick={() => {
                  setTarget(r.id);
                  Form('Renovar');
                }}
              >
                Renovar
              </Button>
            ) : null,
          ])}
      />
      <div className="table-footer">
        Cada devolución envía la botella a inspección antes de
        volver a estar disponible.
      </div>
    </section>
  );
}
