import {DirectLabel} from './DirectLabel';
import { ChevronDown } from 'lucide-react';
import {useRef,useState} from 'react';
import type {AppData,Course} from './types';
import {courseRequirements,requirementsKey,type CourseRequirement} from './requirements';
import {coursePassingRule,emptyPassingRule,evaluatePassingRule,passingRuleError,passingRuleKey,type PassingRule,type PassingGroup,type PassingStatus} from './passingRules';
const number=(n:number)=>n.toLocaleString('de-AT',{maximumFractionDigits:2});
const statusLabels:Record<PassingStatus,string>={met:'Erfüllt',unmet:'Noch nicht erfüllt',pending:'Ergebnis fehlt'};
const optionalNumber=(value:string)=>value===''?null:Number(value);
type Props={data:AppData;course:Course;mutate:(path:string,method:string,body:unknown)=>Promise<unknown>};
export function CoursePassingRules({data,course,mutate}:Props){
 const storedRequirements=courseRequirements(data,course.id),saved=coursePassingRule(data,course.id),evaluation=evaluatePassingRule(data,course.id);
 const [draft,setDraft]=useState<PassingRule|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[remove,setRemove]=useState(false);
 const [analysisSheetId,setAnalysisSheetId]=useState<string|null>(null);
 const [sheetCount,setSheetCount]=useState('');
 const [additions,setAdditions]=useState<CourseRequirement[]>([]);
 const requirements=[...storedRequirements,...additions.filter(row=>!storedRequirements.some(savedRow=>savedRow.id===row.id))];
 const lock=useRef(false);
 const courseLabel=`${course.name} ${course.code}`.toLocaleLowerCase('de-AT');
 const analysisExercise=/\banalysis[\s-]*(2|ii)\b/.test(courseLabel)&&/\b(ue|übung|uebung)\b/.test(courseLabel);
 const analysisSheet=requirements.find(r=>r.id===analysisSheetId);
 const worksheetCount=Number(sheetCount);
 const invalidSheetCount=!!analysisSheetId&&(!Number.isInteger(worksheetCount)||worksheetCount<3);

 const edit=()=>{setError('');setAnalysisSheetId(null);setAdditions([]);setDraft(saved?structuredClone(saved):emptyPassingRule())};
 const updateGroup=(id:string,patch:Partial<PassingGroup>)=>setDraft(d=>d?{...d,groups:d.groups.map(g=>g.id===id?{...g,...patch}:g)}:d);
 async function save(value:PassingRule|null){
  if(lock.current||value&&invalidSheetCount)return;
  const message=value?passingRuleError(value,requirements):'';if(message){setError(message);return}
  lock.current=true;setBusy(true);setError('');
  try{
   if(value&&analysisSheet&&!invalidSheetCount&&(requirements.length!==storedRequirements.length||analysisSheet.dropLowest!==2||analysisSheet.worksheetCount!==worksheetCount)){
    const next=requirements.map(r=>r.id===analysisSheet.id?{...r,worksheetCount,dropLowest:2,worksheetFinalized:false,maximumPoints:undefined}:r);
    await mutate(`/settings/${requirementsKey(course.id)}`,'PUT',{value:JSON.stringify(next)});
   }
   await mutate(`/settings/${passingRuleKey(course.id)}`,'PUT',{value:JSON.stringify(value)});setDraft(null);setRemove(false)}catch(e){setError(e instanceof Error?e.message:'Bestehensregel konnte nicht gespeichert werden.')}finally{lock.current=false;setBusy(false)}
 }
 const addGroup=()=>{if(!draft)return;setDraft({...draft,groups:[...draft.groups,{id:crypto.randomUUID(),title:'Neuer Bestandteil',requirementIds:[],weight:null,minimum:null,mustFulfill:true,examMode:'each',aggregation:'points'}]})};
 const example=()=>{
  setAnalysisSheetId(null);
  setAdditions([]);
  const exams=storedRequirements.filter(r=>r.kind==='exam'),homework=storedRequirements.filter(r=>r.kind==='homework');
  setDraft({...draft||emptyPassingRule(),overallMinimum:50,groups:[
   ...(homework.length?[{id:crypto.randomUUID(),title:'Hausaufgaben',requirementIds:homework.map(r=>r.id),weight:40,minimum:50,mustFulfill:false,examMode:'each' as const,aggregation:'points' as const}]:[]),
   ...(exams.length?[{id:crypto.randomUUID(),title:'Klausuren',requirementIds:exams.map(r=>r.id),weight:60,minimum:50,mustFulfill:false,examMode:'each' as const,aggregation:'points' as const}]:[])
  ]});
 };
 const analysisTemplate=()=>{
  const sheets=storedRequirements.filter(r=>r.kind==='homework');
  const tests=storedRequirements.filter(r=>r.kind==='exam');
  const participation=storedRequirements.filter(r=>r.kind==='presentation'||r.kind==='other'&&/tafel|mitarbeit/i.test(r.title));
  if(sheets.length>1||tests.length>2||tests.some(r=>r.examScoreType==='grade')||participation.length>1||participation.some(r=>r.target!==100)){
   setError('Die vorhandenen Anforderungen sind für diese Vorlage nicht eindeutig. Wähle im Editor eine Blätter-Anforderung, zwei Tests mit Punkteeingabe und eine Prozentbewertung für Tafelvorträge und Mitarbeit.');
   return;
  }
  const created:CourseRequirement[]=[];
  const add=(id:string,fields:Omit<CourseRequirement,'id'|'current'>)=>{
   const row={...fields,id:`analysis-2-${course.id}-${id}`,current:0};
   created.push(row);
   return row;
  };
  const sheet=sheets[0]??add('sheets',{kind:'homework',title:'Angekreuzte Aufgaben',unit:'Kreuze',target:50,percentage:true,taskType:'Hausaufgabe'});
  const results=[...tests];
  for(let i=tests.length+1;i<=2;i++)results.push(add(`test-${i}`,{kind:'exam',title:`Test ${i}`,unit:'Prüfung',target:1,examScoreType:'points',dateMode:'unknown'}));
  const contribution=participation[0]??add('participation',{kind:'presentation',title:'Tafelvorträge und Mitarbeit',unit:'%',target:100});
  setAdditions(created);
  setError('');
  setAnalysisSheetId(sheet.id);
  setSheetCount(sheet.worksheetCount?.toString()??'');
  setDraft({...emptyPassingRule(),groups:[
   {id:'analysis-2-sheets',title:'Angekreuzte Aufgaben',requirementIds:[sheet.id],weight:40,minimum:50,mustFulfill:false,examMode:'each',aggregation:'points'},
   {id:'analysis-2-participation',title:'Tafelvorträge und Mitarbeit',requirementIds:[contribution.id],weight:20,minimum:null,mustFulfill:false,examMode:'each',aggregation:'points'},
   {id:'analysis-2-tests',title:'Beide Tests zusammen',requirementIds:results.map(r=>r.id),weight:40,minimum:50,mustFulfill:false,examMode:'combined',aggregation:'points'},
  ]});
 };
 const draftError=draft?passingRuleError(draft,requirements):'';
 return <section className="passing-rules passing-rules-quiet"><details className="passing-disclosure"><summary><span>Bestehensregel <small>{saved?'Gewichtung & Mindestleistungen':'Optional: Gewichtung & Mindestleistungen'}</small></span><span className="passing-disclosure-state">{evaluation?.error?'Bitte prüfen':evaluation?.hasConditions?(evaluation.status==='met'?'Erfüllt':evaluation.status==='pending'?'Bewertung offen':'Noch offen'):'Ansehen'}<ChevronDown size={15}/></span></summary><div className="passing-disclosure-body"><div className="passing-heading"><p className="muted">Gewichtung, Mindestleistungen und Gesamtschwelle sind optional.</p><button className="secondary" onClick={edit}>{saved?'Regel bearbeiten':'Regel einrichten'}</button></div>
 {evaluation&&!evaluation.error?<><div className={`passing-status ${evaluation.status}`}><strong>{!evaluation.hasConditions?'Keine Bestehensgrenzen festgelegt':evaluation.status==='met'?'Nach aktuellem Stand erfüllt':evaluation.status==='pending'?'Bewertung noch offen':'Bedingungen noch nicht erfüllt'}</strong>{evaluation.overall!==null&&<span>Gewichtetes Gesamtergebnis: {number(evaluation.overall)} %{saved?.overallMinimum!=null&&` · benötigt: ${number(saved!.overallMinimum!)} %`}</span>}</div><div className="passing-components">{evaluation.groups.map(({group,percentage,status,scores})=><div className="passing-component" key={group.id}><strong>{group.title}</strong><span>{percentage===null?(scores.length>1&&scores.every(s=>s.percentage!==null)&&group.aggregation==='points'?'Für Noten den Durchschnitt der Prozentwerte wählen':'Prozentergebnis noch offen'):`${number(percentage)} %`}{group.weight!==null?` · Gewicht: ${number(group.weight)} %`:''}</span><small>{group.minimum!==null?`Mindestens ${number(group.minimum)} %${group.examMode==='each'&&group.requirementIds.length>1&&evaluation.groups.find(x=>x.group.id===group.id)?.members.every(r=>r.kind==='exam')?' je Einzelleistung':''}`:group.mustFulfill?'Anforderungen müssen erfüllt sein':'Keine Mindestleistung'} · {statusLabels[status]}</small></div>)}</div>{evaluation.additional.length>0&&<p className="muted">Weitere Voraussetzungen: {evaluation.additional.map(x=>`${x.requirement.title} (${x.fulfilled?'erfüllt':'noch offen'})`).join(', ')}.</p>}<p className="muted passing-note">Berechnet mit den bisher erfassten Ergebnissen. Fehlende Punkte oder ein fehlender Bewertungsschlüssel bleiben offen.</p></>:evaluation?.error?<p role="status" className="save-error">{evaluation.error}</p>:<p className="muted">Noch keine kombinierte Regel hinterlegt. Deine einzelnen Anforderungen bleiben sichtbar.</p>}
 {saved&&!draft&&<button className="text-btn" onClick={()=>setRemove(true)}>Bestehensregel entfernen</button>}{remove&&<div className="setting-actions"><span>Bestehensregel entfernen? Die Anforderungen bleiben erhalten.</span><button className="secondary" disabled={busy} onClick={()=>setRemove(false)}>Abbrechen</button><button className="secondary" disabled={busy} onClick={()=>void save(null)}>Entfernen bestätigen</button></div>}
 </div></details>
 {draft&&<div className="modal-backdrop"><form className="modal passing-modal" onSubmit={e=>{e.preventDefault();void save(draft)}}><h2>Bestehensregel für {course.name}</h2><p className="muted">Leere Felder bedeuten: keine Gewichtung bzw. keine zusätzliche Mindestleistung. Anforderungen außerhalb der Bestandteile bleiben verpflichtend.</p><fieldset className="performance-fields" disabled={busy}>
 {analysisExercise && <button type="button" className="secondary" onClick={analysisTemplate}>Vorlage für Analysis 2 UE anwenden</button>}
 {analysisSheet && <DirectLabel>Blätter insgesamt (die zwei mit den wenigsten Kreuzen werden gestrichen)
  <input type="number" min="3" step="1" required value={sheetCount} onChange={event=>setSheetCount(event.target.value)}/>
 </DirectLabel>}
 {requirements.some(r=>r.kind==='exam')&&requirements.some(r=>r.kind==='homework')&&<button type="button" className="secondary" onClick={example}>Vorlage: 40 % Hausaufgaben + 60 % Klausuren, mindestens je 50 %</button>}
 {draft.groups.map((group,index)=>{const allExams=group.requirementIds.length>0&&group.requirementIds.every(id=>requirements.find(r=>r.id===id)?.kind==='exam');return <section className="passing-group-editor" key={group.id}><div className="passing-heading"><h3>Bestandteil {index+1}</h3><button type="button" className="text-btn" onClick={()=>setDraft({...draft,groups:draft.groups.filter(g=>g.id!==group.id)})}>Entfernen</button></div><DirectLabel>Bezeichnung<input required value={group.title} onChange={e=>updateGroup(group.id,{title:e.target.value})}/></DirectLabel><div className="performance-task-options">{group.requirementIds.filter(id=>!requirements.some(r=>r.id===id)).map(id=><DirectLabel key={id}><input type="checkbox" checked onChange={()=>updateGroup(group.id,{requirementIds:group.requirementIds.filter(x=>x!==id)})}/>Entfernte Anforderung – Zuordnung aufheben</DirectLabel>)}{requirements.map(r=>{const elsewhere=draft.groups.some(g=>g.id!==group.id&&g.requirementIds.includes(r.id));return <DirectLabel key={r.id}><input type="checkbox" disabled={elsewhere} checked={group.requirementIds.includes(r.id)} onChange={e=>{const ids=e.target.checked?[...group.requirementIds,r.id]:group.requirementIds.filter(id=>id!==r.id);updateGroup(group.id,{requirementIds:ids,...(!ids.every(id=>requirements.find(x=>x.id===id)?.kind==='exam')?{examMode:'each'}:{})})}}/>{r.title}{elsewhere?' (anderem Bestandteil zugeordnet)':''}</DirectLabel>})}</div>
 <div className="form-grid"><DirectLabel>Gewichtung (%) – optional<input type="number" min="0" max="100" step="any" placeholder="Keine Gewichtung" value={group.weight??''} onChange={e=>updateGroup(group.id,{weight:optionalNumber(e.target.value)})}/></DirectLabel><DirectLabel>Mindestleistung (%) – optional<input type="number" min="0" max="100" step="any" placeholder="Keine Mindestleistung" value={group.minimum??''} onChange={e=>updateGroup(group.id,{minimum:optionalNumber(e.target.value)})}/></DirectLabel></div>
 {allExams&&<DirectLabel>Bei mehreren Klausuren<select value={group.examMode} onChange={e=>updateGroup(group.id,{examMode:e.target.value as PassingGroup['examMode']})}><option value="each">Jede Klausur einzeln bestehen / Mindestleistung je Klausur</option><option value="combined">Gemeinsames Ergebnis zählt – Ausgleich möglich</option></select></DirectLabel>}
 {group.requirementIds.length>1&&<DirectLabel>Gemeinsames Prozentergebnis berechnen aus<select value={group.aggregation} onChange={e=>updateGroup(group.id,{aggregation:e.target.value as PassingGroup['aggregation']})}><option value="points">Summe erreichter / möglicher Punkte</option><option value="average">Durchschnitt der Prozentwerte (jede Leistung gleich gewichtet)</option></select></DirectLabel>}
 <DirectLabel className="passing-checkbox"><input type="checkbox" checked={group.mustFulfill} onChange={e=>updateGroup(group.id,{mustFulfill:e.target.checked})}/>Zusätzlich die ursprünglichen Anforderungen erfüllen{allExams&&group.minimum!==null?' (Klausuren werden anhand der Mindestleistung beurteilt)':''}</DirectLabel>{group.examMode==='combined'&&<p className="muted">Die gemeinsame Mindestleistung ersetzt das einzelne Bestehen. Dafür eine Mindestleistung eintragen oder die zusätzliche Pflicht deaktivieren.</p>}</section>})}
 <button type="button" className="secondary" onClick={addGroup}>Bestandteil hinzufügen</button>
 <DirectLabel>Gesamtschwelle (%) – optional<input type="number" min="0" max="100" step="any" placeholder="Keine Gesamtschwelle" value={draft.overallMinimum??''} onChange={e=>setDraft({...draft,overallMinimum:optionalNumber(e.target.value)})}/></DirectLabel><p className="muted">Gewichtungen müssen zusammen 100 % ergeben. Ohne Gewichtungen werden nur Mindestleistungen und verpflichtende Anforderungen geprüft.</p>
 <details className="grade-scale"><summary>Noten in Prozent umrechnen (optional)</summary><p className="muted">Nur nötig, wenn Noten in ein gewichtetes Prozentergebnis einfließen. Trage die Umrechnung ein, die für deinen Kurs gilt. Für gemeinsame Ergebnisse mit Noten bitte den Durchschnitt der Prozentwerte wählen.</p>{draft.gradeScale.map((row,i)=><div className="grade-scale-row" key={i}><DirectLabel>Note<input required placeholder="z. B. Sehr gut" value={row.grade} onChange={e=>setDraft({...draft,gradeScale:draft.gradeScale.map((x,j)=>i===j?{...x,grade:e.target.value}:x)})}/></DirectLabel><DirectLabel>Entspricht (%)<input required type="number" min="0" max="100" step="any" value={Number.isNaN(row.percentage)?'':row.percentage} onChange={e=>setDraft({...draft,gradeScale:draft.gradeScale.map((x,j)=>i===j?{...x,percentage:e.target.valueAsNumber}:x)})}/></DirectLabel><button type="button" className="text-btn" onClick={()=>setDraft({...draft,gradeScale:draft.gradeScale.filter((_,j)=>j!==i)})}>Entfernen</button></div>)}<button type="button" className="secondary" onClick={()=>setDraft({...draft,gradeScale:[...draft.gradeScale,{grade:'',percentage:0}]})}>Note zuordnen</button></details>
 </fieldset>{draftError&&<p role="status" className="save-error">{draftError}</p>}{error&&<p role="alert" className="save-error">{error}</p>}<div className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>setDraft(null)}>Abbrechen</button><button className="primary" disabled={busy||invalidSheetCount||!!draftError}>{busy?'Speichern …':'Regel speichern'}</button></div></form></div>}
 {!draft&&error&&<p role="alert" className="save-error">{error}</p>}
 </section>;
}
