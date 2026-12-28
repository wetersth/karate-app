import {billing, ledger, missedThree, sources, totals} from './coach.js';
import { MORNING, EVENING, COMMON, GROUPS, GROUP_LABEL, SLOT_LABEL, parseDate, shiftDate, shiftMonth, monthDates, monthName, scheduledSlots, nearestTraining, groupAt, activeAt, groupChange, expectedSlots, attendanceMark, dayRecords, visitChange, monthStats } from './schedule.js';

const nameOf = s => [s.last,s.first].filter(Boolean).join(' ')||'Без имени';
const money = n => Number(n||0).toLocaleString('ru-RU')+' ₸';

const groupName = s => GROUP_LABEL[s.trainingSlot] || 'Нужно выбрать группу';
const initials = s=> ((s.first||'?')[0]+(s.last||'?')[0]).toUpperCase();
const slotName = slot=>SLOT_LABEL[slot]||slot;
const stateName = v=>v==='yes'?'Был':v==='no'?'Пропуск':'Без отметки';
const status = v=>v==='yes'?'present':v==='no'?'absent':'pending';

export function createJournal({app,getSettings=()=>({}),setSettings=()=>false,redraw,today,esc,dateFmt,list,update,getCancelled=()=>({}),setCancelled=()=>false,updateMany,refreshStudents}) {
  let undoBatch=null, openDebt=false;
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
        const count=records.filter(r=>r.mark==='yes'&&!isCancelled(date,r.slot)).length;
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
      if(b.dataset.mark&&markVisit(b,selected)){changed=true;undoBatch=null;refresh();}
      draw();
    };
    dialog.onchange=e=>{const el=e.target;if(el.dataset.group){const s=person(id);if(update(id,groupChange(s,el.value,today()))){changed=true;undoBatch=null;refresh();draw();}}};
    draw();dialog.showModal();
  }
  function editFee(s) {
    const month=period,b=billing(s,month),dialog=modal();
    const num='type="number" step="1" max="999999999" inputmode="numeric"';
    dialog.innerHTML=`<div class="j-dialog-head"><div><small>${monthName(month)}</small><h2>${esc(nameOf(s))}</h2>${balanceText(b)}</div><button data-close>✕</button></div>
      <form id="newPayment">
      <label>Новый взнос, ₸<input required name="amount" ${num} min="1" placeholder="Сумма этого платежа"></label>
      <label>Принят<input required name="paid" type="date" max="${today()}" value="${today()}"></label>
      <button type="submit" class="j-primary">Добавить платёж</button></form>
      <h3>Внесено за месяц · ${money(b.paid)}</h3>
      ${b.rows.map((r,i)=>`<div class="coach-row"><span>${esc(dateFmt(r.date))}</span><b>${money(r.amount)}</b><button data-remove="${i}">Удалить</button></div>`).join('')||'<small>Взносов ещё нет</small>'}
      <details class="j-parent" ${b.due==null?'open':''}><summary>Тариф и начисление</summary>
      <form id="pricing"><label>Ежемесячный тариф с этого месяца, ₸<input name="tariff" ${num} min="0" value="${esc(b.tariff)}"></label>
      <label>Особая сумма только за этот месяц, ₸<input name="invoice" ${num} min="0" value="${esc(s.invoice?.[month])}" placeholder="По тарифу"></label>
      <p class="j-caption">При посещении части месяца укажите согласованную сумму. Для освобождения от оплаты поставьте 0. Пустое поле особой суммы возвращает обычный тариф.</p>
      <button type="submit" class="j-primary">Сохранить тариф</button></form></details>`;
    const commit=changes=>{if(update(s.id,changes)){dialog.close();refresh();}};
    dialog.querySelector('[data-close]').onclick=()=>dialog.close();
    dialog.querySelector('#newPayment').onsubmit=e=>{
      e.preventDefault();const f=e.target.elements;
      commit({fees:ledger(s,month,{amount:f.amount.valueAsNumber,date:f.paid.value})});
    };
    dialog.querySelectorAll('[data-remove]').forEach(btn=>btn.onclick=()=>{
      const i=Number(btn.dataset.remove);
      if(confirm('Удалить взнос '+money(b.rows[i].amount)+'?'))commit({fees:ledger(s,month,null,i)});
    });
    dialog.querySelector('#pricing').onsubmit=e=>{
      e.preventDefault();const f=e.target.elements,tariffs={...s.tariffs},invoice={...s.invoice};
      const value=f.tariff.value===''?null:f.tariff.valueAsNumber;
      if(value!==b.tariff)tariffs[month]=value;
      if(f.invoice.value==='')delete invoice[month];else invoice[month]=f.invoice.valueAsNumber;
      commit({tariffs,invoice});
    };
    dialog.showModal();
  }
  function balanceText(b) {
    if(b.due==null)return 'Начисление не задано';
    return b.balance>0?'Осталось '+money(b.balance):b.balance<0?'Переплата '+money(-b.balance):b.due===0?'Без начисления':'Оплачено полностью';
  }
  function finance(people,match,statsPart,rows){
    const config=getSettings(),t=totals(people,period,config);
    const trend=[-5,-4,-3,-2,-1,0].map(i=>{
      const m=shiftMonth(period,i);
      return {month:m,...totals(people,m,config)};
    });
    const peak=Math.max(1,...trend.map(r=>r.received));
    statsPart.innerHTML=`<div class="coach-money">${statsCards([[money(t.received),'Получено по дате','green'],[t.share==null?'—':money(t.share),'Доля тренера'+(t.rate==null?'':' · '+t.rate+'%')],[money(t.paid),'Взносы за месяц'],[money(t.debt),'К доплате','red']])}</div>
      <p class="j-caption">К доплате по заданным тарифам. Без начисления: ${t.unknown}. Нажмите на ученика, чтобы задать тариф или принять взнос.</p>
      <details class="coach-box"><summary>Поступления за 6 месяцев и моя доля</summary>
      <p class="j-caption">По дате получения денег, включая предоплаты. Доля до расходов.</p>
      ${trend.map(r=>`<div class="coach-row"><span>${r.month.slice(5)}.${r.month.slice(0,4)}</span><i class="coach-bar"><i style="width:${100*r.received/peak}%"></i></i><b>${money(r.received)}</b><span>${r.share==null?'—':money(r.share)}</span></div>`).join('')}
      <form id="rateForm"><label>Моя доля с выбранного месяца, %<input name="rate" type="number" min="0" max="100" step="0.01" value="${esc(t.rate)}" required></label><button class="j-primary">Сохранить долю</button></form></details>`;
    statsPart.querySelector('#rateForm').onsubmit=e=>{
      e.preventDefault();
      if(setSettings({...config,rates:{...config.rates,[period]:e.target.elements.rate.valueAsNumber}}))refresh();
    };
    const filtered=t.bills.filter(b=>match(b.s)&&({all:true,paid:b.paid>0,unpaid:!b.paid,debt:b.balance>0,missing:b.due==null})[feeFilter]);
    rows.innerHTML=filtered.map(b=>`<button class="coach-bill" data-fee="${esc(b.s.id)}"><span><b>${esc(nameOf(b.s))}</b><small>${esc(groupName(b.s))} · ${b.rows.length} взн.</small></span><span><b>${money(b.paid)}</b><small class="${b.balance>0?'coach-due':''}">${balanceText(b)}</small></span></button>`).join('')||'<div class="j-empty">Нет учеников по выбранному фильтру</div>';
  }













  function viewHTML(view) {
    query='';scope='group';feeFilter=openDebt?'debt':'all';openDebt=false;undoBatch=null;
    const fees=view==='fees';
    return `<section id="journal" class="journal" data-mode="${view}">
    <div class="j-heading"><div><h1>${fees?'Оплата':'Журнал посещений'}</h1><p>${fees?'Учёт ежемесячных платежей':'Вт и Чт · 10:00 / 18:30 · Сб · общая'}</p></div></div>
    <div id="journalDate"></div><div id="journalStats"></div>
    <div class="j-search"><input id="filterNames" placeholder="Поиск по имени или фамилии" aria-label="Поиск ученика"><select id="journalFilter" aria-label="Фильтр учеников">${fees?'<option value="all">Все</option><option value="paid">С оплатой</option><option value="unpaid">Без оплаты</option><option value="debt">К доплате</option><option value="missing">Нет тарифа</option>':'<option value="group">По группе</option><option value="all">Все ученики</option><option value="unmarked">Без отметки</option><option value="unassigned">Без группы</option>'}</select></div>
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
      return finance(people,match,statsPart,rows);





    }
    const slots=scheduledSlots(day);if(!slots.includes(slot))slot=slots[0]||MORNING;
    datePart.innerHTML=`<div class="j-date-nav"><button data-date="-1" ${day<='1900-01-06'?'disabled':''} aria-label="Предыдущая тренировка">‹</button><label><strong>${parseDate(day).toLocaleDateString('ru-RU',{weekday:'long',day:'numeric',month:'long'})}</strong><input id="period" type="date" min="1900-01-01" max="2099-12-31" value="${day}" aria-label="Дата тренировки"></label><button data-date="1" ${day>='2099-12-29'?'disabled':''} aria-label="Следующая тренировка">›</button><button data-today>Сегодня</button></div>
    ${slots.length?`<div class="j-slots">${slots.map(time=>`<button data-slot="${time}" aria-pressed="${time===slot}" class="${time===slot?'chosen':''}"><small>${time===COMMON?'Суббота':time===MORNING?'Утренняя':'Вечерняя'}</small><b>${slotName(time)}${isCancelled(day,time)?' · отмена':''}</b></button>`).join('')}</div>`:''}`;
    const expected=people.filter(s=>expectedSlots(s,day,getCancelled()).includes(slot));
    const prior=isCancelled(day,slot)?[]:people.filter(s=>attendanceMark(s,day,slot));
    const allEligible=people.filter(s=>(activeAt(s,day)&&(!s.joinedOn||day>=s.joinedOn))||prior.includes(s));
    const roster=allEligible.filter(s=>expected.includes(s)||prior.includes(s));
    const present=prior.filter(s=>attendanceMark(s,day,slot)==='yes').length,missed=prior.filter(s=>attendanceMark(s,day,slot)==='no').length;
    const pending=expected.filter(s=>!attendanceMark(s,day,slot)).length;
    const targetCount=scope==='unassigned'?0:expected.filter(s=>match(s)&&!attendanceMark(s,day,slot)).length;
    const unknown=allEligible.filter(s=>!GROUPS.includes(s.trainingSlot)&&activeAt(s,day));
    statsPart.innerHTML=slots.length?`${statsCards([[present,'Были','green'],[missed,'Пропуски','red'],[pending,'Без отметки'],[expected.length,'По плану']])}
    ${undoBatch&&undoBatch.day===day&&undoBatch.slot===slot?`<button class="batch-undo" data-undo>↶ Отменить массовую отметку (${undoBatch.ids.length})</button>`:''}
    <div class="j-tools">${day<=today()&&!isCancelled(day,slot)&&targetCount?`<button data-bulk="yes">✓ Были (${targetCount})</button><button data-bulk="no">× Нет (${targetCount})</button>`:''}${unknown.length?`<button data-all>Без группы: ${unknown.length} · назначить</button>`:''}<button data-cancel-training>${isCancelled(day,slot)?'↺ Восстановить занятие':'Отменить занятие'}</button></div>
    ${isCancelled(day,slot)?'<p class="j-notice">Занятие отменено, в план не включается.</p>':day>today()?'<p class="j-notice">Будущее занятие — отметки недоступны.</p>':''}`:'<div class="j-empty">В этот день тренировок нет. Выберите вторник, четверг или субботу.</div>';
    let visible=(scope==='all'?allEligible:scope==='unassigned'?unknown:scope==='unmarked'?expected.filter(s=>!attendanceMark(s,day,slot)):roster).filter(match);
    if(!slots.length){rows.innerHTML='';return;}
    rows.innerHTML=visible.map(s=>{
      const own=expected.includes(s),count=dayRecords(s,day).filter(r=>r.mark==='yes'&&!isCancelled(day,r.slot)).length;
      return `<article class="j-entry attendance-entry"><div class="j-person"><span class="j-avatar">${esc(initials(s))}</span><div><b>${esc(nameOf(s))}</b><small>${esc(GROUP_LABEL[groupAt(s,day)]||groupName(s))}${!own?' · вне плана':''}${count>1?' · <span class="j-double">2 занятия сегодня</span>':''}</small>${calendarLink(s)}</div></div>${controls(s,day,slot)}
      ${!GROUPS.includes(s.trainingSlot)?`<div class="j-entry-footer">${groupPicker(s)}</div>`:''}</article>`;
    }).join('')||'<div class="j-empty">Нет учеников в этой группе. Выберите «Все ученики», чтобы отметить дополнительное занятие или назначить группу.</div>';
  }
  function bind() {
    app.querySelectorAll('.student [data-calendar], .coach-box [data-calendar]').forEach(b=>b.onclick=()=>showCalendar(b.dataset.calendar));
    const form=app.querySelector('#capacityForm');
    if(form)form.onsubmit=e=>{
      e.preventDefault();const cfg={...getSettings()};
      for(const k of [MORNING,EVENING,COMMON]){
        const field=form.elements.namedItem(k);
        if(field.value==='')delete cfg[k];else cfg[k]=field.valueAsNumber;
      }
      if(setSettings(cfg))redraw();
    };
    const root=app.querySelector('#journal');if(!root)return;
    const fees=root.dataset.mode==='fees';
    if(fees)root.querySelector('#journalFilter').value=feeFilter;
    root.querySelector('#filterNames').oninput=e=>{query=e.target.value;refresh();};
    root.onchange=e=>{
      const el=e.target;
      if(el.id==='filterNames')return;
      if(el.id==='period'&&el.value&&el.validity.valid){if(fees)period=el.value;else day=el.value;}
      if(el.id==='journalFilter'){if(fees)feeFilter=el.value;else scope=el.value;}
      if(el.dataset.group){const s=person(el.dataset.group);update(s.id,groupChange(s,el.value,today()));}
      refresh();
    };
    root.onclick=e=>{
      const b=e.target.closest('button');if(!b||b.disabled)return;
      if(b.dataset.calendar)return showCalendar(b.dataset.calendar);
      if(b.dataset.fee)return editFee(person(b.dataset.fee));
      if(b.hasAttribute('data-undo')&&undoBatch&&undoBatch.day===day&&undoBatch.slot===slot){
        const entries=undoBatch.ids.map(person).filter(s=>s&&attendanceMark(s,day,slot)===undoBatch.value)
          .map(s=>({id:s.id,changes:{visits:visitChange(s,day,slot,undoBatch.value)}}));
        if(!entries.length||updateMany(entries))undoBatch=null;
      }
      if(b.dataset.mark&&markVisit(b,day))undoBatch=null;
      if(b.dataset.bulk&&updateMany&&day<=today()&&validTraining(day,slot)){
        const targets=list().filter(s=>scope!=="unassigned"&&nameOf(s).toLowerCase().includes(query.trim().toLowerCase())&&expectedSlots(s,day,getCancelled()).includes(slot)&&!attendanceMark(s,day,slot));
        if(targets.length&&confirm(`${dateFmt(day)} · ${slotName(slot)}. Отметить по фильтру (человек: ${targets.length}): ${b.dataset.bulk==='yes'?'присутствовали':'пропустили'}? Уже внесённые отметки не изменятся.`)){
          if(updateMany(targets.map(s=>({id:s.id,changes:{visits:visitChange(s,day,slot,b.dataset.bulk)}})))){
            undoBatch={day,slot,ids:targets.map(s=>s.id),value:b.dataset.bulk};
          }
        }
      }
      if(b.dataset.slot)slot=b.dataset.slot;
      if(b.dataset.date)day=nearestTraining(day,Number(b.dataset.date),false);
      if(b.dataset.month)period=shiftMonth(period,Number(b.dataset.month));
      if(b.hasAttribute('data-today'))day=today();
      if(b.hasAttribute('data-all')){scope='unassigned';root.querySelector('#journalFilter').value='unassigned';}
      if(b.hasAttribute('data-cancel-training')){
        undoBatch=null;const cancelled={...getCancelled()}, old=cancelled[day]||[];
        if(old.includes(slot)){cancelled[day]=old.filter(s=>s!==slot);if(!cancelled[day].length)delete cancelled[day];setCancelled(cancelled);}
        else if(confirm('Отменить это занятие? Сохранённые отметки останутся в истории.')){cancelled[day]=[...old,slot];setCancelled(cancelled);}
      }
      refresh();
    };
    refresh();
  }
  function overview(active,date){
    const cfg=getSettings(),month=date.slice(0,7),t=totals(list(),month,cfg);
    const alerts=active.filter(s=>missedThree(s,date,getCancelled()));
    const capacity=[MORNING,EVENING,COMMON].map(key=>{
      const count=active.filter(s=>GROUPS.includes(s.trainingSlot)&&(key===COMMON||s.trainingSlot===key||s.trainingSlot==='both')).length;
      const delta=cfg[key]==null?null:cfg[key]-count;
      return `<div><small>${slotName(key)}</small><b>${count}${delta==null?'':' / '+cfg[key]}</b><small>${delta==null?'Лимит не задан':delta>=0?'Свободно '+delta:'Сверх лимита '+(-delta)}</small></div>`;
    }).join('');
    const report=(field,title)=>`<h3>${title}</h3>${sources(field==='exitReason'?list().filter(s=>s.status!=='active'):list(),field).map(row=>`<div class="coach-row"><span>${esc(row.name)}</span><b>${row.count} / ${row.paid} / ${row.repeat}</b></div>`).join('')}`;
    return `<div class="coach-box"><div class="coach-cap">${capacity}</div>
      <details><summary>Вместимость групп</summary>
      <form id="capacityForm">${[MORNING,EVENING,COMMON].map(k=>`<label>${slotName(k)}<input type="number" name="${k}" min="0" max="9999" value="${esc(cfg[k])}" placeholder="Не задано"></label>`).join('')}
      <p class="j-caption">По активным ученикам с назначенной группой. Суббота считается отдельно. Дополнительные визиты не занимают постоянное место.</p>
      <button class="j-primary">Сохранить лимиты</button></form></details></div>
      <button data-view="fees" data-balances class="coach-bill"><span>К доплате · ${monthName(month)}<small>Без начисления: ${t.unknown}</small></span><b class="coach-due">${money(t.debt)} ›</b></button>
      <details class="coach-box" ${alerts.length?'open':''}><summary>Три пропуска подряд · ${alerts.length}</summary>
      ${alerts.map(s=>`<div class="coach-row"><span>${esc(nameOf(s))}</span>${calendarLink(s)}</div>`).join('')||'<p class="j-caption">Нет подтверждённых серий пропусков.</p>'}</details>
      <details class="coach-box"><summary>Набор и удержание</summary>
      <p class="j-caption">За всё время по карточкам учеников. Три числа — всего / платили за один или больше месяцев / платили за два разных месяца и более. Несколько взносов за один месяц считаются один раз.</p>
      ${report('source','Как узнали')}${report('school','Школы')}${report('choice','Почему выбрали')}${report('exitReason','Причины ухода или паузы')}
      <h3>Новые ученики и пробные</h3>
      ${[-5,-4,-3,-2,-1,0].map(i=>{const m=shiftMonth(month,i),number=key=>list().filter(s=>s[key]?.startsWith(m)).length;return `<div class="coach-row"><span>${monthName(m)}</span><b>${number('joinedOn')} новых · ${number('trialDate')} пробных</b></div>`}).join('')}</details>`;
  }
  function dashboard() {
    const date=today(),active=list().filter(s=>s.status==='active');
    let next=nearestTraining(date,1);
    for(let i=0;i<60&&scheduledSlots(next).every(k=>isCancelled(next,k));i++)next=nearestTraining(next,1,false);
    const slots=scheduledSlots(next);
    return `<section class="j-dashboard"><div class="dashboard-intro"><div><span class="j-muted">${parseDate(date).toLocaleDateString('ru-RU',{weekday:'long',day:'numeric',month:'long'})}</span><h1>Журнал тренера</h1><small class="j-muted">Активных учеников · ${active.length}</small></div><button class="primary" id="startAdd">＋ Ученик</button></div>
    <section class="dashboard-next"><div><small>${next===date?'Сегодня по расписанию':'Следующая тренировка'}</small><h2>${parseDate(next).toLocaleDateString('ru-RU',{weekday:'long',day:'numeric',month:'long'})}</h2></div>
    ${slots.map(s=>{const roster=active.filter(p=>expectedSlots(p,next,getCancelled()).includes(s));const marked=list().filter(p=>!isCancelled(next,s)&&attendanceMark(p,next,s));
      const n=marked.filter(p=>attendanceMark(p,next,s)==='yes').length;return `<button data-open-session="${s}" data-session-date="${next}"><span><b>${slotName(s)}</b><small>${isCancelled(next,s)?'Отменена':roster.length+' по плану · были '+n+' · нет '+(marked.length-n)}</small></span><span>›</span></button>`;}).join('')}</section>
    ${active.some(s=>!GROUPS.includes(s.trainingSlot))?`<button class="dashboard-warning" data-view="students">Без группы: ${active.filter(s=>!GROUPS.includes(s.trainingSlot)).length} · назначить ›</button>`:''}</section>${overview(active,date)}`;
  }
  function openSession(date,time){day=date;slot=time;}
  return {openBalances(){period=today().slice(0,7);openDebt=true;},bind,viewHTML,calendarLink,dashboard,openSession};
}

