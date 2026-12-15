import {memo,useCallback,useEffect,useRef,useState,type MutableRefObject} from 'react';
import {Play,Pause,Square,Repeat,Upload,Music2,Trash2,Timer} from 'lucide-react';
import {parseMidi,type MidiPattern,type DrumNote} from './midi';
import {readSession,writeSessions,type Session} from './practiceStorage';
import {SamplePlayer,SAMPLE_MAP} from './samplePlayer';
import DrumScore from './DrumScore';
import StudioPianoRoll from './StudioPianoRoll';
import './drumStudio.css';

type Track={video?:boolean;name:string;url:string;duration:number;trimIn:number;trimOut:number;offset:number;volume:number;mute:boolean};
const empty=():Track=>({name:'',url:'',duration:0,trimIn:0,trimOut:0,offset:0,volume:0.8,mute:false});
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
// iPadOS can identify itself as desktop Safari. Keep local blob media on
// the native audio path instead of attaching it to a Web Audio graph.
const useNativeMedia=()=>typeof navigator!=='undefined'&&(/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1));
function applyMediaLevel(p:SamplePlayer,el:HTMLMediaElement,value:number,native:boolean){
 if(!native){p.setMediaLevel(el,value);return;}
 el.muted=value<=0;
 // Some iOS versions leave media volume under hardware/system control.
 try{el.volume=clamp(value,0,1);}catch{}
}
type SnapMode='off'|'beat'|'bar';
const subdivisionChoices=[1,2,3,4,6,8,12] as const;
type Subdivision=typeof subdivisionChoices[number];
const isSubdivision=(v:unknown):v is Subdivision=>subdivisionChoices.some(n=>n===v);
type VideoSession=Session&{loopFrom?:number;loopTo?:number;snap?:SnapMode;subdivision?:Subdivision};
const Score=memo(DrumScore);
const fmt=(n:number)=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');

function NumberField({label,value,change,min,max,step=.01,disabled}:{label:string;value:number;change:(v:number)=>void;min:number;max:number;step?:number;disabled:boolean}){
 const [draft,setDraft]=useState(String(value));
 useEffect(()=>setDraft(String(value)),[value]);
 const commit=()=>{const n=Number(draft);const next=draft.trim()&&Number.isFinite(n)?clamp(n,min,max):value;change(next);setDraft(String(next));};
 return <label className="practice-field">{label}<input type="number" inputMode={min<0?'text':'decimal'} value={draft} min={min} max={max} step={step} disabled={disabled} onChange={e=>setDraft(e.target.value)} onBlur={commit} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></label>;
}
const practicePitches=[36,38,37,40,42,44,46,50,48,47,43,41,49,57,51,53,52,55];
function PracticeMidiEditor({pattern,change,bar,barCount}:{pattern:MidiPattern;change:(p:MidiPattern)=>void;bar:number;barCount:number}){
 const [ids,setIds]=useState<number[]>([]),[grid,setGrid]=useState(4),[cursor,setCursor]=useState(0);
 const [past,setPast]=useState<MidiPattern[]>([]),[future,setFuture]=useState<MidiPattern[]>([]),[clipboard,setClipboard]=useState<DrumNote[]>([]);
 const step=pattern.ppq/grid;
 const span=Math.max(bar,bar*(barCount+1));
 const beats=pattern.denominator===8&&pattern.numerator>=6&&pattern.numerator%3===0?pattern.numerator/3:pattern.numerator;
 const bars=Array.from({length:barCount+1},(_,i)=>({tick:i*bar,label:'Bar '+(i+1),beats,beatTicks:bar/beats}));
 const notes=pattern.notes;
 const selection=notes.filter((_,i)=>ids.includes(i));
 function commit(next:DrumNote[],select:DrumNote[]=[]){if(next.length>100000)return;const sorted=[...next].sort((a,b)=>a.tick-b.tick);const picked=new Set(select);setPast(old=>[...old.slice(-49),pattern]);setFuture([]);change({...pattern,notes:sorted});setIds(sorted.flatMap((n,i)=>picked.has(n)?[i]:[]));}
 function move(i:number,tick:number,pitch:number,groupPitches?:Record<number,number>){const n=notes[i];if(!n)return;const targets=ids.includes(i)?ids:[i];const chosen=notes.filter((_,j)=>targets.includes(j));const delta=Math.max(-Math.min(...chosen.map(x=>x.tick)),Math.round(tick-n.tick));const moved:DrumNote[]=[];const next=notes.map((x,j)=>{if(!targets.includes(j))return x;const note={...x,tick:x.tick+delta,pitch:groupPitches?.[j]??(j===i?pitch:x.pitch)};moved.push(note);return note;});commit(next,moved);}
 function insert(src:DrumNote[],at:number){if(!src.length)return;const first=Math.min(...src.map(n=>n.tick));const copies=src.map(n=>({...n,tick:Math.max(0,Math.round(at+n.tick-first))}));commit([...notes,...copies],copies);}
 function remove(){if(ids.length)commit(notes.filter((_,i)=>!ids.includes(i)));}
 function duplicate(){if(!selection.length)return;const first=Math.min(...selection.map(n=>n.tick));const last=Math.max(...selection.map(n=>n.tick+Math.max(1,n.duration)));insert(selection,first+Math.max(1,Math.round(Math.ceil((last-first)/step-1e-9)*step)));}
 function quantize(){if(!ids.length)return;const changed:DrumNote[]=[];const next=notes.map((n,i)=>{if(!ids.includes(i))return n;const m={...n,tick:Math.max(0,Math.round(Math.round(n.tick/step)*step))};changed.push(m);return m;});commit(next,changed);}
 return <section className="practice-track" aria-label="MIDI editor"><div className="section-head"><h3>MIDI editor</h3><span>{ids.length} selected</span></div>
 <div className="studio-tools"><label>Grid <select value={grid} onChange={e=>setGrid(Number(e.target.value))}>{[1,1.5,2,3,4,6,8,12].map(g=><option key={g} value={g}>{g===1?'Quarter':g===1.5?'Quarter triplet':g===2?'8th':g===3?'8th triplet':g===4?'16th':g===6?'16th triplet':g===8?'32nd':'32nd triplet'}</option>)}</select></label><button onClick={()=>setIds(notes.map((_,i)=>i))}>Select all</button><button disabled={!ids.length} onClick={()=>setClipboard(selection)}>Copy</button><button disabled={!ids.length} onClick={()=>{setClipboard(selection);remove();}}>Cut</button><button disabled={!clipboard.length} onClick={()=>insert(clipboard,cursor)}>Paste</button><button disabled={!ids.length} onClick={duplicate}>Duplicate</button><button disabled={!ids.length} onClick={remove}>Delete</button><button disabled={!ids.length} onClick={quantize}>Quantize</button></div>
 <StudioPianoRoll items={notes.map((n,i)=>({n,i}))} ppq={pattern.ppq} pitches={practicePitches} start={0} span={span} step={step} selected={-1} group={ids} cursor={cursor} barLines={bars} onSelect={i=>{if(!ids.includes(i))setIds([i]);setCursor(notes[i]?.tick??0);}} onGroup={setIds} onCursor={tick=>{setCursor(tick);setIds([]);}} onMove={move} onAdd={(tick,pitch)=>{const n:DrumNote={tick,duration:Math.max(1,Math.round(step)),pitch,velocity:100};commit([...notes,n],[n]);}} onDelete={i=>commit(notes.filter((_,j)=>i!==j))} onMenu={(group,tick)=>{setIds(group);setCursor(tick);}} undo={past.length?()=>{setFuture(old=>[pattern,...old]);change(past[past.length-1]);setPast(old=>old.slice(0,-1));setIds([]);}:undefined} redo={future.length?()=>{setPast(old=>[...old,pattern]);change(future[0]);setFuture(old=>old.slice(1));setIds([]);}:undefined}/>
 <small className="hint">Select / Move: drag left or right to change timing, up or down to change drum. Pencil Only: finger pans. Tap an empty grid position to set the paste cursor. Changes update this project and its notation.</small></section>;
}

export default function PracticePlayback({pattern,onPatternChange,saveRef,initialEditing=false,readOnly=false}:{readOnly?:boolean;initialEditing?:boolean;pattern:MidiPattern;onPatternChange?:(p:MidiPattern)=>void;saveRef?:MutableRefObject<(()=>Promise<boolean>)|null>}){
 const [ready,setReady]=useState(false),[saving,setSaving]=useState(false),[notice,setNotice]=useState(''),[editing,setEditing]=useState(initialEditing),[selected,setSelected]=useState<number[]>([]);const files=useRef<(Blob|null)[]>([null,null]),tap=useRef<{x:number;y:number;pointer:number}|null>(null);const selectNotes=useCallback((ids:number[])=>setSelected(ids),[]);
 const [tracks,setTracks]=useState<Track[]>([empty(),empty()]);
 const [midiEditing,setMidiEditing]=useState(pattern.notes.length===0&&!!onPatternChange);
 const [loopFrom,setLoopFrom]=useState(1),[loopTo,setLoopTo]=useState(0),[snap,setSnap]=useState<SnapMode>('off');
 const cycleDrag=useRef<{pointer:number;mode:'select'|'left'|'right'|'move';anchor:number;from:number;to:number;origin:number;seconds:number;length:number}|null>(null);
 const [bpm,setBpm]=useState(pattern.bpm),[sourceBpm,setSourceBpm]=useState(pattern.bpm);
 const [bpmDraft,setBpmDraft]=useState(String(pattern.bpm));
 const [removedNotes,setRemovedNotes]=useState<DrumNote[]|null>(null);
 const midiFileRef=useRef<HTMLInputElement>(null);
 useEffect(()=>setBpmDraft(String(bpm)),[bpm]);
 function commitBpm(){const n=Number(bpmDraft);const next=bpmDraft.trim()&&Number.isFinite(n)?clamp(Math.round(n),20,400):bpm;setBpm(next);setBpmDraft(String(next));}
 const [midiOffset,setMidiOffset]=useState(0),[midiMute,setMidiMute]=useState(false),[loop,setLoop]=useState(false),[click,setClick]=useState(false),[follow,setFollow]=useState(true),[inferGrace,setInferGrace]=useState(true);
 const [subdivision,setSubdivision]=useState<Subdivision>(1);
 const loopRef=useRef(false);
 function setCycle(value:boolean){loopRef.current=value;setLoop(value);}
 const [solos,setSolos]=useState<boolean[]>([false,false,false,false]),[midiVolume,setMidiVolume]=useState(1),[clickVolume,setClickVolume]=useState(.7);
 const [playing,setPlaying]=useState(false),[loading,setLoading]=useState(false),[time,setTime]=useState(0),[error,setError]=useState('');
 const player=useRef<SamplePlayer|null>(null),timer=useRef<number|undefined>(undefined),generation=useRef(0),audio=useRef<(HTMLMediaElement|null)[]>([null,null]),urls=useRef<string[]>(['','']),score=useRef<HTMLDivElement>(null),lastRow=useRef(-1),seek=useRef(0);
 useEffect(()=>{let alive=true;void readSession(pattern.id).then(s=>{if(!alive||!s)return;files.current=s.tracks.map(t=>t.blob);setTracks(s.tracks.map(({blob,...t},i)=>{const url=blob?URL.createObjectURL(blob):'';urls.current[i]=url;return {...t,url,video:!!blob&&(blob.type.startsWith('video/')||/\.(mp4|mov|m4v|webm)$/i.test(t.name))};}));setBpm(s.bpm);setSourceBpm(s.sourceBpm);setMidiOffset(s.midiOffset);setMidiMute(s.midiMute);setCycle(!!s.loop);const range=s as VideoSession;setSubdivision(isSubdivision(range.subdivision)?range.subdivision:1);setSnap(range.snap==='bar'||range.snap==='beat'?range.snap:'off');setLoopFrom(Number.isInteger(range.loopFrom)&&range.loopFrom!>0?range.loopFrom!:1);setLoopTo(Number.isInteger(range.loopTo)&&range.loopTo!>=0?range.loopTo!:0);setClick(s.click);setFollow(s.follow);setInferGrace(s.inferGrace);setSolos(s.solos);setMidiVolume(s.midiVolume);setClickVolume(s.clickVolume);setNotice('Saved practice restored');}).catch(e=>{if(alive)setError('Restore failed: '+String(e));}).finally(()=>{if(alive)setReady(true);});return()=>{alive=false;};},[pattern.id]);
 async function savePractice(){if(readOnly||!ready||playing||loading||saving)return false;setSaving(true);try{const record:VideoSession={id:pattern.id,version:1,loopFrom,loopTo,snap,subdivision,tracks:tracks.map(({url,...t},i)=>({...t,blob:files.current[i]})),bpm,sourceBpm,midiOffset,midiMute,loop,click,follow,inferGrace,solos,midiVolume,clickVolume};await writeSessions([record]);setNotice('Practice saved · media, loop, alignment and mixer');return true;}catch(e){setError('Practice save failed: '+String(e));return false;}finally{setSaving(false);}}
 useEffect(()=>{if(!saveRef)return;saveRef.current=savePractice;return()=>{saveRef.current=null;};});
 function mark(v:NonNullable<DrumNote['sticking']>|'accent'|'marcato'|'clear'){if(!onPatternChange||!selected.length||playing||loading||saving)return;const all=selected.every(i=>v==='accent'||v==='marcato'?pattern.notes[i]?.articulation?.includes(v):pattern.notes[i]?.sticking===v);onPatternChange({...pattern,notes:pattern.notes.map((n,i)=>{if(!selected.includes(i))return n;if(v==='clear')return {...n,sticking:undefined,articulation:n.articulation?.filter(a=>a!=='accent'&&a!=='marcato')};if(v==='accent'||v==='marcato'){const other=(n.articulation??[]).filter(a=>a!=='accent'&&a!=='marcato');return {...n,articulation:all?other:[...other,v]};}return {...n,sticking:all?undefined:v};})});}
 const levels=[...tracks.map(t=>t.mute?0:t.volume),midiMute?0:midiVolume,click?clickVolume:0].map((v,i)=>solos.some(Boolean)&&!solos[i]?0:v);
 const nativeMedia=useNativeMedia();
 const mixRef=useRef(levels),priming=useRef(false),drag=useRef<{pointer:number;x:number;start:number;scale:number}|null>(null);
 useEffect(()=>{mixRef.current=levels;const p=player.current;if(!p)return;try{p.setMidiLevel(levels[2]);p.setClickLevel(levels[3]);tracks.forEach((t,i)=>{const el=audio.current[i];if(t.url&&el)applyMediaLevel(p,el,priming.current&&!nativeMedia?0:levels[i],nativeMedia);});}catch(e){setError(String(e));}},[tracks,midiMute,midiVolume,click,clickVolume,solos,nativeMedia]);
 function toggleSolo(i:number){if(i===3&&!solos[3])setClick(true);setSolos(old=>old.map((v,j)=>j===i?!v:v));}
 const rate=clamp(bpm,20,400)/clamp(sourceBpm,20,400);
 const unit=60/clamp(sourceBpm,20,400)/pattern.ppq;
 const bar=pattern.ppq*pattern.numerator*4/pattern.denominator;
 const compound=pattern.denominator===8&&pattern.numerator>3&&pattern.numerator%3===0;
 const meterOptions=['2/4','3/4','4/4','5/4','6/8','7/8','9/8','12/8'];
 const meterValue=pattern.numerator+'/'+pattern.denominator;
 const mixedMeter=!!pattern.meterChanges?.some(m=>m.tick>0);
 function changeMeter(value:string){if(!onPatternChange||mixedMeter||!meterOptions.includes(value)||value===meterValue)return;const [numerator,denominator]=value.split('/').map(Number);onPatternChange({...pattern,numerator,denominator,meterChanges:[{tick:0,numerator,denominator}]});}
 const subdivisionLabel=(n:Subdivision)=>n===1?'Beat':compound?({2:'Duplet',3:'1/8',4:'4 / beat',6:'1/16',8:'8 / beat',12:'1/32'} as Record<number,string>)[n]:pattern.denominator===4?({2:'1/8',3:'1/8T',4:'1/16',6:'1/16T',8:'1/32',12:'1/32T'} as Record<number,string>)[n]:n+' / beat';
 const minimumBars=Math.max(1,(pattern as MidiPattern&{studioBarCount?:number}).studioBarCount??1);
 const midiLength=Math.max(bar*minimumBars,Math.ceil(pattern.notes.reduce((m,n)=>Math.max(m,n.tick+1),0)/bar)*bar)*unit;
 const total=Math.max(.1,midiLength+midiOffset,...tracks.map(t=>t.url?t.offset+Math.max(0,t.duration-t.trimIn-t.trimOut):0));
 const barCount=Math.max(1,Math.round(midiLength/(bar*unit)));
 const firstBar=clamp(loopFrom,1,barCount),lastBar=clamp(loopTo||barCount,firstBar,barCount);
 const rangeStart=loopTo>0?Math.max(0,midiOffset+(firstBar-1)*bar*unit):0;
 const rangeEnd=loopTo>0?Math.min(total,midiOffset+lastBar*bar*unit):total;
 const loopStart=rangeEnd>rangeStart?rangeStart:0,loopEnd=rangeEnd>rangeStart?rangeEnd:total;
 function patch(i:number,value:Partial<Track>){setTracks(old=>old.map((t,j)=>j===i?{...t,...value}:t));}
 function load(i:number,file?:File){if(!file)return;const video=file.type.startsWith('video/')||/\.(mp4|mov|m4v|webm)$/i.test(file.name);if(video&&tracks.some((t,j)=>j!==i&&t.video&&t.url)){setError('Only one video is supported per project.');return;}if(video&&file.size>100_000_000){setError('Video exceeds 100 MB. Please compress to MP4 720p before importing.');return;}const url=URL.createObjectURL(file);if(urls.current[i])URL.revokeObjectURL(urls.current[i]);urls.current[i]=url;files.current[i]=file;setTracks(old=>old.map((t,j)=>i===j?{...empty(),name:file.name,url,video}:t));setError('');}
 function remove(i:number){setSolos(old=>old.map((v,j)=>i===j?false:v));if(urls.current[i])URL.revokeObjectURL(urls.current[i]);urls.current[i]='';files.current[i]=null;setTracks(old=>old.map((t,j)=>i===j?empty():t));}
 function draw(t:number,scroll:boolean){
  const svg=score.current?.querySelector('svg');if(!svg)return;
  const tick=(t-midiOffset)/unit;
  let line=svg.querySelector<SVGRectElement>('[data-practice-cursor]');
  if(tick<0||tick>=midiLength/unit){line?.remove();return;}
  const area=Array.from(svg.querySelectorAll<SVGRectElement>('[data-paste-bar]')).find(n=>tick>=Number(n.dataset.pasteBar)&&tick<Number(n.dataset.pasteBar)+Number(n.dataset.pasteSpan));
  if(!area){line?.remove();return;}
  const x=Number(area.getAttribute('x')),y=Number(area.getAttribute('y')),w=Number(area.getAttribute('width')),h=Number(area.getAttribute('height'));
  const start=Number(area.dataset.pasteBar),span=Number(area.dataset.pasteSpan);
  const top=Math.max(y+3,y+h*Number(area.dataset.staffTop??.36)-34),bottom=Math.min(y+h-3,y+h*Number(area.dataset.staffBottom??.58)+42);
  const anchors:[[number,number],...[number,number][]]=[[start,x+8]];
  try{for(const a of JSON.parse(area.getAttribute('data-practice-anchors')||'[]') as [number,number][]){if(a[0]>=start&&a[0]<start+span)anchors.push(a);}}catch{}
  anchors.push([start+span,x+w-5]);anchors.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const unique=anchors.filter((a,i)=>i===anchors.length-1||a[0]!==anchors[i+1][0]);let j=0;while(j+1<unique.length-1&&unique[j+1][0]<=tick)j++;
  const a=unique[j],b=unique[j+1],px=a[1]+(b[1]-a[1])*clamp((tick-a[0])/Math.max(1,b[0]-a[0]),0,1);
  if(!line){line=document.createElementNS('http://www.w3.org/2000/svg','rect');line.setAttribute('data-practice-cursor','1');line.setAttribute('data-editor-only','1');line.setAttribute('fill','#E87924');line.setAttribute('opacity','.23');line.setAttribute('pointer-events','none');line.setAttribute('rx','3');svg.appendChild(line);}
  line.setAttribute('x',String(px-6));line.setAttribute('y',String(top));line.setAttribute('width','13');line.setAttribute('height',String(bottom-top));
  if(scroll&&follow&&lastRow.current!==y){lastRow.current=y;const r=line.getBoundingClientRect();if(r.top<90||r.bottom>window.innerHeight-120)line.scrollIntoView({block:'center',behavior:'auto'});}
 }
 function stop(reset=false){generation.current++;priming.current=false;window.clearInterval(timer.current);player.current?.stop();audio.current.forEach(a=>a?.pause());setPlaying(false);setLoading(false);if(reset){seek.current=0;setTime(0);draw(0,false);lastRow.current=-1;}}
 useEffect(()=>()=>{generation.current++;window.clearInterval(timer.current);audio.current.forEach(a=>a?.pause());urls.current.forEach(u=>u&&URL.revokeObjectURL(u));void player.current?.dispose();},[]);
 function jump(value:number){seek.current=clamp(value,0,total);setTime(seek.current);draw(seek.current,false);tracks.forEach((t,i)=>{const el=audio.current[i];if(el&&t.url&&t.duration)try{el.currentTime=clamp(seek.current-t.offset+t.trimIn,0,t.duration);}catch{}});}
 async function play(){
  stop();setMidiEditing(false);setEditing(false);setSelected([]);setError('');setLoading(true);const token=generation.current;
  const p=player.current??(player.current=new SamplePlayer());
  try{
   const level=mixRef.current;p.setMidiLevel(level[2]);p.setClickLevel(level[3]);
   // Request media playback directly within the Play gesture, silently prime each element,
   // then use the shared transport clock. This reduces iOS autoplay permission failures.
   priming.current=true;
   const resume=p.resume();
   const initialStart=loopRef.current?loopStart:0,initialEnd=loopRef.current?loopEnd:total;
   const startAt=seek.current<initialStart||seek.current>=initialEnd-.02?initialStart:seek.current;
   const primed=tracks.map(async(t,i)=>{
    const el=audio.current[i];if(!t.url||!el)return;
    applyMediaLevel(p,el,nativeMedia?level[i]:0,nativeMedia);
    el.playbackRate=rate;el.preservesPitch=true;
    const position=clamp(startAt-t.offset+t.trimIn,t.trimIn,Math.max(t.trimIn,t.duration-t.trimOut));
    if(Math.abs(el.currentTime-position)>.06)el.currentTime=position;
    await el.play();if(token===generation.current)el.pause();
   });
   const pitches=[...new Set(pattern.notes.map(n=>n.pitch).filter(n=>SAMPLE_MAP[n]))];
   const prepared=p.prepare(pitches,false);
   await Promise.all([resume,...primed,prepared]);
   if(token!==generation.current)return;
   priming.current=false;tracks.forEach((t,i)=>{const el=audio.current[i];if(t.url&&el)applyMediaLevel(p,el,mixRef.current[i],nativeMedia);});
   const events=pattern.notes.filter(n=>SAMPLE_MAP[n.pitch]).map(n=>({n,t:n.tick*unit+midiOffset})).sort((a,b)=>a.t-b.t);
   const beatStep=unit*pattern.ppq*4/pattern.denominator*(pattern.denominator===8&&pattern.numerator>3&&pattern.numerator%3===0?3:1);
   const clickStep=beatStep/subdivision;
   const clicksPerBar=Math.max(1,Math.round(bar*unit/clickStep));
   let origin=startAt,base=p.currentTime+.10,index=0,clickIndex=0,lastUi=-Infinity;
   const resetIndices=()=>{index=events.findIndex(e=>e.t>=origin);if(index<0)index=events.length;clickIndex=Math.max(0,Math.ceil((origin-midiOffset)/clickStep));lastRow.current=-1;};
   resetIndices();
   // Native media rate adjustment preserves pitch on supported browsers; all lanes use one transport clock.
   const pending=[false,false],active=[false,false],lastCorrection=[-Infinity,-Infinity];
   function sync(t:number,now:number){tracks.forEach((track,i)=>{
    const el=audio.current[i];if(!el||!track.url||!track.duration)return;
    const target=t-track.offset+track.trimIn,limit=track.duration-track.trimOut;
    if(target<track.trimIn||target>=limit){if(!el.paused)el.pause();active[i]=false;return;}
    // Do not restart a seek while the decoder is still seeking.
    if(el.seeking)return;
    const entering=!active[i];
    if(entering||(now-lastCorrection[i]>=.8&&el.readyState>=2&&Math.abs(el.currentTime-target)>.40)){
     if(Math.abs(el.currentTime-target)>(entering ? .08 : .40))el.currentTime=clamp(target,0,limit);
     lastCorrection[i]=now;active[i]=true;
    }
    if(el.paused&&!pending[i]){pending[i]=true;void el.play().catch(()=>{if(token===generation.current){stop();setError('Media could not start. Tap Play again and check Safari audio permission.');}}).finally(()=>{pending[i]=false;});}
   });}
   const schedule=()=>{
    if(token!==generation.current)return;
    if(p.audioState!=='running'){stop();setError('Audio interrupted. Tap Play again.');return;}
    const now=p.currentTime,t=origin+(now-base)*rate,cycling=loopRef.current,end=cycling?loopEnd:total,horizon=Math.min(t+.08*rate,end-0.000001);
    if(now>=base&&(t>=end||(cycling&&t<loopStart))){if(!cycling){stop(true);return;}p.stop();audio.current.forEach(a=>a?.pause());origin=loopStart;base=now+.03;active.fill(false);lastCorrection.fill(-Infinity);resetIndices();seek.current=origin;setTime(origin);draw(origin,true);lastUi=now;return;}
    while(index<events.length&&events[index].t<=horizon){const e=events[index++];if(e.t>=t-.04*rate&&e.t<end)p.hit(e.n.pitch,e.n.velocity,base+(e.t-origin)/rate);}
    while(midiOffset+clickIndex*clickStep<=horizon&&midiOffset+clickIndex*clickStep<end){const at=midiOffset+clickIndex*clickStep;if(at>=t-.04*rate)p.click(base+(at-origin)/rate,clickIndex%clicksPerBar===0);clickIndex++;}
    
    if(t>=origin){seek.current=t;sync(t,now);if(now-lastUi>=.067){lastUi=now;setTime(t);draw(t,true);}}
   };
   setPlaying(true);setLoading(false);timer.current=window.setInterval(schedule,25);schedule();
  }catch(e){if(token===generation.current){stop();setError(e instanceof Error?e.message:String(e));}}
 }
 const busy=playing||loading||!ready||saving;
 function removeMidi(){
  if(readOnly||busy||!onPatternChange||!pattern.notes.length)return;
  if(!window.confirm('Remove MIDI notes from this project? Audio, video and the project stay. Linked course lessons use this same project and will also show the updated notation.'))return;
  setRemovedNotes(pattern.notes);setSelected([]);setMidiEditing(false);setEditing(false);
  const next:MidiPattern&{studioBarCount:number}={...pattern,notes:[],studioBarCount:barCount};
  onPatternChange(next);setNotice('MIDI removed · audio and video retained');
 }
 async function importProjectMidi(file?:File){
  if(!file||readOnly||busy||!onPatternChange)return;
  if(pattern.notes.length&&!window.confirm('Replace MIDI notes in this project? Audio, video and project timing stay. Linked course lessons use this same project.'))return;
  setLoading(true);setError('');
  try{
   if(file.size>5_000_000)throw new Error('MIDI file must not exceed 5 MB.');
   const imported=parseMidi(await file.arrayBuffer(),file.name);
   if(!imported.notes.length)throw new Error('No MIDI notes found.');
   const scale=pattern.ppq/imported.ppq;
   const notes=imported.notes.map(n=>({...n,tick:Math.round(n.tick*scale),duration:Math.max(1,Math.round(n.duration*scale))}));
   onPatternChange({...pattern,notes});setRemovedNotes(null);setSelected([]);setEditing(false);setMidiEditing(false);
   const timingDiffers=Math.abs(imported.bpm-sourceBpm)>.01||imported.numerator!==pattern.numerator||imported.denominator!==pattern.denominator||!!imported.meterChanges?.some(m=>m.tick>0);
   setNotice('MIDI imported: '+file.name+' · project media and timing retained'+(timingDiffers?' · check Source BPM and time signature against the reference':''));
  }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setLoading(false);}
 }
 function undoRemoveMidi(){
  if(readOnly||busy||!onPatternChange||!removedNotes||pattern.notes.length)return;
  onPatternChange({...pattern,notes:removedNotes});setRemovedNotes(null);setNotice('MIDI restored');
 }
 const cycleButton=()=> <button type="button" className="secondary" aria-label="Loop" aria-pressed={loop} disabled={!ready||saving} title={loop?'Turn cycle off':'Turn cycle on'} onClick={()=>setCycle(!loopRef.current)} style={loop?{background:'#F6CD48',color:'#27230F',borderColor:'#F6CD48'}:undefined}><Repeat size={20}/></button>;
 const field=(label:string,value:number,change:(v:number)=>void,min:number,max:number,step=.01)=><NumberField label={label} value={value} change={change} min={min} max={max} step={step} disabled={busy}/>;
 const controls=(i:number,muted:boolean,mute:()=>void,volume:number,change:(v:number)=>void,label:string)=><div className="practice-mix-strip">{i!==3&&<button type="button" className="secondary mix-mute" aria-label={'Mute '+label} title={'Mute '+label} aria-pressed={muted} onClick={mute}>M</button>}<button type="button" className="secondary mix-solo" aria-label={'Solo '+label} title={'Solo '+label} aria-pressed={solos[i]} onClick={()=>toggleSolo(i)}>S</button><label className="practice-mix-volume"><span>{Math.round(volume*100)}%</span><input aria-label={label+' volume'} type="range" min="0" max="1" step=".01" value={volume} onChange={e=>change(Number(e.target.value))}/></label><span className="practice-mix-state">{levels[i]===0?'Silent':'On'}</span></div>;
 const barSeconds=bar*unit,beatSeconds=unit*pattern.ppq*4/pattern.denominator*(pattern.denominator===8&&pattern.numerator>3&&pattern.numerator%3===0?3:1);
 const percent=(t:number)=>clamp(t/total*100,0,100);
 const visibleBars=Array.from({length:Math.min(barCount+1,10001)},(_,i)=>({n:i+1,t:midiOffset+i*barSeconds})).filter(x=>x.t>=0&&x.t<=total);
 const labelEvery=Math.max(1,Math.ceil(total/barSeconds/16));
 const beatCount=Math.ceil(total/beatSeconds),firstBeat=Math.ceil(-midiOffset/beatSeconds);
 const beatLines=beatCount<=250?Array.from({length:beatCount+1},(_,i)=>midiOffset+(firstBeat+i)*beatSeconds).filter(t=>t>=0&&t<=total):[];
 const cycleLeft=percent(midiOffset+(firstBar-1)*barSeconds),cycleRight=percent(midiOffset+lastBar*barSeconds);
 const gridBackground={backgroundColor:'#292e36',backgroundImage:'none'};
 function snapOffset(value:number,anchor=0){const q=snap==='bar'?barSeconds:snap==='beat'?beatSeconds:0;return q?anchor+Math.round((value-anchor)/q)*q:Math.round(value*100)/100;}
 const ruler=<div style={{margin:'8px 0 12px',userSelect:'none'}}>
 <div className="practice-track-head"><strong>Timeline <small>· Bar / Cycle</small></strong><label>Snap <select aria-label="Timeline snap" disabled={busy} value={snap} onChange={e=>setSnap(e.target.value as SnapMode)}><option value="off">Off</option><option value="beat">Beat</option><option value="bar">Bar</option></select></label></div>
 <div aria-label="Drag to choose loop bars" style={{position:'relative',height:38,background:'#292e36',borderRadius:4,touchAction:'none',overflow:'hidden',cursor:busy?'default':'crosshair'}} onPointerDown={e=>{
 if(busy||e.button!==0)return;const rect=e.currentTarget.getBoundingClientRect();const at=clamp(Math.floor(((e.clientX-rect.left)/Math.max(1,rect.width)*total-midiOffset)/barSeconds)+1,1,barCount);
 const target=e.target instanceof HTMLElement?e.target.dataset.cycle:undefined;const mode=target==='left'||target==='right'||target==='move'?target:'select';
 cycleDrag.current={pointer:e.pointerId,mode,anchor:at,from:firstBar,to:lastBar,origin:rect.left,seconds:total/Math.max(1,rect.width),length:barCount};e.currentTarget.setPointerCapture(e.pointerId);
 if(mode==='select'){setLoopFrom(at);setLoopTo(at);}setCycle(true);
 }} onPointerMove={e=>{const d=cycleDrag.current;if(!d||d.pointer!==e.pointerId||busy)return;const at=clamp(Math.floor(((e.clientX-d.origin)*d.seconds-midiOffset)/barSeconds)+1,1,d.length);
 if(d.mode==='select'){setLoopFrom(Math.min(d.anchor,at));setLoopTo(Math.max(d.anchor,at));}
 else if(d.mode==='left'){setLoopFrom(Math.min(at,d.to));setLoopTo(d.to);}
 else if(d.mode==='right'){setLoopFrom(d.from);setLoopTo(Math.max(at,d.from));}
 else{const delta=clamp(at-d.anchor,1-d.from,d.length-d.to);setLoopFrom(d.from+delta);setLoopTo(d.to+delta);}
 }} onPointerUp={()=>{cycleDrag.current=null;}} onPointerCancel={()=>{cycleDrag.current=null;}} onLostPointerCapture={()=>{cycleDrag.current=null;}}>
 {visibleBars.map(({n,t})=><div key={n} style={{position:'absolute',left:percent(t)+'%',top:0,bottom:0,borderLeft:'1px solid #66707c',pointerEvents:'none'}}>{(n-1)%labelEvery===0&&<span style={{position:'absolute',left:3,top:2,fontSize:11,color:'#eee'}}>{n}</span>}</div>)}
 {loopTo>0&&cycleRight>cycleLeft&&<div data-cycle="move" style={{position:'absolute',left:cycleLeft+'%',width:(cycleRight-cycleLeft)+'%',top:19,bottom:2,background:loop?'#F6CD48':'#69717B',borderRadius:3,cursor:'grab',color:'#27230F',textAlign:'center',fontSize:11,fontWeight:700,overflow:'hidden'}}><span style={{pointerEvents:'none'}}>{firstBar}–{lastBar}</span><span data-cycle="left" style={{position:'absolute',left:0,top:0,bottom:0,width:'min(14px,25%)',background:'#B69220',cursor:'ew-resize'}}/><span data-cycle="right" style={{position:'absolute',right:0,top:0,bottom:0,width:'min(14px,25%)',background:'#B69220',cursor:'ew-resize'}}/></div>}
 <i style={{position:'absolute',left:percent(time)+'%',top:0,bottom:0,width:1,background:'#fff',pointerEvents:'none'}}/>
 </div><small className="hint">Drag to select cycle bars; drag the region or its edges to adjust. Loop Off keeps the range and plays through.</small></div>;
 const lane=(start:number,length:number,color:string,change:(n:number)=>void,anchor=midiOffset)=><div className="practice-lane" style={gridBackground} title="Drag to move track; use Move field for precise alignment" aria-hidden="true" onPointerDown={e=>{if(readOnly||busy||!(e.target instanceof HTMLElement)||e.target.tagName!=='SPAN')return;drag.current={pointer:e.pointerId,x:e.clientX,start,scale:total/Math.max(1,e.currentTarget.clientWidth)};e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{const d=drag.current;if(d&&d.pointer===e.pointerId&&!busy)change(clamp(snapOffset(d.start+(e.clientX-d.x)*d.scale,anchor),-3600,3600));}} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}} onLostPointerCapture={()=>{drag.current=null;}}>{beatLines.map((t,i)=><div key={'beat'+i} style={{position:'absolute',left:percent(t)+'%',top:0,bottom:0,borderLeft:'1px solid #424b56',pointerEvents:'none'}}/>)}<span style={{left:clamp(start/total*100,0,100)+'%',width:clamp((Math.min(total,start+length)-Math.max(0,start))/total*100,0,100)+'%',background:color,cursor:readOnly||busy?'default':'grab'}}/>{visibleBars.map(({n,t})=><div key={n} style={{position:'absolute',left:percent(t)+'%',top:0,bottom:0,borderLeft:'1px solid #A0A7AE',opacity:.7,pointerEvents:'none'}}/>)}<i style={{left:clamp(time/total*100,0,100)+'%',width:1}}/></div>;
 return <>
  <div className="panel practice-player practice-mixer">
   <div className="section-head"><h3><Music2 size={18}/> Practice playback</h3><span>{fmt(time/rate)} / {fmt(total/rate)}</span></div>
   <div className="practice-transport" aria-label="Playback controls" style={{justifyContent:'flex-start',gap:6,margin:'4px 0 10px'}}>
    <button type="button" className="secondary" aria-label="Stop and return to beginning" title="Stop and return to beginning" disabled={!ready||saving} onClick={()=>stop(true)}><Square size={20}/></button>
    <button type="button" className="primary" aria-label={loading?'Loading audio':playing?'Pause':'Play'} title={playing?'Pause':'Play'} disabled={!ready||saving||loading||(!playing&&tracks.some(t=>!!t.url&&!t.duration))} onClick={()=>playing?stop():void play()}>{playing?<Pause size={20}/>:<Play size={20}/>}</button>
    {cycleButton()}
    <button type="button" className="secondary" aria-label="Metronome" title="Metronome" aria-pressed={click} disabled={!ready||saving} onClick={()=>setClick(v=>!v)}><Timer size={20}/></button>
    <label style={{display:'inline-flex',alignItems:'center',gap:5,margin:0,fontSize:12,fontVariantNumeric:'tabular-nums'}}>BPM <input aria-label="Practice BPM" type="text" inputMode="numeric" pattern="[0-9]*" enterKeyHint="done" disabled={busy} value={bpmDraft} onFocus={e=>e.currentTarget.select()} onChange={e=>setBpmDraft(e.target.value.replace(/[^0-9]/g,''))} onBlur={commitBpm} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}}} style={{width:76,textAlign:'center',fontWeight:650,margin:0}}/></label>
    {!readOnly&&<select aria-label="Time signature" title={mixedMeter?'Imported meter changes preserved':'Time signature'} value={meterValue} disabled={busy||!onPatternChange||mixedMeter} onChange={e=>changeMeter(e.target.value)} style={{width:'auto',minHeight:44,margin:0}}>{!meterOptions.includes(meterValue)&&<option value={meterValue}>{meterValue}</option>}{meterOptions.map(m=><option key={m} value={m}>{m}</option>)}</select>}
    <select aria-label="Metronome subdivision" title="Metronome subdivision" value={subdivision} disabled={busy} onChange={e=>{const n=Number(e.target.value);if(isSubdivision(n))setSubdivision(n);}} style={{width:'auto',minHeight:44,margin:0}}>{subdivisionChoices.map(n=><option key={n} value={n}>{subdivisionLabel(n)}</option>)}</select>
    <button type="button" className="secondary" aria-pressed={follow} disabled={busy} title="Follow score during playback" onClick={()=>setFollow(v=>!v)}>Follow</button>
   </div>
   {loading&&<small role="status">Loading audio…</small>}
   {ruler}
    <input aria-label="Seek playback" type="range" min="0" max={total} step=".01" value={Math.min(time,total)} disabled={busy} onChange={e=>jump(Number(e.target.value))}/>
   <details className="practice-details" style={{margin:'0 0 12px'}}><summary>Playback settings</summary>
    <div className="practice-transport" style={{justifyContent:'flex-start'}}><small>Tempo · {Math.round(rate*100)}%</small><button className="secondary" disabled={busy} onClick={()=>setBpm(v=>clamp(v-5,20,400))}>−5</button><button className="secondary" disabled={busy} onClick={()=>setBpm(v=>clamp(v+5,20,400))}>+5</button><button className="secondary" disabled={busy} onClick={()=>setBpm(sourceBpm)}>Original</button></div>
    <div className="practice-track-controls"><label>Loop range <select disabled={busy} value={loopTo===0?'all':'bars'} onChange={e=>{if(e.target.value==='all')setLoopTo(0);else{setLoopFrom(1);setLoopTo(Math.min(4,barCount));setCycle(true);}}}><option value="all">Whole project</option><option value="bars">Selected bars</option></select></label>{loopTo>0&&<><label>From bar <input type="number" min={1} max={lastBar} value={firstBar} disabled={busy} onChange={e=>setLoopFrom(clamp(Math.round(Number(e.target.value)||1),1,lastBar))}/></label><label>To bar <input type="number" min={firstBar} max={barCount} value={lastBar} disabled={busy} onChange={e=>setLoopTo(clamp(Math.round(Number(e.target.value)||firstBar),firstBar,barCount))}/></label></>}</div>
   </details>
   {tracks.map((t,i)=><div className="practice-track" key={i} hidden={readOnly&&!t.url}>
    <div className="practice-track-head"><strong>{t.video?'Video':`Audio ${i+1}`} <small>{t.video?'· Reference':i===0?'· Drums':'· Backing / full mix'}</small></strong>{!readOnly&&<label className="practice-upload"><Upload size={16}/> {t.url?'Replace':'Import'}<input type="file" accept="audio/*,video/*,.wav,.mp3,.m4a,.aac,.flac,.mp4,.mov,.m4v,.webm" disabled={busy} onChange={e=>{load(i,e.target.files?.[0]);e.target.value='';}}/></label>}{!readOnly&&t.url&&<button className="secondary" aria-label={'Remove audio '+(i+1)} disabled={busy} onClick={()=>remove(i)}><Trash2 size={16}/></button>}</div>
    {t.url?<><div className="practice-filename">{t.name} · {fmt(t.duration)}</div>{lane(t.offset,t.duration-t.trimIn-t.trimOut,i===0?'#FFAA66':'#D0B9EA',v=>patch(i,{offset:v}))}{!readOnly&&<details className="practice-details"><summary>Alignment / trim</summary><div className="practice-track-controls">{field('Move (s)',t.offset,v=>patch(i,{offset:v}),-3600,3600)}{field('Trim start (s)',t.trimIn,v=>patch(i,{trimIn:v}),0,Math.max(0,t.duration-t.trimOut-.01))}{field('Trim end (s)',t.trimOut,v=>patch(i,{trimOut:v}),0,Math.max(0,t.duration-t.trimIn-.01))}</div></details>}{controls(i,t.mute,()=>patch(i,{mute:!t.mute}),t.volume,v=>patch(i,{volume:v}),"Audio "+(i+1))}</>:<p className="hint">Import audio or one reference video (MP4 H.264 recommended, up to 100 MB).</p>}
   </div>)}
   <div className="practice-track"><div className="practice-track-head"><strong>MIDI <small>· Drum notation</small></strong>{!readOnly&&onPatternChange&&<div style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:6}}><input ref={midiFileRef} type="file" accept=".mid,.midi,audio/midi,audio/x-midi" style={{display:'none'}} disabled={busy} onChange={e=>{const f=e.target.files?.[0];e.target.value='';void importProjectMidi(f);}}/><button type="button" className="secondary" disabled={busy} onClick={()=>midiFileRef.current?.click()}><Upload size={16}/>{pattern.notes.length?'Replace MIDI':'Import MIDI'}</button><button type="button" className="secondary" disabled={busy} aria-pressed={midiEditing} onClick={()=>{setMidiEditing(v=>!v);setEditing(false);setSelected([]);}}>{midiEditing?'Close MIDI editor':'Edit MIDI'}</button>{pattern.notes.length>0?<button type="button" className="secondary" aria-label="Remove MIDI" title="Remove MIDI notes only" disabled={busy} onClick={removeMidi}><Trash2 size={16}/></button>:removedNotes&&<button type="button" className="secondary" disabled={busy} onClick={undoRemoveMidi}>Undo remove</button>}</div>}</div>{pattern.notes.length?lane(midiOffset,midiLength,'#B6E4CC',setMidiOffset,0):<p className="hint">No MIDI notes · import a file or use Edit MIDI to create notes.</p>}{!readOnly&&<details className="practice-details"><summary>MIDI alignment</summary><div className="practice-track-controls">{field('Move MIDI (s)',midiOffset,setMidiOffset,-3600,3600)}{field('Source BPM',sourceBpm,setSourceBpm,20,400,1)}<small>Drag a colored track or enter an offset. Positive = later; trim and offset use original-tempo seconds.</small></div></details>}{controls(2,midiMute,()=>setMidiMute(v=>!v),midiVolume,setMidiVolume,'MIDI')}</div>
   <div className="practice-track"><div className="practice-track-head"><strong>Metronome <small>· Click</small></strong></div>{controls(3,!click,()=>setClick(v=>!v),clickVolume,setClickVolume,'Metronome')}</div>



   {nativeMedia&&tracks.some(t=>t.url)&&<small className="hint">iPad / iPhone: native media audio · use device volume if the track volume slider is limited.</small>}
    {!readOnly&&notice&&<small role="status" className="hint">{notice}</small>}
   {error&&<p role="alert">{error}</p>}
  </div>
  {midiEditing&&!busy&&onPatternChange&&<PracticeMidiEditor pattern={pattern} change={next=>{setSelected([]);onPatternChange(next);}} bar={bar} barCount={barCount}/>}
  {!readOnly&&<div className="practice-transport"><button className="secondary" aria-pressed={inferGrace} disabled={busy} onClick={()=>setInferGrace(v=>!v)}>Auto Grace: {inferGrace?'On':'Off'}</button>{onPatternChange&&<button className="secondary" disabled={busy} aria-pressed={editing} onClick={()=>{setEditing(v=>!v);setMidiEditing(false);setSelected([]);}}>Edit sticking / accent</button>}{!saveRef&&<button className="primary" disabled={busy} onClick={()=>void savePractice()}>{saving?"Saving…":"Save Practice"}</button>}</div>}{editing&&<div className="practice-transport" style={{position:"sticky",top:0,zIndex:4,background:"#252b34",padding:8,flexWrap:"wrap"}}>{(["R","L","K","R/l","L/r","accent","marcato","clear"] as const).map(v=><button key={v} className="secondary" disabled={busy||!selected.length} aria-label={v==="R/l"?"Right lead, left grace":v==="L/r"?"Left lead, right grace":v} title={v==="R/l"?"Right main hand / left grace hand":v==="L/r"?"Left main hand / right grace hand":v} onClick={()=>mark(v)}>{v==="accent"?">":v==="marcato"?"^":v==="clear"?"Clear":v}</button>)}<small>{selected.length?"Selected "+selected.length+" note(s)":"Tap a note with finger or Pencil"} · R right / L left / K foot · R/l, L/r lead / grace</small></div>}{tracks.map((t,i)=>t.video?<video key={'video-'+i} playsInline ref={el=>{audio.current[i]=el;}} src={t.url||undefined} preload="metadata" style={{display:'block',width:'100%',maxWidth:960,maxHeight:'min(48vh,540px)',objectFit:'contain',background:'#111',borderRadius:8,margin:'0 auto 8px'}} onLoadedMetadata={e=>{const d=e.currentTarget.duration;if(Number.isFinite(d))patch(i,{duration:d});}} onError={()=>{if(t.url)setError('Unable to decode '+t.name);}}/>:<audio key={'audio-'+i} ref={el=>{audio.current[i]=el;}} src={t.url||undefined} preload="metadata" onLoadedMetadata={e=>{const d=e.currentTarget.duration;if(Number.isFinite(d))patch(i,{duration:d});}} onError={()=>{if(t.url)setError('Unable to decode '+t.name);}}/>)}<div ref={score} className="practice-score" onPointerDownCapture={e=>{if(editing&&!busy)tap.current={x:e.clientX,y:e.clientY,pointer:e.pointerId};}} onPointerUpCapture={e=>{const s=tap.current;tap.current=null;if(!editing||busy||!s||s.pointer!==e.pointerId||Math.hypot(s.x-e.clientX,s.y-e.clientY)>9)return;const hit=document.elementFromPoint(e.clientX,e.clientY)?.closest("[data-note-indices]");if(hit&&score.current?.contains(hit))setSelected((hit.getAttribute("data-note-indices")||"").split(",").map(Number).filter(i=>Number.isInteger(i)&&i>=0&&i<pattern.notes.length));}} onPointerCancelCapture={()=>{tap.current=null;}}><Score pattern={pattern} inferGraceNotes={inferGrace} practiceSelect={editing&&!busy?selectNotes:undefined} selectedIndices={selected}/></div>
 </>;
}
