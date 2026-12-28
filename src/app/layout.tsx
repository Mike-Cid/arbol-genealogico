import type { Metadata, Viewport } from 'next';
import { Albert_Sans, Young_Serif } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

const sans = Albert_Sans({ subsets: ['latin'], variable: '--font-sans' });
const serif = Young_Serif({ subsets: ['latin'], weight: '400', variable: '--font-serif' });

export const metadata: Metadata = {
  title: 'Familia Telleria',
  description: 'El árbol genealógico de la familia Telleria.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: '#ffffff', viewportFit: 'cover' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es" className={`${sans.variable} ${serif.variable}`}>
      <body>{children}</body>
    </html>
  );
}
