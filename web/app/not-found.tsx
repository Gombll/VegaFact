import Link from 'next/link';
import { ArrowLeft, ArrowUpRight, Compass } from 'lucide-react';
import { VegaBrand } from './vega-brand';
import { ThemeControl } from './theme-control';

export default function NotFound() {
  return (
    <main className="not-found-page">
      <header className="not-found-header"><Link href="/" aria-label="VegaFact, ir al inicio"><VegaBrand /></Link><ThemeControl /></header>
      <section className="not-found-card" aria-labelledby="not-found-title">
        <div className="not-found-art" aria-hidden="true"><span>4</span><div className="not-found-lens"><Compass strokeWidth={1} /></div><span>4</span></div>
        <div className="not-found-copy">
          <h1 id="not-found-title">Error 404: esta ruta no lleva a tu destino.</h1>
          <p>La página que buscas no existe o cambió de dirección. Vuelve al inicio para continuar con tu operación.</p>
          <Link className="glass-primary-link" href="/"><ArrowLeft size={18} /> Volver a VegaFact</Link>
          <span className="not-found-hint">Revisa también que la dirección esté bien escrita.</span>
        </div>
      </section>
      <footer className="not-found-footer"><span>VegaFact · Gestión de gases</span><Link href="/">Ir al inicio <ArrowUpRight size={15} /></Link></footer>
    </main>
  );
}
