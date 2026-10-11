import type { Metadata } from 'next';
import './globals.css';
import './glass.css';

const themeBootstrap = `try {
  const saved = localStorage.getItem('vegafact-theme');
  const theme = saved === 'light' || saved === 'dark' ? saved : 'system';
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = theme;
  document.documentElement.classList.toggle('dark', dark);
} catch {}
`;

export const metadata: Metadata = {
  title: 'VegaFact · Gestión de gases',
  description:
    'Gestión de ventas, alquileres y trazabilidad individual de cilindros.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body className="antialiased">{children}</body>
    </html>
  );
}
