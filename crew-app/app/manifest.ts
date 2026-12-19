import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'ATX Cleaning Crew',
    short_name: 'ATX Crew',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#335d5a',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    ],
  };
}
