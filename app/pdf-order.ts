export type ParsedLine = { sku:string; customerSku?:string; name:string; ordered:number; priceOre:number; priceMilli?:number; priceMissing?:boolean; sourceTotalOre?:number; page:number; raw:string; verified:boolean };
export type ParsedOrder = { orderNumber:string; customer:string; orderDate:string; lines:ParsedLine[]; warnings:string[]; ignored:string[]; pages:number; sourceOrderTotalOre?:number };
type TextItem = {str:string; transform:number[]; width:number};
type Token = {x:number;y:number;text:string;w:number};
type Row = {items:Token[]; text:string; page:number};
const norm=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
const numeric=(s:string)=>s.replace(/[\s\u00a0]/g,'').replace(/(?:kr|nok)$/i,'');
function price(s:string):number|null {
 let n=numeric(s);if(!/^-?[\d.,]+$/.test(n))return null;
 const lastComma=n.lastIndexOf(','),lastDot=n.lastIndexOf('.');
 let sep='';if(lastComma>=0&&lastDot>=0)sep=lastComma>lastDot?',':'.';
 else if(lastComma>=0)sep=',';
 else if(lastDot>=0&&/^\d{1,2}$/.test(n.slice(lastDot+1)))sep='.';
 if(sep){const cut=n.lastIndexOf(sep);const whole=n.slice(0,cut).replace(/[.,]/g,''),fraction=n.slice(cut+1);
  if(!/^-?\d{1,9}$/.test(whole)||!/^[0-9]{1,2}$/.test(fraction))return null;
  return Number(whole)*100+Number((fraction+'0').slice(0,2))*(whole.startsWith('-')?-1:1);
 }
 const whole=n.replace(/[.,]/g,'');return /^-?\d{1,9}$/.test(whole)?Number(whole)*100:null;
}
function unitPriceMilli(s:string):number|null {
 const n=numeric(s);if(!n)return null;
 const lastComma=n.lastIndexOf(','),lastDot=n.lastIndexOf('.');
 let sep='';if(lastComma>=0&&lastDot>=0)sep=lastComma>lastDot?',':'.';
 else if(lastComma>=0)sep=',';
 else if(lastDot>=0&&/^\d{1,3}$/.test(n.slice(lastDot+1)))sep='.';
 if(sep){const cut=n.lastIndexOf(sep),whole=n.slice(0,cut).replace(/[.,]/g,''),fraction=n.slice(cut+1);
  if(!/^\d{1,9}$/.test(whole)||!/^\d{1,3}$/.test(fraction))return null;
  return Number(whole)*1000+Number((fraction+'000').slice(0,3));
 }
 const whole=n.replace(/[.,]/g,'');return /^\d{1,9}$/.test(whole)?Number(whole)*1000:null;
}
function qty(s:string):number|null {const t=numeric(s);return /^\d{1,5}$/.test(t)?Number(t):null}
function rowsFromItems(items:TextItem[],page:number):Row[]{
 const tokens:Token[]=items.filter(i=>i.str.trim()).map(i=>({x:i.transform[4],y:i.transform[5],text:i.str.trim(),w:i.width||0})).sort((a,b)=>b.y-a.y||a.x-b.x);
 const rows:Row[]=[];
 for(const t of tokens){const row=rows.find(r=>r.items.some(i=>Math.abs(i.y-t.y)<3));if(row)row.items.push(t);else rows.push({items:[t],text:'',page})}
 return rows.map(r=>{r.items.sort((a,b)=>a.x-b.x);r.text=r.items.map(i=>i.text).join(' ');return r}).sort((a,b)=>b.items[0].y-a.items[0].y)
}
function headerColumn(row:Row,pattern:RegExp):number|undefined {const hits=row.items.filter(i=>pattern.test(norm(i.text)));return hits.length?hits[0].x:undefined}
function field(row:Row,min:number,max:number):string {return row.items.filter(i=>i.x>=min&&i.x<max).map(i=>i.text).join(' ').trim()}
function getMetadata(rows:Row[]){const all=rows.slice(0,30).map(r=>r.text);
 let orderNumber='';let customer='';let orderDate='';
 for(const t of all){const m=t.match(/(?:innkjøpsordre|innkjopsordre|ordrenr\.?|ordrenummer|order\s*(?:no\.?|number|#)|bestillingsnr\.?|po\s*#)\s*[:#]?\s*([A-Z0-9][A-Z0-9\-/]{2,})/i);if(m&&!orderNumber)orderNumber=m[1];
 const d=t.match(/(?:ordredato|order date|dato|date)\s*:?\s*(\d{2}[.\-/]\d{2}[.\-/]\d{4}|\d{4}-\d{2}-\d{2})/i);if(d&&!orderDate){const v=d[1];orderDate=/^\d{4}/.test(v)?v:v.slice(6)+'-'+v.slice(3,5)+'-'+v.slice(0,2)}
 const c=t.match(/(?:kunde|customer|leveres til|ship to)\s*:\s*(.{3,})/i);if(c&&!customer)customer=c[1].trim();}
 return {orderNumber,customer,orderDate};
}
function parseTabular(rows:Row[], warnings:string[]):{lines:ParsedLine[];ignored:string[]} {
 const lines:ParsedLine[]=[];const ignored:string[]=[];let header:{sku?:number;name?:number;qty:number;unit:number;total?:number}|null=null;
 for(const row of rows){const t=norm(row.text);
  const q=headerColumn(row,/^(antall|qty|quantity|stk\.?|bestilt)$/);const u=headerColumn(row,/^(enhetspris|stkpris|pris\/stk|unit price|price|pris|nettopris)$/);
  if(q!==undefined&&u!==undefined){header={sku:headerColumn(row,/^(varenr\.?|varekode|art\.?nr\.?|sku|ean|item no\.?|item #)$/),name:headerColumn(row,/^(varenavn|varebeskrivelse|beskrivelse|produkt|product|description|vare)$/),qty:q,unit:u,total:headerColumn(row,/^(beløp|belop|sum|total|linjesum|amount)$/)};continue}
  if(!header)continue;
  if(/^(delsum|subtotal|totalt|total|sum eks|mva|vat|frakt|shipping|rabatt|discount)\b/.test(t)){if(/^(delsum|subtotal|totalt|total|sum eks)/.test(t))header=null;continue}
  const cols=[header.sku,header.name,header.qty,header.unit,header.total].filter((v):v is number=>v!==undefined).sort((a,b)=>a-b);
  const boundaries=(x:number)=>{const i=cols.indexOf(x);return [(cols[i-1]??-1e6)+((x-(cols[i-1]??x))/2),cols[i+1]===undefined?1e6:(x+cols[i+1])/2] as const};
  const take=(x?:number)=>{if(x===undefined)return '';const [min,max]=boundaries(x);return field(row,min,max)};
  const amount=qty(take(header.qty));const unit=unitPriceMilli(take(header.unit));const name=take(header.name)||field(row,header.sku!==undefined?(header.sku+header.qty)/2:-1e6,(header.qty+header.unit)/2);
  if(amount!==null&&unit!==null&&name){const total=header.total!==undefined?price(take(header.total)):null;const verified=total!==null&&Math.abs(total-Math.round(amount*unit/10))<=1;
   lines.push({sku:take(header.sku),name,ordered:amount,priceOre:Math.round(unit/10),priceMilli:unit,sourceTotalOre:total??undefined,page:row.page,raw:row.text,verified});
   if(total!==null&&!verified)warnings.push(`Side ${row.page}: Linjesummen stemmer ikke for «${name}». Sjekk pris og antall.`);
  }else if(row.items.length>=3&&/\d/.test(t)&&!/(side \d|page \d)/.test(t)){ignored.push(`Side ${row.page}: ${row.text}`)}
 }
 return {lines,ignored};
}
function parsePetxl(rows:Row[]):ParsedOrder|null {
 const first=rows.filter(r=>r.page===1);
 const purchaseHeader=(t:string)=>/\bnr\b.*beskrivelse.*antall.*a-pris.*beløp/i.test(t)||/\bno\..*description.*qty.*unit price.*amount/i.test(t);
 const heading=first.find(r=>purchaseHeader(r.text));
 if(!heading||!first.some(r=>['bestilling','purchase order'].includes(norm(r.text))))return null;
 const orderNumber=first.flatMap(r=>r.items).find(i=>/^PO\d+$/i.test(i.text))?.text||'';
 const label=first.find(r=>/leveringsadresse|ship-to address/i.test(r.text));
 const customer=label?first.flatMap(r=>r.items).filter(i=>i.y<label.items[0].y&&i.y>label.items[0].y-30&&i.x<290).sort((a,b)=>b.y-a.y)[0]?.text||'':'';
 const dateRow=first.find(r=>/bestillingsdato|order date/i.test(r.text));
 const rawDate=dateRow?.text.match(/(\d{2})-(\d{2})-(\d{2})/);
 const orderDate=rawDate?`20${rawDate[1]}-${rawDate[2]}-${rawDate[3]}`:'';
 const lines:ParsedLine[]=[];const ignored:string[]=[];const warnings:string[]=[];
 for(const page of new Set(rows.map(r=>r.page))){const group=rows.filter(r=>r.page===page);const h=group.find(r=>purchaseHeader(r.text));if(!h)continue;
  const below=group.filter(r=>r.items[0].y<h.items[0].y&&r.items[0].y>100).sort((a,b)=>b.items[0].y-a.items[0].y);
  for(let i=0;i<below.length;i++){const row=below[i];const primary=field(row,35,330).match(/^(\d{7,})\s+(.+)$/);
   if(!primary)continue;
   const quantity=field(row,330,415).match(/^(\d{1,5})\s*(?:St|stk|Pcs)\b/i);
   const unit=unitPriceMilli(field(row,415,510));const total=price(field(row,510,600));
   if(!quantity){ignored.push(`Side ${page}: ${row.text}`);continue}
   const next=below[i+1];const secondary=next&&row.items[0].y-next.items[0].y<16&&/^\d{4,6}$/.test(next.text)?next.text:'';
   const amount=Number(quantity[1]);const priceMissing=unit===null;const verified=unit!==null&&total!==null&&Math.abs(Math.round(amount*unit/10)-total)<=1;
   lines.push({sku:secondary||primary[1],customerSku:primary[1],name:primary[2],ordered:amount,priceOre:unit===null?0:Math.round(unit/10),priceMilli:unit??0,priceMissing,sourceTotalOre:total??undefined,page,raw:row.text,verified});
   if(!secondary)warnings.push(`Side ${page}: Wovv-nummer mangler for «${primary[2]}».`);
   if(priceMissing)warnings.push(`Side ${page}: Pris mangler i PDF-en for «${primary[2]}». Fyll inn pris, eller angi 0 hvis varen skal leveres uten kostnad.`);
   else if(total===null)warnings.push(`Side ${page}: Linjesum mangler for «${primary[2]}».`);
   else if(!verified)warnings.push(`Side ${page}: Linjesummen stemmer ikke for «${primary[2]}».`);
  }
 }
 const totalRow=rows.find(r=>/NOK\s+[\d\s.,]+/.test(r.text));
 const sourceOrderTotalOre=totalRow?price(totalRow.text.match(/NOK\s+([\d\s.,]+)/)?.[1]||'')??undefined:undefined;
 const parsedSum=lines.reduce((n,l)=>n+Math.round(l.ordered*(l.priceMilli??l.priceOre*10)/10),0);
 if(sourceOrderTotalOre===undefined)warnings.push('Totalsummen i PDF-en ble ikke funnet.');
 else if(parsedSum!==sourceOrderTotalOre)warnings.push(`Ordresummen avviker: tolket ${parsedSum/100} kr mot ${sourceOrderTotalOre/100} kr i PDF-en. Kontroller alle linjer.`);
 if(ignored.length)warnings.push(`${ignored.length} varelinjer kunne ikke leses. Kontroller mot PDF-en.`);
 return {orderNumber,customer,orderDate,lines,warnings,ignored,pages:Math.max(...rows.map(r=>r.page)),sourceOrderTotalOre};
}
export function parseOrderItems(pages:TextItem[][]):ParsedOrder {
 const rows=pages.flatMap((items,i)=>rowsFromItems(items,i+1));
 if(rows.length<3)throw new Error('PDF-en ser ut til å være skannet som bilde. Denne versjonen kan bare lese PDF-er med markerbar tekst.');
 const petxl=parsePetxl(rows);if(petxl)return petxl;
 const warnings:string[]=[];const parsed=parseTabular(rows,warnings);const meta=getMetadata(rows.filter(r=>r.page===1));
 if(!parsed.lines.length)warnings.push('Ingen varelinjer ble gjenkjent. Sjekk om PDF-en har en tabell med antall og enhetspris.');
 if(!meta.orderNumber)warnings.push('Ordrenummer ble ikke funnet. Fyll det inn manuelt.');
 if(!meta.customer)warnings.push('Kundenavn ble ikke funnet. Fyll det inn manuelt.');
 if(parsed.ignored.length)warnings.push(`${parsed.ignored.length} mulige varelinjer ble ikke tolket. Kontroller mot PDF-en.`);
 if(parsed.lines.some(l=>l.sourceTotalOre===undefined))warnings.push('Noen linjer mangler lesbar linjesum og kunne ikke avstemmes mot PDF-en.');
 return {...meta,...parsed,warnings,pages:pages.length};
}
export async function readOrderPdf(file:File):Promise<ParsedOrder>{
 if(file.size>12*1024*1024)throw new Error('PDF-en er over 12 MB. Velg en mindre fil.');
 if(file.type!=='application/pdf'&&!file.name.toLowerCase().endsWith('.pdf'))throw new Error('Velg en PDF-fil.');
 const pdfjs=await import('pdfjs-dist');pdfjs.GlobalWorkerOptions.workerSrc='/pdf.worker.mjs';
 const bytes=new Uint8Array(await file.arrayBuffer());let pdf;
 try{pdf=await pdfjs.getDocument({data:bytes}).promise}catch{throw new Error('PDF-en kunne ikke leses. Sjekk at filen ikke er passordbeskyttet.')}
 if(pdf.numPages>30)throw new Error('PDF-en har mer enn 30 sider.');
 const pages:TextItem[][]=[];
 for(let p=1;p<=pdf.numPages;p++){const page=await pdf.getPage(p);const content=await page.getTextContent();pages.push(content.items.filter(i=>'str'in i).map(i=>({str:i.str,transform:i.transform,width:i.width})))}
 return parseOrderItems(pages);
}
