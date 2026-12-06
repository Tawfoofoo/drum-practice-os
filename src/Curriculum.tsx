import { useEffect, useRef, useState } from 'react';
import { Play, Square, Repeat, Volume2, VolumeX, Upload, Plus, Trash2, Music2, Save } from 'lucide-react';
import { parseMidi, type MidiPattern } from './midi';

import DrumScore from './DrumScore';
import AudioInputTest from './AudioInputTest';
import { SamplePlayer, SAMPLE_MAP } from './samplePlayer';

function ExercisePlayer({pattern}:{pattern:MidiPattern}) {
  const [bpm,setBpm]=useState('100');
  const validBpm=()=>Math.max(40,Math.min(300,Math.round(Number(bpm)||100)));
  const commitBpm=()=>setBpm(String(validBpm()));
  const [loop,setLoop]=useState(true);
  const [metronome,setMetronome]=useState(false);
  const metro=useRef(false);
  const [playing,setPlaying]=useState(false);
  const [loading,setLoading]=useState(false);
  const preload=useRef<Promise<void>|null>(null);
  const [error,setError]=useState('');
  const player=useRef<SamplePlayer|null>(null);
  const timer=useRef<number|undefined>(undefined);
  const generation=useRef(0);
  function stop(){
    generation.current++;
    window.clearInterval(timer.current);
    player.current?.stop();
    setPlaying(false);
  }
  useEffect(()=>()=>{generation.current++;window.clearInterval(timer.current);void player.current?.dispose();player.current=null;},[]);
  useEffect(()=>{
    const p=player.current ?? (player.current=new SamplePlayer());
    setLoading(true);
    const task=p.prepare(pattern.notes.map(n=>n.pitch),false);
    preload.current=task;
    void task.then(()=>{if(preload.current===task)setLoading(false);},()=>{if(preload.current===task){preload.current=null;setLoading(false);}});
    return ()=>{preload.current=null;};
  },[pattern]);
  async function play(){
    stop();setError('');
    const token=generation.current;
    const p=player.current ?? (player.current=new SamplePlayer());
    try{
      const missing=[...new Set(pattern.notes.map(n=>n.pitch).filter(n=>!SAMPLE_MAP[n]))];
      if(missing.length)throw new Error('Unsupported MIDI notes: '+missing.join(', '));
      setPlaying(true);
      await p.resume();
      if(preload.current)await preload.current;
      else await p.prepare(pattern.notes.map(n=>n.pitch));
      if(token!==generation.current)return;
      const notes=[...pattern.notes].sort((a,b)=>a.tick-b.tick);
      const barTicks=Math.max(1,pattern.ppq*pattern.numerator*4/pattern.denominator);
      const last=notes.reduce((m,n)=>Math.max(m,n.tick+1),0);
      const tempo=validBpm();setBpm(String(tempo));
      const unit=60/tempo/pattern.ppq;
      const length=Math.max(1,Math.ceil(last/barTicks))*barTicks*unit;
      const compound=pattern.denominator===8&&pattern.numerator>3&&pattern.numerator%3===0;
      const beats=pattern.numerator/(compound?3:1);
      const clickInterval=barTicks*unit/beats;
      const clickCount=Math.round(length/clickInterval);
      let start=p.currentTime+0.05,index=0,clickIndex=0;
      const schedule=()=>{
        const horizon=p.currentTime+0.12;
        while(start<=horizon){
          while(clickIndex<clickCount && start+clickIndex*clickInterval<=horizon){
            const at=start+clickIndex*clickInterval;
            if(metro.current && at>=p.currentTime-0.02)p.click(at,clickIndex%beats===0);
            clickIndex++;
          }
          while(index<notes.length && start+notes[index].tick*unit<=horizon){
            const n=notes[index++];p.hit(n.pitch,n.velocity,start+n.tick*unit);
          }
          if(index<notes.length||clickIndex<clickCount)break;
          if(!loop){if(p.currentTime>=start+length){window.clearInterval(timer.current);setPlaying(false);}break;}
          if(start+length>horizon)break;
          start+=length;index=0;clickIndex=0;
        }
      };
      timer.current=window.setInterval(schedule,25);schedule();
    }catch(e){if(token===generation.current){stop();setError(e instanceof Error?e.message:String(e));}}
  }
  return <div className="panel practice-player">
    <h3><Music2 size={18}/> Playback</h3>
    <label className="practice-tempo">Tempo · BPM <div className="practice-transport">
      <button type="button" className="secondary" disabled={playing} onClick={()=>setBpm(String(Math.max(40,validBpm()-5)))}>−5</button>
      <input aria-label="Tempo BPM" type="text" inputMode="numeric" value={bpm} disabled={playing} onFocus={e=>e.currentTarget.select()} onChange={e=>{if(/^\d{0,3}$/.test(e.target.value))setBpm(e.target.value);}} onBlur={commitBpm} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}}} style={{width:90,textAlign:'center'}} />
      <button type="button" className="secondary" disabled={playing} onClick={()=>setBpm(String(Math.min(300,validBpm()+5)))}>+5</button>
    </div></label>
    <div className="practice-transport"><button type="button" className={loop?"primary":"secondary"} aria-label="Loop" title="Loop" aria-pressed={loop} disabled={playing} onClick={()=>setLoop(v=>!v)}><Repeat size={20}/></button>
    <button type="button" className={metronome?'primary':'secondary'} aria-pressed={metronome} onClick={()=>{const next=!metro.current;metro.current=next;setMetronome(next);if(!next)player.current?.stopClicks();}} title="Metronome" aria-label="Metronome">{metronome?<Volume2 size={20}/>:<VolumeX size={20}/>}</button>
    <button className="primary" disabled={playing||loading} onClick={()=>void play()} aria-label="Play"><Play size={20}/>{loading?"Loading…":"Play"}</button>
    <button className="secondary" aria-label="Stop" title="Stop" onClick={stop}><Square size={20}/></button></div>
    {error && <p role="alert">{error}</p>}
  </div>;
}

type Lesson = { id: string; title: string; description: string; patternIds: string[] };
type Course = { id: string; title: string; lessons: Lesson[] };
const COURSE_KEY = 'drum.curriculum.v2';
const MIDI_KEY = 'drum.midi.v2';
function normalizePattern(pattern:MidiPattern):MidiPattern {
  const barTicks=pattern.ppq*pattern.numerator*4/pattern.denominator;
  if(!pattern.notes.length||!Number.isFinite(barTicks)||barTicks<=0)return pattern;
  const first=pattern.notes.reduce((min,n)=>Math.min(min,n.tick),Infinity);
  const offset=Math.floor(first/barTicks)*barTicks;
  if(offset<=0||!Number.isFinite(offset))return pattern;
  return {...pattern,notes:pattern.notes.map(n=>({...n,tick:n.tick-offset}))};
}
const uid = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;

function stored<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; }
  catch { return fallback; }
}

export default function Curriculum() {
  const [patterns, setPatterns] = useState<MidiPattern[]>(() => stored<MidiPattern[]>(MIDI_KEY, []).map(normalizePattern));
  const [courses, setCourses] = useState<Course[]>(() => stored(COURSE_KEY, []));
  const [selectedId, setSelectedId] = useState<string>('');
  const [lessonTarget,setLessonTarget]=useState('');
  const [message, setMessage] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { localStorage.setItem(MIDI_KEY, JSON.stringify(patterns)); }, [patterns]);
  useEffect(() => { localStorage.setItem(COURSE_KEY, JSON.stringify(courses)); }, [courses]);
  const selected = patterns.find(p => p.id === selectedId) ?? patterns[0];

  async function importMidi(file?: File) {
    if (!file) return;
    try {
      if (file.size > 5_000_000) throw new Error('MIDI file must not exceed 5 MB.');
      const pattern = normalizePattern(parseMidi(await file.arrayBuffer(), file.name));
      setPatterns(old => [...old, pattern]);
      setSelectedId(pattern.id);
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
  function togglePattern(courseId: string, lessonId: string, patternId: string) {
    setCourses(old => old.map(c => c.id !== courseId ? c : {
      ...c, lessons: c.lessons.map(l => l.id !== lessonId ? l : {
        ...l, patternIds: l.patternIds.includes(patternId)
          ? l.patternIds.filter(id => id !== patternId)
          : [...l.patternIds, patternId]
      })
    }));
  }

  return <div className="stack">
    <section className="panel">
      <div className="section-head"><h2>MIDI Exercise Library</h2><span>{patterns.length} patterns</span></div>
      <p className="hint">Import MIDI from Logic Pro to create exercises and display drum notation.</p>
      <input ref={fileRef} type="file" accept=".mid,.midi,audio/midi" className="hidden-input"
        onChange={e => void importMidi(e.target.files?.[0])} />
      <button className="primary" onClick={() => fileRef.current?.click()}><Upload size={18}/> Import MIDI</button>
      {message && <p role="status">{message}</p>}
      {patterns.length > 0 && <label>Select MIDI exercise
        <select value={selected?.id ?? ''} onChange={e => setSelectedId(e.target.value)}>
          {patterns.map(p => <option key={p.id} value={p.id}>{p.name} · {p.bpm} BPM</option>)}
        </select>
      </label>}
      {selected && <>
        <p><strong>{selected.name}</strong> · {selected.bpm} BPM · {selected.numerator}/{selected.denominator} · {selected.notes.length} notes</p>
        <ExercisePlayer key={`player-${selected.id}`} pattern={selected} />
        <div style={{width:'100%',minWidth:0,overflow:'hidden'}}><DrumScore pattern={selected} /></div>
        <div style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:8,margin:'12px 0'}}><select aria-label="Course and lesson" value={lessonTarget} onChange={e=>setLessonTarget(e.target.value)}><option value="">Choose course / lesson</option>{courses.flatMap(c=>c.lessons.map(l=><option key={c.id+'|'+l.id} value={c.id+'|'+l.id}>{c.title} / {l.title}</option>))}</select><button className="primary" disabled={!lessonTarget} onClick={()=>{const [courseId,lessonId]=lessonTarget.split('|');if(!courses.some(c=>c.id===courseId&&c.lessons.some(l=>l.id===lessonId)))return;setCourses(old=>old.map(c=>c.id!==courseId?c:{...c,lessons:c.lessons.map(l=>l.id!==lessonId?l:{...l,patternIds:[...new Set([...l.patternIds,selected.id])]})}));setMessage('Saved to course lesson: '+selected.name);}}><Save size={18}/> Save to Course</button>{!courses.some(c=>c.lessons.length)&&<small>Create a course and lesson below first.</small>}</div>
        <details className="practice-details"><summary>Acoustic practice & audio input</summary><AudioInputTest key={`input-${selected.id}`} pattern={selected} /></details>
        <p className="hint">Score Preview · Fit to screen</p>
        <button className="secondary" onClick={() => {
          if (!confirm(`Delete MIDI ${selected.name}? Lesson links will also be removed.`)) return;
          setPatterns(old => old.filter(p => p.id !== selected.id));
          setCourses(old => old.map(c => ({ ...c, lessons: c.lessons.map(l => ({ ...l, patternIds: l.patternIds.filter(id => id !== selected.id) })) })));
          setSelectedId('');
        }}><Trash2 size={18}/> Delete MIDI</button>
      </>}
    </section>
    <section className="panel">
      <div className="section-head"><h2>Courses & Lessons</h2><button className="primary" onClick={addCourse}><Plus size={18}/> Course</button></div>
      {courses.length === 0 && <p className="hint">No courses yet. Select + Course to get started.</p>}
      {courses.map(course => <article key={course.id} className="panel">
        <div className="section-head"><h3>{course.title}</h3><button className="secondary" onClick={() => addLesson(course.id)}><Plus size={18}/> Lesson</button></div>
        {course.lessons.map(lesson => <div key={lesson.id} style={{ marginTop: 16 }}>
          <h4>{lesson.title}</h4>
          <label>Lesson description
            <textarea value={lesson.description} onChange={e => setCourses(old => old.map(c => c.id !== course.id ? c : {
              ...c, lessons: c.lessons.map(l => l.id === lesson.id ? { ...l, description: e.target.value } : l)
            }))} placeholder="Practice goals and details" />
          </label>
          <p className="hint">Link MIDI exercises to this lesson (multiple selections allowed).</p>
          {patterns.length === 0 ? <p className="hint">Import MIDI first.</p> : patterns.map(pattern =>
            <label key={pattern.id} className="checkline" style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
              <input type="checkbox" checked={lesson.patternIds.includes(pattern.id)}
                onChange={() => togglePattern(course.id, lesson.id, pattern.id)} />
              {pattern.name} · {pattern.bpm} BPM
            </label>
          )}
          <small>Linked: {lesson.patternIds.filter(id => patterns.some(p => p.id === id)).length} MIDI Exercise</small>
        </div>)}
      </article>)}
    </section>
  </div>;
}
