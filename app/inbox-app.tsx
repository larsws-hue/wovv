'use client';
import { useEffect, useState } from 'react';
import { FileText, RefreshCw, Archive, RotateCcw, ScanText, ShieldAlert } from 'lucide-react';

type Attachment = { id: string; name: string; bytes: number };
type InboxMessage = {
  id: string; from_address: string; from_name: string; subject: string; received_at: number;
  verified: number; status: 'new' | 'done' | 'archived'; order_id: string | null; handled_by: string; updated_at: number;
  attachments: Attachment[];
};
type InboxData = {
  configured: boolean; address: string | null; allowed: string[];
  state: { last_poll_at: number | null; last_ok_at: number | null; last_error: string };
  counts: Record<string, number>; messages: InboxMessage[];
};
type Tab = 'new' | 'done' | 'archived';

const when = (ms: number | null) =>
  ms ? new Intl.DateTimeFormat('nb-NO', { timeZone: 'Europe/Oslo', dateStyle: 'short', timeStyle: 'short' }).format(ms) : '—';

export default function InboxApp({ onInterpret, onOpenOrderId, onCountChange }: {
  onInterpret: (file: File, inboxId: string) => void;
  onOpenOrderId: (orderId: string) => void;
  onCountChange: (n: number) => void;
}) {
  const [tab, setTab] = useState<Tab>('new');
  const [data, setData] = useState<InboxData | null>(null);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  async function load(refresh = false, which: Tab = tab) {
    try {
      const res = await fetch(`/api/inbox?status=${which}${refresh ? '&refresh=1' : ''}`, { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Kunne ikke hente innboksen.');
      setData(body);
      onCountChange(body.counts?.new || 0);
    } catch (e) { setMessage({ text: (e as Error).message, error: true }); }
  }
  useEffect(() => { void load(true, tab); }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  async function post(payload: object) {
    const res = await fetch('/api/inbox', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || 'Noe gikk galt.');
    return body;
  }

  async function check() {
    setBusy('check'); setMessage(null);
    try {
      const r = await post({ action: 'check' });
      setMessage({ text: r.imported ? `${r.imported} ny(e) epost(er) hentet.` : 'Ingen nye eposter.' + (r.rejected ? ` ${r.rejected} fra ukjent avsender ble lagt i mappen «Wovv-avvist».` : '') });
      await load(false);
    } catch (e) { setMessage({ text: (e as Error).message, error: true }); await load(false); }
    finally { setBusy(''); }
  }

  async function interpret(m: InboxMessage, a: Attachment) {
    setBusy(a.id); setMessage(null);
    try {
      const res = await fetch(`/api/inbox?attachment=${a.id}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('Vedlegget kunne ikke hentes.');
      const blob = await res.blob();
      onInterpret(new File([blob], a.name, { type: 'application/pdf' }), m.id);
    } catch (e) { setMessage({ text: (e as Error).message, error: true }); setBusy(''); }
  }

  async function setStatus(m: InboxMessage, action: 'archive' | 'restore') {
    setBusy(m.id); setMessage(null);
    try { await post({ action, id: m.id }); await load(false); }
    catch (e) { setMessage({ text: (e as Error).message, error: true }); }
    finally { setBusy(''); }
  }

  const counts = data?.counts || {};
  const tabs: [Tab, string][] = [['new', 'Venter'], ['done', 'Lest inn'], ['archived', 'Arkivert']];

  return <section className="overview operations inbox">
    <div className="heading">
      <div>
        <p className="eyebrow">WOVV · SAMARBEIDSPORTAL</p>
        <h1>Innboks</h1>
        <p>{data?.address ? <>Send eller videresend PetXL-ordre til <strong>{data.address}</strong>. PDF-vedleggene havner her og venter på å bli tolket.</> : 'Eposter med ordre-PDF havner her og venter på å bli tolket.'}</p>
      </div>
      <button className="secondary" disabled={!!busy || !data?.configured} onClick={() => void check()}>
        <RefreshCw size={17} className={busy === 'check' ? 'spin' : ''} /> {busy === 'check' ? 'Henter …' : 'Sjekk epost nå'}
      </button>
    </div>

    {message && <p className={`inbox-msg${message.error ? ' error' : ''}`} role="status">{message.text}</p>}

    {data && !data.configured && <div className="panel op-panel"><h2>Ikke koblet til epost ennå</h2><p className="muted">Innboksen er klar, men den er ikke koblet til en epostkonto. Når kontoen er satt opp, hentes nye eposter automatisk.</p></div>}

    {data?.configured && <p className="inbox-status muted">
      Sist sjekket {when(data.state.last_poll_at)}
      {data.state.last_error && data.state.last_poll_at !== data.state.last_ok_at ? <span className="inbox-err"> · Feil ved siste henting: {data.state.last_error}</span> : null}
      {data.allowed.length ? <> · Godtar eposter fra {data.allowed.join(', ')}</> : <span className="inbox-err"> · Ingen godkjente avsendere er satt opp</span>}
    </p>}

    <div className="inbox-tabs" role="tablist">
      {tabs.map(([key, label]) => <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>
        {label}{counts[key] ? <small>{counts[key]}</small> : null}
      </button>)}
    </div>

    <div className="panel op-panel inbox-list">
      {!data && <p>Laster …</p>}
      {data && !data.messages.length && <p className="muted">{tab === 'new' ? 'Ingen eposter venter. Nye PetXL-ordre dukker opp her.' : tab === 'done' ? 'Ingen eposter er lest inn ennå.' : 'Ingen arkiverte eposter.'}</p>}
      {data?.messages.map(m => <article key={m.id} className="inbox-item">
        <div className="inbox-meta">
          <strong>{m.subject || '(uten emne)'}</strong>
          <span>{m.from_name ? `${m.from_name} · ` : ''}{m.from_address} · {when(m.received_at)}</span>
          {!m.verified && <span className="inbox-warn"><ShieldAlert size={14} /> Avsenderen kunne ikke verifiseres. Kontroller at eposten er ekte.</span>}
          {m.status === 'done' && <span>Lest inn av {m.handled_by || 'ukjent'} {when(m.updated_at)} · <button className="linkbutton" onClick={() => m.order_id && onOpenOrderId(m.order_id)}>Åpne ordren</button></span>}
          {m.status === 'archived' && <span>Arkivert av {m.handled_by || 'ukjent'} {when(m.updated_at)}</span>}
        </div>
        <div className="inbox-files">
          {!m.attachments.length && <span className="muted">Ingen PDF-vedlegg</span>}
          {m.attachments.map(a => <div key={a.id} className="inbox-file">
            <a href={`/api/inbox?attachment=${a.id}`} target="_blank" rel="noreferrer"><FileText size={16} /> {a.name}</a>
            <small>{Math.ceil(a.bytes / 1024)} kB</small>
            {m.status === 'new' && <button className="primary" disabled={!!busy} onClick={() => void interpret(m, a)}><ScanText size={16} /> {busy === a.id ? 'Åpner …' : 'Tolk'}</button>}
          </div>)}
        </div>
        <div className="inbox-actions">
          {m.status === 'new' && <button className="secondary" disabled={!!busy} onClick={() => void setStatus(m, 'archive')}><Archive size={16} /> Arkiver</button>}
          {m.status === 'archived' && <button className="secondary" disabled={!!busy} onClick={() => void setStatus(m, 'restore')}><RotateCcw size={16} /> Flytt til venter</button>}
        </div>
      </article>)}
    </div>
  </section>;
}
