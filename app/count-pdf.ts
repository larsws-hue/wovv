import {jsPDF} from 'jspdf';
import {autoTable} from 'jspdf-autotable';
import type {StockCount} from './portal-model';
import {loadWovvPdfAssets,type PdfAssets} from './picklist-pdf';
const dateText=(date:string)=>/^\d{4}-\d{2}-\d{2}$/.test(date)?date.split('-').reverse().join('.'):date;
export function createCountPdf(count:StockCount,assets:PdfAssets){
 const doc=new jsPDF({orientation:'portrait',unit:'mm',format:'a4'});
 doc.addFileToVFS('Wovv-Regular.ttf',assets.regular);doc.addFont('Wovv-Regular.ttf','Wovv','normal');
 doc.addFileToVFS('Wovv-Bold.ttf',assets.bold);doc.addFont('Wovv-Bold.ttf','Wovv','bold');
 doc.setFont('Wovv','normal');doc.setProperties({title:`Telleliste - ${count.reference||count.date}`,author:'Wovv'});
 doc.addImage(assets.logo,'PNG',14,12,17,21.08);doc.setFont('Wovv','bold');doc.setFontSize(21);doc.text('Telleliste',37,23);
 const plain=(body:string[][],startY:number)=>{autoTable(doc,{body,startY,theme:'plain',margin:{left:14,right:14,top:16,bottom:20},rowPageBreak:'avoid',styles:{font:'Wovv',fontSize:9,cellPadding:2,overflow:'linebreak'},columnStyles:{0:{cellWidth:182}}});return (doc as jsPDF&{lastAutoTable:{finalY:number}}).lastAutoTable.finalY};
 let y=plain([[`Telledato: ${dateText(count.date)}    Varer: ${count.lines.length}`],[`Referanse: ${count.reference||'-'}    Status: ${count.status==='completed'?'Fullført':'Under telling'}`],['Skriv 0 hvis varen ikke finnes. Tomt antall betyr ikke telt.']],37)+3;
 autoTable(doc,{startY:y,margin:{left:14,right:14,top:16,bottom:20},showHead:'everyPage',rowPageBreak:'avoid',theme:'grid',head:[['Wovv nr.','Varenavn','Registrert','Opptalt antall','Best før']],
 body:count.lines.map(l=>[l.sku,l.name+(l.note?'\nMerknad: '+l.note:''),String(l.expected),l.counted===null?'':String(l.counted),l.lots?l.lots.map(b=>(b.bestBefore?dateText(b.bestBefore):'Udatert')+': '+b.quantity+' stk.').join('\n'):l.bestBefore?dateText(l.bestBefore):'']),
 styles:{font:'Wovv',fontSize:8,cellPadding:3,minCellHeight:14,lineColor:[215,223,231],lineWidth:.15,overflow:'linebreak',textColor:[22,35,53]},headStyles:{fillColor:[236,241,246],textColor:[22,35,53],fontStyle:'bold',fontSize:8,minCellHeight:10},columnStyles:{0:{cellWidth:25},1:{cellWidth:73},2:{cellWidth:22,halign:'right'},3:{cellWidth:28,halign:'right'},4:{cellWidth:34}}});
 y=(doc as jsPDF&{lastAutoTable:{finalY:number}}).lastAutoTable.finalY+5;
 if(count.note)y=plain([['Merknad\n'+count.note]],y)+4;
 plain([['Telt av: __________________________    Dato: __________________']],y);
 const pages=doc.getNumberOfPages();for(let p=1;p<=pages;p++){doc.setPage(p);doc.setFont('Wovv','normal');doc.setFontSize(8);doc.setTextColor(100);doc.text(`Side ${p} av ${pages}`,196,287,{align:'right'})}
 return doc;
}
export async function downloadCountPdf(count:StockCount){
 const doc=createCountPdf(count,await loadWovvPdfAssets());
 const filename=('Telleliste-'+(count.reference||count.date)+'-'+count.id.slice(0,8)).replace(/[^\p{L}\p{N}._-]+/gu,'-').slice(0,120)+'.pdf';doc.save(filename);
}
