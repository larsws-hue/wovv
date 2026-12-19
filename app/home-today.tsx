'use client';
import { useEffect, useState } from 'react';
import { Inbox, ClipboardList, Truck, Boxes, ChevronRight } from 'lucide-react';
import { aggregateStock, type InventoryData, type PortalOrder } from './portal-model';

type InboxItem = { id: string; subject: string; from_address: string; source: 'email' | 'shipmondo'; received_at: number; payload: { totalInclVatOre: number } | null };
type Low = { sku: string; name: string; available: number; minimum: number };

const kr = (ore: number) => new Intl.NumberFormat('nb-NO', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(ore / 100);
const dayMs = 86400_000;
const ageDays = (date: string) => Math.floor((Date.now() - Date.parse(date + 'T12:00:00')) / dayMs);
const dateLabel = (date: string) => new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'short' }).format(new Date(date + 'T12:00:00'));
const timeLabel = (ms: number) => new Intl.DateTimeFormat('nb-NO', { timeZone: 'Europe/Oslo', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }).format(ms);

function greeting() {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Oslo', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
  return h < 5 ? 'God natt' : h < 10 ? 'God morgen' : h < 17 ? 'Hei' : 'God kveld';
}

export default function HomeToday({ userName, orders, inboxCount, onOpenOrder, onNavigate, onMarkSent, onPickOrder }: {
  onPickOrder?: (o: PortalOrder) => void;
  userName: string;
  orders: PortalOrder[];
  inboxCount: number;
  onOpenOrder: (o: PortalOrder) => void;
  onNavigate: (view: 'inbox' | 'orders' | 'inventory') => void;
  onMarkSent: (o: PortalOrder) => void;
}) {
  const [inbox, setInbox] = useState<InboxItem[]>([]);
  const [low, setLow] = useState<Low[] | null>(null);

  useEffect(() => {
    fetch('/api/inbox?status=new', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(b => { if (b) setInbox(b.messages || []); }).catch(() => {});
  }, [inboxCount]);
  useEffect(() => {
    fetch('/api/inventory', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then((data: InventoryData | null) => {
      if (!data) return;
      const stock = aggregateStock(data, orders);
      setLow(data.products.filter(p => (p.minimumStock || 0) > 0).map(p => {
        const row = stock.find(r => r.sku === p.sku.toUpperCase() || r.sku === p.sku);
        return { sku: p.sku, name: p.name, available: row?.available ?? 0, minimum: p.minimumStock || 0 };
      }).filter(x => x.available < x.minimum).sort((a, b) => a.available / a.minimum - b.available / b.minimum));
    }).catch(() => {});
  }, [orders]);

  const toPick = orders.filter(o => (o.status || 'unprocessed') === 'unprocessed').sort((a, b) => a.orderDate.localeCompare(b.orderDate));
  const toSend = orders.filter(o => o.status === 'picked').sort((a, b) => a.orderDate.localeCompare(b.orderDate));
  const total = inboxCount + toPick.length + toSend.length + (low?.length ?? 0);
  const today = new Intl.DateTimeFormat('nb-NO', { timeZone: 'Europe/Oslo', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  const firstName = userName.split(' ')[0];

  type Row = { key: string; tag: string; tone: string; title: string; sub: string; action: string; run: () => void };
  const rows: Row[] = [
    ...inbox.slice(0, 3).map(m => ({
      key: 'i' + m.id, tag: 'Innboks', tone: 'inbox',
      title: m.source === 'shipmondo' ? `Shipmondo ${m.subject.replace(/^Ordre /, '')}${m.payload ? ' · ' + kr(m.payload.totalInclVatOre) : ''}` : m.subject || '(uten emne)',
      sub: m.source === 'shipmondo' ? 'Privatordre venter på å bli opprettet' : `Fra ${m.from_address} · ${timeLabel(m.received_at)}`,
      action: m.source === 'shipmondo' ? 'Opprett' : 'Tolk', run: () => onNavigate('inbox'),
    })),
    ...toPick.slice(0, 4).map(o => {
      const age = ageDays(o.orderDate);
      return { key: 'p' + o.id, tag: 'Plukk', tone: 'pick', title: `${o.customer} · ${o.orderNumber}`, sub: `${o.lines.length ? o.lines.reduce((n, l) => n + l.ordered, 0) + ' stk · ' : ''}bestilt ${dateLabel(o.orderDate)}${age >= 2 ? ` · ${age} dager` : ''}`, action: o.lines.length && onPickOrder && !o.invoiceId ? 'Plukk' : 'Åpne', run: () => (o.lines.length && onPickOrder && !o.invoiceId ? onPickOrder(o) : onOpenOrder(o)) };
    }),
    ...toSend.slice(0, 3).map(o => ({ key: 's' + o.id, tag: 'Send', tone: 'send', title: `${o.customer} · ${o.orderNumber}`, sub: 'Plukket – klar til sending', action: 'Merk sendt', run: () => onMarkSent(o) })),
    ...(low && low.length ? [{ key: 'low', tag: 'Lager', tone: 'stock', title: `${low[0].name} – ${Math.max(0, low[0].available)} tilgjengelig (min. ${low[0].minimum})`, sub: low.length > 1 ? `+ ${low.length - 1} andre varer under minimum` : 'Under minimumsbeholdning', action: 'Se lager', run: () => onNavigate('inventory') }] : []),
  ];

  const cards = [
    { label: 'Innboks', value: inboxCount, sub: inboxCount ? 'venter på tolking' : 'tom', icon: Inbox, tone: 'inbox', go: () => onNavigate('inbox') },
    { label: 'Skal plukkes', value: toPick.length, sub: toPick[0] ? `eldste fra ${dateLabel(toPick[0].orderDate)}` : 'alt er plukket', icon: ClipboardList, tone: 'pick', go: () => onNavigate('orders') },
    { label: 'Klar til sending', value: toSend.length, sub: 'plukket, ikke sendt', icon: Truck, tone: 'send', go: () => onNavigate('orders') },
    { label: 'Lite på lager', value: low?.length ?? '–', sub: 'under minimum', icon: Boxes, tone: 'stock', go: () => onNavigate('inventory') },
  ];

  return <section className="today">
    <div className="today-head">
      <div>
        <p className="today-date">{today}</p>
        <h1>{greeting()}, {firstName}</h1>
        <p className="today-sub">{total === 0 ? 'Ingenting venter akkurat nå.' : `${total} ${total === 1 ? 'ting venter' : 'ting venter'} på deg.`}</p>
      </div>
    </div>
    <div className="today-cards">
      {cards.map(c => <button key={c.label} className={'today-card ' + c.tone} onClick={c.go}>
        <span className="today-card-top">{c.label}<c.icon size={17} aria-hidden="true" /></span>
        <strong>{c.value}</strong>
        <small>{c.sub}</small>
      </button>)}
    </div>
    <section className="today-actions panel">
      <div className="today-actions-head"><h2>Trenger handling</h2><button className="linkbutton" onClick={() => onNavigate('orders')}>Alle ordre <ChevronRight size={15} aria-hidden="true" /></button></div>
      {rows.length === 0 ? <p className="today-empty">Alt er unnagjort. Nye ordre og eposter dukker opp her.</p> :
        rows.map(r => <div className="today-row" key={r.key}>
          <span className={'today-tag ' + r.tone}>{r.tag}</span>
          <span className="today-row-text"><strong>{r.title}</strong><small>{r.sub}</small></span>
          <button className="secondary" onClick={r.run}>{r.action}</button>
        </div>)}
    </section>
  </section>;
}
