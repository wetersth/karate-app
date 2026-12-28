import { createJournal } from './journal.js';
import './journal.css';
import * as XLSX from 'xlsx';
import { Capacitor, registerPlugin } from '@capacitor/core';

const ApplicationStorage = registerPlugin('ApplicationStorage');
import './style.css';

const STORAGE = 'dojo-kaisar-students-v2';
const OLD_STORAGE = 'dojo-kaisar-students-v1';
const VALID_STATUSES = ['active', 'temporarily_inactive', 'inactive'];

function makeId() {
  return globalThis.crypto?.randomUUID?.() || `student-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function studentStatus(student) {
  if (VALID_STATUSES.includes(student?.status)) return student.status;
  return student?.active === false ? 'inactive' : 'active';
}

function studentStatusLabel(status) {
  if (status === 'temporarily_inactive') return 'Временно неактивный';
  if (status === 'inactive') return 'Неактивный';
  return 'Активный';
}

function normalizeStudents(items) {
  if (!Array.isArray(items)) throw new Error('В хранилище не найден список учеников.');
  const usedIds = new Set();
  return items.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('В базе найдена некорректная запись ученика.');
    }
    const student = { ...item };
    let id = String(student.id ?? '').trim();
    if (!id || usedIds.has(id)) id = makeId();
    usedIds.add(id);
    const status = studentStatus(student);
    return { ...student, id, status, active: status === 'active' };
  });
}

function loadStudents() {
  const current = localStorage.getItem(STORAGE);
  const legacy = localStorage.getItem(OLD_STORAGE);
  const raw = current ?? legacy ?? '[]';
  const parsed = JSON.parse(raw);
  const loaded = normalizeStudents(parsed);

  // First launch after update: copy legacy records into v2, but never delete v1.
  if (current === null && legacy !== null) {
    try {
      localStorage.setItem(STORAGE, JSON.stringify(loaded));
    } catch (error) {
      console.warn('Не удалось создать копию базы v2. Исходная база v1 сохранена.', error);
    }
  }
  return loaded;
}

let students = loadStudents();
const APPLICATIONS_KEY = 'dojo-kaisar-applications-v1';
function loadApplications() {
  try {
    const parsed = JSON.parse(localStorage.getItem(APPLICATIONS_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter(item => item && typeof item === 'object' && ['tournament', 'exam'].includes(item.type)) : [];
  } catch (error) {
    console.warn('Не удалось прочитать сохранённые заявки.', error);
    return [];
  }
}
let applications = loadApplications();
let view = 'home';
let applicationType = 'tournament';
let applicationDraft = null;
let storageFolders = { tournament: null, exam: null };
let storageFolderLoaded = { tournament: false, exam: false };
const app = document.querySelector('#app');
const statusStyles = document.createElement('style');
statusStyles.textContent = `
  .student {
    display:grid;
    grid-template-columns:48px minmax(0,1fr) auto;
    grid-template-areas:"avatar info controls";
    align-items:center;
    gap:10px 12px;
  }
  .student .avatar { grid-area:avatar; }
  .student .student-info { grid-area:info; width:100%; min-width:0; align-self:center; }
  .student .student-info b {
    display:block; white-space:normal; overflow:visible; text-overflow:clip;
    overflow-wrap:anywhere; line-height:1.3; font-size:15px;
  }
  .student .student-info small { white-space:normal; line-height:1.45; overflow-wrap:break-word; }
  .student.inactive { opacity:.88; }
  .student-controls {
    grid-area:controls; display:flex; align-items:center; justify-content:flex-end;
    gap:7px; min-width:0;
  }
  .student-controls .status-indicator {
    width:52px; min-width:52px; max-width:52px; height:40px; flex:none;
    padding:0 3px; text-align:center; text-align-last:center; font-size:19px;
    color:var(--text); background:#101114; border:1px solid #474850; border-radius:9px;
  }
  .student-controls .status-indicator:focus { border-color:var(--accent); outline:2px solid #d3263b33; }
  .student-controls .edit {
    background:transparent; color:#ff8793; padding:9px 10px; border-radius:8px;
    white-space:nowrap;
  }
  .student-controls .delete-student {
    background:#2a171b; color:#ff9aa5; border:1px solid #60303a;
    border-radius:8px; padding:8px 10px; font-size:12px; white-space:nowrap;
  }
  .student-controls .delete-student:hover { background:#4a1b25; border-color:var(--accent); }
  @media (max-width:600px) {
    .student {
      grid-template-columns:48px minmax(0,1fr);
      grid-template-areas:"avatar info" "controls controls";
      align-items:start; gap:10px 12px; padding:13px 12px;
    }
    .student .student-info { align-self:center; }
    .student-controls {
      width:100%; padding-top:9px; border-top:1px solid #303137;
      justify-content:flex-start; flex-wrap:wrap;
    }
    .student-controls .status-indicator { margin-left:0; }
    .student-controls .edit { margin-left:auto; }
    .student-controls .delete-student { padding:8px 9px; }
  }
  .app-section { margin-top:18px; }
  .app-type-tabs { display:flex; gap:8px; margin:16px 0; }
  .app-type-tab { flex:1; padding:12px; border:1px solid var(--line-strong); border-radius:10px; background:#17181c; color:var(--muted); font-weight:750; }
  .app-type-tab.on { background:linear-gradient(135deg,#bd2034,#871827); color:#fff; border-color:var(--accent); }
  .app-storage { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:14px 16px; margin:12px 0 18px; border:1px solid #3b3c43; border-radius:12px; background:#121317; }
  .app-storage small { display:block; color:var(--muted); margin-top:4px; overflow-wrap:anywhere; }
  .app-secondary { background:#282930; border:1px solid #464750; color:#f2f2f4; border-radius:9px; padding:9px 12px; font-size:12px; font-weight:700; }
  .app-toolbar { display:flex; align-items:center; justify-content:space-between; gap:12px; margin:18px 0 12px; }
  .app-cards { display:grid; gap:10px; }
  .app-card { background:var(--panel); border:1px solid var(--line); border-radius:13px; padding:15px; display:grid; gap:10px; }
  .app-card-head { display:flex; justify-content:space-between; gap:12px; align-items:flex-start; }
  .app-card-title { font-weight:850; overflow-wrap:anywhere; }
  .app-card-meta { color:var(--muted); font-size:12px; margin-top:5px; }
  .app-card-actions { display:flex; flex-wrap:wrap; gap:8px; }
  .app-card-actions .primary { padding:8px 12px; font-size:12px; }
  .app-form { display:grid; gap:14px; margin-top:15px; }
  .app-form-fields { display:grid; grid-template-columns:1fr 1fr; gap:12px; padding:15px; background:var(--panel); border:1px solid var(--line); border-radius:12px; }
  .app-form-fields label { display:grid; gap:7px; color:#d0d0d6; font-size:13px; }
  .app-form-fields input { min-width:0; width:100%; border-radius:9px; border:1px solid #45464e; padding:11px 12px; color:var(--text); background:#0d0e11; }
  .app-athlete-list { display:grid; gap:8px; }
  .app-athlete { display:flex; align-items:center; gap:10px; padding:11px 12px; border:1px solid #303137; border-radius:10px; background:var(--panel); }
  .app-athlete input[type=checkbox] { accent-color:var(--accent); width:18px; height:18px; }
  .app-athlete-main { flex:1; min-width:0; }
  .app-athlete-main b { display:block; }
  .app-athlete-main small { display:block; color:var(--muted); margin-top:4px; font-size:11px; }
  .app-athlete-field { width:94px; flex:none; }
  .app-athlete-field input { width:100%; background:#0d0e11; border:1px solid #45464e; color:var(--text); border-radius:8px; padding:8px; }
  .app-actions { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:14px; border:1px solid #4b3035; border-radius:12px; background:#17171b; }
  .app-actions > div { display:flex; gap:8px; }
  .app-hint { color:var(--muted); font-size:12px; line-height:1.45; }
  @media(max-width:600px) { .app-type-tabs { gap:6px; } .app-type-tab { padding:10px 7px; font-size:12px; } .app-storage,.app-toolbar,.app-actions { align-items:stretch; flex-direction:column; } .app-form-fields { grid-template-columns:1fr; } .app-athlete { flex-wrap:wrap; } .app-athlete-field { margin-left:28px; width:110px; } .app-card-actions button { flex:1; } }
`;
document.head.append(statusStyles);

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));

function save() {
  try {
    const normalized = normalizeStudents(students);
    localStorage.setItem(STORAGE, JSON.stringify(normalized));
    students = normalized;
    return true;
  } catch (error) {
    alert(`Не удалось сохранить базу учеников: ${error?.message || 'ошибка хранилища'}`);
    return false;
  }
}

function localDateISO() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function ageAt(dob, date) {
  if (!dob || !date) return '';
  const birth = new Date(`${dob}T00:00:00`);
  const target = new Date(`${date}T00:00:00`);
  let age = target.getFullYear() - birth.getFullYear();
  if (target.getMonth() < birth.getMonth() || (target.getMonth() === birth.getMonth() && target.getDate() < birth.getDate())) age--;
  return age;
}

function dateFmt(date) {
  if (!date) return '';
  const [year, month, day] = date.split('-');
  return `${day}.${month}.${year}`;
}

function ageLabel(age) {
  if (age === '' || age === null || age === undefined || !Number.isFinite(Number(age))) return 'Возраст не указан';
  const value = Number(age);
  const lastTwo = value % 100;
  const lastOne = value % 10;
  const word = lastTwo >= 11 && lastTwo <= 14 ? 'лет' : lastOne === 1 ? 'год' : lastOne >= 2 && lastOne <= 4 ? 'года' : 'лет';
  return `${value} ${word}`;
}

function kyuLabel(value) {
  if (value === 0 || value === '0') return '0 кю · Белый пояс';
  if (value !== '' && value !== null && value !== undefined) return `${value} кю`;
  return 'Кю не указан';
}

const journal = createJournal({
  app, today: localDateISO, esc, dateFmt, list: () => students,
  update(id, changes) {
    const previous = students;
    students = students.map(s => s.id === id ? { ...s, ...changes } : s);
    if (save()) return true;
    students = previous;
    return false;
  }
});

function render() {
  const active = students.filter(student => studentStatus(student) === 'active').length;
  const temporary = students.filter(student => studentStatus(student) === 'temporarily_inactive').length;
  const inactive = students.filter(student => studentStatus(student) === 'inactive').length;

  app.innerHTML = `
    <header>
      <img class="brand-emblem" src="/dojo-kaisar-emblem.jpg" alt="Эмблема DOJO KAISAR"/>
      <div><div class="brand">DOJO KAISAR</div><div class="sub">Управление dojo</div></div>
      <button class="backup" id="backup">Резервная копия</button>
      <button class="backup restore" id="restore">Восстановить</button>
      <input id="restoreFile" type="file" accept="application/json,.json" hidden>
    </header>
    <main>
      ${view === 'home' ? homeView(active, temporary, inactive) : `
        <section class="summary">
          <div>
            <small>АКТИВНЫЕ УЧЕНИКИ</small>
            <strong>${active}</strong>
            <span>Временно неактивных: ${temporary} · Неактивных: ${inactive} · Всего: ${students.length}</span>
          </div>
          <button class="primary" id="add">＋ Добавить ученика</button>
        </section>
        <nav class="nav-tabs" aria-label="Разделы приложения">
          <button class="nav-tab ${view === 'home' ? 'on' : ''}" data-view="home">Главная</button>
          <button class="nav-tab ${view === 'students' ? 'on' : ''}" data-view="students">База учеников</button>
          <button class="nav-tab ${view === 'applications' ? 'on' : ''}" data-view="applications">Заявки</button>
          <button class="nav-tab ${view === 'attendance' ? 'on' : ''}" data-view="attendance">Посещения</button>
          <button class="nav-tab ${view === 'fees' ? 'on' : ''}" data-view="fees">Оплата</button>
        </nav>
        ${view === 'students' ? studentsView() : view === 'applications' ? applicationsView() : journal.viewHTML(view)}
      `}
    </main>`;

  journal.bind();
  document.querySelector('#add')?.addEventListener('click', () => studentForm());
  document.querySelector('#startAdd')?.addEventListener('click', () => studentForm());
  document.querySelector('#viewDatabase')?.addEventListener('click', () => { view = 'students'; render(); });
  document.querySelector('#viewApplications')?.addEventListener('click', () => { view = 'applications'; render(); });
  document.querySelector('#addEmpty')?.addEventListener('click', () => studentForm());
  document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => { view = button.dataset.view; render(); }));
  document.querySelector('#backup')?.addEventListener('click', backup);
  document.querySelector('#restore')?.addEventListener('click', () => document.querySelector('#restoreFile')?.click());
  document.querySelector('#restoreFile')?.addEventListener('change', restoreBackup);
  document.querySelector('#search')?.addEventListener('input', event => filterStudents(event.target.value));
  document.querySelectorAll('[data-app-type]').forEach(button => button.addEventListener('click', () => {
    if (applicationDraft && !confirm('Выйти без сохранения изменений в заявке?')) return;
    applicationType = button.dataset.appType;
    applicationDraft = null;
    render();
  }));
  document.querySelector('#newApplication')?.addEventListener('click', createApplication);
  document.querySelector('#selectApplicationFolder')?.addEventListener('click', chooseApplicationFolder);
  document.querySelectorAll('[data-app-open]').forEach(button => button.addEventListener('click', () => openApplication(button.dataset.appOpen)));
  document.querySelectorAll('[data-app-export]').forEach(button => button.addEventListener('click', () => exportApplication(button.dataset.appExport)));
  document.querySelectorAll('[data-app-delete]').forEach(button => button.addEventListener('click', () => deleteApplication(button.dataset.appDelete)));
  document.querySelector('#applicationCancel')?.addEventListener('click', () => { applicationDraft = null; render(); });
  document.querySelector('#applicationSave')?.addEventListener('click', saveApplication);
  document.querySelector('#applicationName')?.addEventListener('input', event => { if (applicationDraft) applicationDraft.name = event.target.value; });
  document.querySelector('#applicationDate')?.addEventListener('change', event => { if (applicationDraft) applicationDraft.date = event.target.value; });
  document.querySelectorAll('[data-app-pick]').forEach(checkbox => checkbox.addEventListener('change', () => toggleApplicationAthlete(checkbox.dataset.appPick, checkbox.checked)));
  document.querySelectorAll('[data-app-field]').forEach(input => input.addEventListener('input', () => updateApplicationAthleteField(input.dataset.studentId, input.dataset.appField, input.value)));
  if (view === 'applications') void loadApplicationFolder(applicationType);

  document.querySelectorAll('[data-edit]').forEach(button => button.addEventListener('click', () => {
    studentForm(students.find(student => student.id === button.dataset.edit));
  }));
  document.querySelectorAll('[data-status]').forEach(control => control.addEventListener('change', () => {
    const student = students.find(item => item.id === control.dataset.status);
    if (!student) return;
    const previousStatus = studentStatus(student);
    student.status = control.value;
    student.active = control.value === 'active';
    if (save()) render();
    else {
      student.status = previousStatus;
      student.active = previousStatus === 'active';
      render();
    }
  }));
  document.querySelectorAll('[data-delete]').forEach(button => button.addEventListener('click', () => deleteStudent(button.dataset.delete)));
  document.querySelectorAll('[data-contacts]').forEach(button => button.addEventListener('click', () => showStudentContacts(button.dataset.contacts)));
}

function homeView(active, temporary, inactive) {
  return `<section class="welcome">
    <img class="welcome-emblem" src="/dojo-kaisar-emblem.jpg" alt="Эмблема DOJO KAISAR"/>
    <div class="welcome-kicker">DOJO KAISAR</div>
    <h1>Добро пожаловать!</h1>
    <p>Что вы хотите сделать?</p>
    <div class="home-actions">
      <button class="home-action home-add" id="startAdd">
        <span class="home-action-icon">＋</span>
        <span><b>Добавить ученика</b><small>Создать новую карточку спортсмена</small></span>
        <span class="home-arrow">›</span>
      </button>
      <button class="home-action" id="viewDatabase">
        <span class="home-action-icon">☷</span>
        <span><b>Посмотреть базу</b><small>${active} активных · ${temporary} временно неактивных · ${inactive} неактивных</small></span>
        <span class="home-arrow">›</span>
      </button>
      <button class="home-action" data-view="attendance"><span class="home-action-icon">✓</span><span><b>Посещения</b><small>Утро 10:00 · Вечер 18:30</small></span><span class="home-arrow">›</span></button>
      <button class="home-action" data-view="fees"><span class="home-action-icon">₸</span><span><b>Оплата</b><small>Платежи по месяцам</small></span><span class="home-arrow">›</span></button>
      <button class="home-action" id="viewApplications">
        <span class="home-action-icon">▤</span>
        <span><b>Заявки на турниры и экзамены</b><small>Создать, сохранить и выгрузить заявки</small></span>
        <span class="home-arrow">›</span>
      </button>
    </div>
  </section>`;
}

function studentsView() {
  const today = localDateISO();
  return `<div class="toolbar">
      <input id="search" placeholder="Поиск по фамилии или имени…"/>
      <span class="count">${students.length} записей</span>
    </div>
    <div class="student-list">
      ${students.length ? students.map(student => {
        const status = studentStatus(student);
        const statusLabel = studentStatusLabel(status);
        return `<article class="student ${status === 'active' ? '' : 'inactive'}">
          <div class="avatar">${esc((student.first || '?')[0])}${esc((student.last || '?')[0])}</div>
          <div class="student-info">
            <b>${esc(`${student.last || ''} ${student.first || ''}`.trim() || 'Имя не указано')}</b>
            <small>${esc(ageLabel(ageAt(student.dob, today)))} · ${esc(kyuLabel(student.kyu))}</small>
            ${journal.calendarLink(student)}
          </div>
          <div class="student-controls">
            <select class="status-indicator" data-status="${esc(student.id)}" aria-label="Статус ученика: ${esc(statusLabel)}" title="${esc(statusLabel)}">
              <option value="active" aria-label="Активный" ${status === 'active' ? 'selected' : ''}>🟢</option>
              <option value="temporarily_inactive" aria-label="Временно неактивный" ${status === 'temporarily_inactive' ? 'selected' : ''}>🟡</option>
              <option value="inactive" aria-label="Неактивный" ${status === 'inactive' ? 'selected' : ''}>🔴</option>
            </select>
            <button class="contacts-button" type="button" data-contacts="${esc(student.id)}">☎ Контакты</button><button class="edit" data-edit="${esc(student.id)}">Изменить</button>
            <button class="delete-student" data-delete="${esc(student.id)}">Удалить</button>
          </div>
        </article>`;
      }).join('') : `<div class="empty">
        <div class="empty-icon">🥋</div><b>База пока пустая</b>
        <p>Добавь первого ученика, чтобы начать.</p>
        <button class="primary" id="addEmpty">＋ Добавить ученика</button>
      </div>`}
    </div>`;
}

function showStudentContacts(id) {
  const student = students.find(item => item.id === id);
  if (!student) return;

  const studentName = `${student.last || ''} ${student.first || ''}`.trim() || 'Ученик';

  const contacts = [
    { label: 'Первый контакт родителя', name: student.p1name, phone: student.p1phone },
    { label: 'Второй контакт родителя', name: student.p2name, phone: student.p2phone }
  ];

  const hasContacts = contacts.some(contact =>
    String(contact.name || '').trim() || String(contact.phone || '').trim()
  );

  const contactCards = hasContacts ? contacts.map(contact => {
    const name = String(contact.name || '').trim();
    const phone = String(contact.phone || '').trim();
    const telPhone = phone.replace(/[^\d+]/g, '');
    let waNumber = phone.replace(/\D/g, '');

    if (waNumber.length === 11 && waNumber.startsWith('8')) {
      waNumber = '7' + waNumber.slice(1);
    } else if (waNumber.length === 10) {
      waNumber = '7' + waNumber;
    }

    const canWhatsApp = /^\d{8,15}$/.test(waNumber);

    if (!name && !phone) return '';

    return `
      <article class="parent-contact">
        <div class="parent-contact-label">${esc(contact.label)}</div>
        <div class="parent-contact-name">${esc(name || 'Имя не указано')}</div>
        ${phone
          ? `<div class="parent-contact-phone">${esc(phone)}</div>`
          : '<div class="parent-contact-missing">Телефон не указан</div>'}
        <div class="contact-actions">
          ${telPhone
            ? `<a class="contact-action call" href="tel:${esc(telPhone)}">Позвонить</a>`
            : ''}
          ${canWhatsApp
            ? `<a class="contact-action whatsapp" href="https://wa.me/${waNumber}" target="_blank" rel="noopener noreferrer">WhatsApp</a>`
            : ''}
        </div>
      </article>`;
  }).join('') : `
    <div class="contacts-empty">
      <div class="contacts-empty-icon">☎</div>
      <b>Контакты пока не заполнены</b>
      <p>Добавь телефоны родителей через кнопку «Изменить».</p>
    </div>`;

  const modal = document.createElement('div');
  modal.className = 'modal-wrap contacts-wrap';

  modal.innerHTML = `
    <section class="contacts-modal" role="dialog" aria-modal="true">
      <div class="contacts-top">
        <div>
          <div class="contacts-kicker">DOJO KAISAR</div>
          <h2>Контакты родителей</h2>
          <p>${esc(studentName)}</p>
        </div>
        <button type="button" class="contacts-close">×</button>
      </div>

      ${contactCards}

      <div class="contacts-footer">
        <button type="button" class="primary contacts-done">Готово</button>
        <button type="button" class="secondary contacts-edit">Изменить данные</button>
      </div>
    </section>`;

  const onKeyDown = event => {
    if (event.key === 'Escape') close();
  };

  const close = () => {
    modal.remove();
    document.removeEventListener('keydown', onKeyDown);
  };

  modal.querySelector('.contacts-close').addEventListener('click', close);
  modal.querySelector('.contacts-done').addEventListener('click', close);

  modal.querySelector('.contacts-edit').addEventListener('click', () => {
    close();
    studentForm(student);
  });

  modal.addEventListener('click', event => {
    if (event.target === modal) close();
  });

  document.addEventListener('keydown', onKeyDown);
  document.body.append(modal);
}

function deleteStudent(id) {
  const student = students.find(item => item.id === id);
  if (!student) return;
  const name = `${student.last || ''} ${student.first || ''}`.trim() || 'этого ученика';
  if (!confirm(`Удалить карточку «${name}»?\n\nБудут удалены карточка, посещения и оплаты. Перед удалением рекомендуется сделать резервную копию.`)) return;

  const previousStudents = students;
  students = students.filter(item => item.id !== id);
  if (save()) render();
  else { students = previousStudents; render(); }
}

function filterStudents(query) {
  document.querySelectorAll('.student, .app-athlete').forEach(element => {
    element.style.display = element.innerText.toLowerCase().includes(query.toLowerCase()) ? '' : 'none';
  });
}

function applicationTypeLabel(type) {
  return type === 'exam' ? 'Экзамен' : 'Турнир';
}

function applicationTypePlural(type) {
  return type === 'exam' ? 'Экзамены' : 'Турниры';
}

function applicationsView() {
  const typeLabel = applicationTypePlural(applicationType);
  const folder = storageFolders[applicationType];
  const folderText = !Capacitor.isNativePlatform()
    ? 'В браузере файл скачивается стандартным способом'
    : folder?.selected ? `Выбрана папка: ${folder.name || 'папка на устройстве'}` : 'Папка не выбрана. Укажи, куда сохранять эти заявки.';
  return `<section class="app-section">
    <div class="app-type-tabs" aria-label="Тип заявок">
      <button class="app-type-tab ${applicationType === 'tournament' ? 'on' : ''}" data-app-type="tournament">Заявки на турниры</button>
      <button class="app-type-tab ${applicationType === 'exam' ? 'on' : ''}" data-app-type="exam">Заявки на экзамены</button>
    </div>
    <div class="app-storage">
      <div><b>Место хранения · ${applicationTypeLabel(applicationType).toLowerCase()}</b><small>${esc(folderText)}</small></div>
      ${Capacitor.isNativePlatform() ? '<button class="app-secondary" id="selectApplicationFolder">Выбрать папку</button>' : ''}
    </div>
    ${applicationDraft ? applicationEditorView() : applicationListView(typeLabel)}
  </section>`;
}

function applicationListView(typeLabel) {
  const list = applications.filter(item => item.type === applicationType)
    .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
  return `<div class="app-toolbar"><div><h2 style="margin:0">${typeLabel}</h2><small class="app-hint">Заявки сохраняются отдельно. Каждой можно задать собственное название.</small></div>
    <button class="primary" id="newApplication">＋ Создать заявку</button></div>
    ${list.length ? `<div class="app-cards">${list.map(item => `<article class="app-card">
      <div class="app-card-head"><div><div class="app-card-title">${esc(item.name)}</div><div class="app-card-meta">${dateFmt(item.date)} · Участников: ${item.entries?.length || 0} · Изменена: ${dateFmt((item.updatedAt || item.createdAt || '').slice(0,10))}</div></div></div>
      <div class="app-card-actions"><button class="app-secondary" data-app-open="${esc(item.id)}">Изменить</button><button class="primary" data-app-export="${esc(item.id)}">Экспорт .xlsx</button><button class="app-secondary" data-app-delete="${esc(item.id)}">Удалить</button></div>
    </article>`).join('')}</div>` : `<div class="empty"><div class="empty-icon">${applicationType === 'exam' ? '🥋' : '🏆'}</div><b>Заявок пока нет</b><p>Создай первую заявку на ${applicationType === 'exam' ? 'экзамен' : 'турнир'}.</p><button class="primary" id="newApplication">＋ Создать заявку</button></div>`}`;
}

function applicationEditorView() {
  const draft = applicationDraft;
  const selectedIds = new Set((draft.entries || []).map(entry => entry.studentId));
  const activeStudents = students.filter(student => studentStatus(student) === 'active' || selectedIds.has(student.id));
  const oldSelected = (draft.entries || []).filter(entry => !students.some(student => student.id === entry.studentId));
  const fieldTitle = applicationType === 'exam' ? 'Кю на экзамен' : 'Вес, кг';
  return `<div class="app-toolbar"><div><h2 style="margin:0">${draft.id ? 'Изменение заявки' : 'Новая заявка'}</h2><small class="app-hint">Укажи название, дату и выбери спортсменов.</small></div></div>
    <div class="app-form">
      <div class="app-form-fields">
        <label>Название заявки<input id="applicationName" maxlength="100" placeholder="Например: Мемориал Ходжаева — 2027" value="${esc(draft.name || '')}"/></label>
        <label>Дата ${applicationType === 'exam' ? 'экзамена' : 'соревнований'}<input id="applicationDate" type="date" value="${esc(draft.date || localDateISO())}"/></label>
      </div>
      <div><h3 style="margin:3px 0 10px">Состав заявки</h3><div class="toolbar"><input id="search" placeholder="Найти ученика…"/><span class="count">Выбрано: ${draft.entries.length}</span></div>
        <div class="app-athlete-list">${activeStudents.length ? activeStudents.map(student => {
          const entry = draft.entries.find(item => item.studentId === student.id);
          const isActive = studentStatus(student) === 'active';
          return `<article class="app-athlete"><input type="checkbox" data-app-pick="${esc(student.id)}" ${selectedIds.has(student.id) ? 'checked' : ''} ${!isActive && !selectedIds.has(student.id) ? 'disabled' : ''}/>
            <div class="app-athlete-main"><b>${esc(`${student.last || ''} ${student.first || ''}`.trim() || 'Имя не указано')}</b><small>${esc(dateFmt(student.dob))} · ${esc(kyuLabel(student.kyu))}${isActive ? '' : ' · Сейчас неактивен'}</small></div>
            ${entry ? `<label class="app-athlete-field"><small>${fieldTitle}</small><input type="${applicationType === 'exam' ? 'number' : 'number'}" ${applicationType === 'exam' ? 'min="0" max="10" step="1"' : 'min="0" step="0.1"'} placeholder="—" data-app-field="${applicationType === 'exam' ? 'targetKyu' : 'weight'}" data-student-id="${esc(student.id)}" value="${esc(applicationType === 'exam' ? entry.targetKyu : entry.weight)}"/></label>` : ''}
          </article>`;
        }).join('') : '<div class="empty">В базе пока нет активных учеников.</div>'}
        ${oldSelected.length ? `<div class="app-hint">Эти участники больше не числятся в базе. Сними отметку, чтобы убрать их из заявки:</div>${oldSelected.map(entry => `<article class="app-athlete"><input type="checkbox" data-app-pick="${esc(entry.studentId)}" checked/><div class="app-athlete-main"><b>${esc(`${entry.student?.last || ''} ${entry.student?.first || ''}`.trim() || 'Ученик')}</b><small>Нет в текущей базе · данные сохранены в заявке</small></div></article>`).join('')}` : ''}
        </div>
      </div>
      <div class="app-actions"><span>Участников: <b>${draft.entries.length}</b></span><div><button class="app-secondary" id="applicationCancel">Отмена</button><button class="primary" id="applicationSave">Сохранить заявку</button></div></div>
    </div>`;
}

function createApplication() {
  applicationDraft = { type: applicationType, name: '', date: localDateISO(), entries: [], createdAt: new Date().toISOString() };
  render();
  document.querySelector('#applicationName')?.focus();
}

function openApplication(id) {
  const saved = applications.find(item => item.id === id && item.type === applicationType);
  if (!saved) return;
  applicationDraft = JSON.parse(JSON.stringify(saved));
  render();
}

function toggleApplicationAthlete(studentId, checked) {
  if (!applicationDraft) return;
  if (checked) {
    const student = students.find(item => item.id === studentId);
    if (!student || studentStatus(student) !== 'active') return;
    if (!applicationDraft.entries.some(entry => entry.studentId === studentId)) {
      applicationDraft.entries.push({ studentId, student: snapshotStudent(student), weight: '', targetKyu: '' });
    }
  } else {
    applicationDraft.entries = applicationDraft.entries.filter(entry => entry.studentId !== studentId);
  }
  render();
}

function updateApplicationAthleteField(studentId, field, value) {
  if (!applicationDraft || !['weight', 'targetKyu'].includes(field)) return;
  const entry = applicationDraft.entries.find(item => item.studentId === studentId);
  if (entry) entry[field] = value;
}

function snapshotStudent(student) {
  return {
    first: student.first || '', last: student.last || '', dob: student.dob || '',
    gender: student.gender || '', kyu: student.kyu ?? ''
  };
}

function saveApplications() {
  try {
    localStorage.setItem(APPLICATIONS_KEY, JSON.stringify(applications));
    return true;
  } catch (error) {
    alert('Не удалось сохранить заявки. Проверь свободное место в памяти приложения.');
    return false;
  }
}

function saveApplication() {
  if (!applicationDraft) return;
  const name = String(applicationDraft.name || '').trim();
  if (!name) { alert('Введи название заявки.'); document.querySelector('#applicationName')?.focus(); return; }
  if (!applicationDraft.date) { alert('Укажи дату.'); return; }
  if (!applicationDraft.entries.length) { alert('Добавь в заявку хотя бы одного активного ученика.'); return; }

  const now = new Date().toISOString();
  const saved = {
    ...applicationDraft,
    id: applicationDraft.id || makeId(),
    type: applicationType,
    name,
    entries: applicationDraft.entries.map(entry => {
      const current = students.find(student => student.id === entry.studentId);
      return { ...entry, student: current ? snapshotStudent(current) : entry.student || {} };
    }),
    createdAt: applicationDraft.createdAt || now,
    updatedAt: now
  };
  const previous = applications;
  applications = applicationDraft.id
    ? applications.map(item => item.id === saved.id ? saved : item)
    : [saved, ...applications];
  if (saveApplications()) { applicationDraft = null; render(); }
  else applications = previous;
}

function deleteApplication(id) {
  const item = applications.find(entry => entry.id === id);
  if (!item || !confirm(`Удалить заявку «${item.name}»?\n\nУдалится только сохранённая заявка, база учеников останется без изменений.`)) return;
  const previous = applications;
  applications = applications.filter(entry => entry.id !== id);
  if (saveApplications()) render();
  else applications = previous;
}

async function loadApplicationFolder(kind) {
  if (!Capacitor.isNativePlatform() || storageFolderLoaded[kind]) return;
  storageFolderLoaded[kind] = true;
  try {
    const result = await ApplicationStorage.getFolder({ kind });
    storageFolders[kind] = result?.selected ? result : null;
  } catch (error) {
    storageFolders[kind] = null;
    console.warn('Не удалось проверить папку заявок.', error);
  }
  if (view === 'applications' && applicationType === kind) render();
}

async function chooseApplicationFolder() {
  if (!Capacitor.isNativePlatform()) {
    alert('Выбор папки доступен в установленном Android-приложении. В браузере файл скачивается стандартным способом.');
    return;
  }
  try {
    const result = await ApplicationStorage.pickFolder({ kind: applicationType });
    storageFolders[applicationType] = result;
    storageFolderLoaded[applicationType] = true;
    render();
  } catch (error) {
    const message = String(error?.message || error || '');
    if (!/cancel|отмен/i.test(message)) alert(`Не удалось выбрать папку: ${message}`);
  }
}

function safeFileName(name) {
  const cleaned = String(name || 'Заявка').replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim().replace(/[. ]+$/g, '');
  return `${cleaned || 'Заявка'}.xlsx`;
}

async function exportApplication(id) {
  const application = applications.find(item => item.id === id && item.type === applicationType);
  if (!application || !application.entries?.length) { alert('В этой заявке нет участников.'); return; }
  const button = [...document.querySelectorAll('[data-app-export]')].find(item => item.dataset.appExport === id);
  if (button) { button.disabled = true; button.textContent = 'Подготовка…'; }
  try {
    const entries = [...application.entries].sort((a, b) => {
      const rank = gender => gender === 'M' ? 0 : gender === 'F' ? 1 : 2;
      const genderOrder = rank(a.student?.gender) - rank(b.student?.gender);
      if (genderOrder) return genderOrder;
      const ageA = ageAt(a.student?.dob, application.date);
      const ageB = ageAt(b.student?.dob, application.date);
      if (ageA === '' && ageB !== '') return 1;
      if (ageB === '' && ageA !== '') return -1;
      return (Number(ageA) || 0) - (Number(ageB) || 0)
        || String(a.student?.last || '').localeCompare(String(b.student?.last || ''), 'ru')
        || String(a.student?.first || '').localeCompare(String(b.student?.first || ''), 'ru');
    });
    const rows = application.type === 'exam'
      ? [['ФИО', 'Дата рождения', 'Возраст', 'Текущий кю', 'Кю на экзамен'], ...entries.map(entry => [
          `${entry.student?.last || ''} ${entry.student?.first || ''}`.trim() || '—',
          dateFmt(entry.student?.dob), ageAt(entry.student?.dob, application.date),
          entry.student?.kyu === '' || entry.student?.kyu == null ? '' : Number(entry.student.kyu),
          entry.targetKyu === '' || entry.targetKyu == null ? '' : Number(entry.targetKyu)
        ])]
      : [['ФИО', 'Дата рождения', 'Возраст', 'Кю', 'Вес, кг'], ...entries.map(entry => [
          `${entry.student?.last || ''} ${entry.student?.first || ''}`.trim() || '—',
          dateFmt(entry.student?.dob), ageAt(entry.student?.dob, application.date),
          entry.student?.kyu === '' || entry.student?.kyu == null ? '' : Number(entry.student.kyu),
          entry.weight === '' || entry.weight == null ? '' : Number(entry.weight)
        ])];

    const worksheet = XLSX.utils.aoa_to_sheet(rows);
    worksheet['!cols'] = application.type === 'exam'
      ? [{ wch: 28 }, { wch: 15 }, { wch: 9 }, { wch: 13 }, { wch: 15 }]
      : [{ wch: 28 }, { wch: 15 }, { wch: 9 }, { wch: 8 }, { wch: 10 }];
    worksheet['!autofilter'] = { ref: `A1:${application.type === 'exam' ? 'E' : 'E'}${rows.length}` };
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, application.type === 'exam' ? 'Экзамен' : 'Турнир');
    workbook.Props = {
      Title: application.name,
      Subject: `${applicationTypeLabel(application.type)} · ${dateFmt(application.date)}`,
      Author: 'DOJO KAISAR'
    };

    const filename = safeFileName(application.name);
    const mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (Capacitor.isNativePlatform()) {
      if (!storageFolders[application.type]?.selected) {
        const folder = await ApplicationStorage.getFolder({ kind: application.type });
        if (!folder?.selected) {
          const selectedFolder = await ApplicationStorage.pickFolder({ kind: application.type });
          storageFolders[application.type] = selectedFolder;
          storageFolderLoaded[application.type] = true;
          const folderLabel = document.querySelector('.app-storage small');
          if (folderLabel) folderLabel.textContent = `Выбрана папка: ${selectedFolder.name || 'папка на устройстве'}`;
        } else storageFolders[application.type] = folder;
      }
      const base64Data = XLSX.write(workbook, { bookType: 'xlsx', type: 'base64' });
      const saved = await ApplicationStorage.saveFile({
        kind: application.type, fileName: filename, mimeType, data: base64Data
      });
      try {
        await ApplicationStorage.openFile({ uri: saved.uri, mimeType });
        alert(`Заявка «${application.name}» сохранена в выбранной папке. Выбери Google Таблицы или Excel для просмотра.`);
      } catch (openError) {
        alert(`Файл «${filename}» сохранён в выбранной папке, но приложение для просмотра не запустилось. Открой его через файловый менеджер.`);
      }
    } else {
      const arrayData = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([arrayData], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = filename; document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    }
  } catch (error) {
    console.error('Не удалось сохранить заявку XLSX:', error);
    const message = String(error?.message || error || 'неизвестная ошибка');
    alert(`Не удалось сохранить заявку: ${message}`);
  } finally {
    if (button?.isConnected) { button.disabled = false; button.textContent = 'Экспорт .xlsx'; }
  }
}

function studentForm(student) {
  const editing = !!student;
  const modal = document.createElement('div');
  modal.className = 'modal-wrap wizard-wrap';
  const dateParts = (student?.dob || '').split('-');
  let draftDate = { day: dateParts[2] || '', month: dateParts[1] || '', year: dateParts[0] || '' };
  const data = {
    first: student?.first || '',
    last: student?.last || '',
    dob: student?.dob || '',
    gender: student?.gender || '',
    kyu: student?.kyu ?? '',
    status: student ? studentStatus(student) : 'active',
    p1name: student?.p1name || '',
    p1phone: student?.p1phone || '',
    p2name: student?.p2name || '',
    p2phone: student?.p2phone || ''
  };

  const steps = [
    { title: 'Имя и фамилия', description: 'Укажи имя и фамилию ученика.' },
    { title: 'Дата рождения', description: 'Введи день, месяц и год рождения.' },
    { title: 'Пол ученика', description: 'Это нужно для правильной сортировки участников соревнований.' },
    { title: 'Пояс (кю)', description: 'Укажи текущий ученический пояс. Этот шаг можно пропустить.' },
    { title: 'Статус ученика', description: 'Активные ученики учитываются в общем количестве.' },
    { title: 'Первый контакт родителя', description: 'Контактные данные можно добавить сейчас или позже.' },
    { title: 'Второй контакт родителя', description: 'Дополнительный контакт необязателен.' }
  ];
  let step = 0;

  function fields() {
    if (step === 0) return `<div class="wizard-fields">
      <label>Имя<input name="first" autocomplete="given-name" placeholder="Например, Артём" value="${esc(data.first)}"/></label>
      <label>Фамилия<input name="last" autocomplete="family-name" placeholder="Например, Иванов" value="${esc(data.last)}"/></label>
    </div>`;
    if (step === 1) return `<div class="birth-fields">
      <label>Число<input name="day" type="text" inputmode="numeric" maxlength="2" pattern="[0-9]*" placeholder="ДД" value="${esc(draftDate.day)}"/></label>
      <label>Месяц<input name="month" type="text" inputmode="numeric" maxlength="2" pattern="[0-9]*" placeholder="ММ" value="${esc(draftDate.month)}"/></label>
      <label>Год<input name="year" type="text" inputmode="numeric" maxlength="4" pattern="[0-9]*" placeholder="ГГГГ" value="${esc(draftDate.year)}"/></label>
    </div>`;
    if (step === 2) return `<div class="choice-grid">
      <label class="choice"><input type="radio" name="gender" value="M" ${data.gender === 'M' ? 'checked' : ''}/><span>Мужской</span></label>
      <label class="choice"><input type="radio" name="gender" value="F" ${data.gender === 'F' ? 'checked' : ''}/><span>Женский</span></label>
    </div>`;
    if (step === 3) return `<div class="wizard-fields single">
      <label>Кю<input name="kyu" type="number" min="0" max="10" inputmode="numeric" placeholder="Например, 10 или 0" value="${esc(data.kyu)}"/></label>
    </div><p class="field-hint">0 кю — белый пояс. Можно указать значение от 0 до 10.</p>`;
    if (step === 4) return `<div class="wizard-fields single"><label>Статус<select name="status">
      <option value="active" ${data.status === 'active' ? 'selected' : ''}>🟢 Активный</option>
      <option value="temporarily_inactive" ${data.status === 'temporarily_inactive' ? 'selected' : ''}>🟡 Временно неактивный</option>
      <option value="inactive" ${data.status === 'inactive' ? 'selected' : ''}>🔴 Неактивный</option>
    </select></label></div>`;
    if (step === 5) return `<div class="wizard-fields">
      <label>Имя родителя<input name="p1name" autocomplete="name" placeholder="Имя и фамилия" value="${esc(data.p1name)}"/></label>
      <label>Телефон родителя<input name="p1phone" type="tel" autocomplete="tel" placeholder="+7…" value="${esc(data.p1phone)}"/></label>
    </div>`;
    return `<div class="wizard-fields">
      <label>Имя второго родителя<input name="p2name" autocomplete="name" placeholder="Имя и фамилия" value="${esc(data.p2name)}"/></label>
      <label>Телефон второго родителя<input name="p2phone" type="tel" autocomplete="tel" placeholder="+7…" value="${esc(data.p2phone)}"/></label>
    </div>`;
  }

  function captureDraft() {
    const value = name => modal.querySelector(`[name="${name}"]`)?.value?.trim() ?? '';
    if (step === 0) { data.first = value('first'); data.last = value('last'); }
    else if (step === 1) draftDate = { day: value('day'), month: value('month'), year: value('year') };
    else if (step === 2) data.gender = modal.querySelector('[name="gender"]:checked')?.value || '';
    else if (step === 3) data.kyu = value('kyu');
    else if (step === 4) data.status = value('status') || 'active';
    else if (step === 5) { data.p1name = value('p1name'); data.p1phone = value('p1phone'); }
    else if (step === 6) { data.p2name = value('p2name'); data.p2phone = value('p2phone'); }
  }

  function readStep() {
    captureDraft();
    const value = name => modal.querySelector(`[name="${name}"]`)?.value?.trim() ?? '';
    if (step === 0) {
      data.first = value('first');
      data.last = value('last');
    } else if (step === 1) {
      const { day, month, year } = draftDate;
      if (!day && !month && !year) { data.dob = ''; return true; }
      if (!day || !month || !year) {
        alert('Заполни число, месяц и год либо нажми «Пропустить».');
        return false;
      }
      const dayNumber = Number(day);
      const monthNumber = Number(month);
      const yearNumber = Number(year);
      const date = new Date(yearNumber, monthNumber - 1, dayNumber);
      if (yearNumber < 1900 || yearNumber > new Date().getFullYear() || date.getFullYear() !== yearNumber || date.getMonth() !== monthNumber - 1 || date.getDate() !== dayNumber) {
        alert('Проверь дату рождения. Такой даты не существует.');
        return false;
      }
      data.dob = `${yearNumber}-${String(monthNumber).padStart(2, '0')}-${String(dayNumber).padStart(2, '0')}`;
    } else if (step === 2) {
      data.gender = modal.querySelector('[name="gender"]:checked')?.value || '';
    } else if (step === 3) {
      const kyu = value('kyu');
      if (kyu !== '' && (Number(kyu) < 0 || Number(kyu) > 10 || !Number.isInteger(Number(kyu)))) {
        alert('Кю должно быть целым числом от 0 до 10. 0 кю — белый пояс.');
        return false;
      }
      data.kyu = kyu;
    } else if (step === 4) {
      data.status = value('status') || 'active';
    } else if (step === 5) {
      data.p1name = value('p1name');
      data.p1phone = value('p1phone');
    } else if (step === 6) {
      data.p2name = value('p2name');
      data.p2phone = value('p2phone');
    }
    return true;
  }

  function renderStep() {
    const current = steps[step];
    const progress = Math.round(((step + 1) / steps.length) * 100);
    const last = step === steps.length - 1;
    modal.innerHTML = `<div class="wizard-modal" role="dialog" aria-modal="true" aria-label="${editing ? 'Редактирование ученика' : 'Добавление ученика'}">
      <div class="wizard-top"><div class="wizard-brand">DOJO KAISAR · ${editing ? 'РЕДАКТИРОВАНИЕ' : 'НОВЫЙ УЧЕНИК'}</div><button type="button" class="close" aria-label="Закрыть">×</button></div>
      <div class="wizard-progress-head"><span>Шаг ${step + 1} из ${steps.length}</span><span>${progress}%</span></div>
      <div class="wizard-progress"><span style="width:${progress}%"></span></div>
      <h2>${current.title}</h2><p class="wizard-description">${current.description}</p>
      <div class="wizard-content">${fields()}</div>
      <div class="wizard-actions">
        <button type="button" class="secondary wizard-back" ${step === 0 ? 'disabled' : ''}>Назад</button>
        <button type="button" class="wizard-skip">${last ? 'Пропустить и сохранить' : 'Пропустить'}</button>
        <button type="button" class="primary wizard-next">${last ? (editing ? 'Сохранить изменения' : 'Сохранить ученика') : 'Далее'}</button>
      </div>
    </div>`;

    modal.querySelector('.close').onclick = () => modal.remove();
    modal.querySelector('.wizard-back').onclick = () => {
      if (step > 0) { captureDraft(); step--; renderStep(); }
    };
    modal.querySelector('.wizard-next').onclick = () => {
      if (!readStep()) return;
      if (last) saveStudent();
      else { step++; renderStep(); }
    };
    modal.querySelector('.wizard-skip').onclick = () => {
      if (last) saveStudent();
      else { step++; renderStep(); }
    };

    const firstInput = modal.querySelector('input:not([type=radio]),select');
    firstInput?.focus({ preventScroll: true });

    if (step === 1) {
      const day = modal.querySelector('[name="day"]');
      const month = modal.querySelector('[name="month"]');
      const year = modal.querySelector('[name="year"]');
      day?.addEventListener('input', () => {
        day.value = day.value.replace(/\D/g, '').slice(0, 2);
        if (day.value.length === 2) month?.focus();
      });
      month?.addEventListener('input', () => {
        month.value = month.value.replace(/\D/g, '').slice(0, 2);
        if (month.value.length === 2) year?.focus();
      });
      year?.addEventListener('input', () => {
        year.value = year.value.replace(/\D/g, '').slice(0, 4);
      });
    }

    modal.querySelectorAll('input').forEach(input => input.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        if (step === 1 && input.name === 'day' && input.value) { modal.querySelector('[name="month"]')?.focus(); return; }
        if (step === 1 && input.name === 'month' && input.value) { modal.querySelector('[name="year"]')?.focus(); return; }
        modal.querySelector('.wizard-next').click();
      }
    }));
  }

  function saveStudent() {
    data.id = student?.id || makeId();
    data.status = VALID_STATUSES.includes(data.status) ? data.status : 'active';
    data.active = data.status === 'active';
    const previousStudents = students;
    if (editing) students = students.map(item => item.id === student.id ? { ...item, ...data } : item);
    else students.unshift(data);
    if (save()) { modal.remove(); view = 'students'; render(); }
    else students = previousStudents;
  }

  document.body.append(modal);
  renderStep();
}


function utf8ToBase64(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

async function backup() {
  const button = document.querySelector('#backup');
  if (button?.disabled) return;
  if (button) button.disabled = true;

  const now = new Date();
  const time = now.toTimeString().slice(0, 8).replace(/:/g, '-');
  const fileName = `dojo-kaisar-backup-${localDateISO()}-${time}.json`;
  const backupText = JSON.stringify({
    app: 'DOJO KAISAR',
    version: 5,
    exportedAt: now.toISOString(),
    students,
    applications
  }, null, 2);

  try {
    if (Capacitor.isNativePlatform()) {
      const result = await ApplicationStorage.saveBackup({
        fileName,
        mimeType: 'application/json',
        data: utf8ToBase64(backupText)
      });
      alert(`Резервная копия успешно сохранена.\nФайл: ${result?.fileName || fileName}`);
      return;
    }

    const blob = new Blob([backupText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.style.display = 'none';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    alert('Резервная копия подготовлена. Проверь папку загрузок браузера.');
  } catch (error) {
    alert(`Не удалось создать резервную копию: ${error?.message || 'ошибка сохранения'}`);
  } finally {
    if (button) button.disabled = false;
  }
}

async function restoreBackup(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (parsed?.app && parsed.app !== 'DOJO KAISAR') throw new Error('Этот файл не является резервной копией DOJO KAISAR.');
    const incoming = Array.isArray(parsed) ? parsed : parsed?.students;
    if (!Array.isArray(incoming)) throw new Error('В файле не найден список учеников. Выбери файл dojo-kaisar-backup.json.');
    const restored = normalizeStudents(incoming);
    const restoredApplications = Array.isArray(parsed?.applications)
      ? parsed.applications.filter(item => item && typeof item === 'object' && ['tournament', 'exam'].includes(item.type) && Array.isArray(item.entries))
      : applications;
    const confirmed = confirm(`В резервной копии найдено записей учеников: ${restored.length}.\nЗаявок: ${restoredApplications.length}.\nСейчас в приложении учеников: ${students.length}, заявок: ${applications.length}.\n\nЗаменить текущую базу, включая посещения, оплаты и заявки, данными из резервной копии?`);
    if (!confirmed) return;

    const previousStudents = students;
    const previousApplications = applications;
    students = restored;
    applications = restoredApplications;
    if (!save()) { students = previousStudents; applications = previousApplications; return; }
    if (!saveApplications()) { students = previousStudents; applications = previousApplications; save(); return; }
    applicationDraft = null;
    view = 'home';
    render();
    alert(`Восстановление завершено. Учеников: ${students.length}. Заявок: ${applications.length}.`);
  } catch (error) {
    alert(`Не удалось восстановить базу: ${error?.message || 'неизвестная ошибка'}`);
  } finally {
    event.target.value = '';
  }
}

render();
