import type {MidiPattern} from './midi';
import {barAt,meters} from './studioMeter';
export type BarlineKind='single'|'double'|'final'|'repeat-start'|'repeat-end'|'repeat-both';
export type ScoreMarker={tick:number;name:string;endTick?:number;spanKind?:'crescendo'|'decrescendo'|'tie';pitch?:number;textStyle?:{color:string;size:number;font:string;bold:boolean;x:number;y:number};barline?:BarlineKind;ending?:1|2|3;collapse?:{number:number;expanded?:boolean};navColor?:string;sectionReset?:boolean;barNumberVisible?:boolean;barNumberColor?:'black'|'red'};
export function isBarNumberMarker(m:ScoreMarker){return m.barNumberVisible!==undefined||m.barNumberColor!==undefined;}
export function isStructureMarker(m:ScoreMarker){if(isBarNumberMarker(m))return false;return !!(m.barline||m.collapse||m.ending||m.sectionReset)||(!m.textStyle&&!m.spanKind&&!['𝄐','rit.','accel.','a tempo','Tacet','Swing','Straight','Half Time','Double Time'].includes(m.name));}
export const SECTION_COLORS=['#111111','#E53935','#1565C0','#2E7D32','#E87924','#7B1FA2'] as const;
export function isSectionMarker(m:ScoreMarker){return !isBarNumberMarker(m)&&!m.textStyle&&!m.spanKind&&!m.barline&&!m.collapse&&!m.ending&&!['𝄆','𝄇','𝄋','𝄌','𝄐','rit.','accel.','a tempo','Fine','D.S. al Coda','D.C. al Coda','To Coda','Tacet','Swing','Straight','Half Time','Double Time'].includes(m.name);}
export type BarNumberMode='all'|'selected'|'four'|'eight'|'four-eight';
export function showBarNumber(markers:ScoreMarker[],start:number,span:number,number:number,mode:BarNumberMode='selected'){const marker=markers.find(m=>isBarNumberMarker(m)&&m.tick>=start&&m.tick<start+span);const override=marker?.barNumberVisible??(marker?.barNumberColor!==undefined?true:undefined);return override??(mode==='all'||(mode==='four'&&number===4)||(mode==='eight'&&number===8)||(mode==='four-eight'&&(number===4||number===8)));}
export function barNumberColor(markers:ScoreMarker[],start:number,span:number,defaultColor:'black'|'red'='black'){return markers.find(m=>m.barNumberColor!==undefined&&m.tick>=start&&m.tick<start+span)?.barNumberColor??defaultColor;}
export type StudioBarsPattern=MidiPattern & {studioMarkers?:ScoreMarker[];studioBarCount?:number};
export function scoreMeasures(p:StudioBarsPattern & {scoreBarCount?:number}){
 const ms=meters(p);let start=0,j=0;
 const last=Math.max(0,...p.notes.map(n=>n.tick),...(p.studioMarkers??[]).map(m=>m.endTick??m.tick));
 const minimum=Math.max(1,p.scoreBarCount??0,p.studioBarCount??0);
 const result:{start:number;span:number;numerator:number;denominator:number}[]=[];
 while((result.length<minimum||start<=last)&&result.length<10000){while(j+1<ms.length&&ms[j+1].tick<=start)j++;const m=ms[j];const span=Math.max(1,Math.min(Math.round(p.ppq*m.numerator*4/m.denominator),j+1<ms.length?ms[j+1].tick-start:Infinity));result.push({start,span,numerator:m.numerator,denominator:m.denominator});start+=span;}
 return result;
}
export function sectionNumbers(p:StudioBarsPattern,bs:ReturnType<typeof scoreMeasures>){
 let n=1;return bs.map(b=>{const number=n;const close=(p.studioMarkers??[]).some(m=>m.tick>=b.start&&m.tick<b.start+b.span&&(m.barline==='double'||m.barline==='final'||m.barline==='repeat-end'||m.barline==='repeat-both'||m.name==='𝄇'));n=close?1:n+1;return number;});
}
export function deleteBars<T extends StudioBarsPattern>(p:T,indices:number[]):T{
 const chosen=new Set(indices);const bs=scoreMeasures(p);const max=Math.max(-1,...indices);while(bs.length<=max&&bs.length<10000)bs.push(barAt(p,bs.length));
 const ranges=bs.filter((_,i)=>chosen.has(i));if(!ranges.length)return p;
 const removed=(t:number)=>ranges.some(b=>t>=b.start&&t<b.start+b.span);
 const shift=(t:number)=>t-ranges.reduce((n,b)=>n+Math.max(0,Math.min(t-b.start,b.span)),0);
 const remaining=bs.filter((_,i)=>!chosen.has(i));const changes:NonNullable<MidiPattern['meterChanges']>=[];let cursor=0;for(const b of remaining){const prev=changes[changes.length-1];if(!prev||prev.numerator!==b.numerator||prev.denominator!==b.denominator)changes.push({tick:cursor,numerator:b.numerator,denominator:b.denominator});cursor+=b.span;}
 const initial=changes[0]??{numerator:p.numerator,denominator:p.denominator,tick:0};
 const studioMarkers=(p.studioMarkers??[]).filter(m=>!removed(m.tick)&&!(m.endTick!==undefined&&(m.collapse&&ranges.some(b=>b.start<=m.endTick!&&b.start+b.span>m.tick)||m.spanKind==='tie'&&removed(m.endTick)))).map(m=>({...m,tick:shift(m.tick),endTick:m.endTick===undefined?undefined:shift(m.endTick)})).filter(m=>m.endTick===undefined||m.endTick>m.tick);
 return {...p,numerator:initial.numerator,denominator:initial.denominator,meterChanges:changes,notes:p.notes.filter(n=>!removed(n.tick)).map(n=>({...n,tick:shift(n.tick)})),studioMarkers,studioBarCount:Math.max(1,remaining.length)};
}

// Insert full empty measures at an existing bar boundary. Keep all later
// note onsets, annotations, and time-signature changes aligned.
export function insertBars<T extends StudioBarsPattern>(p:T,index:number,side:'before'|'after',count=1):T{
 const bs=scoreMeasures(p);
 if(!Number.isInteger(index)||index<0||index>=bs.length||!Number.isInteger(count)||count<1||bs.length+count>10000)return p;
 const source=bs[index],at=side==='after'?source.start+source.span:source.start;
 const span=Math.max(1,Math.round(p.ppq*source.numerator*4/source.denominator)),delta=span*count;
 const shift=(tick:number)=>tick>=at?tick+delta:tick;
 const original=meters(p);
 const following=original.filter(m=>m.tick<=at).at(-1)!;
 const changes=new Map(original.map(m=>[shift(m.tick),{...m,tick:shift(m.tick)}]));
 changes.set(at,{tick:at,numerator:source.numerator,denominator:source.denominator});
 // Restore the following meter even when its change was inherited rather
 // than explicitly recorded at this boundary.
 if(!changes.has(at+delta))changes.set(at+delta,{...following,tick:at+delta});
 const meterChanges=[...changes.values()].sort((a,b)=>a.tick-b.tick).filter((m,i,all)=>i===0||m.numerator!==all[i-1].numerator||m.denominator!==all[i-1].denominator);
 const initial=meterChanges[0];
 const studioMarkers=(p.studioMarkers??[]).map(m=>{
  let tick=shift(m.tick),endTick=m.endTick===undefined?undefined:shift(m.endTick);
  // Insert After extends the selected section, keeping its closing barline
  // at the end of the newly inserted bars; the next section's start shifts.
  if(side==='after'&&m.tick>=source.start&&m.tick<at&&(m.barline==='double'||m.barline==='final'||m.barline==='repeat-end'||m.barline==='repeat-both'||m.name==='𝄇'))tick=at+delta-1;
  if(side==='after'&&m.ending&&m.endTick===at-1)endTick=at+delta-1;
  // Inserting inside an existing collapsed group reveals the new bars.
  let collapse=m.collapse;
  if(collapse&&m.endTick!==undefined&&m.tick<at&&at<=m.endTick){
   const actual=bs.filter(b=>b.start>=m.tick&&b.start<=m.endTick!).length;
   collapse={...collapse,expanded:true,number:collapse.number===actual?actual+count:collapse.number};
  }
  return {...m,tick,endTick,collapse};
 }).sort((a,b)=>a.tick-b.tick);
 return {...p,numerator:initial.numerator,denominator:initial.denominator,meterChanges,notes:p.notes.map(n=>({...n,tick:shift(n.tick)})),studioMarkers,studioBarCount:bs.length+count};
}
