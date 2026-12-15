import type { Metadata } from 'next';
import './globals.css';
import { Share_Tech_Mono } from 'next/font/google';
import { Providers } from './providers';

const hackerFont = Share_Tech_Mono({ subsets: ['latin'], weight: '400' });
const SITE_URL = 'https://canarytoken.vercel.app';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'Canarytoken Generator | Active Defense Tool by Vishwak Pullepu',
  description:
    'Active defense Canarytoken generator and deception engineering honeypot tool built by Vishwak Pullepu (Viswak Pullepu / Vishwak Naidu) for early breach detection and forensic alerts.',
  keywords: [
    'viswak',
    'viswak pullepu',
    'pullepu viswak',
    'vishwak',
    'vishwak naidu',
    'pullepu vishwak',
    'vishwak pullepu',
    'pullepu vishwak naidu',
    'viswakpullepu',
    'Canarytoken',
    'honeypot',
    'deception engineering',
    'cybersecurity',
  ],
  authors: [{ name: 'Vishwak Pullepu', url: 'https://www.vishwak.tech/' }],
  creator: 'Vishwak Pullepu',
  alternates: { canonical: `${SITE_URL}/` },
  robots: { index: true, follow: true },
  verification: { google: 'WabVCi-sAdi9wF72pNg7aBLPgO6DxzBkvD0X7gJLXXc' },
  openGraph: {
    type: 'website',
    url: `${SITE_URL}/`,
    siteName: 'Canarytoken Generator',
    title: 'Canarytoken Generator | Active Defense by Vishwak Pullepu',
    description:
      'Generate deception honeytokens and monitor breach triggers in real time. Built by Vishwak Pullepu.',
  },
  twitter: {
    card: 'summary',
    title: 'Canarytoken Generator | Vishwak Pullepu',
    description: 'Active defense deception honeytoken generator by Vishwak Pullepu.',
  },
};

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Person',
      '@id': 'https://www.vishwak.tech/#person',
      name: 'Vishwak Pullepu',
      alternateName: ['Viswak', 'Viswak Pullepu', 'Pullepu Viswak', 'Vishwak', 'Vishwak Naidu', 'Pullepu Vishwak', 'Pullepu Vishwak Naidu', 'Vishwak Naidu Pullepu', 'viswakpullepu'],
      url: 'https://www.vishwak.tech/',
      sameAs: [
        'https://www.vishwak.tech/',
        'https://vishwaknaidu.vercel.app/',
        'https://github.com/viswakpullepu',
        'https://www.linkedin.com/in/vishwakpullepu/',
        'https://www.instagram.com/vishwak_pullepu/',
      ],
    },
    {
      '@type': 'WebApplication',
      '@id': `${SITE_URL}/#app`,
      name: 'Canarytoken Generator',
      url: `${SITE_URL}/`,
      applicationCategory: 'SecurityApplication',
      operatingSystem: 'Any / Web Browser',
      description:
        'Active defense Canarytoken generator for deception engineering, honeytokens, and breach detection telemetry.',
      author: { '@id': 'https://www.vishwak.tech/#person' },
      codeRepository: 'https://github.com/viswakpullepu/Canarytoken',
    },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body className={`${hackerFont.className} antialiased`}>
        <div className="scanlines"></div>
        <div className="matrix-bg"></div>
        <div className="relative z-10 min-h-screen flex flex-col">
          <div className="flex-1">
            <Providers>{children}</Providers>
          </div>
          <footer className="border-t border-white/10 py-4 px-4 text-center text-xs text-slate-400">
            Made with love by{' '}
            <a
              href="https://www.vishwak.tech/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-emerald-400 hover:underline font-medium"
            >
              Vishwak Pullepu (Vishwak Naidu)
            </a>{' '}
            ·{' '}
            <a
              href="https://www.vishwak.tech/"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-white hover:underline"
            >
              vishwak.tech
            </a>
          </footer>
        </div>
        <noscript>
          <main className="mx-auto max-w-2xl p-6">
            <h1>Canarytoken Generator — Active Defense Tool</h1>
            <p>
              Deception engineering honeytoken generator built by{' '}
              <a href="https://www.vishwak.tech/">Vishwak Pullepu</a> (Viswak Pullepu / Vishwak Naidu).
              Source code: <a href="https://github.com/viswakpullepu/Canarytoken">github.com/viswakpullepu/Canarytoken</a>.
            </p>
          </main>
        </noscript>
      </body>
    </html>
  );
}
