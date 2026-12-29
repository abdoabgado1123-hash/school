/* شاشة الحصة: حضور + درجة + فودافون كاش + اتصال + تسجيل بالصوت */
(function () {
  const st = { group: null, date: null };
  let data = { group: null, list: [], att: {}, pay: {}, score: {}, exam: null };

  NAV.splice(1, 0, ['class', 'الحصة', '🎤']);

  async function loadData() {
    const groups = check(await sb.from('student_groups').select('*').order('name'));
    const group = groups.find(g => g.id === st.group) || groups[0] || null;
    st.group = group?.id || null;
    st.date = st.date || todayISO();
    data = { groups, group, list: [], att: {}, pay: {}, score: {}, exam: null };
    if (!group) return;
    data.list = check(await sb.from('students').select('id, full_name, parent_phone').eq('group_id', group.id).order('full_name'));
    const ids = data.list.map(s => s.id);
    const exams = check(await sb.from('exams').select('id, max_score')
      .eq('grade_level_id', group.grade_level_id).eq('exam_date', st.date).eq('title', examTitle(group)).limit(1));
    data.exam = exams[0] || null;
    if (!ids.length) return;
    const [att, pay, sc] = await Promise.all([
      sb.from('attendance').select('student_id, status').eq('session_date', st.date).in('student_id', ids),
      sb.from('lesson_payments').select('*').eq('session_date', st.date).in('student_id', ids),
      data.exam ? sb.from('scores').select('student_id, score').eq('exam_id', data.exam.id) : Promise.resolve({ data: [] }),
    ]);
    data.att = attMap(check(att));
    data.pay = attMap(check(pay));
    data.score = attMap(check(sc));
  }
  const examTitle = g => `امتحان حصة ${g.name}`;
  const maxScore = () => Number(data.exam?.max_score || 10);

  function html() {
    const { groups, group, list } = data;
    const head = `<header class="page-head"><h1>الحصة</h1></header>`;
    if (!group) return head + '<section class="card">ضيف فريق الأول من صفحة <a href="#/grades">الصفوف</a>.</section>';
    const unpaid = list.filter(s => !data.pay[s.id]?.paid).map(s => s.full_name);
    return head + `
    <section class="card">
      <select data-c="group">${groups.map(g => `<option value="${g.id}" ${g.id === group.id ? 'selected' : ''}>${esc(GRADES.find(x => x.id === g.grade_level_id)?.name)} - ${esc(g.name)}</option>`).join('')}</select>
      <input type="date" data-c="date" value="${esc(st.date)}">
      <button type="button" data-c="mic">🎤 سجّل بالصوت</button>
      <p class="muted">قول مثلاً: "محمد أحمد حضر وجاب خمسة من عشرة ودفع"</p>
      <p>لسه ما دفعوش: ${unpaid.map(esc).join('، ') || 'لا يوجد'}</p>
    </section>
    ${list.map(s => {
      const a = data.att[s.id]?.status, p = data.pay[s.id] || {}, sc = data.score[s.id]?.score;
      const msg = `السلام عليكم، ابنكم ${s.full_name} جاب في الامتحان ${sc} من ${maxScore()}`;
      return `<section class="card" data-sid="${s.id}">
        <p><b>${esc(s.full_name)}</b>${tag(s.id)}</p>
        <p><button type="button" data-c="present">${a === 'present' ? '✅ حضر' : a === 'absent' ? '❌ غاب' : a === 'late' ? '⏱️ متأخر' : 'الحضور؟'}</button>
          <input type="number" data-c="score" min="0" max="${maxScore()}" value="${sc ?? ''}" placeholder="الدرجة" style="width:90px"> من ${maxScore()}</p>
        <p><label class="tick"><input type="checkbox" data-c="paid" ${p.paid ? 'checked' : ''}> دفع فودافون كاش</label>
          <label class="tick"><input type="checkbox" data-c="called" ${p.called ? 'checked' : ''}> اتصلت بولي الأمر</label></p>
        ${sc == null ? '' : waButton(s.id, s.parent_phone, 'score', msg)}
      </section>`;
    }).join('')}
    <form class="card" data-c="add"><input name="name" placeholder="اسم الطالب" required>
      <input name="phone" type="tel" placeholder="رقم ولي الأمر" required>
      <button type="button" data-c="dictate">🎤 الاسم</button> <button>إضافة للفريق</button></form>`;
  }

  window.openClass = (group, date) => {
    st.group = group; st.date = date || todayISO();
    if (location.hash === '#/class') route(); else location.hash = '#/class';
  };

  VIEWS.class = async () => { await loadData(); return html(); };
  async function refresh() {
    await loadData();
    if (location.hash.startsWith('#/class')) $('#main').innerHTML = html();
  }

  async function save(sid, change) {
    const date = st.date;
    if ('present' in change)
      check(await sb.from('attendance').upsert({ student_id: sid, session_date: date, status: change.present ? 'present' : 'absent' }, { onConflict: 'student_id,session_date' }));
    if ('paid' in change || 'called' in change) {
      const old = data.pay[sid] || {};
      const row = { student_id: sid, session_date: date, paid: change.paid ?? old.paid ?? false, called: change.called ?? old.called ?? false };
      check(await sb.from('lesson_payments').upsert(row, { onConflict: 'student_id,session_date' }));
      data.pay[sid] = row;
    }
    if ('score' in change) await saveScore(sid, change.score, change.max_score);
  }

  async function saveScore(sid, score, max) {
    if (score === null) {
      if (data.exam) check(await sb.from('scores').delete().eq('exam_id', data.exam.id).eq('student_id', sid));
      return;
    }
    const want = max || maxScore();
    if (score < 0 || score > want) throw new Error(`الدرجة لازم تكون من 0 لـ ${want}`);
    if (!data.exam) {
      data.exam = check(await sb.from('exams').insert({ title: examTitle(data.group), grade_level_id: data.group.grade_level_id, max_score: want, exam_date: st.date }).select('id, max_score').single());
    } else if (want !== maxScore()) {
      if (Object.keys(data.score).length) throw new Error(`امتحان الحصة دي من ${maxScore()}، الدرجة متسجلتش`);
      check(await sb.from('exams').update({ max_score: want }).eq('id', data.exam.id));
      data.exam.max_score = want;
    }
    check(await sb.from('scores').upsert({ exam_id: data.exam.id, student_id: sid, score }, { onConflict: 'exam_id,student_id' }));
    data.score[sid] = { student_id: sid, score };
  }

  function listen(done) {
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!R) return toast('المتصفح ده مش بيدعم الصوت، جرّب كروم');
    const r = new R();
    r.lang = 'ar-EG';
    r.onresult = e => done(e.results[0][0].transcript);
    r.onerror = () => toast('مسمعتش كويس، جرّب تاني');
    toast('سامعك...');
    r.start();
  }

  async function command(text) {
    const { matches, change } = parseCommand(text, data.list.map(s => ({ id: s.id, name: s.full_name })));
    if (matches.length !== 1 || !Object.keys(change).length)
      return toast(`سمعت "${text}" ومسجلتش حاجة. ${matches.length > 1 ? 'قول الاسم كامل' : 'قول الاسم وبعده حضر أو غاب أو دفع أو جاب'}`);
    try {
      await save(matches[0].id, change);
      await refresh();
      toast(`سمعت "${text}" وسجلت لـ ${matches[0].name}`);
    } catch (e) { fail(e); await refresh(); }
  }

  document.addEventListener('click', async e => {
    const el = e.target.closest('button[data-c]');
    if (!el) return;
    if (el.dataset.c === 'mic') return listen(command);
    if (el.dataset.c === 'dictate') return listen(t => { el.form.elements.name.value = t; });
    if (el.dataset.c === 'present') {
      const sid = el.closest('[data-sid]').dataset.sid;
      try { await save(sid, { present: data.att[sid]?.status !== 'present' }); } catch (err) { fail(err); }
      await refresh();
    }
  });
  document.addEventListener('change', async e => {
    const el = e.target.closest('[data-c]');
    if (!el) return;
    const c = el.dataset.c;
    try {
      if (c === 'group') st.group = el.value;
      else if (c === 'date') st.date = el.value;
      else if (c === 'score') await save(el.closest('[data-sid]').dataset.sid, { score: el.value === '' ? null : Number(el.value) });
      else if (c === 'paid' || c === 'called') await save(el.closest('[data-sid]').dataset.sid, { [c]: el.checked });
      else return;
    } catch (err) { fail(err); }
    await refresh();
  });
  document.addEventListener('submit', async e => {
    const f = e.target.closest('form[data-c="add"]');
    if (!f) return;
    e.preventDefault();
    const { error } = await sb.from('students').insert({
      full_name: f.elements.name.value.trim(), parent_phone: f.elements.phone.value.trim(),
      grade_level_id: data.group.grade_level_id, group_id: data.group.id,
    });
    if (error) return fail(error);
    await loadCodes();
    await refresh();
  });

  // لو الصفحة اترسمت قبل ما الملف ده يتحمّل، ارسمها تاني
  if (me) route();
})();
