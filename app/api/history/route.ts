import { NextRequest, NextResponse } from 'next/server';
import { getChatGPTUser } from '../../chatgpt-auth';
import { getRawDb } from '../../../db';
export async function GET(request:NextRequest){
  if(!await getChatGPTUser())return NextResponse.json({error:'Logg inn først.'},{status:401});
  try{
    const params=request.nextUrl.searchParams,id=params.get('entityId'),year=params.get('year');const cursor=(params.get('before')||'').split('|'),before=Number(cursor[0])||Date.now()+1,cursorId=cursor[1]||'\uffff';
    const conditions=['(created_at<? OR (created_at=? AND id<?))'],values:(string|number)[]=[before,before,cursorId];
    if(id){conditions.push('entity_id=?');values.push(id)}else if(year&&/^\d{4}$/.test(year)){conditions.push('created_at>=? AND created_at<?');values.push(Date.parse(`${Number(year)-1}-12-31T23:00:00Z`),Date.parse(`${year}-12-31T23:00:00Z`))}
    const rows=await getRawDb().prepare(`SELECT * FROM history WHERE ${conditions.join(' AND ')} ORDER BY created_at DESC,id DESC LIMIT 100`).bind(...values).all();return NextResponse.json(rows.results);
  }catch{return NextResponse.json({error:'Kunne ikke hente historikken.'},{status:503})}
}
