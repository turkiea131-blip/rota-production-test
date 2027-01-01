/* النواة المشتركة بين الخادم والمتصفح: التواريخ، أوقات المناوبات، توحيد الأسماء. لا تعتمد على أي بيئة. */

export const DAY = 1440;
export const MORNING = 450; // 07:30

/* ---------- التواريخ: نصوص YYYY-MM-DD بتوقيت الرياض (UTC+3 ثابت) ---------- */
const pad = n => String(n).padStart(2, '0');
export const toDate = iso => new Date(iso + 'T00:00:00Z');
export const isoOf = d => d.toISOString().slice(0, 10);
export const addDays = (iso, n) => isoOf(new Date(toDate(iso).getTime() + n * 864e5));
export const weekday = iso => toDate(iso).getUTCDay(); // 0 الأحد
export const isWeekend = iso => { const d = weekday(iso); return d === 5 || d === 6; };
export const isISO = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(toDate(s)) && isoOf(toDate(s)) === s;
export const weekStart = iso => addDays(iso, -weekday(iso)); // الأسبوع يبدأ الأحد
export const monthRange = iso => {
  const [y, m] = iso.split('-').map(Number);
  return [`${y}-${pad(m)}-01`, isoOf(new Date(Date.UTC(y, m, 0)))];
};
export const addMonths = (iso, n) => { const [y, m] = iso.split('-').map(Number); return isoOf(new Date(Date.UTC(y, m - 1 + n, 1))); };
export function* days(from, to) { for (let d = from; d <= to; d = addDays(d, 1)) yield d; }
export const dayDiff = (a, b) => Math.round((toDate(b) - toDate(a)) / 864e5);
/** الآن في الرياض: {date, min} */
export function riyadhNow(ms = Date.now()) {
  const d = new Date(ms + 3 * 36e5);
  return { date: isoOf(d), min: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

/* ---------- الأوقات بالدقائق. 23:59 تعني نهاية اليوم = 1440 ---------- */
export function parseHM(s) {
  const m = /^(\d{1,2}):?(\d{2})$/.exec(String(s).trim());
  if (!m || +m[1] > 24 || +m[2] > 59) return null;
  return +m[1] * 60 + +m[2];
}
export const fmtMin = m => m == null ? '—' : m === DAY ? '23:59' : `${pad(Math.floor((m % DAY) / 60))}:${pad(m % 60)}`;
export const dbMin = m => m == null ? null : m;

/** مدى مناوبة عمود في تاريخ معين، بالدقائق من بداية ذلك التاريخ. النهاية قد تتجاوز 1440 إذا امتدت لليوم التالي. */
export function shiftRange(col, date) {
  const we = isWeekend(date);
  const s = we ? col.we_start : col.wd_start;
  let e = we ? col.we_end : col.wd_end;
  if (s == null || e == null) return null;
  if (e === DAY - 1) e = DAY;
  if (e <= s) e += DAY;
  return { start: s, end: e };
}
/** المدى الفعلي: col.night يحسبه الخادم (nightEnds) لكل يوم امتدت فيه المناوبة بعد 23:59، فلا يعيد المتصفح الحساب بقاعدة مختلفة. */
export function effectiveRange(col, date) {
  const r = shiftRange(col, date), e = col.night?.[date];
  return r && e ? { start: r.start, end: e, extended: true } : r;
}
/** حالة مناوبة بالنسبة للحظة معينة: now | next | done */
export function shiftState(col, date, now) {
  const r = effectiveRange(col, date);
  if (!r) return 'unknown';
  const t = dayDiff(date, now.date) * DAY + now.min;
  return t < r.start ? 'next' : t < r.end ? 'now' : 'done';
}
export const hoursOf = (col, date) => { const r = effectiveRange(col, date); return r ? (r.end - r.start) / 60 : 0; };

/* ---------- تمديد الليل حتى 07:30 ---------- */
export const lineKey = title => String(title || '').toLowerCase().replace(/[^a-z0-9\u0621-\u064a]+/g, ' ').trim();
/** هل ينطبق التمديد على هذا الخط؟ قرار الخط أولًا، ثم إعداد القسم. خطوط الإحالات ليست مناوبة ليلية فلا يشملها إعداد القسم. */
export const nightOn = (col, deptOn, rule) => rule === 'on' || (rule !== 'off' && !!deptOn && !/ref+er+al/i.test(col.division_name || ''));
/**
 * نهاية كل مناوبة ممتدة: 07:30 صباح الغد، أو بداية المناوبة التالية في الموقع نفسه أيهما أسبق. تمتد فقط المنتهية 23:59.
 * rows: [{c, date}] كل خطوط الأيام السارية (ومعها اليوم التالي للفترة). on(c): هل ينطبق التمديد. يعيد Map: ‏c.id+date ← النهاية بالدقائق.
 * المناوبة التالية: الخط نفسه (ولو في جدول الشهر الجديد)، أو خط آخر بالتخصص والمسمى والمبنى نفسه، كخط ليلي مستقل.
 */
export function nightEnds(rows, on) {
  const out = new Map(), by = new Map(), k = (dv, d) => dv + '|' + d, post = c => dutyLabel(c.title).replace(' المسائي', '');
  for (const x of rows) (by.get(k(x.c.division_id, x.date)) || by.set(k(x.c.division_id, x.date), []).get(k(x.c.division_id, x.date))).push(x.c);
  const same = (a, b) => a.id === b.id || ((a.building || '') === (b.building || '') && post(a) === post(b)) || (a.rota_id !== b.rota_id && lineKey(a.title) === lineKey(b.title));
  for (const { c, date } of rows) {
    const r = shiftRange(c, date); if (!r || r.end !== DAY || !on(c)) continue;
    let end = DAY + MORNING;
    for (const o of [0, 1]) for (const n of by.get(k(c.division_id, addDays(date, o))) || []) {
      if ((!o && n.id === c.id) || !same(c, n)) continue; const g = shiftRange(n, addDays(date, o)); if (!g) continue;
      if (g.end + o * DAY > DAY) end = Math.min(end, Math.max(DAY, g.start + o * DAY));
    }
    if (end > DAY) out.set(c.id + date, end);
  }
  return out;
}
/** مجموع ساعات فترات متداخلة دون تكرار: [[start,end],...] بالدقائق المطلقة */
export function unionMinutes(list) {
  let sum = 0, end = -Infinity;
  for (const [s, e] of [...list].sort((a, b) => a[0] - b[0])) { if (e > end) { sum += e - Math.max(s, end); end = e; } }
  return sum;
}

/* ---------- الأسماء ---------- */
/** المفتاح الآمن للمطابقة التلقائية: يوحّد الحالة والمسافات و«Al» واللقب ولواحق الدرجة فقط، ولا يغيّر هجاء الاسم. */
export function nameKey(raw) {
  let s = String(raw || '').toUpperCase().replace(/[\u200e\u200f]/g, '').replace(/^\s*DR\b\.?\s*/, '');
  s = s.replace(/\bAL[\s-]+(?=[A-Z])/g, 'AL');
  s = s.replace(/\s*-\s*[A-Z0-9 ]{0,8}$/, '');           // -r3 ، - trauma ، -MSU
  s = s.replace(/\s+(R\d|F\d)(\s+ROT)?\s*$/, '');        // R5 ، r4 rot
  return s.replace(/[^A-Z0-9\u0621-\u064a ]/g, ' ').replace(/\s+/g, ' ').trim();
}
const VAR = { MOHD: 'MOHAMMED', MOHAMMAD: 'MOHAMMED', MOHAMED: 'MOHAMMED', MOHAMMD: 'MOHAMMED', MUHAMMAD: 'MOHAMMED', MOAHMMED: 'MOHAMMED', AHMAD: 'AHMED', KHALED: 'KHALID', SARA: 'SARAH', NORA: 'NORAH', YOUSUF: 'YOUSEF', YUSUF: 'YOUSEF' };
const loose = raw => nameKey(raw).split(' ').map(w => VAR[w] || w).map(w => w.replace(/^AL(?=.{3})/, '').replace(/EE|IY/g, 'I').replace(/OU|OO/g, 'U').replace(/(.)\1/g, '$1'));
/** مفتاح واسع لاقتراح المتشابه فقط: يوحّد هجاء Mohd/Mohammed ونحوها. لا يُستخدم للربط أو الدمج */
export const looseKey = raw => loose(raw).join(' ');
export function lev(a, b) {
  const p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let d = p[0]; p[0] = i;
    for (let j = 1; j <= b.length; j++) { const t = p[j]; p[j] = Math.min(p[j] + 1, p[j - 1] + 1, d + (a[i - 1] === b[j - 1] ? 0 : 1)); d = t; }
  }
  return p[b.length];
}
const ratio = (a, b) => 1 - lev(a, b) / Math.max(a.length, b.length, 1);
/** درجة تشابه 0..1 للاقتراح فقط، ولا تُستخدم للاعتماد التلقائي أبدًا. */
export function similarity(a, b) {
  const A = loose(a), B = loose(b);
  if (!A[0] || !B[0]) return 0;
  const [S, L] = A.length <= B.length ? [A, B] : [B, A];
  const tok = S.reduce((n, w) => n + Math.max(...L.map(x => ratio(w, x))), 0) / S.length;
  const last = ratio(A.at(-1), B.at(-1)), first = ratio(A[0], B[0]);
  const s = .4 * tok + .3 * last + .3 * first;
  return S.length === 1 && L.length > 1 ? s * .8 : s;
}

/* ---------- المسميات ---------- */
export const RANKS = {
  consultant: ['استشاري', 'Consultant'], senior_registrar: ['أخصائي أول', 'Senior Registrar'], registrar: ['أخصائي', 'Registrar'],
  fellow: ['زميل', 'Fellow'], sho: ['طبيب مقيم أول', 'S.H.O'], resident: ['مقيم', 'Resident'], unknown: ['غير محددة', 'Not set'],
};
export function rankOf(s) {
  s = String(s || '').toLowerCase();
  if (/senior reg/.test(s)) return 'senior_registrar';
  if (/registrar/.test(s)) return 'registrar';
  if (/consultant/.test(s)) return 'consultant';
  if (/fellow/.test(s)) return 'fellow';
  if (/s\.?h\.?o/.test(s)) return 'sho';
  if (/resident/.test(s)) return 'resident';
  return 'unknown';
}
/** مسمى عربي لعمود المناوبة من عنوانه الإنجليزي */
export function dutyLabel(title) {
  const t = String(title || '').toLowerCase();
  const lvl = /consultant/.test(t) ? (/afternoon/.test(t) ? 'الاستشاري المناوب المسائي' : 'الاستشاري المناوب')
    : /1st/.test(t) ? 'المناوب الأول' : /2nd/.test(t) ? 'المناوب الثاني' : /3rd/.test(t) ? 'المناوب الثالث' : /consult/.test(t) ? 'طبيب الاستشارات' : null;
  if (!lvl) return title || '';
  const b = /bld\.?\s*([\d& ]+)/.exec(t);
  const x = /a&e/.test(t) ? 'الطوارئ' : b ? 'مبنى ' + b[1].trim().replace(/\s*&\s*/g, ' و') : /consultation/.test(t) && /1st|2nd|3rd/.test(t) ? 'الاستشارات' : '';
  return x ? `${lvl}، ${x}` : lvl;
}
export function dutyLevel(title) {
  const t = String(title || '').toLowerCase();
  return /consultant/.test(t) ? 4 : /3rd/.test(t) ? 3 : /2nd/.test(t) ? 2 : /1st/.test(t) ? 1 : 0;
}
/* ---------- تعارض المناوبات: القاعدة نفسها للفحص في الخادم ولقائمة الاختيار ---------- */
/** خطان لهما التحويلة أو جوال المناوبة نفسه: مناوبة واحدة كُتبت تحت تخصصين */
export const samePost = (a, b) => !!((a.ext && a.ext === b.ext) || (a.line_mobile && a.line_mobile === b.line_mobile) || (a.line_mobile_hidden && a.line_mobile_hidden === b.line_mobile_hidden));
/** تغطية مشتركة مقبولة: المناوبة نفسها، أو استشاري واحد لأكثر من تخصص */
export const sharedDuty = (a, b) => samePost(a, b) || (dutyLevel(a.title) === 4 && dutyLevel(b.title) === 4);
export function spanOf(c, date, base) { const g = effectiveRange(c, date); if (!g) return null; const o = dayDiff(base, date) * DAY; return { s: o + g.start, e: o + g.end, raw: o + shiftRange(c, date).end }; }
/** ما الذي يمنع هذا الطبيب من هذه الخلية؟ duty: مناوباته [{c, date}]، ومنها ما هو في جداول أخرى */
export function dutyClash(c, date, duty, leaves = []) {
  const out = [], me = spanOf(c, date, date), lv = leaves.find(l => date >= l[0] && date <= l[1]); if (lv) out.push({ kind: 'leave', from: lv[0], to: lv[1] });
  if (me) for (const x of duty) { if (x.c.id === c.id) continue; const y = spanOf(x.c, x.date, date); if (y && y.s < me.e && me.s < y.e) out.push({ kind: sharedDuty(c, x.c) ? 'shared' : 'overlap', c: x.c, date: x.date }); }
  return out;
}
/** أسماء المباني كما سماها المسؤول، ومن لم يُسمَّ يظهر برقمه */
export const BNAMES = new Map();
export const buildingText = b => { if (!b) return ''; if (b === 'all') return 'جميع المباني'; const l = b.split(','), named = l.some(x => BNAMES.has(x) && BNAMES.get(x) !== 'مبنى ' + x); return named ? l.map(x => BNAMES.get(x) || 'مبنى ' + x).join(' و') : l.length > 1 ? 'المباني ' + l.join(' و') : 'مبنى ' + b; };
/** رقم جوال صالح للاتصال؟ يستبعد الأرقام الشكلية مثل 0500000000 */
export const validMobile = m => /^05\d{8}$/.test(m || '') && !/^050{6,}/.test(m);
export const ROLES = { admin: 'مسؤول التطبيق', coordinator: 'منسق القسم', user: 'مستخدم' };

/* ---------- التغطية ---------- */
export const LEVELS = { 4: 'الاستشاري', 3: 'الثالث', 2: 'الثاني', 1: 'الأول', 0: 'الاستشارات' };
const merge = l => { const o = []; for (const [a, b] of [...l].sort((x, y) => x[0] - y[0])) { const p = o.at(-1); if (p && a <= p[1]) p[1] = Math.max(p[1], b); else o.push([a, b]); } return o; };
const minus = ([from, to], l) => { const o = []; let a = from; for (const [s, e] of merge(l)) { if (s > a) o.push([a, Math.min(s, to)]); a = Math.max(a, e); if (a >= to) break; } if (a < to) o.push([a, to]); return o.filter(x => x[1] > x[0]); };
/** اليوم السريري من 07:30 إلى 07:30: قبل 07:30 نحن ما زلنا في يوم أمس. يعيد [تاريخ اليوم السريري، الدقائق منذ منتصف ليله] */
export const clinicalDay = now => now.min < MORNING ? [addDays(now.date, -1), now.min + DAY] : [now.date, now.min];
/**
 * التغطية محسوبة لكل «تخصص × درجة». الدرجة مغطاة إذا سُجل لها طبيب واحد على الأقل في تلك اللحظة.
 * rows: [{c, date, ids}] لليوم السريري وما قبله وما بعده. t: الدقائق منذ منتصف ليل cd.
 */
export function coverage(rows, cd, t) {
  const W = [MORNING, MORNING + DAY], slots = new Map();
  const all = rows.map(x => { const g = effectiveRange(x.c, x.date), o = dayDiff(cd, x.date) * DAY; return { ...x, a: g && o + g.start, b: g && o + g.end, st: !g ? 'unknown' : t < o + g.start ? 'next' : t < o + g.end ? 'now' : 'done' }; });
  const key = x => x.c.division_id + ':' + dutyLevel(x.c.title);
  for (const x of all) if (x.date === cd || x.st === 'now') { const k = key(x); if (!slots.has(k)) slots.set(k, { div: x.c.division_id, dept: x.c.department_id, lv: dutyLevel(x.c.title), rows: [], iv: [], up: [] }); slots.get(k).rows.push(x); }
  for (const x of all) { const s = slots.get(key(x)); if (!s) continue; if (x.date > cd && x.st === 'next') s.up.push(x); if (x.a != null && x.ids.length) s.iv.push([x.a, x.b]); }
  const L = [...slots.values()];
  for (const s of L) { s.timed = s.rows.some(x => x.a != null); s.on = s.rows.filter(x => x.st === 'now' && x.ids.length); s.blank = s.rows.filter(x => !x.ids.length); s.gaps = s.timed ? minus(W, s.iv) : []; s.last = s.rows.filter(x => x.st === 'done' && x.ids.length).sort((x, y) => y.b - x.b)[0]; s.next = s.rows.filter(x => x.st === 'next' && x.ids.length).sort((x, y) => x.a - y.a)[0]; }
  const T = L.filter(s => s.timed), common = T.length ? minus(W, T.flatMap(s => s.iv)) : [];
  for (const s of L) s.own = s.gaps.flatMap(g => minus(g, common));
  const at = m => T.filter(s => s.iv.some(([a, b]) => a <= m && m < b)).length;
  return { slots: L, total: T.length, covered: T.filter(s => s.on.length).length, common, at, hourly: Array.from({ length: 24 }, (_, i) => at(MORNING + i * 60 + 30)), change: Math.min(...all.flatMap(x => x.a == null ? [] : [x.a, x.b]).filter(m => m > t)) };
}
