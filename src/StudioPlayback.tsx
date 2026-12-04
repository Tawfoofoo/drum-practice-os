import {useEffect,useRef,useState} from 'react';
import {Play,Square,Repeat,Timer,Minus,Plus,SkipBack} from 'lucide-react';
import {SamplePlayer,SAMPLE_MAP} from './samplePlayer';
import {meters} from './studioMeter';
import type {MidiPattern} from './midi';
export default function StudioPlayback({pattern,start,span,onBar,onBeginning}:{pattern:MidiPattern;start:number;span:number;onBar:(tick:number)=>void;onBeginning:()=>void}){
 const player=useRef<SamplePlayer|null>(null),timer=useRef<number|undefined>(undefined),generation=useRef(0),metro=useRef(false);
 const [playing,setPlaying]=useState(false),[loop,setLoop]=useState(false),[click,setClick]=useState(false),[bpm,setBpm]=useState(String(pattern.bpm)),[error,setError]=useState('');
 const [whole,setWhole]=useState(true);
 const tempo=()=>Math.max(20,Math.min(400,Number(bpm)||pattern.bpm));
 function stop(){generation.current++;window.clearInterval(timer.current);player.current?.stop();setPlaying(false);}
 useEffect(()=>{stop();setBpm(String(pattern.bpm));},[pattern]);
 useEffect(()=>()=>{generation.current++;window.clearInterval(timer.current);void player.current?.dispose();player.current=null;},[]);
 async function play(){
 stop();setError('');const token=generation.current;const p=player.current??(player.current=new SamplePlayer());setPlaying(true);
 try{
 const from=start,ms=meters(pattern),last=pattern.notes.reduce((max,n)=>Math.max(max,n.tick+1),from+span);
 const end=whole?last:from+span;
 const notes=pattern.notes.filter(n=>n.tick>=from&&n.tick<end).sort((a,b)=>a.tick-b.tick);
 const missing=[...new Set(notes.filter(n=>!SAMPLE_MAP[n.pitch]).map(n=>n.pitch))];if(missing.length)throw Error('Unsupported sample notes: '+missing.join(', '));
 await p.resume();await p.prepare(notes.map(n=>n.pitch));if(token!==generation.current)return;
 const clicks:{tick:number;accent:boolean}[]=[],bars:number[]=[];
 let t=from,j=0,finish=end;
 while(t<end){while(j+1<ms.length&&ms[j+1].tick<=t)j++;const m=ms[j],len=Math.max(1,Math.round(pattern.ppq*m.numerator*4/m.denominator)),next=Math.min(t+len,ms[j+1]?.tick??Infinity),limit=whole?next:Math.min(next,end);
 const compound=m.denominator===8&&m.numerator>3&&m.numerator%3===0;
 const interval=pattern.ppq*4/m.denominator*(compound?3:1);
 bars.push(t);for(let k=t;k<limit;k+=interval){clicks.push({tick:k,accent:k===t});if(clicks.length>100000)throw Error('Playback range too long');}t=next;finish=limit;
 }
 const unit=60/tempo()/pattern.ppq,length=(finish-from)*unit;
 let base=p.currentTime+.08,ni=0,ci=0,bi=0;
 const schedule=()=>{if(token!==generation.current)return;const now=p.currentTime,horizon=now+.1;
 while(ni<notes.length&&base+(notes[ni].tick-from)*unit<=horizon){const n=notes[ni++];p.hit(n.pitch,n.velocity,base+(n.tick-from)*unit);}
 while(ci<clicks.length&&base+(clicks[ci].tick-from)*unit<=horizon){const c=clicks[ci++];if(metro.current)p.click(base+(c.tick-from)*unit,c.accent);}
 while(bi<bars.length&&base+(bars[bi]-from)*unit<=now)onBar(bars[bi++]);
 if(now>=base+length){if(!loop){window.clearInterval(timer.current);setPlaying(false);return;}base+=length;ni=ci=bi=0;}
 };
 timer.current=window.setInterval(schedule,25);schedule();
 }catch(e){if(token===generation.current){stop();setError(String(e));}}
 }
 return <div className="studio-tools"><button aria-label="Go to beginning" title="Go to beginning" onClick={()=>{stop();onBeginning();}}><SkipBack size={20}/></button><button className="primary" aria-label={playing?'Stop':'Play'} onClick={()=>playing?stop():void play()}>{playing?<Square size={20}/>:<Play size={20}/>}</button><button aria-label="Metronome" aria-pressed={click} onClick={()=>{metro.current=!metro.current;setClick(metro.current);if(!metro.current)player.current?.stopClicks();}}><Timer size={20}/></button><button aria-label="Loop" aria-pressed={loop} disabled={playing} onClick={()=>setLoop(v=>!v)}><Repeat size={20}/></button><button aria-label="Decrease tempo" disabled={playing} onClick={()=>setBpm(String(Math.max(20,tempo()-1)))}><Minus size={18}/></button><input aria-label="Playback BPM" type="number" min={20} max={400} value={bpm} disabled={playing} onChange={e=>setBpm(e.target.value)} onBlur={()=>setBpm(String(tempo()))} style={{width:80}}/><button aria-label="Increase tempo" disabled={playing} onClick={()=>setBpm(String(Math.min(400,tempo()+1)))}><Plus size={18}/></button><details style={{fontSize:12}}><summary style={{cursor:"pointer"}}>Playback options</summary><select aria-label="Playback range" disabled={playing} value={whole?'song':'bar'} onChange={e=>setWhole(e.target.value==='song')}><option value="song">From bar to end</option><option value="bar">Current bar</option></select></details>{error&&<p role="alert">{error}</p>}</div>;
}
