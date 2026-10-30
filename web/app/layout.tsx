import type { Metadata, Viewport } from 'next';
import './globals.css';
import './kardex.css';

export const metadata: Metadata = {
  title: 'VegaFact · Gestión de gases',
  description:
    'Gestión de ventas, alquileres y trazabilidad individual de cilindros.',
};

export const viewport: Viewport = { themeColor: '#e7ebe4' };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <head>
        <link rel="preload" href="/fonts/plex-sans-400.woff2" as="font" type="font/woff2" crossOrigin="" />
        <link rel="preload" href="/fonts/plex-sans-600.woff2" as="font" type="font/woff2" crossOrigin="" />
      </head>
      <body>{children}</body>
    </html>
  );
}
