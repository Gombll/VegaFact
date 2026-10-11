'use client';
import { ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, Data } from './shared';
import type { HomeContext } from './use-home-context';

export function BottlesView(ctx: HomeContext) {
  const { bottles, filter, D, find } = ctx;
  return (
    <section className="panel">
      <Data
        heads={[
          'Botella',
          'Gas / capacidad',
          'Estado',
          'Ubicación actual',
          'Próxima prueba',
          '',
        ]}
        rows={bottles
          .filter(
            (b) =>
              find(Object.values(b)) &&
              (filter === 'Todos' || filter === b.state),
          )
          .map((b) => [
            <button
              key="cell-31896"
              className="code-link"
              onClick={() => D(b)}
            >
              {b.id}
            </button>,
            <div key="cell-32040" className="gas-cell">
              <span className="gas-symbol">{b.symbol}</span>
              <div>
                {b.gas}
                <small>{b.capacity}</small>
              </div>
            </div>,
            <Badge key="cell-32353" s={b.state} />,
            b.location,
            b.date,
            <Button
              key="cell-32468"
              variant="ghost"
              onClick={() => D(b)}
            >
              Ver ficha <ChevronRight size={14} />
            </Button>,
          ])}
      />
    </section>
  );
}
