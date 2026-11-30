import {useState} from 'react';
export const pieces=[
 [36,'Kick'],[38,'Snare'],[42,'Hi-hat'],[50,'Additional Tom'],[48,'Tom 1'],[47,'Tom 2'],[43,'Floor Tom 1'],[41,'Floor Tom 2'],[49,'Crash 1'],[57,'Crash 2'],[51,'Ride'],[55,'Splash'],[52,'China']
] as const;
const defaults:Record<number,number>={50:8,48:10,47:12,43:14,41:16};
export type Kit={id:string;name:string;notes:number[];sizes?:Record<number,number>};
type Store={active:string;kits:Kit[]};
const key='drum.kits.v1';
export function load():Store{
 try{const s=JSON.parse(localStorage.getItem(key)||'null');if(s&&Array.isArray(s.kits)&&s.kits.every((k:Kit)=>typeof k.id==='string'&&typeof k.name==='string'&&Array.isArray(k.notes)&&k.notes.every(n=>pieces.some(p=>p[0]===n))))return {kits:s.kits,active:s.kits.some((k:Kit)=>k.id===s.active)?s.active:''};}catch{}
 return {active:'',kits:[]};
}
export default function DrumKitSetup({disabled}:{disabled:boolean}){
 const [store,setStore]=useState(load);
 const [name,setName]=useState('');
 const [notes,setNotes]=useState<number[]>([36,38,42,48,47,41,49,57,51]);
 const [sizes,setSizes]=useState({...defaults});
 const [editing,setEditing]=useState('');
 const [message,setMessage]=useState('');
 function persist(next:Store){try{localStorage.setItem(key,JSON.stringify(next));setStore(next);setMessage('Saved on this browser.');return true;}catch{setMessage('Could not save locally.');return false;}}
 const active=store.kits.find(k=>k.id===store.active);
 function save(){if(!name.trim()||!notes.length)return;const kit={id:editing||crypto.randomUUID(),name:name.trim(),notes:[...notes],sizes:{...sizes}};if(persist({active:kit.id,kits:[...store.kits.filter(k=>k.id!==kit.id),kit]})){setEditing('');setName('');}}
 return <section>
 <h4>Drum Kit Setup & Profiles</h4>
 <p className="hint">Choose the actual pieces in your kit using the existing MIDI mapping. Profiles are saved locally; sound training will be added separately.</p>
 <label>Active kit<select disabled={disabled} value={store.active} onChange={e=>persist({...store,active:e.target.value})}><option value="">Select kit</option>{store.kits.map(k=><option key={k.id} value={k.id}>{k.name}</option>)}</select></label>
 {active&&<p>{active.notes.length} pieces · {active.notes.filter(n=>[50,48,47,43,41].includes(n)).length} toms · {pieces.filter(p=>active.notes.includes(p[0])).map(p=>p[1]+(defaults[p[0]]?' ('+(active.sizes?.[p[0]]??defaults[p[0]])+'″)':'')).join(', ')}</p>}
 <button className="secondary" disabled={disabled||!active} onClick={()=>{if(active){setEditing(active.id);setName(active.name);setNotes([...active.notes]);setSizes({...defaults,...active.sizes});}}}>Edit active kit</button>
 <button className="secondary" disabled={disabled} onClick={()=>{setEditing('');setName('');setNotes([36,38,42,48,47,41,49,57,51]);setSizes({...defaults});}}>New kit</button>
 <button className="secondary" disabled={disabled||!active} onClick={()=>{if(active&&window.confirm('Delete '+active.name+'?')){if(persist({active:'',kits:store.kits.filter(k=>k.id!==active.id)})){setEditing('');setName('');}}}}>Delete active kit</button>
 <label>{editing?'Edit kit name':'New kit name'}<input disabled={disabled} value={name} maxLength={80} onChange={e=>setName(e.target.value)}/></label>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(140px,1fr))',gap:8}}>{pieces.map(([pitch,label])=><label key={pitch} style={{display:'flex',alignItems:'center',gap:8}}><input style={{width:'auto'}} type="checkbox" disabled={disabled} checked={notes.includes(pitch)} onChange={e=>setNotes(old=>e.target.checked?[...old,pitch]:old.filter(n=>n!==pitch))}/>{label}{defaults[pitch]&&<select aria-label={label+' size'} disabled={disabled||!notes.includes(pitch)} value={sizes[pitch]} onChange={e=>setSizes(old=>({...old,[pitch]:Number(e.target.value)}))}>{[6,8,10,12,13,14,15,16,18,20].map(n=><option key={n} value={n}>{n}″</option>)}</select>}</label>)}</div>
 <p>{notes.length} selected · {notes.filter(n=>[50,48,47,43,41].includes(n)).length} toms</p>
 <button className="primary" disabled={disabled||!name.trim()||!notes.length} onClick={save}>Save kit profile</button>
 <p role="status">{message}</p>
 </section>;
}
