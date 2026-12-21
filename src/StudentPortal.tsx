import {useEffect,useState} from 'react';
import {Music2,Play,ArrowLeft,Upload} from 'lucide-react';
import type {MidiPattern} from './midi';
import {libraryBlob,importLibrary,type Course,type Session} from './practiceStorage';
import PracticePlayback from './PracticePlayback';

type SharedData={patterns:MidiPattern[];courses:Course[];sessions:Session[]};
const enc=new TextEncoder(),dec=new TextDecoder();
function b64(bytes:Uint8Array){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function un64(s:string){const raw=atob(s.replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(raw,c=>c.charCodeAt(0));}
async function key(password:string,salt:Uint8Array){const base=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:250000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
async function lock(text:string,password:string){if(!password)return JSON.stringify({version:1,plain:text});const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(password,salt),enc.encode(text));return JSON.stringify({version:1,salt:b64(salt),iv:b64(iv),cipher:b64(new Uint8Array(ciphertext))});}
async function unlock(text:string,password:string){const p=JSON.parse(text);if(p?.version!==1)throw Error('Unsupported share file');if(typeof p.plain==='string')return p.plain;if(typeof p.cipher!=='string'||!password)throw Error('Password required');return dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(p.iv)},await key(password,un64(p.salt)),un64(p.cipher)));}
const portalUrl=()=>{const u=new URL(location.href);u.search='?student=1';u.hash='';return u.toString();};
export async function sharePractice(patterns:MidiPattern[],courses:Course[],name:string){
 if(!patterns.length)throw Error('No visible exercises to share');
 const password=window.prompt('Optional password (leave blank for anyone with the link or file). Share the password separately.','');if(password===null)return '';
 if(password&&password.length<8)throw Error('Use at least 8 characters for the share password.');
 const data=await libraryBlob(patterns,courses),payload=await lock(await data.text(),password);
 const link=portalUrl()+'#lesson='+b64(enc.encode(payload));
 if(link.length<=7500){try{if(navigator.share){await navigator.share({title:name,url:link});return 'Shared practice link.';}await navigator.clipboard.writeText(link);return 'Practice link copied.';}catch(e){if(e instanceof Error&&e.name==='AbortError')return '';window.prompt('Copy student practice link',link);return 'Student link ready.';}}
 const file=new File([payload],(name.replace(/[^\p{L}\p{N} _-]/gu,'_')||'Practice')+'.drumcourse',{type:'application/octet-stream'});
 if(navigator.canShare?.({files:[file]})&&navigator.share){try{await navigator.share({title:name,files:[file],text:'Open the lesson file at '+portalUrl()});return 'Shared lesson file. Student opens it in My Practice.';}catch(e){if(e instanceof Error&&e.name==='AbortError')return '';}}
 const url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);window.prompt('Send the downloaded lesson file and this student page link',portalUrl());return 'Lesson file exported. Send the file and student page link.';
}
export default function StudentPortal(){
 const [data,setData]=useState<SharedData|null>(null),[selected,setSelected]=useState(''),[raw,setRaw]=useState(''),[password,setPassword]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 async function loadPayload(value:string,pw:string){setBusy(true);setNotice('');try{const text=await unlock(value,pw);const loaded=await importLibrary(new File([text],'lesson.json'));setData(loaded);setRaw('');setPassword('');setSelected('');}catch{setNotice('Unable to open lesson. Check the password or file.');}finally{setBusy(false);}}
 function receive(value:string){try{const parsed=JSON.parse(value);if(parsed.version!==1)throw Error();if(typeof parsed.plain==='string'){void loadPayload(value,'');}else{setRaw(value);setNotice('Enter the lesson password.');}}catch{setNotice('Invalid lesson file.');}}
 useEffect(()=>{const hash=location.hash;if(hash.startsWith('#lesson=')){try{receive(dec.decode(un64(hash.slice(8))));}catch{setNotice('Invalid lesson link.');}}},[]);
 const p=data?.patterns.find(p=>p.id===selected);
 const lessonCard=(pattern:MidiPattern)=><button key={pattern.id} className="secondary" style={{display:'flex',justifyContent:'space-between',width:'100%',margin:'6px 0',textAlign:'left'}} onClick={()=>setSelected(pattern.id)}><span>{pattern.name} · {pattern.bpm} BPM</span><Play size={18}/></button>;
 return <div className="app practice-ui"><header className="header"><div className="brand"><div className="brand-icon"><Music2 size={24}/></div><div><h1>Drum Practice OS</h1><p>Student Practice</p></div></div></header><main className="stack"><h2>My Practice</h2>{p?<section className="panel"><button className="secondary" onClick={()=>setSelected('')}><ArrowLeft size={16}/> My Practice</button><h2>{p.name}</h2><PracticePlayback key={p.id} pattern={p} readOnly sharedSession={data?.sessions.find(s=>s.id===p.id)??null}/></section>:data?<>{data.courses.map(c=><section key={c.id} className="panel"><h3>{c.title}</h3>{c.lessons.map(l=><div key={l.id}><h4>{l.title}</h4>{l.description&&<p>{l.description}</p>}{l.patternIds.map(id=>data.patterns.find(p=>p.id===id)).filter((p):p is MidiPattern=>!!p).map(lessonCard)}</div>)}</section>)}{data.patterns.filter(p=>!data.courses.some(c=>c.lessons.some(l=>l.patternIds.includes(p.id)))).map(lessonCard)}</>:<section className="panel"><p>Open the exercise or course shared by your teacher.</p><label className="practice-upload"><Upload size={16}/> Open lesson file<input type="file" accept=".drumcourse" disabled={busy} onChange={async e=>{const f=e.target.files?.[0];if(f)receive(await f.text());e.target.value='';}}/></label>{raw&&<><label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)}/></label><button className="primary" disabled={busy||!password} onClick={()=>void loadPayload(raw,password)}>Open lesson</button></>}{notice&&<p role="status">{notice}</p>}</section>}</main></div>;
}
