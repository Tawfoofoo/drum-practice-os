import type {MidiPattern} from './midi';
export type Meter={tick:number;numerator:number;denominator:number};
export function meters(p:MidiPattern):Meter[]{
 const map=new Map<number,Meter>([[0,{tick:0,numerator:p.numerator,denominator:p.denominator}]]);
 for(const m of p.meterChanges??[])if(Number.isSafeInteger(m.tick)&&m.tick>=0&&Number.isInteger(m.numerator)&&m.numerator>=1&&m.numerator<=32&&[1,2,4,8,16,32,64].includes(m.denominator))map.set(m.tick,m);
 return [...map.values()].sort((a,b)=>a.tick-b.tick);
}
export function barAt(p:MidiPattern,index:number){
 const ms=meters(p);let start=0,j=0;
 for(let i=0;i<=index;i++){while(j+1<ms.length&&ms[j+1].tick<=start)j++;const m=ms[j];const span=Math.max(1,Math.min(Math.round(p.ppq*m.numerator*4/m.denominator),j+1<ms.length?ms[j+1].tick-start:Infinity));if(i===index)return {...m,start,span};start+=span;}
 throw Error('Invalid bar');
}
export function changeMeter(p:MidiPattern,index:number,numerator:number,denominator:number,oneBar:boolean):MidiPattern{
 const b=barAt(p,index),ms=meters(p).filter(m=>m.tick!==b.start);
 ms.push({tick:b.start,numerator,denominator});
 if(oneBar){const end=b.start+Math.round(p.ppq*numerator*4/denominator);const next=meters(p).find(m=>m.tick>b.start);if(!next||next.tick>end)ms.push({tick:end,numerator:b.numerator,denominator:b.denominator});}
 const initial=ms.find(m=>m.tick===0)!;return {...p,numerator:initial.numerator,denominator:initial.denominator,meterChanges:ms.sort((a,b)=>a.tick-b.tick)};
}
