export const SAMPLE_MAP: Readonly<Record<number,string>> = {
  35:'kick',36:'kick',37:'snare_crossstick',38:'snare',39:'hand_clap',40:'snare_rimshot',
  41:'floor_tom_2',42:'hihat_closed',43:'floor_tom_1',44:'hihat_pedal',45:'floor_tom_1',
  46:'hihat_open',47:'tom_2',48:'tom_1',49:'crash_1',50:'high_tom_1',51:'ride_bow',
  52:'china',53:'ride_bell',55:'splash',57:'crash_2',59:'ride_bow'
};
export class SamplePlayer {
  private ctx: AudioContext | null = null;
  private midiBus:GainNode|null=null;
  private clickBus:GainNode|null=null;
  private mediaBuses=new Map<HTMLMediaElement,{source:MediaElementAudioSourceNode;gain:GainNode}>();
  private getContext(){return this.ctx??(this.ctx=new AudioContext());}
  private bus(kind:'midi'|'click'){const ctx=this.getContext();let node=kind==='midi'?this.midiBus:this.clickBus;if(!node){node=ctx.createGain();node.connect(ctx.destination);if(kind==='midi')this.midiBus=node;else this.clickBus=node;}return node;}
  private level(node:GainNode,value:number){const ctx=this.getContext();const now=ctx.currentTime;node.gain.cancelScheduledValues(now);node.gain.setTargetAtTime(Math.max(0,Math.min(1,value)),now,.008);}
  setMidiLevel(value:number){this.level(this.bus('midi'),value);}
  setClickLevel(value:number){this.level(this.bus('click'),value);}
  setMediaLevel(el:HTMLMediaElement,value:number){let entry=this.mediaBuses.get(el);if(!entry){const ctx=this.getContext(),source=ctx.createMediaElementSource(el),gain=ctx.createGain();gain.gain.value=Math.max(0,Math.min(1,value));source.connect(gain);gain.connect(ctx.destination);entry={source,gain};this.mediaBuses.set(el,entry);el.volume=1;el.muted=false;}this.level(entry.gain,value);}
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
    const names=[...new Set(pitches.map(p=>SAMPLE_MAP[p]).filter(Boolean))];
    await Promise.all(names.filter(n=>!this.buffers.has(n)).map(async n=>{
      const controller=new AbortController();const timeout=window.setTimeout(()=>controller.abort(),12000);try{const response=await fetch('/samples/'+n+'.wav',{signal:controller.signal});if(!response.ok)throw new Error('Cannot load sample: '+n+' ('+response.status+')');const data=await response.arrayBuffer();this.buffers.set(n,await ctx.decodeAudioData(data));}finally{window.clearTimeout(timeout);}
    }));
  }
  get audioState(){return this.ctx?.state??'not started';}
  get currentTime(){return this.ctx?.currentTime ?? 0;}
  hit(pitch:number,velocity:number,when:number){
    const ctx=this.ctx,buffer=this.buffers.get(SAMPLE_MAP[pitch]);
    if(!ctx || !buffer || velocity<=0)return;
    const at=Math.max(ctx.currentTime,when);
    if([42,44,46].includes(pitch)){
      for(const hat of this.hats){try{hat.stop(at);}catch{}}
      this.hats.clear();
    }
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=buffer;
    gain.gain.value=0.35*Math.pow(Math.min(127,velocity)/127,1.5);
    source.connect(gain);gain.connect(this.bus('midi'));
    this.active.add(source);
    if(pitch===46)this.hats.add(source);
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
    const ctx=this.ctx;this.ctx=null;this.buffers.clear();this.midiBus=null;this.clickBus=null;for(const {source,gain} of this.mediaBuses.values()){source.disconnect();gain.disconnect();}this.mediaBuses.clear();
    if(ctx && ctx.state!=='closed')await ctx.close();
  }
}
