'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const links = [
  ['/admin', 'Home'],
  ['/admin/calendar', 'Calendar'],
  ['/admin/jobs', 'Jobs'],
  ['/admin/clients', 'Clients'],
  ['/admin/crews', 'Crews'],
  ['/admin/settings', 'Settings'],
];

export default function AdminNav({ unseen }: { unseen: number }) {
  const p = usePathname();
  return (
    <>
      <span className="brand">ATX Cleaning</span>
      {links.map(([href, label]) => {
        const on = href === '/admin' ? p === '/admin' : p.startsWith(href);
        return (
          <Link key={href} href={href} className={on ? 'on' : ''}>
            {label}
            {href === '/admin' && unseen > 0 && <> <span className="badge">{unseen}</span></>}
          </Link>
        );
      })}
    </>
  );
}
