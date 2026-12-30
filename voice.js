// Parses Egyptian-Arabic commands like: "محمد حضر وجاب خمسه من عشره ودفع"
(function(root){
  const norm = s => s.replace(/[\u064B-\u0652]/g,'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي')
    .replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\s+/g,' ').trim()
    .replace(/(^| )(و?)ما (دفعت?ش|حضرت?ش|جاش|جتش)(?= |$)/g,'$1$2ما$3');
  const nums = {'صفر':0,'واحد':1,'اتنين':2,'اثنين':2,'تلاته':3,'ثلاثه':3,'اربعه':4,'خمسه':5,'سته':6,'سبعه':7,'تمانيه':8,'ثمانيه':8,'تسعه':9,'عشره':10,'حداشر':11,'اتناشر':12,'تلتاشر':13,'اربعتاشر':14,'خمستاشر':15,'ستاشر':16,'سبعتاشر':17,'تمنتاشر':18,'تسعتاشر':19,'عشرين':20};
  const num = w => w in nums ? nums[w] : (/^\d+(\.\d+)?$/.test(w) ? Number(w) : null);
  function parse(text, students){
    const t = norm(text), words = t.split(' ');
    // Longest name prefix said at the start wins; several hits means ambiguous.
    let best = 0, hits = [];
    for (const s of students){
      const n = norm(s.name).split(' '); let k = 0;
      while (k < n.length && n[k] === words[k]) k++;
      if (k > best){ best = k; hits = [s]; } else if (k && k === best) hits.push(s);
    }
    const change = {};
    const rest = words.slice(best);
    const has = list => rest.some(w => list.includes(w.replace(/^و/,'')) || list.includes(w));
    if (has(['غاب','غابت','غايب','غايبه','محضرتش','ماحضرتش','مجتش','ماجتش','محضرش','ماحضرش','مجاش','ماجاش'])) change.present = false;
    else if (has(['حضر','حضرت','جه','جت','موجود'])) change.present = true;
    if (has(['مدفعش','مادفعش','مدفعتش','مادفعتش'])) change.paid = false;
    else if (has(['دفع','دفعت'])) change.paid = true;
    const i = rest.findIndex(w => ['جاب','وجاب','جابت','وجابت'].includes(w));
    if (i >= 0){
      const score = num(rest[i+1] || '');
      if (score !== null){
        change.score = score;
        if (rest[i+2] === 'من'){ const m = num(rest[i+3] || ''); if (m) change.max_score = m; }
      }
    }
    return { matches: hits, change };
  }
  root.parseCommand = parse;
  if (typeof module !== 'undefined') module.exports = parse;
})(typeof window !== 'undefined' ? window : globalThis);
