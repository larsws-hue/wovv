import { NextRequest, NextResponse } from 'next/server';
import { getChatGPTUser } from '../../chatgpt-auth';
import { getRawDb } from '../../../db';
import { auditStatement } from '../../portal-server';
import { deliveredValue,shippingMonth,commissionRate,commissionFee,orderType,billableFreight,type PortalOrder } from '../../portal-model';
export async function GET(){
  if(!await getChatGPTUser())return NextResponse.json({error:'Logg inn først.'},{status:401});
  try{const rows=await getRawDb().prepare('SELECT payload FROM invoice_batches ORDER BY created_at DESC').all<{payload:string}>();return NextResponse.json(rows.results.map(r=>JSON.parse(r.payload)))}catch{return NextResponse.json({error:'Kunne ikke hente fakturagrunnlaget.'},{status:503})}
}
export async function POST(request:NextRequest){
  const user=await getChatGPTUser();if(!user)return NextResponse.json({error:'Logg inn først.'},{status:401});
  let body:any;try{body=await request.json()}catch{return NextResponse.json({error:'Ugyldig fakturagrunnlag.'},{status:400})}
  if(!body||typeof body.month!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(body.month)||typeof body.reference!=='string'||!body.reference.trim()||body.reference.length>200||!Array.isArray(body.orderIds)||!body.orderIds.length||body.orderIds.length>300||new Set(body.orderIds).size!==body.orderIds.length||body.orderIds.some((id:any)=>typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id)))return NextResponse.json({error:'Fyll inn fakturanummer og velg minst én ordre.'},{status:400});
  try{
    const db=getRawDb();const rows=await db.prepare('SELECT o.id,o.payload,o.updated_at,i.batch_id FROM orders o LEFT JOIN invoice_orders i ON i.order_id=o.id').all<{id:string;payload:string;updated_at:number;batch_id?:string}>();
    const selected=body.orderIds.map((id:string)=>rows.results.find(r=>r.id===id));
    if(selected.some((r:any)=>!r||r.batch_id))return NextResponse.json({error:'En valgt ordre er allerede fakturert eller er slettet. Oppdater oversikten.'},{status:409});
    const parsed=selected.map((r:any)=>({row:r,order:JSON.parse(r.payload) as PortalOrder}));
    if(parsed.some(({order}:any)=>order.status!=='sent'||shippingMonth(order)!==body.month||order.lines.some((l:any)=>l.priceMissing)))return NextResponse.json({error:'Alle valgte ordre må være sendt i måneden og ha komplette priser.'},{status:409});
    const id=crypto.randomUUID(),now=Date.now();
    const snapshots=parsed.map(({order}:any)=>{const valueOre=deliveredValue(order);return {id:order.id,orderNumber:order.orderNumber,customer:order.customer,sentAt:order.sentAt,valueOre,privateTotalInclVatOre:order.privateTotalInclVatOre,orderType:orderType(order),commissionRate:commissionRate(order),freightCostOre:billableFreight(order),orderFreightCostOre:order.freightCostOre||0,feeOre:commissionFee(order)}});
    const payload={id,month:body.month,reference:body.reference.trim(),createdAt:now,orders:snapshots,valueOre:snapshots.reduce((n:number,o:any)=>n+o.valueOre,0),freightCostOre:snapshots.reduce((n:number,o:any)=>n+o.freightCostOre,0),feeOre:snapshots.reduce((n:number,o:any)=>n+o.feeOre,0)};
    const statements:D1PreparedStatement[]=[];
    parsed.forEach(({row,order}:any)=>statements.push(auditStatement(user,'order',order.id,'Ordre fakturert',`Faktura ${payload.reference}. ${commissionRate(order)} %: ${commissionFee(order)/100} kr eks. mva.`,{id:row.id,updatedAt:row.updated_at})));
    statements.push(db.prepare('INSERT INTO invoice_batches(id,month,reference,payload,created_at) VALUES(?,?,?,?,?)').bind(id,body.month,payload.reference,JSON.stringify(payload),now));
    snapshots.forEach((o:any)=>statements.push(db.prepare('INSERT INTO invoice_orders(order_id,batch_id) VALUES(?,?)').bind(o.id,id)));
    statements.push(auditStatement(user,'invoice',id,'Fakturagrunnlag registrert',`Faktura ${payload.reference}, ${body.month}, ${snapshots.length} ordre.`));
    await db.batch(statements);return NextResponse.json(payload);
  }catch(e){if(String(e).includes('invoice_orders.order_id')||String(e).includes('history_guard_valid'))return NextResponse.json({error:'En valgt ordre er endret eller fakturert i et annet vindu. Oppdater oversikten.'},{status:409});console.error('Invoice snapshot failed',e);return NextResponse.json({error:'Kunne ikke registrere fakturagrunnlaget.'},{status:503})}
}
