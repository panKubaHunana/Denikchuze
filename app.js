'use strict';
const VERSION = '2.1';

/* ---------- Pomocné funkce: data a čísla ---------- */
const $ = (s, r = document) => r.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const toUTC = k => { const [y, m, d] = k.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const key = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const localKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => localKey(new Date());
const addDays = (k, n) => { const d = toUTC(k); d.setUTCDate(d.getUTCDate() + n); return key(d); };
const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); return key(new Date(Date.UTC(y, m - 1 + n, 1))).slice(0, 7); };
const daysIn = ym => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const monday = k => addDays(k, -((toUTC(k).getUTCDay() + 6) % 7));
const weekNo = k => { const th = toUTC(addDays(monday(k), 3)); return 1 + Math.floor((th - Date.UTC(th.getUTCFullYear(), 0, 1)) / 6048e5); };
const fmtDate = (k, o) => new Intl.DateTimeFormat('cs-CZ', { timeZone: 'UTC', ...o }).format(toUTC(k));
const cap = s => s[0].toUpperCase() + s.slice(1);
const MONTHS = ['Leden', 'Únor', 'Březen', 'Duben', 'Květen', 'Červen', 'Červenec', 'Srpen', 'Září', 'Říjen', 'Listopad', 'Prosinec'];
const DOW = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'];
const isDate = k => /^\d{4}-\d{2}-\d{2}$/.test(k) && key(toUTC(k)) === k;
const isMonth = k => /^\d{4}-(0[1-9]|1[0-2])$/.test(k);

const nf0 = new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 2 });
const round2 = v => Math.round(v * 100) / 100;

const METRICS = {
  s: { name: 'Kroky', color: 'var(--s)', fmt: v => nf0.format(v), unit: '' },
  w: { name: 'Pěšky', color: 'var(--w)', fmt: v => (v >= 1000 ? nf0 : nf1).format(v), unit: ' km' },
  b: { name: 'Kolo', color: 'var(--b)', fmt: v => (v >= 1000 ? nf0 : nf1).format(v), unit: ' km' },
};
const show = (m, v) => v == null ? '–' : METRICS[m].fmt(v) + METRICS[m].unit;

// Vrátí číslo, null pro prázdné pole, NaN pro neplatný zápis.
function parseNum(t, isInt) {
  let s = String(t).replace(/[\s\u00a0\u202f]/g, '');
  if (!s) return null;
  if (isInt) s = s.replace(/^(\d{1,3})([.,]\d{3})+$/, m => m.replace(/[.,]/g, ''));
  s = s.replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
  return isInt ? Math.round(+s) : round2(+s);
}

/* ---------- Úložiště ----------
   Den i měsíční souhrn: { s: kroky, w: km pěšky, b: km kolo, e: 's' | 'w' }
   e = která hodnota je jen přepočtená (ne zapsaná).
   z = které hodnoty přišly ze zkratky, např. 'sw'. Jen ty smí další načtení aktualizovat. */
const STORE = 'denik-chuze'; // původní jméno aplikace; neměnit, jsou pod ním uložená data i zálohy
const LIMIT = { s: 200000, w: 300, b: 1000 };
const DEFAULTS = { step: 77.5, goals: { s: 10000, w: 7, b: 10 } }; // cíl 0 = kroužek vypnutý
const YEAR_MAX = { s: 5e7, w: 20000, b: 50000 }; // roční cíle, uložené po letech v db.yg
const GOAL_MAX = { s: 100000, w: 100, b: 300 };
let db = load();

function cleanRec(r, scale = 1) {
  const o = {};
  if (!r || typeof r !== 'object') return null;
  for (const f of ['s', 'w', 'b']) if (typeof r[f] === 'number' && r[f] >= 0 && r[f] <= LIMIT[f] * scale) o[f] = r[f];
  if ((r.e === 's' || r.e === 'w') && o.s != null && o.w != null) o.e = r.e;
  if (typeof r.z === 'string') { const z = [...'swb'].filter(f => r.z.includes(f) && o[f] != null && o.e !== f).join(''); if (z) o.z = z; }
  return o.s == null && o.w == null && o.b == null ? null : o;
}
function sanitize(x) {
  const out = { v: 1, days: {}, months: {}, yg: {}, plan: { from: '2026-12-26', to: '2032-02-23' }, route: 'asie', set: structuredClone(DEFAULTS), backup: null }; // plan.to '' = odpočet vypnutý
  for (const [k, r] of Object.entries(x?.days || {})) { const c = isDate(k) && cleanRec(r); if (c) out.days[k] = c; }
  for (const [k, r] of Object.entries(x?.months || {})) { const c = isMonth(k) && cleanRec(r, 31); if (c) out.months[k] = c; }
  if (x?.set?.step >= 30 && x.set.step <= 150) out.set.step = x.set.step;
  for (const f of ['s', 'w', 'b']) { const g = x?.set?.goals?.[f]; if (g >= 0 && g <= GOAL_MAX[f]) out.set.goals[f] = g; }
  for (const [y, g] of Object.entries(x?.yg || {})) if (/^20\d\d$/.test(y) && g) { const o = {}; for (const f of ['s', 'w', 'b']) if (g[f] > 0 && g[f] <= YEAR_MAX[f]) o[f] = g[f]; if (Object.keys(o).length) out.yg[y] = o; }
  if (x?.plan?.to === '' || isDate(x?.plan?.to)) out.plan.to = x.plan.to;
  if (isDate(x?.plan?.from)) out.plan.from = x.plan.from;
  if (x?.route === 'klid') out.route = 'klid';
  if (typeof x?.backup === 'string') out.backup = x.backup;
  return out;
}
function load() {
  const raw = localStorage.getItem(STORE);
  if (!raw) return sanitize({});
  try { return sanitize(JSON.parse(raw)); }
  catch { localStorage.setItem(STORE + '-poskozeno', raw); return sanitize({}); }
}
function save() {
  try { localStorage.setItem(STORE, JSON.stringify(db)); return true; }
  catch { toast('Uložení se nepovedlo, úložiště telefonu je plné.'); return false; }
}

/* ---------- Přepočet kroky <-> km ---------- */
const stepsToKm = s => round2(s * db.set.step / 1e5);
const kmToSteps = w => Math.round(w * 1e5 / db.set.step);
// Doplní chybějící z dvojice kroky/km. Zapsanou hodnotu nikdy nepřepíše.
function derive(r) {
  if (r.e && r[r.e === 's' ? 'w' : 's'] == null) { delete r[r.e]; delete r.e; }
  if (r.s != null && (r.w == null || r.e === 'w')) { r.w = stepsToKm(r.s); r.e = 'w'; }
  else if (r.w != null && (r.s == null || r.e === 's')) { r.s = kmToSteps(r.w); r.e = 's'; }
  return r;
}
function unmark(r, f) { if (r.z) { r.z = r.z.replace(f, ''); if (!r.z) delete r.z; } }
function setField(coll, k, f, v) {
  const r = { ...(coll[k] || {}) };
  unmark(r, f);
  if (r.e === f) delete r.e;
  if (v == null) delete r[f]; else r[f] = v;
  if (f !== 'b') derive(r);
  if (r.s == null && r.w == null && r.b == null) delete coll[k]; else coll[k] = r;
}

/* ---------- Součty ----------
   avg* počítá jen s dny, ve kterých je hodnota zapsaná; u kola jen s dny, kdy se jelo. */
const empty = () => ({ s: 0, w: 0, b: 0, has: { s: false, w: false, b: false }, a: { s: [0, 0], w: [0, 0], b: [0, 0] }, days: 0 });
function addRec(t, r) {
  t.days++;
  for (const f of ['s', 'w', 'b']) if (r[f] != null) {
    t[f] += r[f]; t.has[f] = true;
    if (f !== 'b' || r.b > 0) { t.a[f][0] += r[f]; t.a[f][1]++; }
  }
}
function merge(t, x) {
  t.days += x.days;
  for (const f of ['s', 'w', 'b']) { t[f] += x[f]; t.has[f] ||= x.has[f]; t.a[f][0] += x.a[f][0]; t.a[f][1] += x.a[f][1]; }
  return t;
}
const avg = (t, f) => t.a[f][1] ? t.a[f][0] / t.a[f][1] : null;
const val = (t, f) => t.has[f] ? t[f] : null;
function sumDays(from, to) {
  const t = empty();
  for (let k = from; k <= to; k = addDays(k, 1)) if (db.days[k]) addRec(t, db.days[k]);
  return t;
}
// Měsíc: když má denní zápisy, platí ty. Měsíční souhrn se použije jen bez nich.
function sumMonth(ym) {
  const t = sumDays(ym + '-01', `${ym}-${pad(daysIn(ym))}`);
  const m = db.months[ym];
  t.src = t.days ? 'd' : m ? 'm' : null;
  if (t.src === 'm') {
    const n = ym === today().slice(0, 7) ? +today().slice(8) : daysIn(ym);
    for (const f of ['s', 'w', 'b']) if (m[f] != null) { t[f] = m[f]; t.has[f] = true; if (f !== 'b') t.a[f] = [m[f], n]; }
  }
  return t;
}
const yearMonths = y => MONTHS.map((_, i) => `${y}-${pad(i + 1)}`);
const sumYear = y => yearMonths(y).reduce((t, ym) => merge(t, sumMonth(ym)), empty());
function years() {
  const set = new Set([2024, 2025, 2026, +today().slice(0, 4)]);
  for (const k of [...Object.keys(db.days), ...Object.keys(db.months)]) set.add(+k.slice(0, 4));
  return [...set].sort((a, b) => b - a);
}

/* ---------- Srovnání se stejným obdobím loni ---------- */
const monthEnd = ym => `${ym}-${pad(daysIn(ym))}`;
const minK = (a, b) => a < b ? a : b, maxK = (a, b) => a > b ? a : b;
// Součet za libovolný úsek. null = v úseku je měsíc zapsaný jen souhrnem, který nejde rozdělit.
function sumRange(from, to) {
  const t = empty();
  for (let ym = from.slice(0, 7); ym <= to.slice(0, 7); ym = addMonths(ym, 1)) {
    const a = maxK(from, ym + '-01'), b = minK(to, monthEnd(ym)), full = a === ym + '-01' && b === monthEnd(ym);
    const x = full ? sumMonth(ym) : sumDays(a, b);
    if (!full && !x.days && db.months[ym]) return null;
    merge(t, x);
  }
  return t;
}
function yearAgo(k) {
  const ym = addMonths(k.slice(0, 7), -12);
  return k === monthEnd(k.slice(0, 7)) ? monthEnd(ym) : minK(ym + k.slice(7), monthEnd(ym));
}
function compareCard(from, to, week) {
  // Porovnává se jen do posledního zapsaného dne, aby nezapsaný konec období nevypadal jako pokles.
  const ks = [...Object.keys(db.days), ...Object.keys(db.months).filter(m => !Object.keys(db.days).some(k => k.startsWith(m))).map(m => minK(monthEnd(m), today()))].filter(k => k >= from && k <= to);
  if (!ks.length) return '';
  const end = ks.reduce(maxK), back = k => week ? addDays(k, -364) : yearAgo(k);
  const a = sumRange(from, end), b = sumRange(back(from), back(end)), has = t => t && ['s', 'w', 'b'].some(f => t.has[f]);
  if (!has(a) || !has(b)) return '';
  const ave = a.days && b.days && Math.abs(a.days - b.days) / Math.max(a.days, b.days) > .1, div = (t, f) => ave ? t[f] / t.days : t[f];
  const rows = ['s', 'w', 'b'].filter(f => a.has[f] || b.has[f]).map(f => {
    const x = div(a, f), y = div(b, f), p = y > 0 ? Math.round((x / y - 1) * 100) : null;
    return `<tr><td><i class="dot ${f}"></i>${METRICS[f].name}</td><td>${kmCell(f, x)}</td><td>${kmCell(f, y)}</td><td class="${p > 0 ? 'up' : ''}">${p == null ? '–' : p === 0 ? 'stejně' : `${p > 0 ? '▲' : '▼'} ${nf0.format(Math.abs(p))} %`}</td></tr>`;
  }).join('');
  const d = k => fmtDate(k, { day: 'numeric', month: 'numeric' }), y = from.slice(0, 4), py = back(week ? addDays(from, 3) : from).slice(0, 4);
  return `<div class="card scroll"><h2>${week ? 'Stejný týden před rokem' : 'Stejné období před rokem'}</h2><table class="cmp"><thead><tr><th>${ave ? 'Průměr na den' : 'Celkem'}</th><th>${week ? fmtDate(addDays(from, 3), { year: 'numeric' }) : y}</th><th>${py}</th><th>Rozdíl</th></tr></thead><tbody>${rows}</tbody></table>
  <p class="muted">${d(from)} – ${d(end)}${a.days && b.days ? `, zapsáno ${dnu(a.days)} a před rokem ${dnu(b.days)}.` : '.'}${ave ? ' Počet dní se liší, proto se porovnává průměr.' : ''}</p></div>`;
}

/* ---------- Roční cíl ---------- */
function yearGoalCard(y, t) {
  const g = db.yg[y], cur = +today().slice(0, 4), dec = y === cur && today().slice(5, 7) === '12' && !db.yg[y + 1];
  const nextBtn = dec ? `<button class="btn2 wide2" data-yg="${y + 1}">Nastavit cíl na rok ${y + 1}</button>` : '';
  if (!g) return y === cur ? `<div class="card"><h2>Roční cíl</h2><p class="muted">Zvol si, kolik chceš za rok ujít nebo ujet. Uvidíš, jestli jsi napřed.</p>${dec ? nextBtn : `<button class="btn2 wide2" data-yg="${y}">Nastavit cíl na rok ${y}</button>`}</div>` : '';
  const total = Math.round((toUTC(`${y + 1}-01-01`) - toUTC(`${y}-01-01`)) / 864e5), done = !!db.days[today()];
  const gone = y < cur ? total : Math.round((toUTC(today()) - toUTC(`${y}-01-01`)) / 864e5) + (done ? 1 : 0), rest = total - gone;
  return `<div class="card"><div class="row"><h2 style="margin:0">Roční cíl ${y}</h2><button class="link" data-yg="${y}">Upravit</button></div>` + ['s', 'w', 'b'].filter(f => g[f]).map(f => {
    const v = t[f], p = v / g[f], exp = gone / total, diff = v - g[f] * exp, u = x => `${METRICS[f].fmt(x)}${f === 's' ? ' kroků' : ' km'}`;
    const msg = p >= 1 ? 'Splněno!' : y < cur ? `Do cíle chybělo ${u(g[f] - v)}.` : `${Math.abs(diff) < g[f] / total ? 'Jdeš přesně podle plánu.' : diff > 0 ? `Napřed o ${u(diff)}.` : `Pozadu o ${u(-diff)}.`}${rest ? ` Do cíle vychází ${u((g[f] - v) / rest)} na den.` : ''}`;
    return `<div class="yg"><div class="row"><span><i class="dot ${f}"></i> ${METRICS[f].name}</span><b class="num">${METRICS[f].fmt(v)} z ${nf0.format(g[f])}${METRICS[f].unit}</b></div><div class="prog"><i style="width:${Math.min(100, p * 100)}%;background:${METRICS[f].color}"></i>${y === cur && p < 1 ? `<em style="left:${exp * 100}%"></em>` : ''}</div><div class="muted">${msg}</div></div>`;
  }).join('') + (y === cur ? '<p class="muted">Svislá čárka ukazuje, kde bys měl dnes být.</p>' : '') + nextBtn + '</div>';
}
function yearGoalDialog(y) {
  const g = db.yg[y] || {}, prev = sumYear(y - 1);
  openDlg(`<h2>Cíl na rok ${y}</h2><p class="muted">Vyplň jen to, co chceš sledovat. Prázdné pole cíl vypne.</p>` + ['s', 'w', 'b'].map(f => `<div class="field"><label for="y-${f}"><i class="dot ${f}"></i>${METRICS[f].name}</label><div class="in"><input class="val num ${f === 's' ? 'small' : 'km'}" id="y-${f}" inputmode="numeric" autocomplete="off" value="${g[f] ? nf0.format(g[f]) : ''}">${f === 's' ? '' : '<em>km</em>'}</div><div class="hint" id="yh-${f}">${prev.has[f] ? `V roce ${y - 1}: ${METRICS[f].fmt(prev[f])}${f === 's' ? '' : ' km'}` : ''}</div></div>`).join('') + `<div class="row" style="margin-top:14px"><button class="btn2" data-close>Zrušit</button><button class="btn" data-ygsave="${y}">Uložit cíl</button></div>`);
}
function saveYearGoal(y) {
  const o = {}; let bad = false;
  for (const f of ['s', 'w', 'b']) {
    const v = parseNum($('#y-' + f).value, true);
    if (Number.isNaN(v) || v > YEAR_MAX[f]) { const e = $('#yh-' + f); e.className = 'hint err'; e.textContent = `Zadej celé číslo do ${nf0.format(YEAR_MAX[f])}.`; bad = true; } else if (v) o[f] = v;
  }
  if (bad) return;
  if (Object.keys(o).length) db.yg[y] = o; else delete db.yg[y];
  save(); dlg.close(); toast(Object.keys(o).length ? `Cíl na rok ${y} uložen` : 'Cíl vypnutý');
}

/* ---------- Mapa dnů v roce ---------- */
function yearMap(y) {
  const m = ui.m, all = Object.entries(db.days).filter(([k]) => k.startsWith(y + '-')); if (!all.length) return '';
  const ref = db.set.goals[m] || Math.max(...all.map(([, r]) => r[m] || 0)) || 1, L = 32, cw = (326 - L) / 31, rh = 21;
  const lev = v => v >= ref ? 5 : v > 0 ? 1 + Math.min(3, Math.floor(v / ref * 4)) : 0;
  let g = '';
  yearMonths(y).forEach((ym, i) => {
    g += `<text x="0" y="${i * rh + 15}">${['led', 'úno', 'bře', 'dub', 'kvě', 'čvn', 'čvc', 'srp', 'zář', 'říj', 'lis', 'pro'][i]}</text>`;
    if (!Object.keys(db.days).some(k => k.startsWith(ym)) && db.months[ym]) { g += `<text x="${L}" y="${i * rh + 15}">jen měsíční souhrn</text>`; return; }
    for (let d = 1; d <= daysIn(ym); d++) {
      const k = `${ym}-${pad(d)}`, r = db.days[k], x = L + (d - 1) * cw;
      if (k > today()) break;
      g += r?.[m] == null ? `<circle cx="${x + cw / 2}" cy="${i * rh + 10}" r="1.2" class="none"/>` : `<rect class="l${lev(r[m])}" x="${x + .6}" y="${i * rh + 1.5}" width="${cw - 1.2}" height="${rh - 3}" rx="2"/>`;
      g += `<rect class="hit" data-k="${k}" x="${x}" y="${i * rh}" width="${cw}" height="${rh}"/>`;
    }
  });
  return `<div class="card"><h2>${METRICS[m].name} den po dni</h2><div class="ymap" style="--c:${METRICS[m].color}"><svg viewBox="0 0 326 ${12 * rh}">${g}</svg><div class="pick"><span class="muted">Klepni na den a uvidíš hodnotu.</span></div>
  <div class="lg"><span><i class="n"></i>bez zápisu</span><span><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i>víc</span><span><i class="l5"></i>${db.set.goals[m] ? 'denní cíl splněn' : 'nejvíc'}</span></div></div></div>`;
}
document.addEventListener('click', e => {
  const k = e.target.dataset?.k; if (!k) return;
  const svg = e.target.closest('svg'); svg.querySelector('.sel')?.classList.remove('sel'); e.target.classList.add('sel');
  $('.ymap .pick').innerHTML = `<b>${fmtDate(k, { weekday: 'short', day: 'numeric', month: 'numeric' })}: ${show(ui.m, db.days[k]?.[ui.m])}</b><button class="link" data-day="${k}">Otevřít den</button>`;
});

/* ---------- Kroužky ---------- */
const ringFields = () => ['s', 'w', 'b'].filter(f => db.set.goals[f] > 0);
const allClosed = r => { const f = ringFields(); return f.length > 0 && !!r && f.every(x => (r[x] || 0) >= db.set.goals[x]); };
function rings(rec, sw, anim) {
  let g = '';
  ringFields().forEach((f, i) => {
    const R = 50 - sw / 2 - i * (sw + sw * .14), p = (rec?.[f] || 0) / db.set.goals[f], c = METRICS[f].color;
    const circ = (dash, rot, extra = '') => `<circle cx="50" cy="50" r="${R}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" pathLength="100" stroke-dasharray="${dash}" transform="rotate(${rot} 50 50)" ${extra}/>`;
    g += `<circle cx="50" cy="50" r="${R}" fill="none" stroke="${c}" stroke-width="${sw}" opacity=".24"/>`;
    if (p > 0) g += circ(`${Math.min(p, 1) * 100} 200`, -90, anim ? 'class="arc"' : '');
    if (p > 1) { // přes cíl: konec oblouku vrhá stín na začátek dalšího kola
      const a = (p % 1) * 360 - 90, t = a * Math.PI / 180, q = (a + 10) * Math.PI / 180;
      g += `<circle cx="${50 + R * Math.cos(q)}" cy="${50 + R * Math.sin(q)}" r="${sw / 2}" fill="#000" opacity=".28"/>` + circ('7 200', a - 25.2);
    }
  });
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${g}</svg>`;
}
const hero = (r, anim) => ringFields().length ? `<div class="hero"><div class="big">${rings(r, 11.5, anim)}</div><div class="leg">${ringFields().map(f => { const v = r?.[f] || 0, g = db.set.goals[f]; return `<div><span><i class="dot ${f}"></i>${METRICS[f].name}</span><b class="num">${show(f, v)}</b><small>${v >= g ? 'cíl splněn' : 'zbývá ' + show(f, g - v)}, ${nf0.format(Math.floor(v / g * 100))} %</small></div>`; }).join('')}</div></div>` : '';

/* ---------- Graf (sloupce) ---------- */
function niceMax(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map(x => x * p).find(x => x >= v * 0.999);
}
const tick = v => v >= 1e6 ? nf2.format(v / 1e6) + ' mil.' : v >= 10000 ? nf1.format(v / 1000).replace(',0', '') + ' tis.' : nf2.format(v);
function drawChart(box, items, m, ref) {
  const W = box.clientWidth || 320, H = 210, L = 52, T = 34, B = 24, pw = W - L, ph = H - T - B;
  const vals = items.map(i => i.v).filter(v => v != null);
  const top = niceMax(Math.max(ref || 0, ...vals, 0)), band = pw / items.length, bw = Math.min(24, Math.max(3, band - 2 - band * .2));
  const y = v => T + ph - v / top * ph;
  let g = '';
  for (const q of [0, .5, 1]) g += `<line class="g" x1="${L}" x2="${W}" y1="${y(top * q)}" y2="${y(top * q)}"/><text x="${L - 8}" y="${y(top * q) + 4}" text-anchor="end">${tick(top * q)}</text>`;
  const maxV = Math.max(...vals, 0), maxI = maxV > 0 ? items.findIndex(i => i.v === maxV) : -1;
  items.forEach((it, i) => {
    const x = L + band * i + (band - bw) / 2;
    if (it.v > 0) {
      const h = Math.max(2, it.v / top * ph), r = Math.min(4, bw / 2, h), y0 = T + ph;
      g += `<path class="bar" data-i="${i}" fill="${METRICS[m].color}" d="M${x},${y0}V${y0 - h + r}q0,${-r} ${r},${-r}H${x + bw - r}q${r},0 ${r},${r}V${y0}Z"/>`;
    }
    if (it.l) g += `<text x="${x + bw / 2}" y="${H - 6}" text-anchor="middle">${it.l}</text>`;
  });
  if (ref) g += `<line class="ref" x1="${L}" x2="${W}" y1="${y(ref)}" y2="${y(ref)}"/>`;
  if (maxI >= 0) {
    const cx = Math.min(W - 26, Math.max(L + 26, L + band * (maxI + .5)));
    g += `<text class="cap" x="${cx}" y="${y(maxV) - 7}" text-anchor="middle">${METRICS[m].fmt(maxV)}</text>`;
  }
  items.forEach((it, i) => g += `<rect class="hit" data-i="${i}" x="${L + band * i}" y="0" width="${band}" height="${H}"/>`);
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${METRICS[m].name}, graf. Hodnoty jsou v tabulce pod ním.">${g}</svg><div class="tip"></div>`;
  const svg = $('svg', box), tip = $('.tip', box);
  const on = e => {
    const i = e.target.dataset?.i; if (i == null) return;
    svg.classList.add('dim');
    svg.querySelectorAll('.bar').forEach(b => b.classList.toggle('on', b.dataset.i === i));
    tip.textContent = `${items[i].t}: ${show(m, items[i].v)}`; tip.style.display = 'block';
    const half = tip.offsetWidth / 2, x = L + band * (+i + .5);
    tip.style.left = Math.min(W - half, Math.max(half, x)) + 'px';
  };
  const off = () => { svg.classList.remove('dim'); tip.style.display = 'none'; };
  svg.addEventListener('pointermove', on); svg.addEventListener('pointerdown', on);
  svg.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') off(); });
}

/* ---------- Pohledy ---------- */
const ICONS = {
  day: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  week: '<path d="M4 20V13M8 20V9M12 20V11M16 20V5M20 20V12"/>',
  month: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 10h16M4 15h16M10 10v10M15 10v10"/>',
  year: '<path d="M4 19l5-6 4 3 7-10"/><path d="M15 6h5v5"/>',
  stats: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 13v4M8 20h8"/>',
};
const TABS = [['day', 'Den'], ['week', 'Týden'], ['month', 'Měsíc'], ['year', 'Rok'], ['stats', 'Statistiky']];
const ui = { tab: 'day', date: today(), m: 's', s: 'num', trip: 'all', seen: today() };
const arrow = d => `<svg class="i" viewBox="0 0 24 24"><path d="${d < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/></svg>`;

function periodBar(title, sub, canNext, picker) {
  return `<div class="period"><button class="icon" data-go="-1" aria-label="Předchozí">${arrow(-1)}</button>
  <div class="label"><b>${title}</b><span>${sub}</span>${picker ? `<input type="date" aria-label="Vybrat datum" value="${ui.date}" max="${today()}">` : ''}</div>
  <button class="icon" data-go="1" aria-label="Další" ${canNext ? '' : 'disabled'}>${arrow(1)}</button></div>`;
}
const seg = () => `<div class="seg" role="group" aria-label="Co zobrazit">${Object.entries(METRICS).map(([k, m]) => `<button data-m="${k}" aria-pressed="${ui.m === k}">${m.name}</button>`).join('')}</div>`;
function tiles(t) {
  const sub = (f, w) => { const a = avg(t, f); return a == null ? '&nbsp;' : `ø ${METRICS[f].fmt(a)} ${w}`; };
  return `<div class="tiles">
  <div class="tile"><div class="k"><i class="dot s"></i>Kroky</div><div class="v num${val(t, "s") >= 1e6 ? " long" : ""}">${show("s", val(t, "s"))}</div><div class="s">${sub('s', 'denně')}</div></div>
  <div class="tile"><div class="k"><i class="dot w"></i>Pěšky</div><div class="v num">${show('w', val(t, 'w'))}</div><div class="s">${sub('w', 'denně')}</div></div>
  <div class="tile"><div class="k"><i class="dot b"></i>Kolo</div><div class="v num">${show('b', val(t, 'b'))}</div><div class="s">${sub('b', 'na jízdu')}</div></div></div>`;
}
const kmCell = (f, v) => v == null ? '–' : METRICS[f].fmt(v);
const table = (head, rows) => `<div class="card scroll"><table><thead><tr><th>${head}</th><th>Kroky</th><th>Pěšky km</th><th>Kolo km</th></tr></thead><tbody>${rows}</tbody></table></div>`;
const rowOf = (first, g) => `<tr><td>${first}</td><td>${kmCell('s', g('s'))}</td><td>${kmCell('w', g('w'))}</td><td>${kmCell('b', g('b'))}</td></tr>`;
const dayRow = (k, o) => { const r = db.days[k] || {}; return rowOf(k > today() ? fmtDate(k, o) : `<button data-day="${k}">${fmtDate(k, o)}</button>`, f => r[f]); };
const chartCard = title => `<div class="card">${seg()}<h2>${title}</h2><div class="chart"></div>${db.set.goals[ui.m] && ui.tab !== 'year' ? `<div class="muted">Čárkovaně denní cíl ${ui.m === 's' ? nf0.format(db.set.goals.s) + ' kroků' : nf2.format(db.set.goals[ui.m]) + ' km'}</div>` : ''}</div>`;
const goalRef = () => db.set.goals[ui.m] || 0;

const calDay = (k, d) => `<button data-day="${k}" ${k > today() ? 'disabled' : ''} ${k === today() ? 'class="now"' : ''} aria-label="${fmtDate(k, { day: 'numeric', month: 'long' })}${allClosed(db.days[k]) ? ', všechny kroužky uzavřené' : ''}">${d ? `<span>${d}</span>` : ''}<span>${+k.slice(8)}</span>${rings(db.days[k], 13)}</button>`;

const VIEWS = {
  day() {
    const k = ui.date, r = db.days[k] || {}, mon = monday(k);
    const rel = k === today() ? 'Dnes' : k === addDays(today(), -1) ? 'Včera' : cap(fmtDate(k, { weekday: 'long' }));
    const strip = DOW.map((d, i) => { const x = addDays(mon, i), s = db.days[x]?.s || 0; return `<button data-day="${x}" ${x === k ? 'aria-current="date"' : ''} ${x > today() ? 'disabled' : ''} aria-label="${fmtDate(x, { weekday: 'long', day: 'numeric', month: 'long' })}, ${nf0.format(s)} kroků"><span>${d}</span><span class="mini">${rings(db.days[x], 13)}</span><span>${+x.slice(8)}</span></button>`; }).join('');
    const field = (f, name, unit) => `<div class="field"><label for="f-${f}"><i class="dot ${f}"></i>${name}</label><div class="in"><input class="val num ${unit ? 'km' : ''}" id="f-${f}" data-f="${f}" inputmode="${unit ? 'decimal' : 'numeric'}" autocomplete="off" placeholder="0">${unit ? '<em>km</em>' : ''}</div><div class="hint" id="h-${f}"></div></div>`;
    $('#view').innerHTML = periodBar(rel, fmtDate(k, { day: 'numeric', month: 'long', year: 'numeric' }), k < today(), true)
      + `<div class="strip">${strip}</div><div id="hero">${hero(r, true)}</div><button class="btn2 wide" id="paste">Vložit ze Zdraví</button><div class="card">${field('s', 'Kroky')}${field('w', 'Pěšky', 1)}${field('b', 'Na kole', 1)}</div><div id="under"></div>`;
    fillDay(r); underDay();
  },
  week() {
    const mon = monday(ui.date), sun = addDays(mon, 6), t = sumDays(mon, sun);
    $('#view').innerHTML = periodBar(`${weekNo(mon)}. týden`, `${fmtDate(mon, { day: 'numeric', month: 'numeric' })} – ${fmtDate(sun, { day: 'numeric', month: 'numeric', year: 'numeric' })}`, sun < today())
      + (ringFields().length ? `<div class="cal">${DOW.map((d, i) => calDay(addDays(mon, i), d)).join('')}</div>` : '') + tiles(t) + compareCard(mon, sun, true) + chartCard('Po dnech') + table('Den', DOW.map((_, i) => dayRow(addDays(mon, i), { weekday: 'short', day: 'numeric', month: 'numeric' })).join(''));
    drawChart($('.chart'), DOW.map((d, i) => { const k = addDays(mon, i); return { l: d, t: fmtDate(k, { weekday: 'short', day: 'numeric', month: 'numeric' }), v: db.days[k]?.[ui.m] }; }), ui.m, goalRef());
  },
  month() {
    const ym = ui.date.slice(0, 7), n = daysIn(ym), t = sumMonth(ym), ks = Array.from({ length: n }, (_, i) => `${ym}-${pad(i + 1)}`);
    const body = t.src === 'm'
      ? `<div class="card"><p class="muted">Pro tento měsíc je zapsaný jen souhrn. Jakmile zapíšeš první den, bude se měsíc počítat z denních zápisů.</p><button class="btn2" data-month="${ym}">Upravit souhrn</button></div>`
      : !t.src ? `<div class="card"><p class="muted">Tento měsíc zatím nemá žádný zápis.</p><button class="btn2" data-month="${ym}">Zapsat souhrn za měsíc</button></div>`
        : chartCard('Po dnech') + table('Den', ks.filter(k => db.days[k]).reverse().map(k => dayRow(k, { weekday: 'short', day: 'numeric', month: 'numeric' })).join(''));
    $('#view').innerHTML = periodBar(`${MONTHS[+ym.slice(5) - 1]} ${ym.slice(0, 4)}`, t.src === 'd' ? `zapsáno ${t.days} z ${n} dní` : t.src ? 'měsíční souhrn' : 'bez zápisů', ym < today().slice(0, 7)) + (t.src !== 'm' && ringFields().length ? `<div class="cal"><i>${DOW.join('</i><i>')}</i>${'<span></span>'.repeat((toUTC(ks[0]).getUTCDay() + 6) % 7)}${ks.map(k => calDay(k)).join('')}</div>` : '') + tiles(t) + compareCard(ks[0], ks[n - 1]) + body;
    if ($('.chart')) drawChart($('.chart'), ks.map((k, i) => ({ l: (i + 1) % 5 === 0 || !i ? i + 1 : '', t: fmtDate(k, { day: 'numeric', month: 'numeric' }), v: db.days[k]?.[ui.m] })), ui.m, goalRef());
  },
  year() {
    const y = +ui.date.slice(0, 4), t = sumYear(y), ms = yearMonths(y), sums = ms.map(sumMonth), now = today().slice(0, 7);
    const rows = ms.map((ym, i) => ym > now ? '' : rowOf(`<button data-ym="${ym}">${MONTHS[i]}</button>`, f => val(sums[i], f))).join('');
    $('#view').innerHTML = periodBar(y, t.days ? `zapsáno ${nf0.format(t.days)} dní` : 'bez denních zápisů', y < +now.slice(0, 4)) + tiles(t) + yearGoalCard(y, t) + compareCard(`${y}-01-01`, `${y}-12-31`) + chartCard('Po měsících') + yearMap(y) + table('Měsíc', rows);
    drawChart($('.chart'), ms.map((ym, i) => ({ l: i + 1, t: MONTHS[i], v: val(sums[i], ui.m) })), ui.m);
  },
  stats() {
    const top = `<div class="seg top" role="group" aria-label="Část statistik">${[['num', 'Čísla'], ['trip', 'Cesta'], ['badge', 'Odznaky']].map(([k, n]) => `<button data-s="${k}" aria-pressed="${ui.s === k}">${n}</button>`).join('')}</div>`;
    if (ui.s !== 'num') { $('#view').innerHTML = top + (ui.s === 'trip' ? tripView() : badgesView()); if (ui.s === 'trip') globeControl(ui.km, ui.reached); return; }
    const ys = years(), sums = Object.fromEntries(ys.map(y => [y, sumYear(y)])), asc = [...ys].reverse(), show4 = ys.slice(0, 4).reverse();
    const all = Object.entries(db.days).sort(([a], [b]) => a < b ? -1 : 1);
    const best = f => all.reduce((x, [k, r]) => r[f] > (x?.v || 0) ? { k, v: r[f] } : x, null);
    const bestM = f => { let x = null; for (const y of ys) for (const ym of yearMonths(y)) { const v = val(sumMonth(ym), f); if (v > (x?.v || 0)) x = { ym, v }; } return x; };
    const rec = (n, v, d) => `<tr><td>${n}</td><td>${v}</td><td class="muted">${d}</td></tr>`;
    const dRec = (n, f) => { const x = best(f); return rec(n, show(f, x?.v), x ? `<button data-day="${x.k}">${fmtDate(x.k, { day: 'numeric', month: 'numeric', year: 'numeric' })}</button>` : ''); };
    const mRec = (n, f) => { const x = bestM(f); return rec(n, show(f, x?.v), x ? `<button data-ym="${x.ym}">${+x.ym.slice(5)}/${x.ym.slice(0, 4)}</button>` : ''); };
    const st = streaks();
    $('#view').innerHTML = top + `<div class="card">${seg()}<h2>${METRICS[ui.m].name} po letech</h2><div class="chart"></div></div>`
      + table('Rok', ys.map(y => rowOf(`<button data-y="${y}">${y}</button>`, f => val(sums[y], f))).join('') + `<tr class="sum">${rowOf('Celkem', f => { const v = ys.filter(y => sums[y].has[f]); return v.length ? v.reduce((a, y) => a + sums[y][f], 0) : null; }).slice(4)}`)
      + `<div class="card scroll"><h2>${METRICS[ui.m].name}${METRICS[ui.m].unit ? ' (km)' : ''} měsíc po měsíci</h2><table class="tight"><thead><tr><th>Měsíc</th>${show4.map(y => `<th>${y}</th>`).join('')}</tr></thead><tbody>${MONTHS.map((n, i) => `<tr><td>${n}</td>${show4.map(y => `<td>${kmCell(ui.m, val(sumMonth(`${y}-${pad(i + 1)}`), ui.m))}</td>`).join('')}</tr>`).join('')}
      <tr class="sum"><td>${ui.m === 'b' ? 'ø na jízdu' : 'ø na den'}</td>${show4.map(y => `<td>${kmCell(ui.m, avg(sums[y], ui.m))}</td>`).join('')}</tr></tbody></table></div>`
      + `<div class="card scroll"><h2>Rekordy</h2><table class="tight"><tbody>${dRec('Nejvíc kroků za den', 's')}${dRec('Nejdál pěšky za den', 'w')}${dRec('Nejdál na kole za den', 'b')}${mRec('Nejvíc kroků za měsíc', 's')}${mRec('Nejvíc na kole za měsíc', 'b')}${db.set.goals.s ? rec('Splněný cíl kroků', nf0.format(st.met) + ' dní', '') + rec('Nejdelší série s cílem kroků', nf0.format(st.best) + ' dní', '') : ''}${ringFields().length > 1 ? rec('Všechny kroužky uzavřené', nf0.format(all.filter(([, r]) => allClosed(r)).length) + ' dní', '') : ''}</tbody></table></div>`;
    drawChart($('.chart'), asc.map(y => ({ l: y, t: String(y), v: val(sums[y], ui.m) })), ui.m);
  },
};
function streaks() {
  let met = 0, best = 0, run = 0, prev = null;
  for (const k of Object.keys(db.days).sort()) {
    const ok = db.set.goals.s > 0 && db.days[k].s >= db.set.goals.s;
    run = ok ? (prev && addDays(prev, 1) === k ? run + 1 : 1) : 0;
    if (ok) met++;
    prev = k; best = Math.max(best, run);
  }
  return { met, best };
}

/* ---------- Den: zápis ---------- */
const editFmt = (f, v) => v == null ? '' : f === 's' ? nf0.format(v) : nf2.format(v);
function fillDay(r, skip) {
  for (const f of ['s', 'w', 'b']) {
    const i = $('#f-' + f), est = r.e === f;
    if (f !== skip) { i.value = editFmt(f, r[f]); i.classList.remove('err'); }
    i.classList.toggle('est', est);
    const h = $('#h-' + f);
    if (f !== skip || !h.classList.contains('err')) { h.className = 'hint'; h.textContent = est ? `Přepočteno z ${f === 's' ? 'kilometrů' : 'kroků'}. Přesnou hodnotu můžeš přepsat.` : r.z?.includes(f) ? 'Načteno ze Zdraví.' : ''; }
  }
}
function underDay() { planBar();
  const r = db.days[ui.date];
  let h = '';
  if (r) h += '<button class="link danger" id="delDay">Smazat zápis dne</button>';
  $('#under').innerHTML = h;
}
function checkField(f, text, scale = 1) {
  const v = parseNum(text, f === 's');
  if (Number.isNaN(v)) return { err: 'Zadej číslo, například ' + (f === 's' ? '8500' : '6,4') + '.' };
  if (v > LIMIT[f] * scale) return { err: `Hodnota je příliš vysoká (nejvýš ${nf0.format(LIMIT[f] * scale)}).` };
  return { v };
}
document.addEventListener('input', e => {
  const f = e.target.dataset?.f;
  if (!f || ui.tab !== 'day' || !e.target.closest('#view')) return;
  const { v, err } = checkField(f, e.target.value), h = $('#h-' + f);
  e.target.classList.toggle('err', !!err);
  if (err) { h.className = 'hint err'; h.textContent = err + ' Neuloženo.'; return; }
  h.className = 'hint';
  setField(db.days, ui.date, f, v); save();
  fillDay(db.days[ui.date] || {}, f); underDay();
  $('#hero').innerHTML = hero(db.days[ui.date]); $('.strip [aria-current] .mini').innerHTML = rings(db.days[ui.date], 13);
});
document.addEventListener('focusout', e => { if (e.target.dataset?.f && e.target.closest('#view') && !e.target.classList.contains('err')) e.target.value = editFmt(e.target.dataset.f, db.days[ui.date]?.[e.target.dataset.f]); });

/* ---------- Dialogy ---------- */
const dlg = $('#dlg');
const openDlg = h => { dlg.innerHTML = h; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; };
function monthDialog(ym) {
  const r = db.months[ym] || {}, f = (k, n) => `<div class="field"><label for="m-${k}"><i class="dot ${k}"></i>${n}</label><div class="in"><input class="val num ${k === 's' ? '' : 'km'}" id="m-${k}" inputmode="${k === 's' ? 'numeric' : 'decimal'}" autocomplete="off" value="${r.e === k ? '' : editFmt(k, r[k])}">${k === 's' ? '' : '<em>km</em>'}</div><div class="hint err" id="mh-${k}"></div></div>`;
  openDlg(`<h2>${MONTHS[+ym.slice(5) - 1]} ${ym.slice(0, 4)}: souhrn</h2><p class="muted">Zapiš součet za celý měsíc. Stačí kroky nebo kilometry, druhá hodnota se přepočte. Aplikace Zdraví ukazuje denní průměr, ten vynásob počtem dní (${daysIn(ym)}).</p>${f('s', 'Kroky')}${f('w', 'Pěšky')}${f('b', 'Na kole')}<div class="row" style="margin-top:14px"><button class="btn2" data-close>Zrušit</button><button class="btn" id="saveMonth" data-ym2="${ym}">Uložit souhrn</button></div>`);
}
function saveMonth(ym) {
  const r = {}; let bad = false;
  for (const f of ['s', 'w', 'b']) {
    const { v, err } = checkField(f, $('#m-' + f).value, 31);
    $('#mh-' + f).textContent = err || ''; bad ||= !!err;
    if (v != null) r[f] = v;
  }
  if (bad) return;
  derive(r);
  if (Object.keys(r).length) db.months[ym] = r; else delete db.months[ym];
  save(); dlg.close(); render(); toast('Souhrn uložen');
}
function calibration() {
  let s = 0, w = 0, n = 0;
  for (const r of Object.values(db.days)) if (!r.e && r.s > 500 && r.w > 0) { s += r.s; w += r.w; n++; }
  const cm = n ? Math.round(w / s * 1e6) / 10 : 0;
  return n >= 7 && cm >= 30 && cm <= 150 ? { cm, n } : null;
}
function settingsDialog() {
  const c = calibration(), nd = Object.keys(db.days).length;
  openDlg(`<div class="row"><h2 style="margin:0">Nastavení a data</h2><button class="icon" data-close aria-label="Zavřít"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
  <div class="field"><label for="setStep">Délka kroku</label><div class="in"><input class="val num km" id="setStep" inputmode="decimal" value="${nf2.format(db.set.step)}"><em>cm</em></div><div class="hint" id="stepHint">10 000 kroků = ${nf2.format(stepsToKm(10000))} km. Změna přepočte i starší dopočtené hodnoty.</div></div>
  ${c && c.cm !== db.set.step ? `<button class="link" id="calib" data-cm="${c.cm}">Použít ${nf1.format(c.cm)} cm podle tvých dat (${nf0.format(c.n)} dní)</button>` : ''}
  <h3>Denní cíle pro kroužky</h3>
  ${['s', 'w', 'b'].map(f => `<div class="field"><label for="g-${f}"><i class="dot ${f}"></i>${METRICS[f].name}</label><div class="in"><input class="val num ${f === 's' ? '' : 'km'}" id="g-${f}" data-goal="${f}" inputmode="${f === 's' ? 'numeric' : 'decimal'}" value="${editFmt(f, db.set.goals[f])}">${f === 's' ? '' : '<em>km</em>'}</div><div class="hint" id="gh-${f}"></div></div>`).join('')}<p class="muted">Nula kroužek vypne.</p>
  <h3>Zkratka ze Zdraví</h3><p class="muted">Zkratka v iPhonu zkopíruje kroky a km, ty je tady jedním klepnutím vložíš. Ruční zápisy zůstanou.</p>
  <div class="stack"><button class="btn2" id="scHelp">Jak zkratku vytvořit</button><button class="btn2" id="pasteOver">Vložit a přepsat i ruční zápisy</button></div>
  <h3>Načíst data</h3><p class="muted">Před uložením uvidíš, co se v souboru našlo.</p>
  <div class="stack"><button class="btn2" data-pick="health">Apple Zdraví (export.zip)</button><button class="btn2" data-pick="maps">Google Mapy (Timeline JSON)</button><button class="btn2" data-pick="csv">Tabulka CSV</button></div>
  <h3>Záloha</h3><p class="muted">Data jsou jen v tomto telefonu, zapsáno ${nf0.format(nd)} dní. Poslední záloha: ${db.backup ? fmtDate(db.backup, { day: 'numeric', month: 'numeric', year: 'numeric' }) : 'zatím žádná'}.</p>
  <div class="stack"><button class="btn" id="backup">Uložit zálohu</button><button class="btn2" data-pick="json">Obnovit ze zálohy</button><button class="btn2" id="csvOut">Export do CSV (Excel)</button></div>
  <p class="muted" style="margin-top:18px">Verze ${VERSION}</p>`);
}
function changeStep(cm) {
  db.set.step = cm;
  for (const c of [db.days, db.months]) for (const r of Object.values(c)) if (r.e) derive(r);
  save();
}
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'setStep') {
    const v = parseNum(t.value), h = $('#stepHint');
    if (!(v >= 30 && v <= 150)) { h.className = 'hint err'; h.textContent = 'Zadej délku od 30 do 150 cm.'; return; }
    changeStep(v); h.className = 'hint'; h.textContent = `Uloženo. 10 000 kroků = ${nf2.format(stepsToKm(10000))} km.`;
  } else if (t.dataset.goal) {
    const f = t.dataset.goal, v = parseNum(t.value, f === 's'), h = $('#gh-' + f);
    if (v === null || !(v >= 0 && v <= GOAL_MAX[f])) { h.className = 'hint err'; h.textContent = `Zadej číslo od 0 do ${nf0.format(GOAL_MAX[f])}.`; return; }
    db.set.goals[f] = v; save(); h.className = 'hint'; h.textContent = v ? 'Uloženo.' : 'Kroužek je vypnutý.';
  } else if (t.type === 'date' && t.closest('.period') && isDate(t.value) && t.value <= today()) { ui.date = t.value; render(); }
});
let undo = null, toastT;
function toast(text, fn) {
  const t = $('#toast'); clearTimeout(toastT); undo = fn || null;
  t.innerHTML = `<span></span>${fn ? '<button id="undo">Vrátit</button>' : ''}`; t.firstChild.textContent = text;
  t.style.display = 'flex'; toastT = setTimeout(() => t.style.display = 'none', fn ? 7000 : 3000);
}

/* ---------- Import ---------- */
const importer = {
  // Výsledek: { days: {datum: {s,w,b}}, months: {}, note }
  async health(file, progress) {
    let stream, size;
    const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    if (head[0] === 0x50 && head[1] === 0x4b) ({ stream, size } = await zipEntry(file));
    else { stream = file.stream(); size = file.size; }
    const T = { StepCount: 's', DistanceWalkingRunning: 'w', DistanceCycling: 'b' }, P = '<Record type="HKQuantityTypeIdentifier';
    const acc = {}, dec = new TextDecoder(), rd = stream.getReader();
    let buf = '', done = 0, isHealth = false, inWorkout = false, exportDay = null, last = 0;
    const attr = (s, n) => { const i = s.indexOf(` ${n}="`); if (i < 0) return null; const a = i + n.length + 3; return s.slice(a, s.indexOf('"', a)); };
    for (;;) {
      const { value, done: end } = await rd.read();
      if (value) { done += value.length; buf += dec.decode(value, { stream: true }); }
      if (!isHealth && buf.includes('<HealthData')) isHealth = true;
      if (!exportDay) exportDay = buf.match(/<ExportDate value="(\d{4}-\d\d-\d\d)/)?.[1] || null;
      let pos = 0, wk = buf.indexOf('<Workout ');
      for (;;) {
        // Záznamy uvnitř tréninku jsou v exportu podruhé, proto se celý trénink přeskočí.
        if (inWorkout) { const z = buf.indexOf('</Workout>', pos); if (z < 0) { pos = buf.length; break; } pos = z + 10; inWorkout = false; wk = buf.indexOf('<Workout ', pos); }
        const i = buf.indexOf(P, pos);
        if (wk >= 0 && wk < pos) wk = buf.indexOf('<Workout ', pos);
        if (wk >= 0 && (i < 0 || wk < i)) {
          const z = tagEnd(buf, wk); if (z < 0) { pos = wk; break; }
          pos = z; inWorkout = buf[z - 1] !== '/'; wk = buf.indexOf('<Workout ', pos); continue;
        }
        if (i < 0) break;
        const q = buf.indexOf('"', i + P.length); if (q < 0) { pos = i; break; }
        const f = T[buf.slice(i + P.length, q)];
        if (!f) { pos = q; continue; }
        const j = tagEnd(buf, i); if (j < 0) { pos = i; break; }
        const rec = buf.slice(i, j); pos = j;
        const at = attr(rec, 'startDate') || '', d = at.slice(0, 10); let v = parseFloat(attr(rec, 'value'));
        if (!d || !isDate(d) || !(v >= 0)) continue;
        if (f !== 's') { const u = attr(rec, 'unit'); v *= u === 'mi' ? 1.609344 : u === 'm' ? .001 : u === 'ft' ? .0003048 : 1; }
        const src = attr(rec, 'sourceName') || '?', day = acc[d] ||= {}, hours = day[f] ||= {}, h = hours[at.slice(11, 13)] ||= {};
        h[src] = (h[src] || 0) + v;
      }
      // Ponech jen nedokončený zbytek (rozseknutý záznam na hranici bloku).
      buf = buf.slice(inWorkout ? Math.max(0, buf.length - 10) : Math.max(pos, Math.min(buf.length, buf.lastIndexOf('<') < 0 ? buf.length : buf.lastIndexOf('<'))));
      if (end) break;
      if (Date.now() - last > 150) { last = Date.now(); progress(size ? done / size : 0); await new Promise(r => setTimeout(r)); }
    }
    if (!isHealth) throw Error('V souboru nejsou data aplikace Zdraví. Vyber export.zip nebo export.xml.');
    const days = {};
    // iPhone a hodinky měří totéž: sečíst je by kroky zdvojilo, proto se v každé hodině bere zdroj s vyšší hodnotou.
    for (const [d, r] of Object.entries(acc)) { days[d] = {}; for (const f in r) { const v = Object.values(r[f]).reduce((a, h) => a + Math.max(...Object.values(h)), 0); days[d][f] = f === 's' ? Math.round(v) : round2(v); } }
    if (exportDay) delete days[exportDay];
    delete days[today()];
    return { days, months: {}, on: { s: 1, w: 1, b: 1 }, note: 'Den exportu se vynechává, protože ještě nebyl celý. Když měří telefon i hodinky, bere se v každé hodině zdroj s vyšší hodnotou, takže se čísla mohou od Zdraví mírně lišit.' };
  },
  async maps(file) {
    let j; try { j = JSON.parse(await file.text()); } catch { throw Error('Soubor není platný JSON z Google Map.'); }
    const segs = Array.isArray(j) ? j : j?.semanticSegments || j?.timelineObjects;
    if (!Array.isArray(segs)) throw Error('V souboru není časová osa Google Map.');
    const acc = {};
    for (const x of segs) {
      const a = x?.activity, o = x?.activitySegment;
      const type = String(a?.topCandidate?.type || o?.activityType || '').toUpperCase().replace(/ /g, '_');
      const f = /CYCLING|BICYCLE/.test(type) && !/MOTOR/.test(type) ? 'b' : /WALKING|ON_FOOT|RUNNING|HIKING/.test(type) ? 'w' : null;
      const m = parseFloat(a?.distanceMeters ?? o?.distance), at = x?.startTime || o?.duration?.startTimestamp;
      if (!f || !(m > 0) || !at) continue;
      const d = /Z$/.test(at) ? localKey(new Date(at)) : at.slice(0, 10);
      if (isDate(d)) { const r = acc[d] ||= {}; r[f] = (r[f] || 0) + m / 1000; }
    }
    for (const r of Object.values(acc)) for (const f in r) r[f] = round2(r[f]);
    delete acc[today()];
    return { days: acc, months: {}, on: { b: 1 }, note: 'Chůze z Map je jen odhad podle polohy. Přesnější bývá ze Zdraví, proto je vypnutá.' };
  },
  async csv(file) {
    const days = {}, months = {}; let bad = 0;
    for (const line of (await file.text()).replace(/^\ufeff/, '').split(/\r?\n/)) {
      if (!line.trim()) continue;
      const c = line.split(line.includes(';') ? ';' : line.includes('\t') ? '\t' : ',').map(x => x.trim().replace(/^"|"$/g, ''));
      let k = c[0], m;
      if ((m = k.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})$/))) k = `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
      else if ((m = k.match(/^(\d{1,2})[./](\d{4})$/))) k = `${m[2]}-${pad(m[1])}`;
      const mon = isMonth(k);
      if (!mon && !isDate(k)) { if (/\d{4}/.test(k)) bad++; continue; }
      const r = {}; let err = k > (mon ? today().slice(0, 7) : today());
      ['s', 'w', 'b'].forEach((f, i) => { const { v, err: e } = checkField(f, c[i + 1] ?? '', mon ? 31 : 1); if (e) err = true; else if (v != null) r[f] = v; });
      if (err) { bad++; continue; }
      if (r.s != null && r.w != null && /^[sw]$/.test(c[4] || '')) r.e = c[4];
      if (Object.keys(r).length) (mon ? months : days)[k] = r;
    }
    if (!Object.keys(days).length && !Object.keys(months).length) throw Error('V tabulce nejsou žádné platné řádky. Sloupce: datum; kroky; km pěšky; km kolo.');
    return { days, months, on: { s: 1, w: 1, b: 1 }, note: bad ? `Přeskočeno neplatných řádků: ${bad}.` : '' };
  },
};
// Pozice znaku > na konci značky, uvozovky přeskakuje. -1 = značka ještě není celá.
function tagEnd(s, i) {
  for (let q = false; i < s.length; i++) { const c = s.charCodeAt(i); if (c === 34) q = !q; else if (c === 62 && !q) return i; }
  return -1;
}
// Najde v ZIPu hlavní XML (název se liší podle jazyka telefonu) a vrátí ho jako proud.
async function zipEntry(file) {
  const view = async (a, n) => new DataView(await file.slice(a, a + n).arrayBuffer());
  const tl = Math.min(file.size, 65557), t = await view(file.size - tl, tl);
  let e = tl - 22; while (e >= 0 && t.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw Error('ZIP je poškozený nebo neúplný.');
  let cs = t.getUint32(e + 12, true), co = t.getUint32(e + 16, true);
  if (co === 0xffffffff || cs === 0xffffffff) {
    const loc = await view(file.size - tl + e - 20, 20), z = await view(Number(loc.getBigUint64(8, true)), 56);
    cs = Number(z.getBigUint64(40, true)); co = Number(z.getBigUint64(48, true));
  }
  const d = await view(co, cs); let best = null;
  for (let p = 0; p + 46 <= cs && d.getUint32(p, true) === 0x02014b50;) {
    const nl = d.getUint16(p + 28, true), xl = d.getUint16(p + 30, true), cl = d.getUint16(p + 32, true);
    const name = new TextDecoder().decode(new Uint8Array(d.buffer, p + 46, nl));
    let us = d.getUint32(p + 24, true), c = d.getUint32(p + 20, true), off = d.getUint32(p + 42, true);
    for (let x = p + 46 + nl, end = x + xl; x + 4 <= end;) {
      const id = d.getUint16(x, true), len = d.getUint16(x + 2, true); let y = x + 4;
      if (id === 1) { const big = v => v === 0xffffffff ? (y += 8, Number(d.getBigUint64(y - 8, true))) : v; us = big(us); c = big(c); off = big(off); }
      x += 4 + len;
    }
    if (/\.xml$/i.test(name) && !/cda/i.test(name) && (!best || us > best.us)) best = { us, c, off, method: d.getUint16(p + 10, true) };
    p += 46 + nl + xl + cl;
  }
  if (!best) throw Error('V ZIPu není soubor s daty Zdraví.');
  const h = await view(best.off, 30), start = best.off + 30 + h.getUint16(26, true) + h.getUint16(28, true);
  const raw = file.slice(start, start + best.c).stream();
  if (best.method === 0) return { stream: raw, size: best.us };
  if (typeof DecompressionStream === 'undefined') throw Error('Tento prohlížeč neumí ZIP rozbalit. Rozbal ho v aplikaci Soubory a vyber export.xml.');
  return { stream: raw.pipeThrough(new DecompressionStream('deflate-raw')), size: best.us };
}

/* ---------- Zkratka ze Zdraví ----------
   Zkratka dá do schránky řádky „kroky;2027-01-03;8543“, „pesky;…;6.21“, „kolo;…;12.4“. */
function parseShortcut(text) {
  const days = {}; let lines = 0, bad = 0;
  for (const line of String(text).split(/[\r\n\u2028]+/)) {
    const c = line.split(';').map(x => x.trim());
    const f = { kroky: 's', pesky: 'w', pěšky: 'w', kolo: 'b' }[c[0].toLowerCase()];
    if (!f) continue;
    lines++;
    let k = c[1]?.match(/^\d{4}-\d\d-\d\d/)?.[0]; const cz = c[1]?.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);
    if (!k && cz) k = `${cz[3]}-${pad(cz[2])}-${pad(cz[1])}`;
    const n = (c[2] || '').replace(/[\s\u00a0\u202f]/g, '').match(/^(\d+(?:[.,]\d+)?)([a-z]*)/i);
    if (!k || !isDate(k) || k > today() || !n) { bad++; continue; }
    let v = parseFloat(n[1].replace(',', '.'));
    if (f === 's') v = Math.round(v); else v = round2(v * (n[2] === 'mi' ? 1.609344 : n[2] === 'm' ? .001 : 1));
    if (v > LIMIT[f]) { bad++; continue; }
    if (v > 0) { const d = days[k] ||= {}; d[f] = Math.max(d[f] || 0, v); }
  }
  // Rozsah „posledních N dní“ začíná uprostřed dne, nejstarší den proto nemusí být celý.
  const ks = Object.keys(days).sort();
  if (ks.length > 2) delete days[ks[0]];
  return { days, lines, bad };
}
function applyShortcut(days, over) {
  let n = 0, kept = 0;
  for (const [k, d] of Object.entries(days)) {
    const x = { ...(db.days[k] || {}) }; let ch = false;
    for (const f of ['s', 'w', 'b']) {
      if (d[f] == null) continue;
      const own = x[f] != null && x.e !== f && !x.z?.includes(f);
      if (own && !over) { if (x[f] !== d[f]) kept++; continue; }
      if (x[f] !== d[f] || x.e === f || own) ch = true;
      if (x.e === f) delete x.e;
      x[f] = d[f]; if (!x.z?.includes(f)) x.z = (x.z || '') + f;
    }
    if (ch) { db.days[k] = derive(x); n++; }
  }
  return { n, kept };
}
const dnu = n => `${nf0.format(n)} ${n === 1 ? 'den' : n > 1 && n < 5 ? 'dny' : 'dní'}`;
function useShortcut(text, over) {
  const { days, lines, bad } = parseShortcut(text), cnt = Object.keys(days).length;
  if (!cnt) return pasteDialog(over, !text.trim() ? 'Schránka je prázdná. Spusť nejdřív zkratku.'
    : !lines ? 'Ve schránce nejsou data ze zkratky. Spusť zkratku a zkus to znovu.'
      : bad ? 'Data ze zkratky nejdou přečíst. Zkontroluj, že je datum ve formátu yyyy-MM-dd a za ním hodnota.' : 'Zkratka nenašla ve Zdraví žádné hodnoty.');
  const old = structuredClone(db), { n, kept } = applyShortcut(days, over);
  if (!save()) { db = old; return; }
  if (dlg.open) dlg.close();
  go('day', today());
  toast((n ? `Ze Zdraví: ${dnu(n)}` : 'Vše už je aktuální') + (kept ? `, ruční zápisy zůstaly (${kept})` : ''), n ? () => { db = old; save(); render(); } : null);
}
function pasteDialog(over, msg) {
  openDlg(`<h2>Vložit ze Zdraví</h2><p id="pMsg"></p><textarea id="pText" rows="5" aria-label="Text ze zkratky" placeholder="Sem můžeš text ze zkratky vložit ručně"></textarea>
  <div class="row" style="margin:12px 0"><button class="btn2" data-close>Zavřít</button><button class="btn" id="pUse" data-over="${over ? 1 : ''}">Použít text</button></div><button class="link" id="scHelp">Jak zkratku vytvořit</button>`);
  $('#pMsg').textContent = msg;
}
async function pasteFromClipboard(over) {
  let text;
  try { text = await navigator.clipboard.readText(); }
  catch { return pasteDialog(over, 'Schránku se nepodařilo přečíst. Klepni znovu a potvrď Vložit, nebo text vlož sem.'); }
  useShortcut(text, over);
}
const APP_LINK = 'webapp://' + location.host + location.pathname.replace(/index\.html$/, '');
function shortcutHelp() {
  const copy = t => `<button class="btn2 copy" data-copy="${t}">${t}<span>Kopírovat</span></button>`;
  openDlg(`<h2>Zkratka ze Zdraví</h2><p class="muted">Vytvoříš ji jednou v aplikaci Zkratky. Názvy akcí se mohou podle verze iOS mírně lišit.</p>
  <ol class="steps"><li>Přidej akci pro hledání vzorků zdravotních dat (anglicky Find Health Samples). Typ <b>Kroky</b>, počáteční datum <b>v posledních 14 dnech</b>, seskupit podle <b>dne</b>.</li>
  <li>Přidej <b>Opakovat s každou položkou</b>. Dovnitř dej akci <b>Text</b>:${copy('kroky;')}Za středník vlož <b>Položka opakování</b>, zvol Počáteční datum s vlastním formátem:${copy('yyyy-MM-dd')}Pak středník a znovu <b>Položka opakování</b>, tentokrát Hodnota.</li>
  <li>Celé zopakuj pro vzdálenost chůze a běhu:${copy('pesky;')}a pro vzdálenost jízdy na kole:${copy('kolo;')}</li>
  <li>Na konec přidej <b>Text</b> se všemi třemi <b>Výsledky opakování</b>, každý na vlastní řádek, a akci <b>Kopírovat do schránky</b>.</li>
  <li>Přidej <b>Otevřít URL</b> s adresou:${copy(APP_LINK)}</li>
  <li>Zkratku spusť, povol čtení Zdraví a v deníku klepni na <b>Vložit ze Zdraví</b>.</li></ol><button class="btn2 wide" data-close>Zavřít</button>`);
}
let pending = null;
function importPreview(res) {
  pending = res;
  const by = {};
  for (const [k, r] of [...Object.entries(res.days), ...Object.entries(res.months)]) { const t = by[k.slice(0, 4)] ||= { n: 0, s: 0, w: 0, b: 0 }; if (k.length > 7) t.n++; for (const f of ['s', 'w', 'b']) t[f] += r[f] || 0; }
  const ys = Object.keys(by).sort().reverse(), nd = Object.keys(res.days).length, nm = Object.keys(res.months).length;
  if (!ys.length) return openDlg('<h2>Nic k načtení</h2><p>V souboru nejsou žádné celé dny s kroky, chůzí ani kolem.</p><button class="btn2" data-close>Zavřít</button>');
  const box = (f, n) => `<label class="opt"><input type="checkbox" value="${f}" ${res.on[f] ? 'checked' : ''}>${n}</label>`;
  openDlg(`<h2>Nalezeno ${[nd && nf0.format(nd) + ' dní', nm && nm + ' měsíčních souhrnů'].filter(Boolean).join(' a ')}</h2>
  <div class="scroll"><table><thead><tr><th>Rok</th><th>Dny</th><th>Kroky</th><th>Pěšky km</th><th>Kolo km</th></tr></thead><tbody>${ys.map(y => `<tr><td>${y}</td><td>${by[y].n}</td><td>${nf0.format(by[y].s)}</td><td>${METRICS.w.fmt(by[y].w)}</td><td>${METRICS.b.fmt(by[y].b)}</td></tr>`).join('')}</tbody></table></div>
  ${res.note ? `<p class="muted" style="margin-top:10px">${res.note}</p>` : ''}
  <h3>Co uložit</h3><div id="impF">${box('s', 'Kroky')}${box('w', 'Km pěšky')}${box('b', 'Km na kole')}</div>
  <h3>Když už je den zapsaný</h3><label class="opt"><input type="radio" name="ow" value="0" checked>Doplnit jen chybějící hodnoty</label><label class="opt"><input type="radio" name="ow" value="1">Přepsat hodnotami ze souboru</label>
  <div class="row" style="margin-top:14px"><button class="btn2" data-close>Zrušit</button><button class="btn" id="doImport">Uložit do deníku</button></div>`);
}
function applyImport(res, fields, over) {
  let n = 0;
  for (const [src, dst, sc] of [[res.days, db.days, 1], [res.months, db.months, 31]]) for (const [k, r] of Object.entries(src)) {
    const x = { ...(dst[k] || {}) }; let ch = false;
    for (const f of fields) if (r[f] != null && r[f] <= LIMIT[f] * sc && r.e !== f && (over || x[f] == null || x.e === f)) { if (x[f] !== r[f] || x.e === f) ch = true; if (x.e === f) delete x.e; unmark(x, f); x[f] = r[f]; }
    if (ch) { dst[k] = derive(x); n++; }
  }
  return n;
}
$('#file').addEventListener('change', async e => {
  const file = e.target.files[0], kind = e.target.dataset.kind; e.target.value = '';
  if (!file) return;
  openDlg('<h2>Načítám soubor</h2><p class="muted">Velký export ze Zdraví může trvat i několik minut. Nech aplikaci otevřenou.</p><div class="bar2"><i></i></div>');
  try {
    if (kind === 'json') {
      let j; try { j = JSON.parse(await file.text()); } catch { throw Error('Soubor není platná záloha.'); }
      if (j?.app !== STORE) throw Error('Tohle není záloha aplikace Šlapeto.');
      pending = sanitize(j.data);
      openDlg(`<h2>Obnovit zálohu?</h2><p>Záloha obsahuje ${nf0.format(Object.keys(pending.days).length)} dní. Nahradí všechno, co je teď v aplikaci (${nf0.format(Object.keys(db.days).length)} dní).</p><div class="row"><button class="btn2" data-close>Zrušit</button><button class="btn" id="doRestore">Nahradit zálohou</button></div>`);
    } else importPreview(await importer[kind](file, p => { const b = $('.bar2 i'); if (b) b.style.width = Math.min(100, p * 100) + '%'; }));
  } catch (err) {
    openDlg('<h2>Soubor se nepodařilo načíst</h2><p id="impErr"></p><button class="btn2" data-close>Zavřít</button>');
    $('#impErr').textContent = err.message;
  }
});

/* ---------- Export ---------- */
async function shareFile(name, text, type) {
  const file = new File([text], name, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return true;
}
function csvText() {
  const n = v => v == null ? '' : String(v).replace('.', ',');
  const row = ([k, r]) => [k, n(r.s), n(r.w), n(r.b), r.e || ''].join(';'), srt = o => Object.entries(o).sort(([a], [b]) => a < b ? -1 : 1);
  return '\ufeff' + ['datum;kroky;km pěšky;km kolo;přepočteno', ...srt(db.months).map(row), ...srt(db.days).map(row)].join('\r\n') + '\r\n';
}

/* ---------- Ovládání ---------- */
function render() {
  $('#nav').innerHTML = TABS.map(([k, n]) => `<button data-tab="${k}" ${ui.tab === k ? 'aria-current="page"' : ''}><svg class="i" viewBox="0 0 24 24">${ICONS[k]}</svg>${n}</button>`).join('');
  VIEWS[ui.tab]();
  const d = ui.date, t = today(), same = { day: d === t, week: monday(d) === monday(t), month: d.slice(0, 7) === t.slice(0, 7), year: d.slice(0, 4) === t.slice(0, 4), stats: true }[ui.tab];
  $('#today').hidden = same; planBar();
}
const go = (tab, date) => { ui.tab = tab; if (date) ui.date = date > today() ? today() : date; render(); scrollTo(0, 0); };
function step(n) {
  const d = ui.date;
  const x = ui.tab === 'day' ? addDays(d, n) : ui.tab === 'week' ? addDays(monday(d), 7 * n) : ui.tab === 'month' ? addMonths(d.slice(0, 7), n) + '-01' : `${+d.slice(0, 4) + n}-01-01`;
  ui.date = x > today() ? today() : x; render();
}
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.tab) go(d.tab, d.tab === 'day' && ui.tab === 'day' ? today() : null);
  else if (d.go) step(+d.go);
  else if (b.id === 'today') go(ui.tab, today());
  else if (d.s) { ui.s = d.s; render(); scrollTo(0, 0); }
  else if (d.trip) { ui.trip = d.trip; render(); }
  else if (d.route) { const y = scrollY; db.route = d.route; ui.allStops = false; save(); render(); scrollTo(0, y); toast(`Trasa: ${ROUTES[d.route].name}`); }
  else if (b.id === 'planBar') { ui.s = 'trip'; go('stats'); }
  else if (b.id === 'planEdit') planDialog();
  else if (b.id === 'allStops') { ui.allStops = !ui.allStops; render(); }
  else if (b.id === 'planSave') savePlan($('#p-to').value);
  else if (b.id === 'planOff') savePlan(null);
  else if (d.yg) yearGoalDialog(+d.yg);
  else if (d.ygsave) saveYearGoal(+d.ygsave);
  else if (d.day) go('day', d.day);
  else if (d.ym) go('month', d.ym + '-01');
  else if (d.y) go('year', d.y + '-01-01');
  else if (d.m) { ui.m = d.m; render(); }
  else if (d.month) monthDialog(d.month);
  else if (d.ym2) saveMonth(d.ym2);
  else if ('close' in d) dlg.close();
  else if (d.pick) { const f = $('#file'); f.dataset.kind = d.pick; f.accept = { health: '.zip,.xml,application/zip,text/xml', maps: '.json,application/json', csv: '.csv,.txt,text/csv,text/plain', json: '.json,application/json' }[d.pick]; f.click(); }
  else if (b.id === 'paste' || b.id === 'pasteOver') pasteFromClipboard(b.id === 'pasteOver');
  else if (b.id === 'pUse') useShortcut($('#pText').value, !!d.over);
  else if (b.id === 'scHelp') shortcutHelp();
  else if (d.copy) navigator.clipboard.writeText(d.copy).then(() => { $('span', b).textContent = 'Zkopírováno'; }, () => { $('span', b).textContent = 'Nejde zkopírovat'; });
  else if (b.id === 'openSet') settingsDialog();
  else if (b.id === 'calib') { changeStep(+d.cm); settingsDialog(); toast('Délka kroku uložena'); }
  else if (b.id === 'delDay') { const k = ui.date, old = db.days[k]; delete db.days[k]; save(); render(); toast('Zápis dne smazán', () => { db.days[k] = old; save(); render(); }); }
  else if (b.id === 'undo') { undo?.(); undo = null; $('#toast').style.display = 'none'; }
  else if (b.id === 'doImport') {
    const f = [...document.querySelectorAll('#impF input:checked')].map(x => x.value), old = structuredClone(db);
    if (!f.length) return toast('Vyber aspoň jednu hodnotu');
    const n = applyImport(pending, f, $('input[name=ow]:checked').value === '1');
    if (!save()) { db = old; return; }
    dlg.close(); go('stats'); toast(n ? `Uloženo záznamů: ${nf0.format(n)}` : 'Nic nového k uložení', n ? () => { db = old; save(); render(); } : null);
  }
  else if (b.id === 'doRestore') { const old = db; db = pending; if (!save()) { db = old; return; } dlg.close(); render(); toast('Záloha obnovena', () => { db = old; save(); render(); }); }
  else if (b.id === 'backup') {
    const data = { ...db, backup: today() };
    if (await shareFile(`slapeto-${today()}.json`, JSON.stringify({ app: STORE, data }), 'application/json')) { db.backup = today(); save(); settingsDialog(); }
  }
  else if (b.id === 'csvOut') shareFile(`slapeto-${today()}.csv`, csvText(), 'text/csv');
});
/* Přejetí prstem do strany: doleva = další období, doprava = předchozí. */
{
  const view = $('#view'); let t0 = null;
  const reset = () => { t0 = null; view.style.transform = ''; };
  view.addEventListener('touchstart', e => {
    if (t0) reset();
    if (e.touches.length > 1 || !$('[data-go]') || (window.visualViewport?.scale || 1) > 1.05) return;
    if (e.target.closest('.chart, input')) return; // graf má vlastní tažení prstem
    const sc = e.target.closest('.scroll'); if (sc && sc.scrollWidth > sc.clientWidth + 1) return;
    t0 = { x: e.touches[0].clientX, y: e.touches[0].clientY, at: e.timeStamp, dx: 0, lock: false };
  }, { passive: true });
  view.addEventListener('touchmove', e => {
    if (!t0) return;
    if (e.touches.length > 1) return reset();
    const dx = e.touches[0].clientX - t0.x, dy = e.touches[0].clientY - t0.y;
    if (!t0.lock) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.3) { t0 = null; return; } // svislý pohyb = posun stránky
      t0.lock = true;
    }
    if (e.cancelable) e.preventDefault();
    t0.dx = dx;
    const stop = dx < 0 && $('[data-go="1"]').disabled; // do budoucnosti to jen zapruží
    view.style.transform = `translateX(${stop ? dx / 5 : dx}px)`;
  }, { passive: false });
  view.addEventListener('touchend', e => {
    if (!t0) return;
    const { dx, lock, at } = t0, dir = dx < 0 ? 1 : -1, fast = Math.abs(dx) / Math.max(1, e.timeStamp - at) > .35;
    const from = view.style.transform; reset();
    if (!lock) return;
    const go = (Math.abs(dx) > 70 || (fast && Math.abs(dx) > 30)) && !$(`[data-go="${dir}"]`).disabled;
    if (go) { document.activeElement?.blur?.(); step(dir); }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    view.animate([{ transform: go ? `translateX(${dir * innerWidth * .6}px)` : from, opacity: go ? .2 : 1 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' });
  });
  view.addEventListener('touchcancel', reset);
}
dlg.addEventListener('close', () => render());
let rw = innerWidth;
addEventListener('resize', () => { if (innerWidth !== rw) { rw = innerWidth; if (!dlg.open && ui.tab !== 'day') render(); } });
// Po půlnoci se otevřená aplikace přepne na nový den.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ui.seen !== today()) { if (ui.date === ui.seen) ui.date = today(); ui.seen = today(); if (!dlg.open) render(); } });
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
render();
