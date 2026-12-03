import {useEffect,useState} from 'react';
import {ArrowLeft,ArrowRight,Undo2,Redo2,Save,Upload,Plus,Minus,Trash2} from 'lucide-react';
import './drumStudio.css';
import {parseMidi,drumName,type MidiPattern,type DrumNote} from './midi';
import {writeDrumMidi} from './studioMidiExport';
import StudioPianoRoll from './StudioPianoRoll';
import {barAt,changeMeter} from './studioMeter';
import StudioPlayback from './StudioPlayback';
import DrumScore from './DrumScore';

const pitches=[36,38,37,40,42,44,46,50,48,47,43,41,49,57,51,53,52,55];
export default function DrumStudio({onBack}:{onBack:()=>void}){
 const [view,setView]=useState<'midi'|'score'|'split'>('split');
 const [p,setP]=useState<MidiPattern|null>(()=>{try{return JSON.parse(localStorage.getItem('drum.studio.draft.v1')||'null');}catch{return null;}});
 const [past,setPast]=useState<MidiPattern[]>([]);
 const [future,setFuture]=useState<MidiPattern[]>([]);
 const [selected,setSelected]=useState(-1);
 const [bar,setBar]=useState(0);
 const [grid,setGrid]=useState(4);
 const [error,setError]=useState('');
 const [pitch,setPitch]=useState(38);
 const [beat,setBeat]=useState(0);
 useEffect(()=>{if(p){try{localStorage.setItem('drum.studio.draft.v1',JSON.stringify(p));}catch{setError('Autosave unavailable. Save Project to keep your work.');}}},[p]);
 function commit(next:MidiPattern){if(p)setPast(x=>[...x.slice(-49),p]);setFuture([]);setP(next);setSelected(-1);}
 async function load(file?:File){if(!file)return;if(p&&!confirm('Replace current project? Save Project first to keep a separate copy.'))return;try{if(file.size>5000000)throw Error('File exceeds 5 MB');const next:MidiPattern=file.name.toLowerCase().endsWith('.json')?JSON.parse(await file.text()).pattern:parseMidi(await file.arrayBuffer(),file.name);if(!next||typeof next.name!=='string'||!Number.isInteger(next.ppq)||next.ppq<1||next.ppq>32767||!Number.isFinite(next.bpm)||next.bpm<=0||!Array.isArray(next.notes)||next.notes.length>100000||!next.notes.every(n=>Number.isInteger(n.tick)&&n.tick>=0&&Number.isInteger(n.duration)&&n.duration>0&&Number.isInteger(n.pitch)&&n.pitch>=0&&n.pitch<=127&&Number.isInteger(n.velocity)&&n.velocity>=1&&n.velocity<=127&&(!n.articulation||Array.isArray(n.articulation)&&n.articulation.every(m=>['accent','marcato','ghost','flam','drag'].includes(m)))&&(!n.sticking||['R','L','K'].includes(n.sticking))))throw Error('Invalid project');if(!Number.isFinite(next.ppq*next.numerator*4/next.denominator)||next.numerator<1||next.denominator<1)throw Error('Invalid meter');setP(next);setPast([]);setFuture([]);setBar(0);setSelected(-1);setBeat(0);setError('');}catch(e){setError(String(e));}}
 const meter=p?barAt(p,bar):{start:0,span:1920,numerator:4,denominator:4};
 const span=meter.span;
 const count=bar+1;
 const start=meter.start;
 const visible=p?.notes.map((n,i)=>({n,i})).filter(({n})=>n.tick>=start&&n.tick<start+span)??[];
 const step=p?p.ppq/grid:120;
 function edit(patch:Partial<DrumNote>){if(!p||selected<0)return;commit({...p,notes:p.notes.map((n,i)=>i===selected?{...n,...patch}:n).sort((a,b)=>a.tick-b.tick)});}
 function toggleArticulation(mark:NonNullable<DrumNote['articulation']>[number]){if(!p||selected<0)return;const n=p.notes[selected];const old=n.articulation??[];const next=old.includes(mark)?old.filter(x=>x!==mark):[...old.filter(x=>!((mark==='flam'||mark==='drag')&&(x==='flam'||x==='drag'))),mark];setPast(x=>[...x.slice(-49),p]);setFuture([]);setP({...p,notes:p.notes.map((v,i)=>i===selected?{...v,articulation:next}:v)});}
 function stick(mark:NonNullable<DrumNote['sticking']>){if(!p||selected<0)return;setPast(x=>[...x.slice(-49),p]);setFuture([]);setP({...p,notes:p.notes.map((v,i)=>i===selected?{...v,sticking:v.sticking===mark?undefined:mark}:v)});}
 function exportMidi(){if(!p)return;try{const bytes=writeDrumMidi(p);const url=URL.createObjectURL(new Blob([bytes],{type:'audio/midi'}));const a=document.createElement('a');a.href=url;a.download=p.name+'.mid';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){setError(String(e));}}
 function download(){if(!p)return;const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,pattern:p},null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='drum-studio.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 return <main className="app drum-studio"><header className="header"><h1>drum.studio</h1><button className="secondary" onClick={onBack}><ArrowLeft size={18}/> Practice</button></header>
 <section className="panel"><label className="studio-import"><Upload size={18}/> Import MIDI / Project<input type="file" accept=".mid,.midi,.json" onChange={e=>{void load(e.target.files?.[0]);e.target.value='';}}/></label>{error&&<p role="alert">{error}</p>}</section>
 {p&&<><section className="panel"><h2>{p.name}</h2><p className="studio-meta">{p.bpm} BPM · {meter.numerator}/{meter.denominator} · {p.notes.length} notes</p>
 <StudioPlayback pattern={p} start={start} span={span} onBar={tick=>{let b=0;while(barAt(p,b).start<tick&&b<10000)b++;setBar(b);setSelected(-1);}}/>
 <div className="studio-tools"><button aria-label="Undo" title="Undo" disabled={!past.length} onClick={()=>{setFuture(x=>[p,...x]);setP(past[past.length-1]);setPast(x=>x.slice(0,-1));setSelected(-1);}}><Undo2 size={20}/></button> <button aria-label="Redo" title="Redo" disabled={!future.length} onClick={()=>{setPast(x=>[...x,p]);setP(future[0]);setFuture(x=>x.slice(1));setSelected(-1);}}><Redo2 size={20}/></button> <button className="primary" onClick={download}><Save size={18}/> Save Project</button><button onClick={exportMidi}>Export MIDI</button></div>
 <p><button aria-label="Previous bar" disabled={bar===0} onClick={()=>{setBar(b=>b-1);setSelected(-1);}}><Minus size={18}/></button> Bar {count} <button aria-label="Next bar" onClick={()=>{setBar(b=>b+1);setSelected(-1);}}><Plus size={18}/></button></p>
 <div className="studio-tools"><label>Meter<select value={meter.numerator+'/'+meter.denominator} onChange={e=>{const [n,d]=e.target.value.split('/').map(Number);commit(changeMeter(p,bar,n,d,false));}}>{[...new Set([meter.numerator+'/'+meter.denominator,'2/4','3/4','4/4','5/4','7/4','3/8','5/8','6/8','7/8','9/8','12/8'])].map(m=><option key={m}>{m}</option>)}</select></label><label>One bar only<select value="" onChange={e=>{if(e.target.value){const [n,d]=e.target.value.split('/').map(Number);commit(changeMeter(p,bar,n,d,true));}}}><option value="">Choose</option>{['2/4','3/4','4/4','5/4','6/8','7/8','12/8'].map(m=><option key={m}>{m}</option>)}</select></label></div>
 <div className="studio-tools">{(["midi","score","split"] as const).map(v=><button key={v} aria-pressed={view===v} onClick={()=>setView(v)}>{v==="midi"?"MIDI":v==="score"?"Notation":"Split"}</button>)}</div>
 {view!=="score"&&<StudioPianoRoll items={visible} pitches={pitches} start={start} span={span} step={step} selected={selected} onSelect={i=>{const n=p.notes[i];if(n){setSelected(i);setPitch(n.pitch);setBeat((n.tick-start)/p.ppq);}}} onMove={(i,tick,pitch)=>commit({...p,notes:p.notes.map((n,j)=>j===i?{...n,tick,pitch}:n).sort((a,b)=>a.tick-b.tick)})} onDelete={i=>commit({...p,notes:p.notes.filter((_,j)=>j!==i)})} onAdd={(tick,pitch)=>commit({...p,notes:[...p.notes,{tick,pitch,velocity:90,duration:Math.max(1,Math.round(step))}].sort((a,b)=>a.tick-b.tick)})}/>}
 {view!=="midi"&&<div className="studio-score"><DrumScore pattern={{...p,numerator:meter.numerator,denominator:meter.denominator,meterChanges:undefined,notes:visible.map(({n})=>({...n,tick:n.tick-start}))}} selectedIndex={visible.findIndex(({i})=>i===selected)} onSelect={index=>{const item=visible[index];if(item){setSelected(item.i);setPitch(item.n.pitch);setBeat((item.n.tick-start)/p.ppq);}}}/></div>}
 <label>Grid<select value={grid} onChange={e=>setGrid(Number(e.target.value))}>{[1,2,3,4,6,8,12].map(g=><option key={g} value={g}>{g===1?'Quarter':g===2?'8th':g===3?'8th triplet':g===4?'16th':g===6?'16th triplet':g===8?'32nd':'32nd triplet'}</option>)}<option value={1.5}>Quarter triplet</option></select></label>
 <label>Instrument<select value={pitch} onChange={e=>setPitch(Number(e.target.value))}>{pitches.map(n=><option key={n} value={n}>{drumName(n)} ({n})</option>)}</select></label>
 <label>Position (quarter beats from bar start)<input type="number" min="0" max={span/p.ppq} step={1/grid} value={beat} onChange={e=>setBeat(Number(e.target.value))}/></label>
 <button className="studio-edit" disabled={!Number.isFinite(beat)||beat<0||beat*p.ppq>=span} onClick={()=>commit({...p,notes:[...p.notes,{tick:Math.round(start+beat*p.ppq),pitch,velocity:90,duration:Math.max(1,Math.round(step))}].sort((a,b)=>a.tick-b.tick)})}><Plus size={18}/> Note</button>
 <button onClick={()=>commit({...p,notes:p.notes.map(n=>n.tick>=start&&n.tick<start+span?{...n,tick:Math.round(start+Math.min(span-1,Math.round((n.tick-start)/step)*step))}:n).sort((a,b)=>a.tick-b.tick)})}>Quantize bar</button>
 </section><section className="panel"><h3>Notes in bar</h3><p className="studio-meta">Tap a notehead on the score or select below.</p>{visible.map(({n,i})=><button key={i} aria-pressed={selected===i} className={selected===i?'primary':'secondary'} onClick={()=>{setSelected(i);setPitch(n.pitch);setBeat((n.tick-start)/p.ppq);}}>{drumName(n.pitch)} · {((n.tick-start)/p.ppq+1).toFixed(3)}</button>)}
 {selected>=0&&p.notes[selected]&&<div><p>Selected: {drumName(p.notes[selected].pitch)}</p><h4>Articulation</h4><div className="studio-tools">{([["accent",">"],["marcato","^"],["ghost","(●)"],["flam","Flam"],["drag","Drag"]] as const).map(([mark,label])=><button key={mark} title={mark} aria-label={mark} aria-pressed={p.notes[selected].articulation?.includes(mark)??false} onClick={()=>toggleArticulation(mark)}>{label}</button>)}</div><h4>Sticking</h4><div className="studio-tools">{(["R","L","K"] as const).map(mark=><button key={mark} aria-pressed={p.notes[selected].sticking===mark} onClick={()=>stick(mark)}>{mark}</button>)}</div><p className="studio-meta">Notation only · MIDI timing and velocity unchanged</p><label>Velocity<input type="number" min={1} max={127} value={p.notes[selected].velocity} onChange={e=>{const v=Number(e.target.value);if(Number.isInteger(v)&&v>=1&&v<=127){setPast(x=>[...x.slice(-49),p]);setFuture([]);setP({...p,notes:p.notes.map((n,i)=>i===selected?{...n,velocity:v}:n)});}}}/></label><button onClick={()=>edit({pitch})}>Change instrument</button> <button onClick={()=>edit({duration:Math.max(1,Math.round(step))})}>Set duration</button> <button onClick={()=>edit({tick:Math.max(0,Math.round(p.notes[selected].tick-step))})}><ArrowLeft size={18}/></button> <button onClick={()=>edit({tick:Math.round(p.notes[selected].tick+step)})}><ArrowRight size={18}/></button> <button onClick={()=>commit({...p,notes:p.notes.filter((_,i)=>i!==selected)})}><Trash2 size={18}/> Delete</button></div>}</section></>}
 </main>;
}
