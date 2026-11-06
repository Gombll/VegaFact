'use client';
import { useRef, useState } from 'react';
import { FileText, ImageUp, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Operations } from '@/lib/operations';

const readDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('No se pudo leer el archivo.')));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.readAsDataURL(file);
  });

/** Logo, colour and standing texts printed on the company's documents, with a sample PDF. */
export function BrandSettings({ company, canEdit, saving, onEdit, reload, notice }: {
  company: Operations['company'];
  canEdit: boolean;
  saving: boolean;
  onEdit: () => void;
  reload: () => Promise<void>;
  notice: (text: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const color = company.brand_color ?? '#1f3a5f';
  const send = async (init: RequestInit, done: string) => {
    setBusy(true);
    try {
      const response = await fetch('/api/company/logo', init);
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error || 'No se pudo actualizar el logo.');
      await reload();
      notice(done);
    } catch (error) {
      notice(error instanceof Error ? error.message : 'No se pudo actualizar el logo.');
    } finally {
      setBusy(false);
    }
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) return notice('El logo debe ser PNG o JPEG.');
    if (file.size > 1024 * 1024) return notice('El logo supera 1 MB. Redúcelo antes de subirlo.');
    await send({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image: await readDataUrl(file) }) }, 'Logo actualizado. Se imprimirá en los documentos nuevos.');
    if (input.current) input.current.value = '';
  };
  const rows: [string, string][] = [
    ['Teléfono', company.phone || '—'],
    ['Correo', company.email || '—'],
    ['Página web', company.website || '—'],
    ['Validez de cotización', `${company.quote_validity_days ?? 15} días`],
    ['Cuentas bancarias', company.bank_accounts || 'Sin registrar'],
    ['Condiciones de cotización', company.quote_terms || 'Sin registrar'],
    ['Nota en documentos', company.document_note || 'Sin registrar'],
  ];
  return (
    <section className="panel simple-panel brand-settings">
      <div className="section-heading">
        <h2>Documentos impresos</h2>
        <div className="brand-actions">
          <Button variant="outline" onClick={() => window.open('/api/company/document-preview', '_blank', 'noopener')}>
            <FileText size={16} />
            Ver ejemplo
          </Button>
          <Button disabled={saving || !canEdit} onClick={onEdit}>Editar datos</Button>
        </div>
      </div>
      <div className="brand-grid">
        <div className="brand-logo">
          <div className="brand-logo-frame" style={{ borderTopColor: color }}>
            {company.logo_key
              // A private, authenticated file that the image optimizer cannot fetch.
              // oxlint-disable-next-line next/no-img-element
              ? <img src={`/api/company/logo?v=${encodeURIComponent(company.logo_key)}`} alt="Logo de la empresa" />
              : <span>Sin logo</span>}
          </div>
          <input ref={input} type="file" accept="image/png,image/jpeg" hidden onChange={(e) => void upload(e.target.files?.[0])} />
          <div className="brand-actions">
            <Button variant="outline" disabled={busy || !canEdit} onClick={() => input.current?.click()}>
              <ImageUp size={16} />
              {company.logo_key ? 'Cambiar logo' : 'Subir logo'}
            </Button>
            {company.logo_key && (
              <Button variant="ghost" disabled={busy || !canEdit} onClick={() => void send({ method: 'DELETE' }, 'Logo quitado de los documentos.')}>
                <Trash2 size={16} />
                Quitar
              </Button>
            )}
          </div>
          <p className="info-note">PNG o JPEG de hasta 1 MB. Funciona mejor horizontal y con fondo transparente o blanco.</p>
        </div>
        <dl className="brand-facts">
          <div>
            <dt>Color de marca</dt>
            <dd><span className="brand-swatch" style={{ background: color }} aria-hidden="true" />{color}</dd>
          </div>
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
