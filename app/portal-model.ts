export type PortalLine = {id:string;sku:string;customerSku?:string;name:string;ordered:number;delivered:number;priceOre:number;priceMilli?:number;priceMissing?:boolean;weightGrams?:number;picked:boolean;discountBps?:number;issue?:string;restAction?:'pending'|'cancelled'|'resolved'};
export type PortalOrder = {id:string;customer:string;orderNumber:string;orderDate:string;note:string;status?:'unprocessed'|'picked'|'sent';sentAt?:number;lines:PortalLine[];updatedAt?:number;carrier?:string;trackingNumber?:string;packages?:number;freightCostOre?:number;invoiceId?:string;invoiceReference?:string;sentDateManual?:string;stockTracked?:boolean;parentOrderId?:string;orderType?:'business'|'private';commissionRate?:5|10;privateTotalInclVatOre?:number;recipientName?:string;deliveryAddress?:string;deliveryPostalCode?:string;deliveryCity?:string;recipientPhone?:string;recipientEmail?:string};
export type Movement = {id:string;sku:string;name:string;quantity:number;kind:string;order_id?:string;receipt_id?:string;date:string;note:string;created_at:number;bestBefore?:string};
export type ReceiptLine = {sku:string;name:string;expected:number;received:number;damaged:number;note:string;bestBefore?:string};
export type Receipt = {id:string;date:string;reference:string;note:string;lines:ReceiptLine[];createdAt?:number;kind?:string;cancelledAt?:number;cancelReason?:string;updatedAt?:number;status?:'planned'|'received';expectedDate?:string};
export type InventoryData = {products:Product[];movements:Movement[];receipts:Receipt[]};
export type HistoryEntry = {id:string;entity_type:string;entity_id:string;action:string;detail:string;actor:string;created_at:number};
export type DocumentEntry = {id:string;order_id:string;order_number:string;customer:string;name:string;mime:string;bytes:number;created_at:number};
export type InvoiceSnapshot = {id:string;month:string;reference:string;createdAt:number;orders:{id:string;orderNumber:string;customer:string;sentAt:number;valueOre:number;feeOre:number;privateTotalInclVatOre?:number;freightCostOre?:number;orderFreightCostOre?:number;orderType?:'business'|'private';commissionRate?:5|10}[];valueOre:number;feeOre:number;freightCostOre?:number;cancelledAt?:number;cancelReason?:string};
export const normalizeSku=(sku:string)=>sku.normalize('NFKC').trim().toUpperCase();
export const lineValue=(l:PortalLine,count=l.delivered)=>Number((BigInt(count)*BigInt(l.priceMilli??l.priceOre*10)*BigInt(10000-(l.discountBps||0))+BigInt(50000))/BigInt(100000));
export const isPrivateTotal=(o:PortalOrder)=>o.orderType==='private'&&o.privateTotalInclVatOre!==undefined;
export const privateNetValue=(grossOre:number)=>Number((BigInt(grossOre)*BigInt(4)+BigInt(2))/BigInt(5));
export const deliveredValue=(order:PortalOrder)=>isPrivateTotal(order)?privateNetValue(order.privateTotalInclVatOre!):order.lines.reduce((sum,l)=>sum+lineValue(l),0);
export const orderType=(o:PortalOrder)=>o.orderType||'business';
export const commissionRate=(o:PortalOrder)=>o.commissionRate??(orderType(o)==='private'?10:5);
export const commissionFee=(o:PortalOrder)=>Number((BigInt(deliveredValue(o))*BigInt(commissionRate(o))+BigInt(50))/BigInt(100));
export const shippingMonth=(order:PortalOrder)=>order.sentAt?new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Oslo',year:'numeric',month:'2-digit'}).formatToParts(order.sentAt).filter(p=>p.type==='month'||p.type==='year').sort((a,b)=>a.type==='year'?-1:b.type==='year'?1:0).map(p=>p.value).join('-'):'';
export const remaining=(line:PortalLine)=>Math.max(0,line.ordered-line.delivered);
export function aggregateStock(data:InventoryData,orders:PortalOrder[]){
  const rows=new Map<string,{sku:string;name:string;onHand:number;reserved:number;available:number}>();
  const ensure=(sku:string,name:string)=>{const key=normalizeSku(sku);if(!key)return undefined;let row=rows.get(key);if(!row){row={sku:key,name,onHand:0,reserved:0,available:0};rows.set(key,row)}return row};
  data.products.forEach(p=>ensure(p.sku,p.name));
  data.movements.forEach(m=>{const row=ensure(m.sku,m.name);if(row)row.onHand+=m.quantity});
  orders.forEach(o=>o.lines.forEach(l=>{const row=ensure(l.sku,l.name);if(row&&o.status!=='sent')row.reserved+=l.restAction&&l.restAction!=='pending'?l.delivered:Math.max(l.ordered,l.delivered)}));
  return [...rows.values()].map(row=>({...row,available:row.onHand-row.reserved})).sort((a,b)=>a.sku.localeCompare(b.sku,'nb-NO',{numeric:true}));
}
export type CountLine = {sku:string;name:string;expected:number;fingerprint:string;counted:number|null;note:string;bestBefore?:string;lots?:{bestBefore:string;quantity:number}[]};
export type StockCount = {id:string;date:string;reference:string;note:string;status:'draft'|'completed';lines:CountLine[];updatedAt:number;createdAt:number;completedAt?:number};

export const deliveredTotal=(order:PortalOrder)=>deliveredValue(order)+(order.freightCostOre||0);

export type Product={sku:string;name:string;ean?:string;location?:string;note?:string;weightGrams?:number|null;minimumStock?:number;packSize?:number;updatedAt?:number};
export type ReturnLine={lineId:string;sku:string;name:string;quantity:number;damaged:number;note:string};
export type ReturnEntry={id:string;orderId:string;orderNumber:string;customer:string;date:string;reference:string;note:string;lines:ReturnLine[];createdAt:number;cancelledAt?:number;cancelReason?:string};

export const billableFreight=(o:PortalOrder)=>orderType(o)==='private'?0:(o.freightCostOre||0);

export const maxWeightGrams=10000000;
export const validWeight=(value:unknown):value is number=>Number.isSafeInteger(value)&&Number(value)>=0&&Number(value)<=maxWeightGrams;
export function unitWeight(line:PortalLine,products:Product[]){return line.weightGrams!==undefined?line.weightGrams:products.find(p=>normalizeSku(p.sku)===normalizeSku(line.sku))?.weightGrams??undefined}
export function orderWeight(order:PortalOrder,products:Product[],quantity:'ordered'|'delivered'){
 let grams=0,missing=0;
 for(const line of order.lines){if(!line[quantity])continue;const weight=unitWeight(line,products);if(weight===undefined){missing++;continue}grams+=weight*line[quantity]}
 return {grams,missing};
}
export const weightText=(grams:number)=>new Intl.NumberFormat('nb-NO',{minimumFractionDigits:0,maximumFractionDigits:3}).format(grams/1000)+' kg';

export const validBestBefore=(value:unknown):value is string=>typeof value==='string'&&(value===''||(/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T12:00:00Z'))&&new Date(value+'T12:00:00Z').toISOString().slice(0,10)===value));

export function reservedOrders(orders:PortalOrder[],sku:string){return orders.filter(o=>o.status!=='sent').map(o=>({order:o,quantity:o.lines.filter(l=>normalizeSku(l.sku)===normalizeSku(sku)).reduce((n,l)=>n+(l.restAction&&l.restAction!=='pending'?l.delivered:Math.max(l.ordered,l.delivered)),0)})).filter(r=>r.quantity>0)}
export function stockLots(movements:Movement[],sku:string){const rows=new Map<string,number>();for(const m of movements)if(normalizeSku(m.sku)===normalizeSku(sku)){const key=m.bestBefore||'';rows.set(key,(rows.get(key)||0)+m.quantity)}return [...rows].map(([bestBefore,quantity])=>({bestBefore,quantity})).filter(l=>l.quantity!==0).sort((a,b)=>(a.bestBefore||'9999').localeCompare(b.bestBefore||'9999'))}
export function allocateStock(lots:{bestBefore:string;quantity:number}[],quantity:number){let left=quantity;const rows:{bestBefore:string;quantity:number}[]=[];for(const lot of [...lots].sort((a,b)=>(a.bestBefore||'9999').localeCompare(b.bestBefore||'9999'))){const taken=Math.min(Math.max(0,lot.quantity),left);if(taken){rows.push({bestBefore:lot.bestBefore,quantity:-taken});left-=taken}if(!left)break}if(left){const undated=rows.find(l=>!l.bestBefore);if(undated)undated.quantity-=left;else rows.push({bestBefore:'',quantity:-left})}return rows}
export function expectedStock(data:InventoryData,sku:string){return data.receipts.filter(r=>r.status==='planned'&&!r.cancelledAt).map(receipt=>({receipt,quantity:receipt.lines.filter(l=>normalizeSku(l.sku)===normalizeSku(sku)).reduce((n,l)=>n+l.expected,0)})).filter(r=>r.quantity>0)}
export function expiryLabel(bestBefore:string,today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Oslo'}).format(new Date())){if(!bestBefore)return 'Uten dato';const days=Math.round((Date.parse(bestBefore+'T12:00:00Z')-Date.parse(today+'T12:00:00Z'))/86400000);return days<0?'Utløpt':days<=30?'Innen 30 dager':days<=90?'Innen 90 dager':'God holdbarhet'}
