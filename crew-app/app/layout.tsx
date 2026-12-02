import './globals.css';
import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = { title: 'ATX Cleaning Crew', description: 'Scheduling for ATX Cleaning Co' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#335d5a' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body>{children}</body>
    </html>
  );
}
