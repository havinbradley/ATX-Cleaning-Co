'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function CrewTabs({ labels, requests }: { labels: { schedule: string; requests: string; addMine: string }; requests: number }) {
  const p = usePathname();
  const tabs = [
    { href: '/crew', ic: '📅', label: labels.schedule, on: p === '/crew' || p.startsWith('/crew/personal') },
    { href: '/crew/requests', ic: '📥', label: labels.requests, on: p.startsWith('/crew/requests') || p.startsWith('/crew/jobs'), badge: requests },
    { href: '/crew/add', ic: '➕', label: labels.addMine, on: p.startsWith('/crew/add') },
  ];
  return (
    <nav className="tabs">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} className={t.on ? 'on' : ''}>
          <span className="ic">{t.ic}</span>
          {t.label}
          {t.badge ? <> <span className="badge">{t.badge}</span></> : null}
        </Link>
      ))}
    </nav>
  );
}
