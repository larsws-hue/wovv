export function orderIdentity(customer:string, orderNumber:string):string {
  const normalize=(value:string)=>value.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('nb-NO');
  return JSON.stringify([normalize(customer),normalize(orderNumber)]);
}
