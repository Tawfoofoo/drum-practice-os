import type { MidiPattern } from './midi';
import { readSession, type Course, type Session, type SavedTrack } from './practiceStorage';

export type ShareScope =
  | { kind: 'exercise'; courseId: string; lessonId: string; patternId: string }
  | { kind: 'lesson'; courseId: string; lessonId: string }
  | { kind: 'course'; courseId: string; lessonIds?: readonly string[] };

export type SharePermissions = {
  video: boolean;
  audio: boolean;
  tempoAndLoop: boolean;
  detection: boolean;
  mixer: boolean;
};

export const defaultSharePermissions: SharePermissions = {
  video: true, audio: true, tempoAndLoop: true, detection: true, mixer: true,
};

export type ShareDraft = {
  schemaVersion: 1;
  course: Course;
  patterns: MidiPattern[];
  sessions: Session[];
  permissions: SharePermissions;
};

// This is a local publication draft, NOT an authenticated student link.
// Never send the teacher's full library or a backup to the student endpoint.
export function selectShareContent(
  scope: ShareScope, courses: readonly Course[], patterns: readonly MidiPattern[],
): { course: Course; patterns: MidiPattern[] } {
  const course = courses.find(c => c.id === scope.courseId);
  if (!course) throw new Error('Course not found');
  const requested = scope.kind === 'course'
    ? (scope.lessonIds ? new Set(scope.lessonIds) : new Set(course.lessons.map(l => l.id)))
    : new Set([scope.lessonId]);
  if (!requested.size || [...requested].some(id => !course.lessons.some(l => l.id === id))) {
    throw new Error('Select existing lessons');
  }
  const lessons = course.lessons.filter(l => requested.has(l.id)).map(l => {
    if (scope.kind === 'exercise' && !l.patternIds.includes(scope.patternId)) {
      throw new Error('Exercise is not linked to this lesson');
    }
    return {
      id: l.id, title: l.title, description: l.description,
      patternIds: scope.kind === 'exercise' ? [scope.patternId] : [...new Set(l.patternIds)],
    };
  });
  const ids = [...new Set(lessons.flatMap(l => l.patternIds))];
  if (!ids.length) throw new Error('No exercises selected');
  const selected = ids.map(id => {
    const pattern = patterns.find(p => p.id === id);
    if (!pattern) throw new Error('A linked exercise is missing');
    return structuredClone(pattern);
  });
  return { course: { id: course.id, title: course.title, lessons }, patterns: selected };
}

function mediaKind(track: SavedTrack): 'video' | 'audio' | 'empty' {
  if (!track.blob) return 'empty';
  if (track.blob.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(track.name)) return 'video';
  return track.blob.type.startsWith('audio/') || /\.(wav|mp3|m4a|aac|flac|ogg|opus|aiff?)$/i.test(track.name) ? 'audio' : 'empty';
}

function allowedTrack(track: SavedTrack, permissions: SharePermissions): boolean {
  const kind = mediaKind(track);
  return (kind === 'video' && permissions.video) || (kind === 'audio' && permissions.audio);
}

export function filterShareSession(session: Session, permissions: SharePermissions): Session {
  const allowed = session.tracks.map(t => allowedTrack(t, permissions));
  return {
    ...session,
    tracks: session.tracks.map((t, i) => allowed[i] ? { ...t } : {
      name: '', duration: 0, trimIn: 0, trimOut: 0, offset: 0, volume: 1, mute: false, blob: null,
    }),
    solos: session.solos.map((value, i) => i < session.tracks.length && !allowed[i] ? false : value),
  };
}

export async function prepareShareDraft(
  scope: ShareScope, courses: readonly Course[], patterns: readonly MidiPattern[],
  permissions: SharePermissions = defaultSharePermissions,
): Promise<ShareDraft> {
  const content = selectShareContent(scope, courses, patterns);
  const sessions: Session[] = [];
  for (const pattern of content.patterns) {
    const session = await readSession(pattern.id);
    if (session) sessions.push(filterShareSession(session, permissions));
  }
  return { schemaVersion: 1, ...content, sessions, permissions: { ...permissions } };
}
