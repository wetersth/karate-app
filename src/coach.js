import {activeAt, expectedSlots, attendanceMark, monthDates, shiftDate, dayRecords} from './schedule.js';

export const amountSum = rows => rows.reduce((n,r)=>n+Number(r.amount),0);
export function payments(s,month) {
  const old=s.fees?.[month];
  return Array.isArray(old)?old:old?[old]:[];
}
export function ledger(s,month,operation,index) {
  const rows=payments(s,month).slice();
  if(operation) rows.push(operation);
  else rows.splice(index,1);
  const fees={...s.fees};
  if(rows.length) fees[month]=rows;
  else delete fees[month];
  return fees;
}
export function effective(history,month) {
  const key=Object.keys(history||{}).filter(k=>k<=month).sort().at(-1);
  return key ? history[key] : null;
}
export function billing(s,month) {
  const rows=payments(s,month);
  const enrolled=monthDates(month).some(d=>(!s.joinedOn||s.joinedOn<=d)&&activeAt(s,d));
  const override=s.invoice?.[month];
  const eligible=enrolled||rows.length>0||override!=null;
  const tariff=effective(s.tariffs,month);
  const due=override??(enrolled?tariff:null);
  const paid=amountSum(rows);
  return {s,eligible,tariff,due,paid,rows,balance:due==null?null:due-paid};
}
export function totals(people,month,settings={}) {
  const bills=people.map(s=>billing(s,month)).filter(b=>b.eligible);
  let received=0;
  for(const s of people) for(const key of Object.keys(s.fees||{}))
    received+=amountSum(payments(s,key).filter(p=>p.date?.slice(0,7)===month));
  const rate=effective(settings.rates,month);
  return {bills,received,rate,share:rate==null?null:Math.round(received*rate/100),
    paid:bills.reduce((n,b)=>n+b.paid,0),debt:bills.reduce((n,b)=>n+Math.max(0,b.balance??0),0),
    unknown:bills.filter(b=>b.due==null).length};
}
export function missedThree(s,today,cancelled={}) {
  if(!activeAt(s,today))return false;
  let streak=0;
  for(let date=today,i=0;i<90;i++,date=shiftDate(date,-1)) {
    if(s.joinedOn&&date<s.joinedOn||!activeAt(s,date))break;
    const slots=expectedSlots(s,date,cancelled);
    for(const {slot,mark} of dayRecords(s,date).reverse()) {
      if(cancelled[date]?.includes(slot))continue;
      if(mark==='yes')return false;
      if(!slots.includes(slot))continue;
      if(!mark){if(date===today)continue;return false;}
      if(++streak===3)return true;
    }
  }
  return false;
}
export function sources(people,field) {
  const map=new Map();
  for(const s of people) {
    const name=s[field]?.trim()||'Не указано';
    const key=name.toLocaleLowerCase('ru');
    const row=map.get(key)||{name,count:0,paid:0,repeat:0};
    const months=Object.keys(s.fees||{}).filter(m=>amountSum(payments(s,m))>0);
    row.count++;
    if(months.length)row.paid++;
    if(months.length>=2)row.repeat++;
    map.set(key,row);
  }
  return [...map.values()].sort((a,b)=>b.count-a.count);
}
export function settingsFrom(raw={}) {
  const clean={rates:{}};
  for(const k of ['10:00','18:30','common'])if(Number.isInteger(raw?.[k])&&raw[k]>=0)clean[k]=raw[k];
  for(const [k,v] of Object.entries(raw?.rates||{}))
    if(/^\d{4}-(0[1-9]|1[012])$/.test(k)&&Number.isFinite(v)&&v>=0&&v<=100)clean.rates[k]=v;
  return clean;
}
