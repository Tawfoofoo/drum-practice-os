import type { MidiPattern } from './midi';
import {scoreMeasures} from './studioBars';

export type ScoreEvent = { pitches: number[]; duration: string; dots: number; sourceIndices?: number[]; measureRest?: boolean; gracePitches?:number[] };
export type BeatGroup = { events: ScoreEvent[]; tuplet: number };
function compactRests(groups:BeatGroup[],measure:{numerator:number;denominator:number;span:number},ppq:number):BeatGroup[]{
  const empty=(g:BeatGroup)=>g.tuplet===0&&g.events.every(e=>e.pitches.length===0);
  const rest=(duration:string):BeatGroup=>({events:[{pitches:[],duration,dots:0,sourceIndices:[]}],tuplet:0});
  if(groups.every(empty))return [{events:[{...rest('w').events[0],measureRest:true}],tuplet:0}];
  if(measure.numerator!==4||measure.denominator!==4||measure.span!==4*ppq)return groups;
  const result:BeatGroup[]=[];
  for(let i=0;i<groups.length;){
    if(i%2===0&&i+1<groups.length&&empty(groups[i])&&empty(groups[i+1])){
      result.push(rest('h'));i+=2;
    }else{result.push(groups[i]);i++;}
  }
  return result;
}

// Optional imported-MIDI notation inference only. Playback keeps every original note and tick.
export function inferGracePairs(pattern:MidiPattern):Map<number,number>{
  const result=new Map<number,number>();
  const byTick=new Map<number,number[]>();
  pattern.notes.forEach((n,i)=>{const at=byTick.get(n.tick)??[];at.push(i);byTick.set(n.tick,at);});
  const drums=new Set([37,38,40,41,43,45,47,48,50]);
  const sixteenth=pattern.ppq/4, eighthOfBeat=pattern.ppq/8;
  if(!Number.isFinite(sixteenth)||sixteenth<=0)return result;
  const sorted=[...byTick.keys()].sort((a,b)=>a-b);
  for(let k=0;k+1<sorted.length;k++){
    const tick=sorted[k],next=sorted[k+1],delta=next-tick,ids=byTick.get(tick)!;
    // An isolated soft snare/tom just ahead of an accented, straight-grid drum hit.
    // Never reinterpret an ordinary 32nd, triplet, simultaneous hit or explicit articulation.
    if(ids.length!==1||delta<pattern.ppq/32||delta>pattern.ppq*0.09||
       Math.abs(tick/eighthOfBeat-Math.round(tick/eighthOfBeat))<.08||
       Math.abs(next/sixteenth-Math.round(next/sixteenth))>.035)continue;
    const i=ids[0],n=pattern.notes[i];
    if(!drums.has(n.pitch)||n.velocity>75||n.articulation?.length)continue;
    const main=byTick.get(next)!.find(j=>{const a=pattern.notes[j];return drums.has(a.pitch)&&a.velocity>=n.velocity+24&&!a.articulation?.some(v=>v==='flam'||v==='drag');});
    if(main!==undefined)result.set(i,main);
  }
  return result;
}
export function quantizeScore(pattern: MidiPattern & {scoreBarCount?:number},inferGrace=false): BeatGroup[][] {
  const pairs=inferGrace?inferGracePairs(pattern):new Map<number,number>();
  const graceFor=new Map<number,number[]>();
  for(const [grace,main] of pairs){const list=graceFor.get(main)??[];list.push(pattern.notes[grace].pitch);graceFor.set(main,list);}
  const measures=scoreMeasures(pattern);
  // Snap small performance/import timing offsets across beat and bar boundaries
  // BEFORE grouping. Keep original MIDI ticks and source indices untouched.
  const boundaries:number[]=[];
  for(const m of measures){
    const compound=m.denominator===8&&m.numerator>3&&m.numerator%3===0;
    const count=m.numerator/(compound?3:1);
    for(let i=0;i<count;i++)boundaries.push(m.start+i*m.span/count);
  }
  const nearestBoundary=(tick:number)=>{
    let lo=0,hi=boundaries.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(boundaries[mid]<tick)lo=mid+1;else hi=mid;}
    const before=boundaries[lo-1],after=boundaries[lo];
    const nearest=before===undefined?after:after===undefined?before:tick-before<=after-tick?before:after;
    // Less than half of a 32nd note, so intentional subdivisions stay distinct.
    const limit=pattern.ppq/24;
    return nearest!==undefined&&Math.abs(nearest-tick)<=limit?nearest:tick;
  };
  const indexed=pattern.notes.map((n,i)=>({n,i,scoreTick:nearestBoundary(n.tick)})).filter(({i})=>!pairs.has(i));
  return measures.map(measure=>{
    const compound=measure.denominator===8&&measure.numerator>3&&measure.numerator%3===0;
    const count=measure.numerator/(compound?3:1);
    const beat=measure.span/count;
    const groups=Array.from({length:count},(_,i)=>{
    const start=measure.start+i*beat;
    const hits=indexed.filter(({scoreTick})=>scoreTick>=start-1e-7 && scoreTick<start+beat-1e-7);
    const offsets=hits.map(({scoreTick})=>(scoreTick-start)/beat);
    const grids=compound?[3,6,12]:[2,4,8,3,6,12];
    const fits=(g:number)=>offsets.every(x=>Math.abs(x*g-Math.round(x*g))<0.08);
    const grid=grids.find(fits) ?? grids.reduce((a,g)=>offsets.reduce((s,x)=>s+Math.abs(x*g-Math.round(x*g))/g,0)<offsets.reduce((s,x)=>s+Math.abs(x*a-Math.round(x*a))/a,0)?g:a);
    const tuplet=!compound && grid%3===0?grid:0;
    const slots=Array.from({length:grid},()=>[] as number[]);
    const sources=Array.from({length:grid},()=>[] as number[]);
    hits.forEach(({n,i,scoreTick})=>{const k=Math.min(grid-1,Math.max(0,Math.round((scoreTick-start)/beat*grid)));if(!slots[k].includes(n.pitch))slots[k].push(n.pitch);sources[k].push(i);});
    const events:ScoreEvent[]=[];
    const unit=tuplet?beat/pattern.ppq/(grid*2/3):beat/pattern.ppq/grid;
    for(let k=0;k<grid;){
      let span=1;
      if(!tuplet){while(k+span<grid&&!slots[k+span].length)span++;}
      const choices=[{v:4,d:'w',dots:0},{v:3,d:'h',dots:1},{v:2,d:'h',dots:0},{v:1.5,d:'q',dots:1},{v:1,d:'q',dots:0},{v:.75,d:'8',dots:1},{v:.5,d:'8',dots:0},{v:.375,d:'16',dots:1},{v:.25,d:'16',dots:0},{v:.125,d:'32',dots:0},{v:.0625,d:'64',dots:0}];
      const choice=choices.find(c=>c.v<=span*unit+1e-6 && Math.abs(c.v/unit-Math.round(c.v/unit))<1e-6) ?? choices[choices.length-1];
      events.push({pitches:slots[k],sourceIndices:sources[k],duration:choice.d,dots:choice.dots,gracePitches:sources[k].flatMap(i=>graceFor.get(i)??[])});
      k+=Math.max(1,Math.round(choice.v/unit));
    }
    return {events,tuplet};
    });
    return compactRests(groups,measure,pattern.ppq);
  });
}
