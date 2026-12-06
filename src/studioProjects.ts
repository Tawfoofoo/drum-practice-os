export type ProjectFolder={id:string;name:string};
export type ProjectEntry<T>={project:T;folderId:string;updatedAt:number};
export type ProjectLibrary<T>={folders:ProjectFolder[];entries:ProjectEntry<T>[]};
const database='drum-studio-projects-v1';
async function openDb():Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{const request=indexedDB.open(database,1);request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('library'))request.result.createObjectStore('library');};request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error??Error('Could not open project storage'));request.onblocked=()=>reject(Error('Project storage blocked. Close other Drum Studio tabs.'));});
}
export async function writeProjects<T>(library:ProjectLibrary<T>):Promise<void>{
 const db=await openDb();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction('library','readwrite');tx.objectStore('library').put(library,'projects');tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error??Error('Could not save project'));tx.onabort=()=>reject(tx.error??Error('Project save cancelled'));});}finally{db.close();}
}
export async function readProjects<T extends {id:string} >():Promise<ProjectLibrary<T>>{
 const db=await openDb();let saved:ProjectLibrary<T>|undefined;try{saved=await new Promise((resolve,reject)=>{const req=db.transaction('library','readonly').objectStore('library').get('projects');req.onsuccess=()=>resolve(req.result as ProjectLibrary<T>|undefined);req.onerror=()=>reject(req.error);});}finally{db.close();}
 if(saved&&Array.isArray(saved.folders)&&Array.isArray(saved.entries))return saved;
 let old:T[]=[];try{const value=JSON.parse(localStorage.getItem('drum.studio.recent.v1')||'[]');if(Array.isArray(value))old=value.filter(p=>p&&typeof p.id==='string');}catch{/* Keep legacy data untouched. */}
 const initial:ProjectLibrary<T>={folders:[{id:'default',name:'My Projects'}],entries:old.map(project=>({project,folderId:'default',updatedAt:0}))};
 await writeProjects(initial);return initial;
}
