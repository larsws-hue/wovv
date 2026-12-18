import {NextRequest,NextResponse} from 'next/server';
import {getChatGPTUser} from '../../chatgpt-auth';
import {getRawDb} from '../../../db';
import {auditStatement} from '../../portal-server';
import {stockSnapshot,lotCountDelta,stockDelta,movement} from '../../stock-server';
import {normalizeSku,validBestBefore,type StockCount,type CountLine,type PortalOrder} from '../../portal-model';
const fingerprintSql="SELECT COALESCE(group_concat(id||':'||quantity,'|'),'') FROM (SELECT id,quantity FROM stock_movements WHERE sku=? ORDER BY id)";
async function balance(sku:string){const row=await getRawDb().prepare(`SELECT COALESCE(SUM(quantity),0) AS expected,(${fingerprintSql}) AS fingerprint FROM stock_movements WHERE sku=?`).bind(sku,sku).first<{expected:number;fingerprint:string}>();return {expected:row?.expected||0,fingerprint:row?.fingerprint||''}}

export async function GET(){if(!await getChatGPTUser())return NextResponse.json({error:'Logg inn først.'},{status:401});try{const rows=await getRawDb().prepare('SELECT payload FROM stock_counts ORDER BY updated_at DESC').all<{payload:string}>();return NextResponse.json(rows.results.map(r=>JSON.parse(r.payload)))}catch{return NextResponse.json({error:'Kunne ikke hente varetellingene.'},{status:503})}}
export async function POST(request:NextRequest){
 const user=await getChatGPTUser();if(!user)return NextResponse.json({error:'Logg inn først.'},{status:401});
 let body:any;try{body=await request.json()}catch{return NextResponse.json({error:'Ugyldig telling.'},{status:400})}
 if(!body||!['create','save','refresh','complete','delete'].includes(body.action)||typeof body.id!=='string'||!/^[a-f0-9-]{36}$/.test(body.id))return NextResponse.json({error:'Kontroller tellingen.'},{status:400});
 try{
  const db=getRawDb(),row=await db.prepare('SELECT payload,updated_at,status FROM stock_counts WHERE id=?').bind(body.id).first<{payload:string;updated_at:number;status:string}>();
  if(body.action==='create'){
   if(row)return NextResponse.json(JSON.parse(row.payload));
   const catalog=new Map<string,string>();const products=await db.prepare('SELECT sku,name FROM products').all<{sku:string;name:string}>();products.results.forEach(p=>catalog.set(p.sku,p.name));const orders=await db.prepare('SELECT payload FROM orders').all<{payload:string}>();orders.results.forEach(r=>(JSON.parse(r.payload) as PortalOrder).lines.forEach(l=>{const sku=normalizeSku(l.sku);if(sku&&!catalog.has(sku))catalog.set(sku,l.name)}));
   if(!catalog.size)return NextResponse.json({error:'Registrer varer via ordre eller varemottak før du starter telling.'},{status:400});
   if(catalog.size>1000)return NextResponse.json({error:'Tellingen støtter opptil 1000 varer.'},{status:400});
   const lines:CountLine[]=[];for(const [sku,name] of [...catalog].sort((a,b)=>a[0].localeCompare(b[0],'nb-NO',{numeric:true})))lines.push({sku,name,...await balance(sku),counted:null,note:''});
   const now=Date.now(),date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Oslo'}).format(now);const count:StockCount={id:body.id,date,reference:'',note:'',status:'draft',lines,createdAt:now,updatedAt:now};
   await db.batch([db.prepare('INSERT INTO stock_counts(id,date,reference,payload,status,updated_at,created_at) VALUES(?,?,?,?,?,?,?)').bind(count.id,date,'',JSON.stringify(count),'draft',now,now),auditStatement(user,'count',count.id,'Varetelling startet',`${lines.length} varer. Lageret endres først ved fullføring.`)]);return NextResponse.json(count);
  }
  if(!row)return NextResponse.json({error:'Tellingen finnes ikke.'},{status:404});
  if(row.status!=='draft')return NextResponse.json({error:'En fullført telling kan ikke endres. Start en ny telling for korrigering.'},{status:409});
  if(body.updatedAt!==row.updated_at)return NextResponse.json({error:'Tellingen er endret i et annet vindu. Last oversikten på nytt.'},{status:409});
  const count:StockCount=JSON.parse(row.payload),now=Math.max(Date.now(),row.updated_at+1);
  const guard=db.prepare('INSERT INTO history(id,entity_type,entity_id,action,detail,actor,created_at,guard) VALUES(?,?,?,?,?,?,?,CASE WHEN EXISTS(SELECT 1 FROM stock_counts WHERE id=? AND updated_at=? AND status=?) THEN 1 ELSE 0 END)').bind(crypto.randomUUID(),'count',count.id,body.action==='complete'?'Varetelling fullført':body.action==='delete'?'Telleutkast slettet':body.action==='refresh'?'Tellegrunnlag oppdatert':'Varetelling lagret',`Telling ${count.reference||count.date}`,user.displayName,now,count.id,row.updated_at,'draft');
  if(body.action==='delete'){await db.batch([guard,db.prepare('DELETE FROM stock_counts WHERE id=?').bind(count.id)]);return NextResponse.json({ok:true})}
  if(body.action==='save'){
   if(typeof body.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(body.date)||typeof body.reference!=='string'||body.reference.length>200||typeof body.note!=='string'||body.note.length>2000||!Array.isArray(body.lines)||body.lines.length!==count.lines.length||new Set(body.lines.map((l:any)=>l.sku)).size!==count.lines.length||body.lines.some((l:any)=>!count.lines.some(x=>x.sku===l.sku)||(l.counted!==null&&(!Number.isInteger(l.counted)||l.counted<0||l.counted>100000))||(l.bestBefore!==undefined&&!validBestBefore(l.bestBefore))||(l.lots!==undefined&&(!Array.isArray(l.lots)||!l.lots.length||l.lots.length>50||new Set(l.lots.map((x:any)=>x.bestBefore)).size!==l.lots.length||l.lots.some((x:any)=>!validBestBefore(x.bestBefore)||!Number.isInteger(x.quantity)||x.quantity<0||x.quantity>100000)||l.lots.reduce((n:number,x:any)=>n+x.quantity,0)!==l.counted))||typeof l.note!=='string'||l.note.length>1000))return NextResponse.json({error:'Kontroller antall og best før-dato. Bruk hele antall eller 0, og la utelte varer stå tomme.'},{status:400});
   count.date=body.date;count.reference=body.reference.trim();count.note=body.note;count.lines=count.lines.map(l=>{const input=body.lines.find((x:any)=>x.sku===l.sku);return {...l,counted:input.counted,note:input.note,bestBefore:input.bestBefore||undefined,lots:input.lots?.map((x:any)=>({bestBefore:x.bestBefore,quantity:x.quantity}))}});
  }
  if(body.action==='refresh'){for(const l of count.lines){const current=await balance(l.sku);if(current.fingerprint!==l.fingerprint){l.counted=null;l.lots=undefined;Object.assign(l,current)}}}
  const statements:D1PreparedStatement[]=[guard];
  if(body.action==='complete'){
   const selected=count.lines.filter(l=>l.counted!==null);if(!selected.length)return NextResponse.json({error:'Tell og lagre minst én vare før du fullfører.'},{status:400});
   for(const l of selected){if((await balance(l.sku)).fingerprint!==l.fingerprint)return NextResponse.json({error:`Lageret for ${l.sku} er endret siden tellingen startet. Oppdater tellegrunnlaget og tell den berørte varen på nytt.`},{status:409});
    statements.push(db.prepare(`INSERT INTO history(id,entity_type,entity_id,action,detail,actor,created_at,guard) VALUES(?,?,?,?,?,?,?,CASE WHEN ?=(${fingerprintSql}) THEN 1 ELSE 0 END)`).bind(crypto.randomUUID(),'count',count.id,'Vare telt',`${l.sku}: beholdning ${l.expected}, opptalt ${l.counted}, avvik ${l.counted!-l.expected}. ${l.lots?'Partier: '+l.lots.map(b=>(b.bestBefore||'Udatert')+': '+b.quantity+' stk.').join(', ')+'. ':l.bestBefore?'Best før: '+l.bestBefore+'. ':''}${l.note}`,user.displayName,now,l.fingerprint,l.sku));
    statements.push(db.prepare('INSERT OR IGNORE INTO products(sku,name,updated_at) VALUES(?,?,?)').bind(l.sku,l.name,now));
    const current=await stockSnapshot(l.sku),target=l.lots|| (l.bestBefore?[{bestBefore:l.bestBefore,quantity:l.counted!}]:undefined);const changes=target?lotCountDelta(current.lots,target):stockDelta(current.lots,l.counted!-l.expected);if(!changes.length)changes.push({bestBefore:l.bestBefore||'',quantity:0});for(const change of changes)statements.push(movement(l.sku,l.name,change.quantity,change.bestBefore,'count',count.id,count.date,l.note||count.note||`Varetelling ${count.reference||count.date}`,now));
   }
   count.status='completed';count.completedAt=now;
  }
  count.updatedAt=now;statements.push(db.prepare('UPDATE stock_counts SET date=?,reference=?,payload=?,status=?,updated_at=?,completed_at=? WHERE id=?').bind(count.date,count.reference,JSON.stringify(count),count.status,now,count.completedAt||null,count.id));await db.batch(statements);return NextResponse.json(count);
 }catch(e){if(String(e).includes('history_guard_valid'))return NextResponse.json({error:'Tellingen eller lageret ble nettopp endret. Oppdater oversikten før du fortsetter.'},{status:409});console.error('Stock count failed',e);return NextResponse.json({error:'Kunne ikke lagre varetellingen.'},{status:503})}
}
