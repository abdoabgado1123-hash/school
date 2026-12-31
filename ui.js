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
      sb.from('lessons').select('*').eq('cancelled', false).gte('lesson_date', today).order('lesson_date').order('start_time').limit(30),
      sb.from('students').select('id, full_name, grade_level_id, group_id'),
      sb.from('student_groups').select('*'),
      fetchAll(() => sb.from('attendance').select('student_id, session_date, status').gte('session_date', addDays(today, -60)).order('session_date', { ascending: false }).order('student_id')),
      sb.from('exams').select('*').lte('exam_date', today).order('exam_date', { ascending: false }).limit(1),
      fetchAll(() => sb.from('scores').select('student_id, score, exam_id, exams(max_score, exam_date)').order('exam_id').order('student_id')),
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

  const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const items = [
    ['dashboard', 'الرئيسية', svg('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>')],
    ['attendance', 'الحضور', svg('<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>')],
    ['schedule', 'مواعيدي', svg('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>')],
    ['students', 'الطلبة', svg('<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6M16 4a4 4 0 010 8M18 15c3 .5 4 3 4 6"/>')],
    ['scores', 'الدرجات', svg('<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>')],
  ];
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
    const bar = $('.bottom');
    if (!bar.firstChild) bar.innerHTML = '<i class="notch"><svg viewBox="0 0 100 40" preserveAspectRatio="none"><path d="M0 0C20 0 18 38 50 38S80 0 100 0Z"/></svg><b></b></i>'
      + items.map(([k, label, icon]) => `<a href="#/${k}"><span>${icon}</span>${label}</a>`).join('');
    const i = items.findIndex(x => x[0] === (page === 'class' ? 'attendance' : page));
    bar.classList.toggle('none', i < 0);
    if (i >= 0 && bar.dataset.i !== String(i)) { bar.dataset.i = i; place(i); }
    else if (i >= 0) bar.style.setProperty('--i', i);
    bar.querySelectorAll('a').forEach((a, n) => a.classList.toggle('active', n === i));
    document.body.dataset.page = page;
  }
  // يحط الدايرة على العنصر i ويشغّل الحركة
  function place(i) {
    const bar = $('.bottom'), ball = bar.querySelector('.notch b');
    bar.style.setProperty('--i', i);
    ball.innerHTML = items[i][2];
    ball.classList.remove('pop'); void ball.offsetWidth; ball.classList.add('pop');
  }
  // اسحب صباعك على الشريط والدايرة تمشي معاه، وسيبه يفتح الصفحة
  const bar = $('.bottom');
  let drag = null;
  const under = e => {
    const links = [...bar.querySelectorAll('a')];
    let best = 0, dist = Infinity;
    links.forEach((a, n) => { const r = a.getBoundingClientRect(), d = Math.abs(e.clientX - (r.left + r.width / 2)); if (d < dist) { dist = d; best = n; } });
    return best;
  };
  bar.addEventListener('pointerdown', e => { drag = { x: e.clientX, i: under(e), moved: false }; });
  bar.addEventListener('pointermove', e => {
    if (!drag) return;
    if (!drag.moved && Math.abs(e.clientX - drag.x) < 10) return;
    if (!drag.moved) { drag.moved = true; bar.setPointerCapture(e.pointerId); bar.classList.add('drag'); bar.classList.remove('none'); }
    const i = under(e);
    if (i !== drag.i) { drag.i = i; place(i); navigator.vibrate?.(8); }
  });
  const end = e => {
    if (!drag) return;
    const { moved, i } = drag; drag = null;
    bar.classList.remove('drag');
    if (moved && e.type === 'pointerup') { place(i); bar.dataset.i = i; location.hash = '#/' + items[i][0]; }
    else if (moved) { delete bar.dataset.i; chrome(); }
  };
  bar.addEventListener('dragstart', e => e.preventDefault());
  bar.addEventListener('pointerup', end);
  bar.addEventListener('pointercancel', end);
  bar.addEventListener('click', e => { if (e.target.closest('a')) navigator.vibrate?.(12); });

  window.addEventListener('hashchange', chrome);
  new MutationObserver(chrome).observe($('#nav'), { childList: true });

  document.addEventListener('click', e => {
    const g = e.target.closest('[data-go]');
    if (g) return open(g.dataset.go, g.dataset.day);
    const h = e.target.closest('[data-href]');
    if (h) location.hash = h.dataset.href;
    if (e.target.closest('.fab')) open(nextLesson?.group_id, nextLesson?.lesson_date || todayISO());
  });

  // فورم الطالب: مستخبي، ويفتح في نافذة صغيرة
  function studentSheet() {
    const form = $('#main form[data-form="student"]');
    if (!form || form.closest('.sheet')) return;
    const card = form.closest('.card');
    const sheet = document.createElement('div');
    sheet.className = 'sheet';
    sheet.hidden = true;
    sheet.innerHTML = '<div class="sheet-box"><div class="sheet-head"><h2></h2><button type="button" class="sheet-x" aria-label="إغلاق">✕</button></div></div>';
    const title = card.querySelector('h2');
    sheet.querySelector('h2').textContent = 'بيانات الطالب';
    title.remove();
    sheet.firstChild.appendChild(form);
    card.insertAdjacentHTML('beforebegin', '<button type="button" class="btn add-student">＋ إضافة طالب</button>');
    card.after(sheet);
    if (!card.children.length) card.remove();
    sheet.addEventListener('click', e => { if (e.target === sheet || e.target.closest('.sheet-x')) sheet.hidden = true; });
  }
  new MutationObserver(studentSheet).observe($('#main'), { childList: true, subtree: true });
  document.addEventListener('click', e => {
    if (!e.target.closest('.add-student')) return;
    ACT.resetStudent();
    $('.sheet').hidden = false;
  });
  const fillStudent = ACT.editStudent;
  ACT.editStudent = (el, e) => { $('.sheet').hidden = false; fillStudent(el, e); };
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('.sheet')) $('.sheet').hidden = true; });

  if (me) route();
})();

/* الجداول على الموبايل: كل صف كارت، وكل خانة فوقها اسم العمود */
(function () {
  function label() {
    document.querySelectorAll('#main table').forEach(t => {
      const heads = [...t.querySelectorAll('thead th')].map(h => h.textContent.trim());
      if (!heads.length) return;
      t.classList.add('cards');
      t.querySelectorAll('tbody tr').forEach(r => [...r.children].forEach((c, i) => { if (i && heads[i]) c.dataset.l = heads[i]; }));
    });
  }
  new MutationObserver(label).observe($('#main'), { childList: true, subtree: true });
  label();
})();
