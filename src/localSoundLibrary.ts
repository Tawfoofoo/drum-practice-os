// Private, on-device Sound Library importer. No sample is uploaded or fetched remotely.
type ZipEntry={method:number;size:number;packed:number;offset:number};
export type SoundSample={path:string;velocity:[number,number];round_robin:number;sha256?:string};
export type SoundInstrument={id:string;samples:SoundSample[]};
export type SoundKit={id:string;name:string;instruments:SoundInstrument[]};
type Manifest={schema:string;name:string;default_kit:string;kits:SoundKit[]};
const DB='drum.sound.library.v3',STORE='local',KEY='archive';
const MAX=450*1024*1024;
function openDB():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const q=indexedDB.open(DB,1);q.onupgradeneeded=()=>q.result.createObjectStore(STORE);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});}
async function savedArchive():Promise<Blob|undefined>{const db=await openDB();return new Promise((resolve,reject)=>{const t=db.transaction(STORE,'readonly'),q=t.objectStore(STORE).get(KEY);q.onsuccess=()=>resolve(q.result instanceof Blob?q.result:undefined);q.onerror=()=>reject(q.error);t.oncomplete=()=>db.close();t.onabort=()=>{db.close();reject(t.error);};});}
async function saveArchive(blob:Blob){const db=await openDB();await new Promise<void>((resolve,reject)=>{const t=db.transaction(STORE,'readwrite');t.objectStore(STORE).put(blob,KEY);t.oncomplete=()=>{db.close();resolve();};t.onabort=()=>{db.close();reject(t.error||Error('Local storage full'));};t.onerror=()=>reject(t.error);});}
const view=async(b:Blob)=>new DataView(await b.arrayBuffer());
const decoder=new TextDecoder();
export class LocalSoundLibrary {
 private entries=new Map<string,ZipEntry>();
 manifest!:Manifest;
 private constructor(private archive:Blob){}
 static async read(archive:Blob){
  if(archive.size<22||archive.size>MAX)throw Error('Expected a Sound Library ZIP under 450 MB');
  const lib=new LocalSoundLibrary(archive),tailOffset=Math.max(0,archive.size-65557),tail=await view(archive.slice(tailOffset));
  let end=-1;for(let i=tail.byteLength-22;i>=0;i--){if(tail.getUint32(i,true)===0x06054b50&&i+22+tail.getUint16(i+20,true)===tail.byteLength){end=i;break;}}
  if(end<0||tail.getUint16(end+4,true)||tail.getUint16(end+6,true))throw Error('Invalid or split ZIP');
  const count=tail.getUint16(end+10,true),length=tail.getUint32(end+12,true),offset=tail.getUint32(end+16,true);
  if(!count||count>5000||length>8*1024*1024||offset+length>tailOffset+end)throw Error('Unsupported ZIP directory');
  const central=await view(archive.slice(offset,offset+length));let pos=0;
  for(let n=0;n<count;n++){
   if(pos+46>length||central.getUint32(pos,true)!==0x02014b50)throw Error('Invalid ZIP entry');
   const flags=central.getUint16(pos+8,true),method=central.getUint16(pos+10,true),packed=central.getUint32(pos+20,true),size=central.getUint32(pos+24,true),nl=central.getUint16(pos+28,true),extra=central.getUint16(pos+30,true),comment=central.getUint16(pos+32,true),local=central.getUint32(pos+42,true);
   if(pos+46+nl+extra+comment>length||local+30>offset||(flags&1))throw Error('Invalid or encrypted ZIP entry');
   const name=decoder.decode(new Uint8Array(central.buffer,pos+46,nl));pos+=46+nl+extra+comment;
   if(lib.entries.has(name))throw Error('Duplicate ZIP entry');
   lib.entries.set(name,{method,size,packed,offset:local});
  }
  const raw=JSON.parse(decoder.decode(await lib.bytes('manifest.json',2*1024*1024))) as Manifest;
  if(raw.schema!=='drum-os-sound-library/1.0'||!Array.isArray(raw.kits)||!raw.kits.length||raw.kits.length>30)throw Error('Unsupported Sound Library manifest');
  const kitIds=new Set<string>();let total=0;
  for(const kit of raw.kits){
   if(typeof kit.id!=='string'||typeof kit.name!=='string'||kitIds.has(kit.id)||!Array.isArray(kit.instruments)||kit.instruments.length>100)throw Error('Invalid kit');
   kitIds.add(kit.id);const ids=new Set<string>();
   for(const inst of kit.instruments){
    if(typeof inst.id!=='string'||ids.has(inst.id)||!Array.isArray(inst.samples)||!inst.samples.length||inst.samples.length>64)throw Error('Invalid instrument');
    ids.add(inst.id);
    for(const s of inst.samples){
     const e=lib.entries.get(s.path);
     if(typeof s.path!=='string'||!s.path.startsWith('kits/'+kit.id+'/')||!s.path.toLowerCase().endsWith('.wav')||!e||e.size<44||e.size>20*1024*1024||![0,8].includes(e.method)||!Array.isArray(s.velocity)||s.velocity.length!==2||!s.velocity.every(v=>Number.isInteger(v)&&v>=1&&v<=127)||s.velocity[0]>s.velocity[1]||!Number.isInteger(s.round_robin))throw Error('Invalid sample: '+s.path);
     total++;
    }
   }
  }
  if(!total||total>3000||!kitIds.has(raw.default_kit))throw Error('Invalid library');
  lib.manifest=raw;return lib;
 }
 async bytes(path:string,max=20*1024*1024):Promise<ArrayBuffer>{
  const e=this.entries.get(path);if(!e||e.size>max||e.packed>MAX)throw Error('Missing or oversized ZIP entry: '+path);
  const h=await view(this.archive.slice(e.offset,e.offset+30));
  if(h.getUint32(0,true)!==0x04034b50||h.getUint16(8,true)!==e.method)throw Error('Invalid ZIP local header');
  const start=e.offset+30+h.getUint16(26,true)+h.getUint16(28,true);
  if(start+e.packed>this.archive.size)throw Error('Truncated ZIP');
  const blob=this.archive.slice(start,start+e.packed);
  let out:ArrayBuffer;
  if(e.method===0){out=await blob.arrayBuffer();}
  else if(e.method===8){
   if(typeof DecompressionStream==='undefined')throw Error('ZIP decompression unsupported. Update Safari or Chrome.');
   const stream=blob.stream().pipeThrough(new DecompressionStream('deflate-raw' as CompressionFormat)),reader=stream.getReader(),data=new Uint8Array(e.size);let pos=0;
   try{while(true){const v=await reader.read();if(v.done)break;if(pos+v.value.byteLength>data.length)throw Error('Invalid ZIP expanded size');data.set(v.value,pos);pos+=v.value.byteLength;}if(pos!==data.length)throw Error('Truncated ZIP entry');}finally{await reader.cancel().catch(()=>{});}
   out=data.buffer;
  }else throw Error('Unsupported ZIP compression');
  if(out.byteLength!==e.size)throw Error('ZIP size mismatch');return out;
 }
 async sample(s:SoundSample){const data=await this.bytes(s.path);if(s.sha256&&globalThis.crypto?.subtle){const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');if(hash!==s.sha256.toLowerCase())throw Error('Sample checksum mismatch: '+s.path);}return data;}
}
export async function restoreSoundLibrary(){const blob=await savedArchive();return blob?LocalSoundLibrary.read(blob):null;}
export async function importSoundLibrary(file:File){const lib=await LocalSoundLibrary.read(file);const first=lib.manifest.kits[0].instruments[0]?.samples[0];if(!first)throw Error('Empty kit');await lib.sample(first);await saveArchive(file);return lib;}
const mapping:Record<number,string[]>={35:['kick'],36:['kick'],37:['cross_stick'],38:['snare','brush_hit'],39:['hand_clap','clap'],41:['floor_tom_2','floor_tom'],42:['closed_hihat'],43:['floor_tom_1','floor_tom'],44:['pedal_hihat'],45:['floor_tom_1','floor_tom'],46:['open_hihat'],47:['tom_2','rack_tom'],48:['tom_1','rack_tom'],49:['crash_1','crash'],50:['tom_1','rack_tom'],51:['ride_bow','ride'],53:['ride_bell'],55:['splash'],56:['cowbell','cow_bell'],57:['crash_2','crash'],59:['ride_edge','ride_bow','ride']};
export function instrumentFor(kit:SoundKit,pitch:number){return (mapping[pitch]||[]).map(id=>kit.instruments.find(x=>x.id===id)).find(Boolean);}
export function velocitySamples(inst:SoundInstrument,velocity:number){const matching=inst.samples.filter(s=>velocity>=s.velocity[0]&&velocity<=s.velocity[1]);return matching.length?matching:inst.samples.slice().sort((a,b)=>Math.abs((a.velocity[0]+a.velocity[1])/2-velocity)-Math.abs((b.velocity[0]+b.velocity[1])/2-velocity)).slice(0,1);}
