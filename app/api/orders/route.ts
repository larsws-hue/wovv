import { NextRequest, NextResponse } from 'next/server';
import { getChatGPTUser } from '../../chatgpt-auth';
import { getRawDb } from '../../../db';
import { orderIdentity } from '../../order-identity';
import { auditStatement } from '../../portal-server';
import {stockSnapshot,stockGuard,movement} from '../../stock-server';
import {allocateStock} from '../../portal-model';
import { normalizeSku, validWeight, isPrivateTotal, type PortalOrder } from '../../portal-model';

type Row={id:string;customer:string;order_number:string;payload:string;updated_at:number};
const invoiceCore=(o:PortalOrder)=>JSON.stringify([o.customer,o.orderNumber,o.orderDate,o.status,o.orderType||'business',o.commissionRate??(o.orderType==='private'?10:5),o.freightCostOre||0,o.privateTotalInclVatOre??null,o.lines.map(l=>[l.sku,l.name,l.ordered,l.delivered,l.priceMilli??l.priceOre*10,l.priceMissing??false,l.discountBps||0])]);
export async function GET(){
  if(!await getChatGPTUser())return NextResponse.json({error:'Logg inn først.'},{status:401});
  try{
    const rows=await getRawDb().prepare('SELECT o.*,i.batch_id,b.reference AS invoice_reference FROM orders o LEFT JOIN invoice_orders i ON i.order_id=o.id LEFT JOIN invoice_batches b ON b.id=i.batch_id ORDER BY o.updated_at DESC').all<Row&{batch_id?:string;invoice_reference?:string}>();
    return NextResponse.json(rows.results.map(r=>({...JSON.parse(r.payload),id:r.id,updatedAt:r.updated_at,invoiceId:r.batch_id||undefined,invoiceReference:r.invoice_reference||undefined})));
  }catch{return NextResponse.json({error:'Kunne ikke hente ordrene.'},{status:503})}
}
export async function PUT(request:NextRequest){
  const user=await getChatGPTUser();if(!user)return NextResponse.json({error:'Logg inn først.'},{status:401});
  let body:any;try{body=await request.json()}catch{return NextResponse.json({error:'Ugyldig ordre.'},{status:400})}
  const totalMode=body?.orderType==='private'&&body.privateTotalInclVatOre!==undefined;
  if(body?.privateTotalInclVatOre!==undefined&&(!totalMode||!Number.isSafeInteger(body.privateTotalInclVatOre)||body.privateTotalInclVatOre<0||body.privateTotalInclVatOre>100000000))return NextResponse.json({error:'Fyll inn et gyldig totalbeløp inkl. mva, uten frakt.'},{status:400});
  if(totalMode){
    if(!Array.isArray(body.lines)||body.lines.length>300||body.lines.some((l:any)=>!l||typeof l.sku!=='string'||!l.sku.trim()||typeof l.id!=='string'||!Number.isInteger(l.ordered)||l.ordered<1||l.ordered>100000))return NextResponse.json({error:'Kontroller varenummer og antall på privatsalget.'},{status:400});
    const stockLines=body.lines.map((l:any)=>({id:l.id,sku:normalizeSku(l.sku),name:normalizeSku(l.sku),ordered:l.ordered,delivered:l.ordered,priceOre:0,priceMissing:false,picked:body.status!=='unprocessed'}));
    if(new Set(stockLines.map((l:any)=>l.sku)).size!==stockLines.length)return NextResponse.json({error:'Bruk én linje per varenummer.'},{status:400});
    // Persist only anonymous sales fields; discard recipient data and free text.
    body=Object.fromEntries(['id','orderNumber','orderDate','status','updatedAt','sentDateManual','privateTotalInclVatOre'].filter(k=>body[k]!==undefined).map(k=>[k,body[k]]));
    Object.assign(body,{customer:'Privatsalg',orderType:'private',commissionRate:10,lines:stockLines,note:'',freightCostOre:0});
  }
  if(!body||typeof body.id!=='string'||!/^[a-f0-9-]{36}$/.test(body.id)||typeof body.customer!=='string'||!body.customer.trim()||body.customer.length>200||typeof body.orderNumber!=='string'||!body.orderNumber.trim()||body.orderNumber.length>100||typeof body.orderDate!=='string'||!Array.isArray(body.lines)||(!totalMode&&!body.lines.length)||body.lines.length>300||!['unprocessed','picked','sent'].includes(body.status||'unprocessed')||JSON.stringify(body).length>200000)return NextResponse.json({error:'Kontroller ordreopplysningene.'},{status:400});
  if(body.lines.some((l:any)=>!l||typeof l.id!=='string'||typeof l.name!=='string'||!l.name.trim()||l.name.length>300||typeof l.sku!=='string'||l.sku.length>100||(l.customerSku!==undefined&&(typeof l.customerSku!=='string'||l.customerSku.length>100))||!Number.isInteger(l.ordered)||l.ordered<0||l.ordered>100000||!Number.isInteger(l.delivered)||l.delivered<0||l.delivered>100000||!Number.isInteger(l.priceOre)||l.priceOre<0||l.priceOre>100000000||(l.priceMilli!==undefined&&(!Number.isInteger(l.priceMilli)||l.priceMilli<0||l.priceMilli>1000000000))||(l.weightGrams!==undefined&&!validWeight(l.weightGrams))||(l.priceMissing!==undefined&&typeof l.priceMissing!=='boolean')||(l.issue!==undefined&&(typeof l.issue!=='string'||l.issue.length>1000))||(l.restAction!==undefined&&!['pending','cancelled','resolved'].includes(l.restAction))))return NextResponse.json({error:'Kontroller varelinjene.'},{status:400});
  if(body.orderType!==undefined&&!['business','private'].includes(body.orderType))return NextResponse.json({error:'Velg Bedrift eller Privat.'},{status:400});
  if(body.lines.some((l:any)=>l.discountBps!==undefined&&(!Number.isInteger(l.discountBps)||l.discountBps<0||l.discountBps>10000)))return NextResponse.json({error:'Rabatten må være mellom 0 og 100 %.'},{status:400});
  if(['recipientName','deliveryAddress','deliveryPostalCode','deliveryCity','recipientPhone','recipientEmail'].some(k=>body[k]!==undefined&&(typeof body[k]!=='string'||body[k].length>300)))return NextResponse.json({error:'Kontroller mottakeropplysningene.'},{status:400});
  if(body.freightCostOre!==undefined&&(!Number.isInteger(body.freightCostOre)||body.freightCostOre<0||body.freightCostOre>100000000))return NextResponse.json({error:'Fraktkostnaden må være et gyldig beløp eks. mva.'},{status:400});
  if(['carrier','trackingNumber','note'].some(k=>body[k]!==undefined&&(typeof body[k]!=='string'||body[k].length>2000))||(body.packages!==undefined&&(!Number.isInteger(body.packages)||body.packages<0||body.packages>10000)))return NextResponse.json({error:'Kontroller frakt og merknad.'},{status:400});
  try{
    const db=getRawDb();
    if(totalMode){const catalog=await db.prepare('SELECT sku,name FROM products').all<{sku:string;name:string}>();for(const l of body.lines){const p=catalog.results.find(p=>p.sku===l.sku);if(!p)return NextResponse.json({error:`Varen ${l.sku} finnes ikke. Opprett den i produktregisteret først.`},{status:400});l.name=p.name;}}
    const all=await db.prepare('SELECT id,customer,order_number,payload,updated_at FROM orders').all<Row>();
    const key=orderIdentity(body.customer,body.orderNumber);
    const duplicate=all.results.find(o=>o.id!==body.id&&orderIdentity(o.customer,o.order_number)===key);
    if(duplicate)return NextResponse.json({error:`Ordre ${duplicate.order_number} for ${duplicate.customer} finnes allerede.`,duplicateId:duplicate.id},{status:409});
    const row=all.results.find(o=>o.id===body.id);
    if(row&&body.updatedAt!==row.updated_at)return NextResponse.json({error:'Ordren er endret i et annet vindu. Åpne ordrelisten på nytt før du lagrer.'},{status:409});
    const linkedParent=await db.prepare('SELECT parent_id FROM restorder_links WHERE child_id=? LIMIT 1').bind(body.id).first<{parent_id:string}>();
    body.parentOrderId=linkedParent?.parent_id;
    const returnRows=await db.prepare("SELECT l.line_id,SUM(l.quantity) AS quantity FROM return_lines l JOIN returns r ON r.id=l.return_id WHERE l.order_id=? AND r.status='completed' GROUP BY l.line_id").bind(body.id).all<{line_id:string;quantity:number}>();
    if(returnRows.results.some(r=>!body.lines.some((l:any)=>l.id===r.line_id&&l.delivered>=r.quantity))||(returnRows.results.length&&body.status!=='sent'))return NextResponse.json({error:'Ordren har registrerte returer. Levert antall kan ikke bli lavere enn returnert antall, og status må være Sendt.'},{status:409});
    const previous:PortalOrder|undefined=row?JSON.parse(row.payload):undefined;
    if(previous&&isPrivateTotal(previous)!==totalMode)return NextResponse.json({error:'Registreringsmåten på en lagret ordre kan ikke endres. Opprett et nytt privatsalg.'},{status:409});
    const weights=await db.prepare('SELECT sku,weight_grams FROM products WHERE weight_grams IS NOT NULL').all<{sku:string;weight_grams:number}>();
    const weightMap=new Map(weights.results.map(p=>[p.sku,p.weight_grams]));
    for(const line of body.lines)if(line.weightGrams===undefined){const w=weightMap.get(normalizeSku(line.sku));if(w!==undefined)line.weightGrams=w;}

    const customerType=await db.prepare('SELECT customer_type FROM customers WHERE normalized_name=? LIMIT 1').bind(body.customer.trim().replace(/\s+/g,' ').toLocaleLowerCase('nb-NO')).first<{customer_type:string}>();
    body.orderType=body.orderType||previous?.orderType||(previous?'business':customerType?.customer_type)||'business';
    body.commissionRate=previous&&(previous.orderType||'business')===body.orderType?(previous.commissionRate??(body.orderType==='private'?10:5)):(body.orderType==='private'?10:5);
    const invoice=await db.prepare('SELECT i.batch_id,b.reference FROM invoice_orders i JOIN invoice_batches b ON b.id=i.batch_id WHERE i.order_id=?').bind(body.id).first<{batch_id:string;reference:string}>();
    if(invoice&&previous&&invoiceCore(body)!==invoiceCore(previous))return NextResponse.json({error:'Ordren er fakturert. Varelinjer, fraktkostnad, kunde og status er låst for å bevare fakturagrunnlaget.'},{status:409});
    let sentAt:number|undefined;
    if(body.status==='sent'){
      sentAt=previous?.status==='sent'?previous.sentAt:Date.now();
      if(body.sentDateManual!==undefined){
        const value=body.sentDateManual;
        const timestamp=typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?Date.parse(value+'T12:00:00Z'):NaN;
        if(!Number.isFinite(timestamp)||new Date(timestamp).toISOString().slice(0,10)!==value)return NextResponse.json({error:'Velg en gyldig dato sendt.'},{status:400});
        const oldDate=sentAt?new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Oslo'}).format(sentAt):'';
        if(value!==oldDate)sentAt=timestamp;
      }
    }
    delete body.sentDateManual;delete body.invoiceId;delete body.invoiceReference;
    const now=Math.max(Date.now(),(row?.updated_at||0)+1);body.sentAt=sentAt;body.updatedAt=now;
    const description:string[]=[];
    if(!previous)description.push(`Opprettet ordre ${body.orderNumber} for ${body.customer}.`);
    else{
      if((previous.orderType||'business')!==body.orderType)description.push(`Ordretype: ${previous.orderType||'business'} → ${body.orderType}. Sats ${body.commissionRate} %.`);
      if(previous.privateTotalInclVatOre!==body.privateTotalInclVatOre)description.push(`Totalbeløp inkl. mva: ${(previous.privateTotalInclVatOre||0)/100} → ${body.privateTotalInclVatOre/100} kr.`);
      if((previous.freightCostOre||0)!==(body.freightCostOre||0))description.push(`Fraktkostnad eks. mva: ${(previous.freightCostOre||0)/100} → ${(body.freightCostOre||0)/100} kr.`);
      if(previous.sentAt!==body.sentAt)description.push(`Dato sendt: ${previous.sentAt?new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Oslo'}).format(previous.sentAt):'ikke registrert'} → ${body.sentAt?new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Oslo'}).format(body.sentAt):'ikke registrert'}.`);
      if(previous.status!==body.status)description.push(`Status: ${previous.status||'unprocessed'} → ${body.status||'unprocessed'}.`);
      for(const line of body.lines){const old=previous.lines.find(l=>l.id===line.id);if(!old)description.push(`La til ${line.sku||line.name}.`);else if(old.ordered!==line.ordered||old.delivered!==line.delivered)description.push(`${line.sku||line.name}: bestilt ${old.ordered} → ${line.ordered}, levert ${old.delivered} → ${line.delivered}.`)}
      const removed=previous.lines.filter(l=>!body.lines.some((n:any)=>n.id===l.id));removed.forEach(l=>description.push(`Fjernet ${l.sku||l.name}.`));
      for(const [field,label] of [['carrier','Transportør'],['trackingNumber','Sporingsnummer'],['packages','Kolli'],['note','Merknad'],['customer','Kunde'],['orderNumber','Ordrenummer'],['orderDate','Ordredato'],['recipientName','Mottaker'],['deliveryAddress','Leveringsadresse'],['deliveryPostalCode','Postnummer'],['deliveryCity','Poststed'],['recipientPhone','Telefon'],['recipientEmail','E-post']] as const)if(previous[field]!==body[field])description.push(`${label}: ${previous[field]??'—'} → ${body[field]??'—'}.`);
      for(const line of body.lines){const old=previous.lines.find(l=>l.id===line.id);if(old&&(old.priceMilli??old.priceOre*10)!==(line.priceMilli??line.priceOre*10))description.push(`${line.sku||line.name}: enhetspris ${(old.priceMilli??old.priceOre*10)/1000} → ${(line.priceMilli??line.priceOre*10)/1000} kr eks. mva.`);if(old&&(old.discountBps||0)!==(line.discountBps||0))description.push(`${line.sku||line.name}: rabatt ${(old.discountBps||0)/100} → ${(line.discountBps||0)/100} %.`);if(old&&old.weightGrams!==line.weightGrams)description.push(`${line.sku||line.name}: vekt per enhet ${old.weightGrams===undefined?'mangler':old.weightGrams+' g'} → ${line.weightGrams===undefined?'mangler':line.weightGrams+' g'}.`);if(old&&old.issue!==line.issue)description.push(`${line.sku||line.name}: avvik ${old.issue||'—'} → ${line.issue||'—'}.`);if(old&&old.restAction!==line.restAction)description.push(`${line.sku||line.name}: resthåndtering ${old.restAction||'pending'} → ${line.restAction||'pending'}.`)}
      if(previous.lines.some((l,i)=>JSON.stringify([l.issue,l.restAction])!==JSON.stringify([body.lines[i]?.issue,body.lines[i]?.restAction])))description.push('Avvik eller restordre oppdatert.');
      if(invoiceCore(previous)!==invoiceCore(body)&&!description.length)description.push('Ordreopplysninger eller priser endret.');
    }
    const statements:D1PreparedStatement[]=[auditStatement(user,'order',body.id,previous?'Ordre oppdatert':'Ordre opprettet',description.join('\n')||'Ordreopplysninger lagret.',row?{id:row.id,updatedAt:row.updated_at,unbilled:!invoice}:undefined)];
    const name=body.customer.trim().replace(/\s+/g,' '),normalizedName=name.toLocaleLowerCase('nb-NO');
    if(!totalMode)statements.push(db.prepare('INSERT OR IGNORE INTO customers(id,owner_id,name,normalized_name,customer_type,updated_at) SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM customers WHERE normalized_name=?)').bind(crypto.randomUUID(),'wovv-shared',name,normalizedName,body.orderType,now,normalizedName));
    const tracked=await db.prepare('SELECT id FROM stock_movements WHERE order_id=? LIMIT 1').bind(body.id).first();
    body.stockTracked=!!(tracked||previous?.stockTracked||body.status==='sent'&&previous?.status!=='sent');
    const payload=JSON.stringify(body);
    if(row)statements.push(db.prepare('UPDATE orders SET customer=?,order_number=?,order_date=?,payload=?,updated_at=?,duplicate_key=? WHERE id=?').bind(body.customer,body.orderNumber,body.orderDate,payload,now,key,body.id));
    else statements.push(db.prepare('INSERT INTO orders(id,owner_id,customer,order_number,order_date,payload,updated_at,duplicate_key) VALUES(?,?,?,?,?,?,?,?)').bind(body.id,'wovv-shared',body.customer,body.orderNumber,body.orderDate,payload,now,key));
    // Existing shipments predate stock tracking; their old delivery is not deducted again.
    const sameShipment=previous?.status==='sent'&&body.status==='sent'&&JSON.stringify(previous.lines.map(l=>[normalizeSku(l.sku),l.delivered]))===JSON.stringify(body.lines.map((l:any)=>[normalizeSku(l.sku),l.delivered]));
    if(body.stockTracked&&sameShipment){
      statements.push(db.prepare('UPDATE stock_movements SET date=?,note=? WHERE order_id=?').bind(new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Oslo'}).format(sentAt||now),`Ordre ${body.orderNumber}`,body.id));
    }else if(body.stockTracked){
      statements.push(db.prepare('DELETE FROM stock_movements WHERE order_id=?').bind(body.id));
      if(body.status==='sent'){
        const quantities=new Map<string,{name:string;quantity:number}>();
        for(const line of body.lines){const sku=normalizeSku(line.sku);if(!sku||!line.delivered)continue;const item=quantities.get(sku)||{name:line.name,quantity:0};item.quantity+=line.delivered;quantities.set(sku,item)}
        for(const [sku,item] of quantities){const current=await stockSnapshot(sku,body.id);statements.splice(1,0,stockGuard(sku,current.fingerprint,user.displayName));statements.push(db.prepare('INSERT OR IGNORE INTO products(sku,name,updated_at) VALUES(?,?,?)').bind(sku,item.name,now));for(const lot of allocateStock(current.lots,item.quantity))statements.push(movement(sku,item.name,lot.quantity,lot.bestBefore,'dispatch',null,new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Oslo'}).format(sentAt||now),`Ordre ${body.orderNumber}`,now,body.id))}
      }
    }
    await db.batch(statements);
    return NextResponse.json({ok:true,order:{...body,invoiceId:invoice?.batch_id,invoiceReference:invoice?.reference}});
  }catch(e){const message=String(e);if(message.includes('orders.duplicate_key'))return NextResponse.json({error:'Denne ordren finnes allerede for kunden.'},{status:409});if(message.includes('history_guard_valid'))return NextResponse.json({error:'Ordren er nettopp endret. Last inn ordrelisten på nytt.'},{status:409});console.error('Order save failed',e);return NextResponse.json({error:'Kunne ikke lagre ordren. Prøv igjen.'},{status:503})}
}
export async function DELETE(request:NextRequest){
  const user=await getChatGPTUser();if(!user)return NextResponse.json({error:'Logg inn først.'},{status:401});
  let body:any;try{body=await request.json()}catch{return NextResponse.json({error:'Ugyldig ordre.'},{status:400})}
  if(typeof body?.id!=='string'||!/^[a-f0-9-]{36}$/.test(body.id))return NextResponse.json({error:'Ugyldig ordre.'},{status:400});
  try{
    const db=getRawDb();const row=await db.prepare('SELECT id,payload,updated_at FROM orders WHERE id=?').bind(body.id).first<Row>();
    if(!row)return NextResponse.json({error:'Ordren ble ikke funnet.'},{status:404});
    if(await db.prepare('SELECT order_id FROM invoice_orders WHERE order_id=?').bind(body.id).first())return NextResponse.json({error:'En fakturert ordre kan ikke slettes.'},{status:409});
    if(await db.prepare('SELECT id FROM returns WHERE order_id=? LIMIT 1').bind(body.id).first())return NextResponse.json({error:'Ordren har returhistorikk og kan ikke slettes.'},{status:409});
    if(await db.prepare('SELECT id FROM restorder_links WHERE parent_id=? LIMIT 1').bind(body.id).first())return NextResponse.json({error:'Slett tilknyttede restordrer før originalordren kan slettes.'},{status:409});
    const links=await db.prepare('SELECT parent_id,line_id FROM restorder_links WHERE child_id=?').bind(body.id).all<{parent_id:string;line_id:string}>();
    const old:PortalOrder=JSON.parse(row.payload);
    const statements:D1PreparedStatement[]=[auditStatement(user,'order',body.id,'Ordre slettet',`Ordre ${old.orderNumber} for ${old.customer}. Registrerte lagertrekk er reversert.`,{id:row.id,updatedAt:row.updated_at,unbilled:true})];
    if(links.results.length){const parentId=links.results[0].parent_id,parentRow=await db.prepare('SELECT payload,updated_at FROM orders WHERE id=?').bind(parentId).first<{payload:string;updated_at:number}>();if(parentRow){const parent:PortalOrder=JSON.parse(parentRow.payload);parent.lines=parent.lines.map(l=>links.results.some(x=>x.line_id===l.id)?{...l,restAction:'pending',issue:(l.issue||'')+` · Restordre ${old.orderNumber} slettet.`}:l);parent.updatedAt=Math.max(Date.now(),parentRow.updated_at+1);statements.push(auditStatement(user,'order',parentId,'Restordre slettet',`Rester åpnet igjen etter sletting av ${old.orderNumber}.`,{id:parentId,updatedAt:parentRow.updated_at}),db.prepare('UPDATE orders SET payload=?,updated_at=? WHERE id=?').bind(JSON.stringify(parent),parent.updatedAt,parentId))}statements.push(db.prepare('DELETE FROM restorder_links WHERE child_id=?').bind(body.id))}
    statements.push(db.prepare('DELETE FROM stock_movements WHERE order_id=?').bind(body.id),db.prepare('DELETE FROM orders WHERE id=?').bind(body.id));await db.batch(statements);
    return NextResponse.json({ok:true});
  }catch{return NextResponse.json({error:'Kunne ikke slette ordren. Prøv igjen.'},{status:503})}
}
