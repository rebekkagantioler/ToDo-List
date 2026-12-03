import {CalendarDays, Check, ChevronDown, Circle, GraduationCap, TriangleAlert} from 'lucide-react';
import {useRef, useState} from 'react';
import {activeSemester, courseInSemester, semesters, semesterStatus} from './semesters';
import {isPrivateCourse} from './courseArea';
import type {AppData} from './types';
import {masterRecognitionRules, masterRequirements} from './masterStudyPlan';
import './studyOverview.css';

const planKeys = {Bachelor: 'study-plan-2026', Master: 'study-master-plan-2026'};
const degrees = ['Bachelor', 'Master'] as const;
type Degree = typeof degrees[number];
const degreeKey = (courseId: number) => `study-degree-${courseId}`;
const recordedStatuses = ['Offen', 'Angerechnet', 'Bestanden'] as const;
type RecordedStatus = typeof recordedStatuses[number];
type StudyStatus = RecordedStatus | 'Dieses Semester';
const filters = [
 {key: 'open', label: 'Offen', Icon: Circle},
 {key: 'current', label: 'Momentan', Icon: CalendarDays},
 {key: 'done', label: 'Erledigt', Icon: Check},
] as const;
type Filter = typeof filters[number]['key'];
const subjects = ['Mathematik', 'Digitale Grundbildung und Informatik', 'Bildungswissenschaftliche Grundlagen', 'Fachübergreifende Anforderungen'] as const;
type Subject = typeof subjects[number];
type Requirement = {id: string; subject: Subject; name: string; ects: number; module?: string; evidence?: string[]; note?: string};
type Exam = {code: string; name: string; ects: number; date: string; grade: string};
type StudyPlan = {version: 1; degree?: Degree; requirements: Requirement[]; exams: Exam[]};
const completed = (status: StudyStatus) => status === 'Angerechnet' || status === 'Bestanden';
const format = new Intl.NumberFormat('de-AT', {maximumFractionDigits: 2});
const ects = (value: number) => `${format.format(value)} ECTS`;
const normalize = (name: string) => name.toLocaleLowerCase('de-AT')
 .replace(/\bfür lehramt(?:sstudierende)?\b/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function masterPlanFromExams(exams: Exam[]): StudyPlan {
 const examByTitle = new Map(exams.map(exam => [normalize(exam.name), exam]));
 const usedCodes = new Set<string>();
 const requirements = masterRequirements.map(row => {
  const sources = masterRecognitionRules[row.id];
  if (!sources) return row;
  const matches = sources.map(name => examByTitle.get(normalize(name)));
  const evidence = matches.flatMap(exam => exam ? [exam.code] : []);
  if (evidence.length !== sources.length) return row;
  for (const code of evidence) usedCodes.add(code);
  return {...row, evidence};
 });
 return {version: 1, degree: 'Master', requirements, exams: exams.filter(exam => usedCodes.has(exam.code))};
}

function parsePlan(raw: string, degree: Degree): StudyPlan {
 const plan = JSON.parse(raw) as StudyPlan;
 if (plan?.version !== 1 || !Array.isArray(plan.requirements) || !plan.requirements.length || !Array.isArray(plan.exams)) throw new Error('Ungültige Studienübersicht.');
 if ((plan.degree ?? 'Bachelor') !== degree) throw new Error(`Diese Datei gehört in die Ansicht „${plan.degree ?? 'Bachelor'}“.`);
 const codes = new Set(plan.exams.map(exam => exam?.code));
 const validEcts = (value: number) => Number.isFinite(value) && value >= 0;
 if (codes.size !== plan.exams.length || plan.exams.some(exam =>
  !exam || typeof exam.code !== 'string' || typeof exam.name !== 'string' || !validEcts(exam.ects)
  || typeof exam.date !== 'string' || typeof exam.grade !== 'string'
 ) || new Set(plan.requirements.map(row => row?.id)).size !== plan.requirements.length || plan.requirements.some(row =>
  !row || !/^[a-z0-9-]+$/.test(row.id) || typeof row.id !== 'string' || !subjects.includes(row.subject)
  || typeof row.name !== 'string' || (row.module !== undefined && typeof row.module !== 'string') || !validEcts(row.ects) || (row.note !== undefined && typeof row.note !== 'string')
  || (row.evidence !== undefined && (!Array.isArray(row.evidence) || !row.evidence.every(code => codes.has(code))))
 )) throw new Error('Ungültige Kurs- oder Prüfungsdaten.');
 return plan;
}

export function StudyOverview({data, save}: {data: AppData; save: (key: string, value: string) => Promise<unknown>}) {
 const [degree, setDegree] = useState<Degree>('Bachelor');
 const [filter, setFilter] = useState<Filter>('open');
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState('');
 const saving = useRef(false);
 const settings = new Map(data.settings.map(setting => [setting.key, setting.value]));
 const plans = new Map<Degree, StudyPlan>();
 for (const level of degrees) {
  const value = settings.get(planKeys[level]);
  if (!value) continue;
  try { plans.set(level, parsePlan(value, level)); } catch { /* An invalid plan can be imported again. */ }
 }
 if (!plans.has('Master')) plans.set('Master', masterPlanFromExams(plans.get('Bachelor')?.exams ?? []));
 const planKey = planKeys[degree];
 const plan = plans.get(degree);
 const stored = settings.get(planKey);
 const now = new Date();
 const semester = activeSemester(semesters(data, now), now);
 const current = semesterStatus(semester, now) === 'Aktuell'
  ? data.courses.filter(course => courseInSemester(course, semester) && !isPrivateCourse(course, data)) : [];
 const requirements = plan?.requirements ?? [];
 const candidates = degrees.flatMap(level =>
  (plans.get(level)?.requirements ?? []).map(row => ({level, row, name: normalize(row.name), key: `${level}:${row.id}`}))
 );
 const withoutType = (name: string) => name.replace(/^(vo|ue|ps|vu|pr|se|sl) /, '');
 const courseLinks = current.map(course => {
  const savedAssignment = settings.get(degreeKey(course.id));
  const manual = candidates.find(row => row.key === savedAssignment);
  const assigned = degrees.find(level => level === savedAssignment);
  const available = assigned ? candidates.filter(row => row.level === assigned) : candidates;
  const name = normalize(course.name);
  const variants = [name, normalize(`${course.code} ${course.name}`)];
  const exact = available.filter(row => variants.includes(row.name));
  const matches = exact.length ? exact : available.filter(row => withoutType(row.name) === name);
  const match = manual ?? (matches.length === 1 ? matches[0] : undefined);
  return {course, selected: manual?.key ?? assigned ?? '', level: match?.level ?? assigned, match};
 });
 const currentIds = new Set(courseLinks.flatMap(link => link.match?.level === degree ? [link.match.row.id] : []));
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
 const otherCurrent = courseLinks.filter(link => link.level === degree && link.match && !groups.current.some(row => row.id === link.match?.row.id));
 const unassigned = courseLinks.filter(link => !link.match && (!link.level || link.level === degree));
 const counts = {open: groups.open.length, current: groups.current.length + otherCurrent.length, done: groups.done.length};
 const projected = groups.current.reduce((sum, row) => {
  const runningCredits = courseLinks.reduce((credits, link) =>
   link.match?.level === degree && link.match.row.id === row.id ? credits + link.course.ects : credits, 0);
  return sum + Math.min(row.ects, runningCredits);
 }, 0);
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
 const renderCourseAssignment = (link: typeof courseLinks[number]) => <label className="study-assignment">
  <span>Modul / Lehrveranstaltung</span>
  <select value={link.selected} disabled={busy} aria-label={`Modul oder Lehrveranstaltung für ${link.course.name}`}
   onChange={event => {
    const value = event.target.value;
    void update(degreeKey(link.course.id), async () => value);
   }}>
   <option value="">Automatisch</option>
   {degrees.flatMap(level => subjects.map(subject => {
    const options = candidates.filter(option => option.level === level && option.row.subject === subject);
    return options.length > 0 && <optgroup key={`${level}-${subject}`} label={`${level} · ${subject}`}>
     {options.map(({key, row}) => <option key={key} value={key}>{row.module && row.module !== row.name ? `${row.module} · ` : ''}{row.name}</option>)}
    </optgroup>;
   }))}
   {degrees.includes(link.selected as Degree) && <option value={link.selected}>{link.selected} · Modul offen</option>}
  </select>
 </label>;
 return <div className="study-overview">
  <header className="study-hero">
   <div className="study-hero-title">
    <span className="study-hero-icon"><GraduationCap size={24} aria-hidden="true"/></span>
    <div><h1>Studienübersicht</h1><p>{degree} Lehramt Sekundarstufe{plan ? ' · Curriculum 2026W' : ''}</p></div>
   </div>
   {plan && <div className="study-progress">
    <div className="study-progress-heading"><div><strong>{format.format(earned)}</strong> <span>von {ects(total)} erreicht</span></div><b>{percentage} %</b></div>
    <div className="study-progress-track" role="progressbar" aria-label="Studienfortschritt"
     aria-valuemin={0} aria-valuemax={total || 1} aria-valuenow={earned}
     aria-valuetext={`${format.format(earned)} von ${ects(total)} erreicht${projected > 0 ? `. Bei Bestehen der laufenden Kurse: ${ects(earned + projected)}` : ''}`}>
     <span className="study-progress-earned" style={{width: `${total ? 100 * earned / total : 0}%`}}/>
     <span className="study-progress-projected" style={{width: `${total ? 100 * projected / total : 0}%`}}/>
    </div>
    {projected > 0 && <p className="study-progress-forecast"><span aria-hidden="true"/> +{ects(projected)} bei Bestehen · dann {ects(earned + projected)}</p>}
    <div className="study-progress-meta"><span>{ects(credited)} angerechnet</span><span>{ects(total - earned)} verbleibend</span></div>
   </div>}
  </header>
  <div className="study-degrees" role="group" aria-label="Studienabschnitt">
   {degrees.map(level => <button key={level} type="button" aria-pressed={degree === level}
    onClick={() => {
     if (degree === level) return;
     setDegree(level);
     setFilter('open');
    }}>{level}</button>)}
  </div>
  {unassigned.length > 0 && filter !== 'current' && <button className="study-unassigned-link" type="button" onClick={() => setFilter('current')}>
   <TriangleAlert size={18} aria-hidden="true"/>
   {unassigned.length === 1 ? '1 laufender Kurs ohne Zuordnung' : `${unassigned.length} laufende Kurse ohne Zuordnung`}
   <span>Kurse anzeigen</span>
  </button>}
  {error && <p className="save-error" role="alert">{error}</p>}
  {(plan || degree === 'Master') && <div className="study-filters" role="group" aria-label="Kurse nach Status filtern">
    {filters.map(({key, label, Icon}) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
     <Icon size={16} aria-hidden="true"/><span>{label}</span><b>{counts[key]}</b>
    </button>)}
   </div>}
   {filter === 'current' && <p className="study-semester"><CalendarDays size={16} aria-hidden="true"/>{semester.name}</p>}
  {plan ? <>
   {counts[filter] === 0 && !(filter === 'current' && unassigned.length) && <p className="study-empty" role="status">{{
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
        <span className="study-course-name">{row.name}{row.module && row.module !== row.name && <small>{row.module}</small>}</span>
        <span className={`study-status study-status-${filter}`}>{filter === 'current' ? 'Läuft' : row.status}</span>
        <span className="study-ects">{ects(row.ects)}</span>
        <ChevronDown size={16} className="study-chevron" aria-hidden="true"/>
       </summary>
       <div className="study-course-details">
        {filter === 'current' && courseLinks.filter(link => link.match?.level === degree && link.match.row.id === row.id).map(link =>
         <div key={link.course.id}><p>Laufender Kurs: {link.course.name}</p>{renderCourseAssignment(link)}</div>
        )}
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
  </> : (degree === 'Bachelor' || filter !== 'current') && <section className="study-group study-import">
   <h2>{degree === 'Master' ? 'Master-Studienstand' : 'Studienstand importieren'}</h2>
   <p>{stored ? 'Der gespeicherte Studienstand ist ungültig. Lade die vorbereitete JSON-Datei erneut.' : degree === 'Master' ? 'Für den Master ist noch kein eigener Studienplan importiert.' : 'Lade die vorbereitete JSON-Datei mit den Prüfungen und dem Studienplan.'}</p>
   <input type="file" accept=".json,application/json" aria-label="Studienstand als JSON importieren" disabled={busy} onChange={event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void update(planKey, async () => JSON.stringify(parsePlan(await file.text(), degree)));
   }}/>
  </section>}
  {filter === 'current' && otherCurrent.length > 0 && <section className="study-group">
   <header><h2>Laufende Kurse mit erledigter Anforderung</h2></header>
   <ul className="study-list">{otherCurrent.map(link => <li className="study-inline-row" key={link.course.id}>
    <div><strong>{link.course.name}</strong>{renderCourseAssignment(link)}</div><span className="study-ects">{ects(link.course.ects)}</span>
   </li>)}</ul>
  </section>}
  {filter === 'current' && unassigned.length > 0 && <section className="study-group study-unassigned">
   <header><h2><TriangleAlert size={18} aria-hidden="true"/> Nicht zugeordnete laufende Kurse</h2><span>{unassigned.length}</span></header>
   <p>Für diese Kurse wurde keine eindeutige Zuordnung gefunden. Wähle das passende Modul oder die passende Lehrveranstaltung im Bachelor oder Master.</p>
   <ul className="study-list">{unassigned.map(link => <li className="study-inline-row" key={link.course.id}>
    <div><strong>{link.course.name}</strong>{renderCourseAssignment(link)}</div><span className="study-ects">{ects(link.course.ects)}</span>
   </li>)}</ul>
  </section>}
  {!plan && filter === 'current' && !otherCurrent.length && !unassigned.length && <p className="study-empty">
   In diesem Semester sind dem {degree} keine laufenden Kurse zugeordnet.
  </p>}
  {plan && plan.exams.length > 0 && filter === 'done' && <details className="study-group study-transcript">
   <summary>{degree === 'Master' ? 'Grundlage der Master-Anrechnungen' : 'Bestandene Prüfungen im alten Curriculum'} <span>{plan.exams.length}</span><ChevronDown size={16} className="study-chevron" aria-hidden="true"/></summary>
   <ul className="study-list">{plan.exams.map(exam => <li className="study-inline-row" key={exam.code}>
    <div><strong>{exam.name}</strong><small>{exam.code} · {exam.date} · {exam.grade}</small></div>
    <span className="study-ects">{ects(exam.ects)}</span>
   </li>)}</ul>
  </details>}
  <footer className="study-sources">
   {degree === 'Bachelor' && <a href="https://www.uibk.ac.at/media/filer_public/0a/49/0a497534-9440-4f52-b64a-99406ac7c2db/lehramtscurriculum_2026.pdf">Curriculum</a>}
   {degree === 'Master' && <a href="https://www.uibk.ac.at/de/lehrerinnenbildung/studium/ba-ma-lehramt/">Master-Curriculum und Studienverläufe</a>}
   {degree === 'Master' ?
    <a href="https://www.uibk.ac.at/media/filer_public/3c/64/3c64c91c-351b-4610-a2dd-7605addc0ce4/25.pdf#page=2">Anerkennungsverordnung der Universität Innsbruck</a>
    : <a href="https://www.uibk.ac.at/de/lehrerinnenbildung/studium/studienumstellung-2026/aquivalenzrechner/">Äquivalenzlisten der Universität Innsbruck</a>}
  </footer>
 </div>;
}
