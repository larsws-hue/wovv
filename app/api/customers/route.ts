import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { getChatGPTUser } from '../../chatgpt-auth';
import { auditStatement } from '../../portal-server';
import { getDb,getRawDb } from '../../../db';
import { customers, orders } from '../../../db/schema';

const normalize = (name: string) => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('nb-NO');
const fields = ['organizationNumber','contactPerson','email','phone','address','postalCode','city','note'] as const;
const SHARED_OWNER = 'wovv-shared';

export async function GET() {
  const user = await getChatGPTUser();
  if (!user) return NextResponse.json({ error: 'Logg inn først.' }, { status: 401 });
  try {
    const db = getDb();
    const saved = await db.select().from(customers);
    const existing = new Set(saved.map(c => c.normalizedName));
    const previous = await db.select({customer:orders.customer}).from(orders);
    const legacy = previous.filter(o => {
      const key = normalize(o.customer);
      if (!key || existing.has(key)) return false;
      existing.add(key); return true;
    }).map(o => ({ id:`legacy:${normalize(o.customer)}`, name:o.customer.trim(), normalizedName:normalize(o.customer), ownerId:SHARED_OWNER, updatedAt:0,
      customerType:'business',organizationNumber:'', contactPerson:'', email:'', phone:'', address:'', postalCode:'', city:'', note:'' }));
    return NextResponse.json([...saved,...legacy].sort((a,b)=>a.name.localeCompare(b.name,'nb-NO')));
  } catch { return NextResponse.json({ error: 'Kunne ikke hente kundene.' }, { status: 503 }); }
}

export async function PUT(request: NextRequest) {
  const user = await getChatGPTUser();
  if (!user) return NextResponse.json({ error: 'Logg inn først.' }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Ugyldig kundekort.' }, { status: 400 }); }
  if (!body || (body.customerType!==undefined&&!['business','private'].includes(String(body.customerType))) || typeof body.name !== 'string' || !normalize(body.name) || body.name.length > 200 || fields.some(f => typeof body[f] !== 'string' || (body[f] as string).length > 1000))
    return NextResponse.json({ error: 'Kontroller kundeopplysningene.' }, { status: 400 });
  const id = typeof body.id === 'string' && /^[a-f0-9-]{36}$/.test(body.id) ? body.id : crypto.randomUUID();
  const name = body.name.trim().replace(/\s+/g,' '), normalizedName = normalize(name);
  try {
    const db = getDb();
    const matching = await db.select({id:customers.id}).from(customers).where(eq(customers.normalizedName,normalizedName)).limit(1);
    if (matching.length && matching[0].id !== id) return NextResponse.json({ error: 'Kunden finnes allerede.' }, { status: 409 });
    const data = {customerType:(body.customerType||'business') as string,name,normalizedName,organizationNumber:body.organizationNumber as string,contactPerson:body.contactPerson as string,email:body.email as string,phone:body.phone as string,address:body.address as string,postalCode:body.postalCode as string,city:body.city as string,note:body.note as string,updatedAt:Date.now()};
    const raw=getRawDb();const exists=await raw.prepare('SELECT id FROM customers WHERE id=?').bind(id).first();
    const values=[data.customerType,name,normalizedName,data.organizationNumber,data.contactPerson,data.email,data.phone,data.address,data.postalCode,data.city,data.note,data.updatedAt];
    const statement=exists?raw.prepare('UPDATE customers SET customer_type=?,name=?,normalized_name=?,organization_number=?,contact_person=?,email=?,phone=?,address=?,postal_code=?,city=?,note=?,updated_at=? WHERE id=?').bind(...values,id):raw.prepare('INSERT INTO customers(customer_type,name,normalized_name,organization_number,contact_person,email,phone,address,postal_code,city,note,updated_at,id,owner_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(...values,id,SHARED_OWNER);
    await raw.batch([statement,auditStatement(user,'customer',id,exists?'Kundekort oppdatert':'Kunde opprettet',name)]);
    return NextResponse.json({id,...data});
  } catch { return NextResponse.json({ error: 'Kunne ikke lagre kundekortet.' }, { status: 503 }); }
}
