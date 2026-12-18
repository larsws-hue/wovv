import {NextRequest,NextResponse} from 'next/server';
import {getChatGPTUser} from '../../chatgpt-auth';
import {getRawDb} from '../../../db';
import {auditStatement} from '../../portal-server';
import {normalizeSku,validBestBefore,type ReceiptLine,type Receipt} from '../../portal-model';
import {stockSnapshot,stockGuard,movement,stockDelta,lotCountDelta} from '../../stock-server';
export async function GET(){
 if(!await getChatGPTUser())return NextResponse.json({error:'Logg inn først.'},{status:401});
 try{const db=getRawDb();const [products,movements,receipts]=await Promise.all([db.prepare('SELECT sku,name,ean,location,note,weight_grams AS weightGrams,minimum_stock AS minimumStock,pack_size AS packSize,updated_at AS updatedAt FROM products ORDER BY sku').all(),db.prepare('SELECT *,best_before AS bestBefore FROM stock_movements ORDER BY created_at DESC').all(),db.prepare('SELECT payload,created_at FROM receipts ORDER BY created_at DESC').all<{payload:string;created_at:number}>()]);return NextResponse.json({products:products.results,movements:movements.results,receipts:receipts.results.map(r=>({...JSON.parse(r.payload),createdAt:r.created_at}))})}catch{return NextResponse.json({error:'Kunne ikke hente lageret.'},{status:503})}
}
export async function POST(request:NextRequest){
 const user=await getChatGPTUser();if(!user)return NextResponse.json({error:'Logg inn først.'},{status:401});
 let body:any;try{body=await request.json()}catch{return NextResponse.json({error:'Ugyldig registrering.'},{status:400})}
 if(!body||!['receipt','opening','adjustment','planned','count'].includes(body.kind)||typeof body.id!=='string'||!/^[a-f0-9-]{36}$/.test(body.id)||!validBestBefore(body.date)||!body.date||typeof body.reference!=='string'||body.reference.length>200||typeof body.note!=='string'||body.note.length>2000||!Array.isArray(body.lines)||!body.lines.length||body.lines.length>100||(body.expectedDate!==undefined&&(!validBestBefore(body.expectedDate)||!body.expectedDate)))return NextResponse.json({error:'Kontroller mottaksopplysningene og datoene.'},{status:400});
 if(body.lines.some((l:any)=>!l||typeof l.sku!=='string'||!l.sku.trim()||l.sku.length>100||typeof l.name!=='string'||!l.name.trim()||l.name.length>300||typeof l.note!=='string'||l.note.length>1000||!Number.isInteger(l.expected)||l.expected<0||l.expected>100000||!Number.isInteger(l.received)||Math.abs(l.received)>100000||(!['adjustment'].includes(body.kind)&&l.received<0)||!Number.isInteger(l.damaged)||l.damaged<0||l.damaged>Math.max(0,l.received)||(l.bestBefore!==undefined&&!validBestBefore(l.bestBefore))))return NextResponse.json({error:'Kontroller antall, best før og varenavn på alle linjer.'},{status:400});
 const lines:ReceiptLine[]=body.lines.map((l:ReceiptLine)=>({sku:normalizeSku(l.sku),name:l.name.trim(),expected:l.expected,received:body.kind==='planned'?0:l.received,damaged:body.kind==='planned'?0:l.damaged,note:l.note,bestBefore:l.bestBefore||''}));
 if(new Set(lines.map(l=>l.sku+'|'+l.bestBefore)).size!==lines.length||(['count','adjustment'].includes(body.kind)&&new Set(lines.map(l=>l.sku)).size!==1))return NextResponse.json({error:'Bruk én linje per vare og best før-dato. Tell eller sett startbeholdning for én vare om gangen.'},{status:400});
 if(body.kind==='adjustment'&&!body.note.trim()&&!lines.every(l=>l.note.trim()))return NextResponse.json({error:'Oppgi en begrunnelse for lagerjusteringen.'},{status:400});
 try{
  const db=getRawDb(),existing=await db.prepare('SELECT payload FROM receipts WHERE id=?').bind(body.id).first<{payload:string}>();
  const prior:Receipt|undefined=existing?JSON.parse(existing.payload):undefined;
  if(prior&&(prior.status!=='planned'||body.kind!=='receipt'))return NextResponse.json({ok:true});
  if(prior&&(prior.cancelledAt||prior.updatedAt!==body.updatedAt))return NextResponse.json({error:'Det forventede mottaket er endret eller avsluttet. Oppdater oversikten.'},{status:409});
  if(prior&&new Set(prior.lines.map(l=>l.sku)).size!==new Set(lines.map(l=>l.sku)).size||prior&&prior.lines.some(l=>!lines.some(n=>n.sku===l.sku)))return NextResponse.json({error:'Mottaket må inneholde varene fra den forventede leveransen.'},{status:400});
  if(body.kind==='planned'&&(!body.expectedDate||!lines.some(l=>l.expected>0)))return NextResponse.json({error:'Oppgi forventet dato og minst én vare med forventet antall.'},{status:400});
  if(body.kind==='opening')for(const l of lines)if(await db.prepare("SELECT id FROM stock_movements WHERE sku=? AND kind='opening' LIMIT 1").bind(l.sku).first())return NextResponse.json({error:`Startbeholdning finnes for ${l.sku}. Bruk telling eller justering.`},{status:409});
  const now=Date.now(),payload={id:body.id,date:body.date,reference:body.reference,note:body.note,kind:body.kind,lines,expectedDate:body.expectedDate||prior?.expectedDate,status:body.kind==='planned'?'planned':'received',updatedAt:now};
  const statements:D1PreparedStatement[]=[auditStatement(user,'receipt',body.id,body.kind==='planned'?'Forventet mottak registrert':body.kind==='count'?'Vare telt':'Lagerregistrering lagret',`${body.reference||body.date}\n${lines.map(l=>`${l.sku}: ${body.kind==='planned'?l.expected:l.received-l.damaged} stk. ${l.bestBefore?'Best før '+l.bestBefore:''}`).join('\n')}\n${body.note}`)];
  if(prior)statements.push(db.prepare("INSERT INTO history(id,entity_type,entity_id,action,detail,actor,created_at,guard) VALUES(?,?,?,?,?,?,?,CASE WHEN EXISTS(SELECT 1 FROM receipts WHERE id=? AND payload=?) THEN 1 ELSE 0 END)").bind(crypto.randomUUID(),'receipt',body.id,'Forventet mottak bekreftet','',user.displayName,now,body.id,existing!.payload),db.prepare('UPDATE receipts SET date=?,reference=?,payload=? WHERE id=?').bind(body.date,body.reference,JSON.stringify(payload),body.id));
  else statements.push(db.prepare('INSERT INTO receipts(id,date,reference,payload,created_at) VALUES(?,?,?,?,?)').bind(body.id,body.date,body.reference,JSON.stringify(payload),now));
  const skus=[...new Set(lines.map(l=>l.sku))];
  for(const sku of skus){const grouped=lines.filter(l=>l.sku===sku),first=grouped[0];statements.push(db.prepare('INSERT OR IGNORE INTO products(sku,name,updated_at) VALUES(?,?,?)').bind(sku,first.name,now));if(body.kind==='planned')continue;
   const current=await stockSnapshot(sku);if(body.kind==='adjustment'&&grouped.some(l=>l.received-l.damaged<0&&l.bestBefore&&Math.max(0,current.lots.find(b=>b.bestBefore===l.bestBefore)?.quantity||0)<-(l.received-l.damaged)))return NextResponse.json({error:'Det er ikke nok registrerte enheter på den valgte best før-datoen. Kontroller partiet eller tell varen.'},{status:400});statements.push(stockGuard(sku,current.fingerprint,user.displayName));
   const target=grouped.map(l=>({bestBefore:l.bestBefore||'',quantity:l.received-l.damaged}));
   const changes=['count','opening'].includes(body.kind)?lotCountDelta(current.lots,target):grouped.flatMap(l=>stockDelta(current.lots,l.received-l.damaged,l.bestBefore));
   // Negative adjustments with no date consume oldest dated batches first.
   if(changes.length===0&&body.kind==='opening')changes.push({bestBefore:'',quantity:0});
   for(const [i,change] of changes.entries())statements.push(movement(sku,first.name,change.quantity,change.bestBefore,body.kind==='opening'&&i>0?'opening_detail':body.kind,body.id,body.date,first.note||body.note,now));
  }
  await db.batch(statements);return NextResponse.json({ok:true});
 }catch(e){console.error('Stock receipt failed',e);return NextResponse.json({error:String(e).includes('history_guard_valid')?'Lageret ble nettopp endret. Oppdater og prøv igjen.':'Kunne ikke registrere lagerendringen.'},{status:409})}
}
