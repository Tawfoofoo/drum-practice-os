export const SAMPLE_MAP: Readonly<Record<number,string>> = {
  35:'kick',36:'kick',37:'snare_crossstick',38:'snare',39:'hand_clap',40:'snare_rimshot',
  41:'floor_tom_2',42:'hihat_closed',43:'floor_tom_1',44:'hihat_pedal',45:'floor_tom_1',
  46:'hihat_open',47:'tom_2',48:'tom_2',49:'crash_1',50:'tom_1',51:'ride_bow',
  52:'china',53:'ride_bell',55:'splash',57:'crash_2',59:'ride_bow'
};
export class SamplePlayer {
  private ctx: AudioContext | null = null;
  private buffers = new Map<string,AudioBuffer>();
  private active = new Set<AudioBufferSourceNode>();
  private hats = new Set<AudioBufferSourceNode>();
  async prepare(pitches:number[]) {
    const ctx=this.ctx ?? (this.ctx=new AudioContext());
    await ctx.resume();
    const names=[...new Set(pitches.map(p=>SAMPLE_MAP[p]).filter(Boolean))];
    await Promise.all(names.filter(n=>!this.buffers.has(n)).map(async n=>{
      const response=await fetch('./samples/'+n+'.wav');
      if(!response.ok) throw new Error('Cannot load sample: '+n);
      this.buffers.set(n,await ctx.decodeAudioData(await response.arrayBuffer()));
    }));
  }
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
    source.connect(gain);gain.connect(ctx.destination);
    this.active.add(source);
    if(pitch===46)this.hats.add(source);
    source.onended=()=>{this.active.delete(source);this.hats.delete(source);source.disconnect();gain.disconnect();};
    source.start(at);
  }
  stop(){
    for(const source of this.active){try{source.stop();}catch{}}
    this.active.clear();this.hats.clear();
  }
  async dispose(){
    this.stop();
    const ctx=this.ctx;this.ctx=null;this.buffers.clear();
    if(ctx && ctx.state!=='closed')await ctx.close();
  }
}
