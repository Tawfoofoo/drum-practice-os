// V5 experimental: local transient rise, without a fixed peak-relative rearm gate.
class DrumOnsetProcessor extends AudioWorkletProcessor {
 constructor(){
  super();
  this.fast=0;this.slow=0;this.floor=0;this.last=-Infinity;
  this.threshold=0.025;this.cooldown=0.025;
  this.previous=0;this.valley=0;this.armed=true;
  this.port.onmessage=e=>{
   if(e.data.type==='threshold')this.threshold=Math.max(0.001,Number(e.data.value)||0.025);
   if(e.data.type==='cooldown')this.cooldown=Math.max(0.012,Math.min(0.08,Number(e.data.value)||0.025));
  };
  this.a=1-Math.exp(-1/(sampleRate*0.001));
  this.b=1-Math.exp(-1/(sampleRate*0.008));
  this.noise=1-Math.exp(-1/(sampleRate*0.35));
 }
 process(inputs){
  const channels=inputs[0];if(!channels||!channels.length)return true;
  for(let i=0;i<channels[0].length;i++){
   let v=0;for(const c of channels)v=Math.max(v,Math.abs(c[i]||0));
   this.fast+=(v*v-this.fast)*this.a;
   const level=Math.sqrt(this.fast),baseline=Math.sqrt(this.slow);
   this.slow+=(this.fast-this.slow)*this.b;
   const t=(currentFrame+i)/sampleRate,elapsed=t-this.last;
   const gate=Math.max(this.threshold*0.65,this.floor*3.5);
   if(elapsed>0.12 && level<gate)this.floor+=(level-this.floor)*this.noise;
   // Track local valleys even when the previous hit has a long decay.
   if(!this.armed && elapsed>=this.cooldown && level<=baseline*1.05){
    this.armed=true;this.valley=level;
   }
   if(this.armed){
    this.valley=Math.min(this.valley,level);
    // Allow the reference valley to recover slowly in sustained background sound.
    this.valley+=(level-this.valley)*this.noise;
    const rise=Math.max(gate*0.18,this.valley*0.22);
    if(elapsed>=this.cooldown && level>=gate && level>this.previous &&
       level-baseline>=gate*0.12 && level>=baseline*1.12 &&
       level-this.valley>=rise){
     this.last=t;this.armed=false;
     this.port.postMessage({type:'hit',time:t,level});
    }
   }
   this.previous=level;
  }
  return true;
 }
}
registerProcessor('drum-onset',DrumOnsetProcessor);
