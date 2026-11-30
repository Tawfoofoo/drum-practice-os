import {useEffect,useRef,useState} from 'react';
import {load,pieces} from './DrumKitSetup';
type Hit={time:number;features:number[]};
type Samples=Record<number,number[][]>;
export default function IndividualDrumLearning({device,running,busy,hit,onTraining}:{device:string;running:boolean;busy:boolean;hit:Hit|null;onTraining:(v:boolean)=>void}){
 const kit=load().kits.find(k=>k.id===load().active);
 const key='drum.individual.v2.'+JSON.stringify([kit?.id,device]);
 const [samples,setSamples]=useState<Samples>({});
 const [session,setSession]=useState<{pitch:number;data:number[][]}|null>(null);
 const [last,setLast]=useState('—');
 const [message,setMessage]=useState('');
 const previous=useRef<Hit|null>(null);
 const lastTime=useRef(-Infinity);
 useEffect(()=>{try{setSamples(JSON.parse(localStorage.getItem(key)||'{}'));}catch{setSamples({});}setSession(null);onTraining(false);setLast('—');},[key]);
 useEffect(()=>{if(!running){setSession(null);onTraining(false);lastTime.current=-Infinity;}},[running]);
 useEffect(()=>{
 if(!hit||previous.current===hit)return;previous.current=hit;
 if(!running||busy||!kit||hit.features.length!==28||!hit.features.every(Number.isFinite))return;
 if(session){
 if(hit.time-lastTime.current<450)return;lastTime.current=hit.time;
 const data=[...session.data,hit.features];
 if(data.length<12){setSession({...session,data});return;}
 const next={...samples,[session.pitch]:data};
 try{localStorage.setItem(key,JSON.stringify(next));setSamples(next);setMessage('Training saved.');}catch{setMessage('Could not save training.');}
 setSession(null);onTraining(false);return;
 }
 const ranked=kit.notes.flatMap(pitch=>{const rows=samples[pitch];if(!Array.isArray(rows)||rows.length!==12)return [];
 const distances=rows.filter(row=>row.length===28).map(row=>Math.hypot(...hit.features.map((v,i)=>(v-row[i])*(i===27?1.5:1)))).sort((a,b)=>a-b);if(distances.length<3)return [];const distance=(distances[0]+distances[1]+distances[2])/3;
 return [{pitch,distance}];}).sort((a,b)=>a.distance-b.distance);
 const best=ranked[0],second=ranked[1];
 setLast(ranked.length!==kit.notes.length||!best||best.distance>0.65||(second&&second.distance-best.distance<0.06)?'Unknown':pieces.find(p=>p[0]===best.pitch)?.[1]||'Unknown');
 },[hit]);
 return <section><h4>Individual Drum Learning V2 (Experimental)</h4>
 {!kit?<p>Select or save a drum kit first.</p>:<>
 <p>Kit: {kit.name} · {kit.notes.filter(n=>samples[n]?.length===12).length}/{kit.notes.length} trained</p>
 <p className="hint">V2 uses new spectral features; V1 training is preserved separately. Use headphones. Train one piece at a time: 4 soft, 4 medium, 4 strong hits, one second apart. Only detected hits count. Recognition does not affect timing scores.</p>
 {pieces.filter(p=>kit.notes.includes(p[0])).map(([pitch,label])=><button key={pitch} className="secondary" disabled={!running||busy||!!session} onClick={()=>{lastTime.current=-Infinity;setSession({pitch,data:[]});onTraining(true);setMessage('');setLast('—');}}>Train {label}{kit.sizes?.[pitch]?' ('+kit.sizes[pitch]+'″)':''} ({samples[pitch]?.length||0}/12)</button>)}
 {session&&<p role="status">{pieces.find(p=>p[0]===session.pitch)?.[1]}: {session.data.length}/12 · Play {session.data.length<4?'soft':session.data.length<8?'medium':'strong'} <button className="secondary" onClick={()=>{setSession(null);onTraining(false);}}>Cancel</button></p>}
 <p role="status">Last recognized piece: <strong>{last}</strong></p><p role="status">{message}</p>
 </>}
 </section>;
}
