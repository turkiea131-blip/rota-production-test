/* يصل التطبيق بخادم Google بدل الخادم المحلي، دون تغيير في app.js: يعترض طلبات /api فقط.
   مفتاح الجهاز يُحفظ كمفتاح لا يمكن استخراجه، ورمز الجلسة لا يعمل دون توقيعه. ما يُحفظ من البيانات على الجهاز مشفر، ويشرحه الجزء V6. */
(() => {
  if (top !== self) { document.documentElement.hidden = true; throw new Error('frame'); }
  const real = window.fetch.bind(window), URL_ = 'https://script.google.com/macros/s/' + window.ROTA_SERVER + '/exec', enc = new TextEncoder(); let skew = 0, seen = 0, top_ = 0; /* أحدث رقم حفظ رآه الجهاز: لا تُقبل قراءة أقدم منه */ const base = new Map(); // رقم نسخة آخر عرض لكل صفحة، لكشف تعارض الحفظ
  const shown = (p, at) => { const b = at || base; let q = p.split('?')[0], n = null; while (q.length > 4) { if (b.has(q)) { n = b.get(q); break; } q = q.replace(/\/[^/]*$/, ''); } return n ?? b.get('/api/bootstrap') ?? 0; };
  /* ---------- ما عُرض من قبل ----------
     fresh: قراءات وصلت مع رد الحفظ، تُستهلك مرة. kept: آخر رد لكل صفحة ورقم حفظه، وله نسخة مشفرة على الجهاز */
  const fresh = new Map(), kept = new Map(), flying = new Map(); let sure = 0, gen = 0;
  const day = () => new Date(Date.now() + skew + 108e5).toISOString().slice(0, 10), keep = (u, b, ep) => { if (kept.size > 40) drop([...kept].filter(([x]) => x !== BOOT).sort((a, b) => a[1].t - b[1].t)[0][0]); if (ep < top_) return; const k = { b, ep, t: Date.now(), at: Date.now(), d: day() }; kept.set(u, k); store(u, k); };
  /* رقم النسخة يتقدم عند تسليم البيانات للشاشة لا عند وصولها: قراءة في الخلفية لا تخفي تعارضًا عن نافذة تعديل مفتوحة. وساعة الخادم في bootstrap تُقدَّم بقدر عمر الرد */
  const given = new Map(), give = (u, b, ep, at) => { base.set(u.split('?')[0], ep); given.set(u, b); if (u === BOOT) { const x = /"user":\{"id":(\d+)/.exec(b); if (x && uid !== +x[1]) { uid = +x[1]; tell(); if (waits().length) soon(1500); } } return json(200, u === BOOT && at ? b.replace(/"now":(\d{13})/, (_, n) => '"now":' + (+n + Date.now() - at)) : overlay(u, b)); };
  /** تجهيز مسبق لا يُرسم: لا يُحسب عرضًا، فلا يتقدم رقم النسخة. وإن خالف ما على الشاشة يُبلَّغ التطبيق ليرسمه */
  const hush = (u, b) => { if (given.has(u) && plain(u, given.get(u)) !== plain(u, b)) emit('rota-fresh', u); return json(200, overlay(u, b)); };
  const old = u => { const k = kept.get(u); if (k && Date.now() - Math.max(k.t, k.ep === top_ ? sure : 0) < DAY) return k; if (k) drop(u); }, plus = (p, k, v) => p + (p.includes('?') ? '&' : '?') + k + '=' + v;
  const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  /* ---------- مفتاح الجهاز ورمز الجلسة ---------- */
  let dbp; const db = () => dbp ||= new Promise((ok, no) => { const r = indexedDB.open('rota-guide-live', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => ok(r.result); r.onerror = () => { dbp = null; no(r.error); }; }), mem = {};
  const get = async k => { try { const d = await db(); return await new Promise((ok, no) => { const r = d.transaction('k').objectStore('k').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); } catch { return mem[k]; } };
  const put = async (k, v) => { mem[k] = v; try { const d = await db(); await new Promise((ok, no) => { const t = d.transaction('k', 'readwrite'); v == null ? t.objectStore('k').delete(k) : t.objectStore('k').put(v, k); t.oncomplete = ok; t.onerror = () => no(t.error); }); } catch { /* تصفح خاص: يبقى في الذاكرة حتى الإغلاق */ } };
  /* ---------- V6: مخزن مشفر على الجهاز، وقائمة انتظار دائمة ----------
     البيانات تُشفّر AES-GCM بمفتاح يولّده المتصفح ولا يمكن استخراجه، وتُمسح عند الخروج أو إلغاء الجهاز أو انتهاء الجلسة، وبعد 24 ساعة دون تأكيد من الخادم.
     تعديل الخلية يُكتب في القائمة قبل أن يظهر، ويبقى فيها حتى يؤكده الخادم. لا يُحذف تعديل لم يُحفظ إلا بقرار المستخدم أو تسجيل الخروج. */
  const VIEW = '.2'; // إصدار قواعد العرض، كما في Code.gs: ما حُفظ على الجهاز بقواعد سابقة يُهمل ويُمسح
  const DAY = 864e5, KEEP = /^\/api\/(bootstrap|schedule\?.*|rotas(\/\d+)?|conflicts|backups)$/, BOOT = '/api/bootstrap';
  let ddb, akey = null, uid = null, booted = 0, off = false, okAt = 0, flight = 0, Q = [], last = null;
  const disk = () => ddb ||= new Promise((ok, no) => { const r = indexedDB.open('rota-guide-live-data', 1); r.onupgradeneeded = () => { for (const s of ['c', 'q', 'm']) r.result.createObjectStore(s); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked')); });
  const io = async (s, mode, f) => { const d = await disk(); return new Promise((ok, no) => { const t = d.transaction(s, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined), r = f(t.objectStore(s)); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error || new Error('disk')); }); };
  const aad = n => ({ additionalData: enc.encode(n) });
  const seal = async (n, o) => { const iv = crypto.getRandomValues(new Uint8Array(12)); return { iv, d: await crypto.subtle.encrypt({ name: 'AES-GCM', iv, ...aad(n) }, akey, enc.encode(JSON.stringify(o))) }; }, unseal = async (n, r) => JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: r.iv, ...aad(n) }, akey, r.d)));
  const every = async s => { const d = await disk(); return new Promise((ok, no) => { const l = [], r = d.transaction(s).objectStore(s).openCursor(); r.onsuccess = () => { const c = r.result; if (!c) return ok(l); l.push([c.key, c.value]); c.continue(); }; r.onerror = () => no(r.error); }); };
  const emit = (n, detail) => dispatchEvent(new CustomEvent(n, { detail })); let est; const tell = () => { est ||= setTimeout(() => { est = 0; emit('rota-state'); }, 30); };
  /** عند الفتح: يُفك ما حُفظ إلى ذاكرة الصفحة. أي عطل في المخزن يعيد التطبيق إلى العمل مباشرة مع الخادم */
  const ready = (async () => {
    try {
      let k = await io('m', 'readonly', s => s.get('key')); if (!k) { k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); try { await io('m', 'readwrite', s => s.add(k, 'key')); } catch { k = await io('m', 'readonly', s => s.get('key')); } } akey = k;
      if (!await get('tok')) await io('c', 'readwrite', s => s.clear());
      else { const m = await io('m', 'readonly', s => s.get('at')); if (m) { top_ = Math.max(top_, m.top); sure = m.sure; okAt = m.sure; }
        await Promise.all((await every('c')).map(async ([u, r]) => { try { const o = await unseal('c' + VIEW + u, r); if (Date.now() - Math.max(o.t, o.ep === top_ ? sure : 0) < DAY && o.at <= Date.now() + 6e4) return kept.has(u) || kept.set(u, o); } catch { /* مفتاح آخر أو تلف: يُهمل */ } await io('c', 'readwrite', s => s.delete(u)); })); }
      const l = []; for (const [id, r] of await every('q')) { try { const o = await unseal('q' + id, r); l.push({ ...o, id, send: 0 }); } catch { await io('q', 'readwrite', s => s.delete(id)); } } Q = [...l.sort((a, b) => a.id - b.id), ...Q];
    } catch (e) { akey = null; console.warn('disk', String(e)); }
  })();
  const stamp = () => { if (akey && Date.now() - (stamp.t || 0) > 5000) { stamp.t = Date.now(); io('m', 'readwrite', s => s.put({ top: top_, sure }, 'at')).catch(() => {}); } };
  const store = async (u, k) => { if (!akey || !KEEP.test(u)) return; const g = gen; try { const r = await seal('c' + VIEW + u, k); if (g !== gen || kept.get(u) !== k) return; await io('c', 'readwrite', s => s.put(r, u)); if (g !== gen) await io('c', 'readwrite', s => s.delete(u)); } catch { /* المخزن تحسين فقط */ } };
  const drop = u => { kept.delete(u); if (akey) io('c', 'readwrite', s => s.delete(u)).catch(() => {}); };
  /** يمسح البيانات المعروضة من الذاكرة والجهاز. التعديلات غير المحفوظة تبقى مشفرة لصاحبها */
  const forget = () => { fresh.clear(); kept.clear(); flying.clear(); sure = 0; gen++; stamp.t = 0; if (akey) io('c', 'readwrite', s => s.clear()).catch(() => {}); };
  /** انقطع الاتصال أثناء كتابة: ما عُرض يبقى صالحًا للعرض، ولا يُعتمد عليه دون سؤال الخادم */
  const doubt = () => { fresh.clear(); flying.clear(); gen++; sure = 0; for (const k of kept.values()) k.old = 1; };

  /* ---------- جدول المناوبات: أي فترة داخل فترة محفوظة تُشتق منها دون طلب ---------- */
  const span = u => /^\/api\/schedule\?from=([\d-]{10})&to=([\d-]{10})$/.exec(u);
  const derive = u => {
    const m = span(u); if (!m) return; const [, f, t] = m; let best = null, src; for (const [p] of kept) { const x = span(p), k = x && x[1] <= f && x[2] >= t && old(p); if (k && (!best || k.ep > best.ep)) { best = k; src = p; } } if (!best) return;
    const a = best.obj ||= JSON.parse(best.b), inn = d => d >= f && d <= t, cover = {}; for (const id in a.cover) { const l = a.cover[id].filter(x => inn(x.slice(-10))); if (l.length) cover[id] = l; }
    const has = new Map(Object.entries(cover).map(([id, l]) => [+id, new Set(l.map(x => x.slice(0, -10)))]));
    const columns = a.columns.filter(c => has.get(c.rota_id)?.has(String(c.division_id))).map(({ night, ...c }) => { const n = night && Object.entries(night).filter(([d]) => inn(d)); return n?.length ? { ...c, night: Object.fromEntries(n) } : c; });
    return { ...best, obj: undefined, src, b: JSON.stringify({ from: f, to: t, columns, shifts: a.shifts.filter(x => inn(x.date)), cover, rotas: a.rotas.filter(r => r.valid_from <= t && r.valid_to >= f) }) };
  };

  /* ---------- قائمة الانتظار ---------- */
  const mine = id => Q.filter(o => o.uid === uid && (id == null || o.rota === +id)), waits = id => mine(id).filter(o => !o.bad), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const putQ = async o => { const { id, send, ...v } = o, r = await seal('q' + id, v); await io('q', 'readwrite', s => s.put(r, id)); }, delQ = async o => { Q = Q.filter(x => x !== o); await io('q', 'readwrite', s => s.delete(o.id)); };
  /** ما يُعرض = آخر نسخة من الخادم + تعديلات هذا الجهاز التي لم تُحفظ بعد */
  const overlay = (u, b) => {
    const m = /^\/api\/rotas\/(\d+)$/.exec(u), l = m ? mine(m[1]) : []; if (!l.length) return b; const v = JSON.parse(b); if (v.rota.status !== 'draft') return b; v.wait = []; v.bad = [];
    for (const o of l) { const k = o.column_id + '|' + o.date; if (o.bad) { v.bad.push(k); continue; } v.shifts = v.shifts.filter(x => x.column_id !== o.column_id || x.date !== o.date); o.doctor_ids.forEach((d, pos) => v.shifts.push({ id: 0, column_id: o.column_id, date: o.date, pos, doctor_id: d, raw_name: null, match: 'manual' })); v.wait.push(k); } return JSON.stringify(v);
  };
  const mark = t => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } a = Math.imul(a ^ a >>> 16, 2246822507) ^ Math.imul(b ^ b >>> 13, 3266489909); b = Math.imul(b ^ b >>> 16, 2246822507) ^ Math.imul(a ^ a >>> 13, 3266489909); return ((b >>> 0).toString(36) + (a >>> 0).toString(36)).replace(/\d/g, d => 'ABCDEFGHIJ'[d]); };
  /** يطبق ما تغير فقط على النسخة المحفوظة. إن لم تطابق النتيجة بصمة الخادم تُهمل وتُقرأ الصفحة كاملة */
  const patch = (u, v, d, cells, ep) => {
    const at = new Set(cells.map(c => c.column_id + '|' + c.date)), o = {}; v.shifts = v.shifts.filter(x => !at.has(x.column_id + '|' + x.date)).concat(d.shifts.rows).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.column_id - b.column_id || a.pos - b.pos);
    for (const k of d.all) { o[k] = k in d.set ? d.set[k] : v[k]; if (o[k] === undefined) return false; } if (mark(JSON.stringify(o.shifts)) !== d.shifts.mark) return false; keep(u, JSON.stringify(o), ep); return true;
  };
  let pumping = null, timer = 0, tries = 0; const soon = ms => { clearTimeout(timer); timer = setTimeout(pump, ms); };
  const pump = () => pumping ||= (async () => {
    await ready; let go = 1; while (go && waits().length) go = await batch(); if (!waits().length) tries = 0; else soon(Math.min(6e4, 2000 * 2 ** Math.min(tries++, 5)));
  })().catch(e => { console.warn('sync', String(e)); soon(5000); }).finally(() => { pumping = null; tell(); });
  /** تعديلان على الخلية نفسها يصبحان واحدًا: من أول قيمة رآها المستخدم إلى آخر اختيار */
  const merge = async () => { const at = new Map(); for (const o of waits()) { const k = [o.rota, o.column_id, o.date].join('|'), p = at.get(k); if (p) { o.was = p.was; o.tried = [...p.tried || [], ...o.tried || []]; await putQ(o); await delQ(p); } at.set(k, o); } };
  const batch = async () => {
    await merge(); const rota = waits()[0].rota, ops = waits(rota).slice(0, 40), u = '/api/rotas/' + rota, who = uid, k = kept.get(u), v = k && !k.old && JSON.parse(k.b), have = v && Object.fromEntries(Object.entries(v).filter(([x]) => x !== 'shifts').map(([x, y]) => [x, mark(JSON.stringify(y))])), t0 = Date.now(); for (const o of ops) o.send = 1; tell(); let o; const free = () => { for (const x of ops) x.send = 0; };
    const cells = ops.map(({ column_id, date, doctor_ids, was, tried = [] }) => ({ column_id, date, doctor_ids, was, tried })); // ما سيُرسل الآن قد يصل ويضيع رده، فيُسجَّل قبل الإرسال
    try { for (const x of ops) if (!x.tried?.some(y => same(y, x.doctor_ids))) { x.tried = [...x.tried || [], x.doctor_ids]; await putQ(x); } } catch { free(); return 0; }
    try { o = await ask('POST', u + '/cells', JSON.stringify({ cells, have: have || undefined }), have ? null : ['_x', encodeURIComponent(u)]); } catch { free(); return 0; }
    if (who !== uid) { free(); return 0; } if (o.st === 401) { free(); return 0; } if (o.e === 'arrived') { free(); return 1; } if (o.e && o.e !== 'bad') { free(); return 0; }
    let b = {}; try { b = JSON.parse(o.b); } catch { /* رد دون محتوى */ }
    if (o.st === 404 && b.error === 'غير موجود') b = { r: await singles(u, cells) }; // خادم أقدم أثناء النشر
    const res = b.r || cells.map(() => ({ r: 'error', error: b.error || 'رفض الخادم التعديل' })), good = [], bad = []; if (res.length !== ops.length) { free(); return 0; }
    for (const [i, x] of ops.entries()) { const r = res[i]; x.send = 0; if (r.r === 'wait') continue; if (r.r === 'ok' || r.r === 'same') { good.push(x); await delQ(x); } else { for (const y of mine(rota)) if (y !== x && y.bad && y.column_id === x.column_id && y.date === x.date) await delQ(y); x.bad = r.r === 'conflict' ? { cell: r.cell } : { error: r.error }; bad.push(x); await putQ(x); } }
    if (good.length) { drop('/api/rotas'); drop('/api/conflicts'); } last = { wait: Date.now() - Math.min(...ops.map(x => x.at)), send: Date.now() - t0, server: o.ms?.[0], n: ops.length };
    const mod = kept.get(u); if (b.d && v && mod === k ? !patch(u, v, b.d, cells, o.ep) : !o.x) { drop(u); await load(u).catch(() => {}); } else if (!b.d) take(o);
    emit('rota-cells', { rota, good, bad }); return res.some(r => r.r === 'wait') ? 0 : 1;
  };
  /** خادم لا يعرف المزامنة المجمعة: تعديل تعديل، مع مقارنة ما كان في الخلية قبل كل كتابة، ثم كشف التعارض القديم */
  const singles = async (u, cells) => { const l = []; for (const c of cells) { try { const g = await ask('GET', u), v = JSON.parse(g.b), now = v.shifts.filter(x => x.column_id === c.column_id && x.date === c.date).map(x => x.doctor_id ?? x.raw_name); base.set(u, g.ep); if (same(now, c.doctor_ids)) { l.push({ r: 'same' }); continue; } if (![c.was, ...c.tried].some(x => same(x, now))) { l.push({ r: 'conflict', cell: now }); continue; } const o = await ask('PUT', u + '/cell', JSON.stringify({ column_id: c.column_id, date: c.date, doctor_ids: c.doctor_ids })); l.push(o.st === 200 ? { r: 'ok' } : o.e ? { r: 'wait' } : { r: 'error', error: JSON.parse(o.b).error }); } catch { l.push({ r: 'wait' }); } } drop(u); return l; };
  const flush = async id => { for (let i = 0; i < 3 && waits(id).length; i++) { clearTimeout(timer); await pump(); if (off) break; } return !waits(id).length; };
  window.ROTA_LF = {
    /** رقم الحفظ ep تقدم من جهاز آخر: تُقرأ الصفحات المعروضة الأقدم منه في الخلفية، ولا تُرسم إلا إن اختلفت. ما تأجل رسمه يُعاد في السؤال التالي. تعيد صحيحًا إن وُجد جديد */
    check(paths) {
      const l = paths.map(p => '/api' + p).filter(u => kept.has(u)), late = l.filter(u => kept.get(u).ep < top_ && !flying.has(u)); if (waits().some(o => o.send)) return false; // حفظ هذا الجهاز في الطريق، ورده يحمل الجديد
      if (late.length) again(late[0], late.length > 1 ? ['_x', encodeURIComponent(late.slice(1).join(','))] : null, kept.get(late[0]));
      for (const u of l) if (!late.includes(u) && kept.get(u).ep === top_ && given.has(u) && given.get(u) !== kept.get(u).b) emit('rota-fresh', u); return late.length > 0;
    },
    /** يعيد: 1 دخل القائمة، 0 لا تغيير، null لا مخزن دائم فيُستخدم الحفظ المباشر */
    /** أرقام النسخ المعروضة الآن، تحفظها نافذة التعديل لحظة فتحها وترسلها مع الحفظ */
    view: () => new Map(base),
    async cell(rota, c, text) {
      await ready; if (!akey || uid == null) return null; const at = x => x.rota === rota && x.column_id === c.column_id && x.date === c.date;
      for (const x of mine(rota).filter(x => x.bad && at(x))) await delQ(x); const p = waits(rota).filter(x => at(x) && !x.send).at(-1), cur = waits(rota).filter(at).at(-1); if (!p && same(c.was, c.doctor_ids)) return 0;
      const o = { id: Math.max(Date.now(), (Q.at(-1)?.id || 0) + 1), uid, rota, ...c, was: p ? p.was : cur ? cur.doctor_ids : c.was, tried: p?.tried || [], text, at: Date.now() }; if (p && !o.tried.length && same(o.was, o.doctor_ids)) { await delQ(p); tell(); return 1; }
      try { await putQ(o); } catch { return null; } Q.push(o); if (p) await delQ(p); tell(); soon(0); return 1;
    },
    async retry(id, force) { const o = Q.find(x => x.id === id); if (!o) return; if (o.bad?.cell && force) { o.was = o.bad.cell; o.tried = []; } delete o.bad; o.at = Date.now(); await putQ(o); tries = 0; tell(); soon(0); },
    async discard(id) { const o = Q.find(x => x.id === id); if (o && !o.send) await delQ(o); tell(); },
    now() { tries = 0; soon(0); }, flush, state: () => ({ wait: waits(), bad: mine().filter(o => o.bad), off, busy: flight > 0 || !!pumping, at: okAt, last, disk: !!akey }),
    async clear() { Q = Q.filter(o => o.uid !== uid); if (akey) { const l = (await every('q')).map(x => x[0]).filter(i => !Q.some(o => o.id === i)); await io('q', 'readwrite', s => { for (const i of l) s.delete(i); }); } forget(); uid = null; tell(); }
  };
  addEventListener('online', () => { tries = 0; soon(0); if (live) { live.miss = 0; live.go(); } }); addEventListener('offline', () => { off = true; tell(); }); document.addEventListener('visibilitychange', () => { if (!document.hidden && Q.length) { tries = 0; soon(0); } });
  /* ---------- إرسال موقّع ---------- */
  async function send(m, p, b, wait, s, n) {
    const [dev, k] = await Promise.all([get('dev'), get('tok')]), r = { v: 1, m, p, b: b ?? null, ua: navigator.userAgent, t: Date.now() + skew };
    if (dev) { r.d = dev.id; r.n = n || nonce(); r.k = k || null; r.s = m === 'GET' ? (p === '/api/ping' ? 0 : top_) : s; r.g = b64(await crypto.subtle.sign('HMAC', dev.key, enc.encode([1, r.t, r.n, m, p, r.k || '', r.s || 0, hex(await crypto.subtle.digest('SHA-256', enc.encode(r.b || '')))].join('\n')))); }
    const a = await real(URL_, { method: 'POST', body: JSON.stringify(r), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, credentials: 'omit', cache: 'no-store', redirect: 'follow', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(wait) });
    return { o: JSON.parse(await a.text()), k };
  }
  const nonce = () => b64(crypto.getRandomValues(new Uint8Array(16)));
  /** حفظ انقطع رده: قد يكون الخادم نفّذه. إعادة الطلب نفسه تحمل الرقم نفسه، فلا ينفذه الخادم مرتين */
  const unsure = new Map();
  const nap = ms => new Promise(r => setTimeout(r, ms));
  async function ask(m, p, b, x, at) {
    let to = p; for (let i = 0; x && i < x.length; i += 2) if (to.length + x[i + 1].length < 1900) to = plus(to, x[i], x[i + 1]); let o, k, err; const s = shown(p, at), W = m !== 'GET', id = W && [m, p, b].join('\n'), old = W && unsure.get(id), n = W && (old && Date.now() - old.t < 6e5 ? old.n : nonce()); let again = W && old?.n === n; const signed = W && !!await get('dev');
    // يعاد الإرسال فقط حين لم يُنفذ شيء: قراءة تعذرت، أو خادم مشغول، أو ساعة جهاز غير مضبوطة. الحفظ الذي انقطع رده يُعاد برقمه نفسه، فينفَّذ مرة واحدة
    for (let i = 0; i < 4; i++) {
      try { flight++; tell(); ({ o, k } = await send(m, to, b, W ? (i ? 25000 : 45000) : 30000, s, n).finally(() => { flight--; tell(); })); err = null; off = false; } catch (e) { err = e; off = true; if (W) { again = true; if (signed) unsure.set(id, { n, t: old?.n === n ? old.t : Date.now() }); } if ((W && !signed) || i > (W ? 0 : 1) || !navigator.onLine) break; await nap(700 * (i + 1)); continue; }
      if (o.e === 'clock' && i < 2) { skew = o.now - Date.now(); continue; } if (o.e === 'busy') { await nap(800 * (i + 1) + Math.random() * 600); continue; } break;
    }
    if (err) { if (signed && W) throw Object.assign(err, { unsure: true }); throw err; }
    if (W && o.e !== 'busy' && o.e !== 'clock') unsure.delete(id);
    if (o.e === 'replay' && again) o.e = 'arrived'; // وصل الطلب الأول ونُفذ أو رُفض، والرد هو الذي ضاع
    if (o.st && o.ep > top_) top_ = o.ep; if (o.st === 200 && o.ep === top_) { sure = okAt = Date.now(); stamp(); tell(); }
    if (o.st === 401) { forget(); uid = null; }
    if (o.dev) await put('dev', { id: o.dev.id, key: await crypto.subtle.importKey('raw', enc.encode(o.dev.key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']) });
    // رد متأخر برمز قديم لا يمسح رمزًا أحدث
    if ('tok' in o && (o.tok || (await get('tok')) === k)) await put('tok', o.tok || null);
    return o;
  }
  const MSG = { busy: [503, 'الخادم مشغول الآن. حاول بعد لحظات'], setup: [503, 'لم يكتمل إعداد الخادم بعد'], engine: [503, 'تعذر تشغيل الخادم. حاول بعد قليل'], clock: [400, 'وقت الجهاز غير صحيح. اضبط الساعة ثم أعد المحاولة'], arrived: [409, 'وصل طلبك إلى الخادم وانقطع الرد. حُدّثت البيانات، فتأكد من ظهور التعديل قبل إعادته'], replay: [409, 'سبق تنفيذ هذا الطلب'], conflict: [409, 'عدّل مستخدم آخر هذا السجل بعد فتحك له، فلم يُحفظ تعديلك. حُدّثت البيانات، راجعها ثم أعد التعديل'] };
  const json = (st, o) => new Response(typeof o === 'string' ? o : JSON.stringify(o), { status: st, headers: { 'Content-Type': 'application/json' } });
  window.fetch = async (u, opt = {}) => {
    if (typeof u !== 'string' || !u.startsWith('/api/')) return real(u, opt);
    if (!window.ROTA_SERVER) return json(503, { error: 'لم يُربط الموقع بالخادم بعد' });
    const m = opt.method || 'GET'; let b = opt.body;
    if (u.startsWith('/api/import')) { try { if (b.size > 15 * 2 ** 20) return json(413, { error: 'حجم الملف أكبر من المسموح (15 م.ب)' }); b = await (await import('./pdf-reader.js')).read(await b.arrayBuffer()); } catch (e) { if (/fetch|import|load/i.test(e.message)) throw e; return json(422, { error: e.message }); } }
    if (u === '/api/device-status') { const d = seen + Math.min(6000, EVERY * 6) - Date.now(); if (d > 0) await nap(d); seen = Date.now(); }
    const also = opt.also?.length ? ['_x', encodeURIComponent(opt.also.map(p => '/api' + p).join(','))] : null, G = m === 'GET';
    await ready;
    if (G && opt.peek) return reply(await ask(m, u), m, u); // نظرة على الصلاحية فقط: لا تُعد قراءة للصفحة، فيبقى كشف التعارض للنموذج المفتوح على ما عُرض فيه
    if (G) {
      const pass = opt.quiet ? hush : give, f = fresh.get(u); if (f) { fresh.delete(u); if (f.ep === top_ && Date.now() - f.t < 1e4) return pass(u, f.b, f.ep, f.t); }
      const k = old(u) || derive(u), on = r => pass(u, r.b, r.ep, r.at), first = u === BOOT && !booted; if (u === BOOT) booted = 1; if (k && opt.local) return on(k);
      // ما عُرض من قبل يظهر فورًا، ثم يُسأل الخادم هل تغير. لا يُسأل إن أكد الرقم نفسه قبل ثوانٍ
      const known = k && !k.old && k.ep === top_ && k.d === day(); if (k && (opt.swr || first)) { if (!known || Date.now() - sure > 8000) again(u, also, k); return on(k); }
      if (known && Date.now() - sure < 3000) return on(k);
      try { const r = await load(u, also, k?.src ? null : k); return r.b != null ? on(r) : reply(r.o, m, u); } catch (e) { if (!k) throw e; return on(k); } // لا اتصال: آخر نسخة مؤكدة، والحالة ظاهرة أعلى الشاشة
    }
    // عملية على جدول له تعديلات في الانتظار: تُحفظ التعديلات أولًا، فلا يُعتمد أو يُغيّر جدول ناقص
    const rt = /^\/api\/rotas\/(\d+)/.exec(u)?.[1], src = /"clone_id":(\d+)/.exec(typeof b === 'string' ? b : '')?.[1] || rt; if (src && waits(src).length) { if (!await flush(src)) return json(409, { error: 'لهذا الجدول تعديلات لم تُحفظ على الخادم بعد. انتظر اكتمال المزامنة ثم أعد المحاولة' }); }
    let o; try { o = await ask(m, u, b, also, opt.at); } catch (e) { doubt(); if (e.unsure) return json(503, { error: 'لم يصل تأكيد الحفظ. تحقق من الشبكة ثم اضغط مرة أخرى دون تغيير البيانات، ولن يُسجَّل مرتين', offline: true }); throw e; }
    if (u === '/api/logout' && o.st === 200) await window.ROTA_LF.clear(); else if (u !== '/api/device-status' || o.st !== 200 || 'tok' in o) forget(); take(o); if (o.st === 200 && !/log|device|claim|password/.test(u)) emit('rota-warm'); return reply(o, m, u);
  };
  const plain = (u, b) => u === BOOT ? b.replace(/"now":\d+/, '') : b;
  /** يعيد ما اختلف عما كان لدى الجهاز */
  const take = o => { const l = []; for (const [p, b] of o.x || []) { const was = kept.get(p) || derive(p); fresh.set(p, { b, ep: o.ep, t: Date.now() }); keep(p, b, o.ep); if (was && plain(p, was.b) !== plain(p, b)) l.push(p); } return l; };
  /** سؤال في الخلفية عن صفحة معروضة، ثم إبلاغ التطبيق بما تغير */
  const again = (u, also, k) => {
    // قراءة في الطريق تحمل الصفحة نفسها. قد يكون طالبها رسمًا أُهمل بعد أن حل هذا محله، فيُبلَّغ التطبيق هنا أيضًا إن خالفت ما عُرض
    if (flying.has(u) && !also) return void flying.get(u).then(r => { if (r.b != null && plain(u, r.b) !== plain(u, k.b)) emit('rota-fresh', u); }).catch(() => {}); const p = k.src || u, w = kept.get(p);
    load(p, also, w).then(r => { if (r.b != null) { if (w && plain(p, r.b) !== plain(p, w.b)) emit('rota-fresh', u); } else if (r.o.st === 401) emit('rota-fresh', BOOT); else if (r.o.st >= 400 && r.o.st < 500) { drop(p); emit('rota-fresh', u); } }).catch(() => {});
  };
  const who_ = b => /"user":(\{[^}]*\})/.exec(b)?.[1];
  /** قراءة واحدة لكل عنوان في الوقت نفسه. تعيد النص، من الذاكرة إن أكد الخادم أنه لم يتغير */
  const load = (u, also, k) => {
    if (flying.has(u)) return flying.get(u); const g = gen, ls = also ? decodeURIComponent(also[1]).split(',') : [], can = x => x && !x.old && x.d === day(), q = []; if (can(k) && ls.every(p => { const x = kept.get(p) || derive(p); return can(x) && x.ep === k.ep; })) q.push('_e', k.ep + VIEW); if (also) q.push(...also);
    const p = (async () => {
      let o = await ask('GET', u, null, q); if (o.same) { k.t = Date.now(); return { o, b: k.b, ep: k.ep, at: k.at }; }
      if (o.e || o.st !== 200 || o.b64) return { o, b: null }; let ch; if (g === gen) { const w = u === BOOT && kept.get(u); if (w && who_(w.b) !== who_(o.b)) forget(); /* تغيرت صلاحيات الحساب: لا يبقى ما عُرض بالصلاحية السابقة */ keep(u, o.b, o.ep); ch = take(o); for (const x of ch) emit('rota-fresh', x); } return { o, b: o.b, ep: o.ep, at: Date.now() };
    })().finally(() => { if (flying.get(u) === p) flying.delete(u); }); flying.set(u, p);
    // ما طُلب مع هذه القراءة لا يُطلب مرة أخرى وهي في الطريق
    for (const q of ls) if (!flying.has(q)) { const w = p.then(r => { const c = r.o.same && (old(q) || derive(q)); if (c) { if (flying.get(q) === w) flying.delete(q); return { o: r.o, b: c.b, ep: c.ep, at: c.at }; } const f = fresh.get(q); if (flying.get(q) === w) flying.delete(q); return f && f.ep === top_ && g === gen ? { o: { st: 200 }, b: f.b, ep: f.ep, at: f.t } : load(q); }, e => { if (flying.get(q) === w) flying.delete(q); throw e; }); w.catch(() => {}); flying.set(q, w); }
    return p;
  };
  const reply = (o, m, u) => {
    if (o.e) { const [st, t] = MSG[o.e] || (m !== 'GET' && /^drive/.test(o.e) ? [503, 'تعذر الحفظ على الخادم الآن، ولم يُسجَّل أي تغيير. حاول بعد قليل'] : [500, 'حدث خطأ في الخادم']); return json(st, { error: t, stale: o.e === 'conflict' ? 1 : o.e === 'arrived' ? 2 : false }); }
    if (o.b64) return new Response(Uint8Array.from(atob(o.b64), c => c.charCodeAt(0)), { headers: { 'Content-Type': o.type, 'X-Name': o.name || '' } });
    return json(o.st, o.b);
  };
  /* ---------- التحديث بين الأجهزة: سؤال خفيف بدل البث المباشر ---------- */
  /* كل 4 ثوانٍ أثناء الاستخدام أو وصول تعديلات، و16 بعد دقيقتين دون لمس، و120 بعد عشر دقائق، ولا سؤال والتطبيق مخفي. تعذر الاتصال يباعد السؤال حتى دقيقة.
     السرعة الكاملة فقط مع خادم يعلن (lite) أن سؤاله لا يستهلك حصة الإعدادات اليومية. مع خادم أقدم: كل 20 ثانية كما كان */
  let live = null; const EVERY = window.ROTA_PING || 4000;
  window.EventSource = class {
    constructor() { live?.close(); live = this; this.readyState = 1; this.l = {}; this.used = Date.now(); this.pend = null; this.lite = 1; this.vis = () => { this.used = Date.now(); if (!document.hidden) this.go(); }; this.miss = 0; this.act = () => { const slow = this.gap() > this.base(); this.used = Date.now(); if (slow && !this.miss) this.go(); }; document.addEventListener('visibilitychange', this.vis); for (const n of ['pointerdown', 'keydown', 'wheel']) addEventListener(n, this.act, { passive: true }); this.plan(); }
    addEventListener(n, f) { this.l[n] = f; }
    base() { return this.lite ? EVERY : EVERY * 5; }
    gap() { const i = Date.now() - this.used, b = this.base(); return Math.max(b, i > 6e5 ? EVERY * 30 : i > 12e4 ? EVERY * 4 : 0, this.miss && Math.min(EVERY * 15, b * 2 ** this.miss)); }
    plan() { clearTimeout(this.t); if (this.readyState === 1) this.t = setTimeout(() => this.go(), this.gap()); }
    async go() {
      if (this.busy || this.readyState !== 1) return; clearTimeout(this.t); if (document.hidden) return this.plan(); this.busy = true;
      try { const o = await ask('GET', '/api/ping'); if (this.readyState !== 1) return; if (o.st === 401) { this.l.bye?.({ data: '0' }); return; } this.miss = o.st === 200 ? 0 : this.miss + 1; if (o.st === 200) { this.lite = o.lite; if (this.onmessage?.({ data: String(o.rev) })) this.used = Math.max(this.used, Date.now() - 6e4); /* تعديلات تصل الآن: يبقى السؤال سريعًا */ if (this.pend != null && o.pend > this.pend) this.l.device?.({ data: '1' }); this.pend = o.pend; } } catch { this.miss++; /* انقطاع عابر: السؤال التالي يعيد المحاولة */ } finally { this.busy = false; this.plan(); }
    }
    close() { this.readyState = 2; clearTimeout(this.t); document.removeEventListener('visibilitychange', this.vis); for (const n of ['pointerdown', 'keydown', 'wheel']) removeEventListener(n, this.act); }
  };
})();
