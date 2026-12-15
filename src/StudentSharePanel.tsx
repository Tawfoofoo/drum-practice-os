import { useState } from 'react';
import PracticePlayback from './PracticePlayback';
import type { MidiPattern } from './midi';
import type { Course } from './practiceStorage';
import { defaultSharePermissions, prepareShareDraft, type ShareDraft, type SharePermissions, type ShareScope } from './studentShare';

export default function StudentSharePanel({ courses, patterns, scope, close }: {
  courses: Course[]; patterns: MidiPattern[]; scope: ShareScope; close: () => void;
}) {
  const course = courses.find(c => c.id === scope.courseId);
  const [lessonIds, setLessonIds] = useState(course?.lessons.map(l => l.id) ?? []);
  const [permissions, setPermissions] = useState<SharePermissions>({...defaultSharePermissions});
  const [expiry, setExpiry] = useState('30');
  const [draft, setDraft] = useState<ShareDraft | null>(null);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function preview() {
    setBusy(true); setError('');
    try {
      const result = await prepareShareDraft(scope.kind === 'course' ? {...scope, lessonIds} : scope, courses, patterns, permissions);
      setDraft(result); setSelected(result.patterns[0]?.id ?? '');
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  const current = draft?.patterns.find(p => p.id === selected);
  return <section className="panel" aria-label="Student sharing draft">
    <div className="section-head"><h2>{draft ? 'Student Preview' : 'Share to Students'}</h2><button className="secondary" disabled={busy} onClick={close}>Close</button></div>
    <p className="hint">Local preview only. Online links, passwords and expiry enforcement are not connected yet.</p>
    {!draft ? <>
      <h3>{course?.title}</h3>
      <p>{scope.kind === 'exercise' ? 'Selected exercise' : scope.kind === 'lesson' ? 'Selected lesson' : 'Selected lessons / entire course'}</p>
      {scope.kind === 'course' && course?.lessons.map(l => <label className="checkline" key={l.id}><input type="checkbox" checked={lessonIds.includes(l.id)} onChange={e => setLessonIds(old => e.target.checked ? [...new Set([...old,l.id])] : old.filter(id => id !== l.id))}/>{l.title}</label>)}
      <h4>Student permissions</h4>
      {(Object.keys(defaultSharePermissions) as (keyof SharePermissions)[]).map(key => <label key={key} className="checkline"><input type="checkbox" checked={permissions[key]} onChange={e => setPermissions(old => ({...old,[key]:e.target.checked}))}/>{{video:'Reference video',audio:'Reference audio',tempoAndLoop:'Tempo and loop',detection:'Drum detection',mixer:'Mixer'}[key]}</label>)}
      <label>Planned link lifetime<select value={expiry} onChange={e => setExpiry(e.target.value)}><option value="7">7 days</option><option value="30">30 days</option><option value="90">90 days</option><option value="none">No expiry</option></select></label>
      <p className="hint">Password protection planned. Editing and export are disabled in the preview.</p>
      <button className="primary" disabled={busy || (scope.kind === 'course' && !lessonIds.length)} onClick={() => void preview()}>{busy ? 'Preparing…' : 'Preview Student View'}</button>
    </> : <>
      <button className="secondary" onClick={() => setDraft(null)}>Back to share settings</button>
      <h3>{draft.course.title}</h3>
      {draft.course.lessons.map(l => <div key={l.id}><h4>{l.title}</h4><p>{l.description}</p>{l.patternIds.map(id => {const p = draft.patterns.find(p => p.id === id); return p && <button key={id} className="secondary" aria-pressed={selected === id} onClick={() => setSelected(id)}>{p.name}</button>;})}</div>)}
      {current && <PracticePlayback key={'student-preview-'+current.id} pattern={current} sharedSession={draft.sessions.find(s => s.id === current.id) ?? null} readOnly allowTempoLoop={draft.permissions.tempoAndLoop} allowMixer={draft.permissions.mixer}/>}
      {draft.permissions.detection && <p className="hint">Drum detection is selected for the future student viewer; it is not active in this local preview.</p>}
    </>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
