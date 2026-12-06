import {Lasso,X} from 'lucide-react';
import {flushSync} from 'react-dom';
import { useEffect, useRef, useState, type ReactNode, type PointerEvent } from 'react';
import { Renderer, Stave, Barline, StaveNote, Voice, Formatter, Beam, Tuplet, Dot, Articulation, GraceNote, GraceNoteGroup, Annotation } from 'vexflow';
import type { MidiPattern, DrumNote } from './midi';
import { quantizeScore } from './notationEngine';
import { scorePdf } from './scorePdf';

export type ScoreSettings={title:string;author:string;tempoText:string;headerGap:number;barsPerLine:number;autoLayout:boolean;staffScale:number;scoreMode:'full'|'compact';margin:number;paper:string;orientation:string;includeHighlights:boolean;includeText:boolean};
type TextStyle={color:string;size:number;font:string;bold:boolean;x:number;y:number};
type ScoreMarker={tick:number;name:string;endTick?:number;spanKind?:'crescendo'|'decrescendo'|'tie';pitch?:number;textStyle?:TextStyle};
type TextDraft={index:number;tick:number;value:string;style:TextStyle;left:number;top:number;scale:number};
type AnnotatedNote=DrumNote & {highlight?:string;highlightOpacity?:number;highlightMode?:'note'|'vertical'|'phrase'|'bar';highlightWidth?:number;scoreText?:string;dynamic?:string;scoreTextSize?:number;scoreTextColor?:string;scoreTextBold?:boolean;scoreTextItalic?:boolean;scoreTextFont?:string;scoreTextPosition?:string};
const keys: Record<number,string> = {
35:'f/4',36:'f/4',37:'c/5/x',38:'c/5',39:'c/5/x',40:'c/5',
41:'a/4',43:'b/4',45:'d/5',47:'d/5',48:'e/5',50:'f/5',
42:'g/5/x',44:'d/4/x',46:'g/5/x',49:'a/5/x',51:'f/5/x',
52:'c/6/x',53:'f/5/d',55:'c/6/x',57:'b/5/x',59:'f/5/x'
};

export default function DrumScore({pattern,onSelect,selectedIndex=-1,exportOptions,onGroup,selectedIndices=[],onDeleteNotes,undo,redo,onMenu,cursor=0,onDeleteSelection,onCopySelection,onPasteSelection,hasScoreClipboard=false,sharedLasso,onLassoChange,onMoveGroup,textPlacement,textDefaults,onSaveText,onCancelText,spanPlacement,onSpanPoint,scoreSettings,onScoreSettingsChange}:{scoreSettings?:Partial<ScoreSettings>;onScoreSettingsChange?:(patch:Partial<ScoreSettings>)=>void;spanPlacement?:boolean;onSpanPoint?:(tick:number)=>void;textPlacement?:boolean;textDefaults?:Omit<TextStyle,'x'|'y'>;onSaveText?:(index:number,tick:number,value:string,style:TextStyle)=>void;onCancelText?:()=>void;onMoveGroup?:(ids:number[],delta:number)=>void;sharedLasso?:boolean;onLassoChange?:(value:boolean)=>void;pattern:MidiPattern & {scoreBarCount?:number;scoreBarOffset?:number;studioMarkers?:ScoreMarker[]};onSelect?:(index:number)=>void;selectedIndex?:number;exportOptions?:ReactNode;onGroup?:(indices:number[])=>void;selectedIndices?:number[];onDeleteAnnotations?:(indices:number[])=>void;onDeleteNotes?:(indices:number[])=>void;undo?:()=>void;redo?:()=>void;onMenu?:(ids:number[],tick:number)=>void;cursor?:number;onDeleteMarkers?:(indices:number[])=>void;onDeleteMarks?:(marks:{index:number;kind:string}[])=>void;onDeleteSelection?:(notes:number[],texts:number[],markers:number[],marks:string[])=>void;onCopySelection?:(notes:number[],texts:number[],markers:number[],marks:string[],action:"Copy"|"Cut"|"Duplicate")=>void;onPasteSelection?:(tick:number)=>void;hasScoreClipboard?:boolean}){
 const host=useRef<HTMLDivElement>(null);const fitPreview=!onSelect&&!onGroup;
 const [textDraft,setTextDraft]=useState<TextDraft|null>(null);const textInput=useRef<HTMLTextAreaElement>(null);const textDrag=useRef<{pointer:number;x:number;y:number;left:number;top:number}|null>(null);
 function locateText(clientX:number,clientY:number){const h=host.current;if(!h)return null;const bars=Array.from(h.querySelectorAll('[data-paste-bar]'));const b=bars.find(b=>{const r=b.getBoundingClientRect();return clientX>=r.left&&clientX<=r.right&&clientY>=r.top&&clientY<=r.bottom;});if(!b)return null;const r=b.getBoundingClientRect(),hr=h.getBoundingClientRect();const x=Math.max(0,Math.min(.99,(clientX-r.left)/Math.max(1,r.width))),y=Math.max(0,Math.min(.98,(clientY-r.top)/Math.max(1,r.height)));const start=Number(b.getAttribute('data-paste-bar')),span=Number(b.getAttribute('data-paste-span'));return {tick:Math.round(start+Math.min(span-1,x*span)),x,y,left:r.left-hr.left+x*r.width,top:r.top-hr.top+y*r.height,scale:r.width/Math.max(1,Number(b.getAttribute('width')))};}
 function startText(e:PointerEvent<HTMLDivElement>,index=-1){const m=index>=0?pattern.studioMarkers?.[index]:undefined;const target=index>=0?host.current?.querySelector('[data-free-text-index="'+index+'"]'):null;const rect=target?.getBoundingClientRect();const pos=locateText(rect?rect.left+.5:e.clientX,rect?rect.top+rect.height*.8:e.clientY);if(!pos)return;const style=m?.textStyle??{...(textDefaults??{color:'#202020',size:14,font:'Arial',bold:false}),x:pos.x,y:pos.y};flushSync(()=>setTextDraft({index,tick:m?.tick??pos.tick,value:m?.name??'',style,left:pos.left,top:pos.top,scale:pos.scale}));textInput.current?.focus({preventScroll:true});held.current=true;}
 function finishText(save:boolean){if(textDraft&&save&&textDraft.value.trim())onSaveText?.(textDraft.index,textDraft.tick,textDraft.value.trim(),textDraft.style);else onCancelText?.();setTextDraft(null);textDrag.current=null;}
 useEffect(()=>{if(textDraft){textInput.current?.focus();}},[textDraft?.index]);

 const [mixedTick,setMixedTick]=useState(0);
 const [mixedMenu,setMixedMenu]=useState<number[]|null>(null);
 const [localLasso,setLocalLasso]=useState(false);const lasso=sharedLasso??localLasso;const setLasso=(fn:(v:boolean)=>boolean)=>{const next=fn(lasso);setLocalLasso(next);onLassoChange?.(next);};
 useEffect(()=>{if(lasso&&textDraft)setTextDraft(null);},[lasso]);
 const [annotationIds,setAnnotationIds]=useState<number[]>([]);
 const [markerIds,setMarkerIds]=useState<number[]>([]);
 const [markIds,setMarkIds]=useState<string[]>([]);
 function tickAt(e:PointerEvent<HTMLDivElement>){const bars=Array.from(host.current?.querySelectorAll('[data-paste-bar]')??[]);const bar=bars.find(b=>{const r=b.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;});if(!bar)return cursor;const r=bar.getBoundingClientRect();const start=Number(bar.getAttribute('data-paste-bar'));const span=Number(bar.getAttribute('data-paste-span'));const step=pattern.ppq/4;return Math.round(start+Math.min(Math.max(0,span-step),Math.round((e.clientX-r.left)/Math.max(1,r.width)*span/step)*step));}
 const hold=useRef<ReturnType<typeof setTimeout>|null>(null);
 const origin=useRef<{x:number;y:number}|null>(null);
 const held=useRef(false);
 function cancelHold(){if(hold.current!==null)clearTimeout(hold.current);hold.current=null;}
 useEffect(()=>()=>{if(hold.current!==null)clearTimeout(hold.current);},[]);
 const gesture=useRef<{pointer:number;layer:SVGSVGElement;outline:SVGPolygonElement;points:{x:number;y:number}[];startX:number;startY:number;moved:boolean}|null>(null);
 const selectable='[data-note-indices],[data-annotation-indices],[data-marker-index],[data-mark-key]';
 function point(e:PointerEvent<HTMLDivElement>){return {x:e.clientX,y:e.clientY};}
 function cancelLasso(){
  gesture.current?.layer.remove();
  gesture.current=null;
 }
 function appendPoint(e:PointerEvent<HTMLDivElement>){
  const g=gesture.current;
  if(!g||e.pointerId!==g.pointer)return;
  const p=point(e);
  g.points.push(p);
  const rect=g.layer.getBoundingClientRect();
  const pt=g.layer.createSVGPoint();
  pt.x=p.x-rect.left;
  pt.y=p.y-rect.top;
  g.outline.points.appendItem(pt);
  if(Math.hypot(e.clientX-g.startX,e.clientY-g.startY)>=8)g.moved=true;
 }
 useEffect(()=>cancelLasso,[]);
 function beginLasso(e:PointerEvent<HTMLDivElement>){
  if(!host.current)return;
  // Keep the pen trace outside the zoomed score, in viewport CSS pixels.
  const layer=document.createElementNS('http://www.w3.org/2000/svg','svg');
  layer.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9998';
  layer.setAttribute('aria-hidden','true');
  document.body.appendChild(layer);
  const outline=document.createElementNS('http://www.w3.org/2000/svg','polygon');
  outline.setAttribute('data-selection-overlay','1');
  outline.setAttribute('pointer-events','none');
  outline.setAttribute('fill','#ffaa6622');
  outline.setAttribute('stroke','#e87924');
  outline.setAttribute('stroke-dasharray','5 4');
  layer.appendChild(outline);
  gesture.current={pointer:e.pointerId,layer,outline,points:[],startX:e.clientX,startY:e.clientY,moved:false};
  e.currentTarget.setPointerCapture(e.pointerId);
  appendPoint(e);
 }
 function finish(e:PointerEvent<HTMLDivElement>,includeCurrent=true){
  if(includeCurrent)appendPoint(e);
  const g=gesture.current;
  if(!g||g.pointer!==e.pointerId)return;
  const poly=g.points;
  cancelLasso();
  const targets=Array.from(host.current?.querySelectorAll<SVGGraphicsElement>(selectable)??[]);
  const inside=(x:number,y:number)=>{
   let hit=false;
   for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[i],b=poly[j];
    if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)hit=!hit;
   }
   return hit;
  };
  let selected:SVGGraphicsElement[];
  if(g.moved){
   const bounds=poly.reduce((r,p)=>({left:Math.min(r.left,p.x),right:Math.max(r.right,p.x),top:Math.min(r.top,p.y),bottom:Math.max(r.bottom,p.y)}),{left:Infinity,right:-Infinity,top:Infinity,bottom:-Infinity});
   selected=targets.filter(el=>{
    const {left:x,top:y,width,height}=el.getBoundingClientRect();
    if(width<=0||height<=0||x>bounds.right||x+width<bounds.left||y>bounds.bottom||y+height<bounds.top)return false;
    if(el.hasAttribute('data-note-indices')&&inside(x+width/2,y+height/2))return true;
    let hits=0;
    for(let i=0;i<10;i++)for(let j=0;j<10;j++){
     if(inside(x+(i+.5)*width/10,y+(j+.5)*height/10)&&++hits>=30)return true;
    }
    return false;
   });
  }else{
   const candidates=targets.filter(el=>{
    const r=el.getBoundingClientRect();
    return e.clientX>=r.left-3&&e.clientX<=r.right+3&&e.clientY>=r.top-3&&e.clientY<=r.bottom+3;
   });
   const hit=candidates.find(el=>el.hasAttribute('data-note-indices'))??candidates[0];
   selected=hit?[hit]:[];
  }
  const values=(attr:string)=>[...new Set(selected.flatMap(el=>el.getAttribute(attr)?.split(',')??[]))];
  setAnnotationIds(values('data-annotation-indices').map(Number));
  setMarkerIds(values('data-marker-index').map(Number));
  setMarkIds(values('data-mark-key'));
  onGroup?.(values('data-note-indices').map(Number));
 }
 const [error,setError]=useState('');
 const [pdfBusy,setPdfBusy]=useState(false);
 const [exportOpen,setExportOpen]=useState(false);
 const [validation,setValidation]=useState('');
 const [localIncludeHighlights,setLocalIncludeHighlights]=useState<boolean>(true);const includeHighlights=scoreSettings?.includeHighlights??localIncludeHighlights;const setIncludeHighlights=(value:boolean)=>{if(onScoreSettingsChange)onScoreSettingsChange({includeHighlights:value});else setLocalIncludeHighlights(value);};
 const [localIncludeText,setLocalIncludeText]=useState<boolean>(true);const includeText=scoreSettings?.includeText??localIncludeText;const setIncludeText=(value:boolean)=>{if(onScoreSettingsChange)onScoreSettingsChange({includeText:value});else setLocalIncludeText(value);};
 const [localBarsPerLine,setLocalBarsPerLine]=useState<number>(4);const barsPerLine=scoreSettings?.barsPerLine??localBarsPerLine;const setBarsPerLine=(value:number)=>{if(onScoreSettingsChange)onScoreSettingsChange({barsPerLine:value});else setLocalBarsPerLine(value);};
 const [localAutoLayout,setLocalAutoLayout]=useState<boolean>(true);const autoLayout=scoreSettings?.autoLayout??localAutoLayout;const setAutoLayout=(value:boolean)=>{if(onScoreSettingsChange)onScoreSettingsChange({autoLayout:value});else setLocalAutoLayout(value);};
 const splitVoices=false;
 const [localScoreMode,setLocalScoreMode]=useState<'full'|'compact'>('full');const scoreMode=scoreSettings?.scoreMode??localScoreMode;const setScoreMode=(value:'full'|'compact')=>{if(onScoreSettingsChange)onScoreSettingsChange({scoreMode:value});else setLocalScoreMode(value);};
 const [localStaffScale,setLocalStaffScale]=useState<number>(100);const staffScale=scoreSettings?.staffScale??localStaffScale;const setStaffScale=(value:number)=>{if(onScoreSettingsChange)onScoreSettingsChange({staffScale:value});else setLocalStaffScale(value);};const zoomFrame=useRef(0);const liveZoom=useRef(1.25);const pan=useRef<{x:number;y:number}|null>(null);const fingers=useRef(new Map<number,{x:number;y:number}>());const pinch=useRef<{distance:number;zoom:number}|null>(null);const drag=useRef<{ids:number[];tick:number;x:number;y:number;ready:boolean;moved:boolean}|null>(null);
 function sizeEditorScore(){
  const svg=host.current?.querySelector('svg');
  if(!svg)return;
  if(fitPreview){svg.style.width='100%';svg.style.height='auto';return;}
  svg.style.width=Number(svg.getAttribute('width'))*liveZoom.current+'px';
  svg.style.height=Number(svg.getAttribute('height'))*liveZoom.current+'px';
 }
 const [localAuthor,setLocalAuthor]=useState<string>('');const author=scoreSettings?.author??localAuthor;const setAuthor=(value:string)=>{if(onScoreSettingsChange)onScoreSettingsChange({author:value});else setLocalAuthor(value);};const [localTitle,setLocalTitle]=useState<string>(pattern.name);const title=scoreSettings?.title??(onScoreSettingsChange?pattern.name:localTitle);const setTitle=(value:string)=>{if(onScoreSettingsChange)onScoreSettingsChange({title:value});else setLocalTitle(value);};const [localTempoText,setLocalTempoText]=useState<string>(String(pattern.bpm));const tempoText=scoreSettings?.tempoText??(onScoreSettingsChange?String(pattern.bpm):localTempoText);const setTempoText=(value:string)=>{if(onScoreSettingsChange)onScoreSettingsChange({tempoText:value});else setLocalTempoText(value);};const [localHeaderGap,setLocalHeaderGap]=useState<number>(12);const headerGap=scoreSettings?.headerGap??localHeaderGap;const setHeaderGap=(value:number)=>{if(onScoreSettingsChange)onScoreSettingsChange({headerGap:value});else setLocalHeaderGap(value);};
 useEffect(()=>{if(!onScoreSettingsChange){setLocalTitle(pattern.name);setLocalTempoText(String(pattern.bpm));}},[pattern.name,pattern.bpm]);
 const effectiveBars=autoLayout?Math.max(4,Math.min(8,Math.floor(96/Math.max(10,...quantizeScore(pattern).map(bar=>bar.reduce((sum,g)=>sum+g.events.length,0)))))):barsPerLine;
 function preset(value:string){if(value==='teaching'){setPaper('A4');setOrientation('portrait');setMargin(16);setBarsPerLine(4);setAutoLayout(false);setStaffScale(100);}else if(value==='transcription'){setPaper('A4');setOrientation('landscape');setMargin(12);setAutoLayout(true);setStaffScale(100);}else if(value==='live'){setPaper('A4');setOrientation('portrait');setMargin(8);setBarsPerLine(4);setAutoLayout(false);setStaffScale(115);}}
 const [localMargin,setLocalMargin]=useState<number>(12);const margin=scoreSettings?.margin??localMargin;const setMargin=(value:number)=>{if(onScoreSettingsChange)onScoreSettingsChange({margin:value});else setLocalMargin(value);};
 const [showPreview,setShowPreview]=useState(false);
 const [pages,setPages]=useState<string[]>([]);
 const [localPaper,setLocalPaper]=useState<string>('A4');const paper=scoreSettings?.paper??localPaper;const setPaper=(value:string)=>{if(onScoreSettingsChange)onScoreSettingsChange({paper:value});else setLocalPaper(value);};
 const [localOrientation,setLocalOrientation]=useState<string>('portrait');const orientation=scoreSettings?.orientation??localOrientation;const setOrientation=(value:string)=>{if(onScoreSettingsChange)onScoreSettingsChange({orientation:value});else setLocalOrientation(value);};
 function scoreSvg(){const original=host.current?.querySelector('svg');if(!original)throw Error('Score unavailable');const svg=original.cloneNode(true) as SVGSVGElement;svg.style.removeProperty('width');svg.style.removeProperty('height');svg.querySelectorAll('[aria-label="Select drum note"],[data-selection-overlay],[data-paste-bar]').forEach(n=>n.remove());svg.querySelectorAll('[data-original-fill]').forEach(n=>{n.setAttribute('fill',n.getAttribute('data-original-fill')??'#111');n.removeAttribute('text-decoration');});svg.querySelectorAll('[data-original-stroke]').forEach(n=>n.setAttribute('stroke',n.getAttribute('data-original-stroke')??'#111'));if(!includeHighlights)svg.querySelectorAll('[data-score-highlight]').forEach(n=>n.remove());if(!includeText)svg.querySelectorAll('[data-score-text]').forEach(n=>n.remove());svg.setAttribute('xmlns','http://www.w3.org/2000/svg');const w=parseFloat(svg.getAttribute('width')||'')||960,h=parseFloat(svg.getAttribute('height')||'')||180;svg.setAttribute('viewBox','0 0 '+w+' '+h);const bg=document.createElementNS('http://www.w3.org/2000/svg','rect');bg.setAttribute('width',String(w));bg.setAttribute('height',String(h));bg.setAttribute('fill','white');bg.setAttribute('stroke','none');svg.insertBefore(bg,svg.firstChild);return {svg,w,h};}
 function saveBlob(blob:Blob,ext:string){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=(pattern.name||'drum-score')+'.'+ext;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);}
 async function exportScore(kind:'svg'|'png'|'pdf'){try{const {svg,w,h}=scoreSvg();const xml=new XMLSerializer().serializeToString(svg);const blob=new Blob([xml],{type:'image/svg+xml;charset=utf-8'});if(kind==='svg'){saveBlob(blob,'svg');return;}if(kind==='png'){const url=URL.createObjectURL(blob);try{const image=new Image();image.src=url;await image.decode();const canvas=document.createElement('canvas');const scale=Math.min(2,8192/w,8192/h);canvas.width=Math.ceil(w*scale);canvas.height=Math.ceil(h*scale);const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas unavailable');ctx.drawImage(image,0,0,canvas.width,canvas.height);const png=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'));if(!png)throw Error('PNG unavailable');saveBlob(png,'png');}finally{URL.revokeObjectURL(url);}return;}
 const win=window.open('','_blank');if(!win)throw Error('Allow pop-ups to print or save PDF');const doc=win.document;doc.title=pattern.name;const style=doc.createElement('style');style.textContent='@page {size:'+paper+' '+orientation+';margin:0} body{margin:0;background:white} .score-page{break-after:page;page-break-after:always} .score-page:last-child{break-after:auto;page-break-after:auto} svg{display:block;width:100%;height:auto}';doc.head.appendChild(style);for(const xml of makePages()){const section=doc.createElement('div');section.className='score-page';section.innerHTML=xml;doc.body.appendChild(section);}win.focus();win.print();
 }catch(e){setError(String(e));}}
 function makePages(){
 const {svg,w,h}=scoreSvg();const a=paper==='A3'?[297,420]:[210,297];const [pw,ph]=orientation==='landscape'?[a[1],a[0]]:a;
 const scale=(pw-2*margin)/w;const rows=Math.max(1,Math.floor((ph-2*margin-22-headerGap)/(180*scale)));const count=Math.ceil(h/(rows*180));const result:string[]=[];
 for(let i=0;i<count;i++){const ns='http://www.w3.org/2000/svg';const page=document.createElementNS(ns,'svg');page.setAttribute('xmlns',ns);page.setAttribute('width',pw+'mm');page.setAttribute('height',ph+'mm');page.setAttribute('viewBox','0 0 '+pw+' '+ph);const bg=document.createElementNS(ns,'rect');bg.setAttribute('width',String(pw));bg.setAttribute('height',String(ph));bg.setAttribute('fill','white');bg.setAttribute('stroke','none');page.appendChild(bg);
 const label=(value:string,x:number,y:number,size:number,anchor='start')=>{const t=document.createElementNS(ns,'text');t.setAttribute('x',String(x));t.setAttribute('y',String(y));t.setAttribute('font-size',String(size));t.setAttribute('font-family','Arial, sans-serif');t.setAttribute('fill','#202020');t.setAttribute('text-anchor',anchor);t.textContent=value;page.appendChild(t);};
 label(title.trim()||pattern.name,pw/2,margin+6,6,'middle');label('♩ = '+(tempoText.trim()||pattern.bpm),margin,margin+16,3.5);if(author.trim())label(author.trim(),pw-margin,margin+16,3.5,'end');label((i+1)+' / '+count,pw/2,ph-margin,3,'middle');
 const row=svg.cloneNode(true) as SVGSVGElement;const y=i*rows*180;const height=Math.min(rows*180,h-y);row.setAttribute('x',String(margin));row.setAttribute('y',String(margin+16+headerGap));row.setAttribute('width',String(pw-2*margin));row.setAttribute('height',String(height*scale));row.setAttribute('viewBox','0 '+y+' '+w+' '+height);row.setAttribute('overflow','hidden');page.appendChild(row);result.push(new XMLSerializer().serializeToString(page));}
 return result;
 }
 async function downloadPdf(){if(pdfBusy)return;setPdfBusy(true);setError('');try{const a=paper==='A3'?[297,420]:[210,297];const [w,h]=orientation==='landscape'?[a[1],a[0]]:a;saveBlob(await scorePdf(makePages(),w,h),'pdf');}catch(e){setError(String(e));}finally{setPdfBusy(false);}}
 function preview(){try{setPages(makePages());setShowPreview(true);}catch(e){setError(String(e));}}
 
 useEffect(()=>{
  const el=host.current;if(!el)return;
  el.replaceChildren();setError('');setValidation('');
  try{
   const originalBars=quantizeScore(pattern);
   const signature=(groups:typeof originalBars[number])=>JSON.stringify(groups.map(g=>[g.tuplet,g.events.map(e=>[e.duration,e.dots,[...e.pitches].sort((a,b)=>a-b),(e.sourceIndices??[]).map(i=>{const n=pattern.notes[i] as AnnotatedNote;const {tick,...rest}=n;return rest;})])]));
   const span=pattern.ppq*4*pattern.numerator/pattern.denominator;
   const markerBars=new Set<number>();for(const m of pattern.studioMarkers??[]){const a=Math.floor(m.tick/span),b=Math.min(originalBars.length-1,Math.floor((m.endTick??m.tick)/span));for(let i=Math.max(0,a);i<=b;i++)markerBars.add(i);}
   const entries:{groups:typeof originalBars[number];first:number;count:number;rest:boolean}[]=[];
   for(const [i,groups] of originalBars.entries()){
    const previous=entries[entries.length-1];
    const annotated=groups.some(g=>g.events.some(e=>(e.sourceIndices??[]).some(j=>{const n=pattern.notes[j] as AnnotatedNote;return n.highlight||n.scoreText||n.dynamic;})));
    const rest=groups.every(g=>g.events.every(e=>!e.pitches.length));
    if(scoreMode==='compact'&&!annotated&&previous&&!markerBars.has(previous.first)&&!markerBars.has(i)&&(i+(pattern.scoreBarOffset??0))%8!==0&&previous.count<8&&signature(previous.groups)===signature(groups))previous.count++;
    else entries.push({groups,first:i,count:1,rest});
   }
   const originalSignatures=originalBars.map(signature);
   let cursor=0;
   const valid=entries.every(e=>{
    if(e.first!==cursor||!Number.isInteger(e.count)||e.count<1||e.count>8)return false;
    const sig=signature(e.groups);
    for(let j=0;j<e.count;j++){
     if(originalSignatures[cursor+j]!==sig)return false;
     if(e.count>1&&markerBars.has(cursor+j))return false;
     if(e.rest&&originalBars[cursor+j].some(g=>g.events.some(n=>n.pitches.length)))return false;
    }
    cursor+=e.count;return true;
   })&&cursor===originalBars.length;
   if(!valid){entries.splice(0,entries.length,...originalBars.map((groups,first)=>({groups,first,count:1,rest:groups.every(g=>g.events.every(e=>!e.pitches.length))})));setValidation('Compact validation failed — displaying Full Score.');}
   else setValidation(scoreMode==='compact'?'Compact verified: '+originalBars.length+' source bars → '+entries.length+' displayed bars.':'Full Score: '+originalBars.length+' bars.');
   const bars=entries.map(e=>e.groups);
   const width=Math.max(480,Math.round(Math.max(960,effectiveBars*320)*100/staffScale)), rowHeight=180;
   const positions:{x:number;width:number}[]=[];
   for(let first=0;first<bars.length;first+=effectiveBars){
    const row=entries.slice(first,first+effectiveBars);
    const available=(width-20)*(row.length>=3?1:row.length/effectiveBars);
    const weights=row.map(e=>{const events=e.groups.flatMap(g=>g.events);return e.rest?1:Math.min(3,1+events.filter(n=>n.pitches.length).length/12+events.reduce((sum,n)=>sum+Math.max(0,n.pitches.length-1),0)/40+e.groups.filter(g=>g.tuplet).length*.12);});
    const minimum=row.map((e,i)=>Math.min(available/row.length, (e.count>1&&!e.rest?190:120)+(i===0?25:0)));
    const spare=Math.max(0,available-minimum.reduce((a,b)=>a+b,0)),total=weights.reduce((a,b)=>a+b,0);
    let left=10;
    row.forEach((_,i)=>{const w=autoLayout?minimum[i]+spare*weights[i]/total:available/row.length;positions.push({x:left,width:w});left+=w;});
   }
   const renderer=new Renderer(el,Renderer.Backends.SVG);
   const scoreHeight=Math.max(1,Math.ceil(bars.length/effectiveBars))*rowHeight;
   renderer.resize(width,scoreHeight);
   el.querySelector('svg')?.setAttribute('viewBox',`0 0 ${width} ${scoreHeight}`);
   sizeEditorScore();
   const context=renderer.getContext();
   const anchors=new Map<string,{x:number;y:number;row:number}>();
   bars.forEach((groups,b)=>{
    const {x,width:barWidth}=positions[b],y=Math.floor(b/effectiveBars)*rowHeight+25;
    const stave=new Stave(x,y,barWidth-(entries[b].count>1&&!entries[b].rest?100:0));
    if(b%effectiveBars===0)stave.addClef('percussion');
    if(b===0)stave.addTimeSignature(pattern.numerator+'/'+pattern.denominator);
    const localMarks=(pattern.studioMarkers??[]).filter(m=>!m.spanKind&&Math.floor(m.tick/span)===entries[b].first);
    if(localMarks.some(m=>m.name==='𝄆'))stave.setBegBarType(Barline.type.REPEAT_BEGIN);
    if(localMarks.some(m=>m.name==='𝄇'))stave.setEndBarType(Barline.type.REPEAT_END);
    stave.setContext(context).draw();const pasteArea=document.createElementNS("http://www.w3.org/2000/svg","rect");pasteArea.setAttribute("data-paste-bar",String(entries[b].first*span));pasteArea.setAttribute("data-paste-span",String(span));pasteArea.setAttribute("x",String(x));pasteArea.setAttribute("y",String(y-25));pasteArea.setAttribute("width",String(barWidth));pasteArea.setAttribute("height",String(rowHeight));pasteArea.setAttribute("fill","none");pasteArea.setAttribute("stroke","none");pasteArea.setAttribute("pointer-events","none");el.querySelector("svg")?.appendChild(pasteArea);
    for(const m of localMarks.filter(m=>!m.textStyle&&['𝄆','𝄇','𝄐'].includes(m.name))){const idx=(pattern.studioMarkers??[]).indexOf(m);const hit=document.createElementNS('http://www.w3.org/2000/svg','rect');const mx=m.name==='𝄆'?x+5:m.name==='𝄇'?x+barWidth-24:x+35+(barWidth-70)*Math.max(0,Math.min(1,(m.tick-entries[b].first*span)/span));hit.setAttribute('x',String(mx));hit.setAttribute('y',String(m.name==='𝄐'?y+12:y+40));hit.setAttribute('width','22');hit.setAttribute('height',m.name==='𝄐'?'22':'45');hit.setAttribute('data-marker-index',String(idx));hit.setAttribute('data-selection-overlay','1');hit.setAttribute('fill',markerIds.includes(idx)?'#FFAA6680':'transparent');hit.setAttribute('stroke','none');hit.setAttribute('pointer-events','none');el.querySelector('svg')?.appendChild(hit);}
    const entry=entries[b];const barLabel=document.createElementNS('http://www.w3.org/2000/svg','text');barLabel.setAttribute('x',String(x+8));barLabel.setAttribute('y',String(y-8));barLabel.setAttribute('font-size','12');barLabel.setAttribute('fill','#202020');barLabel.textContent=entry.count>1?(entry.first+1+(pattern.scoreBarOffset??0))+'–'+(entry.first+entry.count+(pattern.scoreBarOffset??0)):String(entry.first+1+(pattern.scoreBarOffset??0));el.querySelector('svg')?.appendChild(barLabel);
    for(const m of localMarks.filter(m=>m.textStyle)){const style=m.textStyle!;const label=document.createElementNS('http://www.w3.org/2000/svg','text');label.setAttribute('x',String(x+Math.max(0,Math.min(1,style.x))*barWidth));label.setAttribute('y',String(y-25+Math.max(0,Math.min(1,style.y))*rowHeight));label.setAttribute('font-family',style.font);label.setAttribute('font-size',String(style.size));label.setAttribute('font-weight',style.bold?'bold':'normal');label.setAttribute('fill',style.color);label.setAttribute('stroke','none');label.setAttribute('data-score-text','1');label.setAttribute('data-free-text-index',String((pattern.studioMarkers??[]).indexOf(m)));label.setAttribute('data-marker-index',String((pattern.studioMarkers??[]).indexOf(m)));label.style.cursor='text';m.name.split('\n').forEach((line,i)=>{const t=document.createElementNS('http://www.w3.org/2000/svg','tspan');t.setAttribute('x',label.getAttribute('x')??'0');t.setAttribute('dy',i?String(style.size*1.25):'0');t.textContent=line;label.appendChild(t);});el.querySelector('svg')?.appendChild(label);}
    const performanceNames=new Set(['𝄆','𝄇','𝄋','𝄌','𝄐','rit.','accel.','a tempo','Fine','D.S. al Coda','D.C. al Coda','To Coda','Tacet','Swing','Straight','Half Time','Double Time']);
    const textMark=(name:string,mx:number,my:number,size:number,italic=false,markerIndex=-1)=>{const t=document.createElementNS('http://www.w3.org/2000/svg','text');t.setAttribute('x',String(mx));t.setAttribute('y',String(my));t.setAttribute('font-size',String(size));t.setAttribute('font-weight','bold');t.setAttribute('fill','#111');if(italic)t.setAttribute('font-style','italic');t.textContent=name;if(markerIndex>=0){t.setAttribute('data-original-fill','#111');t.setAttribute('data-marker-index',String(markerIndex));if(markerIds.includes(markerIndex))t.setAttribute('fill','#E87924');}el.querySelector('svg')?.appendChild(t);};
    localMarks.filter(m=>!m.textStyle&&!performanceNames.has(m.name)).forEach((m,i)=>textMark(m.name,x+48,y-8-i*18,17,false,(pattern.studioMarkers??[]).indexOf(m)));
    localMarks.filter(m=>!m.textStyle&&performanceNames.has(m.name)&&!['𝄆','𝄇','𝄐'].includes(m.name)).forEach((m,i)=>{const mx=x+35+(barWidth-70)*Math.max(0,Math.min(1,(m.tick-entry.first*span)/span));textMark(m.name,mx,y+135+i*16,['𝄋','𝄌'].includes(m.name)?24:15,['rit.','accel.','a tempo'].includes(m.name),(pattern.studioMarkers??[]).indexOf(m));});
    if(entry.rest&&entry.count>1){
     const svg=el.querySelector('svg');if(svg){const ns='http://www.w3.org/2000/svg';const cy=stave.getYForLine(2),left=x+barWidth*.28,right=x+barWidth*.85;const line=document.createElementNS(ns,'path');line.setAttribute('d',`M${left} ${cy-9} V${cy+9} M${left} ${cy} H${right} M${right} ${cy-9} V${cy+9}`);line.setAttribute('stroke','#111');line.setAttribute('stroke-width','4');line.setAttribute('fill','none');svg.appendChild(line);const n=document.createElementNS(ns,'text');n.setAttribute('x',String((left+right)/2));n.setAttribute('y',String(stave.getYForLine(0)-10));n.setAttribute('text-anchor','middle');n.setAttribute('font-size','26');n.setAttribute('font-weight','bold');n.setAttribute('fill','#111');n.textContent=String(entry.count);svg.appendChild(n);}return;
    }
    const targets:{note:StaveNote;indices:number[];pitches:number[]}[]=[];
    const beams:Beam[]=[],tuplets:Tuplet[]=[];
    const marks:{note:StaveNote;open:boolean;chinaIndex:number}[]=[];
    const isFoot=(pitch:number)=>[35,36,44].includes(pitch);
    const makeNotes=(direction:1|-1,filter:(pitch:number)=>boolean)=>groups.flatMap(group=>{
     const ns=group.events.map(original=>{
      const e={...original,pitches:original.pitches.filter(filter),sourceIndices:(original.sourceIndices??[]).filter(i=>filter(pattern.notes[i].pitch))};
      const n=new StaveNote({keys:e.pitches.length?[...new Set(e.pitches.map(p=>keys[p]??'c/5'))]:['b/4'],duration:e.duration+(e.pitches.length?'':'r'),clef:'percussion',stem_direction:direction});
      const source=(e.sourceIndices??[]).map(i=>pattern.notes[i] as AnnotatedNote);
      
      const dynamic=[...new Set(source.map(s=>s.dynamic).filter(Boolean))].join(' ');if(dynamic)n.addModifier(new Annotation(dynamic).setVerticalJustification(Annotation.VerticalJustify.BOTTOM),0);
      const marksFor=new Set(source.flatMap(s=>s.articulation??[]));
      if(marksFor.has('accent'))n.addModifier(new Articulation('a>'),0);
      if(marksFor.has('marcato'))n.addModifier(new Articulation('a^'),0);
      const sticking=[...new Set(source.map(s=>s.sticking).filter(Boolean))].join(' ');
      if(sticking)n.addModifier(new Annotation(sticking).setVerticalJustification(Annotation.VerticalJustify.BOTTOM),0);
      const grace=source.find(s=>s.articulation?.includes('flam')||s.articulation?.includes('drag'));
      if(grace){const drag=grace.articulation?.includes('drag');const gs=Array.from({length:drag?2:1},()=>new GraceNote({keys:[keys[grace.pitch]??'c/5'],duration:drag?'16':'8',slash:!drag,clef:'percussion'}));const group=new GraceNoteGroup(gs,true);if(drag)group.beamNotes();n.addModifier(group,0);}
      if(e.sourceIndices?.length)targets.push({note:n,indices:e.sourceIndices,pitches:e.pitches});
      if(e.pitches.includes(46)||e.pitches.includes(52)) marks.push({note:n,open:e.pitches.includes(46),chinaIndex:e.pitches.includes(52)?[...new Set(e.pitches.map(p=>keys[p]??'c/5'))].indexOf('c/6/x'):-1});
      if(e.pitches.includes(52)) n.setStemLength(26);
      for(let i=0;i<e.dots;i++)Dot.buildAndAttach([n],{all:true});
      return n;
     });
     const short=ns.filter(n=>n.getDuration()!=='q'&&n.getDuration()!=='h'&&n.getDuration()!=='w');
     const beamable=ns.slice(ns.findIndex(n=>!n.isRest()));
     if(short.length===ns.length&&beamable.length>1&&!beamable[0].isRest()&&!beamable[beamable.length-1].isRest())beams.push(new Beam(beamable));
     if(group.tuplet)tuplets.push(new Tuplet(ns,{num_notes:group.tuplet,notes_occupied:group.tuplet*2/3,bracketed:short.length!==ns.length||ns[0].isRest()||ns[ns.length-1].isRest(),ratioed:false}));
     return ns;
    });
    const notes=makeNotes(1,p=>!splitVoices||!isFoot(p));
    const footNotes=splitVoices?makeNotes(-1,isFoot):[];
    for(const m of localMarks.filter(m=>m.name==='𝄐')){const nearest=targets.reduce<typeof targets[number]|undefined>((best,t)=>!best||Math.abs(pattern.notes[t.indices[0]].tick-m.tick)<Math.abs(pattern.notes[best.indices[0]].tick-m.tick)?t:best,undefined);if(nearest)nearest.note.addModifier(new Articulation('a@a'),0);else if(notes.length)notes[0].addModifier(new Articulation('a@a'),0);}
    const voice=new Voice({num_beats:pattern.numerator,beat_value:pattern.denominator}).setStrict(false).addTickables(notes);
    const voices=[voice];if(splitVoices)voices.push(new Voice({num_beats:pattern.numerator,beat_value:pattern.denominator}).setStrict(false).addTickables(footNotes));
    new Formatter().joinVoices(voices).formatToStave(voices,stave);
    voices.forEach(v=>v.draw(context,stave));
    beams.forEach(beam=>beam.setContext(context).draw());
    tuplets.forEach(t=>t.setContext(context).draw());
    const svg=el.querySelector('svg');
    const circle=(cx:number,cy:number,r:number)=>{if(!svg)return;const c=document.createElementNS('http://www.w3.org/2000/svg','circle');c.setAttribute('cx',String(cx));c.setAttribute('cy',String(cy));c.setAttribute('r',String(r));c.setAttribute('fill','none');c.setAttribute('stroke','#202020');c.setAttribute('stroke-width','1');svg.appendChild(c);};
    if(svg){
     for(const target of targets){
      const mapped=[...new Set(target.pitches.map(p=>keys[p]??'c/5'))];
      const markHit=(kind:string,indices:number[],mx:number,my:number,w:number,h:number)=>{if(!indices.length)return;const hit=document.createElementNS('http://www.w3.org/2000/svg','rect');const ids=indices.map(i=>i+':'+kind);hit.setAttribute('data-mark-key',ids.join(','));hit.setAttribute('data-selection-overlay','1');hit.setAttribute('x',String(mx));hit.setAttribute('y',String(my));hit.setAttribute('width',String(w));hit.setAttribute('height',String(h));hit.setAttribute('fill',ids.some(k=>markIds.includes(k))?'#FFAA6680':'transparent');hit.setAttribute('stroke','none');hit.setAttribute('pointer-events','none');svg.appendChild(hit);};
      const mx=target.note.getAbsoluteX();const ys=target.note.getYs();const top=Math.min(...ys),bottom=Math.max(...ys);
      for(const i of target.indices){const n=pattern.notes[i];const k=mapped.indexOf(keys[n.pitch]??'c/5');const ny=ys[k]??bottom;anchors.set(n.tick+':'+n.pitch,{x:mx+5,y:ny,row:Math.floor(b/effectiveBars)});}
      const roll=Math.max(0,...target.indices.flatMap(i=>(pattern.notes[i].articulation??[]).filter(m=>m.startsWith('roll')).map(m=>Number(m.slice(-1)))));if(roll>0){const sx=target.note.getStemX(),ext=target.note.getStemExtents();const stemTop=Math.min(ext.topY,ext.baseY),stemBottom=Math.max(ext.topY,ext.baseY);const mid=(stemTop+stemBottom)/2;for(let k=0;k<roll;k++){const yy=mid+(k-(roll-1)/2)*6;const line=document.createElementNS('http://www.w3.org/2000/svg','path');line.setAttribute('d',`M${sx-7} ${yy+3} L${sx+7} ${yy-3}`);line.setAttribute('stroke','#111');line.setAttribute('stroke-width','3');line.setAttribute('fill','none');line.setAttribute('pointer-events','none');svg.appendChild(line);}}
      markHit('dynamic',target.indices.filter(i=>(pattern.notes[i] as AnnotatedNote).dynamic),mx-6,bottom+15,24,15);
      markHit('sticking',target.indices.filter(i=>pattern.notes[i].sticking),mx-6,bottom+30,24,15);
      markHit('articulation',target.indices.filter(i=>pattern.notes[i].articulation?.length),mx-8,top-20,24,14);
      markHit('highlight',target.indices.filter(i=>(pattern.notes[i] as AnnotatedNote).highlight),mx-12,top-10,32,bottom-top+20);
      const t=target.indices.map(i=>pattern.notes[i] as AnnotatedNote).find(n=>n.scoreText);if(t){const label=document.createElementNS("http://www.w3.org/2000/svg","text");label.setAttribute("data-score-text","1");label.setAttribute("data-annotation-indices",target.indices.filter(i=>(pattern.notes[i] as AnnotatedNote).scoreText).join(","));label.setAttribute("x",String(target.note.getAbsoluteX()));label.setAttribute("y",String(t.scoreTextPosition==="below"?y+120:y-4));label.setAttribute("font-family",t.scoreTextFont??"Arial");label.setAttribute("font-size",String(t.scoreTextSize??12));label.setAttribute("font-weight",t.scoreTextBold?"bold":"normal");label.setAttribute("font-style",t.scoreTextItalic?"italic":"normal");label.setAttribute("data-original-fill",t.scoreTextColor??"#202020");label.setAttribute("fill",t.scoreTextColor??"#202020");if(target.indices.some(i=>annotationIds.includes(i))){label.setAttribute("fill","#E87924");label.setAttribute("text-decoration","underline");}label.textContent=t.scoreText??"";svg.appendChild(label);}
      mapped.forEach((key,i)=>{if(!target.indices.some(j=>(keys[pattern.notes[j].pitch]??'c/5')===key&&pattern.notes[j].articulation?.includes('ghost')))return;const y=target.note.getYs()[i],x=target.note.getAbsoluteX()+5;if(!Number.isFinite(y))return;const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',`M${x-9} ${y-7} Q${x-14} ${y} ${x-9} ${y+7} M${x+9} ${y-7} Q${x+14} ${y} ${x+9} ${y+7}`);path.setAttribute('fill','none');path.setAttribute('stroke','#202020');path.setAttribute('pointer-events','none');svg.appendChild(path);});
     }
    }
    if(svg){
     const bands:{x:number;y:number;color:string;opacity:number;mode:string;width:number}[]=[];
     for(const target of targets){
      const mapped=[...new Set(target.pitches.map(p=>keys[p]??'c/5'))];
      mapped.forEach((key,i)=>{
       const indices=target.indices.filter(j=>(keys[pattern.notes[j].pitch]??'c/5')===key);
       const y=target.note.getYs()[i];if(!Number.isFinite(y)||!indices.length)return;
       const marked=indices.map(j=>pattern.notes[j] as AnnotatedNote).find(n=>n.highlight);
       if(marked?.highlight)bands.push({x:target.note.getAbsoluteX()+5,y,color:marked.highlight,opacity:marked.highlightOpacity??0.48,mode:marked.highlightMode??'legacy',width:marked.highlightWidth??26});
       if(!onSelect&&!onGroup)return;
       const hit=document.createElementNS('http://www.w3.org/2000/svg','rect');
       const head=target.note.noteHeads[i];
       const glyph=head.getSVGElement();
       const ink=glyph instanceof SVGGraphicsElement?glyph.getBBox():undefined;
       const box=head.getBoundingBox();
       hit.setAttribute('data-note-indices',indices.join(','));
       hit.setAttribute('x',String(ink?.width?ink.x:box.getX()));hit.setAttribute('y',String(ink?.height?ink.y:box.getY()));
       hit.setAttribute('width',String(ink?.width||box.getW()));hit.setAttribute('height',String(ink?.height||box.getH()));hit.setAttribute('rx','3');
       hit.setAttribute('fill',(indices.includes(selectedIndex)||indices.some(i=>selectedIndices.includes(i)))?'#FFAA6680':'transparent');
       hit.setAttribute('stroke','none');hit.setAttribute('pointer-events','all');
       hit.setAttribute('role','button');hit.setAttribute('tabindex','0');hit.setAttribute('aria-label','Select drum note');
       hit.style.cursor='pointer';
       const choose=()=>onSelect?.(indices[(indices.indexOf(selectedIndex)+1)%indices.length]);
       hit.addEventListener('click',choose);hit.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose();}});
       svg.appendChild(hit);
      });
     }
     const runs:{left:number;right:number;top:number;bottom:number;color:string;opacity:number;mode:string;width:number}[]=[];
     for(const h of bands.sort((a,b)=>a.x-b.x)){
      const top=h.mode==='note'||h.mode==='legacy'?h.y-10:stave.getYForLine(0)-24;
      const bottom=h.mode==='note'||h.mode==='legacy'?h.y+10:stave.getYForLine(4)+24;
      const left=h.mode==='bar'?x+3:h.x-h.width/2,right=h.mode==='bar'?x+barWidth-3:h.x+h.width/2;
      const last=runs[runs.length-1];
      if(last&&last.color===h.color&&last.opacity===h.opacity&&last.mode===h.mode&&((h.mode==='phrase'||h.mode==='legacy')&&left-last.right<39||(h.mode==='vertical'||h.mode==='bar')&&left===last.left)){last.right=Math.max(last.right,right);last.top=Math.min(last.top,top);last.bottom=Math.max(last.bottom,bottom);}
      else runs.push({left,right,top,bottom,color:h.color,opacity:h.opacity,mode:h.mode,width:h.width});
     }
     for(const h of runs){const rect=document.createElementNS("http://www.w3.org/2000/svg","rect");rect.setAttribute("x",String(h.left));rect.setAttribute("y",String(h.top));rect.setAttribute("width",String(h.right-h.left));rect.setAttribute("height",String(h.bottom-h.top));rect.setAttribute("rx","5");rect.setAttribute("fill",h.color);rect.setAttribute("opacity",String(h.opacity));rect.setAttribute("pointer-events","none");rect.setAttribute("data-score-highlight","1");svg.insertBefore(rect,svg.firstChild);}
    }
    if(svg&&entry.count>1){
     const ns='http://www.w3.org/2000/svg';
     const badge=document.createElementNS(ns,'g');badge.setAttribute('pointer-events','none');
     const cx=x+barWidth-50,cy=stave.getYForLine(2);
     const number=document.createElementNS(ns,'text');number.setAttribute('x',String(cx));number.setAttribute('y',String(cy+8));number.setAttribute('text-anchor','middle');number.setAttribute('font-family','Arial, sans-serif');number.setAttribute('font-weight','700');number.setAttribute('font-size','26');number.setAttribute('fill','#111');number.textContent=entry.count+' Bars';badge.appendChild(number);svg.appendChild(badge);
    }
    for(const m of marks){
     if(m.open) circle(m.note.getStemX(),m.note.getStemExtents().topY-9,2.8);
     if(m.chinaIndex>=0) circle(m.note.getAbsoluteX()+5,m.note.getYs()[m.chinaIndex],6.5);
    }
   });
   const svg=el.querySelector('svg');if(svg){const locate=(tick:number,pitch?:number)=>{const hit=pitch===undefined?undefined:anchors.get(tick+':'+pitch);if(hit)return hit;const matching=[...anchors].filter(([k])=>Number(k.split(':')[0])===tick).map(([,v])=>v);if(matching.length&&pitch===undefined)return matching[0];const i=entries.findIndex(e=>tick>=e.first*span&&tick<(e.first+e.count)*span);if(i<0)return undefined;const pos=positions[i],row=Math.floor(i/effectiveBars);return {x:pos.x+Math.max(12,Math.min(pos.width-12,(tick-entries[i].first*span)/(entries[i].count*span)*pos.width)),y:row*rowHeight+92,row};};for(const [index,m] of (pattern.studioMarkers??[]).entries()){if(!m.spanKind||m.endTick===undefined)continue;const a=locate(m.tick,m.pitch),b=locate(m.endTick,m.pitch);if(!a||!b)continue;for(let row=a.row;row<=b.row;row++){const first=row*effectiveBars,last=Math.min(positions.length-1,first+effectiveBars-1);const x1=row===a.row?a.x:positions[first].x+15,x2=row===b.row?b.x:positions[last].x+positions[last].width-10;if(x2-x1<3)continue;let d:string;if(m.spanKind==='tie'){const y1=(row===a.row?a.y:row*rowHeight+92)+9,y2=(row===b.row?b.y:row*rowHeight+92)+9;d=`M${x1+3} ${y1} Q${(x1+x2)/2} ${Math.max(y1,y2)+16} ${x2-3} ${y2}`;}else{const y=row*rowHeight+151;const max=6;const h1=m.spanKind==='crescendo'?(row===a.row?0:3):(row===a.row?max:3),h2=m.spanKind==='crescendo'?(row===b.row?max:3):(row===b.row?0:3);d=`M${x1} ${y-h1} L${x2} ${y-h2} M${x1} ${y+h1} L${x2} ${y+h2}`;}const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',d);path.setAttribute('stroke',markerIds.includes(index)?'#E87924':'#111');path.setAttribute('data-original-stroke','#111');path.setAttribute('stroke-width','1.6');path.setAttribute('fill','none');path.setAttribute('data-marker-index',String(index));path.setAttribute('pointer-events','stroke');svg.appendChild(path);}}}
  }catch(e){el.replaceChildren();setError(e instanceof Error?e.message:String(e));}
  return ()=>{el.replaceChildren();};
 },[pattern,onSelect,onGroup,selectedIndices,annotationIds,markerIds,markIds,selectedIndex,effectiveBars,staffScale,scoreMode,splitVoices,autoLayout]);
 useEffect(()=>{if(exportOpen&&showPreview){try{setPages(makePages());}catch(e){setError(String(e));}}},[exportOpen,showPreview,pattern,paper,orientation,margin,barsPerLine,autoLayout,staffScale,author,title,tempoText,headerGap,includeHighlights,includeText,scoreMode,splitVoices]);
 return <>{mixedMenu&&<div role="dialog" aria-label="Score selection actions" className="studio-tools" style={{position:'fixed',top:'35%',left:'50%',transform:'translateX(-50%)',zIndex:9999,background:'#292E36',padding:6,borderRadius:8}}>{onCopySelection&&(['Copy','Cut','Duplicate'] as const).map(action=><button key={action} disabled={!mixedMenu.length&&!annotationIds.length&&!markerIds.length&&!markIds.length} onClick={()=>{onCopySelection(mixedMenu,annotationIds,markerIds,markIds,action);setMixedMenu(null);if(action!=='Copy'){setAnnotationIds([]);setMarkerIds([]);setMarkIds([]);}}}>{action}</button>)}<button disabled={!hasScoreClipboard} onClick={()=>{onPasteSelection?.(mixedTick);setMixedMenu(null);setAnnotationIds([]);setMarkerIds([]);setMarkIds([]);}}>Paste</button><button onClick={()=>{onDeleteSelection?.(mixedMenu,annotationIds,markerIds,markIds);setMixedMenu(null);setAnnotationIds([]);setMarkerIds([]);setMarkIds([]);}}>Delete selection</button><button onClick={()=>setMixedMenu(null)}>Close</button></div>}<div style={{display:"flex",justifyContent:"flex-end",alignItems:"center",gap:4,padding:"3px 6px",background:"#1b2029"}}>{onGroup&&<button aria-pressed={lasso} aria-label="Lasso" title="Lasso" style={{padding:"4px 8px",minHeight:32}} onClick={()=>setLasso(v=>!v)}><Lasso size={18}/></button>}{onDeleteNotes&&<><button aria-label="Undo" title="Undo" style={{padding:"4px 8px",minHeight:32}} disabled={!undo} onClick={()=>{setAnnotationIds([]);setMarkerIds([]);setMarkIds([]);undo?.();}}>↶</button><button aria-label="Redo" title="Redo" style={{padding:"4px 8px",minHeight:32}} disabled={!redo} onClick={()=>{setAnnotationIds([]);setMarkerIds([]);setMarkIds([]);redo?.();}}>↷</button></>}<button style={{padding:"4px 8px",minHeight:32}} onClick={()=>{setScoreMode('full');setExportOpen(true);setShowPreview(true);}}>Export</button></div>{exportOpen&&<div role="dialog" aria-modal="true" aria-label="Export Score" style={{position:"fixed",inset:0,zIndex:1000,background:"rgba(0,0,0,.65)",display:"flex",alignItems:"center",justifyContent:"center",padding:16}}><section style={{background:"#1b2029",color:"#f1f3f7",borderRadius:16,padding:16,width:"min(760px,100%)",maxHeight:"85dvh",overflow:"auto"}}><div className="studio-tools" style={{justifyContent:"space-between"}}><strong>Export Score</strong><button aria-label="Close export" title="Close export" onClick={()=>{setExportOpen(false);setShowPreview(false);}}><X size={20}/></button></div>{exportOptions}<div className="studio-tools"><select aria-label="Paper size" value={paper} onChange={e=>setPaper(e.target.value)}><option>A4</option><option>A3</option></select><select aria-label="Orientation" value={orientation} onChange={e=>setOrientation(e.target.value)}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select><label><input type="checkbox" checked={includeHighlights} onChange={e=>setIncludeHighlights(e.target.checked)}/> Highlights</label><label><input type="checkbox" checked={includeText} onChange={e=>setIncludeText(e.target.checked)}/> Text</label><label>Preset <select defaultValue="" onChange={e=>{preset(e.target.value);e.target.value='';}}><option value="">Custom</option><option value="teaching">Teaching Sheet</option><option value="transcription">Song Transcription</option><option value="live">Live Chart</option></select></label><label><input type="checkbox" checked={autoLayout} onChange={e=>setAutoLayout(e.target.checked)}/> Auto density ({effectiveBars} bars)</label><label>Staff size <select value={staffScale} onChange={e=>setStaffScale(Number(e.target.value))}>{[85,100,115,130].map(n=><option key={n} value={n}>{n}%</option>)}</select></label><label>Title <input value={title} onChange={e=>setTitle(e.target.value)}/></label><label>Tempo <input value={tempoText} onChange={e=>setTempoText(e.target.value)} inputMode="numeric" style={{width:76}}/></label><label>Header gap <select value={headerGap} onChange={e=>setHeaderGap(Number(e.target.value))}>{[4,8,12,16,20].map(n=><option key={n} value={n}>{n} mm</option>)}</select></label><label>Writer / Composer <input value={author} onChange={e=>setAuthor(e.target.value)} placeholder="Optional"/></label><label>Bars / line <select disabled={autoLayout} value={barsPerLine} onChange={e=>setBarsPerLine(Number(e.target.value))}>{[4,5,6,7,8].map(n=><option key={n} value={n}>{n}</option>)}</select></label><label>Margin <select value={margin} onChange={e=>setMargin(Number(e.target.value))}>{[8,12,16,20].map(n=><option key={n} value={n}>{n} mm</option>)}</select></label><button onClick={preview}>Export Preview</button><button disabled={pdfBusy} onClick={()=>void downloadPdf()}>{pdfBusy?'Creating PDF…':'Download PDF'}</button><button onClick={()=>void exportScore('pdf')}>Print / PDF</button><button onClick={()=>void exportScore('png')}>PNG</button><button onClick={()=>void exportScore('svg')}>SVG</button></div>{showPreview&&<section className="panel"><div className="studio-tools"><strong>Print preview · {pages.length} pages</strong><label>Bar layout <select value={scoreMode} onChange={e=>setScoreMode(e.target.value==='compact'?'compact':'full')}><option value="full">Full Score</option><option value="compact">Collapse identical bars</option></select></label><button onClick={()=>setShowPreview(false)}>Close</button></div>{pages.map((xml,i)=><div key={i} style={{background:'#fff',border:'1px solid #ccc',margin:'12px auto',maxWidth:orientation==='landscape'?1000:700}}><img alt={'Print page '+(i+1)} src={'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(xml)} style={{width:'100%',display:'block'}}/></div>)}</section>}{error&&<p role="alert">{error}</p>}</section></div>}<div style={{overflow:'auto',maxWidth:'100%',minHeight:fitPreview?0:460,maxHeight:fitPreview?'none':'75dvh',overscrollBehavior:'contain',background:'#fff'}}><div className="score-gesture-surface" style={{position:'relative',width:fitPreview?'100%':'max-content',minWidth:'100%',userSelect:'none',WebkitUserSelect:'none',WebkitTouchCallout:'none',WebkitTapHighlightColor:'transparent',touchAction:'none'}} onPointerDown={e=>{if(gesture.current)return;if(spanPlacement&&onSpanPoint&&e.pointerType!=='touch'){e.preventDefault();const target=e.target instanceof Element?e.target.closest('[data-note-indices]'):null;const i=Number(target?.getAttribute('data-note-indices')?.split(',')[0]);const pos=locateText(e.clientX,e.clientY);if(pos)onSpanPoint(target&&Number.isInteger(i)?pattern.notes[i]?.tick??pos.tick:tickAt(e));held.current=true;return;}if(textDraft){if(e.pointerType!=='touch'||textPlacement){e.preventDefault();finishText(true);held.current=true;return;}}const free=e.target instanceof Element?e.target.closest('[data-free-text-index]'):null;if(!lasso&&free&&onSaveText){e.preventDefault();startText(e,Number(free.getAttribute('data-free-text-index')));return;}if(textPlacement&&onSaveText){e.preventDefault();startText(e);return;}if(e.pointerType!=='touch'){e.preventDefault();window.getSelection()?.removeAllRanges();}if(e.pointerType==='mouse'&&e.button!==0)return;if(e.pointerType==='touch'){fingers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});e.currentTarget.setPointerCapture(e.pointerId);if(fingers.current.size===2){const [a,b]=[...fingers.current.values()];pan.current=null;pinch.current={distance:Math.hypot(a.x-b.x,a.y-b.y),zoom:liveZoom.current};cancelHold();drag.current=null;cancelLasso();return;}}held.current=false;cancelHold();origin.current=point(e);const target=e.target instanceof Element?e.target.closest('[data-note-indices]'):null;const hit=target?.getAttribute('data-note-indices')?.split(',').map(Number)??[];const selected=selectedIndices.length?selectedIndices:selectedIndex>=0?[selectedIndex]:[];const ids=hit.some(i=>selected.includes(i))?selected:hit;const tick=hit.length?pattern.notes[hit[0]]?.tick??cursor:tickAt(e);if(e.pointerType!=='touch'&&!lasso&&onMoveGroup&&hit.some(i=>selected.includes(i))){drag.current={ids,tick,x:e.clientX,y:e.clientY,ready:false,moved:false};hold.current=setTimeout(()=>{if(drag.current)drag.current.ready=true;},250);e.currentTarget.setPointerCapture(e.pointerId);return;}if(onMenu&&(!lasso||hit.some(i=>selected.includes(i))||hasScoreClipboard))hold.current=setTimeout(()=>{held.current=true;cancelLasso();if(onDeleteSelection&&(annotationIds.length||markerIds.length||markIds.length||hasScoreClipboard)){setMixedTick(tick);setMixedMenu(annotationIds.length||markerIds.length||markIds.length?selected:ids);}else onMenu(ids,tick);},250);if(e.pointerType==='touch'){cancelHold();pan.current={x:e.clientX,y:e.clientY};return;}if(!lasso){if(hit.length){cancelHold();onSelect?.(hit[0]);}return;}cancelHold();e.preventDefault();beginLasso(e);}} onPointerMove={e=>{if(gesture.current){appendPoint(e);return;}if(fingers.current.has(e.pointerId))fingers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pinch.current&&fingers.current.size===2){const [a,b]=[...fingers.current.values()];const z=Math.max(.35,Math.min(2,pinch.current.zoom*Math.pow(Math.hypot(a.x-b.x,a.y-b.y)/Math.max(1,pinch.current.distance),0.55)));liveZoom.current=z;cancelAnimationFrame(zoomFrame.current);zoomFrame.current=requestAnimationFrame(sizeEditorScore);return;}if(drag.current){const d=drag.current;if(d.ready&&Math.hypot(e.clientX-d.x,e.clientY-d.y)>8){d.moved=true;const sc=e.currentTarget.parentElement;if(sc){const r=sc.getBoundingClientRect();if(e.clientX>r.right-32)sc.scrollLeft+=18;else if(e.clientX<r.left+32)sc.scrollLeft-=18;}}return;}if(pan.current){const dx=pan.current.x-e.clientX,dy=pan.current.y-e.clientY;cancelHold();e.currentTarget.parentElement?.scrollBy(dx,dy);pan.current={x:e.clientX,y:e.clientY};return;}const p=point(e);if(origin.current&&Math.hypot(p.x-origin.current.x,p.y-origin.current.y)>8)cancelHold();}} onPointerUp={e=>{if(gesture.current&&gesture.current.pointer!==e.pointerId)return;pan.current=null;fingers.current.delete(e.pointerId);if(pinch.current){if(!fingers.current.size){pinch.current=null;cancelAnimationFrame(zoomFrame.current);if(host.current){host.current.style.transform='';host.current.style.willChange='auto';}sizeEditorScore();}return;}if(drag.current){const d=drag.current;drag.current=null;cancelHold();if(d.moved){held.current=true;onMoveGroup?.(d.ids,tickAt(e)-d.tick);}else if(d.ready){held.current=true;onMenu?.(d.ids,d.tick);}return;}cancelHold();origin.current=null;if(gesture.current){finish(e);held.current=true;}}} onPointerCancel={e=>{if(gesture.current&&gesture.current.pointer!==e.pointerId)return;pan.current=null;fingers.current.clear();if(pinch.current){cancelAnimationFrame(zoomFrame.current);if(host.current)host.current.style.transform='';sizeEditorScore();}pinch.current=null;drag.current=null;cancelHold();origin.current=null;if(gesture.current){finish(e,false);held.current=true;}else cancelLasso();}} onLostPointerCapture={e=>{if(gesture.current?.pointer===e.pointerId){finish(e,false);held.current=true;}}} onContextMenuCapture={e=>{if(!(e.target instanceof Element&&e.target.closest('.score-text-edit')))e.preventDefault();}} onDragStart={e=>e.preventDefault()} onClickCapture={e=>{if(e.target instanceof Element&&e.target.closest('.score-text-edit'))return;if(held.current||lasso||textPlacement||textDraft||spanPlacement){e.stopPropagation();e.preventDefault();}}} onContextMenu={e=>{if(onMenu&&!(e.target instanceof Element&&e.target.closest('.score-text-edit')))e.preventDefault();}}><style>{`.score-gesture-surface,.score-gesture-surface *{-webkit-user-select:none!important;user-select:none!important;-webkit-touch-callout:none!important;-webkit-tap-highlight-color:transparent;}`}</style><div ref={host} onClick={e=>{if(lasso)return;const target=e.target;if(target instanceof Element&&target.closest('[data-note-indices],[data-annotation-indices],[data-marker-index],[data-mark-key]'))return;setAnnotationIds([]);setMarkerIds([]);setMarkIds([]);onGroup?.([]);}} style={{background:'#fff',color:'#202020',width:fitPreview?'100%':'max-content',minHeight:fitPreview?0:360}}/>{textDraft&&<div className="score-text-edit" onPointerDown={e=>e.stopPropagation()} onPointerMove={e=>e.stopPropagation()} onPointerUp={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()} style={{position:'absolute',zIndex:10,left:textDraft.left,top:textDraft.top-textDraft.style.size*textDraft.scale,transform:'none',width:'max-content',maxWidth:340,color:'#111',touchAction:'none'}}><style>{`.score-gesture-surface .score-text-edit textarea{-webkit-user-select:text!important;user-select:text!important;-webkit-touch-callout:default!important;touch-action:auto!important;}.score-text-edit button,.score-text-edit select{min-height:30px!important;height:30px!important;width:auto;min-width:30px!important;padding:3px 6px!important;margin:0!important;font-size:12px!important;} ${textDraft.index>=0?`[data-free-text-index="${textDraft.index}"]{opacity:0}`:''}`}</style><div style={{display:'flex',gap:4,alignItems:'center',background:'#252b34',borderRadius:8,padding:4,color:'#fff',flexWrap:'wrap',width:270,position:'absolute',left:0,...(textDraft.top>100?{bottom:'100%'}:{top:'100%'})}}><button aria-label="Drag text" title="Drag text" style={{touchAction:'none',cursor:'move',minWidth:32,padding:4}} onPointerDown={e=>{e.preventDefault();e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);textDrag.current={pointer:e.pointerId,x:e.clientX,y:e.clientY,left:textDraft.left,top:textDraft.top};}} onPointerMove={e=>{const d=textDrag.current;if(!d||d.pointer!==e.pointerId)return;e.stopPropagation();const hr=host.current?.getBoundingClientRect();if(!hr)return;const pos=locateText(hr.left+d.left+e.clientX-d.x,hr.top+d.top+e.clientY-d.y);if(pos)setTextDraft(v=>v?{...v,tick:pos.tick,left:pos.left,top:pos.top,scale:pos.scale,style:{...v.style,x:pos.x,y:pos.y}}:v);}} onPointerUp={e=>{e.stopPropagation();textDrag.current=null;}} onPointerCancel={()=>{textDrag.current=null;}}>✥</button><select aria-label="Text font" value={textDraft.style.font} onChange={e=>{const font=e.target.value;setTextDraft(v=>v?{...v,style:{...v.style,font}}:v);}}>{['Arial','Georgia','Verdana','Tahoma','Marker Felt','Avenir','American Typewriter','Arial Rounded MT Bold','Helvetica Neue','Times New Roman'].map(font=><option key={font}>{font}</option>)}</select><select aria-label="Text size" value={textDraft.style.size} onChange={e=>{const size=Number(e.target.value);setTextDraft(v=>v?{...v,style:{...v.style,size}}:v);}} >{Array.from({length:65},(_,i)=>i+8).map(size=><option key={size}>{size}</option>)}</select><button aria-label="Bold text" aria-pressed={textDraft.style.bold} onClick={()=>setTextDraft(v=>v?{...v,style:{...v.style,bold:!v.style.bold}}:v)}><b>B</b></button>{['#202020','#FFFFFF','#E53935','#FFCA28'].map(color=><button key={color} aria-label={'Text color '+color} aria-pressed={textDraft.style.color===color} style={{minWidth:24,width:24,minHeight:24,padding:0,background:color,border:'1px solid #999'}} onClick={()=>setTextDraft(v=>v?{...v,style:{...v.style,color}}:v)}/>)}<button onClick={()=>finishText(true)} aria-label="Save text">✓</button><button onClick={()=>finishText(false)} aria-label="Cancel text">×</button>{textDraft.index>=0&&<button aria-label="Delete text" onClick={()=>{onSaveText?.(textDraft.index,textDraft.tick,'',textDraft.style);setTextDraft(null);}}>Delete</button>}</div><textarea ref={textInput} aria-label="Score text" placeholder="Type here…" rows={Math.min(5,Math.max(1,textDraft.value.split('\n').length))} value={textDraft.value} onChange={e=>{const value=e.target.value;setTextDraft(v=>v?{...v,value}:v);}} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();finishText(false);}if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();finishText(true);}}} style={{display:'block',resize:'both',width:Math.max(100,Math.min(300,(textDraft.value.length+3)*textDraft.style.size*.65*textDraft.scale)),minHeight:28,padding:2,background:textDraft.style.color==='#FFFFFF'?'#777':'#fff',color:textDraft.style.color,border:'1px solid #4b9bff',borderRadius:2,fontFamily:textDraft.style.font,fontSize:Math.max(16,textDraft.style.size*textDraft.scale),fontWeight:textDraft.style.bold?700:400,lineHeight:1.25}}/></div>}</div>{validation&&<p role="status" className="studio-meta">{validation}</p>}{error&&<p role="alert">Score preview: {error}</p>}</div></>;
}
