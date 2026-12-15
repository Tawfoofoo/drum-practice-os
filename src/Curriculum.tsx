import { useEffect, useRef, useState } from 'react';
import { Upload, Plus, Trash2, Save, Play, ArrowLeft, Share2 } from 'lucide-react';
import { parseMidi, type MidiPattern } from './midi';

import PracticePlayback from './PracticePlayback';
import AudioInputTest from './AudioInputTest';
import StudentSharePanel from './StudentSharePanel';
import type { ShareScope } from './studentShare';
import {exportLibrary,importLibrary,writeSessions,type Course} from './practiceStorage';



const COURSE_KEY = 'drum.curriculum.v2';
const MIDI_KEY = 'drum.midi.v2';
const uid = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;

function stored<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; }
  catch { return fallback; }
}

export default function Curriculum() {
  const [patterns, setPatterns] = useState<MidiPattern[]>(() => stored<MidiPattern[]>(MIDI_KEY, []));
  const [courses, setCourses] = useState<Course[]>(() => stored(COURSE_KEY, []));
  const [selectedId, setSelectedId] = useState<string>('');
  const [screen,setScreen]=useState<'courses'|'library'|'playback'>('courses'),[editing,setEditing]=useState(false),[opening,setOpening]=useState(false);
  const [lessonTarget,setLessonTarget]=useState('');
  const [message, setMessage] = useState('');
  const [shareScope,setShareScope]=useState<ShareScope|null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const backupRef=useRef<HTMLInputElement>(null),saveRef=useRef<(()=>Promise<boolean>)|null>(null);
  const [backupBusy,setBackupBusy]=useState(false),[restoreEpoch,setRestoreEpoch]=useState(0);
  async function backup(){setBackupBusy(true);try{if(!await persistCurrent())return;await exportLibrary(patterns,courses);setMessage('Backup exported with the latest saved project and practice settings.');}catch(e){setMessage('Backup failed: '+String(e));}finally{setBackupBusy(false);}}
  async function restore(file?:File){if(!file)return;setBackupBusy(true);try{const data=await importLibrary(file);if(!confirm('Merge backup? Matching IDs will be replaced. Export current library first if needed.'))return;const merge=<T extends {id:string}>(a:T[],b:T[])=>Array.from(new Map([...a,...b].map(x=>[x.id,x])).values());const nextP=merge(patterns,data.patterns),nextC=merge(courses,data.courses);const beforeP=localStorage.getItem(MIDI_KEY),beforeC=localStorage.getItem(COURSE_KEY);try{localStorage.setItem(MIDI_KEY,JSON.stringify(nextP));localStorage.setItem(COURSE_KEY,JSON.stringify(nextC));await writeSessions(data.sessions);}catch(e){if(beforeP===null)localStorage.removeItem(MIDI_KEY);else localStorage.setItem(MIDI_KEY,beforeP);if(beforeC===null)localStorage.removeItem(COURSE_KEY);else localStorage.setItem(COURSE_KEY,beforeC);throw e;}setPatterns(nextP);setCourses(nextC);setRestoreEpoch(v=>v+1);setMessage('Library restored');}catch(e){setMessage('Restore failed: '+String(e));}finally{setBackupBusy(false);if(backupRef.current)backupRef.current.value='';}}


  useEffect(() => {try{localStorage.setItem(MIDI_KEY,JSON.stringify(patterns));}catch(e){setMessage('MIDI save failed: '+String(e));}},[patterns]);
  useEffect(() => {try{localStorage.setItem(COURSE_KEY,JSON.stringify(courses));}catch(e){setMessage('Course save failed: '+String(e));}},[courses]);
  const selected = patterns.find(p => p.id === selectedId) ?? patterns[0];
  const activeLesson=courses.flatMap(c=>c.lessons.map(l=>({c,l}))).find(({c,l})=>c.id+'|'+l.id===lessonTarget);
  async function persistCurrent(){try{if(screen==='library'&&selected){if(!saveRef.current||!await saveRef.current()){setMessage('Stop playback and wait for the project to finish saving.');return false;}}localStorage.setItem(MIDI_KEY,JSON.stringify(patterns));localStorage.setItem(COURSE_KEY,JSON.stringify(courses));return true;}catch(e){setMessage('Project save failed: '+String(e));return false;}}
  async function navigate(next:'courses'|'library'|'playback',patternId?:string,edit=false,target?:string){if(opening)return;setOpening(true);try{if(screen===next&&!patternId&&target===undefined)return;if(!await persistCurrent())return;if(patternId)setSelectedId(patternId);if(target!==undefined)setLessonTarget(target);setEditing(edit);setScreen(next);window.scrollTo({top:0,behavior:'auto'});}finally{setOpening(false);}}
  async function saveProject(){if(opening)return;setOpening(true);try{if(!await persistCurrent())return;setMessage('Project saved: '+(selected?.name??''));}finally{setOpening(false);}}

  async function newProject() {
    if(opening||backupBusy)return;
    const name=prompt('New project name','Untitled');
    if(name===null)return;
    setOpening(true);
    try{
      if(!await persistCurrent())return;
      const project:MidiPattern&{studioBarCount:number}={id:uid(),name:name.trim()||'Untitled',ppq:480,bpm:100,numerator:4,denominator:4,notes:[],source:'new',studioBarCount:4};
      const next=[...patterns,project];
      localStorage.setItem(MIDI_KEY,JSON.stringify(next));
      setPatterns(next);setSelectedId(project.id);setEditing(false);setScreen('library');
      if(screen==='courses')setLessonTarget('');
      setMessage('Created project: '+project.name);window.scrollTo({top:0,behavior:'auto'});
    }catch(e){setMessage('New project failed: '+String(e));}finally{setOpening(false);}
  }

  async function importMidi(file?: File) {
    if (!file) return;
    try {
      if(!await persistCurrent())return;
      if (file.size > 5_000_000) throw new Error('MIDI file must not exceed 5 MB.');
      const pattern = parseMidi(await file.arrayBuffer(), file.name);
      setPatterns(old => [...old, pattern]);
      setSelectedId(pattern.id);setEditing(true);
      setMessage(`Imported ${pattern.name} (${pattern.notes.length} notes)`);
    } catch (e) { setMessage(e instanceof Error ? e.message : 'MIDI import failed.'); }
    finally { if (fileRef.current) fileRef.current.value = ''; }
  }

  function addCourse() {
    const title = prompt('New course name');
    if (!title?.trim()) return;
    setCourses(old => [...old, { id: uid(), title: title.trim(), lessons: [] }]);
  }
  function addLesson(courseId: string) {
    const title = prompt('New lesson name');
    if (!title?.trim()) return;
    setCourses(old => old.map(c => c.id === courseId
      ? { ...c, lessons: [...c.lessons, { id: uid(), title: title.trim(), description: '', patternIds: [] }] }
      : c));
  }
  function createTarget() {
    const courseName=prompt('New course name'); if(!courseName?.trim())return;
    const lessonName=prompt('New lesson name','Lesson 01'); if(!lessonName?.trim())return;
    const courseId=uid(),lessonId=uid();
    setCourses(old=>[...old,{id:courseId,title:courseName.trim(),lessons:[{id:lessonId,title:lessonName.trim(),description:'',patternIds:[]}]}]);
    setLessonTarget(courseId+'|'+lessonId);
  }
  function togglePattern(courseId: string, lessonId: string, patternId: string) {
    setCourses(old => old.map(c => c.id !== courseId ? c : {
      ...c, lessons: c.lessons.map(l => l.id !== lessonId ? l : {
        ...l, patternIds: l.patternIds.includes(patternId)
          ? l.patternIds.filter(id => id !== patternId)
          : [...l.patternIds, patternId]
      })
    }));
  }

  if(shareScope)return <StudentSharePanel scope={shareScope} courses={courses} patterns={patterns} close={()=>setShareScope(null)}/>;
  return <div className="stack">
    <section className="panel">
      <div className="section-head"><h2>Courses & Projects</h2><span>{courses.length} courses · {patterns.length} projects</span></div>
      <div className="practice-transport" style={{justifyContent:'flex-start',gap:8}}>
        <button className="secondary" aria-pressed={screen!=='library'} disabled={opening||backupBusy} onClick={()=>void navigate('courses')}>Courses</button>
        <button className="secondary" aria-pressed={screen==='library'} disabled={opening||backupBusy} onClick={()=>void navigate('library',undefined,false,'')}>Projects</button>
        {screen==='library'&&<button className="primary" disabled={opening||backupBusy} onClick={()=>void newProject()}><Plus size={18}/> New Project</button>}
      </div>
      {screen!=='playback'&&<details className="practice-details"><summary>Library backup</summary><div className="practice-transport"><button className="secondary" disabled={opening||backupBusy} onClick={()=>void backup()}>Export Backup</button><button className="secondary" disabled={opening||backupBusy} onClick={()=>backupRef.current?.click()}>Restore Backup</button></div><input ref={backupRef} type="file" accept=".json,application/json" className="hidden-input" onChange={e=>void restore(e.target.files?.[0])}/></details>}
      {message&&<p role="status">{message}</p>}
    </section>
    {screen==='playback'&&selected&&<section className="panel">
      <div className="section-head"><button className="secondary" onClick={()=>void navigate('courses')}><ArrowLeft size={16}/> Back to Courses</button><small>Playback only</small></div>
      {activeLesson&&<p className="hint">{activeLesson.c.title} / {activeLesson.l.title}</p>}
      <h2>{selected.name}</h2><p className="hint">{selected.bpm} BPM · {selected.numerator}/{selected.denominator}</p>
      <PracticePlayback key={`course-player-${selected.id}-${lessonTarget}`} pattern={selected} readOnly />
      <details className="practice-details"><summary>Drum detection · Acoustic practice & audio input</summary><AudioInputTest key={`course-input-${selected.id}`} pattern={selected}/></details>
    </section>}
    {screen==='library'&&<section className="panel">
      <div className="section-head"><h2>Projects</h2><span>{patterns.length} patterns</span></div>
      <p className="hint">Create a new project or import MIDI from Logic Pro to create exercises and display drum notation.</p>
      <input ref={fileRef} type="file" accept=".mid,.midi,audio/midi" className="hidden-input"
        onChange={e => void importMidi(e.target.files?.[0])} />
      <button className="primary" disabled={opening||backupBusy} onClick={() => fileRef.current?.click()}><Upload size={18}/> Import MIDI</button>
      <div className="practice-transport">{selected&&<button className="primary" disabled={opening||backupBusy} onClick={()=>void saveProject()}><Save size={16}/> Save</button>}</div>{activeLesson&&<p className="hint">{activeLesson.c.title} / {activeLesson.l.title} · Changes update the linked project.</p>}
      {patterns.length > 0 && <label>Select MIDI exercise
        <select value={selected?.id ?? ''} disabled={opening||backupBusy} onChange={e => void navigate("library",e.target.value,false,"")}>
          {patterns.map(p => <option key={p.id} value={p.id}>{p.name} · {p.bpm} BPM</option>)}
        </select>
      </label>}
      {selected && <>
        <p><strong>{selected.name}</strong> · {selected.bpm} BPM · {selected.numerator}/{selected.denominator} · {selected.notes.length} notes</p>
        <PracticePlayback key={`player-${selected.id}-${restoreEpoch}-${editing?"edit":"open"}`} initialEditing={editing} pattern={selected} onPatternChange={next=>setPatterns(old=>old.map(p=>p.id===next.id?next:p))} saveRef={saveRef} />
        <div style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:8,margin:'12px 0'}}><select aria-label="Course and lesson" value={lessonTarget} onChange={e=>setLessonTarget(e.target.value)}><option value="">Choose course / lesson</option>{courses.flatMap(c=>c.lessons.map(l=><option key={c.id+'|'+l.id} value={c.id+'|'+l.id}>{c.title} / {l.title}</option>))}</select><button className="primary" disabled={!lessonTarget||backupBusy} onClick={async()=>{const [courseId,lessonId]=lessonTarget.split('|');if(!courses.some(c=>c.id===courseId&&c.lessons.some(l=>l.id===lessonId)))return;if(!saveRef.current||!await saveRef.current()){setMessage('Stop playback before adding this project to a course.');return;}setCourses(old=>old.map(c=>c.id!==courseId?c:{...c,lessons:c.lessons.map(l=>l.id!==lessonId?l:{...l,patternIds:[...new Set([...l.patternIds,selected.id])]})}));setMessage('Saved to course lesson: '+selected.name);}}><Save size={18}/> Save to Course</button><button className="secondary" disabled={opening||backupBusy} onClick={createTarget}><Plus size={16}/> New Course / Lesson</button></div>
        <p className="hint">Score Preview · Fit to screen</p>
        <button className="secondary" onClick={() => {
          if (!confirm(`Delete MIDI ${selected.name}? Lesson links will also be removed.`)) return;
          setPatterns(old => old.filter(p => p.id !== selected.id));
          setCourses(old => old.map(c => ({ ...c, lessons: c.lessons.map(l => ({ ...l, patternIds: l.patternIds.filter(id => id !== selected.id) })) })));
          setSelectedId('');
        }}><Trash2 size={18}/> Delete MIDI</button>
      </>}
    </section>}
    {screen==="courses"&&<section className="panel">
      <div className="section-head"><h2>Courses & Lessons</h2><button className="primary" onClick={addCourse}><Plus size={18}/> Course</button></div>
      {courses.length === 0 && <p className="hint">No courses yet. Select + Course to get started.</p>}
      {courses.map(course => <article key={course.id} className="panel">
        <div className="section-head"><h3>{course.title}</h3><div style={{display:"flex",gap:6,flexWrap:"wrap"}}><button className="secondary" onClick={()=>setShareScope({kind:"course",courseId:course.id})}><Share2 size={16}/> Share</button><button className="secondary" onClick={() => addLesson(course.id)}><Plus size={18}/> Lesson</button></div></div>
        {course.lessons.map(lesson => <div key={lesson.id} style={{ marginTop: 16 }}>
          <div className="section-head"><h4>{lesson.title}</h4><button className="secondary" onClick={()=>setShareScope({kind:"lesson",courseId:course.id,lessonId:lesson.id})}><Share2 size={14}/> Share Lesson</button></div>
          <details><summary>Lesson details & management</summary><label>Lesson description
            <textarea value={lesson.description} onChange={e => setCourses(old => old.map(c => c.id !== course.id ? c : {
              ...c, lessons: c.lessons.map(l => l.id === lesson.id ? { ...l, description: e.target.value } : l)
            }))} placeholder="Practice goals and details" />
          </label></details>
          <div className="stack" style={{gap:6,margin:'10px 0'}}>{lesson.patternIds.map(id=>{const project=patterns.find(p=>p.id===id);return project?<div key={id} style={{display:'flex',alignItems:'center',gap:6,border:'1px solid #454d58',borderRadius:8,padding:8,flexWrap:'wrap'}}><div style={{flex:'1 1 130px'}}><strong>{project.name}</strong><div className="hint">{project.bpm} BPM · {project.numerator}/{project.denominator}</div></div><button className="secondary" disabled={opening||backupBusy} style={{padding:'6px 10px'}} onClick={()=>void navigate('playback',id,false,course.id+'|'+lesson.id)}><Play size={14}/> Practice</button><button className="secondary" aria-label={"Share "+project.name} title="Share exercise" onClick={()=>setShareScope({kind:"exercise",courseId:course.id,lessonId:lesson.id,patternId:id})}><Share2 size={14}/></button></div>:<small key={id}>Missing linked project · restore a library backup</small>;})}{!lesson.patternIds.length&&<p className="hint">No projects in this lesson.</p>}</div>
          <details><summary>Manage linked projects</summary><button className="secondary" disabled={opening||backupBusy} onClick={()=>void navigate('library',undefined,false,course.id+'|'+lesson.id)}><Plus size={16}/> Add Project</button><p className="hint">Link existing projects to this lesson.</p>
          {patterns.length === 0 ? <p className="hint">Create a new project or import MIDI first.</p> : patterns.map(pattern =>
            <label key={pattern.id} className="checkline" style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
              <input type="checkbox" checked={lesson.patternIds.includes(pattern.id)}
                onChange={() => togglePattern(course.id, lesson.id, pattern.id)} />
              {pattern.name} · {pattern.bpm} BPM
            </label>
          )}
          </details><small>Linked: {lesson.patternIds.filter(id => patterns.some(p => p.id === id)).length} projects</small>
        </div>)}
      </article>)}
    </section>}
  </div>;
}
