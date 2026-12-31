/* الجدول الأسبوعي الثابت + نسخة إكسل + تنبيه قبل الحصة */
(function () {
  const DAYS = ['الأحد', 'الاثنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
  const WEEKS = 4;
  const hm = t => (t || '').slice(0, 5);
  const t12 = t => {
    if (!t) return '';
    const [h, m] = t.split(':').map(Number);
    return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`;
  };
  const dayName = iso => DAYS[new Date(iso + 'T00:00:00').getDay()];
  const teacher = () => me?.role === 'teacher';
  const getGroups = async () => check(await sb.from('student_groups').select('*').order('name'));
  const gradeName = id => GRADES.find(g => g.id === id)?.name || 'كل الصفوف';
  const who = (x, groups) => {
    const g = groups.find(y => y.id === x.group_id);
    return gradeName(g?.grade_level_id ?? x.grade_level_id) + (g ? ' - ' + g.name : '');
  };

  /* ---------- توليد حصص الأسابيع الجاية من الجدول الثابت ---------- */
  let ensured = null, ensuredDay = '';
  function ensure() {
    const today = todayISO();
    if (ensured && ensuredDay === today) return ensured;
    ensuredDay = today;
    ensured = (async () => {
      const slots = check(await sb.from('weekly_slots').select('*'));
      const rows = [];
      for (let i = 0; i < WEEKS * 7; i++) {
        const date = addDays(today, i);
        const wd = new Date(date + 'T00:00:00').getDay();
        for (const s of slots.filter(x => x.weekday === wd)) rows.push({
          slot_id: s.id, slot_date: date, lesson_date: date, start_time: s.start_time, end_time: s.end_time,
          grade_level_id: s.grade_level_id, group_id: s.group_id, title: s.title,
        });
      }
      // الحصة اللي اتلغت أو اتنقلت موجودة بنفس slot_date، فمش بتتكرر
      if (rows.length) check(await sb.from('lessons').upsert(rows, { onConflict: 'slot_id,slot_date', ignoreDuplicates: true }));
    })().catch(e => { ensured = null; console.error(e); });
    return ensured;
  }

  /* ---------- صفحة مواعيدي ---------- */
  VIEWS.schedule = async () => {
    await ensure();
    const today = todayISO();
    const [sr, lr, groups] = await Promise.all([
      sb.from('weekly_slots').select('*').order('weekday').order('start_time'),
      sb.from('lessons').select('*').gte('lesson_date', today).order('lesson_date').order('start_time').limit(60),
      getGroups(),
    ]);
    const slots = check(sr), lessons = check(lr);
    const time = x => t12(x.start_time) + (x.end_time ? ' - ' + t12(x.end_time) : '');
    const btn = (act, id, label, cls) => `<button type="button" class="${cls} small" data-act="${act}" data-id="${esc(id)}">${label}</button>`;
    const groupOpts = '<option value="">كل الفرق</option>' + groups.map(g => `<option value="${esc(g.id)}">${esc(gradeName(g.grade_level_id) + ' - ' + g.name)}</option>`).join('');

    return `
    <header class="page-head"><h1>مواعيدي</h1></header>
    <section class="card"><h2>🔁 الجدول الأسبوعي الثابت</h2>
      <p class="muted">دخّل الميعاد مرة واحدة، والحصص بتنزل لوحدها كل أسبوع.</p>
      ${slots.map(s => `<div class="item"><span><b>${DAYS[s.weekday]} · ${time(s)}</b><small>${esc(who(s, groups))}</small></span>${btn('slotDel', s.id, 'حذف', 'danger')}</div>`).join('')}
      <details ${slots.length ? '' : 'open'}><summary><b>＋ ميعاد ثابت جديد</b></summary>
        <form data-form="slot" class="form-grid">
          <label>اليوم<select name="weekday">${DAYS.map((d, i) => `<option value="${i}" ${i === new Date().getDay() ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
          <label>من<input name="start_time" type="time" required></label>
          <label>إلى<input name="end_time" type="time"></label>
          <label>الفريق<select name="group_id">${groupOpts}</select></label>
          <label>الصف (لو من غير فريق)<select name="grade_level_id">${gradeOptions('', true)}</select></label>
          <div class="actions"><button class="btn" type="submit">ثبّت الميعاد</button></div>
        </form>
      </details>
    </section>
    <section class="card"><h2>📅 الحصص الجاية</h2>
      ${lessons.map(l => `<div class="item lesson ${l.cancelled ? 'off' : ''}">
        <span><b>${l.lesson_date === today ? 'النهاردة' : dayName(l.lesson_date)} ${esc(l.lesson_date.slice(5))} · ${time(l)}</b>
          <small>${esc(who(l, groups))}${l.cancelled ? ' · ملغية' : ''}${l.slot_date && l.slot_date !== l.lesson_date ? ' · منقولة' : ''}</small></span>
        <span class="actions-inline">${l.cancelled ? btn('lessonBack', l.id, 'رجّعها', 'ghost')
          : btn('lessonMove', l.id, 'نقل', 'ghost') + btn('lessonCancel', l.id, 'إلغاء', 'danger')}</span>
      </div>`).join('') || '<p class="muted">مفيش حصص جاية</p>'}
    </section>
    <section class="card"><details><summary><b>＋ حصة زيادة (مرة واحدة)</b></summary>
      <form data-form="lesson" class="form-grid">
        <input type="hidden" name="title" value="حصة"><input type="hidden" name="notes" value="">
        <label>التاريخ<input name="lesson_date" type="date" value="${today}" required></label>
        <label>من<input name="start_time" type="time" required></label>
        <label>إلى<input name="end_time" type="time"></label>
        <label>الفريق<select name="group_id">${groupOpts}</select></label>
        <label>الصف (لو من غير فريق)<select name="grade_level_id">${gradeOptions('', true)}</select></label>
        <div class="actions"><button class="btn" type="submit">إضافة</button></div>
      </form>
    </details></section>`;
  };

  FORM.slot = async f => {
    const v = Object.fromEntries(new FormData(f));
    const group = v.group_id ? (await getGroups()).find(g => g.id === v.group_id) : null;
    check(await sb.from('weekly_slots').insert({
      weekday: Number(v.weekday), start_time: v.start_time, end_time: v.end_time || null,
      group_id: group?.id || null,
      grade_level_id: group ? group.grade_level_id : v.grade_level_id ? Number(v.grade_level_id) : null,
    }));
    ensured = null;
    await ensure();
    toast('اتثبت الميعاد'); route();
  };
  ACT.slotDel = async el => {
    if (!confirm('تحذف الميعاد الثابت ده وكل حصصه الجاية؟')) return;
    try {
      check(await sb.from('lessons').delete().eq('slot_id', el.dataset.id).gte('lesson_date', todayISO()));
      check(await sb.from('weekly_slots').delete().eq('id', el.dataset.id));
      ensured = null;
      toast('اتحذف الميعاد'); route();
    } catch (e) { fail(e); }
  };
  async function setLesson(id, patch, msg) {
    const { error } = await sb.from('lessons').update(patch).eq('id', id);
    if (error) return fail(error);
    toast(msg); route();
  }
  ACT.lessonCancel = el => { if (confirm('تلغي الحصة دي بس؟')) setLesson(el.dataset.id, { cancelled: true }, 'اتلغت الحصة'); };
  ACT.lessonBack = el => setLesson(el.dataset.id, { cancelled: false }, 'رجعت الحصة');
  ACT.lessonMove = async el => {
    const l = check(await sb.from('lessons').select('*').eq('id', el.dataset.id).single());
    const box = popup('نقل الحصة', `<form data-form="move" data-id="${esc(l.id)}" class="form-grid">
      <label>التاريخ الجديد<input name="lesson_date" type="date" value="${esc(l.lesson_date)}" required></label>
      <label>من<input name="start_time" type="time" value="${hm(l.start_time)}" required></label>
      <label>إلى<input name="end_time" type="time" value="${hm(l.end_time)}"></label>
      <div class="actions"><button class="btn" type="submit">انقل</button></div></form>`);
    box.dataset.kind = 'move';
  };
  FORM.move = async f => {
    const v = Object.fromEntries(new FormData(f));
    f.closest('.sheet').remove();
    await setLesson(f.dataset.id, { lesson_date: v.lesson_date, start_time: v.start_time, end_time: v.end_time || null }, 'اتنقلت الحصة');
  };

  function popup(title, body) {
    document.querySelector('.sheet.pop')?.remove();
    const box = document.createElement('div');
    box.className = 'sheet pop';
    box.innerHTML = `<div class="sheet-box"><div class="sheet-head"><h2>${esc(title)}</h2><button type="button" class="sheet-x" aria-label="إغلاق">✕</button></div>${body}</div>`;
    box.addEventListener('click', e => { if (e.target === box || e.target.closest('.sheet-x')) box.remove(); });
    document.body.appendChild(box);
    return box;
  }

  /* ---------- نسخة احتياطية إكسل ---------- */
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve();
    return new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
      s.onload = ok;
      s.onerror = () => { s.remove(); no(new Error('مقدرتش أحمّل أداة الإكسل، اتأكد من النت')); };
      document.head.appendChild(s);
    });
  }
  ACT.backup = async el => {
    el.disabled = true;
    try {
      toast('بجهّز النسخة...');
      await loadXlsx();
      const get = (t, order) => fetchAll(() => order.reduce((q, k) => q.order(k), sb.from(t).select('*'))).then(r => r.data);
      const [students, groups, att, pay, exams, scores, lessons, slots, msgs] = await Promise.all([
        get('students', ['full_name', 'id']), get('student_groups', ['name', 'id']),
        get('attendance', ['session_date', 'student_id']), get('lesson_payments', ['session_date', 'student_id']),
        get('exams', ['exam_date', 'id']), get('scores', ['exam_id', 'student_id']),
        get('lessons', ['lesson_date', 'id']), get('weekly_slots', ['weekday', 'id']), get('parent_messages', ['sent_at', 'id']),
      ]);
      const name = id => students.find(s => s.id === id)?.full_name || '';
      const group = id => groups.find(g => g.id === id)?.name || '';
      const exam = id => exams.find(x => x.id === id) || {};
      const yes = v => (v ? 'أيوه' : 'لا');
      const wb = XLSX.utils.book_new();
      wb.Workbook = { Views: [{ RTL: true }] };
      const sheet = (title, head, rows) => {
        const ws = XLSX.utils.aoa_to_sheet([head, ...rows]);
        ws['!cols'] = head.map(() => ({ wch: 22 }));
        XLSX.utils.book_append_sheet(wb, ws, title);
      };
      sheet('الطلبة', ['الاسم', 'الصف', 'الفريق', 'موبايل الطالب', 'ولي الأمر', 'موبايل ولي الأمر'],
        students.map(s => [s.full_name, gradeName(s.grade_level_id), group(s.group_id), s.phone || '', s.parent_name || '', s.parent_phone || '']));
      sheet('الحضور', ['التاريخ', 'الطالب', 'الحالة', 'دخول', 'خروج'],
        att.map(a => [a.session_date, name(a.student_id), STATUS[a.status] || a.status, hm(a.check_in), hm(a.check_out)]));
      sheet('الدفع', ['التاريخ', 'الطالب', 'دفع', 'اتصلت بولي الأمر'],
        pay.map(p => [p.session_date, name(p.student_id), yes(p.paid), yes(p.called)]));
      sheet('الدرجات', ['التاريخ', 'الامتحان', 'الطالب', 'الدرجة', 'من'],
        scores.map(x => [exam(x.exam_id).exam_date || '', exam(x.exam_id).title || '', name(x.student_id), Number(x.score), Number(exam(x.exam_id).max_score)]));
      sheet('الحصص', ['التاريخ', 'من', 'إلى', 'الصف', 'الفريق', 'ملغية'],
        lessons.map(l => [l.lesson_date, hm(l.start_time), hm(l.end_time), gradeName(l.grade_level_id), group(l.group_id), yes(l.cancelled)]));
      sheet('الجدول الأسبوعي', ['اليوم', 'من', 'إلى', 'الصف', 'الفريق'],
        slots.map(s => [DAYS[s.weekday], hm(s.start_time), hm(s.end_time), gradeName(s.grade_level_id), group(s.group_id)]));
      sheet('الرسائل', ['التاريخ', 'الطالب', 'الرسالة'],
        msgs.map(m => [new Date(m.sent_at).toLocaleString('ar-EG'), name(m.student_id), m.body]));
      XLSX.writeFile(wb, `نسخة-احتياطية-${todayISO()}.xlsx`);
      toast('نزلت النسخة في التحميلات');
    } catch (e) { fail(e); }
    finally { el.disabled = false; }
  };
  const settings = VIEWS.settings;
  VIEWS.settings = async (args, q) => {
    const html = await settings(args, q);
    if (args[0]) return html;
    return html + `<section class="card"><h2>💾 نسخة احتياطية</h2>
      <p class="muted">ملف إكسل فيه الطلبة والحضور والدفع والدرجات والمواعيد. فيه أرقام أولياء الأمور، فاحفظه في مكان آمن.</p>
      <button type="button" class="btn" data-act="backup">نزّل ملف الإكسل</button></section>`;
  };

  /* ---------- تنبيه قبل الحصة بخمس دقايق (والموقع مفتوح) ---------- */
  let busy = false, audio = null;
  // المتصفح مش بيسمح بالصوت غير بعد أول لمسة
  document.addEventListener('pointerdown', () => {
    try { audio = audio || new AudioContext(); audio.resume(); } catch (e) { /* من غير صوت */ }
  });
  function beep() {
    navigator.vibrate?.([300, 150, 300]);
    if (!audio) return;
    [0, .4, .8].forEach(at => {
      const o = audio.createOscillator();
      o.frequency.value = 880;
      o.connect(audio.destination);
      o.start(audio.currentTime + at);
      o.stop(audio.currentTime + at + .2);
    });
  }
  const shown = key => { try { return localStorage.getItem(key); } catch (e) { return window[key]; } };
  const mark = key => { try { localStorage.setItem(key, '1'); } catch (e) { window[key] = 1; } };

  async function remind() {
    if (busy || !me || !teacher()) return;
    busy = true;
    try {
      await ensure();
      const today = todayISO(), now = new Date();
      const lessons = check(await sb.from('lessons').select('*').eq('lesson_date', today).eq('cancelled', false));
      for (const l of lessons) {
        if (!l.start_time) continue;
        const left = (new Date(`${today}T${hm(l.start_time)}:00`) - now) / 60000;
        const key = `remind:${l.id}:${today}:${hm(l.start_time)}`;
        if (left > 5 || left < -10 || shown(key)) continue;
        await show(l, left);
        mark(key);
        break;
      }
    } catch (e) { console.error(e); }
    finally { busy = false; }
  }
  async function show(l, left) {
    const today = todayISO(), since = addDays(today, -60);
    const [all, groups] = await Promise.all([
      sb.from('students').select('id, full_name, grade_level_id, group_id').order('full_name').then(check),
      getGroups(),
    ]);
    const list = all.filter(s => l.group_id ? s.group_id === l.group_id : !l.grade_level_id || s.grade_level_id === l.grade_level_id);
    const ids = list.map(s => s.id);
    let debts = [];
    if (ids.length) {
      const [att, pay] = await Promise.all([
        fetchAll(() => sb.from('attendance').select('student_id, session_date, status').in('student_id', ids).gte('session_date', since).order('session_date').order('student_id')),
        fetchAll(() => sb.from('lesson_payments').select('student_id, session_date, paid').in('student_id', ids).gte('session_date', since).order('session_date').order('student_id')),
      ]);
      const paid = new Set(pay.data.filter(p => p.paid).map(p => p.student_id + p.session_date));
      debts = list.map(s => [s.full_name, att.data.filter(a => a.student_id === s.id && a.session_date < today && a.status !== 'absent' && !paid.has(s.id + a.session_date)).length])
        .filter(x => x[1]);
    }
    const mins = Math.max(0, Math.ceil(left));
    popup(mins ? `⏰ الحصة بعد ${mins} دقايق` : '⏰ الحصة بدأت', `
      <p><b>${esc(who(l, groups))}</b> · ${t12(l.start_time)} · ${list.length} طالب</p>
      <h3>عليهم فلوس من حصص فاتت</h3>
      ${debts.length ? `<ul>${debts.map(([n, c]) => `<li>${esc(n)} — ${c === 1 ? 'حصة' : c === 2 ? 'حصتين' : c + ' حصص'}</li>`).join('')}</ul>` : '<p class="muted">مفيش حد عليه فلوس 👌</p>'}`);
    beep();
  }

  // الرئيسية لازم تشوف حصص الأسبوع من غير الملغية
  const dashboard = VIEWS.dashboard;
  VIEWS.dashboard = async (...a) => { await ensure(); return dashboard(...a); };

  setInterval(remind, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) remind(); });
  if (me) { route(); remind(); } else setTimeout(remind, 3000);
})();
