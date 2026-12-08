import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '../web/styles.css';

export const metadata: Metadata = {
  title: 'AlmostSocial',
  description: 'A local editorial workspace for technical creators.',
  icons: { icon: '/mark.svg' },
};

export const viewport: Viewport = { themeColor: '#101113' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
