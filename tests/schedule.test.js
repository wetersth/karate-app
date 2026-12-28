import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduledSlots, expectedSlots, monthStats, attendanceMark, visitChange, groupAt, groupChange, statusChange, nearestTraining, monthDates, shiftMonth, dayRecords } from '../src/schedule.js';
const morning={status:'active',trainingSlot:'10:00',joinedOn:'2026-12-01'};
const evening={status:'active',trainingSlot:'18:30',joinedOn:'2026-12-01'};
test('Tuesday and Thursday have two separate sessions; Saturday is one common class',()=>{
  assert.deepEqual(scheduledSlots('2026-12-29'),['10:00','18:30']);
  assert.deepEqual(scheduledSlots('2026-12-31'),['10:00','18:30']);
  assert.deepEqual(scheduledSlots('2027-01-02'),['common']);
  assert.deepEqual(scheduledSlots('2026-12-30'),[]);
  assert.deepEqual(expectedSlots(morning,'2026-12-29'),['10:00']);
  assert.deepEqual(expectedSlots(evening,'2026-12-29'),['18:30']);
  assert.deepEqual(expectedSlots({...morning,trainingSlot:'both'},'2026-12-29'),['10:00','18:30']);
  assert.deepEqual(expectedSlots({...morning,trainingSlot:'both'},'2027-01-02'),['common']);
});
test('Calendar accounts for month boundaries and leap years',()=>{
  assert.equal(monthDates('2024-02').length,29);
  assert.equal(monthDates('2026-02').length,28);
  assert.equal(shiftMonth('2026-12',1),'2027-01');
  assert.equal(nearestTraining('2026-12-31',1,false),'2027-01-02');
  assert.equal(nearestTraining('2026-12-28',-1),'2026-12-26');
  assert.equal(monthStats(morning,'2026-12','2026-12-31').planned,14);
});
test('Two visits on the same day count separately and additional class is visible',()=>{
  let s={...morning};
  s.visits=visitChange(s,'2026-12-29','10:00','yes');
  s.visits=visitChange(s,'2026-12-29','18:30','yes');
  assert.equal(monthStats(s,'2026-12','2026-12-29').total,2);
  assert.equal(monthStats(s,'2026-12','2026-12-29').extra,1);
  assert.equal(dayRecords(s,'2026-12-29').filter(r=>r.mark==='yes').length,2);
  s.visits=visitChange(s,'2026-12-29','18:30','yes');
  assert.equal(monthStats(s,'2026-12','2026-12-29').total,1);
});
test('Legacy Saturday duplicate marks are consolidated without deleting old records',()=>{
  let s={...morning,visits:{'2026-12-26':{'10:00':'yes','18:30':'yes'}}};
  assert.equal(attendanceMark(s,'2026-12-26','common'),'yes');
  assert.equal(monthStats(s,'2026-12','2026-12-29').total,1);
  s.visits=visitChange(s,'2026-12-26','common','yes');
  assert.equal(attendanceMark(s,'2026-12-26','common'),undefined);
  assert.equal(s.visits['2026-12-26']['10:00'],'yes');
});
test('Cancelled sessions, enrollment and pause do not enter plan',()=>{
  assert.deepEqual(expectedSlots(morning,'2026-12-29',{'2026-12-29':['10:00']}),[]);
  assert.deepEqual(expectedSlots({...morning,joinedOn:'2026-12-30'},'2026-12-29'),[]);
  assert.deepEqual(expectedSlots({...morning,trainingSlot:''},'2026-12-29'),[]);
  const s={...morning,...statusChange(morning,'temporarily_inactive','2026-12-29')};
  assert.deepEqual(expectedSlots(s,'2026-12-26'),['common']);
  assert.deepEqual(expectedSlots(s,'2026-12-29'),[]);
});
test('Group transfer preserves historical group and planned sessions',()=>{
  const s={...morning,...groupChange(morning,'18:30','2026-12-29')};
  assert.equal(groupAt(s,'2026-12-24'),'10:00');
  assert.equal(groupAt(s,'2026-12-29'),'18:30');
  assert.deepEqual(expectedSlots(s,'2026-12-31'),['18:30']);
});
test('No unmarked training is silently counted as a missed class',()=>{
  const s={...morning,visits:{'2026-12-29':{'10:00':'no'}}};
  const stats=monthStats(s,'2026-12','2026-12-29');
  assert.equal(stats.missed,1);assert.ok(stats.unmarked>0);assert.ok(stats.future>0);
  assert.equal(stats.attended+stats.missed+stats.unmarked+stats.future,stats.planned);
});
