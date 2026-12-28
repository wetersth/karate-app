const slots = ['10:00', '18:30'];
const pad = n => String(n).padStart(2, '0');
const nameOf = s => [s.last, s.first].filter(Boolean).join(' ') || 'Без имени';
const money = n => n.toLocaleString('ru-RU') + ' ₸';
const mark = (s, date, time) => s.visits?.[date]?.[time];
const payment = (s, month) => s.fees?.[month];
const symbol = v => v === 'yes' ? '✓' : v === 'no' ? '×' : '·';

export function createJournal({ app, today, esc, dateFmt, list, update }) {
  let day = today(), period = day.slice(0, 7), slot = slots[0], query = '', all = false;
  const student = id => list().find(s => s.id === id);
  const calendarLink = s => `<button class="calendar-link" data-calendar="${esc(s.id)}">Календарь</button>`;
  const badge = v => `<i class="stamp ${v === 'yes' ? 'good' : v === 'no' ? 'miss' : ''}">${symbol(v)}</i>`;
  function controls(s, date, time) {
    const v = mark(s, date, time);
    return `<div class="pair" data-person="${esc(s.id)}" data-time="${time}">
      ${['yes','no'].map((value,i) => `<button data-mark="${value}" aria-pressed="${v === value}" class="${v === value ? (i ? 'miss' : 'good') : ''}">${i ? '× Нет' : '✓ Был'}</button>`).join('')}
    </div>`;
  }
  function markVisit(button, date) {
    if (date > today()) return false;
    const { person, time } = button.parentElement.dataset;
    const s = student(person);
    const visits = { ...s.visits }, entry = { ...visits[date] };
    if (entry[time] === button.dataset.mark) delete entry[time];
    else entry[time] = button.dataset.mark;
    if (Object.keys(entry).length) visits[date] = entry;
    else delete visits[date];
    return update(s.id, { visits });
  }

  function showCalendar(id) {
    let selected = app.querySelector('#journal[data-mode="attendance"]') ? day : today();
    const dialog = document.createElement('dialog');
    dialog.className = 'journal book';
    document.body.append(dialog);
    dialog.onclose = () => dialog.remove();
    function draw() {
      const s = student(id);
      const month = selected.slice(0,7);
      const [y,m] = month.split('-').map(Number);
      const start = new Date(y,m-1,1);
      const days = new Date(y,m,0).getDate();
      let count = 0, missed = 0;
      const cells = Array.from({length:days}, (_,i) => {
        const date = month + '-' + pad(i+1);
        const marks = slots.map(time => mark(s,date,time));
        count += marks.filter(v => v === 'yes').length;
        missed += marks.filter(v => v === 'no').length;
        return `<button data-day="${date}" aria-pressed="${date === selected}" ${date > today() ? 'disabled' : ''}>${i+1}<span>${marks.map(badge).join('')}</span></button>`;
      });
      dialog.innerHTML = `<div class="line"><b>${esc(nameOf(s))}</b><button data-close>Закрыть</button></div>
        <div class="line"><button data-shift="-1" aria-label="Предыдущий месяц" ${month === '1000-01' ? 'disabled' : ''}>‹</button>
        <strong>${start.toLocaleDateString('ru-RU',{month:'long',year:'numeric'})}</strong>
        <button data-shift="1" aria-label="Следующий месяц" ${month >= today().slice(0,7) ? 'disabled' : ''}>›</button></div>
        <small>Посещений ${count} · Пропусков ${missed}</small>
        <div class="days">${'Пн Вт Ср Чт Пт Сб Вс'.split(' ').map(d => '<small>'+d+'</small>').join('')}
        ${'<span></span>'.repeat((start.getDay()+6)%7)}${cells.join('')}</div>
        <small>Слева 10:00 · Справа 18:30 · Точка без отметки</small>
        <h3>${dateFmt(selected)}</h3>
        ${slots.map(time => `<div class="line"><b>${time}</b>${controls(s,selected,time)}</div>`).join('')}
        <small>Повторное нажатие снимает отметку.</small>`;
    }
    dialog.onclick = e => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.hasAttribute('data-close')) return dialog.close();
      if (b.dataset.day) selected = b.dataset.day;
      if (b.dataset.shift) {
        const [y,m] = selected.split('-').map(Number);
        const next = new Date(y,m-1+Number(b.dataset.shift),1);
        selected = next.getFullYear()+'-'+pad(next.getMonth()+1)+'-01';
      }
      if (b.dataset.mark && markVisit(b,selected)) refresh();
      draw();
    };
    draw();
    dialog.showModal();
  }

  function editFee(s) {
    const old = payment(s,period);
    const dialog = document.createElement('dialog');
    dialog.className = 'journal book';
    dialog.innerHTML = `<form><h3>${esc(nameOf(s))}</h3><p>Оплата за ${period.split('-').reverse().join('.')}</p>
      <label>Сумма, ₸<input required name="amount" type="number" min="1" max="999999999" step="1" inputmode="numeric" value="${esc(old?.amount)}"></label>
      <label>Дата оплаты<input required name="paid" type="date" min="1000-01-01" max="${today()}" value="${esc(old?.date || today())}"></label>
      <div class="line"><button type="button" data-cancel>Отмена</button><button class="chosen">Сохранить</button></div>
      ${old ? '<button type="button" data-clear>Удалить оплату</button>' : ''}</form>`;
    document.body.append(dialog);
    dialog.onclose = () => dialog.remove();
    const form = dialog.querySelector('form');
    function commit(value) {
      const fees = { ...s.fees };
      if (value) fees[period] = value;
      else delete fees[period];
      if (update(s.id,{fees})) { dialog.close(); refresh(); }
    }
    form.onsubmit = e => {
      e.preventDefault();
      commit({amount:form.elements.amount.valueAsNumber,date:form.elements.paid.value});
    };
    form.querySelector('[data-cancel]').onclick = () => dialog.close();
    const clear = form.querySelector('[data-clear]');
    if (clear) clear.onclick = () => { if (confirm('Удалить запись об оплате за выбранный месяц?')) commit(null); };
    dialog.showModal();
  }

  function viewHTML(view) {
    query = '';
    all = false;
    const fees = view === 'fees';
    return `<section class="journal" id="journal" data-mode="${view}">
      <div class="line"><h2>${fees ? 'Оплата' : 'Посещения'}</h2>
      <input aria-label="${fees ? 'Месяц оплаты' : 'Дата занятия'}" id="period" type="${fees ? 'month' : 'date'}" min="${fees ? '1000-01' : '1000-01-01'}" max="${fees ? '9999-12' : today()}" value="${fees ? period : day}"></div>
      ${fees ? '' : `<div class="pair">${slots.map((time,i) => `<button data-slot="${time}" class="${slot === time ? 'chosen' : ''}">${i ? 'Вечер' : 'Утро'} · ${time}</button>`).join('')}</div>
      <small>Выберите группу для ученика в списке. Повторное нажатие на «Был» или «Нет» снимает отметку.</small>`}
      <div class="line"><input id="filterNames" placeholder="Поиск ученика" value="${esc(query)}">
      <button id="everyone" class="${all ? 'chosen' : ''}">${all ? 'Все ученики' : 'По списку'} ▾</button></div>
      <div id="rows"></div></section>`;
  }
  function refresh() {
    const root = app.querySelector('#journal');
    if (!root) return;
    const fees = root.dataset.mode === 'fees';
    const people = list().filter(s => {
      const active = s.status === 'active';
      return all || (fees ? active || payment(s,period) :
        mark(s,day,slot) || (active && (s.trainingSlot === slot || !slots.includes(s.trainingSlot))));
    }).filter(s => nameOf(s).toLowerCase().includes(query.trim().toLowerCase()))
      .sort((a,b) => nameOf(a).localeCompare(nameOf(b),'ru'));
    const paid = people.map(s => payment(s,period)).filter(Boolean);
    const present = people.filter(s => mark(s,day,slot) === 'yes').length;
    const absent = people.filter(s => mark(s,day,slot) === 'no').length;
    const summary = fees
      ? `Оплатили ${paid.length} из ${people.length} · ${money(paid.reduce((sum,p) => sum + Number(p.amount),0))}`
      : `Были ${present} · Пропуски ${absent} · Без отметки ${people.length-present-absent}`;
    root.querySelector('#rows').innerHTML = `<strong>${summary}</strong>` + (people.map(s => {
      const p = payment(s,period);
      return `<div class="entry"><div><b>${esc(nameOf(s))}</b>
        <small>${esc(dateFmt(String(s.dob || '')))}${s.status !== 'active' ? ' · Неактивен' : ''}</small></div>
        ${fees ? `<button data-fee="${esc(s.id)}" class="${p ? 'good' : ''}">${p ? money(Number(p.amount))+' · '+esc(dateFmt(String(p.date))) : 'Внести оплату'}</button>`
        : `${controls(s,day,slot)}<div class="line">${calendarLink(s)}
          <select aria-label="Основная группа" data-group="${esc(s.id)}">
          <option value="">Обе группы</option>${slots.map(time => `<option ${s.trainingSlot === time ? 'selected' : ''}>${time}</option>`).join('')}</select></div>`}
        </div>`;
    }).join('') || '<p>Учеников в списке нет. Выберите «Все ученики» или измените поиск.</p>');
  }
  function bind() {
    app.querySelectorAll('.student [data-calendar]').forEach(b => b.onclick = () => showCalendar(b.dataset.calendar));
    const root = app.querySelector('#journal');
    if (!root) return;
    const fees = root.dataset.mode === 'fees';
    root.querySelector('#filterNames').oninput = e => { query = e.target.value; refresh(); };
    root.onchange = e => {
      const el = e.target;
      if (el.id === 'period') {
        if (!el.value || !el.validity.valid) { el.value = fees ? period : day; return; }
        if (fees) period = el.value;
        else day = el.value;
      }
      if (el.dataset.group) update(el.dataset.group,{trainingSlot:el.value});
      refresh();
    };
    root.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.calendar) return showCalendar(b.dataset.calendar);
      if (b.dataset.fee) return editFee(student(b.dataset.fee));
      if (b.dataset.mark) markVisit(b,day);
      if (b.dataset.slot) {
        all = false;
        const toggle = root.querySelector('#everyone');
        toggle.classList.remove('chosen');
        toggle.textContent = 'По списку ▾';
        slot = b.dataset.slot;
        root.querySelectorAll('[data-slot]').forEach(el => el.classList.toggle('chosen',el === b));
      }
      if (b.id === 'everyone') {
        all = !all;
        b.textContent = all ? 'Все ученики ▾' : 'По списку ▾';
        b.classList.toggle('chosen',all);
      }
      refresh();
    };
    refresh();
  }
  return { bind, viewHTML, calendarLink };
}
