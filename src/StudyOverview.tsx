import {CalendarDays, Check, ChevronDown, Circle, GraduationCap} from 'lucide-react';
import {useRef, useState} from 'react';
import {activeSemester, courseInSemester, semesters, semesterStatus} from './semesters';
import {isPrivateCourse} from './courseArea';
import type {AppData} from './types';
import './studyOverview.css';

const planKey = 'study-plan-2026';
const recordedStatuses = ['Offen', 'Angerechnet', 'Bestanden'] as const;
type RecordedStatus = typeof recordedStatuses[number];
type StudyStatus = RecordedStatus | 'Dieses Semester';
const filters = [
 {key: 'open', label: 'Offen', Icon: Circle},
 {key: 'current', label: 'Momentan', Icon: CalendarDays},
 {key: 'done', label: 'Erledigt', Icon: Check},
] as const;
type Filter = typeof filters[number]['key'];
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
 const [filter, setFilter] = useState<Filter>('open');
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
 const matchedCourses = new Map(current.flatMap(course => {
  const name = normalize(course.name);
  const variants = [name, normalize(`${course.code} ${course.name}`)];
  const exact = requirements.filter(row => variants.includes(normalize(row.name)));
  if (exact.length === 1) return [[course.id, exact[0].id] as const];
  const byTitle = requirements.filter(row => withoutType(normalize(row.name)) === name);
  return byTitle.length === 1 ? [[course.id, byTitle[0].id] as const] : [];
 }));
 const currentIds = new Set(matchedCourses.values());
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
 const groups = {
  open: rows.filter(row => row.status === 'Offen'),
  current: rows.filter(row => row.status === 'Dieses Semester'),
  done: rows.filter(row => completed(row.status)),
 };
 const otherCurrent = current.filter(course => !matchedCourses.has(course.id));
 const counts = {open: groups.open.length, current: groups.current.length + otherCurrent.length, done: groups.done.length};
 const percentage = total ? Math.round(100 * earned / total) : 0;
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
  <header className="study-hero">
   <div className="study-hero-title">
    <span className="study-hero-icon"><GraduationCap size={24} aria-hidden="true"/></span>
    <div><h1>Studienübersicht</h1><p>Bachelor Lehramt Sekundarstufe · Curriculum 2026W</p></div>
   </div>
   {plan && <div className="study-progress">
    <div className="study-progress-heading"><div><strong>{format.format(earned)}</strong> <span>von {ects(total)} erreicht</span></div><b>{percentage} %</b></div>
    <progress max={total || 1} value={earned} aria-label="Erreichte ECTS"/>
    <div className="study-progress-meta"><span>{ects(credited)} angerechnet</span><span>{ects(total - earned)} verbleibend</span></div>
   </div>}
  </header>
  {error && <p className="save-error" role="alert">{error}</p>}
  {plan ? <>
   <div className="study-filters" role="group" aria-label="Kurse nach Status filtern">
    {filters.map(({key, label, Icon}) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
     <Icon size={16} aria-hidden="true"/><span>{label}</span><b>{counts[key]}</b>
    </button>)}
   </div>
   {filter === 'current' && <p className="study-semester"><CalendarDays size={16} aria-hidden="true"/>{semester.name}</p>}
   {counts[filter] === 0 && <p className="study-empty" role="status">{{
    open: 'Alle Anforderungen sind erledigt oder laufen gerade.',
    current: 'In diesem Semester sind keine laufenden Hochschulkurse eingetragen.',
    done: 'Hier erscheinen bestandene und angerechnete Kurse.',
   }[filter]}</p>}
   {subjects.map(subject => {
    const visible = groups[filter].filter(row => row.subject === subject);
    if (!visible.length) return null;
    const points = visible.reduce((sum, row) => sum + row.ects, 0);
    return <section className="study-group" key={subject}>
     <header><h2>{subject}</h2><span>{ects(points)}</span></header>
     <ul className="study-list">
      {visible.map(row => <li key={row.id}><details className="study-course">
       <summary>
        <span className="study-course-name">{row.name}</span>
        <span className={`study-status study-status-${filter}`}>{filter === 'current' ? 'Läuft' : row.status}</span>
        <span className="study-ects">{ects(row.ects)}</span>
        <ChevronDown size={16} className="study-chevron" aria-hidden="true"/>
       </summary>
       <div className="study-course-details">
        {row.note && <p>{row.note}</p>}
        {row.evidence?.length ? <p>Aus dem alten Curriculum: {row.evidence.map(code => scores.get(code)?.name).join(' + ')}</p> : null}
        <label>Status im Studienplan<select disabled={busy} value={row.recorded} onChange={event => {
         const status = event.target.value;
         void update(`${planKey}-${row.id}`, async () => status);
        }}>
         {recordedStatuses.map(status => <option key={status}>{status}</option>)}
        </select></label>
       </div>
      </details></li>)}
     </ul>
    </section>;
   })}
  </> : <section className="study-group study-import">
   <h2>Studienstand importieren</h2>
   <p>{stored ? 'Der gespeicherte Studienstand ist ungültig. Lade die vorbereitete JSON-Datei erneut.' : 'Lade die vorbereitete JSON-Datei mit den Prüfungen und dem Studienplan.'}</p>
   <input type="file" accept=".json,application/json" aria-label="Studienstand als JSON importieren" disabled={busy} onChange={event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void update(planKey, async () => JSON.stringify(parsePlan(await file.text())));
   }}/>
  </section>}
  {(!plan || filter === 'current') && otherCurrent.length > 0 && <section className="study-group">
   <header><h2>{plan ? 'Weitere Kurse im Semester' : `Dieses Semester · ${semester.name}`}</h2></header>
   <ul className="study-list">{otherCurrent.map(course => <li className="study-inline-row" key={course.id}>
    <strong>{course.name}</strong><span className="study-ects">{ects(course.ects)}</span>
   </li>)}</ul>
  </section>}
  {plan && filter === 'done' && <details className="study-group study-transcript">
   <summary>Bestandene Prüfungen im alten Curriculum <span>{plan.exams.length}</span><ChevronDown size={16} className="study-chevron" aria-hidden="true"/></summary>
   <ul className="study-list">{plan.exams.map(exam => <li className="study-inline-row" key={exam.code}>
    <div><strong>{exam.name}</strong><small>{exam.code} · {exam.date} · {exam.grade}</small></div>
    <span className="study-ects">{ects(exam.ects)}</span>
   </li>)}</ul>
  </details>}
  <footer className="study-sources">
   <a href="https://www.uibk.ac.at/media/filer_public/0a/49/0a497534-9440-4f52-b64a-99406ac7c2db/lehramtscurriculum_2026.pdf">Curriculum</a>
   <a href="https://www.uibk.ac.at/de/lehrerinnenbildung/studium/studienumstellung-2026/aquivalenzrechner/">Äquivalenzlisten der Universität Innsbruck</a>
  </footer>
 </div>;
}
