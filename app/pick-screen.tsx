'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Camera, CameraOff, Check, Minus, Plus, ScanLine, CircleAlert, MapPin } from 'lucide-react';
import { isPrivateTotal, normalizeSku, type PortalOrder, type Product } from './portal-model';

type Feedback = { tone:'ok'|'warn'|'error'; text:string; lineId?:string; at:number };

const digits = (s:string) => s.replace(/\D/g, '');
const stripZeros = (s:string) => s.replace(/^0+/, '');

/** Short beep: high for OK, low for errors. Fails silently where audio is not allowed. */
let audio:AudioContext|null = null;
function beep(ok:boolean) {
  try {
    audio ??= new (window.AudioContext || (window as unknown as { webkitAudioContext:typeof AudioContext }).webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = ok ? 1250 : 330; o.type = ok ? 'sine' : 'square';
    g.gain.setValueAtTime(0.12, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + (ok ? 0.12 : 0.3));
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + (ok ? 0.12 : 0.3));
  } catch { /* ingen lyd */ }
  try { navigator.vibrate?.(ok ? 40 : [90, 60, 90]); } catch { /* ingen vibrasjon */ }
}

/** Where the pick count starts: a saved partial pick resumes, a pre-filled «levert» starts from 0. */
function startCount(order:PortalOrder, l:PortalOrder['lines'][number]) {
  if (isPrivateTotal(order)) return l.picked ? l.ordered : 0;
  if (l.picked) return l.delivered;
  return l.delivered < l.ordered ? Math.max(0, l.delivered) : 0;
}

export default function PickScreen({ order, products, onClose, onSaved }:{
  order:PortalOrder; products:Product[]; onClose:()=>void; onSaved:(o:PortalOrder, finished:boolean)=>void;
}) {
  const priv = isPrivateTotal(order);
  const storeKey = 'wovv-pick:' + order.id + ':' + (order.updatedAt ?? 0);
  const [counts, setCounts] = useState<Record<string, number>>(() => {
    const base = Object.fromEntries(order.lines.map(l => [l.id, startCount(order, l)]));
    try { const saved = JSON.parse(localStorage.getItem(storeKey) || 'null'); if (saved && typeof saved === 'object') for (const l of order.lines) if (Number.isInteger(saved[l.id])) base[l.id] = Math.min(l.ordered, Math.max(0, saved[l.id])); } catch { /* ingen lagret fremdrift */ }
    return base;
  });
  const [feedback, setFeedback] = useState<Feedback|null>(null);
  const [code, setCode] = useState('');
  const [camera, setCamera] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [flash, setFlash] = useState<string|null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const lastScan = useRef<{ code:string; at:number }>({ code:'', at:0 });
  const countsRef = useRef(counts);
  useEffect(() => { countsRef.current = counts; }, [counts]);

  useEffect(() => { try { localStorage.setItem(storeKey, JSON.stringify(counts)); } catch { /* full eller blokkert */ } }, [counts, storeKey]);
  useEffect(() => { const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = prev; }; }, []);

  const productBySku = useMemo(() => new Map(products.map(p => [normalizeSku(p.sku), p])), [products]);
  const lines = useMemo(() => order.lines.map(l => {
    const p = productBySku.get(normalizeSku(l.sku));
    return { ...l, location:p?.location?.trim() || '', ean:p?.ean?.trim() || '', productName:p?.name };
  }), [order.lines, productBySku]);
  const sorted = useMemo(() => [...lines].sort((a, b) =>
    (a.location ? 0 : 1) - (b.location ? 0 : 1) || a.location.localeCompare(b.location, 'nb-NO', { numeric:true }) || a.sku.localeCompare(b.sku, 'nb-NO', { numeric:true })), [lines]);
  const remaining = sorted.filter(l => (counts[l.id] ?? 0) < l.ordered);
  const done = sorted.filter(l => (counts[l.id] ?? 0) >= l.ordered);
  const totalOrdered = lines.reduce((n, l) => n + l.ordered, 0);
  const totalPicked = lines.reduce((n, l) => n + Math.min(l.ordered, counts[l.id] ?? 0), 0);

  const setCount = (id:string, n:number) => setCounts(c => ({ ...c, [id]:n }));

  /** Match a scanned or typed code against the order's lines: SKU, customer SKU or EAN. */
  const handleCode = useCallback((raw:string) => {
    const value = raw.trim();
    if (!value) return;
    const sku = normalizeSku(value), num = stripZeros(digits(value));
    const matches = lines.filter(l =>
      normalizeSku(l.sku) === sku || (l.customerSku && normalizeSku(l.customerSku) === sku) ||
      (num.length >= 8 && digits(value) === value.replace(/\s/g, '') && l.ean && stripZeros(digits(l.ean)) === num));
    const now = Date.now();
    if (!matches.length) {
      const other = products.find(p => normalizeSku(p.sku) === sku || (num.length >= 8 && p.ean && stripZeros(digits(p.ean)) === num));
      beep(false);
      setFeedback({ tone:'error', text: other ? `${other.name} (${other.sku}) er ikke i denne ordren.` : `Fant ingen vare med koden ${value}.`, at:now });
      return;
    }
    const line = matches.find(l => (countsRef.current[l.id] ?? 0) < l.ordered) ?? matches[0];
    const current = countsRef.current[line.id] ?? 0;
    if (current >= line.ordered) {
      beep(false);
      setFeedback({ tone:'warn', text:`Alle ${line.ordered} av ${line.name} er allerede plukket.`, lineId:line.id, at:now });
      return;
    }
    const next = current + 1;
    setCount(line.id, next);
    beep(true);
    setFlash(line.id); setTimeout(() => setFlash(f => f === line.id ? null : f), 700);
    setFeedback({ tone:'ok', text: next >= line.ordered ? `${line.name} – ferdig (${next}/${line.ordered})` : `+1 ${line.name} (${next}/${line.ordered})`, lineId:line.id, at:now });
  }, [lines, products]);

  // Hardware scanners (USB/Bluetooth) type the code fast and end with Enter. Catch that anywhere on the screen.
  useEffect(() => {
    let buf = '', last = 0;
    const onKey = (e:KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      const now = Date.now();
      if (now - last > 80) buf = '';
      last = now;
      if (e.key === 'Enter') { if (buf.length >= 3) { e.preventDefault(); handleCode(buf); } buf = ''; }
      else if (e.key.length === 1) buf += e.key;
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleCode]);

  // Camera scanning: the browser's own barcode reader where it exists, otherwise ZXing.
  useEffect(() => {
    if (!camera) return;
    let stopped = false, stream:MediaStream|null = null, timer = 0;
    let zxingStop:(() => void) | null = null;
    const onHit = (text:string) => {
      const now = Date.now();
      if (text === lastScan.current.code && now - lastScan.current.at < 1500) return;
      lastScan.current = { code:text, at:now };
      handleCode(text);
    };
    (async () => {
      setCameraError('');
      try {
        const Detector = (window as unknown as { BarcodeDetector?: { new(o:{formats:string[]}):{ detect(v:HTMLVideoElement):Promise<{rawValue:string}[]> }; getSupportedFormats?():Promise<string[]> } }).BarcodeDetector;
        const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'];
        const supported = Detector?.getSupportedFormats ? await Detector.getSupportedFormats().catch(() => []) : [];
        if (Detector && supported.includes('ean_13')) {
          stream = await navigator.mediaDevices.getUserMedia({ video:{ facingMode:{ ideal:'environment' }, width:{ ideal:1280 } }, audio:false });
          if (stopped || !video.current) return;
          video.current.srcObject = stream; await video.current.play();
          const detector = new Detector({ formats:formats.filter(f => supported.includes(f)) });
          const loop = async () => {
            if (stopped || !video.current) return;
            try { const found = await detector.detect(video.current); if (found[0]?.rawValue) onHit(found[0].rawValue); } catch { /* neste bilde */ }
            timer = window.setTimeout(loop, 120);
          };
          void loop();
        } else {
          const { BrowserMultiFormatReader } = await import('@zxing/browser');
          if (stopped || !video.current) return;
          const reader = new BrowserMultiFormatReader();
          const controls = await reader.decodeFromConstraints({ video:{ facingMode:{ ideal:'environment' } }, audio:false }, video.current, result => { if (result) onHit(result.getText()); });
          if (stopped) controls.stop(); else zxingStop = () => controls.stop();
        }
      } catch (e) {
        const name = (e as Error).name;
        setCameraError(name === 'NotAllowedError' ? 'Kameraet er blokkert. Gi nettleseren tilgang til kameraet for denne siden og prøv igjen.' : name === 'NotFoundError' ? 'Fant ikke noe kamera på denne enheten.' : 'Kameraet kunne ikke startes. Du kan skrive inn varenummeret i stedet.');
        setCamera(false);
      }
    })();
    return () => { stopped = true; clearTimeout(timer); zxingStop?.(); stream?.getTracks().forEach(t => t.stop()); if (video.current) video.current.srcObject = null; };
  }, [camera, handleCode]);

  async function save(finish:boolean) {
    const short = lines.filter(l => (counts[l.id] ?? 0) < l.ordered);
    if (finish && short.length) {
      if (priv) { setError(`${short.length} ${short.length === 1 ? 'vare' : 'varer'} er ikke plukket. Et privatsalg kan ikke leveres delvis – plukk alt, eller endre antallet i ordren.`); return; }
      const missing = short.reduce((n, l) => n + l.ordered - (counts[l.id] ?? 0), 0);
      if (!confirm(`${missing} stk på ${short.length} ${short.length === 1 ? 'linje' : 'linjer'} er ikke plukket.\n\nLevert antall settes til det du har plukket, og resten kan legges som restordre fra ordren. Fullføre likevel?`)) return;
    }
    setBusy(true); setError('');
    try {
      const updated:PortalOrder = priv
        ? { ...order, status: finish ? 'picked' : order.status, lines: order.lines.map(l => ({ ...l, picked: finish })) }
        : { ...order, status: finish && (order.status || 'unprocessed') === 'unprocessed' ? 'picked' : order.status,
            lines: order.lines.map(l => { const n = Math.min(l.ordered, counts[l.id] ?? 0); return { ...l, delivered:n, picked: finish || n >= l.ordered }; }) };
      const res = await fetch('/api/orders', { method:'PUT', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(updated) });
      const body = await res.json() as { error?:string; order:PortalOrder };
      if (!res.ok) throw new Error(body.error || 'Lagring feilet');
      try { localStorage.removeItem(storeKey); } catch { /* ok */ }
      setCamera(false);
      onSaved(body.order, finish);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  function close() {
    const changed = order.lines.some(l => (counts[l.id] ?? 0) !== startCount(order, l));
    if (changed && !priv && !confirm('Plukkingen er ikke lagret i ordren. Gå ut likevel? Fremdriften huskes på denne enheten.')) return;
    setCamera(false); onClose();
  }

  const renderLine = (l:typeof lines[number]) => {
    const n = counts[l.id] ?? 0, complete = n >= l.ordered;
    return <li key={l.id} className={'pick-line' + (complete ? ' is-done' : '') + (flash === l.id ? ' is-flash' : '') + (feedback?.lineId === l.id && !complete ? ' is-current' : '')}>
      <div className="pick-loc">{l.location ? <><MapPin size={13} aria-hidden="true"/>{l.location}</> : <span className="pick-noloc">–</span>}</div>
      <div className="pick-info">
        <strong>{l.name || l.productName || l.sku}</strong>
        <small>{l.sku}{l.customerSku ? ` · kunde ${l.customerSku}` : ''}{l.ean ? ` · EAN ${l.ean}` : ''}</small>
      </div>
      <div className="pick-qty" aria-live="polite"><b>{n}</b><span>/ {l.ordered}</span></div>
      <div className="pick-actions">
        <button type="button" aria-label={`Trekk fra én ${l.sku}`} disabled={n <= 0 || busy} onClick={() => setCount(l.id, n - 1)}><Minus size={18}/></button>
        <button type="button" aria-label={`Legg til én ${l.sku}`} disabled={complete || busy} onClick={() => { setCount(l.id, n + 1); setFeedback(null); }}><Plus size={18}/></button>
        <button type="button" className={complete ? 'pick-all is-on' : 'pick-all'} aria-label={complete ? `Nullstill ${l.sku}` : `Alle ${l.ordered} av ${l.sku} plukket`} disabled={busy} onClick={() => setCount(l.id, complete ? 0 : l.ordered)}><Check size={18}/>{complete ? '' : 'Alle'}</button>
      </div>
    </li>;
  };

  const pct = totalOrdered ? Math.round(totalPicked / totalOrdered * 100) : 0;
  return <div className="pick-screen" role="dialog" aria-modal="true" aria-label={`Plukk ordre ${order.orderNumber}`}>
    <header className="pick-head">
      <button type="button" className="pick-back" onClick={close} aria-label="Tilbake"><ArrowLeft size={21}/></button>
      <div className="pick-title"><small>Plukk · {priv ? 'Privatsalg' : order.customer}</small><strong>Ordre {order.orderNumber}</strong></div>
      <button type="button" className={'pick-cam-toggle' + (camera ? ' is-on' : '')} onClick={() => setCamera(c => !c)} aria-pressed={camera}>{camera ? <CameraOff size={19}/> : <Camera size={19}/>}<span>{camera ? 'Stopp' : 'Kamera'}</span></button>
    </header>
    <div className="pick-progress" role="progressbar" aria-valuemin={0} aria-valuemax={totalOrdered} aria-valuenow={totalPicked} aria-label="Plukket">
      <div className="pick-progress-bar"><i style={{ width:pct + '%' }}/></div>
      <span>{done.length} av {lines.length} linjer · {totalPicked}/{totalOrdered} stk</span>
    </div>
    <div className="pick-body">
      {camera && <div className="pick-camera"><video ref={video} playsInline muted/><div className="pick-target" aria-hidden="true"/><p>Hold strekkoden inne i rammen</p></div>}
      {cameraError && <p className="pick-msg error"><CircleAlert size={17}/>{cameraError}</p>}
      <form className="pick-scan" onSubmit={e => { e.preventDefault(); handleCode(code); setCode(''); }}>
        <ScanLine size={19} aria-hidden="true"/>
        <input value={code} onChange={e => setCode(e.target.value)} placeholder="Skann eller skriv varenr. / EAN" aria-label="Strekkode eller varenummer" autoComplete="off" autoCapitalize="characters" spellCheck={false} enterKeyHint="done"/>
        <button type="submit" disabled={!code.trim()}>OK</button>
      </form>
      {feedback && <p key={feedback.at} className={'pick-msg ' + feedback.tone} role="status">{feedback.tone === 'ok' ? <Check size={17}/> : <CircleAlert size={17}/>}{feedback.text}</p>}
      {!lines.length && <p className="pick-msg warn"><CircleAlert size={17}/>Ordren har ingen varelinjer å plukke. Legg til varer i ordren først.</p>}
      {remaining.length > 0 && <section><h2 className="pick-group">Gjenstår <span>{remaining.length}</span></h2><ul className="pick-list">{remaining.map(renderLine)}</ul></section>}
      {remaining.length === 0 && lines.length > 0 && <p className="pick-msg ok big"><Check size={20}/>Alt er plukket. Trykk Fullfør plukking.</p>}
      {done.length > 0 && <section><h2 className="pick-group">Ferdig <span>{done.length}</span></h2><ul className="pick-list">{done.map(renderLine)}</ul></section>}
    </div>
    <footer className="pick-foot">
      {error && <p className="pick-msg error"><CircleAlert size={17}/>{error}</p>}
      <div className="pick-foot-buttons">
        {!priv && <button type="button" className="secondary" disabled={busy || !lines.length} onClick={() => void save(false)}>Lagre, fortsett senere</button>}
        <button type="button" className="primary" disabled={busy || !lines.length} onClick={() => void save(true)}>{busy ? 'Lagrer …' : 'Fullfør plukking'}</button>
      </div>
    </footer>
  </div>;
}
