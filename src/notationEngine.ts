import type { MidiPattern } from './midi';

export type ScoreEvent = { pitches: number[]; duration: string; dots: number; sourceIndices?: number[] };
export type BeatGroup = { events: ScoreEvent[]; tuplet: number };
export function quantizeScore(pattern: MidiPattern): BeatGroup[][] {
  const compound = pattern.denominator === 8 && pattern.numerator > 3 && pattern.numerator % 3 === 0;
  const beat = pattern.ppq * 4 / pattern.denominator * (compound ? 3 : 1);
  const count = pattern.numerator / (compound ? 3 : 1);
  const bar = beat * count;
  const first = Math.min(...pattern.notes.map(n => n.tick));
  const origin = Number.isFinite(first) ? Math.floor(first / bar) * bar : 0;
  const last = pattern.notes.reduce((m,n)=>Math.max(m,n.tick-origin),0);
  const bars = Math.min(16,Math.floor(last/bar)+1);
  return Array.from({length:bars},(_,b)=>Array.from({length:count},(_,i)=>{
    const start=origin+b*bar+i*beat;
    const hits=pattern.notes.filter(n=>n.tick>=start && n.tick<start+beat);
    const offsets=hits.map(n=>(n.tick-start)/beat);
    const grids=compound?[3,6,12]:[2,4,8,3,6,12];
    const fits=(g:number)=>offsets.every(x=>Math.abs(x*g-Math.round(x*g))<0.08);
    const grid=grids.find(fits) ?? grids.reduce((a,g)=>offsets.reduce((s,x)=>s+Math.abs(x*g-Math.round(x*g))/g,0)<offsets.reduce((s,x)=>s+Math.abs(x*a-Math.round(x*a))/a,0)?g:a);
    const tuplet=!compound && grid%3===0?grid:0;
    const slots=Array.from({length:grid},()=>[] as number[]);
    const sources=Array.from({length:grid},()=>[] as number[]);
    hits.forEach(n=>{const k=Math.min(grid-1,Math.max(0,Math.round((n.tick-start)/beat*grid)));if(!slots[k].includes(n.pitch))slots[k].push(n.pitch);sources[k].push(pattern.notes.indexOf(n));});
    const events:ScoreEvent[]=[];
    const unit=tuplet?beat/pattern.ppq/(grid*2/3):beat/pattern.ppq/grid;
    for(let k=0;k<grid;){
      let span=1;
      if(!tuplet){while(k+span<grid&&!slots[k+span].length)span++;}
      const choices=[{v:4,d:'w',dots:0},{v:3,d:'h',dots:1},{v:2,d:'h',dots:0},{v:1.5,d:'q',dots:1},{v:1,d:'q',dots:0},{v:.75,d:'8',dots:1},{v:.5,d:'8',dots:0},{v:.375,d:'16',dots:1},{v:.25,d:'16',dots:0},{v:.125,d:'32',dots:0},{v:.0625,d:'64',dots:0}];
      const choice=choices.find(c=>c.v<=span*unit+1e-6 && Math.abs(c.v/unit-Math.round(c.v/unit))<1e-6) ?? choices[choices.length-1];
      events.push({pitches:slots[k],sourceIndices:sources[k],duration:choice.d,dots:choice.dots});
      k+=Math.max(1,Math.round(choice.v/unit));
    }
    return {events,tuplet};
  }));
}
