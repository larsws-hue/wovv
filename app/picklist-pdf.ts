import {jsPDF} from 'jspdf';
import {autoTable} from 'jspdf-autotable';
import {normalizeSku,orderType,type PortalOrder,type Product} from './portal-model';

export type PdfAssets={regular:string;bold:string;logo:string};
export function createPicklistPdf(order:PortalOrder,products:Product[],assets:PdfAssets){
 const doc=new jsPDF({orientation:'portrait',unit:'mm',format:'a4'});
 doc.addFileToVFS('Wovv-Regular.ttf',assets.regular);doc.addFont('Wovv-Regular.ttf','Wovv','normal');
 doc.addFileToVFS('Wovv-Bold.ttf',assets.bold);doc.addFont('Wovv-Bold.ttf','Wovv','bold');
 doc.setFont('Wovv','normal');doc.setProperties({title:`Plukkliste - ${order.orderNumber||order.customer}`,author:'Wovv'});
 const table=(body:string[][],startY:number)=>{autoTable(doc,{body,startY,theme:'plain',margin:{left:14,right:14,top:16,bottom:18},rowPageBreak:'avoid',styles:{font:'Wovv',fontSize:9,cellPadding:2,overflow:'linebreak'},columnStyles:{0:{cellWidth:182}}});return (doc as jsPDF&{lastAutoTable:{finalY:number}}).lastAutoTable.finalY};
 doc.addImage(assets.logo,'PNG',14,12,17,21.08);doc.setFont('Wovv','bold');doc.setFontSize(21);doc.text('Plukkliste',37,23);
 doc.setFont('Wovv','normal');doc.setFontSize(9);
 let y=table([[`Ordre: ${order.orderNumber||'-'}    Dato: ${order.orderDate||'-'}`],[`Kunde: ${order.customer||'-'}`],[`Antall varelinjer: ${order.lines.length}`]],37)+3;
 if(orderType(order)==='private')y=table([[`Levering til: ${order.recipientName||order.customer}`],[`${order.deliveryAddress||''}\n${order.deliveryPostalCode||''} ${order.deliveryCity||''}`],[[order.recipientPhone,order.recipientEmail].filter(Boolean).join(' · ')]],y)+4;
 const locations=new Map(products.map(p=>[normalizeSku(p.sku),p.location]));
 autoTable(doc,{startY:y,margin:{left:14,right:14,top:16,bottom:18},showHead:'everyPage',rowPageBreak:'avoid',theme:'grid',
 head:[['Plukk','Wovv nr.','Kundens nr.','Varenavn','Bestilt','Levert']],
 body:order.lines.map(l=>['',l.sku,l.customerSku||'-',l.name+(locations.get(normalizeSku(l.sku))?'\nLagerplass: '+locations.get(normalizeSku(l.sku)):''),String(l.ordered),l.delivered?String(l.delivered):'']),
 styles:{font:'Wovv',fontSize:8,cellPadding:2,lineColor:[215,223,231],lineWidth:.15,overflow:'linebreak',textColor:[22,35,53]},
 headStyles:{fillColor:[236,241,246],textColor:[22,35,53],fontStyle:'bold',fontSize:7.5},
 columnStyles:{0:{cellWidth:12},1:{cellWidth:21},2:{cellWidth:22},3:{cellWidth:97},4:{cellWidth:15,halign:'right'},5:{cellWidth:15,halign:'right'}},
 didDrawCell:({section,column,cell,row})=>{if(section!=='body'||column.index!==0)return;const x=cell.x+4,z=cell.y+3;doc.setDrawColor(70);doc.setLineWidth(.25);doc.rect(x,z,3.5,3.5);if(order.lines[row.index]?.picked){doc.line(x+.5,z+1.8,x+1.4,z+2.8);doc.line(x+1.4,z+2.8,x+3,z+.6)}}});
 y=(doc as jsPDF&{lastAutoTable:{finalY:number}}).lastAutoTable.finalY+5;
 if(order.note)y=table([['Merknad\n'+order.note]],y)+4;
 table([['Plukket av: __________________________    Dato: __________________']],y);
 const pages=doc.getNumberOfPages();for(let p=1;p<=pages;p++){doc.setPage(p);doc.setFont('Wovv','normal');doc.setFontSize(8);doc.setTextColor(100);doc.text(`Side ${p} av ${pages}`,196,287,{align:'right'})}
 return doc;
}
let cachedAssets:Promise<PdfAssets>|undefined;
async function loadAssets():Promise<PdfAssets>{
 const font=async(path:string)=>{const r=await fetch(path);if(!r.ok)throw new Error('Kunne ikke laste PDF-skriften.');const bytes=new Uint8Array(await r.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(binary)};
 const logo=new Promise<string>((resolve,reject)=>{const image=new Image();image.onload=()=>{const canvas=document.createElement('canvas');canvas.width=508;canvas.height=630;const ctx=canvas.getContext('2d');if(!ctx){reject(new Error('Kunne ikke lage PDF-logo.'));return}ctx.drawImage(image,0,0,508,630);resolve(canvas.toDataURL('image/png'))};image.onerror=()=>reject(new Error('Kunne ikke laste Wovv-logo.'));image.src='/wovv-logo.svg'});
 const [regular,bold,logoData]=await Promise.all([font('/pdf-fonts/DejaVuSans.ttf'),font('/pdf-fonts/DejaVuSans-Bold.ttf'),logo]);return {regular,bold,logo:logoData};
}
export async function loadWovvPdfAssets(){
 if(!cachedAssets)cachedAssets=loadAssets().catch(e=>{cachedAssets=undefined;throw e});
 return cachedAssets;
}
export async function downloadPicklistPdf(order:PortalOrder,products:Product[]){
 if(!cachedAssets)cachedAssets=loadAssets().catch(e=>{cachedAssets=undefined;throw e});
 const doc=createPicklistPdf(order,products,await cachedAssets);
 const filename=('Plukkliste-'+(order.orderNumber||order.customer||'ordre')).replace(/[^\p{L}\p{N}._-]+/gu,'-').slice(0,120)+'.pdf';
 doc.save(filename);
}
