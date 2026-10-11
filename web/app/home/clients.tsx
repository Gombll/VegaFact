'use client';
import { balance } from '@/lib/operations';
import { ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cash, Data } from './shared';
import type { HomeContext } from './use-home-context';

export function ClientsView(ctx: HomeContext) {
  const { ops, clients, sales, Q, Form, setTarget, setClientRuc, setRucLookup, can, go, find } = ctx;
  return (
    <section className="panel">
      <Data
        heads={[
          'Cliente',
          'RUC / DNI',
          'Contacto',
          'Saldo de comprobantes',
          '',
        ]}
        rows={clients
          .filter((c) => find(Object.values(c)))
          .map((c) => [
            <strong key="cell-33193">{c.name}</strong>,
            c.doc,
            c.contact,
            cash(
              sales
                .filter((s) => s.clientId === (c.id || c.doc))
                .reduce((n, s) => n + balance(s, ops.payments), 0),
            ),
            <div key="cell-33554" className="row-actions">
              {can('Cliente') && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setTarget(c.id || c.doc);
                    setClientRuc(c.doc);
                    setRucLookup('');
                    Form('Cliente');
                  }}
                >
                  Editar
                </Button>
              )}
              <Button
                variant="ghost"
                onClick={() => {
                  go('Cobros');
                  Q(c.name);
                }}
              >
                Ver comprobantes <ChevronRight size={14} />
              </Button>
            </div>,
          ])}
      />
    </section>
  );
}
