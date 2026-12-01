import * as XLSX from 'xlsx';
import './style.css';
const STORAGE='dojo-kaisar-students-v2';
const OLD_STORAGE='dojo-kaisar-students-v1';
let students=JSON.parse(
  localStorage.getItem(STORAGE) ??
  localStorage.getItem(OLD_STORAGE) ??
  '[]'
);
let view='home', tournamentDate=localDateISO(), selected=new Set(), weights={};
const app=document.querySelector('#app');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function studentStatus(s){
  if(['active','temporarily_inactive','inactive'].includes(s.status)){
    return s.status;
  }
  return s.active===false?'inactive':'active';
}

function studentStatusLabel(status){
  if(status==='temporarily_inactive') return 'Временно неактивный';
  if(status==='inactive') return 'Неактивный';
  return 'Активный';
}

function save(){
  students=students.map(s=>{
    const status=studentStatus(s);
    return {...s,status,active:status==='active'};
  });
  localStorage.setItem(STORAGE,JSON.stringify(students));
}
function localDateISO(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function ageAt(d,date){if(!d||!date)return '';let b=new Date(d+'T00:00:00'),t=new Date(date+'T00:00:00');let a=t.getFullYear()-b.getFullYear();if(t.getMonth()<b.getMonth()||(t.getMonth()===b.getMonth()&&t.getDate()<b.getDate()))a--;return a;}
function dateFmt(d){if(!d)return '';let [y,m,day]=d.split('-');return `${day}.${m}.${y}`;}
function ageLabel(age){if(age===''||age===null||age===undefined||!Number.isFinite(Number(age)))return 'Возраст не указан';const n=Number(age),last2=n%100,last1=n%10;const word=last2>=11&&last2<=14?'лет':last1===1?'год':last1>=2&&last1<=4?'года':'лет';return `${n} ${word}`;}
function kyuLabel(value){if(value===0||value==='0')return '0 кю · Белый пояс';if(value!==''&&value!==null&&value!==undefined)return `${value} кю`;return 'Кю не указан';}
function render(){
 const active=students.filter(s=>studentStatus(s)==='active').length;
const temporary=students.filter(s=>studentStatus(s)==='temporarily_inactive').length;
const inactive=students.filter(s=>studentStatus(s)==='inactive').length;
 app.innerHTML=`<header><img class="brand-emblem" src="/dojo-kaisar-emblem.jpg" alt="Эмблема DOJO KAISAR"/><div><div class="brand">DOJO KAISAR</div><div class="sub">Управление dojo</div></div><button class="backup" id="backup">Резервная копия</button><button class="backup restore" id="restore">Восстановить</button><input id="restoreFile" type="file" accept="application/json,.json" hidden></header>
 <main>${view==='home'?homeView(active):`<section class="summary"><div><small>АКТИВНЫЕ УЧЕНИКИ</small><strong>${active}</strong><span>Временно неактивных: ${temporary} · Неактивных: ${inactive} · Всего: ${students.length}</span></div><button class="primary" id="add">＋ Добавить ученика</button></section>
 <nav class="nav-tabs" aria-label="Разделы приложения"><button class="nav-tab ${view==='home'?'on':''}" data-view="home">Главная</button><button class="nav-tab ${view==='students'?'on':''}" data-view="students">База учеников</button><button class="nav-tab ${view==='tournament'?'on':''}" data-view="tournament">Заявка на турнир</button></nav>
 ${view==='students'?studentsView():tournamentView()}`}</main>`;
 document.querySelector('#add')?.addEventListener('click',()=>studentForm());
 document.querySelector('#startAdd')?.addEventListener('click',()=>studentForm());
 document.querySelector('#viewDatabase')?.addEventListener('click',()=>{view='students';render();});
 document.querySelector('#addEmpty')?.addEventListener('click',()=>studentForm());
 document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{view=b.dataset.view;render();});
 document.querySelector('#backup').onclick=backup;
 document.querySelector('#restore').onclick=()=>document.querySelector('#restoreFile').click();
 document.querySelector('#restoreFile').addEventListener('change',restoreBackup);
 document.querySelector('#search')?.addEventListener('input',e=>filterStudents(e.target.value));
 document.querySelector('#export')?.addEventListener('click',exportExcel);
 document.querySelector('#date')?.addEventListener('change',e=>{tournamentDate=e.target.value;render();});
 document.querySelector('#selectAll')?.addEventListener('change',e=>{if(e.target.checked)students.filter(s=>s.active!==false).forEach(s=>selected.add(s.id));else selected.clear();render();});
 document.querySelectorAll('[data-pick]').forEach(c=>c.onchange=()=>{c.checked?selected.add(c.dataset.pick):selected.delete(c.dataset.pick);render();});
 document.querySelectorAll('[data-weight]').forEach(i=>i.oninput=()=>weights[i.dataset.weight]=i.value);
 document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>studentForm(students.find(s=>s.id===b.dataset.edit)));
 document.querySelectorAll('[data-toggle]').forEach(b=>b.onclick=()=>{let s=students.find(s=>s.id===b.dataset.toggle);s.active=s.active===false?true:false;save();render();});
}
function homeView(active){return `<section class="welcome"><img class="welcome-emblem" src="/dojo-kaisar-emblem.jpg" alt="Эмблема DOJO KAISAR"/><div class="welcome-kicker">DOJO KAISAR</div><h1>Добро пожаловать!</h1><p>Что вы хотите сделать?</p><div class="home-actions"><button class="home-action home-add" id="startAdd"><span class="home-action-icon">＋</span><span><b>Добавить ученика</b><small>Создать новую карточку спортсмена</small></span><span class="home-arrow">›</span></button><button class="home-action" id="viewDatabase"><span class="home-action-icon">☷</span><span><b>Посмотреть базу</b><small>${active} активных учеников · ${students.length} записей всего</small></span><span class="home-arrow">›</span></button></div></section>`}
function studentsView(){  const today=localDateISO();  return `<div class="toolbar"><input id="search" placeholder="Поиск по фамилии или имени…"/><span class="count">${students.length} записей</span></div>  <div class="student-list">${students.length?students.map(s=>{   const status=studentStatus(s);   return `<article class="student ${status==='active'?'':'inactive'}">    <div class="avatar">${esc((s.first||'?')[0])}${esc((s.last||'?')[0])}</div>    <div class="student-info">     <b>${esc(`${s.last||''} ${s.first||''}`.trim()||'Имя не указано')}</b>     <small>${esc(ageLabel(ageAt(s.dob,today)))} · ${esc(kyuLabel(s.kyu))} · ${studentStatusLabel(status)}</small>    </div>    <select data-status="${s.id}">     <option value="active" ${status==='active'?'selected':''}>🟢 Активный</option>     <option value="temporarily_inactive" ${status==='temporarily_inactive'?'selected':''}>🟡 Временно неактивный</option>     <option value="inactive" ${status==='inactive'?'selected':''}>🔴 Неактивный</option>    </select>    <button class="edit" data-edit="${s.id}">Изменить</button>   </article>`;  }).join(''):`<div class="empty"><div class="empty-icon">🥋</div><b>База пока пустая</b><p>Добавь первого ученика, чтобы начать.</p><button class="primary" id="addEmpty">＋ Добавить ученика</button></div>`}  </div>`; }
 const today=localDateISO();
 return `<div class="toolbar"><input id="search" placeholder="Поиск по фамилии или имени…"/><span class="count">${students.length} записей</span></div>
 <div class="student-list">${students.length?students.map(s=>{
  const status=studentStatus(s);
  return `<article class="student ${status==='active'?'':'inactive'}">
   <div class="avatar">${esc((s.first||'?')[0])}${esc((s.last||'?')[0])}</div>
   <div class="student-info">
    <b>${esc(`${s.last||''} ${s.first||''}`.trim()||'Имя не указано')}</b>
    <small>${esc(ageLabel(ageAt(s.dob,today)))} · ${esc(kyuLabel(s.kyu))} · ${studentStatusLabel(status)}</small>
   </div>
   <select data-status="${s.id}">
    <option value="active" ${status==='active'?'selected':''}>🟢 Активный</option>
    <option value="temporarily_inactive" ${status==='temporarily_inactive'?'selected':''}>🟡 Временно неактивный</option>
    <option value="inactive" ${status==='inactive'?'selected':''}>🔴 Неактивный</option>
   </select>
   <button class="edit" data-edit="${s.id}">Изменить</button>
  </article>`;
 }).join(''):`<div class="empty"><div class="empty-icon">🥋</div><b>База пока пустая</b><p>Добавь первого ученика, чтобы начать.</p><button class="primary" id="addEmpty">＋ Добавить ученика</button></div>`}
 </div>`;
}
 const today=localDateISO();
 return `<div class="toolbar"><input id="search" placeholder="Поиск по фамилии или имени…"/><span class="count">${students.length} записей</span></div>
 <div class="student-list">${students.length?students.map(s=>{
  const status=studentStatus(s);
  return `<article class="student ${status==='active'?'':'inactive'}">
   <div class="avatar">${esc((s.first||'?')[0])}${esc((s.last||'?')[0])}</div>
   <div class="student-info">
    <b>${esc(`${s.last||''} ${s.first||''}`.trim()||'Имя не указано')}</b>
    <small>${esc(ageLabel(ageAt(s.dob,today)))} · ${esc(kyuLabel(s.kyu))} · ${studentStatusLabel(status)}</small>
   </div>
   <select data-status="${s.id}">
    <option value="active" ${status==='active'?'selected':''}>🟢 Активный</option>
    <option value="temporarily_inactive" ${status==='temporarily_inactive'?'selected':''}>🟡 Временно неактивный</option>
    <option value="inactive" ${status==='inactive'?'selected':''}>🔴 Неактивный</option>
   </select>
   <button class="edit" data-edit="${s.id}">Изменить</button>
  </article>`;
 }).join(''):`<div class="empty"><div class="empty-icon">🥋</div><b>База пока пустая</b><p>Добавь первого ученика, чтобы начать.</p><button class="primary" id="addEmpty">＋ Добавить ученика</button></div>`}
 </div>`;
}
 const today=localDateISO();
 return `<div class="toolbar"><input id="search" placeholder="Поиск по фамилии или имени…"/><span class="count">${students.length} записей</span></div>
 <div class="student-list">${students.length?students.map(s=>{
  const status=studentStatus(s);
  return `<article class="student ${status==='active'?'':'inactive'}">
   <div class="avatar">${esc((s.first||'?')[0])}${esc((s.last||'?')[0])}</div>
   <div class="student-info">
    <b>${esc(`${s.last||''} ${s.first||''}`.trim()||'Имя не указано')}</b>
    <small>${esc(ageLabel(ageAt(s.dob,today)))} · ${esc(kyuLabel(s.kyu))} · ${studentStatusLabel(status)}</small>
   </div>
   <select data-status="${s.id}" aria-label="Статус ученика">
    <option value="active" ${status==='active'?'selected':''}>🟢 Активный</option>
    <option value="temporarily_inactive" ${status==='temporarily_inactive'?'selected':''}>🟡 Временно неактивный</option>
    <option value="inactive" ${status==='inactive'?'selected':''}>🔴 Неактивный</option>
   </select>
   <button class="edit" data-edit="${s.id}">Изменить</button>
  </article>`;
 }).join(''):`<div class="empty"><div class="empty-icon">🥋</div><b>База пока пустая</b><p>Добавь первого ученика, чтобы начать.</p><button class="primary" id="addEmpty">＋ Добавить ученика</button></div>`}
 </div>`;
}
function filterStudents(q){document.querySelectorAll('.student').forEach(el=>el.style.display=el.innerText.toLowerCase().includes(q.toLowerCase())?'flex':'none');}
function tournamentView(){let list=students.filter(s=>selected.has(s.id));return `<div class="tournament-head"><h2>Заявка на соревнования</h2><p>Выбери спортсменов из базы, внеси фактический вес и выгрузи заявку.</p><label>Дата соревнований<input id="date" type="date" value="${tournamentDate}"/></label></div><div class="toolbar"><input id="search" placeholder="Найти ученика…"/><label class="selectall"><input type="checkbox" id="selectAll" ${students.filter(s=>s.active!==false).every(s=>selected.has(s.id))&&students.some(s=>s.active!==false)?'checked':''}/> Выбрать активных</label></div><div class="student-list">${students.map(s=>`<article class="student ${s.active===false?'inactive':''}"><input type="checkbox" data-pick="${s.id}" ${selected.has(s.id)?'checked':''} ${s.active===false?'disabled':''} ${s.active===false?'disabled':''}/><div class="student-info"><b>${esc(`${s.last||''} ${s.first||''}`.trim()||'Имя не указано')}</b><small>${esc(ageLabel(ageAt(s.dob,tournamentDate)))} · ${esc(kyuLabel(s.kyu))} ${s.active===false?'· Неактивен':''}</small></div>${selected.has(s.id)?`<label class="weight">Вес, кг<input type="number" step="0.1" min="0" placeholder="—" data-weight="${s.id}" value="${esc(weights[s.id]??'')}"/></label>`:''}</article>`).join('')}</div><div class="exportbar"><span>В заявке: <b>${list.length}</b></span><button class="primary" id="export" ${list.length?'':'disabled'}>Экспорт в Excel</button></div>`}
function studentForm(s){
 const editing=!!s;
 const modal=document.createElement('div');
 modal.className='modal-wrap wizard-wrap';
 const dateParts=(s?.dob||'').split('-');
 let draftDate={day:dateParts[2]||'',month:dateParts[1]||'',year:dateParts[0]||''};
 const data={
  first:s?.first||'',last:s?.last||'',dob:s?.dob||'',gender:s?.gender||'',kyu:s?.kyu??'',
status:s?studentStatus(s):'active',active:s?.active!==false,p1name:s?.p1name||'',p1phone:s?.p1phone||'',p2name:s?.p2name||'',p2phone:s?.p2phone||''
 };
 const steps=[
  {title:'Имя и фамилия',description:'Укажи имя и фамилию ученика.',key:'name'},
  {title:'Дата рождения',description:'Введи день, месяц и год рождения.',key:'dob'},
  {title:'Пол ученика',description:'Это нужно для правильной сортировки участников соревнований.',key:'gender'},
  {title:'Пояс (кю)',description:'Укажи текущий ученический пояс. Этот шаг можно пропустить.',key:'kyu'},
  {title:'Статус ученика',description:'Активные ученики учитываются в общем количестве.',key:'active'},
  {title:'Первый контакт родителя',description:'Контактные данные можно добавить сейчас или позже.',key:'parent1'},
  {title:'Второй контакт родителя',description:'Дополнительный контакт необязателен.',key:'parent2'}
 ];
 let step=0;
 function fields(){
  if(step===0)return `<div class="wizard-fields"><label>Имя<input name="first" autocomplete="given-name" placeholder="Например, Артём" value="${esc(data.first)}"/></label><label>Фамилия<input name="last" autocomplete="family-name" placeholder="Например, Иванов" value="${esc(data.last)}"/></label></div>`;
  if(step===1)return `<div class="birth-fields"><label>Число<input name="day" type="number" inputmode="numeric" min="1" max="31" placeholder="ДД" value="${esc(draftDate.day)}"/></label><label>Месяц<input name="month" type="number" inputmode="numeric" min="1" max="12" placeholder="ММ" value="${esc(draftDate.month)}"/></label><label>Год<input name="year" type="number" inputmode="numeric" min="1900" max="${new Date().getFullYear()}" placeholder="ГГГГ" value="${esc(draftDate.year)}"/></label></div>`;
  if(step===2)return `<div class="choice-grid"><label class="choice"><input type="radio" name="gender" value="M" ${data.gender==='M'?'checked':''}/><span>Мужской</span></label><label class="choice"><input type="radio" name="gender" value="F" ${data.gender==='F'?'checked':''}/><span>Женский</span></label></div>`;
  if(step===3)return `<div class="wizard-fields single"><label>Кю<input name="kyu" type="number" min="0" max="10" inputmode="numeric" placeholder="Например, 10 или 0" value="${esc(data.kyu)}"/></label></div><p class="field-hint">0 кю — белый пояс. Можно указать значение от 0 до 10.</p>`;
  if(step===4)return `<div class="wizard-fields single"><label>Статус<select name="status"><option value="active" ${data.status==='active'?'selected':''}>🟢 Активный</option><option value="temporarily_inactive" ${data.status==='temporarily_inactive'?'selected':''}>🟡 Временно неактивный</option><option value="inactive" ${data.status==='inactive'?'selected':''}>🔴 Неактивный</option></select></label></div>`;
  if(step===5)return `<div class="wizard-fields"><label>Имя родителя<input name="p1name" autocomplete="name" placeholder="Имя и фамилия" value="${esc(data.p1name)}"/></label><label>Телефон родителя<input name="p1phone" type="tel" autocomplete="tel" placeholder="+7…" value="${esc(data.p1phone)}"/></label></div>`;
  return `<div class="wizard-fields"><label>Имя второго родителя<input name="p2name" autocomplete="name" placeholder="Имя и фамилия" value="${esc(data.p2name)}"/></label><label>Телефон второго родителя<input name="p2phone" type="tel" autocomplete="tel" placeholder="+7…" value="${esc(data.p2phone)}"/></label></div>`;
 }
 function renderStep(){
  const current=steps[step],progress=Math.round(((step+1)/steps.length)*100),last=step===steps.length-1;
  modal.innerHTML=`<div class="wizard-modal" role="dialog" aria-modal="true" aria-label="${editing?'Редактирование ученика':'Добавление ученика'}"><div class="wizard-top"><div class="wizard-brand">DOJO KAISAR · ${editing?'РЕДАКТИРОВАНИЕ':'НОВЫЙ УЧЕНИК'}</div><button type="button" class="close" aria-label="Закрыть">×</button></div><div class="wizard-progress-head"><span>Шаг ${step+1} из ${steps.length}</span><span>${progress}%</span></div><div class="wizard-progress"><span style="width:${progress}%"></span></div><h2>${current.title}</h2><p class="wizard-description">${current.description}</p><div class="wizard-content">${fields()}</div><div class="wizard-actions"><button type="button" class="secondary wizard-back" ${step===0?'disabled':''}>Назад</button><button type="button" class="wizard-skip">${last?'Пропустить и сохранить':'Пропустить'}</button><button type="button" class="primary wizard-next">${last?(editing?'Сохранить изменения':'Сохранить ученика'):'Далее'}</button></div></div>`;
  modal.querySelector('.close').onclick=()=>modal.remove();
  modal.querySelector('.wizard-back').onclick=()=>{if(step>0){captureDraft();step--;renderStep();}};
  modal.querySelector('.wizard-next').onclick=()=>{if(!readStep())return;if(last)saveStudent();else{step++;renderStep();}};
  modal.querySelector('.wizard-skip').onclick=()=>{if(last)saveStudent();else{step++;renderStep();}};
  const firstInput=modal.querySelector('input:not([type=radio]),select');firstInput?.focus({preventScroll:true});
  modal.querySelectorAll('input').forEach(input=>input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();modal.querySelector('.wizard-next').click();}}));
 }
 function captureDraft(){
  const value=name=>modal.querySelector(`[name="${name}"]`)?.value?.trim()??'';
  if(step===0){data.first=value('first');data.last=value('last');}
  else if(step===1){draftDate={day:value('day'),month:value('month'),year:value('year')};}
  else if(step===2)data.gender=modal.querySelector('[name="gender"]:checked')?.value||'';
  else if(step===3)data.kyu=value('kyu');
  else if(step===4)data.status=value('status')||'active';
  else if(step===5){data.p1name=value('p1name');data.p1phone=value('p1phone');}
  else if(step===6){data.p2name=value('p2name');data.p2phone=value('p2phone');}
 }
 function readStep(){
  captureDraft();
  const value=name=>modal.querySelector(`[name="${name}"]`)?.value?.trim()??'';
  if(step===0){data.first=value('first');data.last=value('last');}
  else if(step===1){const d=draftDate.day,m=draftDate.month,y=draftDate.year;if(!d&&!m&&!y){data.dob='';return true;}if(!d||!m||!y){alert('Заполни число, месяц и год либо нажми «Пропустить».');return false;}const day=Number(d),month=Number(m),year=Number(y),date=new Date(year,month-1,day);if(year<1900||year>new Date().getFullYear()||date.getFullYear()!==year||date.getMonth()!==month-1||date.getDate()!==day){alert('Проверь дату рождения. Такой даты не существует.');return false;}data.dob=`${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;}
  else if(step===2)data.gender=modal.querySelector('[name="gender"]:checked')?.value||'';
  else if(step===3){const k=value('kyu');if(k!==''&&(Number(k)<0||Number(k)>10||!Number.isInteger(Number(k)))){alert('Кю должно быть целым числом от 0 до 10. 0 кю — белый пояс.');return false;}data.kyu=k;}
  else if(step===4)data.status=value('status')||'active';
  else if(step===5){data.p1name=value('p1name');data.p1phone=value('p1phone');}
  else if(step===6){data.p2name=value('p2name');data.p2phone=value('p2phone');}
  return true;
 }
 function saveStudent(){
  data.id=s?.id||crypto.randomUUID();
  if(editing)students=students.map(x=>x.id===s.id?{...x,...data}:x);else students.unshift(data);
  save();modal.remove();view='students';render();
 }
 document.body.append(modal);renderStep();
}
function exportExcel(){let list=students.filter(s=>selected.has(s.id)).map(s=>({s,w:weights[s.id]}));list.sort((a,b)=>{const rank=g=>g==='M'?0:g==='F'?1:2;let genderOrder=rank(a.s.gender)-rank(b.s.gender);if(genderOrder)return genderOrder;let ageA=ageAt(a.s.dob,tournamentDate),ageB=ageAt(b.s.dob,tournamentDate);if(ageA===''&&ageB!=='')return 1;if(ageB===''&&ageA!=='')return -1;return (Number(ageA)||0)-(Number(ageB)||0)||String(a.s.last||'').localeCompare(String(b.s.last||''),'ru')||String(a.s.first||'').localeCompare(String(b.s.first||''),'ru');});let rows=[['ФИО','Др','Лет','Кю','Вес'],...list.map(({s,w})=>[`${s.last||''} ${s.first||''}`.trim()||'—',dateFmt(s.dob),ageAt(s.dob,tournamentDate),s.kyu===''||s.kyu===null||s.kyu===undefined?'':Number(s.kyu),w===''||w==null?'':Number(w)])];let ws=XLSX.utils.aoa_to_sheet(rows);ws['!cols']=[{wch:28},{wch:14},{wch:7},{wch:7},{wch:8}];ws['!autofilter']={ref:`A1:E${rows.length}`};let wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Заявка');XLSX.writeFile(wb,`DOJO_KAISAR_Заявка_${tournamentDate}.xlsx`);}
function backup(){let blob=new Blob([JSON.stringify({app:'DOJO KAISAR',version:1,students},null,2)],{type:'application/json'});let a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='dojo-kaisar-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
async function restoreBackup(event){
 const file=event.target.files?.[0];
 if(!file)return;
 try{
  const parsed=JSON.parse(await file.text());
  if(parsed?.app && parsed.app!=='DOJO KAISAR')throw new Error('Этот файл не является резервной копией DOJO KAISAR.');
  if(!Array.isArray(parsed?.students))throw new Error('В файле не найден список учеников. Выбери файл dojo-kaisar-backup.json.');
  const incoming=parsed.students;
  if(incoming.some(item=>!item||typeof item!=='object'||Array.isArray(item)))throw new Error('Файл содержит некорректные записи учеников.');
  const count=incoming.length;
  const confirmed=confirm(`В резервной копии найдено записей: ${count}.\nСейчас в приложении записей: ${students.length}.\n\nЗаменить текущую базу данными из резервной копии? Текущая база будет перезаписана.`);
  if(!confirmed)return;
  students=incoming.map(item=>({...item,id:item.id||crypto.randomUUID()}));
  save();selected.clear();weights={};view='home';render();
  alert(`Восстановление завершено. Загружено записей: ${students.length}.`);
 }catch(error){
  alert(`Не удалось восстановить базу: ${error?.message||'неизвестная ошибка'}`);
 }finally{
  event.target.value='';
 }
}
render();
