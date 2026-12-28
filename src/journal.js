import { MORNING, EVENING, COMMON, GROUPS, GROUP_LABEL, SLOT_LABEL, parseDate, shiftDate, shiftMonth, monthDates, monthName, scheduledSlots, nearestTraining, groupAt, activeAt, groupChange, expectedSlots, attendanceMark, dayRecords, visitChange, monthStats } from './schedule.js';

const nameOf = s => [s.last,s.first].filter(Boolean).join(' ')||'Без имени';
const money = n => Number(n||0).toLocaleString('ru-RU')+' ₸';
const validFee = (s,month) => s.fees?.[month];
const groupName = s => GROUP_LABEL[s.trainingSlot] || 'Нужно выбрать группу';
const initials = s=> ((s.first||'?')[0]+(s.last||'?')[0]).toUpperCase();
const slotName = slot=>SLOT_LABEL[slot]||slot;
const stateName = v=>v==='yes'?'Был':v==='no'?'Пропуск':'Без отметки';
const status = v=>v==='yes'?'present':v==='no'?'absent':'pending';

export function createJournal({app,today,esc,dateFmt,list,update,getCancelled=()=>({}),setCancelled=()=>false,updateMany,refreshStudents}) {
  let day = nearestTraining(today(),-1), period=today().slice(0,7), slot=MORNING, query='',scope='group',feeFilter='all';
  const person = id => list().find(s=>s.id===id);
  const calendarLink = s=>`<button class="calendar-link" data-calendar="${esc(s.id)}">▦ Календарь</button>`;
  const isCancelled = (date,time)=>getCancelled()[date]?.includes(time);
  const validTraining = (date,time)=>scheduledSlots(date).includes(time)&&!isCancelled(date,time);
  const canMark = (s,date,time)=>date<=today()&&(!s.joinedOn||date>=s.joinedOn)&&validTraining(date,time);
  function statsCards(items) {
    return `<div class="j-stats">${items.map(([n,l,c=''])=>`<div class="j-stat ${c}"><strong>${esc(n)}</strong><small>${esc(l)}</small></div>`).join('')}</div>`;
  }
  function controls(s,date,time) {
    const v=attendanceMark(s,date,time);
    return `<div class="j-mark" data-person="${esc(s.id)}" data-time="${esc(time)}" aria-label="Посещение ${esc(slotName(time))}">
      ${[['yes','✓ Был'],['no','× Нет']].map(([value,label])=>`<button type="button" data-mark="${value}" aria-pressed="${v===value}" ${!canMark(s,date,time)?'disabled':''} class="${v===value?status(v):''}">${label}</button>`).join('')}
    </div>`;
  }
  function markVisit(b,date) {
    const {person:id,time}=b.parentElement.dataset;
    const s=person(id);
    if(!s||!canMark(s,date,time))return false;
    return update(id,{visits:visitChange(s,date,time,b.dataset.mark)});
  }
  function groupPicker(s) {
    return `<select aria-label="Группа ученика" data-group="${esc(s.id)}" class="j-group-select"><option value="" disabled ${!GROUPS.includes(s.trainingSlot)?'selected':''}>Выбрать группу</option>${GROUPS.map(g=>`<option value="${g}" ${s.trainingSlot===g?'selected':''}>${GROUP_LABEL[g]}</option>`).join('')}</select>`;
  }
  function modal() {
    const d=document.createElement('dialog'); d.className='journal j-dialog'; document.body.append(d);
    d.onclose=()=>d.remove(); return d;
  }
  function showCalendar(id) {
    let selected=app.querySelector('#journal[data-mode="attendance"]')?day:today();
    const dialog=modal();
    let changed=false;dialog.onclose=()=>{dialog.remove();if(changed&&refreshStudents)refreshStudents();};
    function draw() {
      const s=person(id); if(!s){dialog.close();return;}
      const month=selected.slice(0,7), dates=monthDates(month), stats=monthStats(s,month,today(),getCancelled());
      const first=parseDate(dates[0]);
      const cells=dates.map(date=>{
        const records=dayRecords(s,date), expected=expectedSlots(s,date,getCancelled());
        const visible=records;
        const count=records.filter(r=>r.mark==='yes').length;
        const klass=[date===selected?'selected':'',date===today()?'today':'',date>today()?'future':'',!scheduledSlots(date).length?'rest':'',count?'has-visits':''].join(' ');
        return `<button class="j-day ${klass}" data-day="${date}" aria-label="${dateFmt(date)}, посещений: ${count}" aria-pressed="${date===selected}"><b>${Number(date.slice(-2))}</b><span class="day-dots">${visible.map(r=>`<i class="${isCancelled(date,r.slot)?'cancelled':r.mark?status(r.mark):!expected.includes(r.slot)?'not-planned':date>today()?'future-dot':'pending'}" title="${esc(slotName(r.slot))}: ${stateName(r.mark)}"></i>`).join('')}</span>${count>1?'<em>2×</em>':''}</button>`;
      });
      const expected=expectedSlots(s,selected,getCancelled()), records=dayRecords(s,selected);
      const selectedSlots=records.filter(r=>scheduledSlots(selected).includes(r.slot)||r.mark);
      dialog.innerHTML=`<div class="j-dialog-head"><div><small>Личная карточка</small><h2>${esc(nameOf(s))}</h2><span class="j-chip">${esc(groupName(s))}</span></div><button data-close aria-label="Закрыть">✕</button></div>
      <div class="j-date-nav"><button data-shift="-1" ${month<='1900-01'?'disabled':''} aria-label="Предыдущий месяц">‹</button><strong>${monthName(month)}</strong><button data-shift="1" ${month>='2099-12'?'disabled':''} aria-label="Следующий месяц">›</button></div>
      ${statsCards([[stats.total,'Посещено','green'],[stats.planned,'По плану'],[stats.missed,'Пропуски','red'],[stats.extra,'Доп. занятия','blue']])}
      <p class="j-caption">Без отметки до сегодня: ${stats.unmarked} · Впереди: ${stats.future}</p>
      <div class="j-days">${'Пн Вт Ср Чт Пт Сб Вс'.split(' ').map(d=>`<small>${d}</small>`).join('')}${'<span></span>'.repeat((first.getDay()+6)%7)}${cells.join('')}</div>
      <div class="j-legend"><span><i class="present"></i> Был</span><span><i class="absent"></i> Пропуск</span><span><i class="pending"></i> План</span><span><i class="cancelled"></i> Отмена</span><span>Слева 10:00, справа 18:30; Сб — одно</span><span>2× — два занятия</span></div>
      <div class="j-detail"><h3>${dateFmt(selected)} · ${parseDate(selected).toLocaleDateString('ru-RU',{weekday:'long'})}</h3>
      ${selectedSlots.length?selectedSlots.map(r=>`<div class="j-detail-row"><div><b>${esc(slotName(r.slot))}</b><small>${isCancelled(selected,r.slot)?'Отменено':r.historical?'Старая запись':expected.includes(r.slot)?'Основное занятие':'Дополнительное занятие'} · ${stateName(r.mark)}</small></div>${r.historical?'':controls(s,selected,r.slot)}</div>`).join(''):'<p class="j-muted">По расписанию занятий нет.</p>'}
      ${selected>today()?'<p class="j-caption">Будущее занятие: отметка пока недоступна.</p>':''}
      ${!GROUPS.includes(s.trainingSlot)?`<p class="j-caption">Назначьте группу для расчёта плана.</p>${groupPicker(s)}`:''}</div>`;
    }
    dialog.onclick=e=>{
      const b=e.target.closest('button'); if(!b||b.disabled)return;
      if(b.hasAttribute('data-close'))return dialog.close();
      if(b.dataset.day)selected=b.dataset.day;
      if(b.dataset.shift)selected=shiftMonth(selected.slice(0,7),Number(b.dataset.shift))+'-01';
      if(b.dataset.mark&&markVisit(b,selected)){changed=true;refresh();}
      draw();
    };
    dialog.onchange=e=>{const el=e.target;if(el.dataset.group){const s=person(id);if(update(id,groupChange(s,el.value,today()))){changed=true;refresh();draw();}}};
    draw();dialog.showModal();
  }
  function editFee(s) {
    const feeMonth=period, old=validFee(s,feeMonth), dialog=modal();
    dialog.innerHTML=`<form><div class="j-dialog-head"><div><small>Оплата · ${monthName(feeMonth)}</small><h2>${esc(nameOf(s))}</h2></div><button type="button" data-close aria-label="Закрыть">✕</button></div>
    <label>Сумма, ₸<input required name="amount" type="number" min="1" max="999999999" step="1" inputmode="numeric" value="${esc(old?.amount)}"></label>
    <label>Дата оплаты<input required name="paid" type="date" max="${today()}" value="${esc(old?.date||today())}"></label>
    <button class="j-primary" type="submit">Сохранить оплату</button>${old?'<button type="button" data-clear class="j-danger">Удалить запись</button>':''}</form>`;
    const form=dialog.querySelector('form');
    function commit(value){const fees={...person(s.id).fees};if(value)fees[feeMonth]=value;else delete fees[feeMonth];if(update(s.id,{fees})){dialog.close();refresh();}}
    form.onsubmit=e=>{e.preventDefault();commit({amount:form.elements.amount.valueAsNumber,date:form.elements.paid.value});};
    form.querySelector('[data-close]').onclick=()=>dialog.close();
    const clear=form.querySelector('[data-clear]');if(clear)clear.onclick=()=>{if(confirm('Удалить запись об оплате?'))commit(null);};
    dialog.showModal();
  }
  function viewHTML(view) {
    query='';scope='group';feeFilter='all';
    const fees=view==='fees';
    return `<section id="journal" class="journal" data-mode="${view}">
    <div class="j-heading"><div><h1>${fees?'Оплата':'Журнал посещений'}</h1><p>${fees?'Учёт ежемесячных платежей':'Вт и Чт · 10:00 / 18:30 · Сб · общая'}</p></div></div>
    <div id="journalDate"></div><div id="journalStats"></div>
    <div class="j-search"><input id="filterNames" placeholder="Поиск по имени или фамилии" aria-label="Поиск ученика"><select id="journalFilter" aria-label="Фильтр учеников">${fees?'<option value="all">Все</option><option value="paid">С оплатой</option><option value="unpaid">Без оплаты</option>':'<option value="group">По группе</option><option value="all">Все ученики</option><option value="unmarked">Без отметки</option><option value="unassigned">Без группы</option>'}</select></div>
    <div id="rows"></div></section>`;
  }
  function refresh() {
    const root=app.querySelector('#journal');if(!root)return;
    const fees=root.dataset.mode==='fees';
    const datePart=root.querySelector('#journalDate');
    const statsPart=root.querySelector('#journalStats');
    const rows=root.querySelector('#rows');
    const people=list().slice().sort((a,b)=>nameOf(a).localeCompare(nameOf(b),'ru'));
    const match=s=>nameOf(s).toLowerCase().includes(query.trim().toLowerCase());
    if(fees){
      datePart.innerHTML=`<div class="j-date-nav"><button data-month="-1" ${period<='1900-01'?'disabled':''} aria-label="Предыдущий месяц">‹</button><label><strong>${monthName(period)}</strong><input id="period" type="month" min="1900-01" max="2099-12" value="${period}" aria-label="Месяц оплаты"></label><button data-month="1" ${period>='2099-12'?'disabled':''} aria-label="Следующий месяц">›</button></div>`;
      const eligible=people.filter(s=>s.status==='active'||validFee(s,period)).filter(s=>!s.joinedOn||s.joinedOn.slice(0,7)<=period||validFee(s,period));
      const paid=eligible.filter(s=>validFee(s,period));
      statsPart.innerHTML=statsCards([[money(paid.reduce((sum,s)=>sum+Number(validFee(s,period).amount||0),0)),'Поступления','green'],[paid.length,'С оплатой'],[eligible.length-paid.length,'Без оплаты','red']]);
      const visible=eligible.filter(match).filter(s=>feeFilter==='all'||(feeFilter==='paid')===!!validFee(s,period));
      rows.innerHTML=visible.map(s=>{const p=validFee(s,period);return `<article class="j-entry"><div class="j-person"><span class="j-avatar">${esc(initials(s))}</span><div><b>${esc(nameOf(s))}</b><small>${esc(groupName(s))}${p?' · '+esc(dateFmt(p.date)) : ''}</small></div></div><button data-fee="${esc(s.id)}" class="${p?'present':'j-primary'}">${p?money(p.amount):'Внести оплату'}</button></article>`;}).join('')||'<div class="j-empty">Нет учеников по выбранному фильтру.</div>';
      return;
    }
    const slots=scheduledSlots(day);if(!slots.includes(slot))slot=slots[0]||MORNING;
    datePart.innerHTML=`<div class="j-date-nav"><button data-date="-1" ${day<='1900-01-06'?'disabled':''} aria-label="Предыдущая тренировка">‹</button><label><strong>${parseDate(day).toLocaleDateString('ru-RU',{weekday:'long',day:'numeric',month:'long'})}</strong><input id="period" type="date" min="1900-01-01" max="2099-12-31" value="${day}" aria-label="Дата тренировки"></label><button data-date="1" ${day>='2099-12-29'?'disabled':''} aria-label="Следующая тренировка">›</button><button data-today>Сегодня</button></div>
    ${slots.length?`<div class="j-slots">${slots.map(time=>`<button data-slot="${time}" aria-pressed="${time===slot}" class="${time===slot?'chosen':''}"><small>${time===COMMON?'Суббота':time===MORNING?'Утренняя':'Вечерняя'}</small><b>${slotName(time)}${isCancelled(day,time)?' · отмена':''}</b></button>`).join('')}</div>`:''}`;
    const expected=people.filter(s=>expectedSlots(s,day,getCancelled()).includes(slot));
    const prior=people.filter(s=>attendanceMark(s,day,slot));
    const allEligible=people.filter(s=>(activeAt(s,day)&&(!s.joinedOn||day>=s.joinedOn))||prior.includes(s));
    const roster=allEligible.filter(s=>expected.includes(s)||prior.includes(s));
    const present=prior.filter(s=>attendanceMark(s,day,slot)==='yes').length,missed=prior.filter(s=>attendanceMark(s,day,slot)==='no').length;
    const pending=expected.filter(s=>!attendanceMark(s,day,slot)).length;
    const unknown=allEligible.filter(s=>!GROUPS.includes(s.trainingSlot)&&activeAt(s,day));
    statsPart.innerHTML=slots.length?`${statsCards([[present,'Были','green'],[missed,'Пропуски','red'],[pending,'Без отметки'],[expected.length,'По плану']])}
    <div class="j-tools">${day<=today()&&!isCancelled(day,slot)&&pending?'<button data-bulk="yes">✓ Все без отметки</button><button data-bulk="no">× Закрыть пропуски</button>':''}${unknown.length?`<button data-all>Без группы: ${unknown.length} · назначить</button>`:''}<button data-cancel-training>${isCancelled(day,slot)?'↺ Восстановить занятие':'Отменить занятие'}</button></div>
    ${isCancelled(day,slot)?'<p class="j-notice">Занятие отменено, в план не включается.</p>':day>today()?'<p class="j-notice">Будущее занятие — отметки недоступны.</p>':''}`:'<div class="j-empty">В этот день тренировок нет. Выберите вторник, четверг или субботу.</div>';
    let visible=(scope==='all'?allEligible:scope==='unassigned'?unknown:scope==='unmarked'?expected.filter(s=>!attendanceMark(s,day,slot)):roster).filter(match);
    if(!slots.length){rows.innerHTML='';return;}
    rows.innerHTML=visible.map(s=>{
      const own=expected.includes(s),count=dayRecords(s,day).filter(r=>r.mark==='yes').length;
      return `<article class="j-entry attendance-entry"><div class="j-person"><span class="j-avatar">${esc(initials(s))}</span><div><b>${esc(nameOf(s))}</b><small>${esc(GROUP_LABEL[groupAt(s,day)]||groupName(s))}${!own?' · вне плана':''}${count>1?' · <span class="j-double">2 занятия сегодня</span>':''}</small>${calendarLink(s)}</div></div>${controls(s,day,slot)}
      ${!GROUPS.includes(s.trainingSlot)?`<div class="j-entry-footer">${groupPicker(s)}</div>`:''}</article>`;
    }).join('')||'<div class="j-empty">Нет учеников в этой группе. Выберите «Все ученики», чтобы отметить дополнительное занятие или назначить группу.</div>';
  }
  function bind() {
    app.querySelectorAll('.student [data-calendar]').forEach(b=>b.onclick=()=>showCalendar(b.dataset.calendar));
    const root=app.querySelector('#journal');if(!root)return;
    const fees=root.dataset.mode==='fees';
    root.querySelector('#filterNames').oninput=e=>{query=e.target.value;refresh();};
    root.onchange=e=>{
      const el=e.target;
      if(el.id==='period'&&el.value&&el.validity.valid){if(fees)period=el.value;else day=el.value;}
      if(el.id==='journalFilter'){if(fees)feeFilter=el.value;else scope=el.value;}
      if(el.dataset.group){const s=person(el.dataset.group);update(s.id,groupChange(s,el.value,today()));}
      refresh();
    };
    root.onclick=e=>{
      const b=e.target.closest('button');if(!b||b.disabled)return;
      if(b.dataset.calendar)return showCalendar(b.dataset.calendar);
      if(b.dataset.fee)return editFee(person(b.dataset.fee));
      if(b.dataset.mark)markVisit(b,day);
      if(b.dataset.bulk&&updateMany&&day<=today()&&validTraining(day,slot)){
        const targets=list().filter(s=>expectedSlots(s,day,getCancelled()).includes(slot)&&!attendanceMark(s,day,slot));
        if(targets.length&&confirm(`Отметить ${targets.length} учеников без отметки: ${b.dataset.bulk==='yes'?'присутствовали':'пропустили'}? Уже внесённые отметки не изменятся.`)){
          updateMany(targets.map(s=>({id:s.id,changes:{visits:visitChange(s,day,slot,b.dataset.bulk)}})));
        }
      }
      if(b.dataset.slot)slot=b.dataset.slot;
      if(b.dataset.date)day=nearestTraining(day,Number(b.dataset.date),false);
      if(b.dataset.month)period=shiftMonth(period,Number(b.dataset.month));
      if(b.hasAttribute('data-today'))day=today();
      if(b.hasAttribute('data-all')){scope='unassigned';root.querySelector('#journalFilter').value='unassigned';}
      if(b.hasAttribute('data-cancel-training')){
        const cancelled={...getCancelled()}, old=cancelled[day]||[];
        if(old.includes(slot)){cancelled[day]=old.filter(s=>s!==slot);if(!cancelled[day].length)delete cancelled[day];setCancelled(cancelled);}
        else if(confirm('Отменить это занятие? Сохранённые отметки останутся в истории.')){cancelled[day]=[...old,slot];setCancelled(cancelled);}
      }
      refresh();
    };
    refresh();
  }
  function dashboard() {
    const date=today(),next=nearestTraining(date,1),slots=scheduledSlots(next),active=list().filter(s=>s.status==='active');
    return `<section class="j-dashboard"><div class="dashboard-intro"><div><span class="j-muted">${parseDate(date).toLocaleDateString('ru-RU',{weekday:'long',day:'numeric',month:'long'})}</span><h1>Журнал тренера</h1></div><button class="primary" id="startAdd">＋ Ученик</button></div>
    <div class="dashboard-metrics"><div><strong>${active.length}</strong><small>Активных</small></div><div><strong>${active.filter(s=>[MORNING,'both'].includes(s.trainingSlot)).length}</strong><small>Утро 10:00</small></div><div><strong>${active.filter(s=>[EVENING,'both'].includes(s.trainingSlot)).length}</strong><small>Вечер 18:30</small></div></div>
    <section class="dashboard-next"><div><small>${next===date?'Сегодня по расписанию':'Следующая тренировка'}</small><h2>${parseDate(next).toLocaleDateString('ru-RU',{weekday:'long',day:'numeric',month:'long'})}</h2></div>
    ${slots.map(s=>{const roster=active.filter(p=>expectedSlots(p,next,getCancelled()).includes(s));const n=list().filter(p=>attendanceMark(p,next,s)==='yes').length;return `<button data-open-session="${s}" data-session-date="${next}"><span><b>${slotName(s)}</b><small>${isCancelled(next,s)?'Отменена':roster.length+' по плану · '+n+' отмечено'}</small></span><span>›</span></button>`;}).join('')}</section>
    ${active.some(s=>!GROUPS.includes(s.trainingSlot))?`<button class="dashboard-warning" data-view="students">Без группы: ${active.filter(s=>!GROUPS.includes(s.trainingSlot)).length} · назначить ›</button>`:''}</section>`;
  }
  function openSession(date,time){day=date;slot=time;}
  return {bind,viewHTML,calendarLink,dashboard,openSession};
}
