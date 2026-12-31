/* المساعد الصوتي: يدوّر على الطالب ويسجّل له بالأمر */
(function () {
  let sel = null, pending = null, undo = null, rec = null, examId = null;
  const norm = s => s.replace(/[\u064B-\u0652]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[؟?.،,!]/g, ' ').replace(/\s+/g, ' ').trim();
  const FILLER = /^(ان|خلي|اكتب|قول|سجللي|لو|سمحت|كلود|عم|بقي|دخلني|دخلنى|وديني|ادخل|عايز|اشوف|يا|هات|هاتلي|افتح|افتحلي|وريني|ورني|دور|دورلي|علي|عايز|عاوز|بيانات|البيانات|طالب|الطالب|طالبه|الطالبه|سجل|سجلي|ل|بتاع|بتاعت)$/;
  const VERB = /^و?(جاب|جابت|حضر|حضرت|جه|جت|موجود|غاب|غابت|غايب|محضرش|ماحضرش|مجاش|ماجاش|دفع|دفعت|مدفعش|مادفعش|اتصلت|كلمت|ابعت|واتساب|درجته)$/;
  const SECTIONS = [
    ['schedule', 'مواعيدي', /مواعيد|ميعاد|معاد|جدول|(^| )(ال|لل)?حصص( |$)/],
    ['attendance', 'الحضور', /حضور|غياب/],
    ['class', 'الحصة', /(^| )(ال|لل)?حصه( |$)/],
    ['scores', 'الدرجات', /درجات/],
    ['exams', 'الامتحانات', /امتحان/],
    ['grades', 'الصفوف', /صفوف|مجموعات|المجاميع|فرق/],
    ['messages', 'رسائل أولياء الأمور', /رسايل|رسائل|اولياء/],
    ['reports', 'التقارير', /تقارير|تقرير/],
    ['settings', 'الإعدادات', /اعدادات|ضبط|الظبط/],
    ['students', 'الطلبة', /طلبه|طلاب|تلاميذ|(^| )(ال|لل)طالب( |$)/],
    ['dashboard', 'الرئيسية', /رئيسيه|البيت|اول صفحه/],
  ];
  // كلمات ممكن تتقال مع أمر على آخر طالب من غير ما يتقال اسمه
  const KNOWN = /^(و?(جاب|جابت|حضر|حضرت|جه|جت|موجود|غاب|غابت|غايب|محضرش|ماحضرش|مجاش|ماجاش|دفع|دفعت|مدفعش|مادفعش|اتصلت|كلمت|ابعت|واتساب)|و?ل?درجته|من|هو|هي|كمان|برضه|خلاص|النهارده|فودافون|كاش|ولي|الامر|امره|ابوه|بتاعه|بتاعته|رساله|ما|لا|صفر|واحد|اتنين|تلاته|اربعه|خمسه|سته|سبعه|تمانيه|تسعه|عشره|[\u0600-\u06FF]+تاشر|حداشر|عشرين|\d+(\.\d+)?)$/;
  const plain = w => w.replace(/^و(?=.{3})/, '');

  // تصحيح الكلمات اللي السمع بيغلط فيها بحرف أو حرفين
  function distance(a, b) {
    let row = [...Array(b.length + 1).keys()];
    for (let i = 1; i <= a.length; i++) {
      let prev = row[0]; row[0] = i;
      for (let j = 1; j <= b.length; j++) { const t = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] !== b[j - 1])); prev = t; }
    }
    return row[b.length];
  }
  const near = (a, b) => Math.min(a.length, b.length) >= 4 && distance(a, b) <= (b.length >= 7 ? 2 : 1);
  const VOCAB = ['مواعيدي', 'مواعيد', 'ميعاد', 'جدول', 'الحصص', 'الحصه', 'الحضور', 'حضور', 'الغياب', 'الدرجات', 'درجات', 'الامتحانات', 'الصفوف', 'المجموعات', 'الطلبه', 'الطلاب', 'الطالب', 'الرسايل', 'الرسائل', 'التقارير', 'الاعدادات', 'الرئيسيه'];
  const spell = t => t.split(' ').map(w => VOCAB.includes(w) ? w : VOCAB.find(v => near(w, v)) || w).join(' ');
  // أسامي قريبة من اللي اتسمع: منعرضها للاختيار ومنسجلش عليها لوحدنا
  function similar(words, list) {
    return list.filter(st => norm(st.full_name).split(' ').some(part => words.some(w => near(w, part))));
  }
  // المتصفح بيدّي كذا احتمال للي سمعه، فنختار أقربهم لكلام البرنامج
  async function best(options) {
    const list = await students();
    const score = t => {
      const n = norm(t);
      return (findByName(n, list).length ? 4 : 0) + (SECTIONS.some(x => x[2].test(n)) ? 2 : 0)
        + (/(^| )و?(جاب|حضر|غاب|دفع|اتصلت)/.test(n) ? 1 : 0);
    };
    return options.reduce((a, b) => score(b) > score(a) ? b : a);
  }

  // يدوّر على اسم طالب في أي مكان في الجملة
  function findByName(text, list) {
    const hay = ' ' + text + ' ';
    let best = 0, hits = [];
    for (const st of list) {
      const n = norm(st.full_name).split(' ');
      let k = n.length;
      while (k && !hay.includes(' ' + n.slice(0, k).join(' ') + ' ')) k--;
      if (k > best) { best = k; hits = [st]; } else if (k && k === best) hits.push(st);
    }
    return hits;
  }

  // "محمد أحمد حضر وسارة علي غابت" تتقسم أمر لكل طالب
  function splitByNames(text, list) {
    const words = text.split(' '), found = [];
    for (let i = 0; i < words.length; i++) {
      for (const st of list) {
        const n = norm(st.full_name).split(' ');
        const k = n.findIndex((w, j) => (j ? words[i + j] : words[i]?.replace(/^و/, '')) !== w && words[i + j] !== w);
        const len = k < 0 ? n.length : k;
        const onlyOne = list.filter(x => norm(x.full_name).split(' ')[0] === n[0]).length === 1;
        if (len >= Math.min(2, n.length) || (len === 1 && onlyOne)) { found.push({ i, len, st }); break; }
      }
      if (found.at(-1)?.i === i) i += found.at(-1).len - 1;
    }
    return found.map((f, x) => {
      const rest = words.slice(f.i + f.len, found[x + 1]?.i).join(' ');
      return { student: f.st, rest, change: parseCommand('x ' + rest, [{ name: 'x' }]).change };
    });
  }
  async function many(parts) {
    const done = [], failed = [], undos = [];
    for (const { student, change } of parts) {
      if (!Object.keys(change).length) { failed.push(`${student.full_name}: مفهمتش المطلوب`); continue; }
      try { done.push(`${student.full_name} ${await record(student, change)}`); undos.push(undo); sel = student; }
      catch (e) { failed.push(`${student.full_name}: ${e.message}`); }
    }
    undo = async () => { for (const u of undos.reverse()) await u(); };
    say([done.length ? 'سجلت: ' + done.join(' · ') : '', ...failed].filter(Boolean).join(' · '), undos.length ? '<button type="button" class="ghost ai-undo">تراجع</button>' : '');
    route();
    if (!failed.length) later(7000);
  }
  // لو في كلمة مش مفهومة (ممكن تكون اسم طالب تاني) أو كلام متناقض، منسجلش حاجة
  function doubt(rest) {
    const t = rest.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/(^| )(و?)ما (?=دفع|حضر|جا|جت)/g, '$1$2ما').split(' ').filter(Boolean);
    const odd = t.find(w => !KNOWN.test(w) && !FILLER.test(w) && !/^و?(ما|م)(دفعت?ش|حضرت?ش|جاش|جتش)$/.test(w) && !/^و(سجل|سجلي)$/.test(w));
    if (odd) return `مفهمتش كلمة "${odd}"، فمسجلتش حاجة. قول تاني، والاسم من جزأين`;
    const has = re => t.some(w => re.test(w));
    if (has(/^و?(حضر|حضرت|جه|جت|موجود)$/) && has(/^و?(غاب|غابت|غايب|محضرش|ماحضرش|مجاش|ماجاش|ماحضرتش|محضرتش|مجتش|ماجتش)$/)) return 'سمعت حضر وغاب مع بعض، فمسجلتش حاجة. قول كل طالب باسمه من جزأين';
    return '';
  }

  // الرسالة الصغيرة تختفي لوحدها
  function later(ms) {
    clearTimeout(later.t);
    later.t = setTimeout(() => { if (box.classList.contains('quick') && !rec) box.hidden = true; }, ms);
  }

  function open(hash, label) {
    box.hidden = true;
    if (location.hash === hash) route(); else location.hash = hash;
    toast('فتحتلك ' + label);
    if (window.speechSynthesis) { const u = new SpeechSynthesisUtterance('فتحتلك ' + label); u.lang = 'ar-EG'; speechSynthesis.cancel(); speechSynthesis.speak(u); }
  }

  // أيقونة المساعد: موجة صوت ونجمة
  const ICON = '<svg viewBox="0 0 32 32" aria-hidden="true"><g class="bars" stroke="#fff" stroke-width="2.8" stroke-linecap="round"><path d="M5 14v6"/><path d="M10.5 10v14"/><path d="M16 6v22"/><path d="M21.500 13v10"/><path d="M27 15v5"/></g><path class="spark" fill="#ffd166" d="M25 1c.8 3.6 2 4.900 5.600 5.700-3.600.8-4.800 2-5.600 5.600-.8-3.600-2-4.800-5.600-5.600C23 5.900 24.200 4.600 25 1z"/></svg>';
  document.body.insertAdjacentHTML('beforeend', `
    <button type="button" class="ai-fab" aria-label="المساعد الصوتي" hidden>${ICON}</button>
    <div class="ai" hidden><div class="ai-head"><b>المساعد الصوتي</b><button type="button" class="ai-x" aria-label="إغلاق">✕</button></div>
      <div class="ai-out" aria-live="polite"></div>
      <form class="ai-form"><button type="button" class="ai-mic" aria-label="اتكلم">${ICON}</button><input name="t" placeholder="اتكلم أو اكتب الأمر" autocomplete="off"><button class="ai-go">تم</button></form></div>`);
  const fab = $('.ai-fab'), box = $('.ai'), out = $('.ai-out');
  const show = () => { fab.hidden = !(me && me.role === 'teacher' && !$('#shell').classList.contains('hidden')); if (fab.hidden) box.hidden = true; };
  new MutationObserver(show).observe($('#nav'), { childList: true });
  new MutationObserver(show).observe($('#shell'), { attributes: true });

  function say(text, html = '') {
    out.innerHTML = `<p>${esc(text)}</p>${html}`;
    if (window.speechSynthesis) {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text); u.lang = 'ar-EG'; speechSynthesis.speak(u);
    }
  }
  const help = 'قول مثلاً: "هات بيانات محمد أحمد"، وبعدها "جاب 5 من 10" أو "حضر" أو "دفع".';

  function listen() {
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    box.hidden = false;
    box.classList.remove('mini');
    box.classList.toggle('quick', !!R);
    if (!R) return say('المتصفح ده مش بيدعم الصوت. افتح الموقع من كروم، أو اكتب الأمر.');
    if (rec) return rec.stop();
    window.speechSynthesis?.cancel();
    rec = new R(); rec.lang = 'ar-EG'; rec.interimResults = false; rec.maxAlternatives = 5;
    rec.onresult = async e => { const all = [...e.results[0]].map(a => a.transcript); run(await best(all).catch(() => all[0])); };
    rec.onerror = e => { out.innerHTML = `<p>${e.error === 'not-allowed' ? 'اسمح للموقع يستخدم المايك' : 'مسمعتش كويس، دوس على المايك وقول تاني'}</p>`; };
    rec.onend = () => { rec = null; $('.ai-mic').classList.remove('on'); fab.classList.remove('on'); };
    $('.ai-mic').classList.add('on'); fab.classList.add('on'); out.innerHTML = '<p>سامعك...</p>'; clearTimeout(later.t);
    rec.start();
  }

  const students = async () => check(await sb.from('students').select('id, full_name, parent_phone, parent_name, grade_level_id, group_id'));

  async function examFor(s) {
    const g = s.group_id ? check(await sb.from('student_groups').select('name').eq('id', s.group_id).maybeSingle()) : null;
    const title = `امتحان حصة ${g?.name || GRADES.find(x => x.id === s.grade_level_id)?.name || ''}`;
    const found = check(await sb.from('exams').select('id, max_score').eq('grade_level_id', s.grade_level_id).eq('exam_date', todayISO()).eq('title', title).limit(1));
    return { title, exam: found[0] || null };
  }

  async function card(s) {
    const d = todayISO();
    const [att, pay, res, exams] = await Promise.all([
      sb.from('attendance').select('status').eq('student_id', s.id).eq('session_date', d),
      sb.from('lesson_payments').select('paid, called').eq('student_id', s.id).eq('session_date', d),
      sb.from('scores').select('score, exam_id').eq('student_id', s.id),
      sb.from('exams').select('id, title, exam_date, max_score').eq('grade_level_id', s.grade_level_id).order('exam_date', { ascending: false }),
    ]);
    const a = check(att)[0]?.status, p = check(pay)[0] || {}, sc = check(res);
    const last = check(exams).map(e => ({ e, r: sc.find(x => x.exam_id === e.id) })).filter(x => x.r).slice(0, 3);
    const msg = last[0] ? `السلام عليكم، ابنكم ${s.full_name} جاب في الامتحان ${last[0].r.score} من ${last[0].e.max_score}` : '';
    return `<div class="ai-card"><b>${esc(s.full_name)}${tag(s.id)}</b>
      <span class="muted">${esc(GRADES.find(g => g.id === s.grade_level_id)?.name)} · ${esc(s.parent_phone || 'من غير رقم')}</span>
      <span>النهاردة: ${a ? esc(STATUS[a]) : 'الحضور لسه'} · ${p.paid ? 'دفع' : 'ما دفعش'}${p.called ? ' · اتصلت' : ''}</span>
      ${last.map(x => `<span>${esc(x.e.title)} (${esc(x.e.exam_date)}): <b>${esc(x.r.score)} من ${esc(x.e.max_score)}</b></span>`).join('')}
      <div class="ai-actions">${msg && s.parent_phone ? waButton(s.id, s.parent_phone, 'score', msg) : ''}<a class="ghost small" href="#/reports/student/${s.id}">الملف الكامل</a></div></div>`;
  }

  async function record(s, change) {
    const d = todayISO(), steps = [], done = [];
    // نتأكد من الدرجة قبل ما نكتب أي حاجة
    let score = null;
    if ('score' in change) {
      const { title, exam } = await examFor(s);
      const others = exam ? check(await sb.from('scores').select('student_id, score').eq('exam_id', exam.id)) : [];
      const want = change.max_score || Number(exam?.max_score || 10);
      if (change.score < 0 || change.score > want) throw new Error(`الدرجة لازم تكون من صفر لـ ${want}`);
      if (exam && want !== Number(exam.max_score) && others.some(o => o.student_id !== s.id)) throw new Error(`امتحان النهاردة من ${exam.max_score}، فالدرجة متسجلتش`);
      score = { title, exam, want, old: others.find(o => o.student_id === s.id) };
    }
    if ('present' in change) {
      const old = check(await sb.from('attendance').select('status').eq('student_id', s.id).eq('session_date', d))[0];
      check(await sb.from('attendance').upsert({ student_id: s.id, session_date: d, status: change.present ? 'present' : 'absent' }, { onConflict: 'student_id,session_date' }));
      steps.push(async () => check(old ? await sb.from('attendance').update({ status: old.status }).eq('student_id', s.id).eq('session_date', d) : await sb.from('attendance').delete().eq('student_id', s.id).eq('session_date', d)));
      done.push(change.present ? 'حضر' : 'غاب');
    }
    if ('paid' in change || 'called' in change) {
      const old = check(await sb.from('lesson_payments').select('paid, called').eq('student_id', s.id).eq('session_date', d))[0];
      check(await sb.from('lesson_payments').upsert({ student_id: s.id, session_date: d, paid: change.paid ?? old?.paid ?? false, called: change.called ?? old?.called ?? false }, { onConflict: 'student_id,session_date' }));
      steps.push(async () => check(old ? await sb.from('lesson_payments').update(old).eq('student_id', s.id).eq('session_date', d) : await sb.from('lesson_payments').delete().eq('student_id', s.id).eq('session_date', d)));
      if ('paid' in change) done.push(change.paid ? 'دفع' : 'ما دفعش');
      if (change.called) done.push('اتصلت بولي الأمر');
    }
    if (score) {
      let { exam, want, old, title } = score;
      const created = !exam, oldMax = exam?.max_score;
      if (created) exam = check(await sb.from('exams').insert({ title, grade_level_id: s.grade_level_id, max_score: want, exam_date: d }).select('id, max_score').single());
      else if (want !== Number(oldMax)) check(await sb.from('exams').update({ max_score: want }).eq('id', exam.id));
      check(await sb.from('scores').upsert({ exam_id: exam.id, student_id: s.id, score: change.score }, { onConflict: 'exam_id,student_id' }));
      steps.push(async () => {
        if (old) check(await sb.from('scores').update({ score: old.score }).eq('exam_id', exam.id).eq('student_id', s.id));
        else check(await sb.from('scores').delete().eq('exam_id', exam.id).eq('student_id', s.id));
        if (created) check(await sb.from('exams').delete().eq('id', exam.id));
        else if (want !== Number(oldMax)) check(await sb.from('exams').update({ max_score: oldMax }).eq('id', exam.id));
      });
      examId = exam.id;
      done.push(`جاب ${change.score} من ${want}`);
    }
    undo = async () => { for (const step of steps.reverse()) await step(); };
    return done.join('، ');
  }

  // يفتح الصفحة ويعلّم على الطالب فيها
  function goTo(hash, find) {
    if (location.hash === hash) route(); else location.hash = hash;
    if (find) spot(find);
  }
  function spot(find) {
    let tries = 0;
    clearInterval(spot.t);
    spot.t = setInterval(() => {
      const el = find();
      if (!el && ++tries < 40) return;
      clearInterval(spot.t);
      if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.classList.add('ai-hit');
      setTimeout(() => el.classList.remove('ai-hit'), 4000);
    }, 150);
  }
  function openFor(s, change) {
    if ('score' in change) return goTo('#/scores/' + examId, () => $(`#main input[name="sc_${s.id}"]`)?.closest('tr'));
    if (!s.group_id) { attState.grade = s.grade_level_id; attState.date = todayISO(); return goTo('#/attendance', () => $(`#main [name="st_${s.id}"]`)?.closest('tr')); }
    window.openClass(s.group_id, todayISO());
    spot(() => $(`#main section[data-sid="${s.id}"]`));
  }

  async function handle(s, change, keepOpen) {
    sel = s; pending = null;
    if (!Object.keys(change).length) {
      say(keepOpen ? `دوس على زرار واتساب تحت لولي أمر ${s.full_name}` : `دي بيانات ${s.full_name}`, await card(s));
      box.classList.toggle('mini', !keepOpen);
      if (!keepOpen) later(4000);
      return goTo('#/reports/student/' + s.id);
    }
    const what = await record(s, change);
    await loadCodes();
    say(`سجلت لـ ${s.full_name}: ${what}`, await card(s) + '<button type="button" class="ghost ai-undo">تراجع</button>');
    box.classList.add('mini');
    openFor(s, change);
    later(7000);
  }

  async function run(raw) {
    const heard = raw.trim();
    if (!heard) return;
    box.classList.remove('mini');
    try {
      await loadGrades(); await loadCodes(); await loadTemplates();
      const all = spell(norm(heard));
      let words = all.split(' ');
      if (/(اضيف|ضيف|اضافه|زود) (طالب|طالبه)/.test(all)) {
        if (location.hash !== '#/students') $('#main').innerHTML = '';
        location.hash = '#/students'; box.hidden = true;
        let tries = 0;
        const name = heard.match(/(?:اسمه|اسمها|إسمه|إسمها)\s+(.+)$/)?.[1];
        const t = setInterval(() => { const b = $('.add-student'); if (b || ++tries > 40) { clearInterval(t); b?.click(); if (b && name) $('.sheet [name=full_name]').value = name; } }, 100);
        return;
      }
      if (/^(مين )(اللي )?(ما ?دفعش|مدفعش|غاب|غايب)/.test(all)) {
        const list = await students(), d = todayISO();
        if (/غاب|غايب/.test(all)) {
          const ids = check(await sb.from('attendance').select('student_id').eq('session_date', d).eq('status', 'absent')).map(r => r.student_id);
          const names = list.filter(s => ids.includes(s.id)).map(s => s.full_name);
          return say(names.length ? 'الغايبين النهاردة: ' + names.join('، ') : 'مفيش حد متسجل غايب النهاردة');
        }
        const came = check(await sb.from('attendance').select('student_id').eq('session_date', d).eq('status', 'present')).map(r => r.student_id);
        const paid = check(await sb.from('lesson_payments').select('student_id').eq('session_date', d).eq('paid', true)).map(r => r.student_id);
        const names = list.filter(s => came.includes(s.id) && !paid.includes(s.id)).map(s => s.full_name);
        return say(names.length ? 'حضروا ولسه ما دفعوش: ' + names.join('، ') : 'مفيش حد من اللي حضروا النهاردة عليه فلوس');
      }
      if (/(^| )(اقفل|اسكت|خلاص كده)( |$)/.test(all)) return $('.ai-x').click();
      if (/(^| )(ارجع|رجعني)( |$)/.test(all) && !SECTIONS.some(x => x[2].test(all))) { box.hidden = true; return history.back(); }
      if (/كام (طالب|طلبه)|عدد (الطلبه|الطلاب)/.test(all)) return say(`عندك ${(await students()).length} طالب`);
      if (/كام حصه|حصص (ايه|كام)|عندي ايه/.test(all)) {
        const l = check(await sb.from('lessons').select('start_time, grade_level_id').eq('lesson_date', todayISO()).eq('cancelled', false).order('start_time'));
        return say(l.length ? `عندك النهاردة ${l.length} حصة: ` + l.map(x => `${GRADES.find(g => g.id === x.grade_level_id)?.name || 'حصة'} الساعة ${(x.start_time || '').slice(0, 5)}`).join('، ') : 'مفيش حصص النهاردة');
      }
      while (words.length && FILLER.test(words[0])) words.shift();
      const rest = words.join(' ');
      const list = (await students()).map(x => ({ ...x, name: x.full_name }));
      const parts = splitByNames(rest, list);
      if (parts.length > 1) {
        const bad = parts.map(x => doubt(x.rest)).find(Boolean);
        return bad ? say(bad) : await many(parts);
      }
      let matches = findByName(rest, list);
      const change = parseCommand('x ' + rest, [{ name: 'x' }]).change;
      const hasAction = Object.keys(change).length || /(^| )و?(اتصلت|كلمت|ابعت|واتساب|جاب|جابت)/.test(rest);
      const aboutSelected = !matches.length && words.length && words.every(w => KNOWN.test(w)) && hasAction;
      if (!matches.length && !aboutSelected) {
        // مفيش اسم طالب: يبقى غالباً عايز يدخل على قسم
        const found = SECTIONS.find(x => x[2].test(all));
        const asked = /رجع|دخل|ادخل|خش|ودي|روح|افتح|وري|ورن|اعرض|هات|طلع|عايز|عاوز|انقل|قسم|صفحه|شوف/.test(all) || words.length <= 2;
        if (found && asked) return open('#/' + found[0], found[1]);
        const close = similar(words, list);
        if (close.length) {
          pending = { change, list: close, wa: /واتساب|ابعت/.test(rest) };
          return say(`سمعت "${heard}". تقصد مين؟`, close.slice(0, 6).map((x, i) => `<button type="button" class="ghost ai-pick" data-i="${i}">${esc(x.full_name)}${tag(x.id)}</button>`).join(''));
        }
        return say(`سمعت "${heard}" ومفهمتش. قول تاني أو اختار القسم:`, `<div class="ai-chips">${SECTIONS.map(x => `<button type="button" class="ghost ai-go-to" data-to="${x[0]}">${x[1]}</button>`).join('')}</div>`);
      }
      if (aboutSelected) matches = sel ? [sel] : [];
      if (hasAction && matches.length) {
        // نشيل أجزاء الاسم ونتأكد إن الباقي كله مفهوم
        const names = matches.flatMap(x => norm(x.full_name).split(' '));
        const bad = doubt(words.filter(w => !names.includes(w) && !names.includes(plain(w))).join(' '));
        if (bad) return say(bad);
      }
      if (/(^| )و?(اتصلت|كلمت)/.test(rest)) change.called = true;
      if (/(^| )و?(جاب|جابت)( |$)/.test(rest) && !('score' in change)) return say(`سمعت "${heard}" بس مفهمتش الدرجة، قولها تاني`);
      if (!matches.length) return say('قول اسم الطالب الأول');
      if (matches.length > 1) {
        pending = { change, list: matches, wa: /واتساب|ابعت/.test(rest) };
        return say('في أكتر من طالب بالاسم ده، اختار:', matches.slice(0, 8).map((s, i) => `<button type="button" class="ghost ai-pick" data-i="${i}">${esc(s.full_name)}${tag(s.id)}</button>`).join(''));
      }
      await handle(matches[0], change, /واتساب|ابعت/.test(rest));
    } catch (e) { say(e.message || 'حصلت مشكلة، ومش متأكد إن كل حاجة اتسجلت'); }
  }

  // الزرار يتسحب لأي مكان، ومكانه بيتحفظ
  function place(x, y) {
    fab.style.left = Math.max(4, Math.min(innerWidth - 60, x)) + 'px';
    fab.style.top = Math.max(4, Math.min(innerHeight - 60, y)) + 'px';
    fab.style.bottom = 'auto';
  }
  let grab = null, dragged = false;
  fab.addEventListener('pointerdown', e => { const r = fab.getBoundingClientRect(); grab = { dx: e.clientX - r.left, dy: e.clientY - r.top, x: e.clientX, y: e.clientY }; dragged = false; fab.setPointerCapture(e.pointerId); });
  fab.addEventListener('pointermove', e => {
    if (!grab || (!dragged && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) < 8)) return;
    dragged = true; place(e.clientX - grab.dx, e.clientY - grab.dy);
  });
  const drop = () => {
    if (grab && dragged) try { localStorage.setItem('aiFab', JSON.stringify([parseFloat(fab.style.left), parseFloat(fab.style.top)])); } catch {}
    grab = null;
  };
  fab.addEventListener('pointerup', drop);
  fab.addEventListener('pointercancel', drop);
  try { const at = JSON.parse(localStorage.getItem('aiFab')); if (at) place(...at); } catch {}

  document.addEventListener('click', async e => {
    if (e.target.closest('.ai-fab') && dragged) { dragged = false; return; }
    if (e.target.closest('.ai-fab')) { return listen(); }
    if (e.target.closest('.ai-x')) { box.hidden = true; rec?.abort(); window.speechSynthesis?.cancel(); sel = pending = undo = null; out.innerHTML = ''; return; }
    if (e.target.closest('.ai-mic')) return listen();
    const pick = e.target.closest('.ai-pick');
    try {
      const to = e.target.closest('.ai-go-to');
      if (to) return open('#/' + to.dataset.to, to.textContent);
      if (pick && pending) return await handle(pending.list[Number(pick.dataset.i)], pending.change, pending.wa);
      if (e.target.closest('.ai-undo') && undo) { const u = undo; undo = null; await u(); say('رجعت آخر تسجيل', await card(sel)); box.classList.add('mini'); route(); }
    } catch (err) { say(err.message || 'حصلت مشكلة'); }
  });
  // المرحلة دي قبل معالج الفورم العام بتاع الموقع
  $('.ai-form').addEventListener('submit', e => { e.preventDefault(); e.stopPropagation(); const i = e.target.elements.t; const v = i.value; i.value = ''; run(v); });
  show();
})();
