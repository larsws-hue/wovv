'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, ClipboardList, Users, Package, CornerDownLeft, ArrowRight, Settings } from 'lucide-react';
import { deliveredValue, orderType, type PortalOrder, type Product } from './portal-model';

type Customer = { id:string; name:string; organizationNumber?:string; contactPerson?:string; email?:string; phone?:string; city?:string; customerType?:'business'|'private' };
export type SearchPage = { key:string; label:string; area:string; href?:string };

type Hit =
  | { kind:'page'; id:string; title:string; sub:string; page:SearchPage }
  | { kind:'order'; id:string; title:string; sub:string; order:PortalOrder; status:string }
  | { kind:'customer'; id:string; title:string; sub:string; customer:Customer }
  | { kind:'product'; id:string; title:string; sub:string; product:Product };

const norm = (s:unknown) => String(s ?? '').toLocaleLowerCase('nb-NO').replace(/#/g, '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').trim();
const statusLabel = (s?:string) => s==='sent' ? 'Sendt' : s==='picked' ? 'Plukket' : 'Ubehandlet';
const money = (ore:number) => new Intl.NumberFormat('nb-NO', { style:'currency', currency:'NOK' }).format(ore/100);
const dateText = (d:string) => { const [y,m,day] = d.split('-'); return y && m && day ? `${day}.${m}.${y}` : d; };

/** Score a hit: lower is better, -1 means no match. Every word must match one of the fields. */
function score(q:string[], primary:(string|undefined)[], secondary:(string|undefined)[]):number {
  if (!q.length) return 0;
  const p = primary.map(norm), s = secondary.map(norm);
  let total = 0;
  for (const w of q) {
    if (p.some(f => f === w)) total += 0;
    else if (p.some(f => f.startsWith(w))) total += 1;
    else if (p.some(f => f.split(/[\s\-·/]+/).some(part => part.startsWith(w)))) total += 2;
    else if (p.some(f => f.includes(w))) total += 3;
    else if (s.some(f => f.includes(w))) total += 5;
    else return -1;
  }
  return total;
}

export function isMac() { return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent); }

export default function QuickSearch<C extends Customer>({ open, onClose, orders, customers, products, pages, onOpenOrder, onOpenCustomer, onOpenProduct, onOpenPage }:{
  open:boolean; onClose:()=>void; orders:PortalOrder[]; customers:C[]; products:Product[]; pages:SearchPage[];
  onOpenOrder:(o:PortalOrder)=>void; onOpenCustomer:(c:C)=>void; onOpenProduct:(p:Product)=>void; onOpenPage:(p:SearchPage)=>void;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => { if (open) { setQuery(''); setActive(0); requestAnimationFrame(() => input.current?.focus()); } }, [open]);

  const groups = useMemo(() => {
    const words = norm(query).split(/\s+/).filter(Boolean);
    const best:Record<string, number> = {};
    const rank = <T extends Hit>(items:{hit:T; s:number; tie:number}[], max:number) => {
      const top = items.filter(x => x.s >= 0).sort((a, b) => a.s - b.s || b.tie - a.tie).slice(0, max);
      if (top[0]) best[top[0].hit.kind] = top[0].s;
      return top.map(x => x.hit);
    };

    const pageHits = rank(pages.map(p => ({ hit:{ kind:'page', id:'p-'+p.key, title:p.label, sub:p.area, page:p } as Hit, s:score(words, [p.label], [p.area]), tie:0 })), words.length ? 4 : 0);

    const sortedOrders = [...orders].sort((a, b) => (b.orderDate || '').localeCompare(a.orderDate || ''));
    const orderHits = rank(sortedOrders.map((o, i) => {
      const priv = orderType(o) === 'private';
      const who = priv ? 'Privatsalg' : (o.customer || 'Uten kunde');
      return {
        hit:{ kind:'order', id:'o-'+o.id, title:`Ordre ${o.orderNumber || '(uten nummer)'}`, sub:`${who} · ${dateText(o.orderDate)} · ${money(deliveredValue(o))}`, order:o, status:o.status || 'unprocessed' } as Hit,
        s:score(words, [o.orderNumber, priv ? '' : o.customer], [statusLabel(o.status), priv ? 'privat privatsalg' : 'bedrift', dateText(o.orderDate), o.trackingNumber, o.carrier, o.note, ...o.lines.flatMap(l => [l.sku, l.name])]),
        tie:-i,
      };
    }), words.length ? 6 : 5);

    const customerHits = rank(customers.map(c => ({
      hit:{ kind:'customer', id:'c-'+c.id, title:c.name || '(uten navn)', sub:[c.organizationNumber && 'Org.nr. '+c.organizationNumber, c.contactPerson, c.city].filter(Boolean).join(' · ') || 'Kunde', customer:c } as Hit,
      s:score(words, [c.name, c.organizationNumber || ''], [c.contactPerson, c.email, c.phone, c.city]), tie:0,
    })), words.length ? 4 : 0);

    const productHits = rank(products.map(p => ({
      hit:{ kind:'product', id:'v-'+p.sku, title:p.name || p.sku, sub:[p.sku, p.ean && 'EAN '+p.ean, p.location && 'Plass '+p.location].filter(Boolean).join(' · '), product:p } as Hit,
      s:score(words, [p.sku, p.name, p.ean || ''], [p.location, p.note]), tie:0,
    })), words.length ? 5 : 0);

    let g:{ title:string; items:Hit[]; s:number }[] = [];
    if (orderHits.length) g.push({ title:words.length ? 'Ordre' : 'Siste ordre', items:orderHits, s:best.order ?? 0 });
    if (customerHits.length) g.push({ title:'Kunder', items:customerHits, s:best.customer ?? 0 });
    if (productHits.length) g.push({ title:'Varer', items:productHits, s:best.product ?? 0 });
    if (pageHits.length) g.push({ title:'Sider', items:pageHits, s:(best.page ?? 0) + 0.5 });
    g = g.map((x, i) => ({ ...x, i })).sort((a, b) => a.s - b.s || a.i - b.i);
    if (!words.length) g.push({ s:99, title:'Gå til', items:pages.slice(0, 6).map(p => ({ kind:'page', id:'p-'+p.key, title:p.label, sub:p.area, page:p } as Hit)) });
    return g;
  }, [query, orders, customers, products, pages]);

  const flat = useMemo(() => groups.flatMap(g => g.items), [groups]);
  useEffect(() => { setActive(0); }, [query]);
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block:'nearest' }); }, [active]);

  function choose(hit?:Hit) {
    if (!hit) return;
    onClose();
    if (hit.kind === 'order') onOpenOrder(hit.order);
    else if (hit.kind === 'customer') onOpenCustomer(hit.customer as C);
    else if (hit.kind === 'product') onOpenProduct(hit.product);
    else onOpenPage(hit.page);
  }

  function onKey(e:React.KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => Math.min(flat.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(0, a - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(flat[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); onClose(); }
  }

  if (!open) return null;
  let index = -1;
  return <div className="qs-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="qs-dialog" role="dialog" aria-modal="true" aria-label="Hurtigsøk" onKeyDown={onKey}>
      <div className="qs-input">
        <Search size={19} aria-hidden="true"/>
        <input ref={input} autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Søk etter ordre, kunde, vare eller side …" aria-label="Søk" role="combobox" aria-expanded="true" aria-controls="qs-results" aria-activedescendant={flat[active] ? 'qs-'+flat[active].id : undefined} autoComplete="off" spellCheck={false} enterKeyHint="go"/>
        <button type="button" className="qs-esc" onClick={onClose}><span className="qs-esc-key">Esc</span><span className="qs-esc-text">Avbryt</span></button>
      </div>
      <div className="qs-results" id="qs-results" role="listbox" ref={list}>
        {flat.length === 0 && <p className="qs-empty">Ingen treff på «{query}».</p>}
        {groups.map(g => <div key={g.title} className="qs-group" role="group" aria-label={g.title}>
          <p className="qs-group-title">{g.title}</p>
          {g.items.map(hit => { index++; const i = index; const Icon = hit.kind === 'order' ? ClipboardList : hit.kind === 'customer' ? Users : hit.kind === 'product' ? Package : hit.page.href ? Settings : ArrowRight;
            return <button key={hit.id} id={'qs-'+hit.id} data-index={i} type="button" role="option" aria-selected={i === active} className={'qs-item' + (i === active ? ' is-active' : '')} onMouseMove={() => { if (active !== i) setActive(i); }} onClick={() => choose(hit)}>
              <span className="qs-icon"><Icon size={17} strokeWidth={1.8}/></span>
              <span className="qs-text"><strong>{hit.title}</strong><small>{hit.sub}</small></span>
              {hit.kind === 'order' && <span className={'qs-status ' + hit.status}>{statusLabel(hit.status)}</span>}
              {i === active && <CornerDownLeft size={15} className="qs-enter" aria-hidden="true"/>}
            </button>; })}
        </div>)}
      </div>
      <div className="qs-foot"><span><kbd>↑</kbd><kbd>↓</kbd> velg</span><span><kbd>Enter</kbd> åpne</span><span><kbd>Esc</kbd> lukk</span></div>
    </div>
  </div>;
}
