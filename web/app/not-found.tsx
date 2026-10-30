import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { VegaBrand } from './vega-brand';

export default function NotFound() {
  return (
    <main className="not-found-page">
      <header className="not-found-header"><Link href="/" aria-label="VegaFact, ir al inicio"><VegaBrand /></Link></header>
      <section className="not-found-card" aria-labelledby="not-found-title">
        <span className="stamp stamp--red">Sin tarjeta · 404</span>
        <h1 id="not-found-title">No hay ninguna tarjeta en esta dirección.</h1>
        <p>La página que buscas no existe o cambió de lugar. Revisa que la dirección esté bien escrita o vuelve a la bandeja principal.</p>
        <Link className="k-button" href="/"><ArrowLeft size={16} aria-hidden="true" /> Volver a VegaFact</Link>
      </section>
    </main>
  );
}
