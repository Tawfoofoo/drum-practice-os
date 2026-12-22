import {LocalSoundLibrary, type SoundKit, type SoundInstrument, instrumentFor, velocitySamples} from './localSoundLibrary';
export const SAMPLE_MAP: Readonly<Record<number,string>> = {
  35:'kick',36:'kick',37:'snare_crossstick',38:'snare',39:'hand_clap',40:'snare_rimshot',
  41:'floor_tom_2',42:'hihat_closed',43:'floor_tom_1',44:'hihat_pedal',45:'floor_tom_1',
  46:'hihat_open',47:'tom_2',48:'tom_1',49:'crash_1',50:'high_tom_1',51:'ride_bow',
  52:'china',53:'ride_bell',55:'splash',56:'cowbell',57:'crash_2',59:'ride_bow'
};
// Original offline one-shot: damped metallic resonances plus a short stick transient.
function createCowbellBuffer(ctx:AudioContext):AudioBuffer{
  const rate=ctx.sampleRate,length=Math.round(rate*.48);
  const buffer=ctx.createBuffer(1,length,rate),data=buffer.getChannelData(0);
  let seed=1731,prev=0,peak=0;
  const modes=[{f:565,a:.40,d:13},{f:845,a:.31,d:17},{f:1198,a:.14,d:24},{f:1661,a:.11,d:37},{f:2490,a:.08,d:48},{f:3560,a:.035,d:72}];
  for(let i=0;i<length;i++){const t=i/rate;seed=(Math.imul(seed,1664525)+1013904223)>>>0;const noise=seed/2147483648-1;const stick=(noise-prev)*.18*Math.exp(-t*340);prev=noise;let y=stick;for(const m of modes)y+=m.a*Math.sin(2*Math.PI*m.f*t)*Math.exp(-m.d*t);data[i]=y*Math.min(1,t/.0008)*Math.min(1,(length-i)/(rate*.008));peak=Math.max(peak,Math.abs(data[i]));}
  if(peak>0)for(let i=0;i<length;i++)data[i]*=.85/peak;
  return buffer;
}
export class SamplePlayer {
  constructor(private library?:LocalSoundLibrary,private kit?:SoundKit){}
  private counters=new Map<string,number>();
  private ctx: AudioContext | null = null;
  private midiBus:GainNode|null=null;
  private clickBus:GainNode|null=null;
  private mediaBuses=new Map<HTMLMediaElement,{source:MediaElementAudioSourceNode;gain:GainNode}>();
  private getContext(){return this.ctx??(this.ctx=new AudioContext());}
  private bus(kind:'midi'|'click'){const ctx=this.getContext();let node=kind==='midi'?this.midiBus:this.clickBus;if(!node){node=ctx.createGain();node.connect(ctx.destination);if(kind==='midi')this.midiBus=node;else this.clickBus=node;}return node;}
  private level(node:GainNode,value:number){const ctx=this.getContext();const now=ctx.currentTime;node.gain.cancelScheduledValues(now);node.gain.setTargetAtTime(Math.max(0,Math.min(1,value)),now,.008);}
  setMidiLevel(value:number){this.level(this.bus('midi'),value);}
  setClickLevel(value:number){this.level(this.bus('click'),value);}
  setMediaLevel(el:HTMLMediaElement,value:number){let entry=this.mediaBuses.get(el);if(!entry){const ctx=this.getContext(),source=ctx.createMediaElementSource(el),gain=ctx.createGain();gain.gain.value=Math.max(0,Math.min(1,value));source.connect(gain);gain.connect(this.bus('midi'));entry={source,gain};this.mediaBuses.set(el,entry);el.volume=1;el.muted=false;}this.level(entry.gain,value);}
  private buffers = new Map<string,AudioBuffer>();
  private active = new Set<AudioBufferSourceNode>();
  private hats = new Set<AudioBufferSourceNode>();
  private clicks = new Set<OscillatorNode>();
  click(when:number,accent:boolean){
    const ctx=this.ctx;if(!ctx)return;
    const at=Math.max(ctx.currentTime,when),osc=ctx.createOscillator(),gain=ctx.createGain();
    osc.frequency.value=accent?1500:1000;
    gain.gain.setValueAtTime(0.0001,at);gain.gain.exponentialRampToValueAtTime(0.18,at+0.003);gain.gain.exponentialRampToValueAtTime(0.0001,at+0.045);
    osc.connect(gain);gain.connect(this.bus('click'));this.clicks.add(osc);
    osc.onended=()=>{this.clicks.delete(osc);osc.disconnect();gain.disconnect();};osc.start(at);osc.stop(at+0.05);
  }
  stopClicks(){for(const osc of this.clicks){try{osc.stop();}catch{}}this.clicks.clear();}
  async resume(){const ctx=this.ctx ?? (this.ctx=new AudioContext());if(ctx.state==='running')return;let timer:number|undefined;try{await Promise.race([ctx.resume(),new Promise<never>((_,reject)=>{timer=window.setTimeout(()=>reject(new Error('Audio is not enabled. Tap Play again and check Safari audio output.')),5000);})]);if(this.audioState!=='running')throw new Error('Audio is not running. Tap Play again.');}finally{window.clearTimeout(timer);}}
  async prepare(pitches:number[],resume=true) {
    const ctx=this.ctx ?? (this.ctx=new AudioContext());
    if(resume)await this.resume();
    const instruments=this.kit?pitches.map(p=>instrumentFor(this.kit!,p)).filter((i):i is SoundInstrument=>!!i):[];
    for(const inst of new Set(instruments))await this.prepareInstrument(inst);
    const names=[...new Set(pitches.filter(p=>!this.kit||!instrumentFor(this.kit,p)).map(p=>SAMPLE_MAP[p]).filter(Boolean))];
    await Promise.all(names.filter(n=>!this.buffers.has(n)).map(async n=>{
      if(n==='cowbell'){this.buffers.set(n,createCowbellBuffer(ctx));return;}
      const controller=new AbortController();const timeout=window.setTimeout(()=>controller.abort(),12000);try{const response=await fetch('/samples/'+n+'.wav',{signal:controller.signal});if(!response.ok)throw new Error('Cannot load sample: '+n+' ('+response.status+')');const data=await response.arrayBuffer();this.buffers.set(n,await ctx.decodeAudioData(data));}finally{window.clearTimeout(timeout);}
    }));
  }
  async prepareInstrument(inst:SoundInstrument){
    if(!this.library)throw Error('No local Sound Library');
    const ctx=this.ctx??(this.ctx=new AudioContext());
    for(const s of inst.samples){if(!this.buffers.has(s.path))this.buffers.set(s.path,await ctx.decodeAudioData(await this.library.sample(s)));}
  }
  fallbackPitches(pitches:number[]){return this.kit?pitches.filter(p=>!instrumentFor(this.kit!,p)):[];}
  private localBuffer(inst:SoundInstrument,velocity:number){
    const list=velocitySamples(inst,velocity).filter(s=>this.buffers.has(s.path));if(!list.length)return;
    const key=inst.id+':'+list.map(s=>s.path).join('|'),n=this.counters.get(key)||0;
    this.counters.set(key,n+1);return this.buffers.get(list[n%list.length].path);
  }
  audition(inst:SoundInstrument,velocity:number,when:number){const buffer=this.localBuffer(inst,velocity);if(buffer)this.trigger(buffer,0.5,when,inst.id==='open_hihat',inst.id.includes('hihat'));}
  get audioState(){return this.ctx?.state??'not started';}
  get currentTime(){return this.ctx?.currentTime ?? 0;}
  hit(pitch:number,velocity:number,when:number){
    if(velocity<=0)return;
    const inst=this.kit?instrumentFor(this.kit,pitch):undefined;
    const buffer=inst?this.localBuffer(inst,velocity):this.buffers.get(SAMPLE_MAP[pitch]);
    if(buffer)this.trigger(buffer,inst?0.5:0.35*Math.pow(Math.min(127,velocity)/127,1.5),when,pitch===46,[42,44,46].includes(pitch));
  }
  private trigger(buffer:AudioBuffer,level:number,when:number,openHat:boolean,choke:boolean){
    const ctx=this.ctx;if(!ctx)return;
    const at=Math.max(ctx.currentTime,when);
    if(choke){
      for(const hat of this.hats){try{hat.stop(at);}catch{}}
      this.hats.clear();
    }
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=buffer;
    gain.gain.value=level;
    source.connect(gain);gain.connect(ctx.destination);
    this.active.add(source);
    if(openHat)this.hats.add(source);
    source.onended=()=>{this.active.delete(source);this.hats.delete(source);source.disconnect();gain.disconnect();};
    source.start(at);
  }
  stop(){
    this.stopClicks();
    for(const source of this.active){try{source.stop();}catch{}}
    this.active.clear();this.hats.clear();
  }
  async dispose(){
    this.stop();
    const ctx=this.ctx;this.ctx=null;this.buffers.clear();this.counters.clear();this.midiBus=null;this.clickBus=null;for(const {source,gain} of this.mediaBuses.values()){source.disconnect();gain.disconnect();}this.mediaBuses.clear();
    if(ctx && ctx.state!=='closed')await ctx.close();
  }
}
