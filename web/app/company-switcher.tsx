'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Building2, ExternalLink } from 'lucide-react';

type Company = { id: string; name: string };
type Session = { company: string; companies: Company[]; platformOwner: boolean };

export function CompanySwitcher({ name, warehouse }: { name: string; warehouse: string }) {
  const [session, setSession] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/session', { cache: 'no-store', signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error('No se pudieron cargar las empresas.');
      setSession(await response.json() as Session);
    }).catch(() => { if (!controller.signal.aborted) setError('No se pudieron cargar las empresas.'); });
    return () => controller.abort();
  }, []);
  async function switchCompany(id: string) {
    if (!id || id === session?.company) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/local-auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'switch', company: id }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || 'No se pudo cambiar de empresa.');
      window.location.assign('/');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo cambiar de empresa.'); setBusy(false); }
  }
  return <>
    <div className="company-switcher">
      <span className="company-switcher__icon" aria-hidden="true"><Building2 size={18} /></span>
      <div className="company-switcher__body">
        <small>Empresa activa</small>
        {(session?.companies.length ?? 0) > 1 ? <select aria-label="Cambiar de empresa" value={session?.company ?? ''} disabled={busy} onChange={event => { void switchCompany(event.target.value); }}>
          {session?.companies.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}
        </select> : <strong>{name}</strong>}
        <small>{warehouse}</small>
      </div>
    </div>
    {/* No prefetch: the platform console is a separate page and vinext's prefetch setup fails here. */}
    {session?.platformOwner && <Link className="company-create-link" href="/platform" prefetch={false}><ExternalLink size={14} /> Gestionar clientes SaaS</Link>}
    {error && <p className="company-switcher__error" role="alert">{error}</p>}
  </>;
}
