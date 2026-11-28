import type { Semester } from './semesters';
import type { AppData, Course, RecurringEvent, Session } from './types';
export const courseOf = (s:Session,data:AppData)=>data.tasks.find(t=>t.id===s.task_id)?.course_id??s.course_id??null;
export const isLecture=(s:Session)=>['Vorlesung','Übung','Lehrveranstaltung'].includes(s.kind);
export const duration=(s:Session)=>Math.max(0,(new Date(s.ended_at).getTime()-new Date(s.started_at).getTime())/60000);
const key=(d:Date)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
export const exclusionKey=(eventId:number)=>`lecture-exclusions-${eventId}`;
export const unplannedKey=(eventId:number)=>`lecture-unplanned-${eventId}`;
function dateSetting(data:AppData,settingKey:string):string[]{
 try{const value=JSON.parse(data.settings.find(s=>s.key===settingKey)?.value||'[]');return Array.isArray(value)?value.filter((d:unknown)=>typeof d==='string'):[]}catch{return []}
}
export const canceledDates=(data:AppData,eventId:number)=>dateSetting(data,exclusionKey(eventId));
export const unplannedDates=(data:AppData,eventId:number)=>dateSetting(data,unplannedKey(eventId));
// Both statuses suppress calendar occurrences, attendance requests and homework.
export const excludedDates=(data:AppData,eventId:number)=>Array.from(new Set([...canceledDates(data,eventId),...unplannedDates(data,eventId)]));
export function occurrenceDates(event:RecurringEvent):string[]{
 if(!event.ends_on)return [];
 const day=new Date(`${event.starts_on}T00:00`),last=new Date(`${event.ends_on}T23:59:59`),dates:string[]=[];
 if(!Number.isFinite(day.getTime())||!Number.isFinite(last.getTime())||!Number.isInteger(event.weekday)||event.weekday<0||event.weekday>6)return dates;
 day.setDate(day.getDate()+(event.weekday-day.getDay()+7)%7);
 for(;day<=last;day.setDate(day.getDate()+7))dates.push(key(day));
 return dates;
}
export function lastOccurrence(startsOn:string,weekday:number,count:number):string{
 const day=new Date(`${startsOn}T00:00`);
 if(!Number.isFinite(day.getTime())||!Number.isInteger(count)||count<1||count>520)return '';
 day.setDate(day.getDate()+(weekday-day.getDay()+7)%7+(count-1)*7);
 return key(day);
}
export const attendanceKey=(eventId:number,date:string)=>`lecture-attendance-${eventId}-${date}`;
export function attendanceAnswer(data:AppData,eventId:number,date:string):'yes'|'no'|null{
 const value=data.settings.find(s=>s.key===attendanceKey(eventId,date))?.value;
 return value==='planned-no'?'no':value==='yes'||value==='no'?value:null;
}
export function attendanceRequests(data:AppData,now=new Date()){
 return data.recurring.filter(e=>e.course_id).flatMap(event=>{
  const excluded=new Set(excludedDates(data,event.id));
  // Open-ended series only need occurrences through today.
  return occurrenceDates({...event,ends_on:event.ends_on||key(now)}).filter(date=>!excluded.has(date)&&new Date(`${date}T${event.start_time}`)<=now).map(date=>({event,date,answer:data.settings.find(s=>s.key===attendanceKey(event.id,date))?.value==='planned-no'?null:attendanceAnswer(data,event.id,date)}));
 }).sort((a,b)=>`${b.date}T${b.event.start_time}`.localeCompare(`${a.date}T${a.event.start_time}`));
}
// Only confirmed, completed occurrences increase progress.
export function attendance(data:AppData,now=new Date()):Session[]{
 const result:Session[]=[];
 for(const event of data.recurring){
  if(!event.auto_track||!event.course_id)continue;
  const excluded=new Set(excludedDates(data,event.id));
  for(const date of occurrenceDates({...event,ends_on:event.ends_on||key(now)})){
   if(excluded.has(date)||attendanceAnswer(data,event.id,date)!=='yes')continue;
   const started_at=`${date}T${event.start_time}`,ended_at=`${date}T${event.end_time}`;
   const start=new Date(started_at),end=new Date(ended_at);
   if(end>now||end<=start)continue;
   // A manually recorded lecture replaces the overlapping automatic occurrence.
   if(data.sessions.some(s=>isLecture(s)&&courseOf(s,data)===event.course_id&&new Date(s.started_at)<end&&new Date(s.ended_at)>start))continue;
   result.push({id:-result.length-1,task_id:null,course_id:event.course_id,started_at,ended_at,kind:'Lehrveranstaltung',note:event.title});
  }
 }
 return result;
}
export function courseProgress(course:Course,data:AppData,now=new Date()){
 const sessions=data.sessions.filter(s=>courseOf(s,data)===course.id);
 const work=sessions.filter(s=>!isLecture(s)).reduce((sum,s)=>sum+duration(s),0);
 const lecture=[...sessions.filter(isLecture),...attendance(data,now).filter(s=>s.course_id===course.id)].reduce((sum,s)=>sum+duration(s),0);
 const target=course.ects*course.hours_per_ects*60;
 const planned=data.recurring.filter(e=>e.course_id===course.id&&e.auto_track).reduce((sum,e)=>{
  const excluded=new Set(excludedDates(data,e.id));
  const count=occurrenceDates(e).filter(date=>!excluded.has(date)).length;
  return sum+count*Math.max(0,(new Date(`2000-01-01T${e.end_time}`).getTime()-new Date(`2000-01-01T${e.start_time}`).getTime())/60000);
 },0);
 const workTarget=Math.max(0,target-Math.max(planned,lecture));
 const workloadEcts=course.hours_per_ects>0?(work+lecture)/(60*course.hours_per_ects):null;
 return {work,lecture,target,planned,workTarget,workloadEcts,workPercent:workTarget?work/workTarget*100:0,totalPercent:target?(work+lecture)/target*100:0};
}
export function courseWorkload(courses:Course[],data:AppData,now=new Date()){
 const minutesByCourse=new Map<number,{work:number;lecture:number}>();
 for(const session of [...data.sessions,...attendance(data,now)]){
  const id=courseOf(session,data);
  if(id===null)continue;
  const minutes=minutesByCourse.get(id)??{work:0,lecture:0};
  minutes[isLecture(session)?'lecture':'work']+=duration(session);
  minutesByCourse.set(id,minutes);
 }
 let totalEcts=0,workloadEcts=0,work=0,lecture=0,targetHours=0;
 for(const course of courses){
  const minutes=minutesByCourse.get(course.id)??{work:0,lecture:0};
  const courseHours=(minutes.work+minutes.lecture)/60;
  totalEcts+=course.ects;
  targetHours+=course.ects*course.hours_per_ects;
  work+=minutes.work;
  lecture+=minutes.lecture;
  if(course.hours_per_ects>0)workloadEcts+=Math.min(course.ects,courseHours/course.hours_per_ects);
 }
 return {totalEcts,workloadEcts,hours:(work+lecture)/60,targetHours,work,lecture};
}
export function dailyMinutes(sessions:Session[],day:Date){
 const end=new Date(day);end.setDate(end.getDate()+1);
 return sessions.reduce((sum,s)=>sum+Math.max(0,Math.min(end.getTime(),new Date(s.ended_at).getTime())-Math.max(day.getTime(),new Date(s.started_at).getTime()))/60000,0);
}

export function semesterSummary(sessions:Session[],now=new Date(),period?:Semester){
 const start=period?new Date(`${period.start}T00:00`):new Date(now.getFullYear()-(now.getMonth()<9?1:0),9,1);
 const end=period?new Date(`${period.end}T00:00`):new Date(start.getFullYear()+1,8,30);
 const exclusiveEnd=new Date(end);exclusiveEnd.setDate(exclusiveEnd.getDate()+1);
 const until=Math.min(now.getTime(),exclusiveEnd.getTime());
 const minutes=sessions.reduce((sum,s)=>sum+Math.max(0,Math.min(until,new Date(s.ended_at).getTime())-Math.max(start.getTime(),new Date(s.started_at).getTime()))/60000,0);
 const averageStart=period?new Date(`${period.averageStart}T00:00`):new Date(start);
 if(!period&&start.getFullYear()===2026)averageStart.setDate(5);
 const averageMinutes=sessions.reduce((sum,s)=>sum+Math.max(0,Math.min(until,new Date(s.ended_at).getTime())-Math.max(averageStart.getTime(),new Date(s.started_at).getTime()))/60000,0);
 const lastDay=now<end?now:end;
 const days=Math.max(0,Math.floor((Date.UTC(lastDay.getFullYear(),lastDay.getMonth(),lastDay.getDate())-Date.UTC(averageStart.getFullYear(),averageStart.getMonth(),averageStart.getDate()))/86400000)+1);
 return {start,end,until,minutes,weeklyAverage:days?averageMinutes*7/days:0,days,averageStart};
}

export function weekComparison(sessions:Session[],first:Date,now=new Date()){
 const previous=new Date(first);previous.setDate(previous.getDate()-7);
 const cutoff=(now.getDay()+6)%7;
 const values=Array.from({length:7},(_,i)=>{
  const day=new Date(first);day.setDate(day.getDate()+i);
  const previousDay=new Date(previous);previousDay.setDate(previousDay.getDate()+i);
  return {current:dailyMinutes(sessions,day),previous:dailyMinutes(sessions,previousDay)};
 });
 const sum=(items:typeof values,field:'current'|'previous')=>items.reduce((total,v)=>total+v[field],0);
 const percent=(current:number,previous:number)=>previous?Math.round((current/previous-1)*100):null;
 return {full:percent(sum(values,'current'),sum(values,'previous')),toDay:percent(sum(values.slice(0,cutoff+1),'current'),sum(values.slice(0,cutoff+1),'previous')),weekday:now.toLocaleDateString('de-DE',{weekday:'long'})};
}

export function semesterWeeks(sessions:Session[],now=new Date(),period?:Semester){
 const {start,end:semesterEnd,until:cutoff}=semesterSummary([],now,period);
 if(now<start)return [];
 const first=new Date(start);first.setDate(first.getDate()-(first.getDay()+6)%7);
 const weeks:{start:Date;end:Date;minutes:number;work:number;lecture:number}[]=[];
 for(const day=new Date(first);day<=now&&day<=semesterEnd;day.setDate(day.getDate()+7)){
  const end=new Date(day);end.setDate(end.getDate()+7);
  const from=Math.max(start.getTime(),day.getTime()),until=Math.min(end.getTime(),cutoff);
  const totals=sessions.reduce((sum,s)=>{
   const minutes=Math.max(0,Math.min(until,new Date(s.ended_at).getTime())-Math.max(from,new Date(s.started_at).getTime()))/60000;
   if(isLecture(s))sum.lecture+=minutes;else sum.work+=minutes;
   return sum;
  },{work:0,lecture:0});
  const last=new Date(end);last.setDate(last.getDate()-1);if(last>semesterEnd)last.setTime(semesterEnd.getTime());
  weeks.push({start:new Date(Math.max(start.getTime(),day.getTime())),end:last,minutes:totals.work+totals.lecture,...totals});
 }
 return weeks;
}
