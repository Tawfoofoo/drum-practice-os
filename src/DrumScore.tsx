import { useEffect, useRef, useState } from 'react';
import { Renderer, Stave, StaveNote, Voice, Formatter, Beam, Tuplet, Dot, Articulation, GraceNote, GraceNoteGroup, Annotation } from 'vexflow';
import type { MidiPattern, DrumNote } from './midi';
import { quantizeScore } from './notationEngine';

type AnnotatedNote=DrumNote & {highlight?:string;highlightOpacity?:number;scoreText?:string;dynamic?:string;scoreTextSize?:number;scoreTextColor?:string;scoreTextBold?:boolean;scoreTextItalic?:boolean;scoreTextFont?:string;scoreTextPosition?:string};
const keys: Record<number,string> = {
35:'f/4',36:'f/4',37:'c/5/x',38:'c/5',39:'c/5/x',40:'c/5',
41:'a/4',43:'b/4',45:'d/5',47:'d/5',48:'e/5',50:'f/5',
42:'g/5/x',44:'d/4/x',46:'g/5/x',49:'a/5/x',51:'f/5/x',
52:'c/6/x',53:'f/5/d',55:'c/6/x',57:'b/5/x',59:'f/5/x'
};

export default function DrumScore({pattern,onSelect,selectedIndex=-1}:{pattern:MidiPattern;onSelect?:(index:number)=>void;selectedIndex?:number}){
 const host=useRef<HTMLDivElement>(null);
 const [error,setError]=useState('');
 const [includeHighlights,setIncludeHighlights]=useState(true);
 const [includeText,setIncludeText]=useState(true);
 const [paper,setPaper]=useState('A4');
 const [orientation,setOrientation]=useState('portrait');
 function scoreSvg(){const original=host.current?.querySelector('svg');if(!original)throw Error('Score unavailable');const svg=original.cloneNode(true) as SVGSVGElement;svg.querySelectorAll('[aria-label="Select drum note"]').forEach(n=>n.remove());if(!includeHighlights)svg.querySelectorAll('[data-score-highlight]').forEach(n=>n.remove());if(!includeText)svg.querySelectorAll('[data-score-text]').forEach(n=>n.remove());svg.setAttribute('xmlns','http://www.w3.org/2000/svg');const w=Number(svg.getAttribute('width'))||960,h=Number(svg.getAttribute('height'))||180;svg.setAttribute('viewBox','0 0 '+w+' '+h);const bg=document.createElementNS('http://www.w3.org/2000/svg','rect');bg.setAttribute('width',String(w));bg.setAttribute('height',String(h));bg.setAttribute('fill','white');svg.insertBefore(bg,svg.firstChild);return {svg,w,h};}
 function saveBlob(blob:Blob,ext:string){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=(pattern.name||'drum-score')+'.'+ext;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);}
 async function exportScore(kind:'svg'|'png'|'pdf'){try{const {svg,w,h}=scoreSvg();const xml=new XMLSerializer().serializeToString(svg);const blob=new Blob([xml],{type:'image/svg+xml;charset=utf-8'});if(kind==='svg'){saveBlob(blob,'svg');return;}if(kind==='png'){const url=URL.createObjectURL(blob);try{const image=new Image();image.src=url;await image.decode();const canvas=document.createElement('canvas');const scale=Math.min(2,8192/w,8192/h);canvas.width=Math.ceil(w*scale);canvas.height=Math.ceil(h*scale);const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas unavailable');ctx.drawImage(image,0,0,canvas.width,canvas.height);const png=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'));if(!png)throw Error('PNG unavailable');saveBlob(png,'png');}finally{URL.revokeObjectURL(url);}return;}
 const win=window.open('','_blank');if(!win)throw Error('Allow pop-ups to print or save PDF');const doc=win.document;doc.title=pattern.name;const style=doc.createElement('style');style.textContent='@page {size:'+paper+' '+orientation+';margin:12mm} body{margin:0;color:black;background:white} svg{display:block;width:100%;height:auto} .system{break-inside:avoid;page-break-inside:avoid}';doc.head.appendChild(style);const heading=doc.createElement('h2');heading.textContent=pattern.name+' · '+pattern.bpm+' BPM';doc.body.appendChild(heading);for(let y=0;y<h;y+=180){const row=svg.cloneNode(true) as SVGSVGElement;row.setAttribute('viewBox','0 '+y+' '+w+' '+Math.min(180,h-y));row.setAttribute('height',String(Math.min(180,h-y)));const section=doc.createElement('div');section.className='system';section.appendChild(doc.importNode(row,true));doc.body.appendChild(section);}win.focus();win.print();
 }catch(e){setError(String(e));}}
 useEffect(()=>{
  const el=host.current;if(!el)return;
  el.replaceChildren();setError('');
  try{
   const bars=quantizeScore(pattern);
   const width=960, rowHeight=180;
   const renderer=new Renderer(el,Renderer.Backends.SVG);
   renderer.resize(width,Math.ceil(bars.length/2)*rowHeight);
   const context=renderer.getContext();
   bars.forEach((groups,b)=>{
    const x=10+(b%2)*470,y=Math.floor(b/2)*rowHeight+25;
    const stave=new Stave(x,y,470);
    if(b%2===0)stave.addClef('percussion');
    if(b===0)stave.addTimeSignature(pattern.numerator+'/'+pattern.denominator);
    stave.setContext(context).draw();
    const targets:{note:StaveNote;indices:number[];pitches:number[]}[]=[];
    const beams:Beam[]=[],tuplets:Tuplet[]=[];
    const marks:{note:StaveNote;open:boolean;chinaIndex:number}[]=[];
    const notes=groups.flatMap(group=>{
     const ns=group.events.map(e=>{
      const n=new StaveNote({keys:e.pitches.length?[...new Set(e.pitches.map(p=>keys[p]??'c/5'))]:['b/4'],duration:e.duration+(e.pitches.length?'':'r'),clef:'percussion',stem_direction:1});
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
    const voice=new Voice({num_beats:pattern.numerator,beat_value:pattern.denominator}).setStrict(false).addTickables(notes);
    new Formatter().joinVoices([voice]).formatToStave([voice],stave);
    voice.draw(context,stave);
    beams.forEach(beam=>beam.setContext(context).draw());
    tuplets.forEach(t=>t.setContext(context).draw());
    const svg=el.querySelector('svg');
    const circle=(cx:number,cy:number,r:number)=>{if(!svg)return;const c=document.createElementNS('http://www.w3.org/2000/svg','circle');c.setAttribute('cx',String(cx));c.setAttribute('cy',String(cy));c.setAttribute('r',String(r));c.setAttribute('fill','none');c.setAttribute('stroke','#202020');c.setAttribute('stroke-width','1');svg.appendChild(c);};
    if(svg){
     for(const target of targets){
      const mapped=[...new Set(target.pitches.map(p=>keys[p]??'c/5'))];
      const t=target.indices.map(i=>pattern.notes[i] as AnnotatedNote).find(n=>n.scoreText);if(t){const label=document.createElementNS("http://www.w3.org/2000/svg","text");label.setAttribute("data-score-text","1");label.setAttribute("x",String(target.note.getAbsoluteX()));label.setAttribute("y",String(t.scoreTextPosition==="below"?y+120:y-4));label.setAttribute("font-family",t.scoreTextFont??"Arial");label.setAttribute("font-size",String(t.scoreTextSize??12));label.setAttribute("font-weight",t.scoreTextBold?"bold":"normal");label.setAttribute("font-style",t.scoreTextItalic?"italic":"normal");label.setAttribute("fill",t.scoreTextColor??"#202020");label.textContent=t.scoreText??"";svg.appendChild(label);}
      mapped.forEach((key,i)=>{if(!target.indices.some(j=>(keys[pattern.notes[j].pitch]??'c/5')===key&&pattern.notes[j].articulation?.includes('ghost')))return;const y=target.note.getYs()[i],x=target.note.getAbsoluteX()+5;if(!Number.isFinite(y))return;const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',`M${x-9} ${y-7} Q${x-14} ${y} ${x-9} ${y+7} M${x+9} ${y-7} Q${x+14} ${y} ${x+9} ${y+7}`);path.setAttribute('fill','none');path.setAttribute('stroke','#202020');path.setAttribute('pointer-events','none');svg.appendChild(path);});
     }
    }
    if(svg&&onSelect){
     const bands:{x:number;y:number;color:string;opacity:number}[]=[];
     for(const target of targets){
      const mapped=[...new Set(target.pitches.map(p=>keys[p]??'c/5'))];
      mapped.forEach((key,i)=>{
       const indices=target.indices.filter(j=>(keys[pattern.notes[j].pitch]??'c/5')===key);
       const y=target.note.getYs()[i];if(!Number.isFinite(y)||!indices.length)return;
       const marked=indices.map(j=>pattern.notes[j] as AnnotatedNote).find(n=>n.highlight);
       if(marked?.highlight)bands.push({x:target.note.getAbsoluteX()+5,y,color:marked.highlight,opacity:marked.highlightOpacity??0.48});
       const hit=document.createElementNS('http://www.w3.org/2000/svg','rect');
       hit.setAttribute('x',String(target.note.getAbsoluteX()-5));hit.setAttribute('y',String(y-5));
       hit.setAttribute('width','22');hit.setAttribute('height','10');hit.setAttribute('rx','3');
       hit.setAttribute('fill',indices.includes(selectedIndex)?'#FFAA6680':'transparent');
       hit.setAttribute('stroke',indices.includes(selectedIndex)?'#B66A25':'none');
       hit.setAttribute('role','button');hit.setAttribute('tabindex','0');hit.setAttribute('aria-label','Select drum note');
       hit.style.cursor='pointer';
       const choose=()=>onSelect(indices[(indices.indexOf(selectedIndex)+1)%indices.length]);
       hit.addEventListener('click',choose);hit.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose();}});
       svg.appendChild(hit);
      });
     }
     const runs:{left:number;right:number;top:number;bottom:number;color:string;opacity:number}[]=[];
     for(const h of bands.sort((a,b)=>a.x-b.x)){const last=runs[runs.length-1];if(last&&last.color===h.color&&last.opacity===h.opacity&&h.x-last.right<65){last.right=h.x;last.top=Math.min(last.top,h.y-10);last.bottom=Math.max(last.bottom,h.y+10);}else runs.push({left:h.x,right:h.x,top:h.y-10,bottom:h.y+10,color:h.color,opacity:h.opacity});}
     for(const h of runs){const rect=document.createElementNS("http://www.w3.org/2000/svg","rect");rect.setAttribute("x",String(h.left-13));rect.setAttribute("y",String(h.top));rect.setAttribute("width",String(h.right-h.left+26));rect.setAttribute("height",String(h.bottom-h.top));rect.setAttribute("rx","5");rect.setAttribute("fill",h.color);rect.setAttribute("opacity",String(h.opacity));rect.setAttribute("pointer-events","none");rect.setAttribute("data-score-highlight","1");svg.insertBefore(rect,svg.firstChild);}
    }
    for(const m of marks){
     if(m.open) circle(m.note.getStemX(),m.note.getStemExtents().topY-9,2.8);
     if(m.chinaIndex>=0) circle(m.note.getAbsoluteX()+5,m.note.getYs()[m.chinaIndex],6.5);
    }
   });
  }catch(e){el.replaceChildren();setError(e instanceof Error?e.message:String(e));}
  return ()=>{el.replaceChildren();};
 },[pattern,onSelect,selectedIndex]);
 return <><div className="studio-tools"><strong>Export Score (visible bars)</strong><select aria-label="Paper size" value={paper} onChange={e=>setPaper(e.target.value)}><option>A4</option><option>A3</option></select><select aria-label="Orientation" value={orientation} onChange={e=>setOrientation(e.target.value)}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select><label><input type="checkbox" checked={includeHighlights} onChange={e=>setIncludeHighlights(e.target.checked)}/> Highlights</label><label><input type="checkbox" checked={includeText} onChange={e=>setIncludeText(e.target.checked)}/> Text</label><button onClick={()=>void exportScore('pdf')}>Print / PDF</button><button onClick={()=>void exportScore('png')}>PNG</button><button onClick={()=>void exportScore('svg')}>SVG</button></div><div style={{overflowX:'auto',maxWidth:'100%'}}><div ref={host} style={{background:'#fff',color:'#202020',minWidth:960}}/>{error&&<p role="alert">Score preview: {error}</p>}</div></>;
}
