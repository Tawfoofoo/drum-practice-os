export class DrumAudioInput {
 private ctx:AudioContext|null=null;
 private stream:MediaStream|null=null;
 private node:AudioWorkletNode|null=null;
 private generation=0;
 async start(deviceId:string,onHit:(time:number,level:number)=>void,threshold=0.025){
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
   node.port.onmessage=e=>{if(token===this.generation&&e.data.type==='hit')onHit(e.data.time*1000,e.data.level);};
   node.port.postMessage({type:'threshold',value:threshold});
   const mute=ctx.createGain();mute.gain.value=0;
   ctx.createMediaStreamSource(stream).connect(node).connect(mute).connect(ctx.destination);
  }catch(e){if(token===this.generation)await this.stop();throw e;}
 }
 get currentTime(){return (this.ctx?.currentTime??0)*1000;}
 setThreshold(value:number){this.node?.port.postMessage({type:'threshold',value});}
 async stop(){this.generation++;this.node?.disconnect();this.node=null;this.stream?.getTracks().forEach(t=>t.stop());this.stream=null;const ctx=this.ctx;this.ctx=null;if(ctx&&ctx.state!=='closed')await ctx.close();}
}
