import {useState} from 'react';
import {parseMidi,drumName,type MidiPattern,type DrumNote} from './midi';
import DrumScore from './DrumScore';

const pitches=[36,38,37,40,42,44,46,50,48,47,43,41,49,57,51,53,52,55];
export default function DrumStudio({onBack}:{onBack:()=>void}){
 const [p,setP]=useState<MidiPattern|null>(null);
 const [past,setPast]=useState<MidiPattern[]>([]);
 const [future,setFuture]=useState<MidiPattern[]>([]);
 const [selected,setSelected]=useState(-1);
 const [bar,setBar]=useState(0);
 const [grid,setGrid]=useState(4);
 const [error,setError]=useState('');
 const [pitch,setPitch]=useState(38);
 const [beat,setBeat]=useState(0);
 function commit(next:MidiPattern){if(p)setPast(x=>[...x.slice(-49),p]);setFuture([]);setP(next);setSelected(-1);}
 async function load(file?:File){if(!file)return;try{if(file.size>5000000)throw Error('File exceeds 5 MB');const next=parseMidi(await file.arrayBuffer(),file.name);if(!Number.isFinite(next.ppq*next.numerator*4/next.denominator)||next.numerator<1||next.denominator<1)throw Error('Invalid meter');setP(next);setPast([]);setFuture([]);setBar(0);setSelected(-1);setBeat(0);setError('');}catch(e){setError(String(e));}}
 const span=p?p.ppq*p.numerator*4/p.denominator:1920;
 const count=p?Math.max(1,Math.floor(p.notes.reduce((m,n)=>Math.max(m,n.tick),0)/span)+1):1;
 const start=bar*span;
 const visible=p?.notes.map((n,i)=>({n,i})).filter(({n})=>n.tick>=start&&n.tick<start+span)??[];
 const step=p?p.ppq/grid:120;
 function edit(patch:Partial<DrumNote>){if(!p||selected<0)return;commit({...p,notes:p.notes.map((n,i)=>i===selected?{...n,...patch}:n).sort((a,b)=>a.tick-b.tick)});}
 function download(){if(!p)return;const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,pattern:p},null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='drum-studio.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 return <main className="app"><header className="header"><h1>Drum Studio</h1><button className="secondary" onClick={onBack}>Practice</button></header>
 <section className="panel"><label>Import drum MIDI<input type="file" accept=".mid,.midi" onChange={e=>{void load(e.target.files?.[0]);e.target.value='';}}/></label>{error&&<p role="alert">{error}</p>}</section>
 {p&&<><section className="panel"><h2>{p.name}</h2><p>{p.bpm} BPM · {p.numerator}/{p.denominator} · {p.notes.length} notes</p>
 <button disabled={!past.length} onClick={()=>{setFuture(x=>[p,...x]);setP(past[past.length-1]);setPast(x=>x.slice(0,-1));setSelected(-1);}}>Undo</button> <button disabled={!future.length} onClick={()=>{setPast(x=>[...x,p]);setP(future[0]);setFuture(x=>x.slice(1));setSelected(-1);}}>Redo</button> <button onClick={download}>Save JSON</button>
 <p><button disabled={bar===0} onClick={()=>{setBar(b=>b-1);setSelected(-1);}}>−</button> Bar {bar+1} / {Math.max(count,bar+1)} <button onClick={()=>{setBar(b=>b+1);setSelected(-1);}}>+</button></p>
 <DrumScore pattern={{...p,notes:visible.map(({n})=>({...n,tick:n.tick-start}))}}/>
 <label>Grid<select value={grid} onChange={e=>setGrid(Number(e.target.value))}>{[1,2,3,4,6,8,12].map(g=><option key={g} value={g}>{g===1?'Quarter':g===2?'8th':g===3?'8th triplet':g===4?'16th':g===6?'16th triplet':g===8?'32nd':'32nd triplet'}</option>)}<option value={1.5}>Quarter triplet</option></select></label>
 <label>Instrument<select value={pitch} onChange={e=>setPitch(Number(e.target.value))}>{pitches.map(n=><option key={n} value={n}>{drumName(n)} ({n})</option>)}</select></label>
 <label>Position (quarter beats from bar start)<input type="number" min="0" max={span/p.ppq} step={1/grid} value={beat} onChange={e=>setBeat(Number(e.target.value))}/></label>
 <button disabled={!Number.isFinite(beat)||beat<0||beat*p.ppq>=span} onClick={()=>commit({...p,notes:[...p.notes,{tick:Math.round(start+beat*p.ppq),pitch,velocity:90,duration:Math.max(1,Math.round(step))}].sort((a,b)=>a.tick-b.tick)})}>+ Note</button>
 <button onClick={()=>commit({...p,notes:p.notes.map(n=>n.tick>=start&&n.tick<start+span?{...n,tick:Math.round(start+Math.min(span-1,Math.round((n.tick-start)/step)*step))}:n).sort((a,b)=>a.tick-b.tick)})}>Quantize bar</button>
 </section><section className="panel"><h3>Notes in bar</h3>{visible.map(({n,i})=><button key={i} className={selected===i?'primary':'secondary'} onClick={()=>setSelected(i)}>{drumName(n.pitch)} · {((n.tick-start)/p.ppq+1).toFixed(3)}</button>)}
 {selected>=0&&p.notes[selected]&&<div><p>Selected: {drumName(p.notes[selected].pitch)}</p><button onClick={()=>edit({pitch})}>Change instrument</button> <button onClick={()=>edit({duration:Math.max(1,Math.round(step))})}>Set duration</button> <button onClick={()=>edit({tick:Math.max(0,Math.round(p.notes[selected].tick-step))})}>←</button> <button onClick={()=>edit({tick:Math.round(p.notes[selected].tick+step)})}>→</button> <button onClick={()=>commit({...p,notes:p.notes.filter((_,i)=>i!==selected)})}>Delete</button></div>}</section></>}
 </main>;
}
