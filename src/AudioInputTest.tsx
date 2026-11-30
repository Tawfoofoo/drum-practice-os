import {useEffect,useRef,useState} from 'react';
import {DrumAudioInput} from './drumAudioInput';

import {type MidiPattern} from './midi';
import {matchTiming} from './timingDetection';
export default function AudioInputTest({pattern}:{pattern:MidiPattern}){
 const input=useRef<DrumAudioInput|null>(null);
 const active=useRef(0);
 const [devices,setDevices]=useState<MediaDeviceInfo[]>([]);
 const [device,setDevice]=useState('');
 const [threshold,setThreshold]=useState(0.025);
 const [thresholdDraft,setThresholdDraft]=useState<string|null>(null);
 function applyThreshold(v:number){const n=Math.round(Math.max(0.001,Math.min(0.15,v))*1000)/1000;setThreshold(n);input.current?.setThreshold(n);}
 function commitThreshold(){if(thresholdDraft!==null&&thresholdDraft.trim()!==''&&Number.isFinite(Number(thresholdDraft)))applyThreshold(Number(thresholdDraft));setThresholdDraft(null);}
 const [sensing,setSensing]=useState(false);
 const [sensitivityReport,setSensitivityReport]=useState('');
 const sensitivity=useRef<{hits:number[];noise:number[];timer:number;stage:number;previous:number}|null>(null);
 function cancelSensitivity(){const r=sensitivity.current;if(!r)return;window.clearInterval(r.timer);sensitivity.current=null;input.current?.setThreshold(r.previous);setSensing(false);}
 function autoSensitivity(){
  const engine=input.current;if(!engine||state!=='running'||sensitivity.current||calibrating||practicing)return;
  const run={hits:[] as number[],noise:[] as number[],timer:0,stage:0,previous:threshold};
  sensitivity.current=run;setSensing(true);setSensitivityReport('Stay silent for 3 seconds. Use headphones.');
  engine.setThreshold(0.001);
  const started=performance.now();
  run.timer=window.setInterval(()=>{
   const elapsed=performance.now()-started;
   if(elapsed<3000){run.noise.push(engine.readNoiseLevel());return;}
   const stage=elapsed<8000?1:elapsed<13000?2:elapsed<18000?3:4;
   if(stage!==run.stage){run.stage=stage;setSensitivityReport(stage===1?'Play 8 very soft hits, evenly spaced.':stage===2?'Play 8 medium hits.':stage===3?'Play 8 strong hits.':'Calculating…');}
   if(stage!==4)return;
   const noise=[...run.noise].sort((a,b)=>a-b);
   const floor=noise[Math.floor(noise.length*0.95)]??0;
   const quiet=run.hits.filter(v=>v>floor*3).sort((a,b)=>a-b);
   cancelSensitivity();
   if(noise.length<30||quiet.length<5){setSensitivityReport('Not enough clean soft hits. Retry in a quiet room. Previous threshold kept.');return;}
   const soft=quiet[Math.floor(quiet.length*0.2)];
   const recommended=Math.max(0.001,Math.ceil(floor*3*1000)/1000,Math.floor(soft*0.45*1000)/1000);
   if(recommended>0.15||recommended>=soft*0.8){setSensitivityReport('Noise too close to soft hits. Move microphone closer and retry. Previous threshold kept.');return;}
   applyThreshold(recommended);setThresholdDraft(null);
   try{localStorage.setItem('drum.threshold.'+device,String(recommended));}catch{}
   setSensitivityReport('Auto sensitivity: '+recommended.toFixed(3)+' · noise '+floor.toFixed(4)+' · soft hits '+quiet.length+'. Saved for this input.');
  },50);
 }
 useEffect(()=>{try{const v=Number(localStorage.getItem('drum.threshold.'+device));applyThreshold(v>=0.001&&v<=0.15?v:0.025);}catch{}},[device]);
 const [cooldown,setCooldown]=useState(25);
 const [state,setState]=useState<'idle'|'starting'|'running'>('idle');
 const [count,setCount]=useState(0);
 const [level,setLevel]=useState(0);
 const [error,setError]=useState('');
 const calibration=useRef<{targets:number[];hits:number[]}|null>(null);
 const timeout=useRef<number|undefined>(undefined);
 const [calibrating,setCalibrating]=useState(false);
 const [offset,setOffset]=useState('0');
 const [report,setReport]=useState('');
 const [bpm,setBpm]=useState(String(pattern.bpm||100));
 const [practicing,setPracticing]=useState(false);
 const [result,setResult]=useState<ReturnType<typeof matchTiming>|null>(null);
 const practice=useRef<{hits:number[];levels:number[]}|null>(null);
 const [debug,setDebug]=useState('');
 const [recording,setRecording]=useState(false);
 const [audio,setAudio]=useState<Blob|null>(null);
 const recordTimer=useRef<number|undefined>(undefined);
 async function record(){const engine=input.current;if(!engine||recording)return;setRecording(true);setAudio(null);try{const pending=engine.startRecording();recordTimer.current=window.setTimeout(()=>engine.stopRecording(),30000);setAudio(await pending);}catch(e){setError(String(e));}finally{window.clearTimeout(recordTimer.current);setRecording(false);}}
 function downloadAudio(){if(!audio)return;const url=URL.createObjectURL(audio);const a=document.createElement('a');a.href=url;a.download='drum-reference.'+(audio.type.includes('mp4')?'m4a':audio.type.includes('ogg')?'ogg':'webm');a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}
 function startPractice(){
  const engine=input.current;if(!engine||state!=='running'||calibrating||practicing)return;
  const tempo=Math.max(40,Math.min(300,Number(bpm)||100));setBpm(String(tempo));
  const bar=pattern.ppq*pattern.numerator*4/pattern.denominator;
  if(!pattern.notes.length||!Number.isFinite(bar)||bar<=0)return;
  const bars=Math.max(1,Math.ceil((Math.max(...pattern.notes.map(n=>n.tick))+1)/bar));
  const beats=pattern.denominator===8&&pattern.numerator>3&&pattern.numerator%3===0?pattern.numerator/3:pattern.numerator;
  const unit=60000/tempo/pattern.ppq, interval=bar*unit/beats;
  if((bars+1)*beats>2048){setError('Exercise too long for practice test');return;}
  const clicks=engine.scheduleClicks((bars+1)*beats,60000/interval,beats);
  const start=clicks[beats],end=start+bars*bar*unit, correction=Number(offset)||0;
  const expected=pattern.notes.map(n=>start+n.tick*unit);
  const run={hits:[] as number[],levels:[] as number[]};setDebug('');practice.current=run;setPracticing(true);setResult(null);setError('');
  timeout.current=window.setTimeout(()=>{
   practice.current=null;setPracticing(false);
   const filtered=run.hits.filter(h=>h-correction>=start-120&&h-correction<end+120);
   const scored=matchTiming(expected,filtered,correction);setResult(scored);
   setDebug(JSON.stringify({bpm:tempo,threshold,cooldown,offset:correction,expectedMs:[...new Set(expected)].map(t=>Math.round((t-start)*10)/10),detectedInWindow:filtered.length,hits:run.hits.map((t,i)=>({ms:Math.round((t-start-correction)*10)/10,level:run.levels[i],inWindow:filtered.includes(t)})),result:scored},null,2));
  },Math.max(0,end-engine.currentTime)+500);
 }
 function saveOffset(value:number){setOffset(String(value));localStorage.setItem('drum.offset.'+device,String(value));}
 useEffect(()=>{setOffset(String(Number(localStorage.getItem('drum.offset.'+device))||0));},[device]);
 function calibrate(){
  const engine=input.current;if(!engine||state!=='running'||calibrating)return;
  const clicks=engine.scheduleClicks(12,80);
  const run={targets:clicks.slice(4),hits:[] as number[]};calibration.current=run;setCalibrating(true);setReport('Listen for 4 clicks, then hit on the next 8 clicks.');
  timeout.current=window.setTimeout(()=>{
   calibration.current=null;setCalibrating(false);
   const errors=run.targets.map(t=>run.hits.filter(h=>Math.abs(h-t)<=250).sort((a,b)=>Math.abs(a-t)-Math.abs(b-t))[0]-t).filter(Number.isFinite).sort((a,b)=>a-b);
   if(errors.length<6){setReport('Not enough matched hits. Retry with headphones.');return;}
   const mid=Math.floor(errors.length/2),median=errors.length%2?errors[mid]:(errors[mid-1]+errors[mid])/2;
   saveOffset(Math.round(median));setReport('Matched '+errors.length+'/8. Estimated combined offset: '+Math.round(median)+' ms. Includes player timing.');
  },Math.max(0,clicks[11]-engine.currentTime)+400);
 }
 async function refresh(){if(navigator.mediaDevices?.enumerateDevices)setDevices((await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput'));}
 useEffect(()=>{void refresh().catch(()=>{});return()=>{active.current++;window.clearTimeout(timeout.current);if(sensitivity.current)window.clearInterval(sensitivity.current.timer);void input.current?.stop();};},[]);
 async function stop(){cancelSensitivity();active.current++;window.clearTimeout(timeout.current);calibration.current=null;practice.current=null;setPracticing(false);setCalibrating(false);setState('idle');await input.current?.stop();}
 async function start(){
  const token=++active.current;setState('starting');setError('');setCount(0);setLevel(0);
  const engine=input.current??(input.current=new DrumAudioInput());
  try{
   await engine.start(device,(time,peak)=>{if(token===active.current){setCount(n=>n+1);setLevel(peak);if(sensitivity.current?.stage===1)sensitivity.current.hits.push(peak);calibration.current?.hits.push(time);practice.current?.hits.push(time);practice.current?.levels.push(peak);}},threshold,cooldown);
   if(token!==active.current)return;
   setState('running');await refresh();
  }catch(e){if(token===active.current){await stop();setError(e instanceof Error?e.message:String(e));}}
 }
 return <div className="panel">
 <h3>Audio Input Test (Experimental)</h3>
 <p className="hint">ทดสอบเสียงกลองโดยหยุด Exercise Player ก่อน ระบบนับจังหวะรวม ไม่แยกชิ้นกลอง</p>
 <label>Audio Input<select value={device} disabled={state!=='idle'} onChange={e=>setDevice(e.target.value)}><option value="">System default</option>{devices.filter(d=>d.deviceId).map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label||'Audio input '+(i+1)}</option>)}</select></label>
 <label>Detection threshold: {threshold.toFixed(3)} (lower = more sensitive)<input type="range" disabled={sensing||calibrating||practicing} min="0.001" max="0.15" step="0.001" value={threshold} onChange={e=>{setThresholdDraft(null);applyThreshold(Number(e.target.value));}}/></label>
 <label>Threshold (0.001–0.150)<input type="text" inputMode="decimal" disabled={sensing||calibrating||practicing} value={thresholdDraft??threshold.toFixed(3)} onFocus={e=>e.currentTarget.select()} onChange={e=>{if(/^\d*\.?\d{0,3}$/.test(e.target.value))setThresholdDraft(e.target.value);}} onBlur={commitThreshold} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></label>
 <label>Onset cooldown: {cooldown} ms<input type="range" min="12" max="80" step="1" disabled={sensing||calibrating||practicing} value={cooldown} onChange={e=>{const v=Number(e.target.value);setCooldown(v);input.current?.setCooldown(v);}}/></label>
 <button className="primary" disabled={state!=='idle'} onClick={()=>void start()}>{state==='starting'?'Connecting…':'Start Input'}</button>
 <button className="secondary" disabled={state==='idle'} onClick={()=>void stop()}>Stop Input</button>
 <button className="secondary" onClick={()=>{setCount(0);setLevel(0);}}>Reset Count</button>
 <p role="status">Detected hits: <strong>{count}</strong> · Last hit level: {level.toFixed(3)}</p>
 <button className="secondary" disabled={sensing||calibrating||practicing} onClick={()=>{setThreshold(0.015);input.current?.setThreshold(0.015);setCooldown(25);input.current?.setCooldown(25);}}>Mesh Head preset</button>
 <button className="secondary" disabled={sensing||calibrating||practicing} onClick={()=>{setThreshold(0.025);input.current?.setThreshold(0.025);setCooldown(35);input.current?.setCooldown(35);}}>Acoustic preset</button>
 <h4>Auto Sensitivity (Experimental)</h4>
 <p className="hint">18-second guided calibration. Stay silent first, then play soft, medium and strong hits. The suggested threshold uses the noise floor and soft hits; manual controls remain available.</p>
 <button className="primary" disabled={sensing||state!=='running'||calibrating||practicing||recording} onClick={autoSensitivity}>{sensing?'Measuring…':'Auto Sensitivity'}</button>
 {sensing&&<button className="secondary" onClick={()=>{cancelSensitivity();setSensitivityReport('Cancelled. Previous threshold kept.');}}>Cancel</button>}
 <p role="status">{sensitivityReport}</p>
 <h4>Latency Calibration (Experimental)</h4>
 <p className="hint">Use headphones. Listen to 4 count-in clicks, then strike once per click for 8 beats at 80 BPM. Stop playback first.</p>
 <button className="primary" disabled={sensing||state!=='running'||calibrating||practicing} onClick={calibrate}>{calibrating?'Calibrating…':'Start Calibration'}</button>
 <label>Combined timing offset (ms)<input type="text" inputMode="text" disabled={sensing||calibrating||practicing} value={offset} onFocus={e=>e.currentTarget.select()} onChange={e=>{if(/^-?\d{0,3}$/.test(e.target.value))setOffset(e.target.value);}} onBlur={()=>saveOffset(Math.max(-250,Math.min(250,Number(offset)||0)))} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></label>
 <p role="status">{report}</p>
 <h4>Reference Recording</h4><p className="hint">Optional local microphone recording, maximum 30 seconds. Start recording before practice; stop after playing. Audio is not uploaded automatically.</p><button className="secondary" disabled={sensing||state!=='running'||recording} onClick={()=>void record()}>Record reference</button><button className="secondary" disabled={!recording} onClick={()=>input.current?.stopRecording()}>Stop recording</button>{audio&&<button className="secondary" onClick={downloadAudio}>Save reference audio</button>}
 <h4>Practice Mode (Experimental)</h4>
 <p className="hint">Use headphones. Stop Exercise Player. Listen for one bar, then play the MIDI pattern once with the click. Simultaneous notes count as one onset.</p>
 <label>Practice BPM<input type="text" inputMode="numeric" disabled={sensing||practicing||calibrating} value={bpm} onFocus={e=>e.currentTarget.select()} onChange={e=>{if(/^\d{0,3}$/.test(e.target.value))setBpm(e.target.value);}}/></label>
 <button className="primary" disabled={sensing||state!=='running'||calibrating||practicing} onClick={startPractice}>{practicing?'Practicing…':'Start Practice'}</button>
 {result&&<div role="status"><h4>Timing score: {result.accuracy}%</h4><p>Matched: {result.matched.length} · Missed: {result.missed} · Extra: {result.extra}</p><p>Mean absolute timing error: {result.averageError===null?'—':result.averageError.toFixed(1)+' ms'}</p><p>{(['Perfect','Good','Early','Late','Poor'] as const).map(g=>g+': '+result.matched.filter(h=>h.grade===g).length).join(' · ')}</p></div>}
 {debug&&<details><summary>Detection Debug Report</summary><p>Detected hits and corrected timing relative to exercise start (ms). No raw audio recorded.</p><textarea readOnly rows={12} value={debug} onFocus={e=>e.currentTarget.select()}/></details>}
 {error&&<p role="alert">{error}</p>}
 </div>;
}
