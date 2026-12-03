// V7 experimental: dual broadband/high-frequency onset gate; configurable cooldown.
// V6 baseline: 5 ms RMS peaks, local prominence and bounded lookahead.
// Peak timestamps refer to the frame center, not the later notification time.
class DrumOnsetProcessor extends AudioWorkletProcessor {
 constructor(){
  super();
  this.threshold=0.025;this.cooldown=0.025;this.last=-Infinity;
  this.size=Math.max(1,Math.round(sampleRate*0.005));
  this.sum=0;this.count=0;this.frames=[];this.highFloor=0.0001;
  this.ring=new Float32Array(8192);this.write=0;
  this.low=0;this.mid=0;this.bands=[0,0,0];this.coeffLow=1-Math.exp(-2*Math.PI*180/sampleRate);this.coeffMid=1-Math.exp(-2*Math.PI*2500/sampleRate);
  this.port.onmessage=e=>{
   if(e.data.type==='threshold')this.threshold=Math.max(0.001,Number(e.data.value)||0.025);
   if(e.data.type==='cooldown')this.cooldown=Math.max(0.012,Math.min(0.08,Number(e.data.value)||0.025));
  };
 }
 spectrum(){
  const n=4096,re=new Float64Array(n),im=new Float64Array(n);
  for(let i=0,j=0;i<n;i++){re[j]=this.ring[(this.write-n+i+8192)%8192]*(0.5-0.5*Math.cos(2*Math.PI*i/(n-1)));let bit=n>>1;while(bit&&(j&bit)){j^=bit;bit>>=1;}j^=bit;}
  for(let len=2;len<=n;len*=2){for(let j=0;j<len/2;j++){const angle=-2*Math.PI*j/len,c=Math.cos(angle),s=Math.sin(angle);for(let i=j;i<n;i+=len){const k=i+len/2,r=re[k]*c-im[k]*s,t=re[k]*s+im[k]*c;re[k]=re[i]-r;im[k]=im[i]-t;re[i]+=r;im[i]+=t;}}}
  const edges=[30,55,80,105,130,155,180,210,245,285,330,390,470,570,700,900,1200,1600,2200,3000,4200,6000,8500,12000,20000];
  const bands=new Array(24).fill(0);let peak=0,peakHz=0;
  for(let i=1;i<n/2;i++){const hz=i*sampleRate/n,p=re[i]**2+im[i]**2;const b=edges.findIndex((e,j)=>j>0&&hz<e&&hz>=edges[j-1]);if(b>0)bands[b-1]+=p;if(hz>=55&&hz<=450&&p>peak){peak=p;peakHz=hz;}}
  const total=bands.reduce((a,b)=>a+b,0)||1;
  return [...bands.map(b=>Math.sqrt(b/total)),peakHz/450];
 }
 process(inputs){
  const channels=inputs[0];if(!channels||!channels.length)return true;
  for(let i=0;i<channels[0].length;i++){
   let v=0;for(const c of channels)v+=c[i]||0;v/=channels.length;
   this.ring[this.write]=v;this.write=(this.write+1)%8192;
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
   const high=x=>Math.sqrt(x.bands[2]/this.size);
   const h=high(p), hLeft=Math.min(...f.slice(0,8).map(high)), hRight=Math.min(...f.slice(9,14).map(high));
   const highGate=Math.max(this.threshold*0.35,this.highFloor*4,0.001);
   const highPeak=f.slice(5,14).every((x,j)=>j===3||high(x)<=h);
   const bright=highPeak&&h>=highGate&&h-Math.max(hLeft,hRight)>=highGate*0.6;
   if(h<this.highFloor*3)this.highFloor=0.995*this.highFloor+0.005*h;
   if(((peak&&v0>=this.threshold&&v0-Math.max(left,right)>=this.threshold*0.6)||bright)&&p.time-this.last>=this.cooldown){
    this.last=p.time;
    const bands=[0,0,0];for(const frame of f.slice(7,14))for(let b=0;b<3;b++)bands[b]+=frame.bands[b];
    const total=bands.reduce((a,b)=>a+b,0)||1;
    this.port.postMessage({type:'hit',time:p.time,level:v0,features:[...bands.map(b=>b/total),...this.spectrum()]});
   }
   this.frames.shift();
  }
  return true;
 }
}
registerProcessor('drum-onset',DrumOnsetProcessor);
