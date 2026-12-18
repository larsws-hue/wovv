import { NextRequest, NextResponse } from 'next/server';
import { getChatGPTUser } from '../../chatgpt-auth';
import { getRawDb,getDocumentsBucket } from '../../../db';
import { isPrivateTotal } from '../../portal-model';
import { auditStatement } from '../../portal-server';
export async function GET(request:NextRequest){
  if(!await getChatGPTUser())return NextResponse.json({error:'Logg inn først.'},{status:401});
  try{
    const db=getRawDb(),id=request.nextUrl.searchParams.get('id');
    if(id){const row=await db.prepare('SELECT * FROM documents WHERE id=?').bind(id).first<{object_key:string;name:string;mime:string}>();if(!row)return NextResponse.json({error:'Dokumentet finnes ikke.'},{status:404});const object=await getDocumentsBucket().get(row.object_key);if(!object)return NextResponse.json({error:'Dokumentet er ikke tilgjengelig.'},{status:404});return new Response(object.body,{headers:{'Content-Type':row.mime,'Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(row.name).replace(/'/g,'%27')}`,'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'}})}
    const orderId=request.nextUrl.searchParams.get('orderId');const rows=orderId?await db.prepare('SELECT id,order_id,order_number,customer,name,mime,bytes,created_at FROM documents WHERE order_id=? ORDER BY created_at DESC').bind(orderId).all():await db.prepare('SELECT id,order_id,order_number,customer,name,mime,bytes,created_at FROM documents ORDER BY created_at DESC').all();return NextResponse.json(rows.results);
  }catch{return NextResponse.json({error:'Kunne ikke hente dokumentene.'},{status:503})}
}
export async function POST(request:NextRequest){
  const user=await getChatGPTUser();if(!user)return NextResponse.json({error:'Logg inn først.'},{status:401});
  if(Number(request.headers.get('content-length')||0)>11*1024*1024)return NextResponse.json({error:'Maksimal filstørrelse er 10 MB.'},{status:413});
  let key:string|undefined;
  try{
    const form=await request.formData(),file=form.get('file'),orderId=form.get('orderId');
    if(!(file instanceof File)||!file.size||file.size>10*1024*1024||typeof orderId!=='string')return NextResponse.json({error:'Velg en PDF, PNG eller JPG på opptil 10 MB.'},{status:400});
    const db=getRawDb();const order=await db.prepare('SELECT customer,order_number,payload FROM orders WHERE id=?').bind(orderId).first<{customer:string;order_number:string;payload:string}>();if(!order)return NextResponse.json({error:'Lagre ordren før du legger til dokumenter.'},{status:409});
    if(isPrivateTotal(JSON.parse(order.payload)))return NextResponse.json({error:'Dokumenter lagres ikke på anonyme privatsalg.'},{status:400});
    const buffer=await file.arrayBuffer(),bytes=new Uint8Array(buffer);const mime=bytes[0]===0x25&&bytes[1]===0x50&&bytes[2]===0x44&&bytes[3]===0x46&&bytes[4]===0x2d?'application/pdf':bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47&&bytes[4]===0x0d&&bytes[5]===0x0a?'image/png':bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff?'image/jpeg':'';
    if(!mime)return NextResponse.json({error:'Filformatet må være PDF, PNG eller JPG.'},{status:400});
    const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',buffer))].map(n=>n.toString(16).padStart(2,'0')).join('');
    if(await db.prepare('SELECT id FROM documents WHERE order_id=? AND sha256=?').bind(orderId,hash).first())return NextResponse.json({ok:true,existing:true});
    const id=crypto.randomUUID(),name=file.name.replace(/[\u0000-\u001f/\\]/g,'_').slice(0,200)||'Dokument';key=`orders/${orderId}/${id}`;
    await getDocumentsBucket().put(key,buffer,{httpMetadata:{contentType:mime}});
    await db.batch([db.prepare('INSERT INTO documents(id,order_id,order_number,customer,name,mime,sha256,bytes,object_key,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(id,orderId,order.order_number,order.customer,name,mime,hash,file.size,key,Date.now()),auditStatement(user,'order',orderId,'Dokument lagt til',name)]);
    return NextResponse.json({ok:true,id});
  }catch(e){if(key)await getDocumentsBucket().delete(key).catch(()=>{});if(String(e).includes('documents.order_id'))return NextResponse.json({ok:true,existing:true});console.error('Document upload failed',e);return NextResponse.json({error:'Kunne ikke arkivere dokumentet. Prøv igjen.'},{status:503})}
}
