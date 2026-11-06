'use client';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FileText, Download, Printer, Send } from 'lucide-react';
export type SavedDocument = {
  id: string;
  kind: string;
  sourceId: string;
  filename: string;
  created: string;
};
export function DocumentActions({
  kind,
  sourceId,
  documents,
  onSaved,
  onError,
  onSend,
}: {
  kind: string;
  sourceId: string;
  documents: SavedDocument[];
  onSaved: () => Promise<void>;
  onError: (message: string) => void;
  /** Opens the saved PDF in the document dialog to send it by e-mail or WhatsApp. */
  onSend?: (document: SavedDocument) => void;
}) {
  const [busy, setBusy] = useState(false),
    requestId = useRef<string | null>(null);
  const latest = documents.find(
    (d) => d.kind === kind && d.sourceId === sourceId,
  );
  return (
    <div className="document-actions">
      <Button
        variant="outline"
        disabled={busy}
        onClick={async () => {
          if (busy) return;
          setBusy(true);
          requestId.current ??= crypto.randomUUID();
          try {
            const response = await fetch('/api/documents', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                kind,
                sourceId,
                requestId: requestId.current,
              }),
            });
            const body = (await response.json()) as { error?: string };
            if (!response.ok) {
              if (response.status < 500) requestId.current = null;
              throw new Error(body.error || 'No se pudo generar el PDF.');
            }
            requestId.current = null;
            await onSaved();
          } catch (e) {
            onError(
              e instanceof Error
                ? e.message
                : 'Error de conexión. Reintenta para recuperar el mismo documento.',
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <FileText size={14} />
        {busy ? 'Generando…' : latest ? 'Nueva versión PDF' : 'Generar PDF'}
      </Button>
      {latest && (
        <>
          <a
            href={'/api/documents/' + latest.id + '?download'}
            title="Descargar el PDF guardado"
          >
            <Download size={16} />
            <span>Descargar</span>
          </a>
          <a
            href={'/api/documents/' + latest.id}
            target="_blank"
            rel="noreferrer"
            title="Abrir PDF y usar la opción Imprimir del visor"
          >
            <Printer size={16} />
            <span>Abrir / imprimir</span>
          </a>
          {onSend && (
            <button type="button" onClick={() => onSend(latest)} title="Enviar el PDF por correo o WhatsApp">
              <Send size={16} />
              <span>Enviar</span>
            </button>
          )}
        </>
      )}
    </div>
  );
}
