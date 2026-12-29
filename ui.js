/* تصميم سكشن: الرئيسية الجديدة + شريط الموبايل + زرار الحضور العائم */
(function () {
  const n = v => Number(v).toLocaleString('ar-EG');
  const clock = t => {
    if (!t) return '';
    const [h, m] = t.split(':').map(Number);
    return `${n(h % 12 || 12)}:${m.toLocaleString('ar-EG', { minimumIntegerDigits: 2 })} ${h < 12 ? 'ص' : 'م'}`;
  };
  let nextLesson = null;

  VIEWS.dashboard = async () => {
    const today = todayISO(), now = new Date().toTimeString().slice(0, 5);
    const [lr, sr, gr, ar, er, scr] = await Promise.all([
      sb.from('lessons').select('*').gte('lesson_date', today).order('lesson_date').order('start_time').limit(30),
      sb.from('students').select('id, full_name, grade_level_id, group_id'),
      sb.from('student_groups').select('*'),
      sb.from('attendance').select('student_id, session_date, status').gte('session_date', addDays(today, -60)).order('session_date', { ascending: false }),
      sb.from('exams').select('*').lte('exam_date', today).order('exam_date', { ascending: false }).limit(1),
      sb.from('scores').select('student_id, score, exam_id, exams(max_score, exam_date)'),
    ]);
    const lessons = check(lr), students = check(sr), groups = check(gr), att = check(ar), exam = check(er)[0], scores = check(scr);
    const grade = id => GRADES.find(g => g.id === id)?.name || 'كل الصفوف';
    const group = l => groups.find(g => g.id === l.group_id);
    const count = l => students.filter(s => l.group_id ? s.group_id === l.group_id : !l.grade_level_id || s.grade_level_id === l.grade_level_id).length;
    const name = l => grade(group(l)?.grade_level_id ?? l.grade_level_id);
    const todays = lessons.filter(l => l.lesson_date === today);
    const ended = l => l.lesson_date === today && l.end_time && l.end_time.slice(0, 5) <= now;
    nextLesson = lessons.find(l => !ended(l)) || null;

    const follow = [];
    for (const s of students) {
      const a = att.filter(x => x.student_id === s.id);
      const month = a.filter(x => x.session_date.startsWith(today.slice(0, 7)));
      const rate = month.length ? Math.round(month.filter(x => x.status !== 'absent').length * 100 / month.length) : 100;
      const sc = scores.filter(x => x.student_id === s.id && x.exams)
        .sort((x, y) => y.exams.exam_date.localeCompare(x.exams.exam_date))
        .map(x => x.score * 100 / x.exams.max_score);
      if (a.length > 1 && a[0].status === 'absent' && a[1].status === 'absent') follow.push([s, 'غاب حصتين ورا بعض', 'غياب']);
      else if (sc.length > 1 && sc[1] - sc[0] >= 10) follow.push([s, `نزل ${n(Math.round(sc[1] - sc[0]))}٪ في الدرجات`, 'درجات']);
      else if (month.length > 2 && rate < 75) follow.push([s, `حضور ${n(rate)}٪ الشهر ده`, 'حضور']);
    }

    const go = (l, label, cls) => `<button type="button" class="${cls}" data-go="${esc(l.group_id || '')}" data-day="${esc(l.lesson_date)}">${label}</button>`;
    const absent = att.filter(x => x.session_date === today && x.status === 'absent').length;
    const examTotal = exam ? students.filter(s => s.grade_level_id === exam.grade_level_id).length : 0;
    const graded = exam ? scores.filter(x => x.exam_id === exam.id).length : 0;

    return `
    <header class="page-head"><h1>${new Date().getHours() < 12 ? 'صباح الخير' : 'مساء الخير'} يا أستاذ</h1>
      <span class="muted">${new Date().toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })}</span></header>
    ${nextLesson ? `<section class="hero"><small>الحصة الجاية${nextLesson.lesson_date === today ? '' : ' · ' + esc(nextLesson.lesson_date)}</small>
      <strong>${esc(name(nextLesson))} · ${clock(nextLesson.start_time)}</strong>
      <small>${n(count(nextLesson))} طالب${group(nextLesson) ? ' · ' + esc(group(nextLesson).name) : ''}</small>
      ${go(nextLesson, 'سجل حضور الحصة', '')}</section>`
      : '<section class="hero"><strong>مفيش حصص جاية</strong><button type="button" data-href="#/schedule">ضيف ميعاد</button></section>'}
    <div class="kpis"><div class="kpi">الطلبة<b>${n(students.length)}</b></div><div class="kpi">حصص النهاردة<b>${n(todays.length)}</b></div><div class="kpi bad">غايبين<b>${n(absent)}</b></div></div>
    <section class="card"><h2>حصص النهاردة</h2>${todays.map(l => `<div class="item"><span><b>${esc(name(l))}</b><small>${clock(l.start_time)} · ${n(count(l))} طالب</small></span>${go(l, 'حضور', 'go')}</div>`).join('') || '<p class="muted">مفيش حصص النهاردة</p>'}</section>
    <section class="card"><h2>محتاج متابعة</h2>${follow.slice(0, 5).map(([s, why, tagName]) => `<a class="item" href="#/reports/student/${s.id}"><span><b>${esc(s.full_name)}</b><small>${why}</small></span><span class="pill">${tagName}</span></a>`).join('') || '<p class="muted">مفيش حد محتاج متابعة</p>'}</section>
    ${exam ? `<section class="card"><h2>آخر امتحان</h2><a class="item" href="#/scores/${exam.id}"><span><b>${esc(exam.title)}</b><small>${esc(grade(exam.grade_level_id))} · ${n(graded)} مصححين من ${n(examTotal)}</small></span><span class="pill ok">ادخل الدرجات</span></a></section>` : ''}`;
  };

  function open(groupId, day) {
    if (!groupId) { attState.date = day; location.hash = '#/attendance'; return; }
    window.openClass(groupId, day);
  }

  const items = [['dashboard', 'الرئيسية', '⌂'], ['attendance', 'الحضور', '✓'], ['students', 'الطلبة', '👥'], ['scores', 'الدرجات', '★']];
  $('.sb-title').textContent = 'سكشن';
  $('.sb-title').insertAdjacentHTML('afterend', '<span class="sb-sub"></span>');
  document.title = 'سكشن';
  $('#shell').insertAdjacentHTML('beforeend', '<nav class="bottom"></nav><button type="button" class="fab" aria-label="سجل حضور">✓ سجل حضور</button>');

  function chrome() {
    const page = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] || 'dashboard';
    const teacher = me?.role === 'teacher';
    $('.bottom').hidden = $('.fab').hidden = !teacher;
    $('.fab').style.display = teacher && page !== 'class' ? '' : 'none';
    $('.sb-sub').textContent = me?.full_name ? 'أ. ' + me.full_name.split('@')[0] : '';
    $('.bottom').innerHTML = items.map(([k, label, icon]) => `<a href="#/${k}" class="${k === page ? 'active' : ''}"><span>${icon}</span>${label}</a>`).join('');
  }
  window.addEventListener('hashchange', chrome);
  new MutationObserver(chrome).observe($('#nav'), { childList: true });

  document.addEventListener('click', e => {
    const g = e.target.closest('[data-go]');
    if (g) return open(g.dataset.go, g.dataset.day);
    const h = e.target.closest('[data-href]');
    if (h) location.hash = h.dataset.href;
    if (e.target.closest('.fab')) open(nextLesson?.group_id, nextLesson?.lesson_date || todayISO());
  });

  if (me) route();
})();
