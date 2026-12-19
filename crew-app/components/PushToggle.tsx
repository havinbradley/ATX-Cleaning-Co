'use client';
import { useEffect, useState } from 'react';
import { savePushSub, removePushSub, testPush } from '@/app/actions/push';

type State = 'loading' | 'unsupported' | 'ios-install' | 'off' | 'on' | 'denied';

const T = {
  en: {
    off: 'Get a notification on this phone when you have a new job or a change.',
    turnOn: 'Turn on notifications',
    on: 'Notifications are on for this phone.',
    test: 'Send a test',
    turnOff: 'Turn off',
    sent: 'Sent. It should pop up in a few seconds.',
    notSent: 'Couldn’t send. Try turning notifications off and on again.',
    denied: 'Notifications are blocked for this site. Turn them on in your phone’s settings, then come back.',
    ios: 'To get notifications on iPhone: tap the Share button in Safari, choose “Add to Home Screen”, then open the app from your home screen and come back here.',
    unsupported: 'This browser can’t show notifications.',
  },
  es: {
    off: 'Recibe una notificación en este teléfono cuando tengas un trabajo nuevo o un cambio.',
    turnOn: 'Activar notificaciones',
    on: 'Las notificaciones están activadas en este teléfono.',
    test: 'Enviar prueba',
    turnOff: 'Desactivar',
    sent: 'Enviada. Debe aparecer en unos segundos.',
    notSent: 'No se pudo enviar. Desactiva y vuelve a activar las notificaciones.',
    denied: 'Las notificaciones están bloqueadas para este sitio. Actívalas en los ajustes del teléfono y vuelve.',
    ios: 'Para recibir notificaciones en iPhone: toca Compartir en Safari, elige “Agregar a pantalla de inicio”, abre la app desde ahí y vuelve aquí.',
    unsupported: 'Este navegador no puede mostrar notificaciones.',
  },
};

function keyToBytes(b64: string) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export default function PushToggle({ publicKey, lang = 'en', compact = false }: { publicKey: string; lang?: string; compact?: boolean }) {
  const t = T[lang === 'es' ? 'es' : 'en'];
  const [state, setState] = useState<State>('loading');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    (async () => {
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone;
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        setState(ios && !standalone ? 'ios-install' : 'unsupported');
        return;
      }
      const reg = await navigator.serviceWorker.register('/sw.js');
      if (Notification.permission === 'denied') return setState('denied');
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await savePushSub(sub.toJSON() as any); // keep it linked to whoever is logged in
        setState('on');
      } else setState('off');
    })().catch(() => setState('unsupported'));
  }, []);

  async function turnOn() {
    setBusy(true); setMsg('');
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { setState(perm === 'denied' ? 'denied' : 'off'); return; }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) });
      await savePushSub(sub.toJSON() as any);
      setState('on');
    } catch {
      setMsg(t.notSent);
    } finally { setBusy(false); }
  }

  async function turnOff() {
    setBusy(true); setMsg('');
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) { await removePushSub(sub.endpoint); await sub.unsubscribe(); }
    setState('off'); setBusy(false);
  }

  async function test() {
    setBusy(true);
    const r = await testPush();
    setMsg(r.sent ? t.sent : t.notSent);
    setBusy(false);
  }

  if (state === 'loading') return null;
  if (compact && state === 'on') return null;
  if (compact && state === 'unsupported') return null;

  return (
    <div className="card push">
      {state === 'off' && <>
        <p>🔔 {t.off}</p>
        <button disabled={busy} onClick={turnOn}>{t.turnOn}</button>
      </>}
      {state === 'on' && <>
        <p>🔔 {t.on}</p>
        <div className="row">
          <button className="small secondary" disabled={busy} onClick={test}>{t.test}</button>
          <button className="small secondary" disabled={busy} onClick={turnOff}>{t.turnOff}</button>
        </div>
      </>}
      {state === 'ios-install' && <p>🔔 {t.ios}</p>}
      {state === 'denied' && <p>🔔 {t.denied}</p>}
      {state === 'unsupported' && <p>{t.unsupported}</p>}
      {msg && <p className="muted small">{msg}</p>}
    </div>
  );
}
