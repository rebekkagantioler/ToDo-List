import {useRef, useState} from 'react';
import {activeSemester, courseInSemester, semesters, semesterStatus} from './semesters';
import {isPrivateCourse} from './courseArea';
import type {AppData} from './types';
import './studyOverview.css';

const planKey = 'study-plan-2026';
const recordedStatuses = ['Offen', 'Angerechnet', 'Bestanden'] as const;
type RecordedStatus = typeof recordedStatuses[number];
type StudyStatus = RecordedStatus | 'Dieses Semester';
type Subject = 'Mathematik' | 'Digitale Grundbildung und Informatik' | 'Bildungswissenschaftliche Grundlagen';
const subjects: Subject[] = ['Mathematik', 'Digitale Grundbildung und Informatik', 'Bildungswissenschaftliche Grundlagen'];
type Requirement = {id: string; subject: Subject; name: string; ects: number; evidence?: string[]; note?: string};
type Exam = {code: string; name: string; ects: number; date: string; grade: string};
type StudyPlan = {version: 1; requirements: Requirement[]; exams: Exam[]};
const completed = (status: StudyStatus) => status === 'Angerechnet' || status === 'Bestanden';
const format = new Intl.NumberFormat('de-AT', {maximumFractionDigits: 2});
const ects = (value: number) => `${format.format(value)} ECTS`;
const normalize = (name: string) => name.toLocaleLowerCase('de-AT')
 .replace(/\bfür lehramt(?:sstudierende)?\b/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function parsePlan(raw: string): StudyPlan {
 const plan = JSON.parse(raw) as StudyPlan;
 if (plan?.version !== 1 || !Array.isArray(plan.requirements) || !plan.requirements.length || !Array.isArray(plan.exams)) throw new Error('Ungültige Studienübersicht.');
 const codes = new Set(plan.exams.map(exam => exam?.code));
 const validEcts = (value: number) => Number.isFinite(value) && value >= 0;
 if (codes.size !== plan.exams.length || plan.exams.some(exam =>
  !exam || typeof exam.code !== 'string' || typeof exam.name !== 'string' || !validEcts(exam.ects)
  || typeof exam.date !== 'string' || typeof exam.grade !== 'string'
 ) || new Set(plan.requirements.map(row => row?.id)).size !== plan.requirements.length || plan.requirements.some(row =>
  !row || !/^[a-z0-9-]+$/.test(row.id) || typeof row.id !== 'string' || !subjects.includes(row.subject)
  || typeof row.name !== 'string' || !validEcts(row.ects) || (row.note !== undefined && typeof row.note !== 'string')
  || (row.evidence !== undefined && (!Array.isArray(row.evidence) || !row.evidence.every(code => codes.has(code))))
 )) throw new Error('Ungültige Kurs- oder Prüfungsdaten.');
 return plan;
}

export function StudyOverview({data, save}: {data: AppData; save: (key: string, value: string) => Promise<unknown>}) {
 const [filter, setFilter] = useState<StudyStatus | 'Alle'>('Alle');
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState('');
 const saving = useRef(false);
 const settings = new Map(data.settings.map(setting => [setting.key, setting.value]));
 let plan: StudyPlan | undefined;
 const stored = settings.get(planKey);
 try { if (stored) plan = parsePlan(stored); } catch { /* The import control also allows repairing an invalid saved plan. */ }
 const now = new Date();
 const semester = activeSemester(semesters(data, now), now);
 const current = semesterStatus(semester, now) === 'Aktuell'
  ? data.courses.filter(course => courseInSemester(course, semester) && !isPrivateCourse(course, data)) : [];
 const requirements = plan?.requirements ?? [];
 const withoutType = (name: string) => name.replace(/^(vo|ue|ps|vu|pr|se|sl) /, '');
 const currentIds = new Set(current.flatMap(course => {
  const name = normalize(course.name);
  const variants = [name, normalize(`${course.code} ${course.name}`)];
  const exact = requirements.filter(row => variants.includes(normalize(row.name)));
  if (exact.length === 1) return [exact[0].id];
  const byTitle = requirements.filter(row => withoutType(normalize(row.name)) === name);
  return byTitle.length === 1 ? [byTitle[0].id] : [];
 }));
 const rows = requirements.map(row => {
  const saved = recordedStatuses.find(state => state === settings.get(`${planKey}-${row.id}`));
  const baseline: RecordedStatus = row.evidence?.length ? 'Angerechnet' : 'Offen';
  const recorded = saved ?? baseline;
  const status: StudyStatus = recorded === 'Offen' && currentIds.has(row.id) ? 'Dieses Semester' : recorded;
  return {...row, recorded, status};
 });
 const total = rows.reduce((sum, row) => sum + row.ects, 0);
 const earned = rows.filter(row => completed(row.status)).reduce((sum, row) => sum + row.ects, 0);
 const credited = rows.filter(row => row.status === 'Angerechnet').reduce((sum, row) => sum + row.ects, 0);
 const scores = new Map(plan?.exams.map(exam => [exam.code, exam]));
 const statusOptions: StudyStatus[] = ['Offen', 'Dieses Semester', 'Angerechnet', 'Bestanden'];
 async function update(key: string, value: () => Promise<string>) {
  if (saving.current) return;
  saving.current = true;
  setBusy(true);
  setError('');
  try { await save(key, await value()); }
  catch (problem) { setError(problem instanceof Error ? problem.message : 'Speichern fehlgeschlagen.'); }
  finally { saving.current = false; setBusy(false); }
 }
 return <div className="study-overview">
  <div className="page-heading"><div><h1>Studienübersicht</h1><p className="muted">Bachelor Lehramt Sekundarstufe · Curriculum 2026W</p></div></div>
  {error && <p className="save-error" role="alert">{error}</p>}
  {plan ? <>
   <div className="stat-grid" aria-label="Studienfortschritt">
    <div className="metric green"><span>Erreicht</span><strong>{ects(earned)}</strong><small>von {ects(total)}</small></div>
    <div className="metric blue"><span>Davon angerechnet</span><strong>{ects(credited)}</strong><small>nach Äquivalenzliste und deinen Einträgen</small></div>
    <div className="metric orange"><span>Verbleibend</span><strong>{ects(total - earned)}</strong><small>inklusive laufender Pflichtkurse</small></div>
   </div>
   <div className="study-toolbar">
    <label>Status filtern<select value={filter} onChange={event => {
     const next = statusOptions.find(status => status === event.target.value);
     setFilter(next ?? 'Alle');
    }}><option>Alle</option>{statusOptions.map(status => <option key={status}>{status}</option>)}</select></label>
    <p className="muted">Die Zuordnungen aus der Äquivalenzliste zählen in dieser Übersicht automatisch als angerechnet.</p>
   </div>
   {subjects.map(subject => {
    const visible = rows.filter(row => row.subject === subject && (filter === 'Alle' || row.status === filter));
    if (!visible.length) return null;
    return <section className="panel" key={subject}><h2>{subject}</h2><ul className="study-list">
     {visible.map(row => <li key={row.id}><div>
      <strong>{row.name}</strong> <span className="muted">· {ects(row.ects)}</span>
      {row.note && <small>{row.note}</small>}
      {row.evidence?.length ? <small>Aus dem alten Curriculum: {row.evidence.map(code => scores.get(code)?.name).join(' + ')}</small> : null}
     </div><select aria-label={`Status für ${row.name}`} disabled={busy} value={row.status === 'Dieses Semester' ? row.status : row.recorded}
      onChange={event => {const status = event.target.value; void update(`${planKey}-${row.id}`, async () => status);}}>
      {row.status === 'Dieses Semester' && <option disabled>Dieses Semester</option>}
      {recordedStatuses.map(status => <option key={status}>{status}</option>)}
     </select></li>)}
    </ul></section>;
   })}
   {filter !== 'Alle' && !rows.some(row => row.status === filter) && <p className="muted">Keine Einträge mit diesem Status.</p>}
  </> : <section className="panel">
   <h2>Studienstand importieren</h2>
   <p className="muted">{stored ? 'Der gespeicherte Studienstand ist ungültig. Lade die vorbereitete JSON-Datei erneut.' : 'Lade die vorbereitete JSON-Datei mit den Prüfungen und dem Studienplan.'}</p>
   <input type="file" accept=".json,application/json" aria-label="Studienstand als JSON importieren" disabled={busy} onChange={event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void update(planKey, async () => JSON.stringify(parsePlan(await file.text())));
   }}/>
  </section>}
  <section className="panel"><h2>Dieses Semester · {semester.name}</h2>
   {current.length ? <ul className="study-list">{current.map(course => <li key={course.id}><strong>{course.name}</strong><span>{ects(course.ects)}</span></li>)}</ul>
    : <p className="muted">Im laufenden Semester sind keine Hochschulkurse eingetragen.</p>}
  </section>
  {plan && <details className="panel"><summary>Bestandene Prüfungen im alten Curriculum ({plan.exams.length})</summary>
   <ul className="study-list">{plan.exams.map(exam => <li key={exam.code}><div><strong>{exam.name}</strong><small>{exam.code} · {exam.date} · {exam.grade}</small></div><span>{ects(exam.ects)}</span></li>)}</ul>
  </details>}
  <p className="study-sources muted">
   <a href="https://www.uibk.ac.at/media/filer_public/0a/49/0a497534-9440-4f52-b64a-99406ac7c2db/lehramtscurriculum_2026.pdf">Curriculum</a>
   <a href="https://www.uibk.ac.at/de/lehrerinnenbildung/studium/studienumstellung-2026/aquivalenzrechner/">Äquivalenzlisten der Universität Innsbruck</a>
  </p>
 </div>;
}
