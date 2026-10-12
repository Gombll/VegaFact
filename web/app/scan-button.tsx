'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { ScanLine } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { scannedBottleCode } from '@/lib/qr';

type Detector = { detect(source: CanvasImageSource): Promise<{ rawValue: string }[]> };
declare global {
  interface Window {
    BarcodeDetector?: new (options: { formats: string[] }) => Detector;
  }
}

/** Reads QR codes from the camera; BarcodeDetector when the browser has it, jsQR otherwise. */
function CameraScanner({ onCode, onProblem }: { onCode: (raw: string) => void; onProblem: (message: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  // Latest callbacks without restarting the camera when the parent re-renders.
  const callbacks = useRef({ onCode, onProblem });
  useEffect(() => {
    callbacks.current = { onCode, onProblem };
  });
  useEffect(() => {
    const report = (message: string) => callbacks.current.onProblem(message);
    let stream: MediaStream | null = null,
      timer = 0,
      stopped = false;
    const canvas = document.createElement('canvas');
    void (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        report('La cámara requiere una conexión segura (HTTPS) o este equipo. Usa una lectora o escribe el código.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      } catch {
        report('No se pudo usar la cámara. Revisa el permiso del navegador o escribe el código.');
        return;
      }
      if (stopped) return stream.getTracks().forEach((t) => t.stop());
      const element = video.current!;
      element.srcObject = stream;
      await element.play().catch(() => {});
      const detector = window.BarcodeDetector ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
      const jsQR = detector ? null : (await import('jsqr')).default;
      const scan = async () => {
        if (stopped) return;
        if (element.readyState >= 2) {
          let value: string | undefined;
          if (detector) value = (await detector.detect(element).catch(() => []))[0]?.rawValue;
          else if (jsQR) {
            const width = Math.min(640, element.videoWidth),
              height = Math.round((element.videoHeight / element.videoWidth) * width);
            canvas.width = width;
            canvas.height = height;
            const context = canvas.getContext('2d', { willReadFrequently: true })!;
            context.drawImage(element, 0, 0, width, height);
            value = jsQR(context.getImageData(0, 0, width, height).data, width, height, { inversionAttempts: 'dontInvert' })?.data;
          }
          if (value && !stopped) return callbacks.current.onCode(value);
        }
        timer = window.setTimeout(() => void scan(), 200);
      };
      void scan();
    })();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  return <video ref={video} className="scan-video" muted playsInline aria-label="Vista de la cámara" />;
}

/**
 * Button that scans a cylinder QR label (or accepts a USB reader / typed code) and returns the
 * normalized bottle code. Never submits a surrounding form.
 */
export function ScanButton({ onCode, label = 'Escanear', compact = false }: { onCode: (code: string) => void; label?: string; compact?: boolean }) {
  const [open, setOpen] = useState(false),
    [problem, setProblem] = useState(''),
    [manual, setManual] = useState('');
  const id = useId();
  // Callers only filter or select with the code; they must not open another modal from onCode,
  // since this dialog is still animating closed.
  const accept = (raw: string) => {
    const code = scannedBottleCode(raw);
    if (!code) {
      setProblem('El código leído no corresponde a una botella.');
      return;
    }
    setOpen(false);
    setManual('');
    onCode(code);
  };
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size={compact ? 'icon' : 'default'}
        aria-label={compact ? label : undefined}
        title={label}
        onClick={() => {
          setProblem('');
          setOpen(true);
        }}
      >
        <ScanLine size={16} aria-hidden="true" />
        {!compact && label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="scan-dialog">
          <DialogHeader>
            <DialogTitle>Escanear botella</DialogTitle>
            <DialogDescription>Apunta la cámara a la etiqueta QR del cilindro.</DialogDescription>
          </DialogHeader>
          {open && <CameraScanner onCode={accept} onProblem={setProblem} />}
          {problem && (
            <p className="scan-problem" role="alert">
              {problem}
            </p>
          )}
          <div className="scan-manual">
            <label htmlFor={id}>Lectora o código manual</label>
            <div>
              <Input
                id={id}
                value={manual}
                autoComplete="off"
                placeholder="Ej. OX-1001"
                onChange={(e) => setManual(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    accept(manual);
                  }
                }}
              />
              <Button type="button" onClick={() => accept(manual)} disabled={!manual.trim()}>
                Usar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
