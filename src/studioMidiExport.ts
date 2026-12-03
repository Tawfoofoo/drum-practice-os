import type {MidiPattern} from './midi';
import {meters} from './studioMeter';
export function writeDrumMidi(p:MidiPattern):Uint8Array {
 const track:number[]=[];
 const vlq=(n:number)=>{if(!Number.isInteger(n)||n<0||n>0xfffffff)throw Error('MIDI delta out of range');const a=[n&127];while((n>>=7)>0)a.unshift((n&127)|128);return a;};
 const tempo=Math.max(1,Math.min(0xffffff,Math.round(60000000/p.bpm)));
 track.push(0,255,81,3,tempo>>16,(tempo>>8)&255,tempo&255);
 const events:{tick:number;off:boolean;pitch:number;velocity:number;meta?:number[]}[]=[];
 for(const m of meters(p))events.push({tick:m.tick,off:true,pitch:0,velocity:0,meta:[255,88,4,m.numerator,Math.log2(m.denominator),24,8]});
 for(const n of p.notes){const tick=Math.max(0,Math.round(n.tick));events.push({tick,off:false,pitch:n.pitch,velocity:n.velocity},{tick:tick+Math.max(1,Math.round(n.duration)),off:true,pitch:n.pitch,velocity:0});}
 events.sort((a,b)=>a.tick-b.tick||Number(b.off)-Number(a.off));
 let prev=0;for(const e of events){track.push(...vlq(e.tick-prev),...(e.meta??[e.off?0x89:0x99,e.pitch,e.off?0:Math.max(1,Math.min(127,e.velocity))]));prev=e.tick;}
 track.push(0,255,47,0);
 const out=new Uint8Array(22+track.length);const d=new DataView(out.buffer);
 d.setUint32(0,0x4d546864);d.setUint32(4,6);d.setUint16(8,0);d.setUint16(10,1);d.setUint16(12,p.ppq);d.setUint32(14,0x4d54726b);d.setUint32(18,track.length);out.set(track,22);return out;
}
