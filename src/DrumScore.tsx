import { useEffect, useRef, useState } from 'react';
import { Renderer, Stave, StaveNote, Voice, Formatter, Beam, Tuplet, Dot, Articulation, Modifier } from 'vexflow';
import type { MidiPattern } from './midi';
import { quantizeScore } from './notationEngine';

const keys: Record<number,string> = {
35:'f/4',36:'f/4',37:'c/5/x',38:'c/5',39:'c/5/x',40:'c/5',
41:'a/4',43:'b/4',45:'b/4',47:'d/5',48:'e/5',50:'f/5',
42:'g/5/x',44:'d/4/x',46:'g/5/x',49:'a/5/x',51:'f/5/x',
52:'c/6/cx',53:'f/5/d',55:'c/6/x',57:'b/5/x',59:'f/5/x'
};

export default function DrumScore({pattern}:{pattern:MidiPattern}){
 const host=useRef<HTMLDivElement>(null);
 const [error,setError]=useState('');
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
    const beams:Beam[]=[],tuplets:Tuplet[]=[];
    const notes=groups.flatMap(group=>{
     const ns=group.events.map(e=>{
      const n=new StaveNote({keys:e.pitches.length?[...new Set(e.pitches.map(p=>keys[p]??'c/5'))]:['b/4'],duration:e.duration+(e.pitches.length?'':'r'),clef:'percussion',stem_direction:1});
      if(e.pitches.includes(46)) n.addModifier(new Articulation('ao').setFont({ size: 24 }).setPosition(Modifier.Position.ABOVE),0);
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
   });
  }catch(e){el.replaceChildren();setError(e instanceof Error?e.message:String(e));}
  return ()=>{el.replaceChildren();};
 },[pattern]);
 return <div style={{overflowX:'auto',maxWidth:'100%'}}><div ref={host} style={{background:'#fff',color:'#202020',minWidth:960}}/>{error&&<p role="alert">Score preview: {error}</p>}</div>;
}
