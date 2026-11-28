import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attendance, attendanceKey, attendanceRequests, courseProgress, dailyMinutes, semesterSummary, semesterWeeks, weekComparison, exclusionKey, lastOccurrence, occurrenceDates } from '../src/statistics';
import type { AppData, Course } from '../src/types';
const course:Course={id:1,name:'Mathe',code:'M',semester:'WS',ects:5,hours_per_ects:25,color:'#123456',description:''};
const data=():AppData=>({courses:[course],tasks:[],blocks:[],settings:[],sessions:[],recurring:[{id:1,course_id:1,title:'Vorlesung',weekday:1,start_time:'09:00',end_time:'10:30',starts_on:'2026-10-05',ends_on:'2026-10-26',auto_track:1}]});
test('Weekly attendance accrues only after a full occurrence has elapsed',()=>{
 const d=confirmedData();
 assert.equal(attendance(d,new Date('2026-10-05T10:00')).length,0);
 assert.equal(attendance(d,new Date('2026-10-05T10:30')).length,1);
 assert.equal(attendance(d,new Date('2026-10-18T12:00')).length,2);
 assert.equal(attendance(d,new Date('2027-01-01T12:00')).length,4);
});
test('Manual lecture replaces overlapping automatic occurrence',()=>{
 const d=confirmedData();d.sessions.push({id:1,course_id:1,task_id:null,started_at:'2026-10-05T09:00',ended_at:'2026-10-05T10:00',kind:'Vorlesung',note:''});
 assert.equal(attendance(d,new Date('2026-10-06T12:00')).length,0);
 assert.equal(courseProgress(course,d,new Date('2026-10-06T12:00')).lecture,60);
});
test('Self study target excludes semester attendance, total progress includes elapsed attendance',()=>{
 const d=confirmedData();d.sessions.push({id:1,course_id:1,task_id:null,started_at:'2026-10-06T09:00',ended_at:'2026-10-06T11:00',kind:'Selbstlernen',note:''});
 const p=courseProgress(course,d,new Date('2026-10-18T12:00'));
 assert.equal(p.target,7500);assert.equal(p.workTarget,7140);assert.equal(p.work,120);assert.equal(p.lecture,180);
 assert.equal(p.planned,360);assert.equal(p.workloadEcts,0.2);assert.equal(p.totalPercent,4);assert.equal(p.workPercent,120/7140*100);
});
test('Daily chart splits sessions across local midnight',()=>{
 const sessions=[{id:1,task_id:null,course_id:null,started_at:'2026-10-05T23:30',ended_at:'2026-10-06T01:00',kind:'Selbstlernen',note:''}];
 assert.equal(dailyMinutes(sessions,new Date('2026-10-05T00:00')),30);
 assert.equal(dailyMinutes(sessions,new Date('2026-10-06T00:00')),60);
});

test('Canceled occurrences are removed from attendance and the planned study target',()=>{
 const d=confirmedData();d.settings.push({key:exclusionKey(1),value:JSON.stringify(['2026-10-12'])});
 assert.equal(attendance(d,new Date('2026-10-18T12:00')).length,1);
 const p=courseProgress(course,d,new Date('2026-10-18T12:00'));
 assert.equal(p.lecture,90);assert.equal(p.planned,270);assert.equal(p.workTarget,7500-270);
 d.settings=d.settings.filter(s=>s.key!==exclusionKey(1));
 assert.equal(attendance(d,new Date('2026-10-18T12:00')).length,2);
});
test('A series can contain exactly six dates even if the start is not the selected weekday',()=>{
 const event={...data().recurring[0],starts_on:'2026-10-06',ends_on:lastOccurrence('2026-10-06',1,6)};
 const dates=occurrenceDates(event);
 assert.equal(dates.length,6);assert.equal(dates[0],'2026-10-12');assert.equal(dates[5],'2026-11-16');
 assert.equal(lastOccurrence('2026-10-06',1,0),'');assert.equal(lastOccurrence('2026-10-06',1,1.5),'');
});
test('A single date accrues once and ignores unrelated exclusions',()=>{
 const d=confirmedData();d.recurring[0]={...d.recurring[0],weekday:2,starts_on:'2026-10-06',ends_on:'2026-10-06'};
 d.settings.push({key:attendanceKey(1,'2026-10-06'),value:'yes'},{key:exclusionKey(2),value:'["2026-10-06"]'});
 assert.equal(occurrenceDates(d.recurring[0]).length,1);
 assert.equal(attendance(d,new Date('2026-10-05T12:00')).length,0);
 assert.equal(attendance(d,new Date('2026-12-01T12:00')).length,1);
 d.settings.push({key:exclusionKey(1),value:'["2026-10-06"]'});
 assert.equal(courseProgress(course,d,new Date('2026-12-01T12:00')).lecture,0);
});

function confirmedData():AppData{
 const d=data();d.settings=occurrenceDates(d.recurring[0]).map(date=>({key:attendanceKey(1,date),value:'yes'}));return d;
}
test('Unanswered past occurrences stay pending and never count as attendance',()=>{
 const d=data(),now=new Date('2026-10-18T12:00');
 assert.equal(attendance(d,now).length,0);
 assert.equal(attendanceRequests(d,now).filter(r=>r.answer===null).length,2);
 d.settings.push({key:attendanceKey(1,'2026-10-05'),value:'yes'},{key:attendanceKey(1,'2026-10-12'),value:'no'});
 assert.equal(attendance(d,now).length,1);
 assert.equal(attendanceRequests(d,now).filter(r=>r.answer===null).length,0);
 d.settings[0].value='no';assert.equal(attendance(d,now).length,0);
});
test('Requests appear at the exact start, exclude cancellations, and support open-ended series',()=>{
 const d=data();
 assert.equal(attendanceRequests(d,new Date('2026-10-05T08:59:59')).length,0);
 assert.equal(attendanceRequests(d,new Date('2026-10-05T09:00')).length,1);
 d.recurring[0].ends_on=null;
 d.settings.push({key:exclusionKey(1),value:'["2026-10-12"]'});
 assert.equal(attendanceRequests(d,new Date('2026-10-19T09:00')).length,2);
});

test('Semester totals clip sessions at October 1 and now, average excludes the first calendar week only in 2026',()=>{
 const session=(id:number,started_at:string,ended_at:string)=>({id,task_id:null,course_id:null,started_at,ended_at,kind:'Selbstlernen',note:''});
 const result=semesterSummary([
  session(1,'2026-09-30T23:00','2026-10-01T01:00'),
  session(2,'2026-10-28T10:00','2026-10-28T13:00'),
  session(3,'2026-10-29T10:00','2026-10-29T11:00'),
 ],new Date('2026-10-28T12:00'));
 assert.equal(result.minutes,180);assert.equal(result.days,24);assert.equal(result.weeklyAverage,35);
 assert.equal(semesterSummary([],new Date('2027-01-01T12:00')).start.getFullYear(),2026);
 assert.equal(semesterSummary([],new Date('2026-10-01T12:00')).weeklyAverage,0);
});

test('Never scheduled dates suppress attendance requests, automatic time and planned time',()=>{
 const d=confirmedData();d.settings.push({key:'lecture-unplanned-1',value:'["2026-10-12"]'});
 const now=new Date('2026-10-18T12:00');
 assert.equal(attendance(d,now).length,1);
 assert.equal(attendanceRequests(d,now).some(r=>r.date==='2026-10-12'),false);
 assert.equal(courseProgress(course,d,now).workTarget,7500-270);
});


test('Semester average keeps normal first weeks in later semesters',()=>{
 const sessions=[{id:1,task_id:null,course_id:null,started_at:'2027-10-01T10:00',ended_at:'2027-10-01T12:00',kind:'Selbstlernen',note:''}];
 const result=semesterSummary(sessions,new Date('2027-10-07T12:00'));
 assert.equal(result.minutes,120);assert.equal(result.days,7);assert.equal(result.weeklyAverage,120);
});

test('Weekly comparison uses full weeks and matching weekdays including all of Tuesday',()=>{
 const session=(id:number,started_at:string,ended_at:string)=>({id,task_id:null,course_id:null,started_at,ended_at,kind:'Selbstlernen',note:''});
 const sessions=[session(1,'2026-10-26T10:00','2026-10-26T12:00'),session(2,'2026-10-27T18:00','2026-10-27T20:00'),session(3,'2026-10-30T10:00','2026-10-30T14:00'),session(4,'2026-11-02T10:00','2026-11-02T12:00')];
 const result=weekComparison(sessions,new Date('2026-11-02T00:00'),new Date('2026-11-03T12:00'));
 assert.equal(result.full,-75);assert.equal(result.toDay,-50);
 assert.equal(weekComparison([],new Date('2026-11-02T00:00')).full,null);
});


test('Semester weekly bars clip at semester start and now and split across Monday',()=>{
 const session=(id:number,started_at:string,ended_at:string)=>({id,task_id:null,course_id:null,started_at,ended_at,kind:'Selbstlernen',note:''});
 const sessions=[session(1,'2026-09-30T23:00','2026-10-01T01:00'),session(2,'2026-10-04T23:30','2026-10-05T00:30'),session(3,'2026-10-06T11:00','2026-10-06T13:00')];
 const now=new Date('2026-10-06T12:00'),weeks=semesterWeeks(sessions,now);
 assert.equal(weeks.length,2);assert.deepEqual(weeks.map(w=>w.minutes),[90,90]);
 assert.equal(weeks[0].start.getDate(),1);assert.equal(weeks[0].end.getDate(),4);
 assert.equal(weeks[1].start.getDate(),5);
 assert.equal(weeks.reduce((sum,w)=>sum+w.minutes,0),semesterSummary(sessions,now).minutes);
 assert.equal(semesterWeeks([],now).length,2);
});


test('Weekly study and lectures sum to semester total, including DST and confirmed attendance',()=>{
 const d=confirmedData();
 d.sessions=[{id:1,task_id:null,course_id:1,kind:'Selbstlernen',note:'',started_at:'2026-10-25T23:30',ended_at:'2026-10-26T00:30'},
 {id:2,task_id:null,course_id:1,kind:'Vorlesung',note:'',started_at:'2026-10-26T09:00',ended_at:'2026-10-26T10:00'}];
 const now=new Date('2026-10-27T12:00'),sessions=[...d.sessions,...attendance(d,now)],weeks=semesterWeeks(sessions,now);
 assert.deepEqual(weeks.map(w=>w.work),[0,0,0,30,30]);
 assert.deepEqual(weeks.map(w=>w.lecture),[0,90,90,90,60]);
 for(const w of weeks)assert.equal(w.minutes,w.work+w.lecture);
 assert.equal(weeks.reduce((sum,w)=>sum+w.minutes,0),semesterSummary(sessions,now).minutes);
});
