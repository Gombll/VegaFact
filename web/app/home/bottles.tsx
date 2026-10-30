'use client';
import { ChevronRight, QrCode } from 'lucide-react';
import { technicalRoles } from '@/lib/maintenance';
import { labelsUrl } from '@/lib/qr';
import { Button } from '@/components/ui/button';
import { Badge, Data, GasRider } from './shared';
import type { HomeContext } from './use-home-context';

export function BottlesView(ctx: HomeContext) {
  const { state, bottles, filter, D, find } = ctx;
  const visible = bottles.filter((b) => find(Object.values(b)) && (filter === 'Todos' || filter === b.state));
  const labels = visible.slice(0, 240);
  return (
    <section className="panel">
      {technicalRoles.includes(state.user.role) && (
        <div className="section-heading">
          <div>
            <h2>Cilindros registrados</h2>
            <p>Las etiquetas se imprimen en hojas A4 de 3 × 8 (70 × 37 mm) a escala real, una por botella visible.</p>
          </div>
          <Button variant="outline" disabled={!labels.length} onClick={() => window.open(labelsUrl(labels.map((b) => b.id)), '_blank', 'noopener')}>
            <QrCode size={16} aria-hidden="true" />
            Imprimir etiquetas ({labels.length})
          </Button>
        </div>
      )}
      <Data
        heads={[
          'Botella',
          'Gas / capacidad',
          'Estado',
          'Ubicación actual',
          'Próxima prueba',
          '',
        ]}
        rows={visible.map((b) => [
            <button
              key="cell-31896"
              className="code-link"
              onClick={() => D(b)}
            >
              {b.id}
            </button>,
            <div key="cell-32040" className="gas-cell">
              <GasRider symbol={b.symbol} gas={b.gas} />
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
