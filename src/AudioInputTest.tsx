import {useEffect,useRef,useState} from 'react';
import {DrumAudioInput} from './drumAudioInput';

export default function AudioInputTest(){
 const input=useRef<DrumAudioInput|null>(null);
 const active=useRef(0);
 const [devices,setDevices]=useState<MediaDeviceInfo[]>([]);
 const [device,setDevice]=useState('');
 const [threshold,setThreshold]=useState(0.025);
 const [state,setState]=useState<'idle'|'starting'|'running'>('idle');
 const [count,setCount]=useState(0);
 const [level,setLevel]=useState(0);
 const [error,setError]=useState('');
 const calibration=useRef<{targets:number[];hits:number[]}|null>(null);
 const timeout=useRef<number|undefined>(undefined);
 const [calibrating,setCalibrating]=useState(false);
 const [offset,setOffset]=useState('0');
 const [report,setReport]=useState('');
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
 useEffect(()=>{void refresh().catch(()=>{});return()=>{active.current++;window.clearTimeout(timeout.current);void input.current?.stop();};},[]);
 async function stop(){active.current++;window.clearTimeout(timeout.current);calibration.current=null;setCalibrating(false);setState('idle');await input.current?.stop();}
 async function start(){
  const token=++active.current;setState('starting');setError('');setCount(0);setLevel(0);
  const engine=input.current??(input.current=new DrumAudioInput());
  try{
   await engine.start(device,(time,peak)=>{if(token===active.current){setCount(n=>n+1);setLevel(peak);calibration.current?.hits.push(time);}},threshold);
   if(token!==active.current)return;
   setState('running');await refresh();
  }catch(e){if(token===active.current){await stop();setError(e instanceof Error?e.message:String(e));}}
 }
 return <div className="panel">
 <h3>Audio Input Test (Experimental)</h3>
 <p className="hint">ทดสอบเสียงกลองโดยหยุด Exercise Player ก่อน ระบบนับจังหวะรวม ไม่แยกชิ้นกลอง</p>
 <label>Audio Input<select value={device} disabled={state!=='idle'} onChange={e=>setDevice(e.target.value)}><option value="">System default</option>{devices.filter(d=>d.deviceId).map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label||'Audio input '+(i+1)}</option>)}</select></label>
 <label>Detection threshold: {threshold.toFixed(3)} (lower = more sensitive)<input type="range" min="0.005" max="0.15" step="0.005" value={threshold} onChange={e=>{const v=Number(e.target.value);setThreshold(v);input.current?.setThreshold(v);}}/></label>
 <button className="primary" disabled={state!=='idle'} onClick={()=>void start()}>{state==='starting'?'Connecting…':'Start Input'}</button>
 <button className="secondary" disabled={state==='idle'} onClick={()=>void stop()}>Stop Input</button>
 <button className="secondary" onClick={()=>{setCount(0);setLevel(0);}}>Reset Count</button>
 <p role="status">Detected hits: <strong>{count}</strong> · Last hit level: {level.toFixed(3)}</p>
 <button className="secondary" disabled={calibrating} onClick={()=>{setThreshold(0.015);input.current?.setThreshold(0.015);}}>Mesh Head preset</button>
 <h4>Latency Calibration (Experimental)</h4>
 <p className="hint">Use headphones. Listen to 4 count-in clicks, then strike once per click for 8 beats at 80 BPM. Stop playback first.</p>
 <button className="primary" disabled={state!=='running'||calibrating} onClick={calibrate}>{calibrating?'Calibrating…':'Start Calibration'}</button>
 <label>Combined timing offset (ms)<input type="text" inputMode="text" disabled={calibrating} value={offset} onFocus={e=>e.currentTarget.select()} onChange={e=>{if(/^-?\d{0,3}$/.test(e.target.value))setOffset(e.target.value);}} onBlur={()=>saveOffset(Math.max(-250,Math.min(250,Number(offset)||0)))} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></label>
 <p role="status">{report}</p>
 {error&&<p role="alert">{error}</p>}
 </div>;
}
