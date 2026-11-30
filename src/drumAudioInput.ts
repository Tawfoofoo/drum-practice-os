export class DrumAudioInput {
 private ctx:AudioContext|null=null;
 private stream:MediaStream|null=null;
 private node:AudioWorkletNode|null=null;
 private analyser:AnalyserNode|null=null;
 private generation=0;
 private recorder:MediaRecorder|null=null;
 startRecording(){
  if(!this.stream||this.recorder)throw new Error('Start Input first or stop current recording');
  const recorder=new MediaRecorder(this.stream);this.recorder=recorder;
  const chunks:Blob[]=[];recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
  return new Promise<Blob>((resolve,reject)=>{recorder.onstop=()=>{this.recorder=null;resolve(new Blob(chunks,{type:recorder.mimeType}));};recorder.onerror=()=>{this.recorder=null;reject(new Error('Recording failed'));};recorder.start();});
 }
 stopRecording(){if(this.recorder?.state==='recording')this.recorder.stop();}
 async start(deviceId:string,onHit:(time:number,level:number,features?:number[])=>void,threshold=0.025,cooldown=25){
  await this.stop();const token=++this.generation;
  const ctx=new AudioContext();this.ctx=ctx;
  try{
   await ctx.resume();
   const stream=await navigator.mediaDevices.getUserMedia({audio:{...(deviceId?{deviceId:{exact:deviceId}}:{}),echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
   if(token!==this.generation){stream.getTracks().forEach(t=>t.stop());return;}
   this.stream=stream;
   await ctx.audioWorklet.addModule('/onset-processor.js');
   if(token!==this.generation)return;
   const node=new AudioWorkletNode(ctx,'drum-onset');this.node=node;
   node.port.onmessage=e=>{if(token===this.generation&&e.data.type==='hit')onHit(e.data.time*1000,e.data.level,e.data.features);};
   node.port.postMessage({type:'threshold',value:threshold});
   node.port.postMessage({type:'cooldown',value:cooldown/1000});
   const mute=ctx.createGain();mute.gain.value=0;
   const source=ctx.createMediaStreamSource(stream);
   const analyser=ctx.createAnalyser();analyser.fftSize=256;this.analyser=analyser;source.connect(analyser);
   source.connect(node).connect(mute).connect(ctx.destination);
  }catch(e){if(token===this.generation)await this.stop();throw e;}
 }
 scheduleClicks(count=12,bpm=80,beats=4){
  const ctx=this.ctx;if(!ctx||ctx.state!=='running')throw new Error('Start Input first');
  const start=ctx.currentTime+0.6,interval=60/bpm;
  return Array.from({length:count},(_,i)=>{
   const at=start+i*interval,osc=ctx.createOscillator(),gain=ctx.createGain();
   osc.frequency.value=i%beats===0?1300:880;gain.gain.setValueAtTime(0.12,at);gain.gain.exponentialRampToValueAtTime(0.001,at+0.035);
   osc.connect(gain).connect(ctx.destination);osc.start(at);osc.stop(at+0.04);
   return at*1000;
  });
 }
 readNoiseLevel(){const a=this.analyser;if(!a)return 0;const data=new Float32Array(a.fftSize);a.getFloatTimeDomainData(data);return Math.sqrt(data.reduce((s,v)=>s+v*v,0)/data.length);}
 get currentTime(){return (this.ctx?.currentTime??0)*1000;}
 setThreshold(value:number){this.node?.port.postMessage({type:'threshold',value});}
 setCooldown(ms:number){this.node?.port.postMessage({type:'cooldown',value:ms/1000});}
 async stop(){this.stopRecording();this.generation++;this.node?.disconnect();this.node=null;this.analyser?.disconnect();this.analyser=null;this.stream?.getTracks().forEach(t=>t.stop());this.stream=null;const ctx=this.ctx;this.ctx=null;if(ctx&&ctx.state!=='closed')await ctx.close();}
}
