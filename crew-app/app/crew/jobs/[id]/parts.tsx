'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

export function Timer({ since }: { since: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  const hh = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return <div className="timer">{hh}:{mm}:{ss}</div>;
}

export function SuggestForm({ id, action, labels, defaultDate }: {
  id: number; action: any; defaultDate: string;
  labels: { date: string; time: string; addTime: string; note: string; sendTimes: string };
}) {
  const [n, setN] = useState(2);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="grid2" style={{ gridTemplateColumns: '1.3fr 1fr', marginBottom: '.5rem' }}>
          <div><label className="small">{i + 1}. {labels.date}</label><input type="date" name="date" defaultValue={i === 0 ? defaultDate : ''} required={i === 0} /></div>
          <div><label className="small">{labels.time}</label><input type="time" name="time" step={900} required={i === 0} /></div>
        </div>
      ))}
      {n < 4 && <button type="button" className="secondary small" onClick={() => setN(n + 1)}>+ {labels.addTime}</button>}
      <div className="field" style={{ marginTop: '.75rem' }}><label className="small">{labels.note}</label><input name="note" /></div>
      <button className="big secondary">{labels.sendTimes}</button>
    </form>
  );
}

export function DoneButton({ id, action, label, confirmLabel }: { id: number; action: any; label: string; confirmLabel: string }) {
  const [ask, setAsk] = useState(false);
  if (!ask) return <button className="big" type="button" onClick={() => setAsk(true)}>✓ {label}</button>;
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <p style={{ textAlign: 'center', fontWeight: 600 }}>{confirmLabel}</p>
      <div className="grid2" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <button type="button" className="secondary big" onClick={() => setAsk(false)}>✕</button>
        <button className="big">✓ {label}</button>
      </div>
    </form>
  );
}

/** Shrinks each photo on the phone (max 1600px JPEG) before uploading, so it's quick on cell data. */
async function shrink(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((res) => c.toBlob((b) => res(b || file), 'image/jpeg', 0.8));
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function PhotoUpload({ id, label, uploading }: { id: number; label: string; uploading: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(0);
  const [err, setErr] = useState('');
  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    setErr('');
    setBusy(files.length);
    for (const f of files) {
      const body = new FormData();
      body.append('job_id', String(id));
      body.append('photo', await shrink(f), 'photo.jpg');
      const r = await fetch('/api/photos/upload', { method: 'POST', body });
      if (!r.ok) setErr(`Upload failed (${r.status})`);
      setBusy((b) => b - 1);
    }
    router.refresh();
  }
  return (
    <div>
      <label className="btn secondary big" style={{ cursor: 'pointer' }}>
        📷 {busy ? `${uploading} (${busy})` : label}
        <input type="file" accept="image/*" multiple onChange={onChange} style={{ display: 'none' }} disabled={busy > 0} />
      </label>
      {err && <div className="flash err" style={{ marginTop: '.5rem' }}>{err}</div>}
    </div>
  );
}
