import { getRawDb } from '../db';
import type { ChatGPTUser } from './chatgpt-auth';
export const auditStatement=(user:ChatGPTUser,entityType:string,entityId:string,action:string,detail:string,expected?:{id:string;updatedAt:number;unbilled?:boolean})=>{
  const db=getRawDb();
  if(expected)return db.prepare('INSERT INTO history(id,entity_type,entity_id,action,detail,actor,created_at,guard) VALUES(?,?,?,?,?,?,?,CASE WHEN EXISTS(SELECT 1 FROM orders WHERE id=? AND updated_at=?) AND (?=0 OR NOT EXISTS(SELECT 1 FROM invoice_orders WHERE order_id=?)) THEN 1 ELSE 0 END)').bind(crypto.randomUUID(),entityType,entityId,action,detail,user.displayName,Date.now(),expected.id,expected.updatedAt,expected.unbilled?1:0,expected.id);
  return db.prepare('INSERT INTO history(id,entity_type,entity_id,action,detail,actor,created_at) VALUES(?,?,?,?,?,?,?)').bind(crypto.randomUUID(),entityType,entityId,action,detail,user.displayName,Date.now());
};
