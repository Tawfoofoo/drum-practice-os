import {useEffect,useRef,useState} from 'react';
import {Play,Square,Repeat,Timer,Minus,Plus,SkipBack,Volume2} from 'lucide-react';
import {SamplePlayer,SAMPLE_MAP} from './samplePlayer';
import {LocalSoundLibrary,importSoundLibrary,restoreSoundLibrary} from './localSoundLibrary';
import {meters} from './studioMeter';
import type {MidiPattern} from './midi';
export default function StudioPlayback({pattern,start,span,onBar,onBeginning,onTempoChange}:{onTempoChange?:(bpm:number)=>void;pattern:MidiPattern;start:number;span:number;onBar:(tick:number)=>void;onBeginning:()=>void}){
 const player=useRef<SamplePlayer|null>(null),timer=useRef<number|undefined>(undefined),generation=useRef(0),metro=useRef(false);
 const [playing,setPlaying]=useState(false),[loop,setLoop]=useState(false),[click,setClick]=useState(false),[bpm,setBpm]=useState(String(pattern.bpm)),[error,setError]=useState(''),[loading,setLoading]=useState(false),[status,setStatus]=useState('');
 
 const [soundLibrary,setSoundLibrary]=useState<LocalSoundLibrary|null>(null),[kitId,setKitId]=useState(''),[importBusy,setImportBusy]=useState(false),[previewId,setPreviewId]=useState(''),[previewVelocity,setPreviewVelocity]=useState(85);
 const selectedKit=soundLibrary?.manifest.kits.find(k=>k.id===kitId);
 const inputRef=useRef<HTMLInputElement>(null);
 function savedKit(lib:LocalSoundLibrary){try{const id=localStorage.getItem('drum.sound.activeKit.v3');return id===''?'':lib.manifest.kits.some(k=>k.id===id)?id!:lib.manifest.default_kit;}catch{return lib.manifest.default_kit;}}
 useEffect(()=>{let live=true;void restoreSoundLibrary().then(lib=>{if(live&&lib){setSoundLibrary(lib);setKitId(savedKit(lib));}}).catch(e=>{if(live)setError('Sound Library: '+String(e));});return()=>{live=false;};},[]);
 function selectKit(id:string){stop();void player.current?.dispose().catch(()=>{});player.current=null;setKitId(id);setPreviewId('');setError('');setStatus('');try{localStorage.setItem('drum.sound.activeKit.v3',id);}catch{}}
 async function loadLibrary(file?:File){if(!file)return;stop();setImportBusy(true);setError('');setStatus('');try{const lib=await importSoundLibrary(file);setSoundLibrary(lib);selectKit(lib.manifest.default_kit);setStatus(lib.manifest.kits.length+' kits imported on this device');}catch(e){setError('Sound Library: '+String(e));}finally{setImportBusy(false);}}
 function getPlayer(){return player.current??(player.current=new SamplePlayer(selectedKit?soundLibrary??undefined:undefined,selectedKit));}
 async function audition(){const inst=selectedKit?.instruments.find(i=>i.id===previewId)||selectedKit?.instruments[0];if(!inst)return;stop();const token=generation.current;setLoading(true);setError('');try{const p=getPlayer();await p.resume();await p.prepareInstrument(inst);if(token===generation.current)p.audition(inst,previewVelocity,p.currentTime+.03);}catch(e){if(token===generation.current)setError(String(e));}finally{if(token===generation.current)setLoading(false);}}
 useEffect(()=>{stop();void player.current?.dispose().catch(()=>{});player.current=null;},[soundLibrary,kitId]);
 const tempo=()=>Math.max(20,Math.min(400,Math.round(Number(bpm)||pattern.bpm)));
 function applyTempo(value:number){const next=Math.max(20,Math.min(400,Math.round(value)));setBpm(String(next));if(next!==pattern.bpm)onTempoChange?.(next);}
 function stop(){generation.current++;window.clearInterval(timer.current);player.current?.stop();setPlaying(false);setLoading(false);}
 useEffect(()=>{stop();setBpm(String(pattern.bpm));},[pattern]);
 useEffect(()=>()=>{generation.current++;window.clearInterval(timer.current);void player.current?.dispose();player.current=null;},[]);
 async function testSound(){stop();setError('');setStatus('');const token=generation.current;const p=getPlayer();setLoading(true);try{await p.resume();if(token!==generation.current)return;p.click(p.currentTime+.02,true);await p.prepare([36],false);if(token!==generation.current)return;p.hit(36,115,p.currentTime+.08);setStatus('Audio running · Test click + kick sent');}catch(e){if(token===generation.current)setError(e instanceof Error?e.message:String(e));}finally{if(token===generation.current)setLoading(false);}}
 async function play(){
 stop();setError('');setStatus('');const token=generation.current;const p=getPlayer();setPlaying(true);setLoading(true);
 try{
 const from=start,ms=meters(pattern),last=pattern.notes.reduce((max,n)=>Math.max(max,n.tick+1),from+span);
 const end=last;
 const requested=pattern.notes.filter(n=>n.tick>=from&&n.tick<end).sort((a,b)=>a.tick-b.tick);
 await p.resume();if(token!==generation.current)return;
 const pitches=[...new Set(requested.map(n=>n.pitch))];const unsupported=pitches.filter(n=>!SAMPLE_MAP[n]);const supported=pitches.filter(n=>SAMPLE_MAP[n]);const loaded=await Promise.allSettled(supported.map(n=>p.prepare([n],false)));if(token!==generation.current)return;
 const failed=supported.filter((_,i)=>loaded[i].status==='rejected');const playable=new Set(supported.filter((_,i)=>loaded[i].status==='fulfilled'));const notes=requested.filter(n=>playable.has(n.pitch));
 if(!notes.length&&!metro.current)throw Error(requested.length?'No playable drum samples. Check connection or use Test sound.':'No notes from this bar. Return to the beginning or enable metronome.');
 const fallbacks=p.fallbackPitches(notes.map(n=>n.pitch));const fallbackList=[...new Set(fallbacks)];const warning=[fallbackList.length?'Original sound fallback MIDI: '+fallbackList.join(', '):'',unsupported.length?'Unsupported MIDI: '+unsupported.join(', '):'',failed.length?'Samples failed: '+failed.join(', '):''].filter(Boolean).join(' · ');if(warning)setError(warning+' · Playing available sounds');setLoading(false);setStatus('Audio running · '+notes.length+' notes ready');
 const clicks:{tick:number;accent:boolean}[]=[],bars:number[]=[];
 let t=from,j=0,finish=end;
 while(t<end){while(j+1<ms.length&&ms[j+1].tick<=t)j++;const m=ms[j],len=Math.max(1,Math.round(pattern.ppq*m.numerator*4/m.denominator)),next=Math.min(t+len,ms[j+1]?.tick??Infinity),limit=next;
 const compound=m.denominator===8&&m.numerator>3&&m.numerator%3===0;
 const interval=pattern.ppq*4/m.denominator*(compound?3:1);
 bars.push(t);for(let k=t;k<limit;k+=interval){clicks.push({tick:k,accent:k===t});if(clicks.length>100000)throw Error('Playback range too long');}t=next;finish=limit;
 }
 const unit=60/tempo()/pattern.ppq,length=(finish-from)*unit;
 let base=p.currentTime+.08,ni=0,ci=0,bi=0;
 const schedule=()=>{if(token!==generation.current)return;if(p.audioState!=='running'){stop();setError('Audio interrupted. Tap Play to resume.');return;}try{const now=p.currentTime,horizon=now+.1;
 while(ni<notes.length&&base+(notes[ni].tick-from)*unit<=horizon){const n=notes[ni++];p.hit(n.pitch,n.velocity,base+(n.tick-from)*unit);}
 while(ci<clicks.length&&base+(clicks[ci].tick-from)*unit<=horizon){const c=clicks[ci++];if(metro.current)p.click(base+(c.tick-from)*unit,c.accent);}
 while(bi<bars.length&&base+(bars[bi]-from)*unit<=now)onBar(bars[bi++]);
 if(now>=base+length){if(!loop){window.clearInterval(timer.current);setPlaying(false);return;}base+=length;ni=ci=bi=0;}
 }catch(e){stop();setError(e instanceof Error?e.message:String(e));}};
 timer.current=window.setInterval(schedule,25);schedule();
 }catch(e){if(token===generation.current){stop();setError(String(e));}}
 }
 return <><div className="studio-tools" aria-label="Sound Library"><label>Sound Kit <select aria-label="Sound Kit" disabled={playing||loading||importBusy} value={kitId} onChange={e=>selectKit(e.target.value)}><option value="">Original / Default</option>{soundLibrary?.manifest.kits.map(k=><option key={k.id} value={k.id}>{k.name}</option>)}</select></label><input ref={inputRef} hidden type="file" accept=".zip,application/zip" onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';void loadLibrary(f);}}/><button disabled={playing||loading||importBusy} onClick={()=>inputRef.current?.click()}>{importBusy?'Importing…':'Import Sound Library ZIP'}</button>{selectedKit&&<><select aria-label="Preview instrument" disabled={playing||loading||importBusy} value={previewId||selectedKit.instruments[0]?.id||''} onChange={e=>setPreviewId(e.target.value)}>{selectedKit.instruments.map(i=><option key={i.id} value={i.id}>{i.id.replace(/_/g,' ')}</option>)}</select><select aria-label="Preview dynamic" disabled={playing||loading||importBusy} value={previewVelocity} onChange={e=>setPreviewVelocity(Number(e.target.value))}><option value={30}>Soft</option><option value={85}>Medium</option><option value={115}>Hard</option></select><button disabled={playing||loading||importBusy} onClick={()=>void audition()}>Preview hit</button></>}<small>Local files only · missing sounds use Original kit</small></div><div className="studio-tools"><button aria-label="Go to beginning" title="Go to beginning" onClick={()=>{stop();onBeginning();}}><SkipBack size={20}/></button><button className="primary" aria-label={playing?'Stop':'Play'} disabled={importBusy} onClick={()=>playing?stop():void play()}>{playing?<Square size={20}/>:<Play size={20}/>}</button><button aria-label="Test sound" title="Test sound (click and kick)" disabled={playing||loading||importBusy} onClick={()=>void testSound()}><Volume2 size={18}/></button><button aria-label="Metronome" aria-pressed={click} onClick={()=>{metro.current=!metro.current;setClick(metro.current);if(!metro.current)player.current?.stopClicks();}}><Timer size={20}/></button><button aria-label="Loop" aria-pressed={loop} disabled={playing} onClick={()=>setLoop(v=>!v)}><Repeat size={20}/></button><button aria-label="Decrease tempo" disabled={playing} onClick={()=>applyTempo(tempo()-1)}><Minus size={18}/></button><input aria-label="Playback BPM" type="number" min={20} max={400} value={bpm} disabled={playing} onChange={e=>setBpm(e.target.value)} onBlur={()=>applyTempo(tempo())} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}} style={{width:80}}/><button aria-label="Increase tempo" disabled={playing} onClick={()=>applyTempo(tempo()+1)}><Plus size={18}/></button>{loading&&<p role="status">Loading drum audio…</p>}{status&&!loading&&<p className="studio-meta" role="status">{status}</p>}{error&&<p role="alert">{error}</p>}</div></>;
}
