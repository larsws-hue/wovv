import {deliveredValue,orderType,type PortalOrder} from './portal-model';
const dayMs=86400000;
const osloDay=(ms:number)=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Oslo',year:'numeric',month:'2-digit',day:'2-digit'}).format(ms);
export function isoWeek(date:string){
 const day=new Date(date+'T12:00:00Z');const weekday=day.getUTCDay()||7;
 const monday=new Date(day.getTime()-(weekday-1)*dayMs);
 const thursday=new Date(monday.getTime()+3*dayMs);const year=thursday.getUTCFullYear();
 const jan4=new Date(Date.UTC(year,0,4,12));const firstMonday=jan4.getTime()-((jan4.getUTCDay()||7)-1)*dayMs;
 return {year,week:Math.round((monday.getTime()-firstMonday)/(7*dayMs))+1,start:monday.toISOString().slice(0,10),end:new Date(monday.getTime()+6*dayMs).toISOString().slice(0,10)};
}
export const shipmentWeek=(order:PortalOrder)=>order.sentAt&&Number.isFinite(order.sentAt)?isoWeek(osloDay(order.sentAt)):undefined;
export function weeklySales(orders:PortalOrder[],year:number,now=Date.now()){
 const todayWeek=isoWeek(osloDay(now));const lastWeek=isoWeek(`${year}-12-28`).week;
 const limit=year===todayWeek.year?todayWeek.week:year>todayWeek.year?0:lastWeek;
 const jan4=new Date(Date.UTC(year,0,4,12));const firstMonday=jan4.getTime()-((jan4.getUTCDay()||7)-1)*dayMs;
 const rows=Array.from({length:limit},(_,i)=>({year,week:i+1,start:new Date(firstMonday+i*7*dayMs).toISOString().slice(0,10),end:new Date(firstMonday+(i*7+6)*dayMs).toISOString().slice(0,10),orderCount:0,missingCount:0,netOre:0,businessOre:0,privateOre:0}));
 let missingDateCount=0;
 for(const order of orders){
  if(order.status!=='sent')continue;
  const week=shipmentWeek(order);
  if(!week){if(order.orderDate.startsWith(String(year)+'-'))missingDateCount++;continue;}
  if(week.year!==year)continue;
  // A manually entered future shipment stays visible even beyond the current week.
  while(rows.length<week.week){const i=rows.length;rows.push({year,week:i+1,start:new Date(firstMonday+i*7*dayMs).toISOString().slice(0,10),end:new Date(firstMonday+(i*7+6)*dayMs).toISOString().slice(0,10),orderCount:0,missingCount:0,netOre:0,businessOre:0,privateOre:0});}
  const row=rows[week.week-1];row.orderCount++;
  if(order.lines.some(l=>l.priceMissing)){row.missingCount++;continue;}
  const net=deliveredValue(order);row.netOre+=net;
  if(orderType(order)==='private')row.privateOre+=net;else row.businessOre+=net;
 }
 return {rows:rows.reverse(),netOre:rows.reduce((n,r)=>n+r.netOre,0),missingCount:rows.reduce((n,r)=>n+r.missingCount,0),orderCount:rows.reduce((n,r)=>n+r.orderCount,0),missingDateCount,currentWeek:todayWeek.year===year?todayWeek.week:undefined};
}
