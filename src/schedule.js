// Calendar dates are local civil dates, not UTC timestamps.
export const MORNING = '10:00';
export const EVENING = '18:30';
export const COMMON = 'common';
export const GROUPS = [MORNING, EVENING, 'both'];
export const GROUP_LABEL = { [MORNING]: 'Утро · 10:00', [EVENING]: 'Вечер · 18:30', both: 'Обе группы' };
export const SLOT_LABEL = { [MORNING]: '10:00', [EVENING]: '18:30', [COMMON]: 'Общая' };
export const pad = n => String(n).padStart(2, '0');
export function parseDate(date) {
  const [y,m,d] = String(date).split('-').map(Number);
  return new Date(y,m-1,d,12);
}
export const isoDate = d => d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
export function shiftDate(date, delta) {
  const d = parseDate(date); d.setDate(d.getDate()+delta); return isoDate(d);
}
export function shiftMonth(month, delta) {
  const d = parseDate(month+'-01'); d.setMonth(d.getMonth()+delta); return isoDate(d).slice(0,7);
}
export function monthDates(month) {
  const d = parseDate(month+'-01');
  const count = new Date(d.getFullYear(),d.getMonth()+1,0).getDate();
  return Array.from({length:count},(_,i)=>month+'-'+pad(i+1));
}
export function monthName(month) {
  const str = parseDate(month+'-01').toLocaleDateString('ru-RU',{month:'long',year:'numeric'});
  return str.charAt(0).toUpperCase()+str.slice(1);
}
export function scheduledSlots(date) {
  const day = parseDate(date).getDay();
  return day === 2 || day === 4 ? [MORNING,EVENING] : day === 6 ? [COMMON] : [];
}
export function nearestTraining(date, direction=1, include=true) {
  let cursor = include ? date : shiftDate(date,direction);
  for(let i=0;i<8;i++,cursor=shiftDate(cursor,direction)) if(scheduledSlots(cursor).length) return cursor;
  return date;
}
export function groupAt(student,date) {
  const history = Array.isArray(student.groupHistory) ? student.groupHistory : [];
  const effective = history.filter(e=>e && e.from<=date).sort((a,b)=>a.from.localeCompare(b.from)).at(-1);
  const group = effective ? effective.slot : history.length ? '' : student.trainingSlot;
  return GROUPS.includes(group) ? group : '';
}
export function groupChange(student, slot, date) {
  if (!GROUPS.includes(slot)) return {};
  if (student.trainingSlot===slot) return {trainingSlot:slot};
  const history = Array.isArray(student.groupHistory) ? student.groupHistory.slice() :
    [{from:student.joinedOn || '1900-01-01',slot:GROUPS.includes(student.trainingSlot) ? student.trainingSlot : ''}];
  return { trainingSlot:slot, groupHistory:[...history.filter(e=>e.from!==date),{from:date,slot}].sort((a,b)=>a.from.localeCompare(b.from)) };
}
export function activeAt(student,date) {
  const history=Array.isArray(student.statusHistory)?student.statusHistory:[];
  const effective=history.filter(e=>e&&e.from<=date).sort((a,b)=>a.from.localeCompare(b.from)).at(-1);
  return (effective?.status || student.status || (student.active===false?'inactive':'active'))==='active';
}
export function statusChange(student,status,date) {
  if(student.status===status)return {status,active:status==='active'};
  const history=Array.isArray(student.statusHistory)?student.statusHistory.slice():[{from:student.joinedOn||'1900-01-01',status:student.status||'active'}];
  return {status,active:status==='active',statusHistory:[...history.filter(e=>e.from!==date),{from:date,status}].sort((a,b)=>a.from.localeCompare(b.from))};
}
export function expectedSlots(student,date,cancelled={}) {
  if (!activeAt(student,date)) return [];
  if (student.joinedOn && date<student.joinedOn) return [];
  const group=groupAt(student,date);
  if (!group) return [];
  return scheduledSlots(date).filter(slot=>!cancelled[date]?.includes(slot) && (slot===COMMON || group==='both' || group===slot));
}
export function attendanceMark(student,date,slot) {
  const entry=student.visits?.[date] || {};
  if (Object.hasOwn(entry,slot)) return ['yes','no'].includes(entry[slot]) ? entry[slot] : undefined;
  // Older Saturday records used two time slots. A shared class can count only once.
  if (slot===COMMON && scheduledSlots(date).includes(COMMON)) {
    if (entry[MORNING]==='yes'||entry[EVENING]==='yes') return 'yes';
    if (entry[MORNING]==='no'||entry[EVENING]==='no') return 'no';
  }
}
export function dayRecords(student,date) {
  const regular=scheduledSlots(date);
  const entry=student.visits?.[date] || {};
  const historical=Object.keys(entry).filter(slot=>!regular.includes(slot) && ['yes','no'].includes(entry[slot]) && !(regular.includes(COMMON)&&[MORNING,EVENING].includes(slot)));
  return [...regular,...historical].map(slot=>({slot,mark:attendanceMark(student,date,slot),historical:!regular.includes(slot)}));
}
export function visitChange(student,date,slot,value) {
  const visits={...student.visits}, entry={...visits[date]};
  const next = attendanceMark(student,date,slot)===value ? undefined : value;
  if (slot===COMMON && (Object.hasOwn(entry,MORNING)||Object.hasOwn(entry,EVENING))) {
    // Keep original legacy data, with an explicit override (null = cleared).
    entry[slot]=next??null;
  } else if (next) entry[slot]=next;
  else delete entry[slot];
  if(Object.keys(entry).length) visits[date]=entry;else delete visits[date];
  return visits;
}
export function monthStats(student,month,today,cancelled={}) {
  let planned=0,attended=0,missed=0,extra=0,unmarked=0,future=0;
  for(const date of monthDates(month)) {
    const expected=expectedSlots(student,date,cancelled);
    planned+=expected.length;
    for(const slot of expected) {
      const mark=attendanceMark(student,date,slot);
      if(date>today) future++;
      else if(mark==='yes') attended++;
      else if(mark==='no') missed++;
      else unmarked++;
    }
    if(date<=today) extra+=dayRecords(student,date).filter(r=>r.mark==='yes'&&!cancelled[date]?.includes(r.slot)&&!expected.includes(r.slot)).length;
  }
  return {planned,attended,missed,extra,unmarked,future,total:attended+extra};
}

