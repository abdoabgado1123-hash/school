const SUPABASE_URL = 'https://zgrfzljuqfffhaiicbqh.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpncmZ6bGp1cWZmZmhhaWljYnFoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg1NTgzNTQsImV4cCI6MjExNDEzNDM1NH0.1kzmEM1PPA_7UGJiFVAyIr55gvTCdqZrn9Mbe6h5Jw0';

const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = (s, r = document) => r.querySelector(s);
let me = null;
let GRADES = [];

const NAV = [
  ['dashboard', 'الرئيسية', '🏠'],
  ['grades', 'الصفوف', '🏫'],
  ['students', 'الطلبة', '👥'],
  ['attendance', 'الحضور', '✅'],
  ['exams', 'الامتحانات', '📝'],
  ['scores', 'الدرجات', '🎯'],
  ['schedule', 'مواعيدي', '📅'],
  ['messages', 'رسائل أولياء الأمور', '💬'],
  ['reports', 'التقارير', '📊'],
  ['settings', 'الإعدادات', '⚙️'],
];
const STATUS = { present: 'حاضر', absent: 'غائب', late: 'متأخر' };
const MSG_TYPE = { score: 'درجة', absence: 'غياب', custom: 'رسالة' };
const attState = { grade: null, date: null };

/* ---------- helpers ---------- */
function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2800);
}
function fail(err) { toast(err?.message || 'حصلت مشكلة، حاول تاني'); }
function ymd(d) {
  const z = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
function todayISO() { return ymd(new Date()); }
function addDays(iso, n) { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return ymd(d); }
function letter(p) {
  if (p == null || p === '') return '—';
  p = Number(p);
  return p >= 90 ? 'ممتاز' : p >= 75 ? 'جيد جداً' : p >= 65 ? 'جيد' : p >= 50 ? 'مقبول' : 'ضعيف';
}
function pct(v) { return v == null || v === '' ? '—' : Number(v).toFixed(1) + '%'; }
function egPhone(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = '20' + d.slice(1);
  return d;
}
function waUrl(phone, text) { return `https://wa.me/${egPhone(phone)}?text=${encodeURIComponent(text)}`; }
function waButton(studentId, phone, type, body, label = 'واتساب') {
  if (!phone) return '<button class="wa" type="button" disabled>لا يوجد رقم</button>';
  return `<button class="wa small" type="button" data-act="wa" data-url="${esc(waUrl(phone, body))}" data-sid="${esc(studentId)}" data-type="${type}" data-body="${esc(body)}">${label}</button>`;
}
function gradeOptions(selected, withAll = false) {
  const all = withAll ? '<option value="">كل الصفوف</option>' : '';
  return all + GRADES.map(g => `<option value="${g.id}" ${String(g.id) === String(selected) ? 'selected' : ''}>${esc(g.name)}</option>`).join('');
}
function table(headers, rows) {
  if (!rows.length) return '<p class="muted">مفيش بيانات لسه</p>';
  return `<div class="table-wrap"><table><thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function attMap(rows) { return Object.fromEntries((rows || []).map(r => [r.student_id, r])); }
function check(res) { if (res.error) throw res.error; return res.data; }

async function loadGrades() {
  GRADES = check(await sb.from('grade_levels').select('*').order('sort_order'));
}

/* ---------- auth ---------- */
async function boot() {
  const { data } = await sb.auth.getSession();
  if (data.session) await enter(data.session.user.id);
  else showAuth();
  sb.auth.onAuthStateChange(evt => {
    if (evt === 'SIGNED_OUT') { me = null; showAuth(); }
  });
}
function showAuth() {
  $('#shell').classList.add('hidden');
  $('#auth').classList.remove('hidden');
}
async function enter(uid) {
  const { data, error } = await sb.from('profiles').select('*').eq('id', uid).maybeSingle();
  if (error || !data) {
    toast('الحساب ده لسه متربطش بملف، كلم المدرس');
    await sb.auth.signOut();
    return showAuth();
  }
  me = data;
  $('#auth').classList.add('hidden');
  $('#shell').classList.remove('hidden');
  $('#who').textContent = data.role === 'teacher' ? 'Teacher' : 'Student';
  $('#avatar').textContent = (data.full_name || '?').trim().charAt(0).toUpperCase();
  if (!location.hash) location.hash = '#/dashboard';
  route();
}

/* ---------- router ---------- */
const VIEWS = {};
let renderSeq = 0;

async function route() {
  if (!me) return;
  const seq = ++renderSeq;
  const [path, qs] = location.hash.replace(/^#\/?/, '').split('?');
  const [page = 'dashboard', ...rest] = (path || '').split('/');
  const args = rest.map(decodeURIComponent);
  const q = new URLSearchParams(qs || '');

  document.body.classList.remove('nav-open');
  const cur = NAV.find(n => n[0] === page);
  const nm = (me.full_name || '').split('@')[0] || 'مستخدم';
  const hr = new Date().getHours();
  $('#greet').textContent = hr < 12 ? 'صباح الخير' : hr < 18 ? 'مساء النور' : 'مساء الخير';
  $('#tbName').textContent = nm;
  $('#tbAvatar').textContent = nm.charAt(0).toUpperCase();
  $('#nav').innerHTML = me.role === 'teacher'
    ? NAV.map(([k, label, icon]) => `<a href="#/${k}" class="${k === page ? 'active' : ''}"><span class="ico">${icon}</span><span>${label}</span></a>`).join('')
    : '';

  if (me.role !== 'teacher') {
    $('#main').innerHTML = `<div class="card"><h2>أهلاً ${esc(me.full_name)}</h2>
      <p class="muted">بوابة الطالب وولي الأمر هتتفتح قريباً. لحد ما تتفتح، المدرس هيبعتلك الدرجات والحضور على واتساب.</p></div>`;
    return;
  }

  $('#main').innerHTML = '<p class="muted">جاري التحميل...</p>';
  try {
    await loadGrades();
    await loadTemplates();
    const view = VIEWS[page] || VIEWS.dashboard;
    const html = await view(args, q);
    if (seq === renderSeq) $('#main').innerHTML = html;
  } catch (e) {
    if (seq === renderSeq) $('#main').innerHTML = `<div class="card">حصلت مشكلة: ${esc(e.message)}</div>`;
  }
}

/* ---------- views ---------- */
VIEWS.dashboard = async () => {
  const today = todayISO();
  const now = new Date().toTimeString().slice(0, 5);
  const [lessonsR, examsR, studentsR, groupsR, scoresR] = await Promise.all([
    sb.from('lessons').select('*, grade_levels(name)').gte('lesson_date', today).order('lesson_date').order('start_time').limit(30),
    sb.from('exams').select('*, grade_levels(name)').gte('exam_date', today).order('exam_date').limit(5),
    sb.from('students').select('id, full_name, grade_level_id, group_id').order('full_name'),
    sb.from('student_groups').select('*').order('name'),
    sb.from('scores').select('score, student_id, students(full_name, grade_levels(name)), exams(max_score)'),
  ]);
  const students = check(studentsR);
  const groups = check(groupsR);
  const exams = check(examsR);
  const allScores = check(scoresR);
  // الحصص اللي لسه ما خلصتش (لو مفيش وقت نهاية بنعتبرها لحد آخر ساعة البداية + ساعتين)
  const endOf = l => (l.end_time || `${String(Math.min(23, Number((l.start_time || '23').slice(0, 2)) + 2)).padStart(2, '0')}:${(l.start_time || '23:59').slice(3, 5)}`).slice(0, 5);
  const lessons = check(lessonsR).filter(l => l.lesson_date > today || endOf(l) > now);
  const first = lessons[0];
  const current = first ? lessons.filter(l => l.lesson_date === first.lesson_date && l.start_time === first.start_time) : [];
  const time = l => esc(l.start_time?.slice(0, 5) || '') + (l.end_time ? ' - ' + esc(l.end_time.slice(0, 5)) : '');
  const gradeName = id => GRADES.find(g => g.id === id)?.name || '';
  const groupName = id => groups.find(g => g.id === id)?.name;

  const groupBox = (title, list, open) => `<details class="group-box" ${open ? 'open' : ''}>
    <summary><b>${esc(title)}</b><span class="muted">${list.length} طالب</span></summary>
    ${list.length ? `<ol>${list.map(st => `<li>${esc(st.full_name)}</li>`).join('')}</ol>` : '<p class="muted">مفيش طلبة</p>'}
  </details>`;

  const lessonBox = l => {
    let boxes;
    if (l.group_id) {
      boxes = [groupBox(groupName(l.group_id) || 'فريق', students.filter(st => st.group_id === l.group_id), true)];
    } else {
      const inGrade = x => !l.grade_level_id || x.grade_level_id === l.grade_level_id;
      boxes = groups.filter(inGrade).map(g => groupBox(l.grade_level_id ? g.name : `${gradeName(g.grade_level_id)} - ${g.name}`,
        students.filter(st => st.group_id === g.id), false));
      const rest = students.filter(st => inGrade(st) && !st.group_id);
      if (rest.length) boxes.push(groupBox('بدون فريق', rest, false));
    }
    const live = l.lesson_date === today && (l.start_time || '').slice(0, 5) <= now;
    return `<p><b>${live ? '🟢 دلوقتي' : '⏰ الحصة الجاية'}</b> · ${l.lesson_date === today ? 'النهاردة' : esc(l.lesson_date)} · ${time(l)}<br>
      ${esc(l.title)} <span class="muted">${esc(l.grade_levels?.name || 'كل الصفوف')}</span></p>
      ${boxes.join('') || '<p class="muted">مفيش طلبة</p>'}`;
  };

  const agg = new Map();
  for (const r of allScores) {
    const a = agg.get(r.student_id) || { name: r.students?.full_name, grade: r.students?.grade_levels?.name, sum: 0, n: 0 };
    a.sum += (r.score / r.exams.max_score) * 100;
    a.n++;
    agg.set(r.student_id, a);
  }
  const low = [...agg.values()].map(a => ({ ...a, avg: a.sum / a.n })).sort((a, b) => a.avg - b.avg).slice(0, 5);

  return `
  <header class="page-head"><h1>الرئيسية</h1><span class="muted">${today}</span></header>
  <section class="card"><h2>طلبة الحصة</h2>
    ${current.length ? current.map(lessonBox).join('') : '<p class="muted">مفيش حصص جاية، <a href="#/schedule">ضيف ميعاد</a></p>'}
  </section>
  <div class="dash-grid">
    <section class="card"><h2>📅 مواعيدي</h2>
      ${lessons.slice(0, 6).map(l => `<div class="row"><b>${l.lesson_date === today ? 'النهاردة' : esc(l.lesson_date)}</b><span>${time(l)}</span>
        <span class="muted">${esc(groupName(l.group_id) || l.grade_levels?.name || 'كل الصفوف')}</span></div>`).join('') || '<p class="muted">مفيش مواعيد</p>'}
      <p><a href="#/schedule">كل المواعيد</a></p>
    </section>
    <section class="card"><h2>📝 الامتحانات الجاية</h2>
      ${exams.map(x => `<a class="row link" href="#/scores/${x.id}"><b>${esc(x.title)}</b><span class="muted">${esc(x.grade_levels?.name)} · ${esc(x.exam_date)}</span></a>`).join('') || '<p class="muted">مفيش امتحانات جاية</p>'}
      <p><a href="#/exams">كل الامتحانات</a></p>
    </section>
  </div>
  <details class="card"><summary><b>أقل 5 طلبة في الدرجات</b></summary>
    ${table(['الطالب', 'الصف', 'المتوسط'], low.map(a => [esc(a.name), esc(a.grade), pct(a.avg)]))}
  </details>`;
};

VIEWS.grades = async (args) => {
  if (args[0]) return gradeDetail(args[0]);
  const students = check(await sb.from('students').select('grade_level_id'));
  const counts = {};
  students.forEach(s => { counts[s.grade_level_id] = (counts[s.grade_level_id] || 0) + 1; });
  return `
  <header class="page-head"><h1>الصفوف</h1></header>
  <div class="grid">${GRADES.map(g => `
    <a class="card tile" href="#/grades/${g.id}"><h2>${esc(g.name)}</h2><span class="muted">${counts[g.id] || 0} طالب</span></a>`).join('')}
  </div>`;
};

async function gradeDetail(gid) {
  const grade = GRADES.find(g => String(g.id) === String(gid));
  const [students, att, groups] = await Promise.all([
    sb.from('students').select('*, grade_levels(name)').eq('grade_level_id', gid).order('full_name'),
    sb.from('attendance_summary').select('*'),
    sb.from('student_groups').select('*').eq('grade_level_id', gid).order('name'),
  ]);
  const list = check(students);
  const gl = check(groups);
  const counts = {};
  list.forEach(st => { if (st.group_id) counts[st.group_id] = (counts[st.group_id] || 0) + 1; });
  const options = (sel) => `<option value="">بدون فريق</option>` + gl.map(g =>
    `<option value="${esc(g.id)}" ${g.id === sel ? 'selected' : ''}>${esc(g.name)}</option>`).join('');
  return `
  <header class="page-head"><h1>${esc(grade?.name || 'الصف')}</h1><a href="#/grades" class="ghost small">كل الصفوف</a></header>
  <section class="card"><h2>الفرق</h2>
    <form data-form="group" data-grade="${esc(gid)}" class="filters">
      <label>اسم الفريق<input name="name" required placeholder="مثلاً: فريق أ"></label>
      <div class="actions"><button class="btn" type="submit">إضافة فريق</button></div>
    </form>
    ${gl.length ? gl.map(g => `<div class="row"><b>${esc(g.name)}</b><span class="muted">${counts[g.id] || 0} طالب</span>
      <button class="danger small" type="button" data-act="delGroup" data-id="${esc(g.id)}">حذف</button></div>`).join('')
      : '<p class="muted">مفيش فرق لسه، اعمل أول فريق فوق</p>'}
  </section>
  ${studentFormHtml(gid, options(''), studentsTable(list, attMap(check(att)), options))}`;
}

function studentFormHtml(gradeId, groupOpts, listHtml = '') {
  return `
  <section class="card"><h2>إضافة طالب / تعديل بيانات</h2>
    <form data-form="student" data-grade="${esc(gradeId)}" class="form-grid">
      <input type="hidden" name="rec">
      <label>اسم الطالب<input name="full_name" required></label>
      <label>موبايل الطالب<input name="phone" inputmode="tel"></label>
      <label>اسم ولي الأمر<input name="parent_name"></label>
      <label>موبايل ولي الأمر (واتساب)<input name="parent_phone" inputmode="tel" required></label>
      <label>الصف<select name="grade_level_id" required>${gradeOptions(gradeId)}</select></label>
      ${groupOpts ? `<label>الفريق<select name="group_id">${groupOpts}</select></label>` : ''}
      <div class="actions">
        <button class="btn" type="submit">حفظ الطالب</button>
        <button class="ghost" type="button" data-act="resetStudent">مسح</button>
      </div>
    </form>
    ${listHtml ? `<h2>طلبة الصف</h2>${listHtml}` : ''}
  </section>`;
}

function studentsTable(rows, att, groupOptions) {
  return table(['الطالب', groupOptions ? 'الفريق' : 'الصف', 'موبايل الطالب', 'ولي الأمر', 'نسبة الحضور', 'إجراءات'], rows.map(s => [
    esc(s.full_name),
    groupOptions
      ? `<select data-change="assignGroup" data-sid="${esc(s.id)}">${groupOptions(s.group_id)}</select>`
      : esc(s.grade_levels?.name),
    esc(s.phone || '—'),
    `${esc(s.parent_name || '')} ${esc(s.parent_phone)}`,
    pct(att[s.id]?.attendance_pct),
    `<div class="actions-inline">
      ${waButton(s.id, s.parent_phone, 'contact', fill('contact', {parent: parentOf(s), student: s.full_name}), 'واتساب')}
      <button class="wa small" type="button" data-act="summary" data-sid="${esc(s.id)}">ملخص واتساب</button>
      <button class="ghost small" type="button" data-act="editStudent" data-row="${esc(JSON.stringify(s))}">تعديل</button>
      <button class="danger small" type="button" data-act="delStudent" data-id="${esc(s.id)}">حذف</button>
    </div>`,
  ]));
}

VIEWS.students = async () => {
  const [students, att] = await Promise.all([
    sb.from('students').select('*, grade_levels(name)').order('full_name'),
    sb.from('attendance_summary').select('*'),
  ]);
  const rows = check(students);
  return `
  <header class="page-head"><h1>الطلبة</h1><span class="muted">${rows.length} طالب</span></header>
  ${studentFormHtml(GRADES[0]?.id)}
  <section class="card">${studentsTable(rows, attMap(check(att)))}</section>`;
};

VIEWS.attendance = async () => {
  const grade = attState.grade || GRADES[0]?.id;
  const date = attState.date || todayISO();
  const [students, existing, summary] = await Promise.all([
    sb.from('students').select('id, full_name, parent_phone, parent_name').eq('grade_level_id', grade).order('full_name'),
    sb.from('attendance').select('*').eq('session_date', date),
    sb.from('attendance_summary').select('*'),
  ]);
  const list = check(students);
  const ex = Object.fromEntries(check(existing).map(r => [r.student_id, r]));
  const sm = attMap(check(summary));

  const rows = list.map(s => {
    const e = ex[s.id];
    const absentMsg = fill('absence', { parent: parentOf(s), student: s.full_name, date });
    return `<tr>
      <td>${esc(s.full_name)}</td>
      <td><select name="st_${s.id}">
        <option value="">—</option>
        ${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${e?.status === k ? 'selected' : ''}>${v}</option>`).join('')}
      </select></td>
      <td><input type="time" name="in_${s.id}" value="${esc(e?.check_in?.slice(0, 5) || '')}"></td>
      <td><input type="time" name="out_${s.id}" value="${esc(e?.check_out?.slice(0, 5) || '')}"></td>
      <td><div class="actions-inline">
        <button class="btn small" type="button" data-act="checkIn" data-sid="${s.id}" data-date="${date}">دخول الآن</button>
        <button class="ghost small" type="button" data-act="checkOut" data-sid="${s.id}" data-date="${date}">انصراف الآن</button>
        ${e?.status === 'absent' ? waButton(s.id, s.parent_phone, 'absence', absentMsg, 'إبلاغ الغياب') : ''}
      </div></td>
    </tr>`;
  }).join('');

  return `
  <header class="page-head"><h1>الحضور</h1></header>
  <section class="card">
    <form data-change="attFilter" class="filters">
      <label>الصف<select name="grade">${gradeOptions(grade)}</select></label>
      <label>التاريخ<input type="date" name="date" value="${date}"></label>
    </form>
    <form data-form="attendance">
      <input type="hidden" name="date" value="${date}">
      ${list.length ? `<div class="table-wrap"><table>
        <thead><tr><th>الطالب</th><th>الحالة</th><th>دخول</th><th>خروج</th><th></th></tr></thead>
        <tbody>${rows}</tbody></table></div>
        <div class="actions"><button class="btn" type="submit">حفظ الحضور</button>
        <span class="muted">اسيب الحالة "—" لو الطالب مش في الحصة</span></div>`
        : '<p class="muted">مفيش طلبة في الصف ده</p>'}
    </form>
  </section>`;
};

VIEWS.exams = async () => {
  const exams = check(await sb.from('exams').select('*, grade_levels(name)').order('exam_date', { ascending: false }));
  return `
  <header class="page-head"><h1>الامتحانات</h1></header>
  <section class="card"><h2>امتحان جديد</h2>
    <form data-form="exam" class="form-grid">
      <label>اسم الامتحان<input name="title" required placeholder="مثلاً: امتحان شهر ديسمبر"></label>
      <label>الصف<select name="grade_level_id" required>${gradeOptions(GRADES[0]?.id)}</select></label>
      <label>الدرجة النهائية<input name="max_score" type="number" min="1" step="0.5" value="100" required></label>
      <label>التاريخ<input name="exam_date" type="date" value="${todayISO()}" required></label>
      <div class="actions"><button class="btn" type="submit">إضافة الامتحان</button></div>
    </form>
  </section>
  <section class="card">${table(['الامتحان', 'الصف', 'التاريخ', 'الدرجة النهائية', 'إجراءات'], exams.map(x => [
    esc(x.title), esc(x.grade_levels?.name), esc(x.exam_date), esc(x.max_score),
    `<div class="actions-inline"><a class="btn small" href="#/scores/${x.id}">الدرجات</a>
     <button class="danger small" type="button" data-act="delExam" data-id="${esc(x.id)}">حذف</button></div>`,
  ]))}</section>`;
};

VIEWS.scores = async (args) => {
  const examId = args[0];
  if (!examId) {
    const exams = check(await sb.from('exams').select('id, title, exam_date').order('exam_date', { ascending: false }));
    return `
    <header class="page-head"><h1>الدرجات</h1></header>
    <section class="card">${exams.length
      ? exams.map(x => `<a class="row link" href="#/scores/${x.id}"><b>${esc(x.title)}</b><span class="muted">${esc(x.exam_date)}</span></a>`).join('')
      : '<p class="muted">اعمل امتحان الأول من صفحة الامتحانات</p>'}
    </section>`;
  }

  const ex = check(await sb.from('exams').select('*, grade_levels(name)').eq('id', examId).single());
  const [students, results] = await Promise.all([
    sb.from('students').select('id, full_name, parent_phone, parent_name').eq('grade_level_id', ex.grade_level_id).order('full_name'),
    sb.from('exam_results').select('*').eq('exam_id', examId),
  ]);
  const rm = Object.fromEntries(check(results).map(r => [r.student_id, r]));

  const body = check(students).map(s => {
    const r = rm[s.id];
    const msg = r ? fill('score', {
      parent: parentOf(s), student: s.full_name, exam: ex.title,
      score: Number(r.score), max: Number(ex.max_score), percent: Number(r.percent).toFixed(1),
      grade: letter(r.percent), rank: r.rank_in_exam, total: r.total_in_exam,
    }) : '';
    return `<tr>
      <td>${esc(s.full_name)}</td>
      <td><input type="number" name="sc_${s.id}" min="0" max="${esc(ex.max_score)}" step="0.5" value="${r ? esc(r.score) : ''}" class="score-input"></td>
      <td>${r ? pct(r.percent) : '—'}</td>
      <td>${r ? letter(r.percent) : '—'}</td>
      <td>${r ? `${r.rank_in_exam} / ${r.total_in_exam}` : '—'}</td>
      <td></td>
    </tr>`;
  }).join('');

  return `
  <header class="page-head"><div>
    <h1>${esc(ex.title)}</h1>
    <span class="muted">${esc(ex.grade_levels?.name)} · ${esc(ex.exam_date)} · الدرجة النهائية ${esc(ex.max_score)}</span>
  </div><a href="#/scores" class="ghost small">كل الامتحانات</a></header>
  <section class="card">
    <form data-form="scores" data-exam="${esc(examId)}">
      ${body ? `<div class="table-wrap"><table>
        <thead><tr><th>الطالب</th><th>الدرجة</th><th>النسبة</th><th>التقدير</th><th>الترتيب</th><th></th></tr></thead>
        <tbody>${body}</tbody></table></div>
        <div class="actions"><button class="btn" type="submit">حفظ الدرجات</button>
        <span class="muted">بعد الحفظ هيظهر المجموع والتقدير والترتيب، وتقدر تبعت الدرجة لولي الأمر</span></div>`
        : '<p class="muted">مفيش طلبة في الصف ده</p>'}
    </form>
  </section>`;
};

VIEWS.schedule = async () => {
  const from = addDays(todayISO(), -7);
  const lessons = check(await sb.from('lessons').select('*, grade_levels(name)')
    .gte('lesson_date', from).order('lesson_date').order('start_time'));
  const groups = check(await sb.from('student_groups').select('*').order('name'));
  const gName = id => groups.find(g => g.id === id)?.name;
  return `
  <header class="page-head"><h1>مواعيدي</h1></header>
  <section class="card"><h2>حصة جديدة</h2>
    <form data-form="lesson" class="form-grid">
      <label>اسم الحصة<input name="title" value="حصة" required></label>
      <label>التاريخ<input name="lesson_date" type="date" value="${todayISO()}" required></label>
      <label>من<input name="start_time" type="time" required></label>
      <label>إلى<input name="end_time" type="time"></label>
      <label>الصف<select name="grade_level_id">${gradeOptions('', true)}</select></label>
      <label>الفريق<select name="group_id"><option value="">كل الفرق</option>${groups.map(g => `<option value="${esc(g.id)}">${esc((GRADES.find(x => x.id === g.grade_level_id)?.name || '') + ' - ' + g.name)}</option>`).join('')}</select></label>
      <label>ملاحظات<input name="notes"></label>
      <div class="actions"><button class="btn" type="submit">إضافة</button></div>
    </form>
  </section>
  <section class="card">${table(['التاريخ', 'الوقت', 'الحصة', 'الصف', 'ملاحظات', ''], lessons.map(l => [
    esc(l.lesson_date),
    esc(l.start_time?.slice(0, 5) || '') + (l.end_time ? ' - ' + esc(l.end_time.slice(0, 5)) : ''),
    esc(l.title),
    esc(l.grade_levels?.name || 'كل الصفوف') + (gName(l.group_id) ? ' - ' + esc(gName(l.group_id)) : ''),
    esc(l.notes || ''),
    `<button class="danger small" type="button" data-act="delLesson" data-id="${esc(l.id)}">حذف</button>`,
  ]))}</section>`;
};

VIEWS.messages = async () => {
  const [msgs, students] = await Promise.all([
    sb.from('parent_messages').select('*, students(full_name)').order('sent_at', { ascending: false }).limit(200),
    sb.from('students').select('id, full_name, parent_phone').order('full_name'),
  ]);
  const list = check(students);
  return `
  <header class="page-head"><h1>رسائل أولياء الأمور</h1></header>
  <section class="card"><h2>رسالة مخصصة</h2>
    <form data-form="customMsg" class="stack">
      <label>الطالب<select name="student" required>
        ${list.map(s => `<option value="${esc(s.id)}" data-phone="${esc(s.parent_phone)}">${esc(s.full_name)}</option>`).join('')}
      </select></label>
      <label>نص الرسالة<textarea name="body" required></textarea></label>
      <div class="actions"><button class="wa" type="submit">فتح واتساب وتسجيل الرسالة</button></div>
    </form>
  </section>
  <section class="card"><h2>السجل</h2>${table(['التاريخ', 'الطالب', 'النوع', 'نص الرسالة'], check(msgs).map(m => [
    esc(new Date(m.sent_at).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })),
    esc(m.students?.full_name),
    esc(MSG_TYPE[m.message_type] || m.message_type),
    esc(m.body),
  ]))}</section>`;
};

VIEWS.reports = async (args) => {
  if (args[0] === 'student' && args[1]) return studentReport(args[1]);
  if (args[0] === 'grade' && args[1]) return gradeReport(args[1]);
  const students = check(await sb.from('students').select('id, full_name').order('full_name'));
  return `
  <header class="page-head"><h1>التقارير</h1></header>
  <section class="card"><h2>تقرير صف</h2>
    <div class="stack">${GRADES.map(g => `<a class="row link" href="#/reports/grade/${g.id}"><b>${esc(g.name)}</b></a>`).join('')}</div>
  </section>
  <section class="card"><h2>تقرير طالب</h2>
    <div class="stack">${students.map(s => `<a class="row link" href="#/reports/student/${s.id}"><b>${esc(s.full_name)}</b></a>`).join('') || '<p class="muted">مفيش طلبة</p>'}</div>
  </section>`;
};

async function studentReport(id) {
  const [st, att, res, exams] = await Promise.all([
    sb.from('students').select('*, grade_levels(name)').eq('id', id).single(),
    sb.from('attendance_summary').select('*').eq('student_id', id).maybeSingle(),
    sb.from('exam_results').select('*').eq('student_id', id),
    sb.from('exams').select('id, title, exam_date, max_score'),
  ]);
  const s = check(st);
  const a = check(att);
  const em = Object.fromEntries(check(exams).map(x => [x.id, x]));
  const results = check(res).map(r => ({ ...r, exam: em[r.exam_id] })).sort((x, y) => (x.exam?.exam_date || '').localeCompare(y.exam?.exam_date || ''));
  const avg = results.length ? results.reduce((t, r) => t + Number(r.percent), 0) / results.length : null;

  return `
  <header class="page-head"><div>
    <h1>تقرير ${esc(s.full_name)}</h1>
    <span class="muted">${esc(s.grade_levels?.name)} · ولي الأمر: ${esc(s.parent_name || '')} ${esc(s.parent_phone)}</span>
  </div>
  <button class="btn no-print" type="button" data-act="print">طباعة</button></header>
  <div class="stats">
    <div class="stat"><span>نسبة الحضور</span><strong>${pct(a?.attendance_pct)}</strong></div>
    <div class="stat"><span>غياب / تأخير</span><strong>${a ? a.absent_count : 0} / ${a ? a.late_count : 0}</strong></div>
    <div class="stat"><span>متوسط الدرجات</span><strong>${pct(avg)}</strong><span>${letter(avg)}</span></div>
  </div>
  <section class="card"><h2>الدرجات</h2>${table(['الامتحان', 'التاريخ', 'الدرجة', 'النسبة', 'التقدير', 'الترتيب'], results.map(r => [
    esc(r.exam?.title), esc(r.exam?.exam_date), `${esc(Number(r.score))} / ${esc(Number(r.max_score))}`,
    pct(r.percent), letter(r.percent), `${r.rank_in_exam} / ${r.total_in_exam}`,
  ]))}</section>`;
}

async function gradeReport(gid) {
  const grade = GRADES.find(g => String(g.id) === String(gid));
  const [students, att, res] = await Promise.all([
    sb.from('students').select('id, full_name').eq('grade_level_id', gid),
    sb.from('attendance_summary').select('*'),
    sb.from('exam_results').select('student_id, percent').eq('grade_level_id', gid),
  ]);
  const sm = attMap(check(att));
  const sums = {};
  for (const r of check(res)) {
    const x = sums[r.student_id] || (sums[r.student_id] = { sum: 0, n: 0 });
    x.sum += Number(r.percent); x.n++;
  }
  const rows = check(students).map(s => {
    const x = sums[s.id];
    return { name: s.full_name, avg: x ? x.sum / x.n : null, att: sm[s.id]?.attendance_pct };
  }).sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1));

  return `
  <header class="page-head"><h1>تقرير ${esc(grade?.name || '')}</h1>
  <button class="btn no-print" type="button" data-act="print">طباعة</button></header>
  <section class="card">${table(['الترتيب', 'الطالب', 'متوسط الدرجات', 'التقدير', 'نسبة الحضور'], rows.map((r, i) => [
    i + 1, esc(r.name), pct(r.avg), letter(r.avg), pct(r.att),
  ]))}</section>`;
}

/* ---------- actions (buttons) ---------- */
const ACT = {
  toggleNav: () => document.body.classList.toggle(window.innerWidth > 800 ? 'nav-collapsed' : 'nav-open'),
  logout: () => sb.auth.signOut(),
  toggleAuth: () => document.querySelectorAll('.auth-form').forEach(f => f.classList.toggle('hidden')),
  print: () => window.print(),
  resetStudent: () => { const f = document.querySelector('form[data-form="student"]'); f.reset(); f.rec.value = ''; },
  editStudent(el) {
    const s = JSON.parse(el.dataset.row);
    const f = document.querySelector('form[data-form="student"]');
    f.rec.value = s.id;
    f.full_name.value = s.full_name;
    f.phone.value = s.phone || '';
    f.parent_name.value = s.parent_name || '';
    f.parent_phone.value = s.parent_phone;
    f.grade_level_id.value = s.grade_level_id;
    if (f.group_id) f.group_id.value = s.group_id || '';
    f.scrollIntoView({ behavior: 'smooth', block: 'start' });
    f.full_name.focus();
  },
  async delStudent(el) {
    if (!confirm('تحذف الطالب ده وكل درجاته وحضوره؟')) return;
    const { error } = await sb.from('students').delete().eq('id', el.dataset.id);
    if (error) return fail(error);
    toast('تم الحذف'); route();
  },
  async delExam(el) {
    if (!confirm('تحذف الامتحان ده وكل درجاته؟')) return;
    const { error } = await sb.from('exams').delete().eq('id', el.dataset.id);
    if (error) return fail(error);
    toast('تم الحذف'); route();
  },
  async delLesson(el) {
    if (!confirm('تحذف الحصة دي؟')) return;
    const { error } = await sb.from('lessons').delete().eq('id', el.dataset.id);
    if (error) return fail(error);
    toast('تم الحذف'); route();
  },
  async wa(el) {
    const { url, sid, type, body } = el.dataset;
    window.open(url, '_blank', 'noopener');
    const { error } = await sb.from('parent_messages').insert({ student_id: sid, message_type: type, body, sent_by: me.id });
    if (error) fail(error); else toast('اتفتح واتساب واتسجلت الرسالة');
  },
};

/* تسجيل الدخول والانصراف بالوقت الحالي */
async function stamp(el, field) {
  const { sid, date } = el.dataset;
  const now = new Date().toTimeString().slice(0, 5);
  const { data: ex, error: e1 } = await sb.from('attendance')
    .select('id, status, check_in').eq('student_id', sid).eq('session_date', date).maybeSingle();
  if (e1) return fail(e1);
  if (field === 'check_in' && ex?.check_in) return toast('الطالب سجّل دخول قبل كده في اليوم ده');
  if (ex) {
    const patch = { [field]: now };
    if (field === 'check_in' && ex.status === 'absent') patch.status = 'present';
    const { error } = await sb.from('attendance').update(patch).eq('id', ex.id);
    if (error) return fail(error);
  } else {
    const { error } = await sb.from('attendance').insert({ student_id: sid, session_date: date, status: 'present', [field]: now });
    if (error) return fail(error);
  }
  toast(field === 'check_in' ? `تم تسجيل الدخول ${now}` : `تم تسجيل الانصراف ${now}`);
  route();
}
ACT.checkIn = (el) => stamp(el, 'check_in');
ACT.checkOut = (el) => stamp(el, 'check_out');

// ملخص الطالب: يجمع الحضور والدرجات في رسالة واحدة لولي الأمر
ACT.summary = async (el) => {
  const sid = el.dataset.sid;
  const w = window.open('', '_blank'); // نفتح النافذة فوراً عشان المتصفح ما يمنعهاش
  try {
    const [st, att, res, exams] = await Promise.all([
      sb.from('students').select('id, full_name, parent_name, parent_phone').eq('id', sid).single(),
      sb.from('attendance_summary').select('*').eq('student_id', sid).maybeSingle(),
      sb.from('exam_results').select('*').eq('student_id', sid),
      sb.from('exams').select('id, title, exam_date, max_score'),
    ]);
    const stu = check(st);
    const a = check(att);
    const em = Object.fromEntries(check(exams).map(x => [x.id, x]));
    const results = check(res)
      .map(r => ({ ...r, exam: em[r.exam_id] }))
      .filter(r => r.exam)
      .sort((x, y) => (x.exam.exam_date || '').localeCompare(y.exam.exam_date || ''));
    const avg = results.length ? results.reduce((t, r) => t + Number(r.percent), 0) / results.length : null;
    const lines = results.length
      ? results.map(r => `- ${r.exam.title}: ${Number(r.score)} من ${Number(r.exam.max_score)} (${Number(r.percent).toFixed(1)}%) - ${letter(r.percent)}`).join('\n')
      : '- لسه مفيش درجات';
    const text = fill('summary', {
      parent: parentOf(stu), student: stu.full_name,
      attendance: a && a.attendance_pct != null ? Number(a.attendance_pct).toFixed(1) + '%' : '—',
      absent: a?.absent_count ?? 0, late: a?.late_count ?? 0,
      exams: lines, average: avg == null ? '—' : avg.toFixed(1) + '%',
    });
    const url = waUrl(stu.parent_phone, text);
    if (w) w.location.href = url; else window.open(url, '_blank', 'noopener');
    const { error } = await sb.from('parent_messages').insert({ student_id: sid, message_type: 'custom', body: text, sent_by: me.id });
    if (error) fail(error); else toast('اتجهزت الرسالة واتسجلت');
  } catch (e) {
    if (w) w.close();
    fail(e);
  }
};

/* ---------- forms ---------- */
const FORM = {
  async login(f) {
    const v = new FormData(f);
    const { data, error } = await sb.auth.signInWithPassword({ email: v.get('email').trim(), password: v.get('password') });
    if (error) return fail(error);
    await enter(data.user.id);
  },
  async signup(f) {
    const v = new FormData(f);
    const { data, error } = await sb.auth.signUp({
      email: v.get('email').trim(), password: v.get('password'),
      options: { data: { full_name: v.get('full_name').trim() } },
    });
    if (error) return fail(error);
    if (!data.session) return toast('اتبعتلك رسالة تأكيد على الإيميل، أكدها وبعدين ادخل');
    await enter(data.user.id);
  },
  async student(f) {
    const v = new FormData(f);
    const row = {
      full_name: v.get('full_name').trim(),
      phone: v.get('phone').trim() || null,
      parent_name: v.get('parent_name').trim() || null,
      parent_phone: v.get('parent_phone').trim(),
      grade_level_id: Number(v.get('grade_level_id')),
    };
    // الفريق تبع الصف: لو الطالب اتنقل لصف تاني يطلع من الفريق
    if (v.has('group_id')) row.group_id = String(row.grade_level_id) === f.dataset.grade ? v.get('group_id') || null : null;
    const id = v.get('rec');
    const res = id
      ? await sb.from('students').update(row).eq('id', id)
      : await sb.from('students').insert(row);
    if (res.error) return fail(res.error);
    toast('اتحفظ الطالب');
    route();
  },
  async exam(f) {
    const v = new FormData(f);
    const { error } = await sb.from('exams').insert({
      title: v.get('title').trim(),
      grade_level_id: Number(v.get('grade_level_id')),
      max_score: Number(v.get('max_score')),
      exam_date: v.get('exam_date'),
    });
    if (error) return fail(error);
    toast('اتضاف الامتحان'); route();
  },
  async lesson(f) {
    const v = new FormData(f);
    // لو اختار فريق، الصف بيتحدد منه
    const gid = v.get('group_id');
    const group = gid ? check(await sb.from('student_groups').select('grade_level_id').eq('id', gid).single()) : null;
    const { error } = await sb.from('lessons').insert({
      ...(group ? { group_id: gid } : {}),
      title: v.get('title').trim() || 'حصة',
      lesson_date: v.get('lesson_date'),
      start_time: v.get('start_time') || null,
      end_time: v.get('end_time') || null,
      grade_level_id: group ? group.grade_level_id : v.get('grade_level_id') ? Number(v.get('grade_level_id')) : null,
      notes: v.get('notes').trim() || null,
    });
    if (error) return fail(error);
    toast('اتضافت الحصة'); route();
  },
  async attendance(f) {
    const fd = new FormData(f);
    const date = fd.get('date');
    const ids = [...f.querySelectorAll('select[name^="st_"]')].map(s => s.name.slice(3));
    if (!ids.length) return;
    const existing = check(await sb.from('attendance').select('id, student_id').eq('session_date', date).in('student_id', ids).then(r => r));
    const exMap = Object.fromEntries(existing.map(r => [r.student_id, r.id]));
    const ups = [], dels = [];
    for (const id of ids) {
      const status = fd.get('st_' + id);
      if (status) ups.push({
        student_id: id, session_date: date, status,
        check_in: fd.get('in_' + id) || null,
        check_out: fd.get('out_' + id) || null,
      });
      else if (exMap[id]) dels.push(exMap[id]);
    }
    if (ups.length) {
      const { error } = await sb.from('attendance').upsert(ups, { onConflict: 'student_id,session_date' });
      if (error) return fail(error);
    }
    if (dels.length) {
      const { error } = await sb.from('attendance').delete().in('id', dels);
      if (error) return fail(error);
    }
    toast('اتحفظ الحضور'); route();
  },
  async scores(f) {
    const examId = f.dataset.exam;
    const ex = check(await sb.from('exams').select('max_score').eq('id', examId).single());
    const fd = new FormData(f);
    const ups = [], clear = [], bad = [];
    for (const inp of f.querySelectorAll('input[name^="sc_"]')) {
      const sid = inp.name.slice(3);
      const raw = fd.get(inp.name);
      if (raw === '' || raw == null) { clear.push(sid); continue; }
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0 || n > Number(ex.max_score)) { bad.push(inp.closest('tr').cells[0].textContent); continue; }
      ups.push({ exam_id: examId, student_id: sid, score: n });
    }
    if (bad.length) return toast('درجات غلط عند: ' + bad.join('، '));
    if (ups.length) {
      const { error } = await sb.from('scores').upsert(ups, { onConflict: 'exam_id,student_id' });
      if (error) return fail(error);
    }
    if (clear.length) {
      const { error } = await sb.from('scores').delete().eq('exam_id', examId).in('student_id', clear);
      if (error) return fail(error);
    }
    toast('اتحفظت الدرجات'); route();
  },
  async customMsg(f) {
    const opt = f.student.selectedOptions[0];
    const body = f.body.value.trim();
    // window.open لازم يتنادى فوراً جوه حدث الإرسال عشان المتصفح ميمنعوش
    window.open(waUrl(opt.dataset.phone, body), '_blank', 'noopener');
    const { error } = await sb.from('parent_messages').insert({
      student_id: opt.value, message_type: 'custom', body, sent_by: me.id,
    });
    if (error) return fail(error);
    toast('اتسجلت الرسالة'); route();
  },
};

/* ---------- CHANGE ---------- */
const CHANGE = {
  attFilter(f) {
    attState.grade = f.grade.value;
    attState.date = f.date.value;
    route();
  },
};


/* ---------- قوالب رسائل واتساب ---------- */
const DEFAULTS = {
  contact: 'السلام عليكم {parent}، ولي أمر الطالب {student}. مع تحياتي.',
  absence: 'السلام عليكم {parent}، نحيطكم علماً بأن {student} كان غايب عن الحصة بتاريخ {date}. مع تحياتي.',
  score: 'السلام عليكم {parent}، درجة {student} في امتحان "{exam}" هي {score} من {max} ({percent}%) - التقدير: {grade}. ترتيبه في الفصل: {rank} من {total}. مع تحياتي.',
};
let TEMPLATES = {};
async function loadTemplates() {
  const rows = check(await sb.from('message_templates').select('key, body'));
  TEMPLATES = Object.fromEntries(rows.map(r => [r.key, r.body]));
}
function fill(key, vars) {
  const body = TEMPLATES[key] || DEFAULTS[key];
  return body.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? '') + '');
}
function parentOf(s) { return s.parent_name ? 'أ/ ' + s.parent_name : 'ولي الأمر'; }

const WA_SECTIONS = [
  { key: 'contact', title: 'زرار واتساب في صفحة الطلبة', where: 'جنب كل طالب في صفحة "الطلبة" وصفحة "الصفوف" (زرار "واتساب").',
    vars: '{parent} ولي الأمر، {student} اسم الطالب' },
  { key: 'absence', title: 'زرار إبلاغ الغياب في صفحة الحضور', where: 'جنب الطالب اللي حالته "غائب" في صفحة "الحضور" (زرار "إبلاغ الغياب").',
    vars: '{parent} ولي الأمر، {student} اسم الطالب، {date} تاريخ الحصة' },
  { key: 'score', title: 'زرار إرسال الدرجة في صفحة الدرجات', where: 'جنب كل طالب بعد ما تحفظ درجته في صفحة "الدرجات" (زرار "إرسال الدرجة").',
    vars: '{parent} ولي الأمر، {student} اسم الطالب، {exam} اسم الامتحان، {score} الدرجة، {max} الدرجة النهائية، {percent} النسبة، {grade} التقدير، {rank} الترتيب، {total} عدد الطلبة' },
];

DEFAULTS.summary = 'السلام عليكم {parent}، ده ملخص مستوى {student}:\nنسبة الحضور: {attendance}\nغياب: {absent} | تأخير: {late}\nالدرجات:\n{exams}\nالمتوسط: {average}\nمع تحياتي.';
WA_SECTIONS.push({ key: 'summary', title: 'زرار ملخص الطالب في صفحة الطلبة', where: 'جنب كل طالب في صفحة "الطلبة" (زرار "ملخص واتساب"): بيجمع نسبة الحضور والدرجات في رسالة واحدة.',
  vars: '{parent} ولي الأمر، {student} اسم الطالب، {attendance} نسبة الحضور، {absent} عدد الغياب، {late} عدد التأخير، {exams} قايمة الامتحانات والدرجات، {average} المتوسط' });

VIEWS.settings = async (args) => {
  if (args[0] === 'whatsapp') {
    return `
    <header class="page-head"><h1>رسائل واتساب</h1><a href="#/settings" class="ghost small">رجوع</a></header>
    <p class="muted">عدّل نص الرسالة زي ما تحب، واحفظ. المتغيرات اللي بين {} بتتملى تلقائي بالبيانات.</p>
    ${WA_SECTIONS.map(w => `
    <form data-form="template" data-key="${w.key}" class="card stack tpl-card">
      <h2>${esc(w.title)}</h2>
      <p class="muted">${esc(w.where)}</p>
      <label>نص الرسالة<textarea name="body" rows="3">${esc(TEMPLATES[w.key] || DEFAULTS[w.key])}</textarea></label>
      <p class="muted">المتغيرات: ${esc(w.vars)}</p>
      <div class="actions">
        <button class="btn" type="submit">حفظ</button>
        <button class="ghost" type="button" data-act="resetTpl" data-key="${w.key}">رجّع الأصلي</button>
      </div>
    </form>`).join('')}`;
  }
  return `
  <header class="page-head"><h1>الإعدادات</h1></header>
  <section class="card">
    <a class="row link" href="#/settings/whatsapp"><span class="ico">💬</span><div><b>WhatsApp</b><br><span class="muted">تعديل نص رسائل الواتساب وأماكن الزراير</span></div></a>
  </section>`;
};

ACT.resetTpl = (el) => { el.closest('form').body.value = DEFAULTS[el.dataset.key]; };
FORM.template = async (f) => {
  const key = f.dataset.key;
  const body = f.body.value.trim();
  if (!body) return toast('اكتب نص الرسالة الأول');
  const { error } = await sb.from('message_templates').upsert(
    { key, body, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (error) return fail(error);
  TEMPLATES[key] = body;
  toast('اتحفظ نص الرسالة');
};

ACT.delGroup = async (el) => {
  if (!confirm('تحذف الفريق ده؟ الطلبة اللي فيه هيفضلوا بدون فريق')) return;
  const { error } = await sb.from('student_groups').delete().eq('id', el.dataset.id);
  if (error) return fail(error);
  toast('اتحذف الفريق'); route();
};
FORM.group = async (f) => {
  const name = new FormData(f).get('name').trim();
  if (!name) return;
  const { error } = await sb.from('student_groups').insert({ name, grade_level_id: Number(f.dataset.grade) });
  if (error) return fail(error.code === '23505' ? { message: 'في فريق بنفس الاسم في الصف ده' } : error);
  toast('اتضاف الفريق'); route();
};
CHANGE.assignGroup = async (el) => {
  const { error } = await sb.from('students').update({ group_id: el.value || null }).eq('id', el.dataset.sid);
  if (error) return fail(error);
  toast('اتحدّث فريق الطالب'); route();
};

/* ---------- wiring ---------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el && ACT[el.dataset.act]) ACT[el.dataset.act](el, e);
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  const name = f.dataset.form;
  if (!FORM[name]) return;
  const btn = f.querySelector('button[type="submit"]');
  if (btn) btn.disabled = true;
  try { await FORM[name](f); }
  catch (err) { fail(err); }
  finally { if (btn) btn.disabled = false; }
});
document.addEventListener('change', e => {
  const f = e.target.closest('[data-change]');
  if (f && CHANGE[f.dataset.change]) CHANGE[f.dataset.change](f);
});
// سحب من حافة الشاشة اليمين لليسار يفتح القايمة، وسحب لليمين يقفلها (موبايل بس)
let touchStart = null;
document.addEventListener('touchstart', e => {
  const t = e.touches[0];
  touchStart = { x: t.clientX, y: t.clientY };
}, { passive: true });
document.addEventListener('touchend', e => {
  if (!touchStart || window.innerWidth > 800) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - touchStart.x;
  const dy = Math.abs(t.clientY - touchStart.y);
  const open = document.body.classList.contains('nav-open');
  if (!open && touchStart.x > window.innerWidth - 28 && dx < -60 && dy < 80) document.body.classList.add('nav-open');
  if (open && dx > 60 && dy < 80) document.body.classList.remove('nav-open');
  touchStart = null;
}, { passive: true });
window.addEventListener('hashchange', route);

boot();
