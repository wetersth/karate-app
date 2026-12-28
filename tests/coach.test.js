import test from 'node:test';
import assert from 'node:assert/strict';
import {ledger,billing,totals,missedThree,sources,settingsFrom} from '../src/coach.js';
import {monthStats,statusChange} from '../src/schedule.js';
const m='2026-12',day=m+'-29';
const first={date:day,amount:10000}, second={date:day,amount:5000};
const student={status:'active',trainingSlot:'10:00',joinedOn:'2026-11-01',fees:{[m]:first},tariffs:{'2026-11':20000}};
test('Legacy single payment plus second instalment, undo only one',()=>{
 const s={...student,fees:ledger(student,m,second)};
 assert.equal(billing(s,m).paid,15000);
 assert.equal(billing(s,m).balance,5000);
 assert.equal(billing({...s,fees:ledger(s,m,null,0)},m).paid,5000);
 assert.deepEqual(student.fees[m],first);
});
test('Payment date and service month are distinct',()=>{
 const s={...student,fees:ledger(student,'2027-01',second)};
 const t=totals([s],m,{rates:{[m]:40}});
 assert.equal(t.received,15000);assert.equal(t.paid,10000);assert.equal(t.share,6000);
 assert.equal(totals([s],'2027-01').received,0);
});
test('Past months remain visible after leaving',()=>{
 const s={...student,...statusChange(student,'inactive','2026-12-01')};
 assert.equal(totals([s],'2026-11').debt,20000);
 assert.equal(billing(s,'2027-01').eligible,false);
 assert.equal(billing(s,m).paid,10000);
});
test('One-month invoice overrides recurring price, zero is intentional',()=>{
 const s={...student,invoice:{[m]:0},tariffs:{...student.tariffs,'2027-01':30000}};
 assert.equal(billing(s,m).balance,-10000);
 assert.equal(billing(s,'2026-11').due,20000);
 assert.equal(billing(s,'2027-01').due,30000);
});
test('Unknown tariffs create no estimated debt',()=>{
 const t=totals([{...student,tariffs:{}}],m);assert.equal(t.unknown,1);assert.equal(t.debt,0);assert.equal(t.share,null);
});
test('Cancellation preserves marks but excludes extras until restored',()=>{
 const s={...student,visits:{[day]:{'10:00':'yes','18:30':'yes'}}};
 assert.equal(monthStats(s,m,day,{[day]:['10:00']}).total,1);
 assert.equal(monthStats(s,m,day,{[day]:['10:00','18:30']}).extra,0);
 assert.equal(monthStats(s,m,day).total,2);
});
test('Only explicit consecutive absences trigger attention',()=>{
 const s={...student,visits:{[day]:{'10:00':'no'},'2026-12-26':{common:'no'},'2026-12-24':{'10:00':'no'}}};
 assert.equal(missedThree(s,day),true);
 assert.equal(missedThree(s,day,{'2026-12-26':['common']}),false);
 delete s.visits['2026-12-26'];assert.equal(missedThree(s,day),false);
});
test('Two instalments do not count as a renewal',()=>{
 const s={...student,source:'Школа',fees:ledger(student,m,second)};
 assert.equal(sources([s],'source')[0].repeat,0);
 assert.equal(sources([{...s,fees:ledger(s,'2027-01',second)}],'source')[0].repeat,1);
});
test('Settings survive JSON restore including 0% and unlimited capacity',()=>{
 assert.deepEqual(settingsFrom({'10:00':10,common:-4,rates:{[m]:0,'2027-01':200}}),{'10:00':10,rates:{[m]:0}});
});
