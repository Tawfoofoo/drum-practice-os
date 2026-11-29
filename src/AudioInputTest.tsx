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
 async function refresh(){if(navigator.mediaDevices?.enumerateDevices)setDevices((await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput'));}
 useEffect(()=>{void refresh().catch(()=>{});return()=>{active.current++;void input.current?.stop();};},[]);
 async function stop(){active.current++;setState('idle');await input.current?.stop();}
 async function start(){
  const token=++active.current;setState('starting');setError('');setCount(0);setLevel(0);
  const engine=input.current??(input.current=new DrumAudioInput());
  try{
   await engine.start(device,(_time,peak)=>{if(token===active.current){setCount(n=>n+1);setLevel(peak);}},threshold);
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
 {error&&<p role="alert">{error}</p>}
 </div>;
}
