// V6 experimental: 5 ms RMS peaks, local prominence and bounded lookahead.
// Peak timestamps refer to the frame center, not the later notification time.
class DrumOnsetProcessor extends AudioWorkletProcessor {
 constructor(){
  super();
  this.threshold=0.025;this.cooldown=0.025;this.last=-Infinity;
  this.size=Math.max(1,Math.round(sampleRate*0.005));
  this.sum=0;this.count=0;this.frames=[];
  this.low=0;this.mid=0;this.bands=[0,0,0];this.coeffLow=1-Math.exp(-2*Math.PI*180/sampleRate);this.coeffMid=1-Math.exp(-2*Math.PI*2500/sampleRate);
  this.port.onmessage=e=>{
   if(e.data.type==='threshold')this.threshold=Math.max(0.001,Number(e.data.value)||0.025);
   if(e.data.type==='cooldown')this.cooldown=Math.max(0.012,Math.min(0.08,Number(e.data.value)||0.025));
  };
 }
 process(inputs){
  const channels=inputs[0];if(!channels||!channels.length)return true;
  for(let i=0;i<channels[0].length;i++){
   let v=0;for(const c of channels)v+=c[i]||0;v/=channels.length;
   this.low+=this.coeffLow*(v-this.low);this.mid+=this.coeffMid*(v-this.mid);
   this.bands[0]+=this.low*this.low;this.bands[1]+=(this.mid-this.low)**2;this.bands[2]+=(v-this.mid)**2;
   this.sum+=v*v;this.count++;
   if(this.count<this.size)continue;
   const level=Math.sqrt(this.sum/this.count);
   const time=(currentFrame+i-(this.count-1)/2)/sampleRate;
   this.sum=0;this.count=0;
   this.frames.push({level,time,bands:this.bands});this.bands=[0,0,0];
   if(this.frames.length<14)continue;
   const f=this.frames,p=f[8],v0=p.level;
   const left=Math.min(...f.slice(0,8).map(x=>x.level));
   const right=Math.min(...f.slice(9,14).map(x=>x.level));
   const peak=f.slice(5,14).every((x,j)=>j===3||x.level<=v0);
   if(peak&&v0>=this.threshold&&v0-Math.max(left,right)>=this.threshold*0.6&&p.time-this.last>=Math.max(0.04,this.cooldown)){
    this.last=p.time;
    const bands=[0,0,0];for(const frame of f.slice(7,14))for(let b=0;b<3;b++)bands[b]+=frame.bands[b];
    const total=bands.reduce((a,b)=>a+b,0)||1;
    this.port.postMessage({type:'hit',time:p.time,level:v0,features:bands.map(b=>b/total)});
   }
   this.frames.shift();
  }
  return true;
 }
}
registerProcessor('drum-onset',DrumOnsetProcessor);
