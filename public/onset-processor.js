// V2: transient rise with adaptive background and peak-relative rearming.
class DrumOnsetProcessor extends AudioWorkletProcessor {
 constructor(){
  super();this.fast=0;this.floor=0;this.peak=0;this.last=-Infinity;
  this.armed=true;this.threshold=0.025;this.cooldown=0.025;
  this.port.onmessage=e=>{
   if(e.data.type==='threshold')this.threshold=Math.max(0.001,Number(e.data.value)||0.025);
   if(e.data.type==='cooldown')this.cooldown=Math.max(0.012,Math.min(0.08,Number(e.data.value)||0.025));
  };
  this.a=1-Math.exp(-1/(sampleRate*0.00025));
  this.up=1-Math.exp(-1/(sampleRate*0.5));
  this.down=1-Math.exp(-1/(sampleRate*0.025));
 }
 process(inputs){
  const channels=inputs[0];if(!channels||!channels.length)return true;
  for(let i=0;i<channels[0].length;i++){
   let v=0;for(const c of channels)v=Math.max(v,Math.abs(c[i]||0));
   this.fast+=(v-this.fast)*this.a;
   const t=(currentFrame+i)/sampleRate;
   const gate=Math.max(this.threshold,this.floor*2.2);
   if(this.armed && t-this.last>=this.cooldown && this.fast>gate){
    this.last=t;this.armed=false;this.peak=this.fast;
    this.port.postMessage({type:'hit',time:t,level:this.fast});
   }
   if(!this.armed){
    this.peak=Math.max(this.peak,this.fast);
    if(t-this.last>=this.cooldown && this.fast<Math.max(gate*0.65,this.peak*0.35))this.armed=true;
   }
   // Do not train the noise floor on loud drum transients.
   if(this.fast<this.floor)this.floor+=(this.fast-this.floor)*this.down;
   else if(this.armed&&this.fast<gate)this.floor+=(this.fast-this.floor)*this.up;
  }
  return true;
 }
}
registerProcessor('drum-onset',DrumOnsetProcessor);
