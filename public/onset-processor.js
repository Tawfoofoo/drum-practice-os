// V3 experimental: short-window energy rise and decaying retrigger guard.
class DrumOnsetProcessor extends AudioWorkletProcessor {
 constructor(){
  super();
  this.fast=0;this.slow=0;this.floor=0;this.guard=0;this.last=-Infinity;
  this.threshold=0.025;this.cooldown=0.025;
  this.port.onmessage=e=>{
   if(e.data.type==='threshold')this.threshold=Math.max(0.001,Number(e.data.value)||0.025);
   if(e.data.type==='cooldown')this.cooldown=Math.max(0.012,Math.min(0.08,Number(e.data.value)||0.025));
  };
  this.a=1-Math.exp(-1/(sampleRate*0.0015));
  this.b=1-Math.exp(-1/(sampleRate*0.012));
  this.noise=1-Math.exp(-1/(sampleRate*0.5));
  this.decay=Math.exp(-1/(sampleRate*0.018));
 }
 process(inputs){
  const channels=inputs[0];if(!channels||!channels.length)return true;
  for(let i=0;i<channels[0].length;i++){
   let v=0;for(const c of channels)v=Math.max(v,Math.abs(c[i]||0));
   this.fast+=(v*v-this.fast)*this.a;
   const level=Math.sqrt(this.fast),baseline=Math.sqrt(this.slow);
   this.slow+=(this.fast-this.slow)*this.b;
   const t=(currentFrame+i)/sampleRate;
   const gate=Math.max(this.threshold,this.floor*3);
   this.guard*=this.decay;
   if(t-this.last>=this.cooldown && level>gate &&
      level>baseline*1.65 && level-baseline>gate*0.35 &&
      level>this.guard*1.15){
    this.last=t;this.guard=level;
    this.port.postMessage({type:'hit',time:t,level});
   }
   // Track the initial attack peak, then let the guard decay.
   if(t-this.last<0.012)this.guard=Math.max(this.guard,level);
   if(t-this.last>0.1 && level<gate)this.floor+=(level-this.floor)*this.noise;
  }
  return true;
 }
}
registerProcessor('drum-onset',DrumOnsetProcessor);
