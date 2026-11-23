import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = { title: 'Ghoraghuri', description: 'Split group trip costs in taka, together.' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0F766E' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap" rel="stylesheet" />
      </head>
      <body>
        <header className="top">
          <Link className="brand" href="/"><span className="logo" aria-hidden="true">৳</span>Ghoraghuri</Link>
          <nav aria-label="Site"><Link href="/how-it-works">How it works</Link></nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
