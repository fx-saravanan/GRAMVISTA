import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/inter';
import '@fontsource-variable/fraunces';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'GRAMVISTA — Village Infrastructure Intelligence',
    template: '%s · GRAMVISTA',
  },
  description:
    'GRAMVISTA is an AI-assisted village infrastructure intelligence and development decision-support platform for rural development officials in Tamil Nadu. Kanniyakumari is the default demonstration district.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#080808',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="midnight">
      <body className="min-h-screen bg-paper-50 font-sans text-ink-900 antialiased">{children}</body>
    </html>
  );
}
