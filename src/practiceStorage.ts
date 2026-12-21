import type {MidiPattern} from './midi';
export type SavedTrack={name:string;duration:number;trimIn:number;trimOut:number;offset:number;volume:number;mute:boolean;blob:Blob|null};
export type Session={id:string;version:1;tracks:SavedTrack[];bpm:number;sourceBpm:number;midiOffset:number;midiMute:boolean;loop:boolean;click:boolean;follow:boolean;inferGrace:boolean;solos:boolean[];midiVolume:number;clickVolume:number};
export type Course={id:string;title:string;hidden?:boolean;lessons:{id:string;title:string;description:string;patternIds:string[]}[]};
type Portable=Omit<Session,'tracks'>&{tracks:(Omit<SavedTrack,'blob'>&{audio:string|null})[]};
const DB='drum.practice.sessions',STORE='sessions';
function open():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const q=indexedDB.open(DB,1);q.onupgradeneeded=()=>{if(!q.result.objectStoreNames.contains(STORE))q.result.createObjectStore(STORE,{keyPath:'id'});};q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);q.onblocked=()=>reject(Error('Storage blocked'));});}
async function read<T>(fn:(s:IDBObjectStore)=>IDBRequest<T>):Promise<T>{const db=await open();try{return await new Promise<T>((resolve,reject)=>{const tx=db.transaction(STORE,'readonly');const q=fn(tx.objectStore(STORE));q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);tx.onabort=()=>reject(tx.error);});}finally{db.close();}}
export const readSession=(id:string)=>read<Session|undefined>(s=>s.get(id));
export async function writeSessions(records:Session[]){if(!records.length)return;const db=await open();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite');tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('Save aborted'));tx.onerror=()=>reject(tx.error);try{records.forEach(r=>tx.objectStore(STORE).put(r));}catch(e){tx.abort();reject(e);}});}finally{db.close();}}
const dataURL=(b:Blob)=>new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=()=>reject(r.error);r.readAsDataURL(b);});
function decode(s:string){const m=/^data:([^;,]*);base64,([A-Za-z0-9+/=]*)$/.exec(s);if(!m)throw Error('Invalid audio');const raw=atob(m[2]);return new Blob([Uint8Array.from(raw,c=>c.charCodeAt(0))],{type:m[1]});}
export async function libraryBlob(patterns:MidiPattern[],courses:Course[]){
 const ids=new Set(patterns.map(p=>p.id)),all=await read<Session[]>(s=>s.getAll());
 const sessions:Portable[]=await Promise.all(all.filter(s=>ids.has(s.id)).map(async s=>({...s,tracks:await Promise.all(s.tracks.map(async({blob,...t})=>({...t,audio:blob?await dataURL(blob):null})))})));
 return new Blob([JSON.stringify({format:'drum-os-library',schemaVersion:1,patterns,courses,sessions})],{type:'application/json'});
}
export async function exportLibrary(patterns:MidiPattern[],courses:Course[]){
 const url=URL.createObjectURL(await libraryBlob(patterns,courses));const a=document.createElement('a');a.href=url;a.download='drum-os-library-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
const finite=(n:unknown)=>typeof n==='number'&&Number.isFinite(n),id=(n:unknown)=>typeof n==='string'&&n.length>0,bool=(n:unknown)=>typeof n==='boolean';
export async function importLibrary(file:File):Promise<{patterns:MidiPattern[];courses:Course[];sessions:Session[]}>{
 const b=JSON.parse(await file.text());
 if(b?.format!=='drum-os-library'||b.schemaVersion!==1||!Array.isArray(b.patterns)||!Array.isArray(b.courses)||!Array.isArray(b.sessions))throw Error('Unsupported backup version');
 if(!b.patterns.every((p:MidiPattern)=>p&&id(p.id)&&typeof p.name==='string'&&[p.ppq,p.bpm,p.numerator,p.denominator].every(n=>finite(n)&&n>0)&&Array.isArray(p.notes)&&p.notes.every(n=>n&&[n.tick,n.duration,n.pitch,n.velocity].every(finite)&&n.tick>=0&&n.duration>0&&n.pitch>=0&&n.pitch<=127&&n.velocity>=0&&n.velocity<=127&&(!n.sticking||['R','L','K','R/l','L/r'].includes(n.sticking)))))throw Error('Invalid MIDI data');
 if(!b.courses.every((c:Course)=>c&&id(c.id)&&typeof c.title==='string'&&Array.isArray(c.lessons)&&c.lessons.every(l=>l&&id(l.id)&&typeof l.title==='string'&&typeof l.description==='string'&&Array.isArray(l.patternIds)&&l.patternIds.every(id))))throw Error('Invalid course data');
 const ids=new Set(b.patterns.map((p:MidiPattern)=>p.id));if(ids.size!==b.patterns.length||new Set(b.courses.map((c:Course)=>c.id)).size!==b.courses.length)throw Error('Duplicate IDs');
 const sessions:Session[]=b.sessions.map((s:Portable)=>{if(!s||!ids.has(s.id)||s.version!==1||!Array.isArray(s.tracks)||s.tracks.length!==2||!Array.isArray(s.solos)||s.solos.length!==4||!s.solos.every(bool)||![s.bpm,s.sourceBpm,s.midiOffset,s.midiVolume,s.clickVolume].every(finite)||s.bpm<20||s.bpm>400||s.sourceBpm<20||s.sourceBpm>400||![s.midiMute,s.loop,s.click,s.follow,s.inferGrace].every(bool))throw Error('Invalid practice data');return {...s,tracks:s.tracks.map(({audio,...t})=>{if(typeof t.name!=='string'||![t.duration,t.trimIn,t.trimOut,t.offset,t.volume].every(finite)||t.duration<0||t.trimIn<0||t.trimOut<0||t.volume<0||t.volume>1||!bool(t.mute)||(audio!==null&&typeof audio!=='string'))throw Error('Invalid track');return {...t,blob:audio?decode(audio):null};})};});
 return {patterns:b.patterns,courses:b.courses,sessions};
}
